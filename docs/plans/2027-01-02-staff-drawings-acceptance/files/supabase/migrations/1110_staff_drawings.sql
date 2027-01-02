-- A stub for the acceptance tests of docs/plans/2027-01-02-staff-drawings-plan.md, Task 4: the build writes this migration.
-- The table, and every function with its signature, doing nothing.
create table staff_drawings (
  id uuid primary key default gen_random_uuid(),
  staff text,
  at timestamptz,
  file text,
  shows text,
  source text,
  skipped integer,
  sprites jsonb,
  post uuid,
  why text
);
create function claim_drawing(staff_key text) returns uuid
language sql security definer set search_path = public, pg_temp as $$ select null::uuid $$;
create function keep_drawing(drawing uuid, file text, shows text, source text, skipped integer, sprites jsonb) returns void
language sql security definer set search_path = public, pg_temp as $$ $$;
create function post_drawing(drawing uuid, post uuid) returns void
language sql security definer set search_path = public, pg_temp as $$ $$;
create function fail_drawing(drawing uuid, why text) returns void
language sql security definer set search_path = public, pg_temp as $$ $$;
create function drawing_room(staff_key text) returns jsonb
language sql security definer set search_path = public, pg_temp as $$ select null::jsonb $$;
