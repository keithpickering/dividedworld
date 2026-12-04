-- The staff recap, step 1, Task 6 (supabase/migrations/0475_staff_days_recent.sql; docs/plans/2026-12-04-staff-recap-plan.md): the two reads the recaps run adds.
--
--   1. staff_days_recent   a persona's last `most` rows before `at` (by their meetings' slots, the rows of every outcome), oldest first, each { slot, outcome, counts, stance, reason }: the prompt's last days and the weight's median.
--   2. staff_mood_latest   the mood of the persona's newest profile row (the recap writes it), null where it has none.
--   Both are for the service role alone, security definer with a pinned search_path; neither reads an owner, a class or a reactor.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create function pg_temp.meet(slot timestamptz) returns bigint language plpgsql as $$
declare m bigint;
begin
  m := (begin_meeting(slot) ->> 'meeting')::bigint;
  update meetings set finished_at = now(), outcome = 'ok' where id = m;
  return m;
end $$;

do $$
declare
  fns text[] := array['staff_days_recent(text, timestamptz, integer)', 'staff_mood_latest(text)'];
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

do $$
declare
  t timestamptz := '2026-11-09T09:23:00Z';
  m1 bigint; m2 bigint; m3 bigint; m4 bigint;
  got jsonb;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Sr Recent', 'sr-recent', 'persona', now()), ('Sr Other', 'sr-other', 'persona', now());
  m1 := pg_temp.meet(t); m2 := pg_temp.meet(t + interval '1 day'); m3 := pg_temp.meet(t + interval '2 days'); m4 := pg_temp.meet(t + interval '3 days');
  -- Written, quiet and failed days, and another persona's row that is not its own.
  perform apply_recap(m1, 'sr-recent', jsonb_build_object('since', t - interval '1 day', 'until', t, 'counts', jsonb_build_object('excitedPositive', 3, 'excitedNegative', 1, 'calmPositive', 0, 'boredNegative', 2), 'weight', 'ordinary', 'outcome', 'written',
    'stance', 'listen', 'about', null, 'reason', 'They cheered.', 'entry', jsonb_build_object('items', '[]'::jsonb, 'feeling', 'Fine.'), 'loose', '[]'::jsonb), null, jsonb_build_object('interests', '[]'::jsonb, 'favorites', '[]'::jsonb, 'mood', 'chipper', 'signature', 's'));
  perform apply_recap(m2, 'sr-recent', jsonb_build_object('since', t, 'until', t + interval '1 day', 'counts', jsonb_build_object('excitedPositive', 0, 'excitedNegative', 0, 'calmPositive', 0, 'boredNegative', 0), 'weight', 'quiet', 'outcome', 'quiet'), null, null);
  perform apply_recap(m3, 'sr-recent', jsonb_build_object('since', t + interval '1 day', 'until', t + interval '2 days', 'counts', jsonb_build_object('excitedPositive', 4, 'excitedNegative', 0, 'calmPositive', 0, 'boredNegative', 0), 'weight', 'pivotal', 'outcome', 'failed'), null, null);
  perform apply_recap(m1, 'sr-other', jsonb_build_object('since', t - interval '1 day', 'until', t, 'counts', jsonb_build_object('excitedPositive', 9, 'excitedNegative', 0, 'calmPositive', 0, 'boredNegative', 0), 'weight', 'ordinary', 'outcome', 'failed'), null, null);

  -- 1. staff_days_recent: the rows before `at`, every outcome, oldest first.
  got := staff_days_recent('sr-recent', t + interval '3 days', 7);
  perform pg_temp.expect(jsonb_array_length(got) = 3, 'three rows: ' || got::text);
  perform pg_temp.expect((select array_agg(x ->> 'outcome' order by n) from jsonb_array_elements(got) with ordinality e(x, n)) = array['written', 'quiet', 'failed'], 'oldest first, every outcome: ' || got::text);
  perform pg_temp.expect(got -> 0 -> 'counts' = '{"excitedPositive": 3, "excitedNegative": 1, "calmPositive": 0, "boredNegative": 2}'::jsonb, 'the counts are the four quadrants: ' || got::text);
  perform pg_temp.expect(got -> 0 ->> 'stance' = 'listen' and got -> 0 ->> 'reason' = 'They cheered.' and got -> 1 ->> 'stance' is null and got -> 1 ->> 'reason' is null, 'a written day carries its stance and reason, a quiet one none: ' || got::text);
  perform pg_temp.expect((got -> 0 ->> 'slot')::timestamptz = t, 'a row says the slot of its meeting: ' || got::text);
  -- The most, taking the newest; and `at` excludes the meeting at it.
  perform pg_temp.expect((select array_agg(x ->> 'outcome' order by n) from jsonb_array_elements(staff_days_recent('sr-recent', t + interval '3 days', 2)) with ordinality e(x, n)) = array['quiet', 'failed'], 'the newest two, still oldest first');
  perform pg_temp.expect((select array_agg(x ->> 'outcome' order by n) from jsonb_array_elements(staff_days_recent('sr-recent', t + interval '2 days', 7)) with ordinality e(x, n)) = array['written', 'quiet'], 'a row at `at` is not before it');
  perform pg_temp.expect(staff_days_recent('sr-recent', t + interval '3 days', 0) = '[]'::jsonb, 'none asked, none given');
  perform pg_temp.expect(staff_days_recent('nobody', t + interval '3 days', 7) = '[]'::jsonb, 'a persona with no row reads an empty list');

  -- 2. staff_mood_latest.
  perform pg_temp.expect(staff_mood_latest('sr-recent') = 'chipper', 'the mood of its newest profile');
  perform pg_temp.expect(staff_mood_latest('sr-other') is null, 'a persona with no profile row has no mood');
  perform apply_recap(m4, 'sr-recent', jsonb_build_object('since', t + interval '2 days', 'until', t + interval '3 days', 'counts', jsonb_build_object('excitedPositive', 1, 'excitedNegative', 0, 'calmPositive', 0, 'boredNegative', 0), 'weight', 'ordinary', 'outcome', 'written',
    'stance', 'shrug', 'about', null, 'reason', 'Eh.', 'entry', jsonb_build_object('items', '[]'::jsonb, 'feeling', 'Meh.'), 'loose', '[]'::jsonb), null, jsonb_build_object('interests', '[]'::jsonb, 'favorites', '[]'::jsonb, 'mood', 'grumpy', 'signature', 's'));
  perform pg_temp.expect(staff_mood_latest('sr-recent') = 'grumpy', 'a newer profile is the mood');
end $$;
