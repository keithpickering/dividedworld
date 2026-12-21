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

-- Case: the current Boss is never a row (0445: "the Boss's own office is the season's and is never a row"). This block runs first on purpose: each file starts on a clone
-- whose only season (the fixtures' season 1) has no Boss yet, so the first seed_instance here is a true fresh seed, and a later one is a reseed.
-- Each of the seating's two guards is pinned alone: (A) `k is distinct from firstBoss` is the only one that keeps a fresh seed's firstBoss out, since the season has no Boss
-- until the seed sets it after the seating; (B) `not exists (open season with boss = k)` is the only one that keeps the sitting Boss out when the payload names another firstBoss.
do $$
begin
  if exists (select 1 from seasons where ends_at is null and boss is not null) then raise exception 'the clone does not start with a Boss-less season'; end if;
  -- Fresh seed (guard A alone): firstMembers names the payload's own firstBoss, and no season has a Boss yet.
  perform seed_instance(pg_temp.payload(jsonb_build_object('firstMembers', jsonb_build_array('mb-boss'))));
  if pg_temp.rows('mb-boss') is distinct from '' then raise exception 'a fresh seed seated its firstBoss as a member: %', pg_temp.rows('mb-boss'); end if;
  if pg_temp.office('mb-boss') is distinct from 'boss' then raise exception 'the fresh seed''s Boss is not boss now: %', pg_temp.office('mb-boss'); end if;
  -- Reseed naming the same Boss again: still no row.
  perform seed_instance(pg_temp.payload(jsonb_build_object('firstMembers', jsonb_build_array('mb-boss'))));
  if pg_temp.rows('mb-boss') is distinct from '' or pg_temp.office('mb-boss') is distinct from 'boss' then raise exception 'a reseed moved the Boss: % / %', pg_temp.rows('mb-boss'), pg_temp.office('mb-boss'); end if;
  -- Reseed whose firstBoss is another persona (guard B alone): mb-boss still sits, the payload's firstBoss is not it, and firstMembers names it.
  perform seed_instance(pg_temp.payload(jsonb_build_object('firstBoss', 'mb-two', 'firstMembers', jsonb_build_array('mb-boss'))));
  if (select boss from seasons where ends_at is null) is distinct from 'mb-boss' then raise exception 'the reseed moved the sitting Boss: %', (select boss from seasons where ends_at is null); end if;
  if pg_temp.rows('mb-boss') is distinct from '' then raise exception 'the sitting Boss was seated as a member: %', pg_temp.rows('mb-boss'); end if;
  if pg_temp.office('mb-boss') is distinct from 'boss' then raise exception 'the sitting Boss is not boss now: %', pg_temp.office('mb-boss'); end if;
end $$;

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

-- Case: a second run of the same payload writes no second row; a persona benched before and then named stays benched with no new row.
do $$
declare p jsonb := pg_temp.payload(jsonb_build_object('firstMembers', jsonb_build_array('mb-one', 'mb-two'))); r1 text; r2 text;
begin
  perform seed_instance(p);
  r1 := pg_temp.rows('mb-one') || '|' || pg_temp.rows('mb-two');
  perform seed_instance(p);
  r2 := pg_temp.rows('mb-one') || '|' || pg_temp.rows('mb-two');
  if r1 is distinct from r2 then raise exception 'a second run wrote rows: % -> %', r1, r2; end if;
  -- mb-two is benched by a handover (not by the seed: a persona the seed itself benched comes back when the roster lists it, which is the roster block's rule, not firstMembers'), then named again: it stays benched.
  insert into staff_offices (staff, office, cause) values ('mb-two', 'benched', 'handover');
  r1 := pg_temp.rows('mb-two');
  perform seed_instance(p);
  if pg_temp.rows('mb-two') is distinct from r1 or pg_temp.office('mb-two') is distinct from 'benched' then
    raise exception 'a benched persona was moved: % / %', pg_temp.rows('mb-two'), pg_temp.office('mb-two');
  end if;
end $$;
