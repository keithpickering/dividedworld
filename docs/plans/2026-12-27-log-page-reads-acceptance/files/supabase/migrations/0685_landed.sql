-- Acceptance stub (docs/plans/2026-12-27-log-page-reads-plan.md, Task 1): the kept list's shape, with nothing that fills it, and a drift check that answers no row.
-- The build replaces this file.
create table public.landed (
  what text not null,
  ref text not null,
  "character" uuid not null,
  at timestamptz not null,
  held_at timestamptz not null,
  by uuid,
  by_at timestamptz
);
alter table public.landed enable row level security;
revoke all on table public.landed from public, anon, authenticated, service_role;

create function public.landed_drift() returns table (what text, ref text, why text)
language sql stable set search_path = public, pg_temp
as $$ select null::text, null::text, null::text where false $$;
revoke all on function public.landed_drift() from public, anon, authenticated, service_role;
