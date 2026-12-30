-- Acceptance stub (docs/plans/2026-12-29-warn-thermometer-plan.md, Task 1): answers null for everyone, so the tests fail on behavior. The build replaces it.
create function bar_full_until(who uuid) returns timestamptz language sql stable security definer set search_path = public, pg_temp as $$ select null::timestamptz $$;
revoke execute on function bar_full_until(uuid) from public, anon;
grant execute on function bar_full_until(uuid) to authenticated, service_role;
