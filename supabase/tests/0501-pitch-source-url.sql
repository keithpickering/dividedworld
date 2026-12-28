-- A pitch keeps its link, the builder's own tests (docs/plans/2026-12-21-pitch-source-links-plan.md, Task 2). The acceptance files beside this one (0501-pitch-source-url*.acceptance.sql)
-- hold the Spec's cases; this file holds the build's own: each check of the column on its own (a null kind refused too, the 400-character edge, each character the pattern bars),
-- the trigger refusing the link as it refuses the other words, apply_meeting's table row by row with trimming and non-strings, the answer's `pitch` being 'stored' either way,
-- open_pitches' key only where there is a link, and the digest role's part unchanged (no read of source_url, digest_pitches as it was).
--
-- Personas: pu-boss (the open season's Boss).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

create temp sequence pu_slots;
create function pg_temp.newm() returns bigint language sql as $$
  select (begin_meeting('2033-03-01T00:00:00Z'::timestamptz + nextval('pu_slots') * interval '1 hour') ->> 'meeting')::bigint
$$;

create function pg_temp.apply(m bigint, extra jsonb default '{}') returns jsonb language sql as $$
  select apply_meeting(m, jsonb_build_object('boss', 'pu-boss', 'weekly_moves', 0, 'bank_cap', 10, 'moves', '[]'::jsonb, 'orders', '[]'::jsonb, 'record', '{}'::jsonb) || extra)
$$;

-- A feed pitch row with the given link (SQL literal text), refused or not.
create function pg_temp.feed(url_ text, kind_ text default '''feed''') returns text language sql as $$
  select pg_temp.coded(format('insert into staff_pitches (meeting, staff, board, subject, source_kind, source_text, source_url) values (%s, ''pu-boss'', '''', ''S'', %s, %s, %s)',
    pg_temp.newm(), kind_, case when kind_ = 'null' then 'null' else '''A headline''' end, url_))
$$;

-- Applies a meeting whose pitch is as given (the persona and a subject are filled in); returns {kind, url, pitch}.
create function pg_temp.pitch_of(extra jsonb) returns text[] language plpgsql as $$
declare
  m bigint := pg_temp.newm();
  r jsonb;
  row_ staff_pitches;
begin
  r := pg_temp.apply(m, jsonb_build_object('pitch', jsonb_build_object('staff', 'pu-boss', 'subject', 'A subject', 'board', '', 'interest', '') || extra));
  select * into row_ from staff_pitches where meeting = m;
  return array[coalesce(row_.source_kind, 'null'), coalesce(row_.source_url, 'null'), r ->> 'pitch'];
end $$;

do $$
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Pu Boss', 'pu-boss', 'persona', now());
  insert into settings (key, value) values ('structuralHoldHours', '24') on conflict (key) do update set value = excluded.value;
  insert into settings (key, value) values ('modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 2, 'most', 12), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
    'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 60, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
    'cap', jsonb_build_object('punishments', 3, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15, 'concessionsPerDay', 60, 'concessionWriteMinutes', 15))
    on conflict (key) do update set value = excluded.value;
  update seasons set boss = 'pu-boss' where ends_at is null;
  insert into move_bank (staff, balance, as_of) values ('pu-boss', 20, now());
  insert into settings (key, value) values ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8,
    "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2},
    "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}},
    "turns": {"waitHours": 48, "perThread": 2, "perSession": 4}, "charsPerDay": 780000, "readMost": 40000, "chatterCron": "37 17 * * *", "pitchesWeekly": 7}')
  on conflict (key) do update set value = excluded.value;
end $$;

-- ---- The column's checks, each on its own ----
do $$
begin
  perform pg_temp.expect(pg_temp.feed('null') is null, 'a feed pitch with no link was refused');
  perform pg_temp.expect(pg_temp.feed('''https://a.example/1''') is null, 'a good https link was refused');
  perform pg_temp.expect(pg_temp.feed('''http://a.example/1''') is null, 'a good http link was refused');
  perform pg_temp.expect(pg_temp.feed(quote_literal('https://a.example/' || repeat('x', 400 - 18))) is null, 'a link of exactly 400 characters was refused');
  perform pg_temp.expect(pg_temp.feed(quote_literal('https://a.example/' || repeat('x', 400 - 17))) like '23514 %', 'a link of 401 characters was not refused by a check');
  perform pg_temp.expect(pg_temp.feed('''https://a.example/1''', '''day''') like '23514 %', 'a link on a day pitch was not refused by a check');
  -- a null kind (and so a null text): the link is refused too
  perform pg_temp.expect(pg_temp.feed('''https://a.example/1''', 'null') like '23514 %', 'a link on a pitch with no source kind was not refused by a check');
  perform pg_temp.expect(pg_temp.feed('''ftp://a.example/1''') like '23514 %', 'an ftp link was not refused');
  perform pg_temp.expect(pg_temp.feed('''javascript:alert(1)''') like '23514 %', 'a javascript link was not refused');
  perform pg_temp.expect(pg_temp.feed('''https://''') like '23514 %', 'a link with nothing after the scheme was not refused');
  perform pg_temp.expect(pg_temp.feed('''https://a.example/a b''') like '23514 %', 'a link with a space was not refused');
  perform pg_temp.expect(pg_temp.feed(quote_literal('https://a.example/a' || chr(10) || 'b')) like '23514 %', 'a link with a line break was not refused');
  perform pg_temp.expect(pg_temp.feed(quote_literal('https://a.example/a' || chr(9))) like '23514 %', 'a link with a tab was not refused');
  perform pg_temp.expect(pg_temp.feed('''https://a.example/[b]''') like '23514 %', 'a link with brackets was not refused');
  perform pg_temp.expect(pg_temp.feed('''https://a.example/<b>''') like '23514 %', 'a link with angle brackets was not refused');
  perform pg_temp.expect(pg_temp.feed('''https://a.example/"b"''') like '23514 %', 'a link with a double quote was not refused');
  perform pg_temp.expect(pg_temp.feed('''https://a.example/\b''') like '23514 %', 'a link with a backslash was not refused');
  perform pg_temp.expect(pg_temp.feed('''https://a.example/`b`''') like '23514 %', 'a link with a backtick was not refused');
  perform pg_temp.expect(pg_temp.feed('''  https://a.example/1''') like '23514 %', 'an untrimmed link was not refused');
  perform pg_temp.expect(pg_temp.feed('''HTTPS://a.example/1''') like '23514 %', 'an uppercase scheme was accepted when the pattern is lower case');
end $$;

-- ---- The trigger refuses a change of the link with the message and code the other words get ----
do $$
declare
  p bigint;
  words text;
  link_ text;
begin
  insert into staff_pitches (meeting, staff, board, subject, source_kind, source_text, source_url) values (pg_temp.newm(), 'pu-boss', '', 'S', 'feed', 'A headline', 'https://a.example/1') returning id into p;
  words := pg_temp.coded(format('update staff_pitches set board = ''x'', state = ''passed'', why = ''no'', ended_at = now() where id = %s', p));
  perform pg_temp.expect(words like '55000 a pitch''s words are never changed%', 'the baseline refusal is not as expected: ' || coalesce(words, 'null'));
  link_ := pg_temp.coded(format('update staff_pitches set source_url = ''https://a.example/2'', state = ''passed'', why = ''no'', ended_at = now() where id = %s', p));
  perform pg_temp.expect(link_ = words, format('a link change that also ends the pitch was not refused as the words are (%L): %L', words, link_));
  perform pg_temp.expect((select source_url from staff_pitches where id = p) = 'https://a.example/1' and (select state from staff_pitches where id = p) = 'open', 'a refused update changed the row');
end $$;

-- ---- apply_meeting, each row of the plan's table, and the cases beside them ----
do $$
begin
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"feed","source_text":"A headline","source_url":"https://a.example/1"}') = array['feed', 'https://a.example/1', 'stored'], 'row 1');
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"feed","source_text":"A headline","source_url":"  https://a.example/1  "}') = array['feed', 'https://a.example/1', 'stored'], 'row 2: not trimmed');
  perform pg_temp.expect(pg_temp.pitch_of(jsonb_build_object('source_kind', 'feed', 'source_text', 'A headline', 'source_url', E'\t\nhttps://a.example/1\r\f')) = array['feed', 'https://a.example/1', 'stored'], 'row 2b: other whitespace not trimmed');
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"day","source_text":"1996: X.","source_url":"https://a.example/1"}') = array['day', 'null', 'stored'], 'row 3: a day pitch kept a link');
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"feed","source_text":"A headline","source_url":"javascript:alert(1)"}') = array['feed', 'null', 'stored'], 'row 4');
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"feed","source_text":"A headline","source_url":"https://a.example/[b]"}') = array['feed', 'null', 'stored'], 'row 5');
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"feed","source_text":"A headline","source_url":7}') = array['feed', 'null', 'stored'], 'row 6: a number');
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"feed","source_text":"A headline"}') = array['feed', 'null', 'stored'], 'row 7');
  perform pg_temp.expect(pg_temp.pitch_of('{"source_url":"https://a.example/1"}') = array['null', 'null', 'stored'], 'row 8: no source kept a link');
  -- non-strings and the edges
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"feed","source_text":"A headline","source_url":true}') = array['feed', 'null', 'stored'], 'a boolean link');
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"feed","source_text":"A headline","source_url":["https://a.example/1"]}') = array['feed', 'null', 'stored'], 'an array link');
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"feed","source_text":"A headline","source_url":null}') = array['feed', 'null', 'stored'], 'a JSON null link');
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"feed","source_text":"A headline","source_url":"   "}') = array['feed', 'null', 'stored'], 'a blank link');
  perform pg_temp.expect(pg_temp.pitch_of(jsonb_build_object('source_kind', 'feed', 'source_text', 'A headline', 'source_url', 'https://a.example/' || repeat('x', 400 - 18))) = array['feed', 'https://a.example/' || repeat('x', 400 - 18), 'stored'], 'a 400-character link');
  perform pg_temp.expect(pg_temp.pitch_of(jsonb_build_object('source_kind', 'feed', 'source_text', 'A headline', 'source_url', 'https://a.example/' || repeat('x', 400 - 17))) = array['feed', 'null', 'stored'], 'a 401-character link');
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"feed","source_text":"A headline","source_url":"http://a.example/1"}') = array['feed', 'http://a.example/1', 'stored'], 'an http link');
  -- a feed source with no text loses its kind, and so its link
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"feed","source_text":"  ","source_url":"https://a.example/1"}') = array['null', 'null', 'stored'], 'a feed with blank text kept a link');
  -- an unknown kind loses the source, and so the link
  perform pg_temp.expect(pg_temp.pitch_of('{"source_kind":"web","source_text":"T","source_url":"https://a.example/1"}') = array['null', 'null', 'stored'], 'an unknown kind kept a link');
end $$;

-- ---- open_pitches: the key only where there is a link ----
do $$
declare
  m bigint := pg_temp.newm();
  m2 bigint;
  r jsonb;
  e jsonb;
begin
  perform pg_temp.apply(m, '{"pitch":{"staff":"pu-boss","subject":"Linked","source_kind":"feed","source_text":"A headline","source_url":"https://a.example/9"}}');
  e := (select x from jsonb_array_elements(open_pitches()) x where x ->> 'meeting' = m::text);
  perform pg_temp.expect(e ->> 'source_url' = 'https://a.example/9', 'open_pitches lacks the link: ' || coalesce(e::text, 'none'));
  m2 := pg_temp.newm();
  perform pg_temp.apply(m2, '{"pitch":{"staff":"pu-boss","subject":"Unlinked","source_kind":"feed","source_text":"A headline"}}');
  e := (select x from jsonb_array_elements(open_pitches()) x where x ->> 'meeting' = m2::text);
  perform pg_temp.expect(e is not null and not (e ? 'source_url'), 'open_pitches lists a key for a pitch with no link: ' || coalesce(e::text, 'none'));
  perform pg_temp.expect(jsonb_array_length(open_pitches()) = 1, 'the earlier meeting''s open pitch did not lapse');
end $$;

-- ---- The digest's part: no read of the link, digest_pitches as it was ----
do $$
begin
  perform pg_temp.expect(not has_column_privilege('kayfabb_digest', 'staff_pitches', 'source_url', 'select'), 'kayfabb_digest may read source_url');
  perform pg_temp.expect(has_column_privilege('kayfabb_digest', 'staff_pitches', 'subject', 'select'), 'kayfabb_digest lost its read of the subject');
  perform pg_temp.expect(not has_column_privilege('authenticated', 'staff_pitches', 'source_url', 'select') and not has_column_privilege('anon', 'staff_pitches', 'source_url', 'select'), 'a player role may read source_url');
  perform pg_temp.expect(position('source_url' in pg_get_functiondef('digest_pitches(timestamptz, timestamptz)'::regprocedure)) = 0, 'digest_pitches reads source_url');
  perform pg_temp.expect(position('source_url' in pg_get_functiondef('staff_pitches_one_way()'::regprocedure)) > 0, 'the trigger does not name source_url');
  perform pg_temp.expect((select prosecdef from pg_proc where oid = 'open_pitches()'::regprocedure) and (select prosecdef from pg_proc where oid = 'apply_meeting(bigint, jsonb)'::regprocedure), 'a replaced function lost security definer');
  perform pg_temp.expect((select proconfig from pg_proc where oid = 'apply_meeting(bigint, jsonb)'::regprocedure) = array['search_path=public, pg_temp'], 'apply_meeting lost its pinned search_path');
  perform pg_temp.expect((select proconfig from pg_proc where oid = 'open_pitches()'::regprocedure) = array['search_path=public, pg_temp'], 'open_pitches lost its pinned search_path');
  perform pg_temp.expect((select proconfig from pg_proc where oid = 'staff_pitches_one_way()'::regprocedure) = array['search_path=public, pg_temp'], 'the trigger lost its pinned search_path');
end $$;
