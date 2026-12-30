-- A lost belt looks lost (docs/plans/2026-12-30-lost-belts-plan.md, Task 1; #2926): an award says when its reign ended, and a lost belt is on no shelf.
-- A belt's reign ends at the next standing award of the same belt, by (at, id); there is none for a belt held now, and none for a trophy that is no belt.
--
-- 1. reign_end, new: that instant, by the probe belt_lineage makes for its `ended`, with the settings trophy_item has.
-- 2. trophy_item, copied whole from 0492_sprite_trophies.sql (its settings kept): asks reign_end once; gains 'ended'; 'held' is that there is none, for a belt; the kind's words are
--    a held belt's alone; a lost belt is not 'shown'.
-- 3. trophy_shelf, copied whole from 0466_screen_helpers_keep_plans.sql (its settings kept): neither branch keeps an award whose reign has ended.
-- 4. show_trophies, copied whole from 0206_trophies.sql: refuses a lost belt, after the refusal of an award taken back.
-- `create or replace` keeps each function's grants. A choice of a belt since lost stays in trophies_shown: it counts for nothing, and a belt given back by a reversal is shown again.

-- ------------------------------------------------------------------------------------------------------------ 1. reign_end ----

-- Null for a trophy that is no belt, which probes nothing. Read from the award on in the belt's awards (trophy_awards_by_trophy), stepping over any taken back.
create function reign_end(a trophy_awards) returns timestamptz
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
begin
  return (
    select x.at from trophy_awards x
    where x.trophy = a.trophy and (x.at, x.id) > (a.at, a.id)
      and exists (select 1 from trophy_kinds k where k.key = a.trophy and k.belt)
      and not exists (select 1 from trophy_reversals r where r.award = x.id)
    order by x.at, x.id limit 1);
end $$;
revoke execute on function reign_end(trophy_awards) from public, anon, authenticated;

-- ------------------------------------------------------------------------------------------------------------ 2. trophy_item ----

-- Only ever given a standing award (trophies_of and trophy_shelf leave out one taken back): 'held' says that no later standing award of the belt ends its reign.
CREATE OR REPLACE FUNCTION public.trophy_item(a trophy_awards)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  its_end timestamptz := reign_end(a);
begin
  return (
  select jsonb_build_object('award', a.id, 'trophy', a.trophy, 'name', k.name, 'line', coalesce(a.line, case when its_end is null then k.line end), 'art', k.art, 'belt', k.belt, 'at', a.at, 'ended', its_end,
    'sprite', case when k.art_width <= 16 and k.art_height <= 16 then jsonb_build_object('width', k.art_width, 'height', k.art_height) end,
    'by', trophy_given_by(a),
    'season', (select s.number from seasons s where s.id = a.season),
    'move', (select jsonb_build_object('act', x.id, 'thread', x.thread, 'seq', x.seq) from acts_public x where x.id = a.act and x.kind = 'move'),
    'shown', its_end is null and exists (select 1 from trophies_shown s where s.award = a.id),
    'held', case when k.belt then its_end is null end)
  from trophy_kinds k where k.key = a.trophy
  );
end
$function$;

-- ------------------------------------------------------------------------------------------------------------ 3. trophy_shelf ----

-- The `case` names the kind so that reign_end is asked after the join, of a belt's award alone, and never of each of a character's other trophies. An award's whole
-- answer is built only where it is shown.
CREATE OR REPLACE FUNCTION public.trophy_shelf(of_character uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce(jsonb_agg(q.item order by q.grp, q.ord, q.at desc), '[]'::jsonb)
  from (
    select trophy_item(a) as item, 0 as grp, s.position as ord, a.at
    from trophies_shown s join trophy_awards a on a.id = s.award
    where s.character = of_character and not exists (select 1 from trophy_reversals r where r.award = a.id) and reign_end(a) is null
    union all
    select trophy_item(a), 1, 0, a.at
    from trophy_awards a join trophy_kinds k on k.key = a.trophy and k.belt
    where a.character = of_character and not exists (select 1 from trophy_reversals r where r.award = a.id)
      and case when k.belt then reign_end(a) is null end and not exists (select 1 from trophies_shown s where s.award = a.id)
  ) q
  );
end
$function$;

-- ------------------------------------------------------------------------------------------------------------ 4. show_trophies ----

-- A belt passes by a new award, which no lock here waits for: a save made at that moment can keep a belt just lost, and trophy_shelf leaves it out.

CREATE OR REPLACE FUNCTION public.show_trophies(who uuid, through uuid, awards uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  most integer := (setting('cosmetics') #>> '{trophies,shownMost}')::integer;
  one uuid;
  n integer;
begin
  perform played_by(through, who);
  if awards is null then raise exception 'the awards shown are a list' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  n := coalesce(cardinality(awards), 0);
  if n > most then raise exception '% trophies are shown; at most %', n, most using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if n <> (select count(distinct x) from unnest(awards) x) then raise exception 'a trophy is shown once' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  perform 1 from characters where id = through for no key update;
  -- `for no key update`, which conflicts with reverse_award's `for share` (two `for share` never wait on each other): a reversal and a show are serialized, so a
  -- show never keeps an award that a reversal has just taken back. The race needs two sessions; supabase/tests/e2e/0023-show-vs-reverse.ts holds them.
  perform 1 from trophy_awards where id = any (awards) order by id for no key update;
  foreach one in array awards loop
    if not exists (select 1 from trophy_awards a where a.id = one and a.character = through) then
      raise exception 'that trophy is not this character''s' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    if exists (select 1 from trophy_reversals r where r.award = one) then
      raise exception 'that trophy has been taken back' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    if exists (select 1 from trophy_awards a where a.id = one and reign_end(a) is not null) then
      raise exception 'a belt is shown only while it is held' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
  end loop;
  delete from trophies_shown where character = through;
  insert into trophies_shown (character, award, position) select through, t.a, (t.o - 1)::integer from unnest(awards) with ordinality t(a, o);
  return jsonb_build_object('shown', n);
end $function$;
