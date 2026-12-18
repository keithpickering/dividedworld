-- STUB (acceptance pack, the move band plan, Task 1): moves_now exists and answers an empty list, so the acceptance test
-- fails on its assertions and not on a missing function. The build replaces this file with the real migration.
create function moves_now(acts uuid[]) returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
  select '[]'::jsonb
$$;
revoke execute on function moves_now(uuid[]) from public, anon;
grant execute on function moves_now(uuid[]) to authenticated, service_role;
