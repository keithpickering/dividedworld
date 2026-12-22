-- A ruling on a move posts its outcome post in the move's thread wherever the move stands (supabase/migrations/0497_ruling_posts_in_place.sql; issue #1994; moves land in a player's thread since 0496).
--
-- 1. A move landed in a player's thread: its appeal's ruling writes exactly one outcome post (kind move_ruling) in that thread, as the hearing Mod, quoting the move.
-- 2. The same move overturned: still the one post, and no end line is owed beside it.
-- 3. A move in a staff thread behaves as before: one post there, quoting the move.
-- 4. A move whose Act stands in the announcements archive (the thread of the setting systemAnnouncements, which takes nothing new) gets no outcome post, and its overturn still owes the end line.
--
-- The world and helpers are 0451-outcome-posts.sql's.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create function pg_temp.ann() returns uuid language sql as $$ select id from auth.users where email = 'op-ann@test.invalid' $$;
create function pg_temp.bob() returns uuid language sql as $$ select id from auth.users where email = 'op-bob@test.invalid' $$;
create function pg_temp.eve() returns uuid language sql as $$ select id from auth.users where email = 'op-eve@test.invalid' $$;
create function pg_temp.chr(n text) returns uuid language sql as $$ select id from characters where name = n $$;
create function pg_temp.modchar(staff text) returns uuid language sql as $$ select id from characters where characters.staff = modchar.staff $$;
create function pg_temp.owner(c uuid) returns uuid language sql as $$ select owner from characters where id = c $$;
create function pg_temp.wallet(a uuid) returns integer language sql as $$ select balance from wallets where account = a $$;

create function pg_temp.visit(p uuid, staff text, band text default 'minor') returns uuid language sql as $$
  select (start_visit(p, staff, jsonb_build_object('rule_number', 1, 'board', (select t.board from acts a join threads t on t.id = a.thread where a.id = p),
    'band', band, 'cause', 'rule', 'about_act', p, 'rule', 'Rule 1: no all-caps posts')) ->> 'visit')::uuid
$$;

create function pg_temp.end_of(visit uuid) returns acts language sql as $$ select * from acts where kind = 'visit_end' and target_act_id = visit $$;

create function pg_temp.try(through uuid, visit uuid, answer text default null) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become((select owner from characters where id = through));
  got := intercept(through, visit, answer);
  perform tests.unbecome();
  return got;
end $$;

-- A row of an owed table made older by some minutes (the append-only trigger stood down for the update, then put back).
create function pg_temp.age(tbl text, keycol text, k uuid, minutes integer) returns void language plpgsql as $$
begin
  execute format('alter table %I disable trigger %I', tbl, tbl || '_no_update');
  execute format('update %I set at = at - make_interval(mins => %s) where %I = %L', tbl, minutes, keycol, k);
  -- The open set carries its own copy of the time (the tick and the staff run read it), aged with the row it was made beside.
  execute format('update %I set at = at - make_interval(mins => %s) where %I = %L', tbl || '_open', minutes, keycol, k);
  execute format('alter table %I enable always trigger %I', tbl, tbl || '_no_update');
end $$;

create function pg_temp.outcome(about uuid) returns outcome_posts language sql as $$ select * from outcome_posts where about_act = about $$;
create function pg_temp.body(a uuid) returns text language sql as $$ select payload ->> 'body' from acts where id = a $$;
-- The Mod's own words: the body without the quote of what it answers, which outcome_quote (0452_outcome_quotes.sql) writes ahead of them; tests/0452-outcome-quotes.sql holds the quote itself.
create function pg_temp.said(a uuid) returns text language sql as $$ select regexp_replace(payload ->> 'body', E'^\\[quote=[0-9a-f-]{36}\\].*?\\[/quote\\]\n', '') from acts where id = a $$;

create function pg_temp.say(by_character uuid, in_thread uuid, body text default null) returns uuid language plpgsql as $$
declare made jsonb;
begin
  perform tests.become(pg_temp.owner(by_character));
  made := post(in_thread, by_character, coalesce(body, 'A post ' || gen_random_uuid()));
  perform tests.unbecome();
  return (made ->> 'id')::uuid;
end $$;

create function pg_temp.appeal(c uuid, punishment uuid) returns uuid language plpgsql as $$
declare made jsonb;
begin
  perform tests.become(pg_temp.owner(c));
  made := open_appeal(c, punishment, 'I did nothing wrong.');
  perform tests.unbecome();
  return (made ->> 'appeal')::uuid;
end $$;

-- A character of an account of its own, with a wallet for an appeal (a player holds at most six characters).
create function pg_temp.fresh(name text) returns uuid language plpgsql as $$
declare a uuid := tests.account('op-' || replace(name, ' ', '-'));
begin
  insert into wallets (account, balance) values (a, 600);
  return tests.character(a, name);
end $$;

create function pg_temp.modbots() returns jsonb language sql as $$
  select jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 3, 'most', 5), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
    'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 200, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
    'cap', jsonb_build_object('punishments', 50, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15,
    'concessionsPerDay', 60, 'concessionWriteMinutes', 15)
$$;

-- ---- 0. The world: a Boss, a quiz Mod, a bribe Mod with lines, a distraction Mod, a bribe Mod with none, two more Mods; a punishment group; three players ----
do $$
declare seed jsonb;
begin
  seed := jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24,
      'warnBar', jsonb_build_object('size', 7, 'bands', jsonb_build_object('minor', 2, 'moderate', 4, 'severe', 7), 'decay', jsonb_build_object('unit', 'day', 'count', 14), 'banDays', jsonb_build_array(1, 3, 7)),
      'modBots', pg_temp.modbots(),
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.'), 'ruleSet', jsonb_build_array('On {board}: {rule}.'),
        'visitArrived', jsonb_build_array('{mod} is looking at this post under {rule}.'),
        'visitFiled', jsonb_build_array('{mod} filed this post under {rule}.'),
        'appealUpheld', jsonb_build_array('{mod} turns {appellant} down.'),
        'appealOverturned', jsonb_build_array('{mod} sets {appellant} free.'),
        'appealIncreased', jsonb_build_array('{mod} makes it worse for {appellant}.'),
        'banEntry', jsonb_build_array('The System shrugs at {banned}.')),
      'systemMoveWords', jsonb_build_object('setRule', 'a rule', 'conferGroup', 'moving a member into "{groupName}"')),
    'groups', jsonb_build_array(
      jsonb_build_object('key', 'members', 'name', 'Members', 'color', '#7a7a7a', 'source', 'ladder', 'rung', 0, 'condition', 'default'),
      jsonb_build_object('key', 'trialMembers', 'name', 'Trial Members', 'color', '#d2691e', 'stripe', true, 'source', 'conferred', 'tone', 'punishment')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'op-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'op-boss', 'name', 'Outcome Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'op-m1', 'name', 'Outcome Mod One', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb,
          'visitHours', jsonb_build_object('least', 3, 'most', 5), 'challenge', jsonb_build_object('kind', 'bribe', 'price', 50),
          'concessions', jsonb_build_array('Stock bribe line for {who}.', 'Another bribe line, {who}.', 'A third bribe line.')),
        jsonb_build_object('key', 'op-m2', 'name', 'Outcome Mod Two', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb,
          'visitHours', jsonb_build_object('least', 3, 'most', 5), 'challenge', jsonb_build_object('kind', 'quiz', 'questions', 1),
          'quiz', jsonb_build_array(jsonb_build_object('question', 'Which is the oldest?', 'choices', jsonb_build_array('Moss', 'Stone', 'Dust'), 'answer', 'Stone')),
          'concessions', jsonb_build_array('Stock quiz line for {who}.')),
        jsonb_build_object('key', 'op-m3', 'name', 'Outcome Mod Three', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb,
          'visitHours', jsonb_build_object('least', 3, 'most', 5), 'challenge', jsonb_build_object('kind', 'distraction'),
          'concessions', jsonb_build_array('{who} wins. This time.')),
        jsonb_build_object('key', 'op-m4', 'name', 'Outcome Mod Four', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb,
          'visitHours', jsonb_build_object('least', 3, 'most', 5), 'challenge', jsonb_build_object('kind', 'bribe', 'price', 50)),
        jsonb_build_object('key', 'op-m6', 'name', 'Outcome Mod Six', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb,
          'visitHours', jsonb_build_object('least', 3, 'most', 5), 'challenge', jsonb_build_object('kind', 'bribe', 'price', 50))),
      'firstStaff', jsonb_build_array('op-m1', 'op-m2', 'op-m3', 'op-m4', 'op-m6'),
      'moves', jsonb_build_array(jsonb_build_object('key', 'setRule', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod')),
                                 jsonb_build_object('key', 'conferGroup', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'), 'derived', jsonb_build_array('groupName'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard')),
      'predicates', jsonb_build_array(jsonb_build_object('key', 'noAllCaps', 'param', 'none', 'least', null, 'most', null, 'plain', 'no all-caps posts'))));
  perform seed_instance(seed);
  perform tests.account('op-ann');
  perform tests.account('op-bob');
  perform tests.account('op-eve');
  insert into wallets (account, balance) values (pg_temp.ann(), 600), (pg_temp.bob(), 600), (pg_temp.eve(), 600);
  perform tests.character(pg_temp.bob(), 'Op Bob A');
  perform tests.character(pg_temp.ann(), 'Op Ann A');
  perform tests.character(pg_temp.ann(), 'Op Ann B');
  perform tests.character(pg_temp.eve(), 'Op Eve A');
  -- The Banlist's words are an instance's: the copy's title and entry, and a persona's own banEntry lines (the instance's set is in systemLines above).
  update settings set value = value || jsonb_build_object('banlistThreadTitle', 'Season {season}: Banlist',
    'banlistEntry', 'Banned: {character}, {days} days, {rule}. [url={post}]The post that did it.[/url]') where key = 'copy';
  insert into settings (key, value) values ('personaLines', '{"op-m1": {"banEntry": ["{mod} notes {banned} for the record."]}}') on conflict (key) do update set value = excluded.value;
end $$;

create function pg_temp.landed(staff text, who uuid, in_thread uuid) returns uuid language plpgsql as $$
declare
  made uuid;
  at timestamptz := clock_timestamp() - interval '1 day';
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  made := tests.act((select id from characters c where c.staff = landed.staff), 'move', in_thread,
    jsonb_build_object('kind', 'conferGroup', 'body', 'Moved.', 'params', jsonb_build_object('character', who::text, 'group', 'trialMembers'), 'expires_at', at + interval '4 days'), null, at);
  perform set_config('kayfabb.staff_writer', '', true);
  return made;
end $$;

-- ---- 1 and 2. A move in a player's thread ----
do $$
declare
  c uuid := pg_temp.fresh('Op Eve Placed');
  c2 uuid := pg_temp.fresh('Op Eve Placed Two');
  t uuid := tests.thread('Op a player thread');
  t2 uuid := tests.thread('Op another player thread');
  m uuid; ap uuid; closed jsonb; o outcome_posts%rowtype; posted acts%rowtype; n_posts bigint;
begin
  perform pg_temp.expect(not exists (select 1 from threads x where x.id in (t, t2) and x.staff_placed), 'the fixture threads are staff threads');
  -- An upheld ruling: one post in the player's thread, quoting the move.
  m := pg_temp.landed('op-boss', c, t);
  ap := pg_temp.appeal(c, m);
  n_posts := (select count(*) from acts where kind = 'post');
  closed := close_appeal(ap, 'upheld', 'Upheld in place.', null, null);
  perform pg_temp.expect((closed ->> 'closed')::boolean, 'the appeal did not close: ' || closed::text);
  select * into o from outcome_posts where about_act = (closed ->> 'ruling_act')::uuid;
  perform pg_temp.expect(o.kind = 'move_ruling' and o.post_act is not null and o.error is null, 'the ruling in a player thread posted nothing: ' || coalesce(to_jsonb(o)::text, 'no row'));
  select * into posted from acts where id = o.post_act;
  perform pg_temp.expect(posted.thread = t and posted.target_act_id = m and posted.character = pg_temp.modchar('op-boss') and pg_temp.said(posted.id) = 'Upheld in place.', 'the ruling post is wrong: ' || to_jsonb(posted)::text);
  perform pg_temp.expect((select count(*) from acts where kind = 'post') = n_posts + 1, 'the ruling wrote another number of posts');

  -- An overturned one: the ruling post only, no end line beside it.
  m := pg_temp.landed('op-m1', c2, t2);
  ap := pg_temp.appeal(c2, m);
  n_posts := (select count(*) from acts where kind = 'post');
  closed := close_appeal(ap, 'overturned', 'Overturned in place.', null, null);
  select * into o from outcome_posts where about_act = (closed ->> 'ruling_act')::uuid;
  perform pg_temp.expect(o.kind = 'move_ruling' and o.post_act is not null, 'the overturn in a player thread posted nothing: ' || coalesce(to_jsonb(o)::text, 'no row'));
  perform pg_temp.expect((select a.thread from acts a where a.id = o.post_act) = t2, 'the overturn post is in another thread');
  perform pg_temp.expect((select count(*) from acts where kind = 'post') = n_posts + 1, 'the overturn wrote another number of posts');
  perform pg_temp.expect(exists (select 1 from acts where kind = 'move_end' and target_act_id = m), 'the overturn did not end the move');
  perform pg_temp.expect(not exists (select 1 from lines_owed where cause_act = m), 'an overturn that posted its ruling owes an end line');
end $$;

-- ---- 3. A move in a staff thread, as before ----
do $$
declare
  c uuid := pg_temp.fresh('Op Eve Staffed');
  mt uuid := open_staff_thread('op-m1', 'A staff thread move');
  m uuid; ap uuid; closed jsonb; o outcome_posts%rowtype;
begin
  m := pg_temp.landed('op-m1', c, mt);
  ap := pg_temp.appeal(c, m);
  closed := close_appeal(ap, 'overturned', 'Overturned in the staff thread.', null, null);
  select * into o from outcome_posts where about_act = (closed ->> 'ruling_act')::uuid;
  perform pg_temp.expect(o.kind = 'move_ruling' and o.post_act is not null, 'the staff thread ruling posted nothing');
  perform pg_temp.expect((select a.thread || a.target_act_id::text from acts a where a.id = o.post_act) = mt::text || m::text, 'the staff thread ruling post is wrong');
  perform pg_temp.expect(not exists (select 1 from lines_owed where cause_act = m), 'a staff thread overturn that posted owes an end line');
end $$;

-- ---- 4. The announcements archive takes nothing new ----
do $$
declare
  c uuid := pg_temp.fresh('Op Eve Archived');
  ann_t uuid := setting_thread('systemAnnouncements');
  m uuid; ap uuid; closed jsonb; n_posts bigint; n_out bigint;
begin
  perform pg_temp.expect(ann_t is not null, 'the world has no announcements thread');
  m := pg_temp.landed('op-m1', c, ann_t);
  ap := pg_temp.appeal(c, m);
  n_posts := (select count(*) from acts where kind = 'post');
  n_out := (select count(*) from outcome_posts);
  closed := close_appeal(ap, 'overturned', 'Overturned in the archive.', null, null);
  perform pg_temp.expect((closed ->> 'closed')::boolean, 'the archive appeal did not close: ' || closed::text);
  perform pg_temp.expect((select count(*) from acts where kind = 'post') = n_posts and (select count(*) from outcome_posts) = n_out, 'a ruling posted in the announcements archive');
  perform pg_temp.expect(exists (select 1 from lines_owed where cause_act = m and line_key = 'moveOverturned'), 'the end line is not owed for an archived move');
end $$;
