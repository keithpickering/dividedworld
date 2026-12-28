-- Acceptance stub (docs/plans/2026-12-28-first-arrival-plan.md, Task 3): the new functions' signatures, doing nothing, granted to nobody, with no job scheduled.
-- The build replaces this file.
create function public.warm_reads() returns void
language plpgsql security invoker
as $$ begin null; end $$;
create function public.send_warm_pings(pings integer) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$ begin null; end $$;
revoke all on function public.warm_reads(), public.send_warm_pings(integer) from public, anon, authenticated, service_role;
