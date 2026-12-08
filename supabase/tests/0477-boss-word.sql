-- The staff recap, step 2, Task 2 (supabase/migrations/0477_boss_word.sql; docs/plans/2026-12-04-boss-word-plan.md; the design docs/plans/2026-12-04-staff-recap-design.md, section 8): the run with no meeting, the word's answer, and what the Boss did.
--
--   1. close_unheld          closes an open meeting row `none` with the record given, the bank untouched and consecutive_failures 0; a closed row is left as it is. A `none` row is never the last good meeting
--                            (meeting_context().lastSlot), and begin_meeting for its slot answers `already met`.
--   2. staff_days            word_meeting / word_answer / word_reason, and the table's checks: an answer with no meeting, a meeting with no answer, a reason with no answer.
--   3. apply_recap           writes the word's answer from `day.word`; refuses a word_meeting that is not the newest ok meeting with a point for that persona.
--   4. boss_dealings         the standing word, the beat and the allowance between the last two ok meetings, null for a member, the rulings on requests the persona conferred.
--   5. meeting_cause_facts   the newest ok meeting's slot, the waiting requests, the personas that defied after that meeting and not those that defied before it.
--   6. claim_patrol          takes only a patrol of the newest ok meeting.
--   7. apply_meeting         keeps at most patrolsPerDay patrols for each of the next meetingFloorDays days (a day is 24 hours from the meeting), and clamps each time to now + meetingFloorDays days.
--   8. the doors             the three new functions are the service's, security definer, search_path pinned to end in pg_temp.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- The SQLSTATE and message a statement is refused with (null when it ran).
create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

-- A meeting for a slot, closed ok twenty minutes after its slot.
create function pg_temp.meet(at_slot timestamptz) returns bigint language plpgsql as $$
declare m bigint;
begin
  m := (begin_meeting(at_slot) ->> 'meeting')::bigint;
  update meetings set finished_at = at_slot + interval '20 minutes', outcome = 'ok' where id = m;
  return m;
end $$;

-- A day for apply_recap: a quiet one, or a written one, with the word's answer where given.
create function pg_temp.day(t timestamptz, kind text, word jsonb default null) returns jsonb language sql as $$
  select jsonb_build_object('since', t - interval '1 day', 'until', t, 'counts', jsonb_build_object('excitedPositive', 0, 'excitedNegative', 0, 'calmPositive', 0, 'boredNegative', 0),
    'weight', 'ordinary', 'outcome', kind)
  || case when kind = 'written' then jsonb_build_object('stance', 'shrug', 'about', null, 'reason', 'Fine.', 'entry', jsonb_build_object('items', '[]'::jsonb, 'feeling', 'Fine.'), 'loose', '[]'::jsonb) else '{}'::jsonb end
  || case when word is null then '{}'::jsonb else jsonb_build_object('word', word) end
$$;

-- 8. The doors.
do $$
declare
  fns text[] := array['close_unheld(bigint, jsonb)', 'boss_dealings(text, timestamptz, timestamptz)', 'meeting_cause_facts(timestamptz)'];
  f text; r text;
begin
  foreach f in array fns loop
    foreach r in array array['anon', 'authenticated'] loop
      perform pg_temp.expect(not has_function_privilege(r, f, 'execute'), r || ' may execute ' || f);
    end loop;
    perform pg_temp.expect(has_function_privilege('service_role', f, 'execute'), 'service_role may not execute ' || f);
    perform pg_temp.expect((select p.prosecdef from pg_proc p where p.oid = f::regprocedure), f || ' is security definer');
    perform pg_temp.expect((select coalesce(p.proconfig::text, '') ~ 'search_path=.*pg_temp' from pg_proc p where p.oid = f::regprocedure), f || ' pins a search_path that ends in pg_temp');
  end loop;
end $$;

-- 1. The run with no meeting.
do $$
declare
  t timestamptz := '2031-06-01T09:00:00Z';
  ok_m bigint; none_m bigint; closed_m bigint;
  r jsonb; got meetings%rowtype; ctx jsonb;
begin
  ok_m := pg_temp.meet(t);
  none_m := (begin_meeting(t + interval '1 day') ->> 'meeting')::bigint;
  r := close_unheld(none_m, jsonb_build_object('why', 'quiet', 'cause', jsonb_build_object('held', false)));
  select * into got from meetings where id = none_m;
  perform pg_temp.expect(got.outcome = 'none' and got.finished_at is not null, 'the row is closed none: ' || to_jsonb(got)::text);
  perform pg_temp.expect(got.record ->> 'why' = 'quiet' and got.bank_before is null and got.bank_after is null and got.consecutive_failures = 0 and got.error is null, 'the record is kept, the bank untouched, no failures: ' || to_jsonb(got)::text);
  perform pg_temp.expect(r ->> 'status' = 'closed', 'it answers closed: ' || r::text);
  -- A row already closed is left as it is.
  r := close_unheld(none_m, '{"why": "again"}');
  perform pg_temp.expect(r ->> 'status' = 'already closed' and (select record ->> 'why' from meetings where id = none_m) = 'quiet', 'a closed none row is left: ' || r::text);
  r := close_unheld(ok_m, '{"why": "again"}');
  perform pg_temp.expect(r ->> 'status' = 'already closed' and (select outcome from meetings where id = ok_m) = 'ok' and (select record from meetings where id = ok_m) is null, 'a closed ok row is left: ' || r::text);
  perform pg_temp.expect(pg_temp.coded('select close_unheld(-1, ''{}'')') like '22023%', 'a meeting that is not there is refused');
  -- A failure after the none row counts from the none row's zero, as after an ok.
  closed_m := (begin_meeting(t + interval '2 days') ->> 'meeting')::bigint;
  perform fail_meeting(closed_m, 'failed', 'boom');
  perform pg_temp.expect((select consecutive_failures from meetings where id = closed_m) = 1, 'a failure after a none row is the first in a row');
  -- A none row is never the last good meeting, and its slot is met.
  ctx := meeting_context();
  perform pg_temp.expect((ctx ->> 'lastSlot')::timestamptz = t, 'lastSlot is the ok meeting''s, not the none row''s: ' || coalesce(ctx ->> 'lastSlot', 'null'));
  r := begin_meeting(t + interval '1 day');
  perform pg_temp.expect(r ->> 'status' = 'already met' and r ->> 'outcome' = 'none', 'begin_meeting for the none row''s slot answers already met: ' || r::text);
end $$;

-- 2 and 3. The word's answer.
do $$
declare
  t timestamptz := '2031-07-01T09:00:00Z';
  m1 bigint; m2 bigint; m3 bigint;
  r boolean;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Bw Mod', 'bw-mod', 'persona', now()), ('Bw Other', 'bw-other', 'persona', now());
  m1 := pg_temp.meet(t); m2 := pg_temp.meet(t + interval '1 day'); m3 := (begin_meeting(t + interval '2 days') ->> 'meeting')::bigint;
  insert into staff_points (meeting, staff, line) values (m1, 'bw-mod', 'Old word.'), (m2, 'bw-mod', 'Newer word.'), (m1, 'bw-other', 'Only word.');

  -- The table's checks.
  insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome)
    values ('bw-other', m3, t, t + interval '1 day', 0, 0, 0, 0, 'quiet', 'quiet');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, word_answer) values (''bw-mod'', %s, ''%s'', ''%s'', 0, 0, 0, 0, ''quiet'', ''quiet'', ''followed'')', m3, t, t + interval '1 day')) like '23514%', 'an answer with no word meeting is refused');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, word_meeting) values (''bw-mod'', %s, ''%s'', ''%s'', 0, 0, 0, 0, ''quiet'', ''quiet'', %s)', m3, t, t + interval '1 day', m2)) like '23514%', 'a word meeting with no answer is refused');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, word_meeting, word_answer, word_reason) values (''bw-mod'', %s, ''%s'', ''%s'', 0, 0, 0, 0, ''quiet'', ''quiet'', %s, ''bogus'', ''x'')', m3, t, t + interval '1 day', m2)) like '23514%', 'an answer outside the list is refused');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, word_reason) values (''bw-mod'', %s, ''%s'', ''%s'', 0, 0, 0, 0, ''quiet'', ''quiet'', ''why'')', m3, t, t + interval '1 day')) like '23514%', 'a reason with no answer is refused');
  perform pg_temp.expect(pg_temp.coded(format('insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, word_meeting, word_answer, word_reason) values (''bw-mod'', %s, ''%s'', ''%s'', 0, 0, 0, 0, ''quiet'', ''quiet'', %s, ''followed'', %L)', m3, t, t + interval '1 day', m2, repeat('x', 201))) like '23514%', 'a reason over 200 characters is refused by the table');
  perform pg_temp.expect((select word_meeting is null and word_answer is null and word_reason is null from staff_days where staff = 'bw-other' and meeting = m3), 'a day with no word has none');

  -- apply_recap: an answer to the word of an older meeting is refused; to the newest ok meeting's point, written.
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, ''bw-mod'', pg_temp.day(''%s'', ''quiet'', jsonb_build_object(''meeting'', %s, ''answer'', ''followed'', ''reason'', ''Did it.'')), null, null)', m3, t + interval '2 days', m1)) like '22023%', 'an answer to an older meeting''s word is refused');
  perform pg_temp.expect(not exists (select 1 from staff_days where staff = 'bw-mod'), 'the refused day wrote nothing');
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, ''bw-mod'', pg_temp.day(''%s'', ''quiet'', jsonb_build_object(''meeting'', %s, ''answer'', ''bogus'', ''reason'', ''x'')), null, null)', m3, t + interval '2 days', m2)) like '22023%', 'an answer outside the list is refused');
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, ''bw-mod'', pg_temp.day(''%s'', ''quiet'', jsonb_build_object(''meeting'', %s, ''answer'', ''followed'', ''reason'', ''Did it.'')), null, null)', m3, t + interval '2 days', m3)) like '22023%', 'an answer to a meeting that is not ok is refused');
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, ''bw-other'', pg_temp.day(''%s'', ''quiet'', jsonb_build_object(''meeting'', %s, ''answer'', ''followed'', ''reason'', ''x'')), null, null)', m3, t + interval '2 days', m2)) like '22023%', 'an answer to a word the persona was not given (no point at that meeting) is refused');
  r := apply_recap(m3, 'bw-mod', pg_temp.day(t + interval '2 days', 'written', jsonb_build_object('meeting', m2, 'answer', 'defied', 'reason', 'The Boss can fire me.')), null, null);
  perform pg_temp.expect(r, 'the answer to the newest word is written');
  perform pg_temp.expect((select word_meeting = m2 and word_answer = 'defied' and word_reason = 'The Boss can fire me.' from staff_days where staff = 'bw-mod' and meeting = m3), 'the row carries the word, answer and reason');
  -- A day with no word, and a word with no reason, are both fine.
  perform pg_temp.expect(apply_recap(m2, 'bw-other', pg_temp.day(t + interval '1 day', 'quiet'), null, null), 'a day with no word is written');
  perform pg_temp.expect((select word_answer is null and word_meeting is null from staff_days where staff = 'bw-other' and meeting = m2), 'it has no answer');
end $$;

-- 3b. A word is answered only while it stands: staff_points_latest(persona, the day's until), which boss_dealings reads with the run's slot as `at`.
do $$
declare
  t timestamptz := '2031-07-10T09:00:00Z';
  m1 bigint; m2 bigint; m3 bigint; r boolean;
begin
  insert into settings (key, value) values ('talkingPointsHours', '30') on conflict (key) do update set value = excluded.value;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Bw Silent', 'bw-silent', 'persona', now()), ('Bw Fresh', 'bw-fresh', 'persona', now());
  m1 := pg_temp.meet(t); m2 := pg_temp.meet(t + interval '20 hours'); m3 := (begin_meeting(t + interval '2 days') ->> 'meeting')::bigint;
  -- m1 wrote a point for each; m2, the newest ok meeting, wrote one for bw-fresh alone.
  insert into staff_points (meeting, staff, line) values (m1, 'bw-silent', 'Old word.'), (m1, 'bw-fresh', 'Old word.'), (m2, 'bw-fresh', 'Newer word.');
  -- (a) the newest ok meeting wrote no point for bw-silent: no word stands for it, so an answer to m1's is refused.
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, ''bw-silent'', pg_temp.day(''%s'', ''quiet'', jsonb_build_object(''meeting'', %s, ''answer'', ''defied'', ''reason'', ''x'')), null, null)', m3, t + interval '21 hours', m1)) like '22023%', 'an answer to a word a newer ok meeting did not renew is refused');
  -- (b) bw-fresh's word is m2's (slot t + 20h); a day closing 31 hours after it is past talkingPointsHours (30), so the word has lapsed and an answer is refused.
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, ''bw-fresh'', pg_temp.day(''%s'', ''quiet'', jsonb_build_object(''meeting'', %s, ''answer'', ''ignored'', ''reason'', ''x'')), null, null)', m3, t + interval '51 hours', m2)) like '22023%', 'an answer to a lapsed word (past talkingPointsHours) is refused');
  -- Inside the window the same answer is written.
  r := apply_recap(m3, 'bw-fresh', pg_temp.day(t + interval '49 hours', 'quiet', jsonb_build_object('meeting', m2, 'answer', 'ignored', 'reason', 'x')), null, null);
  perform pg_temp.expect(r, 'an answer to a word that still stands is written');
  perform pg_temp.expect((select word_meeting = m2 from staff_days where staff = 'bw-fresh' and meeting = m3), 'it names the standing word''s meeting');
end $$;

-- 4 and 5. What the Boss did, and why a meeting is held.
do $$
declare
  t timestamptz := '2031-08-01T09:00:00Z';
  m1 bigint; m2 bigint; m3 bigint;
  b_pie uuid; b_gen uuid;
  q1 bigint; q2 bigint; a1 uuid; a2 uuid; th uuid; ch uuid;
  d jsonb; f jsonb; acc uuid := gen_random_uuid();
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Bd Mod', 'bd-mod', 'persona', now()), ('Bd Member', 'bd-member', 'persona', now()), ('Bd Late', 'bd-late', 'persona', now());
  insert into staff_offices (staff, office, cause) values ('bd-mod', 'mod', 'admin');
  select id into b_gen from boards where slug = 'general';
  insert into boards (slug, name, is_system) values ('bd-pie', 'Pie', false) returning id into b_pie;
  m1 := pg_temp.meet(t); m2 := pg_temp.meet(t + interval '1 day');
  insert into staff_orders (meeting, staff, boards, order_line, allowance) values (m1, 'bd-mod', array[b_gen, b_pie], 'Watch both.', 2), (m2, 'bd-mod', array[b_gen], 'Watch one.', 0),
    (m1, 'bd-member', array[b_gen], '', 0), (m2, 'bd-member', array[]::uuid[], '', 1);
  insert into staff_points (meeting, staff, line) values (m2, 'bd-mod', 'Keep an eye on pie.');

  d := boss_dealings('bd-mod', t - interval '1 hour', t + interval '2 days');
  perform pg_temp.expect(d -> 'word' ->> 'line' = 'Keep an eye on pie.' and (d -> 'word' ->> 'meeting')::bigint = m2 and (d -> 'word' ->> 'slot')::timestamptz = t + interval '1 day', 'the standing word: ' || d::text);
  perform pg_temp.expect(d #>> '{beat,removed,0,name}' = 'Pie' and (d #>> '{beat,removed,0,id}')::uuid = b_pie and jsonb_array_length(d #> '{beat,removed}') = 1 and d #> '{beat,added}' = '[]'::jsonb, 'a board taken off the beat: ' || d::text);
  perform pg_temp.expect((d #>> '{allowance,before}')::integer = 2 and (d #>> '{allowance,after}')::integer = 0, 'an allowance cut: ' || d::text);
  perform pg_temp.expect(d -> 'rulings' = '[]'::jsonb, 'no rulings');
  -- Where no ok meeting closed after `since`, the beat and the allowance are null; the word still stands.
  d := boss_dealings('bd-mod', t + interval '1 day 1 hour', t + interval '2 days');
  perform pg_temp.expect(d -> 'beat' = 'null'::jsonb and d -> 'allowance' = 'null'::jsonb and d -> 'word' ->> 'line' is not null, 'nothing after since: ' || d::text);
  -- A member holds no Mod office: no beat, no allowance, whatever its rows say; and no word it was not given.
  d := boss_dealings('bd-member', t - interval '1 hour', t + interval '2 days');
  perform pg_temp.expect(d -> 'beat' = 'null'::jsonb and d -> 'allowance' = 'null'::jsonb and d -> 'word' = 'null'::jsonb, 'a member sees nothing of an office: ' || d::text);
  -- Nothing changed between the two meetings: null.
  insert into staff_orders (meeting, staff, boards, order_line, allowance) values (m1, 'bd-late', array[b_gen], 'x', 1), (m2, 'bd-late', array[b_gen], 'y', 1);
  insert into staff_offices (staff, office, cause) values ('bd-late', 'mod', 'admin');
  d := boss_dealings('bd-late', t - interval '1 hour', t + interval '2 days');
  perform pg_temp.expect(d -> 'beat' = 'null'::jsonb and d -> 'allowance' = 'null'::jsonb, 'nothing changed: ' || d::text);
  -- A board added, an allowance raised.
  insert into characters (name, staff, staff_kind, debuted_at) values ('Bd Raise', 'bd-raise', 'persona', now());
  insert into staff_offices (staff, office, cause) values ('bd-raise', 'mod', 'admin');
  insert into staff_orders (meeting, staff, boards, order_line, allowance) values (m1, 'bd-raise', array[b_gen], 'a', 0), (m2, 'bd-raise', array[b_gen, b_pie], 'b', 3);
  d := boss_dealings('bd-raise', t - interval '1 hour', t + interval '2 days');
  perform pg_temp.expect(d #>> '{beat,added,0,name}' = 'Pie' and d #> '{beat,removed}' = '[]'::jsonb and (d #>> '{allowance,before}')::integer = 0 and (d #>> '{allowance,after}')::integer = 3, 'a board added, an allowance raised: ' || d::text);

  -- A ruling on a request the persona conferred, made after `since`.
  insert into auth.users (id, email) values (acc, 'bd@test.invalid');
  insert into accounts (id) values (acc);
  insert into characters (owner, name, created_at, debuted_at) values (acc, 'Bd Asker', now(), now()) returning id into ch;
  insert into threads (board, title) values (b_gen, 'Bd thread') returning id into th;
  insert into acts (character, kind, thread, payload) values (ch, 'post', th, '{"body": "May I?"}') returning id into a1;
  insert into acts (character, kind, thread, payload) values (ch, 'post', th, '{"body": "Please?"}') returning id into a2;
  insert into staff_requests (request_act, thread, asker, staff, turn_act, ruling, office) values (a1, th, ch, 'bd-mod', a1, 'confer', 'mod') returning id into q1;
  insert into staff_requests (request_act, thread, asker, staff, turn_act, ruling, office) values (a2, th, ch, 'bd-mod', a2, 'confer', 'mod') returning id into q2;
  f := meeting_cause_facts(t + interval '2 days');
  perform pg_temp.expect((f ->> 'waiting')::integer = 2 and (f ->> 'lastOk')::timestamptz = t + interval '1 day', 'two requests wait, the last ok meeting is m2: ' || f::text);
  insert into staff_request_rulings (request, ruling, meeting, reason, at) values (q1, 'reject', m2, 'No pie.', t + interval '1 day 1 hour');
  f := meeting_cause_facts(t + interval '2 days');
  perform pg_temp.expect((f ->> 'waiting')::integer = 1, 'a ruled request no longer waits: ' || f::text);
  d := boss_dealings('bd-mod', t - interval '1 hour', t + interval '2 days');
  perform pg_temp.expect(jsonb_array_length(d -> 'rulings') = 1 and d #>> '{rulings,0,ruling}' = 'reject' and d #>> '{rulings,0,reason}' = 'No pie.' and (d #>> '{rulings,0,request}')::bigint = q1 and d #>> '{rulings,0,at}' is not null, 'the ruling on its request: ' || d::text);
  d := boss_dealings('bd-mod', t + interval '2 days', t + interval '3 days');
  perform pg_temp.expect(d -> 'rulings' = '[]'::jsonb, 'a ruling before `since` is not shown');
  d := boss_dealings('bd-late', t - interval '1 hour', t + interval '2 days');
  perform pg_temp.expect(d -> 'rulings' = '[]'::jsonb, 'a ruling on another persona''s request is not shown');

  -- Who defied after the last ok meeting (m2, at t + 1 day), and not who defied before it.
  m3 := pg_temp.meet(t + interval '2 days');
  insert into staff_days (staff, meeting, at, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, word_meeting, word_answer, word_reason)
    values ('bd-mod', m2, t + interval '1 day 10 minutes', t, t + interval '1 day', 0, 0, 0, 0, 'quiet', 'quiet', m1, 'defied', 'Before the last meeting.');
  insert into staff_points (meeting, staff, line) values (m1, 'bd-mod', 'First word.');
  f := meeting_cause_facts(t + interval '3 days');
  perform pg_temp.expect(f -> 'defied' = '[]'::jsonb and (f ->> 'lastOk')::timestamptz = t + interval '2 days', 'a defiance before the last ok meeting is not cause: ' || f::text);
  insert into staff_days (staff, meeting, at, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, word_meeting, word_answer, word_reason)
    values ('bd-late', m3, t + interval '2 days 1 hour', t + interval '1 day', t + interval '2 days', 0, 0, 0, 0, 'quiet', 'quiet', m3, 'defied', 'After it.'),
           ('bd-member', m3, t + interval '2 days 1 hour', t + interval '1 day', t + interval '2 days', 0, 0, 0, 0, 'quiet', 'quiet', m3, 'followed', 'Fine.');
  f := meeting_cause_facts(t + interval '3 days');
  perform pg_temp.expect(f -> 'defied' = '["bd-late"]'::jsonb, 'a defiance after the last ok meeting is named, an answer of followed is not: ' || f::text);
  -- No ok meeting at all reads null (the first meeting ever): checked on the facts' shape in the engine; here the none rows do not count.
  perform pg_temp.expect(f ? 'lastOk' and f ? 'waiting' and f ? 'defied', 'the facts have their three keys');
end $$;

-- 6. The patrol's claim.
do $$
declare
  t timestamptz := '2031-09-01T09:00:00Z';
  m1 bigint; m2 bigint; got jsonb;
begin
  update patrols set ran_at = now() where ran_at is null;
  m1 := pg_temp.meet(t); m2 := pg_temp.meet(t + interval '1 day');
  insert into patrols (meeting, n, staff, at) values (m1, 1, 'bd-mod', now() - interval '2 minutes'), (m2, 1, 'bd-late', now() - interval '1 minute');
  got := claim_patrol();
  perform pg_temp.expect((got ->> 'meeting')::bigint = m2 and got ->> 'staff' = 'bd-late', 'the newer ok meeting''s patrol is claimed first, though the older is due: ' || coalesce(got::text, 'null'));
  perform pg_temp.expect(claim_patrol() is null, 'the older meeting''s patrol is not claimed once a newer ok meeting exists');
  perform pg_temp.expect((select ran_at is null from patrols where meeting = m1), 'the older patrol is left as it was');
  -- A none row after the newest ok meeting does not take its patrols away.
  m1 := (begin_meeting(t + interval '2 days') ->> 'meeting')::bigint;
  perform close_unheld(m1, '{}');
  insert into patrols (meeting, n, staff, at) values (m2, 2, 'bd-mod', now() - interval '1 minute');
  perform pg_temp.expect((claim_patrol() ->> 'meeting')::bigint = m2, 'a none row after the ok meeting leaves its patrols to run');
end $$;

-- 7. apply_meeting's patrols: patrolsPerDay for each of the next meetingFloorDays days, each time clamped to now + meetingFloorDays days.
do $$
declare
  t timestamptz := '2031-10-01T09:00:00Z';
  m bigint; r jsonb; by_day integer[];
  pats jsonb := '[]'::jsonb; i integer; hrs integer[] := array[1, 2, 3, 25, 26, 49, 240, 241];
begin
  insert into settings (key, value) values ('structuralHoldHours', '24') on conflict (key) do update set value = excluded.value;
  insert into settings (key, value) values ('modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 2, 'most', 12), 'patrolsPerDay', 2, 'patrolSample', 5, 'patrolPool', 20,
    'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 60, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
    'cap', jsonb_build_object('punishments', 3, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15, 'concessionsPerDay', 60, 'concessionWriteMinutes', 15))
    on conflict (key) do update set value = excluded.value;
  insert into settings (key, value) values ('meetingFloorDays', '3') on conflict (key) do update set value = excluded.value;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Bp Boss', 'bp-boss', 'persona', now());
  update seasons set boss = 'bp-boss' where ends_at is null;
  insert into move_bank (staff, balance, as_of) values ('bp-boss', 20, now());
  for i in 1 .. array_length(hrs, 1) loop
    pats := pats || jsonb_build_array(jsonb_build_object('mod', 'bd-mod', 'at', now() + make_interval(hours => hrs[i])));
  end loop;
  m := (begin_meeting(t) ->> 'meeting')::bigint;
  r := apply_meeting(m, jsonb_build_object('boss', 'bp-boss', 'weekly_moves', 0, 'bank_cap', 10, 'moves', '[]'::jsonb, 'orders', '[]'::jsonb, 'record', jsonb_build_object('patrols', pats)));
  perform pg_temp.expect(r ->> 'status' = 'applied', 'the meeting did not apply: ' || r::text);
  select array_agg(c order by d) into by_day from (select least(floor(extract(epoch from (p.at - now())) / 86400)::integer, 2) d, count(*)::integer c from patrols p where p.meeting = m group by 1) x;
  perform pg_temp.expect(by_day = array[2, 2, 2], 'two patrols on each of three days; the last takes one in-range and one clamped, and the second clamped one is cut: ' || coalesce(by_day::text, 'null'));
  perform pg_temp.expect((select max(at) from patrols where meeting = m) <= now() + interval '3 days', 'no patrol is past now + meetingFloorDays days');
  perform pg_temp.expect((select count(*) from patrols where meeting = m and at = now() + interval '3 days') = 1, 'one clamped patrol is kept at now + meetingFloorDays days by the last day''s cap');
end $$;
