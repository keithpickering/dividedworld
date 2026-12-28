-- The return of an apology nobody ruled on (supabase/migrations/0580_apology_return.sql), beside the acceptance file, whose scene helpers these are:
--   a. earlier steps that run out of the tick's budget do not keep step 10 from running;
--      its time is the later of the tick's budget and two seconds of its own, and a pass that time cuts short says so;
--   b. a return that raises costs its turn and not a place in the pass;
--   c. a pass returns at most demandChecksPerTick, oldest first;
--   d. the tick's read, and pending_apologies', use the partial index apologies_one_pending and never walk settled apologies;
--   e. the answer holds what it held, and apologiesReturned;
--   f. a bar with no end of its own is still in force, so its player is told; a second ruling answers the ruling that stands.
-- The locks are in 0580-apology-return-locks.sql.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.as_(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when who is null then '' else jsonb_build_object('sub', who, 'role', 'authenticated')::text end, true) $$;
create function pg_temp.board() returns uuid language sql as $$ select id from boards where slug = 'ar-board' $$;
create function pg_temp.player(label text) returns uuid language plpgsql as $$
declare who uuid := tests.account('ar-' || label);
begin
  insert into wallets (account, balance) values (who, 600) on conflict (account) do update set balance = 600;
  return who;
end $$;
-- A landed group move that bars `who`, its demand an apology.
create function pg_temp.bar(who uuid) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  made := tests.act((select id from characters c where c.staff = 'ar-boss'), 'move', (select (s.value #>> '{}')::uuid from settings s where s.key = 'systemAnnouncements'),
    jsonb_build_object('kind', 'conferGroup', 'body', 'Moved.', 'office', 'boss', 'params', jsonb_build_object('character', who::text, 'group', 'trialMembers', 'board', pg_temp.board()::text),
      'demand', jsonb_build_object('kind', 'apologyAccepted', 'params', '{}'::jsonb), 'expires_at', now() + interval '30 days'));
  perform set_config('kayfabb.staff_writer', '', true);
  return made;
end $$;
create function pg_temp.apologize(who uuid, mask uuid, move uuid) returns bigint language plpgsql as $$
declare made jsonb;
begin
  perform pg_temp.as_(who);
  made := apologize(move, mask, 'Sorry', 'So sorry.');
  perform pg_temp.as_(null);
  return (select x.id from apologies x where x.apology_act = (made -> 'act' ->> 'id')::uuid);
end $$;
-- A player of their own with a barred character and a pending apology.
create type pg_temp.scene as (owner uuid, mask uuid, move uuid, apology bigint, act uuid);
create function pg_temp.scene(label text) returns pg_temp.scene language plpgsql as $$
declare s pg_temp.scene;
begin
  s.owner := pg_temp.player(label);
  s.mask := tests.character(s.owner, 'Ar ' || label, 'alpha', now() - interval '30 days');
  s.move := pg_temp.bar(s.mask);
  s.apology := pg_temp.apologize(s.owner, s.mask, s.move);
  s.act := (select apology_act from apologies where id = s.apology);
  return s;
end $$;
create function pg_temp.age(apology bigint, old interval) returns void language sql as $$
  update apologies set created_at = now() - old where id = apology $$;
create function pg_temp.state(apology bigint) returns text language sql as $$ select state from apologies where id = apology $$;
create function pg_temp.setting(k text, v jsonb) returns void language sql as $$
  insert into settings (key, value) values (k, v) on conflict (key) do update set value = excluded.value $$;
create function pg_temp.cap(n integer) returns void language sql as $$ select pg_temp.setting('demandChecksPerTick', to_jsonb(n)) $$;
create function pg_temp.budget(secs text) returns void language sql as $$ select set_config('kayfabb.tick_budget_seconds', secs, true) $$;

do $$
begin
  perform seed_instance(jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24, 'moveExpiryMostDays', 90,
      'apology', jsonb_build_object('apologyEveryHours', 24, 'apologyJudgeBatch', 100, 'apologyRulingMaxWords', 80),
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.'), 'moveMet', jsonb_build_array('Met, {move}.')),
      'systemMoveWords', jsonb_build_object('conferGroup', 'moving a member into "{groupName}"')),
    'groups', jsonb_build_array(jsonb_build_object('key', 'members', 'name', 'Members', 'color', '#7a7a7a', 'source', 'ladder', 'rung', 0, 'condition', 'default'),
      jsonb_build_object('key', 'trialMembers', 'name', 'Trial Members', 'color', '#d2691e', 'source', 'conferred', 'tone', 'punishment')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'ar-boss',
      'staff', jsonb_build_array(jsonb_build_object('key', 'ar-boss', 'name', 'Ar Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', '[]'::jsonb,
      'moves', jsonb_build_array(jsonb_build_object('key', 'conferGroup', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'), 'derived', jsonb_build_array('groupName'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'apologyAccepted')), 'predicates', '[]'::jsonb)));
  perform pg_temp.setting('pound', '{"letterPrice": 30, "fileHours": 5, "staleHours": 48, "lettersMost": 3, "rulingsPerDay": 20}');
  perform pg_temp.setting('charactersPerPlayer', '30');
  insert into boards (slug, name, description) values ('ar-board', 'Ar Board', 'Talk.');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Ar Agency', 'ar-agency', 'persona', now());
end $$;

-- ---- a. The budget spent by earlier steps ----
do $$
declare s pg_temp.scene; answer jsonb;
begin
  s := pg_temp.scene('budget');
  perform pg_temp.age(s.apology, interval '48 hours');
  perform pg_temp.budget('0');
  answer := system_tick();
  perform pg_temp.budget('');
  -- The scene's move has a demand that is due: step 3 ran out of time before checking it, as a tick whose earlier steps are slow does on every run.
  perform pg_temp.expect(answer -> 'budget' = 'true'::jsonb and answer -> 'checked' = '0'::jsonb, 'the earlier steps did not run out of time: ' || answer::text);
  perform pg_temp.expect(pg_temp.state(s.apology) = 'returned' and answer -> 'apologiesReturned' = '1'::jsonb, 'a tick whose budget was spent did not return the apology: ' || answer::text);
end $$;

-- Its time: the oldest return takes longer than the step's own two seconds. With the budget not spent the one behind it is returned too; with the budget spent it waits for the next tick.
create function pg_temp.slow() returns trigger language plpgsql as $$
begin perform pg_sleep(2.2); return new; end $$;
do $$
declare secs text; old pg_temp.scene; young pg_temp.scene; answer jsonb; roomy boolean;
begin
  foreach secs in array array['60', '1'] loop
    roomy := secs = '60';
    old := pg_temp.scene('slow-old-' || secs);
    young := pg_temp.scene('slow-young-' || secs);
    perform pg_temp.age(old.apology, interval '100 hours');
    perform pg_temp.age(young.apology, interval '49 hours');
    execute format('create trigger slow_one before update on apologies for each row when (old.id = %s) execute function pg_temp.slow()', old.apology);
    perform pg_temp.budget(secs);
    answer := system_tick();
    perform pg_temp.budget('');
    drop trigger slow_one on apologies;
    perform pg_temp.expect(pg_temp.state(old.apology) = 'returned' and pg_temp.state(young.apology) = case when roomy then 'returned' else 'pending' end
      and answer -> 'budget' = to_jsonb(not roomy), 'a budget of ' || secs || ' seconds and a slow return: the one behind it is ' || pg_temp.state(young.apology) || ', ' || answer::text);
    perform system_tick();
    perform pg_temp.expect(pg_temp.state(young.apology) = 'returned', 'the next tick did not return the one the time cut off');
  end loop;
end $$;

-- ---- b. A return that raises, oldest, with a cap of 1 ----
create function pg_temp.refuse() returns trigger language plpgsql as $$
begin raise exception 'this apology will not be returned'; end $$;
do $$
declare bad pg_temp.scene; good pg_temp.scene; answer jsonb;
begin
  perform pg_temp.cap(1);
  bad := pg_temp.scene('raises-bad');
  good := pg_temp.scene('raises-good');
  perform pg_temp.age(bad.apology, interval '100 hours');
  perform pg_temp.age(good.apology, interval '49 hours');
  execute format('create trigger refuse_one before update on apologies for each row when (old.id = %s) execute function pg_temp.refuse()', bad.apology);
  answer := system_tick();
  perform pg_temp.expect(pg_temp.state(good.apology) = 'returned', 'the row behind one that raises was not returned: ' || answer::text);
  perform pg_temp.expect(pg_temp.state(bad.apology) = 'pending' and answer -> 'apologiesReturned' = '1'::jsonb and answer -> 'failed' = '1'::jsonb,
    'the row that raises: ' || pg_temp.state(bad.apology) || ', ' || answer::text);
  drop trigger refuse_one on apologies;
  perform system_tick();
  perform pg_temp.expect(pg_temp.state(bad.apology) = 'returned', 'the row was not returned once it stopped raising');
end $$;

-- ---- c. The cap ----
do $$
declare a pg_temp.scene; b pg_temp.scene; c pg_temp.scene; answer jsonb;
begin
  perform pg_temp.cap(2);
  c := pg_temp.scene('cap-c');
  a := pg_temp.scene('cap-a');
  b := pg_temp.scene('cap-b');
  perform pg_temp.age(a.apology, interval '90 hours');
  perform pg_temp.age(b.apology, interval '80 hours');
  perform pg_temp.age(c.apology, interval '70 hours');
  answer := system_tick();
  perform pg_temp.expect(answer -> 'apologiesReturned' = '2'::jsonb and pg_temp.state(a.apology) = 'returned' and pg_temp.state(b.apology) = 'returned'
    and pg_temp.state(c.apology) = 'pending', 'the first tick did not return the two oldest: ' || answer::text);
  answer := system_tick();
  perform pg_temp.expect(answer -> 'apologiesReturned' = '1'::jsonb and pg_temp.state(c.apology) = 'returned', 'the third was not returned by the next tick: ' || answer::text);
  perform pg_temp.cap(40);
end $$;

-- ---- e. The answer ----
do $$
declare answer jsonb; keys text[];
begin
  answer := system_tick();
  keys := array(select jsonb_object_keys(answer) order by 1);
  perform pg_temp.expect(keys = array(select unnest(array['apologiesReturned', 'awardsFailed', 'banEntriesLapsed', 'beats', 'budget', 'checked', 'concessionsLapsed', 'expired', 'failed',
    'landed', 'met', 'owedPaid', 'quizzesBanked', 'requestsLapsed', 'superseded', 'unmet', 'visits']) order by 1), 'the tick''s answer holds ' || keys::text);
  perform pg_temp.expect(answer -> 'apologiesReturned' = '0'::jsonb and answer -> 'failed' = '0'::jsonb, 'an idle tick: ' || answer::text);
end $$;

-- ---- d. The reads walk the pending alone ----
create function pg_temp.plan(q text) returns text language plpgsql as $$
declare line text; out text := '';
begin
  for line in execute 'explain (costs off) ' || q loop out := out || line || E'\n'; end loop;
  return out;
end $$;
do $$
declare s pg_temp.scene; got text; read_ text;
begin
  s := pg_temp.scene('plan');
  -- A busy instance's history: settled apologies, which only ever accumulate. Their acts are not looked at, so their keys are not held here.
  set local session_replication_role = replica;
  insert into apologies (move_act, apology_act, character, state, created_at)
  select s.move, gen_random_uuid(), s.mask, (array['accepted', 'rejected', 'returned'])[1 + g % 3], now() - g * interval '1 hour' from generate_series(1, 5000) g;
  set local session_replication_role = origin;
  analyze apologies;
  -- Each query is read from the function that runs it, so a change there is what is planned here.
  read_ := (select substring(p.prosrc from 'for unruled in\s+(select .*? skip locked)\s+loop') from pg_proc p where p.oid = 'system_tick()'::regprocedure);
  perform pg_temp.expect(read_ is not null, 'the tick''s read of the unruled apologies was not found');
  got := pg_temp.plan(read_);
  perform pg_temp.expect(got like '%apologies_one_pending%' and got not like '%Seq Scan on apologies%', 'the tick''s read: ' || got);
  got := pg_temp.plan((select p.prosrc from pg_proc p where p.oid = 'pending_apologies()'::regprocedure));
  perform pg_temp.expect(got like '%apologies_one_pending%' and got not like '%Seq Scan on apologies%', 'pending_apologies'' read: ' || got);
end $$;

-- ---- f. A bar with no end of its own, and the ruling a second one meets ----
do $$
declare s pg_temp.scene; answer jsonb; stands uuid;
begin
  s := pg_temp.scene('no-end');
  alter table acts disable trigger user;
  update acts set payload = payload - 'expires_at' where id = s.move;
  alter table acts enable trigger user;
  perform pg_temp.expect(move_expires_at(s.move) is null, 'the move still has an end of its own');
  perform pg_temp.age(s.apology, interval '48 hours');
  answer := system_tick();
  perform pg_temp.expect(pg_temp.state(s.apology) = 'returned' and (select count(*) from alerts x where x.sub = 'apologyReturned' and x.act = s.act and x.account = s.owner) = 1,
    'under a bar with no end of its own the player was not told once: ' || answer::text);

  s := pg_temp.scene('stands');
  stands := (rule_apology(s.apology, 'accepted', 'Fine.') ->> 'ruling_act')::uuid;
  answer := rule_apology(s.apology, 'returned', '');
  perform pg_temp.expect(stands is not null and answer ->> 'ruling_act' = stands::text, 'a second ruling did not answer the ruling that stands, ' || coalesce(stands::text, 'none') || ': ' || answer::text);
end $$;
