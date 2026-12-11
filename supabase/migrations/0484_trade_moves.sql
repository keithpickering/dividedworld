-- The Trading Post's moves: posting, taking, withdrawing and expiring an offer (docs/plans/2026-11-21-trading-post-plan.md, Task 3; design docs/plans/2026-11-21-trading-post-design.md, sections 3 to 6, 9 and 10).
-- 0483 made the tables, the ledgers and the holder; this file writes the doors in and out of escrow, and the alerts that tell an offerer. An offer's rows are never edited: a post is an offer, its lines and the escrow rows
-- beside them, and every end (taken, withdrawn, expired, closed) is one row of trade_ends, the primary key of which lets exactly one end land.
--
--   1. alerts_kind_check, account_preferences_toasts_check   gain `tradeTaken`, `tradeExpired` and `tradeClosed`, last (Task 4 adds the engine side, engine/rules/alerts.ts, its toast defaults and its words).
--   2. set_preferences, settings_held   copied whole (set_preferences from 0482_titlebar_colors.sql; settings_held from 0483_trading_post.sql, its latest, which is 0480's with the `trading` rule): the three kinds among those a toast
--                         and `toastDefaults` may name, and `kayfabb-trade-expiry` among the jobs `jobGraceMinutes` may name.
--   3. trade_alert(account, kind, offer)   new: an alert with no character and no Act (as a trophy's), `sub` the offer's id, its broadcast queued as write_alert's (0061) is.
--   4. trade_line_problem(lines, side[, stage]), trade_offer_problem(give, want), trade_item_problem, trade_group_problem   new: SQL's half of engine/rules/trades.ts's offerProblem, in its words. The database holds no names, so an item
--                         is named by its key in quotes, as 0463_giftbox_gives.sql names a gear ("You hold no free ggr-stache"), and a pack by its kind: the engine and the form say the instance's names. A card that has left the game is no
--                         card to give or ask for. The one wording the engine has no case for, a line that is no object an offer can hold, reads "Line N is not a line an offer can hold."
--   5. trade_return(offer, how), trade_given(offer)   new: the one way an offer ends without a taker. The escrow comes back as `unescrowed` rows and moves, then the end is written, once.
--   6. post_offer(who, give, want)   new (service role; called through `act` as buy_pack is). 7. trade_picks_problem(offer, who, picks)   new: SQL's half of picksProblem, in its words (items by key, packs by kind).
--   8. take_offer(who, offer, picks)   new (service role). 9. withdraw_offer(who, offer) (service role), close_offer_as_admin(offer) (authenticated, only_admins, as close_poll_as_admin in 0423), expire_trade_offers() (up to 500 a run).
--   10. schedule_trade_expiry()   new: the job `kayfabb-trade-expiry`, every 5 minutes, recorded as job health prescribes (0450: record_job_run after the work, one transaction; a row begun by note_job_scheduled);
--                         called once here, and again by tools/import-instance.mjs after an import. engine/rules/jobs.ts (JOBS) and the instance's jobGraceMinutes list it.
--   11. card_ledger_gone_card, card_leaves   copied whole (card_ledger_gone_card from 0404_card_retirement.sql, card_leaves from 0463_giftbox_gives.sql, their latest definitions). The Overlap paragraph of the plan: a card that
--                         leaves the game (renamed or withdrawn) first closes every open offer whose lines name it, as close_offer_as_admin does (escrow back, a tradeClosed alert), through trade_close_for_card; `unescrowed` joins the moves
--                         the gone-card guard lets through, since the returned copy is then moved or refunded as any held copy is.
--
-- Append-only: nothing here updates or deletes a row; an escrow and its return are rows beside each other and an end is a row of its own.
-- Ways out: every offer ends by a taker, by its offerer (withdraw_offer), by its time (expire_trade_offers, every 5 minutes; a take of an expired offer is refused at once, swept or not) or by an admin
-- (close_offer_as_admin); a card that leaves the game closes its offers. Each way returns every copy to exactly one account. Withdrawing is open to the offerer whether or not the sweep has run.
-- Masks and private facts: the refusals are computed from the offer's own state ("This offer is no longer open" reads the same for an offer taken, withdrawn, expired, closed or never made; "That's your own offer" only its
--   offerer can trigger; "No such open offer" is a withdrawal of an offer that is not yours, ended or not there) or from the caller's own hand. A take locks the offer, the packs it moves and the taker's own account, NEVER the
--   offerer's account or outfit: the offerer is credited by inserts alone, so a take's timing is never a measure of what the offerer is doing. No answer here names an account, a character or a pack's id but the caller's own.
-- Locks, one order everywhere: the cards' rows (post_offer `for share`, card_leaves `for no key update`; never take_offer, which holds an offer's row that card_leaves waits for), an offer's row, the packs' rows (id order; only
--   packs the caller bought or was moved, plus an offer's own escrowed packs, so a stranger naming a pack waits on nothing and is told it is not theirs in the words of a pack that is not there), an account's row, the outfit lock.
--   open_pack (0483) takes a pack's row and then the account's, so a pack row is taken before the account here too (post_offer, take_offer). card_leaves: card, offers it closes, accounts. A post in flight is closed by card_leaves
--   once committed; one that starts later is refused. A take needs no card lock: card_leaves closes the offers that name the card, and the deferred gone-card guard refuses a copy that reaches a card already gone.
-- trade_open (4b) is state beside the Acts: one row for each open offer, deleted where the offer's end is written; the cap and the sweep read it, every answer to a player still reads trade_ends and ends_at.
-- Scale at a busy instance: a post is one account lock, one count of the account's open offers by trade_open (at most openMost rows) and about one insert for each copy; a take is the same for the offer's lines and the picks; the sweep is at most
--   500 offers a run and `skip locked`, read by trade_open's (ends_at, offer) index, never the whole of trade_offers.

-- ---- 1. The alert kinds, and trade_alert ----

alter table alerts drop constraint alerts_kind_check;
alter table alerts add constraint alerts_kind_check check (kind in ('quote', 'cardOnYours', 'trapStruck', 'trapSprang', 'hint', 'ruling', 'cardEnded', 'framed', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct', 'mention',
                                                                    'tradeTaken', 'tradeExpired', 'tradeClosed'));

alter table account_preferences drop constraint account_preferences_toasts_check;
alter table account_preferences add constraint account_preferences_toasts_check
  check (toasts is null or toasts <@ array['quote', 'cardOnYours', 'trapStruck', 'trapSprang', 'hint', 'ruling', 'settlement', 'followed', 'update', 'seasonNews', 'cardEnded', 'framed', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct', 'mention',
                                           'tradeTaken', 'tradeExpired', 'tradeClosed']);

-- ---- 2. set_preferences and settings_held ----

-- set_preferences, copied whole from 0482_titlebar_colors.sql with the three trade kinds among those a toast may name; its signature is 0482's and its grants are restated.
create or replace function set_preferences(theme text default null, postbit text default null, motion text default null,
  smoke text default null, contrast text default null, text_size integer default null, tilt text default null, effects text default null,
  game_sound text default null, game_volume integer default null, interface_sound text default null, interface_volume integer default null, mode text default null,
  toasts text[] default null, toasts_default boolean default false,
  titlebar_from text default null, titlebar_to text default null, titlebar_default boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := signed_in_account();
  kept account_preferences%rowtype;
  known text[] := array['quote', 'cardOnYours', 'trapStruck', 'trapSprang', 'hint', 'ruling', 'settlement', 'followed', 'update', 'seasonNews', 'cardEnded', 'framed', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct', 'mention', 'tradeTaken', 'tradeExpired', 'tradeClosed'];
  bad text;
  once text[];
begin
  if theme is not null and theme !~ '^[a-z][a-z0-9-]{0,39}$' then raise exception 'a theme is named in lowercase words joined by hyphens' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if postbit is not null and postbit not in ('side', 'stacked') then raise exception 'the postbit is side or stacked' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if motion is not null and motion not in ('system', 'reduce', 'full', 'snappy') then raise exception 'motion follows the system, or is off, smooth or snappy' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if smoke is not null and smoke not in ('full', 'low', 'off') then raise exception 'the smoke is full, low or off' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if contrast is not null and contrast not in ('standard', 'high') then raise exception 'contrast is standard or high' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if text_size is not null and text_size not in (100, 125, 150, 200) then raise exception 'text size is 100, 125, 150 or 200 percent' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if tilt is not null and tilt not in ('off', 'on') then raise exception 'tilt is off or on' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if effects is not null and effects not in ('standard', 'bright') then raise exception 'effects are standard or bright' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if game_sound is not null and game_sound not in ('off', 'on') then raise exception 'game sounds are off or on' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if interface_sound is not null and interface_sound not in ('off', 'on') then raise exception 'interface sounds are off or on' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if game_volume is not null and (game_volume not between 0 and 100 or game_volume % 5 <> 0) then raise exception 'a volume is 0 to 100, in steps of 5' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if interface_volume is not null and (interface_volume not between 0 and 100 or interface_volume % 5 <> 0) then raise exception 'a volume is 0 to 100, in steps of 5' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if mode is not null and mode not in ('system', 'light', 'dark') then raise exception 'the mode follows the device, or is light or dark' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if toasts is not null and coalesce(toasts_default, false) then raise exception 'the toasts are chosen or put back to the defaults, not both' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if toasts is not null then
    select string_agg(coalesce(k, '(blank)'), ', ' order by first) into bad from (select k, min(n) as first from unnest(toasts) with ordinality t(k, n) where k is null or not k = any (known) group by k) u;
    if bad is not null then raise exception 'not a kind of alert: %', bad using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    -- Repaired, not refused: the same kind named twice is the kind once, in the order it was first named.
    select coalesce(array_agg(k order by first), '{}') into once from (select k, min(n) as first from unnest(toasts) with ordinality t(k, n) group by k) d;
  end if;
  if titlebar_from is not null then titlebar_from := lower(titlebar_from); end if;
  if titlebar_to is not null then titlebar_to := lower(titlebar_to); end if;
  if (titlebar_from is not null and titlebar_from !~ '^#[0-9a-f]{6}$') or (titlebar_to is not null and titlebar_to !~ '^#[0-9a-f]{6}$') then raise exception 'a title bar color is #rrggbb' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if (titlebar_from is not null or titlebar_to is not null) and coalesce(titlebar_default, false) then raise exception 'the title bar colors are chosen or put back to the defaults, not both' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  insert into account_preferences as p (account, theme, postbit, motion, smoke, contrast, text_size, tilt, effects, game_sound, game_volume, interface_sound, interface_volume, mode, toasts, titlebar_from, titlebar_to)
  values (caller, coalesce(theme, 'default'), coalesce(postbit, 'side'), coalesce(motion, 'system'),
    coalesce(smoke, 'full'), coalesce(contrast, 'standard'), coalesce(text_size, 100), coalesce(tilt, 'off'), coalesce(effects, 'standard'),
    coalesce(game_sound, 'off'), coalesce(game_volume, 80), coalesce(interface_sound, 'off'), coalesce(interface_volume, 80), coalesce(mode, 'system'), once, titlebar_from, titlebar_to)
  on conflict (account) do update set theme = coalesce(set_preferences.theme, p.theme), postbit = coalesce(set_preferences.postbit, p.postbit),
    motion = coalesce(set_preferences.motion, p.motion), smoke = coalesce(set_preferences.smoke, p.smoke),
    contrast = coalesce(set_preferences.contrast, p.contrast), text_size = coalesce(set_preferences.text_size, p.text_size),
    tilt = coalesce(set_preferences.tilt, p.tilt), effects = coalesce(set_preferences.effects, p.effects),
    game_sound = coalesce(set_preferences.game_sound, p.game_sound), game_volume = coalesce(set_preferences.game_volume, p.game_volume),
    interface_sound = coalesce(set_preferences.interface_sound, p.interface_sound), interface_volume = coalesce(set_preferences.interface_volume, p.interface_volume), mode = coalesce(set_preferences.mode, p.mode),
    toasts = case when coalesce(set_preferences.toasts_default, false) then null when set_preferences.toasts is not null then once else p.toasts end,
    titlebar_from = case when coalesce(set_preferences.titlebar_default, false) then null else coalesce(set_preferences.titlebar_from, p.titlebar_from) end,
    titlebar_to = case when coalesce(set_preferences.titlebar_default, false) then null else coalesce(set_preferences.titlebar_to, p.titlebar_to) end
  returning * into kept;
  return preferences_answer(kept);
end $$;

revoke execute on function set_preferences(text, text, text, text, text, integer, text, text, text, integer, text, integer, text, text[], boolean, text, text, boolean) from public, anon;
grant execute on function set_preferences(text, text, text, text, text, integer, text, text, text, integer, text, integer, text, text[], boolean, text, text, boolean) to authenticated;


-- settings_held, copied whole from 0483_trading_post.sql (0480's with the `trading` rule) with the three trade kinds among those toastDefaults may name and `kayfabb-trade-expiry` among the jobs jobGraceMinutes may name.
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
    -- Job health (0450): some of the scheduled jobs, each a grace of whole minutes from 1 to 1440; a job left out keeps its default.
    when 'jobGraceMinutes' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_each(v) e where e.key <> all (array['kayfabb-settle', 'kayfabb-meet', 'kayfabb-chatter', 'kayfabb-staff', 'kayfabb-write', 'kayfabb-mail', 'kayfabb-conceal', 'kayfabb-system-tick', 'kayfabb-search-rebuild', 'kayfabb-trade-expiry', 'kayfabb-view-counts']) or not setting_whole(e.value, 1, 1440)), false)
      then 'an object giving some of the jobs (kayfabb-settle, kayfabb-meet, kayfabb-chatter, kayfabb-staff, kayfabb-write, kayfabb-mail, kayfabb-conceal, kayfabb-system-tick, kayfabb-search-rebuild, kayfabb-trade-expiry, kayfabb-view-counts), each a grace of a whole number of minutes from 1 to 1440' end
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



-- ---- 3. trade_alert ----

-- An alert for the account that posted an offer, about the offer: `sub` is the offer's id (the offerer's own, on the offerer's own channel), no character and no Act, as a trophy's has none. Its broadcast is queued as write_alert's is
-- (0061) and sent after the answer, so a take's answer and timing carry nothing of who the offerer is. Written inside post-take, expiry and close, never by an API role.
create function trade_alert(account uuid, kind text, offer uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  made timestamptz;
  made_id uuid;
begin
  if trade_alert.kind not in ('tradeTaken', 'tradeExpired', 'tradeClosed') then raise exception 'trade_alert: % is not a trade alert', trade_alert.kind using errcode = '22023'; end if;
  insert into alerts (account, kind, sub, act, character) values (trade_alert.account, trade_alert.kind, trade_alert.offer::text, null, null) returning at, id into made, made_id;
  perform broadcast_later('account:' || trade_alert.account, 'alert',
    jsonb_build_object('id', made_id, 'kind', trade_alert.kind, 'sub', trade_alert.offer::text, 'act', null, 'character', null, 'at', made));
end $$;
revoke execute on function trade_alert(uuid, text, uuid) from public, anon, authenticated, service_role;

-- ---- 4. trade_line_problem: SQL's half of offerProblem ----

-- engine/rules/trades.ts's offerProblem, in its words, one side at a time. The database holds no names, so an item is named by its key in quotes (as 0463's gear refusal does); the engine and the form say the instance's name.
-- `stage` runs one of the four checks alone (1 the list's length, 2 the lines' shape and counts, 3 the copies, 4 the items), so trade_offer_problem reports the first thing wrong in offerProblem's own order (both sides' length, then
-- both sides' counts, then both sides' copies, then the items, give before want) and `stage` null runs one side's four in order. A line that is no line an offer can hold (no engine caller makes one) reads "Line N is not a line an offer can hold."
-- `side` is 'give' or 'want' (the tables' words); the verb the engine's words use for want is "ask for".
create function trade_line_problem(lines jsonb, side text, stage integer default null) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  t jsonb := setting('trading');
  lines_most integer := (t ->> 'linesMost')::integer;
  copies_most integer := (t ->> 'copiesMost')::integer;
  verb text;
  len integer;
  l jsonb;
  i integer;
  total bigint := 0;
  seen text[] := '{}';
  it text;
  key text;
  bad text;
  what text;
  g jsonb;
begin
  if side not in ('give', 'want') then raise exception 'a side is give or want' using errcode = '22023'; end if;
  verb := case side when 'give' then 'give' else 'ask for' end;
  if stage is null or stage = 1 then
    len := case when jsonb_typeof(lines) = 'array' then jsonb_array_length(lines) else 0 end;
    if len = 0 then return case side when 'give' then 'Add at least one thing to give.' else 'Ask for at least one thing.' end; end if;
    if len > lines_most then return format('You can %s at most %s lines; this has %s.', verb, lines_most, len); end if;
  end if;
  if jsonb_typeof(lines) is distinct from 'array' then return null; end if;
  if stage is null or stage = 2 then
    for l, i in select e, o::integer from jsonb_array_elements(lines) with ordinality x(e, o) loop
      if jsonb_typeof(l) is distinct from 'object' then return format('Line %s is not a line an offer can hold.', i); end if;
      if side = 'give' then
        it := l ->> 'item';
        if it is null or it not in ('card', 'gear', 'pack') or l ->> it is null
           or (it = 'pack' and (jsonb_typeof(l -> 'pack') is distinct from 'string' or l ->> 'pack' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
           or (it <> 'pack' and jsonb_typeof(l -> it) is distinct from 'string') then
          return format('Line %s is not a line an offer can hold.', i);
        end if;
      else
        g := coalesce(l -> 'exact', l -> 'group');
        if (l ? 'exact') = (l ? 'group') or jsonb_typeof(g) is distinct from 'object' or jsonb_typeof(g -> 'item') is distinct from 'string'
           or ((l ? 'exact') and g ->> 'item' in ('card', 'gear', 'pack') and jsonb_typeof(g -> case g ->> 'item' when 'pack' then 'kind' else g ->> 'item' end) is distinct from 'string') then
          return format('Line %s is not a line an offer can hold.', i);
        end if;
      end if;
    end loop;
    for l in select e from jsonb_array_elements(lines) e loop
      if not (side = 'give' and l ->> 'item' = 'pack') and not coalesce(jsonb_typeof(l -> 'n') = 'number' and (l ->> 'n') ~ '^[1-9][0-9]{0,8}$', false) then return 'Each count is a whole number, 1 or more.'; end if;
    end loop;
  end if;
  if stage is null or stage = 3 then
    for l in select e from jsonb_array_elements(lines) e loop
      total := total + case when side = 'give' and l ->> 'item' = 'pack' then 1 else coalesce((l ->> 'n')::bigint, 1) end;
    end loop;
    if total > copies_most then return format('You can %s at most %s copies; this has %s.', verb, copies_most, total); end if;
  end if;
  if stage is null or stage = 4 then
    for l in select e from jsonb_array_elements(lines) e loop
      if side = 'give' then
        it := l ->> 'item';
        key := l ->> it;
        if it <> 'pack' then
          bad := trade_item_problem(it, key);
          if bad is not null then return bad; end if;
        end if;
        what := it || ' ' || key;
        if what = any (seen) then return case it when 'pack' then 'The same pack is on two give lines.' else format('"%s" is on two give lines; use one line.', key) end; end if;
        seen := seen || what;
      else
        if l ? 'exact' then
          it := l -> 'exact' ->> 'item';
          key := l -> 'exact' ->> case it when 'pack' then 'kind' else it end;
          bad := trade_item_problem(it, key);
        else
          bad := trade_group_problem(l -> 'group');
        end if;
        if bad is not null then return bad; end if;
        if l ? 'exact' then
          what := it || ' ' || key;
          if what = any (seen) then return format('"%s" is on two ask lines; use one line.', key); end if;
          seen := seen || what;
        end if;
      end if;
    end loop;
  end if;
  return null;
end $$;
revoke execute on function trade_line_problem(jsonb, text, integer) from public, anon, authenticated, service_role;

-- An exact item named by its key: a card still in print (a card that has left the game is no card to offer or ask for), a gear, a pack kind.
create function trade_item_problem(item text, key text) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case item
    when 'card' then case when not exists (select 1 from card_kinds k where k.key = trade_item_problem.key and k.gone_at is null) then format('There''s no card called "%s".', key) end
    when 'gear' then case when not exists (select 1 from gear_kinds k where k.key = trade_item_problem.key) then format('There''s no gear called "%s".', key) end
    when 'pack' then case when not exists (select 1 from pack_kinds k where k.key = trade_item_problem.key) then format('There''s no pack called "%s".', key) end
    else format('There''s no kind of thing called "%s".', item) end
$$;
revoke execute on function trade_item_problem(text, text) from public, anon, authenticated, service_role;

-- A group's columns: each named value must be one the game has. A keep card is never held to trade, so a group cannot name the type.
create function trade_group_problem(g jsonb) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  it text := g ->> 'item';
begin
  if it = 'card' and g ->> 'play' = 'keep' then return 'Keep cards can''t be asked for by type.'; end if;
  if it = 'card' then
    if g ->> 'alignment' is not null and g ->> 'alignment' not in ('sweet', 'salty', 'pepperoni') then return format('There''s no alignment called "%s".', g ->> 'alignment'); end if;
    if g ->> 'play' is not null and g ->> 'play' not in ('cast', 'set', 'use') then return format('There''s no card type called "%s".', g ->> 'play'); end if;
    if g ->> 'rarity' is not null and g ->> 'rarity' not in ('common', 'uncommon', 'rare', 'legendary') then return format('There''s no rarity called "%s".', g ->> 'rarity'); end if;
  elsif it = 'gear' then
    if g ->> 'rarity' is not null and g ->> 'rarity' not in ('common', 'uncommon', 'rare', 'legendary') then return format('There''s no rarity called "%s".', g ->> 'rarity'); end if;
  elsif it = 'pack' then
    if g ->> 'kind' is not null and not exists (select 1 from pack_kinds k where k.key = g ->> 'kind') then return format('There''s no pack called "%s".', g ->> 'kind'); end if;
  else
    return format('There''s no kind of thing called "%s".', it);
  end if;
  return null;
end $$;
revoke execute on function trade_group_problem(jsonb) from public, anon, authenticated, service_role;

-- The first thing wrong with an offer's two sides, in offerProblem's order.
create function trade_offer_problem(give jsonb, want jsonb) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s integer;
  why text;
begin
  for s in 1..4 loop
    why := trade_line_problem(give, 'give', s);
    if why is not null then return why; end if;
    why := trade_line_problem(want, 'want', s);
    if why is not null then return why; end if;
  end loop;
  return null;
end $$;
revoke execute on function trade_offer_problem(jsonb, jsonb) from public, anon, authenticated, service_role;

-- ---- 4b. trade_open: the offers that are open, as state ----

-- STATE, NOT AN ACT: one row for each offer that has not ended, kept beside the append-only offer so that the sweep and the cap read the open offers alone, not every offer ever posted. post_offer inserts the row; the
-- transaction that writes an offer's `trade_ends` row (trade_return, take_offer) deletes it. The Acts stay the truth: whether an offer is open is read from trade_ends and ends_at everywhere a player is answered, and this
-- table only says where to look. Nothing reads it from the API (RLS on, no policy, no grant).
create table trade_open (
  offer uuid primary key references trade_offers (id),
  account uuid not null references accounts (id),
  ends_at timestamptz not null
);
create index trade_open_ends on trade_open (ends_at, offer);
create index trade_open_account on trade_open (account);
alter table trade_open enable row level security;
revoke all on trade_open from public, anon, authenticated, service_role;
insert into trade_open (offer, account, ends_at)
select o.id, o.account, o.ends_at from trade_offers o where not exists (select 1 from trade_ends e where e.offer = o.id);

-- ---- 5. Putting an offer's escrow back, and ending an offer ----

-- The one way an offer ends without a taker (withdrawn, expired, closed): every escrowed copy goes back to the offerer in an `unescrowed` row, every escrowed pack in an `unescrowed` move, and the end is written, once.
-- The caller holds the offer's row (`for update`); the pack rows are locked here, in id order, before the pack moves. The offerer's account is not locked: this is inserts. An offer already ended is left as it is (false), so a
-- sweep that waited on a take, or two ends at once, write one end between them. Expired and closed tell the offerer; a withdrawal is the offerer's own press and tells no one.
create function trade_return(offer uuid, how text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  owner uuid;
begin
  if how not in ('withdrawn', 'expired', 'closed') then raise exception 'trade_return: % is not a way to return an offer', how using errcode = '22023'; end if;
  select o.account into owner from trade_offers o where o.id = trade_return.offer;
  if owner is null or exists (select 1 from trade_ends e where e.offer = trade_return.offer) then return false; end if;
  perform 1 from packs p where p.id in (select l.pack from trade_lines l where l.offer = trade_return.offer and l.pack is not null) order by p.id for update;
  insert into card_ledger (account, card, kind, price, offer)
  select owner, l.card, 'unescrowed', 0, trade_return.offer from trade_lines l cross join generate_series(1, l.count) where l.offer = trade_return.offer and l.side = 'give' and l.card is not null order by l.n;
  insert into gear_ledger (account, gear, kind, offer)
  select owner, l.gear, 'unescrowed', trade_return.offer from trade_lines l cross join generate_series(1, l.count) where l.offer = trade_return.offer and l.side = 'give' and l.gear is not null order by l.n;
  insert into pack_moves (pack, offer, kind, to_account)
  select l.pack, trade_return.offer, 'unescrowed', owner from trade_lines l where l.offer = trade_return.offer and l.side = 'give' and l.pack is not null order by l.pack;
  insert into trade_ends (offer, how, account) values (trade_return.offer, how, owner);
  delete from trade_open where trade_open.offer = trade_return.offer;
  if how = 'expired' then perform trade_alert(owner, 'tradeExpired', trade_return.offer);
  elsif how = 'closed' then perform trade_alert(owner, 'tradeClosed', trade_return.offer); end if;
  return true;
end $$;
revoke execute on function trade_return(uuid, text) from public, anon, authenticated, service_role;

-- What an offer gave, as the lines were posted (a take's and a return's answer).
create function trade_given(offer uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(case when l.card is not null then jsonb_build_object('item', 'card', 'card', l.card, 'n', l.count)
                                 when l.gear is not null then jsonb_build_object('item', 'gear', 'gear', l.gear, 'n', l.count)
                                 else jsonb_build_object('item', 'pack', 'pack', l.pack) end order by l.n), '[]'::jsonb)
  from trade_lines l where l.offer = trade_given.offer and l.side = 'give'
$$;
revoke execute on function trade_given(uuid) from public, anon, authenticated, service_role;

-- ---- 6. post_offer ----

-- post_offer(who, give, want): the caller's offer, its give side set aside at once (design, 3). `give` is a list of lines, each {"item": "card", "card": key, "n": count}, {"item": "gear", "gear": key, "n": count} or
-- {"item": "pack", "pack": <a sealed pack's id>}; `want` a list of {"exact": {"item": "card", "card": key} | {"item": "gear", "gear": key} | {"item": "pack", "kind": key}, "n": count} or
-- {"group": {"item": "card", "alignment"?, "play"?, "rarity"?} | {"item": "gear", "rarity"?} | {"item": "pack", "kind"?}, "n": count}: engine/rules/trades.ts's GiveLine and WantLine. Answers {offer, ends_at}.
-- Locks: the packs given (in id order; open_pack takes a pack's row and then the account's, so the same order here), then the account's row, then the outfit lock when gear is given (set_outfit's), so two posts of the last copy
-- and a post and a wear of it at once are each told in turn. The shape is judged first: it is the same for every caller.
create function post_offer(who uuid, give jsonb, want jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t jsonb := setting('trading');
  most integer := (t ->> 'openMost')::integer;
  made trade_offers;
  why text;
  l jsonb;
  held integer;
  total integer;
  open_now integer;
  ids uuid[];
  pk record;
  gear_given boolean;
begin
  why := trade_offer_problem(post_offer.give, post_offer.want);
  if why is not null then raise exception '%', why using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  select coalesce(array_agg((e ->> 'pack')::uuid), '{}') into ids from jsonb_array_elements(post_offer.give) e where e ->> 'item' = 'pack';
  gear_given := exists (select 1 from jsonb_array_elements(post_offer.give) e where e ->> 'item' = 'gear');
  -- The cards the offer names (either side), `for share` and in key order before anything else, so a card that leaves the game (card_leaves takes the card `for no key update` and then closes the offers that name it) is
  -- either waited for and then refused here, or closes this offer once it has committed. The shape is judged again under the lock, since a card may have left while this waited.
  perform 1 from card_kinds k where k.key in (select e ->> 'card' from jsonb_array_elements(post_offer.give) e where e ->> 'item' = 'card'
                                              union select e -> 'exact' ->> 'card' from jsonb_array_elements(post_offer.want) e where e -> 'exact' ->> 'item' = 'card') order by k.key for share;
  why := trade_offer_problem(post_offer.give, post_offer.want);
  if why is not null then raise exception '%', why using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  -- Only the packs the caller bought or was moved are locked (a pack row's lock is open_pack's); any other pack id is refused below as one that does not exist, and no one waits on a pack that is not theirs.
  perform 1 from packs p where p.id = any (ids) and (p.account = post_offer.who or exists (select 1 from pack_moves m where m.pack = p.id and m.to_account = post_offer.who)) order by p.id for update;
  perform 1 from accounts a where a.id = post_offer.who for no key update;
  if not found then raise exception 'there is no such account' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  if gear_given then perform pg_advisory_xact_lock(hashtext('kayfabb.outfit'), hashtext(post_offer.who::text)); end if;
  select count(*) into open_now from trade_open o where o.account = post_offer.who and o.ends_at > now();
  if open_now >= most then
    raise exception 'You have % open offer%; withdraw one or wait for one to end.', open_now, case when open_now = 1 then '' else 's' end using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  for l in select e from jsonb_array_elements(post_offer.give) e loop
    if l ->> 'item' = 'card' then
      held := card_held(post_offer.who, l ->> 'card');
      total := (l ->> 'n')::integer;
      if held < total then raise exception 'You hold % of "%"; this gives %.', greatest(held, 0), l ->> 'card', total using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    elsif l ->> 'item' = 'gear' then
      -- Free copies, as set_outfit counts them: held, less the copies the account's characters wear.
      held := gear_held(post_offer.who, l ->> 'gear') - (select count(*) from characters c join gear_worn w on w.character = c.id where c.owner = post_offer.who and w.gear = l ->> 'gear');
      total := (l ->> 'n')::integer;
      if held < total then raise exception 'You hold % free of "%" (a copy a character wears is not free); this gives %.', greatest(held, 0), l ->> 'gear', total using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    else
      select p.pack as kind, p.opened_at is not null or exists (select 1 from pack_openings o where o.pack = p.id) as opened, pack_holder(p.id) as holder into pk from packs p where p.id = (l ->> 'pack')::uuid;
      -- A pack that is not the caller's (a stranger's, one traded away, one in escrow, one that does not exist) reads alike.
      if not found or pk.holder is distinct from post_offer.who then raise exception 'You do not hold that pack.' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      if pk.opened then raise exception 'Your "%" pack is already open; only a sealed pack can be offered.', pk.kind using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    end if;
  end loop;

  insert into trade_offers (account, ends_at) values (post_offer.who, now() + make_interval(hours => (t ->> 'offerHours')::integer)) returning * into made;
  insert into trade_open (offer, account, ends_at) values (made.id, made.account, made.ends_at);
  insert into trade_lines (offer, side, n, count, card, gear, pack)
  select made.id, 'give', x.o::integer, case when x.e ->> 'item' = 'pack' then 1 else (x.e ->> 'n')::integer end,
         case when x.e ->> 'item' = 'card' then x.e ->> 'card' end, case when x.e ->> 'item' = 'gear' then x.e ->> 'gear' end, case when x.e ->> 'item' = 'pack' then (x.e ->> 'pack')::uuid end
  from jsonb_array_elements(post_offer.give) with ordinality x(e, o);
  insert into trade_lines (offer, side, n, count, card, gear, pack_kind, group_item, alignment, play, rarity)
  select made.id, 'want', x.o::integer, (x.e ->> 'n')::integer,
         case when x.e -> 'exact' ->> 'item' = 'card' then x.e -> 'exact' ->> 'card' end,
         case when x.e -> 'exact' ->> 'item' = 'gear' then x.e -> 'exact' ->> 'gear' end,
         case when x.e -> 'exact' ->> 'item' = 'pack' then x.e -> 'exact' ->> 'kind' when x.e -> 'group' ->> 'item' = 'pack' then x.e -> 'group' ->> 'kind' end,
         x.e -> 'group' ->> 'item',
         case when x.e -> 'group' ->> 'item' = 'card' then x.e -> 'group' ->> 'alignment' end,
         case when x.e -> 'group' ->> 'item' = 'card' then x.e -> 'group' ->> 'play' end,
         case when x.e -> 'group' ->> 'item' in ('card', 'gear') then x.e -> 'group' ->> 'rarity' end
  from jsonb_array_elements(post_offer.want) with ordinality x(e, o);

  -- The escrow: one row for each copy, out of the hand now; a pack is a move into escrow.
  insert into card_ledger (account, card, kind, price, offer)
  select post_offer.who, l.card, 'escrowed', 0, made.id from trade_lines l cross join generate_series(1, l.count) where l.offer = made.id and l.side = 'give' and l.card is not null order by l.n;
  insert into gear_ledger (account, gear, kind, offer)
  select post_offer.who, l.gear, 'escrowed', made.id from trade_lines l cross join generate_series(1, l.count) where l.offer = made.id and l.side = 'give' and l.gear is not null order by l.n;
  insert into pack_moves (pack, offer, kind) select l.pack, made.id, 'escrowed' from trade_lines l where l.offer = made.id and l.side = 'give' and l.pack is not null order by l.pack;
  return jsonb_build_object('offer', made.id, 'ends_at', made.ends_at);
end $$;
revoke execute on function post_offer(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function post_offer(uuid, jsonb, jsonb) to service_role;

-- ---- 7. trade_picks_problem: SQL's half of picksProblem ----

-- engine/rules/trades.ts's picksProblem, in its words, against the taker's own holdings read here: `picks` is a list with one list for each want line, in line order, each pick {"item": "card", "card": key, "n"},
-- {"item": "gear", "gear": key, "n"} or {"item": "pack", "pack": <id>, "n": 1}. A card is held as card_held says, a gear as free (held less worn), a pack when sealed and the taker's. The words name an item by its key and a
-- pack by its kind, never by its id. The caller holds the taker's account row. A kind the taker holds none of is not "known" to a group line, as a hand the engine builds lists none of it.
create function trade_picks_problem(offer uuid, who uuid, picks jsonb) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  wl trade_lines;
  nlines integer;
  len integer;
  arr jsonb;
  p jsonb;
  it text;
  ikey text;
  n integer;
  held integer;
  known boolean;
  q text;
  asks text;
  fits boolean;
  ok boolean;
  kalign text;
  kplay text;
  krarity text;
  packkind text;
  filled integer;
  total integer;
  used jsonb := '{}';
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  select count(*) into nlines from trade_lines l where l.offer = trade_picks_problem.offer and l.side = 'want';
  len := case when jsonb_typeof(picks) = 'array' then jsonb_array_length(picks) else 0 end;
  if len <> nlines then return format('Every line needs its picks; this has picks for %s of %s lines.', len, nlines); end if;
  for wl in select * from trade_lines l where l.offer = trade_picks_problem.offer and l.side = 'want' order by l.n loop
    arr := picks -> (wl.n - 1);
    if jsonb_typeof(arr) is distinct from 'array' then return format('Line %s needs a list of picks.', wl.n); end if;
    filled := 0;
    for p in select e from jsonb_array_elements(arr) e loop
      it := case when jsonb_typeof(p) = 'object' then p ->> 'item' end;
      if it is null or it not in ('card', 'gear', 'pack') or jsonb_typeof(p -> it) is distinct from 'string' then return 'Each pick names a card, a piece of gear or a pack.'; end if;
      if not coalesce(jsonb_typeof(p -> 'n') = 'number' and (p ->> 'n') ~ '^[1-9][0-9]{0,8}$', false) then return 'Each pick is a whole number of copies, 1 or more.'; end if;
      n := (p ->> 'n')::integer;
      if it = 'pack' and n <> 1 then return 'A pack is picked as one copy.'; end if;
      ikey := p ->> it;
      held := 0; known := false; packkind := null; kalign := null; kplay := null; krarity := null;
      if it = 'card' then
        q := format('"%s"', ikey);
        held := card_held(trade_picks_problem.who, ikey);
        if held > 0 then select k.alignment, k.play, k.rarity into kalign, kplay, krarity from card_kinds k where k.key = ikey; known := true; end if;
        -- A kept card is never held to trade: the engine's Holdings list no such card, so a pick of one is a card the taker does not hold (picksProblem's own words).
        if kplay = 'keep' then held := 0; known := false; end if;
      elsif it = 'gear' then
        q := format('"%s"', ikey);
        held := greatest(0, gear_held(trade_picks_problem.who, ikey) - (select count(*) from characters c join gear_worn w on w.character = c.id where c.owner = trade_picks_problem.who and w.gear = ikey));
        if held > 0 then select k.rarity into krarity from gear_kinds k where k.key = ikey; known := true; end if;
      else
        if ikey ~* uuid_re then
          select pk.pack into packkind from packs pk
          where pk.id = ikey::uuid and pk.opened_at is null and not exists (select 1 from pack_openings o where o.pack = pk.id) and pack_holder(pk.id) = trade_picks_problem.who;
        end if;
        if packkind is not null then held := 1; known := true; q := format('a "%s" pack', packkind); else q := 'that pack'; end if;
      end if;
      if wl.group_item is null then
        fits := case when wl.card is not null then it = 'card' and ikey = wl.card
                     when wl.gear is not null then it = 'gear' and ikey = wl.gear
                     else it = 'pack' and packkind is not null and packkind = wl.pack_kind end;
        asks := case when wl.pack_kind is not null then format('a "%s" pack', wl.pack_kind) else format('"%s"', coalesce(wl.card, wl.gear)) end;
        if not fits then return format('Line %s asks for %s; %s does not fill it.', wl.n, asks, q); end if;
      else
        ok := it = wl.group_item;
        if ok and known then
          ok := case it when 'card' then (wl.alignment is null or wl.alignment = kalign) and (wl.play is null or wl.play = kplay) and (wl.rarity is null or wl.rarity = krarity)
                        when 'gear' then wl.rarity is null or wl.rarity = krarity
                        else wl.pack_kind is null or wl.pack_kind = packkind end;
        end if;
        if not ok then return format('%s is not in the group line %s asks for.', upper(left(q, 1)) || substr(q, 2), wl.n); end if;
      end if;
      if held = 0 then return format('You do not hold %s.', q); end if;
      total := coalesce((used ->> (it || ' ' || ikey))::integer, 0) + n;
      used := used || jsonb_build_object(it || ' ' || ikey, total);
      if it = 'pack' and total > 1 then return format('%s can only be picked once.', upper(left(q, 1)) || substr(q, 2)); end if;
      if total > held then return format('You hold %s of %s; this picks %s.', held, q, total); end if;
      filled := filled + n;
    end loop;
    if filled <> wl.count then return format('Line %s is filled with %s; it asks for %s.', wl.n, case when filled = 1 then '1 copy' else filled || ' copies' end, wl.count); end if;
  end loop;
  return null;
end $$;
revoke execute on function trade_picks_problem(uuid, uuid, jsonb) from public, anon, authenticated, service_role;

-- ---- 8. take_offer ----

-- take_offer(who, offer, picks): the first account to press Take lands the trade, in one transaction (design, 6). `picks` is trade_picks_problem's. Answers {offer, got, gave}: what the taker received (the offer's give
-- lines, shaped as they were posted) and what they gave (their picks).
-- Locks, in this order: the offer's row (`for update`, first, so a second take waits there and then finds the end), the picked packs and the offer's escrowed packs (in id order, before the account's row, as open_pack
-- takes a pack's row and then the account's), the taker's own account row, and the outfit lock when gear is picked. NEVER the offerer's account or outfit: their side is already in escrow and crediting them is inserts,
-- which wait on no lock (an insert's foreign key takes the account row `for key share`, which `for no key update`, as every play takes it, does not block), so a take's timing says nothing of what the offerer is doing.
create function take_offer(who uuid, offer uuid, picks jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o trade_offers;
  why text;
  ids uuid[];
  gear_picked boolean := false;
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  arr jsonb;
  p jsonb;
  line integer;
  n integer;
begin
  select * into o from trade_offers t where t.id = take_offer.offer for update;
  if not found or o.ends_at <= now() or exists (select 1 from trade_ends e where e.offer = o.id) then
    raise exception 'This offer is no longer open.' using hint = 'kayfabb.refusal', errcode = 'P0001';
  end if;
  if o.account = take_offer.who then raise exception 'That''s your own offer.' using hint = 'kayfabb.refusal', errcode = 'P0001'; end if;
  if jsonb_typeof(take_offer.picks) = 'array' then
    select coalesce(array_agg(distinct (pk ->> 'pack')::uuid), '{}'), coalesce(bool_or(pk ->> 'item' = 'gear'), false) into ids, gear_picked
    from jsonb_array_elements(take_offer.picks) a
    cross join lateral jsonb_array_elements(case when jsonb_typeof(a) = 'array' then a else '[]'::jsonb end) pk
    where jsonb_typeof(pk) = 'object' and (pk ->> 'item' = 'gear' or (pk ->> 'item' = 'pack' and jsonb_typeof(pk -> 'pack') = 'string' and pk ->> 'pack' ~* uuid_re));
    ids := array_remove(ids, null);
  end if;
  ids := ids || coalesce((select array_agg(l.pack) from trade_lines l where l.offer = o.id and l.pack is not null), '{}');
  -- The offer's own escrowed packs, and the picked packs the taker bought or was moved; any other picked id is not locked and is refused as one the taker does not hold.
  perform 1 from packs pk where pk.id = any (ids) and (pk.id in (select l.pack from trade_lines l where l.offer = o.id and l.pack is not null)
    or pk.account = take_offer.who or exists (select 1 from pack_moves m where m.pack = pk.id and m.to_account = take_offer.who)) order by pk.id for update;
  perform 1 from accounts a where a.id = take_offer.who for no key update;
  if not found then raise exception 'there is no such account' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  if gear_picked then perform pg_advisory_xact_lock(hashtext('kayfabb.outfit'), hashtext(take_offer.who::text)); end if;
  why := trade_picks_problem(o.id, take_offer.who, take_offer.picks);
  if why is not null then raise exception '%', why using hint = 'kayfabb.refusal', errcode = '22023'; end if;

  -- The taker's picks, out of the taker's hand and into the offerer's.
  for arr, line in select e, x::integer from jsonb_array_elements(take_offer.picks) with ordinality t(e, x) loop
    for p in select e from jsonb_array_elements(arr) e loop
      n := (p ->> 'n')::integer;
      if p ->> 'item' = 'card' then
        insert into card_ledger (account, card, kind, price, offer) select take_offer.who, p ->> 'card', 'traded_out', 0, o.id from generate_series(1, n);
        insert into card_ledger (account, card, kind, price, offer) select o.account, p ->> 'card', 'traded_in', 0, o.id from generate_series(1, n);
        insert into trade_picks (offer, line, card, count) values (o.id, line, p ->> 'card', n);
      elsif p ->> 'item' = 'gear' then
        insert into gear_ledger (account, gear, kind, offer) select take_offer.who, p ->> 'gear', 'traded_out', o.id from generate_series(1, n);
        insert into gear_ledger (account, gear, kind, offer) select o.account, p ->> 'gear', 'traded_in', o.id from generate_series(1, n);
        insert into trade_picks (offer, line, gear, count) values (o.id, line, p ->> 'gear', n);
      else
        insert into pack_moves (pack, offer, kind, to_account) values ((p ->> 'pack')::uuid, o.id, 'traded', o.account);
        insert into trade_picks (offer, line, pack, count) values (o.id, line, (p ->> 'pack')::uuid, 1);
      end if;
    end loop;
  end loop;
  -- The escrow, to the taker.
  insert into card_ledger (account, card, kind, price, offer)
  select take_offer.who, l.card, 'traded_in', 0, o.id from trade_lines l cross join generate_series(1, l.count) where l.offer = o.id and l.side = 'give' and l.card is not null order by l.n;
  insert into gear_ledger (account, gear, kind, offer)
  select take_offer.who, l.gear, 'traded_in', o.id from trade_lines l cross join generate_series(1, l.count) where l.offer = o.id and l.side = 'give' and l.gear is not null order by l.n;
  insert into pack_moves (pack, offer, kind, to_account) select l.pack, o.id, 'traded', take_offer.who from trade_lines l where l.offer = o.id and l.side = 'give' and l.pack is not null order by l.pack;
  insert into trade_ends (offer, how, taker, account) values (o.id, 'taken', take_offer.who, o.account);
  delete from trade_open where trade_open.offer = o.id;
  perform trade_alert(o.account, 'tradeTaken', o.id);
  return jsonb_build_object('offer', o.id, 'got', trade_given(o.id), 'gave', take_offer.picks);
end $$;
revoke execute on function take_offer(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function take_offer(uuid, uuid, jsonb) to service_role;

-- ---- 9. withdraw_offer, close_offer_as_admin, expire_trade_offers ----

-- An offer that is not the caller's, one that has ended and one that never was are refused in one sentence: the refusal says nothing of who owns an offer.
create function withdraw_offer(who uuid, offer uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o trade_offers;
begin
  select * into o from trade_offers t where t.id = withdraw_offer.offer for update;
  if not found or o.account <> withdraw_offer.who or exists (select 1 from trade_ends e where e.offer = o.id) then
    raise exception 'No such open offer.' using hint = 'kayfabb.refusal', errcode = 'P0002';
  end if;
  perform trade_return(o.id, 'withdrawn');
  return jsonb_build_object('offer', o.id, 'returned', trade_given(o.id));
end $$;
revoke execute on function withdraw_offer(uuid, uuid) from public, anon, authenticated;
grant execute on function withdraw_offer(uuid, uuid) to service_role;

-- An admin ends any open offer: its escrow goes back, and its offerer is told (tradeClosed), as close_poll_as_admin (0423) is guarded.
create function close_offer_as_admin(offer uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o trade_offers;
begin
  perform only_admins('closes a trade offer');
  select * into o from trade_offers t where t.id = close_offer_as_admin.offer for update;
  if not found or exists (select 1 from trade_ends e where e.offer = o.id) then
    raise exception 'No such open offer.' using hint = 'kayfabb.refusal', errcode = 'P0002';
  end if;
  perform trade_return(o.id, 'closed');
  -- Answers the offer alone: what went back is its offerer's, and a pack's id is nobody's but its holder's.
  return jsonb_build_object('offer', o.id);
end $$;
revoke execute on function close_offer_as_admin(uuid) from public, anon, service_role;
grant execute on function close_offer_as_admin(uuid) to authenticated;

-- The sweep: up to 500 offers past their time with no end, the oldest first, each locked `skip locked` (a take or a withdrawal in flight keeps its offer, and the next sweep finds it ended or still open), and each end
-- re-read after its lock (trade_return), since the list was read before it. Answers how many it ended.
create function expire_trade_offers() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  ids uuid[];
  id uuid;
  done bigint := 0;
begin
  select coalesce(array_agg(x.id), '{}') into ids from (
    select t.id from trade_open x join trade_offers t on t.id = x.offer where x.ends_at <= now() order by x.ends_at, x.offer limit 500 for update of t skip locked
  ) x;
  foreach id in array ids loop
    if trade_return(id, 'expired') then done := done + 1; end if;
  end loop;
  return done;
end $$;
revoke execute on function expire_trade_offers() from public, anon, authenticated;
grant execute on function expire_trade_offers() to service_role;

-- ---- 10. The job ----

create function schedule_trade_expiry() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  id bigint;
begin
  id := cron.schedule('kayfabb-trade-expiry', '*/5 * * * *', 'select public.expire_trade_offers(); select public.record_job_run(''kayfabb-trade-expiry'');');
  perform note_job_scheduled('kayfabb-trade-expiry');
  return id;
end $$;
revoke execute on function schedule_trade_expiry() from public, anon, authenticated, service_role;
select schedule_trade_expiry();
-- ---- 11. A card that leaves the game closes the offers that name it ----

-- The rows of a card that has left are refused at commit (card_ledger_gone_card, 0404) but for the seed's own moves; the `unescrowed` row that gives a leaving card's copy back to its offerer, written by card_leaves in the
-- transaction that retires the card, is one of those moves, so it joins them. Copied whole from 0404_card_retirement.sql with `unescrowed` added. No other path writes one for a card that has left: card_leaves holds each
-- offer's row and closes it before the card is marked, and a withdrawal or an expiry that waited on that finds the offer ended.
create or replace function card_ledger_gone_card() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.kind not in ('renamedOut', 'withdrawn', 'unescrowed') and exists (select 1 from card_kinds k where k.key = new.card and k.gone_at is not null) then
    raise exception 'that card has left the game' using hint = 'kayfabb.refusal', errcode = 'P0001';
  end if;
  return null;
end $$;
revoke execute on function card_ledger_gone_card() from public, anon, authenticated;

-- Closes every open offer with a line (give or want) that names the card, in offer order, each as an admin's close does. The offer rows are locked first and each end re-read, so an offer taken or withdrawn while this waited is left as it is.
create function trade_close_for_card(card text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  ids uuid[];
  id uuid;
  done integer := 0;
begin
  select coalesce(array_agg(x.id), '{}') into ids from (
    select t.id from trade_offers t
    where exists (select 1 from trade_lines l where l.offer = t.id and l.card = trade_close_for_card.card) and not exists (select 1 from trade_ends e where e.offer = t.id)
    order by t.id for update of t
  ) x;
  foreach id in array ids loop
    if trade_return(id, 'closed') then done := done + 1; end if;
  end loop;
  return done;
end $$;
revoke execute on function trade_close_for_card(text) from public, anon, authenticated, service_role;

-- card_leaves, copied whole from 0463_giftbox_gives.sql, with one call added after its first check (trade_close_for_card).
create or replace function card_leaves(old text, became text, refund integer) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  pays jsonb;
  pay jsonb;
  holders uuid[];
  copies bigint := 0;
begin
  if (card_leaves.became is null) = (card_leaves.refund is null) then raise exception 'a card leaves renamed or withdrawn, not both and not neither' using errcode = '22023'; end if;
  if exists (select 1 from card_kinds k where k.key = card_leaves.old and k.gone_at is not null) then return 0; end if;
  -- Every open offer that names the card (a copy in escrow, or an exact line that wants it) is closed first, as an admin's close does (escrow back to its offerer, a tradeClosed alert), before any copy is moved or refunded:
  -- the offers' rows are locked in id order before the accounts' (take_offer locks the offer and then its taker's account), and the returned copies are counted below as any held copy is.
  -- The card's row first, `for no key update` (a ledger insert's foreign key, key share, does not wait for it; post_offer's `for share` does): a post in flight commits first and is closed here, and a post that starts
  -- later waits and is refused. Then the offers, then the accounts.
  perform 1 from card_kinds k where k.key = card_leaves.old for no key update;
  if exists (select 1 from card_kinds k where k.key = card_leaves.old and k.gone_at is not null) then return 0; end if;
  perform trade_close_for_card(card_leaves.old);
  select coalesce(array_agg(h.account), '{}') into holders
  from (select l.account from card_ledger l where l.card = card_leaves.old union select f.account from face_down f where f.card = card_leaves.old and f.account is not null
        union select g.account from gift_box g where g.card = card_leaves.old or (g.how = 'give' and card_leaves.refund is not null and exists (select 1 from card_kinds e where e.key = g.card and e.became = card_leaves.old and e.gone_at is not null))) h;
  perform 1 from accounts a where a.id = any (holders) order by a.id for no key update;
  -- The boxes that hold the card: their rows are locked, in box order and after the accounts (open_gift takes the opener's account and then the box's row), so an open or an end in flight commits first and is counted, and none starts
  -- between this count and the write (open_gift's and reverse_card's own checks then see the card gone). Before the table lock below, never after it: an open holds its box's row and then inserts.
  perform 1 from gift_box g where g.card = card_leaves.old or (g.how = 'give' and card_leaves.refund is not null and exists (select 1 from card_kinds e where e.key = g.card and e.became = card_leaves.old and e.gone_at is not null)) order by g.box for update;
  -- A withdrawal's wallets, in id order and before the table lock below: the refund locks a wallet after the table, and a purchase (buy_card, buy_pack) locks the wallet first and inserts into the ledger after, taking no account row,
  -- so a purchase holding a wallet and waiting for the table would deadlock with a move that took the table first and then waited for that wallet. Taken here, the move waits for the purchase to commit and counts its copy.
  -- (An account that holds nothing yet, and so is not in `holders`, is refunded only if a purchase in flight commits first; its wallet is free by the time the refund wants it.)
  if card_leaves.refund is not null then perform 1 from wallets w where w.account = any (holders) order by w.account for update; end if;
  -- The ledger's table lock (share row exclusive): it waits for every insert in flight to commit, so a copy bought, found or caught as the card leaves is counted, and it makes later inserts wait until this commits, where the
  -- constraint trigger below refuses a copy of a card that has left. Taken after the account rows and the wallets, never before: a play holds its account row and then inserts, so a seed that held the table first and waited for the account would
  -- wait on a play that waits for the table. Taken this way round, whoever holds a ledger row in flight and is waited for holds no account row this waits on (play_card and take_back lock the account before they insert), and
  -- a copy that reaches an account this did not lock is stopped by the table lock all the same. Once per key ever: a key already gone returned above, and the lock is let go at commit.
  lock table card_ledger in share row exclusive mode;
  -- After the locks, so a card that left while this waited is seen.
  update card_kinds k set gone_at = now(), became = card_leaves.became, refund = card_leaves.refund, retired_at = null where k.key = card_leaves.old and k.gone_at is null;
  if not found then return 0; end if;
  -- A renamed card whose own earlier names pointed at it: they point at the newest card now, so a chain needs only one step (card_now takes one) and a stored `became` is always a card in print or the withdrawn
  -- card its copies were refunded as. One row per earlier name of the card that left (card_kinds is a catalog of a few hundred rows; a scan of it, once, when a card is renamed).
  if card_leaves.became is not null then
    update card_kinds k set became = card_leaves.became where k.became = card_leaves.old and k.gone_at is not null;
  end if;
  with held as materialized (
    select a.account, sum(a.n) as n from (
      select l.account, sum(card_row_sign(l.kind, l.act, l.pack)) as n
      from card_ledger l where l.card = card_leaves.old group by l.account
      union all
      select f.account, count(*) from face_down f
      where f.card = card_leaves.old and f.account is not null and f.ends_at <= now() and not back_closed(f.play)
        and not exists (select 1 from card_ledger m where m.kind in ('renamedOut', 'withdrawn') and m.act = f.play)
      group by f.account) a
    group by a.account having sum(a.n) > 0
  ), live as materialized (
    select f.account, f.play from face_down f where f.card = card_leaves.old and f.account is not null and f.ends_at > now() and not back_closed(f.play)
    -- A copy inside a present nobody has opened or ended is held as a live back's copy is: the play already took it out of the hand, so its row names the box's Act and only marks the box, and it is refunded or renamed in hand with the rest.
    -- An opened box has handed its copy on (a give) or sent it back (a returned row), and an ended one has returned it.
    -- A card given that is renamed keeps its copy in the box: the opener (or the giver, at an admin's end) is given the new card from the box itself (open_gift, reverse_card), so only a Move to spring is moved by a rename.
    -- A withdrawal takes every box: the one on the card, and a given one whose card was renamed to this one earlier (its earlier name points at it still), so its copy is refunded here, once.
    union all
    select g.account, g.box from gift_box g
    where (card_leaves.refund is not null or g.how = 'spring') and (g.card = card_leaves.old or (g.how = 'give' and card_leaves.refund is not null and exists (select 1 from card_kinds e where e.key = g.card and e.became = card_leaves.old and e.gone_at is not null)))
      and not exists (select 1 from acts o where o.kind = 'open_gift' and o.target_act_id = g.box) and not card_ended(g.box)
  ), tot as materialized (
    select coalesce(h.account, v.account) as account, coalesce(h.n, 0) + coalesce(v.n, 0) as n
    from held h full join (select x.account, count(*) as n from live x group by x.account) v on v.account = h.account
  ), out_held as (
    insert into card_ledger (account, card, kind, price)
    select h.account, card_leaves.old, case when card_leaves.became is not null then 'renamedOut' else 'withdrawn' end, coalesce(card_leaves.refund, 0) from held h, generate_series(1, h.n::integer)
    returning 1
  ), out_live as (
    insert into card_ledger (account, card, kind, price, act)
    select v.account, card_leaves.old, case when card_leaves.became is not null then 'renamedOut' else 'withdrawn' end, coalesce(card_leaves.refund, 0), v.play from live v
    returning 1
  ), in_new as (
    insert into card_ledger (account, card, kind, price)
    select t.account, card_leaves.became, 'renamedIn', 0 from tot t, generate_series(1, t.n::integer) where card_leaves.became is not null
    returning 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('account', t.account, 'n', t.n) order by t.account), '[]'::jsonb) into pays from tot t;
  for pay in select p from jsonb_array_elements(pays) p loop
    copies := copies + (pay ->> 'n')::bigint;
    if card_leaves.refund is not null then perform wallet_move((pay ->> 'account')::uuid, card_leaves.refund::bigint * (pay ->> 'n')::bigint, 'withdrawal', null, null); end if;
  end loop;
  return copies;
end $$;
revoke execute on function card_leaves(text, text, integer) from public, anon, authenticated;
grant execute on function card_leaves(text, text, integer) to service_role;

