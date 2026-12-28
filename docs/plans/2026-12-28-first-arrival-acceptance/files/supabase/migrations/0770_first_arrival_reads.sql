-- Acceptance stub (docs/plans/2026-12-28-first-arrival-plan.md, Task 1): the new view's columns, with no rows, granted to nobody.
-- The build replaces this file.
create view public.thread_last as select board, id, title, last_at, last_character from public.thread_list where false;
revoke all on public.thread_last from public, anon, authenticated, service_role;
