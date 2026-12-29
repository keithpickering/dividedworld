-- The `seen` Act and the pass (supabase/migrations/0830_seen.sql; docs/plans/2026-12-29-summoned-staff-plan.md, Task 4), beside its acceptance file: overtime after a pass, what waits afterwards, what settles the
-- bound and what does not, that a `seen` moves nothing and takes nothing, that no API role reaches any of it, the masks, and what it costs a busy instance.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create function pg_temp.persona(k text) returns uuid language sql as $$
  insert into characters (name, staff, staff_kind, debuted_at) values (initcap(replace(k, '-', ' ')), k, 'persona', now() - interval '10 days') returning id
$$;
create function pg_temp.tag(k text) returns text language sql as $$ select format('@[%s](%s)', name, id) from characters where staff = k $$;
create function pg_temp.bot(k text, in_thread uuid, body text, quoting uuid default null) returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform set_config('kayfabb.staff_act_at', (now() - interval '1 hour')::text, true);
  r := write_staff_act(k, 'post', in_thread, quoting, jsonb_build_object('body', body));
  return (r ->> 'id')::uuid;
end $$;
create function pg_temp.visit(k text, from_ interval default interval '-1 hour', to_ interval default interval '1 hour') returns bigint language sql as $$
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, k, now() + from_, now() + to_) returning id
$$;
create function pg_temp.pool() returns void language sql as $$
  insert into settings (key, value) values ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8, "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}, "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}, "turns": {"waitHours": 48, "perThread": 6, "perSession": 10}, "charsPerDay": 1000000, "readMost": 40000, "chatterCron": "37 17 * * *"}')
  on conflict (key) do update set value = excluded.value
$$;
create function pg_temp.pass(k text, sess bigint, in_thread uuid, answers uuid[], n integer default 0) returns jsonb language sql as $$ select pass_summons(k, sess, in_thread, answers, n) $$;
create function pg_temp.gives(sess bigint) returns boolean language plpgsql as $$
declare had bigint := (select count(*) from staff_overtime where session = sess);
begin
  perform run_overtime();
  return (select count(*) from staff_overtime where session = sess) = had + 1;
end $$;
-- Which of the three waiting reads list a post for a persona.
create function pg_temp.lists(k text, the_post uuid) returns integer language sql as $$
  select (exists (select 1 from pool_waiting_rows(array[k], now() - interval '48 hours') w where w.act = the_post))::integer
    + (exists (select 1 from pool_waiting_in_thread((select thread from acts where id = the_post), array[k], now() - interval '48 hours') w where w.act = the_post))::integer
    + (exists (select 1 from pool_waiting_in_board((select t.board from acts a join threads t on t.id = a.thread where a.id = the_post), array[k], now() - interval '48 hours') w where w.act = the_post))::integer
$$;
create function pg_temp.owed(k text, authors uuid[]) returns uuid[] language sql as $$ select (select coalesce(array_agg(x order by x), '{}') from unnest(owed_answer(k, authors)) x) $$;
create function pg_temp.said(stmt text) returns text language plpgsql as $$
begin execute stmt; return 'taken'; exception when others then return sqlerrm; end $$;
-- What a window settles and estimates, each player's key (drawn anew at every call) left out.
create function pg_temp.money(of uuid) returns text language sql as $$
  select regexp_replace(jsonb_build_object('settle', settlement_input(now() - interval '1 day', now() + interval '1 day'), 'estimate', estimate_input(of, now() - interval '1 day'))::text, '"[0-9a-f]{32}"', '""', 'g')
$$;
create function pg_temp.cost(stmt text) returns bigint language plpgsql as $$
declare plan json;
begin
  execute 'explain (analyze, buffers, format json) ' || stmt into plan;
  return (plan -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (plan -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
end $$;
-- How many rows of acts a statement reads, by an index or not, its triggers' reads included. Many small rows are few blocks, so blocks would not show them.
create function pg_temp.rows_read(stmt text) returns bigint language plpgsql as $$
declare had bigint := (select seq_tup_read + idx_tup_fetch from pg_stat_xact_user_tables where relid = 'acts'::regclass);
begin
  execute stmt;
  return (select seq_tup_read + idx_tup_fetch from pg_stat_xact_user_tables where relid = 'acts'::regclass) - had;
end $$;

do $$
declare
  ann uuid := tests.account('se-ann'); bob uuid := tests.account('se-bob');
  a uuid := tests.character(ann, 'Se Ann'); a2 uuid := tests.character(ann, 'Se Ann Two'); b uuid := tests.character(bob, 'Se Bob');
  t uuid := tests.thread('Se'); t_other uuid := tests.thread('Se other');
  day_ jsonb; turns_ integer; chars_ bigint; page_ jsonb; list_ jsonb; money text; digest_ jsonb; own uuid; said_ text; one uuid; two_ uuid; sess bigint; other bigint; r uuid; r2 uuid; said uuid; q uuid; s uuid; e uuid; got jsonb; row_ jsonb; kind_ text;
begin
  perform pg_temp.expect(to_regprocedure('pass_summons(text,bigint,uuid,uuid[],integer)') is not null, 'there is no pass_summons');
  one := pg_temp.persona('se-one'); two_ := pg_temp.persona('se-two');
  perform pg_temp.pool();

  -- ---- 1. a summons passed over gives no overtime ----
  begin
    sess := pg_temp.visit('se-one', interval '-1 hour', interval '30 seconds');
    r := tests.post(a, t, pg_temp.tag('se-one'));
    perform pg_temp.pass('se-one', sess, t, array[r]);
    perform pg_temp.expect(not pg_temp.gives(sess), 'a summons passed over gave overtime');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    sess := pg_temp.visit('se-one', interval '-1 hour', interval '30 seconds');
    r := tests.post(a, t, pg_temp.tag('se-one'));
    perform pg_temp.expect(pg_temp.gives(sess), 'a waiting summons gave no overtime');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    sess := pg_temp.visit('se-one', interval '-1 hour', interval '30 seconds');
    other := pg_temp.visit('se-two');
    r := tests.post(a, t, pg_temp.tag('se-one') || ' ' || pg_temp.tag('se-two'));
    perform pg_temp.pass('se-two', other, t, array[r]);
    perform pg_temp.expect(pg_temp.gives(sess), 'a summons only another persona passed over gave no overtime');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    sess := pg_temp.visit('se-one', interval '-1 hour', interval '30 seconds');
    r := tests.post(a, t, pg_temp.tag('se-one'));
    perform write_staff_turn('se-one', sess, t, r, array[r], 'Yes.', 0);
    perform pg_temp.expect(pg_temp.gives(sess), 'an answered summons gave no overtime');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- 2. what waits afterwards ----
  begin
    sess := pg_temp.visit('se-one'); other := pg_temp.visit('se-two');
    said := pg_temp.bot('se-one', t, 'One speaks.');
    r := tests.act(a, 'post', t, '{"body": "A reply."}', said);
    r2 := tests.act(b, 'spin', t_other, jsonb_build_object('title', 'T', 'body', pg_temp.tag('se-one') || ' ' || pg_temp.tag('se-two')), said);
    perform pg_temp.expect(pg_temp.lists('se-one', r) = 3 and pg_temp.lists('se-one', r2) = 3, 'the fixture does not wait');
    perform pg_temp.expect(summons_tick() is true, 'the tick does not see the summons');
    perform pg_temp.pass('se-one', sess, t, array[r]);
    perform pg_temp.pass('se-one', sess, t_other, array[r2]);
    perform pg_temp.expect(pg_temp.lists('se-one', r) = 0, 'a passed reply is still listed');
    perform pg_temp.expect(pg_temp.lists('se-one', r2) = 0, 'a passed spin tag is still listed');
    perform pg_temp.expect(pg_temp.lists('se-two', r2) = 3, 'a passed tag is not listed for another persona');
    perform pg_temp.expect((select count(*) from pool_attempts p join pool_attempt_replies x on x.attempt = p.id where p.staff = 'se-one' and p.outcome = 'passed' and p.paid and x.reply in (r, r2)) = 2, 'the passes are not attempts');
    perform pg_temp.expect(summons_tick() is true, 'the other persona''s summons is gone');
    perform pg_temp.pass('se-two', other, t_other, array[r2]);
    perform pg_temp.expect(summons_tick() is false, 'only passed summonses are left, and the tick says yes');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  -- A pass in overtime is taken: the drawn end is past, session_ends_at is not.
  begin
    sess := pg_temp.visit('se-one', interval '-1 hour', interval '-1 minute');
    insert into staff_overtime (session, until) values (sess, now() + interval '5 minutes');
    r := tests.post(a, t, pg_temp.tag('se-one'));
    perform pg_temp.expect(jsonb_array_length(pg_temp.pass('se-one', sess, t, array[r, r])) = 1, 'a pass in overtime, or a post named twice');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- 3. the attempts ----
  begin
    sess := pg_temp.visit('se-one');
    r := tests.post(a, t, pg_temp.tag('se-one'));
    perform record_turn_attempt('se-one', sess, t, array[r], 'rejected', true, 1);
    perform pg_temp.expect(pg_temp.lists('se-one', r) = 3, 'one rejection stopped the wait');
    perform record_turn_attempt('se-one', sess, t, array[r], 'rejected', true, 1);
    perform pg_temp.expect(pg_temp.lists('se-one', r) = 0, 'two rejections do not give up');
    r2 := tests.post(b, t, pg_temp.tag('se-one'));
    perform record_turn_attempt('se-one', sess, t, array[r2], 'failed', false, 0);
    perform pg_temp.expect((pool_waiting(array['se-one'], now() - interval '48 hours') -> 0 ->> 'failedAt') is not null, 'a failure is not dated');
    perform pg_temp.expect(pg_temp.refused(format('select record_turn_attempt(''se-one'', %s, %L, array[%L]::uuid[], ''passed'', true, 0)', sess, t, r2)), 'record_turn_attempt took a pass');
    perform pg_temp.pass('se-one', sess, t, array[r2]);
    r := tests.post(a, t, pg_temp.tag('se-one') || ' again');
    perform pg_temp.expect((pool_waiting(array['se-one'], now() - interval '48 hours') -> 0 ->> 'failedAt') is null, 'a pass counts as a failure');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- 4. what settles the bound ----
  begin
    sess := pg_temp.visit('se-one');
    r := tests.post(a, t, pg_temp.tag('se-one') || ' first');
    r2 := tests.post(a, t, pg_temp.tag('se-one') || ' second');
    -- A summons given up on settles nothing, before a pass or after one.
    perform record_turn_attempt('se-one', sess, t, array[r], 'refused', false, 0);
    perform pg_temp.expect(pg_temp.owed('se-one', array[a]) = '{}'::uuid[] and not exists (select 1 from summons_settled where staff = 'se-one'), 'a summons given up on settled something');
    q := tests.post(a, t, pg_temp.tag('se-one') || ' third');
    perform pg_temp.pass('se-one', sess, t, array[q]);
    s := tests.post(a, t, pg_temp.tag('se-one') || ' fourth');
    perform record_turn_attempt('se-one', sess, t, array[s], 'refused', false, 0);
    perform pg_temp.expect(pg_temp.owed('se-one', array[a]) = array[a], 'a give-up cleared what was owed');
    -- Answering a post OLDER than the one passed over clears the debt: it is the later of the two that settled.
    perform write_staff_turn('se-one', sess, t, r2, array[r2], 'Yes.', 0);
    perform pg_temp.expect(pg_temp.owed('se-one', array[a, a, null]) = '{}'::uuid[], 'an older post answered after a pass does not clear it');
    perform pg_temp.expect((select count(*) from summons_settled x join acts b on b.id = x.by_act join acts p on p.id = x.act
      where x.at = b.created_at and x.author = p.character and x.passed = (b.kind = 'seen') and x.staff = 'se-one') = 2, 'a settled row is not held to its Acts');
    perform pg_temp.expect(pg_temp.said(format('select pg_temp.pass(''se-one'', %s, %L, ''{}''::uuid[])', sess, t)) = 'a pass names the posts it passes over'
      and pg_temp.said(format('select pg_temp.pass(''se-one'', %s, %L, array[null]::uuid[])', sess, t)) = 'a pass names the posts it passes over', 'a pass of nothing is refused in other words');
    -- Each refused for itself, so that no other predicate stands in for the one that keeps the rows.
    perform pg_temp.expect(pg_temp.refused('update summons_settled set passed = passed where act is not null'), 'a settled row is updated');
    perform pg_temp.expect(pg_temp.refused('delete from summons_settled where act is not null'), 'a settled row is deleted');
    perform pg_temp.expect(pg_temp.refused('truncate summons_settled'), 'summons_settled is truncated');
    perform pg_temp.expect(pg_temp.owed('se-one', '{}') = '{}'::uuid[] and pg_temp.owed('se-one', null) = '{}'::uuid[], 'no authors');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- 5. a seen moves nothing ----
  sess := pg_temp.visit('se-one'); other := pg_temp.visit('se-two');
  said := pg_temp.bot('se-one', t, 'One speaks.');
  r := tests.act(a, 'post', t, '{"body": "Seen me."}', said);
  insert into settings (key, value) values ('digestThreads', '3'), ('digestExcerpts', '10'), ('digestExcerptChars', '50') on conflict (key) do update set value = excluded.value;
  row_ := (select to_jsonb(x) from threads x where x.id = t);
  perform tests.become(bob);
  page_ := thread_page(t, 1, 20, null, '{}');
  perform tests.unbecome();
  list_ := (select to_jsonb(x) from thread_list x where x.id = t);
  money := pg_temp.money(bob);
  digest_ := system_digest(now() - interval '1 day', now() + interval '1 day');
  day_ := staff_day_record('se-one', now() - interval '1 day', now() + interval '1 day', '{"threadsMost": 9, "postsMost": 9, "repliesMost": 9}');
  turns_ := pool_turns_today((now() at time zone 'utc')::date);
  chars_ := pool_chars_today((now() at time zone 'utc')::date);
  got := pg_temp.pass('se-one', sess, t, array[r], 7);
  s := (got -> 0 ->> 'id')::uuid;
  perform tests.become(bob);
  -- But for `seen` itself (0840), which lists it.
  perform pg_temp.expect(thread_page(t, 1, 20, null, '{}') - 'seen' = page_ - 'seen' and jsonb_array_length(thread_page(t, 1, 20, null, '{}') -> 'seen') = 1, 'a pass changed thread_page: ' || thread_page(t, 1, 20, null, '{}')::text);
  perform tests.unbecome();
  perform pg_temp.expect((select to_jsonb(x) from thread_list x where x.id = t) = list_, 'a pass changed the thread''s row in its board''s list');
  perform pg_temp.expect(pg_temp.money(bob) = money, 'a pass changed what is settled');
  perform pg_temp.expect(system_digest(now() - interval '1 day', now() + interval '1 day') = digest_, 'a pass changed the digest');
  perform pg_temp.expect(staff_day_record('se-one', now() - interval '1 day', now() + interval '1 day', '{"threadsMost": 9, "postsMost": 9, "repliesMost": 9}') = day_, 'a pass is in the persona''s day record');
  perform pg_temp.expect(pool_turns_today((now() at time zone 'utc')::date) = turns_, 'a pass counts as a turn of the day');
  perform pg_temp.expect(pool_chars_today((now() at time zone 'utc')::date) = chars_ + 7, 'a pass''s characters are not counted');
  perform pg_temp.expect((select to_jsonb(x) from threads x where x.id = t) = row_, 'a seen moved the thread');
  perform pg_temp.expect(not exists (select 1 from post_search where act = s) and not exists (select 1 from pool_answered where reply = r), 'a seen is searched or answered');
  perform pg_temp.expect(not exists (select 1 from pool_turns where thread = t and staff = 'se-one'), 'a seen is a turn');

  -- ---- 6. nothing takes it ----
  perform tests.become(bob);
  perform pg_temp.expect(pg_temp.refused(format('select post(%L, %L, %L, %L)', t, b, 'Quoting a seen.', s)), 'a seen was quoted');
  perform pg_temp.expect(pg_temp.refused(format('select spin(%L, %L, %L, %L)', s, b, 'Spun', 'From a seen.')), 'a seen was spun from');
  perform pg_temp.expect(pg_temp.refused(format('select report_post(%L, %L)', s, 'bad')), 'a seen was reported');
  kind_ := (select key from reaction_kinds where not retired limit 1);
  perform pg_temp.expect(pg_temp.refused(format('select react(%L, %L, %L)', s, b, kind_)), 'a seen was reacted to');
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.refused(format('select tests.act(%L, ''card'', %L, ''{"card": "x"}'', %L)', b, t, s)), 'a card landed on a seen');
  perform pg_temp.expect(pg_temp.refused(format('select tests.act(%L, ''post'', %L, ''{"body": "x"}'', %L)', b, t, s)), 'a post answered a seen');
  -- A kind with no rule of its own about its target meets the general one.
  said_ := pg_temp.said(format('select tests.act(null, ''tally'', %L, ''{}'', %L)', t, s));
  perform pg_temp.expect(said_ = 'a seen mark is not answered; answer the post', 'an Act answered a seen: ' || said_);
  -- Nor by a quote in its words: a post's, a spin's or an edit's.
  perform tests.become(bob);
  said_ := pg_temp.said(format('select post(%L, %L, %L)', t, b, format('[quote=%s]x[/quote] hm', s)));
  perform pg_temp.expect(said_ = 'a seen mark cannot be quoted; quote the post', 'a post quoting a seen in its words: ' || said_);
  said_ := pg_temp.said(format('select spin(%L, %L, %L, %L)', r, b, 'Spun', format('[quote=%s]x[/quote]', s)));
  perform pg_temp.expect(said_ = 'a seen mark cannot be quoted; quote the post', 'a spin quoting a seen in its words: ' || said_);
  own := (post(t, b, 'Mine, to edit.') ->> 'id')::uuid;
  said_ := pg_temp.said(format('select edit_post(%L, %L, %L)', own, b, format('[quote=%s]x[/quote]', s)));
  perform pg_temp.expect(said_ = 'a seen mark cannot be quoted; quote the post', 'an edit adding a quote of a seen: ' || said_);
  said_ := pg_temp.said(format('select spin(%L, %L, %L, %L)', s, b, 'Spun', 'From a seen.'));
  perform pg_temp.expect(said_ = 'there is no such Act to spin from', 'a spin of a seen says: ' || said_);
  perform tests.unbecome();
  -- A seen by anything but a persona, of a staff post, of an edit, or in another thread.
  perform pg_temp.expect(pg_temp.refused(format('select tests.act(%L, ''seen'', %L, ''{}'', %L)', b, t, r)), 'a player''s character wrote a seen');
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform pg_temp.expect(pg_temp.refused(format('select tests.act(%L, ''seen'', %L, ''{}'', %L)', two_, t, said)), 'a seen of a staff post');
  perform pg_temp.expect(pg_temp.refused(format('select tests.act(%L, ''seen'', %L, ''{}'', %L)', two_, t_other, r)), 'a seen in another thread');
  e := tests.act(a, 'edit', t, '{"body": "Edited."}', r);
  perform pg_temp.expect(pg_temp.refused(format('select tests.act(%L, ''seen'', %L, ''{}'', %L)', two_, t, e)), 'a seen of an edit');
  perform pg_temp.expect(pg_temp.refused(format('select tests.act(%L, ''seen'', %L, ''{}'', %L)', two_, t, s)), 'a seen of a seen');
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.expect(pg_temp.refused(format('update acts set payload = ''{}'' where id = %L', s)) and pg_temp.refused(format('delete from acts where id = %L', s)), 'a seen was edited');
  perform pg_temp.expect((select seq from acts where id = s) is null, 'a seen took a place');

  -- ---- 7. no API role reaches it ----
  perform pg_temp.expect(not exists (select 1 from unnest(array['anon', 'authenticated']) o cross join unnest(array['pass_summons(text,bigint,uuid,uuid[],integer)', 'owed_answer(text,uuid[])']) f where has_function_privilege(o, f, 'execute')), 'an API role may call');
  perform pg_temp.expect(not exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) o cross join unnest(array['select', 'insert', 'update', 'delete']) w where has_table_privilege(o, 'summons_settled', w)), 'an API role reaches summons_settled');
  perform pg_temp.expect((select relrowsecurity from pg_class where oid = 'summons_settled'::regclass), 'summons_settled has no row security');
  perform pg_temp.expect(not exists (select 1 from cron.job where command ilike '%pass_summons%'), 'a job calls pass_summons');
  perform pg_temp.expect(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname <> 'pass_summons' and p.prosrc ilike '%pass_summons(%'), 'a function calls pass_summons');

  -- ---- 8. masks ----
  perform pg_temp.pass('se-one', sess, t, array[tests.post(a2, t, pg_temp.tag('se-one')), tests.post(b, t, pg_temp.tag('se-one'))]);
  perform pg_temp.expect(pg_temp.owed('se-one', array[a, a2, b]) = (select array_agg(x order by x) from unnest(array[a, a2, b]) x), 'three characters of two accounts are not three');
  perform pg_temp.expect((select prosrc from pg_proc where oid = 'owed_answer(text,uuid[])'::regprocedure) !~* 'owner|account', 'owed_answer reads an owner');
end $$;

-- ---- 9. many `seen` Acts, and statistics from before any of them ----
do $$
declare
  me uuid := tests.character(tests.account('se-stale'), 'Se Stale');
  t uuid := tests.thread('Se stale'); one uuid; old uuid; passed_over uuid; recent uuid; quoting text; ordinary text; had bigint[]; has bigint[];
begin
  one := pg_temp.persona('se-stale-one');
  perform pg_temp.pool();
  old := tests.post(me, t, 'Old.', now() - interval '2 days');
  passed_over := tests.post(me, t, 'Older.', now() - interval '3 days');
  recent := tests.post(me, t, pg_temp.tag('se-stale-one'));
  perform pg_temp.visit('se-stale-one', interval '-1 hour', interval '30 seconds');
  ordinary := format('insert into acts (character, kind, thread, payload) values (%L, ''post'', %L, ''{"body": "Hello."}'')', me, t);
  quoting := format('insert into acts (character, kind, thread, payload) values (%L, ''post'', %L, %L)', me, t, jsonb_build_object('body', format('[quote=%s]Old.[/quote] Yes.', old)));
  -- A forum of some size with no `seen` in its statistics, which is what a planner has until the table is next analyzed.
  -- (On a handful of Acts, reads older than this one scan the whole table, which would say nothing about it.)
  insert into acts (character, kind, thread, payload, created_at) select me, 'post', t, '{"body": "Hello."}', now() - interval '20 days' from generate_series(1, 20000);
  analyze acts;
  had := array[pg_temp.rows_read(ordinary), pg_temp.rows_read(quoting)];
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload, created_at) select one, 'seen', t, passed_over, '{}', now() - interval '1 day' from generate_series(1, 4000);
  perform set_config('kayfabb.staff_writer', '', true);
  -- The plans kept from before are dropped and made again on the old statistics.
  discard plans;
  has := array[pg_temp.rows_read(ordinary), pg_temp.rows_read(quoting), pg_temp.rows_read('select run_overtime()')];
  perform pg_temp.expect(has[1] < had[1] + 1000, format('an ordinary post reads every seen: %s rows, from %s', has[1], had[1]));
  perform pg_temp.expect(has[2] < had[2] + 1000, format('a post with a quote reads every seen: %s rows, from %s', has[2], had[2]));
  perform pg_temp.expect(has[3] < 1000, format('run_overtime reads every seen: %s rows', has[3]));
  perform pg_temp.expect((select count(*) from staff_overtime o join staff_sessions s on s.id = o.session where s.staff = 'se-stale-one') = 1, 'the waiting summons gave no overtime');
  raise notice 'rows of acts read: before %, after %', had, has;
end $$;

-- ---- 10. a busy instance ----
do $$
declare
  me uuid := tests.character(tests.account('se-busy'), 'Se Busy');
  t uuid := tests.thread('Se busy'); tags_t uuid := tests.thread('Se tags'); one uuid; sess bigint; made bigint; passed bigint; got bigint;
begin
  one := pg_temp.persona('se-busy-one');
  perform pg_temp.pool();
  sess := pg_temp.visit('se-busy-one');
  -- The character's thousands of posts and the persona's thousands of settled summonses.
  insert into acts (character, kind, thread, payload) select me, 'post', t, '{"body": "Hello."}' from generate_series(1, 5000);
  insert into summons_settled (act, staff, author, by_act, passed, at)
    select a.id, 'se-busy-one', me, a.id, true, a.created_at - a.seq * interval '1 second' from acts a where a.thread = t;
  insert into summons_settled (act, staff, author, by_act, passed, at)
    select a.id, 'se-busy-two', me, a.id, false, a.created_at from acts a, pg_temp.persona('se-busy-two') where a.thread = t;
  analyze summons_settled; analyze acts;
  -- Twice: the first call of a connection also reads the catalog to plan it.
  perform pg_temp.cost(format('select owed_answer(''se-busy-one'', array[%L]::uuid[])', me));
  got := pg_temp.cost(format('select owed_answer(''se-busy-one'', array[%L]::uuid[])', me));
  perform pg_temp.expect(got < 20, 'owed_answer reads ' || got || ' blocks for one author');

  -- The tags: 3,000 of them passed over are left out by their own act, before any Act is read.
  insert into acts (character, kind, thread, payload) select me, 'post', tags_t, jsonb_build_object('body', pg_temp.tag('se-busy-one') || ' ' || n) from generate_series(1, 3000) n;
  insert into pool_attempts (day, staff, session, thread, outcome, paid) values (current_date, 'se-busy-one', sess, tags_t, 'passed', true) returning id into made;
  insert into pool_attempt_replies (attempt, reply) select made, id from acts where thread = tags_t;
  insert into summons_settled (act, staff, author, by_act, passed, at) select a.id, 'se-busy-one', me, a.id, true, a.created_at from acts a where a.thread = tags_t;
  analyze;
  perform pg_temp.expect(not exists (select 1 from pool_waiting_rows(array['se-busy-one'], now() - interval '48 hours')), 'a passed tag is listed');
  create temp table passed_costs as select pg_temp.cost('select * from pool_waiting_rows(array[''se-busy-one''], now() - interval ''48 hours'')') as blocks;
  select blocks into passed from passed_costs;
  perform pg_temp.expect(passed < 16000, 'passed tags are read by their Acts: ' || passed || ' blocks');
  drop table passed_costs;
  raise notice 'owed_answer % blocks, the tags passed over % blocks', got, passed;
end $$;
