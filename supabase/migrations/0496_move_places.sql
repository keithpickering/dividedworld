-- STUB (docs/plans/2026-12-18-move-places-acceptance, Task 1): the columns with their checks and move_place_refusal with its name, its signature and an inert body, so that the acceptance
-- test fails on what it asserts and not on a missing column or function. apply_meeting, boss_move_queue, apply_mod_move and system_tick are not redefined here. The build replaces this file whole.

alter table queued_moves add column place uuid references threads (id);
alter table queued_moves add column place_dropped text check (place_dropped is null or char_length(place_dropped) between 1 and 300);
alter table queued_moves add constraint queued_moves_place_once check (place is null or place_dropped is null);

create function move_place_refusal(in_thread uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$ select null::text $$;
revoke execute on function move_place_refusal(uuid) from public, anon, authenticated;
grant execute on function move_place_refusal(uuid) to service_role;
