-- Move places, the builder's tests (docs/plans/2026-12-18-move-places-plan.md, Task 1; boundary supabase/migrations/0496_move_places.sql): what the acceptance test beside it does not reach.
-- One file, one case: it raises an exception when a check fails. The world is the acceptance test's (a Boss mp-boss, Mod mp-m1 with an order on mp-games, one player).
--
-- 1. move_place_read, the one reading of a place: its grants, a JSON null, a blank, spaces, a number, a boolean, an object and an array, a uuid in capitals, an announced move with and without a place.
-- 2. The queues: a place in capitals is the thread; a nameSuccessor's place is dropped as announced; a move the queue refuses reads no place and is answered as before; a Mod's place in capitals.
-- 3. The tick: a place that will not take a move costs the move none of its other effects (the tick counts it landed, not failed); a bundle whose first part fell back to a thread of its own keeps its later parts there;
--    a place that takes the move leaves the row with no failure.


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

-- ---- 1. move_place_read ----
do $$
declare
  open_thread uuid := pg_temp.thread_on('mp-games', 'Read thread');
  sys uuid := pg_temp.sys_thread('Read system thread');
  r record;
begin
  perform pg_temp.expect(has_function_privilege('service_role', 'move_place_read(jsonb, boolean)', 'execute')
    and not has_function_privilege('anon', 'move_place_read(jsonb, boolean)', 'execute') and not has_function_privilege('authenticated', 'move_place_read(jsonb, boolean)', 'execute'), 'move_place_read is not the service role''s alone');
  perform pg_temp.expect((select p.prosecdef and p.proconfig @> array['search_path=public, pg_temp'] from pg_proc p where p.proname = 'move_place_read'), 'move_place_read is not security definer with its search_path pinned');
  perform pg_temp.expect((select p.prosecdef and p.proconfig @> array['search_path=public, pg_temp'] from pg_proc p where p.proname = 'move_place_refusal'), 'move_place_refusal is not security definer with its search_path pinned');
  -- Absent, JSON null, blank and spaces: neither column, announced or not.
  for r in select * from move_place_read(null, false) loop perform pg_temp.expect(r.place is null and r.dropped is null, 'absent: ' || r::text); end loop;
  for r in select * from move_place_read('null'::jsonb, false) loop perform pg_temp.expect(r.place is null and r.dropped is null, 'json null: ' || r::text); end loop;
  for r in select * from move_place_read('""'::jsonb, true) loop perform pg_temp.expect(r.place is null and r.dropped is null, 'blank and announced: ' || r::text); end loop;
  for r in select * from move_place_read('" \t "'::jsonb, false) loop perform pg_temp.expect(r.place is null and r.dropped is null, 'spaces: ' || r::text); end loop;
  -- Not a string: dropped.
  for r in select * from move_place_read('42'::jsonb, false) loop perform pg_temp.expect(r.place is null and r.dropped = 'that is not a thread', 'a number: ' || r::text); end loop;
  for r in select * from move_place_read('true'::jsonb, false) loop perform pg_temp.expect(r.place is null and r.dropped = 'that is not a thread', 'a boolean: ' || r::text); end loop;
  for r in select * from move_place_read(jsonb_build_object('id', open_thread), false) loop perform pg_temp.expect(r.place is null and r.dropped = 'that is not a thread', 'an object: ' || r::text); end loop;
  for r in select * from move_place_read(jsonb_build_array(open_thread), false) loop perform pg_temp.expect(r.place is null and r.dropped = 'that is not a thread', 'an array: ' || r::text); end loop;
  -- An announced move drops any non-blank place for that, a non-string included.
  for r in select * from move_place_read('42'::jsonb, true) loop perform pg_temp.expect(r.place is null and r.dropped = 'this move is announced on the staff''s board', 'announced number: ' || r::text); end loop;
  for r in select * from move_place_read(jsonb_build_object('id', open_thread), true) loop perform pg_temp.expect(r.place is null and r.dropped = 'this move is announced on the staff''s board', 'announced object: ' || r::text); end loop;
  -- A uuid in capitals is the same thread.
  for r in select * from move_place_read(to_jsonb(upper(open_thread::text)), false) loop perform pg_temp.expect(r.place = open_thread and r.dropped is null, 'capitals: ' || r::text); end loop;
  -- Announced: any place is dropped for that.
  for r in select * from move_place_read(to_jsonb(open_thread::text), true) loop perform pg_temp.expect(r.place is null and r.dropped = 'this move is announced on the staff''s board', 'announced: ' || r::text); end loop;
  -- A refused thread is dropped with the refusal's words, never over 300.
  for r in select * from move_place_read(to_jsonb(sys::text), false) loop perform pg_temp.expect(r.place is null and r.dropped = move_place_refusal(sys) and char_length(r.dropped) between 1 and 300, 'refused: ' || r::text); end loop;
end $$;

-- ---- 2. The queues ----
do $$
declare
  m bigint := pg_temp.newm();
  open_thread uuid := pg_temp.thread_on('mp-games', 'Capitals thread');
  got jsonb;
  q queued_moves%rowtype;
  before_n bigint;
begin
  got := boss_move_queue('mp-boss', pg_temp.mv(jsonb_build_object('place', upper(open_thread::text))), null, m);
  q := pg_temp.row_of(got);
  perform pg_temp.expect((got ->> 'queued')::boolean and q.place = open_thread and q.place_dropped is null, 'the Boss''s place in capitals: ' || got::text || ' ' || pg_temp.dropped(q));
  got := apply_mod_move('mp-m1', pg_temp.mv(jsonb_build_object('place', upper(open_thread::text))), pg_temp.cause('capitals'));
  q := pg_temp.row_of(got);
  perform pg_temp.expect((got ->> 'queued')::boolean and q.place = open_thread and q.place_dropped is null, 'a Mod''s place in capitals: ' || got::text || ' ' || pg_temp.dropped(q));
  q := pg_temp.row_of(boss_move_queue('mp-boss', pg_temp.mv('{"place": 7}'), null, m));
  perform pg_temp.expect(q.place is null and q.place_dropped = 'that is not a thread', 'a number place: ' || pg_temp.dropped(q));

  -- A nameSuccessor with a place is queued (as the real kind, which has no expiry), its place dropped as announced.
  update move_kinds set lasting = true where key = 'nameSuccessor';
  got := boss_move_queue('mp-boss', jsonb_build_object('kind', 'nameSuccessor', 'params', jsonb_build_object('boss', 'mp-m2'), 'why', 'Time.', 'place', open_thread::text), null, m);
  perform pg_temp.expect((got ->> 'queued')::boolean, 'the nameSuccessor was not queued: ' || got::text);
  q := pg_temp.row_of(got);
  perform pg_temp.expect(q.kind = 'nameSuccessor' and q.place is null and q.place_dropped = 'this move is announced on the staff''s board', 'a nameSuccessor''s place: ' || pg_temp.dropped(q));

  -- A nameSuccessor part of a bundle with a place: whether the queue takes such a part at all, its place is not the bundle's.
  declare
    mb bigint := pg_temp.newm();
    rb jsonb;
    prow queued_moves%rowtype;
  begin
    rb := pg_temp.apply('[]', jsonb_build_array(jsonb_build_object('name', 'Succession', 'beat', null, 'place', open_thread::text, 'parts', jsonb_build_array(
      pg_temp.mv(), jsonb_build_object('kind', 'nameSuccessor', 'params', jsonb_build_object('boss', 'mp-m2'), 'why', 'Time.')))), '[]', '[]', mb);
    perform pg_temp.expect((select count(*) from pg_temp.rows_of(mb)) = 2, 'the bundle with a successor part was not queued: ' || rb::text);
    for prow in select * from pg_temp.rows_of(mb) loop
      perform pg_temp.expect(case when prow.kind = 'nameSuccessor' then prow.place is null and prow.place_dropped = 'this move is announced on the staff''s board'
        else prow.place = open_thread and prow.place_dropped is null end, 'a bundle part ' || prow.kind || ': ' || coalesce(prow.place::text, 'null') || ' ' || pg_temp.dropped(prow) || ' ' || rb::text);
    end loop;
  end;

  -- A move the queue refuses (it does not say why) is not queued, whatever its place, and the answer is the one it always gave.
  select count(*) into before_n from queued_moves;
  got := boss_move_queue('mp-boss', pg_temp.mv(jsonb_build_object('place', open_thread::text, 'why', '')), null, m);
  perform pg_temp.expect(got = jsonb_build_object('move', null, 'queued', false, 'reason', 'the move says why') and (select count(*) from queued_moves) = before_n, 'a refused move with a place: ' || got::text);
  got := apply_mod_move('mp-m1', pg_temp.mv(jsonb_build_object('place', open_thread::text, 'why', '')), pg_temp.cause('refused'));
  perform pg_temp.expect(got = jsonb_build_object('move', null, 'queued', false, 'reason', 'the move says why') and (select count(*) from queued_moves) = before_n, 'a Mod''s refused move with a place: ' || got::text);
end $$;

-- ---- 3. The tick ----
create function pg_temp.queue(place_ uuid default null, bundle_ uuid default null, at_ timestamptz default null) returns bigint language plpgsql as $$
declare
  m bigint;
  q bigint;
begin
  insert into meetings (started_at, slot, finished_at, outcome) values (now(), clock_timestamp(), now(), 'ok') returning id into m;
  insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural, bundle, bundle_name, place)
  values (m, 'mp-boss', 'setRule', (pg_temp.mv() -> 'params'), null, 'because', coalesce(at_, now() - interval '1 minute'), coalesce(at_, now() - interval '1 minute') + interval '3 days', false, bundle_,
    case when bundle_ is not null then 'The Test Bundle' end, place_) returning id into q;
  return q;
end $$;
create function pg_temp.landed_in(q bigint) returns uuid language sql as $$ select a.thread from queued_moves m join acts a on a.id = m.landed_act where m.id = q $$;
create function pg_temp.qrow(q bigint) returns queued_moves language sql as $$ select * from queued_moves where id = q $$;
create function pg_temp.staff_threads() returns bigint language sql as $$ select count(*) from threads where staff_placed $$;

do $$
declare
  open_thread uuid := pg_temp.thread_on('mp-games', 'Tick place thread');
  boom uuid := pg_temp.thread_on('mp-games', 'Tick refusing thread');
  b uuid := gen_random_uuid();
  at_ timestamptz := now() - interval '2 minutes';
  q_ok bigint;
  q_fail bigint;
  p1 bigint;
  p2 bigint;
  before_threads bigint;
  ticked jsonb;
begin
  perform system_tick();
  q_ok := pg_temp.queue(open_thread);
  q_fail := pg_temp.queue(boom);
  p1 := pg_temp.queue(boom, b, at_);
  p2 := pg_temp.queue(boom, b, at_ + interval '1 second');
  execute 'create function public.mp_refuse() returns trigger language plpgsql as ' || quote_literal(
    'begin if new.thread = ' || quote_literal(boom) || '::uuid and new.kind = ''move'' then raise exception ''the thread said no''; end if; return new; end');
  create trigger mp_refuse before insert on acts for each row execute function public.mp_refuse();
  before_threads := pg_temp.staff_threads();
  ticked := system_tick();
  drop trigger mp_refuse on acts;

  -- A place that takes the move: no failure on its row.
  perform pg_temp.expect(pg_temp.landed_in(q_ok) = open_thread and (pg_temp.qrow(q_ok)).failed_at is null and (pg_temp.qrow(q_ok)).failure is null, 'a move in a place that took it: ' || coalesce((pg_temp.qrow(q_ok)).failure, 'landed elsewhere'));
  -- The failed writes are the moves' own and cost the tick none of its landings: all four landed, none counted as a failure.
  perform pg_temp.expect((ticked ->> 'landed')::integer = 4 and (ticked ->> 'failed')::integer = 0, 'the tick counted ' || (ticked ->> 'landed') || ' landed and ' || (ticked ->> 'failed') || ' failed: ' || ticked::text);
  perform pg_temp.expect((pg_temp.qrow(q_fail)).landed_act is not null and (pg_temp.qrow(q_fail)).failure = 'landed in a thread of its own: its chosen thread would not take it (the thread said no)', 'the failed place''s row: ' || coalesce((pg_temp.qrow(q_fail)).failure, 'no failure'));
  -- The bundle's first part fell back to a thread of its own, and its second part follows it there and not to the place it names, with nothing to say on its row.
  perform pg_temp.expect(pg_temp.landed_in(p1) is not null and pg_temp.landed_in(p1) <> boom and (select t.staff_placed from threads t where t.id = pg_temp.landed_in(p1)), 'the bundle''s first part did not land in a staff thread of its own');
  perform pg_temp.expect(pg_temp.landed_in(p2) = pg_temp.landed_in(p1), 'the bundle''s second part did not follow the first');
  perform pg_temp.expect((pg_temp.qrow(p1)).failure like 'landed in a thread of its own: its chosen thread would not take it (%' and (pg_temp.qrow(p2)).failure is null, 'the bundle rows: ' || coalesce((pg_temp.qrow(p1)).failure, 'no failure') || ' | ' || coalesce((pg_temp.qrow(p2)).failure, 'no failure'));
  -- One staff thread for the failed single, one for the bundle; the thread that took its move opened none.
  perform pg_temp.expect(pg_temp.staff_threads() - before_threads = 2, 'the tick opened ' || (pg_temp.staff_threads() - before_threads) || ' staff threads for two things that fell back and one that did not');
  perform pg_temp.expect((select count(*) from acts where kind = 'move' and id in (select landed_act from queued_moves where id in (q_ok, q_fail, p1, p2))) = 4, 'the four moves do not have four Acts');
  perform pg_temp.expect((system_tick() ->> 'landed')::integer = 0, 'a second tick landed something again');
end $$;

-- A fallback that itself fails: the place refuses and so does every move Act write. The move is counted failed and stays due, its row says the error, no staff thread is left behind, and a later tick lands it.
do $$
declare
  boom uuid := pg_temp.thread_on('mp-games', 'Double refusing thread');
  q bigint;
  before_threads bigint;
  ticked jsonb;
begin
  perform system_tick();
  q := pg_temp.queue(boom);
  execute 'create function public.mp_refuse_all() returns trigger language plpgsql as ' || quote_literal('begin if new.kind = ''move'' then raise exception ''nobody lands''; end if; return new; end');
  create trigger mp_refuse_all before insert on acts for each row execute function public.mp_refuse_all();
  before_threads := pg_temp.staff_threads();
  ticked := system_tick();
  drop trigger mp_refuse_all on acts;
  perform pg_temp.expect((ticked ->> 'failed')::integer = 1 and (ticked ->> 'landed')::integer = 0, 'the tick counted ' || (ticked ->> 'landed') || ' landed and ' || (ticked ->> 'failed') || ' failed: ' || ticked::text);
  perform pg_temp.expect((pg_temp.qrow(q)).landed_act is null and (pg_temp.qrow(q)).failed_at is not null and (pg_temp.qrow(q)).failure like 'nobody lands (%', 'the row says: ' || coalesce((pg_temp.qrow(q)).failure, 'nothing'));
  perform pg_temp.expect(pg_temp.staff_threads() = before_threads, 'the failed move left ' || (pg_temp.staff_threads() - before_threads) || ' staff threads behind');
  ticked := system_tick();
  perform pg_temp.expect((ticked ->> 'landed')::integer = 1 and (pg_temp.qrow(q)).landed_act is not null, 'a later tick did not land the move: ' || ticked::text);
  -- The place takes it now that the trigger is gone, and says nothing of the earlier failure's cause as a landing in a thread of its own.
  perform pg_temp.expect(pg_temp.landed_in(q) = boom, 'the move landed in ' || coalesce(pg_temp.landed_in(q)::text, 'no thread') || ', not in its place');
end $$;
