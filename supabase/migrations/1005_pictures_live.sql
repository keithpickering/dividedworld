-- Descriptions are read (#3089, docs/plans/2027-01-01-picture-descriptions-plan.md, Task 5): the part of 0985_pictures.sql that reaches players.
--
--   1. picture_words        opened to a signed-in player, and planned once. Its answer is of the addresses named and nothing else, so one never posted and one waiting get the same.
--   2. the day's stop       picture_claim copied whole from 0985, its dollar test now picture_day_stopped(), which also stops the day on an unpriced call: such a call is on the ledger at no cost.
--   3. the queue's order    an ask carries when its post was written, and pictures_read, copied whole from 0985, keeps that as the picture's place. It kept when the ask was read, so each older batch of
--                           the back-fill went before the one read before it, and before a new post.
--   4. kayfabb-pictures     the job, on 0670's idle pattern: it calls the function only when an ask or a due picture waits.
--   5. the back-fill        and the trigger that asks from now on.
--
-- The order is for a live server, in one transaction. The back-fill reads every Act while players write on; only then are acts locked against writes (reads go on), for the trigger and the Acts
-- written since the migration began, until commit. A post committed before the back-fill reads is found by it; one in flight at the lock is waited for, and found by the second pass; a later one meets the
-- trigger. An import writes as a replica, so the trigger stays quiet and the asks carried are the asks.

begin;
set local statement_timeout = 0;

create function picture_day_stopped() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  limits jsonb;
  today timestamptz := date_trunc('day', clock_timestamp() at time zone 'utc') at time zone 'utc';
begin
  select s.value into limits from settings s where s.key = 'pictures';
  if limits is null then return true; end if;
  return exists (select 1 from model_calls m where m.duty = 'picture' and m.predicate = 'unpriced' and m.at >= today)
    or (select coalesce(sum(m.cost_microdollars), 0) from model_calls m where m.duty = 'picture' and m.at >= today) >= (limits ->> 'dollarsPerDay')::numeric * 1000000;
end $$;

create or replace function picture_claim() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  limits jsonb;
  today timestamptz;
  capped uuid[];
  taken text;
begin
  -- One claim at a time: each reads what the one before it took, so two runs pass a limit between them by no more than the calls still in flight.
  perform pg_advisory_xact_lock(hashtextextended('picture_claim', 0));
  today := date_trunc('day', clock_timestamp() at time zone 'utc') at time zone 'utc';
  select s.value into limits from settings s where s.key = 'pictures';
  if limits is null then return null; end if;
  if picture_day_stopped() then return null; end if;
  select coalesce(array_agg(c.asked_by), '{}') into capped from (
    select p.asked_by from pictures p where p.tried_at >= today and p.asked_by is not null
    group by p.asked_by having count(*) >= (limits ->> 'perCharacterPerDay')::integer) c;
  select p.address into taken from pictures p
  where p.due_at <= clock_timestamp() and p.tries < 3 and (p.claimed_until is null or p.claimed_until <= clock_timestamp())
    and (p.asked_by is null or p.asked_by <> all (capped))
  order by p.asked_at desc
  limit 1
  for update skip locked;
  if taken is null then return null; end if;
  update pictures p set claimed_until = clock_timestamp() + interval '10 minutes', tried_at = clock_timestamp(), tries = p.tries + 1
  where md5(p.address) = md5(taken) and p.address = taken;
  return jsonb_build_object('address', taken);
end $$;

-- As 0985's, kept planned once like every read a player's page calls (0320-client-reads-plan-once.sql).
create or replace function picture_words(addresses text[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('address', p.address, 'description', p.description, 'motion', p.motion, 'words', p.words) order by p.address), '[]'::jsonb)
    from pictures p
    where md5(p.address) = any (array(select md5(u) from unnest(picture_words.addresses[1:200]) u))
      and p.address = any (picture_words.addresses[1:200]) and p.description is not null);
end $$;

alter table picture_asks add column at timestamptz not null default clock_timestamp();

create or replace function pictures_read(n bigint, post uuid, by_character uuid, addresses text[]) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  one text;
  asked timestamptz := clock_timestamp();
  written timestamptz := coalesce((select k.at from picture_asks k where k.n = pictures_read.n), asked);
begin
  -- In one order, so two runs reading the same addresses cannot deadlock.
  for one in select distinct u from unnest(pictures_read.addresses) u where starts_with(u, 'https://') and char_length(u) <= 2048 order by u loop
    insert into pictures as p (address, asked_by, asked_at, due_at) values (one, pictures_read.by_character, written, asked)
    on conflict (md5(address)) do update set
      -- The newest post's, whichever is read first.
      asked_by = case when p.asked_at > written then p.asked_by else excluded.asked_by end, asked_at = greatest(p.asked_at, written), (due_at, tries) = (
      -- Due again where the file may have changed (described a week ago) or was never described, once it has stopped being tried and a day has passed since. So posting it over and over has it tried no oftener.
      select case when x.again then asked else p.due_at end, case when x.again then 0 else p.tries end
      from (select coalesce(p.description is null or p.described_at <= asked - interval '7 days', false)
              and (p.due_at is null or p.tries >= 3) and (p.claimed_until is null or p.claimed_until <= asked)
              and coalesce(p.tried_at <= asked - interval '1 day', false) as again) x);
  end loop;
  delete from picture_asks k where k.post = pictures_read.post and k.n <= pictures_read.n;
end $$;

-- Whether the function, called now, would find anything: an ask to read, or a picture to claim, while The System is on. It does not ask whose the picture is, so a character at the day's limit has it called for nothing.
create function pictures_waiting() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from settings s where s.key = 'systemEnabled' and s.value = 'false') then return false; end if;
  if exists (select 1 from picture_asks) then return true; end if;
  if not exists (select 1 from pictures p where p.due_at <= clock_timestamp() and p.tries < 3 and (p.claimed_until is null or p.claimed_until <= clock_timestamp())) then return false; end if;
  return not picture_day_stopped();
end $$;

create function schedule_pictures() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  id bigint;
begin
  id := cron.schedule('kayfabb-pictures', '* * * * *', $job$
    with idle as materialized (select public.record_job_run('kayfabb-pictures') where not public.pictures_waiting())
    select net.http_post(
      url := s.base || '/functions/v1/pictures',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', s.secret),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    )
    from (
      select (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_functions_url') as base,
             (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_jobs_key') as secret
      where not exists (select 1 from idle)
      offset 0
    ) s
    where s.base is not null and s.secret is not null
  $job$);
  perform note_job_scheduled('kayfabb-pictures');
  return id;
end $$;

-- One ask for each post whose words, or an edit of them, hold a picture, written at or after `since`, that has none waiting. Oldest post first, so the newest are read first.
-- plpgsql, so a recent `since` is planned with its value and read by acts_created.
create function ask_pictures_since(since timestamptz) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into picture_asks (post, at)
  select p.id, found.at
  from (select case when a.kind = 'edit' then a.target_act_id else a.id end as post, max(a.created_at) as at from acts a
        where a.created_at >= ask_pictures_since.since and a.kind in ('post', 'spin', 'update', 'edit') and a.payload ->> 'body' ilike '%[img%' group by 1) found
  join acts p on p.id = found.post
  where not exists (select 1 from picture_asks k where k.post = p.id)
  order by p.created_at, p.id;
end $$;

create function ask_old_pictures() returns void
language sql security definer set search_path = public, pg_temp as $$ select ask_pictures_since('-infinity') $$;

create function acts_ask_picture() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into picture_asks (post, at) values (case when new.kind = 'edit' then new.target_act_id else new.id end, new.created_at);
  return null;
end $$;

revoke execute on function picture_day_stopped(), pictures_waiting(), ask_pictures_since(timestamptz), ask_old_pictures(), acts_ask_picture()
  from public, anon, authenticated, service_role;
revoke execute on function schedule_pictures() from public, anon, authenticated;
grant execute on function schedule_pictures() to service_role;
grant execute on function picture_words(text[]) to authenticated;

select ask_old_pictures();

-- Indexed after the back-fill, since building it holds the ledger's writers until commit.
create index model_calls_pictures_unpriced on model_calls (at) where duty = 'picture' and predicate = 'unpriced';

select schedule_pictures();

lock table public.acts in share row exclusive mode;
create trigger acts_ask_picture after insert on acts for each row
  when (new.kind in ('post', 'spin', 'update', 'edit') and new.payload ->> 'body' ilike '%[img%')
  execute function acts_ask_picture();
-- What was written while the back-fill read. An hour is far longer than any write stays open.
select ask_pictures_since(now() - interval '1 hour');
commit;
