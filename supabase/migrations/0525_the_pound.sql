-- Stub for the acceptance tests of The Pound, Task 7: the build writes the real migration here.
create function give_up(of_character uuid) returns jsonb language sql as $$ select null::jsonb $$;
create function reclaim(of_character uuid) returns jsonb language sql as $$ select null::jsonb $$;
revoke all on function give_up(uuid), reclaim(uuid) from public, anon, authenticated;
grant execute on function give_up(uuid), reclaim(uuid) to service_role;
