-- A pitch keeps its link (docs/plans/2026-12-21-pitch-source-links-plan.md, Task 2; boundary supabase/migrations/0501_pitch_source_url.sql), what must not change [holds]:
-- a meeting's payload with no `source_url` is stored as it is today, the digest's role is granted no read of the link, and digest_pitches returns what it returns
-- today. Every check here passes on a database that has the bare column and none of the build, and must still pass on the build's. One file, one case: it
-- raises an exception when a check fails.
--
-- The instance is set up as supabase/tests/0495-staff-pitches.acceptance.sql sets it up (the Boss pt-boss, a Mod, a member; pitchesWeekly 7).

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

select pg_temp.pool(7);

-- ---- A payload with no source_url behaves as today ----
do $$
declare
  m bigint; r jsonb; row_ staff_pitches%rowtype;
begin
  perform pg_temp.clear();
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'Is the Wii U underrated?', 'pt-a1', 'consoles', 'feed', 'A headline about the Wii U')));
  perform pg_temp.expect(r ->> 'status' = 'applied' and r ->> 'pitch' = 'stored', 'a pitch with no source_url was not stored: ' || r::text);
  select * into row_ from staff_pitches where meeting = m;
  perform pg_temp.expect(found and row_.state = 'open' and row_.staff = 'pt-mem' and row_.board = 'pt-a1' and row_.subject = 'Is the Wii U underrated?' and row_.interest = 'consoles'
    and row_.source_kind = 'feed' and row_.source_text = 'A headline about the Wii U' and row_.source_url is null, 'the stored pitch is wrong: ' || coalesce(to_jsonb(row_)::text, 'none'));
  perform pg_temp.clear();
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem', 'A day pitch', '', '', 'day', '1996: X.')));
  select * into row_ from staff_pitches where meeting = m;
  perform pg_temp.expect(r ->> 'pitch' = 'stored' and row_.source_kind = 'day' and row_.source_text = '1996: X.' and row_.source_url is null, 'a day pitch was not stored as it is today: ' || coalesce(to_jsonb(row_)::text, 'none'));
  perform pg_temp.clear();
  m := pg_temp.newm();
  r := pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch('pt-mem')));
  select * into row_ from staff_pitches where meeting = m;
  perform pg_temp.expect(r ->> 'pitch' = 'stored' and row_.source_kind is null and row_.source_text is null and row_.source_url is null, 'a pitch with no source was not stored as it is today: ' || coalesce(to_jsonb(row_)::text, 'none'));
  perform pg_temp.clear();
  r := pg_temp.apply(pg_temp.newm());
  perform pg_temp.expect(r ->> 'pitch' = 'none', 'a payload with no pitch did not answer none: ' || r::text);
  r := pg_temp.applied(pg_temp.pitch('pt-bench'));
  perform pg_temp.expect(r ->> 'pitch' like 'refused: %' and not exists (select 1 from staff_pitches), 'a benched persona''s pitch was not refused: ' || r::text);
end $$;

-- ---- open_pitches lists a pitch with no link exactly as today: no source_url key ----
do $$
declare
  e jsonb;
begin
  perform pg_temp.clear();
  perform pg_temp.fill('open', 'pt-late', null, null, 'A subject', 'pt-z', now() - interval '1 hour');
  e := open_pitches() -> 0;
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(e) k) = array['at', 'board', 'id', 'interest', 'meeting', 'source_kind', 'source_text', 'staff', 'subject'],
    'an open pitch with no link is not listed as today: ' || e::text);
  perform pg_temp.expect(e -> 'source_kind' = 'null'::jsonb and e -> 'source_text' = 'null'::jsonb, 'its source is not null as today: ' || e::text);
end $$;

-- ---- Nothing else of the table changes: its policy, and what each role may do with it ----
do $$
declare
  c text;
  seen text[];
begin
  perform pg_temp.expect((select relrowsecurity from pg_class where oid = 'staff_pitches'::regclass), 'row level security is not on for staff_pitches');
  perform pg_temp.expect((select count(*) from pg_policies where tablename = 'staff_pitches') = 1
    and exists (select 1 from pg_policies where tablename = 'staff_pitches' and policyname = 'digest_reads' and cmd = 'SELECT' and roles = '{kayfabb_digest}'),
    'the one policy on staff_pitches is not digest_reads, a select policy for kayfabb_digest');
  -- The digest role reads the columns it read, and no other: not the link.
  select array_agg(attname::text order by attname) into seen from pg_attribute where attrelid = 'staff_pitches'::regclass and attnum > 0 and not attisdropped
    and has_column_privilege('kayfabb_digest', 'staff_pitches', attname, 'select');
  perform pg_temp.expect(seen = array['at', 'board', 'id', 'post', 'staff', 'state', 'subject', 'thread', 'why'], 'kayfabb_digest reads ' || coalesce(seen::text, 'nothing') || ', not what it read before');
  perform pg_temp.expect(not has_table_privilege('kayfabb_digest', 'staff_pitches', 'insert,update,delete'), 'kayfabb_digest can write staff_pitches');
  foreach c in array array['anon', 'authenticated', 'public'] loop
    perform pg_temp.expect(not has_table_privilege(c, 'staff_pitches', 'select,insert,update,delete') and not exists (select 1 from pg_attribute where attrelid = 'staff_pitches'::regclass and attnum > 0 and not attisdropped
      and (has_column_privilege(c, 'staff_pitches', attname, 'select') or has_column_privilege(c, 'staff_pitches', attname, 'insert') or has_column_privilege(c, 'staff_pitches', attname, 'update'))),
      c || ' reaches staff_pitches');
  end loop;
end $$;

-- ---- digest_pitches returns what it returns today: the link is not in it ----
do $$
declare
  p bigint; th uuid; po uuid;
  r jsonb; l jsonb; e jsonb;
  until_ timestamptz := now() + interval '1 hour';
begin
  perform pg_temp.clear();
  th := tests.thread('Digest thread');
  po := tests.post(pg_temp.player_char(), th, 'Digest post.');
  insert into staff_pitches (meeting, staff, board, subject, source_kind, source_text, source_url, state, why, thread, post, at, ended_at)
  values (pg_temp.newm(), 'pt-mem', 'pt-a1', 'A written subject', 'feed', 'A headline', 'https://a.example/1', 'written', 'filler', th, po, until_ - interval '1 day', until_ - interval '23 hours');
  perform pg_temp.fill('open', 'pt-late', null, null, 'An open subject', 'pt-z', until_ - interval '2 hours');
  r := digest_pitches(until_ - interval '7 days', until_);
  l := r -> 'list';
  perform pg_temp.expect(jsonb_typeof(l) = 'array' and jsonb_array_length(l) = 2, 'digest_pitches does not list the two pitches: ' || r::text);
  for e in select x from jsonb_array_elements(l) x loop
    perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(e) k) = array['at', 'board', 'id', 'reactions', 'replies', 'staff', 'state', 'subject', 'thread', 'why'],
      'a digest pitch''s keys are not id, staff, subject, board, state, why, at, thread, replies, reactions: ' || e::text);
  end loop;
  perform pg_temp.expect(r::text not like '%source%' and r::text not like '%https://%', 'digest_pitches carries a source: ' || r::text);
  -- The written pitch has a link, and the part still names no one.
  perform pg_temp.expect(r -> 'named' = '[]'::jsonb, 'digest_pitches names someone: ' || r::text);
end $$;
