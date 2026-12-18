-- Staff pitches (docs/plans/2026-12-18-staff-pitches-plan.md, Task 3; boundary supabase/migrations/0495_staff_pitches.sql): the staff_pitches table, the week's
-- count (pitches_left), the boards a pitch may name (pitch_boards), apply_meeting's pitch, open_pitches, write_pitch_thread, pass_pitch, drop_pitch, the passes
-- in staff_notes_recent, the digest's part digest_pitches, setting_pool's pitchesWeekly, and the doors of every new function. One file, one case: it raises an
-- exception when a check fails.
--
-- How the file stands things up. The persona keys are pt-boss (the open season's Boss), pt-mod (a Mod), pt-mem (a member: no office row), pt-late (a member until a
-- case benches it), pt-bench (benched) and pt-wait (never debuted: waiting). Boards: pt-a1 and pt-a2 (both named "Alpha Pitch Board"), pt-z ("Zulu Pitch Board") and
-- pt-closed (a createBoard move that has ended), beside the fixtures' general and the-system (The System's). A meeting is begun with begin_meeting at slots that rise
-- by an hour, and applied before the next is begun (a later begin closes the earlier open meetings as failed, and a closed meeting is `already applied`). A pitch
-- another case needs is a row inserted by hand (`fill`), with its own meeting. Cases that need a clean count empty staff_pitches first (`clear`); the staff_pitches
-- rows are not an append-only log, but its states are one-way, which the table case asserts.
--
-- Weeks are the UTC week, Monday to Sunday. apply_meeting counts at now(), so a case that must stand in "this week" or "last week" reads the week's start from
-- now() (`week_start`) and puts a pitch's ended_at at the start of this week (this week) or a minute before it (last Sunday 23:59 UTC); the same case on a Monday
-- morning reads the same. pitches_left(at) takes the time, so its own case uses fixed dates.
--
-- Not decided by the Spec, so not asserted: the exact words of a refusal after 'refused: ', the error code of a refused insert (any refusal counts, but a duplicate
-- meeting is 23505 and a missing persona 23503, which plain constraints give), what a pitch's `why` is on `written`, the state of a pitch whose id does not exist
-- for pass_pitch and write_pitch_thread, and whether digest_pitches returns the array bare or inside `{list: ...}` (both are read).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- The SQLSTATE and message a statement is refused with (null when it ran). The statement runs in a subtransaction, so a refused call leaves nothing behind.
create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

create temp sequence pt_slots;

-- A meeting, begun at the next slot (an hour after the last one).
create function pg_temp.newm() returns bigint language sql as $$
  select (begin_meeting('2031-03-01T00:00:00Z'::timestamptz + nextval('pt_slots') * interval '1 hour') ->> 'meeting')::bigint
$$;

-- The start of this UTC week, as a timestamptz.
create function pg_temp.week_start() returns timestamptz language sql stable as $$
  select date_trunc('week', now() at time zone 'UTC') at time zone 'UTC'
$$;

create function pg_temp.player_char() returns uuid language sql as $$ select id from characters where name = 'Pt Ann' $$;
create function pg_temp.char_of(k text) returns uuid language sql as $$ select id from characters where staff = k $$;
create function pg_temp.board(k text) returns uuid language sql as $$ select id from boards where slug = k $$;

create function pg_temp.clear() returns void language sql as $$ delete from staff_pitches where true $$;

-- A pitch row by hand, with its own meeting. A written one gets a thread and a post of a player's (the table asks only that both are set). Its `at` is an hour
-- before its end unless given; an open one is at now(). Returns the pitch's id.
create function pg_temp.fill(st text, who text, ended timestamptz default null, why_ text default null, subject_ text default 'A filler pitch', board_ text default '', at_ timestamptz default null, th_ uuid default null, po_ uuid default null)
returns bigint language plpgsql as $$
declare
  m bigint := pg_temp.newm();
  th uuid;
  po uuid;
  made bigint;
begin
  if st = 'written' then
    th := coalesce(th_, tests.thread('Filler thread ' || m));
    po := coalesce(po_, tests.post(pg_temp.player_char(), th, 'A filler post.'));
  end if;
  insert into staff_pitches (meeting, staff, board, subject, state, why, thread, post, at, ended_at)
  values (m, who, board_, subject_, st, case when st = 'open' then null else coalesce(why_, 'filler') end, th, po,
          coalesce(at_, case when st = 'open' then now() else coalesce(ended, now()) - interval '1 hour' end),
          case when st = 'open' then null else coalesce(ended, now()) end)
  returning id into made;
  return made;
end $$;

-- The pool's row, whole, with pitchesWeekly as given (null: the row without it).
create function pg_temp.pool(weekly integer) returns void language plpgsql as $$
declare
  good jsonb := '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8,
    "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2},
    "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}},
    "turns": {"waitHours": 48, "perThread": 2, "perSession": 4}, "charsPerDay": 780000, "readMost": 40000, "chatterCron": "37 17 * * *"}';
begin
  insert into settings (key, value) values ('pool', case when weekly is null then good else good || jsonb_build_object('pitchesWeekly', weekly) end)
  on conflict (key) do update set value = excluded.value;
end $$;

-- A pitch as the meeting's payload carries it.
create function pg_temp.pitch(staff_ text, subject_ text default 'Is the Wii U underrated?', board_ text default '', interest_ text default 'consoles', kind_ text default null, text_ text default null)
returns jsonb language sql as $$
  select jsonb_build_object('staff', staff_, 'board', board_, 'subject', subject_, 'interest', interest_, 'source_kind', kind_, 'source_text', text_)
$$;

-- apply_meeting for a meeting, with `extra` merged into an otherwise empty payload (the open season's Boss, its bank's numbers, no moves, no orders).
create function pg_temp.apply(m bigint, extra jsonb default '{}') returns jsonb language sql as $$
  select apply_meeting(m, jsonb_build_object('boss', 'pt-boss', 'weekly_moves', 0, 'bank_cap', 10, 'moves', '[]'::jsonb, 'orders', '[]'::jsonb, 'record', '{}'::jsonb) || extra)
$$;

-- A new meeting applied with a pitch (or none), answering the result.
create function pg_temp.applied(pitch_ jsonb) returns jsonb language sql as $$
  select pg_temp.apply(pg_temp.newm(), case when pitch_ is null then '{}'::jsonb else jsonb_build_object('pitch', pitch_) end)
$$;

-- The pitches open_pitches() lists for a meeting.
create function pg_temp.listed(m bigint) returns jsonb language sql as $$
  select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(open_pitches()) e where (e ->> 'meeting')::bigint = m
$$;

-- ---- The instance: the Boss, personas of each office, players, boards ----
do $$
declare
  ann uuid := tests.account('pt-ann');
  bob uuid := tests.account('pt-bob');
  cat uuid := tests.account('pt-cat');
  gen uuid;
  seed_thread uuid;
  made uuid;
begin
  perform tests.character(ann, 'Pt Ann');
  perform tests.character(bob, 'Pt Bob');
  perform tests.character(cat, 'Pt Cat');
  insert into characters (name, staff, staff_kind, debuted_at) values
    ('Pt Boss', 'pt-boss', 'persona', now()), ('Pt Mod', 'pt-mod', 'persona', now()), ('Pt Member', 'pt-mem', 'persona', now()),
    ('Pt Late', 'pt-late', 'persona', now()), ('Pt Bench', 'pt-bench', 'persona', now());
  insert into characters (name, staff, staff_kind) values ('Pt Wait', 'pt-wait', 'persona');
  insert into staff_offices (staff, office, cause) values ('pt-mod', 'mod', 'admin'), ('pt-bench', 'benched', 'admin');
  insert into settings (key, value) values ('structuralHoldHours', '24') on conflict (key) do update set value = excluded.value;
  insert into settings (key, value) values ('modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 2, 'most', 12), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
    'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 60, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
    'cap', jsonb_build_object('punishments', 3, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15, 'concessionsPerDay', 60, 'concessionWriteMinutes', 15))
    on conflict (key) do update set value = excluded.value;
  update seasons set boss = 'pt-boss' where ends_at is null;
  insert into move_bank (staff, balance, as_of) values ('pt-boss', 20, now());
  insert into boards (slug, name) values ('pt-a2', 'Alpha Pitch Board'), ('pt-a1', 'Alpha Pitch Board'), ('pt-z', 'Zulu Pitch Board');
  -- A board whose createBoard move has ended: closed (board_is_open is false), made as 0180's test makes one.
  insert into move_kinds (key, structural, shapes_board, lasting) values ('createBoard', true, true, true) on conflict (key) do update set lasting = true;
  seed_thread := tests.thread('Pt move thread');
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into acts (character, kind, thread, payload) values (pg_temp.char_of('pt-boss'), 'move', seed_thread, jsonb_build_object('kind', 'createBoard', 'params', '{}'::jsonb, 'body', 'landed')) returning id into made;
  perform set_config('kayfabb.staff_writer', '', true);
  insert into boards (slug, name, created_by_act) values ('pt-closed', 'Bravo Closed Board', made);
  perform set_config('kayfabb.move_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'move_end', seed_thread, made, jsonb_build_object('why', 'reversed', 'by', 'test'));
  perform set_config('kayfabb.move_end_writer', '', true);
  perform pg_temp.expect(not board_is_open(pg_temp.board('pt-closed')) and board_is_open(pg_temp.board('pt-a1')), 'the fixture is wrong: pt-closed should be closed and pt-a1 open');
end $$;

-- ---- setting_pool accepts pitchesWeekly, a whole number from 0 to 7, and still accepts a row without it ----
do $$
declare
  good jsonb := '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8,
    "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2},
    "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}},
    "turns": {"waitHours": 48, "perThread": 2, "perSession": 4}, "charsPerDay": 780000, "readMost": 40000, "chatterCron": "37 17 * * *"}';
  said text;
  v text;
begin
  perform pg_temp.expect(setting_pool(good) is null, 'a pool row without pitchesWeekly is refused: ' || coalesce(setting_pool(good), ''));
  foreach v in array array['0', '1', '7'] loop
    perform pg_temp.expect(setting_pool(good || jsonb_build_object('pitchesWeekly', v::jsonb)) is null, format('pitchesWeekly %s is refused: %s', v, setting_pool(good || jsonb_build_object('pitchesWeekly', v::jsonb))));
  end loop;
  foreach v in array array['8', '-1', '1.5', '"2"', 'null', 'true'] loop
    said := setting_pool(good || jsonb_build_object('pitchesWeekly', v::jsonb));
    perform pg_temp.expect(said is not null and said ~ 'pitchesWeekly', format('pitchesWeekly %s is accepted, or the problem does not name it: %s', v, coalesce(said, 'null')));
  end loop;
  -- The row's other fields are held as before.
  perform pg_temp.expect(setting_pool(good || '{"pitchesWeekly": 2, "extra": 1}') is not null, 'a field the pool does not have is accepted');
end $$;

-- From here the pool says how many pitches a week.
select pg_temp.pool(2);

-- ---- The table: its checks, its one-way state ----
do $$
declare
  m bigint;
  th uuid := tests.thread('Table thread');
  po uuid := tests.post(pg_temp.player_char(), th, 'Table post.');
  th2 uuid := tests.thread('Table thread two');
  s text;
  r staff_pitches%rowtype;
begin
  perform pg_temp.expect((select relrowsecurity from pg_class where oid = 'staff_pitches'::regclass), 'row level security is not on for staff_pitches');
  perform pg_temp.expect((select count(*) from pg_policies where tablename = 'staff_pitches') = 1
    and exists (select 1 from pg_policies where tablename = 'staff_pitches' and policyname = 'digest_reads' and cmd = 'SELECT' and roles = '{kayfabb_digest}'),
    'the one policy on staff_pitches is not digest_reads, a select policy for kayfabb_digest: ' || (select coalesce(string_agg(policyname || ' ' || cmd || ' ' || roles::text, '; '), 'none') from pg_policies where tablename = 'staff_pitches'));
  perform pg_temp.expect(has_table_privilege('kayfabb_digest', 'staff_pitches', 'select') or exists (select 1 from pg_attribute where attrelid = 'staff_pitches'::regclass and attnum > 0 and has_column_privilege('kayfabb_digest', 'staff_pitches', attname, 'select')),
    'kayfabb_digest cannot select from staff_pitches');
  perform pg_temp.expect(not has_table_privilege('kayfabb_digest', 'staff_pitches', 'insert,update,delete'), 'kayfabb_digest can write staff_pitches');
  perform pg_temp.expect(not has_table_privilege('anon', 'staff_pitches', 'select') and not has_table_privilege('authenticated', 'staff_pitches', 'select')
    and not has_table_privilege('authenticated', 'staff_pitches', 'insert'), 'a client reaches staff_pitches');

  -- A row with only what it must have: its defaults.
  m := pg_temp.newm();
  insert into staff_pitches (meeting, staff, board, subject) values (m, 'pt-mem', '', 'A subject') returning * into r;
  perform pg_temp.expect(r.id is not null and r.state = 'open' and r.interest = '' and r.source_kind is null and r.source_text is null and r.why is null and r.thread is null and r.post is null
    and r.ended_at is null and r.at is not null, 'the defaults of a pitch are wrong: ' || to_jsonb(r)::text);
  -- One pitch to a meeting; a persona that is not there.
  s := pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject) values (%s, ''pt-mem'', '''', ''Twice'')', m));
  perform pg_temp.expect(s like '23505%', 'a second pitch for a meeting was not refused as a duplicate: ' || coalesce(s, 'null'));
  s := pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject) values (%s, ''pt-nobody'', '''', ''Nobody'')', pg_temp.newm()));
  perform pg_temp.expect(s like '23503%', 'a pitch for a persona that is not there was not refused by the key: ' || coalesce(s, 'null'));
  s := pg_temp.coded('insert into staff_pitches (meeting, staff, board, subject) values (-5, ''pt-mem'', '''', ''No meeting'')');
  perform pg_temp.expect(s like '23503%', 'a pitch for a meeting that is not there was not refused by the key: ' || coalesce(s, 'null'));

  -- subject: 1 to 200 characters after trimming.
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject) values (%s, ''pt-mem'', '''', ''   '')', pg_temp.newm())) is not null, 'a blank subject was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject) values (%s, ''pt-mem'', '''', %L)', pg_temp.newm(), repeat('s', 201))) is not null, 'a subject of 201 characters was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject) values (%s, ''pt-mem'', '''', %L)', pg_temp.newm(), repeat('s', 200))) is null, 'a subject of 200 characters was refused');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject) values (%s, ''pt-mem'', '''', %L)', pg_temp.newm(), ' ' || repeat('s', 200) || ' ')) is null, 'a subject of 200 characters with spaces around it was refused');
  -- interest: at most 120.
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, interest) values (%s, ''pt-mem'', '''', ''x'', %L)', pg_temp.newm(), repeat('i', 121))) is not null, 'an interest of 121 characters was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, interest) values (%s, ''pt-mem'', '''', ''x'', %L)', pg_temp.newm(), repeat('i', 120))) is null, 'an interest of 120 characters was refused');
  -- source: both or neither, 'feed' or 'day', 1 to 300 characters.
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, source_kind) values (%s, ''pt-mem'', '''', ''x'', ''feed'')', pg_temp.newm())) is not null, 'a source_kind with no source_text was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, source_text) values (%s, ''pt-mem'', '''', ''x'', ''a headline'')', pg_temp.newm())) is not null, 'a source_text with no source_kind was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, source_kind, source_text) values (%s, ''pt-mem'', '''', ''x'', ''rumor'', ''a headline'')', pg_temp.newm())) is not null, 'a source_kind outside feed and day was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, source_kind, source_text) values (%s, ''pt-mem'', '''', ''x'', ''feed'', '''')', pg_temp.newm())) is not null, 'an empty source_text was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, source_kind, source_text) values (%s, ''pt-mem'', '''', ''x'', ''feed'', %L)', pg_temp.newm(), repeat('t', 301))) is not null, 'a source_text of 301 characters was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, source_kind, source_text) values (%s, ''pt-mem'', '''', ''x'', ''feed'', %L)', pg_temp.newm(), repeat('t', 300))) is null, 'a feed source of 300 characters was refused');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, source_kind, source_text) values (%s, ''pt-mem'', '''', ''x'', ''day'', ''1985: Something'')', pg_temp.newm())) is null, 'a day source was refused');
  -- state, why.
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, state, ended_at) values (%s, ''pt-mem'', '''', ''x'', ''retired'', now())', pg_temp.newm())) is not null, 'a state outside the five was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, state, why, ended_at) values (%s, ''pt-mem'', '''', ''x'', ''passed'', %L, now())', pg_temp.newm(), repeat('w', 281))) is not null, 'a why of 281 characters was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, state, why, ended_at) values (%s, ''pt-mem'', '''', ''x'', ''passed'', %L, now())', pg_temp.newm(), repeat('w', 280))) is null, 'a why of 280 characters was refused');
  -- thread and post are set exactly when written; ended_at exactly when not open.
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, state, ended_at) values (%s, ''pt-mem'', '''', ''x'', ''written'', now())', pg_temp.newm())) is not null, 'a written pitch with no thread or post was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, state, thread, ended_at) values (%s, ''pt-mem'', '''', ''x'', ''written'', %L, now())', pg_temp.newm(), th)) is not null, 'a written pitch with a thread and no post was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, state, thread, post) values (%s, ''pt-mem'', '''', ''x'', ''written'', %L, %L)', pg_temp.newm(), th, po)) is not null, 'a written pitch with no ended_at was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, thread, post) values (%s, ''pt-mem'', '''', ''x'', %L, %L)', pg_temp.newm(), th, po)) is not null, 'an open pitch with a thread and a post was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, state, why, thread, post, ended_at) values (%s, ''pt-mem'', '''', ''x'', ''passed'', ''no'', %L, %L, now())', pg_temp.newm(), th, po)) is not null, 'a passed pitch with a thread and a post was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, state, why) values (%s, ''pt-mem'', '''', ''x'', ''passed'', ''no'')', pg_temp.newm())) is not null, 'a passed pitch with no ended_at was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, ended_at) values (%s, ''pt-mem'', '''', ''x'', now())', pg_temp.newm())) is not null, 'an open pitch with an ended_at was accepted');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, state, thread, post, ended_at) values (%s, ''pt-mem'', '''', ''x'', ''written'', %L, %L, now())', pg_temp.newm(), th2, po)) is null, 'a written pitch with a thread, a post and an ended_at was refused');

  -- One way: an open row's state changes once; nothing else changes.
  m := pg_temp.newm();
  insert into staff_pitches (meeting, staff, board, subject) values (m, 'pt-late', '', 'To be changed') returning * into r;
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set subject = ''Changed'' where id = %s', r.id)) is not null, 'a pitch''s subject was changed after insert');
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set board = ''pt-a1'' where id = %s', r.id)) is not null, 'a pitch''s board was changed after insert');
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set staff = ''pt-mem'' where id = %s', r.id)) is not null, 'a pitch''s staff was changed after insert');
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set at = now() - interval ''1 day'' where id = %s', r.id)) is not null, 'a pitch''s at was changed after insert');
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set state = ''passed'', why = ''Fine.'', ended_at = now() where id = %s', r.id)) is null, 'an open pitch could not become passed');
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set state = ''open'', ended_at = null where id = %s', r.id)) is not null, 'a passed pitch became open again');
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set state = ''dropped'' where id = %s', r.id)) is not null, 'a passed pitch became dropped');
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set why = ''Changed my mind.'' where id = %s', r.id)) is not null, 'a passed pitch''s why was changed');
  perform pg_temp.expect((select state = 'passed' and why = 'Fine.' from staff_pitches where id = r.id), 'the refused updates changed the row');
end $$;

-- ---- pitches_left(at): the pool's pitchesWeekly less the week's written ones, never below 0 ----
do $$
declare
  wed timestamptz := '2031-06-04T12:00:00Z';  -- a Wednesday; its week is Monday 2031-06-02 to Sunday 2031-06-08
begin
  perform pg_temp.expect(extract(isodow from wed) = 3, 'the fixed date is not a Wednesday');
  perform pg_temp.clear();
  perform pg_temp.pool(5);
  perform pg_temp.expect(pitches_left(wed) = 5, 'with nothing written or open, pitches_left is pitchesWeekly (5): ' || pitches_left(wed));
  perform pg_temp.fill('written', 'pt-mem', '2031-06-02T00:00:00Z');    -- Monday 00:00: in the week
  perform pg_temp.fill('written', 'pt-mem', '2031-06-08T23:59:59Z');    -- Sunday's last second: in the week
  perform pg_temp.fill('written', 'pt-mem', '2031-06-01T23:59:59Z');    -- the Sunday before: not
  perform pg_temp.fill('written', 'pt-mem', '2031-06-09T00:00:00Z');    -- the Monday after: not
  perform pg_temp.fill('passed', 'pt-mem', '2031-06-04T10:00:00Z');
  perform pg_temp.fill('lapsed', 'pt-mem', '2031-06-04T10:00:00Z');
  perform pg_temp.fill('dropped', 'pt-mem', '2031-06-04T10:00:00Z');
  perform pg_temp.expect(pitches_left(wed) = 3, 'two written in the week leave 5 - 2 = 3, passed, lapsed and dropped costing nothing: ' || pitches_left(wed));
  perform pg_temp.expect(pitches_left('2031-06-02T00:00:00Z') = 3 and pitches_left('2031-06-08T23:59:59Z') = 3, 'the week is Monday 00:00 to Sunday 23:59:59 for any time in it');
  perform pg_temp.expect(pitches_left('2031-06-09T00:00:00Z') = 4, 'the week of the Monday after has the one written pitch of that Monday: ' || pitches_left('2031-06-09T00:00:00Z'));
  perform pg_temp.expect(pitches_left('2031-06-01T23:59:59Z') = 4, 'the Sunday before is in the week before, which holds the one written pitch of that Sunday: ' || pitches_left('2031-06-01T23:59:59Z'));
  -- An open pitch costs nothing in any week: the next meeting's apply lapses it, and its room goes back (#1948, the owner's answer).
  perform pg_temp.fill('open', 'pt-mem');
  perform pg_temp.expect(pitches_left(wed) = 3 and pitches_left('2031-06-09T00:00:00Z') = 4, 'an open pitch costs nothing: ' || pitches_left(wed) || ' and ' || pitches_left('2031-06-09T00:00:00Z'));
  -- Never below 0.
  perform pg_temp.pool(1);
  perform pg_temp.expect(pitches_left(wed) = 0, 'pitches_left went below 0: ' || pitches_left(wed));
  perform pg_temp.pool(0);
  perform pg_temp.expect(pitches_left(wed) = 0, 'pitchesWeekly 0 leaves none: ' || pitches_left(wed));
  -- A pool row that lacks pitchesWeekly gives 0.
  perform pg_temp.clear();
  perform pg_temp.pool(null);
  perform pg_temp.expect(pitches_left(wed) = 0, 'a pool row with no pitchesWeekly leaves none: ' || pitches_left(wed));
  perform pg_temp.pool(2);
end $$;

-- ---- pitch_boards(): the boards a thread may be started on now, by name then slug ----
do $$
declare
  r jsonb := pitch_boards();
  slugs text[];
  e jsonb;
begin
  perform pg_temp.expect(jsonb_typeof(r) = 'array', 'pitch_boards is not an array: ' || r::text);
  select coalesce(array_agg(x ->> 'slug' order by o), '{}') into slugs from jsonb_array_elements(r) with ordinality t(x, o);
  perform pg_temp.expect(slugs = array['pt-a1', 'pt-a2', 'general', 'pt-z'], 'pitch_boards lists ' || array_to_string(slugs, ',') || ', not pt-a1, pt-a2, general, pt-z in that order (The System''s board and the closed board left out)');
  for e in select x from jsonb_array_elements(r) x loop
    perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(e) k) = array['name', 'slug'], 'a board of pitch_boards has keys other than slug and name: ' || e::text);
  end loop;
  perform pg_temp.expect((r -> 0 ->> 'name') = 'Alpha Pitch Board' and (r -> 2 ->> 'name') = 'General', 'a board''s name is not its name: ' || r::text);
end $$;

-- ---- open_pitches(): the open ones, oldest first, with their fields ----
do $$
declare
  a bigint; b bigint; c bigint; gone bigint;
  r jsonb;
  e jsonb;
begin
  perform pg_temp.clear();
  a := pg_temp.fill('open', 'pt-mem', null, null, 'First subject', 'pt-a1', now() - interval '3 hours');
  b := pg_temp.fill('open', 'pt-late', null, null, 'Second subject', '', now() - interval '1 hour');
  c := pg_temp.fill('open', 'pt-mod', null, null, 'Third subject', 'pt-z', now() - interval '2 hours');
  gone := pg_temp.fill('passed', 'pt-mem', now() - interval '30 minutes');
  perform pg_temp.fill('written', 'pt-mem', now() - interval '30 minutes');
  perform pg_temp.fill('lapsed', 'pt-mem', now() - interval '30 minutes');
  perform pg_temp.fill('dropped', 'pt-mem', now() - interval '30 minutes');
  r := open_pitches();
  perform pg_temp.expect(jsonb_typeof(r) = 'array' and jsonb_array_length(r) = 3, 'open_pitches lists the three open pitches and no other: ' || r::text);
  perform pg_temp.expect((r -> 0 ->> 'id')::bigint = a and (r -> 1 ->> 'id')::bigint = c and (r -> 2 ->> 'id')::bigint = b, 'open_pitches is not oldest first: ' || r::text);
  e := r -> 0;
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(e) k) = array['at', 'board', 'id', 'interest', 'meeting', 'source_kind', 'source_text', 'staff', 'subject'],
    'an open pitch''s keys are not id, meeting, staff, board, subject, interest, source_kind, source_text, at: ' || e::text);
  perform pg_temp.expect(e ->> 'staff' = 'pt-mem' and e ->> 'board' = 'pt-a1' and e ->> 'subject' = 'First subject' and e ->> 'interest' = ''
    and (e ->> 'meeting')::bigint = (select meeting from staff_pitches where id = a) and e -> 'source_kind' = 'null'::jsonb and e -> 'source_text' = 'null'::jsonb
    and (e ->> 'at')::timestamptz = (select at from staff_pitches where id = a), 'an open pitch''s values are wrong: ' || e::text);
  perform pg_temp.clear();
  perform pg_temp.expect(open_pitches() = '[]'::jsonb, 'open_pitches with none open is not []: ' || open_pitches()::text);
end $$;

-- ---- apply_meeting's pitch ----
do $$
declare
  m bigint; r jsonb; row_ staff_pitches%rowtype; l jsonb;
begin
  -- Stored: a member's, with the weekly count at 2 and none this week.
  perform pg_temp.clear(); perform pg_temp.pool(2);
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'Is the Wii U underrated?', 'pt-a1', 'consoles', 'feed', 'A headline about the Wii U')));
  perform pg_temp.expect(r ->> 'status' = 'applied' and r ->> 'pitch' = 'stored', 'a pitch for a member was not stored: ' || r::text);
  select * into row_ from staff_pitches where meeting = m;
  perform pg_temp.expect(found and row_.state = 'open' and row_.staff = 'pt-mem' and row_.board = 'pt-a1' and row_.subject = 'Is the Wii U underrated?' and row_.interest = 'consoles'
    and row_.source_kind = 'feed' and row_.source_text = 'A headline about the Wii U' and row_.ended_at is null, 'the stored pitch is wrong: ' || coalesce(to_jsonb(row_)::text, 'none'));
  perform pg_temp.expect(jsonb_array_length(pg_temp.listed(m)) = 1 and pg_temp.listed(m) -> 0 ->> 'subject' = 'Is the Wii U underrated?', 'open_pitches does not list the stored pitch');

  -- Each office that posts: the Boss and a Mod.
  perform pg_temp.clear(); perform pg_temp.pool(7);
  perform pg_temp.expect(pg_temp.applied(pg_temp.pitch('pt-boss')) ->> 'pitch' = 'stored', 'a pitch for the Boss was not stored');
  perform pg_temp.expect(pg_temp.applied(pg_temp.pitch('pt-mod')) ->> 'pitch' = 'stored', 'a pitch for a Mod was not stored');

  -- 'none': no pitch in the payload, or a null one.
  m := pg_temp.newm();
  r := pg_temp.apply(m);
  perform pg_temp.expect(r ->> 'status' = 'applied' and r ->> 'pitch' = 'none', 'a payload with no pitch did not answer none: ' || r::text);
  m := pg_temp.newm();
  r := pg_temp.apply(m, '{"pitch": null}');
  perform pg_temp.expect(r ->> 'pitch' = 'none' and not exists (select 1 from staff_pitches where meeting = m), 'a null pitch did not answer none, or stored a row: ' || r::text);

  -- Refused: a benched persona, a waiting one, one that is not there, a blank subject.
  perform pg_temp.clear(); perform pg_temp.pool(2);
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-bench')));
  perform pg_temp.expect(r ->> 'status' = 'applied' and r ->> 'pitch' like 'refused: %' and length(r ->> 'pitch') > length('refused: ') and not exists (select 1 from staff_pitches where meeting = m), 'a benched persona''s pitch was not refused: ' || r::text);
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-wait')));
  perform pg_temp.expect(r ->> 'pitch' like 'refused: %' and not exists (select 1 from staff_pitches where meeting = m), 'a waiting persona''s pitch was not refused: ' || r::text);
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-nobody')));
  perform pg_temp.expect(r ->> 'pitch' like 'refused: %' and not exists (select 1 from staff_pitches where meeting = m), 'a pitch for a persona that is not there was not refused: ' || r::text);
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', '   ')));
  perform pg_temp.expect(r ->> 'pitch' like 'refused: %' and not exists (select 1 from staff_pitches where meeting = m), 'a blank subject was not refused: ' || r::text);
  perform pg_temp.expect(not exists (select 1 from staff_pitches), 'a refused pitch left a row');

  -- Refused: the week has none left. pitchesWeekly 0, a row without it.
  perform pg_temp.pool(0);
  r := pg_temp.applied(pg_temp.pitch('pt-mem'));
  perform pg_temp.expect(r ->> 'pitch' like 'refused: %' and not exists (select 1 from staff_pitches), 'a pitch with pitchesWeekly 0 was not refused: ' || r::text);
  perform pg_temp.pool(null);
  r := pg_temp.applied(pg_temp.pitch('pt-mem'));
  perform pg_temp.expect(r ->> 'pitch' like 'refused: %' and not exists (select 1 from staff_pitches), 'a pitch with no pitchesWeekly in the pool was not refused: ' || r::text);

  -- One written this week and one open, pitchesWeekly 2: one left, since the meeting's apply lapses the open one first (#1948, the owner's answer).
  perform pg_temp.clear();
  perform pg_temp.pool(2);
  perform pg_temp.fill('written', 'pt-mem', pg_temp.week_start());
  perform pg_temp.fill('open', 'pt-late');
  perform pg_temp.expect(pitches_left(now()) = 1, 'one written this week and one open, pitchesWeekly 2, left ' || pitches_left(now()));
  perform pg_temp.clear();

  -- Two written this week, pitchesWeekly 2: refused. One written: stored.
  perform pg_temp.pool(2);
  perform pg_temp.fill('written', 'pt-mem', pg_temp.week_start());
  perform pg_temp.fill('written', 'pt-late', pg_temp.week_start());
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem')));
  perform pg_temp.expect(r ->> 'pitch' like 'refused: %' and not exists (select 1 from staff_pitches where meeting = m), 'a third pitch in the week (two written, pitchesWeekly 2) was not refused: ' || r::text);
  perform pg_temp.clear();
  perform pg_temp.fill('written', 'pt-mem', pg_temp.week_start());
  r := pg_temp.applied(pg_temp.pitch('pt-mem'));
  perform pg_temp.expect(r ->> 'pitch' = 'stored', 'a second pitch in the week (one written, pitchesWeekly 2) was not stored: ' || r::text);

  -- One passed, one lapsed and one dropped this week, pitchesWeekly 2: stored.
  perform pg_temp.clear();
  perform pg_temp.fill('passed', 'pt-mem', pg_temp.week_start());
  perform pg_temp.fill('lapsed', 'pt-mem', pg_temp.week_start());
  perform pg_temp.fill('dropped', 'pt-mem', pg_temp.week_start());
  r := pg_temp.applied(pg_temp.pitch('pt-mem'));
  perform pg_temp.expect(r ->> 'pitch' = 'stored', 'passed, lapsed and dropped pitches counted against the week: ' || r::text);

  -- A written pitch that ended last Sunday 23:59 UTC is last week's: stored with pitchesWeekly 1. This week's own written pitch uses it up.
  perform pg_temp.clear(); perform pg_temp.pool(1);
  perform pg_temp.fill('written', 'pt-mem', pg_temp.week_start() - interval '1 minute');
  r := pg_temp.applied(pg_temp.pitch('pt-mem'));
  perform pg_temp.expect(r ->> 'pitch' = 'stored', 'a pitch written last Sunday 23:59 UTC counted against this week: ' || r::text);
  perform pg_temp.clear();
  perform pg_temp.fill('written', 'pt-mem', pg_temp.week_start());
  r := pg_temp.applied(pg_temp.pitch('pt-mem'));
  perform pg_temp.expect(r ->> 'pitch' like 'refused: %', 'a pitch written at the start of this week did not count against it: ' || r::text);
  perform pg_temp.pool(2);

  -- A board that pitch_boards() does not list is stored as ''; one it lists is kept.
  perform pg_temp.clear(); perform pg_temp.pool(7);
  m := pg_temp.newm();
  perform pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'On a board', 'pt-z')));
  perform pg_temp.expect((select board from staff_pitches where meeting = m) = 'pt-z', 'a listed board was not kept');
  foreach l in array array['"no-such-board"'::jsonb, '"the-system"', '"pt-closed"', '"PT-Z"'] loop
    m := pg_temp.newm();
    r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'On a board', l #>> '{}')));
    perform pg_temp.expect(r ->> 'pitch' = 'stored' and (select board from staff_pitches where meeting = m) = '', format('the board %s was not stored as an empty board: %s', l, r));
  end loop;
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'On a board', '')));
  perform pg_temp.expect(r ->> 'pitch' = 'stored' and (select board from staff_pitches where meeting = m) = '', 'the beats'' empty board was not kept as empty');

  -- The source: a kind with a blank text stores neither; a kind outside the two stores neither; a good one is kept; a long text is cut to 300.
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'A subject', '', 'x', 'feed', '  ')));
  perform pg_temp.expect(r ->> 'pitch' = 'stored' and (select source_kind is null and source_text is null from staff_pitches where meeting = m), 'a feed source with a blank text did not store neither: ' || r::text);
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'A subject', '', 'x', 'rumor', 'Heard it somewhere')));
  perform pg_temp.expect(r ->> 'pitch' = 'stored' and (select source_kind is null and source_text is null from staff_pitches where meeting = m), 'a source of an unknown kind did not store neither: ' || r::text);
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'A subject', '', 'x', 'day', '1985: Super Mario Bros. came out in Japan.')));
  perform pg_temp.expect(r ->> 'pitch' = 'stored' and (select source_kind = 'day' and source_text = '1985: Super Mario Bros. came out in Japan.' from staff_pitches where meeting = m), 'a day source was not kept: ' || r::text);
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'A subject', '', 'x', null, null)));
  perform pg_temp.expect(r ->> 'pitch' = 'stored' and (select source_kind is null and source_text is null from staff_pitches where meeting = m), 'a pitch with no source did not store neither: ' || r::text);

  -- Cut to the bounds: subject 200, interest 120, source_text 300.
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', repeat('s', 230), '', repeat('i', 150), 'feed', repeat('t', 400))));
  perform pg_temp.expect(r ->> 'pitch' = 'stored', 'a pitch over its bounds was not stored: ' || r::text);
  select * into row_ from staff_pitches where meeting = m;
  perform pg_temp.expect(char_length(row_.subject) = 200 and char_length(row_.interest) = 120 and char_length(row_.source_text) = 300, format('the bounds are not applied: subject %s, interest %s, source_text %s', char_length(row_.subject), char_length(row_.interest), char_length(row_.source_text)));

  -- A second meeting applied while the first's pitch is open lapses it. Even a meeting with no pitch does.
  perform pg_temp.clear(); perform pg_temp.pool(7);
  m := pg_temp.newm();
  perform pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'Left waiting')));
  perform pg_temp.expect((select state from staff_pitches where meeting = m) = 'open', 'the first pitch is not open');
  r := pg_temp.apply(pg_temp.newm());
  select * into row_ from staff_pitches where meeting = m;
  perform pg_temp.expect(row_.state = 'lapsed' and row_.why = 'the next meeting came before it was written' and row_.ended_at is not null
    and row_.ended_at between now() - interval '1 minute' and now() + interval '5 minutes', 'the open pitch was not lapsed by the next meeting: ' || to_jsonb(row_)::text);
  perform pg_temp.expect(open_pitches() = '[]'::jsonb, 'a lapsed pitch is still listed as open');
  -- A meeting that stores its own pitch lapses the earlier one and keeps its own.
  m := pg_temp.newm();
  perform pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'Older')));
  r := pg_temp.applied(pg_temp.pitch('pt-late', 'Newer'));
  perform pg_temp.expect(r ->> 'pitch' = 'stored' and (select state from staff_pitches where meeting = m) = 'lapsed' and (select count(*) from staff_pitches where state = 'open' and subject = 'Newer') = 1, 'the new meeting''s pitch did not stand beside the lapse of the old: ' || r::text);

  -- Every open pitch of another meeting lapses, one of a meeting with a higher id too (begun at an earlier slot, so it is not closed by the later begin).
  perform pg_temp.clear(); perform pg_temp.pool(7);
  m := pg_temp.newm();
  declare m_hi bigint := (begin_meeting('2030-01-01T00:00:00Z') ->> 'meeting')::bigint;
  begin
    perform pg_temp.expect(m_hi > m, 'the fixture meeting should have the higher id');
    insert into staff_pitches (meeting, staff, board, subject) values (m_hi, 'pt-late', '', 'Of a higher meeting');
    perform pg_temp.apply(m);
    select * into row_ from staff_pitches where meeting = m_hi;
    perform pg_temp.expect(row_.state = 'lapsed' and row_.why = 'the next meeting came before it was written' and row_.ended_at is not null, 'an open pitch of a meeting with a higher id was not lapsed: ' || to_jsonb(row_)::text);
  end;

  -- The same meeting applied again: already applied; nothing stored, nothing lapsed.
  perform pg_temp.clear(); perform pg_temp.pool(7);
  m := pg_temp.newm();                                                                       -- an earlier meeting, whose pitch is put in by hand after
  declare m1 bigint := pg_temp.newm(); old bigint; again jsonb;
  begin
    r := pg_temp.apply(m1, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'First time')));
    perform pg_temp.expect(r ->> 'pitch' = 'stored', 'the first apply did not store: ' || r::text);
    old := (select id from staff_pitches where meeting = m1);
    insert into staff_pitches (meeting, staff, board, subject) values (m, 'pt-late', '', 'An open pitch of an earlier meeting');
    again := pg_temp.apply(m1, jsonb_build_object('pitch', pg_temp.pitch('pt-late', 'Second time')));
    perform pg_temp.expect(again ->> 'status' = 'already applied', 'an applied meeting did not answer already applied: ' || again::text);
    perform pg_temp.expect((select count(*) from staff_pitches where meeting = m1) = 1 and (select subject from staff_pitches where id = old) = 'First time' and not exists (select 1 from staff_pitches where subject = 'Second time'),
      'applying a meeting again stored a pitch');
    perform pg_temp.expect((select state from staff_pitches where meeting = m) = 'open' and (select ended_at from staff_pitches where meeting = m) is null, 'applying a meeting again lapsed an open pitch');
  end;
end $$;

-- ---- write_pitch_thread ----
do $$
declare
  p bigint; p2 bigint; r jsonb; row_ staff_pitches%rowtype; a record; threads_before bigint; s text; fallback_th jsonb;
begin
  perform pg_temp.clear(); perform pg_temp.pool(7);

  -- An open pitch with an open board: written there, the post marked with the pitch.
  p := pg_temp.fill('open', 'pt-mem', null, null, 'Is SMB3 overrated?', 'pt-a1');
  r := write_pitch_thread(p, 'Is SMB3 overrated?', 'Discuss.');
  perform pg_temp.expect(r ->> 'status' = 'written' and r ->> 'board' = 'pt-a1', 'the thread was not written on the pitch''s board: ' || r::text);
  perform pg_temp.expect((select t.board = pg_temp.board('pt-a1') and t.title = 'Is SMB3 overrated?' from threads t where t.id = (r -> 'thread' ->> 'id')::uuid), 'the thread is not on the board with the title given');
  select * into a from acts where id = (r -> 'act' ->> 'id')::uuid;
  perform pg_temp.expect(found and a.kind = 'post' and a.thread = (r -> 'thread' ->> 'id')::uuid and a.character = pg_temp.char_of('pt-mem') and a.payload ->> 'body' = 'Discuss.' and (a.payload ->> 'pitch')::bigint = p,
    'the first post is wrong, or not marked with the pitch: ' || coalesce(a.payload::text, 'none'));
  select * into row_ from staff_pitches where id = p;
  perform pg_temp.expect(row_.state = 'written' and row_.thread = (r -> 'thread' ->> 'id')::uuid and row_.post = a.id and row_.ended_at is not null, 'the pitch is not written with its thread and post: ' || to_jsonb(row_)::text);
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(open_pitches()) e where (e ->> 'id')::bigint = p), 'a written pitch is still open');
  -- Called twice: the second raises 55000, and there is one thread.
  s := pg_temp.coded(format('select write_pitch_thread(%s, ''Is SMB3 overrated?'', ''Discuss.'')', p));
  perform pg_temp.expect(s = '55000 that pitch is no longer open', 'a written pitch was written again, or refused otherwise: ' || coalesce(s, 'null'));
  perform pg_temp.expect((select count(*) from threads where title = 'Is SMB3 overrated?') = 1, 'a pitch was written twice');

  -- The pitch's own board wins over a fallback.
  p := pg_temp.fill('open', 'pt-mem', null, null, 'Own board', 'pt-a2');
  r := write_pitch_thread(p, 'Own board thread', 'Words.', 'pt-z');
  perform pg_temp.expect(r ->> 'status' = 'written' and r ->> 'board' = 'pt-a2', 'the fallback was used though the pitch''s board was open: ' || r::text);

  -- A blank board takes the fallback.
  p := pg_temp.fill('open', 'pt-mem', null, null, 'The beats decide', '');
  r := write_pitch_thread(p, 'Beats thread', 'Words.', 'pt-z');
  perform pg_temp.expect(r ->> 'status' = 'written' and r ->> 'board' = 'pt-z' and (select t.board from threads t where t.id = (r -> 'thread' ->> 'id')::uuid) = pg_temp.board('pt-z'), 'a blank board did not take the fallback: ' || r::text);

  -- The pitch's board is The System's, a fallback that is open: written on the fallback.
  p := pg_temp.fill('open', 'pt-mem', null, null, 'System board', 'the-system');
  r := write_pitch_thread(p, 'Fallback thread', 'Words.', 'pt-z');
  perform pg_temp.expect(r ->> 'status' = 'written' and r ->> 'board' = 'pt-z', 'The System''s board was used, or the fallback was not: ' || r::text);
  perform pg_temp.expect(not exists (select 1 from threads t where t.board = pg_temp.board('the-system') and t.title = 'Fallback thread'), 'a thread was started on The System''s board');

  -- Neither board takes it: dropped, no thread written.
  threads_before := (select count(*) from threads);
  p := pg_temp.fill('open', 'pt-mem', null, null, 'Closed board', 'pt-closed');
  r := write_pitch_thread(p, 'Never written', 'Words.');
  perform pg_temp.expect(r ->> 'status' = 'dropped' and r ->> 'why' = 'no board would take the thread', 'a closed board with no fallback did not drop the pitch: ' || r::text);
  select * into row_ from staff_pitches where id = p;
  perform pg_temp.expect(row_.state = 'dropped' and row_.why = 'no board would take the thread' and row_.ended_at is not null and row_.thread is null and row_.post is null, 'the dropped pitch is wrong: ' || to_jsonb(row_)::text);
  perform pg_temp.expect((select count(*) from threads) = threads_before and not exists (select 1 from threads where title = 'Never written'), 'a thread was written for a dropped pitch');
  s := pg_temp.coded(format('select write_pitch_thread(%s, ''Never written'', ''Words.'')', p));
  perform pg_temp.expect(s like '55000%', 'a dropped pitch was written: ' || coalesce(s, 'null'));
  -- A closed fallback, a fallback that is not a board, The System's board with no fallback: dropped too.
  p := pg_temp.fill('open', 'pt-mem', null, null, 'Closed both', 'pt-closed');
  r := write_pitch_thread(p, 'Never written two', 'Words.', 'pt-closed');
  perform pg_temp.expect(r ->> 'status' = 'dropped', 'a closed fallback took the thread: ' || r::text);
  p := pg_temp.fill('open', 'pt-mem', null, null, 'No such board', 'no-such-board');
  r := write_pitch_thread(p, 'Never written three', 'Words.', 'no-such-fallback');
  perform pg_temp.expect(r ->> 'status' = 'dropped', 'a board that is not there took the thread: ' || r::text);
  p := pg_temp.fill('open', 'pt-mem', null, null, 'System board alone', 'the-system');
  r := write_pitch_thread(p, 'Never written four', 'Words.');
  perform pg_temp.expect(r ->> 'status' = 'dropped', 'The System''s board with no fallback took the thread: ' || r::text);
  perform pg_temp.expect(not exists (select 1 from threads where title in ('Never written two', 'Never written three', 'Never written four')), 'a thread was written for a dropped pitch');

  -- The persona benched since: dropped.
  p := pg_temp.fill('open', 'pt-late', null, null, 'Late bench', 'pt-a1');
  insert into staff_offices (staff, office, cause) values ('pt-late', 'benched', 'admin');
  threads_before := (select count(*) from threads);
  r := write_pitch_thread(p, 'Benched thread', 'Words.', 'pt-z');
  perform pg_temp.expect(r ->> 'status' = 'dropped' and r ->> 'why' = 'the persona is no longer on staff', 'a benched persona''s pitch was not dropped: ' || r::text);
  select * into row_ from staff_pitches where id = p;
  perform pg_temp.expect(row_.state = 'dropped' and row_.why = 'the persona is no longer on staff' and row_.ended_at is not null and (select count(*) from threads) = threads_before, 'the benched persona''s pitch is wrong, or wrote a thread: ' || to_jsonb(row_)::text);

  -- A title over titleMaxLength (120), a blank title and a blank body raise, and the pitch stays open with no thread.
  p := pg_temp.fill('open', 'pt-mem', null, null, 'Too long', 'pt-a1');
  threads_before := (select count(*) from threads);
  perform pg_temp.expect(pg_temp.coded(format('select write_pitch_thread(%s, %L, ''Words.'')', p, repeat('t', 121))) is not null, 'a title of 121 characters was accepted');
  perform pg_temp.expect(pg_temp.coded(format('select write_pitch_thread(%s, %L, ''Words.'')', p, '   ')) is not null, 'a blank title was accepted');
  perform pg_temp.expect(pg_temp.coded(format('select write_pitch_thread(%s, ''A title'', %L)', p, E' \n ')) is not null, 'a blank body was accepted');
  perform pg_temp.expect((select state from staff_pitches where id = p) = 'open' and (select count(*) from threads) = threads_before, 'a refused write changed the pitch or wrote a thread');
  -- The title at its bound is fine.
  r := write_pitch_thread(p, repeat('t', 120), 'Words.');
  perform pg_temp.expect(r ->> 'status' = 'written', 'a title of 120 characters was refused: ' || r::text);

  -- A pitch that is not open, in each way: passed, dropped, lapsed.
  p := pg_temp.fill('passed', 'pt-mem', null, null, 'Passed', 'pt-a1');
  perform pg_temp.expect(pg_temp.coded(format('select write_pitch_thread(%s, ''A title'', ''Words.'')', p)) = '55000 that pitch is no longer open', 'a passed pitch was written');
  p := pg_temp.fill('lapsed', 'pt-mem', null, null, 'Lapsed', 'pt-a1');
  perform pg_temp.expect(pg_temp.coded(format('select write_pitch_thread(%s, ''A title'', ''Words.'')', p)) = '55000 that pitch is no longer open', 'a lapsed pitch was written');
end $$;

-- ---- pass_pitch and drop_pitch ----
do $$
declare
  p bigint; r jsonb; row_ staff_pitches%rowtype; v text;
begin
  perform pg_temp.clear(); perform pg_temp.pool(7);
  -- A blank reason: "no reason given".
  foreach v in array array['', '   '] loop
    p := pg_temp.fill('open', 'pt-mem');
    r := pass_pitch(p, v);
    select * into row_ from staff_pitches where id = p;
    perform pg_temp.expect(r ->> 'status' = 'passed' and row_.state = 'passed' and row_.why = 'no reason given' and row_.ended_at between now() - interval '1 minute' and now() + interval '5 minutes' and row_.thread is null,
      format('a pass with the reason %L is wrong: %s %s', v, r, to_jsonb(row_)));
  end loop;
  -- A reason is trimmed, and cut to 280.
  p := pg_temp.fill('open', 'pt-mem');
  r := pass_pitch(p, '  Not my thing.  ');
  perform pg_temp.expect(r ->> 'status' = 'passed' and (select why from staff_pitches where id = p) = 'Not my thing.', 'a reason was not trimmed: ' || r::text);
  p := pg_temp.fill('open', 'pt-mem');
  perform pass_pitch(p, repeat('r', 400));
  perform pg_temp.expect((select char_length(why) from staff_pitches where id = p) = 280, 'a reason of 400 characters was not cut to 280');
  -- Not open: 55000, and the row is as it was.
    perform pg_temp.expect(pg_temp.coded(format('select pass_pitch(%s, ''Again'')', p)) = '55000 that pitch is no longer open', 'a passed pitch was passed again');
    perform pg_temp.expect(pg_temp.coded(format('select drop_pitch(%s, ''Again'')', p)) = '55000 that pitch is no longer open', 'a passed pitch was dropped');
    p := pg_temp.fill('written', 'pt-mem');
    perform pg_temp.expect(pg_temp.coded(format('select pass_pitch(%s, ''Again'')', p)) = '55000 that pitch is no longer open', 'a written pitch was passed');
    perform pg_temp.expect((select state = 'written' from staff_pitches where id = p), 'the refused pass changed the pitch');
  -- drop_pitch, as pass_pitch to dropped.
  p := pg_temp.fill('open', 'pt-mem');
  r := drop_pitch(p, '  The persona is not in the roster.  ');
  select * into row_ from staff_pitches where id = p;
  perform pg_temp.expect(r ->> 'status' = 'dropped' and row_.state = 'dropped' and row_.why = 'The persona is not in the roster.' and row_.ended_at is not null, 'drop_pitch is wrong: ' || r::text || ' ' || to_jsonb(row_)::text);
  p := pg_temp.fill('open', 'pt-mem');
  perform drop_pitch(p, '');
  perform pg_temp.expect((select why from staff_pitches where id = p) = 'no reason given', 'a drop with no reason did not say so');
  p := pg_temp.fill('open', 'pt-mem');
  perform drop_pitch(p, repeat('d', 400));
  perform pg_temp.expect((select char_length(why) from staff_pitches where id = p) = 280, 'a drop reason of 400 characters was not cut to 280');
  perform pg_temp.expect(pg_temp.coded(format('select drop_pitch(%s, ''Again'')', p)) = '55000 that pitch is no longer open', 'a dropped pitch was dropped again');
end $$;

-- ---- staff_notes_recent holds the persona's passes ----
do $$
declare
  t0 timestamptz := now();
  first_post uuid; second_post uuid; other_post uuid;
  p1 bigint; p2 bigint;
  r jsonb;
  n1 text := 'Note one: thinking about turtles.';
  n2 text := 'Note two: still thinking.';
  line1 text := 'I passed on a thread about "Mario Kart": Not my scene.';
  line2 text := 'I passed on a thread about "Zelda": Too heavy.';
begin
  perform pg_temp.clear(); perform pg_temp.pool(7);
  first_post := (write_staff_thread('pt-mem', 'general', 'Notes post one', 'Words one.') -> 'act' ->> 'id')::uuid;
  second_post := (write_staff_thread('pt-mem', 'general', 'Notes post two', 'Words two.') -> 'act' ->> 'id')::uuid;
  other_post := (write_staff_thread('pt-mod', 'general', 'Mod notes post', 'Words three.') -> 'act' ->> 'id')::uuid;
  insert into staff_notes (staff, act, body, at) values ('pt-mem', first_post, n1, t0 - interval '2 hours'), ('pt-mem', second_post, n2, t0 - interval '30 minutes'), ('pt-mod', other_post, 'A Mod''s note.', t0 - interval '10 minutes');
  p1 := pg_temp.fill('passed', 'pt-mem', t0 - interval '1 hour', 'Not my scene.', 'Mario Kart');
  p2 := pg_temp.fill('open', 'pt-mem', null, null, 'Zelda');
  perform pass_pitch(p2, '  Too heavy.  ');
  -- Not passes: another persona's pass, and this persona's lapsed, dropped, written and open ones.
  perform pg_temp.fill('passed', 'pt-mod', t0 - interval '5 minutes', 'A Mod''s pass.', 'Mod subject');
  perform pg_temp.fill('lapsed', 'pt-mem', t0 - interval '20 minutes', 'Lapsed words.', 'Lapsed subject');
  perform pg_temp.fill('dropped', 'pt-mem', t0 - interval '20 minutes', 'Dropped words.', 'Dropped subject');
  perform pg_temp.fill('written', 'pt-mem', t0 - interval '20 minutes', null, 'Written subject');
  perform pg_temp.fill('open', 'pt-mem', null, null, 'Open subject');

  r := staff_notes_recent('pt-mem', null, 10);
  perform pg_temp.expect(r = jsonb_build_array(n1, line1, n2, line2), 'the notes with the passes, in time order, are not [note, pass, note, pass]: ' || r::text);
  -- Since: only what ended after it.
  r := staff_notes_recent('pt-mem', t0 - interval '45 minutes', 10);
  perform pg_temp.expect(r = jsonb_build_array(n2, line2), 'since 45 minutes ago: ' || r::text);
  r := staff_notes_recent('pt-mem', t0 - interval '90 minutes', 10);
  perform pg_temp.expect(r = jsonb_build_array(line1, n2, line2), 'since 90 minutes ago (the pass of an hour ago is kept, the note of two hours is not): ' || r::text);
  -- Most counts both, newest kept, oldest first.
  r := staff_notes_recent('pt-mem', null, 3);
  perform pg_temp.expect(r = jsonb_build_array(line1, n2, line2), 'most 3 does not keep the newest three, oldest first: ' || r::text);
  r := staff_notes_recent('pt-mem', null, 1);
  perform pg_temp.expect(r = jsonb_build_array(line2), 'most 1 does not keep the newest: ' || r::text);
  perform pg_temp.expect(staff_notes_recent('pt-mem', null, 0) = '[]'::jsonb, 'most 0 is not []');
  -- A persona with a pass and no note.
  perform pg_temp.expect(staff_notes_recent('pt-mod', null, 10) = jsonb_build_array('A Mod''s note.', 'I passed on a thread about "Mod subject": A Mod''s pass.'), 'a Mod''s notes and passes: ' || staff_notes_recent('pt-mod', null, 10)::text);
  perform pg_temp.expect(staff_notes_recent('pt-late', null, 10) = '[]'::jsonb, 'a persona with nothing has a list');
end $$;

-- ---- digest_pitches(since, until): the digest's part ----
do $$
declare
  until_ timestamptz := now() + interval '1 minute';
  ann uuid := (select owner from characters where name = 'Pt Ann');
  bob uuid := (select owner from characters where name = 'Pt Bob');
  cat uuid := (select owner from characters where name = 'Pt Cat');
  bob_c uuid := (select id from characters where name = 'Pt Bob');
  cat_c uuid := (select id from characters where name = 'Pt Cat');
  th uuid; th0 uuid; p1 uuid; p2 uuid; p3 uuid;
  w bigint; w0 bigint; pa bigint; la bigint; dr bigint; old bigint;
  r jsonb; l jsonb; e jsonb; i integer; ids bigint[];
begin
  perform pg_temp.clear(); perform pg_temp.pool(7);
  -- A thread with a first post, two replies, and three reactions.
  th := tests.thread('Digest thread title');
  p1 := tests.post(pg_temp.player_char(), th, 'The first post.');
  p2 := tests.post(bob_c, th, 'A reply.');
  p3 := tests.post(cat_c, th, 'Another reply.');
  perform tests.become(bob); perform react(p1, bob_c, 'up'); perform tests.unbecome();
  perform tests.become(cat); perform react(p1, cat_c, 'up'); perform react(p2, cat_c, 'wow'); perform tests.unbecome();
  th0 := tests.thread('Digest thread with no replies');
  perform tests.post(pg_temp.player_char(), th0, 'Only the first post.');

  w := pg_temp.fill('written', 'pt-mem', until_ - interval '1 day' + interval '1 hour', null, 'A written subject', 'pt-a1', until_ - interval '1 day', th, p1);
  w0 := pg_temp.fill('written', 'pt-late', until_ - interval '2 days' + interval '1 hour', null, 'A written subject with no replies', '', until_ - interval '2 days', th0, (select id from acts where thread = th0 order by seq limit 1));
  pa := pg_temp.fill('passed', 'pt-mem', until_ - interval '3 days' + interval '1 hour', 'Not my scene.', 'A passed subject', 'pt-z', until_ - interval '3 days');
  la := pg_temp.fill('lapsed', 'pt-mem', until_ - interval '4 days' + interval '1 hour', 'the next meeting came before it was written', 'A lapsed subject', '', until_ - interval '4 days');
  dr := pg_temp.fill('open', 'pt-mem', null, null, 'An open subject', '', until_ - interval '5 days');
  old := pg_temp.fill('passed', 'pt-mem', until_ - interval '8 days' + interval '1 hour', 'Too old.', 'An old subject', '', until_ - interval '8 days');

  r := digest_pitches(until_ - interval '7 days', until_);
  l := case when jsonb_typeof(r) = 'object' then r -> 'list' else r end;
  perform pg_temp.expect(jsonb_typeof(l) = 'array', 'digest_pitches does not give an array of pitches: ' || r::text);
  perform pg_temp.expect(jsonb_array_length(l) = 5, 'digest_pitches lists the five pitches of the seven days, not the older one: ' || l::text);
  select array_agg((x ->> 'id')::bigint order by o) into ids from jsonb_array_elements(l) with ordinality t(x, o);
  perform pg_temp.expect(ids = array[w, w0, pa, la, dr], 'digest_pitches is not newest first: ' || l::text);

  e := l -> 0;
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(e) k) = array['at', 'board', 'id', 'reactions', 'replies', 'staff', 'state', 'subject', 'thread', 'why'],
    'a digest pitch''s keys are not id, staff, subject, board, state, why, at, thread, replies, reactions: ' || e::text);
  perform pg_temp.expect(e ->> 'staff' = 'pt-mem' and e ->> 'subject' = 'A written subject' and e ->> 'board' = 'pt-a1' and e ->> 'state' = 'written' and (e ->> 'at')::timestamptz = until_ - interval '1 day',
    'the written pitch''s own fields are wrong: ' || e::text);
  perform pg_temp.expect((e #>> '{thread,id}')::uuid = th and e #>> '{thread,title}' = 'Digest thread title' and (select count(*) from jsonb_object_keys(e -> 'thread')) = 2, 'the written pitch''s thread is wrong: ' || e::text);
  perform pg_temp.expect((e ->> 'replies')::integer = 2, 'the written pitch''s replies are not the two posts after the first: ' || e::text);
  perform pg_temp.expect((e ->> 'reactions')::integer = 3, 'the written pitch''s reactions are not the three on its thread''s posts: ' || e::text);
  e := l -> 1;
  perform pg_temp.expect(e ->> 'state' = 'written' and (e ->> 'replies')::integer = 0 and (e ->> 'reactions')::integer = 0 and (e #>> '{thread,title}') = 'Digest thread with no replies', 'a written pitch with no replies or reactions is wrong: ' || e::text);
  e := l -> 2;
  perform pg_temp.expect(e ->> 'state' = 'passed' and e ->> 'why' = 'Not my scene.' and e -> 'thread' = 'null'::jsonb and e -> 'replies' = 'null'::jsonb and e -> 'reactions' = 'null'::jsonb and e ->> 'board' = 'pt-z',
    'a passed pitch is wrong (its why, and nulls for thread, replies and reactions): ' || e::text);
  e := l -> 3;
  perform pg_temp.expect(e ->> 'state' = 'lapsed' and e ->> 'why' = 'the next meeting came before it was written' and e -> 'thread' = 'null'::jsonb and e -> 'replies' = 'null'::jsonb and e -> 'reactions' = 'null'::jsonb, 'a lapsed pitch is wrong: ' || e::text);
  e := l -> 4;
  perform pg_temp.expect(e ->> 'state' = 'open' and e -> 'why' = 'null'::jsonb and e -> 'thread' = 'null'::jsonb and e -> 'replies' = 'null'::jsonb and e -> 'reactions' = 'null'::jsonb, 'an open pitch is wrong: ' || e::text);
  -- It names no reactor, owner or class.
  perform pg_temp.expect(position(ann::text in r::text) = 0 and position(bob::text in r::text) = 0 and position(cat::text in r::text) = 0 and position(bob_c::text in r::text) = 0 and position(cat_c::text in r::text) = 0,
    'digest_pitches names an account or a reactor''s character: ' || r::text);

  -- At most 20, newest first.
  perform pg_temp.clear();
  for i in 1..22 loop
    perform pg_temp.fill('passed', 'pt-mem', until_ - i * interval '1 minute' + interval '1 second', 'Reason ' || i, 'Subject ' || i, '', until_ - i * interval '1 minute');
  end loop;
  r := digest_pitches(until_ - interval '7 days', until_);
  l := case when jsonb_typeof(r) = 'object' then r -> 'list' else r end;
  perform pg_temp.expect(jsonb_array_length(l) = 20 and l -> 0 ->> 'subject' = 'Subject 1' and l -> 19 ->> 'subject' = 'Subject 20', 'digest_pitches is not the newest 20: ' || jsonb_array_length(l) || ' ' || (l -> 0 ->> 'subject'));
  -- None: an empty list.
  perform pg_temp.clear();
  r := digest_pitches(until_ - interval '7 days', until_);
  l := case when jsonb_typeof(r) = 'object' then r -> 'list' else r end;
  perform pg_temp.expect(l = '[]'::jsonb, 'digest_pitches with no pitches is not an empty list: ' || r::text);
end $$;

-- ---- The doors: security definer, the service's alone ----
do $$
declare
  fns text[] := array['pitches_left(timestamptz)', 'pitch_boards()', 'open_pitches()', 'write_pitch_thread(bigint, text, text, text)', 'pass_pitch(bigint, text)', 'drop_pitch(bigint, text)', 'digest_pitches(timestamptz, timestamptz)'];
  f text; rl text; refused boolean;
begin
  foreach f in array fns loop
    foreach rl in array array['public', 'anon', 'authenticated'] loop
      perform pg_temp.expect(not has_function_privilege(rl, f, 'execute'), rl || ' may execute ' || f);
    end loop;
    perform pg_temp.expect(has_function_privilege('service_role', f, 'execute'), 'service_role may not execute ' || f);
    perform pg_temp.expect((select p.prosecdef from pg_proc p where p.oid = f::regprocedure), f || ' is not security definer');
  end loop;
  -- Owned as the other digest parts are (0464).
  perform pg_temp.expect((select p.proowner from pg_proc p where p.oid = 'digest_pitches(timestamptz, timestamptz)'::regprocedure) = (select p.proowner from pg_proc p where p.oid = 'digest_requests(timestamptz, timestamptz)'::regprocedure),
    'digest_pitches is owned by ' || (select pg_get_userbyid(p.proowner) from pg_proc p where p.oid = 'digest_pitches(timestamptz, timestamptz)'::regprocedure) || ', not as digest_requests is');
  -- A pitch is not reachable by a client through the functions' names either: a visitor calling one is refused.
  perform tests.become_anon();
  begin
    perform open_pitches();
    refused := false;
  exception when insufficient_privilege then refused := true;
  end;
  perform tests.unbecome();
  perform pg_temp.expect(refused, 'a visitor read open_pitches');
end $$;
