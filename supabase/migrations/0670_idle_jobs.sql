-- The write, mail and conceal jobs ask first whether anything waits (issue #2708, part 1), as the outbox job does (0490). Each called its function every
-- minute whether or not there was work. Now an idle minute records the run, and makes no request, reads no secret and claims nothing.
--
-- What each function does when its job calls it, which its check must say (supabase/tests/0670-idle-jobs.sql plants each state):
--   write    claim_card_writes (0640): takes the row of a play that is over, whatever else holds it, and claims the jobs that may be claimed now: a cast's, an
--            edit's once it has settled, one given back once its wait is over, and one whose claim ran out, each behind the earlier plays on its post.
--            Pieces, retries, refunds and the hand-on to a fresh worker all follow from a claim.
--   mail     mail_due (0341): the mails with no sent or refused attempt whose last failure is not backing off. The login's bar goes with its mail.
--   conceal  conceal_due (0340): the Acts with an open request.
-- What time makes due (a claim's end, a wait, a backoff) is in the check and is read against the clock each minute, so nothing waits longer than it did.
--
-- The write check may say yes where the function then claims nothing (every place held, a row locked): the call is made as it was before. No check says no
-- where the function would act. A check that fails fails the run, which pg_cron keeps with its message and which records nothing.
--
-- The record is the command's first statement and the request its last, because pg_cron keeps the last statement's row count as the run's message and the
-- Jobs page reads '1 row' as a request sent. Each statement asks for itself. Work that comes between the two is sent for; work that another run
-- takes between them leaves a minute with no record, which the grace covers. `offset 0` keeps the Vault behind the check.
--
-- Latest definitions copied: pass_card_writes (0640), conceal_due (0340), and schedule_card_writes, schedule_mail and schedule_conceal (0450). Each keeps its grants.

-- The claim's own test of a job (claim_card_writes, 0640), without its bound. The claim locks what it picks, so it holds the same words itself; the test
-- file holds the two to one text.
create function card_write_ready() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return exists (
    select 1 from card_writes c join acts a on a.id = c.play
    where (c.claimed_until is null or c.claimed_until < clock_timestamp()) and c.not_before <= clock_timestamp() and not card_ended(c.play)
      and not exists (select 1 from card_writes e join acts ea on ea.id = e.play
                      where e.post = c.post and e.play <> c.play and not card_ended(e.play) and (ea.created_at, ea.id) < (a.created_at, a.id))
  );
end $$;

create or replace function pass_card_writes() returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not card_write_ready() then return false; end if;
  perform kick_writer();
  return true;
end $$;

-- Whether a claim would do anything: a job to hand out, or the row of a play that is over to take away. An empty queue is answered by one statement, so
-- an idle minute never plans the rest.
create function card_writes_waiting() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from card_writes) then return false; end if;
  return exists (select 1 from card_writes x where card_ended(x.play)) or card_write_ready();
end $$;

-- The requests no layer has answered. With no settings of its own it is planned into what reads it, conceal_due and the job alike.
create function conceal_open() returns table (request bigint, act uuid)
language sql stable as $$
  select r.id, r.act from public.conceal_requests r where not exists (select 1 from public.conceal_answers n where n.request = r.id)
$$;
revoke execute on function card_write_ready(), card_writes_waiting(), conceal_open() from public, anon, authenticated, service_role;

create or replace function conceal_due(most integer) returns table (act uuid, hidden uuid[], body text)
language sql stable security definer set search_path = public, pg_temp as $$
  -- A request is open until record_layer answers it (conceal_answers), and record_layer answers only the requests it read before it read the hidden set, so a request that commits out of
  -- order stays open. Only the open requests are grouped, and the hidden set and the Act's words are read for the Acts that come out within the limit, oldest first: the work grows with the
  -- open requests and a scan of two tables of decisions' size, never with the hidden sets or the layers of Acts that are done.
  select d.act, h.hs, x.payload ->> 'body'
  from (select r.act, min(r.request) as first from conceal_open() r group by r.act order by min(r.request) limit greatest(conceal_due.most, 0)) d
  cross join lateral (select hidden_refs(d.act) as hs) h
  join acts x on x.id = d.act
  order by d.first
$$;

create or replace function schedule_card_writes() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  id bigint;
begin
  id := cron.schedule('kayfabb-write', '* * * * *', $job$
    select public.record_job_run('kayfabb-write') where not public.card_writes_waiting();
    select net.http_post(
      url := s.base || '/functions/v1/write',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', s.secret),
      body := jsonb_build_object('slot', date_trunc('minute', now())),
      timeout_milliseconds := 150000
    )
    from (
      select (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_functions_url') as base,
             (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_jobs_key') as secret
      where public.card_writes_waiting()
      offset 0
    ) s
    where s.base is not null and s.secret is not null
  $job$);
  perform note_job_scheduled('kayfabb-write');
  return id;
end $$;
create or replace function schedule_mail() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  id bigint;
begin
  id := cron.schedule('kayfabb-mail', '* * * * *', $job$
    select public.record_job_run('kayfabb-mail') where not exists (select 1 from public.mail_due(1));
    select net.http_post(
      url := s.base || '/functions/v1/mail',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', s.secret),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    )
    from (
      select (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_functions_url') as base,
             (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_jobs_key') as secret
      where exists (select 1 from public.mail_due(1))
      offset 0
    ) s
    where s.base is not null and s.secret is not null
  $job$);
  perform note_job_scheduled('kayfabb-mail');
  return id;
end $$;
create or replace function schedule_conceal() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  id bigint;
begin
  id := cron.schedule('kayfabb-conceal', '* * * * *', $job$
    select public.record_job_run('kayfabb-conceal') where not exists (select 1 from public.conceal_open());
    select net.http_post(
      url := s.base || '/functions/v1/conceal',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', s.secret),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    )
    from (
      select (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_functions_url') as base,
             (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_jobs_key') as secret
      where exists (select 1 from public.conceal_open())
      offset 0
    ) s
    where s.base is not null and s.secret is not null
  $job$);
  perform note_job_scheduled('kayfabb-conceal');
  return id;
end $$;
select schedule_card_writes();
select schedule_mail();
select schedule_conceal();
