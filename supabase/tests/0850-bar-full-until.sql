-- bar_full_until (0850) stands beside banned_until, so it is declared and granted as banned_until is. The behavior is 0850-bar-full-until.acceptance.sql's.
do $$
declare a pg_proc; b pg_proc;
begin
  select * into strict a from pg_proc where oid = 'banned_until(uuid)'::regprocedure;
  select * into strict b from pg_proc where oid = 'bar_full_until(uuid)'::regprocedure;
  if (b.provolatile, b.prosecdef, b.proconfig, b.prolang) is distinct from (a.provolatile, a.prosecdef, a.proconfig, a.prolang) then
    raise exception 'bar_full_until is declared % % % and banned_until % % %', b.provolatile, b.prosecdef, b.proconfig, a.provolatile, a.prosecdef, a.proconfig;
  end if;
  if has_function_privilege('service_role', b.oid, 'execute') is distinct from true then raise exception 'service_role may not execute bar_full_until'; end if;
  -- No grant to PUBLIC.
  if exists (select 1 from aclexplode(coalesce(b.proacl, acldefault('f', b.proowner))) x where x.grantee = 0) then raise exception 'bar_full_until is granted to public'; end if;
  if obj_description(b.oid, 'pg_proc') is null then raise exception 'bar_full_until has no comment'; end if;
end $$;
