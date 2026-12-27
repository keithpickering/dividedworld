-- pg_cron's history is kept a week, a few pages at a time (supabase/migrations/0660_prune_job_history.sql; #1197).
--
-- prune_job_history(run) reads the hundred pages of cron.job_run_details that fall to that run, and deletes of them only a finished run of a kayfabb- job that is older than 7 days and has a later run.
--
-- 1. On a small table, one run deletes exactly the rows it should. Kept: a run exactly 7 days old, a job's only run however old, the latest of a job last run weeks ago, a run still going, a long run that ended inside
--    the week, another program's job, a job pg_cron no longer lists, a run with no times that nothing dates, and the latest by either order (start_time, runid) where the two disagree. A job that never ran is no trouble. Gone: a run a second past the
--    week, a failed one, and one with no times that a later run dates.
-- 2. The kayfabb-trade-expiry job runs it, before its own work, and still records its run.
-- 3. A failure (no permission, no such table, a lock held) is a warning and a null, and the job that runs it goes on.
-- 4. On about 400,000 rows, as on a small table, one run touches a bounded number of pages and never scans the table in sequence.
-- 5. The backlog drains: the runs of under two days leave no old run but the latest of each job, with every row of the week, every other program's row and every job's latest kept.

-- ---- 3, a lock held: first, while this transaction holds nothing on the table itself ----
do $$
declare began timestamptz := clock_timestamp();
begin
  perform extensions.dblink_connect('holder', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('holder', 'begin; lock table cron.job_run_details in access exclusive mode');
  if prune_job_history(0) is not null then raise exception 'a held lock did not answer null'; end if;
  if clock_timestamp() - began > interval '10 seconds' then raise exception 'the prune waited % on a lock', clock_timestamp() - began; end if;
  perform extensions.dblink_exec('holder', 'rollback');
  perform extensions.dblink_disconnect('holder');
end $$;

create function pg_temp.job(name text) returns bigint language sql as $$ select jobid from cron.job where jobname = name $$;

create function pg_temp.ran(job bigint, note text, began timestamptz, ended timestamptz, status text default 'succeeded') returns void language sql as $$
  insert into cron.job_run_details (jobid, command, status, return_message, start_time, end_time) values (job, 'select 1', status, note, began, ended)
$$;

-- What one run costs: the pages it touched (each touch counted, the deletes' too), the sequential scans of the history, and the rows gone.
create function pg_temp.cost(run bigint, out pages bigint, out seq_scans bigint, out gone bigint) language plpgsql as $$
declare plan json; scans bigint; held bigint;
begin
  scans := pg_stat_get_xact_numscans('cron.job_run_details'::regclass);
  held := pg_stat_get_xact_tuples_deleted('cron.job_run_details'::regclass);
  execute format('explain (analyze, buffers, format json) select prune_job_history(%s)', run) into plan;
  pages := (plan -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (plan -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
  seq_scans := pg_stat_get_xact_numscans('cron.job_run_details'::regclass) - scans;
  gone := pg_stat_get_xact_tuples_deleted('cron.job_run_details'::regclass) - held;
end $$;

-- ---- 1. What goes and what stays ----
do $$
declare
  j text; week constant timestamptz := now() - interval '7 days'; got text; want text; gone integer;
begin
  delete from cron.job where true;
  -- kayfabb-outbox and kayfabb-requests never run.
  truncate cron.job_run_details restart identity;
  foreach j in array array['kayfabb-mail', 'kayfabb-meet', 'kayfabb-settle', 'kayfabb-staff', 'kayfabb-write', 'kayfabb-conceal', 'kayfabb-chatter', 'kayfabb-outbox', 'kayfabb-requests', 'other-job'] loop
    perform cron.schedule(j, '* * * * *', 'select 1');
  end loop;
  perform pg_temp.ran(pg_temp.job('kayfabb-meet'), 'keep: the only run', week - interval '40 days', week - interval '40 days');
  perform pg_temp.ran(pg_temp.job('kayfabb-settle'), 'go: before the last', week - interval '31 days', week - interval '31 days');
  perform pg_temp.ran(pg_temp.job('kayfabb-settle'), 'keep: the last, weeks ago', week - interval '30 days', week - interval '30 days');
  perform pg_temp.ran(pg_temp.job('other-job'), 'keep: another program''s', week - interval '20 days', week - interval '20 days');
  perform pg_temp.ran(pg_temp.job('other-job'), 'keep: another program''s, the last', now(), now());
  perform pg_temp.ran(999999, 'keep: no such job', week - interval '20 days', week - interval '20 days');
  perform pg_temp.ran(999999, 'keep: no such job, the last', week - interval '19 days', week - interval '19 days');
  perform pg_temp.ran(pg_temp.job('kayfabb-staff'), 'keep: still running', week - interval '9 days', null, 'running');
  perform pg_temp.ran(pg_temp.job('kayfabb-staff'), 'keep: still starting', null, null, 'starting');
  perform pg_temp.ran(pg_temp.job('kayfabb-staff'), 'go: never started', null, null, 'failed');
  perform pg_temp.ran(pg_temp.job('kayfabb-staff'), 'go: never started, an end', null, week - interval '8 days', 'failed');
  perform pg_temp.ran(pg_temp.job('kayfabb-staff'), 'go: no end', week - interval '8 days', null, 'failed');
  -- The two orders disagree: the later runid began earlier. Each is the latest by one of them.
  perform pg_temp.ran(pg_temp.job('kayfabb-write'), 'keep: the latest start', week - interval '2 days', week - interval '2 days');
  perform pg_temp.ran(pg_temp.job('kayfabb-write'), 'keep: the latest runid', week - interval '3 days', week - interval '3 days');
  -- Two that began at once: neither is the later.
  perform pg_temp.ran(pg_temp.job('kayfabb-conceal'), 'keep: a tie', week - interval '2 days', week - interval '2 days');
  perform pg_temp.ran(pg_temp.job('kayfabb-conceal'), 'keep: a tie, too', week - interval '2 days', week - interval '2 days');
  -- The newest row never started, so it cannot stand for the job's latest.
  perform pg_temp.ran(pg_temp.job('kayfabb-chatter'), 'keep: the last that started', week - interval '2 days', week - interval '2 days');
  perform pg_temp.ran(pg_temp.job('kayfabb-chatter'), 'keep: newer, never started', null, null, 'failed');
  perform pg_temp.ran(pg_temp.job('kayfabb-mail'), 'go: a second past', week - interval '1 second', week - interval '1 second');
  perform pg_temp.ran(pg_temp.job('kayfabb-mail'), 'go: a failed one', week - interval '1 second', week - interval '1 second', 'failed');
  perform pg_temp.ran(pg_temp.job('kayfabb-mail'), 'keep: on the edge', week, week);
  perform pg_temp.ran(pg_temp.job('kayfabb-mail'), 'keep: ended inside the week', week - interval '1 hour', week + interval '1 hour');
  perform pg_temp.ran(pg_temp.job('kayfabb-mail'), 'keep: never started, nothing dates it', null, null, 'failed');
  perform pg_temp.ran(pg_temp.job('kayfabb-staff'), 'keep: the staff''s latest', now(), now());
  perform pg_temp.ran(pg_temp.job('kayfabb-mail'), 'keep: the mail''s latest, still going', now(), null, 'running');
  -- A heartbeat with no run of pg_cron's behind it (a function called by hand, or the outbox's kick) is no later run.
  delete from job_runs where true;
  insert into job_runs (job, last_ok_at) values ('kayfabb-meet', now()), ('kayfabb-settle', now()), ('kayfabb-conceal', now());
  select string_agg(return_message, '; ' order by runid) into want from cron.job_run_details where return_message like 'keep%';

  gone := prune_job_history(0);
  select string_agg(return_message, '; ' order by runid) into got from cron.job_run_details;
  if got is distinct from want then
    raise exception 'wrongly deleted: [%]; wrongly kept: [%]',
      (select string_agg(x, '; ') from unnest(string_to_array(want, '; ')) x where x <> all (string_to_array(coalesce(got, ''), '; '))),
      (select string_agg(x, '; ') from unnest(string_to_array(got, '; ')) x where x <> all (string_to_array(want, '; ')));
  end if;
  if gone is distinct from 6 then raise exception 'the run says it deleted %, not 6', gone; end if;
  if prune_job_history(1) is distinct from 0 then raise exception 'a second run found more to delete'; end if;
  if (select string_agg(return_message, '; ' order by runid) from cron.job_run_details) is distinct from want then raise exception 'a second run deleted a row'; end if;
  truncate cron.job_run_details restart identity;
  if prune_job_history(0) is distinct from 0 then raise exception 'an empty history is not 0'; end if;
end $$;

-- ---- 2. The job that runs it ----
do $$
declare cmd text;
begin
  perform schedule_trade_expiry();
  select command into cmd from cron.job where jobname = 'kayfabb-trade-expiry';
  if cmd is distinct from 'select public.prune_job_history(); select public.expire_trade_offers(); select public.record_job_run(''kayfabb-trade-expiry'');' then raise exception 'the job runs: %', cmd; end if;
  perform pg_temp.ran(pg_temp.job('kayfabb-trade-expiry'), 'old', now() - interval '8 days', now() - interval '8 days');
  perform pg_temp.ran(pg_temp.job('kayfabb-trade-expiry'), 'new', now(), now());
  delete from job_runs where job = 'kayfabb-trade-expiry';
  execute cmd;
  if exists (select 1 from cron.job_run_details where return_message = 'old') then raise exception 'the job pruned nothing'; end if;
  if not exists (select 1 from job_runs where job = 'kayfabb-trade-expiry' and last_ok_at is not null) then raise exception 'the job recorded nothing'; end if;
  if has_function_privilege('anon', 'prune_job_history(bigint)', 'execute') or has_function_privilege('authenticated', 'prune_job_history(bigint)', 'execute') then raise exception 'a client may prune'; end if;
end $$;

-- ---- 3. A failure is a warning, and the job goes on ----
do $$
declare cmd text := (select command from cron.job where jobname = 'kayfabb-trade-expiry');
begin
  perform pg_temp.ran(pg_temp.job('kayfabb-trade-expiry'), 'old', now() - interval '8 days', now() - interval '8 days');
  perform pg_temp.ran(pg_temp.job('kayfabb-trade-expiry'), 'new', now(), now());
  -- A pg_cron that refuses the delete, after the reads were let through.
  create function pg_temp.refuse() returns trigger language plpgsql as 'begin raise exception ''permission denied for table job_run_details'' using errcode = ''42501''; end';
  create trigger refuse before delete on cron.job_run_details for each row execute function pg_temp.refuse();
  delete from job_runs where job = 'kayfabb-trade-expiry';
  if prune_job_history(0) is not null then raise exception 'a refused delete did not answer null'; end if;
  execute cmd;
  if not exists (select 1 from job_runs where job = 'kayfabb-trade-expiry' and last_ok_at is not null) then raise exception 'a refused delete broke the job'; end if;
  if not exists (select 1 from cron.job_run_details where return_message = 'old') then raise exception 'the refusal did not refuse'; end if;
  drop trigger refuse on cron.job_run_details;
  -- No such table.
  alter table cron.job_run_details rename to elsewhere;
  delete from job_runs where job = 'kayfabb-trade-expiry';
  if prune_job_history(0) is not null then raise exception 'a missing table did not answer null'; end if;
  execute cmd;
  if not exists (select 1 from job_runs where job = 'kayfabb-trade-expiry' and last_ok_at is not null) then raise exception 'a missing table broke the job'; end if;
  alter table cron.elsewhere rename to job_run_details;
  if prune_job_history(0) is distinct from 1 then raise exception 'the prune did not come back'; end if;
end $$;

-- ---- 4 and 5. The bound at both sizes, and the drain ----
-- A deployed history: a run every nine seconds or so for 42 days, about eight rows to a page, by minute jobs, an hourly one, three daily ones (one last run 20 days ago, two that keep failing), a weekly one and another program's.
create function pg_temp.history(total integer) returns void language plpgsql as $$
declare id bigint[]; mark timestamptz := now();
begin
  truncate cron.job_run_details restart identity;
  id := array[pg_temp.job('kayfabb-mail'), pg_temp.job('kayfabb-write'), pg_temp.job('kayfabb-conceal'), pg_temp.job('kayfabb-outbox'), pg_temp.job('other-job'),
              pg_temp.job('kayfabb-chatter'), pg_temp.job('kayfabb-settle'), pg_temp.job('kayfabb-requests'), pg_temp.job('kayfabb-meet'), pg_temp.job('kayfabb-staff')];
  insert into cron.job_run_details (jobid, command, status, return_message, start_time, end_time)
  select id[v.k], repeat('x', 880), 'succeeded', '1 row', v.at, v.at
  from (select mark - make_interval(secs => (total - n) * 9) as at,
          case when n % 9600 = 4000 then 7 when n % 9600 = 5000 then 8 when n % 9600 = 6000 and (total - n) * 9 > 20 * 86400 then 9 when n % 67200 = 7000 then 10
               when n % 400 = 7 then 6 else 1 + n % 5 end as k
        from generate_series(1, total) n) v;
  analyze cron.job_run_details;
  -- Each job's last good run is recorded a little after pg_cron started it, as a function's is.
  delete from job_runs where true;
  insert into job_runs (job, last_ok_at) select j.jobname, max(d.start_time) + interval '3 minutes' from cron.job_run_details d join cron.job j on j.jobid = d.jobid where j.jobname like 'kayfabb-%' group by 1;
  -- Two daily jobs that no longer run well: one has never recorded a good run, and one's was a month ago. pg_cron starts them still.
  delete from job_runs where job = 'kayfabb-requests';
  update job_runs set last_ok_at = now() - interval '30 days' where job = 'kayfabb-settle';
end $$;

do $$
declare
  c record; n integer; at_most bigint := 0; left_over text; mine bigint; mine_now bigint; others bigint; latest bigint[]; latest_now bigint[]; run integer; done bigint := 0; busy integer := 0; owed bigint;
begin
  perform pg_temp.history(2000);
  c := pg_temp.cost(0);
  raise notice '2000 rows: % pages', c.pages;
  if c.pages = 0 then raise exception 'the meter saw no page'; end if;
  if c.pages > 3000 or c.seq_scans > 0 then raise exception 'PAGEBOUND a run on 2,000 rows touched % pages with % sequential scans', c.pages, c.seq_scans; end if;

  perform pg_temp.history(400000);
  n := pg_relation_size('cron.job_run_details') / 8192;
  if n < 45000 then raise exception 'the fixture is only % pages', n; end if;
  select count(*) filter (where j.jobname like 'kayfabb-%' and d.start_time >= now() - interval '7 days'), count(*) filter (where j.jobname = 'other-job') into mine, others
    from cron.job_run_details d join cron.job j on j.jobid = d.jobid;
  select array_agg(r order by r) into latest from (select max(d.runid) r from cron.job_run_details d group by d.jobid) x;
  select count(*) into owed from cron.job_run_details d join cron.job j on j.jobid = d.jobid where j.jobname like 'kayfabb-%' and d.start_time < now() - interval '7 days' and d.runid <> all (latest);

  -- 512 runs, one every five minutes: 42 hours and 40 minutes.
  for run in 0..511 loop
    c := pg_temp.cost(run);
    if c.pages > 3000 or c.seq_scans > 0 then raise exception 'PAGEBOUND run % on 400,000 rows touched % pages with % sequential scans', run, c.pages, c.seq_scans; end if;
    at_most := greatest(at_most, c.pages); done := done + c.gone; if c.gone > 0 then busy := busy + 1; end if;
  end loop;
  raise notice '400000 rows, % pages: at most % pages a run; % rows gone, in % of 512 runs', n, at_most, done, busy;
  if done < 200000 or busy < 300 then raise exception 'the backlog went in % runs, % rows', busy, done; end if;

  select string_agg(format('%s x%s', x.jobname, x.k), ', ') into left_over from (
    select j.jobname, count(*) k from cron.job_run_details d join cron.job j on j.jobid = d.jobid
    where j.jobname like 'kayfabb-%' and d.start_time < now() - interval '7 days' and d.runid <> all (latest) group by 1) x;
  if left_over is not null then raise exception 'a whole round left old runs: %', left_over; end if;
  if done is distinct from owed then raise exception '% rows went, not the % owed', done, owed; end if;
  select count(*) into mine_now from cron.job_run_details d join cron.job j on j.jobid = d.jobid where j.jobname like 'kayfabb-%' and d.start_time >= now() - interval '7 days';
  if mine_now is distinct from mine then raise exception 'the week''s runs went from % to %', mine, mine_now; end if;
  if (select count(*) from cron.job_run_details d where d.jobid = pg_temp.job('other-job')) is distinct from others then raise exception 'another program''s runs went'; end if;
  select array_agg(r order by r) into latest_now from (select max(d.runid) r from cron.job_run_details d group by d.jobid) x;
  if latest_now is distinct from latest then raise exception 'a job''s latest run went: % was %', latest_now, latest; end if;
end $$;
