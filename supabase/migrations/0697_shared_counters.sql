-- A player reads no counter the whole instance shares (#2752). A row's `id` in wallet_events, card_ledger, gear_ledger and ledger comes from one sequence for every account, so a player who takes one of their own ids from another
-- counts the rows written between them: around a settlement, the players it paid ("A response never proves a private fact"). class_history (0001) and alerts (0058) were closed for the same reason.
--
--   1. The four tables       authenticated keeps every column but `id`. The grant names its columns, so a column added later is granted by the migration that adds it. The rows are each account's own, by policy, as before.
--   2. cosmetic_log_rows     (0517) a granted gear's `id` was min(gear_ledger.id). It is now `<the grant's instant in microseconds>-<its place among the caller's own grants of that instant>`: unique among the caller's rows, the
--                            same on every read, and a count of nothing but them. Which gear of one instant comes first still follows the old id's text, so the rows, their order and where a limit cuts them are the same,
--                            ties included.
--   3. my_conduct_log        (0517) `decision` was conduct_decisions.id, one counter over the decisions on everyone's posts. It is now the decision's place among the caller's own, from the oldest. The order is unchanged.
--
-- A page open across the release goes on working. No page has ever read the four tables themselves: the site reads my_ledger, my_wallet_events, my_card_ledger and log_page, which run as their owner and answer no `id`. The two
-- functions keep their names, arguments, columns and types, and the site uses the two values as a line's key alone. Log pages never share an instant, so a page read before the release and an older one read after it hold no line
-- in common, and a new id (which holds a hyphen) is never an old one. So the database may change before the site or after it.
--
-- service_role and the owner keep the whole tables, so the export, the import and the settlement read `id` as before. No Act, table, index or policy changes, and no state is added, so there is no way out to name.
-- Cost: the place is counted over the rows the limit kept (at most 1000), and over the caller's own decisions, which were sorted whole before.
-- supabase/tests/0697-shared-counters.sql holds this, and fails where a player can read such a counter again.

begin;

revoke select on wallet_events, card_ledger, gear_ledger, ledger from authenticated;
grant select (account, settlement, kind, change, overflow, floored, balance_after, ref, at) on wallet_events to authenticated;
grant select (account, card, kind, act, price, at, pack, repriced, event, offer) on card_ledger to authenticated;
grant select (account, gear, kind, event, at, through, act, offer) on gear_ledger to authenticated;
grant select (settlement, account, character, reason, amount, params) on ledger to authenticated;

create or replace function public.cosmetic_log_rows(in_before timestamp with time zone DEFAULT NULL::timestamp with time zone, most integer DEFAULT 200)
 RETURNS TABLE(kind text, id text, at timestamp with time zone, "character" uuid, outcome text, item text, text text, copies integer, trophy text, name text, by text, by_name text, season integer, place integer, line text, to_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  with mine as materialized (select s.character, s.from_at, s.until from stretches_of(auth.uid()) s)
  select u.* from (
    (select 'found'::text as kind, e.id::text as id, e.at, e.character, e.outcome, e.item, e.line_text as text, null::integer as copies,
           null::text as trophy, null::text as name, null::text as by, null::text as by_name, null::integer as season, null::integer as place, null::text as line, null::text as to_name
    from random_events e where e.account = auth.uid() and (e.at <= coalesce(in_before, 'infinity'))
     order by e.at desc, e.id::text limit least(greatest(most, 0), 1000))
    union all
    (-- Gear an admin gave, a line for each grant: its id is the instant and its place among the caller's own grants of that instant (0697). The place follows the text of the first copy's own number, which orders and limits
    -- the rows as before and is not answered.
    select 'granted', (extract(epoch from y.at) * 1000000)::bigint::text || '-' || to_char(row_number() over (partition by y.at order by y.first), 'FM0000000000'), y.at, y.through, null, y.gear, null, y.copies,
           null, null, null, null, null, null, null, null
    from (select min(g.id)::text as first, g.at, g.through, g.gear, count(*)::integer as copies
          from gear_ledger g where g.kind = 'granted' and g.account = auth.uid() and (g.at <= coalesce(in_before, 'infinity')) group by g.at, g.gear, g.through
           order by g.at desc, min(g.id)::text limit least(greatest(most, 0), 1000)) y)
    union all
    (-- A gear a present gave the caller (0463): the `given` row names the open Act, which is this row's id. The line folds into "You opened a present" where the box's row is loaded, and stands alone where it is not.
    select 'given', g.act::text, g.at, null, null, g.gear, null, 1,
           null, null, null, null, null, null, null, null
    from gear_ledger g where g.kind = 'given' and g.account = auth.uid() and g.act is not null and (g.at <= coalesce(in_before, 'infinity'))
     order by g.at desc, g.act::text limit least(greatest(most, 0), 1000))
    union all
    (-- A gear an admin's end of the caller's own unopened box gave back (0463): the `unwrapped` row names the end Act, which is this row's id.
    select 'unwrapped', g.act::text, g.at, null, null, g.gear, null, 1,
           null, null, null, null, null, null, null, null
    from gear_ledger g where g.kind = 'unwrapped' and g.account = auth.uid() and g.act is not null and (g.at <= coalesce(in_before, 'infinity'))
     order by g.at desc, g.act::text limit least(greatest(most, 0), 1000))
    union all
    (select 'awarded', a.id::text, a.at, a.character, null, null, null, null,
           a.trophy, k.name, a.by, (select c.name from acts x join characters c on c.id = x.character where x.id = a.act and a.by = 'boss'),
           (select s.number::integer from seasons s where s.id = a.season), k.season_place::integer, a.line, null
    from trophy_awards a join trophy_kinds k on k.key = a.trophy join mine o on o.character = a.character and (a.at >= o.from_at and a.at < o.until) is true
    where (a.at <= coalesce(in_before, 'infinity'))
     order by a.at desc, a.id::text limit least(greatest(most, 0), 1000))
    union all
    (select 'reversed', a.id::text, r.at, a.character, null, null, null, null,
           a.trophy, k.name, null, null, null, null, null, null
    from trophy_reversals r join trophy_awards a on a.id = r.award join trophy_kinds k on k.key = a.trophy join mine o on o.character = a.character and (r.at >= o.from_at and r.at < o.until) is true
    where (r.at <= coalesce(in_before, 'infinity'))
     order by r.at desc, a.id::text limit least(greatest(most, 0), 1000))
    union all
    (select 'lost', n.id::text, n.at, p.character, null, null, null, null,
           n.trophy, k.name, n.by, (select c.name from acts x join characters c on c.id = x.character where x.id = n.act and n.by = 'boss'),
           null, null, null, nc.name
    from trophy_awards n
    join trophy_kinds k on k.key = n.trophy and k.belt
    join characters nc on nc.id = n.character
    cross join lateral (select x.character from trophy_awards x
                        where x.trophy = n.trophy and (x.at, x.id) < (n.at, n.id) and not exists (select 1 from trophy_reversals r where r.award = x.id and r.at <= n.at)
                        order by x.at desc, x.id desc limit 1) p
    join mine o on o.character = p.character and (n.at >= o.from_at and n.at < o.until) is true
    where (n.at <= coalesce(in_before, 'infinity')) and p.character <> n.character
      and n.trophy in (select a.trophy from trophy_awards a join mine c on c.character = a.character)
     order by n.at desc, n.id::text limit least(greatest(most, 0), 1000))
    union all
    (-- The belt that came back: an admin took the holder's award back, and the character that held it before holds it again. Said as of the reversal, so a later one changes nothing of it.
    select 'beltBack', x.id::text, rv.at, h.character, null, null, null, null,
           x.trophy, k.name, null, null, null, null, null, xc.name
    from trophy_reversals rv
    join trophy_awards x on x.id = rv.award
    join trophy_kinds k on k.key = x.trophy and k.belt
    join characters xc on xc.id = x.character
    cross join lateral (select y.character from trophy_awards y
                        where y.trophy = x.trophy and y.id <> x.id and (y.at, y.id) < (x.at, x.id) and not exists (select 1 from trophy_reversals r where r.award = y.id and r.at <= rv.at)
                        order by y.at desc, y.id desc limit 1) h
    join mine o on o.character = h.character and (rv.at >= o.from_at and rv.at < o.until) is true
    where (rv.at <= coalesce(in_before, 'infinity')) and h.character <> x.character
      and x.trophy in (select a.trophy from trophy_awards a join mine c on c.character = a.character)
      and not exists (select 1 from trophy_awards z
                      where z.trophy = x.trophy and z.id <> x.id and (z.at, z.id) > (x.at, x.id) and z.at <= rv.at and not exists (select 1 from trophy_reversals r where r.award = z.id and r.at <= rv.at))
     order by rv.at desc, x.id::text limit least(greatest(most, 0), 1000))
    ) u order by u.at desc, u.kind, u.id limit least(greatest(most, 0), 1000);
end
$function$;

create or replace function public.my_conduct_log(most integer DEFAULT 100)
 RETURNS TABLE(decision bigint, outcome text, version_act uuid, post uuid, thread uuid, at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  with mine as materialized (select s.character, s.from_at, s.until from stretches_of(auth.uid()) s)
  -- The decision's place among the rows below, from the oldest: the caller's own count, never conduct_decisions.id (0697).
  select row_number() over (order by d.id), d.outcome, d.version_act, d.post, a.thread, d.at
  from conduct_decisions d
  join acts a on a.id = d.version_act
  join mine s on s.character = a.character and (a.created_at >= s.from_at and a.created_at < s.until) is true
  where d.outcome in ('hide', 'hideUntilEdited', 'unhide', 'approve')
  order by d.id desc
  limit greatest(least(most, 500), 0);
end
$function$;

commit;
