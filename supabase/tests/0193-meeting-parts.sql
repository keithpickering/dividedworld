-- A meeting part that fails leaves its fields as they were (supabase/migrations/0193_meeting_parts.sql;
-- docs/plans/2026-11-11-provider-schemas-design.md, section 4; the plan's Task 5).
--
-- Since the staff recap (migration 0474; design, section 8) the meeting writes no memory and no profile, whatever its payload carries: a payload with both, with either, with neither
-- and with a value that is not an object each applies, lands its move and its bank, and writes no staff_memory row and no staff_profiles row.
--
-- 1. Both carried: the move and the bank land; no memory and no profile row. (Poison: the 0448 body; red on "a meeting with both parts wrote a memory".)
-- 2. No memory carried, 3. no profile carried, 4. neither, each a JSON string: the same, nothing written.

create function pg_temp.memory(hobby text) returns jsonb language sql as $$
  select jsonb_build_object('hobby', jsonb_build_object('name', hobby, 'since', 'today', 'from', 'a friend'), 'opinions', '[]'::jsonb, 'grudges', '[]'::jsonb,
    'wheelhouse', '[]'::jsonb, 'realWorld', '[]'::jsonb, 'marks', '[]'::jsonb)
$$;
create function pg_temp.profile(mood text) returns jsonb language sql as $$
  select jsonb_build_object('interests', jsonb_build_array('pie'), 'favorites', '[]'::jsonb, 'mood', mood, 'signature', 'It is decided.')
$$;
create function pg_temp.rename(board uuid, name text) returns jsonb language sql as $$
  select jsonb_build_object('kind', 'renameBoard',
    'params', jsonb_build_object('board', board, 'name', name, 'premise', 'About ' || name, 'description', 'Welcome to ' || name),
    'demand', jsonb_build_object('kind', 'postsOnBoard', 'params', jsonb_build_object('board', board, 'count', 5)),
    'go_live_at', now() + interval '48 hours', 'expires_in_hours', 48, 'why', 'Because.')
$$;
-- The payload of one meeting: the Boss's answer always, and the memory and the profile only when given.
create function pg_temp.payload(general uuid, name text, memory jsonb, profile jsonb) returns jsonb language sql as $$
  select jsonb_build_object('boss', 'mp-boss', 'weekly_moves', 0, 'bank_cap', 10, 'moves', jsonb_build_array(pg_temp.rename(general, name)), 'record', '{}'::jsonb)
    || case when memory is null then '{}'::jsonb else jsonb_build_object('memory', memory) end
    || case when profile is null then '{}'::jsonb else jsonb_build_object('profile', profile) end
$$;

do $$
declare
  general uuid;
  m1 bigint; m2 bigint; m3 bigint; m4 bigint;
  bank numeric;
  r jsonb;
begin
  select id into general from boards where slug = 'general';
  insert into characters (name, staff, staff_kind, debuted_at) values ('Mp Boss', 'mp-boss', 'persona', now());
  insert into move_kinds (key, structural) values ('renameBoard', true) on conflict (key) do nothing;
  insert into demand_kinds (key) values ('postsOnBoard') on conflict (key) do nothing;
  insert into settings (key, value) values ('structuralHoldHours', '24') on conflict (key) do update set value = excluded.value;
  update seasons set boss = 'mp-boss' where ends_at is null;
  insert into move_bank (staff, balance, as_of) values ('mp-boss', 8, now());

  -- Both parts: both are written, as before; one move is queued and one move's cost leaves the bank.
  m1 := (begin_meeting('2031-03-01T09:00:00Z') ->> 'meeting')::bigint;
  r := apply_meeting(m1, pg_temp.payload(general, 'First Name', pg_temp.memory('wrestling'), pg_temp.profile('smug')));
  if r ->> 'status' is distinct from 'applied' or (r ->> 'queued')::integer is distinct from 1 then raise exception 'both parts: %', r; end if;
  if exists (select 1 from staff_memory where meeting = m1) then raise exception 'a meeting with both parts wrote a memory'; end if;
  if exists (select 1 from staff_profiles where meeting = m1) then raise exception 'a meeting with both parts wrote a profile'; end if;
  if (select count(*) from queued_moves where meeting = m1) is distinct from 1::bigint then raise exception 'both parts: the move was not queued'; end if;
  if (select balance from move_bank where staff = 'mp-boss') is distinct from 7::numeric then raise exception 'both parts: the bank was not debited'; end if;

  -- No memory: the Boss's latest memory is the last row it was, and no row is written for this meeting; the profile is written; the move and the bank land.
  m2 := (begin_meeting('2031-03-02T09:00:00Z') ->> 'meeting')::bigint;
  r := apply_meeting(m2, pg_temp.payload(general, 'Second Name', null, pg_temp.profile('cheerful')));
  if r ->> 'status' is distinct from 'applied' or (r ->> 'queued')::integer is distinct from 1 then raise exception 'no memory: %', r; end if;
  if exists (select 1 from staff_memory where meeting = m2) then raise exception 'a meeting without a memory wrote one'; end if;
  if staff_memory_latest('mp-boss') is not null then raise exception 'a meeting without a memory wrote a latest one'; end if;
  if exists (select 1 from staff_profiles where meeting = m2) then raise exception 'no memory: a profile was written'; end if;
  if (select count(*) from queued_moves where meeting = m2) is distinct from 1::bigint then raise exception 'no memory: the move was not queued'; end if;
  if (select balance from move_bank where staff = 'mp-boss') is distinct from 6::numeric then raise exception 'no memory: the bank was not debited'; end if;
  if (select outcome from meetings where id = m2) is distinct from 'ok' then raise exception 'no memory: the meeting did not close ok'; end if;

  -- No profile: the newest profile row is the last one it was, and none is written for this meeting; the memory is written; the move and the bank land.
  m3 := (begin_meeting('2031-03-03T09:00:00Z') ->> 'meeting')::bigint;
  r := apply_meeting(m3, pg_temp.payload(general, 'Third Name', pg_temp.memory('chess'), null));
  if r ->> 'status' is distinct from 'applied' or (r ->> 'queued')::integer is distinct from 1 then raise exception 'no profile: %', r; end if;
  if exists (select 1 from staff_profiles where meeting = m3) then raise exception 'a meeting without a profile wrote one'; end if;
  if exists (select 1 from staff_memory where meeting = m3) then raise exception 'no profile: a memory was written'; end if;
  if (select count(*) from queued_moves where meeting = m3) is distinct from 1::bigint then raise exception 'no profile: the move was not queued'; end if;
  if (select balance from move_bank where staff = 'mp-boss') is distinct from 5::numeric then raise exception 'no profile: the bank was not debited'; end if;

  -- Neither (a part that is not an object, a JSON string for both, counts as missing too): nothing of either is written, the rest lands.
  m4 := (begin_meeting('2031-03-04T09:00:00Z') ->> 'meeting')::bigint;
  r := apply_meeting(m4, pg_temp.payload(general, 'Fourth Name', null, null) || jsonb_build_object('memory', 'nope', 'profile', 'nope'));
  if r ->> 'status' is distinct from 'applied' or (r ->> 'queued')::integer is distinct from 1 then raise exception 'neither: %', r; end if;
  if exists (select 1 from staff_memory where meeting = m4) or exists (select 1 from staff_profiles where meeting = m4) then raise exception 'a meeting with neither part wrote a row'; end if;
  if staff_memory_latest('mp-boss') is not null then raise exception 'neither: a memory was written'; end if;
  if (select balance from move_bank where staff = 'mp-boss') is distinct from 4::numeric then raise exception 'neither: the bank was not debited'; end if;
end $$;
