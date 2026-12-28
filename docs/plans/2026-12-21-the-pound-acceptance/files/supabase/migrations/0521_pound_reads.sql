-- Stub for the acceptance tests of The Pound, Task 9: the build writes the real migration here.
create function pound_page(before_at timestamptz default null, before_id uuid default null) returns jsonb language sql stable as $$ select null::jsonb $$;
create view placements_public as select null::uuid as character, null::timestamptz as at, null::uuid as act where false;
create view my_letters as select null::uuid as letter, null::uuid as character, null::text as name, null::text as class, null::text as body, null::integer as price,
  null::timestamptz as at, null::timestamptz as closes_at, null::timestamptz as ruled_at, null::text as outcome, null::boolean as refunded where false;
create view my_pound as select null::uuid as act, null::text as kind, null::uuid as character, null::text as name, null::timestamptz as at, null::text as why where false;
revoke all on function pound_page(timestamptz, uuid) from public, anon, authenticated;
grant execute on function pound_page(timestamptz, uuid) to service_role;
revoke all on placements_public, my_letters, my_pound from anon, authenticated;
