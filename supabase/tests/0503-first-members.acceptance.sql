-- The staff loop, Task 5 (docs/plans/2026-12-21-staff-loop-plan.md): the seed seats `system.firstMembers` as members.
-- A persona the payload names there with no office row gets one (office member, cause seed) and debuts; a persona with any row is left as it is, so a reseed never moves anyone and a second run writes no row;
-- a key no roster persona has is refused with firstStaff's words, naming firstMembers. A payload without the list, and a persona named in neither list, are as they were.
--
-- Not decided by the Spec, so not asserted: what a payload that names the same persona in firstMembers and firstStaff does (the instance check refuses that; the seed function is not asked here);
-- the SQLSTATE of the refusal beyond that it is firstStaff's (22023).

create function pg_temp.office(k text) returns text language sql as $$ select office from staff_office_now where staff = k $$;
create function pg_temp.debuted(k text) returns boolean language sql security definer as $$ select debuted_at is not null from characters where staff = k $$;
create function pg_temp.rows(k text) returns text language sql security definer as $$
  select coalesce(string_agg(office || ':' || cause, ',' order by id), '') from staff_offices where staff = k $$;
create function pg_temp.refused(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.payload(first_members jsonb) returns jsonb language sql as $$
  select jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24, 'rosterRecentExcluded', 2, 'inheritanceGraceDays', 3,
      'seasonLength', jsonb_build_object('unit', 'day', 'count', 1),
      'systemLines', jsonb_build_object(
        'moveLanded', jsonb_build_array('Landed: {move}.'),
        'bossFarewell', jsonb_build_array('Farewell from {boss}.'),
        'bossArrival', jsonb_build_array('Hello from {boss}.'))),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'fm-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'fm-boss', 'name', 'Fm Boss', 'title', 'Boss', 'signature', 'a'),
        jsonb_build_object('key', 'fm-mod', 'name', 'Fm Mod', 'title', 'Mod', 'signature', 'b'),
        jsonb_build_object('key', 'fm-new', 'name', 'Fm New', 'title', 'Member', 'signature', 'c'),
        jsonb_build_object('key', 'fm-benched', 'name', 'Fm Benched', 'title', 'Member', 'signature', 'd'),
        jsonb_build_object('key', 'fm-waits', 'name', 'Fm Waits', 'title', 'Waiting', 'signature', 'e')),
      'firstStaff', jsonb_build_array('fm-mod', 'fm-benched'),
      'moves', jsonb_build_array(jsonb_build_object('key', 'nameSuccessor', 'structural', true)),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard'))) || coalesce(first_members, '{}'::jsonb)) $$;

-- ---- A first seed with no firstMembers is as it was: the first Boss and the first staff debut, the rest wait ----
do $$
begin
  perform seed_instance(pg_temp.payload(null));
  insert into admins (account) values (tests.account('fm-admin'));
  update seasons set starts_at = now() - interval '60 days' where ends_at is null;
  if pg_temp.office('fm-mod') is distinct from 'mod' or pg_temp.office('fm-benched') is distinct from 'mod' then raise exception 'firstStaff did not seat as before'; end if;
  if pg_temp.office('fm-new') is distinct from 'waiting' or pg_temp.office('fm-waits') is distinct from 'waiting' then
    raise exception 'a persona named in neither list did not wait: % and %', pg_temp.office('fm-new'), pg_temp.office('fm-waits');
  end if;
  if pg_temp.debuted('fm-new') or pg_temp.debuted('fm-waits') then raise exception 'a waiting persona debuted'; end if;
  if pg_temp.rows('fm-new') <> '' then raise exception 'a waiting persona has rows: %', pg_temp.rows('fm-new'); end if;
end $$;

-- ---- A reseed naming a persona with no row seats it as a member, once; every persona with a row stays as it is ----
do $$
declare
  admin uuid := (select id from auth.users where email = 'fm-admin@test.invalid');
  members jsonb := jsonb_build_object('firstMembers', jsonb_build_array('fm-new', 'fm-benched', 'fm-mod'));
  total bigint;
begin
  -- An admin benches fm-benched, so that its last row is a bench and it has two.
  perform tests.become(admin);
  perform set_office('fm-benched', 'benched');
  perform tests.unbecome();
  if pg_temp.office('fm-benched') is distinct from 'benched' then raise exception 'the bench did not take: %', pg_temp.office('fm-benched'); end if;

  perform seed_instance(pg_temp.payload(members));
  if pg_temp.office('fm-new') is distinct from 'member' then raise exception 'fm-new was not seated as a member: %', pg_temp.office('fm-new'); end if;
  if pg_temp.rows('fm-new') is distinct from 'member:seed' then raise exception 'fm-new has rows %, not one member row of cause seed', pg_temp.rows('fm-new'); end if;
  if not pg_temp.debuted('fm-new') then raise exception 'fm-new was seated and did not debut'; end if;
  if not exists (select 1 from characters_public where staff = 'fm-new' and office = 'member') then raise exception 'fm-new is not in characters_public as a member'; end if;
  if (select count(*) from staff_office_now where staff = 'fm-new' and office in ('boss', 'mod', 'member')) is distinct from 1 then raise exception 'the pool does not count fm-new among the posting offices'; end if;

  if pg_temp.office('fm-benched') is distinct from 'benched' then raise exception 'a reseed moved a benched persona: %', pg_temp.office('fm-benched'); end if;
  if pg_temp.rows('fm-benched') !~ '^mod:seed,benched:[a-z]+$' then raise exception 'a reseed wrote a row for a benched persona: %', pg_temp.rows('fm-benched'); end if;
  if pg_temp.rows('fm-benched') ~ 'member' then raise exception 'a reseed seated a benched persona as a member: %', pg_temp.rows('fm-benched'); end if;
  if pg_temp.office('fm-mod') is distinct from 'mod' or pg_temp.rows('fm-mod') is distinct from 'mod:seed' then raise exception 'a reseed moved a Mod: % %', pg_temp.office('fm-mod'), pg_temp.rows('fm-mod'); end if;
  if pg_temp.office('fm-waits') is distinct from 'waiting' or pg_temp.debuted('fm-waits') then raise exception 'a persona named in neither list stopped waiting'; end if;

  -- The same payload again writes no second row.
  total := (select count(*) from staff_offices);
  perform seed_instance(pg_temp.payload(members));
  if (select count(*) from staff_offices) is distinct from total then raise exception 'a second run wrote % rows', (select count(*) from staff_offices) - total; end if;
  if pg_temp.rows('fm-new') is distinct from 'member:seed' then raise exception 'a second run changed fm-new: %', pg_temp.rows('fm-new'); end if;

  -- A persona seated as a member and then moved by an admin is not seated again by the next seed.
  perform tests.become(admin);
  perform set_office('fm-new', 'benched');
  perform tests.unbecome();
  total := (select count(*) from staff_offices);
  perform seed_instance(pg_temp.payload(members));
  if (select count(*) from staff_offices) is distinct from total or pg_temp.office('fm-new') is distinct from 'benched' then
    raise exception 'a reseed moved a persona an admin benched: % (%)', pg_temp.office('fm-new'), pg_temp.rows('fm-new');
  end if;
end $$;

-- ---- A key no persona in the roster has is refused, with firstStaff's words, naming firstMembers ----
do $$
declare
  said text;
  want text;
begin
  said := pg_temp.refused($q$select seed_instance(pg_temp.payload(jsonb_build_object('firstMembers', jsonb_build_array('fm-nobody'))))$q$);
  if said is null then raise exception 'a firstMembers key no persona has was not refused'; end if;
  if said !~ 'firstMembers' then raise exception 'the refusal does not name firstMembers: %', said; end if;
  if said !~ 'fm-nobody' then raise exception 'the refusal does not name the key: %', said; end if;
  if said !~ 'which no persona in the seed''s roster is' then raise exception 'the refusal is not in firstStaff''s words: %', said; end if;
  if said !~ '^22023 ' then raise exception 'the refusal is not firstStaff''s kind: %', said; end if;
  -- And firstStaff's own refusal is as it was.
  said := pg_temp.refused($q$select seed_instance(jsonb_set(pg_temp.payload(null), '{system,firstStaff}', '["fm-ghost"]'))$q$);
  if said is null or said !~ 'firstStaff names fm-ghost, which no persona in the seed''s roster is' then raise exception 'firstStaff''s refusal changed: %', said; end if;
end $$;

-- ---- A reseed adds a still-waiting persona to firstMembers: it is seated and debuts ----
do $$
begin
  perform seed_instance(pg_temp.payload(jsonb_build_object('firstMembers', jsonb_build_array('fm-waits'))));
  if pg_temp.office('fm-waits') is distinct from 'member' or not pg_temp.debuted('fm-waits') then raise exception 'a later reseed did not seat the persona it named: % %', pg_temp.office('fm-waits'), pg_temp.debuted('fm-waits'); end if;
  if pg_temp.rows('fm-waits') is distinct from 'member:seed' then raise exception 'fm-waits rows: %', pg_temp.rows('fm-waits'); end if;
end $$;
