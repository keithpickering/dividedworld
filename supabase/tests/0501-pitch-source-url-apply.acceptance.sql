-- A pitch keeps its link (docs/plans/2026-12-21-pitch-source-links-plan.md, Task 2; boundary supabase/migrations/0501_pitch_source_url.sql): apply_meeting reads
-- the pitch's `source_url`, stores it when the pitch is stored, its source_kind is 'feed' and the link, trimmed, passes the column's checks, and otherwise
-- stores the pitch with a null link; the answer's `pitch` is 'stored' either way. One file, one case: it raises an exception when a check fails.
--
-- The instance is set up as supabase/tests/0495-staff-pitches.acceptance.sql sets it up (the Boss pt-boss, a Mod, a member; the pool says pitchesWeekly 7, so a case
-- may store as many pitches as it needs, one a meeting, each case clearing the table before it).
--
-- Not decided by the Spec, so not asserted: the words of a refusal, and whether an address with no host after its scheme but with a character after it is a link.
-- A feed source with a blank text is no source (today's rule), so its pitch has no kind and no link; that is asserted, since a link with no feed source to belong
-- to would be refused by the column and must not cost the pitch.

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

-- A pitch as the meeting's payload carries it, with a link: `url_` is the JSON value given for source_url (a SQL NULL leaves the key out).
create function pg_temp.pitch_u(kind_ text, text_ text, url_ jsonb) returns jsonb language sql as $$
  select pg_temp.pitch('pt-mem', 'Is the Wii U underrated?', '', 'consoles', kind_, text_) || case when url_ is null then '{}'::jsonb else jsonb_build_object('source_url', url_) end
$$;

-- The row a new meeting stored for the pitch given, and the answer's `pitch`: [kind, url, answer].
create function pg_temp.stored(pitch_ jsonb) returns text[] language plpgsql as $$
declare
  m bigint := pg_temp.newm();
  r jsonb := pg_temp.apply(m, jsonb_build_object('pitch', pitch_));
  row_ staff_pitches%rowtype;
begin
  select * into row_ from staff_pitches where meeting = m;
  if not found then return array['no row', null, r ->> 'pitch']; end if;
  return array[coalesce(row_.source_kind, 'null'), row_.source_url, r ->> 'pitch'];
end $$;

do $$
declare
  got text[];
  long text := 'https://a.example/' || repeat('x', 382);
begin
  perform pg_temp.clear();
  -- The Spec's table.
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', '"https://a.example/1"'));
  perform pg_temp.expect(got = array['feed', 'https://a.example/1', 'stored'], 'a feed pitch with a link was not stored with it: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', '"  https://a.example/1  "'));
  perform pg_temp.expect(got = array['feed', 'https://a.example/1', 'stored'], 'a link with spaces around it was not stored trimmed: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('day', '1996: X.', '"https://a.example/1"'));
  perform pg_temp.expect(got = array['day', null, 'stored'], 'a day pitch with a link was not stored with a null link: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', '"javascript:alert(1)"'));
  perform pg_temp.expect(got = array['feed', null, 'stored'], 'a feed pitch with a javascript: link was not stored with a null link: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', '"https://a.example/[b]"'));
  perform pg_temp.expect(got = array['feed', null, 'stored'], 'a feed pitch with a link holding [ ] was not stored with a null link: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', '5'));
  perform pg_temp.expect(got = array['feed', null, 'stored'], 'a feed pitch with a number for its link was not stored with a null link: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', null));
  perform pg_temp.expect(got = array['feed', null, 'stored'], 'a feed pitch with no link was not stored with a null link: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u(null, null, '"https://a.example/1"'));
  perform pg_temp.expect(got = array['null', null, 'stored'], 'a pitch with no source and a link was not stored with no source and a null link: ' || got::text);
  -- The same table's rows are not a table of what is stored: a link that was stored is the one given. Each of these differs from the row above in one thing.
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', '"http://a.example"'));
  perform pg_temp.expect(got = array['feed', 'http://a.example', 'stored'], 'an http link was not stored: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', '"https://a.example/a?b=1&c=2"'));
  perform pg_temp.expect(got = array['feed', 'https://a.example/a?b=1&c=2', 'stored'], 'a link with a query was not stored whole: ' || got::text);
  -- What the column would refuse is never what costs the pitch: it is stored, with a null link.
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', 'null'::jsonb));
  perform pg_temp.expect(got = array['feed', null, 'stored'], 'a JSON null link did not store the pitch with a null link: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', '"   "'));
  perform pg_temp.expect(got = array['feed', null, 'stored'], 'a blank link did not store the pitch with a null link: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', '"https://a.example/a b"'));
  perform pg_temp.expect(got = array['feed', null, 'stored'], 'a link with a space inside did not store the pitch with a null link: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', '"HTTPS://a.example/1"'));
  perform pg_temp.expect(got = array['feed', null, 'stored'], 'an upper-case scheme did not store the pitch with a null link: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', '"ftp://a.example/1"'));
  perform pg_temp.expect(got = array['feed', null, 'stored'], 'an ftp link did not store the pitch with a null link: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', to_jsonb('https://a.example/' || repeat('x', 383))));
  perform pg_temp.expect(got = array['feed', null, 'stored'], 'a link of 401 characters did not store the pitch with a null link: ' || got::text);
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', 'A headline', to_jsonb(long)));
  perform pg_temp.expect(got = array['feed', long, 'stored'], 'a link of 400 characters was not stored whole: ' || got::text);
  -- A source with a blank text is no source, as today, so the link has nothing to belong to.
  perform pg_temp.clear();
  got := pg_temp.stored(pg_temp.pitch_u('feed', '   ', '"https://a.example/1"'));
  perform pg_temp.expect(got = array['null', null, 'stored'], 'a feed source with a blank text and a link was not stored with no source and a null link: ' || got::text);
  -- A link that is not an object's string field is never an error for the meeting: the answer is still applied.
  perform pg_temp.clear();
  perform pg_temp.expect(pg_temp.applied(pg_temp.pitch_u('feed', 'A headline', '{"a": 1}')) ->> 'status' = 'applied', 'an object for a link failed the meeting');
  perform pg_temp.expect((select source_url from staff_pitches) is null and (select source_kind from staff_pitches) = 'feed', 'an object for a link did not store the pitch with a null link');
  perform pg_temp.clear();
  perform pg_temp.expect(pg_temp.applied(pg_temp.pitch_u('feed', 'A headline', '["https://a.example/1"]')) ->> 'status' = 'applied', 'an array for a link failed the meeting');
  perform pg_temp.expect((select source_url from staff_pitches) is null and (select source_kind from staff_pitches) = 'feed', 'an array for a link did not store the pitch with a null link');
end $$;

-- A stored pitch's link is what open_pitches lists for it.
do $$
declare
  m bigint;
  e jsonb;
begin
  perform pg_temp.clear();
  m := pg_temp.newm();
  perform pg_temp.apply(m, jsonb_build_object('pitch', pg_temp.pitch_u('feed', 'A headline', '"https://a.example/1"')));
  e := pg_temp.listed(m) -> 0;
  perform pg_temp.expect(e ->> 'source_url' = 'https://a.example/1', 'open_pitches does not list the link the meeting stored: ' || coalesce(e::text, 'none'));
end $$;
