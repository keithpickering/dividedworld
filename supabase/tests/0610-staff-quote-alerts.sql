-- Staff quote alerts (supabase/migrations/0610_staff_quote_alerts.sql; #2641): an owed line and a Boss's answer to a request that quote a post tell its author, once, as a chatter reply does (0600). Since 0691 quote_alerts writes it. An outcome post tells nobody of the
-- quote, no line's tags are resolved or alerted, and a line that quotes nothing, or is not posted, alerts nobody.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.who(name text) returns uuid language sql as $$ select id from characters c where c.name = who.name $$;
create function pg_temp.body_of(act uuid) returns text language sql as $$ select a.payload ->> 'body' from acts a where a.id = act $$;
-- Every alert about an Act: its kind, the account told and the character it is for.
create function pg_temp.told(act_id uuid) returns text language sql as $$
  select coalesce(string_agg(a.kind || ' ' || (select u.email from auth.users u where u.id = a.account) || ':' || (select c.name from characters c where c.id = a.character), ', ' order by 1), '')
  from alerts a where a.act = act_id
$$;
create function pg_temp.lines(instance jsonb) returns void language sql as $$
  insert into settings (key, value) values ('systemLines', instance) on conflict (key) do update set value = excluded.value
$$;
-- A lapse owed by the Boss about a request post, as the tick owes it.
create function pg_temp.lapse(th uuid, req uuid) returns bigint language sql as $$
  select owe_line('tl-b', 'requestLapsed', th, req, req, null, '{}')
$$;

-- ---- 0. The world: a Boss (tl-b) and two Mods (tl-a, tl-c) ----
do $$
declare seed jsonb;
begin
  seed := jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24, 'rosterRecentExcluded', 0, 'inheritanceGraceDays', 3,
      'seasonLength', jsonb_build_object('unit', 'day', 'count', 1),
      'warnBar', jsonb_build_object('size', 10, 'bands', jsonb_build_object('minor', 2, 'moderate', 4, 'severe', 7), 'decay', jsonb_build_object('unit', 'day', 'count', 14), 'banDays', jsonb_build_array(1, 3, 7)),
      'modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 3, 'most', 5), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
        'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 60, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
        'cap', jsonb_build_object('punishments', 3, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15, 'concessionsPerDay', 60, 'concessionWriteMinutes', 15),
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('Instance: {move}.')),
      'systemMoveWords', jsonb_build_object('setRule', 'a rule', 'renameBoard', 'the renaming of a board')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'developer', jsonb_build_object('name', 'Pl Gabe', 'title', 'Made this. Sorry.'),
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'tl-b',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'tl-b', 'name', 'Tl Bee', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'tl-a', 'name', 'Tl Aye', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb,
          'visitHours', jsonb_build_object('least', 3, 'most', 5), 'challenge', jsonb_build_object('kind', 'bribe', 'price', 50)),
        jsonb_build_object('key', 'tl-c', 'name', 'Tl Cee', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb,
          'visitHours', jsonb_build_object('least', 3, 'most', 5), 'challenge', jsonb_build_object('kind', 'bribe', 'price', 50))),
      'firstStaff', jsonb_build_array('tl-a', 'tl-c'),
      'moves', jsonb_build_array(jsonb_build_object('key', 'setRule', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod')),
                                 jsonb_build_object('key', 'renameBoard', 'structural', true), jsonb_build_object('key', 'nameSuccessor', 'structural', true)),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard')),
      'predicates', jsonb_build_array(jsonb_build_object('key', 'noAllCaps', 'param', 'none', 'least', null, 'most', null, 'plain', 'no all-caps posts'))));
  perform seed_instance(seed);
  if current_boss() is distinct from 'tl-b' then raise exception 'the world: the Boss is %', current_boss(); end if;
end $$;

do $$
begin
  perform tests.character(tests.account('sq-ann'), 'Sq Ann');
  perform tests.character(tests.account('sq-bob'), 'Sq Bob');
  perform tests.account('sq-dee');
  perform pg_temp.lines('{"requestGranted": ["Granted, {asker}."], "requestRefused": ["Refused, {asker}."], "requestLapsed": ["Lapsed, {asker}."], "bossArrival": ["Here."]}');
end $$;

-- ---- 1. A Boss's answer, stock and in its own words ----
do $$
declare
  th uuid := tests.thread('Sq answers'); req uuid; said uuid; key text;
begin
  foreach key in array array['requestGranted', 'requestRefused'] loop
    req := tests.post(pg_temp.who('Sq Ann'), th, 'Please?');
    said := boss_request_reply('tl-b', th, req, key, null);
    perform pg_temp.expect(pg_temp.told(said) = 'quote sq-ann@test.invalid:Sq Ann', key || ' told: ' || pg_temp.told(said));
  end loop;
  -- Its own line, holding a tag as typed and a mention written whole: the words are kept and the tagged are not told.
  said := boss_request_reply('tl-b', th, req, 'requestRefused', format('No. Ask @Sq Bob or @[Sq Bob](%s).', pg_temp.who('Sq Bob')));
  perform pg_temp.expect(pg_temp.body_of(said) = format('No. Ask @Sq Bob or @[Sq Bob](%s).', pg_temp.who('Sq Bob')), 'the words changed: ' || pg_temp.body_of(said));
  perform pg_temp.expect(pg_temp.told(said) = 'quote sq-ann@test.invalid:Sq Ann', 'its own line told: ' || pg_temp.told(said));
  -- No line to say: no post, no alert.
  perform pg_temp.lines('{"requestLapsed": ["Lapsed, {asker}."], "bossArrival": ["Here."], "moveMet": ["Met."]}');
  perform pg_temp.expect(boss_request_reply('tl-b', th, req, 'requestGranted', null) is null, 'a reply with no line was posted');
  perform pg_temp.expect((select count(*) from alerts a where a.character = pg_temp.who('Sq Ann')) = 3, 'an answer with no line alerted');
end $$;

-- ---- 2. An owed line about a request, stock and voiced, paid twice ----
do $$
declare
  th uuid := tests.thread('Sq owed'); req uuid; mv uuid; o bigint; paid jsonb; again jsonb; voice text;
begin
  foreach voice in array array[null, 'Too slow, @Sq Bob.'] loop
    req := tests.post(pg_temp.who('Sq Ann'), th, 'Please?');
    o := pg_temp.lapse(th, req);
    paid := pay_owed_line(o, voice);
    perform pg_temp.expect(paid ->> 'how' = case when voice is null then 'stock' else 'voiced' end, 'the lapse was paid ' || paid::text);
    again := pay_owed_line(o, voice);
    perform pg_temp.expect((again ->> 'already')::boolean and again ->> 'act' = paid ->> 'act', 'the second payment: ' || again::text);
    perform pg_temp.expect(pg_temp.told((paid ->> 'act')::uuid) = 'quote sq-ann@test.invalid:Sq Ann', (paid ->> 'how') || ' lapse told: ' || pg_temp.told((paid ->> 'act')::uuid));
  end loop;
  perform pg_temp.expect(pg_temp.body_of((paid ->> 'act')::uuid) = 'Too slow, @Sq Bob.', 'the voiced words changed: ' || pg_temp.body_of((paid ->> 'act')::uuid));
  -- No arrival or move's end quotes a post today; one that did would tell its author the same way.
  paid := pay_owed_line(owe_line('tl-b', 'bossArrival', th, req, null, null, '{}'), null);
  perform pg_temp.expect(paid ->> 'how' = 'stock' and pg_temp.told((paid ->> 'act')::uuid) = 'quote sq-ann@test.invalid:Sq Ann', 'an arrival that quotes: ' || paid::text || pg_temp.told((paid ->> 'act')::uuid));
  perform set_config('kayfabb.staff_writer', 'on', true);
  mv := tests.act(pg_temp.who('Tl Bee'), 'move', th, '{"kind": "setRule", "params": {}}');
  perform set_config('kayfabb.staff_writer', '', true);
  paid := pay_owed_line(owe_line('tl-b', 'moveMet', th, req, mv, null, '{"maker": "tl-b"}'), null);
  perform pg_temp.expect(paid ->> 'how' = 'stock' and pg_temp.told((paid ->> 'act')::uuid) = 'quote sq-ann@test.invalid:Sq Ann', 'a move''s end that quotes: ' || paid::text || pg_temp.told((paid ->> 'act')::uuid));
  -- A line that quotes nothing alerts nobody.
  paid := pay_owed_line(owe_line('tl-b', 'bossArrival', th, null, null, null, '{}'), null);
  perform pg_temp.expect(paid ->> 'how' = 'stock' and pg_temp.told((paid ->> 'act')::uuid) = '', 'an arrival told: ' || pg_temp.told((paid ->> 'act')::uuid));
end $$;

-- ---- 3. Whose post it is: under an author veil, by a member of staff, turned into a plain reply, given up, and moved to a new account ----
do $$
declare
  th uuid := tests.thread('Sq whose');
  ann uuid := pg_temp.who('Sq Ann'); bob uuid := pg_temp.who('Sq Bob');
  bob_account uuid := (select owner from characters where name = 'Sq Bob');
  dee uuid := (select id from auth.users where email = 'sq-dee@test.invalid');
  req uuid; play uuid; said uuid; paid jsonb;
begin
  -- Veiled: the real author's account is told, the post names the public author, and the payment names no owner.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('sqveil', 'Sq Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  req := tests.post(ann, th, 'Who asks?');
  play := tests.act(bob, 'card', th, '{"card": "sqveil", "reach": "post"}', req);
  insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind) values (play, req, 'author', ann, bob_account, now() + interval '1 day', 'post');
  paid := pay_owed_line(pg_temp.lapse(th, req), null);
  said := (paid ->> 'act')::uuid;
  perform pg_temp.expect(pg_temp.told(said) = 'quote sq-ann@test.invalid:Sq Ann', 'the veiled author: ' || pg_temp.told(said));
  perform pg_temp.expect(pg_temp.body_of(said) not like '%Sq Ann%', 'the line named the veiled author: ' || pg_temp.body_of(said));
  perform pg_temp.expect((select string_agg(k, ',' order by k) from jsonb_object_keys(paid) k) = 'act,already,how,owed,reason', 'the payment says more: ' || paid::text);

  -- A staff author: posted, and there is no account to tell.
  perform set_config('kayfabb.staff_writer', 'on', true);
  req := tests.post(pg_temp.who('Tl Aye'), th, 'May I?');
  perform set_config('kayfabb.staff_writer', '', true);
  paid := pay_owed_line(pg_temp.lapse(th, req), 'No.');
  perform pg_temp.expect(paid ->> 'how' = 'voiced' and pg_temp.told((paid ->> 'act')::uuid) = '', 'a staff author: ' || paid::text || pg_temp.told((paid ->> 'act')::uuid));

  -- A line No quote left with no quote keeps its target (0698), so its author is told of the reply, as of any staff reply (0691).
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, gimmick) values ('sqnq', 'Sq No Quote', 'salty', 'uncommon', 'use', '{post}', interval '7 days', '{"kind": "noQuote"}');
  req := tests.post(ann, th, 'Unquotable.');
  perform tests.act(bob, 'card', th, jsonb_build_object('card', 'sqnq', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '2 days'), req);
  paid := pay_owed_line(pg_temp.lapse(th, req), 'No.');
  perform pg_temp.expect((select a.target_act_id = req and a.payload ->> 'body' = 'No.' from acts a where a.id = (paid ->> 'act')::uuid) and pg_temp.told((paid ->> 'act')::uuid) = 'quote sq-ann@test.invalid:Sq Ann'
    and (select x.sub from alerts x where x.act = (paid ->> 'act')::uuid) = 'reply', 'a No-quoted lapse: ' || paid::text || pg_temp.told((paid ->> 'act')::uuid));

  -- Given up: the account that gave it up until it moves, then the one it moved to.
  req := tests.post(bob, th, 'Before I go?');
  perform tests.become(bob_account);
  perform give_up(bob);
  perform tests.unbecome();
  said := (pay_owed_line(pg_temp.lapse(th, req), 'No.') ->> 'act')::uuid;
  perform pg_temp.expect(pg_temp.told(said) = 'quote sq-bob@test.invalid:Sq Bob', 'given up: ' || pg_temp.told(said));
  perform move_mask(bob, dee, said, clock_timestamp());
  said := (pay_owed_line(pg_temp.lapse(th, req), 'No.') ->> 'act')::uuid;
  perform pg_temp.expect(pg_temp.told(said) = 'quote sq-dee@test.invalid:Sq Bob', 'adopted: ' || pg_temp.told(said));
end $$;

-- ---- 4. An outcome post tells nobody of its quote ----
do $$
declare
  th uuid := tests.thread('Sq outcome'); theirs uuid; said uuid; before_n bigint;
begin
  theirs := tests.post(pg_temp.who('Sq Ann'), th, 'Judge me.');
  before_n := (select count(*) from alerts);
  said := (post_outcome(theirs, 'filed', null, 'tl-a', th, theirs, 'Dismissed.', 'stock') ->> 'post')::uuid;
  perform pg_temp.expect((select a.target_act_id = theirs from acts a where a.id = said), 'the outcome post does not quote it');
  perform pg_temp.expect(pg_temp.told(said) = '' and (select count(*) from alerts) = before_n, 'an outcome post told: ' || pg_temp.told(said));
end $$;

-- ---- 5. No API role runs the helper ----
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.expect(not has_function_privilege(r, 'quote_alerts(uuid,uuid,uuid[])', 'execute'), r || ' can run quote_alerts');
  end loop;
end $$;
