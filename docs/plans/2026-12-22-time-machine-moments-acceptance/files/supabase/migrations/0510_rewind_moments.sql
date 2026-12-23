-- STUB (acceptance pack, the time machine moments plan, Task 1): the new tables and rewind_points exist, keep nothing and offer nothing, so the acceptance test fails on the
-- behavior and not on a missing relation or function. The build replaces this file with the real migration.
create table edit_states (edit uuid not null references acts (id), layer uuid not null references acts (id), state jsonb not null, saved_at timestamptz not null, primary key (edit, layer));
create table rewind_layers (play uuid not null references acts (id), layer uuid not null references acts (id), state jsonb, saved_at timestamptz, primary key (play, layer));
create table rewind_pictures (play uuid primary key references acts (id), taken_at timestamptz);

create function rewind_points(post uuid) returns table (act uuid, at timestamptz, kind text, card text)
language sql stable security definer set search_path = public, pg_temp as $$
  select null::uuid, null::timestamptz, null::text, null::text where false
$$;
revoke execute on function rewind_points(uuid) from public, anon;
grant execute on function rewind_points(uuid) to authenticated, service_role;
