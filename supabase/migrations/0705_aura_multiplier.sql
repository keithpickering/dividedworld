-- The Aura multiplier, Task 4 (docs/plans/2026-12-27-aura-multiplier-plan.md; design docs/plans/2026-12-27-aura-multiplier-design.md): each settlement sets how many times over the next one counts its Aura, records
-- what it counted by, and the inputs and reads hand both on. It is what switches the multiplier on. supabase/tests/0705-aura-multiplier*.sql holds it.
--
--   settlements               multiplier (what the window counted by; null: none) and next_multiplier (what it set; null: none), both above 0, written with the row and never changed. Every signed-in player reads the table (0003), so
--                             both are public.
--   settlement_multiplier     the formula over the seven days (the setting's `days`) before a time: the posts and spun threads of players' characters, and their reactions from before it, a live totals veil's posts left out. Granted to
--                             no role.
--   acts_spins_by_time        the spun threads by time, beside acts_posts_by_time, so that the count is read by index.
--   multiplier_in_force       what a window opening at a time counts by: the latest settlement's next_multiplier, else 1 with the setting and null without. `boot` runs as the caller, so authenticated calls it.
--   apply_settlement          (0524) takes `multiplier` last (dropped and made again, the service role's alone as before), refuses one that is not in force at the window's start, and writes both columns. A call that leaves it
--                             out is refused too where the one in force is neither null nor 1; where it is, the window is applied and records none.
--   settlement_input          (0524) and estimate_input (0524): the multiplier in force and the earlier windows that counted at anything but 1.
--   my_ledger                 (0034, 0073) gains `multiplier` as its last column; log_page(timestamptz) (0690) and log_page(timestamptz, integer) (0690) hand it on in `ledger`.
--   boot                      (0488) gains `auraMultiplier` and `auraMultiplierUntil`, when the window the last settlement opened is due to close.
--
-- The masks ("A response never proves a private fact"). The multiplier is one number for everybody, from posts and reaction totals anyone could count, and a totals veil's posts are left out while it is up. It reads no player, owner
-- or class, and not who reacted: ten reactions by one player give what ten by ten give.
--
-- The release, migrations first, then the seed, the functions and the web. The deployed settle counts by the input's multiplier but never sends it. Where 1 or none is in force (every window before this migration has set
-- anything), apply_settlement applies its call as before and records none, so a window that claimed or read its input before this migration is applied by the old call after it, and the log says nothing of a multiplier for
-- it. It still sets the next one. Where that is not 1, the old settle's next call is refused and nothing is written, since it would count at 2 and record none, and its votes would later be taken back at 1; the window stays
-- unsettled and the next run of the new settle settles it, and every one after. An old page ignores the columns and keys it does not know. Votes paid before this have no multiplier and move at 1.
--
-- Cost: a settlement adds one count, the week's posts by their two indexes by time and one probe of reactions_window for each, and one setting read. The inputs add one read of settlements, a row a day.

begin;

alter table settlements add column multiplier numeric check (multiplier > 0), add column next_multiplier numeric check (next_multiplier > 0);

create index acts_spins_by_time on acts (created_at) where kind = 'spin';

-- The setting's reactionsPerPost over the average of `reactions + reactionsPerPost * typicalPosts` across `posts + typicalPosts`, to the nearest 0.05 (half up, numeric throughout and multiplied before divided, so that a half
-- step is exact), held between the setting's least and most. Null without the setting. The veils are read as reaction_tallies_open reads them (live when this runs), and a reaction counts by its own time.
create function settlement_multiplier(at timestamptz) returns numeric
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  rule jsonb := (select g.value from settings g where g.key = 'auraMultiplier');
  since timestamptz;
  per numeric;
  mixed numeric;
  posts bigint;
  reacted bigint;
begin
  if rule is null then return null; end if;
  per := (rule ->> 'reactionsPerPost')::numeric;
  mixed := (rule ->> 'typicalPosts')::numeric;
  since := settlement_multiplier.at - make_interval(days => (rule ->> 'days')::integer);
  -- Two reads, so that each kind is found by its own index by time, and one probe of reactions_window for each post.
  select count(*), coalesce(sum(r.n), 0) into posts, reacted
  from (select a.id from acts a join characters c on c.id = a."character" and c.staff is null
         where a.kind = 'post' and a.created_at >= since and a.created_at < settlement_multiplier.at
        union all
        select a.id from acts a join characters c on c.id = a."character" and c.staff is null
         where a.kind = 'spin' and a.created_at >= since and a.created_at < settlement_multiplier.at) p
  cross join lateral (select count(*) as n from reactions r where r.act = p.id and r.created_at < settlement_multiplier.at) r
  where not exists (select 1 from post_veils_live v where v.post = p.id and v.veil = 'totals');
  return trim_scale(greatest((rule ->> 'least')::numeric,
    least((rule ->> 'most')::numeric, round(per * (posts + mixed) * 20 / (reacted + per * mixed)) / 20)));
end $$;
revoke all on function settlement_multiplier(timestamptz) from public, anon, authenticated, service_role;

-- PL/pgSQL, so that its plan is kept: boot calls it on every load, and a SQL function would be planned again each time.
create function multiplier_in_force(at timestamptz) returns numeric
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
begin
  return coalesce(
    (select s.next_multiplier from settlements s where s.ends_at <= multiplier_in_force.at order by s.ends_at desc limit 1),
    (select 1::numeric from settings g where g.key = 'auraMultiplier'));
end $$;
revoke all on function multiplier_in_force(timestamptz) from public, anon, authenticated, service_role;
grant execute on function multiplier_in_force(timestamptz) to authenticated, service_role;

drop function apply_settlement(timestamptz, timestamptz, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb);

CREATE FUNCTION public.apply_settlement(window_start timestamp with time zone, window_end timestamp with time zone, entries jsonb, class_totals jsonb DEFAULT '{}'::jsonb, paid jsonb DEFAULT '[]'::jsonb, shares jsonb DEFAULT '[]'::jsonb, crowd jsonb DEFAULT '[]'::jsonb, tallied jsonb DEFAULT '[]'::jsonb, multiplier numeric DEFAULT NULL::numeric)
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
  -- What the window counts by is what the settlement before it set (1 where none is in force). A call that leaves it out is the settle function from before this migration, which counts by the input's multiplier and
  -- records none: where the one in force is not 1, its votes would be taken back at 1 later, so it is refused and the window waits for the new function.
  if apply_settlement.multiplier is null and coalesce(multiplier_in_force(window_start), 1) <> 1 then
    raise exception 'this window counts at % and the call sends no multiplier: the settle function is older than the database, and the next run of the new one settles it', trim_scale(multiplier_in_force(window_start)) using errcode = '22023';
  end if;
  if apply_settlement.multiplier <> coalesce(multiplier_in_force(window_start), 1) then
    raise exception 'this window counts by a multiplier of %, not %', coalesce(multiplier_in_force(window_start), 1), apply_settlement.multiplier using errcode = '22023';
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
  -- Who held it at the last instant before the window's end (0524), as settlement_input names them, though the character has moved since.
  where not exists (select 1 from (select o.owner from character_owners o where o."character" = (e ->> 'character')::uuid and o.from_at < window_end order by o.from_at desc limit 1) h
                    where h.owner = (e ->> 'player')::uuid)
     or case when jsonb_typeof(e -> 'amount') <> 'number' then true
             else (e ->> 'amount')::numeric <> trunc((e ->> 'amount')::numeric) or abs((e ->> 'amount')::numeric) > 2147483647 end;
  if bad > 0 then raise exception '% entries name a character their player did not hold at the window''s end, or an amount that is not whole', bad using errcode = '22023'; end if;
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
  -- player (one the player held neither when the Act was made nor when they reacted, 0524: a reaction left while they held it is no reaction here, as the engine drops it), that the player first reacted to inside the window (reactions: unique (act, reactor_account, kind) serves the one probe for each Act). The amount is never sent: it is the Acts counted times crowdPayEach, below.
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
                       when made.owner = p.player or (f.first_ms is null and f.own) then 5
                       when exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = x.id and e.created_at < window_end) then 6
                       when f.first_ms is null or f.first_ms >= (extract(epoch from window_end) * 1000)::bigint then 7
                       when f.first_ms < (extract(epoch from window_start) * 1000)::bigint then 8
                       when exists (select 1 from crowd_paid k where k.account = p.player and k.act = p.act) then 9 end as why
    from (select (c ->> 'player')::uuid as player, a::uuid as act from jsonb_array_elements(coalesce(crowd, '[]')) c, jsonb_array_elements_text(c -> 'acts') a) p
    left join acts x on x.id = p.act
    left join lateral (select o.owner from character_owners o where o."character" = x.character and round(extract(epoch from o.from_at) * 1000) <= round(extract(epoch from x.created_at) * 1000) order by o.from_at desc limit 1) made on true
    -- The player's own few reactions on the Act, each read by who held the Act's mask and the mask it was left through in its millisecond, as settlement_input and the engine read them.
    left join lateral (
      select min(t.ms) filter (where not t.own)::bigint as first_ms, bool_or(t.own) as own
      from (select rm.ms, coalesce((select o.owner from character_owners o where o."character" = x.character and round(extract(epoch from o.from_at) * 1000) <= rm.ms order by o.from_at desc limit 1) = p.player, false) as own
            from reactions rx cross join lateral (select round(extract(epoch from rx.created_at) * 1000) as ms) rm
            where rx.act = p.act and rx.reactor_account = p.player
              and (select o.owner from character_owners o where o."character" = rx.reactor_character and round(extract(epoch from o.from_at) * 1000) <= rm.ms order by o.from_at desc limit 1) = p.player) t) f on true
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

  insert into settlements (starts_at, ends_at, season, multiplier, next_multiplier)
  values (window_start, window_end, open_season, apply_settlement.multiplier, settlement_multiplier(window_end)) returning id into settled;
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
end $function$
;
revoke all on function apply_settlement(timestamptz, timestamptz, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, numeric) from public, anon, authenticated, service_role;
grant execute on function apply_settlement(timestamptz, timestamptz, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, numeric) to service_role;

CREATE OR REPLACE FUNCTION public.settlement_input(window_start timestamp with time zone, window_end timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with recursive
  -- The plays an admin ended before the window's end (Task 3): out of this window, with the votes on them. `<` as every other bound
  -- here is, so a card_end written at the instant window_end is after the window, as a vote written then is.
  ended as (select e.target_act_id as id from acts e where e.kind = 'card_end' and e.created_at < window_end),
  -- Every live Earn Gimmick play still up when the window opens, played before it (a play inside it is a window Act already): settle.ts boosts only with the play in the input, and an Earn play of an earlier window
  -- is still up in this one. Live is not ended by an admin, not caught, and ending after the window's start; found by creation time, a window of the longest Earn `lasts` before the window, and each comes with its post.
  earn_up as (
    select k.id, case when coalesce(k.payload ->> 'reach', 'post') = 'post' then k.target_act_id end as post
    from acts k join card_kinds ck on ck.key = k.payload ->> 'card'
    where k.kind = 'card' and ck.gimmick ->> 'kind' in ('earn', 'cushion')
      and k.created_at < window_start and k.created_at >= window_start - (select max(e.lasts) from card_kinds e where e.gimmick ->> 'kind' in ('earn', 'cushion'))
      and coalesce(k.payload ->> 'reach', 'post') in ('post', 'character') and not (k.payload ? 'caught')
      and (k.payload ->> 'ends')::timestamptz > window_start and k.id not in (select id from ended)),
  -- The System's own Acts (the reveal) are no character's, and nobody's to settle; a staff character's
  -- are The System's too (0043): staff earn nothing, and a card on a staff Act is nobody's to score.
  -- A gift (a donation) is no one's to settle (design, section 5): it earns nothing, is never counted as posting or in the halving, and is no one's reaction to count. It is left out here, of the window's Acts and of
  -- the reactions to one; `all_acts` leaves it out once more, since an Act a reaction touched is read whatever its kind.
  win_acts as (select * from acts a where a.created_at >= window_start and a.created_at < window_end and a.character is not null and a.kind <> 'donation' and a.kind not in ('poll', 'ballot', 'poll_close', 'give_up', 'reclaim')
               and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)),
  win_reactions as (select * from reactions r where r.created_at >= window_start and r.created_at < window_end and r.act not in (select id from ended)
                    and not exists (select 1 from acts d where d.id = r.act and d.kind = 'donation')),
  reacted as (select distinct act from win_reactions),
  -- ---- The debates the window reached (0390; docs/plans/2026-11-18-tweener-catalyst-design.md, section 1) ----
  -- The earliest a spark may be made for its debate to be followed: `debateDays` before the window opens, as engine/rules/settle.ts reads it.
  cutoff as (select window_start - make_interval(days => (setting('debateDays') #>> '{}')::integer) as at),
  -- The paid sparks (0398): a post that has a nonzero tallied sum for some reason (tallied_lines, the settlements that ended by the window's start, read by the `act` index) and that a reaction reached in the window, of any age, so a vote
  -- that moves on it takes back what was paid, however old the post is. A post the sums net to 0 on is no spark of this kind. The members of its debate are walked to below with no cutoff, as for any spark.
  paid_sparks as (
    select x.act as id from reacted x
    where exists (select 1 from tallied_lines l join settlements st on st.id = l.settlement where l.act = x.act and st.ends_at <= window_start group by l.reason having sum(l.amount) <> 0)),
  -- Walk up: from each window post or spin, through quote_refs (`act` to `quoted`, its primary key), to the posts it quotes and the posts those quote, none made before the cutoff, each earlier than the one that
  -- quotes it. `anc` is false for the window's own Acts and true for one reached by a quote. A node is a post or a spin that is in the input's terms (no staff, no System, no donation, not ended by an admin).
  -- Time-bounded below by the cutoff and above by the window's end (a window Act is made before it), and each step is a probe of quote_refs by `act` then of acts by its key: no step scans acts. The key probe is a lateral with `offset 0`, which fences it: left as a join, the planner read acts by time (acts_created) and filtered by key, 500 rows a step at 1,000 posts, a cost that grew as the square of a quote chain (the walks below do the same).
  up as (
    select a.id, a.created_at as at, a.kind, false as anc from win_acts a where a.kind in ('post', 'spin')
    union
    select b.id, b.created_at, b.kind, true
    from up u cross join lateral (
      select b.id, b.created_at, b.kind from quote_refs r cross join lateral (select * from acts where id = r.quoted offset 0) b
      where r.act = u.id and b.kind in ('post', 'spin') and b.created_at >= (select at from cutoff) and b.created_at < window_end and (b.created_at, b.id) < (u.at, u.id)
        and b.character is not null and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)
      offset 0) b),
  -- The sparks: a post made no earlier than the cutoff that a window Act quotes or sits under (a quote chain's ancestor; the origin of a spun thread with an Act in the window), or that a reaction reached in the window while it
  -- has a debate by the window's end (a quote or another player's spin made before it; one made after is no debate yet), so that a nod that moves after the debate has gone quiet still moves the refund: engine/rules/settle.ts reads a spark whose vote moved. The origin is read through the thread's own row (threads_origin's key).
  sparks as (
    select b.id, b.created_at as at, b.character, b.thread
    from (
      select u.id from up u where u.anc and u.kind = 'post'
      union select t.origin_act_id from win_acts a join threads t on t.id = a.thread where a.kind in ('post', 'spin') and t.origin_act_id is not null
      union select x.act from reacted x join acts sa on sa.id = x.act and sa.character is not null
        where exists (select 1 from quote_refs q cross join lateral (select * from acts where id = q.act offset 0) a where q.quoted = x.act and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (sa.created_at, sa.id)
                        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended))
           or exists (select 1 from acts sp join characters pc on pc.id = sp.character where sp.target_act_id = x.act and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= sa.created_at
                        and pc.staff is null and sp.id not in (select id from ended) and not same_hand(sa.character, sa.created_at, sp.character, sp.created_at))
      union select id from paid_sparks
    ) k cross join lateral (select b.* from acts b where b.id = k.id offset 0) b
    where b.kind = 'post' and b.character is not null and (b.created_at >= (select at from cutoff) or b.id in (select id from paid_sparks)) and b.created_at < window_end
      and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)),
  -- Walk up again from every spark, by whatever branch reached it (a spark reached as the origin of a spun thread or by a reaction has no ancestor in `up`): the engine reads whether a spark is in an earlier post's debate by its own
  -- player (inOwnDebate) from the edges above it, so each ancestor, and the edges to it, are in the input, however old (0398: a post in the debate of an earlier post by the same player is never a spark, and the earlier post may be older than `debateDays`; the climb is as long as the quote chain, each step a keyed probe). The same step as `up`, bounded by the window's end and by each step being strictly earlier. It no longer stops at a node `up` holds: `up` is bound by the cutoff, so its ancestors are not all there, and a node reached from two sparks is held once (UNION), so a chain is climbed once.
  ancestry as (
    select s.id, s.at from sparks s
    union
    select b.id, b.created_at
    from ancestry u cross join lateral (
      select b.id, b.created_at from quote_refs r cross join lateral (select * from acts where id = r.quoted offset 0) b
      where r.act = u.id and b.kind in ('post', 'spin') and b.created_at < window_end and (b.created_at, b.id) < (u.at, u.id)
        and b.character is not null and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)
      offset 0) b),
  -- The origin a spark's own thread was spun from, and the spin that made it (0398), whatever their age: the engine reads inOwnDebate from the spin's target as well as from the edges above (a post in a thread another player spun from an
  -- earlier post by the same player), so a spark in a spun thread has both in the input even where no Act of the thread is in the window. Read only where whoever made the spark is the hand behind the origin (same_hand), the one case inOwnDebate asks about. Two keyed probes a spark: the thread's own row, then the spin by the thread and its target.
  origin_reads as (
    select sp.id, sp.created_at as at from sparks s
    cross join lateral (select t.origin_act_id as o from threads t where t.id = s.thread and t.origin_act_id is not null and exists (select 1 from acts oa where oa.id = t.origin_act_id and same_hand(oa.character, oa.created_at, s.character, s.at)) offset 0) t
    cross join lateral (select sp.id, sp.created_at from acts sp where sp.thread = s.thread and sp.kind = 'spin' and sp.target_act_id = t.o and sp.created_at < window_end
                          and sp.character is not null and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended) offset 0) sp
    union
    select o.id, o.created_at from sparks s
    cross join lateral (select t.origin_act_id as o from threads t where t.id = s.thread and t.origin_act_id is not null and exists (select 1 from acts oa where oa.id = t.origin_act_id and same_hand(oa.character, oa.created_at, s.character, s.at)) offset 0) t
    cross join lateral (select o.id, o.created_at from acts o where o.id = t.o and o.kind in ('post', 'spin') and o.created_at < window_end
                          and o.character is not null and not is_staff_side(o.character, o.kind, o.target_act_id) and o.id not in (select id from ended) offset 0) o),
  -- Walk down: from each spark, through quote_refs_quoted (`quoted` to `act`), to every post or spin that quotes a member, made before the window's end and after what it quotes.
  down as (
    select s.id, s.at from sparks s
    union
    select a.id, a.created_at
    from down d cross join lateral (
      select a.id, a.created_at from quote_refs r cross join lateral (select * from acts where id = r.act offset 0) a
      where r.quoted = d.id and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (d.at, d.id)
        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)
      offset 0) a),
  -- And the spin and the posts of each thread another player spun from a spark: the spin through acts_target (the spark), the posts through the thread's own index.
  spun_spins as (
    select sp.id, sp.created_at as at, sp.thread
    from sparks s cross join lateral (
      select sp.id, sp.created_at, sp.thread from acts sp join characters c on c.id = sp.character
      where sp.target_act_id = s.id and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= s.at and c.staff is null and sp.id not in (select id from ended) and not same_hand(s.character, s.at, sp.character, sp.created_at)
      offset 0) sp),
  spun_posts as (
    select p.id from spun_spins sp cross join lateral (
      select p.id from acts p where p.thread = sp.thread and p.kind = 'post' and p.created_at < window_end and p.created_at >= sp.at
        and p.character is not null and not is_staff_side(p.character, p.kind, p.target_act_id) and p.id not in (select id from ended)
      offset 0) p),
  members as (select id from down union select id from spun_spins union select id from spun_posts),
  -- Each cushion play (Thick Skin) on a spark or on its character that ended after the spark was made, whether or not it is still up: the engine cuts the refund by the largest share that was ever up on the spark.
  -- A play on the post is found by its key (acts_layers); one on the character by a probe for each spark, through acts_card_on_character (the character it lies on, then creation time), from the longest cushion `lasts` before that spark's own
  -- creation, whatever its age (an old paid spark has no cutoff): a play made earlier than that ended before the spark was made. A caught play is never in effect.
  cushion_plays as (
    select k.id from sparks s cross join lateral (
      select k.id from acts k join card_kinds ck on ck.key = k.payload ->> 'card' and ck.gimmick ->> 'kind' = 'cushion'
      where k.target_act_id = s.id and k.kind = 'card' and coalesce(k.payload ->> 'reach', 'post') = 'post'
        and k.created_at < window_end and not (k.payload ? 'caught') and (k.payload ->> 'ends')::timestamptz > s.at and k.id not in (select id from ended)
      offset 0) k
    union
    select k.id from sparks s cross join lateral (
      select k.id from acts k join card_kinds ck on ck.key = k.payload ->> 'card' and ck.gimmick ->> 'kind' = 'cushion'
      where k.kind = 'card' and k.payload ->> 'reach' = 'character' and k.payload ->> 'character' = s.character::text
        and k.created_at < window_end and k.created_at >= s.at - (select max(c.lasts) from card_kinds c where c.gimmick ->> 'kind' = 'cushion')
        and not (k.payload ? 'caught') and (k.payload ->> 'ends')::timestamptz > s.at and k.id not in (select id from ended)
      offset 0) k),
  -- What each play of the window is scored against (0378): the Act a card or a spring lies on, and the cast a spring caught (`by`). A class's rule reads how the room took that Act (engine/rules/settle.ts, targetLean), and a
  -- reaction before the window counts as much as one inside it, so the Act's earlier reactions are sent whether or not a reaction reached it today. One probe by Act for each play of the window, never a scan of reactions.
  scored as (
    select a.target_act_id as id from win_acts a where a.kind in ('card', 'spring') and a.target_act_id is not null and coalesce(a.payload ->> 'reach', 'post') = 'post'
    union
    select (a.payload ->> 'by')::uuid from win_acts a where a.kind = 'spring' and a.payload ->> 'by' is not null),
  -- Only what a reaction reached is paid for a scored Act (`paid`, below, still joins `reacted`): an earlier reaction on a scored Act is read for the lean and pays nothing. A spark's (0390) are read and its paid rows sent, so
  -- its standing votes are in the input in a window no reaction reached it; the vote math pays only a vote with a reaction in the window, so nothing is paid twice.
  earlier_reactions as (select r.* from (select act from reacted union select id from scored where id not in (select id from ended) union select id from sparks) x cross join lateral (select r.* from reactions r where r.act = x.act and r.created_at < window_start offset 0) r),
  -- Every skim play made before the window and still up in it (a play inside it is a window Act already), as earn_up carries Earn plays: live is not ended by an admin, not caught, and ending after the window's start;
  -- found by creation time through acts_card_created, a window of the longest skim `lasts` before the window, and each comes with its post.
  skim_up as (
    select k.id, k.target_act_id as post
    from acts k join card_kinds ck on ck.key = k.payload ->> 'card'
    where k.kind = 'card' and ck.skim is not null and k.target_act_id is not null
      and k.created_at < window_start and k.created_at >= window_start - (select max(s.lasts) from card_kinds s where s.skim is not null)
      and coalesce(k.payload ->> 'reach', 'post') = 'post' and not (k.payload ? 'caught')
      and (k.payload ->> 'ends')::timestamptz > window_start and k.id not in (select id from ended)),
  -- The cards on a post among the Acts reacted to in the window, and what pays on them: the ride springs that rode (acts_spring_by, one probe each), and the ride gimmick plays on the post that were up when the cast was made
  -- (acts_layers, the plays on the post), each with the post. A cast that drew no reaction in the window brings none of them, however many have sprung.
  rc as (select a.id, a.target_act_id as post, a.created_at from acts a join reacted x on x.act = a.id
         where a.kind = 'card' and a.target_act_id is not null and coalesce(a.payload ->> 'reach', 'post') = 'post' and a.id not in (select id from ended)),
  ride_springs as (select s.id from rc join acts s on s.kind = 'spring' and (s.payload ->> 'by') = rc.id::text where s.payload ->> 'did' = 'rode'),
  ride_gimmicks as (
    select g.id from rc
    join acts g on g.target_act_id = rc.post and g.kind = 'card' and coalesce(g.payload ->> 'reach', 'post') = 'post' and g.id <> rc.id
    join card_kinds ck on ck.key = g.payload ->> 'card' and ck.gimmick ->> 'kind' = 'ride'
    where not (g.payload ? 'caught') and g.created_at <= rc.created_at and (g.payload ->> 'ends')::timestamptz > rc.created_at and g.id not in (select id from ended)),
  active_spun as (select distinct t.id from threads t join win_acts a on a.thread = t.id where t.origin_act_id is not null),
  spins as (select a.* from acts a join active_spun t on t.id = a.thread where a.kind = 'spin'),
  first_posts as (
    -- Each character's first post in the thread, read through acts_thread_posts, one per
    -- character rather than a sort of the whole thread.
    select f.* from active_spun t
    cross join lateral (select distinct a.character from acts a where a.thread = t.id and a.kind = 'post' and a.created_at < window_end) w
    cross join lateral (select a.* from acts a where a.thread = t.id and a.character = w.character and a.kind = 'post' and a.created_at < window_end
                        order by a.created_at, a.id limit 1) f
  ),
  touched as (
    select id from win_acts union select act from reacted
    union select id from earn_up union select post from earn_up where post is not null
    union select target_act_id from win_acts where kind in ('card', 'spin', 'spring') and target_act_id is not null and coalesce(payload ->> 'reach', 'post') = 'post'
    union select id from spins union select target_act_id from spins where target_act_id is not null
    -- Every card on an Act a reaction touches, an earlier window's too: a vote counts once per
    -- player and alignment, for the earliest card (engine/rules/settle.ts).
    union select a.id from acts a join reacted x on x.act = a.target_act_id where a.kind in ('card', 'spring') and coalesce(a.payload ->> 'reach', 'post') = 'post'
    union select id from first_posts
    union select id from skim_up union select post from skim_up
    union select id from ride_springs union select id from ride_gimmicks union select post from rc
    union select id from scored
    union select id from ancestry union select id from members union select id from cushion_plays union select id from origin_reads
  ),
  all_acts as (select a.* from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a where a.created_at < window_end and a.character is not null and a.kind <> 'donation'
               and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)),
  -- A staff post a window's card landed on (0054): named with its reactions, so the card is judged against it, and paid nobody. And, since 0378, a staff cast a window spring caught, which `scored` names, so the spring is
  -- judged against it as a card on a post is.
  unscored as (select a.* from acts a join characters c on c.id = a.character
               where c.staff is not null and (a.id in (select k.target_act_id from all_acts k where k.kind = 'card' and k.created_at >= window_start and coalesce(k.payload ->> 'reach', 'post') = 'post')
                                              or a.id in (select id from scored))),
  -- Named, never settled: settle.ts drops a reaction to one, and reads a spin from one as from another.
  system_acts as (select a.id from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a
                  where (a.character is null or is_staff_side(a.character, a.kind, a.target_act_id)) and a.id not in (select id from unscored)),
  read_reactions as (select * from win_reactions union all select * from earlier_reactions),
  -- Who held each mask, and from when until when, in the whole milliseconds the input sends (0524): every stretch that began before the window's end, of each mask here. One read of character_owners for each mask by its key, joined below
  -- and never asked again for each reaction. A mask's last stretch has no end; one that began and ended in the same millisecond holds nothing, as the engine reads it.
  holds as (
    select n.id as "character", o.owner, o.from_at, round(extract(epoch from o.from_at) * 1000) as from_ms, round(extract(epoch from lead(o.from_at) over (partition by n.id order by o.from_at)) * 1000) as until_ms
    from (select a.character as id from all_acts a union select r.reactor_character from read_reactions r) n
    cross join lateral (select o.owner, o.from_at from character_owners o where o."character" = n.id and o.from_at < window_end offset 0) o),
  -- A reaction is its player's while they held the mask they left it through, read from the same stretches the engine is sent, so the two never disagree (a disagreement stops every settlement after it). One left in the very instant a mask
  -- moved, so that its millisecond is another holder's, is no vote; apply_settlement reads crowd pay the same way.
  all_reactions as (
    select r.* from read_reactions r
    join holds h on h."character" = r.reactor_character and h.owner = r.reactor_account
      and round(extract(epoch from r.created_at) * 1000) >= h.from_ms and (round(extract(epoch from r.created_at) * 1000) < h.until_ms or h.until_ms is null)),
  named as (select character as id from all_acts union select reactor_character from all_reactions),
  -- Each mask's player, who held it at the last instant before the window's end, and its earlier holders, oldest first, each until the next one's hold began.
  held as (
    select h."character", (array_agg(h.owner order by h.from_at desc))[1] as player,
      jsonb_agg(jsonb_build_object('player', h.owner, 'until', h.until_ms::bigint) order by h.from_at) filter (where h.until_ms is not null) as before
    from holds h group by h."character"),
  -- When each mask was in the Pound, from its stays that began before the window's end: `to` is null for one not left by then.
  aways as (
    select s."character", jsonb_agg(jsonb_build_object('from', round(extract(epoch from s.at) * 1000)::bigint, 'to', round(extract(epoch from l.at) * 1000)::bigint) order by s.at) as away
    from named n join pound_stays s on s."character" = n.id left join pound_leaves l on l.stay = s.id and l.at < window_end
    where s.at < window_end group by s."character")
  select jsonb_build_object(
    'window', jsonb_build_object('id', to_jsonb(window_start) #>> '{}',
      'from', (extract(epoch from window_start) * 1000)::bigint, 'to', (extract(epoch from window_end) * 1000)::bigint),
    'characters', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'player', h.player, 'classes', coalesce((
        select jsonb_agg(jsonb_build_object('class', h.class_key, 'from', (extract(epoch from h.started_at) * 1000)::bigint) order by h.started_at)
        from class_history h where h.character = c.id and h.started_at < window_end), '[]'),
        'reveals', coalesce((select jsonb_agg((extract(epoch from u.at) * 1000)::bigint order by u.at, u.act)
          from class_reveals u where u.character = c.id and u.at < window_end), '[]'))
        || case when h.before is null then '{}'::jsonb else jsonb_build_object('before', h.before) end
        || case when w.away is null then '{}'::jsonb else jsonb_build_object('away', w.away) end order by c.id)
      from characters c join named n on n.id = c.id left join held h on h."character" = c.id left join aways w on w."character" = c.id), '[]'),
    'acts', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'character', a.character, 'kind', a.kind,
        'at', (extract(epoch from a.created_at) * 1000)::bigint, 'thread', a.thread,
        'target', case when coalesce(a.payload ->> 'reach', 'post') = 'post' then a.target_act_id end,
        'reach', case when a.kind = 'card' then nullif(coalesce(a.payload ->> 'reach', 'post'), 'post') end,
        'card', case when a.kind in ('card', 'spring') then a.payload ->> 'card' end,
        'by', case when a.kind = 'spring' then a.payload ->> 'by' end,
        -- A caught play is never in effect (0370): its `ends`, where a row written before 0370 holds one, is not sent, so it boosts and skims nothing. A cut play's `ends` is the cut's time at the latest (card_cut_at), so it pays nothing from then on.
        'ends', case when a.kind = 'card' and not (a.payload ? 'caught') and (select ck.gimmick is not null or ck.skim is not null from card_kinds ck where ck.key = a.payload ->> 'card')
                     then (extract(epoch from least((a.payload ->> 'ends')::timestamptz, card_cut_at(a.id))) * 1000)::bigint end,
        'quadrant', case when a.kind = 'card' and (select ck.skim is not null from card_kinds ck where ck.key = a.payload ->> 'card') then a.payload #>> '{config,quadrant}'
                         when a.kind = 'spring' then a.payload ->> 'quadrant' end,
        'on', case when a.kind = 'card' and a.payload ->> 'reach' = 'character' then a.payload ->> 'character' end)) order by a.created_at, a.id)
      from all_acts a), '[]'),
    -- A staff Act that is a card's play carries its `card` (0378), so a class's rule can tell a cast of a Salty card from any other Act the room reacted to.
    'unscoredTargets', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'kind', a.kind, 'at', (extract(epoch from a.created_at) * 1000)::bigint, 'thread', a.thread, 'staff', true,
        'card', case when a.kind = 'card' then a.payload ->> 'card' end)) order by a.created_at, a.id)
      from unscored a), '[]'),
    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object('act', r.act, 'kind', r.kind, 'at', (extract(epoch from r.created_at) * 1000)::bigint,
        'player', r.reactor_account, 'character', r.reactor_character)
        || case when r.kind like 'x-%' then jsonb_build_object('quadrant', reaction_quadrant(r.act, r.kind)) else '{}'::jsonb end order by r.created_at, r.id)
      from all_reactions r), '[]'),
    -- The System's Acts an input Act points at (a spin from the reveal): named, never settled.
    'systemActs', coalesce((select jsonb_agg(id order by id) from system_acts), '[]'),
    -- The plays that name a class for this window (scored_as_plays), each with its character, its class and the play.
    'scoredAs', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'class', s.class_key, 'play', s.play) order by s.character) from scored_as_plays(window_start, window_end) s), '[]'),
    -- Each quote with both ends among the input's Acts: `act` quotes `quoted`. The engine reads a post's debate from them (0390).
    'quotes', coalesce((
      select jsonb_agg(jsonb_build_object('act', r.act, 'quoted', r.quoted) order by r.act, r.quoted)
      from all_acts a cross join lateral (select r.act, r.quoted from quote_refs r where r.act = a.id offset 0) r join all_acts q on q.id = r.quoted), '[]'),
    -- What earlier windows paid for every player's vote on each Act this window's reactions touch (section 9), and, since 0390, on each spark.
    'paid', coalesce((
      select jsonb_agg(jsonb_build_object('player', q.account, 'act', q.act, 'weight', q.weight, 'shares', q.shares, 'floored', q.floored) order by q.account, q.act)
      from (select p.* from paid_votes p join reacted r on r.act = p.act
            union all select p.* from (select s.id from sparks s where s.id not in (select act from reacted)) s cross join lateral (select p.* from paid_votes p where p.act = s.id offset 0) p) q), '[]'),
    -- What the settlements that ended by the window's start tallied on each spark (0398), by reason, nonzero only: the class is handed it as `paid` (engine/rules/settle.ts, SparkedDebate). One probe of tallied_lines by `act` for each spark.
    'tallied', coalesce((
      select jsonb_agg(jsonb_build_object('act', t.act, 'reason', t.reason, 'amount', t.amount) order by t.act, t.reason)
      from sparks s cross join lateral (
        select l.act, l.reason, sum(l.amount)::integer as amount from tallied_lines l join settlements st on st.id = l.settlement
        where l.act = s.id and st.ends_at <= window_start group by l.act, l.reason having sum(l.amount) <> 0 offset 0) t), '[]'),
    -- The spans before this window that no window settled (0524, issue #2330): before the first, and between two seasons. A vote part of which missed its Act's mask is read from its own reactions, and these say which of them were ever settled.
    'unsettled', coalesce((
      select jsonb_agg(jsonb_build_object('from', round(extract(epoch from g.since) * 1000)::bigint, 'to', round(extract(epoch from g.next) * 1000)::bigint) order by g.next)
      from (select lag(e.ends_at) over (order by e.starts_at) as since, e.starts_at as next
            from (select st.starts_at, st.ends_at from settlements st where st.ends_at <= window_start union all select window_start, null) e) g
      where g.since is null or g.since < g.next), '[]'),
    -- What the window counts by (the one in force at its start), and the earlier settled windows that counted at anything but 1, oldest first.
    'multiplier', multiplier_in_force(window_start),
    'multipliers', coalesce((
      select jsonb_agg(jsonb_build_object('from', round(extract(epoch from m.starts_at) * 1000)::bigint, 'to', round(extract(epoch from m.ends_at) * 1000)::bigint, 'multiplier', m.multiplier) order by m.starts_at)
      from settlements m where m.ends_at <= window_start and m.multiplier <> 1), '[]'))
$function$
;

CREATE OR REPLACE FUNCTION public.estimate_input(account uuid, until timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET jit TO 'off'
AS $function$
declare
  salt text := gen_random_uuid()::text;
  window_start timestamptz := coalesce((select max(ends_at) from settlements), (select min(starts_at) from seasons));
  season_end timestamptz;
  window_end timestamptz;
  you text := md5(salt || 'you');
begin
  -- The window the next settlement reads begins where next_settlement_window (0004) begins it: at
  -- the last settled end, or, where no season holds that instant (a gap between seasons), at the
  -- next season's start; and it never runs past its season's end.
  if window_start is not null and not exists (select 1 from seasons where starts_at <= window_start and (ends_at is null or ends_at > window_start)) then
    window_start := (select min(starts_at) from seasons where starts_at > window_start);
  end if;
  if window_start is null then return null; end if;
  select coalesce(s.ends_at, nullif(greatest(s.starts_at + span_interval(setting('seasonLength')), window_start), window_start)) into season_end
  from seasons s where s.starts_at <= window_start and (s.ends_at is null or s.ends_at > window_start);
  window_end := least(until, coalesce(season_end, 'infinity'));
  if window_start >= window_end then return null; end if;
  return (
  with recursive
  -- The plays an admin ended before the window's end (Task 3): out of this window, with the votes on them. `<` as every other bound
  -- here is, so a card_end written at the instant window_end is after the window, as a vote written then is.
  ended as (select e.target_act_id as id from acts e where e.kind = 'card_end' and e.created_at < window_end),
  -- The caller's own stretches of every mask they have held, in the whole milliseconds the input sends (0524): all this reads of who held what. Whoever else held a mask, and how many did, is never read.
  held as (
    select h."character", h.from_at, round(extract(epoch from h.from_at) * 1000) as from_ms, case when h.until < window_end then round(extract(epoch from h.until) * 1000) end as until_ms
    from stretches_of(account) h where h.from_at < window_end),
  -- The masks whose Aura is the caller's: those they held at the last instant before the window's end, as the settlement pays.
  mine as (select h."character" as id from held h where h.until_ms is null),
  -- The live Earn plays on the caller's characters and posts, played before the window and still up in it (settlement_input's earn_up, for what the caller's earnings can carry): another player's play on
  -- the caller's post is a public Act and counts as one of the caller's own.
  earn_up as (
    select k.id, case when coalesce(k.payload ->> 'reach', 'post') = 'post' then k.target_act_id end as post
    from acts k join card_kinds ck on ck.key = k.payload ->> 'card'
    where k.kind = 'card' and ck.gimmick ->> 'kind' in ('earn', 'cushion')
      and k.created_at < window_end and k.created_at >= window_start - (select max(e.lasts) from card_kinds e where e.gimmick ->> 'kind' in ('earn', 'cushion'))
      and coalesce(k.payload ->> 'reach', 'post') in ('post', 'character') and not (k.payload ? 'caught')
      and (k.payload ->> 'ends')::timestamptz > window_start and k.id not in (select id from ended)
      and case when coalesce(k.payload ->> 'reach', 'post') = 'character' then (k.payload ->> 'character')::uuid in (select id from mine)
               else exists (select 1 from acts p join mine m on m.id = p.character where p.id = k.target_act_id) end),
  win_acts as (select a.* from acts a join mine m on m.id = a.character where a.created_at >= window_start and a.created_at < window_end and a.kind <> 'donation' and a.kind not in ('poll', 'ballot', 'poll_close', 'give_up', 'reclaim')
               and a.id not in (select id from ended)),
  -- (Task 5) The caller's skim plays made before the window and still up in it, by acts_card_plays (the caller's own plays), with their posts: the posts' reactions are read, as settlement_input reads them.
  skim_up as (
    select k.id, k.target_act_id as post
    from acts k join mine m on m.id = k.character join card_kinds ck on ck.key = k.payload ->> 'card'
    where k.kind = 'card' and ck.skim is not null and k.target_act_id is not null
      and k.created_at < window_start and k.created_at >= window_start - (select max(s.lasts) from card_kinds s where s.skim is not null)
      and coalesce(k.payload ->> 'reach', 'post') = 'post' and not (k.payload ? 'caught')
      and (k.payload ->> 'ends')::timestamptz > window_start and k.id not in (select id from ended)),
  -- The caller's live ride gimmick plays (a Toll on a post of the caller's player's), and the casts one covers on its post that a reaction reached in the window (reactions_window, one probe each); and the caller's ride springs
  -- whose cast a reaction reached in the window (one probe each). Only the caller's own plays lead: a bystander has none, so none of this is in a bystander's input.
  my_gimmicks as (
    select g.id, g.target_act_id as post, g.created_at, (g.payload ->> 'ends')::timestamptz as ends
    from acts g join mine m on m.id = g.character join card_kinds ck on ck.key = g.payload ->> 'card' and ck.gimmick ->> 'kind' = 'ride'
    where g.kind = 'card' and g.target_act_id is not null and coalesce(g.payload ->> 'reach', 'post') = 'post' and not (g.payload ? 'caught')
      and g.created_at < window_end and g.created_at >= window_start - (select max(r.lasts) from card_kinds r where r.gimmick ->> 'kind' = 'ride')
      and (g.payload ->> 'ends')::timestamptz > window_start and g.id not in (select id from ended)),
  rode as (
    select s.id as spring, (s.payload ->> 'by')::uuid as by_cast
    from acts s join mine m on m.id = s.character
    where s.kind = 'spring' and s.payload ->> 'did' = 'rode' and s.id not in (select id from ended)
      and exists (select 1 from reactions r where r.act = (s.payload ->> 'by')::uuid and r.created_at >= window_start and r.created_at < window_end)),
  ride_casts as (
    select c.id from my_gimmicks g join acts c on c.target_act_id = g.post and c.kind = 'card' and coalesce(c.payload ->> 'reach', 'post') = 'post'
    where c.id <> g.id and c.created_at >= g.created_at and c.created_at < g.ends and c.created_at < window_end and c.id not in (select id from ended)
      and exists (select 1 from reactions r where r.act = c.id and r.created_at >= window_start and r.created_at < window_end)
    union select by_cast from rode),
  -- The caller's Acts reacted to in the window, whenever written: each of the caller's Acts, then
  -- its reactions through the index that leads with the Act, never the whole window's reactions.
  mine_reacted as (select distinct a.id as act from acts a join mine m on m.id = a.character
                   where exists (select 1 from reactions r where r.act = a.id and r.created_at >= window_start and r.created_at < window_end)),
  -- The Acts the caller reacted to in the window, through reactions_reactor.
  reacted_by_me as (select distinct r.act from reactions r where r.reactor_account = account and r.created_at >= window_start and r.created_at < window_end),
  -- ---- The caller's debates (0390) ----
  cutoff as (select window_start - make_interval(days => (setting('debateDays') #>> '{}')::integer) as at),
  -- The caller's own posts made no earlier than the cutoff, through acts_character: the only Acts a walk starts from. A bystander's posts lead nothing about anyone else's debate.
  my_posts as (select a.id, a.created_at as at, a.character, a.kind, a.thread from acts a join mine m on m.id = a.character
               where a.kind = 'post' and a.created_at >= (select at from cutoff) and a.created_at < window_end and a.id not in (select id from ended)),
  -- The caller's own paid sparks (0398), of any age: a post of the caller's with a nonzero tallied sum for some reason (the settlements that ended by the window's start, by the `act` index) that a reaction reached in the window.
  -- Another player's post is never read here, so a bystander has none, and the amounts are the caller's own.
  old_paid as (
    select a.id, a.created_at as at, a.character, a.kind, a.thread from acts a join mine m on m.id = a.character join mine_reacted r on r.act = a.id
    where a.kind = 'post' and a.created_at < window_end and a.id not in (select id from ended)
      and exists (select 1 from tallied_lines l join settlements st on st.id = l.settlement where l.act = a.id and st.ends_at <= window_start group by l.reason having sum(l.amount) <> 0)),
  -- Walk down from the caller's posts (settlement_input's `down`) to find which have a member in the window. Another player's Acts, and the caller's own spun threads' (the same player), only; a staff Act is no member.
  -- A spin is the caller's own where they held the spinning mask then, and the post's mask when it was made or then (0524). One by whoever held the post's mask before them is counted as anyone's: the caller is never told who that was.
  down1 as (
    select p.id, p.at from my_posts p
    union
    select a.id, a.created_at from down1 d cross join lateral (
      select a.id, a.created_at from quote_refs r cross join lateral (select * from acts where id = r.act offset 0) a
      where r.quoted = d.id and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (d.at, d.id)
        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)
      offset 0) a),
  spun1 as (
    select sp.id, sp.created_at as at, sp.thread, s.id as spark
    from my_posts s cross join lateral (
      select sp.id, sp.created_at, sp.thread from acts sp
      where sp.target_act_id = s.id and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= s.at
        and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended)
        and not (held_by(sp.character, account, sp.created_at) and (held_by(s.character, account, s.at) or held_by(s.character, account, sp.created_at)))
      offset 0) sp),
  spun_in1 as (
    select p.id, p.created_at as at, sp.spark from spun1 sp cross join lateral (
      select p.id, p.created_at from acts p where p.thread = sp.thread and p.kind = 'post' and p.created_at < window_end and p.created_at >= sp.at
        and p.character is not null and not is_staff_side(p.character, p.kind, p.target_act_id) and p.id not in (select id from ended)
      offset 0) p),
  -- Walk up from each member in the window, through quote_refs, to ancestors made no earlier than the cutoff (and earlier than what quotes them): the caller's posts among them have a member in the window.
  up1 as (
    select d.id, d.at from down1 d where d.at >= window_start
    union
    select b.id, b.created_at from up1 u cross join lateral (
      select b.id, b.created_at from quote_refs r cross join lateral (select * from acts where id = r.quoted offset 0) b
      where r.act = u.id and b.kind in ('post', 'spin') and b.created_at >= (select at from cutoff) and (b.created_at, b.id) < (u.at, u.id)
        and b.character is not null and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)
      offset 0) b),
  -- Each is a join, so none is a subplan read once for every post of the caller's: a post with a member in the window by a quote (up1) or by a spun thread, and a post of the caller's a reaction reached in the window while it has
  -- a debate by the window's end (a quote or another player's spin made before it), as settlement_input reads a spark whose vote moved.
  sparks as (
    select p.id, p.at, p.character, p.thread from (select * from my_posts union select * from old_paid) p join (
      select id from up1
      union select spark from spun_in1 where at >= window_start
      union select spark from spun1 where at >= window_start
      union select id from old_paid
      union select p.id from my_posts p join mine_reacted r on r.act = p.id
        where exists (select 1 from quote_refs q cross join lateral (select * from acts where id = q.act offset 0) a where q.quoted = p.id and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (p.at, p.id)
                        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended))
           or exists (select 1 from acts sp where sp.target_act_id = p.id and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= p.at
                        and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended)
                        and not (held_by(sp.character, account, sp.created_at) and (held_by(p.character, account, p.at) or held_by(p.character, account, sp.created_at))))
    ) k on k.id = p.id),
  -- Walk up from every spark of the caller's (as settlement_input's `ancestry`, which holds each ancestor however old since 0398), by whatever branch reached it: a spark reached through a spun thread or a reaction has no ancestor in `up1`, and the engine reads inOwnDebate from
  -- the edges above a spark. Another player's post it quotes is a public Act, keyed under the salt like any other; a bystander has no spark, so none of this is in a bystander's input.
  ancestry as (
    select s.id, s.at from sparks s
    union
    select b.id, b.created_at from ancestry u cross join lateral (
      select b.id, b.created_at from quote_refs r cross join lateral (select * from acts where id = r.quoted offset 0) b
      where r.act = u.id and b.kind in ('post', 'spin') and b.created_at < window_end and (b.created_at, b.id) < (u.at, u.id)
        and b.character is not null and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)
      offset 0) b),
  -- The origin a spark's thread was spun from and the spin that made it (settlement_input's `origin_reads`, 0398): public Acts, keyed under the salt like any other, for the caller's sparks alone and only where the origin is by the spark's own mask, or by the caller's hand as the spark is (the one case inOwnDebate asks about), so a post of the caller's in a thread spun from another player's brings none of that player's debate.
  origin_reads as (
    select sp.id, sp.created_at as at from sparks s
    cross join lateral (select t.origin_act_id as o from threads t where t.id = s.thread and t.origin_act_id is not null and exists (select 1 from acts oa where oa.id = t.origin_act_id and (oa.character = s.character or held_by(s.character, account, s.at) and (held_by(oa.character, account, oa.created_at) or held_by(oa.character, account, s.at)))) offset 0) t
    cross join lateral (select sp.id, sp.created_at from acts sp where sp.thread = s.thread and sp.kind = 'spin' and sp.target_act_id = t.o and sp.created_at < window_end
                          and sp.character is not null and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended) offset 0) sp
    union
    select o.id, o.created_at from sparks s
    cross join lateral (select t.origin_act_id as o from threads t where t.id = s.thread and t.origin_act_id is not null and exists (select 1 from acts oa where oa.id = t.origin_act_id and (oa.character = s.character or held_by(s.character, account, s.at) and (held_by(oa.character, account, oa.created_at) or held_by(oa.character, account, s.at)))) offset 0) t
    cross join lateral (select o.id, o.created_at from acts o where o.id = t.o and o.kind in ('post', 'spin') and o.created_at < window_end
                          and o.character is not null and not is_staff_side(o.character, o.kind, o.target_act_id) and o.id not in (select id from ended) offset 0) o),
  -- The members of the sparks alone: walk down again from them, so the input holds nothing of the caller's posts that have no member in the window.
  down as (
    select s.id, s.at from sparks s
    union
    select a.id, a.created_at from down d cross join lateral (
      select a.id, a.created_at from quote_refs r cross join lateral (select * from acts where id = r.act offset 0) a
      where r.quoted = d.id and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (d.at, d.id)
        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)
      offset 0) a),
  spun_spins as (
    select sp.id, sp.created_at as at, sp.thread
    from sparks s cross join lateral (
      select sp.id, sp.created_at, sp.thread from acts sp
      where sp.target_act_id = s.id and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= s.at
        and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended)
        and not (held_by(sp.character, account, sp.created_at) and (held_by(s.character, account, s.at) or held_by(s.character, account, sp.created_at)))
      offset 0) sp),
  spun_posts as (
    select p.id from spun_spins sp cross join lateral (
      select p.id from acts p where p.thread = sp.thread and p.kind = 'post' and p.created_at < window_end and p.created_at >= sp.at
        and p.character is not null and not is_staff_side(p.character, p.kind, p.target_act_id) and p.id not in (select id from ended)
      offset 0) p),
  members as (select id from down union select id from spun_spins union select id from spun_posts),
  -- Each cushion play on a spark of the caller's, or on its character, that ended after the spark was made (settlement_input's `cushion_plays`); another player's play on the caller's post is public, as an earn's is.
  cushion_plays as (
    select k.id from sparks s cross join lateral (
      select k.id from acts k join card_kinds ck on ck.key = k.payload ->> 'card' and ck.gimmick ->> 'kind' = 'cushion'
      where k.target_act_id = s.id and k.kind = 'card' and coalesce(k.payload ->> 'reach', 'post') = 'post'
        and k.created_at < window_end and not (k.payload ? 'caught') and (k.payload ->> 'ends')::timestamptz > s.at and k.id not in (select id from ended)
      offset 0) k
    union
    select k.id from sparks s cross join lateral (
      select k.id from acts k join card_kinds ck on ck.key = k.payload ->> 'card' and ck.gimmick ->> 'kind' = 'cushion'
      where k.kind = 'card' and k.payload ->> 'reach' = 'character' and k.payload ->> 'character' = s.character::text
        and k.created_at < window_end and k.created_at >= s.at - (select max(c.lasts) from card_kinds c where c.gimmick ->> 'kind' = 'cushion')
        and not (k.payload ? 'caught') and (k.payload ->> 'ends')::timestamptz > s.at and k.id not in (select id from ended)
      offset 0) k),
  targets as (select target_act_id as id from win_acts where kind in ('card', 'spin', 'spring') and target_act_id is not null and coalesce(payload ->> 'reach', 'post') = 'post'),
  -- The casts the caller's window springs caught (settlement_input's `scored`, 0378): a spring is scored against the cast it caught, so the cast's reactions are read. They go through `all_reactions`, `keyed` and
  -- `totals_withheld` as every other does, and nothing here is keyed by who owns the cast or its reactors.
  spring_by as (select (payload ->> 'by')::uuid as id from win_acts where kind = 'spring' and payload ->> 'by' is not null),
  -- Every card of the caller's on a post the caller's window cards point at: a vote counts for the earliest.
  my_cards_there as (select a.id from acts a join mine m on m.id = a.character join targets t on t.id = a.target_act_id where a.kind in ('card', 'spring') and a.created_at < window_end and coalesce(a.payload ->> 'reach', 'post') = 'post'),
  -- Cards others played on the caller's posts in the window.
  landed as (select a.id from acts p join mine m on m.id = p.character join acts a on a.target_act_id = p.id
             where a.kind = 'card' and a.created_at >= window_start and a.created_at < window_end and coalesce(a.payload ->> 'reach', 'post') = 'post'),
  -- The caller's spun threads active in the window: the spin, and each character's first post.
  spun as (select distinct s.thread as id from acts s join mine m on m.id = s.character
           where s.kind = 'spin' and exists (select 1 from acts x where x.thread = s.thread and x.created_at >= window_start and x.created_at < window_end)),
  spins as (select a.id from acts a join spun t on t.id = a.thread where a.kind = 'spin'),
  first_posts as (
    select f.id from spun t
    cross join lateral (select distinct a.character from acts a where a.thread = t.id and a.kind = 'post' and a.created_at < window_end) w
    cross join lateral (select a.id from acts a where a.thread = t.id and a.character = w.character and a.kind = 'post' and a.created_at < window_end
                        order by a.created_at, a.id limit 1) f
  ),
  -- The Acts whose reactions are read.
  voted as (select id from win_acts union select act from mine_reacted union select act from reacted_by_me union select id from targets
            union select post from skim_up union select id from ride_casts union select id from spring_by
            -- The caller's own sparks (0390): their posts, whose reactions the caller's log already shows. Their members are never voted, so no reaction on one is read.
            union select id from sparks),
  touched as (
    select id from voted union select id from my_cards_there union select id from landed union select id from spins
    union select id from earn_up union select post from earn_up where post is not null
    union select target_act_id from acts a join spins s on s.id = a.id where a.target_act_id is not null
    union select id from first_posts
    union select id from skim_up union select id from my_gimmicks union select spring from rode
    union select id from ancestry union select id from members union select id from cushion_plays union select id from origin_reads
    -- The post each card, spin or spring among the voted Acts points at (Task 1, #137): a card the caller only reacted to is
    -- judged against its post, and a spin the caller only reacted to is read with its origin (settle.ts reads every spin's), as
    -- settlement_input reads every window play's target.
    union select a.target_act_id from acts a join voted v on v.id = a.id
          where a.kind in ('card', 'spin', 'spring') and a.target_act_id is not null and coalesce(a.payload ->> 'reach', 'post') = 'post'
  ),
  -- As settlement_input (0004, as 0043 changed it): a staff character's Acts, and a card on one, are named and pay nobody.
  all_acts as (select a.* from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a where a.created_at < window_end and a.character is not null and a.kind <> 'donation'
               and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)),
  -- A staff post a window's card of the caller's landed on, as settlement_input names it (0054).
  unscored as (select a.* from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a join characters c on c.id = a.character
               where c.staff is not null and a.id in (select k.target_act_id from all_acts k where k.kind = 'card' and k.created_at >= window_start and coalesce(k.payload ->> 'reach', 'post') = 'post')),
  system_acts as (select a.id from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a
                  where (a.character is null or is_staff_side(a.character, a.kind, a.target_act_id)) and a.id not in (select id from unscored)),
  -- Every reaction on an Act voted on, up to now, but the caller's own to a character they held when the Act was made or when they reacted (0524),
  -- and none on The System's own Acts: the tally every player reacts to would hand each caller who
  -- reacted to it every other player's reaction.
  --
  -- The settlement never pays a player's reactions to their own characters, and until 0073 this read
  -- left them out too, which made a live line computed from who reacted: a fire landing on Bob's post
  -- under Ann's card with no lift line told Ann it came from one of Bob's masks. The live estimate is not
  -- The System's scoring (CLAUDE.md, "A response never proves a private fact": "The live estimate is not
  -- that exception: it leaves out only the caller's own reactions, counts every other as anyone's, and
  -- the settlement is exact"). So ownership is read here only to tell the caller's own from the rest:
  -- the caller knows their own, and every other reaction, the author's own player's included, is
  -- counted under `keyed`'s per-mask keys, which the engine cannot tie to an author. The estimate can then
  -- say more than the settlement pays, as it says "up to"; the settled log is exact.
  reached as materialized (
    select r.* from voted v cross join lateral (select r.* from reactions r where r.act = v.id and r.created_at < window_end offset 0) r
    join acts a on a.id = r.act and a.character is not null
    where r.created_at < window_end and not (r.reactor_account = account and (held_by(a.character, account, a.created_at) or held_by(a.character, account, r.created_at))) and r.act not in (select id from ended) and a.kind <> 'donation'
      and (not is_staff_side(a.character, a.kind, a.target_act_id) or a.id in (select id from unscored))
  ),
  -- Asked once per Act (0540, #2457), and only of an Act with a reaction that is not the caller's own. Both are materialized: a filter pushed below the distinct would ask once per reaction again.
  others_reached as materialized (select distinct r.act from reached r where r.reactor_account <> account),
  withheld as materialized (select o.act from others_reached o where totals_withheld(o.act, account)),
  all_reactions as (
    select r.* from reached r where not (r.reactor_account <> account and r.act in (select w.act from withheld w))
  ),
  -- Each reaction's voter and mask as the engine reads them: the caller's own, as the caller's;
  -- any other's, under keys made up for this request. The caller's own is one they left while they held the mask, by the stretches the engine is sent (0524).
  keyed as (
    select r.id, r.act, r.kind, r.created_at,
      case when o.own then you else md5(salt || 'reactor' || r.reactor_character) end as player,
      case when o.own then r.reactor_character::text else md5(salt || 'mask' || r.reactor_character) end as character
    from all_reactions r
    cross join lateral (select r.reactor_account = account and exists (select 1 from held h where h."character" = r.reactor_character
      and round(extract(epoch from r.created_at) * 1000) >= h.from_ms and (round(extract(epoch from r.created_at) * 1000) < h.until_ms or h.until_ms is null)) as own) o
  ),
  -- Every other character named: another's, and one the caller held and holds no more, whose player is a key as any other's is.
  others as (
    select distinct a.character::text as id, md5(salt || 'author' || a.character) as player from all_acts a where a.character not in (select id from mine)
    union select k.character, md5(salt || 'author' || k.character) from keyed k where k.player = you and k.character not in (select m.id::text from mine m)
    union select distinct k.character, k.player from keyed k where k.player <> you
  ),
  -- `before` for a mask the caller has held and lost, or came to hold (0524), made of the caller's own stretches alone: the caller for each of theirs, and for the time before each a key of that mask's and that stretch's own. So no key is ever
  -- behind two masks, and neither who held a mask, nor how many did, nor that any of them held another, is in it.
  befores as (
    select b."character"::text as id, jsonb_agg(jsonb_build_object('player', b.player, 'until', b.until_ms::bigint) order by b.from_at, b.nth) as before
    from (select h."character", h.from_at, 1 as nth, md5(salt || 'holder' || h."character" || h.from_at) as player, h.from_ms as until_ms from held h where isfinite(h.from_at)
          union all select h."character", h.from_at, 2, you, h.until_ms from held h where h.until_ms is not null) b
    group by b."character"),
  -- When each of the caller's masks was in the Pound (settlement_input's `aways`). Another's is left out: it changes nothing of the caller's.
  aways as (
    select s."character", jsonb_agg(jsonb_build_object('from', round(extract(epoch from s.at) * 1000)::bigint, 'to', round(extract(epoch from l.at) * 1000)::bigint) order by s.at) as away
    from mine m join pound_stays s on s."character" = m.id left join pound_leaves l on l.stay = s.id and l.at < window_end
    where s.at < window_end group by s."character")
  select jsonb_build_object(
    'player', you,
    -- The window's start exactly, as the settlement that opened it ended: `from` is whole
    -- milliseconds, which can fall short of it. The estimate keeps its answer with this one.
    'windowStart', window_start,
    -- The classes the caller's own characters are scored as for this window (scored_as_plays), beside the window's start: the estimate can say it.
    'scoredAs', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'class', s.class_key, 'play', s.play) order by s.character)
                          from scored_as_plays(window_start, window_end) s join mine m on m.id = s.character), '[]'),
    'window', jsonb_build_object('id', 'estimate',
      'from', (extract(epoch from window_start) * 1000)::bigint, 'to', (extract(epoch from window_end) * 1000)::bigint),
    'characters', coalesce((
      select jsonb_agg(x order by x ->> 'id') from (
        select jsonb_build_object('id', c.id, 'player', you, 'classes', coalesce((
          select jsonb_agg(jsonb_build_object('class', h.class_key, 'from', (extract(epoch from h.started_at) * 1000)::bigint) order by h.started_at)
          from class_history h where h.character = c.id and h.started_at < window_end), '[]'),
          'reveals', coalesce((select jsonb_agg((extract(epoch from u.at) * 1000)::bigint order by u.at, u.act)
            from class_reveals u where u.character = c.id and u.at < window_end), '[]'))
          || case when b.before is null then '{}'::jsonb else jsonb_build_object('before', b.before) end
          || case when w.away is null then '{}'::jsonb else jsonb_build_object('away', w.away) end as x
        from characters c join mine m on m.id = c.id left join befores b on b.id = c.id::text left join aways w on w."character" = c.id
        union all
        select jsonb_build_object('id', o.id, 'player', o.player, 'classes', '[]'::jsonb, 'reveals', '[]'::jsonb)
          || case when b.before is null then '{}'::jsonb else jsonb_build_object('before', b.before) end
        from others o left join befores b on b.id = o.id
      ) cs), '[]'),
    'acts', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'character', a.character, 'kind', a.kind,
        'at', (extract(epoch from a.created_at) * 1000)::bigint, 'thread', a.thread,
        'target', case when coalesce(a.payload ->> 'reach', 'post') = 'post' then a.target_act_id end,
        'reach', case when a.kind = 'card' then nullif(coalesce(a.payload ->> 'reach', 'post'), 'post') end,
        'card', case when a.kind in ('card', 'spring') then a.payload ->> 'card' end,
        'by', case when a.kind = 'spring' then a.payload ->> 'by' end,
        -- A caught play is never in effect (0370): its `ends`, where a row written before 0370 holds one, is not sent, so it boosts and skims nothing. A cut play's `ends` is the cut's time at the latest (card_cut_at), so it pays nothing from then on.
        'ends', case when a.kind = 'card' and not (a.payload ? 'caught') and (select ck.gimmick is not null or ck.skim is not null from card_kinds ck where ck.key = a.payload ->> 'card')
                     then (extract(epoch from least((a.payload ->> 'ends')::timestamptz, card_cut_at(a.id))) * 1000)::bigint end,
        'quadrant', case when a.kind = 'card' and (select ck.skim is not null from card_kinds ck where ck.key = a.payload ->> 'card') then a.payload #>> '{config,quadrant}'
                         when a.kind = 'spring' then a.payload ->> 'quadrant' end,
        'on', case when a.kind = 'card' and a.payload ->> 'reach' = 'character' then a.payload ->> 'character' end)) order by a.created_at, a.id)
      from all_acts a), '[]'),
    'unscoredTargets', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'at', (extract(epoch from a.created_at) * 1000)::bigint, 'thread', a.thread, 'staff', true) order by a.created_at, a.id)
      from unscored a), '[]'),
    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object('act', k.act, 'kind', k.kind, 'at', (extract(epoch from k.created_at) * 1000)::bigint,
        'player', k.player, 'character', k.character)
        || case when k.kind like 'x-%' then jsonb_build_object('quadrant', reaction_quadrant(k.act, k.kind)) else '{}'::jsonb end order by k.created_at, k.id)
      from keyed k), '[]'),
    'systemActs', coalesce((select jsonb_agg(id order by id) from system_acts), '[]'),
    -- Each quote with both ends among the caller's sparks and their members, so a bystander's input holds none (0390).
    'quotes', coalesce((
      select jsonb_agg(jsonb_build_object('act', r.act, 'quoted', r.quoted) order by r.act, r.quoted)
      from all_acts a cross join lateral (select r.act, r.quoted from quote_refs r where r.act = a.id offset 0) r join all_acts q on q.id = r.quoted
      where a.id in (select id from ancestry union select id from members) and q.id in (select id from ancestry union select id from members)), '[]'),
    -- What the settlements that ended by the window's start tallied on each of the caller's sparks (settlement_input's `tallied`, 0398): the caller's own sums alone, since a bystander has no spark.
    'tallied', coalesce((
      select jsonb_agg(jsonb_build_object('act', t.act, 'reason', t.reason, 'amount', t.amount) order by t.act, t.reason)
      from sparks s cross join lateral (
        select l.act, l.reason, sum(l.amount)::integer as amount from tallied_lines l join settlements st on st.id = l.settlement
        where l.act = s.id and st.ends_at <= window_start group by l.act, l.reason having sum(l.amount) <> 0 offset 0) t), '[]'),
    -- What the window counts by (the one in force at its start), and the earlier settled windows that counted at anything but 1, oldest first.
    'multiplier', multiplier_in_force(window_start),
    'multipliers', coalesce((
      select jsonb_agg(jsonb_build_object('from', round(extract(epoch from m.starts_at) * 1000)::bigint, 'to', round(extract(epoch from m.ends_at) * 1000)::bigint, 'multiplier', m.multiplier) order by m.starts_at)
      from settlements m where m.ends_at <= window_start and m.multiplier <> 1), '[]'))
  );
end $function$
;

create or replace view my_ledger as
 SELECT l.settlement,
    s.starts_at,
    s.ends_at,
    l."character",
    l.reason,
    l.amount,
    l.settlement >= COALESCE(( SELECT k.from_settlement
           FROM ledger_shares_kept k), 1::bigint) AS shares_kept,
    l.params,
    s.multiplier
   FROM ledger l
     JOIN settlements s ON s.id = l.settlement
  WHERE l.account = auth.uid();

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
             l.params,
             l.multiplier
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
            FROM my_effects_saved p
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
            -- The 200 first, then each one's poll and post by id (0680): neither look can drop or repeat a row.
            FROM (((( SELECT m.act, m.poll, m."character", m.picks, m.created_at
                    FROM my_ballots m
                   WHERE (m.created_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
                   ORDER BY m.created_at DESC, m.act
                  LIMIT 200) b
              JOIN LATERAL ( SELECT a.payload, a.target_act_id FROM acts_public a WHERE a.id = b.poll OFFSET 0) p ON true)
              JOIN LATERAL ( SELECT a.thread, a.seq FROM acts_public a WHERE a.id = p.target_act_id OFFSET 0) pp ON true)
              JOIN threads t ON ((t.id = pp.thread)))
         ), pcl AS MATERIALIZED (
          SELECT k.act,
             k.poll,
             k."character",
             k.created_at AS at,
             (p.payload ->> 'question'::text) AS question,
             jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) AS place
            -- As the ballots above (0680).
            FROM (((( SELECT m.act, m.poll, m."character", m.created_at
                    FROM my_poll_closes m
                   WHERE (m.created_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
                   ORDER BY m.created_at DESC, m.act
                  LIMIT 200) k
              JOIN LATERAL ( SELECT a.payload, a.target_act_id FROM acts_public a WHERE a.id = k.poll OFFSET 0) p ON true)
              JOIN LATERAL ( SELECT a.thread, a.seq FROM acts_public a WHERE a.id = p.target_act_id OFFSET 0) pp ON true)
              JOIN threads t ON ((t.id = pp.thread)))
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
               UNION SELECT x."character" FROM wd x WHERE (NOT (x."character" IN ( SELECT m.id FROM mine m)))
               -- The masks the caller once held and does not hold now: their rows above are the caller's still, and name them.
               UNION SELECT s."character" FROM my_stretches() s WHERE ((s.until < 'infinity'::timestamp with time zone) AND (NOT (s."character" IN ( SELECT m.id FROM mine m))))),
         array(SELECT t.act FROM tn t
                WHERE (EXISTS ( SELECT 1 FROM mine m WHERE ((m.id = t."character") AND (date_trunc('milliseconds'::text, m.class_since) = date_trunc('milliseconds'::text, t.at)))))),
         array(SELECT v.play FROM sv v),
         array(SELECT x.act FROM cd x WHERE (x.act IS NOT NULL))
    INTO v_sources, v_shares, v_scored, v_turns, v_named, v_mine, v_pe, v_turn_acts, v_saves, v_card_acts;

  -- The caller's letters and what became of the characters they gave up (0555), windowed and capped as the other sources are, each for a reader who may read its view.
  v_sources := v_sources || '{"letters": [], "pound": []}'::jsonb;
  if has_table_privilege('public.my_letters', 'select') then
    v_sources := jsonb_set(v_sources, '{letters}', (
      select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.letter), '[]'::jsonb)
        from (select l.* from my_letters l where l.at <= coalesce(log_page.in_before, 'infinity'::timestamptz) order by l.at desc, l.letter limit 200) x));
  end if;
  if has_table_privilege('public.my_pound', 'select') then
    v_sources := jsonb_set(v_sources, '{pound}', (
      select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act, x.kind, x.character), '[]'::jsonb)
        from (select p.* from my_pound p where p.at <= coalesce(log_page.in_before, 'infinity'::timestamptz) order by p.at desc, p.act, p.kind, p.character limit 200) x));
  end if;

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
    'boards', v_boards, 'standings', v_standings, 'gives', v_gives, 'turns', v_turns, 'season', v_season,
    -- Since when the caller has held each character of theirs that was ever away, from the caller's own stretch: the lines say nothing of what was settled while somebody else held it. A character held from the
    -- beginning is not named, and a give-up taken back is no break (no stretch begins).
    'heldSince', coalesce((select jsonb_agg(jsonb_build_object('character', s."character", 'at', s.from_at)) from my_stretches() s where s.until = 'infinity' and s.from_at > '-infinity'), '[]'::jsonb));
end
$function$
;

CREATE OR REPLACE FUNCTION public.log_page(in_before timestamp with time zone, in_most integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  v_most integer := least(greatest(coalesce(log_page.in_most, 200), 1), 200);
  -- the page's window, both ends in it
  v_lo timestamptz := '-infinity';
  v_hi timestamptz := coalesce(log_page.in_before, 'infinity');
  v_next timestamptz;
  v_keys integer; v_newest timestamptz; v_oldest timestamptz; v_at timestamptz[];
  v_what text[]; v_ref text[];
  v_k jsonb := '{}';
  -- the sources
  v_ledger jsonb := '[]'; v_wallet jsonb := '[]'; v_cards jsonb := '[]'; v_packs jsonb := '[]'; v_po jsonb := '[]'; v_wr jsonb := '[]'; v_dr jsonb := '[]'; v_wd jsonb := '[]'; v_sv jsonb := '[]';
  v_se jsonb := '[]'; v_ca jsonb := '[]'; v_en jsonb := '[]'; v_inf jsonb := '[]'; v_bn jsonb := '[]'; v_du jsonb := '[]'; v_fl jsonb := '[]'; v_gm jsonb := '[]'; v_rp jsonb := '[]'; v_ap jsonb := '[]';
  v_cs jsonb := '[]'; v_cp jsonb := '[]'; v_bl jsonb := '[]'; v_pcl jsonb := '[]'; v_mv jsonb := '[]'; v_tr jsonb := '[]'; v_le jsonb := '[]'; v_pn jsonb := '[]';
  v_shares jsonb := '[]'; v_scored jsonb := '[]'; v_turns jsonb := '[]';
  -- what the rows name
  v_named uuid[] := '{}'; v_mine uuid[] := '{}'; v_since timestamptz[] := '{}'; v_pe uuid[] := '{}'; v_turn_acts uuid[] := '{}'; v_saves uuid[] := '{}'; v_card_acts uuid[] := '{}';
  v_acts jsonb := '[]'; v_ac_people uuid[] := '{}'; v_reach_people uuid[] := '{}'; v_th uuid[] := '{}'; v_reach_threads uuid[] := '{}'; v_reach_boards uuid[] := '{}'; v_reached uuid[];
  v_people jsonb := '[]'; v_threads jsonb := '[]'; v_boards jsonb := '[]'; v_states jsonb := '[]'; v_gives jsonb := '[]'; v_standings jsonb := '[]'; v_season jsonb;
  v_ledger_newest bigint; v_crowd_newest bigint; v_settled bigint; v_ends timestamptz; v_newest_settlement jsonb := 'null';
  v_a uuid[];
begin
  -- 1. The lines' names, and the page's edge.
  select array_agg(k.what), array_agg(k.ref), array_agg(k.at) into v_what, v_ref, v_at from log_keys(log_page.in_before, v_most) k;
  v_keys := coalesce(cardinality(v_at), 0);
  if v_keys > v_most then
    select max(a), min(a) into v_newest, v_oldest from unnest(v_at) a;
    if v_newest = v_oldest then
      v_lo := v_newest;
      v_hi := v_newest;
      if v_newest > '-infinity' then
        if exists (select 1 from log_keys(v_newest - interval '1 microsecond', 1)) then v_next := v_newest - interval '1 microsecond'; end if;
      end if;
    else
      -- the (in_most + 1)th's time: the page is every line newer than it, and the next starts at it. Nothing is older than '-infinity', whose successor is the earliest finite time.
      v_next := v_oldest;
      v_lo := case when v_oldest = '-infinity' then timestamptz '4713-01-01 00:00:00+00 BC' else v_oldest + interval '1 microsecond' end;
    end if;
  end if;
  select coalesce(jsonb_object_agg(g.what, g.refs), '{}') into v_k
    from (select u.what, jsonb_agg(u.ref) as refs from unnest(v_what, v_ref, v_at) u(what, ref, at) where u.at >= v_lo group by u.what) g;

  -- 2. The details, only of the sources that have a line on the page. A name asked with `= any` holds only the page's keys, so no time is asked beside it: a plan could else walk every Act of the window by acts_created.
  if v_k ? 'ledger' then
    v_a := '{}';
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.ends_at desc, x.settlement, x."character", x.reason), '[]') into v_ledger
      from (select l.settlement, l.starts_at, l.ends_at, l."character", l.reason, l.amount, l.shares_kept, l.params, l.multiplier from my_ledger l
             where l.settlement = any (array(select jsonb_array_elements_text(v_k -> 'ledger'))::bigint[])) x;
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.settlement desc, x."character", x.reason, x.card, x.act, x.quadrant), '[]'), coalesce(array_agg(x.act) filter (where x.act is not null), '{}') into v_shares, v_a
      from (select s.settlement, s."character", s.reason, s.act, s.quadrant, s.amount, s.card from my_ledger_shares s
             where s.settlement = any (array(select jsonb_array_elements_text(v_k -> 'ledger'))::bigint[])) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'wallet' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.settlement, x.kind, x.ref, x.change, x.overflow, x.floored, x.balance_after), '[]'),
           coalesce(array_agg(x.ref) filter (where x.kind in ('bribe', 'gift_out', 'gift_in') and x.ref is not null), '{}')
      into v_wallet, v_a
      from (select e.settlement, e.kind, e.change, e.overflow, e.floored, e.balance_after, e.ref, e.at from my_wallet_events e where e.at >= v_lo and e.at <= v_hi) x;
    v_named := v_named || v_a;
    -- the caller's own crowd rows for the settlements the page's wallet rows name, with each window
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.settlement desc, x.act::text collate "C"), '[]'), coalesce(array_agg(x.act), '{}') into v_cp, v_a
      from (select c.settlement, c.act, c.most, s.starts_at, s.ends_at from my_crowd_paid c join settlements s on s.id = c.settlement
             where c.settlement = any (array(select (w ->> 'settlement')::bigint from jsonb_array_elements(v_wallet) w where w ->> 'kind' = 'crowd' and w ->> 'settlement' is not null))) x;
    v_named := v_named || v_a;
  end if;
  if v_k ?| array['cards', 'back'] then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.card, x.kind, x.act, x.price, x.pack), '[]'), coalesce(array_agg(x.act) filter (where x.act is not null), '{}') into v_cards, v_card_acts
      from (select c.card, c.kind, c.act, c.price, c.at, c.springs, c.pack, c.repriced, c.pack_kind, c.pack_source from my_card_ledger c
             where c.at >= v_lo and c.at <= v_hi and c.offer is null) x;
    v_named := v_named || v_card_acts;
  end if;
  if v_k ? 'packs' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.bought_at desc, x.id), '[]') into v_packs
      from (select p.id, p.pack, p.price, p.repriced, p.contents, p.bought_at, p.source from my_packs p where p.id = any (array(select jsonb_array_elements_text(v_k -> 'packs'))::uuid[])) x;
  end if;
  if v_k ? 'playsOnMine' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.play), '[]'), coalesce(array_agg(x.play) || array_agg(x.post) filter (where x.post is not null), '{}') into v_po, v_a
      from (select p.play, p.post, p.at, p.reach, p.target_name, p.target_character from my_posts_played_on p
             where p.play = any (array(select jsonb_array_elements_text(v_k -> 'playsOnMine'))::uuid[])) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'writes' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.play, x.version), '[]'), coalesce(array_agg(x.play) || array_agg(x.post), '{}') into v_wr, v_a
      from (select w.play, w.post, w.version, w.failed, w.opening, w.over, w.at from my_posts_written_on w
             where w.play = any (array(select jsonb_array_elements_text(v_k -> 'writes'))::uuid[])
               and w.at >= v_lo and w.at <= v_hi) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'draws' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act, x.mine), '[]'), coalesce(array_agg(x.play) || array_agg(x.post), '{}'), coalesce(array_agg(x."character"), '{}') into v_dr, v_a, v_reach_people
      from (select r.act, r.kind, r.play, r.post, r."character", r.mine, r.at, r.cells from my_draws r where r.at >= v_lo and r.at <= v_hi) x;
    v_named := v_named || v_a;
    v_pe := v_pe || v_reach_people;
  end if;
  if v_k ? 'wallsDrawn' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act, x.mine), '[]'), coalesce(array_agg(x.play) || array_agg(x.post), '{}'), coalesce(array_agg(x."character"), '{}') into v_wd, v_a, v_reach_people
      from (select r.act, r.kind, r.play, r.post, r."character", r.mine, r.at, r.cells from my_walls_drawn_on r where r.at >= v_lo and r.at <= v_hi) x;
    v_named := v_named || v_a;
    v_pe := v_pe || v_reach_people;
  end if;
  if v_k ? 'saves' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.saved_at desc, x.play), '[]'), coalesce(array_agg(x.play), '{}'), coalesce(array_agg(x.post) filter (where x.post is not null), '{}') into v_sv, v_saves, v_a
      from (select p.play, p.post, p.saved_at from my_effects_saved p
             where p.play = any (array(select jsonb_array_elements_text(v_k -> 'saves'))::uuid[])) x;
    v_named := v_named || v_saves || v_a;
  end if;
  if v_k ?| array['setEnds', 'back'] then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.ended_at desc, x.play), '[]'), coalesce(array_agg(x.post) filter (where x.post is not null), '{}') || coalesce(array_agg(x.spring) filter (where x.spring is not null), '{}')
      into v_se, v_a
      from (select f.play, f.card, f.post, f.spring, f.ended_at, f.ended_by from my_face_down f
             where f.play = any (array(select jsonb_array_elements_text(coalesce(v_k -> 'setEnds', '[]') || coalesce(v_k -> 'back', '[]')))::uuid[])) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'caught' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.play), '[]'), coalesce(array_agg(x.play) || array_agg(x.post) filter (where x.post is not null), '{}') into v_ca, v_a
      from (select c.play, c.card, c.post, c.trap, c.spring, c.price, c.at from my_caught c
             where c.play = any (array(select jsonb_array_elements_text(v_k -> 'caught'))::uuid[]) and c.at >= v_lo and c.at <= v_hi) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'ended' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.card_end), '[]'), coalesce(array_agg(x.play), '{}') into v_en, v_a
      from (select e.card_end, e.play, e.card, e.at, e.side, e.reach, e.target_name, e.post_author_name, e.caster_name, e."character" from my_cards_ended e
             where e.card_end = any (array(select jsonb_array_elements_text(v_k -> 'ended'))::uuid[])) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'infractions' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.infraction), '[]') into v_inf
      from (select i.infraction, i."character", i.at, i.band, i.points, i.rule_number, i.rule, i.mod_name, i.post, i.post_seq, i.thread, i.expires_at, i.relief, i.emptied_at, i.card_relief, i.fall_play
              from my_infractions i where i.infraction = any (array(select jsonb_array_elements_text(v_k -> 'infractions'))::uuid[])) x;
  end if;
  if v_k ? 'bans' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.ban), '[]') into v_bn
      from (select b.ban, b."character", b.at, b.days, b.until, b.infraction, b.rule, b.thread, b.ruling, b.own_until, b.lifted_at, b.lifted_card, b.play, b.card, b.against, b.against_name, b.own_amount, b.against_amount
              from my_bans b where b.ban = any (array(select jsonb_array_elements_text(v_k -> 'bans'))::uuid[])) x;
  end if;
  if v_k ? 'duels' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.ends_at desc, x.settlement, x."character", x.play), '[]') into v_du
      from (select d.settlement, d.starts_at, d.ends_at, d.play, d.card, d."character", d.against, d.against_name, d.amount, d.against_amount, d.ban, d.ban_until, d.against_ban_until from my_duels d
             where d.play = any (array(select jsonb_array_elements_text(v_k -> 'duels'))::uuid[])) x;
  end if;
  if v_k ? 'falls' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.infraction), '[]') into v_fl
      from (select f.infraction, f."character", f.at, f.post, f.post_seq, f.thread, f.rule, f.points, f.mod_name, f.taker_name from my_falls_taken f
             where f.infraction = any (array(select jsonb_array_elements_text(v_k -> 'falls'))::uuid[])) x;
  end if;
  if v_k ? 'groupMoves' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.move), '[]') into v_gm
      from (select g.move, g."character", g.at, g.thread, g.seq, g."group", g.board, g.board_name, g.expires_at, g.landed_until, g.check_at, g.demand, g.office, g.ended_why, g.ended_by, g.ended_at, g.ruling, g.ruled_at, g.ruled_until, g.ruled_office
              from my_group_moves g where g.move = any (array(select jsonb_array_elements_text(v_k -> 'groupMoves'))::uuid[])) x;
  end if;
  if v_k ? 'reports' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.report), '[]') into v_rp
      from (select r.report, r."character", r.at, r.post, r.post_seq, r.thread, r.verdict, r.verdict_at, r.mod_name, r.refund, r.verdict_act, r.visit_opened from my_reports r
             where r.report = any (array(select jsonb_array_elements_text(v_k -> 'reports'))::uuid[])) x;
  end if;
  if v_k ? 'appeals' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.appeal), '[]') into v_ap
      from (select a.appeal, a."character", a.at, a.punishment, a.punishment_kind, a.post_seq, a.thread, a.verdict, a.ruled_at, a.points_delta, a.hearer_name, a.refund, a.ruling_act from my_appeals a
             where a.appeal = any (array(select jsonb_array_elements_text(v_k -> 'appeals'))::uuid[])) x;
  end if;
  if v_k ? 'cosmetics' then
    -- the page's cosmetic lines are the newest n at or before v_hi, n being their keys
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.kind, x.id), '[]') into v_cs
      from (select c.kind, c.id, c.at, c."character", c.outcome, c.item, c.text, c.copies, c.trophy, c.name, c.by, c.by_name, c.season, c.place, c.line, c.to_name
              from cosmetic_log_rows(v_hi, jsonb_array_length(v_k -> 'cosmetics')) c(kind, id, at, "character", outcome, item, text, copies, trophy, name, by, by_name, season, place, line, to_name)) x;
  end if;
  if v_k ? 'ballots' then
    -- each one's poll and post by id (0680). `changed` is whether the same character's ballot before it on the poll held a pick: read once for all of the page's polls, from the caller's own ballots on them, with no order by and limit
    -- over the view, which a plan can answer by walking the poll's ballots in time order, every other voter's among them (#2720).
    with b as materialized (
      select m.act, m.poll, m."character", m.picks, m.created_at from my_ballots m where m.act = any (array(select jsonb_array_elements_text(v_k -> 'ballots'))::uuid[])
    ), own as materialized (
      select o.act, lag(o.picks) over (partition by o.poll, o."character" order by o.created_at, o.act) as before from my_ballots o where o.poll = any (array(select b.poll from b)) and o."character" = any (array(select b."character" from b))
    )
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act), '[]') into v_bl
      from (select b.act, b.poll, b."character", b.picks, b.created_at as at, p.payload ->> 'question' as question, (p.payload ->> 'secret')::boolean as secret, p.payload -> 'options' as options,
                   coalesce(jsonb_array_length(own.before) > 0, false) as changed, jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) as place
              from b
              join own on own.act = b.act
              join lateral (select a.payload, a.target_act_id from acts_public a where a.id = b.poll offset 0) p on true
              join lateral (select a.thread, a.seq from acts_public a where a.id = p.target_act_id offset 0) pp on true
              join threads t on t.id = pp.thread) x;
  end if;
  if v_k ? 'pollCloses' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act), '[]') into v_pcl
      from (select k.act, k.poll, k."character", k.created_at as at, p.payload ->> 'question' as question, jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) as place
              from (select m.act, m.poll, m."character", m.created_at from my_poll_closes m where m.act = any (array(select jsonb_array_elements_text(v_k -> 'pollCloses'))::uuid[])) k
              join lateral (select a.payload, a.target_act_id from acts_public a where a.id = k.poll offset 0) p on true
              join lateral (select a.thread, a.seq from acts_public a where a.id = p.target_act_id offset 0) pp on true
              join threads t on t.id = pp.thread) x;
  end if;
  if v_k ? 'moved' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.move), '[]') into v_mv
      from (select v.move, v.at, v.thread, v."character", v.from_board, v.to_board, v.title, v.from_name, v.to_name from my_threads_moved v
             where v.move = any (array(select jsonb_array_elements_text(v_k -> 'moved'))::uuid[])) x;
  end if;
  if v_k ? 'trades' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.event, x.offer), '[]') into v_tr
      from (select t.event, t.offer, t.at, t.gave, t.got, t.want, t.ends_at from my_trade_log_rows(v_hi, jsonb_array_length(v_k -> 'trades')) t) x;
  end if;
  if v_k ? 'scoredAs' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.ends_at desc, x.settlement, x."character"), '[]') into v_scored
      from (select s.settlement, s."character", s.named_class, s.play, s.card, s.starts_at, s.ends_at from my_scored_as s
             where s.settlement = any (array(select jsonb_array_elements_text(v_k -> 'scoredAs'))::bigint[])) x;
  end if;
  -- the caller's letters and what became of the characters they gave up (0555), each for a reader who may read its view
  if v_k ? 'letters' and has_table_privilege('public.my_letters', 'select') then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.letter), '[]') into v_le
      from (select l.* from my_letters l where l.at >= v_lo and l.at <= v_hi) x;
  end if;
  if v_k ? 'pound' and has_table_privilege('public.my_pound', 'select') then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act, x.kind, x."character"), '[]') into v_pn
      from (select p.* from my_pound p where p.at >= v_lo and p.at <= v_hi) x;
  end if;

  -- 3. The caller's characters and their announced Turns, one for each at its class's start: its Act is on every page.
  select coalesce(array_agg(m.id), '{}'), coalesce(array_agg(m.class_since), '{}') into v_mine, v_since from my_characters m;
  if cardinality(v_mine) > 0 then
    select coalesce(jsonb_agg(to_jsonb(t.*) order by t.at, t.act::text collate "C"), '[]'), coalesce(array_agg(t.act), '{}') into v_turns, v_turn_acts
      from (select n.act, n."character", n.at, n.was from turns_announced n
              join unnest(v_mine, v_since) m(id, class_since) on m.id = n."character" and date_trunc('milliseconds', m.class_since) = date_trunc('milliseconds', n.at)
             where n."character" = any (v_mine)) t;
    v_named := v_named || v_turn_acts;
  end if;

  -- 4. The Acts the rows name, and what they reach (log_reached follows the pointers; acts_public is read once), and what a card on them reaches.
  if cardinality(v_named) > 0 then
    v_reached := log_reached(v_named);
    with ac as materialized (
      select a.id, a."character", a.kind, a.thread, a.target_act_id, a.seq, a.created_at, a.payload, a.current_payload, a.edited_at, a.shown_edited_at, a.untaken, a.ends_at, a.hidden, a.any_hidden, a.concealing, a.payload_hidden, a.payload_concealing
        from acts_public a where a.id = any (v_reached)
    ), reach as materialized (
      select a.payload ->> 'reach' as kind,
             case when a.payload ->> (a.payload ->> 'reach') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (a.payload ->> (a.payload ->> 'reach'))::uuid end as target
        from ac a
       where a.kind = 'card' and jsonb_typeof(a.payload -> 'targetName') is distinct from 'string' and a.payload ->> 'reach' in ('character', 'thread', 'board')
    )
    select coalesce((select jsonb_agg(to_jsonb(a.*) order by a.created_at, a.id::text collate "C") from ac a), '[]'),
           array(select a."character" from ac a where a."character" is not null and not a."character" = any (v_mine)),
           array(select r.target from reach r where r.kind = 'character' and r.target is not null and not r.target = any (v_mine)),
           array(select a.thread from ac a where a.id = any (v_turn_acts) and a.thread is not null),
           array(select r.target from reach r where r.kind = 'thread' and r.target is not null),
           array(select r.target from reach r where r.kind = 'board' and r.target is not null)
      into v_acts, v_ac_people, v_reach_people, v_th, v_reach_threads, v_reach_boards;
    v_pe := v_pe || v_ac_people || v_reach_people;
    v_th := v_th || v_reach_threads;
  end if;

  -- 5. The people the lines name (a name, not a face), and every character the caller once held and does not now.
  v_pe := array(select p from unnest(v_pe) p where p is not null and not p = any (v_mine))
    || array(select s."character" from my_stretches() s where s.until < 'infinity' and not s."character" = any (v_mine));
  if cardinality(v_pe) > 0 then
    select coalesce(jsonb_agg(to_jsonb(f.*) order by f.name, f.id), '[]') into v_people
      from (select c.id, c.name, c.joined, c.staff, c.office, c."group" from characters_public c where c.id = any (v_pe)) f;
  end if;

  -- 6. The rest, as log_page(null) reads them.
  if cardinality(v_th) > 0 then
    select coalesce(jsonb_agg(to_jsonb(t.*) order by t.created_at, t.id::text collate "C"), '[]') into v_threads from thread_open t where t.id = any (v_th);
  end if;
  if cardinality(v_reach_boards) > 0 then
    select coalesce(jsonb_agg(to_jsonb(b.*) order by b.id::text collate "C"), '[]') into v_boards
      from (select n.id, n.slug, n.name, n.description, n.is_system, n.move_act from boards_now n where n.id = any (v_reach_boards)) b;
  end if;
  if cardinality(v_saves) > 0 then
    select coalesce(jsonb_agg(to_jsonb(e.*) order by e.play::text collate "C"), '[]') into v_states
      from (select s.play, s.state, s.saved_at from effect_state s where s.play = any (v_saves)) e;
  end if;
  -- what the caller's own boxes on this page hold (gift_box, 0457, 0463)
  if cardinality(v_card_acts) > 0 then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.box::text collate "C"), '[]') into v_gives
      from (select g.box, g.how, g.card, g.gear from gift_box g where g.account = auth.uid() and g.box = any (v_card_acts)) x;
  end if;
  if cardinality(v_mine) > 0 then
    select coalesce(jsonb_agg(to_jsonb(s.*) order by s."character"::text collate "C"), '[]') into v_standings
      from (select c."character", c.standing from current_standings c where c."character" = any (v_mine)) s;
  end if;
  select to_jsonb(s.*) into v_season from current_season s limit 1;

  -- 7. The newest settlement that holds a ledger line or crowd pay of the caller's, and the time from which its wallet rows are read, whatever page is asked for. Ids rise with ends_at.
  select l.settlement into v_ledger_newest from my_ledger l order by l.settlement desc limit 1;
  select e.settlement into v_crowd_newest from my_wallet_events e where e.kind = 'crowd' and e.settlement is not null order by e.settlement desc limit 1;
  if v_ledger_newest is not null or v_crowd_newest is not null then
    select t.id, t.ends_at into v_settled, v_ends from settlements t where t.id = any (array[v_ledger_newest, v_crowd_newest]) order by t.ends_at desc limit 1;
    v_newest_settlement := jsonb_build_object('ends_at', v_ends, 'from', greatest(v_ends, (select max(e.at) from my_wallet_events e where e.at > v_ends and e.settlement = v_settled)));
  end if;

  -- 8. The assembly.
  return jsonb_build_object(
    'sources', jsonb_build_object('ledger', v_ledger, 'wallet', v_wallet, 'cards', v_cards, 'packs', v_packs, 'playsOnMine', v_po, 'writes', v_wr, 'draws', v_dr, 'wallsDrawn', v_wd, 'saves', v_sv, 'setEnds', v_se,
                 'setPasses', '[]'::jsonb, 'caught', v_ca, 'ended', v_en, 'infractions', v_inf, 'bans', v_bn, 'duels', v_du, 'falls', v_fl, 'groupMoves', v_gm, 'reports', v_rp)
               || jsonb_build_object('appeals', v_ap, 'cosmetics', v_cs, 'crowd', v_cp, 'ballots', v_bl, 'pollCloses', v_pcl, 'moved', v_mv, 'trades', v_tr, 'letters', v_le, 'pound', v_pn),
    'shares', v_shares, 'scoredAs', v_scored, 'acts', v_acts, 'states', v_states, 'people', v_people, 'threads', v_threads, 'boards', v_boards, 'standings', v_standings, 'gives', v_gives, 'turns', v_turns, 'season', v_season,
    -- since when the caller has held each character of theirs that was ever away
    'heldSince', coalesce((select jsonb_agg(jsonb_build_object('character', s."character", 'at', s.from_at)) from my_stretches() s where s.until = 'infinity' and s.from_at > '-infinity'), '[]'),
    'before', v_next, 'newestSettlement', v_newest_settlement);
end $function$
;

CREATE OR REPLACE FUNCTION public.boot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  SELECT jsonb_build_object('settings', ( SELECT s.settings
            FROM screen_settings s
          LIMIT 1), 'account', ( SELECT to_jsonb(whoami()) AS to_jsonb), 'preferences', ( SELECT to_jsonb(p.*) AS to_jsonb
            FROM ( SELECT a.theme,
                     a.postbit,
                     a.motion,
                     a.smoke,
                     a.contrast,
                     a.text_size,
                     a.tilt,
                     a.effects,
                     a.game_sound,
                     a.game_volume,
                     a.interface_sound,
                     a.interface_volume,
                     a.mode,
                     a.cues_closed,
                     a.cues_followed,
                     a.alerts_seen_at,
                     a.settlement_seen,
                     a.toasts,
                     a.welcomed_at,
                     a.tips,
                     a.tips_seen,
                     a.titlebar_from,
                     a.titlebar_to,
                     a.captions
                    FROM account_preferences a
                  LIMIT 1) p), 'characters', COALESCE(( SELECT jsonb_agg(to_jsonb(c.*) ORDER BY c.name) AS jsonb_agg
            FROM my_characters c), '[]'::jsonb), 'faces', COALESCE(( SELECT jsonb_agg(f.face ORDER BY f.name) AS jsonb_agg
            FROM ( SELECT cp.name,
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
                    FROM characters_public cp
                   WHERE (cp.id IN ( SELECT m.id
                            FROM my_characters m))) f), '[]'::jsonb), 'wallet', ( SELECT to_jsonb(w.*) AS to_jsonb
            FROM ( SELECT mw.balance,
                     mw.cap
                    FROM my_wallet mw
                  LIMIT 1) w), 'cards', COALESCE(( SELECT jsonb_agg(to_jsonb(k.*) ORDER BY k.card) AS jsonb_agg
            FROM ( SELECT mc.card,
                     mc.held
                    FROM my_cards mc) k), '[]'::jsonb), 'boards', COALESCE(( SELECT jsonb_agg(jsonb_build_object('id', b.id, 'slug', b.slug, 'name', b.name, 'description', b.description, 'is_system', b.is_system, 'move_act', b.move_act, 'thread_count', COALESCE(bc.threads, 0), 'last_at', l.last_at, 'last_character', l.last_character, 'last_thread', l.id, 'last_title', l.title) ORDER BY b.created_at, b.id) AS jsonb_agg
            FROM ((boards_now b
              LEFT JOIN board_counts bc ON ((bc.board = b.id)))
              LEFT JOIN LATERAL ( SELECT t.id,
                     t.title,
                     t.last_at,
                     t.last_character
                    FROM thread_list t
                   WHERE (t.board = b.id)
                   ORDER BY t.last_at DESC
                  LIMIT 1) l ON (true))), '[]'::jsonb), 'admin', COALESCE(is_admin(), false), 'unread',
         CASE
             WHEN (whoami() IS NULL) THEN 0
             ELSE my_alerts_unread()
         END, 'nextSettlementAt', next_settlement_at(), 'auraMultiplier', multiplier_in_force(coalesce(( SELECT max(s.ends_at) FROM settlements s), now())), 'auraMultiplierUntil', next_settlement_at(( SELECT max(s.ends_at) FROM settlements s)), 'lastSettledAt', ( SELECT s.ends_at
            FROM settlements s
           ORDER BY s.ends_at DESC
          LIMIT 1), 'newestSettlement', ( SELECT s.ends_at
            FROM settlements s
           WHERE (s.id = ( SELECT max(l.settlement) AS max
                    FROM ( SELECT m.settlement FROM my_ledger m
                          UNION ALL
                          SELECT c.settlement FROM my_crowd_paid c) l)))) AS jsonb_build_object
  );
end
$function$
;

commit;
