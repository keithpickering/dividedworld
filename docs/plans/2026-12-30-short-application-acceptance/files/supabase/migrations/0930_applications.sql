-- A stub for the acceptance tests of docs/plans/2026-12-30-short-application-plan.md, Task 3: the build replaces it.
create table applications (
  address text primary key,
  name text not null,
  class text not null,
  pronouns jsonb,
  invite_hash text,
  conduct integer,
  account uuid references accounts on delete cascade,
  expires_at timestamptz not null
);
create index applications_expires_at on applications (expires_at);
alter table applications enable row level security;
revoke all on applications from public, anon, authenticated, service_role;

create function save_application(payload jsonb) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'not built';
end $$;

create function name_open(name text) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'not built';
end $$;

create function my_application() returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'not built';
end $$;

revoke execute on function save_application(jsonb), name_open(text), my_application() from public, anon, authenticated, service_role;
grant execute on function save_application(jsonb), name_open(text) to service_role;
