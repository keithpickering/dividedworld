-- STUB (loser-leaves-town acceptance pack, Task 6). The build replaces this file whole.
-- The cast: duel_sides and the two reads, with their grants; inert, with no insert-only guard.
-- No existing function or view is redefined here.
create table duel_sides (play uuid not null, "character" uuid not null, opens timestamptz not null, closes timestamptz not null, primary key (play, "character"));
alter table duel_sides enable row level security;
revoke all on duel_sides from public, anon, authenticated, service_role;
create function duel_of(who uuid) returns uuid language sql stable security definer set search_path = public, pg_temp as $$ select null::uuid $$;
create function duel_rest_until(who uuid) returns timestamptz language sql stable security definer set search_path = public, pg_temp as $$ select null::timestamptz $$;
revoke execute on function duel_of(uuid), duel_rest_until(uuid) from public, anon, authenticated, service_role;
