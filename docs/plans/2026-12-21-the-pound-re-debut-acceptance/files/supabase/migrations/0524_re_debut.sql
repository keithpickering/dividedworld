-- Stub for the acceptance tests: character_entrances with the two new columns, inert. The build replaces this file.
drop function character_entrances(uuid[]);
create function character_entrances(chars uuid[]) returns table ("character" uuid, entrance uuid, entered boolean, "returns" uuid[], "returning" boolean)
language plpgsql stable security invoker set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
#variable_conflict use_column
begin
  return query
  select c.id, case when f.kind in ('post', 'spin') then f.id end, c.staff is not null or f.id is not null, '{}'::uuid[], false
    from characters_public c
    left join lateral (select a.id, a.kind from acts_public a
                        where c.staff is null and a."character" = c.id and a.kind in ('post', 'spin', 'unmask', 'announce') and a.created_at <> '-infinity'
                        order by a.created_at, a.id limit 1) f on true
   where c.id = any (chars);
end $$;
revoke execute on function character_entrances(uuid[]) from public, anon;
grant execute on function character_entrances(uuid[]) to authenticated, service_role;

-- Only where acts does not take the kinds yet: let the test's give_up, placement and reclaim rows in. A database that has them is left alone.
do $$
declare kinds text; targets text;
begin
  select pg_get_expr(c.conbin, c.conrelid) into kinds from pg_constraint c where c.conrelid = 'acts'::regclass and c.conname = 'acts_kind_check';
  if kinds is null or (kinds like '%''give_up''%' and kinds like '%''placement''%') then return; end if;
  alter table acts drop constraint acts_kind_check;
  execute format('alter table acts add constraint acts_kind_check check ((%s) or kind in (''give_up'', ''placement'', ''reclaim''))', kinds);
  -- A give_up has no target.
  select pg_get_expr(c.conbin, c.conrelid) into targets from pg_constraint c where c.conrelid = 'acts'::regclass and c.conname = 'acts_check1';
  if targets is not null then
    alter table acts drop constraint acts_check1;
    execute format('alter table acts add constraint acts_check1 check ((%s) or kind = ''give_up'')', targets);
  end if;
end $$;
