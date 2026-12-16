-- The outbox's kick, the claim's age and the minute job (docs/plans/2026-12-13-outbox-kick-plan.md, Task 1; boundary
-- supabase/migrations/0489_outbox_kick.sql). Under the harness: net.http_post inserts into net.http_request_queue,
-- vault.decrypted_secrets is a plain table, cron.schedule writes cron.job. "The secrets" are kayfabb_functions_url =
-- 'https://fn.test' and kayfabb_jobs_key = 'jobs-key'. A new transaction is stood for by resetting kayfabb.outbox_kicked,
-- since a file runs as one transaction.

create function pg_temp.secrets(on_ boolean default true) returns void language plpgsql as $$
begin
  delete from vault.decrypted_secrets where true;
  if on_ then
    insert into vault.decrypted_secrets (name, decrypted_secret) values ('kayfabb_functions_url', 'https://fn.test'), ('kayfabb_jobs_key', 'jobs-key');
  end if;
end $$;

-- A clean start for each case: no waiting rows, no requests, no kick made in "this transaction".
create function pg_temp.fresh() returns void language plpgsql as $$
begin
  delete from broadcasts_due where true;
  delete from net.http_request_queue where true;
  perform set_config('kayfabb.outbox_kicked', '', true);
end $$;

create function pg_temp.requests() returns bigint language sql as $$ select count(*) from net.http_request_queue $$;

create function pg_temp.job_command() returns text language plpgsql as $$
declare c text;
begin
  select j.command into c from cron.job j where j.jobname = 'kayfabb-outbox';
  if c is null then raise exception 'there is no job kayfabb-outbox in cron.job'; end if;
  return c;
end $$;

create function pg_temp.run_job() returns void language plpgsql as $$
begin
  execute pg_temp.job_command();
end $$;

-- job_runs as a snapshot: the row for kayfabb-outbox, or nothing.
create function pg_temp.heartbeat() returns text language sql as $$
  select coalesce((select r.last_ok_at::text from job_runs r where r.job = 'kayfabb-outbox'), 'no row')
$$;
create function pg_temp.stale_heartbeat() returns void language sql as $$
  insert into job_runs (job, last_ok_at) values ('kayfabb-outbox', '2020-01-01T00:00:00Z')
  on conflict (job) do update set last_ok_at = '2020-01-01T00:00:00Z'
$$;

-- ---- Many broadcasts in one transaction make one kick ----
do $$
declare
  waiting bigint; r record;
begin
  perform pg_temp.fresh();
  perform pg_temp.secrets();
  perform broadcast_later('reach', 'effect', '{"n": 1}');
  perform broadcast_later('reach', 'effect', '{"n": 2}');
  perform broadcast_later('reach', 'effect', '{"n": 3}');
  select count(*) into waiting from broadcasts_due;
  if waiting <> 3 then raise exception 'three broadcasts should be three rows, found %', waiting; end if;
  if pg_temp.requests() <> 1 then raise exception 'three broadcasts in one transaction should make exactly one kick, made %', pg_temp.requests(); end if;
  select * into r from net.http_request_queue limit 1;
  if r.url is distinct from 'https://fn.test/functions/v1/outbox' then raise exception 'the kick goes to the outbox function, not %', r.url; end if;
  if r.headers ->> 'apikey' is distinct from 'jobs-key' then raise exception 'the kick carries the jobs key in apikey, headers: %', r.headers; end if;
  if r.headers ->> 'Content-Type' is distinct from 'application/json' then raise exception 'the kick is JSON, headers: %', r.headers; end if;
  if r.body is distinct from '{}'::jsonb then raise exception 'the kick has an empty body, found %', r.body; end if;
end $$;

-- ---- The next transaction kicks again ----
do $$
begin
  perform pg_temp.fresh();
  perform pg_temp.secrets();
  perform broadcast_later('reach', 'effect', '{"n": 1}');
  if pg_temp.requests() <> 1 then raise exception 'the first transaction makes one kick, made %', pg_temp.requests(); end if;
  perform set_config('kayfabb.outbox_kicked', '', true);
  perform broadcast_later('reach', 'effect', '{"n": 2}');
  if pg_temp.requests() <> 2 then raise exception 'a new transaction makes one more kick (two in all), found %', pg_temp.requests(); end if;
end $$;

-- ---- Without a secret there is no kick, and no error ----
do $$
declare waiting bigint;
begin
  for i in 1..2 loop
    perform pg_temp.fresh();
    perform pg_temp.secrets();
    delete from vault.decrypted_secrets where name = case i when 1 then 'kayfabb_jobs_key' else 'kayfabb_functions_url' end;
    perform broadcast_later('reach', 'effect', '{"n": 1}');
    select count(*) into waiting from broadcasts_due;
    if waiting <> 1 then raise exception 'case %: the outbox row is written without the secret, found % rows', i, waiting; end if;
    if pg_temp.requests() <> 0 then raise exception 'case %: with a secret missing no request is made, made %', i, pg_temp.requests(); end if;
  end loop;
end $$;

-- ---- A kick that fails never fails the write ----
do $$
declare
  original text;
  waiting bigint;
begin
  perform pg_temp.fresh();
  perform pg_temp.secrets();
  -- A request is made here only to know the kick runs at all (a stub that never kicks would pass the rest of this block).
  perform broadcast_later('reach', 'effect', '{"n": 0}');
  if pg_temp.requests() <> 1 then raise exception 'the kick is made before it is made to fail, requests: %', pg_temp.requests(); end if;
  perform pg_temp.fresh();
  select pg_get_functiondef('net.http_post(text, jsonb, jsonb, jsonb, integer)'::regprocedure) into original;
  create or replace function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb, timeout_milliseconds integer default 2000) returns bigint language plpgsql as $f$
  begin raise exception 'pg_net is down'; end $f$;
  begin
    perform broadcast_later('reach', 'effect', '{"n": 1}');
  exception when others then
    execute original;
    raise exception 'a kick that fails must not fail the write: %', sqlerrm;
  end;
  execute original;
  select count(*) into waiting from broadcasts_due;
  if waiting <> 1 then raise exception 'the outbox row is written when the kick fails, found % rows', waiting; end if;
end $$;

-- ---- A write that reaches broadcast_later through write_alert kicks once, however many alerts it wrote ----
do $$
declare
  ann uuid := tests.account('ok-ann'); bob uuid := tests.account('ok-bob');
  a1 uuid := tests.character(ann, 'Ok Ann One'); b1 uuid := tests.character(bob, 'Ok Bob One');
  t uuid := tests.thread('Ok thread');
  p1 uuid; p2 uuid; p3 uuid; alerts_written bigint;
begin
  p1 := tests.post(b1, t, 'Bob posts.'); p2 := tests.post(b1, t, 'Bob posts again.'); p3 := tests.post(b1, t, 'And again.');
  perform pg_temp.fresh();
  perform pg_temp.secrets();
  perform write_alert(a1, 'quote', null, p1, bob);
  perform write_alert(a1, 'quote', null, p2, bob);
  perform write_alert(a1, 'quote', null, p3, bob);
  select count(*) into alerts_written from broadcasts_due where event = 'alert';
  if alerts_written <> 3 then raise exception 'three alerts queue three broadcasts, found %', alerts_written; end if;
  if pg_temp.requests() <> 1 then raise exception 'three alerts in one write make exactly one kick, made %', pg_temp.requests(); end if;
end $$;

-- ---- A claim says how long its rows waited ----
do $$
declare
  claimed jsonb; five jsonb; future jsonb; e jsonb; ms numeric;
begin
  perform pg_temp.fresh();
  perform pg_temp.secrets(false);
  insert into broadcasts_due (topic, event, payload, made_at) values ('reach', 'effect', '{"n": 5}', now() - interval '5 minutes');
  insert into broadcasts_due (topic, event, payload, made_at) values ('reach', 'effect', '{"n": 6}', now() + interval '2 minutes');
  claimed := due_broadcasts(10);
  if jsonb_array_length(claimed) <> 2 then raise exception 'both live rows are claimed, got %', claimed; end if;
  select x into five from jsonb_array_elements(claimed) x where x -> 'payload' ->> 'n' = '5';
  select x into future from jsonb_array_elements(claimed) x where x -> 'payload' ->> 'n' = '6';
  if five is null or jsonb_typeof(five -> 'queued_ms') is distinct from 'number' then raise exception 'a claimed row has queued_ms as a number: %', five; end if;
  ms := (five ->> 'queued_ms')::numeric;
  if ms < 300000 or ms >= 360000 then raise exception 'a row made 5 minutes ago waited about 300000 ms, not %', ms; end if;
  for e in select x from jsonb_array_elements(claimed) x loop
    if jsonb_typeof(e -> 'queued_ms') is distinct from 'number' or (e ->> 'queued_ms')::numeric < 0 then raise exception 'every element has queued_ms of at least 0: %', e; end if;
  end loop;
  if (future ->> 'queued_ms')::numeric < 0 then raise exception 'a row made in the future waited 0, not %', future ->> 'queued_ms'; end if;
end $$;

-- ---- The minute job ----
do $$
declare j record;
begin
  select * into j from cron.job where jobname = 'kayfabb-outbox';
  if j.jobid is null then raise exception 'the migration schedules a job kayfabb-outbox'; end if;
  if j.schedule is distinct from '* * * * *' then raise exception 'kayfabb-outbox runs every minute, not %', j.schedule; end if;
end $$;

-- A live, unclaimed row and the secrets: the job kicks, and writes no heartbeat of its own.
do $$
declare was text;
begin
  perform pg_temp.fresh();
  perform pg_temp.secrets();
  perform pg_temp.stale_heartbeat();
  was := pg_temp.heartbeat();
  insert into broadcasts_due (topic, event, payload) values ('reach', 'effect', '{"n": 1}');
  perform set_config('kayfabb.outbox_kicked', '', true);
  delete from net.http_request_queue where true;
  perform pg_temp.run_job();
  if pg_temp.requests() <> 1 then raise exception 'with a waiting row the job makes one request, made %', pg_temp.requests(); end if;
  if (select url from net.http_request_queue limit 1) is distinct from 'https://fn.test/functions/v1/outbox' then raise exception 'the job posts to /functions/v1/outbox, not %', (select url from net.http_request_queue limit 1); end if;
  if pg_temp.heartbeat() is distinct from was then raise exception 'a job that only kicks writes no heartbeat (the function does, when it runs); was %, now %', was, pg_temp.heartbeat(); end if;
end $$;

-- Nothing to send: no request, and the job records itself, whatever the reason there is nothing.
do $$
declare
  why text;
begin
  foreach why in array array['no row', 'claimed into the future', 'dead'] loop
    perform pg_temp.fresh();
    perform pg_temp.secrets();
    if why = 'claimed into the future' then
      insert into broadcasts_due (topic, event, payload, claimed_until) values ('reach', 'effect', '{"n": 1}', clock_timestamp() + interval '1 hour');
    elsif why = 'dead' then
      insert into broadcasts_due (topic, event, payload, dead_at, dead_why) values ('reach', 'effect', '{"n": 1}', now(), 'refused');
    end if;
    perform pg_temp.stale_heartbeat();
    perform pg_temp.run_job();
    if pg_temp.requests() <> 0 then raise exception '%: with nothing to send the job makes no request, made %', why, pg_temp.requests(); end if;
    if pg_temp.heartbeat() = 'no row' or pg_temp.heartbeat()::timestamptz < '2020-01-02' then
      raise exception '%: with nothing to send the job records itself, last_ok_at is %', why, pg_temp.heartbeat();
    end if;
  end loop;
end $$;

-- No secrets and a waiting row: no request, no record (the job is not running well, and says so by saying nothing).
do $$
declare was text;
begin
  perform pg_temp.fresh();
  perform pg_temp.secrets(false);
  insert into broadcasts_due (topic, event, payload) values ('reach', 'effect', '{"n": 1}');
  perform pg_temp.stale_heartbeat();
  was := pg_temp.heartbeat();
  perform pg_temp.run_job();
  if pg_temp.requests() <> 0 then raise exception 'without the secrets the job makes no request, made %', pg_temp.requests(); end if;
  if pg_temp.heartbeat() is distinct from was then raise exception 'without the secrets the job records nothing; was %, now %', was, pg_temp.heartbeat(); end if;
end $$;

-- ---- Grants ----
do $$
declare who text; f record; n integer := 0;
begin
  for f in select p.oid, p.oid::regprocedure as sig from pg_proc p where p.proname = 'kick_outbox' and p.pronamespace = 'public'::regnamespace loop
    n := n + 1;
    foreach who in array array['anon', 'authenticated', 'service_role'] loop
      if has_function_privilege(who, f.oid, 'execute') then raise exception '% may execute %', who, f.sig; end if;
    end loop;
    if exists (select 1 from aclexplode(coalesce((select proacl from pg_proc where oid = f.oid), acldefault('f', (select proowner from pg_proc where oid = f.oid)))) a where a.grantee = 0) then
      raise exception '% is executable by PUBLIC', f.sig;
    end if;
  end loop;
  if n = 0 then raise exception 'there is no function kick_outbox'; end if;
  -- broadcast_later's grants are unchanged: the API roles cannot call it (0007).
  foreach who in array array['anon', 'authenticated'] loop
    if has_function_privilege(who, 'broadcast_later(text, text, jsonb)', 'execute') then raise exception '% may execute broadcast_later', who; end if;
  end loop;
end $$;
