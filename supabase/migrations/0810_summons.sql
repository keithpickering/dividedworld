-- Answers within minutes, the database (docs/plans/2026-12-29-summoned-staff-plan.md, Task 2). A job runs each minute and asks whether a persona online has a summons to answer; only then is the edge function
-- `summons` called. Until that function deploys the schedule finds none and nothing happens. No Act is touched.
--
--   1. turn_chars_since(since)   the characters of turns and of paid attempts from `since`, by their `at`: the day's budget is the last 24 hours', not the UTC day's. A pick's spend (pool_spends) is not part of
--                                it. pool_turns and pool_attempts had no index on `at`; both grow for ever and are read every minute, so each gets one (pool_attempts' over the paid rows the sum reads).
--                                pool_chars_today stays: the function deployed before this file still calls it.
--   2. sessions_awake            as 0415 wrote it, each visit also saying when it starts and ends (`startsAt`, `endsAt`): a persona's wait counts from when it came online.
--   3. pool_waiting              as 0415 wrote it, each thread also saying when the persona's latest attempt there failed (`failedAt`, else null): the run waits a few minutes before it pays to try again.
--                                pool_attempts had no index but its key, so the lookup gets one.
--      pool_waiting_rows, pool_waiting_in_thread and pool_waiting_in_board (0800, its latest) keep one rule and change together: their tag branch leaves out an answered tag before it reads the tag's Act. With 20,000
--                                tags of the wait all answered, each read took over a second; it now takes tens of milliseconds. The tick asks one of them each minute, the presence boxes the other two.
--   4. summons_tick()            whether the function is worth calling. It reads the cheapest facts first: a persona online (one index probe on staff_sessions), with a turn left in an open visit; the day's
--                                characters; then what waits, by the very read pool_waiting answers from (pool_waiting_rows), stopping at the first summons in a thread some open visit still has room in.
--                                A persona may hold two visits at once, and has room where some one of them has both (planTurns, engine/system/turns.ts). Pace and the wait after a failure are the run's own
--                                to judge: the tick may say yes a few minutes before the run finds a reply due. It is the job's alone: no role but the owner, whom pg_cron runs it as, may call it.
--   5. schedule_summons()        `kayfabb-summons`, each minute, in 0670's shape: a quiet minute records the run and sends nothing.
--   6. the numbers               the pool row takes 6 turns a thread (was 2), 10 a visit (was 4) and 4,000,000 characters (was 800,000), each only where it still holds exactly the old number; a number an admin
--                                changed stays. Where an admin keeps a visit's turns under 6, the thread takes that many, which is as far as the setting allows. A migration's write is a seed's: tuned_at is left.
--   7. settings_held             copied whole from 0785_warm_reads.sql (its latest), with `kayfabb-summons` among the jobs jobGraceMinutes may name.
--
-- A call in flight: the deployed chatter calls these functions with the same arguments and finds every field it read. Masks: every read is of public posts by characters and of the staff's own rows; none reads who
-- owns a character, a class or who reacted. Ways out: no state is added. Cost at a busy instance's scale: with nobody online, one probe; else the open visits, the day's turns by `at`, and the waiting read up to its
-- first summons.

-- ---- 1. turn_chars_since ----

create index pool_turns_at on public.pool_turns (at);
create index pool_attempts_at on public.pool_attempts (at) where paid;

create function public.turn_chars_since(since timestamptz) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select (select coalesce(sum(t.chars), 0) from pool_turns t where t.at >= turn_chars_since.since)
       + (select coalesce(sum(p.chars), 0) from pool_attempts p where p.at >= turn_chars_since.since and p.paid)
$$;
revoke all on function public.turn_chars_since(timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.turn_chars_since(timestamptz) to service_role;

-- ---- 2. sessions_awake ----

create or replace function public.sessions_awake(at timestamptz) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('staff', s.staff, 'session', s.id, 'startsAt', s.starts_at, 'endsAt', s.ends_at,
      'spent', (select count(*) from pool_turns t where t.session = s.id),
      'spentByThread', coalesce((select jsonb_object_agg(g.thread, g.n) from (select t.thread, count(*) as n from pool_turns t where t.session = s.id group by t.thread) g), '{}'::jsonb))
    order by s.starts_at, s.id), '[]'::jsonb)
  from staff_sessions s
  where s.ends_at > sessions_awake.at and s.starts_at <= sessions_awake.at
$$;

-- ---- 3. pool_waiting ----

create index pool_attempts_staff_thread on public.pool_attempts (staff, thread, at desc, id desc);

create or replace function public.pool_waiting(staff_keys text[], since timestamptz) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('staff', g.staff, 'thread', g.thread,
      'heat', coalesce((select sum(tt.count) from pool_turns t join reaction_tallies_open tt on tt.act = t.post_act where t.staff = g.staff and t.thread = g.thread), 0),
      'failedAt', (select case when p.outcome = 'failed' then p.at end from pool_attempts p where p.staff = g.staff and p.thread = g.thread order by p.at desc, p.id desc limit 1),
      'replies', g.replies) order by g.staff, g.thread), '[]'::jsonb)
  -- A reply that quotes two posts of a persona is one reply waiting on it.
  from (
    select t.staff, t.thread, t.replies
    from (select r.staff, r.thread, jsonb_agg(jsonb_build_object('act', r.act, 'author', r.author, 'at', r.at) order by r.at, r.act) as replies,
                 row_number() over (partition by r.staff order by max(r.at) desc, r.thread) as rank
          from (select w.*, row_number() over (partition by w.staff, w.thread order by w.at desc, w.act desc) as n
                from (select distinct * from pool_waiting_rows(staff_keys, since)) w) r
          where r.n <= 20 group by r.staff, r.thread) t
    where t.rank <= 12) g
$$;

-- ---- 3b. the waiting reads ----
-- The three of 0800_staff_tags_wait.sql, copied whole, the tag branch's test of pool_answered moved ahead of the Act's read. The same rule, so all three change together. Their grants stay.

CREATE OR REPLACE FUNCTION public.pool_waiting_rows(staff_keys text[], since timestamp with time zone)
 RETURNS TABLE(staff text, thread uuid, act uuid, author uuid, at timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select p.id, p.thread from acts p
    where p.character = c.id and p.kind = 'post'
      and p.created_at >= pool_waiting_rows.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
    union all
    select p.id, p.thread from acts p
    where p.character = c.id and p.kind = 'spin' and p.seq = 1
      and p.created_at >= pool_waiting_rows.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
  ) mine
  cross join lateral (
    -- Every filter that makes a reply waiting is inside, before the cap, so the cap is the newest 200 waiting replies to a post. q.at is the reply's own time: post_quotes_quoted_at bounds and orders the read.
    -- One row for each (persona's post, reply) pair, not made distinct: the presence box asks `exists` of this and must stop at the first row, which a distinct would not let it do.
    select x.id, x.thread, x.character, x.created_at from post_quotes q
    -- Behind `offset 0` the reply and its writer are each read by key: on stale statistics a plain join started from every post of the thread, or every player's character, and probed each.
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind from acts y join characters w on w.id = y.character and w.staff is null where y.id = q.act offset 0) x
    where q.quoted = mine.id and q.at >= pool_waiting_rows.since and x.thread = mine.thread and x.kind = 'post'
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_answered a where a.reply = x.id and a.staff = c.staff)
      -- A reply a failed turn gave up on: refused once by the provider, or rejected twice (record_turn_attempt, 0419). A failed (transport or database) attempt leaves it waiting.
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      -- A thread that takes no post from the persona now is not listed: under a run each minute, an answer the write then refused would be paid for again and again.
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by q.at desc, q.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_rows.staff_keys) and c.staff_kind = 'persona'
    -- Public: the persona's post is not under a live author veil (a veiled reply was left out above, and is named nowhere).
    and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = mine.id)
  union all
  -- The tags (persona_tags): the same filters as the replies above, for the persona tagged whether or not it has posted in the thread. A post that also quotes it is listed by both, with the same values.
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select x.id, x.thread, x.character, x.created_at
    -- The tags first, newest first off their index, behind `offset 0`: then each Act by its key, and only until the cap is full.
    -- A tag already answered is left out here, by the tag's own act, before its Act is read: a persona that has answered everything read every tag's Act to learn it.
    from (select g.act, g.at from persona_tags g where g.tagged = c.id and g.at >= pool_waiting_rows.since and not exists (select 1 from pool_answered a where a.reply = g.act and a.staff = c.staff) order by g.at desc, g.act desc offset 0) g
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind, y.seq from acts y join characters w on w.id = y.character and w.staff is null where y.id = g.act offset 0) x
    where (x.kind = 'post' or x.kind = 'spin' and x.seq = 1)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by g.at desc, g.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_rows.staff_keys) and c.staff_kind = 'persona'
$function$;

CREATE OR REPLACE FUNCTION public.pool_waiting_in_thread(in_thread uuid, staff_keys text[], since timestamp with time zone)
 RETURNS TABLE(staff text, thread uuid, act uuid, author uuid, at timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select p.id, p.thread from acts p
    where p.character = c.id and p.kind = 'post'
      and p.thread = pool_waiting_in_thread.in_thread
      and p.created_at >= pool_waiting_in_thread.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
    union all
    select p.id, p.thread from acts p
    where p.character = c.id and p.kind = 'spin' and p.seq = 1
      and p.thread = pool_waiting_in_thread.in_thread
      and p.created_at >= pool_waiting_in_thread.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
  ) mine
  cross join lateral (
    -- Every filter that makes a reply waiting is inside, before the cap, so the cap is the newest 200 waiting replies to a post. q.at is the reply's own time: post_quotes_quoted_at bounds and orders the read.
    -- One row for each (persona's post, reply) pair, not made distinct: the presence box asks `exists` of this and must stop at the first row, which a distinct would not let it do.
    select x.id, x.thread, x.character, x.created_at from post_quotes q
    -- Behind `offset 0` the reply and its writer are each read by key: on stale statistics a plain join started from every post of the thread, or every player's character, and probed each.
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind from acts y join characters w on w.id = y.character and w.staff is null where y.id = q.act offset 0) x
    where q.quoted = mine.id and q.at >= pool_waiting_in_thread.since and x.thread = mine.thread and x.kind = 'post'
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_answered a where a.reply = x.id and a.staff = c.staff)
      -- A reply a failed turn gave up on: refused once by the provider, or rejected twice (record_turn_attempt, 0419). A failed (transport or database) attempt leaves it waiting.
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      -- A thread that takes no post from the persona now is not listed: under a run each minute, an answer the write then refused would be paid for again and again.
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by q.at desc, q.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_thread.staff_keys) and c.staff_kind = 'persona'
    -- Public: the persona's post is not under a live author veil (a veiled reply was left out above, and is named nowhere).
    and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = mine.id)
  union all
  -- The tags (persona_tags): the same filters as the replies above, for the persona tagged whether or not it has posted in the thread. A post that also quotes it is listed by both, with the same values.
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select x.id, x.thread, x.character, x.created_at
    -- The tags first, newest first off their index, behind `offset 0`: then each Act by its key, and only until the cap is full.
    -- A tag already answered is left out here, by the tag's own act, before its Act is read: a persona that has answered everything read every tag's Act to learn it.
    from (select g.act, g.at from persona_tags g where g.tagged = c.id and g.at >= pool_waiting_in_thread.since and g.thread = pool_waiting_in_thread.in_thread and not exists (select 1 from pool_answered a where a.reply = g.act and a.staff = c.staff) order by g.at desc, g.act desc offset 0) g
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind, y.seq from acts y join characters w on w.id = y.character and w.staff is null where y.id = g.act offset 0) x
    where (x.kind = 'post' or x.kind = 'spin' and x.seq = 1)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by g.at desc, g.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_thread.staff_keys) and c.staff_kind = 'persona'
$function$;

CREATE OR REPLACE FUNCTION public.pool_waiting_in_board(in_board uuid, staff_keys text[], since timestamp with time zone)
 RETURNS TABLE(staff text, thread uuid, act uuid, author uuid, at timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select p.id, p.thread from acts p
    join threads pt on pt.id = p.thread and pt.board = pool_waiting_in_board.in_board
    where p.character = c.id and p.kind = 'post'
      and p.created_at >= pool_waiting_in_board.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
    union all
    select p.id, p.thread from acts p
    join threads pt on pt.id = p.thread and pt.board = pool_waiting_in_board.in_board
    where p.character = c.id and p.kind = 'spin' and p.seq = 1
      and p.created_at >= pool_waiting_in_board.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
  ) mine
  cross join lateral (
    -- Every filter that makes a reply waiting is inside, before the cap, so the cap is the newest 200 waiting replies to a post. q.at is the reply's own time: post_quotes_quoted_at bounds and orders the read.
    -- One row for each (persona's post, reply) pair, not made distinct: the presence box asks `exists` of this and must stop at the first row, which a distinct would not let it do.
    select x.id, x.thread, x.character, x.created_at from post_quotes q
    -- Behind `offset 0` the reply and its writer are each read by key: on stale statistics a plain join started from every post of the thread, or every player's character, and probed each.
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind from acts y join characters w on w.id = y.character and w.staff is null where y.id = q.act offset 0) x
    where q.quoted = mine.id and q.at >= pool_waiting_in_board.since and x.thread = mine.thread and x.kind = 'post'
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_answered a where a.reply = x.id and a.staff = c.staff)
      -- A reply a failed turn gave up on: refused once by the provider, or rejected twice (record_turn_attempt, 0419). A failed (transport or database) attempt leaves it waiting.
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      -- A thread that takes no post from the persona now is not listed: under a run each minute, an answer the write then refused would be paid for again and again.
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by q.at desc, q.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_board.staff_keys) and c.staff_kind = 'persona'
    -- Public: the persona's post is not under a live author veil (a veiled reply was left out above, and is named nowhere).
    and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = mine.id)
  union all
  -- The tags (persona_tags): the same filters as the replies above, for the persona tagged whether or not it has posted in the thread. A post that also quotes it is listed by both, with the same values.
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select x.id, x.thread, x.character, x.created_at
    -- The tags first, newest first off their index, behind `offset 0`: then each Act by its key, and only until the cap is full.
    -- A tag already answered is left out here, by the tag's own act, before its Act is read: a persona that has answered everything read every tag's Act to learn it.
    from (select g.act, g.at from persona_tags g join threads bt on bt.id = g.thread and bt.board = pool_waiting_in_board.in_board where g.tagged = c.id and g.at >= pool_waiting_in_board.since and not exists (select 1 from pool_answered a where a.reply = g.act and a.staff = c.staff) order by g.at desc, g.act desc offset 0) g
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind, y.seq from acts y join characters w on w.id = y.character and w.staff is null where y.id = g.act offset 0) x
    where (x.kind = 'post' or x.kind = 'spin' and x.seq = 1)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by g.at desc, g.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_board.staff_keys) and c.staff_kind = 'persona'
$function$;

-- ---- 4. summons_tick ----

create function public.summons_tick() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  pool jsonb;
  visits bigint[];
  keys text[];
begin
  if not exists (select 1 from staff_sessions s where s.ends_at > now() and s.starts_at <= now()) then return false; end if;
  select g.value into pool from settings g where g.key = 'pool';
  if pool is null then return false; end if;
  -- The open visits with a turn left, of personas holding a posting office.
  select array_agg(s.id), array_agg(distinct s.staff) into visits, keys
  from staff_sessions s join staff_office_now o on o.staff = s.staff and o.office in ('boss', 'mod', 'member')
  where s.ends_at > now() and s.starts_at <= now()
    and (select count(*) from pool_turns t where t.session = s.id) < (pool -> 'turns' ->> 'perSession')::integer;
  if visits is null then return false; end if;
  if turn_chars_since(now() - interval '24 hours') >= (pool ->> 'charsPerDay')::bigint then return false; end if;
  -- `exists` stops at the first summons the waiting read gives that has room.
  return exists (
    select 1 from pool_waiting_rows(keys, now() - coalesce((pool -> 'turns' ->> 'waitHours')::integer, 48) * interval '1 hour') w
    where exists (select 1 from staff_sessions s where s.id = any (visits) and s.staff = w.staff
                  and (select count(*) from pool_turns t where t.session = s.id and t.thread = w.thread) < (pool -> 'turns' ->> 'perThread')::integer));
end $$;
revoke all on function public.summons_tick() from public, anon, authenticated, service_role;

-- ---- 5. schedule_summons ----

create function public.schedule_summons() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  id bigint;
begin
  id := cron.schedule('kayfabb-summons', '* * * * *', $job$
    with idle as materialized (select public.record_job_run('kayfabb-summons') where not public.summons_tick())
    select net.http_post(
      url := s.base || '/functions/v1/summons',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', s.secret),
      body := jsonb_build_object('slot', date_trunc('minute', now())),
      timeout_milliseconds := 150000
    )
    from (
      select (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_functions_url') as base,
             (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_jobs_key') as secret
      where not exists (select 1 from idle)
      offset 0
    ) s
    where s.base is not null and s.secret is not null
  $job$);
  perform note_job_scheduled('kayfabb-summons');
  return id;
end $$;
revoke all on function public.schedule_summons() from public, anon, authenticated;
grant execute on function public.schedule_summons() to service_role;

-- ---- 7. settings_held ----

CREATE OR REPLACE FUNCTION public.settings_held()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v jsonb := new.value;
  why text;
  shape text;
  phase text;
  pkey text;
  kinds text[] := array['quote', 'cardOnYours', 'trapStruck', 'trapSprang', 'hint', 'ruling', 'settlement', 'followed', 'update', 'seasonNews', 'cardEnded', 'framed', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct', 'mention', 'tradeTaken', 'tradeExpired', 'tradeClosed'];
begin
  why := case new.key
    when 'walletCap' then case when not setting_whole(v, 1) then 'a whole number of hundredths, at least 1' end
    when 'vote' then case when not setting_whole(v, 1) then 'a whole number of hundredths, at least 1' end
    when 'halving' then case when not coalesce(jsonb_typeof(v) = 'number' and setting_positive(v) and (v #>> '{}')::numeric <= 1, false)
      then 'a fraction above 0 and at most 1' end
    when 'revealPerk' then case when not coalesce(jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 0 and 1, false) then 'a number from 0 to 1' end
    -- How many days a post's debate is followed (0391): a whole number of days, at least 1 and at most 365 (as digestBoardDays and movedStubDays are), so the `::integer` and the interval the inputs build from it cannot overflow.
    when 'debateDays' then case when not setting_whole(v, 1, 365) then 'a whole number of days, at least 1 and at most 365' end
    when 'reactionCap' then case when not setting_whole(v, 1) then 'a whole number, at least 1' end
    when 'postEffects' then case when not setting_whole(v, 1, 16) then 'a whole number of effects, at least 1 and at most 16' end
    when 'crowdPayEach' then case when not setting_whole(v, 0) then 'a whole number of hundredths, at least 0' end
    when 'crowdFloor' then case when not setting_whole(v, 0) then 'a whole number of hundredths, at least 0' end
    when 'crowdPayMost' then case when not setting_whole(v, 1) then 'a whole number, at least 1' end
    when 'warmConnections' then case when not setting_whole(v, 0, 10) then 'a whole number from 0 to 10' end
    when 'charactersPerPlayer' then case when not setting_whole(v, 1) then 'a whole number, at least 1' end
    when 'settlementCron' then case when not setting_cron(v) then 'a five-field cron expression, each field inside its range' end
    when 'viewCountCron' then case when not setting_cron(v) then 'a five-field cron expression, each field inside its range' end
    when 'meetingCron' then case when not setting_cron(v) then 'a five-field cron expression, each field inside its range' end
    -- The spans the earlier triggers hold, but let through with a field missing.
    when 'settlementLength' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'seasonLength' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'turnCooldown' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'inviteLifetime' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'setLasts' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'editGrace' then case when not setting_span(v, array['minute', 'day', 'week', 'month']) then 'a span: a unit of minute, day, week or month and a whole count from 1 to 1000' end
    when 'presenceWindow' then case when not setting_span(v, array['minute', 'day', 'week', 'month']) then 'a span: a unit of minute, day, week or month and a whole count from 1 to 1000' end
    when 'registrationMode' then case when v not in ('"open"', '"invite"', '"closed"') then '"open", "invite" or "closed"' end
    when 'postMaxLength' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'pollOptionsMax' then case when not setting_whole(v, 2, 100) then 'a whole number of options, at least 2 and at most 100' end
    when 'pollQuestionMax' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'pollOptionMax' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'pollLastsMin' then case when not setting_span(v, array['hour', 'day', 'week', 'month']) then 'a span: a unit of hour, day, week or month and a whole count from 1 to 1000' end
    when 'pollLastsMax' then case when not setting_span(v, array['hour', 'day', 'week', 'month']) then 'a span: a unit of hour, day, week or month and a whole count from 1 to 1000' end
    when 'titleMaxLength' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'postsPerPage' then case when not setting_whole(v, 1) then 'a whole number of posts, at least 1' end
    when 'hotReplies' then case when not setting_whole(v, 1) then 'a whole number of replies, at least 1' end
    when 'presenceNames' then case when not setting_whole(v, 1) then 'a whole number of names, at least 1' end
    when 'presencePollSeconds' then case when not setting_whole(v, 10, 300) then 'a whole number of seconds from 10 to 300' end
    when 'cardSettings' then case when not setting_named_numbers(v) then 'an object of named numbers' end
    when 'systemEnabled' then case when jsonb_typeof(v) is distinct from 'boolean' then 'true or false' end
    when 'oldVoice' then case when jsonb_typeof(v) is distinct from 'boolean' then 'true or false' end
    when 'cardWriteSettleSeconds' then case when not setting_whole(v, 0, 600) then 'a whole number of seconds, at least 0 and at most 600' end
    -- The old voice's window (§4 of docs/plans/2026-11-12-old-voice-window-design.md), in the words engine/rules/instance.ts gives each.
    when 'oldVoiceWindow' then case when not setting_whole(v, 64, 1000000) then 'a whole number of tokens from 64 to 1,000,000' end
    when 'oldVoiceTokenizer' then case when v not in ('"gpt2"', '"bytes"') then '"gpt2" or "bytes"' end
    when 'oldVoicePromptFloor' then case when not setting_whole(v, 1) then 'a whole number of tokens, at least 1' end
    when 'cardWriteFullShare' then case when not coalesce(case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric between 0 and 1 end, false) then 'a number from 0 to 1' end
    when 'cardWriteTopUps' then case when not setting_whole(v, 0, 5) then 'a whole number from 0 to 5' end
    when 'cardWritePieceTokens' then case when not setting_whole(v, 16, 256) then 'a whole number of tokens from 16 to 256' end
    when 'cardWriteQuietSeconds' then case when not setting_whole(v, 60, 3600) then 'a whole number of seconds from 60 to 3600' end
    when 'hints' then case when not coalesce(jsonb_typeof(v) = 'object'
        and setting_whole(v -> 'least', 1)
        and jsonb_typeof(v -> 'share') = 'number' and (v ->> 'share')::numeric > 0.5 and (v ->> 'share')::numeric <= 1
        and jsonb_typeof(v -> 'split') = 'number' and setting_positive(v -> 'split') and (v ->> 'split')::numeric <= 0.5
        and setting_span(v -> 'window', array['minute', 'day', 'week', 'month']), false)
      then 'an object giving least (a whole number of reactions, at least 1), share (above 0.5, at most 1), split (above 0, at most 0.5) and window (a span: a unit of minute, day, week or month and a whole count from 1 to 1000)' end
    when 'toastDefaults' then case when not coalesce(jsonb_typeof(v) = 'array'
        and not exists (select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) <> 'string' or (e #>> '{}') <> all (kinds))
        and (select count(*) = count(distinct e) from jsonb_array_elements(v) e), false)
      then 'a list of the kinds of alert that toast (' || array_to_string(kinds, ', ') || '), each named once' end
    when 'phases' then null  -- below: it needs a loop
    when 'inheritanceGraceDays' then case when not setting_whole(v, 0) then 'a whole number of days, at least 0' end
    when 'rosterRecentExcluded' then case when not setting_whole(v, 0) then 'a whole number of Bosses, at least 0' end
    when 'structuralHoldHours' then case when not setting_whole(v, 1) then 'a whole number of hours, at least 1' end
    when 'microEventDailyCalls' then case when not setting_whole(v, 0) then 'a whole number of calls, at least 0' end
    when 'digestThreads' then case when not setting_whole(v, 1, 25) then 'a whole number of threads, at least 1 and at most 25' end
    when 'digestExcerpts' then case when not setting_whole(v, 1, 20) then 'a whole number of posts, at least 1 and at most 20' end
    -- How many conversations with waiting replies the digest shows a pool persona (0415): a whole number from 0 to 12, as DIGEST_MOST.conversations holds.
    when 'digestConversations' then case when not setting_whole(v, 0, 12) then 'a whole number of conversations, at least 0 and at most 12' end
    -- The digest's per-day lists and the standouts' span (0433, docs/plans/2026-11-25-digest-sees-the-board-design.md, section 4): a whole number of each per day of the window, from 1 to DIGEST_MOST's ceiling,
    -- and the span in days of the standouts, from 1 to 30 (DIGEST_MOST.standoutDays); the instance's values are held by engine/rules/instance.ts too.
    when 'digestPolls' then case when not setting_whole(v, 1, 20) then 'a whole number of polls, at least 1 and at most 20' end
    when 'digestSpins' then case when not setting_whole(v, 1, 20) then 'a whole number of spun threads, at least 1 and at most 20' end
    when 'digestPlays' then case when not setting_whole(v, 1, 20) then 'a whole number of plays, at least 1 and at most 20' end
    when 'digestStandoutDays' then case when not setting_whole(v, 1, 30) then 'a whole number of days, at least 1 and at most 30' end
    when 'digestBoards' then case when not setting_whole(v, 1, 30) then 'a whole number of boards, at least 1 and at most 30' end
    when 'digestBoardDays' then case when not setting_whole(v, 1, 365) then 'a whole number of days, at least 1 and at most 365' end
    when 'movedStubDays' then case when not setting_whole(v, 1, 365) then 'a whole number of days, at least 1 and at most 365' end
    when 'bundleMostParts' then case when not setting_whole(v, 1, 16) then 'a whole number of parts, at least 1 and at most 16' end
    when 'bundleAuthoredMostParts' then case when not setting_whole(v, 1, 16) then 'a whole number of parts, at least 1 and at most 16' end
    when 'farewellWindowHours' then case when not setting_whole(v, 1, 720) then 'a whole number of hours, at least 1 and at most 720' end
    -- How long a meeting's talking point is read by a persona's posts (0465): whole hours from 1 to 168.
    when 'talkingPointsHours' then case when not setting_whole(v, 1, 168) then 'a whole number of hours, at least 1 and at most 168' end
    -- The most days between two meetings (the staff recap design, section 8): a whole number from 1 to 7, CATCH_UP_DAYS.
    when 'meetingFloorDays' then case when not setting_whole(v, 1, 7) then 'a whole number of days, at least 1 and at most 7' end
    when 'digestExcerptChars' then case when not setting_whole(v, 1, 1000) then 'a whole number of characters, at least 1 and at most 1000' end
    when 'memoryOpinions' then case when not setting_whole(v, 1) then 'a whole number of opinions, at least 1' end
    when 'memoryGrudges' then case when not setting_whole(v, 1) then 'a whole number of grudges, at least 1' end
    when 'memoryWheelhouse' then case when not setting_whole(v, 1) then 'a whole number of subjects, at least 1' end
    when 'memoryRealWorld' then case when not setting_whole(v, 1) then 'a whole number of subjects, at least 1' end
    when 'boardNameMaxLength' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'moveExpiryMostDays' then case when not setting_whole(v, 1) then 'a whole number of days, at least 1' end
    when 'moveExpiryLeastHours' then case when not setting_whole(v, 1) then 'a whole number of hours, at least 1' end
    when 'demandCheckMinutes' then case when not setting_whole(v, 1, 1440) then 'a whole number of minutes, at least 1 and at most 1440' end
    when 'demandChecksPerTick' then case when not setting_whole(v, 1, 1000) then 'a whole number of moves, at least 1 and at most 1000' end
    when 'searchLanguage' then case when not coalesce(jsonb_typeof(v) = 'string' and exists (select 1 from pg_ts_config c where c.cfgname = v #>> '{}'), false)
      then 'the name of a text search configuration this database holds (english or simple, for example)' end
    when 'searchRankPool' then case when not setting_whole(v, 100, 100000) then 'a whole number of matches from 100 to 100,000' end
    -- The staff's own stock lines and what is owed (0445, docs/plans/2026-11-25-persona-lines-design.md, sections 1.2 and 1.5): personaLines is held by setting_personalines, and owedLines gives the grace, the day's cap and a run's cap.
    when 'personaLines' then case when not setting_personalines(v) then 'an object of objects, each key of a persona''s set holding a non-empty list of non-blank lines' end
    when 'owedLines' then case when not coalesce(jsonb_typeof(v) = 'object' and setting_whole(v -> 'graceMinutes', 1, 1440) and setting_whole(v -> 'perDay', 0, 10000) and setting_whole(v -> 'perRun', 1, 200), false)
      then 'an object giving graceMinutes (a whole number of minutes from 1 to 1440), perDay (a whole number from 0 to 10000) and perRun (a whole number from 1 to 200)' end
    -- The Trading Post (0483): offerHours, openMost, linesMost and copiesMost, each a whole number in its bound, and no other field (engine/rules/instance.ts tradingRule says the same).
    when 'trading' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['offerHours', 'openMost', 'linesMost', 'copiesMost']))
        and setting_whole(v -> 'offerHours', 1, 720) and setting_whole(v -> 'openMost', 1, 50) and setting_whole(v -> 'linesMost', 1, 20) and setting_whole(v -> 'copiesMost', 1, 500), false)
      then 'an object giving offerHours (how long an offer stays open, a whole number of hours from 1 to 720), openMost (the most offers one account holds open, 1 to 50), linesMost (the most lines on a side, 1 to 20) and copiesMost (the most copies on a side, 1 to 500), and no other field' end
    -- The Pound (0515): letterPrice, fileHours, staleHours, lettersMost and rulingsPerDay, each a whole number in its bound, and no other field (engine/rules/instance.ts poundRule says the same).
    when 'pound' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['letterPrice', 'fileHours', 'staleHours', 'lettersMost', 'rulingsPerDay']))
        and setting_whole(v -> 'letterPrice', 1, 10000) and setting_whole(v -> 'fileHours', 1, 720) and setting_whole(v -> 'staleHours', 1, 720)
        and setting_whole(v -> 'lettersMost', 2, 20) and setting_whole(v -> 'rulingsPerDay', 0, 1000), false)
      then 'an object giving letterPrice (what a letter costs, in hundredths, a whole number from 1 to 10000), fileHours (how long a file takes letters, 1 to 720), staleHours (how long a closed file waits for its ruling, 1 to 720), lettersMost (the most letters a file holds, 2 to 20) and rulingsPerDay (the most rulings in a day, 0 to 1000), and no other field' end
    -- The Pound's waits (0550): an object of takeBack and giveUp, each left out or a span of hours, days or weeks, at most 60 days long, and no other field (engine/rules/instance.ts poundWaitsRule says the same).
    when 'poundWaits' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_each(v) e where e.key <> all (array['takeBack', 'giveUp']) or not (setting_span(e.value, array['hour', 'day', 'week'])
          and setting_whole(e.value -> 'count', 1, case e.value ->> 'unit' when 'hour' then 1000 when 'day' then 60 when 'week' then 8 end))), false)
      then 'an object giving takeBack (how long after a character is given up before its player can take it back) and giveUp (how long after it comes out of the Pound before it can be given up), each left out or a span: a unit of hour, day or week and a whole count of at least 1, at most 1000 hours, 60 days or 8 weeks, and no other field' end
    -- The Aura multiplier (0688): exactly reactionsPerPost, days, typicalPosts, least and most, each in its bounds, least and most each a multiple of 0.05 (engine/rules/instance.ts auraMultiplierRule says the same). The casts wait behind the types.
    when 'auraMultiplier' then case when not coalesce(case when jsonb_typeof(v) = 'object' and jsonb_typeof(v -> 'reactionsPerPost') = 'number'
          and jsonb_typeof(v -> 'least') = 'number' and jsonb_typeof(v -> 'most') = 'number'
        then not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['reactionsPerPost', 'days', 'typicalPosts', 'least', 'most']))
          and setting_positive(v -> 'reactionsPerPost') and (v ->> 'reactionsPerPost')::numeric <= 100
          and setting_whole(v -> 'days', 1, 90) and setting_whole(v -> 'typicalPosts', 1, 1000)
          and (v ->> 'least')::numeric between 0.05 and 1 and (v ->> 'least')::numeric % 0.05 = 0
          and (v ->> 'most')::numeric between 1 and 10 and (v ->> 'most')::numeric % 0.05 = 0 end, false)
      then 'an object giving reactionsPerPost (the average reactions a post at which the multiplier is 1, above 0 and at most 100), days (how many days are averaged, a whole number from 1 to 90), typicalPosts (how many posts at that average are mixed in, a whole number from 1 to 1000), least (a multiple of 0.05 from 0.05 to 1) and most (a multiple of 0.05 from 1 to 10), and no other field' end
    -- Job health (0450): some of the scheduled jobs, each a grace of whole minutes from 1 to 1440; a job left out keeps its default.
    when 'jobGraceMinutes' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_each(v) e where e.key <> all (array['kayfabb-settle', 'kayfabb-meet', 'kayfabb-chatter', 'kayfabb-staff', 'kayfabb-summons', 'kayfabb-write', 'kayfabb-mail', 'kayfabb-conceal', 'kayfabb-system-tick', 'kayfabb-search-rebuild', 'kayfabb-trade-expiry', 'kayfabb-view-counts', 'kayfabb-outbox', 'kayfabb-requests', 'kayfabb-log-check', 'kayfabb-warm-reads']) or not setting_whole(e.value, 1, 1440)), false)
      then 'an object giving some of the jobs (kayfabb-settle, kayfabb-meet, kayfabb-chatter, kayfabb-staff, kayfabb-summons, kayfabb-write, kayfabb-mail, kayfabb-conceal, kayfabb-system-tick, kayfabb-search-rebuild, kayfabb-trade-expiry, kayfabb-view-counts, kayfabb-outbox, kayfabb-requests, kayfabb-log-check, kayfabb-warm-reads), each a grace of a whole number of minutes from 1 to 1440' end
    when 'pool' then setting_pool(v)
    when 'modBots' then setting_modbots(v)
    -- How long a conferred request waits for a meeting, and how many a meeting reads (0424): setting_staffrequests.
    when 'staffRequests' then setting_staffrequests(v)
    when 'warnBar' then setting_warnbar(v)
    when 'pronouns' then case when not pronouns_hold(pronouns_lowered(v)) then 'an object of five words of 1 to 12 letters each (an apostrophe or a hyphen between two letters is allowed) and a plural, true or false' end
    when 'apology' then setting_apology(v)
    when 'conduct' then setting_conduct(v)
    when 'conductVersion' then case when not setting_whole(v, 1) then 'a whole number, at least 1 (the version of the code of conduct)' end
    when 'conductSections' then case when not coalesce(jsonb_typeof(v) = 'array'
        and not exists (select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) is distinct from 'string' or btrim(e #>> '{}', E' \t\n\r\f\v') = ''), false)
      then 'an array of section keys, each a non-blank string' end
    when 'cosmetics' then setting_cosmetics(v)
    -- The pack an account's first character is given (0377): the key of a pack, or null for none. That it names a fixed pack of the instance is the instance check's (engine/rules/instance.ts) and
    -- welcome_pack_kind's: a name that is no fixed pack grants nothing.
    when 'startingPack' then case when not (jsonb_typeof(v) = 'null' or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}', E' \t\n\r\f\v') <> '')) then 'the key of a fixed pack, or null for none' end
    when 'modelTiers' then case when not coalesce(jsonb_typeof(v) = 'object'
        and jsonb_typeof(v -> 'strong') = 'string' and btrim(v ->> 'strong', E' \t\n\r\f\v') <> ''
        and jsonb_typeof(v -> 'steady') = 'string' and btrim(v ->> 'steady', E' \t\n\r\f\v') <> ''
        and jsonb_typeof(v -> 'light') = 'string' and btrim(v ->> 'light', E' \t\n\r\f\v') <> '', false)
      then 'an object naming a model id for "strong", for "steady" and for "light"' end
    -- A persona's daily recap (the staff recap design, sections 1, 4 and 7; engine/rules/instance.ts recapRule, in the same words): each factor a number above 1, every other field a whole number, at least 1, with the ceilings.
    when 'recap' then case when not coalesce(jsonb_typeof(v) = 'object'
        and jsonb_typeof(v -> 'pivotalSiteFactor') = 'number' and (v ->> 'pivotalSiteFactor')::numeric > 1
        and jsonb_typeof(v -> 'pivotalCrowdFactor') = 'number' and (v ->> 'pivotalCrowdFactor')::numeric > 1
        and setting_whole(v -> 'pivotalCrowdLeast', 1) and setting_whole(v -> 'diaryDays', 1, 30) and setting_whole(v -> 'itemsMost', 1, 12)
        and setting_whole(v -> 'looseEndsMost', 1, 8) and setting_whole(v -> 'changesMost', 1, 10) and setting_whole(v -> 'looseEndDays', 1, 30)
        and setting_whole(v -> 'threadsMost', 1) and setting_whole(v -> 'postsMost', 1) and setting_whole(v -> 'repliesMost', 1), false)
      then 'an object of pivotalSiteFactor and pivotalCrowdFactor, each a number above 1, and of pivotalCrowdLeast, diaryDays, itemsMost, looseEndsMost, changesMost, looseEndDays, threadsMost, postsMost and repliesMost, each a whole number, at least 1 (diaryDays and looseEndDays at most 30, itemsMost at most 12, looseEndsMost at most 8, changesMost at most 10)' end
    -- The Door (the one-account plan, Task 3; engine/rules/instance.ts doorRule, in the same words): every field given, none beyond them.
    when 'door' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['ipHeader', 'perIp', 'perAddress', 'minSeconds', 'throwaway']))
        and (v -> 'ipHeader' = 'null'::jsonb or (jsonb_typeof(v -> 'ipHeader') = 'string' and (v ->> 'ipHeader') ~ '^[a-z0-9-]{1,64}$'))
        and setting_whole(v -> 'perIp', 1, 1000) and setting_whole(v -> 'perAddress', 1, 1000)
        and setting_whole(v -> 'minSeconds', 0, 60) and jsonb_typeof(v -> 'throwaway') = 'boolean', false)
      then 'an object giving ipHeader (null, or a header name of 1 to 64 lowercase letters, digits and hyphens), perIp and perAddress (whole numbers from 1 to 1000), minSeconds (a whole number from 0 to 60) and throwaway (true or false)' end
    -- The link signals (engine/rules/instance.ts linkSignalsRule): the votes a link needs, the days they are counted over, the share one author must hold, and the days a network is remembered.
    when 'linkSignals' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['votes', 'days', 'share', 'networkDays']))
        and setting_whole(v -> 'votes', 1, 10000) and setting_whole(v -> 'days', 1, 365) and setting_whole(v -> 'networkDays', 1, 365)
        and jsonb_typeof(v -> 'share') = 'number' and (v ->> 'share')::numeric > 0 and (v ->> 'share')::numeric <= 1, false)
      then 'an object giving votes (a whole number from 1 to 10000), days and networkDays (whole numbers from 1 to 365) and share (a number above 0 and at most 1)' end
    else null
  end;
  if new.key = 'phases' then
    shape := 'an object of honeymoon, reign and meltdown, each holding its numbers (honeymoon and meltdown also their days) as whole numbers, at least 1';
    if jsonb_typeof(v) <> 'object' then raise exception 'phases is %', shape using errcode = '23514'; end if;
    foreach phase in array array['honeymoon', 'reign', 'meltdown'] loop
      if jsonb_typeof(v -> phase) is distinct from 'object' then raise exception 'phases is %; "%" is missing', shape, phase using errcode = '23514'; end if;
      foreach pkey in array case when phase = 'reign' then array['weeklyMoves', 'bankCap', 'moveExpiryMostDays']
                                 else array['days', 'weeklyMoves', 'bankCap', 'moveExpiryMostDays'] end loop
        if not setting_whole(v -> phase -> pkey, 1) then raise exception 'phases is %; "%.%" is not', shape, phase, pkey using errcode = '23514'; end if;
      end loop;
      select k into pkey from jsonb_object_keys(v -> phase) k
        where k <> all (case when phase = 'reign' then array['weeklyMoves', 'bankCap', 'moveExpiryMostDays']
                             else array['days', 'weeklyMoves', 'bankCap', 'moveExpiryMostDays'] end) limit 1;
      if pkey is not null then raise exception 'phases is %; "%.%" is not a number a phase holds', shape, phase, pkey using errcode = '23514'; end if;
    end loop;
  end if;
  -- The least a poll may last is held against the most, whichever is written (the other's row is read as it stands; a row that is not a span is that row's own refusal, never this one).
  if why is null and new.key = 'pollLastsMin' and setting_span((select g.value from settings g where g.key = 'pollLastsMax'), array['hour', 'day', 'week', 'month'])
     and span_interval(v) > span_interval((select g.value from settings g where g.key = 'pollLastsMax')) then
    why := 'a span no longer than pollLastsMax';
  end if;
  if why is null and new.key = 'pollLastsMax' and setting_span((select g.value from settings g where g.key = 'pollLastsMin'), array['hour', 'day', 'week', 'month'])
     and span_interval(v) < span_interval((select g.value from settings g where g.key = 'pollLastsMin')) then
    why := 'a span no shorter than pollLastsMin';
  end if;
  if why is not null then raise exception '% is %', new.key, why using errcode = '23514'; end if;
  return new;
end $function$;


-- ---- 6. the numbers ----

do $$
declare
  was text := current_setting('kayfabb.seeding', true);
  v jsonb;
  made jsonb;
begin
  select g.value into v from public.settings g where g.key = 'pool' for update;
  made := v;
  if v #> '{turns,perSession}' = '4'::jsonb then made := jsonb_set(made, '{turns,perSession}', '10'); end if;
  if v #> '{turns,perThread}' = '2'::jsonb then
    made := jsonb_set(made, '{turns,perThread}', to_jsonb(least(6, (made #>> '{turns,perSession}')::integer)));
  end if;
  if v -> 'charsPerDay' = '800000'::jsonb then made := jsonb_set(made, '{charsPerDay}', '4000000'); end if;
  if made is distinct from v then
    perform set_config('kayfabb.seeding', 'on', true);
    update public.settings set value = made where key = 'pool';
    perform set_config('kayfabb.seeding', coalesce(nullif(was, ''), 'off'), true);
  end if;
end $$;

select public.schedule_summons();
