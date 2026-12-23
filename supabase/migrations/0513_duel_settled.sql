-- The settlement decides the duel (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 8; design docs/plans/2026-12-21-loser-leaves-town-design.md).
-- A duel play's window is its duel_sides' `opens` to `closes` (0511). The settlement of that window bans the side that settled with the lower sum, both on a tie, for the card's banDays (play_ban, 0507), and writes
-- what was decided. Each function replaced here is copied whole from its latest definition on main (taken from a replayed database), with only the change named.
--
--   1. duel_results     new: one row for each decided duel, never edited, at most one for a play, ever. No API role reads or writes it.
--   2. duel_plays       new: the duels a window decides, found by duel_sides' window and never by the play's time (a cast that waited on a lock across a settlement has an older one). A duel is decided by the
--                       first settlement window that starts within its own stated time, and not at all where none does (a settlementLength retuned longer, a season gap), or an admin ended it before the
--                       window's end. A card whose `duel` a reseed dropped comes back with none, so the settlement warns and decides nothing.
--   3. apply_settlement takes the duels' characters first, and decides the duels after the ledger is written.
--   4. my_duels         new: the caller's own characters' decided duels.
--   5. log_page         my_bans' duel columns in `sources.bans`, and my_duels as `sources.duels`.
--   6. masks_change, turn, unmask, announce_turn   lock the waiting Turn's row, where masks_change locked its character's, against the order of ids once the sides are held.
--
-- Locks: after the settlement's advisory lock and its checks, the characters in id order for no key update, before any wallet. A duel's cast holds both sides in id order and then its player's wallet, a quote
-- that may spring a back holds both characters in id order (0512), and a filing or a heart takes a character's row, so none of these can hold what the settlement waits for while waiting for what it holds.
-- Ways out: a ban ends by itself after banDays, and is appealed (0508); a duel no window decides ends by itself when its window closes; a duel that failed bans nobody, its play ends at its own time, and its sides rest as any duel's do (or are free at once where the card lost its `duel`).
-- Masks: no read of an owner or a class, and no row anyone else waits on is held because of a waiting Turn. A side's sum, its ban and its row are the same whether one player owns both characters or two do, and my_duels answers a player their own characters alone.
-- Busy instance: the duels are found by the window's opening (duel_sides_by_opens), the sums are one pass over the window's own ledger rows, and the settlement's cost grows with the duels of one window.
-- Cost: no model call. No duel reaches any of this until a card with a `duel` is in the instance's list, which the plan's PR 12 brings; 6 is in force at once.

create table duel_results (
  settlement bigint not null references settlements (id),
  play uuid not null unique references acts (id),
  caster uuid not null references characters (id),
  target uuid not null references characters (id),
  caster_amount integer not null,
  target_amount integer not null,
  caster_ban uuid references acts (id),
  target_ban uuid references acts (id),
  primary key (settlement, play),
  check (caster <> target),
  check ((caster_ban is not null) = (caster_amount <= target_amount)),
  check ((target_ban is not null) = (target_amount <= caster_amount))
);

create function duel_results_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'a duel''s result is never edited; a ban is lifted or appealed, and the result stands' using errcode = '55000';
end $$;
create trigger duel_results_no_update before update or delete on duel_results for each row execute function duel_results_append_only();
create trigger duel_results_no_truncate before truncate on duel_results for each statement execute function duel_results_append_only();
-- The truncate guard fires on a restore too, as duel_sides' does.
alter table duel_results enable always trigger duel_results_no_truncate;
revoke execute on function duel_results_append_only() from public, anon, authenticated, service_role;
alter table duel_results enable row level security;
revoke all on duel_results from public, anon, authenticated, service_role;

create index duel_sides_by_opens on duel_sides (opens);

-- The duels the window from window_start to window_end decides, in play order: each side once, the caster the card Act's character. No cast here can fail.
create function duel_plays(window_start timestamptz, window_end timestamptz) returns table (play uuid, caster uuid, target uuid, duel jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.play, k.character, t.character, c.duel
  from duel_sides s
  join acts k on k.id = s.play and k.character = s.character
  join duel_sides t on t.play = s.play and t.character <> s.character
  left join card_kinds c on c.key = k.payload ->> 'card'
  where s.opens <= duel_plays.window_start
    and s.opens > coalesce((select max(x.starts_at) from settlements x where x.starts_at < duel_plays.window_start), '-infinity')
    and s.closes > duel_plays.window_start
    and not exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = s.play and e.created_at < duel_plays.window_end)
  order by k.created_at, k.id
$$;
revoke execute on function duel_plays(timestamptz, timestamptz) from public, anon, authenticated, service_role;

-- starts_at and ends_at are the settled window's, whose sums these are (as my_scored_as), and not the play's own stated times, which a retuned settlementLength can leave behind.
create view my_duels as
  select r.settlement, st.starts_at, st.ends_at, r.play, k.payload ->> 'card' as card, c.id as "character", o.id as against, o.name as against_name,
    case when d.cast_it then r.caster_amount else r.target_amount end as amount,
    case when d.cast_it then r.target_amount else r.caster_amount end as against_amount,
    case when d.cast_it then r.caster_ban else r.target_ban end as ban,
    ban_ends(case when d.cast_it then r.caster_ban else r.target_ban end) as ban_until,
    ban_ends(case when d.cast_it then r.target_ban else r.caster_ban end) as against_ban_until
  from characters c
  join duel_sides s on s.character = c.id
  join duel_results r on r.play = s.play
  join settlements st on st.id = r.settlement
  join acts k on k.id = r.play
  cross join lateral (select r.caster = c.id as cast_it) d
  join characters o on o.id = case when d.cast_it then r.target else r.caster end
  where c.owner = auth.uid();
revoke all on my_duels from public, anon, service_role;
grant select on my_duels to authenticated;

-- A settlement that lands a Turn holds the Turn's own row and never its character's (6 above). Only its player's calls and an admin's retirement ever wait on that row; withdraw_turn and retire_character need no change, since each
-- deletes the row and so waits for it.
CREATE OR REPLACE FUNCTION public.masks_change(window_end timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  in_season bigint;
  in_thread uuid;
  opened boolean;
  first_id uuid;
  written jsonb;
  r record;
begin
  if to_regclass('pg_temp.masks_named') is null then
    create temp table masks_named (n bigint, kind text, entry jsonb) on commit drop;
    create temp table masks_turns (character uuid, class_key text, loudness text, show_from boolean, show_to boolean, name text, was text, due_at timestamptz, announce_act uuid) on commit drop;
  end if;
  truncate masks_named, masks_turns;
  -- The Turns asked before the window's end take effect at it; their own rows are locked first, in
  -- one order, so a turn() racing this one waits and then reads what took effect. Never their
  -- characters' rows: any player's cast or quote waits on those, and the wait would say a Turn is
  -- there. What a loud Turn says is read before the Turn is written.
  perform 1 from pending_turns p where p.asked_at < window_end order by p.character for update;
  -- The backstop (the design's section 3): a Turn whose character revealed at or after the window's end does not take effect behind
  -- that reveal, which would make it false on its own date (#22). The claim (unmask) refuses such a reveal from the moment the run
  -- claims its window, but the run claims it only after it has asked for it: pg_cron's call, the function's start and
  -- next_settlement_window fall between the window's end and the claim. The Turn waits for the next window instead, by itself, and
  -- its player can change or withdraw it meanwhile. unmask() locks the waiting Turn's row before it checks and writes, and the lock
  -- above is taken first, so a reveal goes wholly before this statement, which then sees it (a statement's snapshot is taken after
  -- the lock it waited on, under read committed), or wholly after it, naming the new class. The announcements this function writes come
  -- after this statement, so a Turn's own at this window's end holds back no Turn here; the backstop stays on `unmask`, a player's
  -- reveal being always an unmask.
  insert into masks_turns
    select p.character, p.class_key, p.loudness, p.show_from, p.show_to, c.name, n.class_key, p.due_at, p.announce_act
    from pending_turns p join characters c on c.id = p.character cross join lateral class_now(p.character, window_end) n
    where p.asked_at < window_end
      and not exists (select 1 from acts a where a.kind = 'unmask' and a.character = p.character and a.created_at >= window_end);
  -- A Turn passed over is due at the first window it was passed over at; its record, never an Act, since a Turn is private.
  update pending_turns set due_at = coalesce(due_at, window_end) where asked_at < window_end and character not in (select character from masks_turns);
  insert into class_history (character, class_key, started_at, due_at, announce_act) select character, class_key, window_end, due_at, announce_act from masks_turns;
  delete from pending_turns p using masks_turns t where p.character = t.character;
  insert into masks_named (n, kind, entry)
    select (select count(*) from masks_named) + row_number() over (order by name, character), 'turn',
      jsonb_build_object('character', character, 'name', name, 'loudness', loudness)
      || case when show_from then jsonb_build_object('was', was) else '{}'::jsonb end
      || case when show_to then jsonb_build_object('class', class_key) else '{}'::jsonb end
    from masks_turns where loudness <> 'silent' and announce_act is null;
  if not exists (select 1 from masks_named m join characters c on c.id = (m.entry ->> 'character')::uuid where c.retired_at is null and c.staff is null) then return null; end if;

  select id into in_season from seasons where starts_at < window_end and (ends_at is null or ends_at >= window_end) order by starts_at desc limit 1;
  select p.in_thread, p.opened into in_thread, opened from promos_thread(in_season) p;
  for r in
    select m.kind, m.entry from masks_named m join characters c on c.id = (m.entry ->> 'character')::uuid
    where c.retired_at is null and c.staff is null order by m.n
  loop
    written := write_announce((r.entry ->> 'character')::uuid, in_thread, r.kind, r.entry ->> 'was', r.entry ->> 'class', window_end);
    first_id := coalesce(first_id, (written ->> 'id')::uuid);
    perform broadcast_later('thread:' || (written ->> 'thread'), 'act', written);
  end loop;
  return first_id;
end $function$;

CREATE OR REPLACE FUNCTION public.turn(through uuid, to_class text, loudness text, show_from boolean, show_to boolean, in_thread uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  was text;
  last_turn timestamptz;
  next_allowed timestamptz;
  posted jsonb;
begin
  perform acting(through);
  if loudness is null or loudness not in ('silent', 'announced') then
    raise exception 'a Turn is silent or announced' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if show_from is null or show_to is null then
    raise exception 'a Turn names its classes or does not' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if loudness = 'silent' and (show_from or show_to) then
    raise exception 'a silent Turn names no class' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if loudness = 'announced' and in_thread is null then
    raise exception 'an announced Turn is posted in a thread' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if loudness = 'silent' and in_thread is not null then
    raise exception 'a silent Turn is posted nowhere' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if not exists (select 1 from class_kinds where key = to_class) then
    raise exception 'there is no class "%"', to_class using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- One Turn of a character's at a time, and none while a settlement makes one take effect
  -- (masks_change locks the waiting Turn's row), so the cooldown is read from what took effect.
  perform 1 from characters where id = through for no key update;
  perform 1 from pending_turns where character = through for update;
  -- A committed Turn stands until it takes effect.
  perform committed_turn_refusal(through);
  select class_key into was from class_now(through, 'infinity');
  if was = to_class then
    if exists (select 1 from pending_turns where character = through) then
      raise exception 'this character already is one: withdraw its waiting Turn to keep it' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    raise exception 'this character already is one' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- The cooldown runs from the last Turn's taking effect; a character's first class is not a Turn.
  select max(started_at) into last_turn from class_history h
  where h.character = through and h.started_at > (select min(started_at) from class_history where character = through);
  next_allowed := last_turn + span_interval(setting('turnCooldown'));
  if next_allowed > now() then
    raise exception 'this character can Turn again at %', to_char(next_allowed at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      using hint = 'kayfabb.refusal', errcode = 'P0001';
  end if;
  if loudness = 'announced' then perform turn_thread_checks(through, in_thread); end if;
  -- Asked again before the settlement, it is the same Turn, changed.
  insert into pending_turns (character, class_key, loudness, show_from, show_to) values (through, to_class, loudness, show_from, show_to)
  on conflict (character) do update set class_key = excluded.class_key, loudness = excluded.loudness, show_from = excluded.show_from, show_to = excluded.show_to,
    asked_at = clock_timestamp(), due_at = null;
  if loudness = 'announced' then
    posted := write_announce(through, in_thread, 'turn', case when show_from then was end, case when show_to then to_class end, clock_timestamp(), true);
    update pending_turns set announce_act = (posted ->> 'id')::uuid where character = through;
  end if;
  -- Read at the moment it was asked, as masks_change() reads asked_at.
  return jsonb_build_object('pending', true, 'class', to_class, 'loudness', loudness, 'show_from', show_from, 'show_to', show_to,
    'takes_effect_at', next_settlement_at(clock_timestamp()))
    || case when posted is not null then jsonb_build_object('announcement', posted) else '{}'::jsonb end;
end $function$;

CREATE OR REPLACE FUNCTION public.unmask(through uuid, in_thread uuid, message text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  said text := coalesce(message, '');
  on_board uuid;
begin
  perform acting(through);
  perform not_banned(through);
  if char_length(said) > 200 then raise exception 'the message is at most 200 characters' using hint = 'kayfabb.refusal', errcode = '22001'; end if;
  select board into on_board from threads where id = in_thread;
  if on_board is null then raise exception 'there is no such thread' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform not_the_systems(on_board);
  perform 1 from characters where id = through for no key update;
  -- And its waiting Turn's, which masks_change locks: a reveal goes wholly before that Turn takes effect or wholly after.
  perform 1 from pending_turns where character = through for update;
  if exists (select 1 from class_reveals r
             cross join lateral (select x.class_key, x.started_at from class_history x where x.character = through order by x.started_at desc limit 1) h
             where r.character = through and r.class = h.class_key and r.at >= h.started_at) then
    raise exception 'that character''s class is already public; after a Turn, the new class can be revealed' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if exists (select 1 from pending_turns p where p.character = through and (
       next_settlement_at(p.asked_at) <= now()
       or exists (select 1 from settlement_claims k
                  where k.window_end > p.asked_at and k.window_end <= now()
                    and not exists (select 1 from settlements s where s.ends_at > k.window_start)
                    and not exists (select 1 from acts a where a.kind = 'unmask' and a.character = p.character and a.created_at >= k.window_end)))) then
    raise exception 'this character''s Turn takes effect at the settlement now due; reveal once it has run, or withdraw the Turn' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  return write_unmask(through, in_thread, 'act', now(), said);
end $function$;

CREATE OR REPLACE FUNCTION public.announce_turn(through uuid, in_thread uuid, show_from boolean, show_to boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  p pending_turns%rowtype;
  was text;
  posted jsonb;
begin
  perform acting(through);
  if show_from is null or show_to is null then
    raise exception 'a Turn names its classes or does not' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  perform 1 from characters where id = through for no key update;
  -- Locked, as masks_change locks it: one that took effect while this waited is not announced.
  select * into p from pending_turns where character = through for update;
  if not found then raise exception 'no Turn of that character is waiting' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  if p.announce_act is not null then raise exception 'that Turn was announced already' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
  if in_thread is null then raise exception 'an announced Turn is posted in a thread' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  perform turn_thread_checks(through, in_thread);
  select class_key into was from class_now(through, 'infinity');
  posted := write_announce(through, in_thread, 'turn', case when show_from then was end, case when show_to then p.class_key end, clock_timestamp(), true);
  update pending_turns set loudness = 'announced', show_from = announce_turn.show_from, show_to = announce_turn.show_to, announce_act = (posted ->> 'id')::uuid where character = through;
  return jsonb_build_object('pending', true, 'class', p.class_key, 'loudness', 'announced', 'show_from', show_from, 'show_to', show_to,
    'takes_effect_at', next_settlement_at(p.asked_at), 'announcement', posted);
end $function$;

CREATE OR REPLACE FUNCTION public.apply_settlement(window_start timestamp with time zone, window_end timestamp with time zone, entries jsonb, class_totals jsonb DEFAULT '{}'::jsonb, paid jsonb DEFAULT '[]'::jsonb, shares jsonb DEFAULT '[]'::jsonb, crowd jsonb DEFAULT '[]'::jsonb, tallied jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  last_end timestamptz;
  open_season bigint;
  season_end timestamptz;
  settled bigint;
  tally uuid;
  revealed jsonb;
  masks_failed text;
  reveal_failed text;
  bad integer;
  r record;
  crowd_each bigint;
  crowd_most integer;
  problem text;
  duel record;
  duel_days integer;
  caster_banned uuid;
  target_banned uuid;
begin
  -- One settlement at a time, whoever runs it.
  perform pg_advisory_xact_lock(hashtext('kayfabb.apply_settlement'));
  if window_end <= window_start then raise exception 'a window ends after it starts' using errcode = '22023'; end if;
  if exists (select 1 from settlements where starts_at = window_start and ends_at = window_end) then
    return jsonb_build_object('applied', false, 'reason', 'already settled');
  end if;
  select max(ends_at) into last_end from settlements;
  -- Windows follow one another; the one gap allowed is between two seasons, where no season
  -- holds the last window's end and this one starts at the next season's start.
  if last_end is not null and window_start <> last_end and not (
       not exists (select 1 from seasons where starts_at <= last_end and (ends_at is null or ends_at > last_end))
       and window_start = (select min(starts_at) from seasons where starts_at > last_end)) then
    raise exception 'this window starts at %, but the last settled window ended at %', window_start, last_end using errcode = '22023';
  end if;
  select id, coalesce(ends_at, starts_at + span_interval(setting('seasonLength'))) into open_season, season_end
  from seasons where starts_at <= window_start and (ends_at is null or ends_at >= window_end);
  -- An open season ends where its length runs out, and a window never runs past that: the one
  -- that reaches it is the season's last (next_settlement_window, 0004, stops there too). Where
  -- the length was shortened past the windows already settled, the next window is whole and the
  -- season ends with it.
  if open_season is null or (window_start < season_end and season_end < window_end) then
    raise exception 'no season holds the window from % to %', window_start, window_end using errcode = 'P0002';
  end if;

  if jsonb_typeof(entries) <> 'array' then raise exception 'entries are a list' using errcode = '22023'; end if;
  -- CASE, so the type is read before the cast; the range is an integer's.
  select count(*) into bad from jsonb_array_elements(entries) e
  where not exists (select 1 from characters c where c.id = (e ->> 'character')::uuid and c.owner = (e ->> 'player')::uuid)
     or case when jsonb_typeof(e -> 'amount') <> 'number' then true
             else (e ->> 'amount')::numeric <> trunc((e ->> 'amount')::numeric) or abs((e ->> 'amount')::numeric) > 2147483647 end;
  if bad > 0 then raise exception '% entries name a character their player does not play, or an amount that is not whole', bad using errcode = '22023'; end if;
  -- An entry's params, where it has them: the numbers its reason's words state, each a number by its key (0073), and the card it names, a string. The engine writes
  -- them from the settings it settled under, so anything else is a fault in the call, never repaired here.
  if exists (select 1 from jsonb_array_elements(entries) e
             -- CASE, so the type is read before jsonb_each, which refuses anything but an object in words of its own.
             where e ? 'params' and jsonb_typeof(e -> 'params') <> 'null'
               and case when jsonb_typeof(e -> 'params') <> 'object' then true
                        else exists (select 1 from jsonb_each(e -> 'params') p
                                     where case when p.key = 'card' then jsonb_typeof(p.value) <> 'string' or char_length(p.value #>> '{}') not between 1 and 64
                                                else jsonb_typeof(p.value) <> 'number' end) end) then
    raise exception 'an entry''s params are numbers by key' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(class_totals, '{}')) <> 'object' or exists (
    select 1 from jsonb_each(coalesce(class_totals, '{}')) t
    where case when jsonb_typeof(t.value) <> 'number' then true
               else (t.value #>> '{}')::numeric <> trunc((t.value #>> '{}')::numeric) or abs((t.value #>> '{}')::numeric) > 2147483647 end
       or not exists (select 1 from class_kinds k where k.key = t.key)) then
    raise exception 'class totals are whole amounts keyed by a class the instance has' using errcode = '22023';
  end if;
  -- Each paid vote: a player who has an account, an Act, a weight inside one vote, and the four
  -- quadrants' shares of it, each from 0 to 1, together one vote. A vote paid before keeps its weight.
  if jsonb_typeof(coalesce(paid, '[]')) <> 'array' or exists (
    select 1 from jsonb_array_elements(coalesce(paid, '[]')) v
    where jsonb_typeof(v -> 'weight') is distinct from 'number' or (v ->> 'weight')::numeric < 0 or (v ->> 'weight')::numeric > 1
       or jsonb_typeof(v -> 'shares') is distinct from 'object'
       or (select count(*) from jsonb_each(v -> 'shares')) <> 4
       or exists (select 1 from jsonb_each(v -> 'shares') s
                  where s.key not in ('excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative')
                     or jsonb_typeof(s.value) <> 'number' or (s.value #>> '{}')::numeric < 0 or (s.value #>> '{}')::numeric > 1)
       or abs((select sum((s.value #>> '{}')::numeric) from jsonb_each(v -> 'shares') s) - 1) > 0.000001
       or not exists (select 1 from accounts x where x.id = (v ->> 'player')::uuid)
       or not exists (select 1 from acts x where x.id = (v ->> 'act')::uuid)) then
    raise exception 'paid votes are a player, an Act, a weight of at most one vote, and four shares that make one vote' using errcode = '22023';
  end if;
  -- The net crowd floor each paid vote carries (0417), when it carries one: an object of the four quadrants' amounts, none below 0; absent is none paid.
  if exists (select 1 from jsonb_array_elements(coalesce(paid, '[]')) v
             where v ? 'floored' and (jsonb_typeof(v -> 'floored') <> 'object'
                or exists (select 1 from jsonb_each(v -> 'floored') f
                           where f.key not in ('excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative')
                              or jsonb_typeof(f.value) <> 'number' or (f.value #>> '{}')::numeric < 0))) then
    raise exception 'a paid vote''s crowd floor is an amount of at least 0 on each of the four quadrants' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(paid, '[]')) v join paid_votes p on p.account = (v ->> 'player')::uuid and p.act = (v ->> 'act')::uuid
             where p.weight <> (v ->> 'weight')::numeric) then
    raise exception 'a paid vote''s weight is fixed in the window it was first paid; this one changes it' using errcode = '22023';
  end if;

  -- Each share: an entry of this call by its character and reason, an Act there is, one of the
  -- four quadrants or none, and whole hundredths that are not 0; one per entry, Act and quadrant;
  -- and an entry's shares, where it has any, add up to it (engine/rules/settle.ts's shareEntries).
  -- One entry per character, reason and card, as settle() sums them (the ledger's unique index, above):
  -- the shares are checked against it, and it against them.
  if exists (select 1 from jsonb_array_elements(entries) e group by (e ->> 'character')::uuid, e ->> 'reason', coalesce(e -> 'params' ->> 'card', '') having count(*) > 1) then
    raise exception 'two entries name one character and reason and card' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(shares, '[]')) <> 'array' then raise exception 'shares are a list' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(shares, '[]')) s
             where jsonb_typeof(s) <> 'object' or not exists (
               select 1 from jsonb_array_elements(entries) e
               where e ->> 'character' = s ->> 'character' and e ->> 'reason' = s ->> 'reason' and coalesce(e -> 'params' ->> 'card', '') = coalesce(s ->> 'card', '')
                 and (e ->> 'amount')::numeric <> 0)) then
    raise exception 'a share names no entry of this call' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(shares, '[]')) s
             where case when coalesce(s ->> 'act', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then true
                        else not exists (select 1 from acts x where x.id = (s ->> 'act')::uuid) end) then
    raise exception 'a share names an Act that does not exist' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(shares, '[]')) s
             where jsonb_typeof(s -> 'quadrant') is distinct from 'null' and s ? 'quadrant'
               and (jsonb_typeof(s -> 'quadrant') <> 'string' or s ->> 'quadrant' not in ('excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative'))) then
    raise exception 'a share''s quadrant is none of the four' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(shares, '[]')) s
             where case when jsonb_typeof(s -> 'amount') is distinct from 'number' then true
                        else (s ->> 'amount')::numeric = 0 or (s ->> 'amount')::numeric <> trunc((s ->> 'amount')::numeric) or abs((s ->> 'amount')::numeric) > 2147483647 end) then
    raise exception 'a share''s amount is whole hundredths, never 0' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(shares, '[]')) s
             group by (s ->> 'character')::uuid, s ->> 'reason', coalesce(s ->> 'card', ''), (s ->> 'act')::uuid, coalesce(s ->> 'quadrant', '') having count(*) > 1) then
    raise exception 'two shares name one entry''s Act and quadrant' using errcode = '22023';
  end if;
  if exists (select 1 from (select s ->> 'character' as character, s ->> 'reason' as reason, coalesce(s ->> 'card', '') as card, sum((s ->> 'amount')::numeric) as total
                            from jsonb_array_elements(coalesce(shares, '[]')) s group by 1, 2, 3) g
             where g.total is distinct from (select sum((e ->> 'amount')::numeric) from jsonb_array_elements(entries) e
                                             where e ->> 'character' = g.character and e ->> 'reason' = g.reason and coalesce(e -> 'params' ->> 'card', '') = g.card)) then
    raise exception 'an entry''s shares add up to it' using errcode = '22023';
  end if;

  -- Crowd pay (docs/plans/2026-11-20-crowd-pay-design.md, section 5): the Acts each player is paid for, as engine/rules/settle.ts's crowdPay sends them. Each is read here against what settlement_input sends, line for line, and refused
  -- in words of its own where the engine would never have sent it: an Act of the window's `acts` (a character's, not a gift, not a staff character's, not a play an admin ended before the window's end), by a character of another
  -- player, that the player first reacted to inside the window (reactions: unique (act, reactor_account, kind) serves the one probe for each Act). The amount is never sent: it is the Acts counted times crowdPayEach, below.
  if jsonb_typeof(coalesce(crowd, '[]')) <> 'array' then raise exception 'crowd pay is a list' using errcode = '22023'; end if;
  -- Times are compared in the whole milliseconds settlement_input sends, as the engine counts them.
  -- Read only where there is crowd pay to check, so a window that sends none (an old caller's, a retried one's) needs neither setting.
  if jsonb_array_length(coalesce(crowd, '[]')) > 0 then
    crowd_each := (setting('crowdPayEach'))::bigint;
    crowd_most := (setting('crowdPayMost'))::integer;
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(crowd, '[]')) c
             where case when jsonb_typeof(c) <> 'object' then true
                        when (select count(*) from jsonb_object_keys(c)) <> 2 or not (c ? 'player' and c ? 'acts') then true
                        when jsonb_typeof(c -> 'player') <> 'string' or (c ->> 'player') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then true
                        when jsonb_typeof(c -> 'acts') <> 'array' or jsonb_array_length(c -> 'acts') = 0 then true
                        else exists (select 1 from jsonb_array_elements(c -> 'acts') a
                                     where jsonb_typeof(a) <> 'string' or (a #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') end) then
    raise exception 'a crowd pay row is a player and a list of Act ids, and nothing else' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(crowd, '[]')) c where not exists (select 1 from accounts x where x.id = (c ->> 'player')::uuid)) then
    raise exception 'a crowd pay row names a player with no account' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(crowd, '[]')) c group by (c ->> 'player')::uuid having count(*) > 1) then
    raise exception 'crowd pay has two rows for one player' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(crowd, '[]')) c, jsonb_array_elements_text(c -> 'acts') a group by (c ->> 'player')::uuid, a::uuid having count(*) > 1) then
    raise exception 'an Act is listed twice for one player''s crowd pay' using errcode = '22023';
  end if;
  if crowd_each = 0 and jsonb_array_length(coalesce(crowd, '[]')) > 0 then
    raise exception 'crowd pay is switched off (crowdPayEach is 0), and a row asks for it' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(crowd, '[]')) c where jsonb_array_length(c -> 'acts') > crowd_most) then
    raise exception 'a player''s crowd pay is for more Acts than the most one settlement pays (%)', crowd_most using errcode = '22023';
  end if;
  select format(case q.why when 1 then 'crowd pay names an Act that does not exist (%s)'
                           when 2 then 'a crowd pay Act is no character''s, but The System''s own (%s)'
                           when 3 then 'a crowd pay Act is a gift, which nobody is paid for reacting to (%s)'
                           when 4 then 'a crowd pay Act is a staff character''s (%s)'
                           when 5 then 'a crowd pay Act is by one of the player''s own characters (%s)'
                           when 6 then 'a crowd pay Act is a card play ended by an admin before the window closed (%s)'
                           when 7 then 'the player did not react to a crowd pay Act inside the window (%s)'
                           when 8 then 'the player first reacted to a crowd pay Act before the window (%s)'
                           else 'a crowd pay Act was already paid to the player in an earlier settlement (%s)' end, q.act)
    into problem
  from (
    select p.act, case when x.id is null then 1
                       when x.character is null then 2
                       when x.kind = 'donation' then 3
                       when is_staff_side(x.character, x.kind, x.target_act_id) then 4
                       when exists (select 1 from characters o where o.id = x.character and o.owner = p.player) then 5
                       when exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = x.id and e.created_at < window_end) then 6
                       when f.first_ms is null or f.first_ms >= (extract(epoch from window_end) * 1000)::bigint then 7
                       when f.first_ms < (extract(epoch from window_start) * 1000)::bigint then 8
                       when exists (select 1 from crowd_paid k where k.account = p.player and k.act = p.act) then 9 end as why
    from (select (c ->> 'player')::uuid as player, a::uuid as act from jsonb_array_elements(coalesce(crowd, '[]')) c, jsonb_array_elements_text(c -> 'acts') a) p
    left join acts x on x.id = p.act
    left join lateral (select (extract(epoch from min(rx.created_at)) * 1000)::bigint as first_ms from reactions rx where rx.act = p.act and rx.reactor_account = p.player) f on true
  ) q where q.why is not null limit 1;
  if problem is not null then raise exception '%', problem using errcode = '22023'; end if;

  -- The window's tallied sums (0398): `[{act, reason, amount}]`, one for each Act and reason, as engine/rules/settle.ts returns them. An Act there is, a reason by the ledger's pattern, a whole amount that is not 0.
  -- Checked with the rest, before anything is written; written below with the window and nowhere else, so a window already applied (answered above) writes none.
  if jsonb_typeof(coalesce(tallied, '[]')) <> 'array' then raise exception 'tallied sums are a list' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(tallied, '[]')) t
             where case when jsonb_typeof(t) <> 'object' then true
                        when jsonb_typeof(t -> 'act') is distinct from 'string' or (t ->> 'act') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then true
                        when jsonb_typeof(t -> 'reason') is distinct from 'string' or (t ->> 'reason') !~ '^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$' then true
                        when jsonb_typeof(t -> 'amount') is distinct from 'number' then true
                        else (t ->> 'amount')::numeric = 0 or (t ->> 'amount')::numeric <> trunc((t ->> 'amount')::numeric) or abs((t ->> 'amount')::numeric) > 2147483647 end) then
    raise exception 'a tallied sum is an Act, a reason of the ledger''s form and a whole amount that is not 0' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(tallied, '[]')) t where not exists (select 1 from acts x where x.id = (t ->> 'act')::uuid)) then
    raise exception 'a tallied sum names an Act that does not exist' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(tallied, '[]')) t group by (t ->> 'act')::uuid, t ->> 'reason' having count(*) > 1) then
    raise exception 'two tallied sums name one Act and reason' using errcode = '22023';
  end if;

  -- The characters the rest of the settlement holds, taken first and in id order, in one statement: both sides of each duel this window decides.
  -- A cast holds both sides' rows in id order and then its player's wallet (play_card), so they are taken before wallet_move. A duel is public and a waiting Turn is not, so no row is held here for a Turn: anyone
  -- could time it. masks_change locks the Turns' own rows. A failure here fails the whole settlement, which writes nothing and is retried at the next firing.
  perform 1 from characters c
  where c.id in (select v.id from duel_plays(window_start, window_end) d cross join lateral (values (d.caster), (d.target)) v(id))
  order by c.id for no key update;

  insert into settlements (starts_at, ends_at, season) values (window_start, window_end, open_season) returning id into settled;
  insert into ledger (settlement, account, character, reason, amount, params)
  select settled, (e ->> 'player')::uuid, (e ->> 'character')::uuid, e ->> 'reason', (e ->> 'amount')::numeric::integer, nullif(e -> 'params', 'null'::jsonb)
  from jsonb_array_elements(entries) e where (e ->> 'amount')::numeric <> 0;

  insert into ledger_shares (ledger, act, quadrant, amount)
  select l.id, (s ->> 'act')::uuid, s ->> 'quadrant', (s ->> 'amount')::numeric::integer
  from jsonb_array_elements(coalesce(shares, '[]')) s
  join ledger l on l.settlement = settled and l.character = (s ->> 'character')::uuid and l.reason = s ->> 'reason'
                and coalesce(l.params ->> 'card', '') = coalesce(s ->> 'card', '');

  for r in select account, sum(amount) as total from ledger where settlement = settled group by account having sum(amount) <> 0 order by account loop
    perform wallet_move(r.account, r.total, 'settlement', settled, null);
  end loop;

  -- Crowd pay, after the settlement's own moves, so the wallet's cap's overflow lands on it: each player's Acts kept, then one wallet move of the Acts counted times crowdPayEach, in player order. No ledger row,
  -- no share, no standing and no class's total: it is no character's (design, section 2).
  for r in select (c ->> 'player')::uuid as account, c -> 'acts' as acts from jsonb_array_elements(coalesce(crowd, '[]')) c order by 1 loop
    insert into crowd_paid (settlement, account, act, most) select settled, r.account, a::uuid, crowd_most from jsonb_array_elements_text(r.acts) a;
    perform wallet_move(r.account, jsonb_array_length(r.acts) * crowd_each, 'crowd', settled, null);
  end loop;

  insert into standings (character, season, amount)
  select character, open_season, sum(amount)::integer from ledger where settlement = settled group by character
  on conflict (season, character) do update set amount = standings.amount + excluded.amount;

  -- What the window scored characters as (Task 5): the plays settlement_input sent as `scoredAs`, whether or not the character earned anything. A retried window answered above and writes none.
  insert into scored_as (settlement, character, class_key, play)
  select settled, s.character, s.class_key, s.play from scored_as_plays(window_start, window_end) s;

  insert into settlement_class_totals (settlement, class_key, amount)
  select settled, key, (value)::numeric::integer from jsonb_each_text(coalesce(class_totals, '{}'));

  insert into paid_votes (account, act, weight, shares, floored, settlement)
  select (v ->> 'player')::uuid, (v ->> 'act')::uuid, (v ->> 'weight')::numeric, v -> 'shares', coalesce(v -> 'floored', '{}'), settled from jsonb_array_elements(coalesce(paid, '[]')) v
  on conflict (account, act) do update set shares = excluded.shares, floored = excluded.floored, settlement = excluded.settlement;

  -- The window's tallied sums, in this transaction: a retried window answered above writes none, and a window never writes a row twice (the primary key says so as well).
  insert into tallied_lines (settlement, act, reason, amount)
  select settled, (t ->> 'act')::uuid, t ->> 'reason', (t ->> 'amount')::numeric::integer from jsonb_array_elements(coalesce(tallied, '[]')) t;

  -- The duels this window decides, now the ledger is written, and before masks_change and reveal_season, so each ban is of the season the window is in and is owed to its Boss. The sums are read in one pass over
  -- this window's ledger rows; a side with none is at 0, and the duels are taken in play order whatever joins the sums. The lower sum is banned, both on a tie. Each duel is a block of its own: one that fails (a card whose `duel` a reseed dropped gives play_ban no days)
  -- writes no ban and no row and leaves the settlement and the other duels standing.
  for duel in
    with sums as materialized (select l.character, sum(l.amount) as amount from ledger l where l.settlement = settled group by l.character)
    select d.play, d.caster, d.target, d.duel as numbers, coalesce(x.amount, 0) as caster_amount, coalesce(y.amount, 0) as target_amount
    from duel_plays(window_start, window_end) with ordinality d(play, caster, target, duel, nth)
    left join sums x on x.character = d.caster
    left join sums y on y.character = d.target
    order by d.nth
  loop
    begin
      duel_days := (duel.numbers ->> 'banDays')::numeric::integer;
      caster_banned := null;
      target_banned := null;
      if duel.caster_amount <= duel.target_amount then
        caster_banned := (play_ban(duel.caster, duel.play, duel_days, duel.caster_amount::integer, duel.target_amount::integer) ->> 'ban')::uuid;
      end if;
      if duel.target_amount <= duel.caster_amount then
        target_banned := (play_ban(duel.target, duel.play, duel_days, duel.caster_amount::integer, duel.target_amount::integer) ->> 'ban')::uuid;
      end if;
      insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban, target_ban)
      values (settled, duel.play, duel.caster, duel.target, duel.caster_amount::integer, duel.target_amount::integer, caster_banned, target_banned);
    exception when others then
      raise warning 'apply_settlement: the duel of play % was not decided: % (%)', duel.play, sqlerrm, sqlstate;
    end;
  end loop;

  -- Masks change at the tally, and the season's last window reveals it, in this transaction:
  -- written once with the window, so a retried window posts neither twice (0007). Each is a
  -- block of its own, so one that cannot be written (the instance's words lost, say) leaves
  -- what waited for the next settlement and says why, and never holds back the Aura: the way
  -- out is an admin's seed of what is missing, after which the next settlement does them. The
  -- tally goes first, and a Turn it makes take effect at this window's end, the season's last,
  -- is the next season's: the reveal reads only what began before its end.
  begin
    tally := masks_change(window_end);
  exception when others then
    masks_failed := sqlerrm;
  end;
  if season_end <= window_end then
    begin
      revealed := reveal_season(window_end);
    exception when others then
      reveal_failed := sqlerrm;
    end;
  end if;

  return jsonb_strip_nulls(jsonb_build_object('applied', true, 'settlement', settled,
    'entries', (select count(*) from ledger where settlement = settled),
    'tally', tally, 'revealed', revealed -> 'season', 'masks', masks_failed, 'reveal', reveal_failed));
end $function$;

CREATE OR REPLACE FUNCTION public.log_page(in_before timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  -- 1. the sources
  v_sources jsonb; v_shares jsonb; v_scored jsonb; v_turns jsonb;
  v_named uuid[] := '{}'; v_mine uuid[] := '{}'; v_pe uuid[] := '{}'; v_turn_acts uuid[] := '{}'; v_saves uuid[] := '{}'; v_card_acts uuid[] := '{}';
  -- 2. the Acts
  v_acts jsonb := '[]'; v_ac_people uuid[] := '{}'; v_reach_people uuid[] := '{}'; v_th uuid[] := '{}'; v_reach_threads uuid[] := '{}'; v_reach_boards uuid[] := '{}';
  -- 3 to 8. what the rows show
  v_people jsonb := '[]'; v_threads jsonb := '[]'; v_boards jsonb := '[]'; v_states jsonb := '[]'; v_gives jsonb := '[]'; v_standings jsonb := '[]'; v_season jsonb;
begin
  -- 1. The sources.
    WITH mine AS (
          SELECT m.id,
             m.class_since
            FROM my_characters m
         ), lg AS MATERIALIZED (
          SELECT l.settlement,
             l.starts_at,
             l.ends_at,
             l."character",
             l.reason,
             l.amount,
             l.shares_kept,
             l.params
            FROM my_ledger l
           WHERE (l.ends_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY l.ends_at DESC, l.settlement, l."character", l.reason
          LIMIT 200
         ), wl AS MATERIALIZED (
          SELECT e.settlement,
             e.kind,
             e.change,
             e.overflow,
             e.floored,
             e.balance_after,
             e.ref,
             e.at
            FROM my_wallet_events e
           WHERE (e.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY e.at DESC, e.settlement, e.kind, e.ref, e.change, e.overflow, e.floored, e.balance_after
          LIMIT 200
         ), cd AS MATERIALIZED (
          SELECT c.card,
             c.kind,
             c.act,
             c.price,
             c.at,
             c.springs,
             c.pack,
             c.repriced,
             c.pack_kind,
             c.pack_source
            FROM my_card_ledger c
           WHERE (c.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
             AND (c.kind <> ALL (ARRAY['escrowed'::text, 'unescrowed'::text, 'traded_out'::text, 'traded_in'::text]))
           ORDER BY c.at DESC, c.card, c.kind, c.act, c.price, c.pack
          LIMIT 200
         ), pk AS MATERIALIZED (
          SELECT p.id,
             p.pack,
             p.price,
             p.repriced,
             p.contents,
             p.bought_at,
             p.source
            FROM my_packs p
           WHERE (p.bought_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY p.bought_at DESC, p.id
          LIMIT 200
         ), po AS MATERIALIZED (
          SELECT p.play,
             p.post,
             p.at,
             p.reach,
             p.target_name,
             p.target_character
            FROM my_posts_played_on p
           WHERE (p.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY p.at DESC, p.play
          LIMIT 200
         ), wr AS MATERIALIZED (
          SELECT w.play,
             w.post,
             w.version,
             w.failed,
             w.opening,
             w.over,
             w.at
            FROM my_posts_written_on w
           WHERE (w.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY w.at DESC, w.play, w.version
          LIMIT 200
         ), dr AS MATERIALIZED (
          SELECT r.act,
             r.kind,
             r.play,
             r.post,
             r."character",
             r.mine,
             r.at,
             r.cells
            FROM my_draws r
           WHERE (r.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY r.at DESC, r.act, r.mine
          LIMIT 200
         ), wd AS MATERIALIZED (
          SELECT r.act,
             r.kind,
             r.play,
             r.post,
             r."character",
             r.mine,
             r.at,
             r.cells
            FROM my_walls_drawn_on r
           WHERE (r.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY r.at DESC, r.act, r.mine
          LIMIT 200
         ), sv AS MATERIALIZED (
          SELECT p.play,
             p.post,
             p.saved_at
            FROM my_posts_played_on p
           WHERE ((p.saved_at IS NOT NULL) AND (p.saved_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone)))
           ORDER BY p.saved_at DESC, p.play
          LIMIT 200
         ), se AS MATERIALIZED (
          SELECT f.play,
             f.card,
             f.post,
             f.spring,
             f.ended_at,
             f.ended_by
            FROM my_face_down f
           WHERE ((f.ended_at IS NOT NULL) AND (f.ended_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone)))
           ORDER BY f.ended_at DESC, f.play
          LIMIT 200
         ), sp AS MATERIALIZED (
          SELECT f.play,
             f.card,
             f.post,
             f.ends_at,
             f.passed_at
            FROM my_face_down f
           WHERE ((f.passed_at IS NOT NULL) AND (f.spring IS NULL) AND (f.passed_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone)))
           ORDER BY f.passed_at DESC, f.play
          LIMIT 200
         ), ca AS MATERIALIZED (
          SELECT c.play,
             c.card,
             c.post,
             c.trap,
             c.spring,
             c.price,
             c.at
            FROM my_caught c
           WHERE (c.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY c.at DESC, c.play
          LIMIT 200
         ), en AS MATERIALIZED (
          SELECT e.card_end,
             e.play,
             e.card,
             e.at,
             e.side,
             e.reach,
             e.target_name,
             e.post_author_name,
             e.caster_name,
             e."character"
            FROM my_cards_ended e
           WHERE (e.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY e.at DESC, e.card_end
          LIMIT 200
         ), inf AS MATERIALIZED (
          SELECT i.infraction,
             i."character",
             i.at,
             i.band,
             i.points,
             i.rule_number,
             i.rule,
             i.mod_name,
             i.post,
             i.post_seq,
             i.thread,
             i.expires_at,
             i.relief,
             i.emptied_at,
             i.card_relief,
             i.fall_play
            FROM my_infractions i
           WHERE (i.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY i.at DESC, i.infraction
          LIMIT 200
         ), bn AS MATERIALIZED (
          SELECT b.ban,
             b."character",
             b.at,
             b.days,
             b.until,
             b.infraction,
             b.rule,
             b.thread,
             b.ruling,
             b.own_until,
             b.lifted_at,
             b.lifted_card,
             b.play,
             b.card,
             b.against,
             b.against_name,
             b.own_amount,
             b.against_amount
            FROM my_bans b
           WHERE (b.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY b.at DESC, b.ban
          LIMIT 200
         ), du AS MATERIALIZED (
          SELECT d.settlement,
             d.starts_at,
             d.ends_at,
             d.play,
             d.card,
             d."character",
             d.against,
             d.against_name,
             d.amount,
             d.against_amount,
             d.ban,
             d.ban_until,
             d.against_ban_until
            FROM my_duels d
           WHERE (d.ends_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY d.ends_at DESC, d.settlement, d."character", d.play
          LIMIT 200
         ), fl AS MATERIALIZED (
          SELECT f.infraction,
             f."character",
             f.at,
             f.post,
             f.post_seq,
             f.thread,
             f.rule,
             f.points,
             f.mod_name,
             f.taker_name
            FROM my_falls_taken f
           WHERE (f.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY f.at DESC, f.infraction
          LIMIT 200
         ), gm AS MATERIALIZED (
          SELECT g.move,
             g."character",
             g.at,
             g.thread,
             g.seq,
             g."group",
             g.board,
             g.board_name,
             g.expires_at,
             g.landed_until,
             g.check_at,
             g.demand,
             g.office,
             g.ended_why,
             g.ended_by,
             g.ended_at,
             g.ruling,
             g.ruled_at,
             g.ruled_until,
             g.ruled_office
            FROM my_group_moves g
           WHERE (g.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY g.at DESC, g.move
          LIMIT 200
         ), rp AS MATERIALIZED (
          SELECT r.report,
             r."character",
             r.at,
             r.post,
             r.post_seq,
             r.thread,
             r.verdict,
             r.verdict_at,
             r.mod_name,
             r.refund,
             r.verdict_act,
             r.visit_opened
            FROM my_reports r
           WHERE (r.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY r.at DESC, r.report
          LIMIT 200
         ), ap AS MATERIALIZED (
          SELECT a.appeal,
             a."character",
             a.at,
             a.punishment,
             a.punishment_kind,
             a.post_seq,
             a.thread,
             a.verdict,
             a.ruled_at,
             a.points_delta,
             a.hearer_name,
             a.refund,
             a.ruling_act
            FROM my_appeals a
           WHERE (a.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY a.at DESC, a.appeal
          LIMIT 200
         ), cs AS MATERIALIZED (
          SELECT c.kind,
             c.id,
             c.at,
             c."character",
             c.outcome,
             c.item,
             c.text,
             c.copies,
             c.trophy,
             c.name,
             c.by,
             c.by_name,
             c.season,
             c.place,
             c.line,
             c.to_name
            FROM cosmetic_log_rows(log_page.in_before, 200) c(kind, id, at, "character", outcome, item, text, copies, trophy, name, by, by_name, season, place, line, to_name)
           ORDER BY c.at DESC, c.kind, c.id
         ), sh AS MATERIALIZED (
          SELECT s.settlement,
             s."character",
             s.reason,
             s.act,
             s.quadrant,
             s.amount,
             s.card
            FROM my_ledger_shares s
           WHERE (s.settlement IN ( SELECT x.settlement
                    FROM lg x))
         ), cp AS MATERIALIZED (
          -- The caller's own crowd rows for the settlements the wallet rows read name, with each window; a row of another player's is in no one's view (my_crowd_paid).
          -- Row bound: the wallet rows read are at most 200 settlements, and a settlement pays one player at most its `most` Acts (the cap recorded when it was paid), so at most 200 times `most` rows.
          -- `most` is that recorded cap, so the log says "the most one settlement pays" of the cap in force then, not today's setting.
          SELECT c.settlement,
             c.act,
             c.most,
             s.starts_at,
             s.ends_at
            FROM my_crowd_paid c
              JOIN settlements s ON s.id = c.settlement
           WHERE (c.settlement IN ( SELECT x.settlement
                    FROM wl x
                   WHERE ((x.kind = 'crowd'::text) AND (x.settlement IS NOT NULL))))
         ), sa AS MATERIALIZED (
          SELECT s.settlement,
             s."character",
             s.named_class,
             s.play,
             s.card,
             s.starts_at,
             s.ends_at
            FROM my_scored_as s
           WHERE (s.ends_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY s.ends_at DESC, s.settlement, s."character"
          LIMIT 200
         ), bl AS MATERIALIZED (
          SELECT b.act,
             b.poll,
             b."character",
             b.picks,
             b.created_at AS at,
             (p.payload ->> 'question'::text) AS question,
             ((p.payload ->> 'secret'::text))::boolean AS secret,
             (p.payload -> 'options'::text) AS options,
             COALESCE(( SELECT (jsonb_array_length(o.picks) > 0)
                    FROM my_ballots o
                   WHERE o.poll = b.poll AND o."character" = b."character" AND (o.created_at, o.act) < (b.created_at, b.act)
                   ORDER BY o.created_at DESC, o.act DESC
                  LIMIT 1), false) AS changed,
             jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) AS place
            FROM (((my_ballots b
              JOIN acts_public p ON ((p.id = b.poll)))
              JOIN acts_public pp ON ((pp.id = p.target_act_id)))
              JOIN threads t ON ((t.id = pp.thread)))
           WHERE (b.created_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY b.created_at DESC, b.act
          LIMIT 200
         ), pcl AS MATERIALIZED (
          SELECT k.act,
             k.poll,
             k."character",
             k.created_at AS at,
             (p.payload ->> 'question'::text) AS question,
             jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) AS place
            FROM ((((my_poll_closes k
              JOIN acts_public p ON ((p.id = k.poll)))
              JOIN acts_public pp ON ((pp.id = p.target_act_id)))
              JOIN threads t ON ((t.id = pp.thread))))
           WHERE (k.created_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY k.created_at DESC, k.act
          LIMIT 200
         ), mv AS MATERIALIZED (
          SELECT v.move,
             v.at,
             v.thread,
             v."character",
             v.from_board,
             v.to_board,
             v.title,
             v.from_name,
             v.to_name
            FROM my_threads_moved v
           WHERE (v.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY v.at DESC, v.move
          LIMIT 200
         ), tr AS MATERIALIZED (
          SELECT t.event,
             t.offer,
             t.at,
             t.gave,
             t.got,
             t.want,
             t.ends_at
            FROM my_trade_log_rows(log_page.in_before, 200) t
           ORDER BY t.at DESC, t.event, t.offer
         ), tn AS MATERIALIZED (
          SELECT t.act,
             t."character",
             t.at,
             t.was
            FROM turns_announced t
           WHERE (t."character" IN ( SELECT m.id
                    FROM mine m))
           ), named(id) AS (
          SELECT x.act
            FROM sh x
           WHERE (x.act IS NOT NULL)
         UNION
          SELECT t.act
            FROM tn t
           WHERE (EXISTS ( SELECT 1
                    FROM mine m
                   WHERE ((m.id = t."character") AND (date_trunc('milliseconds'::text, m.class_since) = date_trunc('milliseconds'::text, t.at)))))
         UNION
          SELECT x.act
            FROM cd x
           WHERE (x.act IS NOT NULL)
         UNION
          SELECT x.play
            FROM po x
         UNION
          SELECT x.post
            FROM po x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.play
            FROM wr x
         UNION
          SELECT x.post
            FROM wr x
         UNION
          SELECT x.play
            FROM dr x
         UNION
          SELECT x.post
            FROM dr x
         UNION
          SELECT x.play
            FROM wd x
         UNION
          SELECT x.post
            FROM wd x
         UNION
          SELECT x.play
            FROM sv x
         UNION
          SELECT x.post
            FROM sv x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.post
            FROM se x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.spring
            FROM se x
           WHERE (x.spring IS NOT NULL)
         UNION
          SELECT x.post
            FROM sp x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.play
            FROM ca x
         UNION
          SELECT x.post
            FROM ca x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.play
            FROM en x
         UNION
          SELECT x.ref
            FROM wl x
           WHERE ((x.kind = ANY (ARRAY['bribe'::text, 'gift_out'::text, 'gift_in'::text])) AND (x.ref IS NOT NULL))
         UNION
          SELECT x.act
            FROM cp x
         )
  SELECT jsonb_build_object('ledger', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character", x.reason) AS jsonb_agg
            FROM lg x), '[]'::jsonb), 'wallet', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.settlement, x.kind, x.ref, x.change, x.overflow, x.floored, x.balance_after) AS jsonb_agg
            FROM wl x), '[]'::jsonb), 'cards', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.card, x.kind, x.act, x.price, x.pack) AS jsonb_agg
            FROM cd x), '[]'::jsonb), 'packs', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.bought_at DESC, x.id) AS jsonb_agg
            FROM pk x), '[]'::jsonb), 'playsOnMine', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.play) AS jsonb_agg
            FROM po x), '[]'::jsonb), 'writes', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.play, x.version) AS jsonb_agg
            FROM wr x), '[]'::jsonb), 'draws', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act, x.mine) AS jsonb_agg
            FROM dr x), '[]'::jsonb), 'wallsDrawn', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act, x.mine) AS jsonb_agg
            FROM wd x), '[]'::jsonb), 'saves', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.saved_at DESC, x.play) AS jsonb_agg
            FROM sv x), '[]'::jsonb), 'setEnds', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ended_at DESC, x.play) AS jsonb_agg
            FROM se x), '[]'::jsonb), 'setPasses', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.passed_at DESC, x.play) AS jsonb_agg
            FROM sp x), '[]'::jsonb), 'caught', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.play) AS jsonb_agg
            FROM ca x), '[]'::jsonb), 'ended', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.card_end) AS jsonb_agg
            FROM en x), '[]'::jsonb), 'infractions', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.infraction) AS jsonb_agg
            FROM inf x), '[]'::jsonb), 'bans', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.ban) AS jsonb_agg
            FROM bn x), '[]'::jsonb), 'duels', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character", x.play) AS jsonb_agg
            FROM du x), '[]'::jsonb), 'falls', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.infraction) AS jsonb_agg
            FROM fl x), '[]'::jsonb), 'groupMoves', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.move) AS jsonb_agg
            FROM gm x), '[]'::jsonb), 'reports', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.report) AS jsonb_agg
            FROM rp x), '[]'::jsonb), 'appeals', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.appeal) AS jsonb_agg
            FROM ap x), '[]'::jsonb), 'cosmetics', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.kind, x.id) AS jsonb_agg
            FROM cs x), '[]'::jsonb), 'crowd', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.settlement DESC, ((x.act)::text COLLATE "C")) AS jsonb_agg
            FROM cp x), '[]'::jsonb), 'ballots', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act) AS jsonb_agg
            FROM bl x), '[]'::jsonb), 'pollCloses', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act) AS jsonb_agg
            FROM pcl x), '[]'::jsonb), 'moved', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.move) AS jsonb_agg
            FROM mv x), '[]'::jsonb), 'trades', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.event, x.offer) AS jsonb_agg
            FROM tr x), '[]'::jsonb)),
         COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.settlement DESC, x."character", x.reason, x.card, x.act, x.quadrant) AS jsonb_agg
            FROM sh x), '[]'::jsonb),
         COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character") AS jsonb_agg
            FROM sa x), '[]'::jsonb),
         COALESCE(( SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.at, ((t.act)::text COLLATE "C")) AS jsonb_agg
            FROM tn t), '[]'::jsonb),
         array(SELECT n.id FROM named n),
         array(SELECT m.id FROM mine m),
         array(SELECT x."character" FROM dr x WHERE (NOT (x."character" IN ( SELECT m.id FROM mine m)))
               UNION SELECT x."character" FROM wd x WHERE (NOT (x."character" IN ( SELECT m.id FROM mine m)))),
         array(SELECT t.act FROM tn t
                WHERE (EXISTS ( SELECT 1 FROM mine m WHERE ((m.id = t."character") AND (date_trunc('milliseconds'::text, m.class_since) = date_trunc('milliseconds'::text, t.at)))))),
         array(SELECT v.play FROM sv v),
         array(SELECT x.act FROM cd x WHERE (x.act IS NOT NULL))
    INTO v_sources, v_shares, v_scored, v_turns, v_named, v_mine, v_pe, v_turn_acts, v_saves, v_card_acts;

  -- 2. The Acts the rows name, and what they reach. walk follows an Act to the Acts it points at, two steps out; ac is those Acts through acts_public; reach is what a card on them reaches.
  if cardinality(v_named) > 0 then
    WITH RECURSIVE walk(id, depth) AS (
          SELECT n.id,
             0 AS "?column?"
            FROM unnest(v_named) n(id)
         UNION
          SELECT f.id,
             (w.depth + 1)
            FROM ((walk w
              JOIN acts_public a ON ((a.id = w.id)))
              CROSS JOIN LATERAL ( VALUES (
                         CASE
                             WHEN (a.kind = ANY (ARRAY['card'::text, 'spring'::text, 'set'::text, 'donation'::text])) THEN a.target_act_id
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = 'intercept'::text) AND ((a.payload ->> 'visit_act'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'visit_act'::text))::uuid
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = ANY (ARRAY['spring'::text, 'card'::text])) AND ((a.payload ->> 'spring'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'spring'::text))::uuid
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = 'spring'::text) AND ((a.payload ->> 'caught'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'caught'::text))::uuid
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = 'spring'::text) AND ((a.payload ->> 'by'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'by'::text))::uuid
                             ELSE NULL::uuid
                         END)) f(id))
           WHERE ((w.depth < 2) AND (f.id IS NOT NULL))
         ), ac AS MATERIALIZED (
          SELECT a.id,
             a."character",
             a.kind,
             a.thread,
             a.target_act_id,
             a.seq,
             a.created_at,
             a.payload,
             a.current_payload,
             a.edited_at,
             a.shown_edited_at,
             a.untaken,
             a.ends_at,
             a.hidden,
             a.any_hidden,
             a.concealing,
             a.payload_hidden,
             a.payload_concealing
            FROM acts_public a
           WHERE (a.id IN ( SELECT w.id
                    FROM walk w))
         ), reach AS MATERIALIZED (
          SELECT (a.payload ->> 'reach'::text) AS kind,
                 CASE
                     WHEN ((a.payload ->> (a.payload ->> 'reach'::text)) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) THEN ((a.payload ->> (a.payload ->> 'reach'::text)))::uuid
                     ELSE NULL::uuid
                 END AS target
            FROM ac a
           WHERE ((a.kind = 'card'::text) AND (jsonb_typeof((a.payload -> 'targetName'::text)) IS DISTINCT FROM 'string'::text) AND ((a.payload ->> 'reach'::text) = ANY (ARRAY['character'::text, 'thread'::text, 'board'::text])))
         )
    SELECT COALESCE(( SELECT jsonb_agg(to_jsonb(a.*) ORDER BY a.created_at, ((a.id)::text COLLATE "C")) AS jsonb_agg
            FROM ac a), '[]'::jsonb),
           array(SELECT a."character" FROM ac a WHERE ((a."character" IS NOT NULL) AND (NOT (a."character" = ANY (v_mine))))),
           array(SELECT r.target FROM reach r WHERE ((r.kind = 'character'::text) AND (r.target IS NOT NULL) AND (NOT (r.target = ANY (v_mine))))),
           array(SELECT a.thread FROM ac a WHERE ((a.id = ANY (v_turn_acts)) AND (a.thread IS NOT NULL))),
           array(SELECT r.target FROM reach r WHERE ((r.kind = 'thread'::text) AND (r.target IS NOT NULL))),
           array(SELECT r.target FROM reach r WHERE ((r.kind = 'board'::text) AND (r.target IS NOT NULL)))
      INTO v_acts, v_ac_people, v_reach_people, v_th, v_reach_threads, v_reach_boards;
    v_pe := v_pe || v_ac_people || v_reach_people;
    v_th := v_th || v_reach_threads;
  end if;

  -- 3. The people the rows show.
  if cardinality(v_pe) > 0 then
    SELECT jsonb_agg(f.face ORDER BY f.name, f.id) AS jsonb_agg
            FROM ( SELECT cp.name,
                     cp.id,
                     (to_jsonb(cp.*) || jsonb_build_object('profile', ( SELECT (to_jsonb(p.*) || profile_cosmetics(p."character"))
                            FROM ( SELECT r."character",
                                     r.title,
                                     r.signature,
                                     r.avatar_square,
                                     r.avatar_portrait,
                                     r.square_frame,
                                     r.portrait_frame,
                                     r.pip_style,
                                     r.pronouns
                                    FROM character_profiles r
                                   WHERE (r."character" = cp.id)) p))) AS face
                    FROM ( SELECT c.id,
                             c.name,
                             c.joined,
                             c.staff,
                             c.office,
                             c."group"
                            FROM characters_public c
                           WHERE (c.id = ANY (v_pe))) cp) f
      INTO v_people;
    v_people := COALESCE(v_people, '[]'::jsonb);
  end if;

  -- 4. The threads a Turn's Act or a card's reach names.
  if cardinality(v_th) > 0 then
    SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.created_at, ((t.id)::text COLLATE "C")) AS jsonb_agg
            FROM thread_open t
           WHERE (t.id = ANY (v_th))
      INTO v_threads;
    v_threads := COALESCE(v_threads, '[]'::jsonb);
  end if;

  -- 5. The boards a card's reach names.
  if cardinality(v_reach_boards) > 0 then
    SELECT jsonb_agg(to_jsonb(b.*) ORDER BY ((b.id)::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT n.id,
                     n.slug,
                     n.name,
                     n.description,
                     n.is_system,
                     n.move_act
                    FROM boards_now n
                   WHERE (n.id = ANY (v_reach_boards))) b
      INTO v_boards;
    v_boards := COALESCE(v_boards, '[]'::jsonb);
  end if;

  -- 6. The states of the plays the caller saved.
  if cardinality(v_saves) > 0 then
    SELECT jsonb_agg(to_jsonb(e.*) ORDER BY ((e.play)::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT s.play,
                     s.state,
                     s.saved_at
                    FROM effect_state s
                   WHERE (s.play = ANY (v_saves))) e
      INTO v_states;
    v_states := COALESCE(v_states, '[]'::jsonb);
  end if;

  -- 7. What the caller's own boxes on this page hold: how each was wrapped and the card or gear inside (gift_box, 0457, 0463). The boxes are the ones the page's own card rows name by Act (at most 200),
  -- found by gift_box's primary key; and only the caller's, by account = auth.uid() as well as by gift_box's own policy, so another player's box is in no one's page. Run as the caller (this function is security invoker).
  if cardinality(v_card_acts) > 0 then
    SELECT COALESCE(jsonb_agg(to_jsonb(x.*) ORDER BY ((x.box)::text COLLATE "C")), '[]'::jsonb)
      INTO v_gives
      FROM ( SELECT g.box, g.how, g.card, g.gear
               FROM gift_box g
              WHERE ((g.account = auth.uid()) AND (g.box = ANY (v_card_acts)))) x;
  end if;

  -- 8. The caller's standings, for the caller's own characters, and the season.
  if cardinality(v_mine) > 0 then
    SELECT jsonb_agg(to_jsonb(s.*) ORDER BY ((s."character")::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT c."character",
                     c.standing
                    FROM current_standings c
                   WHERE (c."character" = ANY (v_mine))) s
      INTO v_standings;
    v_standings := COALESCE(v_standings, '[]'::jsonb);
  end if;
  SELECT to_jsonb(s.*) INTO v_season FROM current_season s LIMIT 1;

  -- 9. The assembly.
  return jsonb_build_object('sources', v_sources, 'shares', v_shares, 'scoredAs', v_scored, 'acts', v_acts, 'states', v_states, 'people', v_people, 'threads', v_threads,
    'boards', v_boards, 'standings', v_standings, 'gives', v_gives, 'turns', v_turns, 'season', v_season);
end
$function$;
