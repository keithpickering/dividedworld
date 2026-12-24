-- One press happens once: the database's half (docs/plans/2026-12-24-one-press-plan.md, Task 1; design docs/plans/2026-12-24-one-press-design.md). A press carries an id of
-- its own; the write and its answer are kept in one transaction, so a copy of the press is given the first's answer and writes nothing, and an id that never landed can be closed.
--
--   requests          one row for each id of an account that is spent: landed (the digest of what was asked, and the answer, which may be null) or closed (the digest ''). No row is half claimed.
--   run_call          runs the one public function of a name with named arguments from a JSON object, as PostgREST does. As its caller, so it reaches nothing the caller cannot call already.
--   request_look      the service's: takes the pair's lock, then looks. Null where the id is unused, {"answer"} where it landed with this digest; refused where closed or asked for something else.
--   request_answer    the player's look, for the account of the session. Writes nothing.
--   request_keep      the service's insert of a landed row. request_keep_mine is the player's, and writes only inside act_once: a direct call over the API writes nothing.
--   act_once          the player's press: look, run, keep. act_once_for is the service's, for an account. {"answer", "again"}.
--   settle_request    the player's: the landed answer, or the id closed for good.
--   purge_requests    the service's, and the daily job kayfabb-requests (schedule_requests, scheduled again after an import): rows older than seven days go.
--   settings_held     copied whole from 0550_pound_waits.sql, with `kayfabb-requests` among the jobs jobGraceMinutes may name.
--
-- Locks: the pair's advisory lock ('kayfabb.once.' || account || '.' || request), held to the transaction's end, is the first thing a press, a look or a settling takes, so each
-- waits for a copy still running and then reads what it did (volatile functions: the read after the lock has its own snapshot). The primary key is the backstop. Only one
-- account's own copies ever wait on each other.
-- Discloses: a caller learns only what became of their own account's ids; another account's id reads as unused. The table has no grant and is not exported (tools/instance-files.mjs).
-- Way out: an id refused as called off or as something else is left behind by a new press, which has a new id; every row goes after seven days.
-- Busy instance: a press adds one insert by key; the table holds a week of presses; the purge walks the index on `at`.

create table requests (
  account uuid not null references accounts (id),
  request uuid not null,
  digest text not null,
  answer jsonb,
  at timestamptz not null default now(),
  primary key (account, request)
);
create index requests_at on requests (at);
alter table requests enable row level security;
revoke all on requests from public, anon, authenticated;

create function run_call(call text, args jsonb) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  found_oid oid;
  matches integer;
  given text;
  types text;
  out jsonb;
begin
  if jsonb_typeof(args) is distinct from 'object' then raise exception 'the arguments of a call are an object' using errcode = '22023'; end if;
  select count(*), min(p.oid::bigint)::oid into matches, found_oid
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname = run_call.call and p.prokind = 'f' and not p.proretset
    and not exists (select 1 from jsonb_object_keys(run_call.args) k
                    where not exists (select 1 from unnest(p.proargnames, coalesce(p.proargmodes, array_fill('i'::"char", array[coalesce(cardinality(p.proargnames), 0)]))) a(name, mode)
                                      where a.name = k and a.mode in ('i', 'b')));
  if matches = 0 then raise exception 'there is no function % with those arguments', quote_ident(run_call.call) using errcode = '42883'; end if;
  if matches > 1 then raise exception 'more than one function % takes those arguments', quote_ident(run_call.call) using errcode = '42725'; end if;
  -- The input arguments the call names, each with its type: proargtypes lists the input arguments alone, in the order their names appear.
  select string_agg(format('%I => r.%I', i.name, i.name), ', ' order by i.n), string_agg(format('%I %s', i.name, format_type(i.type, -1)), ', ' order by i.n)
    into given, types
  from (select a.name, a.n, p.proargtypes[(row_number() over (order by a.n))::integer - 1] as type
        from pg_proc p
        cross join lateral unnest(p.proargnames, coalesce(p.proargmodes, array_fill('i'::"char", array[coalesce(cardinality(p.proargnames), 0)]))) with ordinality a(name, mode, n)
        where p.oid = found_oid and a.mode in ('i', 'b')) i
  where run_call.args ? i.name;
  if given is null then
    execute format('select to_jsonb(public.%I())', run_call.call) into out;
  else
    execute format('select to_jsonb(public.%I(%s)) from jsonb_to_record($1) as r(%s)', run_call.call, given, types) into out using run_call.args;
  end if;
  return out;
end $$;

create function request_look(who uuid, request uuid, digest text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  held requests%rowtype;
begin
  -- The digest is a hash's hex: held to that length, so the table keeps nothing a player chose at length.
  if who is null or request is null or coalesce(length(digest), 0) not between 1 and 64 then raise exception 'a press names its account, its id and its digest' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.once.' || who || '.' || request, 0));
  select * into held from requests r where r.account = request_look.who and r.request = request_look.request;
  if not found then return null; end if;
  if held.digest = '' then raise exception 'that was called off; press again' using errcode = 'P0001', hint = 'kayfabb.refusal'; end if;
  if held.digest <> request_look.digest then raise exception 'that request was for something else; press again' using errcode = 'P0001', hint = 'kayfabb.refusal'; end if;
  return jsonb_build_object('answer', held.answer);
end $$;

create function request_answer(request uuid, digest text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := whoami();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000', hint = 'kayfabb.refusal'; end if;
  return request_look(me, request_answer.request, request_answer.digest);
end $$;

create function request_keep(who uuid, request uuid, digest text, answer jsonb) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into requests (account, request, digest, answer) values (request_keep.who, request_keep.request, request_keep.digest, request_keep.answer)
$$;

create function request_keep_mine(request uuid, digest text, answer jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- act_once sets this for the length of its own insert. A player calls one function a request and cannot set it over the API.
  if coalesce(current_setting('kayfabb.once', true), '') is distinct from request_keep_mine.request::text then
    raise exception 'only a press keeps its answer' using errcode = '42501';
  end if;
  perform request_keep(whoami(), request_keep_mine.request, request_keep_mine.digest, request_keep_mine.answer);
end $$;

create function act_once(request uuid, digest text, call text, args jsonb) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  landed jsonb;
  out jsonb;
begin
  landed := request_answer(act_once.request, act_once.digest);
  if landed is not null then return landed || '{"again": true}'; end if;
  out := run_call(act_once.call, act_once.args);
  perform set_config('kayfabb.once', act_once.request::text, true);
  perform request_keep_mine(act_once.request, act_once.digest, out);
  perform set_config('kayfabb.once', '', true);
  return jsonb_build_object('answer', out, 'again', false);
end $$;

create function act_once_for(who uuid, request uuid, digest text, call text, args jsonb) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  landed jsonb;
  out jsonb;
begin
  landed := request_look(act_once_for.who, act_once_for.request, act_once_for.digest);
  if landed is not null then return landed || '{"again": true}'; end if;
  out := run_call(act_once_for.call, act_once_for.args);
  perform request_keep(act_once_for.who, act_once_for.request, act_once_for.digest, out);
  return jsonb_build_object('answer', out, 'again', false);
end $$;

create function settle_request(request uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := whoami();
  held requests%rowtype;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000', hint = 'kayfabb.refusal'; end if;
  if settle_request.request is null then raise exception 'a settling names its id' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.once.' || me || '.' || settle_request.request, 0));
  select * into held from requests r where r.account = me and r.request = settle_request.request;
  if found and held.digest <> '' then return jsonb_build_object('did', 'landed', 'answer', held.answer); end if;
  if not found then perform request_keep(me, settle_request.request, '', null); end if;
  return jsonb_build_object('did', 'nothing');
end $$;

create function purge_requests() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  -- The greatest `at` the last batch deleted. The batches are one transaction, so each would otherwise walk the index past every row the ones before it deleted.
  since timestamptz := '-infinity';
  batch integer;
  total integer := 0;
begin
  loop
    with gone as (
      delete from requests where ctid = any (array(select r.ctid from requests r where r.at >= since and r.at < now() - interval '7 days' order by r.at limit 5000 for update skip locked))
      returning at
    )
    select count(*), coalesce(max(gone.at), since) into batch, since from gone;
    total := total + batch;
    exit when batch = 0;
  end loop;
  return total;
end $$;

revoke all on function run_call(text, jsonb) from public, anon, authenticated, service_role;
revoke all on function request_look(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function request_answer(uuid, text) from public, anon, authenticated, service_role;
revoke all on function request_keep(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function request_keep_mine(uuid, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function act_once(uuid, text, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function act_once_for(uuid, uuid, text, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function settle_request(uuid) from public, anon, authenticated, service_role;
revoke all on function purge_requests() from public, anon, authenticated, service_role;
grant execute on function run_call(text, jsonb) to authenticated, service_role;
grant execute on function request_look(uuid, uuid, text) to service_role;
grant execute on function request_answer(uuid, text) to authenticated;
grant execute on function request_keep(uuid, uuid, text, jsonb) to service_role;
grant execute on function request_keep_mine(uuid, text, jsonb) to authenticated;
grant execute on function act_once(uuid, text, text, jsonb) to authenticated;
grant execute on function act_once_for(uuid, uuid, text, text, jsonb) to service_role;
grant execute on function settle_request(uuid) to authenticated;
grant execute on function purge_requests() to service_role;

-- ---- settings_held ----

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
        and not exists (select 1 from jsonb_each(v) e where e.key <> all (array['kayfabb-settle', 'kayfabb-meet', 'kayfabb-chatter', 'kayfabb-staff', 'kayfabb-write', 'kayfabb-mail', 'kayfabb-conceal', 'kayfabb-system-tick', 'kayfabb-search-rebuild', 'kayfabb-trade-expiry', 'kayfabb-view-counts', 'kayfabb-outbox', 'kayfabb-requests']) or not setting_whole(e.value, 1, 1440)), false)
      then 'an object giving some of the jobs (kayfabb-settle, kayfabb-meet, kayfabb-chatter, kayfabb-staff, kayfabb-write, kayfabb-mail, kayfabb-conceal, kayfabb-system-tick, kayfabb-search-rebuild, kayfabb-trade-expiry, kayfabb-view-counts, kayfabb-outbox, kayfabb-requests), each a grace of a whole number of minutes from 1 to 1440' end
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

-- ---- the job ----

create function schedule_requests() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  id bigint;
begin
  id := cron.schedule('kayfabb-requests', '37 4 * * *', 'select public.purge_requests(); select public.record_job_run(''kayfabb-requests'');');
  perform note_job_scheduled('kayfabb-requests');
  return id;
end $$;
revoke all on function schedule_requests() from public, anon, authenticated, service_role;
select schedule_requests();
