-- `warm_reads()` (0785_warm_reads.sql) where the acceptance file does not reach: what a read that throws leaves, the role and claims it gives back, a ping from a login
-- that is no superuser, an admin with no character, a newest post in the Updates thread, and how long a ping may take. What `keep_warm()` does is supabase/tests/e2e/0061-warm-reads.ts.

select tests.unbecome();

create function pg_temp.heartbeat() returns timestamptz language sql security definer as $$
  select r.last_ok_at from job_runs r where r.job = 'kayfabb-warm-reads'
$$;
create function pg_temp.stale_heartbeat() returns void language sql as $$
  insert into job_runs (job, last_ok_at) values ('kayfabb-warm-reads', '2020-01-01Z') on conflict (job) do update set last_ok_at = '2020-01-01Z'
$$;

-- ---- An admin with no character, and posts by another player: it records ----
do $$
declare
  boss uuid := tests.account('wr2-boss'); bob uuid := tests.account('wr2-bob');
  c uuid;
begin
  delete from admins where true;
  insert into admins (account) values (boss);
  c := tests.character(bob, 'Wr2 Bob', 'alpha', '2025-01-01Z');
  perform tests.post(c, tests.thread('Wr2 thread'), 'Hello.', now() - interval '1 minute');
  -- An older thread, which the case of the Updates thread below must not pick.
  perform tests.post(c, tests.thread('Wr2 older'), 'Hello before.', now() - interval '1 hour');
  perform pg_temp.stale_heartbeat();
  perform tests.become_service();
  perform public.warm_reads();
  perform tests.unbecome();
  if pg_temp.heartbeat() is distinct from now() then raise exception 'with an admin who has no character warm_reads() records the run: last_ok_at is %', pg_temp.heartbeat(); end if;
end $$;

-- ---- The role and the claims after a good ping are what they were before it ----
do $$
declare who text; claims text;
begin
  perform tests.become_service();
  perform set_config('request.jwt.claims', '{"role": "service_role", "marker": "kept"}', true);
  perform public.warm_reads();
  who := current_setting('role');
  claims := current_setting('request.jwt.claims');
  perform tests.unbecome();
  if who <> 'service_role' then raise exception 'the role after a ping is %, not service_role', who; end if;
  if claims <> '{"role": "service_role", "marker": "kept"}' then raise exception 'the claims after a ping are %', claims; end if;
end $$;

-- ---- A login that is no superuser, as the Data API's is: it takes the service role, and the ping may take the player's ----
-- Supabase's `authenticator` is a noinherit member of the three API roles. Made here and rolled back with the file.
create role wr_authenticator login noinherit;
grant anon, authenticated, service_role to wr_authenticator;
set session authorization wr_authenticator;
set local role service_role;
do $$
begin
  perform public.warm_reads();
exception when others then
  raise exception 'warm_reads() as the service role, from a login that is no superuser: % (%)', sqlerrm, sqlstate;
end $$;
reset role;
reset session authorization;

-- ---- A newest post in the updates thread, which no board lists: the run is recorded, and the thread read is the one with the newest post elsewhere ----
do $$
declare t uuid; c uuid;
begin
  insert into threads (board, title) values ((select id from boards where is_system), 'Wr2 updates') returning id into t;
  delete from settings where key = 'updatesThread';
  insert into settings (key, value) values ('updatesThread', to_jsonb(t::text));
  select id into c from characters where name = 'Wr2 Bob';
  perform tests.post(c, t, 'An update.', now());
  if exists (select 1 from thread_open o where o.id = t) then raise exception 'the fixture: the updates thread is listed'; end if;
  perform pg_temp.stale_heartbeat();
  perform tests.become_service();
  perform public.warm_reads();
  perform tests.unbecome();
  if pg_temp.heartbeat() is distinct from now() then raise exception 'with the newest post in the updates thread warm_reads() records the run: last_ok_at is %', pg_temp.heartbeat(); end if;
end $$;

-- thread_page is stood in for one that says which thread it was asked for; the file's rollback puts it back.
create or replace function public.thread_page(in_thread uuid, in_page integer, in_seq integer, per_page integer, effect_cards text[]) returns jsonb language plpgsql as $$
begin
  perform set_config('wr.asked', in_thread::text, true);
  return null;
end $$;
do $$
begin
  perform tests.become_service();
  perform public.warm_reads();
  perform tests.unbecome();
  if current_setting('wr.asked', true) is distinct from (select id::text from threads where title = 'Wr2 thread') then
    raise exception 'the thread read is not the one with the newest post outside the updates thread: %', (select title from threads where id::text = current_setting('wr.asked', true));
  end if;
end $$;

-- ---- A ping has 25 seconds to answer: under the 30 between rounds, and long enough for a cold one ----
do $$
declare least integer; most integer;
begin
  delete from vault.decrypted_secrets where true;
  insert into vault.decrypted_secrets (name, decrypted_secret) values ('kayfabb_functions_url', 'https://fn.test'), ('kayfabb_jobs_key', 'jobs-key');
  delete from net.http_request_queue where true;
  perform send_warm_pings(2);
  select min(q.timeout_milliseconds), max(q.timeout_milliseconds) into least, most from net.http_request_queue q;
  if least is distinct from 25000 or most is distinct from 25000 then raise exception 'a ping is given % to % ms, not 25000', least, most; end if;
end $$;

-- ---- Scheduling the job begins its row, so a job that never ran is measured from there ----
do $$
begin
  delete from job_runs where job = 'kayfabb-warm-reads';
  perform schedule_warm_reads();
  if (select r.first_seen from job_runs r where r.job = 'kayfabb-warm-reads') is null then raise exception 'scheduling the job does not begin its row'; end if;
end $$;

-- ---- A read that throws half way: no run is recorded, and no account or player's role is left ----
-- index_page is stood in for one that throws, after the role and the claims are set; the file's rollback puts it back.
create or replace function public.index_page() returns jsonb language plpgsql as $$ begin raise exception 'planted: a read that fails'; end $$;
do $$
declare who text; claims text; said text := '';
begin
  perform pg_temp.stale_heartbeat();
  perform tests.become_service();
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  begin
    perform public.warm_reads();
  exception when others then
    said := sqlerrm;
  end;
  who := current_setting('role');
  claims := current_setting('request.jwt.claims');
  perform tests.unbecome();
  if said <> 'planted: a read that fails' then raise exception 'a read that fails fails the ping: it said "%"', said; end if;
  if who <> 'service_role' or claims <> '{"role": "service_role"}' then raise exception 'a failed ping left the role % and the claims %', who, claims; end if;
  if pg_temp.heartbeat() is distinct from '2020-01-01Z'::timestamptz then raise exception 'a failed ping recorded a run: %', pg_temp.heartbeat(); end if;
end $$;
