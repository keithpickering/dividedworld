-- Staff pitches, the builder's own tests (docs/plans/2026-12-18-staff-pitches-plan.md, Task 3). The acceptance file beside this one (0495-staff-pitches.acceptance.sql)
-- holds the Spec's cases; this file holds what the build added on top of them: the one-way state held by the database and not only by the functions, the table's
-- grants by column, what apply_meeting still answers beside `pitch`, the shapes of the part's return, a refusal for a pitch that is no object, an unknown pitch's
-- id, and that apply_meeting, staff_notes_recent and setting_pool still do what they did.
--
-- Personas: pb-boss (the open season's Boss), pb-mod (a Mod), pb-mem (a member: no office row), pb-bench (benched).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

create temp sequence pb_slots;
create function pg_temp.newm() returns bigint language sql as $$
  select (begin_meeting('2032-03-01T00:00:00Z'::timestamptz + nextval('pb_slots') * interval '1 hour') ->> 'meeting')::bigint
$$;

create function pg_temp.apply(m bigint, extra jsonb default '{}') returns jsonb language sql as $$
  select apply_meeting(m, jsonb_build_object('boss', 'pb-boss', 'weekly_moves', 0, 'bank_cap', 10, 'moves', '[]'::jsonb, 'orders', '[]'::jsonb, 'record', '{}'::jsonb) || extra)
$$;

do $$
declare
  ann uuid := tests.account('pb-ann');
begin
  perform tests.character(ann, 'Pb Ann');
  insert into characters (name, staff, staff_kind, debuted_at) values
    ('Pb Boss', 'pb-boss', 'persona', now()), ('Pb Mod', 'pb-mod', 'persona', now()), ('Pb Member', 'pb-mem', 'persona', now()), ('Pb Bench', 'pb-bench', 'persona', now());
  insert into staff_offices (staff, office, cause) values ('pb-mod', 'mod', 'admin'), ('pb-bench', 'benched', 'admin');
  insert into settings (key, value) values ('structuralHoldHours', '24') on conflict (key) do update set value = excluded.value;
  insert into settings (key, value) values ('modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 2, 'most', 12), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
    'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 60, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
    'cap', jsonb_build_object('punishments', 3, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15, 'concessionsPerDay', 60, 'concessionWriteMinutes', 15))
    on conflict (key) do update set value = excluded.value;
  update seasons set boss = 'pb-boss' where ends_at is null;
  insert into move_bank (staff, balance, as_of) values ('pb-boss', 20, now());
  insert into settings (key, value) values ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8,
    "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2},
    "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}},
    "turns": {"waitHours": 48, "perThread": 2, "perSession": 4}, "charsPerDay": 780000, "readMost": 40000, "chatterCron": "37 17 * * *", "pitchesWeekly": 3}')
  on conflict (key) do update set value = excluded.value;
end $$;

-- ---- The table: one-way state held by the database, columns granted to the digest role by column ----
do $$
declare
  m bigint := pg_temp.newm();
  p bigint;
  th uuid := tests.thread('Pb thread');
  po uuid := tests.post((select id from characters where name = 'Pb Ann'), th, 'A post.');
  th2 uuid := tests.thread('Pb thread two');
begin
  insert into staff_pitches (meeting, staff, board, subject) values (m, 'pb-mem', '', 'Held') returning id into p;
  -- An open row may not be given a thread without a state, nor end without a state.
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set ended_at = now() where id = %s', p)) is not null, 'an open pitch got an ended_at and kept its state');
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set meeting = %s where id = %s', pg_temp.newm(), p)) is not null, 'a pitch moved to another meeting');
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set interest = ''x'', source_kind = ''feed'', source_text = ''y'' where id = %s', p)) is not null, 'a pitch''s interest and source were changed');
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set state = ''written'', thread = %L, post = %L, ended_at = now() where id = %s', th, po, p)) is null, 'an open pitch could not become written');
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set thread = %L where id = %s', th2, p)) is not null, 'a written pitch''s thread was changed');
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set state = ''lapsed'', why = ''x'', thread = null, post = null where id = %s', p)) is not null, 'a written pitch became lapsed');
  -- The digest role reads the columns it needs and not the pitch's source or meeting.
  perform pg_temp.expect(has_column_privilege('kayfabb_digest', 'staff_pitches', 'subject', 'select') and has_column_privilege('kayfabb_digest', 'staff_pitches', 'why', 'select'), 'the digest role cannot read a pitch''s subject and why');
  perform pg_temp.expect(not has_column_privilege('kayfabb_digest', 'staff_pitches', 'source_text', 'select') and not has_column_privilege('kayfabb_digest', 'staff_pitches', 'meeting', 'select'),
    'the digest role reads a column of staff_pitches it does not need');
end $$;

-- ---- apply_meeting still answers what it answered, with `pitch` beside it ----
do $$
declare
  m bigint := pg_temp.newm();
  r jsonb;
  keys text[];
begin
  r := pg_temp.apply(m, jsonb_build_object('pitch', jsonb_build_object('staff', 'pb-mem', 'board', '', 'subject', 'Kept beside', 'interest', '', 'source_kind', null, 'source_text', null)));
  select array_agg(k order by k) into keys from jsonb_object_keys(r) k;
  perform pg_temp.expect(r ->> 'status' = 'applied' and r ->> 'pitch' = 'stored' and keys @> array['status', 'meeting', 'queued', 'beats_played', 'bank_before', 'bank_after', 'returned', 'handed', 'requests', 'pitch'],
    'apply_meeting''s answer lost a key or has no pitch: ' || r::text);
  -- A pitch that is no object, or names no persona, is refused in words, and no row is written.
  m := pg_temp.newm();
  r := pg_temp.apply(m, '{"pitch": "a thread please"}');
  perform pg_temp.expect(r ->> 'pitch' like 'refused: %' and not exists (select 1 from staff_pitches where meeting = m), 'a pitch that is no object was not refused: ' || r::text);
  m := pg_temp.newm();
  r := pg_temp.apply(m, '{"pitch": {"subject": "No staff key"}}');
  perform pg_temp.expect(r ->> 'pitch' like 'refused: %' and not exists (select 1 from staff_pitches where meeting = m), 'a pitch with no staff was not refused: ' || r::text);
  m := pg_temp.newm();
  r := pg_temp.apply(m, '{"pitch": {"staff": 7, "subject": "Staff is a number"}}');
  perform pg_temp.expect(r ->> 'pitch' like 'refused: %' and not exists (select 1 from staff_pitches where meeting = m), 'a pitch whose staff is a number was not refused: ' || r::text);
  m := pg_temp.newm();
  r := pg_temp.apply(m, '{"pitch": {"staff": "pb-mem", "subject": 12}}');
  perform pg_temp.expect(r ->> 'pitch' like 'refused: %' and not exists (select 1 from staff_pitches where meeting = m), 'a pitch whose subject is a number was not refused: ' || r::text);
  -- Refused in plain words: the benched persona's refusal says why, not only that.
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', jsonb_build_object('staff', 'pb-bench', 'subject', 'Benched')));
  perform pg_temp.expect(r ->> 'pitch' ~ 'refused: .*(staff|persona|office)', 'the refusal does not name the persona''s office: ' || r::text);
  -- A refused pitch still lapses the open one of an earlier meeting: the lapse comes before the checks.
  m := pg_temp.newm();
  perform pg_temp.apply(m, jsonb_build_object('pitch', jsonb_build_object('staff', 'pb-mod', 'subject', 'Waiting')));
  perform pg_temp.apply(pg_temp.newm(), jsonb_build_object('pitch', jsonb_build_object('staff', 'pb-bench', 'subject', 'Refused')));
  perform pg_temp.expect((select state from staff_pitches where meeting = m) = 'lapsed', 'a refused pitch did not lapse the earlier open one');
end $$;

-- ---- The writers: an id that is not there, and the pitch's thread is the post's thread ----
do $$
declare
  p bigint;
  r jsonb;
  s text;
begin
  s := pg_temp.coded('select pass_pitch(-1, ''x'')');
  perform pg_temp.expect(s is not null and s not like '00000%', 'a pitch that is not there was passed');
  s := pg_temp.coded('select drop_pitch(-1, ''x'')');
  perform pg_temp.expect(s is not null, 'a pitch that is not there was dropped');
  s := pg_temp.coded('select write_pitch_thread(-1, ''A title'', ''Words.'')');
  perform pg_temp.expect(s is not null, 'a pitch that is not there was written');
  insert into staff_pitches (meeting, staff, board, subject) values (pg_temp.newm(), 'pb-mod', 'general', 'A Mod''s thread') returning id into p;
  r := write_pitch_thread(p, 'A Mod''s thread', 'Words.');
  perform pg_temp.expect(r ->> 'status' = 'written' and (select a.thread from acts a where a.id = (r -> 'act' ->> 'id')::uuid) = (r -> 'thread' ->> 'id')::uuid
    and (select sp.post from staff_pitches sp where sp.id = p) = (r -> 'act' ->> 'id')::uuid, 'the written pitch''s post is not the thread''s first post: ' || r::text);
  perform pg_temp.expect((select a.seq from acts a where a.id = (r -> 'act' ->> 'id')::uuid) = 1, 'the pitch''s post is not the first of its thread');
end $$;

-- ---- digest_pitches: the part's shape, as the other parts have it, and the role that answers ----
do $$
declare
  r jsonb;
begin
  r := digest_pitches(now() - interval '7 days', now() + interval '1 minute');
  perform pg_temp.expect(jsonb_typeof(r) = 'object' and jsonb_typeof(r -> 'list') = 'array' and r -> 'named' = '[]'::jsonb, 'digest_pitches is not {list, named: []} as the other parts are: ' || r::text);
  perform pg_temp.expect((select pg_get_userbyid(p.proowner) from pg_proc p where p.oid = 'digest_pitches(timestamptz, timestamptz)'::regprocedure) = 'kayfabb_digest', 'digest_pitches is not owned by kayfabb_digest');
  perform pg_temp.expect(jsonb_array_length(r -> 'list') >= 1, 'digest_pitches lists none of the pitches this file made');
  perform pg_temp.expect(pg_temp.coded('select digest_pitches(now(), now() - interval ''1 day'')') like '22023%', 'a window that ends before it starts was not refused');
end $$;

-- ---- The three redefined functions still do what they did ----
do $$
declare
  good jsonb := (select value from settings where key = 'pool');
begin
  perform pg_temp.expect(setting_pool(good) is null, 'the pool row of this file is refused: ' || coalesce(setting_pool(good), ''));
  perform pg_temp.expect(setting_pool(good || '{"readMost": 10}') is not null, 'a readMost below 1,000 was accepted');
  perform pg_temp.expect(setting_pool(good || '{"notesRead": 0}') is not null, 'a notesRead of 0 was accepted');
  perform pg_temp.expect(setting_pool(good || '{"pitchesWeekly": 7.0}') is null, 'a whole 7.0 was refused');
  perform pg_temp.expect(staff_notes_recent('pb-nobody', null, 5) = '[]'::jsonb, 'a persona with nothing has notes');
  perform pg_temp.expect(staff_notes_recent('pb-mem', null, -1) = '[]'::jsonb, 'most below 0 is not an empty list');
  perform pg_temp.expect(has_function_privilege('service_role', 'staff_notes_recent(text, timestamptz, integer)', 'execute') and not has_function_privilege('authenticated', 'staff_notes_recent(text, timestamptz, integer)', 'execute'),
    'staff_notes_recent lost its grants');
  perform pg_temp.expect(has_function_privilege('service_role', 'apply_meeting(bigint, jsonb)', 'execute') and not has_function_privilege('authenticated', 'apply_meeting(bigint, jsonb)', 'execute'), 'apply_meeting lost its grants');
end $$;

-- ---- The one-way trigger holds every word of a pitch against the statement that ends it (the quality review's breaks) ----
do $$
declare
  p bigint;
  col text;
  setters text[] := array[
    'subject = ''Changed''', 'board = ''pt-other''', 'staff = ''pb-mod''', 'meeting = (select min(id) from meetings where id not in (select meeting from staff_pitches))',
    'at = now() - interval ''1 day''', 'interest = ''changed''', 'source_kind = ''day''', 'source_text = ''changed text'''];
  s text;
begin
  foreach s in array setters loop
    -- A fresh open row with a source, so that the source's columns can change without breaking the pair check.
    insert into staff_pitches (meeting, staff, board, subject, interest, source_kind, source_text) values (pg_temp.newm(), 'pb-mem', '', 'Ending', 'kept', 'feed', 'a headline') returning id into p;
    perform pg_temp.newm();
    perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set state = ''passed'', why = ''x'', ended_at = now(), %s where id = %s', s, p)) is not null,
      'a statement that ended a pitch and changed a word was accepted: ' || s);
    perform pg_temp.expect((select state = 'open' from staff_pitches where id = p), 'the refused statement ended the pitch: ' || s);
    -- And the same row ends cleanly when only its state moves.
    perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set state = ''passed'', why = ''x'', ended_at = now() where id = %s', p)) is null, 'a pitch could not end with its words kept: ' || s);
  end loop;
end $$;

-- ---- The trigger fires in replica mode too (enable always): a restore with triggers off still cannot rewrite a pitch ----
do $$
declare
  p bigint;
  said text;
begin
  insert into staff_pitches (meeting, staff, board, subject) values (pg_temp.newm(), 'pb-mem', '', 'Replica') returning id into p;
  set local session_replication_role = replica;
  said := pg_temp.coded(format('update staff_pitches set state = ''passed'', why = ''x'', ended_at = now(), subject = ''Rewritten'' where id = %s', p));
  set local session_replication_role = origin;
  perform pg_temp.expect(said is not null, 'a pitch''s words were rewritten in replica mode');
  perform pg_temp.expect((select state = 'open' and subject = 'Replica' from staff_pitches where id = p), 'the replica-mode statement changed the pitch');
end $$;

-- ---- An interest that is not text is stored as no interest ----
do $$
declare
  v text;
  m bigint;
begin
  foreach v in array array['5', '{"a": 1}', '[1]', 'true', 'null'] loop
    m := pg_temp.newm();
    perform pg_temp.apply(m, jsonb_build_object('pitch', jsonb_build_object('staff', 'pb-mem', 'subject', 'Odd interest', 'interest', v::jsonb)));
    perform pg_temp.expect((select interest = '' from staff_pitches where meeting = m), format('an interest of %s was stored as %L', v, (select interest from staff_pitches where meeting = m)));
  end loop;
end $$;

-- ---- digest_pitches: the window's end, and only posts ----
do $$
declare
  until_ timestamptz := now() + interval '1 minute';
  me uuid := (select id from characters where name = 'Pb Ann');
  th uuid := tests.thread('Pb digest thread');
  p1 uuid := tests.post(me, th, 'First.');
  p2 uuid := tests.post(me, th, 'Reply.');
  ed uuid;
  late bigint; w bigint;
  l jsonb;
  e jsonb;
begin
  -- A move of the Boss's in the thread: an Act that shows in it with a number of its own and is not a post (and an edit, which has none).
  insert into move_kinds (key, structural, shapes_board, lasting) values ('createBoard', true, true, true) on conflict (key) do nothing;
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into acts (character, kind, thread, payload) values ((select id from characters where staff = 'pb-boss'), 'move', th, jsonb_build_object('kind', 'createBoard', 'params', '{}'::jsonb, 'body', 'landed')) returning id into ed;
  perform set_config('kayfabb.staff_writer', '', true);
  perform tests.act(me, 'edit', th, '{"body": "Reply, edited."}', p2);
  perform pg_temp.expect((select seq from acts where id = ed) is not null, 'the fixture move has no number in the thread');
  -- A reaction tally on the move (a non-post Act of the thread) and one on the reply.
  insert into reaction_tallies (act, kind, count) values (ed, 'up', 7), (p2, 'up', 2);
  delete from staff_pitches where true;
  insert into staff_pitches (meeting, staff, board, subject, state, thread, post, at, ended_at) values (pg_temp.newm(), 'pb-mem', '', 'Written in window', 'written', th, p1, until_ - interval '1 day', until_ - interval '1 day' + interval '1 hour') returning id into w;
  -- A pitch made after the window ends.
  insert into staff_pitches (meeting, staff, board, subject, at) values (pg_temp.newm(), 'pb-mem', '', 'After the window', until_ + interval '1 hour') returning id into late;
  l := digest_pitches(until_ - interval '7 days', until_) -> 'list';
  perform pg_temp.expect(jsonb_array_length(l) = 1 and (l -> 0 ->> 'id')::bigint = w, 'a pitch dated after until is in the digest: ' || l::text);
  e := l -> 0;
  perform pg_temp.expect((e ->> 'replies')::integer = 1, 'a non-post Act of the thread counted in replies: ' || e::text);
  perform pg_temp.expect((e ->> 'reactions')::integer = 2, 'a reaction on a non-post Act counted in reactions: ' || e::text);
end $$;

-- ---- staff_notes_recent: a pass and a note at one instant keep the note before the pass, whatever their ids say ----
do $$
declare
  t0 timestamptz := now();
  post_id uuid := (write_staff_thread('pb-mem', 'general', 'Tie post', 'Words.') -> 'act' ->> 'id')::uuid;
  note text := 'A note at the instant.';
  line text := 'I passed on a thread about "Tie": Same time.';
begin
  -- The note's id is the larger, so a tie broken by id alone puts the pass first and keeps the note when one is asked for.
  alter table staff_notes alter column id restart with 900000;
  insert into staff_notes (staff, act, body, at) values ('pb-mem', post_id, note, t0);
  insert into staff_pitches (meeting, staff, board, subject, state, why, at, ended_at) values (pg_temp.newm(), 'pb-mem', '', 'Tie', 'passed', 'Same time.', t0 - interval '1 hour', t0);
  perform pg_temp.expect(staff_notes_recent('pb-mem', null, 10) = jsonb_build_array(note, line), 'a note and a pass at one instant are not note then pass: ' || staff_notes_recent('pb-mem', null, 10)::text);
  perform pg_temp.expect(staff_notes_recent('pb-mem', null, 1) = jsonb_build_array(line), 'of a note and a pass at one instant the pass is not the one kept: ' || staff_notes_recent('pb-mem', null, 1)::text);
end $$;

-- ---- A pitch the next meeting lapses costs that meeting nothing (#1948, the owner's answer): pitches_left counts the week's written pitches, never an open one ----
do $$
declare
  pb_ann uuid := (select id from characters where name = 'Pb Ann');
  th uuid := tests.thread('Pb written pitch thread');
  po uuid := tests.post(pb_ann, th, 'A written pitch''s post.');
  earlier bigint := pg_temp.newm();
  written_m bigint := pg_temp.newm();
  m bigint;
  r jsonb;
  old_open bigint;
begin
  delete from staff_pitches where true;
  update settings set value = jsonb_set(value, '{pitchesWeekly}', '2') where key = 'pool';
  insert into staff_pitches (meeting, staff, board, subject, state, why, thread, post, at, ended_at)
    -- Ended an hour ago, but never before this UTC week began: in a Monday's first hour, an hour ago is last week (#2144).
    values (written_m, 'pb-mem', '', 'Written this week', 'written', 'written', th, po,
      greatest(now() - interval '1 hour', date_trunc('week', now() at time zone 'UTC') at time zone 'UTC') - interval '1 hour',
      greatest(now() - interval '1 hour', date_trunc('week', now() at time zone 'UTC') at time zone 'UTC'));
  insert into staff_pitches (meeting, staff, board, subject) values (earlier, 'pb-mod', '', 'Still open from the meeting before') returning id into old_open;
  perform pg_temp.expect(pitches_left(now()) = 1, 'one written this week and one open from an earlier meeting, pitchesWeekly 2: the open one costs nothing, so 1 is left, not ' || pitches_left(now()));
  -- The next meeting lapses the open one and stores its own: the room it was told of is there.
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', jsonb_build_object('staff', 'pb-mem', 'board', '', 'subject', 'Today''s pitch', 'interest', '', 'source_kind', null, 'source_text', null)));
  perform pg_temp.expect(r ->> 'pitch' = 'stored', 'the next meeting''s pitch was not stored: ' || r::text);
  perform pg_temp.expect((select state from staff_pitches where id = old_open) = 'lapsed', 'the earlier meeting''s open pitch did not lapse');
  -- The week counts only the written one; the meeting's own open pitch is lapsed by the meeting after it, as the earlier one was.
  perform pg_temp.expect(pitches_left(now()) = 1, 'an open pitch was counted: ' || pitches_left(now()));
  delete from staff_pitches where true;
  update settings set value = jsonb_set(value, '{pitchesWeekly}', '3') where key = 'pool';
end $$;
