-- The job that keeps the pool's connections warm (docs/plans/2026-12-28-first-arrival-design.md, section 4).
--
-- A new connection plans every statement of the pages a visit reads, which takes many times as long as a warm one. Each minute `kayfabb-warm-reads` calls what a visit
-- calls, once on each connection to keep, twice, 30 seconds apart. The setting `warmConnections` (0775) says how many; 0, or no setting, is off.
--   * warm_reads      what one ping runs: the pages' reads, as an admin, and then the job's heartbeat. Invoker, since a role cannot be set inside a definer.
--   * send_warm_pings the pings: one request to the Data API for each connection, with the Vault secrets the other jobs use (0490).
--   * keep_warm       the job's procedure: a round, a commit, a wait, a round.
--   * settings_held   copied whole from 0775_warm_connections_setting.sql (its latest), with `kayfabb-warm-reads` among the jobs jobGraceMinutes may name.

-- ---- warm_reads ----
-- The reads are planned for the role `authenticated`: a kept plan that row security shapes is planned again for another role, so a ping run as the service role would
-- warm nobody's page. Everything set here lasts only for the transaction, so the pooled connection keeps no account and no role; a read that throws undoes both, and
-- records no run. An instance with no admin, or no post, still records a run: the job ran, and there is nothing (or less) to warm.
create function public.warm_reads() returns void
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  who uuid;
  latest uuid;
  slug text;
  cards text[];
  role_was text := current_setting('role');
  claims_were text := current_setting('request.jwt.claims', true);
begin
  select a.account into who from public.admins a order by a.account limit 1;
  if who is not null then
    -- The newest post, a step or so down acts_posts_by_time (0325), and its thread's board: the pages a visitor is likeliest to want. The Updates thread is passed
    -- over: thread_page answers it as a thread that is not there, so its ping would warm no thread's page until somebody posted elsewhere.
    select t.id, b.slug into latest, slug
    from (
      select p.thread from public.acts p
      where p.kind = 'post' and p.thread is distinct from (select (u.value #>> '{}')::uuid from public.settings u where u.key = 'updatesThread')
      order by p.created_at desc limit 1
    ) n
    join public.threads t on t.id = n.thread
    join public.boards b on b.id = t.board;
    cards := array(select k.key from public.card_kinds k order by k.key);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    -- What a visit calls (web/src/data/supabase.ts). The thread's page size is left null, which the function reads from the setting the client sends.
    perform public.whoami();
    perform public.conduct_accepted();
    perform public.my_bar();
    perform public.boot();
    perform public.index_page();
    if latest is not null then
      perform public.board_page(slug, 1, cards);
      perform public.thread_page(latest, 1, null, null, cards);
    end if;
    perform set_config('role', role_was, true);
    perform set_config('request.jwt.claims', claims_were, true);
  end if;
  -- Last, so that a ping that failed records nothing, and two pings at once wait on the job's row only for a moment.
  perform public.record_job_run('kayfabb-warm-reads');
end $$;
revoke all on function public.warm_reads() from public, anon, authenticated, service_role;
grant execute on function public.warm_reads() to service_role;

-- ---- send_warm_pings ----
-- One request for each connection to keep, all queued at once: PostgREST gives requests that arrive together different connections. A secret missing sends none, and
-- the Jobs page then says the job is stopped. Unlike kick_outbox (0490) this rides on no player's write, so an error is not swallowed: the run fails and says so.
create function public.send_warm_pings(pings integer) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  base text;
  secret text;
begin
  select (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_functions_url'),
         (select decrypted_secret from vault.decrypted_secrets where name = 'kayfabb_jobs_key')
    into base, secret;
  if base is null or secret is null then return; end if;
  for i in 1 .. coalesce(pings, 0) loop
    perform net.http_post(
      url := base || '/rest/v1/rpc/warm_reads',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', secret),
      body := '{}'::jsonb,
      -- Under the 30 seconds between rounds, so a round is over before the next is sent; pg_net's own default, a few seconds, would give up on a cold ping of a slow server.
      timeout_milliseconds := 25000);
  end loop;
end $$;
revoke all on function public.send_warm_pings(integer) from public, anon, authenticated, service_role;

-- ---- keep_warm ----
-- pg_net sends a request only once the transaction that queued it commits, so each round is committed before the wait. A procedure that commits can neither be a
-- definer's nor set a search_path, so every name here is written whole (0692). Through the wait it holds no lock and nothing from the first round: only the sleep's own
-- snapshot. Canceled in the wait, or cut off by a restart, it leaves nothing behind: the first round has gone, the second is not sent, and the next minute begins again.
create procedure public.keep_warm()
language plpgsql as $$
declare
  began constant timestamptz := pg_catalog.clock_timestamp();
  -- How long after the run began the second round goes, in seconds. A session may set it; only the end-to-end test does.
  gap constant double precision := coalesce(nullif(pg_catalog.current_setting('kayfabb.warm_gap_seconds', true), '')::double precision, 30);
  pings integer;
begin
  select s.value::integer into pings from public.settings s where s.key = 'warmConnections';
  commit;
  -- Off: no ping will record the run, so the job does.
  if coalesce(pings, 0) = 0 then
    perform public.record_job_run('kayfabb-warm-reads');
    return;
  end if;
  perform public.send_warm_pings(pings);
  commit;
  perform pg_catalog.pg_sleep(greatest(0, gap - extract(epoch from pg_catalog.clock_timestamp() - began)));
  perform public.send_warm_pings(pings);
  commit;
end $$;
revoke all on procedure public.keep_warm() from public, anon, authenticated, service_role;

-- ---- schedule_warm_reads ----
create function public.schedule_warm_reads() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  id bigint;
begin
  id := cron.schedule('kayfabb-warm-reads', '* * * * *', 'call public.keep_warm()');
  perform note_job_scheduled('kayfabb-warm-reads');
  return id;
end $$;
revoke all on function public.schedule_warm_reads() from public, anon, authenticated, service_role;
select public.schedule_warm_reads();

-- settings_held (a trigger function, no grants), copied whole from 0775_warm_connections_setting.sql with `kayfabb-warm-reads` among the jobs jobGraceMinutes may name.
create or replace function public.settings_held()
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
        and not exists (select 1 from jsonb_each(v) e where e.key <> all (array['kayfabb-settle', 'kayfabb-meet', 'kayfabb-chatter', 'kayfabb-staff', 'kayfabb-write', 'kayfabb-mail', 'kayfabb-conceal', 'kayfabb-system-tick', 'kayfabb-search-rebuild', 'kayfabb-trade-expiry', 'kayfabb-view-counts', 'kayfabb-outbox', 'kayfabb-requests', 'kayfabb-log-check', 'kayfabb-warm-reads']) or not setting_whole(e.value, 1, 1440)), false)
      then 'an object giving some of the jobs (kayfabb-settle, kayfabb-meet, kayfabb-chatter, kayfabb-staff, kayfabb-write, kayfabb-mail, kayfabb-conceal, kayfabb-system-tick, kayfabb-search-rebuild, kayfabb-trade-expiry, kayfabb-view-counts, kayfabb-outbox, kayfabb-requests, kayfabb-log-check, kayfabb-warm-reads), each a grace of a whole number of minutes from 1 to 1440' end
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
end $function$
;
