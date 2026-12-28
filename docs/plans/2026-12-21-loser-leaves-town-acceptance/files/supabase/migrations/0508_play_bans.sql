-- STUB (loser-leaves-town acceptance pack, Task 3). The build replaces this file whole.
-- A ban that names a play: play_ban with its signature and grants, writing nothing.
-- No existing function or view is redefined here.
create function play_ban(who uuid, play uuid, days integer, caster_amount integer, target_amount integer) returns jsonb
language sql security definer set search_path = public, pg_temp as $$ select null::jsonb $$;
revoke execute on function play_ban(uuid, uuid, integer, integer, integer) from public, anon, authenticated, service_role;
