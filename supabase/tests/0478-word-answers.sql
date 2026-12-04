-- The staff recap, step 2, Task 4, plan gap A (supabase/migrations/0478_word_answers.sql): staff_word_answers(at) answers, for each persona the Boss's word of the newest ok meeting stands for at `at` (staff_points_latest), its newest answer to
-- that word: { staff: { answer, reason } }, answer null where it gave none. A persona with no standing word is absent, so the Boss's next meeting says nothing of it; and the door is the service's.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create function pg_temp.meet(at_slot timestamptz) returns bigint language plpgsql as $$
declare m bigint;
begin
  m := (begin_meeting(at_slot) ->> 'meeting')::bigint;
  update meetings set finished_at = at_slot + interval '20 minutes', outcome = 'ok' where id = m;
  return m;
end $$;

do $$
declare
  t timestamptz := '2032-03-01T09:00:00Z';
  m1 bigint; m2 bigint; m3 bigint; m4 bigint; r jsonb;
begin
  insert into settings (key, value) values ('talkingPointsHours', '96') on conflict (key) do update set value = excluded.value;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Wa Answered', 'wa-answered', 'persona', now()), ('Wa Silent', 'wa-silent', 'persona', now()), ('Wa None', 'wa-none', 'persona', now()), ('Wa Old', 'wa-old', 'persona', now());
  m1 := pg_temp.meet(t); m2 := pg_temp.meet(t + interval '1 day'); m3 := (begin_meeting(t + interval '2 days') ->> 'meeting')::bigint;
  -- m2, the newest ok meeting, wrote a word for three personas; m1 wrote one for wa-old alone.
  insert into staff_points (meeting, staff, line) values (m2, 'wa-answered', 'Watch pie.'), (m2, 'wa-silent', 'Watch cake.'), (m2, 'wa-none', 'Watch tea.'), (m1, 'wa-old', 'Old word.');
  -- wa-answered answered the word twice (the later one counts); wa-silent's day gave no answer; wa-none has no day.
  perform apply_recap(m3, 'wa-answered', jsonb_build_object('since', t + interval '1 day', 'until', t + interval '30 hours', 'counts', jsonb_build_object('excitedPositive', 0, 'excitedNegative', 0, 'calmPositive', 0, 'boredNegative', 0), 'weight', 'ordinary', 'outcome', 'quiet', 'word', jsonb_build_object('meeting', m2, 'answer', 'ignored', 'reason', 'Busy.')), null, null);
  insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, word_meeting, word_answer, word_reason, at)
    values ('wa-answered', m1, t, t + interval '2 days', 0, 0, 0, 0, 'quiet', 'quiet', m2, 'defied', 'No.', now() + interval '1 minute');
  insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome)
    values ('wa-silent', m3, t, t + interval '2 days', 0, 0, 0, 0, 'quiet', 'quiet');
  r := staff_word_answers(t + interval '2 days');
  perform pg_temp.expect(r -> 'wa-answered' ->> 'answer' = 'defied' and r -> 'wa-answered' ->> 'reason' = 'No.', 'the newest answer to the standing word is shown: ' || r::text);
  perform pg_temp.expect(r ? 'wa-silent' and r -> 'wa-silent' -> 'answer' = 'null'::jsonb, 'a day that gave no answer is a word that stood and got none: ' || r::text);
  perform pg_temp.expect(r ? 'wa-none' and r -> 'wa-none' -> 'answer' = 'null'::jsonb, 'a persona with no day got none: ' || r::text);
  perform pg_temp.expect(not r ? 'wa-old', 'a persona the newest ok meeting gave no word has none standing: ' || r::text);
  -- A meeting newer than `at` is not the one read: a later ok meeting (slot after `at`) with its own word leaves the answers as they were at `at`.
  m4 := pg_temp.meet(t + interval '3 days');
  insert into staff_points (meeting, staff, line) values (m4, 'wa-old', 'Newer word.');
  r := staff_word_answers(t + interval '2 days');
  perform pg_temp.expect(r -> 'wa-answered' ->> 'answer' = 'defied' and not r ? 'wa-old', 'a meeting after `at` is not the one read: ' || r::text);
  -- The word lapses by itself after talkingPointsHours: a read 5 days after the meeting shows nothing.
  r := staff_word_answers(t + interval '1 day' + interval '97 hours');
  perform pg_temp.expect(r = '{}'::jsonb, 'a lapsed word stands for nobody: ' || r::text);
  -- Nothing, before any ok meeting.
  perform pg_temp.expect(has_function_privilege('service_role', 'staff_word_answers(timestamptz)', 'execute') and not has_function_privilege('anon', 'staff_word_answers(timestamptz)', 'execute') and not has_function_privilege('authenticated', 'staff_word_answers(timestamptz)', 'execute'), 'the door is the service''s');
  perform pg_temp.expect((select p.prosecdef and coalesce(p.proconfig::text, '') ~ 'search_path=.*pg_temp' from pg_proc p where p.oid = 'staff_word_answers(timestamptz)'::regprocedure), 'security definer with a pinned search_path');
end $$;
