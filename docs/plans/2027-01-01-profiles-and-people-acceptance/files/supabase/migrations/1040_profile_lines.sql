-- Stub for the acceptance tests of Task 5 (docs/plans/2027-01-01-profiles-and-people-plan.md): the names the tests call, with
-- nothing built. The build replaces this file whole.

create table character_profile_fields (
  character uuid not null references characters (id),
  key text not null,
  words text not null check (char_length(words) between 1 and 500),
  primary key (character, key)
);
alter table character_profile_fields enable row level security;
revoke all on character_profile_fields from public, anon, authenticated;

create function set_profile(through uuid, title text, signature text, pip_style text, pronouns jsonb, fields jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'not built';
end $$;
revoke execute on function set_profile(uuid, text, text, text, jsonb, jsonb) from public, anon, authenticated;

create function characters_say(ids jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  raise exception 'not built';
end $$;
revoke execute on function characters_say(jsonb) from public, anon, authenticated;
