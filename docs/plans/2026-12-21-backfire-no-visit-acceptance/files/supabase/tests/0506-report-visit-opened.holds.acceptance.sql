-- Acceptance tests for docs/plans/2026-12-21-backfire-no-visit-plan.md, Task 2, the parts that hold already [holds]: the other columns, rows and grants of my_reports, the other keys of
-- log_page's rows, who reads what, and a backfire's null refund with no key saying why no visit opened.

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
  t uuid := tests.thread('Rv holds');
  ann uuid := pg_temp.player('h-ann');
  bob uuid := pg_temp.player('h-bob');
  target uuid := tests.character(bob, 'Rv H Target');
  poster uuid := tests.character(ann, 'Rv H Poster');
  silent uuid := tests.character(ann, 'Rv H Silent');
  theirs uuid := tests.character(bob, 'Rv H Theirs');
  r_backfire uuid; r_silent uuid; r_theirs uuid; closed jsonb; hit jsonb; ap uuid; doc jsonb; sent jsonb; cols text;
begin
  perform pg_temp.say(poster, t);
  r_backfire := pg_temp.report(poster, pg_temp.say(target, t));
  closed := close_report(r_backfire, 'backfire', null, null, 'rv-m1');
  r_silent := pg_temp.report(silent, pg_temp.say(target, t));
  closed := close_report(r_silent, 'backfire', null, null, 'rv-m1');
  r_theirs := pg_temp.report(theirs, pg_temp.say(poster, t));
  hit := infract(poster, 'minor', pg_temp.say(poster, t), 'rv-m1');
  perform tests.become(ann);
  ap := (open_appeal(poster, (hit ->> 'infraction')::uuid, 'I did nothing wrong.') ->> 'appeal')::uuid;
  perform tests.unbecome();
  perform close_appeal(ap, 'upheld', null, 'rv-m1');

  -- The columns that were there, in their places.
  select string_agg(column_name || ' ' || data_type, ', ' order by ordinal_position) into cols
  from information_schema.columns where table_schema = 'public' and table_name = 'my_reports' and ordinal_position <= 11;
  if cols is distinct from 'report uuid, character uuid, at timestamp with time zone, post uuid, post_seq integer, thread uuid, verdict text, verdict_at timestamp with time zone, mod_name text, refund text, verdict_act uuid' then
    raise exception 'my_reports'' columns: %', cols;
  end if;
  if not has_table_privilege('authenticated', 'my_reports', 'select') then raise exception 'a player cannot read my_reports'; end if;
  if has_table_privilege('authenticated', 'my_reports', 'insert') or has_table_privilege('authenticated', 'my_reports', 'update') or has_table_privilege('authenticated', 'my_reports', 'delete') then raise exception 'a player can write my_reports'; end if;
  if has_table_privilege('anon', 'my_reports', 'select') then raise exception 'anon can read my_reports'; end if;

  -- A player reads their own characters' reports alone, and no refund on a backfire.
  perform tests.become(ann);
  if (select array_agg(m.report order by m.report) from my_reports m) is distinct from (select array_agg(u order by u) from unnest(array[r_backfire, r_silent]) u) then raise exception 'Ann reads other than her own reports'; end if;
  if exists (select 1 from my_reports m where m.refund is not null) then raise exception 'a backfire was refunded'; end if;
  if exists (select 1 from my_reports m where m.verdict is distinct from 'backfire' or m.mod_name is distinct from 'Visit Mod One' or m.verdict_act is null) then raise exception 'the reports'' rows'; end if;

  doc := log_page(null);
  if not (doc ?& array['sources', 'shares', 'acts', 'states', 'people', 'threads', 'boards', 'standings', 'turns', 'season'])
     or not ((doc -> 'sources') ?& array['ledger', 'wallet', 'cards', 'playsOnMine', 'saves', 'setEnds', 'setPasses', 'caught', 'ended', 'infractions', 'bans', 'falls', 'groupMoves', 'reports', 'appeals', 'cosmetics', 'packs', 'moved', 'trades', 'ballots', 'pollCloses']) then
    raise exception 'log_page lost a key: %', doc;
  end if;
  if (select jsonb_agg((x - 'visit_opened' - 'verdict_act') order by x ->> 'report') from jsonb_array_elements(doc #> '{sources,reports}') x) is distinct from
     (select jsonb_agg(to_jsonb(r) order by r.report::text) from (select report, character, at, post, post_seq, thread, verdict, verdict_at, mod_name, refund from my_reports) r) then
    raise exception 'log_page''s report rows: %', doc #> '{sources,reports}';
  end if;
  if (select jsonb_agg(x - 'ruling_act') from jsonb_array_elements(doc #> '{sources,appeals}') x) is distinct from
     (select jsonb_agg(to_jsonb(r)) from (select appeal, character, at, punishment, punishment_kind, post_seq, thread, verdict, ruled_at, points_delta, hearer_name, refund from my_appeals) r) then
    raise exception 'log_page''s appeal rows: %', doc #> '{sources,appeals}';
  end if;
  -- Nothing says why a visit did not open: a report row has these keys and no other.
  for sent in select x from jsonb_array_elements(doc #> '{sources,reports}') x loop
    if (sent - array['report', 'character', 'at', 'post', 'post_seq', 'thread', 'verdict', 'verdict_at', 'mod_name', 'refund', 'verdict_act', 'visit_opened']) is distinct from '{}'::jsonb then
      raise exception 'a report row has a key of its own: %', sent;
    end if;
    if sent -> 'refund' is distinct from 'null'::jsonb then raise exception 'a backfire''s refund is not null: %', sent; end if;
  end loop;
  perform tests.unbecome();

  perform tests.become(bob);
  if (select array_agg(m.report) from my_reports m) is distinct from array[r_theirs] then raise exception 'Bob reads other than his own reports'; end if;
  if (select count(*) from jsonb_array_elements(log_page(null) #> '{sources,reports}')) is distinct from 1::bigint then raise exception 'Bob''s page holds another''s reports'; end if;
  perform tests.unbecome();

  perform tests.become_anon();
  if pg_temp.refusal('select count(*) from my_reports') is distinct from '42501' then raise exception 'anon must be refused my_reports'; end if;
  if pg_temp.refusal('select log_page(null)') is distinct from '42501' then raise exception 'anon must be refused log_page'; end if;
  perform tests.unbecome();
end $$;
