-- A settlement with very many duels, and the duel's mark in a moment (issue #2420, two of its boxes; docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 8, whose rules all stand).
-- Each function replaced here is copied whole from its latest definition on main (taken from a replayed database), with only the change named.
--
--   1. act_self_characters  the same characters for the same Act. It keeps its plan (an SQL function that cannot be inlined is planned again at every call), and reads each Act of the chain once.
--   2. acts_self            the same players told. Each character's owner is asked for by its key: a join was planned for 1,000 characters, so every ban, move and spring read the whole of `characters`.
--   3. play_bans            new: writes the bans of any number of sides, in the order asked, in one statement. Acts has some 70 indexes and 30 checks that each statement sets up again, which was most of what was left of a ban.
--   4. play_ban             one ban through play_bans, which is now the one writer of a play's ban.
--   5. duels_decide         new: the bans and the duel_results rows of a list of duels, all or none.
--   6. duels_settle         new: decides a list in one block; where a duel in it fails, each half in a block of its own, down to that duel alone, so it still leaves every other standing and warns as it did.
--   7. apply_settlement     decides the duels through duels_settle, a hundred at a time, and each whose card has no `duel` left by itself. A window with no duels runs what it ran.
--   8. play_moment, spin_moment   the caster's side of a duel is in the plays above, as reach_effects and effects_above have it (0511): a moment shows the mark on both characters' posts.
--
-- Locks: as 0513. The settlement holds both sides of every duel, in id order and for no key update, before any wallet; play_bans asks for its own again, in id order, for a caller that holds none.
-- Ways out: as 0513. Masks: no owner is read but by write_alert and acts_self, as before, each to its own player's channel; a player who owns two of a hundred's banned characters is told to read their own things again once, not twice.
-- Busy instance: a settlement's cost grows with the bans it writes, and no longer with the characters there are for each. A moment's caster side is one probe of duel_sides_by_character, over the duels open then or soon after and none begun long since. Cost: no model call.

CREATE OR REPLACE FUNCTION public.act_self_characters(in_act uuid)
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
begin
  return query
  with recursive chain (id, hop, kind, "character", payload, target_act_id) as (
    select a.id, 0, a.kind, a.character, a.payload, a.target_act_id from acts a where a.id = in_act
    union all
    select t.id, c.hop + 1, t.kind, t.character, t.payload, t.target_act_id
    from chain c join acts t on t.id = c.target_act_id
    where c.hop < 2 and c.kind in ('move_end', 'card_end', 'appeal_ruling', 'appeal')
  )
  select distinct w.character from (
    select self_uuid(c.payload ->> 'character') as character from chain c
    union all select self_uuid(c.payload #>> '{params,character}') from chain c
    union all select self_uuid(c.payload ->> 'locks') from chain c
    union all select c.character from chain c where c.hop = 0 and c.kind = 'unmask'
    union all select self_uuid(b.payload ->> 'character') from chain c join ban_lifts l on l.play = c.id join acts b on b.id = l.ban
    -- An open names the opener (its own character) and the box's character, the giver's, whose hand a return changes (open_gift).
    union all select c.character from chain c where c.hop = 0 and c.kind = 'open_gift'
    union all select b.character from chain c join acts b on b.id = c.target_act_id where c.hop = 0 and c.kind = 'open_gift'
  ) w where w.character is not null;
end $function$;

CREATE OR REPLACE FUNCTION public.acts_self()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
declare one record;
begin
  if not exists (select 1 from new_acts n where n.kind = any (self_kinds())) then return null; end if;
  for one in
    -- Each owner is asked for by its character's key, in a subquery of its own, so no plan kept from a statement of many Acts reads every character for a statement of one.
    select distinct o.owner from (
      select (select c.owner from characters c where c.id = w.character) as owner
      from new_acts n cross join lateral act_self_characters(n.id) as w(character)
      where n.kind = any (self_kinds()) offset 0) o
    where o.owner is not null
  loop
    perform poke_self(one.owner);
  end loop;
  return null;
end $function$;

-- `asked` is [{who, play, days, caster_amount, target_amount}], one for each side to ban; the card and both sides are read from each play. Answers [{who, play, ban, until}] in the same order. All are written or none is: the first
-- that cannot be is refused, and its refusals are a caller's faults, which no player meets.
create function play_bans(asked jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
declare
  bad record;
  one record;
  began timestamptz;
  season_no integer;
  made jsonb;
begin
  select q.days, q.why into bad from (
    select a.nth, a.days, case when a.days is null or a.days < 1 then 'days' when k.id is null then 'play'
                               when a.who is null or a.who::text not in (k.character::text, coalesce(k.payload ->> 'character', '')) then 'side' end as why
    from rows from (jsonb_to_recordset(asked) as (who uuid, play uuid, days integer)) with ordinality a(who, play, days, nth)
    left join (acts k join card_kinds c on c.key = k.payload ->> 'card' and c.duel is not null) on k.id = a.play and k.kind = 'card') q
  where q.why is not null order by q.nth limit 1;
  if bad.why = 'days' then raise exception 'a play''s ban is at least 1 day, not %', coalesce(bad.days::text, 'nothing') using errcode = '22023'; end if;
  if bad.why = 'play' then raise exception 'a play''s ban names the play of a card with a duel' using errcode = 'P0002'; end if;
  if bad.why = 'side' then raise exception 'a play''s ban is of one of the play''s two characters' using errcode = '22023'; end if;
  -- The characters' rows, in id order, as infract and a heart take one: a ban, a filing and an unban on one character go one after the other. A caller that also takes a wallet takes these rows before it.
  perform 1 from characters c where c.id in (select a.who from jsonb_to_recordset(asked) as a(who uuid)) order by c.id for no key update;
  if exists (select 1 from jsonb_to_recordset(asked) as a(who uuid) where not exists (select 1 from characters c where c.id = a.who and c.staff is null)) then
    raise exception 'a staff character is never banned' using errcode = '22023';
  end if;
  -- Each ban is a microsecond after the one before it, so their times keep the order asked.
  began := clock_timestamp();
  season_no := coalesce((select max(s.number) from seasons s), 0);
  select jsonb_agg(jsonb_build_object('who', t.who, 'play', t.play, 'ban', gen_random_uuid(), 'at', t.at, 'until', t.at + make_interval(days => t.days)) order by t.nth) into made
  from (select a.*, began + (a.nth - 1) * interval '1 microsecond' as at from rows from (jsonb_to_recordset(asked) as (who uuid, play uuid, days integer)) with ordinality a(who, play, days, nth)) t;
  perform set_config('kayfabb.warn_writer', 'on', true);
  insert into acts (id, character, kind, thread, payload, created_at)
  select x.ban, null, 'ban', k.thread, jsonb_build_object('character', x.who, 'days', x.days, 'until', x.until, 'season', season_no, 'play_act', k.id,
    'duel', jsonb_build_object('card', k.payload ->> 'card', 'caster', k.character, 'target', k.payload ->> 'character', 'caster_amount', x.caster_amount, 'target_amount', x.target_amount)), x.at
  from rows from (jsonb_to_recordset(asked) as (who uuid, play uuid, days integer, caster_amount integer, target_amount integer), jsonb_to_recordset(made) as (ban uuid, at timestamptz, until timestamptz))
    with ordinality x(who, play, days, caster_amount, target_amount, ban, at, until, nth)
  join acts k on k.id = x.play
  order by x.nth;
  perform set_config('kayfabb.warn_writer', '', true);
  for one in select m.who, m.ban from rows from (jsonb_to_recordset(made) as (who uuid, ban uuid)) with ordinality m(who, ban, nth) order by m.nth loop
    perform write_alert(one.who, 'ruling', 'ban', one.ban, null);
  end loop;
  -- Each ban owes its entry (0509) to whoever would hear its appeal, asked once the bans are there to be asked about. With no one to hear it, it owes none.
  insert into bans_owed (ban_act, staff, season)
  select h.ban, h.staff, season_no
  from (select m.ban, m.nth, appeal_hearer(m.ban) as staff from rows from (jsonb_to_recordset(made) as (ban uuid)) with ordinality m(ban, nth) offset 0) h
  where h.staff is not null order by h.nth;
  return coalesce((select jsonb_agg(m.v - 'at' order by m.nth) from jsonb_array_elements(made) with ordinality m(v, nth)), '[]');
end $$;
revoke execute on function play_bans(jsonb) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.play_ban(who uuid, play uuid, days integer, caster_amount integer, target_amount integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  made jsonb := play_bans(jsonb_build_array(jsonb_build_object('who', who, 'play', play, 'days', days, 'caster_amount', caster_amount, 'target_amount', target_amount)));
begin
  return jsonb_build_object('ban', made -> 0 -> 'ban', 'until', made -> 0 -> 'until');
end $function$;

-- `duels` is [{play, caster, target, numbers, caster_amount, target_amount}] in play order, `numbers` the card's `duel`. The lower sum is banned, both on a tie, the caster first.
create function duels_decide(settled bigint, duels jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
declare
  made jsonb;
begin
  select play_bans(jsonb_agg(jsonb_build_object('who', s.who, 'play', d.play, 'days', (d.numbers ->> 'banDays')::numeric::integer, 'caster_amount', d.caster_amount, 'target_amount', d.target_amount) order by d.nth, s.side)) into made
  from rows from (jsonb_to_recordset(duels) as (play uuid, caster uuid, target uuid, numbers jsonb, caster_amount integer, target_amount integer)) with ordinality d(play, caster, target, numbers, caster_amount, target_amount, nth)
  cross join lateral (values (1, d.caster, d.caster_amount <= d.target_amount), (2, d.target, d.target_amount <= d.caster_amount)) s(side, who, loses)
  where s.loses;
  insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban, target_ban)
  select settled, d.play, d.caster, d.target, d.caster_amount, d.target_amount, x.ban, y.ban
  from rows from (jsonb_to_recordset(duels) as (play uuid, caster uuid, target uuid, caster_amount integer, target_amount integer)) with ordinality d(play, caster, target, caster_amount, target_amount, nth)
  left join jsonb_to_recordset(made) as x(who uuid, play uuid, ban uuid) on x.play = d.play and x.who = d.caster
  left join jsonb_to_recordset(made) as y(who uuid, play uuid, ban uuid) on y.play = d.play and y.who = d.target
  order by d.nth;
end $$;
revoke execute on function duels_decide(bigint, jsonb) from public, anon, authenticated, service_role;

-- Decides a list of duels, in play order, and never fails for one of them. The list is one block: where a duel in it fails, all of it is undone and each half is decided the same way, so a duel that fails ends in a block of its own, writes
-- no ban and no row and warns, and every other is decided. One failing duel of a hundred costs about seven more goes, not a hundred.
create function duels_settle(settled bigint, duels jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  many integer := jsonb_array_length(duels);
begin
  begin
    perform duels_decide(settled, duels);
    return;
  exception when others then
    if many <= 1 then
      raise warning 'apply_settlement: the duel of play % was not decided: % (%)', duels -> 0 ->> 'play', sqlerrm, sqlstate;
      return;
    end if;
  end;
  perform duels_settle(settled, jsonb_path_query_array(duels, '$[0 to $last]', jsonb_build_object('last', many / 2 - 1)));
  perform duels_settle(settled, jsonb_path_query_array(duels, '$[$first to last]', jsonb_build_object('first', many / 2)));
end $$;
revoke execute on function duels_settle(bigint, jsonb) from public, anon, authenticated, service_role;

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
  hundred record;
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
  -- this window's ledger rows; a side with none is at 0, and the duels are taken in play order whatever joins the sums. They are decided a hundred at a time, since a statement for each ban costs several times the ban.
  -- One that fails (a card whose `duel` a reseed dropped gives its ban no days) writes no ban and no row and leaves the settlement and the other duels standing (duels_settle).
  for hundred in
    with sums as materialized (select l.character, sum(l.amount) as amount from ledger l where l.settlement = settled group by l.character)
    select jsonb_agg(jsonb_build_object('play', d.play, 'caster', d.caster, 'target', d.target, 'numbers', d.duel, 'caster_amount', coalesce(x.amount, 0), 'target_amount', coalesce(y.amount, 0)) order by d.nth) as duels
    from duel_plays(window_start, window_end) with ordinality d(play, caster, target, duel, nth)
    left join sums x on x.character = d.caster
    left join sums y on y.character = d.target
    -- A duel whose card has no `duel` left is never decided, so it is a list of its own and undoes no other's.
    cross join lateral (select d.duel is null as dropped, case when d.duel is null then d.nth else (d.nth - 1) / 100 end as part) g
    group by g.dropped, g.part
    order by g.dropped, g.part
  loop
    perform duels_settle(settled, hundred.duels);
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

CREATE OR REPLACE FUNCTION public.play_moment(play uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
declare
  k acts%rowtype;
  on_post acts%rowtype;
  v acts%rowtype;
  recorded boolean;
  on_board uuid;
  grace interval := coalesce(span_interval((select g.value from settings g where g.key = 'editGrace')), interval '0');
  -- A play beyond a post that began before this one ends at most its reach's reachLasts after it began (play_card), so before this
  -- play's time plus that bound: each probe of play_reach reads the plays live then and none begun since, however old the play is.
  -- (An instance that lowers reachLasts later bounds an older moment by the lower span; a play that outlived it is left off that
  -- moment's list of plays above, which is words on the frame.)
  bound record;
begin
  select * into k from acts a where a.id = play_moment.play;
  -- A play on a post, or on a character (cast from the post that is its target_act_id). A thread's and a board's play are no play on a post.
  if k.id is not null and k.kind in ('card', 'set', 'spring') and k.target_act_id is not null and coalesce(k.payload ->> 'reach', 'post') in ('post', 'character') then
    select * into on_post from acts a where a.id = k.target_act_id;
  end if;
  if not coalesce(post_kind(on_post.kind), false) then raise exception 'that is no play on a post' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  -- The post's author as the projection shows it: the plays above are those at the character shown, so a post whose author is hidden has none at its author's reach.
  on_post.character := shown_author(on_post.id, on_post.character);
  select * into v from acts a where a.id = (select m.post_version from play_moments m where m.play = k.id);
  recorded := v.id is not null;
  if not recorded then
    select * into v from acts e where e.kind = 'edit' and e.target_act_id = on_post.id and e.created_at <= k.created_at
    order by e.created_at desc, e.id desc limit 1;
    if v.id is null then v := on_post; end if;
  end if;
  select t.board into on_board from threads t where t.id = on_post.thread;
  -- An instance seeded without reachLasts (settings_reach_hold makes it whole once written) bounds nothing, rather than reading none.
  select coalesce(span_interval(setting('reachLasts') -> 'character'), interval '1000 months') as character,
         coalesce(span_interval(setting('reachLasts') -> 'thread'), interval '1000 months') as thread,
         coalesce(span_interval(setting('reachLasts') -> 'board'), interval '1000 months') as board into bound;
  return jsonb_build_object(
    'version', act_projection(on_post.id) || jsonb_build_object(
      'current_payload', public_payload(v.payload, version_hidden(v.id), v.id),
      'edited_at', case when v.kind = 'edit' then v.created_at end,
      'shown_edited_at', case when v.kind = 'edit' and v.created_at > on_post.created_at + grace then v.created_at end),
    -- The rows' order is for a stable answer only: a caught play and its spring share a transaction's time, so readers order the layers
    -- themselves (inPlayOrder) and find a caught play's spring by its set, never by this order.
    'layers', jsonb_build_array(jsonb_build_object('act', act_projection(k.id), 'state', null, 'savedAt', null))
      || coalesce((select jsonb_agg(jsonb_build_object('act', to_jsonb(a), 'state', l.state, 'savedAt', l.saved_at) order by a.created_at, a.id)
                   from play_moment_layers l join acts_public a on a.id = l.layer where l.play = k.id), '[]'::jsonb)
      || coalesce((select jsonb_agg(jsonb_build_object('act', to_jsonb(e), 'state', null, 'savedAt', null) order by e.created_at, e.id)
                   from acts_public e
                   where e.kind in ('card_end', 'open_gift') and e.created_at <= k.created_at
                     and e.target_act_id in (select k.id union all select l.layer from play_moment_layers l where l.play = k.id)), '[]'::jsonb),
    'above', coalesce((
      select jsonb_agg(jsonb_build_object('play', r.play, 'reach', r.reach, 'target', r.of_target, 'ends_at', r.ends_at, 'act', to_jsonb(a))
                       order by a.created_at, a.id)
      from (
        select x.play, x.reach, x.ends_at, x.character as of_target from play_reach x where x.character = on_post.character and x.ends_at > k.created_at and x.ends_at <= k.created_at + bound.character
        union all
        -- The caster's side of a duel: play_reach holds the target's, so the target's is left to the arm above.
        select x.play, x.reach, x.ends_at, d."character" as of_target from duel_sides d join play_reach x on x.play = d.play
        where d."character" = on_post.character and d.closes > k.created_at and d.closes <= k.created_at + bound.character and x.ends_at > k.created_at and x.ends_at <= k.created_at + bound.character and x.character is distinct from d."character"
        union all
        select x.play, x.reach, x.ends_at, x.thread as of_target from play_reach x where x.thread = on_post.thread and x.ends_at > k.created_at and x.ends_at <= k.created_at + bound.thread
        union all
        select x.play, x.reach, x.ends_at, x.board as of_target from play_reach x where x.board = on_board and x.ends_at > k.created_at and x.ends_at <= k.created_at + bound.board
      ) r join acts_public a on a.id = r.play
      where a.created_at < k.created_at
        and not exists (select 1 from acts e where e.kind in ('card_end', 'open_gift') and e.target_act_id = r.play and e.created_at <= k.created_at)), '[]'::jsonb),
    'recorded', recorded,
    'at', k.created_at);
end $function$;

CREATE OR REPLACE FUNCTION public.spin_moment(spin uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
declare
  s acts%rowtype;
  k acts%rowtype;
  on_post acts%rowtype;
  v acts%rowtype;
  on_board uuid;
  grace interval := coalesce(span_interval((select g.value from settings g where g.key = 'editGrace')), interval '0');
  -- As play_moment bounds the plays above: a play beyond a post that began before the spin ends at most its reach's reachLasts after it began.
  bound record;
begin
  select * into s from acts a where a.id = spin_moment.spin and a.kind = 'spin' and a.payload ? 'at';
  if s.id is null or not exists (select 1 from spin_moments m where m.spin = s.id) then
    raise exception 'that spin names no post' using hint = 'kayfabb.refusal', errcode = 'P0002';
  end if;
  select * into k from acts a where a.id = s.target_act_id;
  select * into on_post from acts a where a.id = (s.payload ->> 'at')::uuid;
  -- The post's author as the projection shows it, as play_moment reads it: a post whose author is hidden has nothing listed at its author's reach.
  on_post.character := shown_author(on_post.id, on_post.character);
  select * into v from acts a where a.id = (select m.post_version from spin_moments m where m.spin = s.id);
  select t.board into on_board from threads t where t.id = on_post.thread;
  select coalesce(span_interval(setting('reachLasts') -> 'character'), interval '1000 months') as character,
         coalesce(span_interval(setting('reachLasts') -> 'thread'), interval '1000 months') as thread,
         coalesce(span_interval(setting('reachLasts') -> 'board'), interval '1000 months') as board into bound;
  return jsonb_build_object(
    'version', act_projection(on_post.id) || jsonb_build_object(
      'current_payload', public_payload(v.payload, version_hidden(v.id), v.id),
      'edited_at', case when v.kind = 'edit' then v.created_at end,
      'shown_edited_at', case when v.kind = 'edit' and v.created_at > on_post.created_at + grace then v.created_at end),
    'layers', jsonb_build_array(jsonb_build_object('act', act_projection(k.id), 'state', null, 'savedAt', null))
      || coalesce((select jsonb_agg(jsonb_build_object('act', to_jsonb(a), 'state', l.state, 'savedAt', l.saved_at) order by a.created_at, a.id)
                   from spin_moment_layers l join acts_public a on a.id = l.layer where l.spin = s.id), '[]'::jsonb)
      || coalesce((select jsonb_agg(jsonb_build_object('act', to_jsonb(e), 'state', null, 'savedAt', null) order by e.created_at, e.id)
                   from acts_public e
                   where e.kind in ('card_end', 'open_gift') and e.created_at <= s.created_at
                     and e.target_act_id in (select k.id union all select l.layer from spin_moment_layers l where l.spin = s.id)), '[]'::jsonb),
    'above', coalesce((
      select jsonb_agg(jsonb_build_object('play', r.play, 'reach', r.reach, 'target', r.of_target, 'ends_at', r.ends_at, 'act', to_jsonb(a))
                       order by a.created_at, a.id)
      from (
        select x.play, x.reach, x.ends_at, x.character as of_target from play_reach x where x.character = on_post.character and x.ends_at > s.created_at and x.ends_at <= s.created_at + bound.character
        union all
        -- The caster's side of a duel: play_reach holds the target's, so the target's is left to the arm above.
        select x.play, x.reach, x.ends_at, d."character" as of_target from duel_sides d join play_reach x on x.play = d.play
        where d."character" = on_post.character and d.closes > s.created_at and d.closes <= s.created_at + bound.character and x.ends_at > s.created_at and x.ends_at <= s.created_at + bound.character and x.character is distinct from d."character"
        union all
        select x.play, x.reach, x.ends_at, x.thread as of_target from play_reach x where x.thread = on_post.thread and x.ends_at > s.created_at and x.ends_at <= s.created_at + bound.thread
        union all
        select x.play, x.reach, x.ends_at, x.board as of_target from play_reach x where x.board = on_board and x.ends_at > s.created_at and x.ends_at <= s.created_at + bound.board
      ) r join acts_public a on a.id = r.play
      where a.created_at < s.created_at and r.play <> k.id
        and not exists (select 1 from acts e where e.kind in ('card_end', 'open_gift') and e.target_act_id = r.play and e.created_at <= s.created_at)), '[]'::jsonb),
    'recorded', true,
    'at', s.created_at);
end $function$;
