-- Acceptance stub (docs/plans/2026-12-27-log-page-reads-plan.md, Task 2): the new read's signature, answering a nearly empty document, granted to nobody.
-- The build replaces this file.
create function public.log_page(in_before timestamptz, in_most integer) returns jsonb
language sql stable security invoker set search_path = public, pg_temp
as $$ select '{"sources": {}}'::jsonb $$;
revoke all on function public.log_page(timestamptz, integer) from public, anon, authenticated, service_role;
