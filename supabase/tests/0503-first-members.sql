-- The staff loop, Task 5: the builder's own cases for `system.firstMembers` (the plan's acceptance file is 0503-first-members.acceptance.sql).
-- A member seated by the seed has one row (member, seed); a firstMembers key that is also in firstStaff is hired once, as a Mod, and no member row is written beside it;
-- a refusal names firstMembers and the key.

create function pg_temp.office(k text) returns text language sql as $$ select office from staff_office_now where staff = k $$;
create function pg_temp.rows(k text) returns text language sql security definer as $$
  select coalesce(string_agg(office || ':' || cause, ',' order by id), '') from staff_offices where staff = k $$;
create function pg_temp.payload(first_members jsonb) returns jsonb language sql as $$
  select jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24, 'rosterRecentExcluded', 2, 'inheritanceGraceDays', 3,
      'seasonLength', jsonb_build_object('unit', 'day', 'count', 1),
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('Landed: {move}.'), 'bossFarewell', jsonb_build_array('Farewell from {boss}.'), 'bossArrival', jsonb_build_array('Hello from {boss}.'))),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'mb-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'mb-boss', 'name', 'Mb Boss', 'title', 'Boss', 'signature', 'a'),
        jsonb_build_object('key', 'mb-mod', 'name', 'Mb Mod', 'title', 'Mod', 'signature', 'b'),
        jsonb_build_object('key', 'mb-one', 'name', 'Mb One', 'title', 'Member', 'signature', 'c'),
        jsonb_build_object('key', 'mb-two', 'name', 'Mb Two', 'title', 'Member', 'signature', 'd')),
      'firstStaff', jsonb_build_array('mb-mod'),
      'moves', jsonb_build_array(jsonb_build_object('key', 'nameSuccessor', 'structural', true)),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard'))) || coalesce(first_members, '{}'::jsonb)) $$;

do $$
declare said text;
begin
  perform seed_instance(pg_temp.payload(jsonb_build_object('firstMembers', jsonb_build_array('mb-one', 'mb-two'))));
  if pg_temp.rows('mb-one') is distinct from 'member:seed' or pg_temp.rows('mb-two') is distinct from 'member:seed' then
    raise exception 'both members should have one member:seed row: % / %', pg_temp.rows('mb-one'), pg_temp.rows('mb-two');
  end if;
  if (select count(*) from characters where staff in ('mb-one', 'mb-two') and debuted_at is not null) is distinct from 2 then raise exception 'members did not debut'; end if;
  -- Naming the Mod in firstMembers too: it was hired as a Mod and stays one, with one row.
  perform seed_instance(pg_temp.payload(jsonb_build_object('firstMembers', jsonb_build_array('mb-mod'))));
  if pg_temp.rows('mb-mod') is distinct from 'mod:seed' then raise exception 'the Mod was seated again: %', pg_temp.rows('mb-mod'); end if;
  -- A refusal names the list and the key, and writes nothing.
  begin
    perform seed_instance(pg_temp.payload(jsonb_build_object('firstMembers', jsonb_build_array('mb-nobody'))));
    raise exception 'not refused';
  exception when sqlstate '22023' then
    said := sqlerrm;
  end;
  if said !~ 'firstMembers names mb-nobody, which no persona in the seed''s roster is' then raise exception 'wrong words: %', said; end if;
end $$;
