-- The crowd response section, Task 1 (supabase/migrations/0479_staff_days_crowd.sql; docs/plans/2026-12-04-crowd-response-section-plan.md; design docs/plans/2026-12-04-staff-recap-design.md, sections 9 and 10).
--
--   staff_days_crowd(of_staff) a persona's last seven days, newest first, each { slot, counts, outcome, stance, about, reason } and no other key: never the weight, the diary entry, the loose ends or the Boss's word.
--   `about` is { act, thread, seq } of an Act the board shows, null where it does not (any longer). Read by a visitor and a signed-in player alike (the staff profile's other reads), and the same for every caller.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create function pg_temp.meet(slot timestamptz) returns bigint language plpgsql as $$
declare m bigint;
begin
  m := (begin_meeting(slot) ->> 'meeting')::bigint;
  update meetings set finished_at = now(), outcome = 'ok' where id = m;
  return m;
end $$;

create function pg_temp.hide(post uuid, admin uuid) returns void language sql as $$
  insert into conduct_decisions (version_act, post, admin, outcome) values (post, post, admin, 'hide')
$$;

create temp table fx (k text primary key, v jsonb);
grant all on fx to public;

-- 1. Privileges: a visitor and a player may read it; it is a definer with a pinned search_path.
do $$
declare
  f text := 'staff_days_crowd(text)'; r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    perform pg_temp.expect(has_function_privilege(r, f, 'execute'), r || ' may not execute ' || f);
  end loop;
  perform pg_temp.expect(not has_function_privilege('public', f, 'execute'), 'public may execute ' || f);
  perform pg_temp.expect((select p.prosecdef from pg_proc p where p.oid = f::regprocedure), f || ' is security definer');
  perform pg_temp.expect((select coalesce(p.proconfig::text, '') ~ 'search_path=.*pg_temp' from pg_proc p where p.oid = f::regprocedure), f || ' pins a search_path that ends in pg_temp');
end $$;

-- 2. The rows: eight written for a persona, seven read newest first, with only the named keys; an `about` shown and one hidden since.
do $$
declare
  t timestamptz := '2026-11-09T09:23:00Z';
  acc_a uuid := tests.account('cr-a'); acc_b uuid := tests.account('cr-b'); adm uuid := tests.account('cr-adm');
  th uuid := tests.thread('Cr One');
  pc uuid; p1 uuid; p2 uuid; m bigint; i integer; ms bigint[] := '{}';
  got jsonb; keys text[]; el jsonb;
begin
  insert into admins (account) values (adm);
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into characters (name, staff, staff_kind, debuted_at) values ('Cr Persona', 'cr-persona', 'persona', now()) returning id into pc;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Cr Other', 'cr-other', 'persona', now());
  p1 := tests.post(pc, th, 'Still public words.', t - interval '1 hour');
  p2 := tests.post(pc, th, 'Soon hidden words.', t - interval '50 minutes');
  for i in 0..7 loop ms := ms || pg_temp.meet(t + make_interval(days => i)); end loop;
  -- Days 0..5 quiet, day 6 written about the hidden post, day 7 written about the public one with a Boss's word.
  for i in 1..6 loop
    insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome)
    values ('cr-persona', ms[i], t + make_interval(days => i - 2), t + make_interval(days => i - 1), i, 0, 0, 0, 'quiet', 'quiet');
  end loop;
  insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, stance, about, reason, entry, loose)
  values ('cr-persona', ms[7], t + interval '5 days', t + interval '6 days', 1, 2, 3, 4, 'pivotal', 'written', 'doubleDown', p2, 'It went my way.', '{"items": [], "feeling": "Fine."}', '[{"act": "x", "line": "y"}]');
  insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, stance, about, reason, entry, loose, word_meeting, word_answer, word_reason)
  values ('cr-persona', ms[8], t + interval '6 days', t + interval '7 days', 5, 6, 7, 8, 'ordinary', 'written', 'listen', p1, 'They cheered.', '{"items": [], "feeling": "Fine."}', '[]', ms[1], 'followed', 'The Boss asked.');
  insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome)
  values ('cr-other', ms[8], t + interval '6 days', t + interval '7 days', 9, 9, 9, 9, 'ordinary', 'failed');

  got := staff_days_crowd('cr-persona');
  perform pg_temp.expect(jsonb_array_length(got) = 7, 'seven of eight: ' || got::text);
  perform pg_temp.expect((select array_agg((x ->> 'slot')::timestamptz order by n) from jsonb_array_elements(got) with ordinality e(x, n)) = (select array_agg(t + make_interval(days => d) order by d desc) from generate_series(1, 7) d), 'newest first: ' || got::text);
  -- Exactly the named keys on every element.
  for el in select x from jsonb_array_elements(got) x loop
    select array_agg(k order by k) into keys from jsonb_object_keys(el) k;
    perform pg_temp.expect(keys = array['about', 'counts', 'outcome', 'reason', 'slot', 'stance'], 'the keys of an element: ' || keys::text);
    select array_agg(k order by k) into keys from jsonb_object_keys(el -> 'counts') k;
    perform pg_temp.expect(keys = array['boredNegative', 'calmPositive', 'excitedNegative', 'excitedPositive'], 'the keys of its counts: ' || keys::text);
  end loop;
  perform pg_temp.expect(got -> 0 -> 'counts' = '{"excitedPositive": 5, "excitedNegative": 6, "calmPositive": 7, "boredNegative": 8}'::jsonb and got -> 0 ->> 'outcome' = 'written' and got -> 0 ->> 'stance' = 'listen' and got -> 0 ->> 'reason' = 'They cheered.', 'the newest row: ' || (got -> 0)::text);
  perform pg_temp.expect(got -> 2 ->> 'outcome' = 'quiet' and got -> 2 ->> 'stance' is null and got -> 2 ->> 'reason' is null and jsonb_typeof(got -> 2 -> 'about') = 'null', 'a quiet row has no stance, reason or about: ' || (got -> 2)::text);
  perform pg_temp.expect(staff_days_crowd('nobody') = '[]'::jsonb, 'a persona with no row reads an empty array');
  perform pg_temp.expect(jsonb_array_length(staff_days_crowd('cr-other')) = 1, 'another persona''s row is its own');

  -- `about`: shown now, then hidden since.
  perform pg_temp.expect((got -> 0 -> 'about') = jsonb_build_object('act', p1, 'thread', th, 'seq', (select seq from acts where id = p1)), 'a shown Act reads { act, thread, seq }: ' || (got -> 0 -> 'about')::text);
  perform pg_temp.expect((got -> 1 -> 'about') = jsonb_build_object('act', p2, 'thread', th, 'seq', (select seq from acts where id = p2)), 'before it is hidden the other reads too: ' || (got -> 1 -> 'about')::text);
  perform pg_temp.hide(p2, adm);
  got := staff_days_crowd('cr-persona');
  perform pg_temp.expect(jsonb_typeof(got -> 1 -> 'about') = 'null' and got -> 1 ->> 'reason' = 'It went my way.', 'a hidden Act reads null and the row stays: ' || (got -> 1)::text);
  perform pg_temp.expect(got -> 0 -> 'about' ->> 'act' = p1::text, 'the shown one still reads');
  insert into fx values ('as_owner', got);

  -- The same for a visitor and for two different players.
  perform tests.become_anon();
  insert into fx values ('anon', staff_days_crowd('cr-persona'));
  perform tests.become(acc_a);
  insert into fx values ('a', staff_days_crowd('cr-persona'));
  perform tests.become(acc_b);
  insert into fx values ('b', staff_days_crowd('cr-persona'));
  perform tests.unbecome();
  perform pg_temp.expect((select count(distinct v) from fx) = 1, 'every caller reads the same: ' || (select string_agg(k, ',') from fx));
  perform pg_temp.expect((select v from fx where k = 'anon') = got, 'a visitor reads what the owner reads');
end $$;
