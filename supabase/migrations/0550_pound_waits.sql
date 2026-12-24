-- The Pound's two waits (docs/plans/2026-12-23-pound-waits-plan.md, Task 1; design docs/plans/2026-12-23-pound-waits-design.md). A character given up can't be taken back until the `poundWaits.takeBack` span has
-- passed since its stay began, and one that came out of the Pound by a reclaim or an adoption can't be given up until `poundWaits.giveUp` has passed since it left. Each function and view replaced here is copied
-- whole from its latest definition on main, named below (checked against a replayed database), with only the change named.
--
--   1. refusal_time_up, pound_take_back_at, waiting_refusal
--                            new helpers, the service's: a time rounded up to the minute as a refusal says it, when the take-back wait of a mask's open stay ends, and what is said of anything
--                            done through a waiting mask.
--   2. settings_held (0531)   the `poundWaits` branch, beside `pound`'s.
--   3. screen_settings (0485)
--                            the key `poundWaits` joins.
--   4. reclaim (0545)         refused inside the take-back wait, once the locks are held and the caller's stay is found, before the file and the roster are read.
--   5. give_up (0540)         refused inside the give-up wait, after the locks and played_by, before anything is deleted.
--   6. played_by (0540)       a waiting mask's player is told when the take-back wait ends, read only where it is about to raise.
--   7. acts_well_formed (0545)
--                            a write that passed played_by before its give-up committed is told the same.
--   8. my_characters (0436)   take_back_opens_at and give_up_opens_at, at its end. my_characters_page hands on the view's whole row and is not made again.
--
-- A wait is the moment plus the setting as it stands now (span_interval of a missing one is null, and a null wait is none), so nothing is stored, a retune changes waits already running and no job ends one. It is
-- open at the very moment it ends. A reclaim already waiting on a file lands at its close (close_file reads no wait), and retire_character and restore_character read none.
-- Ways out: each wait ends by itself within 60 days; a mask inside the take-back wait may be adopted, or retired by an admin and restored.
-- Masks: a wait is told only to the mask's own player, after everyone else has been refused in the words they had, and in my_characters, whose rows are the reader's own. No grant is added.
-- Busy instance: the give-up wait reads the mask's latest stay (pound_stays_by_character) and its leave by key, and the take-back wait the mask's own stays, as waiting() does; a write through a mask that is not waiting reads nothing more.
-- Cost: no model call.

-- A time as a refusal says a wait's end (as not_banned, 0104, says a ban's): refusal_time (0055), of the time rounded up to the minute, so a player is never told a time at which they are still refused.
create function refusal_time_up(at timestamptz) returns text
language sql stable set search_path = public, pg_temp as $$
  select refusal_time(date_trunc('minute', at + interval '59.999999 seconds'))
$$;

-- When the take-back wait of the mask's open stay ends; null where it is not waiting or no wait is set.
create function pound_take_back_at(of_character uuid) returns timestamptz
language sql stable security definer set search_path = public, pg_temp as $$
  select s.at + span_interval((select w.value -> 'takeBack' from settings w where w.key = 'poundWaits'))
  from pound_stays s where s."character" = of_character and not exists (select 1 from pound_leaves l where l.stay = s.id)
$$;

-- What anything done through a waiting mask is refused with, by played_by and acts_well_formed, each asking only once it is sure to refuse: a mask that is not waiting costs nothing more.
create function waiting_refusal(of_character uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  ends timestamptz := pound_take_back_at(of_character);
begin
  if clock_timestamp() < ends then
    return format('that character is in the Pound; you can take it back from %s, unless somebody adopts it first', refusal_time_up(ends));
  end if;
  return 'that character is in the Pound; you can take it back from My characters';
end $$;
revoke all on function refusal_time_up(timestamptz), pound_take_back_at(uuid), waiting_refusal(uuid) from public, anon, authenticated;
grant execute on function refusal_time_up(timestamptz), pound_take_back_at(uuid), waiting_refusal(uuid) to service_role;

-- ---- settings_held, screen_settings ----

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
    -- Job health (0450): some of the scheduled jobs, each a grace of whole minutes from 1 to 1440; a job left out keeps its default.
    when 'jobGraceMinutes' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_each(v) e where e.key <> all (array['kayfabb-settle', 'kayfabb-meet', 'kayfabb-chatter', 'kayfabb-staff', 'kayfabb-write', 'kayfabb-mail', 'kayfabb-conceal', 'kayfabb-system-tick', 'kayfabb-search-rebuild', 'kayfabb-trade-expiry', 'kayfabb-view-counts', 'kayfabb-outbox']) or not setting_whole(e.value, 1, 1440)), false)
      then 'an object giving some of the jobs (kayfabb-settle, kayfabb-meet, kayfabb-chatter, kayfabb-staff, kayfabb-write, kayfabb-mail, kayfabb-conceal, kayfabb-system-tick, kayfabb-search-rebuild, kayfabb-trade-expiry, kayfabb-view-counts, kayfabb-outbox), each a grace of a whole number of minutes from 1 to 1440' end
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

create or replace view screen_settings as
  select coalesce(jsonb_object_agg(s.key, s.value), '{}'::jsonb)
         || jsonb_build_object('cardEconomy', (
              select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
              from settings x cross join lateral jsonb_each(x.value) e
              where x.key = 'economy' and jsonb_typeof(x.value) = 'object'
                and e.key in (select unnest(k.reads) from card_kinds k)))
         || jsonb_build_object('groups', (
              select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', g.key, 'name', g.name, 'badge', g.badge, 'color', g.color, 'stripe', g.stripe, 'staff', g.condition = 'staff'))
                                        order by g.source = 'conferred', coalesce(g.rung, 0), g.key), '[]'::jsonb) from group_kinds g)) as settings
  from settings s
  where s.key in ('postsPerPage', 'hotReplies', 'editGrace', 'reactionCap', 'crowdPayEach', 'crowdFloor', 'crowdPayMost', 'charactersPerPlayer', 'invitesPerPlayer', 'inviteLifetime',
                  'turnCooldown', 'walletCap', 'postMaxLength', 'titleMaxLength', 'registrationMode', 'settlementLength', 'cardSettings',
                  'presencePollSeconds', 'presenceWindow', 'toastDefaults', 'economy', 'searchLanguage', 'searchRankPool', 'pronouns', 'setLasts',
                  'oldVoiceWindow', 'oldVoicePromptFloor',
                  'pollOptionsMax', 'pollQuestionMax', 'pollOptionMax', 'pollLastsMin', 'pollLastsMax',
                  'systemEnabled', 'seasonLength',
                  'trading', 'poundWaits');

-- ---- give_up, reclaim, played_by ----

create or replace function give_up(of_character uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := signed_in_account();
  season bigint;
  had uuid;
  in_thread uuid;
  its_class text;
  moment timestamptz;
  written uuid;
  ends timestamptz;
begin
  perform 1 from accounts a where a.id = caller for no key update;
  perform 1 from characters c where c.id = of_character and c.owner = caller for no key update;
  -- One already waiting is told so here: played_by's words for it are for a write through it. Asked only of the caller's own mask, which has debuted and is not retired.
  if exists (select 1 from characters c where c.id = of_character and c.owner = caller and c.debuted_at is not null and c.retired_at is null) and waiting(of_character) then
    raise exception 'that character is already in the Pound' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  perform played_by(of_character, caller);
  -- The give-up wait (0550) runs from the leave of the latest stay, where the mask came out by a reclaim or an adoption; a retirement leaves none. Read once the locks are held, so a leave
  -- written at the same moment is seen. Open stays sort first and have no leave.
  select case when x.how in ('reclaim', 'adoption') then x.at + span_interval((select w.value -> 'giveUp' from settings w where w.key = 'poundWaits')) end into ends
  from (select l.how, l.at from pound_stays s left join pound_leaves l on l.stay = s.id where s."character" = of_character order by s.at desc, l.at desc limit 1) x;
  if clock_timestamp() < ends then
    raise exception 'that character came out of the Pound too recently; you can give it up from %', refusal_time_up(ends) using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- A silent Turn is withdrawn; an announced one is public already and lands. Before the season's row and the thread's, so a settlement that holds the Turn is never waited for with them held.
  delete from pending_turns p where p."character" = of_character and p.loudness = 'silent';
  -- Read after the delete, which waits for a settlement that is landing the Turn: the stay holds the class the mask then has.
  select n.class_key into its_class from class_now(of_character, 'infinity') n;
  delete from gear_worn where "character" = of_character;
  delete from presence where "character" = of_character;
  select s.id into season from seasons s where s.ends_at is null order by s.starts_at desc limit 1;
  select s.pound_thread into had from seasons s where s.id = season for no key update;
  in_thread := pound_thread(season);
  perform 1 from threads t where t.id = in_thread for no key update;
  moment := clock_timestamp();
  perform set_config('kayfabb.pound_writer', 'on', true);
  insert into acts ("character", kind, thread, payload, created_at) values (of_character, 'give_up', in_thread, '{}', moment) returning id into written;
  perform set_config('kayfabb.pound_writer', '', true);
  insert into pound_stays ("character", owner, class_key, act, at) values (of_character, caller, its_class, written, moment);
  return jsonb_build_object('act', act_projection(written), 'thread', case when had is null then thread_projection(in_thread) end);
end $$;

CREATE OR REPLACE FUNCTION public.reclaim(of_character uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  caller uuid := signed_in_account();
  stay uuid;
  file uuid;
  closes timestamptz;
  season bigint;
  had uuid;
  in_thread uuid;
  written uuid;
  ends timestamptz;
  nothing constant text := 'that character is not yours to take back';
begin
  -- Asked first with no lock, so another player's mask, one that waits or not, and no character at all are answered alike and at once.
  if not exists (select 1 from characters c join pound_stays s on s."character" = c.id and s.owner = caller
                 where c.id = of_character and c.owner = caller and not exists (select 1 from pound_leaves l where l.stay = s.id)) then
    raise exception '%', nothing using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  -- The account's row, then the mask's, and both asked again: a creation at the same moment counts after this or before it, never beside it.
  perform 1 from accounts a where a.id = caller for no key update;
  perform 1 from characters c where c.id = of_character and c.owner = caller for no key update;
  select s.id into stay from characters c join pound_stays s on s."character" = c.id and s.owner = caller
  where c.id = of_character and c.owner = caller and not exists (select 1 from pound_leaves l where l.stay = s.id);
  if stay is null then raise exception '%', nothing using hint = 'kayfabb.refusal', errcode = '42501'; end if;
  -- Inside the take-back wait (0550) nothing is asked of the file or the roster: it holds with a file open or not. Open at the very moment it ends.
  ends := pound_take_back_at(of_character);
  if clock_timestamp() < ends then
    raise exception 'you can take that character back from %, unless somebody adopts it first', refusal_time_up(ends) using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- While the mask's file is not ruled on, the reclaim waits for the ruling (0545): no Act and no slot yet. Asked again it answers the same.
  file := open_file_of(of_character);
  if file is not null then
    select f.closes_at into closes from adoption_files f where f.id = file;
    insert into pound_reclaims (file, stay, at) values (file, stay, clock_timestamp()) on conflict do nothing;
    return jsonb_build_object('waits', true, 'closes_at', closes);
  end if;
  if roster_full(caller) then
    raise exception 'your roster is full; giving up another character frees a slot' using hint = 'kayfabb.refusal', errcode = 'P0001';
  end if;
  select s.id into season from seasons s where s.ends_at is null order by s.starts_at desc limit 1;
  select s.pound_thread into had from seasons s where s.id = season for no key update;
  in_thread := pound_thread(season);
  written := write_reclaim(of_character, stay, in_thread);
  return jsonb_build_object('waits', false, 'act', act_projection(written), 'thread', case when had is null then thread_projection(in_thread) end);
end $function$
;

CREATE OR REPLACE FUNCTION public.played_by(through uuid, who uuid)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  waiting boolean;
  retired boolean;
begin
  perform refuse_if_barred(who);
  select c.debuted_at is null, c.retired_at is not null into waiting, retired from characters c where c.id = through and c.owner = who;
  if waiting is null then
    raise exception 'you do not play that character' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if waiting then
    raise exception 'that character debuts at the next settlement' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if retired then
    raise exception 'that character is retired; an admin can restore it' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if public.waiting(through) then
    raise exception '%', waiting_refusal(through) using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.acts_well_formed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t acts%rowtype;
begin
  if new.character is not null and coalesce(current_setting('kayfabb.staff_writer', true), '') <> 'on'
     and exists (select 1 from characters c where c.id = new.character and c.staff is not null) then
    raise exception 'a staff character acts only through the game''s own moves' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind in ('move', 'move_keep') and new.character is not null and not exists (select 1 from characters c where c.id = new.character and c.staff is not null) then
    raise exception 'a % is a staff character''s Act', new.kind using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind = 'move' then
    if not exists (select 1 from move_kinds k where k.key = new.payload ->> 'kind') then
      raise exception 'there is no move kind "%"', coalesce(new.payload ->> 'kind', '') using errcode = '23514';
    end if;
    if jsonb_typeof(new.payload -> 'demand') = 'object' and not exists (select 1 from demand_kinds d where d.key = new.payload #>> '{demand,kind}') then
      raise exception 'there is no demand kind "%"', coalesce(new.payload #>> '{demand,kind}', '') using errcode = '23514';
    end if;
    if jsonb_typeof(new.payload -> 'demand') = 'object' and demand_params_problem(new.payload -> 'demand') is not null then
      raise exception 'the demand''s params are malformed at %', demand_params_problem(new.payload -> 'demand') using errcode = '23514';
    end if;
    -- Cast once here, so an expiry that is no time is refused at the door and the readers of it never meet one.
    if jsonb_typeof(new.payload -> 'expires_at') = 'string' then perform (new.payload ->> 'expires_at')::timestamptz; end if;
  end if;
  if new.kind = 'move_end' and coalesce(current_setting('kayfabb.move_end_writer', true), '') <> 'on' then
    raise exception 'a move ends only through end_move' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind = 'card_end' and coalesce(current_setting('kayfabb.card_end_writer', true), '') <> 'on' then
    raise exception 'a card ends only through reverse_card' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind in ('draw', 'wash') and coalesce(current_setting('kayfabb.surface_writer', true), '') <> 'on' then
    raise exception 'a draw or a wash is written only through draw_on_surface and wash_surface' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.character is not null and exists (select 1 from characters c where c.id = new.character and c.debuted_at is null) then
    raise exception 'that persona has not debuted; an admin makes it a member or hires it' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if new.character is not null and exists (select 1 from characters c where c.id = new.character and c.retired_at is not null) and new.kind <> 'wash' then
    raise exception 'that character is retired; an admin can restore it' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if new.kind in ('give_up', 'reclaim') and coalesce(current_setting('kayfabb.pound_writer', true), '') <> 'on' then
    raise exception 'a give_up or a reclaim is written only through give_up and reclaim' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  -- A waiting mask makes no Act (0540): a write that passed played_by before its give-up committed is refused here, as one of a retired mask is. Its player still washes its posts, takes it back, and an announced Turn still lands
  -- (the settlement's announcement is not one written ahead).
  if new.character is not null and new.kind not in ('wash', 'reclaim') and not (new.kind = 'announce' and coalesce(new.payload ->> 'ahead', '') <> 'true') and waiting(new.character) then
    raise exception '%', waiting_refusal(new.character) using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- A placement is the agency's (0545): a staff character's, written through write_staff_act, of the give_up it rules on (checked below).
  if new.kind = 'placement' and not (coalesce(current_setting('kayfabb.staff_writer', true), '') = 'on'
                                     and exists (select 1 from characters c where c.id = new.character and c.staff is not null)) then
    raise exception 'a placement is a staff character''s Act' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind = 'announce' then
    if new.payload ->> 'what' is distinct from 'debut' and new.payload ->> 'what' is distinct from 'turn' then
      raise exception 'an announcement is a debut or a Turn' using errcode = '23514';
    end if;
    if new.payload ->> 'what' = 'debut' and new.payload ? 'was' then
      raise exception 'a debut has no class it was' using errcode = '23514';
    end if;
    -- A debut is no longer announced (a character is active from the moment it is made), and nothing writes one; the Acts already written are untouched.
    if new.payload ->> 'what' = 'debut' then
      raise exception 'a debut is no longer announced' using errcode = '23514';
    end if;
  end if;
  -- An announcement written ahead of its Turn names the class its character's waiting Turn is to; any other names the class held when it was written.
  if new.kind = 'announce' and new.payload ? 'class' and coalesce(new.payload ->> 'ahead', '') = 'true' then
    if (new.payload ->> 'class') is distinct from (select p.class_key from pending_turns p where p.character = new.character) then
      raise exception 'an announcement ahead of a Turn names the class its character''s Turn is to' using errcode = '23514';
    end if;
  elsif (new.kind = 'unmask' or (new.kind = 'announce' and new.payload ? 'class'))
     and (new.payload ->> 'class') is distinct from (select class_key from class_now(new.character, new.created_at)) then
    raise exception 'an % names the class its character holds', new.kind using errcode = '23514';
  end if;
  if new.target_act_id is null then return new; end if;
  select * into t from acts where id = new.target_act_id;
  if new.kind = 'placement' and t.kind is distinct from 'give_up' then
    raise exception 'a placement is of a give_up' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'move_end' and (t.kind <> 'move' or t.thread <> new.thread) then
    raise exception 'a move_end is of a move, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'card_end' and (not (t.kind = 'card' or (t.kind = 'spring' and t.payload ->> 'did' = 'lockedOut')) or t.thread <> new.thread) then
    raise exception 'a card_end is of a card play or a lockout, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'move_keep' then
    if t.kind <> 'move' or t.thread <> new.thread then
      raise exception 'a move_keep is of a move, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
    end if;
    if not exists (select 1 from open_moves o where o.move_act = t.id) then
      raise exception 'only a move in force can be kept' using hint = 'kayfabb.refusal', errcode = '55000';
    end if;
    if (select c.staff from characters c where c.id = new.character) is distinct from current_boss() then
      raise exception 'only the season''s Boss keeps a move' using hint = 'kayfabb.refusal', errcode = '42501';
    end if;
    if move_owner(t.id) is not distinct from current_boss() then
      raise exception 'that move is already the Boss''s own' using hint = 'kayfabb.refusal', errcode = '55000';
    end if;
  end if;
  if new.kind = 'edit' and (t.kind <> 'post' or t.character <> new.character or t.thread <> new.thread) then
    raise exception 'an edit is of its own author''s post, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  -- A poll is of a post (or a spin) of its own character's, in its thread; a ballot and a close are of a poll, in its thread; an author's close is by the poll's own character.
  if new.kind = 'poll' and (not post_kind(t.kind) or t.character is distinct from new.character or t.thread <> new.thread) then
    raise exception 'a poll is of its own author''s post, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind in ('ballot', 'poll_close') and (t.kind <> 'poll' or t.thread <> new.thread) then
    raise exception 'a % is of a poll, in its thread', new.kind using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'poll_close' and new.character is not null and new.character is distinct from t.character then
    raise exception 'a poll is closed by its own author or by an admin' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind = 'card' and not post_kind(t.kind) then
    raise exception 'a card lands on a post' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  -- A card set face down is its post's own author's, in the post's thread; a spring is its set's author's, on the set's post.
  if new.kind = 'set' and (not post_kind(t.kind) or t.character <> new.character or t.thread <> new.thread) then
    raise exception 'a card is set face down on a post of its own author''s, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'spring' and (not post_kind(t.kind) or t.thread <> new.thread or not exists (
       select 1 from acts s where s.id::text = new.payload ->> 'set' and s.kind = 'set' and s.target_act_id = t.id and s.character = new.character)) then
    raise exception 'a spring is of a card set face down on its post, by the one who set it' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  -- A take-back is of a card set face down on the post it is on, by the one who set it, in the post's thread, while the back is live as of the take-back: not sprung, not taken back before (acts_one_take_back
  -- holds that), and not past its time. The card's own account is read from face_down, never named in the Act.
  if new.kind = 'take_back' and (not post_kind(t.kind) or t.thread <> new.thread or not exists (
       select 1 from acts s join face_down f on f.play = s.id
       where s.id::text = new.payload ->> 'set' and s.kind = 'set' and s.target_act_id = t.id and s.character = new.character and f.ends_at > new.created_at
         and not exists (select 1 from acts p where p.kind = 'spring' and (p.payload ->> 'set') = s.id::text))) then
    raise exception 'a take-back is of a live card set face down on its post, by the one who set it' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  -- A gift is on a drive's opening play, in the play's thread: a card play whose card has a drive and whose payload names the play as its own drive. Whether the drive is still open and the amounts are donate's to say.
  if new.kind = 'donation' and (t.kind <> 'card' or t.thread <> new.thread or t.payload ->> 'drive' is distinct from t.id::text
       or not exists (select 1 from card_kinds ck where ck.key = t.payload ->> 'card' and ck.drive is not null)) then
    raise exception 'a gift is to a drive, the first play of a drive card' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  -- A draw or a wash is of a surface card's play that landed, in its thread; a wash is by the character that wrote the post under it.
  if new.kind in ('draw', 'wash') and (t.kind <> 'card' or t.thread <> new.thread or t.payload ? 'caught'
       or not exists (select 1 from card_kinds ck where ck.key = t.payload ->> 'card' and ck.surface) or not exists (select 1 from surfaces s where s.play = t.id)) then
    raise exception 'a % is of a surface card''s play, in its thread', new.kind using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'wash' and new.character is distinct from (select p.character from acts p where p.id = t.target_act_id) then
    raise exception 'a wash is by the post''s own character' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind <> 'edit' and t.kind = 'edit' then
    raise exception 'an edit is not answered; answer the post' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  return new;
end $function$
;

-- ---- my_characters ----

create or replace view my_characters as
  select c.id, c.name, h.class_key as class, h.started_at as class_since,
         case when t.at > now() then t.at end as turn_opens_at,
         c.debuted_at, c.retired_at,
         p.class_key as pending_class, p.loudness as pending_loudness, p.show_from as pending_show_from, p.show_to as pending_show_to,
         case when p.character is not null then next_settlement_at(now()) end as takes_effect_at,
         exists (select 1 from presence_hidden x where x.character = c.id) as presence_hidden,
         h.due_at as class_due_at,
         banned_until(c.id) as banned_until,
         (select cp.pronouns from character_profiles cp where cp.character = c.id) as pronouns,
         group_now(c.id) as "group",
         coalesce((select jsonb_agg(jsonb_build_object('board', b.board, 'move', b.move_act, 'group', b."group", 'expires_at', b.expires_at) order by b.board, b.move_act)
                   from bars_of(c.id) b), '[]'::jsonb) as bars,
         (select max(r.at) from class_reveals r where r.character = c.id and r.class = h.class_key and r.at >= h.started_at) as class_shown_at,
         coalesce((select jsonb_agg(jsonb_build_object('thread', l.thread, 'until', l.ends) order by l.ends, l.thread)
                   from (select s.thread, lockout_ends(s.id) as ends from acts s
                         where s.kind = 'spring' and s.payload ->> 'did' = 'lockedOut' and s.payload ->> 'locks' = c.id::text and (s.payload ->> 'until')::timestamptz > now()) l
                   where l.ends > now()), '[]'::jsonb) as lockouts,
         p.announce_act as pending_announce_act,
         n.thread as pending_announce_thread,
         n.seq as pending_announce_seq,
         n.title as pending_announce_title,
         -- The two waits (0550), each while it is ahead. Written out here: a function in a view is checked against its reader, and none that answers a wait is granted to one.
         (select case when w.ends > now() then w.ends end
          from (select s.at + span_interval((select x.value -> 'takeBack' from settings x where x.key = 'poundWaits')) as ends from pound_stays s
                where s."character" = c.id and not exists (select 1 from pound_leaves l where l.stay = s.id)) w) as take_back_opens_at,
         (select case when w.ends > now() then w.ends end
          from (select case when y.how in ('reclaim', 'adoption') then y.at + span_interval((select x.value -> 'giveUp' from settings x where x.key = 'poundWaits')) end as ends
                from (select l.how, l.at from pound_stays s left join pound_leaves l on l.stay = s.id where s."character" = c.id order by s.at desc, l.at desc limit 1) y) w) as give_up_opens_at
  from characters c
  cross join lateral (select x.class_key, x.started_at, x.due_at from class_history x where x.character = c.id order by x.started_at desc limit 1) h
  cross join lateral (
    select (select max(x.started_at) from class_history x
            where x.character = c.id and x.started_at > (select min(f.started_at) from class_history f where f.character = c.id))
           + span_interval((select s.value from settings s where s.key = 'turnCooldown')) as at
  ) t
  left join pending_turns p on p.character = c.id
  left join lateral (select a.thread, a.seq, th.title from acts a join threads th on th.id = a.thread where a.id = p.announce_act) n on true
  where c.owner = auth.uid();
