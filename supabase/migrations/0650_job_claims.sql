-- One run of a job at a time (#2682). The functions the database calls answer it at once and work afterwards, so a schedule may now start a run while the one before it is still going. The card writes and the
-- outbox claim each row, and a quote's layer is written once under its lock, so their runs may work side by side. The others hold less than a whole run: a meeting its own slot, a chatter round its own slot, a
-- settlement each window it applies but not the Roster Report's paid call, and the Mod Bots' run and the mail nothing. So each of those five claims its job first, and two runs never ask a model for the same
-- line, answer one post twice, or send one mail beside itself.
--
-- A claim is a run's clock on the job's own row, never an Act: it is let go when the run ends, and lapses by itself, so a run that died holds the job up for its lease and no longer.
-- Its columns travel in an export with the row; a claim imported standing lapses the same way.
alter table job_runs add column claim uuid, add column claimed_until timestamptz;
alter table job_runs add constraint job_runs_claim check ((claim is null) = (claimed_until is null));

-- Whether the run named by `claim` has the job for `seconds` from now: false while another run's claim stands. Asked again by the run that holds it (an answer lost on the way back), it says true.
create function claim_job_run(job text, claim uuid, seconds integer) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if job is null or job !~ '^kayfabb-[a-z-]+$' then
    raise exception 'claim_job_run: % is not a job name', coalesce(job, 'null') using errcode = '22023';
  end if;
  if claim is null or seconds is null or seconds < 1 then raise exception 'claim_job_run needs a claim and at least a second' using errcode = '22023'; end if;
  insert into job_runs as r (job, claim, claimed_until)
  values (claim_job_run.job, claim_job_run.claim, clock_timestamp() + make_interval(secs => claim_job_run.seconds))
  on conflict on constraint job_runs_pkey do update set claim = excluded.claim, claimed_until = excluded.claimed_until
    where r.claimed_until is null or r.claimed_until <= clock_timestamp() or r.claim = excluded.claim;
  return found;
end $$;

-- The run's end: its own claim is let go, and never one that a later run made after this one's lapsed.
create function release_job_run(job text, claim uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update job_runs r set claim = null, claimed_until = null where r.job = release_job_run.job and r.claim = release_job_run.claim
$$;

revoke execute on function claim_job_run(text, uuid, integer), release_job_run(text, uuid) from public, anon, authenticated;
grant execute on function claim_job_run(text, uuid, integer), release_job_run(text, uuid) to service_role;
