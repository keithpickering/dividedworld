-- Buddies online (docs/plans/2027-01-01-profiles-and-people-plan.md, Task 8). The acceptance pack's stub: the function, not built. The build
-- replaces the whole file.

create function buddies_online(through uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  raise exception 'not built';
end $$;

revoke all on function buddies_online(uuid) from public, anon, authenticated, service_role;
