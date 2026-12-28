-- STUB (docs/plans/2026-12-21-staff-loop-acceptance, Task 1): the function with its name, signature, volatility, search path and doors, and an inert body,
-- so that the acceptance test fails on what it asserts and not on a missing function. setting_pool and the check on pool_spends.trigger are not
-- redefined here. The build replaces this file whole.

create function pool_chains(acts uuid[]) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$ select '[]'::jsonb $$;

revoke execute on function pool_chains(uuid[]) from public, anon, authenticated;
grant execute on function pool_chains(uuid[]) to service_role;
