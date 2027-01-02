-- Stub for the acceptance tests of Task 2 of docs/plans/2027-01-01-profiles-and-people-plan.md. The build replaces this file.
create function member_count() returns integer language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return null;
end $$;
create function members_page(in_sort text default 'name', in_page integer default 1) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  raise exception 'not built';
end $$;
revoke execute on function member_count(), members_page(text, integer) from public, anon, authenticated, service_role;
