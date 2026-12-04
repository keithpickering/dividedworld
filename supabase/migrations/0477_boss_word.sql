-- The staff recap, step 2, Task 2 (docs/plans/2026-12-04-boss-word-plan.md; design docs/plans/2026-12-04-staff-recap-design.md, section 8): the run with no meeting, the word's answer, and what the Boss did.
--
--   meetings          outcome gains 'none': the run closed with no meeting held. A `none` row is never "the last good meeting": meeting_context().lastSlot, staff_points_latest and pool_record still read outcome = 'ok'. begin_meeting finds a
--                     none row by its slot like any closed one and answers `already met`; close_meeting's count of failures in a row reads the newest closed row of any outcome, and a none row's is 0, so a failure after it is the first in a row.
--   close_unheld      closes an open row `none` with the record given, the bank untouched and consecutive_failures 0; a closed row is left as it is.
--   staff_days        word_meeting (the meeting whose point is answered), word_answer (followed, ignored or defied) and word_reason (1 to 200 characters), all null on a day with no word; an answer has its meeting and a reason has its answer.
--                     Still append-only: the columns are written with the row, never after.
--   apply_recap       writes them from `day.word` = { meeting, answer, reason }, and refuses a word_meeting that is not the meeting of the word standing for that persona at the day's end (staff_points_latest(persona, day.until)).
--   boss_dealings     what the Boss did to a persona since `since`: { word: { line, slot, meeting } | null, beat: { added: [{ id, name }], removed: [{ id, name }] } | null, allowance: { before, after } | null,
--                     rulings: [{ request, ruling, reason, at }] }. The beat and the allowance compare the persona's order at the newest ok meeting closed after `since` with its order at the ok meeting before that one.
--   meeting_cause_facts  { lastOk, waiting, defied }: the newest ok meeting's slot before `at`, the count of requests that wait, and the personas that answered `defied` after that meeting closed. Plain code reads it to decide whether to meet.
--   claim_patrol      takes only a patrol of the newest ok meeting, so a meeting held sooner replaces the patrols an earlier one scheduled that have not run.
--   apply_meeting     keeps at most `modBots.patrolsPerDay` patrols for each of the next `meetingFloorDays` days (a day is 24 hours from the meeting, and the last takes whatever was clamped into it), and clamps each time to
--                     now + meetingFloorDays days where it clamped to 24 hours; with no such setting the floor is 1, as before.
-- Masks: nothing here reads who owns a character, a class or who reacted; the facts are The System's own rows (orders, points, requests, rulings, days, meetings). Ways out: the word lapses by itself after `talkingPointsHours`; a `none`
-- row is a closed row; a request that waits is cause for the next run's meeting and lapses after `staffRequests.daysMost` days. A busy instance: each read is a handful of rows of one persona or a few single-row reads; the defiance
-- read is a partial index on the days that defied. All three new functions are the service's alone.
-- Latest definitions copied: apply_recap (0473_staff_recap.sql), apply_meeting (0474_meeting_writes_no_memory.sql), claim_patrol (0110_patrols.sql). Security definer, search_path and the grants of the replaced functions are kept by create or replace.

alter table meetings drop constraint meetings_outcome_check;
alter table meetings add constraint meetings_outcome_check check (outcome in ('ok', 'rejected', 'failed', 'off', 'none'));

-- close_meeting (0047_meeting.sql), also reading a `none` row as a run that crashed nothing: its count of failures in a row is 0, as an ok's is. Everything else as 0047 wrote it.
create or replace function close_meeting(m bigint, how text, why text, bank_was numeric, bank_is numeric, rec jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  prior integer;
begin
  select p.consecutive_failures into prior from meetings p
  where p.finished_at is not null and p.slot < (select x.slot from meetings x where x.id = m) order by p.slot desc limit 1;
  update meetings set finished_at = greatest(now(), started_at), outcome = how, error = why, bank_before = bank_was, bank_after = bank_is,
    record = rec, consecutive_failures = case how when 'ok' then 0 when 'none' then 0 when 'off' then coalesce(prior, 0) else coalesce(prior, 0) + 1 end
  where id = m;
end $$;

create function close_unheld(meeting bigint, record jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.meeting.' || close_unheld.meeting, 0));
  if not exists (select 1 from meetings x where x.id = close_unheld.meeting) then
    raise exception 'there is no meeting %', close_unheld.meeting using errcode = '22023';
  end if;
  if exists (select 1 from meetings x where x.id = close_unheld.meeting and x.finished_at is not null) then
    return jsonb_build_object('status', 'already closed', 'meeting', close_unheld.meeting);
  end if;
  perform close_meeting(close_unheld.meeting, 'none', null, null, null, coalesce(close_unheld.record, '{}'));
  return jsonb_build_object('status', 'closed', 'meeting', close_unheld.meeting);
end $$;
revoke execute on function close_unheld(bigint, jsonb) from public, anon, authenticated;
grant execute on function close_unheld(bigint, jsonb) to service_role;

alter table staff_days add column word_meeting bigint references meetings (id);
alter table staff_days add column word_answer text check (word_answer in ('followed', 'ignored', 'defied'));
alter table staff_days add column word_reason text check (char_length(word_reason) between 1 and 200);
alter table staff_days add constraint staff_days_word_answered check ((word_answer is null) = (word_meeting is null));
alter table staff_days add constraint staff_days_word_reasoned check (word_answer is not null or word_reason is null);
create index staff_days_defied on staff_days (at) where word_answer = 'defied';

-- apply_recap (0473_staff_recap.sql), writing the answer to the Boss's word. Everything else as 0473 wrote it.
create or replace function apply_recap(meeting bigint, of_staff text, day jsonb, memory jsonb, profile jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  outcome text;
  about_txt text;
  about_id uuid;
  since_t timestamptz;
  until_t timestamptz;
  item jsonb;
  entry_j jsonb;
  loose_j jsonb;
  mem jsonb := apply_recap.memory;
  prof jsonb := apply_recap.profile;
  word_j jsonb := apply_recap.day -> 'word';
  word_m bigint;
  word_a text;
  word_r text;
begin
  if jsonb_typeof(apply_recap.day) is distinct from 'object' or jsonb_typeof(apply_recap.day -> 'counts') is distinct from 'object' then
    raise exception 'a day is an object with its counts' using errcode = '22023';
  end if;
  begin
    since_t := (apply_recap.day ->> 'since')::timestamptz; until_t := (apply_recap.day ->> 'until')::timestamptz;
  exception when others then
    since_t := null; until_t := null;
  end;
  if since_t is null or until_t is null or until_t <= since_t or jsonb_typeof(apply_recap.day -> 'since') is distinct from 'string' or jsonb_typeof(apply_recap.day -> 'until') is distinct from 'string' then
    raise exception 'a day''s since and until are timestamps, the second after the first' using errcode = '22023';
  end if;
  outcome := apply_recap.day ->> 'outcome';
  if outcome is null or outcome not in ('written', 'quiet', 'failed') then raise exception 'a day''s outcome is written, quiet or failed' using errcode = '22023'; end if;
  if (apply_recap.day ->> 'weight') is null or (apply_recap.day ->> 'weight') not in ('quiet', 'ordinary', 'pivotal') then raise exception 'a day''s weight is quiet, ordinary or pivotal' using errcode = '22023'; end if;
  if not (setting_whole(apply_recap.day #> '{counts,excitedPositive}', 0) and setting_whole(apply_recap.day #> '{counts,excitedNegative}', 0)
          and setting_whole(apply_recap.day #> '{counts,calmPositive}', 0) and setting_whole(apply_recap.day #> '{counts,boredNegative}', 0)) then
    raise exception 'a day''s counts are whole numbers, at least 0' using errcode = '22023';
  end if;
  -- The answer to the Boss's word, where the day gives one: { meeting, answer, reason }. The meeting is the one whose point the persona answers, and it must be the meeting of the word that stands for this persona at the day's end (below); an
  -- answer to any other meeting's word is refused. The reason is a line in the persona's voice, cut to 200 characters here as the table's check requires, and may be absent.
  if word_j is not null and word_j <> 'null'::jsonb then
    if jsonb_typeof(word_j) is distinct from 'object' then raise exception 'a day''s word is an object with its meeting, answer and reason' using errcode = '22023'; end if;
    word_m := case when (word_j ->> 'meeting') ~ '^[0-9]{1,18}$' then (word_j ->> 'meeting')::bigint end;
    word_a := word_j ->> 'answer';
    if word_m is null then raise exception 'a word''s answer names the meeting that wrote it' using errcode = '22023'; end if;
    if word_a is null or word_a not in ('followed', 'ignored', 'defied') then raise exception 'a word''s answer is followed, ignored or defied' using errcode = '22023'; end if;
    -- The word that stands is staff_points_latest(persona, the day's until): the day's window ends at the run's slot, which is the `at` boss_dealings reads with. It is the newest ok meeting's point, and none once a newer ok meeting wrote
    -- no point for this persona or the point is older than `talkingPointsHours`; an answer to a word that stands no longer is refused, so a persona is never named as defying one.
    if word_m is distinct from (select m.id from meetings m where m.outcome = 'ok' and m.slot = (staff_points_latest(apply_recap.of_staff, until_t) ->> 'slot')::timestamptz order by m.id desc limit 1) then
      raise exception 'a word is answered only while it stands: the newest ok meeting wrote one for this persona and it has not lapsed' using errcode = '22023';
    end if;
    word_r := nullif(btrim(left(case when jsonb_typeof(word_j -> 'reason') = 'string' then word_j ->> 'reason' end, 200), E' \t\n\r\f\v'), '');
  else
    word_m := null; word_a := null; word_r := null;
  end if;
  if outcome = 'written' then
    if (apply_recap.day ->> 'stance') is null or (apply_recap.day ->> 'stance') not in ('listen', 'doubleDown', 'shrug') then raise exception 'a written day''s stance is listen, doubleDown or shrug' using errcode = '22023'; end if;
    entry_j := apply_recap.day -> 'entry';
    loose_j := coalesce(nullif(apply_recap.day -> 'loose', 'null'::jsonb), '[]'::jsonb);
    if jsonb_typeof(entry_j) is distinct from 'object' or jsonb_typeof(entry_j -> 'items') is distinct from 'array' or jsonb_typeof(loose_j) is distinct from 'array' then
      raise exception 'a written day has an entry with its items and a list of loose ends' using errcode = '22023';
    end if;
    for item in select e.value from jsonb_array_elements(entry_j -> 'items') e loop
      if jsonb_typeof(item) is distinct from 'object' or (item ->> 'act') is null or (item ->> 'act') !~* uuid_re then raise exception 'an entry item names an Act by its id' using errcode = '22023'; end if;
    end loop;
    for item in select e.value from jsonb_array_elements(loose_j) e loop
      if jsonb_typeof(item) is distinct from 'object' or (item ->> 'act') is null or (item ->> 'act') !~* uuid_re then raise exception 'a loose end names an Act by its id' using errcode = '22023'; end if;
      if not exists (select 1 from acts a join characters c on c.id = a.character where a.id = (item ->> 'act')::uuid and c.staff = apply_recap.of_staff) then
        raise exception 'a loose end is not an Act of this persona''s character' using errcode = '22023';
      end if;
    end loop;
    about_txt := nullif(apply_recap.day ->> 'about', '');
    if about_txt is not null then
      if about_txt !~* uuid_re then raise exception 'about names an Act by its id' using errcode = '22023'; end if;
      about_id := about_txt::uuid;
      if not exists (select 1 from acts a join characters c on c.id = a.character where a.id = about_id and c.staff = apply_recap.of_staff) then
        raise exception 'about is not an Act of this persona''s character' using errcode = '22023';
      end if;
    end if;
  else
    entry_j := null; loose_j := null; about_id := null;
  end if;

  insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, stance, about, reason, entry, loose, word_meeting, word_answer, word_reason)
  values (apply_recap.of_staff, apply_recap.meeting, since_t, until_t,
    (apply_recap.day #>> '{counts,excitedPositive}')::integer, (apply_recap.day #>> '{counts,excitedNegative}')::integer, (apply_recap.day #>> '{counts,calmPositive}')::integer, (apply_recap.day #>> '{counts,boredNegative}')::integer,
    apply_recap.day ->> 'weight', outcome, case when outcome = 'written' then apply_recap.day ->> 'stance' end, about_id, case when outcome = 'written' then nullif(apply_recap.day ->> 'reason', '') end, entry_j, loose_j, word_m, word_a, word_r)
  on conflict on constraint staff_days_pkey do nothing;
  if not found then return false; end if;

  if outcome = 'written' then
    -- Memory is written only when it came, naming only debuted public characters (as apply_meeting does for the Boss).
    if jsonb_typeof(mem) = 'object' then
      mem := jsonb_set(jsonb_set(mem, '{opinions}', public_entries(mem -> 'opinions')), '{grudges}', public_entries(mem -> 'grudges'));
      insert into staff_memory (staff, meeting, body) values (apply_recap.of_staff, apply_recap.meeting, mem);
    end if;
    if jsonb_typeof(prof) = 'object' then
      insert into staff_profiles (staff, meeting, interests, favorites, mood, signature)
      values (apply_recap.of_staff, apply_recap.meeting,
        array(select jsonb_array_elements_text(coalesce(prof -> 'interests', '[]'))),
        array(select f.id from (select case when t.f ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then t.f::uuid end as id, min(t.ord) as ord from jsonb_array_elements_text(coalesce(prof -> 'favorites', '[]')) with ordinality t(f, ord) group by 1) f
          where f.id in (select c.id from characters_public c) order by f.ord),
        coalesce(prof ->> 'mood', ''), coalesce(prof ->> 'signature', ''));
    end if;
  end if;
  return true;
end $$;

-- ================================================================================================ what the Boss did ====
-- boss_dealings(of_staff, since, at): see the header. `word` is staff_points_latest(of_staff, at) with its meeting's id; `beat` and `allowance` are null where no ok meeting closed in (since, at], where the persona holds no Mod office,
-- where it had no order at the ok meeting before, or where nothing changed. `rulings` are the meeting rulings on requests the persona conferred, made in (since, at].
create function boss_dealings(of_staff text, since timestamptz, at timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  w jsonb;
  w_meeting bigint;
  m_new meetings%rowtype;
  m_old bigint;
  o_new staff_orders%rowtype;
  o_old staff_orders%rowtype;
  beat jsonb := null;
  allow jsonb := null;
  added jsonb;
  removed jsonb;
  rl jsonb;
begin
  w := staff_points_latest(boss_dealings.of_staff, boss_dealings.at);
  if w is not null then
    select m.id into w_meeting from meetings m where m.slot = (w ->> 'slot')::timestamptz;
    w := jsonb_build_object('line', w -> 'line', 'slot', w -> 'slot', 'meeting', w_meeting);
  end if;

  if exists (select 1 from staff_office_now o where o.staff = boss_dealings.of_staff and o.office = 'mod') then
    select * into m_new from meetings m where m.outcome = 'ok' and m.finished_at > boss_dealings.since and m.slot < boss_dealings.at order by m.slot desc, m.id desc limit 1;
    if found then
      select m.id into m_old from meetings m where m.outcome = 'ok' and (m.slot, m.id) < (m_new.slot, m_new.id) order by m.slot desc, m.id desc limit 1;
      select * into o_new from staff_orders x where x.meeting = m_new.id and x.staff = boss_dealings.of_staff;
      if m_old is not null and o_new.id is not null then
        select * into o_old from staff_orders x where x.meeting = m_old and x.staff = boss_dealings.of_staff;
        if o_old.id is not null then
          select coalesce(jsonb_agg(jsonb_build_object('id', t.b, 'name', coalesce(n.name, '')) order by t.ord), '[]'::jsonb) into added
          from unnest(o_new.boards) with ordinality t(b, ord) left join boards_now n on n.id = t.b where t.b <> all (o_old.boards);
          select coalesce(jsonb_agg(jsonb_build_object('id', t.b, 'name', coalesce(n.name, '')) order by t.ord), '[]'::jsonb) into removed
          from unnest(o_old.boards) with ordinality t(b, ord) left join boards_now n on n.id = t.b where t.b <> all (o_new.boards);
          if added <> '[]'::jsonb or removed <> '[]'::jsonb then beat := jsonb_build_object('added', added, 'removed', removed); end if;
          if o_old.allowance is distinct from o_new.allowance then allow := jsonb_build_object('before', o_old.allowance, 'after', o_new.allowance); end if;
        end if;
      end if;
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('request', g.request, 'ruling', g.ruling, 'reason', g.reason, 'at', g.at) order by g.at, g.id), '[]'::jsonb) into rl
  from staff_request_rulings g join staff_requests q on q.id = g.request
  where q.staff = boss_dealings.of_staff and g.meeting is not null and g.at > boss_dealings.since and g.at <= boss_dealings.at;

  return jsonb_build_object('word', w, 'beat', beat, 'allowance', allow, 'rulings', rl);
end $$;
revoke execute on function boss_dealings(text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function boss_dealings(text, timestamptz, timestamptz) to service_role;

-- ================================================================================================= the cause ====
-- meeting_cause_facts(at): { lastOk, waiting, defied } as the header says. `at` is the run's slot: the newest ok meeting is one whose slot is before it. A defiance is a day's answer written after that meeting closed.
create function meeting_cause_facts(at timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  last_ok meetings%rowtype;
  waiting integer;
  defied jsonb := '[]'::jsonb;
begin
  select * into last_ok from meetings m where m.outcome = 'ok' and m.slot < meeting_cause_facts.at order by m.slot desc, m.id desc limit 1;
  select count(*)::integer into waiting from staff_requests_open;
  if last_ok.id is not null then
    select coalesce(jsonb_agg(x.staff order by x.staff), '[]'::jsonb) into defied
    from (select distinct d.staff from staff_days d where d.word_answer = 'defied' and d.at > last_ok.finished_at) x;
  end if;
  return jsonb_build_object('lastOk', last_ok.slot, 'waiting', waiting, 'defied', defied);
end $$;
revoke execute on function meeting_cause_facts(timestamptz) from public, anon, authenticated;
grant execute on function meeting_cause_facts(timestamptz) to service_role;

-- ============================================================================================== the patrols ====
-- claim_patrol (0110_patrols.sql), taking only a patrol of the newest ok meeting: a meeting held sooner replaces the patrols an earlier one scheduled that have not run. Everything else as 0110 wrote it.
create or replace function claim_patrol() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p patrols%rowtype;
begin
  select * into p from patrols x
  where x.ran_at is null and x.at <= clock_timestamp()
    and x.meeting = (select m.id from meetings m where m.outcome = 'ok' order by m.slot desc, m.id desc limit 1)
  order by x.at, x.id limit 1 for update skip locked;
  if not found then return null; end if;
  update patrols set ran_at = clock_timestamp() where id = p.id;
  return jsonb_build_object('id', p.id, 'meeting', p.meeting, 'staff', p.staff, 'at', p.at);
end $$;

-- apply_meeting (0474_meeting_writes_no_memory.sql), keeping `patrolsPerDay` patrols for each of the next `meetingFloorDays` days. Everything else as 0474 wrote it.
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
      for bpart in select value from jsonb_array_elements(bnd -> 'parts') loop
        select * into kind_row from move_kinds k where k.key = bpart ->> 'kind';
        if not found then raise exception 'there is no move kind "%"', bpart ->> 'kind' using errcode = '23514'; end if;
        if not authored and kind_row.key = any (held) then raise exception 'the kind % is held back', kind_row.key using errcode = '23514'; end if;
        live := greatest((bpart ->> 'go_live_at')::timestamptz, now());
        if kind_row.structural then live := greatest(live, now() + hold); end if;
        insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural, bundle, bundle_name, role)
        values (apply_meeting.meeting, boss, kind_row.key, bpart -> 'params', bpart -> 'demand', bpart ->> 'why', live,
          live + coalesce((bpart ->> 'expires_in_hours')::numeric, 0) * interval '1 hour', kind_row.structural, bundle_id, left(bnd ->> 'name', 120), nullif(bpart ->> 'role', ''));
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
    insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural, line)
    values (apply_meeting.meeting, boss, kind_row.key, mv -> 'params', mv -> 'demand', mv ->> 'why', live,
      live + ((mv ->> 'expires_in_hours')::numeric * interval '1 hour'), kind_row.structural, left(nullif(btrim(mv ->> 'line', E' \t\n\r\f\v'), ''), 280));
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
  return jsonb_build_object('status', 'applied', 'meeting', apply_meeting.meeting, 'queued', jsonb_array_length(kept_moves) + queued_n, 'beats_played', to_jsonb(beats_played), 'bank_before', bal, 'bank_after', bal2 - spent - handed,
    'returned', returned, 'handed', handed, 'requests', rr -> 'rulings');
end $$;
