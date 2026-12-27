-- What the Jobs page's read costs however long pg_cron's history is (supabase/migrations/0655_jobs_page_read.sql; #1197).
--
-- cron.job_run_details is pg_cron's own table, with one index, the key on runid, and nothing prunes it. admin_jobs() reads its newest 20,000 rows by that key and no more, so its cost has a ceiling whatever the history
-- holds. What it reads is counted in rows of the table, from the transaction's own statistics, never in seconds.
--
-- 1. With 25,000 runs and again with 75,000, one call as an admin reads at most 20,000 rows of the history, the same number at both, and never scans it in sequence.
-- 2. At both sizes, every job with a run among the newest 20,000 has the last run 0450's definition gave it (kept here as pg_temp.whole_history): a job that runs all the time, one whose newest run failed, one whose
--    only run is the oldest row the bound reaches, one whose newest row never started (a start_time of null, which sorts after any run that did start), and one that never ran.
-- 3. A job whose last run is one row past the bound has none here, and its other columns still answer.
-- 4. The poison: 0450's read, run on its own, takes the whole history on the same meter, so the meter can tell case 1's bound broken.

-- 0450's last run of each job: one pass over the whole history.
create function pg_temp.whole_history() returns table (job text, last_status text, last_message text, last_start timestamptz) language sql as $$
  select c.jobname, l.status, l.return_message, l.start_time
  from cron.job c left join (
    select distinct on (d.jobid) d.jobid, d.status, d.return_message, d.start_time
    from cron.job_run_details d where d.jobid in (select k.jobid from cron.job k where k.jobname like 'kayfabb-%')
    order by d.jobid, d.start_time desc nulls last, d.runid desc
  ) l on l.jobid = c.jobid
  where c.jobname like 'kayfabb-%'
$$;

-- The rows of the history read so far in this transaction (a fetch through an index is counted on the index), and the sequential scans of it.
create function pg_temp.history_meter(out read bigint, out seq_scans bigint) language sql as $$
  select pg_stat_get_xact_tuples_returned(t.oid) + coalesce((select sum(pg_stat_get_xact_tuples_fetched(i.indexrelid)) from pg_index i where i.indrelid = t.oid), 0)::bigint, pg_stat_get_xact_numscans(t.oid)
  from pg_class t where t.oid = 'cron.job_run_details'::regclass
$$;

-- A history of `total` runs, the newest last. The bound's oldest row is number total - 19,999: that is the requests job's only run, and the row before it the meeting's.
create function pg_temp.history(total integer) returns void language plpgsql as $$
begin
  truncate cron.job_run_details restart identity;
  insert into cron.job_run_details (jobid, command, status, return_message, start_time, end_time)
  select (select c.jobid from cron.job c where c.jobname = v.job), 'select 1', v.status, v.message, v.started, v.started
  from (
    select n,
      case when n = total - 20000 then 'kayfabb-meet' when n = total - 19999 then 'kayfabb-requests' when n in (total - 900, total - 5) then 'kayfabb-settle'
           when n in (total - 800, total - 700) then 'kayfabb-staff' when n % 2 = 0 then 'kayfabb-mail' else 'kayfabb-write' end as job,
      case when n in (total - 700, total - 5) then 'failed' else 'succeeded' end as status,
      'run ' || n as message,
      case when n = total - 5 then null else now() - make_interval(secs => (total - n) * 10) end as started
    from generate_series(1, total) n
  ) v order by v.n;
  analyze cron.job_run_details;
end $$;

do $$
declare
  boss uuid := tests.account('jr-boss'); j text; total integer; r record; before record; n bigint; reads bigint[] := '{}'; wrong text;
begin
  insert into admins (account) values (boss);
  delete from cron.job where jobname like 'kayfabb-%';
  foreach j in array array['kayfabb-mail', 'kayfabb-write', 'kayfabb-settle', 'kayfabb-staff', 'kayfabb-requests', 'kayfabb-meet', 'kayfabb-chatter'] loop perform cron.schedule(j, '* * * * *', 'select 1'); end loop;
  perform record_job_run('kayfabb-meet');

  foreach total in array array[25000, 75000] loop
    perform pg_temp.history(total);

    -- 1. The bound
    select * into before from pg_temp.history_meter();
    perform tests.become(boss);
    create temp table shown on commit drop as select * from admin_jobs();
    perform tests.unbecome();
    select m.read - before.read as read, m.seq_scans - before.seq_scans as seq_scans into r from pg_temp.history_meter() m;
    if r.read = 0 then raise exception 'the meter saw no row of the history read: it cannot tell a bound'; end if;
    if r.read > 20000 or r.seq_scans > 0 then raise exception 'ROWBOUND admin_jobs read % rows of a history of %, with % sequential scans: at most 20000 and none', r.read, total, r.seq_scans; end if;
    reads := reads || r.read;

    -- 2. The same answers
    select string_agg(format('%s: %s, was %s', o.job, (s.last_status, s.last_message, s.last_start), (o.last_status, o.last_message, o.last_start)), '; ') into wrong
      from pg_temp.whole_history() o left join shown s on s.job = o.job
      where o.job <> 'kayfabb-meet' and (s.job is null or (s.last_status, s.last_message, s.last_start) is distinct from (o.last_status, o.last_message, o.last_start));
    if wrong is not null then raise exception 'with % runs a last run differs from the whole history''s: %', total, wrong; end if;
    if (select last_message from shown where job = 'kayfabb-staff') is distinct from 'run ' || (total - 700) or (select last_status from shown where job = 'kayfabb-staff') is distinct from 'failed' then raise exception 'the staff job''s newest run, a failed one, is not shown'; end if;
    if (select last_message from shown where job = 'kayfabb-settle') is distinct from 'run ' || (total - 900) then raise exception 'a run that never started was shown over one that did'; end if;
    if (select last_message from shown where job = 'kayfabb-requests') is distinct from 'run ' || (total - 19999) then raise exception 'the oldest run inside the bound is not shown'; end if;
    if (select last_status from shown where job = 'kayfabb-chatter') is not null then raise exception 'a job that never ran has a last run'; end if;

    -- 3. Past the bound
    if (select last_message from pg_temp.whole_history() where job = 'kayfabb-meet') is distinct from 'run ' || (total - 20000) then raise exception 'the fixture''s meeting did not run'; end if;
    select * into r from shown where job = 'kayfabb-meet';
    if r.job is null or r.schedule is null or r.last_ok_at is null then raise exception 'a job last run past the bound lost its other columns: %', r; end if;
    if r.last_status is not null or r.last_message is not null or r.last_start is not null then raise exception 'a run past the bound was read: %', r; end if;
    drop table shown;
  end loop;
  if reads[1] is distinct from reads[2] then raise exception 'the read grew with the history: % rows', reads; end if;

  -- 4. The poison
  select * into before from pg_temp.history_meter();
  perform * from pg_temp.whole_history();
  select m.read - before.read into n from pg_temp.history_meter() m;
  if n < 75000 then raise exception 'the meter saw 0450''s whole-history read take % rows of 75000: the bound cannot fail', n; end if;
end $$;
