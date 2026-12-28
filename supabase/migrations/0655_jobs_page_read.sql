-- The Jobs page reads a bounded part of pg_cron's history (#1197).
--
-- admin_jobs() found each job's last run by a pass over the whole of cron.job_run_details. Nothing prunes that table, and with six jobs every minute and the others less often it grows by
-- about 9,000 rows a day: at 381,300 rows the read took 40 s on a deployed instance, past a signed-in read's time limit, so the page showed nothing at all. The table is pg_cron's own. Its
-- one index is the key on runid, and the engine may not be allowed to add another, so there is no way to ask it for one job's latest run. A walk back by runid finds a job that runs often at
-- once, and reads everything for one that has not run for weeks.
--
-- So the read takes the newest 20,000 runs by the key, about two days of them, and finds each job's last run there with the order it always had. A job that runs daily is inside that with a
-- day to spare. One with no run in it has a null last run, which says "none lately" and not "never": job_status()'s last_ok_at still says when it last ran well. The cost has a ceiling
-- whatever the history holds, and it depends on how many jobs there are, never on players.
--
-- Latest definition copied: admin_jobs (0450). Only the join over the history changes.
create or replace function admin_jobs() returns table (job text, schedule text, active boolean, first_seen timestamptz, last_ok_at timestamptz, grace jsonb,
                                            last_status text, last_message text, last_start timestamptz, url_set boolean, key_set boolean)
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
declare
  url_ok boolean;
  key_ok boolean;
begin
  perform only_admins('reads the jobs');
  select coalesce(bool_or(coalesce(btrim(d.decrypted_secret), '') <> '') filter (where d.name = 'kayfabb_functions_url'), false),
         coalesce(bool_or(coalesce(btrim(d.decrypted_secret), '') <> '') filter (where d.name = 'kayfabb_jobs_key'), false)
    into url_ok, key_ok from vault.decrypted_secrets d where d.name in ('kayfabb_functions_url', 'kayfabb_jobs_key');
  return query
  with recent as (
    -- The bound is on the runs read, before any job is asked for: a filter inside it would walk on past 20,000 to fill the limit.
    select d.runid, d.jobid, d.status, d.return_message, d.start_time from cron.job_run_details d order by d.runid desc limit 20000
  )
  select s.job, s.schedule, s.active, s.first_seen, s.last_ok_at, s.grace, l.status, l.return_message, l.start_time, url_ok, key_ok
  from job_status() s
  left join cron.job c on c.jobname = s.job
  left join (
    select distinct on (d.jobid) d.jobid, d.status, d.return_message, d.start_time
    from recent d
    order by d.jobid, d.start_time desc nulls last, d.runid desc
  ) l on l.jobid = c.jobid
  order by s.job;
end $$;
