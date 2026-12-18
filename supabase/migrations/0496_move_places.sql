-- Move places (docs/plans/2026-12-18-move-places-plan.md, Task 1; design docs/plans/2026-12-18-move-places-design.md, sections 1 to 5): a move lands where it was sparked. The queue keeps the thread a move names, and the tick writes the
-- move's Act there instead of in a staff thread of its own.
--
-- 1. queued_moves.place (a thread) and place_dropped (1 to 300 characters, the plain words for why a place named was not kept), never both (queued_moves_place_once). Rows from before this migration have neither and land as they always did.
-- 2. move_place_refusal(thread): null when the thread takes a move now, else its plain words: 'that thread does not exist' (null, or no row), 'that thread is on the staff''s board' (its board now, thread_place, is The System's) or
--    'that thread''s board is closed' (not board_is_open). Stable, security definer, the service's alone. It raises nothing.
-- 3. move_place_read(place jsonb, announced boolean): the one reading of a move's `place`, for the three queues below. Absent, null or blank: neither column. Not a string, or not a uuid (any case; capitals are the same thread): dropped as 'that is not
--    a thread'. A move announced on the staff's board (a nameSuccessor, or a part of a bundle that plays a beat) with any place: dropped as 'this move is announced on the staff''s board'. A refused thread: dropped with the refusal's words. Else the
--    thread. A dropped place never refuses a move, and no answer changes shape. The service's alone.
-- 4. The queues read it: boss_move_queue and apply_mod_move (a move's `place`), apply_meeting (each of moves[]'s, and a bundle's, which applies to every part, a part's own never read; a request's move goes through boss_move_queue). A move that is not
--    queued (a reject, a refusal) never reads its place.
-- 5. system_tick chooses a landing move's thread in this order: its bundle's arc announcement thread (as 0493), its bundle's earliest landed part's thread (as 0493, found by the part's Act, wherever it stands), its own place, else a staff thread of its
--    own. A place that does not take the move (refused now, or the write raised) lands it in a staff thread of its own, opened only then, and the row says so in `failure` with `failed_at`, as the announcement fallback does.
--
-- Latest definitions copied whole, each changed only as above: apply_meeting (0495_staff_pitches.sql), boss_move_queue and apply_mod_move (0445_persona_lines.sql), system_tick (0493_move_bands.sql). create or replace keeps each one's owner,
-- grants and search_path, which are the same here.
-- Masks: a place is a thread's id and a refusal reads the thread's board alone; nothing here reads an owner, a class or a reactor. A busy instance: the helper and the refusal are a few primary-key reads for a move, and the tick reads the place of a move only when nothing else chose its thread, one probe of the row's key.
-- Append-only: the Act is written once, in the place it lands in. Ways out: a move whose place will not take it lands in a staff thread of its own, so no move waits on a place.
-- The tests that drive it red are supabase/tests/0496-move-places.acceptance.sql and supabase/tests/0496-move-places.sql.

alter table queued_moves add column place uuid references threads (id);
alter table queued_moves add column place_dropped text check (place_dropped is null or char_length(place_dropped) between 1 and 300);
alter table queued_moves add constraint queued_moves_place_once check (place is null or place_dropped is null);

create function move_place_refusal(in_thread uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if in_thread is null or not exists (select 1 from threads t where t.id = in_thread) then return 'that thread does not exist'; end if;
  if exists (select 1 from boards b where b.id = thread_place(in_thread) and b.is_system) then return 'that thread is on the staff''s board'; end if;
  if not board_is_open(thread_place(in_thread)) then return 'that thread''s board is closed'; end if;
  return null;
end $$;
revoke execute on function move_place_refusal(uuid) from public, anon, authenticated;
grant execute on function move_place_refusal(uuid) to service_role;

create function move_place_read(in_place jsonb, in_announced boolean, out place uuid, out dropped text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  t text;
  why text;
begin
  if in_place is null or jsonb_typeof(in_place) = 'null' then return; end if;
  if jsonb_typeof(in_place) <> 'string' then dropped := 'that is not a thread'; return; end if;
  t := btrim(in_place #>> '{}', E' \t\n\r\f\v');
  if t = '' then return; end if;
  if in_announced then dropped := 'this move is announced on the staff''s board'; return; end if;
  place := safe_uuid(t);
  if place is null then dropped := 'that is not a thread'; return; end if;
  why := move_place_refusal(place);
  if why is not null then place := null; dropped := left(why, 300); end if;
end $$;
revoke execute on function move_place_read(jsonb, boolean) from public, anon, authenticated;
grant execute on function move_place_read(jsonb, boolean) to service_role;

-- boss_move_queue, whole from 0445 (the latest): the queued row keeps the move's place.
create or replace function boss_move_queue(staff text, move jsonb, cause_act uuid, in_meeting bigint, in_season bigint default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  kind text;
  params jsonb;
  demand jsonb;
  why text;
  hours numeric;
  hold interval := ((setting('structuralHoldHours')) #>> '{}')::numeric * interval '1 hour';
  kind_row move_kinds%rowtype;
  season_id bigint := coalesce(boss_move_queue.in_season, meeting_season(boss_move_queue.in_meeting), (select x.id from seasons x where x.ends_at is null));
  problem text;
  lives timestamptz := now();
  check_at timestamptz;
  existing bigint;
  made bigint;
  mp_place uuid;
  mp_dropped text;
begin
  if jsonb_typeof(move) is distinct from 'object' then return jsonb_build_object('move', null, 'queued', false, 'reason', 'the move is no object'); end if;
  kind := move ->> 'kind';
  params := move -> 'params';
  if kind is null or jsonb_typeof(params) is distinct from 'object' then return jsonb_build_object('move', null, 'queued', false, 'reason', 'the move names its kind and its params'); end if;
  demand := case when jsonb_typeof(move -> 'demand') = 'object' then move -> 'demand' end;
  why := left(btrim(regexp_replace(coalesce(move ->> 'why', ''), '\s+', ' ', 'g')), 200);
  if why = '' then return jsonb_build_object('move', null, 'queued', false, 'reason', 'the move says why'); end if;
  select * into kind_row from move_kinds k where k.key = kind;
  if not found then return jsonb_build_object('move', null, 'queued', false, 'reason', 'there is no move kind "' || left(kind, 60) || '"'); end if;
  if kind = any (held_back_kinds(boss_move_queue.staff, season_id)) then
    return jsonb_build_object('move', null, 'queued', false, 'reason', 'the Boss does not use ' || kind || ' yet');
  end if;
  begin
    if kind = 'setRule' then
      problem := rule_params_problem(params);
      if problem is null then problem := rule_conflict(nullif(params ->> 'board', '')::uuid, params ->> 'predicate', nullif(params -> 'param', 'null'::jsonb)); end if;
    elsif kind in ('pullSlot', 'repriceSlot', 'flashSale') then
      problem := machine_move_problem(kind,
        case when jsonb_typeof(params -> 'slot') = 'string' then jsonb_set(params, '{slot}', to_jsonb(lower(params ->> 'slot'))) else params end,
        demand, lives, case when jsonb_typeof(move -> 'expires_in_hours') = 'number' then lives + (move ->> 'expires_in_hours')::numeric * interval '1 hour' end, false);
    elsif kind in ('createBoard', 'moveThread', 'mergeBoard') then
      problem := case when demand is not null then 'a lasting move carries no demand' else lasting_move_problem(kind, params) end;
      if problem is null and kind = 'moveThread' and thread_place(safe_uuid(params ->> 'thread')) = safe_uuid(params ->> 'board') then problem := 'the thread is already on that board'; end if;
    end if;
    if problem is null and demand is not null then
      if not exists (select 1 from demand_kinds d where d.key = demand ->> 'kind') then problem := 'there is no such demand kind';
      else problem := demand_params_problem(demand); end if;
    end if;
  exception when others then
    problem := 'the move is malformed';
  end;
  if problem is not null then return jsonb_build_object('move', null, 'queued', false, 'reason', problem); end if;
  if kind_row.structural then
    if hold is null then return jsonb_build_object('move', null, 'queued', false, 'reason', 'this instance sets no structuralHoldHours'); end if;
    lives := lives + hold;
  end if;
  if not kind_row.lasting then
    if jsonb_typeof(move -> 'expires_in_hours') is distinct from 'number' then return jsonb_build_object('move', null, 'queued', false, 'reason', 'the move says how many hours it lasts'); end if;
    hours := (move ->> 'expires_in_hours')::numeric;
  end if;
  -- A favor's check must fall between its go-live and its expiry as the queue lands them (as apply_meeting moves one that does not).
  if kind = 'conferGroup' and params #> '{checkAt}' is not null and hours is not null then
    begin
      check_at := (params ->> 'checkAt')::timestamptz;
    exception when others then
      check_at := null;
    end;
    if check_at is null or check_at <= lives or check_at >= lives + hours * interval '1 hour' then
      params := jsonb_set(params, '{checkAt}', to_jsonb(to_char((lives + hours * interval '30 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
    end if;
  end if;
  -- The move's place (move places design, section 2): read here, after every refusal above, so a move that is not queued never reads one.
  select r.place, r.dropped into mp_place, mp_dropped from move_place_read(move -> 'place', kind = 'nameSuccessor') r;
  begin
    insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural, cause_act, line, place, place_dropped)
    values (boss_move_queue.in_meeting, boss_move_queue.staff, kind, params, demand, why, lives,
            case when kind_row.lasting then null else lives + hours * interval '1 hour' end, kind_row.structural, boss_move_queue.cause_act,
            left(nullif(btrim(move ->> 'line', E' \t\n\r\f\v'), ''), 280), mp_place, mp_dropped)
    returning id into made;
  exception
    when unique_violation then
      select q.id into existing from queued_moves q where q.staff = boss_move_queue.staff and q.cause_act = boss_move_queue.cause_act;
      return jsonb_build_object('move', existing, 'queued', false, 'existing', true);
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or data_exception then
      return jsonb_build_object('move', null, 'queued', false, 'reason', case when sqlstate in ('23514', '23502') then sqlerrm else 'the move is malformed' end);
  end;
  return jsonb_build_object('move', made, 'queued', true, 'existing', false);
end $$;

-- apply_mod_move, whole from 0445 (the latest): the queued row keeps the move's place.
create or replace function apply_mod_move(staff text, move jsonb, cause_act uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  kind text;
  params jsonb;
  hours numeric;
  most numeric := coalesce((select (s.value ->> 'ruleDaysMost')::numeric from settings s where s.key = 'modBots'), 7) * 24;
  least numeric := coalesce((select (s.value #>> '{}')::numeric from settings s where s.key = 'moveExpiryLeastHours'), 24);
  why text;
  ord staff_orders%rowtype;
  existing bigint;
  made bigint;
  trimmed jsonb := '{}'::jsonb;
  lives timestamptz := now();
  demand jsonb;
  lasting boolean;
  mp_place uuid;
  mp_dropped text;
begin
  if apply_mod_move.cause_act is null or not exists (select 1 from acts a where a.id = apply_mod_move.cause_act) then
    raise exception 'a Mod''s move names the Act that drew it' using errcode = '22023';
  end if;
  -- The Mod's own lock, the one the queue guard takes for the allowance: the check for an earlier move of this cause and the insert are one decision.
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.allowance.' || apply_mod_move.staff, 0));
  select q.id into existing from queued_moves q where q.staff = apply_mod_move.staff and q.cause_act = apply_mod_move.cause_act;
  if found then return jsonb_build_object('move', existing, 'queued', false, 'existing', true); end if;

  if jsonb_typeof(move) is distinct from 'object' then return jsonb_build_object('move', null, 'queued', false, 'reason', 'the move is no object'); end if;
  kind := move ->> 'kind';
  params := move -> 'params';
  if kind is null or jsonb_typeof(params) is distinct from 'object' then return jsonb_build_object('move', null, 'queued', false, 'reason', 'the move names its kind and its params'); end if;
  -- The demand is an object or none; the guard says whether this kind may carry this one.
  demand := case when jsonb_typeof(move -> 'demand') = 'object' then move -> 'demand' end;
  why := left(btrim(regexp_replace(coalesce(move ->> 'why', ''), '\s+', ' ', 'g')), 200);
  if why = '' then return jsonb_build_object('move', null, 'queued', false, 'reason', 'the move says why'); end if;
  -- A lasting kind (moveThread, 0320) has no expiry: it skips the clamp and queues with expires_at null, whatever hours it was given.
  lasting := coalesce((select k.lasting from move_kinds k where k.key = kind), false);
  if not lasting then
    if jsonb_typeof(move -> 'expires_in_hours') is distinct from 'number' then return jsonb_build_object('move', null, 'queued', false, 'reason', 'the move says how many hours it lasts'); end if;
    hours := round((move ->> 'expires_in_hours')::numeric);
    if hours > most then
      trimmed := trimmed || jsonb_build_object('expires_in_hours', jsonb_build_object('before', hours, 'after', most));
      hours := most;
    elsif hours < least then
      trimmed := trimmed || jsonb_build_object('expires_in_hours', jsonb_build_object('before', hours, 'after', least));
      hours := least;
    end if;
  end if;
  -- A move does not ride on a filing that never happened: a visit ended any way but filed (talked down, trapped, reversed) draws no move.
  if exists (select 1 from acts e where e.kind = 'visit_end' and e.target_act_id = apply_mod_move.cause_act and e.payload ->> 'outcome' is distinct from 'filed') then
    return jsonb_build_object('move', null, 'queued', false, 'reason', 'that visit ended and was never filed, so it draws no move');
  end if;
  select * into ord from staff_orders o where o.staff = apply_mod_move.staff order by o.id desc limit 1;
  if not found then return jsonb_build_object('move', null, 'queued', false, 'reason', apply_mod_move.staff || ' has had no order from the Boss'); end if;

  select r.place, r.dropped into mp_place, mp_dropped from move_place_read(move -> 'place', kind = 'nameSuccessor') r;
  begin
    -- The guard decides: the office, the beat, the allowance, the cap and the rule itself. It stamps the order the move spends against.
    insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural, cause_act, line, place, place_dropped)
    values (ord.meeting, apply_mod_move.staff, kind, params, demand, why, lives, case when lasting then null else lives + make_interval(hours => hours::integer) end,
            coalesce((select k.structural from move_kinds k where k.key = kind), false), apply_mod_move.cause_act, left(nullif(btrim(move ->> 'line', E' \t\n\r\f\v'), ''), 280), mp_place, mp_dropped)
    returning id into made;
  exception
    when unique_violation then
      select q.id into existing from queued_moves q where q.staff = apply_mod_move.staff and q.cause_act = apply_mod_move.cause_act;
      return jsonb_build_object('move', existing, 'queued', false, 'existing', true);
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or data_exception then
      -- The guard's refusals and a malformed move (a cast, a null, a wrong type) are refusals: the filing it rode in on is not left open to pay for the call again. Anything
      -- else (a lock timeout, a deadlock, a failing trigger, a resource error) is not a verdict on the move, and raises: the visit stays open and the next run tries again.
      return jsonb_build_object('move', null, 'queued', false, 'reason', case when sqlstate in ('23514', '23502') then sqlerrm else 'the move is malformed' end);
  end;
  return jsonb_build_object('move', made, 'queued', true, 'existing', false) || case when trimmed = '{}'::jsonb then '{}'::jsonb else jsonb_build_object('trimmed', trimmed) end;
end $$;

-- apply_meeting, whole from 0495 (the latest): each move's place, and a bundle's for every part.
create or replace function apply_meeting(meeting bigint, payload jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  boss text := payload ->> 'boss';
  bal numeric;
  bal2 numeric;
  cap numeric := (payload ->> 'bank_cap')::numeric;
  returned numeric := 0;
  spent integer;
  handed integer := 0;
  hold interval := ((setting('structuralHoldHours')) #>> '{}')::numeric * interval '1 hour';
  mv jsonb;
  inh jsonb;
  due record;
  kind_row move_kinds%rowtype;
  live timestamptz;
  kept integer := 0;
  ended_n integer := 0;
  skipped integer := 0;
  nominated boolean := false;
  act_id uuid;
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  kept_moves jsonb := '[]';
  rules_skipped jsonb := '[]';
  machine_skipped jsonb := '[]';
  lasting_skipped jsonb := '[]';
  mlive timestamptz;
  mhours numeric;
  problem text;
  idx integer := 0;
  ord jsonb;
  planned jsonb := '[]';
  most integer;
  who text;
  bs uuid[];
  b text;
  bid uuid;
  claimed uuid[] := '{}';
  asked numeric;
  amount integer;
  line text;
  orders_skipped integer := 0;
  clamped integer := 0;
  trimmed integer := 0;
  planned_mods text[] := '{}';
  prev staff_orders%rowtype;
  at_order integer;
  room integer;
  check_at timestamptz;
  pat jsonb;
  pat_at timestamptz;
  pat_most integer;
  pat_floor integer;
  pat_counts integer[];
  pat_day integer;
  pat_n integer := 0;
  pat_skipped integer := 0;
  -- The season the meeting was held in, which is not the open one when the season turned between the meeting and this apply: the beat's events and the kinds it holds back are that season's.
  season_id bigint := coalesce(meeting_season(apply_meeting.meeting), (select x.id from seasons x where x.ends_at is null));
  held text[] := held_back_kinds(boss, coalesce(meeting_season(apply_meeting.meeting), (select x.id from seasons x where x.ends_at is null)));
  beats_played text[] := '{}';
  held_skipped jsonb := '[]';
  bundles_skipped jsonb := '[]';
  bnd jsonb;
  bpart jsonb;
  bidx integer := 0;
  bundle_id uuid;
  mp_place uuid;
  mp_dropped text;
  authored boolean;
  parts_n integer;
  charged integer;
  queued_n integer := 0;
  authored_most integer := coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'bundleAuthoredMostParts'), 8);
  composed_most integer := coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'bundleMostParts'), 4);
  hf_farewell text := nullif(btrim(coalesce(payload ->> 'farewell', ''), E' \t\n\r\f\v'), '');
  hf_note text := nullif(btrim(coalesce(payload ->> 'handoff', ''), E' \t\n\r\f\v'), '');
  hf_post_most integer := (select (s.value #>> '{}')::integer from settings s where s.key = 'postMaxLength');
  hf_trims jsonb := '[]';
  hf_skipped jsonb := '[]';
  pt jsonb;
  pt_line text;
  pt_n integer := 0;
  pt_skipped integer := 0;
  pt_trimmed integer := 0;
  rr jsonb := jsonb_build_object('spent', 0, 'rulings', '[]'::jsonb, 'skipped', '[]'::jsonb);
  -- The minutes (0439): the Boss's words on the meeting, posted as written; a blank one, or a value that is not text, is none.
  minutes_txt text := nullif(btrim(case when jsonb_typeof(payload -> 'minutes') = 'string' then payload ->> 'minutes' end, E' \t\n\r\f\v'), '');
  minutes_posted boolean := false;
  minutes_skipped text;
  minutes_trims jsonb := '[]';
  -- The recap (the arc announcements design, section 8): the outgoing Boss's in-character line on its season, at most 300 characters, kept like the farewell.
  hf_recap text := nullif(btrim(case when jsonb_typeof(payload -> 'recap') = 'string' then payload ->> 'recap' end, E' \t\n\r\f\v'), '');
  -- The announcements (the same design, sections 1 and 3): a beat the meeting plays by its bundle's entry is named here by its event key, with the arc_beat_events row it wrote.
  bkey text;
  played_play jsonb := '{}';
  ann jsonb;
  ann_key text;
  ann_beat text;
  ann_play bigint;
  ann_thread uuid;
  ann_act uuid;
  ann_title text;
  ann_body text;
  ann_pitch text;
  ann_push text;
  ann_repeatable boolean;
  ann_written jsonb := '[]';
  ann_skipped jsonb := '[]';
  ann_trims jsonb := '[]';
  -- The pitch (staff pitches, 0495): payload -> 'pitch', stored for this meeting or refused in words.
  pit jsonb := payload -> 'pitch';
  pit_staff text;
  pit_office text;
  pit_subject text;
  pit_board text;
  pit_kind text;
  pit_text text;
  pitch_result text := 'none';
begin
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.meeting.' || apply_meeting.meeting, 0));
  if not exists (select 1 from meetings x where x.id = apply_meeting.meeting) then
    raise exception 'there is no meeting %', apply_meeting.meeting using errcode = '22023';
  end if;
  if exists (select 1 from meetings x where x.id = apply_meeting.meeting and x.finished_at is not null) then
    return jsonb_build_object('status', 'already applied', 'meeting', apply_meeting.meeting);
  end if;
  if boss is null or boss is distinct from current_boss() then
    raise exception 'a meeting is the open season''s Boss''s; % is not (%)', boss, current_boss() using errcode = '22023';
  end if;
  if hold is null then raise exception 'a meeting needs structuralHoldHours, which this instance does not set' using errcode = '22023'; end if;
  -- The Boss's bank lock, in the order apply_boss_move takes them (every open meeting's, then the bank's): a turn's debit is made under it, so a meeting that begins after the turn looked reads the bank the turn left, and a turn that
  -- begins after this one waits for it, never the balance written over by a read taken earlier.
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.bank.' || boss, 0));
  bal := bank_now(boss, (payload ->> 'weekly_moves')::numeric, (payload ->> 'bank_cap')::numeric);
  if bal is null then raise exception 'a meeting names the phase''s weekly_moves and bank_cap' using errcode = '22023'; end if;
  -- The one lock order, before the first write: a lasting move queued, or a lasting move ended by an inheritance decision, writes places, and the Acts this answer writes (a move_keep, a move_end) are rows an
  -- admin's reversal waits for after it holds the key.
  if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(payload -> 'inherited') = 'array' then payload -> 'inherited' else '[]'::jsonb end) i where jsonb_typeof(i.value) = 'object')
     or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(payload -> 'moves') = 'array' then payload -> 'moves' else '[]'::jsonb end) m
                join move_kinds k on k.key = m.value ->> 'kind' where k.lasting)
     or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(payload -> 'bundles') = 'array' then payload -> 'bundles' else '[]'::jsonb end) b,
                     jsonb_array_elements(case when jsonb_typeof(b.value -> 'parts') = 'array' then b.value -> 'parts' else '[]'::jsonb end) p
                join move_kinds k on k.key = p.value ->> 'kind' where k.lasting)
     or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(payload -> 'requests') = 'array' then payload -> 'requests' else '[]'::jsonb end) r
                join move_kinds k on k.key = r.value #>> '{move,kind}' where k.lasting) then
    perform lock_thread_places();
  end if;

  -- The moves: a kind outside the catalog raises; a rule the queue would refuse is skipped and recorded, and costs nothing.
  for mv in select value from jsonb_array_elements(coalesce(payload -> 'moves', '[]')) loop
    idx := idx + 1;
    select * into kind_row from move_kinds k where k.key = mv ->> 'kind';
    if not found then raise exception 'there is no move kind "%"', mv ->> 'kind' using errcode = '23514'; end if;
    -- A kind the Boss does not use yet (its persona holds it back until a beat unlocks, 0333) is skipped and recorded, and costs nothing: the engine drops it too, and the database holds the line.
    if kind_row.key = any (held) then
      held_skipped := held_skipped || jsonb_build_array(jsonb_build_object('index', idx - 1, 'kind', kind_row.key));
      continue;
    end if;
    if kind_row.key = 'setRule' then
      problem := rule_params_problem(mv -> 'params');
      if problem is null then
        problem := rule_conflict(nullif(mv #>> '{params,board}', '')::uuid, mv #>> '{params,predicate}', nullif(mv #> '{params,param}', 'null'::jsonb));
      end if;
      if problem is not null then
        rules_skipped := rules_skipped || jsonb_build_array(jsonb_build_object('index', idx - 1, 'why', problem));
        continue;
      end if;
    end if;
    -- A machine move the queue's guard would refuse for its params, its demand or its bounds (the guard's own predicate, machine_move_problem without the machine as it is
    -- at landing) is skipped and recorded, and costs nothing: one bad machine move never fails the whole answer, as a bad rule does not.
    if kind_row.key in ('pullSlot', 'repriceSlot', 'flashSale') then
      problem := null;
      begin
        mlive := greatest((mv ->> 'go_live_at')::timestamptz, now());
        mhours := case when jsonb_typeof(mv -> 'expires_in_hours') = 'number' then (mv ->> 'expires_in_hours')::numeric end;
        problem := machine_move_problem(kind_row.key,
          case when jsonb_typeof(mv #> '{params,slot}') = 'string' then jsonb_set(mv -> 'params', '{slot}', to_jsonb(lower(mv #>> '{params,slot}'))) else mv -> 'params' end,
          mv -> 'demand', mlive, case when mhours is not null then mlive + mhours * interval '1 hour' end, false);
        if problem is null and mv -> 'demand' is not null and jsonb_typeof(mv -> 'demand') <> 'null' then
          if not exists (select 1 from demand_kinds d where d.key = mv #>> '{demand,kind}') then problem := 'there is no such demand kind';
          else problem := demand_params_problem(mv -> 'demand'); end if;
        end if;
      exception when others then
        problem := 'the move is malformed';
      end;
      if problem is not null then
        machine_skipped := machine_skipped || jsonb_build_array(jsonb_build_object('index', idx - 1, 'why', problem));
        continue;
      end if;
    end if;
    -- The three lasting board moves the queue would refuse (what they name is not there, a board is closed, a merge would make a cycle, a demand a lasting move cannot carry) are skipped
    -- and recorded, and cost nothing, as a machine move is: one bad one never fails the whole answer.
    if kind_row.key in ('createBoard', 'moveThread', 'mergeBoard') then
      problem := null;
      begin
        if mv -> 'demand' is not null and jsonb_typeof(mv -> 'demand') <> 'null' then problem := 'a lasting move carries no demand';
        else problem := lasting_move_problem(kind_row.key, mv -> 'params'); end if;
      exception when others then
        problem := 'the move is malformed';
      end;
      if problem is not null then
        lasting_skipped := lasting_skipped || jsonb_build_array(jsonb_build_object('index', idx - 1, 'why', problem));
        continue;
      end if;
    end if;
    kept_moves := kept_moves || jsonb_build_array(mv);
  end loop;
  spent := jsonb_array_length(kept_moves);

  -- The orders: validated into a plan, so nothing is written before the bank has agreed.
  if jsonb_typeof(payload -> 'orders') = 'array' and jsonb_array_length(payload -> 'orders') > 0 then
    most := (setting('modBots') ->> 'allowanceMost')::integer;
    if most is null then raise exception 'orders need the setting modBots, which this instance does not set' using errcode = '22023'; end if;
    for ord in select value from jsonb_array_elements(payload -> 'orders') loop
      who := ord ->> 'mod';
      if jsonb_typeof(ord) is distinct from 'object' or who is null or who = any (planned_mods) or not exists (select 1 from staff_now n where n.staff = who) then
        orders_skipped := orders_skipped + 1;
        continue;
      end if;
      bs := '{}';
      for b in select t.v from jsonb_array_elements_text(case when jsonb_typeof(ord -> 'boards') = 'array' then ord -> 'boards' else '[]'::jsonb end) with ordinality t(v, n) order by t.n loop
        if b ~* uuid_re then
          bid := lower(b)::uuid;
          if exists (select 1 from boards x where x.id = bid and not x.is_system) and bid <> all (claimed) and bid <> all (bs) then bs := bs || bid; end if;
        end if;
      end loop;
      claimed := claimed || bs;
      asked := case when jsonb_typeof(ord -> 'allowance') = 'number' then floor((ord ->> 'allowance')::numeric) else 0 end;
      amount := greatest(0, least(asked, most));
      if amount is distinct from asked then clamped := clamped + 1; end if;
      line := left(btrim(coalesce(ord ->> 'order', ''), E' \t\n\r\f\v'), 200);
      -- A blank line is no instruction: the Mod keeps the one it had.
      if line = '' then line := coalesce((select x.order_line from staff_orders x where x.staff = who order by x.id desc limit 1), ''); end if;
      planned := planned || jsonb_build_array(jsonb_build_object('mod', who, 'boards', to_jsonb(bs), 'order', line, 'allowance', amount));
      planned_mods := planned_mods || who;
      handed := handed + amount;
    end loop;
  end if;

  -- What the Mods did not spend goes back, never above the cap: one lock per persona with an order, in key order, so a Mod's move queued at the same
  -- moment is either counted here or counted against the new order, never both and never neither.
  for who in select distinct o.staff from staff_orders o order by o.staff loop
    perform pg_advisory_xact_lock(hashtextextended('kayfabb.allowance.' || who, 0));
    returned := returned + order_unspent(who);
  end loop;
  -- What was added is what the cap allowed, and that is what is recorded.
  bal2 := least(cap, bal + returned);
  returned := greatest(0, bal2 - bal);
  -- The Boss's own moves are its own: they must be paid, else this raises, as it always has. The allowances are what is left. A Mod that queued between the
  -- meeting's read and this apply spent some of what the answer counted on; the answer is not failed for it: the allowances are trimmed from the last
  -- order backward to the bank, and the trims are recorded.
  -- The bundles (fangame split design, sections 2, 5 and 9), each all or nothing: its parts are queued under one bundle id and one name, in the order sent (a role names an earlier part), and a
  -- beat's bundle writes `played` with it. An authored bundle (it names a beat of this Boss's that is unlocked and unplayed) costs the bank nothing; a bundle of the Boss's own costs one move a part
  -- and holds at most bundleMostParts, none of a kind held back. A beat with no bundle has no parts and is played by being named. A bundle the queue would refuse (the guard raises), a beat
  -- that is not unlocked and a bank that cannot pay are each skipped and recorded, with the reason: one bad bundle never fails the whole answer. The guard still holds every part.
  for bnd in select value from jsonb_array_elements(case when jsonb_typeof(payload -> 'bundles') = 'array' then payload -> 'bundles' else '[]'::jsonb end) loop
    bidx := bidx + 1;
    begin
      if jsonb_typeof(bnd) is distinct from 'object' or jsonb_typeof(bnd -> 'parts') is distinct from 'array' then
        raise exception 'a bundle is {name, beat, parts}' using errcode = '22023';
      end if;
      authored := jsonb_typeof(bnd -> 'beat') = 'string';
      parts_n := jsonb_array_length(bnd -> 'parts');
      if authored then
        -- The Boss's own beat, or an aftermath beat of the predecessor that seated it (by its plain key or after:<predecessor>:<key>), recorded under its event key.
        bkey := arc_beat_key(boss, season_id, bnd ->> 'beat');
        if bkey is null then
          raise exception 'the beat "%" is not this Boss''s', bnd ->> 'beat' using errcode = '22023';
        end if;
        if arc_latest_states(boss, season_id) ->> bkey is distinct from 'unlocked' then
          raise exception 'the beat "%" is not unlocked, or has been played', bnd ->> 'beat' using errcode = '22023';
        end if;
        if parts_n > authored_most then raise exception 'an authored bundle holds at most % parts', authored_most using errcode = '22023'; end if;
        charged := 0;
      else
        if parts_n < 1 then raise exception 'a bundle of the Boss''s own has at least one part' using errcode = '22023'; end if;
        if parts_n > composed_most then raise exception 'a bundle of the Boss''s own holds at most % parts', composed_most using errcode = '22023'; end if;
        if spent + parts_n > floor(bal2) then raise exception 'the bank cannot pay for % parts', parts_n using errcode = '23514'; end if;
        charged := parts_n;
      end if;
      if parts_n > 0 and btrim(coalesce(bnd ->> 'name', '')) = '' then raise exception 'a bundle has a name' using errcode = '22023'; end if;
      bundle_id := case when parts_n > 0 then gen_random_uuid() end;
      -- The bundle's place (move places design, section 2) applies to every part and a part's own is not read; a beat the bundle plays is announced on the staff's board, so its place is dropped.
      select r.place, r.dropped into mp_place, mp_dropped from move_place_read(bnd -> 'place', authored) r;
      for bpart in select value from jsonb_array_elements(bnd -> 'parts') loop
        select * into kind_row from move_kinds k where k.key = bpart ->> 'kind';
        if not found then raise exception 'there is no move kind "%"', bpart ->> 'kind' using errcode = '23514'; end if;
        if not authored and kind_row.key = any (held) then raise exception 'the kind % is held back', kind_row.key using errcode = '23514'; end if;
        live := greatest((bpart ->> 'go_live_at')::timestamptz, now());
        if kind_row.structural then live := greatest(live, now() + hold); end if;
        insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural, bundle, bundle_name, role, place, place_dropped)
        values (apply_meeting.meeting, boss, kind_row.key, bpart -> 'params', bpart -> 'demand', bpart ->> 'why', live,
          live + coalesce((bpart ->> 'expires_in_hours')::numeric, 0) * interval '1 hour', kind_row.structural, bundle_id, left(bnd ->> 'name', 120), nullif(bpart ->> 'role', ''), mp_place, mp_dropped);
      end loop;
      if authored then
        insert into arc_beat_events (season, staff, beat, event, bundle) values (season_id, boss, bkey, 'played', bundle_id) returning id into ann_play;
        played_play := played_play || jsonb_build_object(bkey, ann_play);
        beats_played := beats_played || (bnd ->> 'beat');
      end if;
      spent := spent + charged;
      queued_n := queued_n + parts_n;
    exception when others then
      bundles_skipped := bundles_skipped || jsonb_build_array(jsonb_build_object('index', bidx - 1, 'name', bnd ->> 'name', 'why', left(sqlerrm, 300)));
    end;
  end loop;

  -- The announcements (arc_announcements, above): for a beat this meeting played, a staff thread opened by the Boss, its post at seq 1, the pin and the row, together in one sub-block, so a failure leaves none of them and
  -- never fails the answer. A beat the meeting did not play (no bundle entry names it, or its bundle was refused above, which writes no `played` event) is skipped with the beat named. A pitch and a push over their bounds
  -- are cut and the trim recorded. An applied meeting returned at the top, so a repeat writes nothing; a play has one announcement (the table's unique index) besides.
  for ann in select value from jsonb_array_elements(case when jsonb_typeof(payload -> 'announcements') = 'array' then payload -> 'announcements' else '[]'::jsonb end) loop
    ann_beat := case when jsonb_typeof(ann) = 'object' and jsonb_typeof(ann -> 'beat') = 'string' then ann ->> 'beat' end;
    begin
      if ann_beat is null then raise exception 'an announcement is {beat, title, body, pitch, push}' using errcode = '22023'; end if;
      ann_key := arc_beat_key(boss, season_id, ann_beat);
      if ann_key is null or not (played_play ? ann_key) then
        raise exception 'the beat "%" is not played in this meeting', ann_beat using errcode = '22023';
      end if;
      ann_play := (played_play ->> ann_key)::bigint;
      ann_title := btrim(case when jsonb_typeof(ann -> 'title') = 'string' then ann ->> 'title' else '' end, E' \t\n\r\f\v');
      ann_body := btrim(case when jsonb_typeof(ann -> 'body') = 'string' then ann ->> 'body' else '' end, E' \t\n\r\f\v');
      ann_pitch := btrim(case when jsonb_typeof(ann -> 'pitch') = 'string' then ann ->> 'pitch' else '' end, E' \t\n\r\f\v');
      ann_push := btrim(case when jsonb_typeof(ann -> 'push') = 'string' then ann ->> 'push' else '' end, E' \t\n\r\f\v');
      if ann_body = '' then raise exception 'an announcement has a body' using errcode = '22023'; end if;
      if hf_post_most is not null and char_length(ann_body) > hf_post_most then
        ann_trims := ann_trims || jsonb_build_array(jsonb_build_object('path', 'announcements.' || ann_key || '.body', 'predicate', 'maxLength(' || hf_post_most || ')', 'before', char_length(ann_body), 'after', hf_post_most));
        ann_body := left(ann_body, hf_post_most);
      end if;
      if char_length(ann_pitch) > 200 then
        ann_trims := ann_trims || jsonb_build_array(jsonb_build_object('path', 'announcements.' || ann_key || '.pitch', 'predicate', 'maxLength(200)', 'before', char_length(ann_pitch), 'after', 200));
        ann_pitch := left(ann_pitch, 200);
      end if;
      if char_length(ann_push) > 300 then
        ann_trims := ann_trims || jsonb_build_array(jsonb_build_object('path', 'announcements.' || ann_key || '.push', 'predicate', 'maxLength(300)', 'before', char_length(ann_push), 'after', 300));
        ann_push := left(ann_push, 300);
      end if;
      select coalesce((b.value ->> 'repeatable')::boolean, false) into ann_repeatable from persona_arcs a, jsonb_array_elements(a.beats) b where a.staff = boss and b.value ->> 'key' = ann_key;
      ann_thread := open_staff_thread(boss, ann_title);
      ann_act := (write_staff_act(boss, 'post', ann_thread, null, jsonb_build_object('body', ann_body)) ->> 'id')::uuid;
      insert into staff_pin_events (thread, season, event) values (ann_thread, season_id, 'pinned');
      insert into arc_announcements (season, staff, beat, thread, act, title, pitch, push, play, repeatable)
      values (season_id, boss, ann_key, ann_thread, ann_act, (select t.title from threads t where t.id = ann_thread), ann_pitch, ann_push, ann_play, coalesce(ann_repeatable, false));
      ann_written := ann_written || jsonb_build_array(jsonb_build_object('beat', ann_key, 'thread', ann_thread));
    exception when others then
      ann_skipped := ann_skipped || jsonb_build_array(jsonb_build_object('beat', ann_beat, 'why', left(sqlerrm, 300)));
    end;
  end loop;

  if spent > floor(bal2) then
    raise exception 'the moves cost % and the bank holds %', spent, bal2 using errcode = '23514';
  end if;
  -- The requests the answer ruled on (the staff requests design, section 3): paid from what the bank can still pay after the Boss's own moves and its bundle, before the allowances (the engine counts them in the same order), and
  -- each a row of its own with the Boss's move queued under this meeting. requests_ruled never touches move_bank: what it spent is charged with the rest, in the one write of the balance below.
  if jsonb_typeof(payload -> 'requests') = 'array' then
    rr := requests_ruled(apply_meeting.meeting, payload -> 'requests', floor(bal2)::integer - spent);
    spent := spent + (rr ->> 'spent')::integer;
  end if;
  room := floor(bal2)::integer - spent;
  at_order := jsonb_array_length(planned);
  while handed > room and at_order > 0 loop
    amount := (planned -> (at_order - 1) ->> 'allowance')::integer;
    if amount > 0 then
      asked := least(amount, handed - room);
      planned := jsonb_set(planned, array[(at_order - 1)::text, 'allowance'], to_jsonb(amount - asked::integer));
      handed := handed - asked::integer;
      trimmed := trimmed + 1;
    end if;
    at_order := at_order - 1;
  end loop;

  for mv in select value from jsonb_array_elements(kept_moves) loop
    select * into kind_row from move_kinds k where k.key = mv ->> 'kind';
    live := greatest((mv ->> 'go_live_at')::timestamptz, now());
    if kind_row.structural then live := greatest(live, now() + hold); end if;
    -- A favor's check must fall between its go-live and its expiry as the queue lands them; the answer set it from the meeting's clock, so one that no longer does is
    -- moved to half the favor's life from its go-live.
    if kind_row.key = 'conferGroup' and mv #> '{params,checkAt}' is not null then
      begin
        check_at := (mv #>> '{params,checkAt}')::timestamptz;
      exception when others then
        check_at := null;
      end;
      if check_at is null or check_at <= live or check_at >= live + ((mv ->> 'expires_in_hours')::numeric * interval '1 hour') then
        mv := jsonb_set(mv, '{params,checkAt}', to_jsonb(to_char((live + ((mv ->> 'expires_in_hours')::numeric * interval '30 minutes')) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
      end if;
    end if;
    select r.place, r.dropped into mp_place, mp_dropped from move_place_read(mv -> 'place', kind_row.key = 'nameSuccessor') r;
    insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural, line, place, place_dropped)
    values (apply_meeting.meeting, boss, kind_row.key, mv -> 'params', mv -> 'demand', mv ->> 'why', live,
      live + ((mv ->> 'expires_in_hours')::numeric * interval '1 hour'), kind_row.structural, left(nullif(btrim(mv ->> 'line', E' \t\n\r\f\v'), ''), 280), mp_place, mp_dropped);
  end loop;

  -- The successor: queued beside the moves, not among them, and not charged to the bank.
  if jsonb_typeof(payload -> 'successor') = 'object' then
    select * into kind_row from move_kinds k where k.key = 'nameSuccessor';
    if found and jsonb_typeof(payload #> '{successor,boss}') = 'string' and (payload #>> '{successor,boss}') = any (boss_roster()) and (payload #>> '{successor,boss}') <> boss then
      insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural)
      values (apply_meeting.meeting, boss, 'nameSuccessor', jsonb_build_object('boss', payload #>> '{successor,boss}'), null,
        left(coalesce(nullif(payload #>> '{successor,why}', ''), 'No reason given.'), 200), now() + hold, null, kind_row.structural);
      nominated := true;
    else
      skipped := skipped + 1;
    end if;
  end if;

  -- The inheritance review: what the answer names must be among the moves due now; the rest is dropped. Each is answered at most once.
  for inh in select value from jsonb_array_elements(case when jsonb_typeof(payload -> 'inherited') = 'array' then payload -> 'inherited' else '[]'::jsonb end) loop
    act_id := case when (inh ->> 'move_act') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (inh ->> 'move_act')::uuid end;
    select * into due from inheritance_due(boss, 100) d where d.act = act_id;
    -- An answer with no decision (null in the test) is no decision: skipped, never read as "end".
    if act_id is null or not found or not coalesce((inh ->> 'decision') in ('keep', 'end'), false) then
      skipped := skipped + 1;
    elsif inh ->> 'decision' = 'keep' then
      perform write_staff_act(boss, 'move_keep', due.thread, due.act, '{}'::jsonb);
      kept := kept + 1;
    elsif inh ->> 'decision' = 'end' then
      if (end_move(due.act, 'superseded', 'boss') ->> 'ended')::boolean then perform say_move_end(due.act, 'superseded'); ended_n := ended_n + 1; end if;
    end if;
  end loop;

  -- The farewell and the handoff (0337), kept only from a meeting within farewellWindowHours of the season's end: the engine's repair already dropped them from any other, and the database holds
  -- the same line. Each is trimmed to its bound (the farewell to postMaxLength, the note to 2000) and the trim is recorded, never a lost answer. A blank one is none; a meeting that gives neither
  -- writes no row, so an earlier meeting's words are not displaced by silence. A new row is the latest of its season, and the ones before it stay.
  if hf_farewell is not null or hf_note is not null or hf_recap is not null then
    if not in_farewell_window() then
      hf_skipped := jsonb_build_array(jsonb_build_object('why', 'inFarewellWindow'));
    else
      if hf_farewell is not null and hf_post_most is not null and char_length(hf_farewell) > hf_post_most then
        hf_trims := hf_trims || jsonb_build_array(jsonb_build_object('path', 'farewell', 'predicate', 'maxLength(' || hf_post_most || ')', 'before', char_length(hf_farewell), 'after', hf_post_most));
        hf_farewell := left(hf_farewell, hf_post_most);
      end if;
      if hf_note is not null and char_length(hf_note) > 2000 then
        hf_trims := hf_trims || jsonb_build_array(jsonb_build_object('path', 'handoff', 'predicate', 'maxLength(2000)', 'before', char_length(hf_note), 'after', 2000));
        hf_note := left(hf_note, 2000);
      end if;
      if hf_recap is not null and char_length(hf_recap) > 300 then
        hf_trims := hf_trims || jsonb_build_array(jsonb_build_object('path', 'recap', 'predicate', 'maxLength(300)', 'before', char_length(hf_recap), 'after', 300));
        hf_recap := left(hf_recap, 300);
      end if;
      -- What this meeting leaves out stands as the latest row had it: a later meeting that writes only a note does not take the farewell back, nor one that writes only a farewell the note; the recap stands likewise.
      insert into handoffs (season, staff, meeting, farewell, note, recap)
      select season_id, boss, apply_meeting.meeting, coalesce(hf_farewell, x.farewell), coalesce(hf_note, x.note, ''), coalesce(hf_recap, x.recap)
      from (select 1) one left join handoffs_latest x on x.season = season_id and x.staff = boss;
    end if;
  end if;

  -- An answer that left a persona with an order out carries it forward only while the persona is on staff (staff_now: an order ends with the office, the
  -- excerpts-and-orders design, section 2): its beat (less what another order claimed) and its line, with an allowance of 0, because what it had was returned above.
  -- A persona off staff (a Boss, or a Mod moved off) is carried nothing: if its latest row still holds a line, a beat or an allowance, one blank row with 0 ends it (the allowance is
  -- returned above once, and a Mod that comes back has no order until a meeting gives it one), and once the latest row is blank no row is written. After this meeting every
  -- persona on staff with an order has its latest from it.
  for ord in select value from jsonb_array_elements(planned) loop
    insert into staff_orders (meeting, staff, boards, order_line, allowance)
    values (apply_meeting.meeting, ord ->> 'mod', array(select jsonb_array_elements_text(ord -> 'boards'))::uuid[], ord ->> 'order', (ord ->> 'allowance')::integer);
  end loop;
  for who in
    select distinct o.staff from staff_orders o
    where o.meeting <> apply_meeting.meeting and o.staff <> all (planned_mods) order by o.staff
  loop
    select * into prev from staff_orders o where o.staff = who and o.meeting <> apply_meeting.meeting order by o.id desc limit 1;
    if exists (select 1 from staff_now n where n.staff = who) then
      insert into staff_orders (meeting, staff, boards, order_line, allowance)
      values (apply_meeting.meeting, who, array(select x from unnest(prev.boards) x where x <> all (claimed)), prev.order_line, 0);
    elsif prev.order_line <> '' or prev.allowance > 0 or prev.boards <> '{}' then
      insert into staff_orders (meeting, staff, boards, order_line, allowance)
      values (apply_meeting.meeting, who, '{}', '', 0);
    end if;
  end loop;

  -- The patrols the answer scheduled, kept on the meeting record by meet/core.ts (its repair already dropped a Mod off staff and moved a time into the days until the next meeting); the database holds the same line whatever the caller sent. Each time
  -- is clamped to now + `meetingFloorDays` days, and a day (24 hours from the meeting, the last one taking whatever was clamped into it) keeps at most `patrolsPerDay` patrols: the rest are cut from the end. A meeting held sooner than the floor
  -- replaces the patrols of this one that have not run (claim_patrol takes only the newest ok meeting's). Written once with the meeting: a retry finds the meeting closed above, and (meeting, n) is unique besides.
  pat_most := coalesce((select (s.value ->> 'patrolsPerDay')::integer from settings s where s.key = 'modBots'), 0);
  pat_floor := greatest(coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'meetingFloorDays'), 1), 1);
  pat_counts := array_fill(0, array[pat_floor]);
  if jsonb_typeof(payload #> '{record,patrols}') = 'array' then
    for pat in select value from jsonb_array_elements(payload #> '{record,patrols}') loop
      pat_at := null;
      begin
        pat_at := (pat ->> 'at')::timestamptz;
      exception when others then pat_at := null;
      end;
      if jsonb_typeof(pat) is distinct from 'object' or pat_at is null or jsonb_typeof(pat -> 'mod') is distinct from 'string'
         or not exists (select 1 from staff_now n where n.staff = pat ->> 'mod') then
        pat_skipped := pat_skipped + 1;
        continue;
      end if;
      pat_at := least(greatest(pat_at, now()), now() + pat_floor * interval '1 day');
      pat_day := least(floor(extract(epoch from (pat_at - now())) / 86400)::integer, pat_floor - 1);
      if pat_counts[pat_day + 1] >= pat_most then pat_skipped := pat_skipped + 1; continue; end if;
      pat_counts[pat_day + 1] := pat_counts[pat_day + 1] + 1;
      pat_n := pat_n + 1;
      insert into patrols (meeting, n, staff, at)
      values (apply_meeting.meeting, pat_n, pat ->> 'mod', pat_at)
      on conflict on constraint patrols_meeting_n_key do nothing;
    end loop;
  end if;

  -- The talking points the answer wrote (meet/core.ts repaired them: a persona that posts, once each, a line cut at a word to 200 characters, a blank one dropped); the database holds the same line whatever the caller sent. A key
  -- that is not a persona in a posting office (the Boss, a Mod or a member: not benched, not waiting), a second line for one key, a blank line and anything that is not an object are skipped and counted; a line over 200
  -- characters is cut and counted. They are written with the orders in this transaction, once: a retry finds the meeting closed above, and (meeting, staff) is unique besides.
  if jsonb_typeof(payload -> 'points') = 'array' then
    for pt in select value from jsonb_array_elements(payload -> 'points') loop
      pt_line := case when jsonb_typeof(pt) = 'object' and jsonb_typeof(pt -> 'line') = 'string' then nullif(btrim(pt ->> 'line', E' \t\n\r\f\v'), '') end;
      if pt_line is null or jsonb_typeof(pt -> 'staff') is distinct from 'string'
         or not exists (select 1 from staff_office_now o where o.staff = pt ->> 'staff' and o.office in ('boss', 'mod', 'member')) then
        pt_skipped := pt_skipped + 1;
        continue;
      end if;
      if char_length(pt_line) > 200 then pt_line := left(pt_line, 200); pt_trimmed := pt_trimmed + 1; end if;
      insert into staff_points (meeting, staff, line) values (apply_meeting.meeting, pt ->> 'staff', pt_line) on conflict on constraint staff_points_meeting_staff_key do nothing;
      if found then pt_n := pt_n + 1; else pt_skipped := pt_skipped + 1; end if;
    end loop;
  end if;

  -- The minutes, after the moves are queued: the Boss's post in the season's Staff Meetings thread, within postMaxLength (the engine already trimmed them to its own bound). An applied meeting returned above, so a retry never posts them again.
  if minutes_txt is not null then
    if hf_post_most is not null and char_length(minutes_txt) > hf_post_most then
      minutes_trims := jsonb_build_array(jsonb_build_object('path', 'minutes', 'predicate', 'maxLength(' || hf_post_most || ')', 'before', char_length(minutes_txt), 'after', hf_post_most));
      minutes_txt := left(minutes_txt, hf_post_most);
    end if;
    -- The minutes are words that decide nothing: a thread the instance has no word for, a benched Boss or a Boss locked out of the thread must not fail a meeting whose paid answer is
    -- being applied. The sub-block rolls back its own thread insert and season update, and the record says why (as `bundlesSkipped` does).
    begin
      perform write_staff_act(boss, 'post', meetings_thread(season_id), null, jsonb_build_object('body', minutes_txt));
      minutes_posted := true;
    exception when others then
      minutes_skipped := left(sqlerrm, 300);
    end;
  end if;

  insert into move_bank (staff, balance, as_of) values (boss, bal2 - spent - handed, now())
  on conflict (staff) do update set balance = excluded.balance, as_of = excluded.as_of;
  perform close_meeting(apply_meeting.meeting, 'ok', null, bal, bal2 - spent - handed,
    coalesce(payload -> 'record', '{}') || jsonb_build_object(
      'handover', jsonb_build_object('kept', kept, 'ended', ended_n, 'skipped', skipped, 'nominated', nominated),
      'allowances', jsonb_build_object('returned', returned, 'handed', handed, 'orders', jsonb_array_length(planned), 'skipped', orders_skipped, 'clamped', clamped, 'trimmed', trimmed),
      'rulesSkipped', rules_skipped,
      'machineSkipped', machine_skipped,
      'lastingSkipped', lasting_skipped,
      -- What was actually played (0335): the engine's `beatsDefaulted` and its `playedWithDefaults` trims say what it meant to play, and are kept only for the beats this transaction played.
      'beatsPlayed', to_jsonb(beats_played),
      'beatsDefaulted', coalesce((select jsonb_agg(d.k) from jsonb_array_elements_text(case when jsonb_typeof(payload #> '{record,beatsDefaulted}') = 'array' then payload #> '{record,beatsDefaulted}' else '[]'::jsonb end) d(k) where d.k = any (beats_played)), '[]'::jsonb),
      'trims', coalesce((select jsonb_agg(x.t order by x.n) from jsonb_array_elements(case when jsonb_typeof(payload #> '{record,trims}') = 'array' then payload #> '{record,trims}' else '[]'::jsonb end) with ordinality x(t, n)
                         where not (x.t ->> 'predicate' = 'playedWithDefaults' and not ((regexp_replace(coalesce(x.t ->> 'path', ''), '^beats\.', '')) = any (beats_played)))), '[]'::jsonb),
      'heldBackSkipped', held_skipped,
      'bundlesSkipped', bundles_skipped,
      'handoffTrims', hf_trims,
      'handoffSkipped', hf_skipped,
      'announcementsWritten', ann_written,
      'announcementsSkipped', ann_skipped,
      'announcementsTrims', ann_trims,
      'minutesTrims', minutes_trims,
      'minutesPosted', minutes_posted,
      'minutesSkipped', to_jsonb(minutes_skipped),
      'patrolsWritten', jsonb_build_object('written', pat_n, 'skipped', pat_skipped),
      'pointsWritten', jsonb_build_object('written', pt_n, 'skipped', pt_skipped, 'trimmed', pt_trimmed),
      'requestsRuled', jsonb_build_object('ruled', jsonb_array_length(rr -> 'rulings'), 'spent', rr -> 'spent', 'skipped', rr -> 'skipped')));
  -- The pitch (staff pitches, 0495): every open pitch of another meeting lapses first, then the one this meeting asks for is stored when the persona may post, the subject is not blank and the week has one left.
  update staff_pitches sp set state = 'lapsed', why = 'the next meeting came before it was written', ended_at = now() where sp.state = 'open' and sp.meeting <> apply_meeting.meeting;
  if pit is not null and jsonb_typeof(pit) <> 'null' then
    pit_staff := case when jsonb_typeof(pit) = 'object' and jsonb_typeof(pit -> 'staff') = 'string' then pit ->> 'staff' end;
    pit_subject := case when jsonb_typeof(pit) = 'object' and jsonb_typeof(pit -> 'subject') = 'string' then left(btrim(pit ->> 'subject', E' \t\n\r\f\v'), 200) end;
    select o.office into pit_office from staff_office_now o where o.staff = pit_staff;
    if jsonb_typeof(pit) <> 'object' then
      pitch_result := 'refused: the pitch is not an object';
    elsif pit_office is null then
      pitch_result := 'refused: there is no such persona';
    elsif pit_office not in ('boss', 'mod', 'member') then
      pitch_result := 'refused: the persona is not in an office that posts (' || pit_office || ')';
    elsif pit_subject is null or pit_subject = '' then
      pitch_result := 'refused: the pitch has no subject';
    elsif pitches_left(now()) <= 0 then
      pitch_result := 'refused: no pitch is left this week';
    else
      pit_board := case when jsonb_typeof(pit -> 'board') = 'string' then pit ->> 'board' else '' end;
      if not exists (select 1 from jsonb_array_elements(pitch_boards()) pb where pb ->> 'slug' = pit_board) then pit_board := ''; end if;
      pit_text := case when jsonb_typeof(pit -> 'source_text') = 'string' then left(btrim(pit ->> 'source_text', E' \t\n\r\f\v'), 300) end;
      pit_kind := case when jsonb_typeof(pit -> 'source_kind') = 'string' and pit ->> 'source_kind' in ('feed', 'day') then pit ->> 'source_kind' end;
      if pit_kind is null or pit_text is null or pit_text = '' then pit_kind := null; pit_text := null; end if;
      insert into staff_pitches (meeting, staff, board, subject, interest, source_kind, source_text)
      values (apply_meeting.meeting, pit_staff, pit_board, pit_subject,
        case when jsonb_typeof(pit -> 'interest') = 'string' then left(btrim(pit ->> 'interest', E' \t\n\r\f\v'), 120) else '' end, pit_kind, pit_text);
      pitch_result := 'stored';
    end if;
  end if;
  return jsonb_build_object('status', 'applied', 'meeting', apply_meeting.meeting, 'queued', jsonb_array_length(kept_moves) + queued_n, 'beats_played', to_jsonb(beats_played), 'bank_before', bal, 'bank_after', bal2 - spent - handed,
    'returned', returned, 'handed', handed, 'requests', rr -> 'rulings', 'pitch', pitch_result);
end $$;

-- system_tick, whole from 0493 (the latest): a landing move with a place of its own lands there.
create or replace function system_tick() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  enabled boolean := coalesce((select s.value = 'true'::jsonb from settings s where s.key = 'systemEnabled'), false);
  check_every interval := make_interval(mins => coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'demandCheckMinutes'), 5));
  cap integer := coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'demandChecksPerTick'), 40);
  budget_ends timestamptz := clock_timestamp() + make_interval(secs => coalesce(nullif(current_setting('kayfabb.tick_budget_seconds', true), '')::numeric, 20));
  due record;
  inforce record;
  written uuid;
  why text;
  clash text;
  ended_by text;
  counted jsonb;
  expires timestamptz;
  did_end boolean;
  landed integer := 0;
  met integer := 0;
  expired integer := 0;
  failed integer := 0;
  unmet integer := 0;
  arcs integer := 0;
  awards_failed integer := 0;
  checked integer := 0;
  out_of_time boolean := false;
  superseded integer := 0;
  filed integer := 0;
  tries integer;
  late record;
  check_at timestamptz;
  filing_grace interval := make_interval(mins => coalesce((select (s.value #>> '{filingGraceMinutes}')::integer from settings s where s.key = 'modBots'), 10));
  boss text := current_boss();
  -- The instant the open season's Boss was seated: the latest Boss-changing handover of the open season (a departure's included), else the season's start.
  handed timestamptz := coalesce((select h.at from season_boss_changes h join seasons x on x.id = h.season and x.ends_at is null order by h.landed_at desc, h.handover desc limit 1),
                                  (select x.starts_at from seasons x where x.ends_at is null));
  grace interval := make_interval(days => coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'inheritanceGraceDays'), 3));
  first_before uuid;
  was record;
  dep record;
  lp jsonb;
  rk text;
  resolved uuid;
  lapsed_n integer := 0;
  rq record;
  asked record;
  owed_late record;
  owed_error text;
  owed_paid integer := 0;
  rq_public boolean;
  mt uuid;
  ann_mt uuid;
  ann_why text;
  place_mt uuid;
  place_why text;
  act_p jsonb;
  quiz_grace interval := make_interval(mins => coalesce((select (s.value ->> 'quizWriteMinutes')::integer from settings s where s.key = 'modBots'), 15));
  quiz_late record;
  quiz_bank jsonb;
  quiz_banked integer := 0;
  conc_grace interval := make_interval(mins => coalesce((select (s.value ->> 'concessionWriteMinutes')::integer from settings s where s.key = 'modBots'), 15));
  conc_late record;
  conc_lapsed integer := 0;
  ban_late record;
  ban_lapsed integer := 0;
  -- Owed concessions and ban entries are read from the open sets (concessions_owed_open, bans_owed_open), which hold only what is unpaid and have no age bound: no debt is too old to be paid, and a paid one leaves the set.
  posted_now jsonb;
begin
  if not pg_try_advisory_xact_lock(hashtext('kayfabb.system_tick')) then return jsonb_build_object('skipped', true); end if;

  -- The one lock order (0339): the global place key before anything is written. A lasting move due to land, or one in force that this tick may end (an expiry, a demand met, a superseded one), writes places, so
  -- the key is taken first. A landing move also opens a thread of its own on the system board and writes its Act into it, a thread no one else holds until the tick commits; an admin's reversal takes the key
  -- and only then writes its end into the move's thread. A non-lasting landing therefore has no row a reversal waits for, and the key is needed only where a lasting move is due or in force, which is the test
  -- below. The one key is held to the end of the tick; the tick's own rows are the only thing it waits for before it is taken.
  if exists (select 1 from queued_moves q join move_kinds k on k.key = q.kind
             where k.lasting and q.landed_act is null and q.held_at is null and q.refused_at is null and q.go_live_at <= now())
     or exists (select 1 from open_moves o join acts a on a.id = o.move_act join move_kinds k on k.key = a.payload ->> 'kind' where k.lasting) then
    perform lock_thread_places();
  end if;

  -- 1. Landing: only while The System is on. A landed move is written in a thread of its own on the staff's board (below), so it needs no thread made beforehand.
  if enabled then
    for due in
      select q.id, q.staff, q.kind, q.params, q.demand, q.expires_at, q.admin_description, q.bundle, q.depends_on, q.line from queued_moves q where q.landed_act is null and q.held_at is null and q.refused_at is null and q.go_live_at <= now() order by q.go_live_at, q.id for update skip locked
    loop
      -- A machine move is checked against the machine as it is now, so it waits for the machine's one lock (0141's admin functions take it to take a pack off sale or
      -- reorder), taken here and not inside the block below so that a timeout is not swallowed as a failed move. Without it a Pull landing as an admin took the last pack
      -- holding its card off sale could each miss the other and leave a Pull with no pack on sale. The tick holds only queued_moves rows (and Acts it inserts) when it
      -- waits here, and those functions never lock those rows, so there is no cycle. Taken only when a machine move is about to be checked, and held to the end of
      -- the tick, so the checks below read what the admin committed.
      if due.kind in ('pullSlot', 'repriceSlot', 'flashSale') then perform pg_advisory_xact_lock(hashtext('kayfabb.machine')); end if;
      begin
        -- A part of a bundle (0329) lands after the parts it builds on, and not before: one of them still waiting, and this one waits; one refused, and it is refused with it (nothing
        -- will ever make the board it names); one held (an admin's hold follows its dependents at once, so this only meets a row queued after the hold), and it is held with it. Then each
        -- role in its params is the board the part it names made, in the Act, so the Act says which board it moved to and the log can name it.
        lp := due.params;
        if due.depends_on is not null then
          select d.id, d.held_at, d.held_by, d.refused_at, d.role into dep from queued_moves d
          where d.id = any (due.depends_on) and d.landed_act is null order by (d.refused_at is not null) desc, (d.held_at is not null) desc, d.id limit 1;
          if found then
            if dep.refused_at is not null then
              update queued_moves set failed_at = now(), failure = left('that move cannot land: the move it builds on was refused', 500), refused_at = now() where id = due.id;
            elsif dep.held_at is not null then
              update queued_moves set held_at = dep.held_at, held_by = dep.held_by where id = due.id;
            end if;
            continue;
          end if;
        end if;
        for rk in select e.key from jsonb_each(lp) e where jsonb_typeof(e.value) = 'object' and e.value ? 'role' loop
          resolved := case when (lp -> rk) ? 'beat'
            then beat_role_board(meeting_season((select q.meeting from queued_moves q where q.id = due.id)), due.staff, lp #>> array[rk, 'beat'], lp #>> array[rk, 'role'], lp #>> array[rk, 'of'])
            else role_board(due.bundle, lp #>> array[rk, 'role']) end;
          if resolved is null then exit; end if;
          lp := jsonb_set(lp, array[rk], to_jsonb(resolved::text));
        end loop;
        if resolved is null and exists (select 1 from jsonb_each(lp) e where jsonb_typeof(e.value) = 'object' and e.value ? 'role') then
          update queued_moves set failed_at = now(), failure = left('that move cannot land: a part it names made no board', 500), refused_at = now() where id = due.id;
          continue;
        end if;
        -- Two rules that conflict may have waited together; the one that lands second meets the first. It is refused for good, with the reason.
        if due.kind = 'setRule' then
          clash := rule_conflict(nullif(lp ->> 'board', '')::uuid, lp ->> 'predicate', nullif(lp -> 'param', 'null'::jsonb));
          if clash is not null then
            update queued_moves set failed_at = now(), failure = left('that rule would leave no post that follows the rules: ' || clash, 500), refused_at = now() where id = due.id;
            continue;
          end if;
        end if;
        -- The machine's moves are checked against the machine as it is now (0140): a slot an admin has since changed, a card no pack on sale can give, a pull too many.
        -- Refused for good with the reason, as a rule is, and never applied: it is no Act, so nothing was put on the machine and nothing needs reversing.
        if due.kind in ('pullSlot', 'repriceSlot', 'flashSale') then
          clash := machine_move_problem(due.kind, lp, due.demand, (select q.go_live_at from queued_moves q where q.id = due.id), due.expires_at, true);
          if clash is not null then
            update queued_moves set failed_at = now(), failure = left('that machine move cannot land: ' || clash, 500), refused_at = now() where id = due.id;
            continue;
          end if;
        end if;
        -- The three moves that build the board are checked against the boards and threads as they are now (0320), as a machine move is against the machine: state changes between
        -- the queue and the landing (a board closed, a thread gone, a merge that would now make a cycle). Refused for good, with the reason; it is no Act, so nothing needs reversing.
        if due.kind in ('createBoard', 'moveThread', 'mergeBoard') then
          -- The writers of a place wait for each other (0339): the global key (already held, taken before the loop; a second take costs nothing), and for a merge the key of the board it closes, which a
          -- thread insert on that board tries shared, so a thread started there is committed before the merge reads its threads, or is refused at once. Both are held to the end of the tick.
          perform lock_thread_places();
          if due.kind = 'mergeBoard' then perform lock_board_closing(safe_uuid(lp ->> 'board')); end if;
          clash := lasting_move_problem(due.kind, lp);
          if clash is not null then
            update queued_moves set failed_at = now(), failure = left('that move cannot land: ' || clash, 500), refused_at = now() where id = due.id;
            continue;
          end if;
          first_before := first_open_board();
        end if;
        -- The Boss's trophy (0208) is checked against the instance as it is now: a character that has since become staff or retired, a trophy it was given meanwhile, a belt it
        -- already holds. Refused for good with the reason, as the machine's moves are, and never applied: it is no Act, so no award was written and nothing needs reversing.
        if due.kind = 'awardTrophy' then
          clash := trophy_move_problem(due.params, due.demand);
          if clash is not null then
            update queued_moves set failed_at = now(), failure = left('that trophy cannot be given: ' || clash, 500), refused_at = now() where id = due.id;
            continue;
          end if;
        end if;
        -- The move's thread (the staff-board threads design, section 6): a part of a bundle goes in the thread of the bundle's earliest landed part, whenever that landed; anything else, and a bundle's first part,
        -- opens a staff thread of its own, titled for its kind. It is opened here, inside this move's block, so a part that fails to land takes its thread with it and the next one that lands opens it again.
        mt := null;
        ann_mt := null;
        ann_why := null;
        place_mt := null;
        place_why := null;
        if due.bundle is not null then
          -- A bundle an announced beat played lands in that beat's announcement thread (arc_announcements, read through the play it announces); one with no announcement (a beat with no `announce` block, or a bundle played
          -- before announcements) goes where 0437 sent it: the thread of the bundle's earliest landed part.
          select n.thread into ann_mt from arc_announcements n join arc_beat_events e on e.id = n.play where e.bundle = due.bundle limit 1;
          mt := ann_mt;
          if mt is null then
            select a.thread into mt from queued_moves p join acts a on a.id = p.landed_act where p.bundle = due.bundle and p.landed_act is not null order by a.created_at, a.seq, a.id limit 1;
          end if;
        end if;
        -- Then the move's own place (move places design, section 3), when neither of those chose: the Act is written there below, and the thread of its own is opened only if that fails.
        if mt is null then select q.place into place_mt from queued_moves q where q.id = due.id; end if;
        if mt is null and place_mt is null then mt := open_staff_thread(due.staff, move_thread_title(due.kind, lp, due.staff)); end if;
        act_p := jsonb_build_object('kind', due.kind, 'params', lp, 'body', case when nullif(btrim(due.line, E' \t\n\r\f\v'), '') is not null then system_line_fill(btrim(due.line, E' \t\n\r\f\v'), due.kind, lp, due.staff)
            else system_line(case when due.kind = 'setRule' then 'ruleSet' else 'moveLanded' end, due.kind, lp, due.staff) end)
          || case when due.demand is not null then jsonb_build_object('demand', due.demand) else '{}'::jsonb end
          || case when due.expires_at is not null then jsonb_build_object('expires_at', due.expires_at) else '{}'::jsonb end;
        if ann_mt is not null then
          -- A part the announcement thread will not take (a refusal of write_staff_act) does not wait on it for good: it falls back to where 0437 sent a bundle (the thread of the bundle's earliest landed part outside the
          -- announcement's, else a thread of its own), and the row says so. A thread moved to another board takes it as before: a move's Act is written in the thread wherever it stands.
          begin
            written := (write_staff_act(due.staff, 'move', ann_mt, null, act_p) ->> 'id')::uuid;
          exception when others then
            ann_why := left(sqlerrm, 300);
            raise warning 'system_tick: queued move % could not land in its announcement thread %: % (%)', due.id, ann_mt, sqlerrm, sqlstate;
            select a.thread into mt from queued_moves p join acts a on a.id = p.landed_act where p.bundle = due.bundle and p.landed_act is not null and a.thread <> ann_mt order by a.created_at, a.seq, a.id limit 1;
            if mt is null then mt := open_staff_thread(due.staff, move_thread_title(due.kind, lp, due.staff)); end if;
            written := (write_staff_act(due.staff, 'move', mt, null, act_p) ->> 'id')::uuid;
          end;
        elsif place_mt is not null then
          -- The chosen thread takes the move now (move_place_refusal) and the write succeeds, else the move lands in a staff thread of its own and the row says why. The write is a sub-block of its own, so a
          -- failure undoes only what it wrote and not the move's other effects; the thread of its own is opened only on the fallback, so none is left empty.
          place_why := move_place_refusal(place_mt);
          if place_why is null then
            begin
              written := (write_staff_act(due.staff, 'move', place_mt, null, act_p) ->> 'id')::uuid;
            exception when others then
              place_why := left(sqlerrm, 300);
              raise warning 'system_tick: queued move % could not land in its place %: % (%)', due.id, place_mt, sqlerrm, sqlstate;
            end;
          end if;
          if place_why is not null then
            mt := open_staff_thread(due.staff, move_thread_title(due.kind, lp, due.staff));
            written := (write_staff_act(due.staff, 'move', mt, null, act_p) ->> 'id')::uuid;
          end if;
        else
          written := (write_staff_act(due.staff, 'move', mt, null, act_p) ->> 'id')::uuid;
        end if;
        update queued_moves set landed_act = written where id = due.id;
        if ann_why is not null then
          update queued_moves set failed_at = now(), failure = left('landed in a thread of its own: the announcement thread would not take it (' || ann_why || ')', 500) where id = due.id;
        end if;
        if place_why is not null then
          update queued_moves set failed_at = now(), failure = left('landed in a thread of its own: its chosen thread would not take it (' || left(place_why, 300) || ')', 500) where id = due.id;
        end if;
        -- A ruling on a player's own character (design section 2): the member a Boss put in a group is told, as is the starter of a thread the Boss moved. A mergeBoard and a group left alert no one.
        if due.kind = 'conferGroup' then
          perform write_alert(safe_uuid(lp ->> 'character'), 'ruling', 'grouped', written, null);
        elsif due.kind = 'moveThread' then
          perform write_alert((select a.character from acts a where a.thread = safe_uuid(lp ->> 'thread') and a.seq = 1), 'ruling', 'threadMoved', written, null);
        end if;
        -- What it was built on, recorded now that it has landed: an admin's reversal of one of them follows it (reverse_move).
        if due.depends_on is not null then
          insert into move_dependencies (act, on_act) select written, d.landed_act from queued_moves d where d.id = any (due.depends_on) and d.landed_act is not null and d.landed_act <> written on conflict do nothing;
        end if;
        -- The award is the move's whole effect and outlasts it: written in this transaction, naming the move's Act, and the move ends at once (`spent`, as a nomination does). If
        -- either fails, the Act goes with them (this block's rollback) and the move is left due, with the failure recorded below.
        if due.kind = 'awardTrophy' then
          insert into trophy_awards (trophy, character, by, act) values (due.params ->> 'trophy', (due.params ->> 'character')::uuid, 'boss', written);
          perform end_move(written, 'spent', 'award');
        end if;
        if due.kind = 'renameBoard' and due.admin_description is not null then
          perform write_describe((lp ->> 'board')::uuid, due.admin_description, written);
        end if;
        -- A made board is a row (its slug from its name), pointing at the Act that made it; a moved thread ends the move of the same thread that was in force, as superseded; then the
        -- threads the move touched are rebuilt (lasting_rebuild), so the stored board follows the Acts.
        if due.kind = 'createBoard' then
          insert into boards (slug, name, description, created_by_act) values (board_slug_for(lp ->> 'name'), lp ->> 'name', coalesce(lp ->> 'description', ''), written);
        elsif due.kind = 'moveThread' then
          for was in
            select o.move_act from open_moves o join acts a on a.id = o.move_act
            where a.payload ->> 'kind' = 'moveThread' and lower(a.payload #>> '{params,thread}') = lower(lp ->> 'thread') and a.id <> written
            order by o.landed_at, o.move_act
          loop
            if (end_move(was.move_act, 'superseded', 'landing') ->> 'ended')::boolean then perform say_move_end(was.move_act, 'superseded'); end if;
          end loop;
        end if;
        if due.kind in ('createBoard', 'moveThread', 'mergeBoard') then perform lasting_rebuild(written, first_before); end if;
        landed := landed + 1;
      exception when others then
        failed := failed + 1;
        raise warning 'system_tick: queued move % did not land: % (%)', due.id, sqlerrm, sqlstate;
        -- Recorded on the row (the latest failure), so the admin queue can show it and an admin can hold the row. The row stays due.
        update queued_moves set failed_at = now(), failure = left(sqlerrm || ' (' || sqlstate || ')', 500) where id = due.id;
      end;
    end loop;
  end if;

  -- 1b. Arcs (0332): after landing, so a bundle that landed in this tick has unlocked what waited on it in the same one. Only while The System is on (a beat unlocks for a meeting). The pass reads the
  -- season's Boss alone and costs the same however many Acts there are; a failure of it is counted and warned about and never stops the rest of the tick.
  if enabled then
    begin
      lp := arc_pass();
      arcs := (lp ->> 'unlocked')::integer + (lp ->> 'lapsed')::integer;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: the arc pass failed: % (%)', sqlerrm, sqlstate;
    end;
  end if;

  -- 2. Expiry: whatever the switch says, for every move in force, every tick. It is a comparison.
  for inforce in
    select o.move_act, a.character, a.thread, a.payload from open_moves o join acts a on a.id = o.move_act order by o.landed_at, o.move_act
  loop
    expires := move_expires_at(inforce.move_act);
    if expires is not null and expires <= now() then
      begin
        did_end := (end_move(inforce.move_act, 'expired', 'expiry') ->> 'ended')::boolean;
        if did_end then expired := expired + 1; perform say_move_end(inforce.move_act, 'expired'); end if;
      exception when others then
        failed := failed + 1;
        raise warning 'system_tick: move % did not end: % (%)', inforce.move_act, sqlerrm, sqlstate;
      end;
    end if;
  end loop;

  -- 2b. The handover's leftovers, whatever the switch says. A nomination in force whose Boss is not the season's is spent (a nomination that
  -- landed after the handover it was for); a move that shapes a board and is not the season's Boss's, still unaddressed `inheritanceGraceDays`
  -- after the handover that seated the Boss, the latest of the season's (a departure's included), or after it landed, if later, ends `superseded`: the new Boss's review never came, or never reached it. A move the
  -- Boss kept is its own (move_owner), so it never ends here. The read is of the moves in force, a handful of rows.
  if boss is not null then
    for inforce in
      select o.move_act, a.payload ->> 'kind' as kind, o.landed_at
      from open_moves o join acts a on a.id = o.move_act join move_kinds k on k.key = a.payload ->> 'kind' and (k.shapes_board or k.key = 'nameSuccessor') and not k.lasting
      where move_owner(o.move_act) is distinct from boss
      order by o.landed_at, o.move_act
    loop
      begin
        if inforce.kind = 'nameSuccessor' then
          perform end_move(inforce.move_act, 'spent', 'handover');
        elsif greatest(inforce.landed_at, handed) + grace <= now() then
          did_end := (end_move(inforce.move_act, 'superseded', 'inheritance') ->> 'ended')::boolean;
          if did_end then superseded := superseded + 1; perform say_move_end(inforce.move_act, 'superseded'); end if;
        end if;
      exception when others then
        failed := failed + 1;
        raise warning 'system_tick: inherited move % did not end: % (%)', inforce.move_act, sqlerrm, sqlstate;
      end;
    end loop;
  end if;

  -- 3. Demands: the moves least recently checked, at most `cap`, none checked within `check_every`, and none once the budget is spent.
  -- A move with no demand is never read. `checked_at` is set before the read, so a move whose progress errors takes its turn like the
  -- rest instead of holding the front of the line; the count it read is stored beside it (`open_moves.progress`, 0053).
  for inforce in
    select o.move_act, a.thread, a.payload from open_moves o join acts a on a.id = o.move_act where jsonb_typeof(a.payload -> 'demand') = 'object' and not (a.payload ->> 'kind' = 'conferGroup' and a.payload #> '{params,checkAt}' is not null) and (o.checked_at is null or o.checked_at <= now() - check_every) order by o.checked_at nulls first, o.move_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    update open_moves set checked_at = now() where move_act = inforce.move_act;
    checked := checked + 1;
    did_end := false;
    counted := null;
    begin
      counted := demand_progress_or_error(inforce.move_act);
      if coalesce((counted ->> 'met')::boolean, false) then
        -- The count is stored before the end, so the end (which reads it from the row, and the move_end trigger then removes the row) records this pass's count and not the last tick's (0493).
        if not (counted ? 'error') then update open_moves set progress = counted where move_act = inforce.move_act; end if;
        did_end := (end_move(inforce.move_act, 'met', 'demand') ->> 'ended')::boolean;
        if did_end then
          met := met + 1;
          -- The met demand's trophy to each character that made it (0206), in a block of its own: the move is ended whatever happens here. A failure is a warning, a row
          -- (trophy_award_failures) and a count in the tick's answer, and an admin can give the trophy by hand.
          begin
            perform award_demand_trophies(inforce.move_act);
          exception when others then
            awards_failed := awards_failed + 1;
            raise warning 'system_tick: the trophies for move % were not given: % (%)', inforce.move_act, sqlerrm, sqlstate;
            begin
              insert into trophy_award_failures (move_act, error) values (inforce.move_act, left(sqlerrm || ' (' || sqlstate || ')', 500))
              on conflict (move_act) do update set error = excluded.error, at = now();
            exception when others then null;
            end;
          end;
        end if;
      end if;
    exception when others then
      failed := failed + 1;
      did_end := false;
      raise warning 'system_tick: move % did not end: % (%)', inforce.move_act, sqlerrm, sqlstate;
    end;
    -- What it read is kept on the move's row (a move just ended has no row left, and the update finds none), outside the block above so
    -- that a failure in ending the move does not take the count with it. The board and the admin queue read this, not the evaluator.
    if counted is not null then update open_moves set progress = counted where move_act = inforce.move_act; end if;
    -- The Boss says it. The move is ended whether or not the line is posted.
    if did_end then perform say_move_end(inforce.move_act, 'met'); end if;
  end loop;

  -- 3b. Favors: a favor is a group conferred with a check (`params.checkAt`) and the demand it reads. It is not ended `met` by the pass above: a favor met is kept to its
  -- expiry. At its check, one whose demand is not met is stripped, `unmet`, and the Boss says so. A demand that cannot be evaluated (progress carries an `error`) is no evidence:
  -- the favor is left and read again at the next turn. The moves in force that carry a check are a handful; one past its check is read at most once in `demandCheckMinutes`, the
  -- least recently checked first, and none once the budget is spent. One already recorded met (open_moves.progress) is not read again: a demand only ever grows, and the favor
  -- is kept to its expiry.
  for inforce in
    select o.move_act, a.payload from open_moves o join acts a on a.id = o.move_act
    where a.payload ->> 'kind' = 'conferGroup' and a.payload #> '{params,checkAt}' is not null and (o.checked_at is null or o.checked_at <= now() - check_every)
      and coalesce((o.progress ->> 'met')::boolean, false) is not true
      -- Only a favor whose check has come (the case keeps a malformed time from being cast: the guard refuses one, and a move written any other way must not stop the tick).
      and case when a.payload #>> '{params,checkAt}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (a.payload #>> '{params,checkAt}')::timestamptz end <= now()
    order by o.checked_at nulls first, o.move_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      check_at := (inforce.payload #>> '{params,checkAt}')::timestamptz;
      if check_at <= now() then
        update open_moves set checked_at = now() where move_act = inforce.move_act;
        checked := checked + 1;
        counted := demand_progress_or_error(inforce.move_act);
        if not (counted ? 'error') then update open_moves set progress = counted where move_act = inforce.move_act; end if;
        if counted ? 'error' then
          failed := failed + 1;
          raise warning 'system_tick: favor % could not be read at its check: % ', inforce.move_act, counted ->> 'error';
        elsif not coalesce((counted ->> 'met')::boolean, false) then
          did_end := (end_move(inforce.move_act, 'unmet', 'check') ->> 'ended')::boolean;
          if did_end then unmet := unmet + 1; perform say_move_end(inforce.move_act, 'unmet'); end if;
        end if;
      end if;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: favor % was not checked: % (%)', inforce.move_act, sqlerrm, sqlstate;
    end;
  end loop;

  -- 4. Visits: each open visit `filingGraceMinutes` past its end is filed with the stock line, so nothing waits on a model. Whatever the switch says: a
  -- visit that has started is filed even if The System is turned off, and even if its Mod has left the staff. By visits_open_due, oldest first, and none once
  -- the budget is spent, at most `demandChecksPerTick` (the tick's one count for work per run; visits have no setting of their own); one that has failed goes behind the
  -- rest, by its last failure; file_visit locks the visit, so the filing cron racing this files it once. One that fails is left for the next tick.
  for late in
    select o.visit_act from visits_open o where o.ends_at <= now() - filing_grace order by o.failed_at nulls first, o.ends_at, o.visit_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      if (file_visit(late.visit_act, null) ->> 'filed')::boolean then filed := filed + 1; end if;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: visit % did not file: % (%)', late.visit_act, sqlerrm, sqlstate;
      -- Recorded, and sent behind the others (the order above), so a visit that keeps failing never starves the rest.
      update visits_open set failed_at = now(), attempts = attempts + 1 where visit_act = late.visit_act returning attempts into tries;
      insert into visit_file_failures (visit_act, attempts, error) values (late.visit_act, coalesce(tries, 1), left(sqlerrm || ' (' || sqlstate || ')', 500))
      on conflict (visit_act) do update set attempts = excluded.attempts, error = excluded.error, at = now();
      -- The ceiling: a visit that cannot be filed after `visit_file_attempts_most` tries is dropped (ended `dropped`, no infraction), so it is never stuck for good.
      if coalesce(tries, 1) >= 10 then
        begin
          perform end_visit(late.visit_act, 'dropped', null, 'This visit could not be filed and was dropped.');
        exception when others then
          raise warning 'system_tick: visit % could not be dropped: % (%)', late.visit_act, sqlerrm, sqlstate;
        end;
      end if;
    end;
  end loop;

  -- 5. Staff requests (0424): a request a persona conferred and no meeting has ruled lapses `staffRequests.daysMost` days after it was conferred (staff_requests_now.lapses_at), and one whose request post is
  -- hidden, or gone, lapses at the next tick. Whatever the switch says, as a visit is filed: a state's way out is time, so a request does not wait on The System being on. The oldest first, at most `demandChecksPerTick`
  -- (the tick's one count for work per run), and none once the budget is spent. Where the post is still public and The System is on, the Boss replies in the thread to the request post with the stock line
  -- `requestLapsed` ({boss}, {asker}: the asker as the post's public author shows, so a veiled one is the anonymous name); an instance with no such line says nothing, and a post that cannot be written is
  -- a warning, never a request left waiting (boss_request_reply writes it, as requests_ruled's replies are). The reply is written before its ruling row (which names it), so the request's key is held first: try-locked, never waited on, so a meeting ruling the same
  -- request (requests_ruled holds the same key) and this pass cannot wait on each other; one it holds is left to the next tick. It reads the queue (staff_requests_open), the requests that wait and no other, so a row is read per
  -- waiting request, which the days they wait bound, and never one per request ruled in the past. As visits are (4 above), a request that failed to lapse, or was held by a meeting, goes behind the rest by its last
  -- failure (failed_at, then the oldest first), so one request that keeps raising or keeps being held never holds a slot of the pass from the others; it is still read when the others have been, and a meeting can rule it.
  for rq in select d.id, d.request_act, d.thread from staff_requests_due(cap) d
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      if not pg_try_advisory_xact_lock(hashtextextended('kayfabb.request.' || rq.id, 0)) then
        -- A meeting holds it (the row may be one its transaction has already ruled): behind the others, and never waited for (skip locked), so the tick does not wait on that transaction either.
        update staff_requests_open set failed_at = now() where request = (select x.request from staff_requests_open x where x.request = rq.id for update skip locked);
        continue;
      end if;
      if exists (select 1 from staff_request_rulings g where g.request = rq.id) then continue; end if;
      rq_public := staff_request_post_public(rq.request_act);
      if rq_public and enabled and boss is not null then
        begin
          select s.asker_name, s.body into asked from staff_request_shown(rq.id) s;
          perform owe_line(boss, 'requestLapsed', rq.thread, rq.request_act, rq.request_act, rq.id,
            jsonb_build_object('asker', coalesce(asked.asker_name, ''), 'body', left(coalesce(asked.body, ''), 600)));
        exception when others then
          raise warning 'system_tick: the lapse of request % was not owed: % (%)', rq.id, sqlerrm, sqlstate;
        end;
      end if;
      insert into staff_request_rulings (request, ruling) values (rq.id, 'lapsed');
      lapsed_n := lapsed_n + 1;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: request % did not lapse: % (%)', rq.id, sqlerrm, sqlstate;
      -- Recorded and sent behind the others (the order above). The block's own writes are undone, so this is the one write left; a row a meeting is ruling is not waited for.
      update staff_requests_open set failed_at = now(), attempts = attempts + 1 where request = (select x.request from staff_requests_open x where x.request = rq.id for update skip locked);
    end;
  end loop;

  -- 6. Owed lines (the persona lines plan, Task 4): a line a move's end, a request's lapse or a handover's arrival owes its speaker (lines_owed_open), not paid by the staff run within `owedLines.graceMinutes`, is posted from the
  -- speaker's stock (pay_owed_line with no body); with The System off it is paid `unsaid` ('The System is off') and nothing is posted, as the lapse above says nothing then. Whatever the switch says otherwise: the line's act has happened. The
  -- oldest first (a row that failed goes behind the rest, by its last failure, so one line that keeps raising never holds the pass), at most `demandChecksPerTick` (the tick's one count for work per run), and none once the budget is spent.
  -- The queue is the lines not yet paid, which the grace bounds, and never one per line paid in the past. A row the staff run holds is skipped (skip locked) and paid by whoever has it. A line that raises (only a transient failure gets here:
  -- pay_owed_line pays every other failure `unsaid` itself) is counted and sent behind the others (the attempts, a record and no cap), and is tried again on a later tick, so a run of transient failures never turns a line into an unsaid one.
  for owed_late in
    select o.owed from lines_owed_open o where o.at <= now() - make_interval(mins => owed_grace_minutes()) order by o.failed_at nulls first, o.at, o.owed limit cap for update of o skip locked
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      if enabled then
        perform pay_owed_line(owed_late.owed, null);
      else
        perform pay_owed_unsaid(owed_late.owed, 'The System is off');
      end if;
      owed_paid := owed_paid + 1;
    exception when others then
      failed := failed + 1;
      owed_error := left(sqlerrm || ' (' || sqlstate || ')', 400);
      raise warning 'system_tick: owed line % was not paid: %', owed_late.owed, owed_error;
      update lines_owed_open set failed_at = now(), attempts = attempts + 1 where owed = owed_late.owed;
    end;
  end loop;

  -- 7. Pending quizzes (the written quiz plan, Task 1): a quiz visit with no question row whose start is `modBots.quizWriteMinutes` or more in the past is given its bank question (snapshotted into the row, so a reseed of
  -- the bank cannot change it), whatever the switch says: the staff run writes the model's question sooner where it can, and no visit waits longer than this. The oldest first, found by the partial index on visits_open
  -- (the pending ones alone), at most `demandChecksPerTick`, and none once the budget is spent. A visit whose persona has no bank question for it (a reseed removed it) is not scanned at all, so it can never hold the head of the scan and starve the rest (pending_quizzes leaves it out for the same reason); it ends with its visit, or is banked once a reseed gives the bank that question back. Best effort per visit: one that fails is warned and left for the next tick; a row
  -- the staff run wrote first is left as it stands (write_visit_quiz answers it and writes nothing).
  for quiz_late in
    select o.visit_act from visits_open o where o.quiz_at is not null and o.quiz_at <= now() - quiz_grace
      and exists (select 1 from acts v join characters c on c.id = v.character join staff_quiz_questions q on q.staff = c.staff and q.idx = (v.payload #>> '{challenge,question_index}')::integer where v.id = o.visit_act)
    order by o.quiz_at, o.visit_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      quiz_bank := bank_quiz_for(quiz_late.visit_act);
      if quiz_bank is null then
        raise warning 'system_tick: quiz visit % has no bank question to fall back on', quiz_late.visit_act;
        continue;
      end if;
      if (write_visit_quiz(quiz_late.visit_act, 'bank', quiz_bank ->> 'question', quiz_bank -> 'choices', quiz_bank ->> 'answer') ->> 'written')::boolean then
        quiz_banked := quiz_banked + 1;
      end if;
    exception when others then
      raise warning 'system_tick: the question for visit % was not banked: % (%)', quiz_late.visit_act, sqlerrm, sqlstate;
    end;
  end loop;

  -- 8. Owed concessions (the outcome posts plan, Task 1): a talk-down whose concession no staff run wrote within `modBots.concessionWriteMinutes` has the persona's stock line posted (the line its visit's id draws, `{who}` filled), whatever the
  -- switch says: the staff run writes the Mod's own words sooner where it can, and no talk-down waits longer than this. A persona with no stock line records `no line` and posts nothing. The oldest first, found by the index on the
  -- owed row's time, at most `demandChecksPerTick`, and none once the budget is spent. Best effort per visit: one that fails is warned and left for the next tick; one the staff run posted first is left as it stands (post_outcome finds it).
  for conc_late in
    select c.visit_act from concessions_owed_open c
    where c.at <= now() - conc_grace
    order by c.at, c.visit_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      posted_now := post_stock_concession(conc_late.visit_act);
      if not coalesce((posted_now ->> 'existing')::boolean, false) then conc_lapsed := conc_lapsed + 1; end if;
    exception when others then
      raise warning 'system_tick: the concession for visit % was not settled: % (%)', conc_late.visit_act, sqlerrm, sqlstate;
    end;
  end loop;

  -- 9. Owed ban entries (the outcome posts plan, Task 1): a ban whose entry no staff run wrote and no ruling posted within `owedLines.graceMinutes` has its entry posted from stock (the code line and a `banEntry` line), whatever the
  -- switch says: the ban has happened. The oldest first, at most `demandChecksPerTick` (the tick's one count for work per run, the owed lines' grace bound), and none once the budget is spent.
  for ban_late in
    select b.ban_act from bans_owed_open b
    where b.at <= now() - make_interval(mins => owed_grace_minutes())
    order by b.at, b.ban_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      posted_now := post_ban_entry(ban_late.ban_act, null, 'stock');
      if not coalesce((posted_now ->> 'existing')::boolean, false) then ban_lapsed := ban_lapsed + 1; end if;
    exception when others then
      raise warning 'system_tick: the entry for ban % was not posted: % (%)', ban_late.ban_act, sqlerrm, sqlstate;
    end;
  end loop;

  return jsonb_build_object('landed', landed, 'met', met, 'expired', expired, 'superseded', superseded, 'unmet', unmet, 'failed', failed, 'checked', checked, 'visits', filed, 'beats', arcs, 'budget', out_of_time,
    'awardsFailed', awards_failed, 'requestsLapsed', lapsed_n, 'owedPaid', owed_paid, 'quizzesBanked', quiz_banked, 'concessionsLapsed', conc_lapsed, 'banEntriesLapsed', ban_lapsed);
end $$;
