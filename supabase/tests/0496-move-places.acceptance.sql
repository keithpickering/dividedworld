-- Move places (docs/plans/2026-12-18-move-places-plan.md, Task 1; boundary supabase/migrations/0496_move_places.sql): the queue keeps a move's place, and the tick lands the move in it.
-- One file, one case: it raises an exception when a check fails.
--
-- 1. The columns: queued_moves.place (a thread) and place_dropped (1 to 300 characters), never both.
-- 2. move_place_refusal(thread): null when the thread takes a move now, else its plain words; the service's alone.
-- 3. A move's jsonb, in boss_move_queue, apply_mod_move, apply_meeting's moves[] and bundles[] and a request's move: an absent, null or blank place leaves both columns null; a place that is no uuid
--    is dropped as 'that is not a thread'; a refused one is dropped with the refusal's words; a nameSuccessor's is dropped as announced on the staff's board; otherwise place is the thread.
--    A dropped place never refuses the move, and no answer changes shape.
-- 4. system_tick: a move with a place lands in that thread and opens no staff thread; one whose thread would not take it lands in a staff thread of its own and says why on its row; a bundle's earlier
--    landed part still decides; a row with no place lands as it always did.
--
-- The world is the Mod moves test's (0108): a Boss mp-boss, Mod mp-m1 with an order of three moves on mp-games, one player. Not decided by the Spec, so not asserted: the case of a place's uuid text, whether a
-- part of a bundle that names its own place is read, the words a rejected request's move carries, and a place on a bundle that an arc beat plays (its parts' place is dropped as the Spec says, but the arc is not set up here).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
-- The SQLSTATE and message a statement is refused with (null when it ran).
create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ': ' || sqlerrm;
end $$;

create function pg_temp.board(slug text) returns uuid language sql as $$ select id from boards where boards.slug = board.slug $$;
create function pg_temp.thread_on(slug text, title text) returns uuid language sql as $$
  insert into threads (board, title) select b.id, title from boards b where b.slug = thread_on.slug returning id
$$;
create function pg_temp.sys_thread(title text) returns uuid language sql as $$
  insert into threads (board, title) select id, title from boards where is_system returning id
$$;
create function pg_temp.poster() returns uuid language sql as $$ select id from characters where name = 'Mp Poster' $$;
create function pg_temp.cause(label text) returns uuid language sql as $$
  select tests.post(pg_temp.poster(), tests.thread('Cause ' || label), 'A post.')
$$;
create function pg_temp.memory(hobby text) returns jsonb language sql as $$
  select jsonb_build_object('hobby', jsonb_build_object('name', hobby, 'since', 'today', 'from', 'a friend'), 'opinions', '[]'::jsonb, 'grudges', '[]'::jsonb,
    'wheelhouse', '[]'::jsonb, 'realWorld', '[]'::jsonb, 'marks', '[]'::jsonb)
$$;
create temp sequence mp_words;
create temp sequence mp_slots;
-- A rule move as the meeting sends one, on Games, with a word of its own so no two rules meet; `extra` is merged in (a place, say).
create function pg_temp.mv(extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('kind', 'setRule', 'params', jsonb_build_object('board', pg_temp.board('mp-games'), 'predicate', 'bannedWord', 'param', 'zz' || nextval('mp_words'), 'band', 'minor'),
    'expires_in_hours', 48, 'why', 'Shouting.') || extra
$$;
-- A meeting begun at the next slot (an hour after the last).
create function pg_temp.newm() returns bigint language sql as $$
  select (begin_meeting('2031-03-01T00:00:00Z'::timestamptz + nextval('mp_slots') * interval '1 hour') ->> 'meeting')::bigint
$$;
-- A meeting applied with the given moves, bundles, orders and requests; answers apply_meeting's answer. `m` is its meeting when it was begun earlier.
create function pg_temp.apply(moves jsonb default '[]', bundles jsonb default '[]', orders jsonb default '[]', requests jsonb default '[]', m bigint default null) returns jsonb language sql as $$
  select apply_meeting(coalesce(apply.m, pg_temp.newm()), jsonb_build_object('boss', 'mp-boss', 'weekly_moves', 0, 'bank_cap', 20, 'memory', pg_temp.memory('wrestling'),
    'profile', jsonb_build_object('interests', jsonb_build_array('pie'), 'favorites', '[]'::jsonb, 'mood', 'smug', 'signature', 'It is decided.'),
    'moves', moves, 'bundles', bundles, 'orders', orders, 'requests', requests, 'record', '{}'::jsonb))
$$;
-- The one queued row a call made.
create function pg_temp.row_of(made jsonb) returns queued_moves language sql as $$ select q from queued_moves q where q.id = (made ->> 'move')::bigint $$;
create function pg_temp.dropped(q queued_moves) returns text language sql as $$ select coalesce(q.place_dropped, '(none)') $$;
-- The rows a meeting queued, in the order they were queued.
create function pg_temp.rows_of(m bigint) returns setof queued_moves language sql as $$ select q from queued_moves q where q.meeting = m order by q.id $$;

-- A row inserted as a meeting would queue it, with the columns named in `cols` set to `vals` (SQL text), for the checks on the table's own columns.
create function pg_temp.raw_row(m bigint, cols text, vals text) returns text language sql as $$
  select format('insert into queued_moves (meeting, staff, kind, params, why, go_live_at, expires_at, structural, %s) values (%s, ''mp-boss'', ''setRule'', %L, ''x'', now(), now() + interval ''3 days'', false, %s)',
    cols, m, pg_temp.mv() -> 'params', vals)
$$;

-- ---- 0. The world ----
do $$
declare
  seed jsonb;
begin
  seed := jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24,
      'modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 2, 'most', 12), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
        'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 60, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
        'cap', jsonb_build_object('punishments', 3, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15, 'concessionsPerDay', 60, 'concessionWriteMinutes', 15),
      'warnBar', jsonb_build_object('size', 10, 'bands', jsonb_build_object('minor', 2, 'moderate', 4, 'severe', 7), 'decay', jsonb_build_object('unit', 'day', 'count', 14), 'banDays', jsonb_build_array(1, 3, 7)),
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.'), 'ruleSet', jsonb_build_array('On {board}: {rule}.')),
      'systemMoveWords', jsonb_build_object('renameBoard', 'the renaming of a board to "{name}"', 'setRule', 'a rule', 'nameSuccessor', 'the naming of a successor')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'mp-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'mp-boss', 'name', 'Place Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'mp-m1', 'name', 'Place Mod One', 'title', 'Mod', 'signature', 'Hi', 'beats', jsonb_build_array('mp-games')),
        jsonb_build_object('key', 'mp-m2', 'name', 'Place Mod Two', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', jsonb_build_array('mp-m1', 'mp-m2'),
      'moves', jsonb_build_array(
        jsonb_build_object('key', 'renameBoard', 'structural', true, 'shapesBoard', true, 'offices', jsonb_build_array('boss')),
        jsonb_build_object('key', 'nameSuccessor', 'structural', true, 'shapesBoard', false, 'offices', jsonb_build_array('boss')),
        jsonb_build_object('key', 'setRule', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard')),
      'predicates', jsonb_build_array(
        jsonb_build_object('key', 'noAllCaps', 'param', 'none', 'least', null, 'most', null, 'plain', 'no all-caps posts'),
        jsonb_build_object('key', 'bannedWord', 'param', 'word', 'least', 1, 'most', 40, 'plain', 'the word "{param}" is banned'))));
  perform seed_instance(seed);
  insert into boards (slug, name, description) values ('mp-games', 'Games', 'Talk about games.'), ('mp-general', 'General', 'Talk about anything.');
  insert into move_bank (staff, balance, as_of) values ('mp-boss', 20, now());
  perform tests.account('mp-ann');
  perform tests.character((select id from auth.users where email = 'mp-ann@test.invalid'), 'Mp Poster');
  -- Mod One watches Games and may spend 3.
  perform pg_temp.apply('[]', '[]', jsonb_build_array(jsonb_build_object('mod', 'mp-m1', 'boards', jsonb_build_array(pg_temp.board('mp-games')), 'order', 'Watch Games.', 'allowance', 3,
    'memory', pg_temp.memory('hobby'))));
end $$;

-- ---- 1. The columns, and move_place_refusal ----
do $$
declare
  open_thread uuid := pg_temp.thread_on('mp-games', 'An open thread');
  sys uuid := pg_temp.sys_thread('A system thread');
  staffed uuid := open_staff_thread('mp-boss', 'A staff thread');
  ghost uuid := gen_random_uuid();
  m bigint := pg_temp.newm();
  seen text;
begin
  perform write_staff_act('mp-boss', 'post', staffed, null, '{"body": "A staff post."}');
  perform pg_temp.expect(move_place_refusal(null) = 'that thread does not exist', 'a null thread was answered ' || coalesce(move_place_refusal(null), 'null'));
  perform pg_temp.expect(move_place_refusal(ghost) = 'that thread does not exist', 'a thread with no row was answered ' || coalesce(move_place_refusal(ghost), 'null'));
  perform pg_temp.expect(move_place_refusal(sys) = 'that thread is on the staff''s board', 'a thread on the system board was answered ' || coalesce(move_place_refusal(sys), 'null'));
  perform pg_temp.expect(move_place_refusal(staffed) = 'that thread is on the staff''s board', 'a staff thread was answered ' || coalesce(move_place_refusal(staffed), 'null'));
  perform pg_temp.expect(move_place_refusal(open_thread) is null, 'a thread on an open board was answered ' || coalesce(move_place_refusal(open_thread), 'null'));
  perform pg_temp.expect(has_function_privilege('service_role', 'move_place_refusal(uuid)', 'execute')
    and not has_function_privilege('anon', 'move_place_refusal(uuid)', 'execute') and not has_function_privilege('authenticated', 'move_place_refusal(uuid)', 'execute'), 'move_place_refusal is not the service role''s alone');

  -- place references a thread; place_dropped is 1 to 300 characters; both at once is refused.
  seen := pg_temp.refusal(pg_temp.raw_row(m, 'place', quote_literal(ghost)));
  perform pg_temp.expect(seen like '23503%', 'a place naming no thread was not refused by the key: ' || coalesce(seen, 'null'));
  seen := pg_temp.refusal(pg_temp.raw_row(m, 'place_dropped', quote_literal('')));
  perform pg_temp.expect(seen like '23514%', 'a blank place_dropped was not refused: ' || coalesce(seen, 'null'));
  seen := pg_temp.refusal(pg_temp.raw_row(m, 'place_dropped', quote_literal(repeat('x', 301))));
  perform pg_temp.expect(seen like '23514%', 'a place_dropped of 301 characters was not refused: ' || coalesce(seen, 'null'));
  seen := pg_temp.refusal(pg_temp.raw_row(m, 'place_dropped', quote_literal(repeat('x', 300))));
  perform pg_temp.expect(seen is null, 'a place_dropped of 300 characters was refused: ' || coalesce(seen, 'null'));
  seen := pg_temp.refusal(pg_temp.raw_row(m, 'place, place_dropped', quote_literal(open_thread) || ', ' || quote_literal('both')));
  perform pg_temp.expect(seen like '23514%', 'a row with both a place and place_dropped was not refused: ' || coalesce(seen, 'null'));
end $$;

-- ---- 2. The Boss's own queue (boss_move_queue) ----
do $$
declare
  m bigint := pg_temp.newm();
  open_thread uuid := pg_temp.thread_on('mp-games', 'Boss place thread');
  sys uuid := pg_temp.sys_thread('Boss system thread');
  ghost uuid := gen_random_uuid();
  got jsonb;
  q queued_moves%rowtype;
  c uuid;
begin
  -- No place, a null one and a blank one leave both columns null, and the answer keeps its shape.
  got := boss_move_queue('mp-boss', pg_temp.mv(), null, m);
  q := pg_temp.row_of(got);
  perform pg_temp.expect((got ->> 'queued')::boolean and q.place is null and q.place_dropped is null, 'a move with no place: ' || got::text);
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(got) k) = array['existing', 'move', 'queued'], 'the answer changed shape: ' || got::text);
  q := pg_temp.row_of(boss_move_queue('mp-boss', pg_temp.mv('{"place": null}'), null, m));
  perform pg_temp.expect(q.place is null and q.place_dropped is null, 'a null place: ' || pg_temp.dropped(q));
  q := pg_temp.row_of(boss_move_queue('mp-boss', pg_temp.mv('{"place": ""}'), null, m));
  perform pg_temp.expect(q.place is null and q.place_dropped is null, 'a blank place: ' || pg_temp.dropped(q));
  q := pg_temp.row_of(boss_move_queue('mp-boss', pg_temp.mv('{"place": "   "}'), null, m));
  perform pg_temp.expect(q.place is null and q.place_dropped is null, 'a place of spaces: ' || pg_temp.dropped(q));

  -- A thread that takes a move is the place.
  got := boss_move_queue('mp-boss', pg_temp.mv(jsonb_build_object('place', open_thread::text)), null, m);
  q := pg_temp.row_of(got);
  perform pg_temp.expect((got ->> 'queued')::boolean and q.place = open_thread and q.place_dropped is null, 'a place that takes a move: ' || got::text || ' ' || coalesce(q.place::text, 'null') || ' ' || pg_temp.dropped(q));
  perform pg_temp.expect(q.kind = 'setRule' and q.staff = 'mp-boss' and q.meeting = m and q.why = 'Shouting.', 'the rest of the row is the move''s');

  -- A place that is no uuid, a thread that does not exist and one on the staff's board are dropped, and the move is queued all the same.
  got := boss_move_queue('mp-boss', pg_temp.mv('{"place": "the general thread"}'), null, m);
  q := pg_temp.row_of(got);
  perform pg_temp.expect((got ->> 'queued')::boolean and q.place is null and q.place_dropped = 'that is not a thread', 'a place that is no uuid: ' || got::text || ' ' || pg_temp.dropped(q));
  got := boss_move_queue('mp-boss', pg_temp.mv(jsonb_build_object('place', ghost::text)), null, m);
  q := pg_temp.row_of(got);
  perform pg_temp.expect((got ->> 'queued')::boolean and q.place is null and q.place_dropped = 'that thread does not exist', 'a thread that does not exist: ' || got::text || ' ' || pg_temp.dropped(q));
  got := boss_move_queue('mp-boss', pg_temp.mv(jsonb_build_object('place', sys::text)), null, m);
  q := pg_temp.row_of(got);
  perform pg_temp.expect((got ->> 'queued')::boolean and q.place is null and q.place_dropped = 'that thread is on the staff''s board', 'a thread on the staff''s board: ' || got::text || ' ' || pg_temp.dropped(q));

  -- A retry of the same cause finds the row it made, as before, and the second place does not replace the first.
  c := pg_temp.cause('retry');
  got := boss_move_queue('mp-boss', pg_temp.mv(jsonb_build_object('place', open_thread::text)), c, m);
  q := pg_temp.row_of(got);
  got := boss_move_queue('mp-boss', pg_temp.mv(jsonb_build_object('place', pg_temp.thread_on('mp-games', 'Another thread')::text)), c, m);
  perform pg_temp.expect((got ->> 'existing')::boolean and (got ->> 'move')::bigint = q.id and (select count(*) from queued_moves where cause_act = c) = 1, 'a retry queued twice: ' || got::text);
  perform pg_temp.expect((select place from queued_moves where id = q.id) = open_thread, 'a retry changed the first place');
end $$;

-- ---- 3. A Mod's move (apply_mod_move) ----
do $$
declare
  open_thread uuid := pg_temp.thread_on('mp-games', 'Mod place thread');
  sys uuid := pg_temp.sys_thread('Mod system thread');
  got jsonb;
  q queued_moves%rowtype;
begin
  got := apply_mod_move('mp-m1', pg_temp.mv(jsonb_build_object('place', open_thread::text)), pg_temp.cause('mod one'));
  q := pg_temp.row_of(got);
  perform pg_temp.expect((got ->> 'queued')::boolean and q.staff = 'mp-m1' and q.place = open_thread and q.place_dropped is null, 'a Mod''s move with a place: ' || got::text || ' ' || pg_temp.dropped(q));
  got := apply_mod_move('mp-m1', pg_temp.mv('{"place": "somewhere"}'), pg_temp.cause('mod two'));
  q := pg_temp.row_of(got);
  perform pg_temp.expect((got ->> 'queued')::boolean and q.place is null and q.place_dropped = 'that is not a thread', 'a Mod''s place that is no uuid: ' || got::text || ' ' || pg_temp.dropped(q));
  got := apply_mod_move('mp-m1', pg_temp.mv(jsonb_build_object('place', sys::text)), pg_temp.cause('mod three'));
  q := pg_temp.row_of(got);
  perform pg_temp.expect((got ->> 'queued')::boolean and q.place is null and q.place_dropped = 'that thread is on the staff''s board', 'a Mod''s place on the staff''s board: ' || got::text || ' ' || pg_temp.dropped(q));
end $$;

-- ---- 4. The meeting: moves, a nameSuccessor, a bundle, and a request's move ----
do $$
declare
  open_thread uuid := pg_temp.thread_on('mp-games', 'Meeting place thread');
  other_thread uuid := pg_temp.thread_on('mp-games', 'Meeting other thread');
  sys uuid := pg_temp.sys_thread('Meeting system thread');
  m bigint := pg_temp.newm();
  r jsonb;
  q queued_moves%rowtype;
  rows queued_moves[];
begin
  r := pg_temp.apply(jsonb_build_array(
      pg_temp.mv(jsonb_build_object('place', open_thread::text)),
      pg_temp.mv(),
      pg_temp.mv('{"place": "nonsense"}'),
      pg_temp.mv(jsonb_build_object('place', sys::text)),
      jsonb_build_object('kind', 'nameSuccessor', 'params', jsonb_build_object('boss', 'mp-m2'), 'why', 'Time.', 'place', open_thread::text)), '[]', '[]', '[]', m);
  perform pg_temp.expect(r ->> 'status' = 'applied', 'the meeting did not apply: ' || r::text);
  rows := array(select w from pg_temp.rows_of(m) w);
  perform pg_temp.expect(cardinality(rows) = 5, 'the meeting queued ' || cardinality(rows) || ' moves, not 5: ' || r::text);
  perform pg_temp.expect(rows[1].place = open_thread and rows[1].place_dropped is null, 'a move with a place: ' || pg_temp.dropped(rows[1]));
  perform pg_temp.expect(rows[2].place is null and rows[2].place_dropped is null, 'a move with no place: ' || pg_temp.dropped(rows[2]));
  perform pg_temp.expect(rows[3].place is null and rows[3].place_dropped = 'that is not a thread', 'a place that is no uuid: ' || pg_temp.dropped(rows[3]));
  perform pg_temp.expect(rows[4].place is null and rows[4].place_dropped = 'that thread is on the staff''s board', 'a place on the staff''s board: ' || pg_temp.dropped(rows[4]));
  perform pg_temp.expect(rows[5].kind = 'nameSuccessor' and rows[5].place is null and rows[5].place_dropped = 'this move is announced on the staff''s board', 'a nameSuccessor with a place: ' || rows[5].kind || ' ' || pg_temp.dropped(rows[5]));
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(r) k) @> array['status', 'queued'] or r ? 'status', 'the answer lost its status');

  -- A bundle's place applies to every part of it.
  m := pg_temp.newm();
  r := pg_temp.apply('[]', jsonb_build_array(jsonb_build_object('name', 'Two rules', 'beat', null, 'place', other_thread::text, 'parts', jsonb_build_array(
      pg_temp.mv('{"go_live_at": null}'), pg_temp.mv('{"go_live_at": null}')))), '[]', '[]', m);
  rows := array(select w from pg_temp.rows_of(m) w);
  perform pg_temp.expect(cardinality(rows) = 2 and rows[1].bundle is not null and rows[1].bundle = rows[2].bundle, 'the bundle was not queued as two parts: ' || r::text);
  perform pg_temp.expect(rows[1].place = other_thread and rows[2].place = other_thread and rows[1].place_dropped is null and rows[2].place_dropped is null,
    'the bundle''s place did not reach every part: ' || coalesce(rows[1].place::text, 'null') || ' ' || coalesce(rows[2].place::text, 'null'));
  -- A bundle that names a thread that will not take it has every part dropped, with the words.
  m := pg_temp.newm();
  r := pg_temp.apply('[]', jsonb_build_array(jsonb_build_object('name', 'Staff rules', 'beat', null, 'place', sys::text, 'parts', jsonb_build_array(pg_temp.mv(), pg_temp.mv()))), '[]', '[]', m);
  rows := array(select w from pg_temp.rows_of(m) w);
  perform pg_temp.expect(cardinality(rows) = 2 and rows[1].place is null and rows[2].place is null and rows[1].place_dropped = 'that thread is on the staff''s board' and rows[2].place_dropped = 'that thread is on the staff''s board',
    'the bundle''s refused place was not dropped from every part: ' || pg_temp.dropped(rows[1]) || ' ' || pg_temp.dropped(rows[2]));
  -- A bundle with no place is as before.
  m := pg_temp.newm();
  r := pg_temp.apply('[]', jsonb_build_array(jsonb_build_object('name', 'Plain rules', 'beat', null, 'parts', jsonb_build_array(pg_temp.mv(), pg_temp.mv()))), '[]', '[]', m);
  rows := array(select w from pg_temp.rows_of(m) w);
  perform pg_temp.expect(cardinality(rows) = 2 and rows[1].place is null and rows[1].place_dropped is null and rows[2].place is null and rows[2].place_dropped is null, 'a bundle with no place: ' || pg_temp.dropped(rows[1]));
end $$;

-- A request's move: the Boss rules fulfill on a request waiting in a thread, the move carrying a place.
do $$
declare
  t uuid := pg_temp.thread_on('mp-games', 'Request thread');
  ask uuid;
  p0 uuid;
  tn uuid;
  rid bigint;
  rid2 bigint;
  ask2 uuid;
  tn2 uuid;
  m bigint := pg_temp.newm();
  r jsonb;
  open_thread uuid := pg_temp.thread_on('mp-games', 'Where the request goes');
  sys uuid := pg_temp.sys_thread('Where the request must not go');
begin
  p0 := (write_staff_act('mp-m1', 'post', t, null, '{"body": "Staff opener."}') ->> 'id')::uuid;
  ask := tests.act(pg_temp.poster(), 'post', t, '{"body": "Please do something."}', p0);
  tn := (write_staff_act('mp-m1', 'post', t, ask, '{"body": "Turn reply."}') ->> 'id')::uuid;
  insert into staff_requests (request_act, thread, asker, staff, turn_act, ruling, office) values (ask, t, pg_temp.poster(), 'mp-m1', tn, 'confer', 'mod') returning id into rid;
  ask2 := tests.act(pg_temp.poster(), 'post', t, '{"body": "Please do another thing."}', p0);
  tn2 := (write_staff_act('mp-m1', 'post', t, ask2, '{"body": "Turn reply again."}') ->> 'id')::uuid;
  insert into staff_requests (request_act, thread, asker, staff, turn_act, ruling, office) values (ask2, t, pg_temp.poster(), 'mp-m1', tn2, 'confer', 'mod') returning id into rid2;
  r := pg_temp.apply('[]', '[]', '[]', jsonb_build_array(
    jsonb_build_object('id', rid, 'ruling', 'fulfill', 'move', pg_temp.mv(jsonb_build_object('place', open_thread::text)), 'line', 'Done.'),
    jsonb_build_object('id', rid2, 'ruling', 'fulfill', 'move', pg_temp.mv(jsonb_build_object('place', sys::text)), 'line', 'Done too.')), m);
  perform pg_temp.expect(jsonb_array_length(r -> 'requests') = 2 and not exists (select 1 from jsonb_array_elements(r -> 'requests') e where e ->> 'ruling' <> 'fulfill'), 'the requests were not both fulfilled: ' || (r -> 'requests')::text);
  perform pg_temp.expect((select place from queued_moves where cause_act = ask) = open_thread and (select place_dropped from queued_moves where cause_act = ask) is null,
    'a request''s move did not carry its place: ' || coalesce((select place::text from queued_moves where cause_act = ask), 'no row'));
  perform pg_temp.expect((select place from queued_moves where cause_act = ask2) is null and (select place_dropped from queued_moves where cause_act = ask2) = 'that thread is on the staff''s board',
    'a request''s refused place was not dropped: ' || coalesce((select place_dropped from queued_moves where cause_act = ask2), 'no row'));
end $$;

-- ---- 5. The landing ----
-- A move waiting to land, as a meeting queued it, with a place (or the words for one dropped) and a bundle if given; live a minute ago. Answers its id.
create function pg_temp.queue(place_ uuid default null, dropped_ text default null, bundle_ uuid default null, at_ timestamptz default null) returns bigint language plpgsql as $$
declare
  m bigint;
  q bigint;
begin
  insert into meetings (started_at, slot, finished_at, outcome) values (now(), clock_timestamp(), now(), 'ok') returning id into m;
  insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural, bundle, bundle_name, place, place_dropped)
  values (m, 'mp-boss', 'setRule', (pg_temp.mv() -> 'params'), null, 'because', coalesce(at_, now() - interval '1 minute'), coalesce(at_, now() - interval '1 minute') + interval '3 days', false, bundle_,
    case when bundle_ is not null then 'The Test Bundle' end, place_, dropped_) returning id into q;
  return q;
end $$;
create function pg_temp.landed_in(q bigint) returns uuid language sql as $$ select a.thread from queued_moves m join acts a on a.id = m.landed_act where m.id = q $$;
create function pg_temp.staff_threads() returns bigint language sql as $$ select count(*) from threads where staff_placed $$;
create function pg_temp.qrow(q bigint) returns queued_moves language sql as $$ select * from queued_moves where id = q $$;

do $$
declare
  open_thread uuid := pg_temp.thread_on('mp-games', 'Landing thread');
  q_place bigint;
  q_none bigint;
  q_old bigint;
  before_threads bigint;
  row_ queued_moves%rowtype;
  act_ acts%rowtype;
begin
  -- Everything the earlier sections queued is due now; land it first, so that the counts below are of this section's rows alone.
  perform system_tick();
  q_place := pg_temp.queue(open_thread);
  q_none := pg_temp.queue();
  q_old := pg_temp.queue(null, null);
  before_threads := pg_temp.staff_threads();
  perform system_tick();
  perform pg_temp.expect(pg_temp.landed_in(q_place) = open_thread, 'a move with a place landed in ' || coalesce(pg_temp.landed_in(q_place)::text, 'no thread') || ', not in its place');
  select * into act_ from acts where id = (pg_temp.qrow(q_place)).landed_act;
  perform pg_temp.expect(act_.kind = 'move' and act_.payload ->> 'kind' = 'setRule', 'the Act in the place is not the move: ' || act_.kind || ' ' || (act_.payload ->> 'kind'));
  perform pg_temp.expect((select c.staff from characters c where c.id = act_.character) = 'mp-boss', 'the Act in the place is not the Boss''s');
  perform pg_temp.expect((pg_temp.qrow(q_place)).failed_at is null and (pg_temp.qrow(q_place)).failure is null, 'a move that landed in its place says it failed: ' || coalesce((pg_temp.qrow(q_place)).failure, ''));
  perform pg_temp.expect(pg_temp.landed_in(q_none) is not null and pg_temp.landed_in(q_old) is not null, 'a move with no place did not land');
  perform pg_temp.expect(pg_temp.landed_in(q_none) <> open_thread and (select t.staff_placed from threads t where t.id = pg_temp.landed_in(q_none)), 'a move with no place did not land in a staff thread of its own');
  perform pg_temp.expect((pg_temp.qrow(q_none)).failed_at is null and (pg_temp.qrow(q_old)).failure is null, 'a move with no place says it failed');
  -- Two staff threads for the two moves with no place, and none for the one with a place: the place's landing opens no thread to leave empty.
  perform pg_temp.expect(pg_temp.staff_threads() - before_threads = 2, 'the tick opened ' || (pg_temp.staff_threads() - before_threads) || ' staff threads for two moves of their own and one in a place');
  perform pg_temp.expect((select count(*) from acts where thread = open_thread and kind = 'move') = 1, 'the place holds more than the one move');
end $$;

-- A thread that would not take the move: one on the staff's board by now (the queue let it through when it was a player's), one the write itself refuses.
do $$
declare
  sys uuid := pg_temp.sys_thread('Landing system thread');
  q_sys bigint;
  q_gone bigint;
  q_fail bigint;
  q_closed bigint;
  boom uuid := pg_temp.thread_on('mp-games', 'A thread that refuses a move');
  before_threads bigint;
  why text;
  long text := repeat('boom ', 100);
  closed uuid;
  closed_thread uuid;
  made uuid;
  seed_thread uuid;
begin
  q_sys := pg_temp.queue(sys);
  q_fail := pg_temp.queue(boom);
  -- A write the thread's own rule refuses, raised by a trigger planted for it: the error's message is the reason, cut to 300 characters.
  execute 'create function public.mp_refuse() returns trigger language plpgsql as ' || quote_literal(
    'begin if new.thread = ' || quote_literal(boom) || '::uuid and new.kind = ''move'' then raise exception ''%'', ' || quote_literal(long) || '; end if; return new; end');
  create trigger mp_refuse before insert on acts for each row execute function public.mp_refuse();
  before_threads := pg_temp.staff_threads();
  perform system_tick();
  drop trigger mp_refuse on acts;

  perform pg_temp.expect(pg_temp.landed_in(q_sys) is not null and pg_temp.landed_in(q_sys) <> sys and (select t.staff_placed from threads t where t.id = pg_temp.landed_in(q_sys)),
    'a move whose thread is now the staff''s did not land in a staff thread of its own');
  why := (pg_temp.qrow(q_sys)).failure;
  perform pg_temp.expect(why = 'landed in a thread of its own: its chosen thread would not take it (that thread is on the staff''s board)' and (pg_temp.qrow(q_sys)).failed_at is not null, 'the row says: ' || coalesce(why, 'nothing'));
  perform pg_temp.expect((select count(*) from acts where thread = sys and kind = 'move') = 0, 'a move was written in the staff''s thread it was refused');

  perform pg_temp.expect(pg_temp.landed_in(q_fail) is not null and pg_temp.landed_in(q_fail) <> boom and (select t.staff_placed from threads t where t.id = pg_temp.landed_in(q_fail)), 'a move whose write was refused did not land in a thread of its own');
  why := (pg_temp.qrow(q_fail)).failure;
  perform pg_temp.expect(why = 'landed in a thread of its own: its chosen thread would not take it (' || left(long, 300) || ')' and char_length(why) <= 500, 'the row says: ' || coalesce(left(why, 120), 'nothing') || ' (' || coalesce(char_length(why), 0) || ' characters)');
  perform pg_temp.expect((select count(*) from acts where thread = boom and kind = 'move') = 0, 'the refused thread holds the move');
  -- One thread for each of the two, and no empty one left by the failed write.
  perform pg_temp.expect(pg_temp.staff_threads() - before_threads = 2, 'the tick opened ' || (pg_temp.staff_threads() - before_threads) || ' staff threads for two moves of their own');
  perform pg_temp.expect(not exists (select 1 from threads t where t.staff_placed and not exists (select 1 from acts a where a.thread = t.id) and t.created_at >= now() - interval '1 hour'), 'a staff thread was left with no Act in it');
end $$;

-- A bundle's earlier landed part still decides where the later parts go, whether or not that part landed in a place.
do $$
declare
  x uuid := pg_temp.thread_on('mp-games', 'Bundle place X');
  y uuid := pg_temp.thread_on('mp-games', 'Bundle place Y');
  b1 uuid := gen_random_uuid();
  b2 uuid := gen_random_uuid();
  at_ timestamptz := now() - interval '2 minutes';
  p1 bigint; p2 bigint; r1 bigint; r2 bigint;
begin
  p1 := pg_temp.queue(x, null, b1, at_);
  p2 := pg_temp.queue(y, null, b1, at_ + interval '1 second');
  r1 := pg_temp.queue(null, null, b2, at_);
  r2 := pg_temp.queue(y, null, b2, at_ + interval '1 second');
  perform system_tick();
  perform pg_temp.expect(pg_temp.landed_in(p1) = x, 'the first part of a bundle did not land in its place');
  perform pg_temp.expect(pg_temp.landed_in(p2) = x, 'the second part of a bundle landed in ' || coalesce(pg_temp.landed_in(p2)::text, 'no thread') || ', not with the first');
  perform pg_temp.expect(pg_temp.landed_in(r1) is not null and (select t.staff_placed from threads t where t.id = pg_temp.landed_in(r1)), 'the first part of a bundle with no place did not land in a staff thread');
  perform pg_temp.expect(pg_temp.landed_in(r2) = pg_temp.landed_in(r1), 'a part that names a place went to ' || coalesce(pg_temp.landed_in(r2)::text, 'no thread') || ' and not with the part that landed before it');
end $$;

-- A move that landed in a player's thread is a move Act there like any other: it ends there.
do $$
declare
  t uuid := pg_temp.thread_on('mp-games', 'Ending thread');
  q bigint := pg_temp.queue(t);
  act uuid;
  ended jsonb;
begin
  perform system_tick();
  act := (pg_temp.qrow(q)).landed_act;
  perform pg_temp.expect(act is not null and (select a.thread from acts a where a.id = act) = t, 'the move did not land in the thread');
  ended := end_move(act, 'reversed', 'test');
  perform pg_temp.expect((ended ->> 'ended')::boolean and exists (select 1 from acts e where e.kind = 'move_end' and e.target_act_id = act and e.thread = t), 'the move''s end was not written in the move''s thread: ' || ended::text);
end $$;

-- A thread on a closed board is carried to an open one by thread_place, which the refusal asks ("its board now"), so it takes a move there. The words for a closed board are reached only where thread_place finds no open
-- board to carry it to, which a board that is closed leaves no way to set up here (a board's maker never changes), so they are not asserted.
do $$
declare
  made uuid;
  seed_thread uuid := tests.thread('Mp closed seed');
  closed_thread uuid;
begin
  insert into move_kinds (key, structural, shapes_board, lasting) values ('createBoard', true, true, true) on conflict (key) do update set lasting = true;
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into acts (character, kind, thread, payload) values ((select id from characters where staff = 'mp-boss'), 'move', seed_thread, jsonb_build_object('kind', 'createBoard', 'params', '{}'::jsonb, 'body', 'landed')) returning id into made;
  perform set_config('kayfabb.staff_writer', '', true);
  insert into boards (slug, name, created_by_act) values ('mp-closed', 'Closed Place Board', made);
  closed_thread := pg_temp.thread_on('mp-closed', 'On a closed board');
  perform set_config('kayfabb.move_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'move_end', seed_thread, made, jsonb_build_object('why', 'reversed', 'by', 'test'));
  perform set_config('kayfabb.move_end_writer', '', true);
  perform pg_temp.expect(not board_is_open(pg_temp.board('mp-closed')) and board_is_open(thread_place(closed_thread)), 'the fixture is wrong: mp-closed should be closed and its thread carried to an open board');
  perform pg_temp.expect(move_place_refusal(closed_thread) is null, 'a thread on a closed board, carried to an open one, was answered ' || coalesce(move_place_refusal(closed_thread), 'null'));
end $$;
