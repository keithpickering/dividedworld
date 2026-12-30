-- The log's read carries whether a visit opened and names each answer's Act (supabase/migrations/0505_report_visit_opened.sql; docs/plans/2026-12-21-backfire-no-visit-plan.md, Task 2).
--
-- 1. log_page's report and appeal rows name the verdict's and the ruling's Act by their own ids, which the log's "Spin thread" button reads.
-- 2. visit_opened is the key's presence, whatever the verdict's word: a backfire holding `visit_act` reads true, a visit verdict without it false.
-- 3. A page cut at an earlier instant carries the same keys on the rows it keeps.
-- 4. The replacements keep the view's owner, options and grants, and log_page's settings and grants.

do $$
begin
  perform seed_instance(jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24,
      'warnBar', jsonb_build_object('size', 100, 'bands', jsonb_build_object('minor', 2, 'moderate', 4, 'severe', 7), 'decay', jsonb_build_object('unit', 'day', 'count', 14), 'banDays', jsonb_build_array(1, 3, 7)),
      'modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 3, 'most', 5), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
        'reportPrice', 25, 'reportsPerDay', 100, 'judgmentsPerDay', 60, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
        'cap', jsonb_build_object('punishments', 50, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15, 'concessionsPerDay', 60, 'concessionWriteMinutes', 15),
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.'), 'ruleSet', jsonb_build_array('On {board}: {rule}.'),
        'visitArrived', jsonb_build_array('{mod} is looking at this post under {rule}.'),
        'visitFiled', jsonb_build_array('{mod} filed this post under {rule}.'),
        'appealUpheld', jsonb_build_array('{mod} turns {appellant} down.'),
        'reportDismissed', jsonb_build_array('{mod} dismisses {reporter} with a sigh.')),
      'systemMoveWords', jsonb_build_object('setRule', 'a rule')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'vo-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'vo-boss', 'name', 'Opened Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'vo-m1', 'name', 'Opened Mod', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb,
          'visitHours', jsonb_build_object('least', 3, 'most', 5), 'challenge', jsonb_build_object('kind', 'bribe', 'price', 50))),
      'firstStaff', jsonb_build_array('vo-m1'),
      'moves', jsonb_build_array(jsonb_build_object('key', 'setRule', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard')),
      'predicates', jsonb_build_array(jsonb_build_object('key', 'noAllCaps', 'param', 'none', 'least', null, 'most', null, 'plain', 'no all-caps posts')))));
end $$;

do $$
declare
  t uuid := tests.thread('Vo log');
  ann uuid := tests.account('vo-ann');
  bob uuid := tests.account('vo-bob');
  poster uuid := tests.character(ann, 'Vo Poster');
  target uuid := tests.character(bob, 'Vo Target');
  p1 uuid; p2 uuid; early uuid; late uuid; v_early uuid; v_late uuid; hit jsonb; ap uuid; ruling uuid; doc jsonb; got jsonb; cut timestamptz := now() - interval '150 days';
begin
  insert into wallets (account, balance) values (ann, 500) on conflict (account) do update set balance = excluded.balance;
  p1 := tests.act(target, 'post', t, '{"body": "one"}');
  p2 := tests.act(target, 'post', t, '{"body": "two"}');

  -- Two reports written as Acts at known instants, one each side of the cut.
  perform set_config('kayfabb.report_writer', 'on', true);
  early := tests.act(poster, 'report', t, '{"reason": "early"}', p1, now() - interval '200 days');
  late := tests.act(poster, 'report', t, '{"reason": "late"}', p2, now() - interval '100 days');
  perform set_config('kayfabb.report_writer', 'off', true);
  -- The early verdict is a backfire that holds the key; the late one is a visit verdict without it.
  perform write_staff_act('vo-m1', 'report_verdict', t, early, jsonb_build_object('report_act', early, 'verdict', 'backfire', 'line', 'No.', 'visit_act', gen_random_uuid()));
  perform write_staff_act('vo-m1', 'report_verdict', t, late, jsonb_build_object('report_act', late, 'verdict', 'visit', 'line', 'No.'));
  select id into v_early from acts where kind = 'report_verdict' and target_act_id = early;
  select id into v_late from acts where kind = 'report_verdict' and target_act_id = late;

  hit := infract(poster, 'minor', tests.act(poster, 'post', t, '{"body": "three"}'), 'vo-m1');
  perform tests.become(ann);
  ap := (open_appeal(poster, (hit ->> 'infraction')::uuid, 'I did nothing wrong.') ->> 'appeal')::uuid;
  perform tests.unbecome();
  ruling := (close_appeal(ap, 'upheld', null, 'vo-m1') ->> 'ruling_act')::uuid;
  if ruling is null or v_early is null or v_late is null then raise exception 'the fixtures wrote no answer'; end if;

  perform tests.become(ann);
  doc := log_page(null);
  select jsonb_agg(jsonb_build_array(x -> 'report', x -> 'verdict_act', x -> 'visit_opened') order by x ->> 'at') into got from jsonb_array_elements(doc #> '{sources,reports}') x;
  if got is distinct from jsonb_build_array(jsonb_build_array(early, v_early, true), jsonb_build_array(late, v_late, false)) then raise exception 'the page''s reports: %', got; end if;
  select jsonb_agg(jsonb_build_array(x -> 'appeal', x -> 'ruling_act')) into got from jsonb_array_elements(doc #> '{sources,appeals}') x;
  if got is distinct from jsonb_build_array(jsonb_build_array(ap, ruling)) then raise exception 'the page''s appeals: %', got; end if;

  doc := log_page(cut);
  select jsonb_agg(jsonb_build_array(x -> 'report', x -> 'verdict_act', x -> 'visit_opened')) into got from jsonb_array_elements(doc #> '{sources,reports}') x;
  if got is distinct from jsonb_build_array(jsonb_build_array(early, v_early, true)) then raise exception 'the cut page''s reports: %', got; end if;
  if jsonb_array_length(doc #> '{sources,appeals}') is distinct from 0 then raise exception 'the cut page holds a later appeal: %', doc #> '{sources,appeals}'; end if;
  perform tests.unbecome();
end $$;

-- What a replacement could drop: the view's owner, options and grants are its untouched sibling's, and log_page keeps its settings and who may call it.
do $$
declare mine jsonb; sibling jsonb; fn record;
begin
  select jsonb_build_array(relowner::regrole, reloptions, relacl::text) into mine from pg_class where oid = 'public.my_reports'::regclass;
  select jsonb_build_array(relowner::regrole, reloptions, relacl::text) into sibling from pg_class where oid = 'public.my_appeals'::regclass;
  if mine is distinct from sibling then raise exception 'my_reports: % and my_appeals: %', mine, sibling; end if;
  select prosecdef, provolatile, proconfig into fn from pg_proc where oid = 'public.log_page(timestamptz, integer)'::regprocedure;
  if fn.prosecdef or fn.provolatile is distinct from 's' or fn.proconfig is distinct from array['search_path=public, pg_temp', 'plan_cache_mode=force_generic_plan', 'jit=off'] then raise exception 'log_page''s settings: %', fn; end if;
  if not has_function_privilege('authenticated', 'public.log_page(timestamptz, integer)', 'execute') or has_function_privilege('anon', 'public.log_page(timestamptz, integer)', 'execute') then raise exception 'log_page''s grants'; end if;
end $$;
