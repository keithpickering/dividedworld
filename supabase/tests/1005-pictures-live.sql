-- What the acceptance test of Task 5's migration leaves out (1005_pictures_live.sql): the day stopped by an unpriced call, the day's limits on the UTC day, the job's question, every kind of Act the
-- trigger asks for, and who may call the new functions.
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

-- Runs the job's command as pg_cron holds it, and says what it did (0670-idle-jobs.sql).
create function pg_temp.run() returns text language plpgsql as $$
declare
  command text := (select j.command from cron.job j where j.jobname = 'kayfabb-pictures');
  rows integer; asked integer; beat boolean;
begin
  delete from net.http_request_queue where true;
  insert into job_runs (job, last_ok_at) values ('kayfabb-pictures', '2020-01-01') on conflict on constraint job_runs_pkey do update set last_ok_at = '2020-01-01';
  execute command;
  get diagnostics rows = row_count;
  select count(*) into asked from net.http_request_queue q
    where q.url = 'https://fn.test/functions/v1/pictures' and q.headers = '{"Content-Type": "application/json", "apikey": "jobs-key"}' and q.body::text = '{}';
  beat := (select r.last_ok_at > '2020-01-01' from job_runs r where r.job = 'kayfabb-pictures');
  return case when asked = 1 and not beat and rows = 1 then 'sent' when asked = 0 and beat and rows = 0 then 'idle'
    else format('%s requests, heartbeat %s, a last statement of %s rows', asked, beat, rows) end;
end $$;

-- A ledger row of the picture job's (or another duty's) at a time.
create function pg_temp.spent(at timestamptz, cost bigint, predicate text default null, duty text default 'picture') returns void language sql as $$
  insert into model_calls (at, duty, provider, model, cost_microdollars, outcome, predicate)
  values (at, duty, 'anthropic', 'a-model', cost, case when predicate is null then 'ok' else 'failed' end, predicate)
$$;

-- Plants a state, reads what the job and a claim do in it, and undoes all of it. A claim is asked after the job, since it takes the picture.
create function pg_temp.state(what text, want_job text, want_claim boolean, plant text) returns void language plpgsql as $$
declare did text; claimed boolean;
begin
  begin
    execute plant;
    did := pg_temp.run();
    claimed := picture_claim() is not null;
    raise exception 'undone' using errcode = 'KB001';
  exception when sqlstate 'KB001' then null;
  end;
  perform pg_temp.expect(did = want_job, format('%s: the job wanted %s, got %s', what, want_job, did));
  perform pg_temp.expect(claimed = want_claim, format('%s: a claim wanted %s, got %s', what, want_claim, claimed));
end $$;

do $$
declare
  midnight constant timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  -- Each side of UTC midnight. A day taken in a zone ahead or behind starts at another moment, which counts the one or misses the other at every hour.
  after_it constant text := quote_literal(midnight + interval '1 microsecond') || '::timestamptz';
  before_it constant text := quote_literal(midnight - interval '1 microsecond') || '::timestamptz';
  due constant text := 'insert into pictures (address, asked_at, due_at) values (''https://due.example/a.png'', now(), now() - interval ''1 second'');';
  ch uuid := tests.character(tests.account('pl2-ch'), 'Pl2 Mask');
  tried text;
begin
  delete from vault.decrypted_secrets where true;
  insert into vault.decrypted_secrets (name, decrypted_secret) values ('kayfabb_functions_url', 'https://fn.test'), ('kayfabb_jobs_key', 'jobs-key');
  insert into settings (key, value) values ('pictures', '{"dollarsPerDay": 1, "perCharacterPerDay": 1}') on conflict (key) do update set value = excluded.value;
  delete from picture_asks where true;

  -- The job, and the claim beside it.
  perform pg_temp.state('nothing waits', 'idle', false, 'select 1');
  perform pg_temp.state('an ask alone', 'sent', false, 'insert into picture_asks (post) values (gen_random_uuid())');
  perform pg_temp.state('a picture due', 'sent', true, due);
  -- The run does nothing while The System is switched off, so what waits does not have it called.
  perform pg_temp.state('an ask while The System is off', 'idle', false, 'insert into picture_asks (post) values (gen_random_uuid()); insert into settings (key, value) values (''systemEnabled'', ''false'') on conflict (key) do update set value = excluded.value');
  perform pg_temp.state('an ask while The System is on', 'sent', false, 'insert into picture_asks (post) values (gen_random_uuid()); insert into settings (key, value) values (''systemEnabled'', ''true'') on conflict (key) do update set value = excluded.value');
  perform pg_temp.state('a picture not due yet', 'idle', false, due || 'update pictures set due_at = now() + interval ''1 hour'' where true');
  perform pg_temp.state('a picture with no try left', 'idle', false, due || 'update pictures set tries = 3 where true');
  perform pg_temp.state('a claim that stands', 'idle', false, due || 'update pictures set claimed_until = clock_timestamp() + interval ''5 minutes'' where true');
  perform pg_temp.state('a claim that lapsed', 'sent', true, due || 'update pictures set claimed_until = clock_timestamp() - interval ''1 second'' where true');
  perform pg_temp.state('no setting for pictures', 'idle', false, due || 'delete from settings where key = ''pictures''');
  perform pg_temp.state('a day''s limit of nothing', 'idle', false, due || 'update settings set value = ''{"dollarsPerDay": 0, "perCharacterPerDay": 1}'' where key = ''pictures''');

  -- The day's dollars.
  perform pg_temp.state('the dollars spent just after UTC midnight', 'idle', false, due || format('select pg_temp.spent(%s, 1000000)', after_it));
  perform pg_temp.state('the dollars spent just before UTC midnight', 'sent', true, due || format('select pg_temp.spent(%s, 1000000)', before_it));
  perform pg_temp.state('one microdollar left', 'sent', true, due || format('select pg_temp.spent(%s, 999999)', after_it));

  -- An unpriced call stops the day: it is on the ledger at no cost, so the dollars would never stop the job.
  perform pg_temp.state('an unpriced call today', 'idle', false, due || format('select pg_temp.spent(%s, 0, ''unpriced'')', after_it));
  perform pg_temp.state('an unpriced call yesterday', 'sent', true, due || format('select pg_temp.spent(%s, 0, ''unpriced'')', before_it));
  perform pg_temp.state('an unpriced call of another duty', 'sent', true, due || format('select pg_temp.spent(%s, 0, ''unpriced'', ''staff'')', after_it));
  perform pg_temp.state('another failed call', 'sent', true, due || format('select pg_temp.spent(%s, 0, ''noAnswer'')', after_it));
  perform pg_temp.state('an unpriced call today, with an ask', 'sent', false, due || format('select pg_temp.spent(%s, 0, ''unpriced'');', after_it) || 'insert into picture_asks (post) values (gen_random_uuid())');

  -- A character's pictures a day. The job does not ask whose a picture is, so it calls where a claim then gives nothing.
  tried := format('insert into pictures (address, asked_by, asked_at, due_at) values (''https://due.example/b.png'', %L, now(), now() - interval ''1 second''); ', ch)
    || format('insert into pictures (address, asked_by, tried_at) values (''https://done.example/c.png'', %L, ', ch);
  perform pg_temp.state('a character''s try just after UTC midnight', 'sent', false, tried || after_it || ')');
  perform pg_temp.state('a character''s try just before UTC midnight', 'sent', true, tried || before_it || ')');

  -- Whatever schedules the job again schedules the command that asks.
  delete from cron.job where jobname = 'kayfabb-pictures';
  perform schedule_pictures();
  perform pg_temp.state('scheduled again, nothing waits', 'idle', false, 'select 1');
  perform pg_temp.state('scheduled again, a picture due', 'sent', true, due);
end $$;

-- The trigger: a post, a spin, an update and an edit, the tag in any case, with the player's words or without.
do $$
declare
  ch uuid := tests.character(tests.account('pl2-writer'), 'Pl2 Writer');
  t uuid := tests.thread('Pl2 asks');
  plain uuid; worded uuid; spun uuid; news uuid; other uuid;
begin
  delete from picture_asks where true;
  plain := tests.post(ch, t, 'No picture here.', now() - interval '3 hours');
  worded := tests.post(ch, t, '[ImG=my son]https://x.example/son.png[/iMg]', now() - interval '2 hours');
  spun := tests.act(ch, 'spin', t, '{"body": "[img]https://x.example/spin.png[/img]"}', plain, now() - interval '1 hour');
  alter table acts disable trigger acts_update_guard;
  news := tests.act(ch, 'update', t, '{"title": "News", "body": "[IMG]https://x.example/news.png[/IMG]", "changes": []}');
  alter table acts enable trigger acts_update_guard;
  other := tests.act(ch, 'card', t, '{"card": "splat", "body": "[img]https://x.example/card.png[/img]"}', plain);
  perform pg_temp.expect((select array_agg(a.post order by a.n) from picture_asks a) = array[worded, spun, news], 'a post, a spin and an update with a picture ask, and nothing else');

  perform tests.act(ch, 'edit', t, '{"body": "Words."}', plain, now() - interval '30 minutes');
  perform pg_temp.expect((select count(*) from picture_asks) = 3, 'an edit without a picture asks nothing');
  perform tests.act(ch, 'edit', t, '{"body": "[IMG=x]https://x.example/edit.png[/IMG]"}', plain, now() - interval '20 minutes');
  perform pg_temp.expect((select a.post from picture_asks a order by a.n desc limit 1) = plain and (select count(*) from picture_asks) = 4, 'a later edit asks for the post it edits, never for an edit');

  -- What the migration reads again once writes wait: only what has been written since, a new edit of an old post included.
  delete from picture_asks where true;
  perform ask_pictures_since(now() - interval '25 minutes');
  perform pg_temp.expect((select array_agg(a.post order by a.n) from picture_asks a) = array[plain, news], 'since a time: the old post edited since, and the new update');
  perform ask_old_pictures();
  perform pg_temp.expect((select array_agg(a.post order by a.n) from picture_asks a) = array[plain, news, worded, spun], 'then the rest, each once');
end $$;

-- The queue: pictures are claimed newest post first, however many reads the asks take, and one in a new post and an old one keeps the new one's place and its author.
do $$
declare
  ch uuid := tests.character(tests.account('pl2-queue'), 'Pl2 Queue');
  late uuid := tests.character(tests.account('pl2-late'), 'Pl2 Late');
  t uuid := tests.thread('Pl2 queue');
  ask jsonb; got text[] := '{}'; one jsonb; posted timestamptz;
begin
  delete from picture_asks where true;
  delete from pictures where true;
  delete from model_calls where duty = 'picture';
  update settings set value = '{"dollarsPerDay": 1, "perCharacterPerDay": 40}' where key = 'pictures';
  for i in 1..4 loop
    perform tests.post(ch, t, format('[img]https://q.example/%s.png[/img]%s', i, case when i = 1 then '[img]https://q.example/both.png[/img]' end), now() - make_interval(days => 10 - i));
  end loop;
  posted := now() - interval '5 days';
  perform tests.post(late, t, '[img]https://q.example/both.png[/img]', posted);
  delete from picture_asks where true;
  perform ask_old_pictures();
  -- Two asks a run, and a post made after the first run.
  for run in 1..8 loop
    for ask in select * from jsonb_array_elements(pictures_asked(2)) loop
      perform pictures_read((ask ->> 'n')::bigint, (ask ->> 'post')::uuid, (ask ->> 'by')::uuid, array(select m[1] from regexp_matches(ask ->> 'body', '\[img\]([^[]+)\[/img\]', 'g') m));
    end loop;
    if run = 1 then perform tests.post(ch, t, '[img]https://q.example/5.png[/img]'); end if;
  end loop;
  perform pg_temp.expect((select (p.asked_by, p.asked_at) = (late, posted) from pictures p where p.address = 'https://q.example/both.png'), 'a picture also in an older post keeps the newest one''s author and place');
  loop
    one := picture_claim();
    exit when one is null;
    -- The posts above this block are asked for too.
    got := got || array_remove(array[substring(one ->> 'address' from 'q\.example/(\w+)\.png')], null);
  end loop;
  perform pg_temp.expect(got = array['5', 'both', '4', '3', '2', '1'], format('claimed newest first across runs, got %s', got));
end $$;

do $$
declare role_name text; fn text;
begin
  foreach fn in array array['acts_ask_picture()', 'picture_day_stopped()', 'pictures_waiting()', 'ask_pictures_since(timestamptz)', 'ask_old_pictures()', 'schedule_pictures()', 'picture_claim()'] loop
    foreach role_name in array array['anon', 'authenticated', 'service_role'] loop
      if role_name = 'service_role' and fn in ('schedule_pictures()', 'picture_claim()') then continue; end if;
      perform pg_temp.expect(not has_function_privilege(role_name, fn, 'execute'), format('%s may call %s', role_name, fn));
    end loop;
  end loop;
end $$;
