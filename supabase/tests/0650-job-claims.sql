-- One run of a job at a time (supabase/migrations/0650_job_claims.sql): a second run is refused while the first's claim stands, is let in when it is released or has lapsed, and a run that outlived its claim
-- cannot let go of the next one's. The claim touches neither first_seen nor last_ok_at, and is the service role's alone.
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-00000000000a';
  b constant uuid := '00000000-0000-4000-8000-00000000000b';
  seen timestamptz;
  who text;
  refused boolean;
begin
  delete from job_runs where true;
  insert into job_runs (job, first_seen, last_ok_at) values ('kayfabb-staff', now() - interval '3 days', now() - interval '1 hour');
  select last_ok_at into seen from job_runs where job = 'kayfabb-staff';

  if claim_job_run('kayfabb-staff', a, 150) is not true then raise exception 'the first run did not get its job'; end if;
  if claim_job_run('kayfabb-staff', b, 150) is not false then raise exception 'a second run got the job while the first was running'; end if;
  if claim_job_run('kayfabb-staff', a, 150) is not true then raise exception 'the run that holds the job was refused when it asked again'; end if;
  if (select claimed_until not between now() + interval '150 seconds' and now() + interval '1 hour' from job_runs where job = 'kayfabb-staff') then raise exception 'the claim does not run for its seconds'; end if;
  if claim_job_run('kayfabb-mail', b, 150) is not true then raise exception 'one job''s claim held up another job, or a job with no row could not be claimed'; end if;

  perform release_job_run('kayfabb-staff', b);
  if claim_job_run('kayfabb-staff', b, 150) is not false then raise exception 'a run let go of a claim that was not its own'; end if;
  perform release_job_run('kayfabb-staff', a);
  if claim_job_run('kayfabb-staff', b, 150) is not true then raise exception 'a job let go could not be claimed'; end if;

  -- A run that died: its claim lapses, the next run has the job, and the dead one's late release changes nothing.
  update job_runs set claimed_until = clock_timestamp() - interval '1 second' where job = 'kayfabb-staff';
  if claim_job_run('kayfabb-staff', a, 150) is not true then raise exception 'a claim that lapsed still held the job'; end if;
  perform release_job_run('kayfabb-staff', b);
  if (select claim from job_runs where job = 'kayfabb-staff') is distinct from a then raise exception 'a lapsed run let go of the next run''s claim'; end if;

  if (select last_ok_at from job_runs where job = 'kayfabb-staff') is distinct from seen or (select first_seen from job_runs where job = 'kayfabb-staff') > now() - interval '2 days' then
    raise exception 'a claim is no heartbeat, and moved one';
  end if;

  foreach who in array array['anon', 'authenticated'] loop
    refused := false;
    begin
      execute format('set local role %I', who);
      perform claim_job_run('kayfabb-staff', a, 150);
    exception when insufficient_privilege then refused := true; end;
    reset role;
    if not refused then raise exception '% claimed a job', who; end if;
    refused := false;
    begin
      execute format('set local role %I', who);
      perform release_job_run('kayfabb-staff', a);
    exception when insufficient_privilege then refused := true; end;
    reset role;
    if not refused then raise exception '% released a job', who; end if;
  end loop;

  refused := false;
  begin perform claim_job_run('settle', a, 150); exception when sqlstate '22023' then refused := true; end;
  if not refused then raise exception 'a name that is no job was claimed'; end if;
  refused := false;
  begin perform claim_job_run('kayfabb-staff', a, 0); exception when sqlstate '22023' then refused := true; end;
  if not refused then raise exception 'a claim of no time was taken'; end if;
end $$;
