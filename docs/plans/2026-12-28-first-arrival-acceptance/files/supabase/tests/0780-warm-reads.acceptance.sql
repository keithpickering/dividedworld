-- Acceptance tests for docs/plans/2026-12-28-first-arrival-plan.md, Task 3: the job `kayfabb-warm-reads`, `warm_reads()`,
-- `send_warm_pings()` and the job's grace. Written from the Spec before the code. Under the harness: cron.schedule writes
-- cron.job, net.http_post inserts into net.http_request_queue, vault.decrypted_secrets is a plain table.
--
-- Not decided by the Spec, so not asserted: what keep_warm() does (the build's own tests call it, outside a transaction); which
-- admin warm_reads() reads as, and the request's claims after it; send_warm_pings with a number below 0; a request's method
-- and timeout.

select tests.unbecome();

create function pg_temp.heartbeat() returns timestamptz language sql security definer as $$
  select r.last_ok_at from job_runs r where r.job = 'kayfabb-warm-reads'
$$;
create function pg_temp.stale_heartbeat() returns void language sql as $$
  insert into job_runs (job, last_ok_at) values ('kayfabb-warm-reads', '2020-01-01T00:00:00Z')
  on conflict (job) do update set last_ok_at = '2020-01-01T00:00:00Z'
$$;

-- ---- The job is scheduled ----
do $$
declare j record;
begin
  select * into j from cron.job where jobname = 'kayfabb-warm-reads';
  if j.jobid is null then raise exception 'there is no job kayfabb-warm-reads in cron.job'; end if;
  if j.schedule is distinct from '* * * * *' then raise exception 'kayfabb-warm-reads runs every minute, not %', j.schedule; end if;
  if j.command is distinct from 'call public.keep_warm()' then raise exception 'the job''s command: %', j.command; end if;
end $$;

-- ---- warm_reads: what it returns and who may call it ----
do $$
begin
  if (select p.prorettype from pg_proc p where p.oid = 'public.warm_reads()'::regprocedure) is distinct from 'void'::regtype then raise exception 'warm_reads() returns void'; end if;
  if not has_function_privilege('service_role', 'public.warm_reads()', 'execute') then raise exception 'service_role may not execute warm_reads()'; end if;
  if has_function_privilege('anon', 'public.warm_reads()', 'execute') then raise exception 'anon may execute warm_reads()'; end if;
  if has_function_privilege('authenticated', 'public.warm_reads()', 'execute') then raise exception 'authenticated may execute warm_reads()'; end if;
end $$;

-- How often a function of public has been called in this transaction, over its every signature (the suite counts with track_functions).
create function pg_temp.calls(f text) returns bigint language sql as $$
  select coalesce(sum(pg_stat_get_xact_function_calls(p.oid)), 0)::bigint from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f
$$;

-- ---- With an admin and no post anywhere it records ----
-- Before the file makes its first post: an Act is never deleted, and the fixtures plant none.
do $$
declare boss uuid := tests.account('wr-early');
begin
  if exists (select 1 from acts where kind = 'post') then raise exception 'the fixture: there is a post already'; end if;
  insert into admins (account) values (boss);
  perform tests.character(boss, 'Wr Early', 'alpha', '2025-01-01Z');
  perform pg_temp.stale_heartbeat();
  perform tests.become_service();
  perform public.warm_reads();
  perform tests.unbecome();
  if pg_temp.heartbeat() is distinct from now() then raise exception 'with an admin and no post warm_reads() records the run: last_ok_at is %', pg_temp.heartbeat(); end if;
  -- so that the admin of the next case is the only one
  delete from admins where account = boss;
end $$;

-- ---- A ping, with an admin and a post: it runs the reads, records the run, gives the role back and writes nothing of the admin's ----
create function pg_temp.rows_now() returns jsonb language sql as $$
  select jsonb_build_object(
    'presence', (select jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text) from presence x),
    'reading', (select jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text) from reading x),
    'thread_reads', (select jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text) from thread_reads x),
    'acts', (select jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text) from acts x),
    'account_preferences', (select jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text) from account_preferences x))
$$;

do $$
declare
  boss uuid := tests.account('wr-admin'); bob uuid := tests.account('wr-bob');
  mine uuid; theirs uuid; t uuid; before_rows jsonb; after_rows jsonb; who text; k text;
  reads text[] := array['whoami', 'conduct_accepted', 'my_bar', 'boot', 'index_page', 'board_page', 'thread_page'];
  called bigint[];
begin
  insert into admins (account) values (boss);
  mine := tests.character(boss, 'Wr Admin', 'alpha', '2025-01-01Z');
  theirs := tests.character(bob, 'Wr Bob', 'alpha', '2025-01-01Z');
  t := tests.thread('Wr thread');
  perform tests.post(theirs, t, 'Hello.', '2026-03-01 00:01Z');
  -- rows of the admin's own, so that a change to one would show
  insert into presence (character, place_kind, place_since, online_since, seen_at) values (mine, 'index', '2026-03-01Z', '2026-03-01Z', '2026-03-01Z');
  insert into reading (account, thread, furthest_seq, first_character, first_read_at, read_at) values (boss, t, 0, mine, '2026-03-01Z', '2026-03-01Z');
  insert into thread_reads (thread, reader, first_read_at) values (t, boss, '2026-03-01Z');
  insert into account_preferences (account) values (boss) on conflict (account) do nothing;
  perform pg_temp.stale_heartbeat();
  before_rows := pg_temp.rows_now();
  called := array(select pg_temp.calls(r.f) from unnest(reads) with ordinality r(f, n) order by r.n);

  perform tests.become_service();
  perform public.warm_reads();
  who := current_user;
  perform tests.unbecome();

  for i in 1..array_length(reads, 1) loop
    if pg_temp.calls(reads[i]) <= called[i] then raise exception 'warm_reads() did not run %', reads[i]; end if;
  end loop;
  if who <> 'service_role' then raise exception 'current_user after warm_reads() is %, not service_role', who; end if;
  if pg_temp.heartbeat() is distinct from now() then raise exception 'warm_reads() records the run: last_ok_at is %', pg_temp.heartbeat(); end if;
  after_rows := pg_temp.rows_now();
  for k in select jsonb_object_keys(before_rows) loop
    if after_rows -> k is distinct from before_rows -> k then raise exception 'warm_reads() changed %: % then %', k, before_rows -> k, after_rows -> k; end if;
  end loop;
end $$;

-- ---- With no admin it still records ----
do $$
begin
  delete from admins where true;
  perform pg_temp.stale_heartbeat();
  perform tests.become_service();
  perform public.warm_reads();
  perform tests.unbecome();
  if pg_temp.heartbeat() is distinct from now() then raise exception 'with no admin warm_reads() records the run: last_ok_at is %', pg_temp.heartbeat(); end if;
end $$;

-- ---- send_warm_pings ----
create function pg_temp.secrets() returns void language plpgsql as $$
begin
  delete from vault.decrypted_secrets where true;
  insert into vault.decrypted_secrets (name, decrypted_secret) values ('kayfabb_functions_url', 'https://fn.test'), ('kayfabb_jobs_key', 'jobs-key');
end $$;

do $$
declare
  who text; missing text; r record; n bigint;
begin
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    if has_function_privilege(who, 'public.send_warm_pings(integer)', 'execute') then raise exception '% may execute send_warm_pings', who; end if;
  end loop;

  perform pg_temp.secrets();
  perform pg_temp.stale_heartbeat();
  delete from net.http_request_queue where true;
  perform public.send_warm_pings(2);
  select count(*) into n from net.http_request_queue;
  if n <> 2 then raise exception 'send_warm_pings(2) queues two requests, queued %', n; end if;
  for r in select * from net.http_request_queue loop
    if r.url is distinct from 'https://fn.test/rest/v1/rpc/warm_reads' then raise exception 'a ping goes to %', r.url; end if;
    if r.headers is distinct from '{"Content-Type": "application/json", "apikey": "jobs-key"}'::jsonb then raise exception 'a ping''s headers: %', r.headers; end if;
    if r.body is distinct from '{}'::jsonb then raise exception 'a ping''s body: %', r.body; end if;
  end loop;

  delete from net.http_request_queue where true;
  perform public.send_warm_pings(0);
  select count(*) into n from net.http_request_queue;
  if n <> 0 then raise exception 'send_warm_pings(0) queues none, queued %', n; end if;

  foreach missing in array array['kayfabb_functions_url', 'kayfabb_jobs_key'] loop
    perform pg_temp.secrets();
    delete from vault.decrypted_secrets where name = missing;
    perform public.send_warm_pings(2);
    select count(*) into n from net.http_request_queue;
    if n <> 0 then raise exception 'without % nothing is queued, queued %', missing, n; end if;
  end loop;

  if pg_temp.heartbeat() is distinct from '2020-01-01T00:00:00Z'::timestamptz then raise exception 'sending records no run: last_ok_at is %', pg_temp.heartbeat(); end if;
end $$;

-- ---- The job's grace ----
do $$
declare code text;
begin
  delete from settings where key = 'jobGraceMinutes';
  insert into settings (key, value) values ('jobGraceMinutes', '{"kayfabb-warm-reads": 10}');
  update settings set value = '{"kayfabb-warm-reads": 10}' where key = 'jobGraceMinutes';
  begin
    update settings set value = '{"kayfabb-nothing": 10}' where key = 'jobGraceMinutes';
    code := 'taken';
  exception when others then
    code := sqlstate;
  end;
  if code <> '23514' then raise exception 'a name that is no job is refused with 23514, not %', code; end if;
end $$;
