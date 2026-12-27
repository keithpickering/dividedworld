-- pg_cron's history is kept a week (#1197; the owner, 2026-12-27: delete rows older than 7 days, always keeping each job's latest run).
--
-- cron.job_run_details gains a row for every run of every job, about 9,000 a day, and nothing prunes it. The table is pg_cron's own: its one index is the key on runid, and the engine adds no index, column or
-- trigger to it. So a run of the prune never asks it for "the old rows" or "this job's latest run", either of which could read it whole.
--
-- What one run reads. The table is taken a hundred pages at a time by their place in the file (a range of ctid, which needs no index), and the clock says whose turn it is, so there is no cursor to keep: with the
-- page count rounded up to a power of two of windows, each five minutes' run takes the next window, and a run whose window is past the end reads none. Every page's turn comes once in that many runs
-- (under two days for 49,000 pages), the count holds still while the table grows, and rows that must stay never stand in the way of the ones behind them. A window missed waits for its next turn. Pages emptied are filled again by new runs.
-- None of this waits on a vacuum: a page range costs the same whatever is dead in it, where a walk up the key from the oldest run would pay for every entry already deleted. A vacuum only lets the pages be used again.
--
-- What it deletes: a finished run (succeeded or failed) of a kayfabb- job, over 7 days old, for which this same run of the prune has read a later run of the same job, later by runid and by start both. A run is never
-- deleted for want of finding one, so whatever the search below misses is kept, and the latest by either order always stays. The later run is looked for in the window itself, then in the newest 500 runs (over an
-- hour of them: every job that runs often), then, for a job in neither, at two times, each found by halving the runids: from a quarter hour before its last good run in job_runs (a function records at its end), and
-- from a quarter hour before the old run's own time of day and week, brought into the last 7 days, which nothing prunes (a daily or weekly job that keeps failing). Those times are only where to look: the run itself
-- must be there. What is left kept: old runs of a job that is not among the newest, has no good run this week, and did not run at that
-- hour this week (it moved, it stopped, or it is due less evenly than daily or weekly). They go once it runs well.
--
-- How old a run is: the later of its start and its end, so a long run is dated by when it finished. One with neither (it never started) is dated by the window: a run with a higher runid that began over 7 days ago was
-- recorded after it. Otherwise it stays. A run still going has another status and is never taken, whatever its times.
--
-- Another program's jobs are left alone, and so are runs of a job cron.job no longer lists: the history is shared, how long theirs is kept is not this engine's to say, and a run's own row does not name its job.
--
-- A failure (a pg_cron that refuses the delete, no such table, a lock held over a second) is a warning in the database's log and a null answer, never an error: the job that calls this does its own work all the same.
-- Only a cancel (a statement's time limit) passes through, as it must, and the bounds above keep a run far from one.
create function prune_job_history(run bigint default floor(extract(epoch from now()) / 300)::bigint) returns integer
language plpgsql security definer set search_path = public, pg_temp set enable_seqscan = off set lock_timeout = '1s' as $$
declare
  window_pages constant integer := 100;
  week_ago constant timestamptz := now() - interval '7 days';
  windows bigint;
  turns bigint := 1;
  turn bigint;
  first_tid tid;
  end_tid tid;
  old record;
  ok_at timestamptz;
  seek timestamptz;
  lo bigint;
  hi bigint;
  mid bigint;
  began timestamptz;
  later record;
  n integer;
  done integer := 0;
begin
  windows := greatest(1, ceil(pg_relation_size('cron.job_run_details') / current_setting('block_size')::numeric / window_pages));
  while turns < windows loop turns := turns * 2; end loop;
  turn := prune_job_history.run % turns;
  first_tid := format('(%s,0)', turn * window_pages);
  end_tid := format('(%s,0)', (turn + 1) * window_pages);

  for old in
    with page as materialized (
      select d.ctid as place, d.runid, d.jobid, d.status, d.start_time, greatest(d.start_time, d.end_time) as ended
      from cron.job_run_details d where d.ctid >= first_tid and d.ctid < end_tid
    ), newest as materialized (
      select d.runid, d.jobid, d.start_time from cron.job_run_details d order by d.runid desc limit 500
    ), last_seen as (
      select distinct on (s.jobid) s.jobid, s.runid, s.start_time
      from (select p.runid, p.jobid, p.start_time from page p union all select w.runid, w.jobid, w.start_time from newest w) s
      where s.start_time is not null order by s.jobid, s.start_time desc, s.runid desc
    ), aged as (
      select p.place, p.runid, p.jobid, p.start_time from page p
      where p.status in ('succeeded', 'failed')
        and (p.ended < week_ago or (p.ended is null and p.runid < (select max(x.runid) from page x where x.start_time < week_ago)))
    )
    select j.jobid, j.jobname, array_agg(a.place) as places, array_agg(a.runid) as runs, max(a.runid) as top_run, max(a.start_time) as top_start,
           l.runid as later_run, l.start_time as later_start, (select max(w.runid) from newest w) as newest_run
    from aged a join cron.job j on j.jobid = a.jobid left join last_seen l on l.jobid = a.jobid
    where j.jobname like 'kayfabb-%'
    group by j.jobid, j.jobname, l.runid, l.start_time
  loop
    -- Nothing read so far is later than every old run here: look where the job last ran well, then where it would have run this week.
    select r.last_ok_at into ok_at from job_runs r where r.job = old.jobname;
    foreach seek in array array[ok_at - interval '15 minutes', old.top_start + interval '7 days' * floor(extract(epoch from now() - old.top_start) / 604800) - interval '15 minutes'] loop
      exit when old.later_run > old.top_run and old.later_start > old.top_start;
      continue when seek is null;
      -- The first runid that began no earlier than that. A probe reads at most 64 runids, so a stretch already pruned costs no more than any other.
      lo := 0; hi := old.newest_run + 1;
      while hi - lo > 1 loop
        mid := (lo + hi) / 2;
        select d.start_time into began from cron.job_run_details d where d.runid >= mid and d.runid < mid + 64 and d.start_time is not null order by d.runid limit 1;
        if began >= seek then hi := mid; else lo := mid; end if;
      end loop;
      select d.runid, d.start_time into later from cron.job_run_details d
        where d.runid >= lo and d.runid < lo + 500 and d.jobid = old.jobid and d.start_time is not null order by d.start_time desc, d.runid desc limit 1;
      if later.runid is not null and (old.later_start is null or later.start_time > old.later_start) then
        old.later_run := later.runid; old.later_start := later.start_time;
      end if;
    end loop;
    delete from cron.job_run_details d
      where d.ctid = any (old.places) and d.runid = any (old.runs) and d.jobid = old.jobid
        and d.runid < old.later_run and (d.start_time is null or d.start_time < old.later_start);
    get diagnostics n = row_count;
    done := done + n;
  end loop;
  return done;
exception when others then
  raise warning 'prune_job_history: pg_cron''s history was not pruned: % (%)', sqlerrm, sqlstate;
  return null;
end $$;
revoke execute on function prune_job_history(bigint) from public, anon, authenticated, service_role;

-- The trade offers' sweep runs it: every five minutes, and with little of its own to do. First, so that no offer is held locked meanwhile; the job's record stays last. Copied from 0484; only the command changes.
create or replace function schedule_trade_expiry() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  id bigint;
begin
  id := cron.schedule('kayfabb-trade-expiry', '*/5 * * * *', 'select public.prune_job_history(); select public.expire_trade_offers(); select public.record_job_run(''kayfabb-trade-expiry'');');
  perform note_job_scheduled('kayfabb-trade-expiry');
  return id;
end $$;
select schedule_trade_expiry();
