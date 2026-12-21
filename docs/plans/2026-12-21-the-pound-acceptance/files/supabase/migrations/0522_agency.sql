-- Stub for the acceptance tests of The Pound, Task 11: the build writes the real migration here.
create function adoption_judge() returns text language sql stable as $$ select null::text $$;
create function adoption_character(of_character uuid) returns jsonb language sql stable as $$ select null::jsonb $$;
create function adoption_calls_today() returns integer language sql stable as $$ select 0 $$;
revoke all on function adoption_judge(), adoption_character(uuid), adoption_calls_today() from public, anon, authenticated;
grant execute on function adoption_judge(), adoption_character(uuid), adoption_calls_today() to service_role;
create function adoption_names(of_file uuid) returns jsonb language sql stable as $$ select null::jsonb $$;
revoke all on function adoption_names(uuid) from public, anon, authenticated;
grant execute on function adoption_names(uuid) to service_role;
