-- The minute's question and what it reads (supabase/migrations/0810_summons.sql; docs/plans/2026-12-29-summoned-staff-plan.md, Task 2), beside its acceptance file: a persona with two visits, the thread cap judged
-- in each, the wait read from the setting, the day's characters at their edges, the job's own command, the failed attempt each thread is told of, and what the tick costs a busy instance.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.persona(k text) returns uuid language sql as $$
  insert into characters (name, staff, staff_kind, debuted_at) values (initcap(replace(k, '-', ' ')), k, 'persona', now() - interval '10 days') returning id
$$;
create function pg_temp.tag(k text) returns text language sql as $$ select format('@[%s](%s)', name, id) from characters where staff = k $$;
create function pg_temp.visit(k text, from_ interval default interval '-1 hour', to_ interval default interval '1 hour') returns bigint language sql as $$
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, k, now() + from_, now() + to_) returning id
$$;
-- A turn a visit has taken in a thread, of `n` characters, at `ago` before now.
create function pg_temp.turn(k text, sess bigint, in_thread uuid, n integer default 0, ago interval default interval '0') returns void language plpgsql as $$
declare made uuid;
begin
  perform set_config('kayfabb.staff_act_at', (now() - interval '1 hour')::text, true);
  made := (write_staff_act(k, 'post', in_thread, null, '{"body": "A turn."}') ->> 'id')::uuid;
  insert into pool_turns (day, staff, session, thread, post_act, quoting, at, chars)
  values ((now() at time zone 'utc')::date, k, sess, in_thread, made, made, now() - ago, n);
end $$;
create function pg_temp.pool(turns jsonb default '{"waitHours": 48, "perThread": 2, "perSession": 3}', chars integer default 1000) returns void language sql as $$
  insert into settings (key, value) values ('pool', jsonb_build_object('weekly', 20, 'holdback', 0.2, 'threadsWeekly', 1, 'cardRarityMost', 'common', 'priorityDays', 28, 'notesRead', 12, 'chatterThreadPosts', 8,
    'strengths', '{"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}'::jsonb,
    'sessions', '{"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}'::jsonb, 'turns', turns, 'charsPerDay', chars, 'readMost', 40000, 'chatterCron', '37 17 * * *'))
  on conflict (key) do update set value = excluded.value
$$;
-- The shared buffers one call of a statement touches, and its time.
create function pg_temp.cost(stmt text) returns bigint language plpgsql as $$
declare plan json;
begin
  execute 'explain (analyze, buffers, format json) ' || stmt into plan;
  return (plan -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (plan -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
end $$;
create temp table made (name text primary key, id uuid not null);

do $$
declare
  a uuid := tests.character(tests.account('su-ann'), 'Su Ann');
  t uuid := tests.thread('Su'); t1 uuid := tests.thread('Su one'); t2 uuid := tests.thread('Su two'); t3 uuid := tests.thread('Su three');
  one bigint; two bigint; other bigint; n bigint; q uuid; got jsonb;
begin
  insert into made values ('a', a), ('t', t), ('t1', t1);
  perform pg_temp.persona('su-one'); perform pg_temp.persona('su-two'); perform pg_temp.persona('su-bench');

  -- ---- no pool row ----
  begin
    delete from settings where key = 'pool';
    perform pg_temp.visit('su-one');
    perform tests.post(a, t, pg_temp.tag('su-one'));
    perform pg_temp.expect(summons_tick() is false, 'no pool row: the tick is not false');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  perform pg_temp.pool();

  -- ---- only visits open now, each bound apart ----
  begin
    perform tests.post(a, t, pg_temp.tag('su-one'));
    perform pg_temp.visit('su-one', interval '1 minute', interval '1 hour');
    perform pg_temp.expect(summons_tick() is false, 'a visit not yet begun is counted');
    -- Ended too long ago for a late minute to run it over (0820_overtime.sql): one just ended is extended by the tick and counted.
    perform pg_temp.visit('su-one', interval '-1 hour', interval '-2 minutes -1 second');
    perform pg_temp.expect(summons_tick() is false, 'a visit that has ended is counted');
    perform pg_temp.visit('su-one', interval '0', interval '1 hour');
    perform pg_temp.expect(summons_tick() is true, 'a visit beginning now is not counted');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- a posting office ----
  begin
    insert into staff_offices (staff, office, cause) values ('su-bench', 'benched', 'admin');
    perform pg_temp.visit('su-bench');
    perform tests.post(a, t, pg_temp.tag('su-bench'));
    perform pg_temp.expect(summons_tick() is false, 'a benched persona is online');
    insert into staff_offices (staff, office, cause) values ('su-bench', 'mod', 'admin');
    perform pg_temp.expect(summons_tick() is true, 'a mod is not online');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- the Boss ----
  begin
    update seasons set ends_at = now() where ends_at is null;
    insert into seasons (number, boss, starts_at) values ((select coalesce(max(number), 0) + 1 from seasons), 'su-one', now());
    perform pg_temp.visit('su-one');
    perform tests.post(a, t, pg_temp.tag('su-one'));
    perform pg_temp.expect((select o.office from staff_office_now o where o.staff = 'su-one') = 'boss', 'su-one is not the Boss');
    perform pg_temp.expect(summons_tick() is true, 'the Boss is not online');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- a visit to come gives no turn to one that has none left ----
  begin
    one := pg_temp.visit('su-one');
    perform tests.post(a, t, pg_temp.tag('su-one'));
    perform pg_temp.turn('su-one', one, t1); perform pg_temp.turn('su-one', one, t2); perform pg_temp.turn('su-one', one, t3);
    perform pg_temp.visit('su-one', interval '1 hour', interval '2 hours');
    perform pg_temp.expect(summons_tick() is false, 'a visit to come has a turn now');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- one persona's answer leaves the post waiting on the other, in each of the three reads ----
  begin
    q := tests.post(a, t, pg_temp.tag('su-one') || ' and ' || pg_temp.tag('su-two'));
    one := pg_temp.visit('su-one');
    perform pg_temp.turn('su-one', one, t);
    insert into pool_answered (reply, turn) select q, x.id from pool_turns x where x.session = one;
    perform pg_temp.expect(array(select w.staff from pool_waiting_rows(array['su-one', 'su-two'], now() - interval '48 hours') w where w.act = q) = array['su-two'], 'every thread: an answer hid the tag from the other persona, or did not hide it from its own');
    perform pg_temp.expect(array(select w.staff from pool_waiting_in_thread(t, array['su-one', 'su-two'], now() - interval '48 hours') w where w.act = q) = array['su-two'], 'a thread: an answer hid the tag from the other persona, or did not hide it from its own');
    perform pg_temp.expect(array(select w.staff from pool_waiting_in_board((select th.board from threads th where th.id = t), array['su-one', 'su-two'], now() - interval '48 hours') w where w.act = q) = array['su-two'], 'a board: an answer hid the tag from the other persona, or did not hide it from its own');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- two open visits: some visit has both a turn left and room in the thread ----
  begin
    one := pg_temp.visit('su-one', interval '-2 hours'); two := pg_temp.visit('su-one', interval '-30 minutes');
    perform tests.post(a, t, pg_temp.tag('su-one'));
    perform pg_temp.turn('su-one', one, t1); perform pg_temp.turn('su-one', one, t2); perform pg_temp.turn('su-one', one, t3);
    perform pg_temp.expect(summons_tick() is true, 'the second visit has a turn left');
    perform pg_temp.turn('su-one', two, t); perform pg_temp.turn('su-one', two, t);
    perform pg_temp.expect(summons_tick() is false, 'one visit''s turns are all taken and the other''s thread is full: room is judged in each visit apart');
    perform pg_temp.visit('su-one', interval '-10 minutes');
    perform pg_temp.expect(summons_tick() is true, 'a third visit has room in the thread');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- the thread cap, per thread and per visit ----
  begin
    one := pg_temp.visit('su-one');
    perform tests.post(a, t, pg_temp.tag('su-one'));
    perform pg_temp.turn('su-one', one, t1); perform pg_temp.turn('su-one', one, t1);
    perform pg_temp.expect(summons_tick() is true, 'another thread''s turns filled this one');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- a persona's room is its own ----
  begin
    one := pg_temp.visit('su-one'); two := pg_temp.visit('su-two');
    perform tests.post(a, t, pg_temp.tag('su-one'));
    perform pg_temp.turn('su-one', one, t); perform pg_temp.turn('su-one', one, t);
    perform pg_temp.expect(summons_tick() is false, 'another persona''s visit gave this one room');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- the wait, from the setting ----
  begin
    perform pg_temp.visit('su-one');
    perform tests.post(a, t, pg_temp.tag('su-one'), now() - interval '2 hours');
    perform pg_temp.pool('{"waitHours": 1, "perThread": 2, "perSession": 3}');
    perform pg_temp.expect(summons_tick() is false, 'a summons older than waitHours counts');
    perform pg_temp.pool('{"waitHours": 3, "perThread": 2, "perSession": 3}');
    perform pg_temp.expect(summons_tick() is true, 'a summons within waitHours does not count');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- the day's characters: the edge, turns and paid attempts, and the 24 hours ----
  begin
    one := pg_temp.visit('su-one'); two := pg_temp.visit('su-two');
    perform tests.post(a, t, pg_temp.tag('su-one'));
    perform pg_temp.turn('su-two', two, t1, 999, interval '1 hour');
    perform pg_temp.expect(summons_tick() is true, 'one under the day''s characters');
    perform pg_temp.turn('su-two', two, t2, 1000, interval '24 hours 1 second');
    perform pg_temp.expect(summons_tick() is true, 'a turn older than a day is counted');
    insert into pool_attempts (day, staff, session, thread, outcome, paid, at, chars) values ((now() at time zone 'utc')::date, 'su-two', two, t1, 'refused', true, now() - interval '23 hours', 1);
    perform pg_temp.expect(summons_tick() is false, 'the day''s characters are spent exactly');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- turn_chars_since: exactly `since` counts, from each table ----
  begin
    one := pg_temp.visit('su-one');
    n := turn_chars_since(now() - interval '1 hour');
    perform pg_temp.turn('su-one', one, t1, 7, interval '1 hour');
    perform pg_temp.turn('su-one', one, t2, 100, interval '1 hour 1 second');
    insert into pool_attempts (day, staff, session, thread, outcome, paid, at, chars) values
      ((now() at time zone 'utc')::date, 'su-one', one, t1, 'refused', true, now() - interval '1 hour', 20),
      ((now() at time zone 'utc')::date, 'su-one', one, t1, 'refused', true, now() - interval '1 hour 1 second', 400),
      ((now() at time zone 'utc')::date, 'su-one', one, t1, 'failed', false, now(), 8000);
    perform pg_temp.expect(turn_chars_since(now() - interval '1 hour') - n = 27, 'turn_chars_since: ' || (turn_chars_since(now() - interval '1 hour') - n) || ', not 27');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- sessions_awake with two visits of one persona ----
  begin
    one := pg_temp.visit('su-one', interval '-2 hours'); two := pg_temp.visit('su-one', interval '-10 minutes', interval '3 hours');
    perform pg_temp.turn('su-one', one, t1);
    got := sessions_awake(now());
    perform pg_temp.expect((select count(*) from jsonb_array_elements(got) s where s ->> 'staff' = 'su-one') = 2, 'two visits are not both listed: ' || got::text);
    perform pg_temp.expect((got -> 0 ->> 'session')::bigint = one and (got -> 0 ->> 'startsAt')::timestamptz = now() - interval '2 hours' and (got -> 0 ->> 'endsAt')::timestamptz = now() + interval '1 hour'
      and (got -> 0 ->> 'spent')::int = 1 and got -> 0 -> 'spentByThread' = jsonb_build_object(t1, 1) and (got -> 1 ->> 'startsAt')::timestamptz = now() - interval '10 minutes'
      and (got -> 1 ->> 'endsAt')::timestamptz = now() + interval '3 hours', 'sessions_awake: ' || got::text);
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- failedAt: the persona's latest attempt in that thread, when it failed ----
  begin
    one := pg_temp.visit('su-one'); two := pg_temp.visit('su-two');
    perform tests.post(a, t, pg_temp.tag('su-one') || pg_temp.tag('su-two'));
    perform tests.post(a, t1, pg_temp.tag('su-one'));
    insert into pool_attempts (day, staff, session, thread, outcome, paid, at, chars) values
      ((now() at time zone 'utc')::date, 'su-one', one, t, 'failed', false, now() - interval '5 minutes', 0),
      ((now() at time zone 'utc')::date, 'su-one', one, t1, 'refused', true, now() - interval '2 minutes', 0),
      ((now() at time zone 'utc')::date, 'su-two', two, t, 'rejected', true, now() - interval '1 minute', 0);
    got := (select jsonb_object_agg((g ->> 'staff') || ':' || (g ->> 'thread'), g -> 'failedAt') from jsonb_array_elements(pool_waiting(array['su-one', 'su-two'], now() - interval '2 days')) g);
    perform pg_temp.expect((got ->> ('su-one:' || t))::timestamptz = now() - interval '5 minutes', 'failedAt: the thread''s own failure, not another persona''s later attempt there: ' || got::text);
    perform pg_temp.expect(got -> ('su-two:' || t) = 'null'::jsonb, 'failedAt: another persona''s failure in the thread: ' || got::text);
    perform pg_temp.expect(got -> ('su-one:' || t1) = 'null'::jsonb, 'failedAt: another thread''s failure, or a latest attempt of another kind: ' || got::text);
    insert into pool_attempts (day, staff, session, thread, outcome, paid, at, chars) values ((now() at time zone 'utc')::date, 'su-one', one, t, 'rejected', true, now() - interval '4 minutes', 0);
    got := pool_waiting(array['su-one'], now() - interval '2 days');
    perform pg_temp.expect((select bool_and(g -> 'failedAt' = 'null'::jsonb) from jsonb_array_elements(got) g), 'failedAt stays after a later attempt of another kind: ' || got::text);
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
end $$;

-- ---- Grants ----
do $$
declare f text; role_name text;
begin
  foreach f in array array['summons_tick()', 'schedule_summons()', 'turn_chars_since(timestamptz)', 'sessions_awake(timestamptz)', 'pool_waiting(text[], timestamptz)'] loop
    foreach role_name in array array['anon', 'authenticated'] loop
      perform pg_temp.expect(not has_function_privilege(role_name, f, 'execute'), role_name || ' may call ' || f);
    end loop;
  end loop;
  perform pg_temp.expect(not has_function_privilege('service_role', 'summons_tick()', 'execute'), 'service_role may call summons_tick');
  foreach f in array array['turn_chars_since(timestamptz)', 'schedule_summons()', 'sessions_awake(timestamptz)', 'pool_waiting(text[], timestamptz)'] loop
    perform pg_temp.expect(has_function_privilege('service_role', f, 'execute'), 'service_role may not call ' || f);
  end loop;
end $$;

-- ---- The job's own command: a quiet minute records its run and sends nothing; a summons sends one request and records nothing ----
create function pg_temp.run() returns text language plpgsql as $$
declare
  command text := (select j.command from cron.job j where j.jobname = 'kayfabb-summons');
  rows integer; asked integer; beat boolean;
begin
  delete from net.http_request_queue where true;
  insert into job_runs (job, last_ok_at) values ('kayfabb-summons', '2020-01-01') on conflict on constraint job_runs_pkey do update set last_ok_at = '2020-01-01';
  execute command;
  get diagnostics rows = row_count;
  select count(*) into asked from net.http_request_queue q
    where q.url = 'https://fn.test/functions/v1/summons' and q.headers = '{"Content-Type": "application/json", "apikey": "jobs-key"}'
      and q.body = jsonb_build_object('slot', date_trunc('minute', now())) and q.timeout_milliseconds = 150000;
  beat := (select r.last_ok_at > '2020-01-01' from job_runs r where r.job = 'kayfabb-summons');
  return case when asked = 1 and not beat and rows = 1 then 'sent' when asked = 0 and beat and rows = 0 then 'idle'
    else format('%s requests, heartbeat %s, a last statement of %s rows', asked, beat, rows) end;
end $$;

do $$
declare
  a uuid := (select id from made where name = 'a'); t uuid := (select id from made where name = 't'); got text; n int;
begin
  -- Undone at its end: the summons left here would answer the scale case below.
  begin
  perform schedule_summons(); perform schedule_summons();
  perform pg_temp.expect((select count(*) from cron.job where jobname = 'kayfabb-summons' and schedule = '* * * * *') = 1, 'schedule_summons does not leave one job each minute');
  delete from vault.decrypted_secrets where true;
  insert into vault.decrypted_secrets (name, decrypted_secret) values ('kayfabb_functions_url', 'https://fn.test'), ('kayfabb_jobs_key', 'jobs-key');
  perform pg_temp.visit('su-one');
  got := pg_temp.run();
  perform pg_temp.expect(got = 'idle', 'nothing waiting: ' || got::text);
  perform tests.post(a, t, pg_temp.tag('su-one'));
  got := pg_temp.run();
  perform pg_temp.expect(got = 'sent', 'a summons waiting: ' || got::text);
  delete from vault.decrypted_secrets where name = 'kayfabb_jobs_key';
  got := pg_temp.run();
  perform pg_temp.expect(got = '0 requests, heartbeat f, a last statement of 0 rows', 'a summons waiting and a secret missing: ' || got::text);
  -- jobGraceMinutes may name the job.
  insert into settings (key, value) values ('jobGraceMinutes', '{"kayfabb-summons": 10}') on conflict (key) do update set value = excluded.value;
  raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
end $$;

-- ---- At a busy instance's scale: a tick costs what it reads before the first summons, not the persona's whole history ----
do $$
declare
  a uuid := (select id from made where name = 'a'); t uuid; bot uuid; n bigint; sess bigint;
begin
  bot := pg_temp.persona('su-busy');
  t := tests.thread('Su busy');
  sess := pg_temp.visit('su-busy');
  perform pg_temp.pool('{"waitHours": 48, "perThread": 6, "perSession": 10}', 4000000);
  insert into acts (character, kind, thread, payload, created_at)
  select a, 'post', t, jsonb_build_object('body', format('@[Su Busy](%s) %s', bot, g)), now() - g * interval '1 second' from generate_series(1, 5000) g;
  -- Turns and attempts of a long history, so the day's sum must probe an index by `at`.
  insert into pool_attempts (day, staff, session, thread, outcome, paid, at, chars)
  select (now() at time zone 'utc')::date - 30, 'su-busy', sess, t, 'refused', true, now() - interval '30 days' - g * interval '1 minute', 1 from generate_series(1, 20000) g;
  analyze acts; analyze persona_tags; analyze characters; analyze pool_attempts; analyze pool_turns; analyze post_quotes; analyze threads; analyze staff_sessions;
  -- Once before it is counted: a session's first call also reads the catalogs to plan the waiting read.
  perform pg_temp.expect(summons_tick() is true, 'false with 5,000 tags waiting');
  n := pg_temp.cost('select summons_tick()');
  perform pg_temp.expect(n < 3000, 'a tick with 5,000 tags waiting touched ' || n || ' buffers');
  n := pg_temp.cost('select turn_chars_since(now() - interval ''24 hours'')');
  perform pg_temp.expect(n < 40, 'turn_chars_since over 20,000 old attempts touched ' || n || ' buffers');
  n := pg_temp.cost('select failed.at from (select p.at from pool_attempts p where p.staff = ''su-busy'' and p.thread = ''' || t || ''' order by p.at desc, p.id desc limit 1) failed');
  perform pg_temp.expect(n < 10, 'the latest attempt of a thread touched ' || n || ' buffers');

  -- All of them answered: the tag's own act settles it, so no tag's Act is looked up.
  perform pg_temp.turn('su-busy', sess, t);
  insert into pool_answered (reply, turn) select g.act, (select max(id) from pool_turns) from persona_tags g where g.tagged = bot;
  analyze pool_answered;
  n := (select idx_scan from pg_stat_xact_user_tables where relid = 'public.acts'::regclass);
  perform pg_temp.expect(summons_tick() is false, 'true with every tag answered');
  n := (select idx_scan from pg_stat_xact_user_tables where relid = 'public.acts'::regclass) - n;
  perform pg_temp.expect(n < 100, 'a tick over 5,000 answered tags looked up acts ' || n || ' times');
end $$;
