-- Acceptance tests for docs/plans/2026-12-21-backfire-no-visit-plan.md, Task 2: my_reports says whether a report's verdict opened a visit, and log_page carries it, with the answer's Act
-- of each report and appeal.

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate;
end $$;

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
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'rv-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'rv-boss', 'name', 'Visit Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'rv-m1', 'name', 'Visit Mod One', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb,
          'visitHours', jsonb_build_object('least', 3, 'most', 5), 'challenge', jsonb_build_object('kind', 'bribe', 'price', 50))),
      'firstStaff', jsonb_build_array('rv-m1'),
      'moves', jsonb_build_array(jsonb_build_object('key', 'setRule', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard')),
      'predicates', jsonb_build_array(jsonb_build_object('key', 'noAllCaps', 'param', 'none', 'least', null, 'most', null, 'plain', 'no all-caps posts')))));
end $$;

create function pg_temp.player(label text) returns uuid language plpgsql as $$
declare a uuid := tests.account('rv-' || label);
begin
  insert into wallets (account, balance) values (a, 500) on conflict (account) do update set balance = excluded.balance;
  return a;
end $$;

create function pg_temp.say(by_character uuid, in_thread uuid) returns uuid language plpgsql as $$
declare made jsonb;
begin
  perform tests.become((select owner from characters where id = by_character));
  made := post(in_thread, by_character, 'A post ' || gen_random_uuid());
  perform tests.unbecome();
  return (made ->> 'id')::uuid;
end $$;

create function pg_temp.report(c uuid, on_post uuid) returns uuid language plpgsql as $$
declare made jsonb;
begin
  perform tests.become((select owner from characters where id = c));
  made := open_report(c, on_post, 'This one breaks the spirit of the board.');
  perform tests.unbecome();
  return (made ->> 'report')::uuid;
end $$;

do $$
declare
  t uuid := tests.thread('Rv opened');
  ann uuid := pg_temp.player('ann');
  bob uuid := pg_temp.player('bob');
  target uuid := tests.character(bob, 'Rv Target');
  poster uuid := tests.character(ann, 'Rv Poster');
  silent uuid := tests.character(ann, 'Rv Silent');
  repeater uuid := tests.character(ann, 'Rv Repeater');
  r_visit uuid; r_visited uuid; r_dismissed uuid; r_backfire uuid; r_silent uuid; r_again uuid; r_again2 uuid; r_waiting uuid; r_refunded uuid; r_old_none uuid; r_old_named uuid;
  victim uuid; closed jsonb; v uuid; ruled uuid; unruled uuid; hit jsonb; doc jsonb; row record; sent jsonb;
begin
  perform pg_temp.say(poster, t);
  perform pg_temp.say(repeater, t);

  -- A visit verdict that opens a visit, then one on the same post after that visit is filed: refunded `visited`, and it names none.
  victim := pg_temp.say(target, t);
  r_visit := pg_temp.report(poster, victim);
  closed := close_report(r_visit, 'visit', null, null, 'rv-m1');
  if closed ->> 'visit' is null then raise exception 'the first visit verdict opened no visit: %', closed; end if;
  perform file_visit((closed ->> 'visit')::uuid, 'Filed.');
  r_visited := pg_temp.report(poster, victim);
  closed := close_report(r_visited, 'visit', null, null, 'rv-m1');
  if closed #>> '{refund,why}' is distinct from 'visited' then raise exception 'the second report was not refunded as visited: %', closed; end if;

  r_dismissed := pg_temp.report(poster, pg_temp.say(target, t));
  perform close_report(r_dismissed, 'dismissed', null, null, 'rv-m1');

  -- A backfire that opens a visit, and two that open none: a reporter with no post, and one whose latest post already had its backfire visit, now ended.
  r_backfire := pg_temp.report(poster, pg_temp.say(target, t));
  closed := close_report(r_backfire, 'backfire', null, null, 'rv-m1');
  if closed ->> 'visit' is null then raise exception 'the backfire opened no visit: %', closed; end if;
  r_silent := pg_temp.report(silent, pg_temp.say(target, t));
  closed := close_report(r_silent, 'backfire', null, null, 'rv-m1');
  if closed ->> 'visit' is not null then raise exception 'a reporter with no post was visited: %', closed; end if;
  r_again := pg_temp.report(repeater, pg_temp.say(target, t));
  closed := close_report(r_again, 'backfire', null, null, 'rv-m1');
  perform file_visit((closed ->> 'visit')::uuid, 'Filed.');
  r_again2 := pg_temp.report(repeater, pg_temp.say(target, t));
  closed := close_report(r_again2, 'backfire', null, null, 'rv-m1');
  if closed ->> 'visit' is not null then raise exception 'an ended backfire visit was repeated: %', closed; end if;

  -- No verdict yet, and refunded with none.
  r_waiting := pg_temp.report(poster, pg_temp.say(target, t));
  r_refunded := pg_temp.report(poster, pg_temp.say(target, t));
  perform refund_report(r_refunded);

  -- Verdicts written straight as Acts, long ago: one naming no visit, one naming one.
  perform set_config('kayfabb.report_writer', 'on', true);
  r_old_none := tests.act(poster, 'report', t, '{"reason": "old"}', pg_temp.say(target, t), now() - interval '400 days');
  r_old_named := tests.act(poster, 'report', t, '{"reason": "old"}', pg_temp.say(target, t), now() - interval '401 days');
  perform set_config('kayfabb.report_writer', 'off', true);
  perform write_staff_act('rv-m1', 'report_verdict', t, r_old_none, jsonb_build_object('report_act', r_old_none, 'verdict', 'backfire', 'line', 'Long ago.'));
  perform write_staff_act('rv-m1', 'report_verdict', t, r_old_named, jsonb_build_object('report_act', r_old_named, 'verdict', 'visit', 'line', 'Long ago.', 'visit_act', gen_random_uuid()));

  -- One appeal ruled on and one not.
  hit := infract(poster, 'minor', pg_temp.say(poster, t), 'rv-m1');
  perform tests.become(ann);
  ruled := (open_appeal(poster, (hit ->> 'infraction')::uuid, 'I did nothing wrong.') ->> 'appeal')::uuid;
  perform tests.unbecome();
  closed := close_appeal(ruled, 'upheld', null, 'rv-m1');
  if closed ->> 'ruling_act' is null then raise exception 'the appeal was not ruled: %', closed; end if;
  hit := infract(poster, 'minor', pg_temp.say(poster, t), 'rv-m1');
  perform tests.become(ann);
  unruled := (open_appeal(poster, (hit ->> 'infraction')::uuid, 'Nor this.') ->> 'appeal')::uuid;

  -- The view's new last column.
  if (select column_name || ' ' || data_type from information_schema.columns where table_schema = 'public' and table_name = 'my_reports' order by ordinal_position desc limit 1)
     is distinct from 'visit_opened boolean' then raise exception 'my_reports'' last column is not visit_opened boolean'; end if;
  for row in
    select u.label, u.report, u.want from (values
      ('a visit that opened', r_visit, true), ('a visit refunded visited', r_visited, false), ('dismissed', r_dismissed, false),
      ('a backfire that opened', r_backfire, true), ('a backfire with no post', r_silent, false), ('the first backfire of a post', r_again, true), ('a backfire already visited', r_again2, false),
      ('no verdict yet', r_waiting, null::boolean), ('refunded with no verdict', r_refunded, null), ('an old verdict naming no visit', r_old_none, false), ('an old verdict naming a visit', r_old_named, true)
    ) as u(label, report, want)
  loop
    if not exists (select 1 from my_reports m where m.report = row.report) then raise exception '%: no row', row.label; end if;
    if (select m.visit_opened from my_reports m where m.report = row.report) is distinct from row.want then
      raise exception '%: visit_opened is %, not %', row.label, (select m.visit_opened from my_reports m where m.report = row.report), row.want;
    end if;
  end loop;

  -- log_page's rows carry the two keys of a report and the one of an appeal, as the view has them, null included.
  doc := log_page(null);
  if jsonb_array_length(doc #> '{sources,reports}') is distinct from (select count(*)::integer from my_reports) then raise exception 'reports: %', doc #> '{sources,reports}'; end if;
  for sent in select x from jsonb_array_elements(doc #> '{sources,reports}') x loop
    if not (sent ? 'visit_opened' and sent ? 'verdict_act') then raise exception 'a report row of log_page lacks visit_opened or verdict_act: %', sent; end if;
    if (select jsonb_build_array(to_jsonb(m) -> 'visit_opened', to_jsonb(m) -> 'verdict_act') from my_reports m where m.report = (sent ->> 'report')::uuid)
       is distinct from jsonb_build_array(sent -> 'visit_opened', sent -> 'verdict_act') then raise exception 'log_page and my_reports differ: %', sent; end if;
  end loop;
  if jsonb_array_length(doc #> '{sources,appeals}') is distinct from 2 then raise exception 'appeals: %', doc #> '{sources,appeals}'; end if;
  for sent in select x from jsonb_array_elements(doc #> '{sources,appeals}') x loop
    if not sent ? 'ruling_act' then raise exception 'an appeal row of log_page lacks ruling_act: %', sent; end if;
    if (select to_jsonb(m) -> 'ruling_act' from my_appeals m where m.appeal = (sent ->> 'appeal')::uuid) is distinct from sent -> 'ruling_act' then raise exception 'log_page and my_appeals differ: %', sent; end if;
  end loop;
  perform tests.unbecome();
end $$;
