-- STUB (acceptance pack, the debut band plan, Task 1): the function exists and raises, so the acceptance test fails on its
-- first call and not on a missing function. The build replaces this file with the real migration.
create function character_entrances(chars uuid[]) returns table ("character" uuid, entrance uuid, entered boolean)
language plpgsql stable security invoker set search_path = public, pg_temp as $$
begin
  raise exception 'not built';
end $$;
revoke execute on function character_entrances(uuid[]) from public, anon;
grant execute on function character_entrances(uuid[]) to authenticated, service_role;
