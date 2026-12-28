-- STUB (acceptance pack, the move announcement voice plan, Task 1): move_slots exists and answers an empty list, so the acceptance test
-- fails on its assertions and not on a missing function. The build replaces this file with the real migration.
create function move_slots(items jsonb) returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
  select '[]'::jsonb
$$;
revoke execute on function move_slots(jsonb) from public, anon;
grant execute on function move_slots(jsonb) to authenticated, service_role;
