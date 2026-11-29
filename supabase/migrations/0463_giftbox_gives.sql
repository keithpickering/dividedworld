-- A box that gives, in the database (docs/plans/2026-11-28-gear-in-the-giftbox-plan.md, Task 1; design docs/plans/2026-11-28-gear-in-the-giftbox-design.md, sections 1 to 4, 8 and 9).
-- A present holds one of three things: a Move to spring (0457, 0458), a card to give, or a piece of gear to give. A card to give goes into the post author's hand when the box is opened; a gear goes into their wardrobe, unworn. Every box looks the same from outside:
-- its Act, its payload and its price say nothing of the contents. Once opened, the open Act names what was inside for every outcome. Each function here is copied whole from its latest definition on main (found across the migrations), with only the change named.
--
--   1. gear_ledger        gains `act` (the Act a row names) and the kinds `wrapped` (out), `given` and `unwrapped` (in); `act` is set exactly for those three. The Trading Post plan (docs/plans/2026-11-21-trading-post-plan.md, Task 2) has not landed on main, so this lays the shape down as the plan
--                         says and the Trading Post's build adds its kinds to it. gear_held is the rows in minus the rows out, and my_wardrobe counts the same way (copied whole from 0368_client_reads_plan_once.sql, which holds its latest definition; a gear with no copy left is not listed). set_outfit
--                         (0443) reads gear_held and is unchanged.
--   2. card_ledger        gains the kind `given` (in, price 0, `act` set): card_ledger_kind_check and card_ledger_check (0404) gain it; card_held (0404) counts it as a row in.
--   3. gift_box           gains `how` ('spring' or 'give', 'spring' for the rows 0457 wrote) and `gear`; `card` is nullable; exactly one of card and gear is set, and a gear is always given. No row is updated.
--   4. place_cast, play_card   copied whole from 0458_gift_writes.sql: they take `gift_how` and `gift_gear` as trailing defaults (the old signatures are dropped), so every caller works as it did. A card to give must not be out of print and carries no price, tokens or configuration; it meets neither the old
--                         voice nor a write's tokens, and needs a second copy held when it is the box's own card. A gear to give takes set_outfit's lock for the account (after the account's row), refuses "You hold no free {gear}" unless a copy is held and unworn, and writes a `wrapped` row naming the box.
--                         The database holds no gear names, so the refusal names the gear by its key (the engine's giftProblem and the form say the instance's name). A box a trap catches holds nothing.
--   5. open_gift          copied whole from 0458: the open Act's payload gains `how` and `inside` ({card} or {gear}) for every outcome, and `did` gains `given`. A give writes the opener's `given` row (a card at price 0, or a gear) naming the open, lands nothing and calls no place_cast.
--                         The locks are as before (the opener's account, the post, the box's Act, its gift_box row); the giver's account is not locked.
--   6. reverse_card       copied whole from 0457: an unopened gear box gives its copy back to the giver, unworn, in an `unwrapped` row naming the end; a card box returns its card as before.
--   7. my_returned_gifts  dropped, with its grant: the open Act now names the card, so the author needs no private path to it.
--   8. log_page          copied whole from 0423_rulings_alerts.sql: the page also carries `gives`, what each of the caller's own boxes on the page holds ({box, how, card, gear} from gift_box, found by the box Acts the page's own card rows name, and only where gift_box's account is the caller's), so the giver's wrap row names a gear or a card to give from the first minute.
--   9. my_gives          a view of the caller's own gift_box rows ({box, how, card, gear}), read by box for the boxes on a page of the log older than the first, which log_page's `gives` does not carry.
--  10. cosmetic_log_rows copied whole from 0367_cursor_bounds.sql (its latest definition, per-branch cursor bounds kept): the caller's own gear `given` (from an opened box) and `unwrapped` (from an admin's end of their own box) rows join the cosmetics read, so the log has a true row for each wherever the box's own rows are not loaded.
--  11. card_row_sign, card_held, card_leaves   card_row_sign (new) says which card_ledger kinds are in and which are out; card_held (section 2) and card_leaves (copied whole from 0404) both count through it, so a `given` copy is moved as a bought one is. card_leaves also moves the copy inside
--                         each unopened, unended box holding the card as it moves a live back's, its rows naming the box's Act. open_gift (section 5), on a box whose card has left the game, writes its open Act as `returned` with the why "that card has left the game" and no card row, and calls no place_cast;
--                         reverse_card (section 6) writes the end and no `returned` row for such a card.
--                         The exception is a card GIVEN (how 'give') that is RENAMED (the owner's answer on renames): card_leaves leaves its copy in the box, the open gives the opener a `given` row of the card's current key (card_now) with the open Act's `inside` {card: as wrapped, became: the key given},
--                         and an admin's end returns that current key to the giver. A Move to spring that is renamed, and any box whose card is withdrawn, are moved and refunded as above; a withdrawal also refunds a give box whose card was renamed to the withdrawn one earlier.
--                         (Sections 2, 5 and 6 are edited in place: this file is unmerged.)
--
-- Append-only: nothing here updates or deletes a row. Ways out: an unopened box waits, with its copy or card inside, until the author opens it or an admin ends it, and an admin's end gives it back to the giver. Masks: the open Act names what was inside only once the box is opened, which both players were told
-- before acting; the wrap's refusals are computed from the caller's own hand and wardrobe. Cost at a busy instance's scale: a wrap adds one gift_box row and one gear row, an open one Act and one ledger row; gear_held counts a gear's rows for one account, by (account, gear).

-- ---- 1. gear_ledger ----

alter table gear_ledger add column act uuid references acts (id);
-- The kind check 0205 wrote inline has a name Postgres generated: find it in pg_constraint rather than guess it.
do $$
declare cname text;
begin
  select c.conname into cname from pg_constraint c
  where c.conrelid = 'public.gear_ledger'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%''granted''%' and pg_get_constraintdef(c.oid) not like '%event%';
  if cname is null then raise exception 'gear_ledger has no kind check to widen'; end if;
  execute format('alter table gear_ledger drop constraint %I', cname);
end $$;
alter table gear_ledger add constraint gear_ledger_kind_check check (kind in ('found', 'granted', 'wrapped', 'given', 'unwrapped'));
alter table gear_ledger add constraint gear_ledger_act_check check ((kind in ('wrapped', 'given', 'unwrapped')) = (act is not null));
create index gear_ledger_act on gear_ledger (act) where act is not null;

-- Which way a gear row moves a count: +1 for a row in, -1 for a row out. This is the one place that says which kinds are out (`wrapped` is the only one today); the Trading Post's out kinds are added here, and gear_held and
-- my_wardrobe both count through it, so the two lists cannot drift.
create or replace function public.gear_row_sign(kind text) returns integer
language sql immutable set search_path = public, pg_temp as $$
  select case when kind = 'wrapped' then -1 else 1 end
$$;
-- Only the security definer counts above call it, as its owner; no API role does.
revoke execute on function gear_row_sign(text) from public, anon, authenticated;

-- The copies of a gear an account holds: the rows in minus the rows out (gear_row_sign says which). Copied whole from 0205_gear.sql.
create or replace function gear_held(who uuid, gear text) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum(gear_row_sign(l.kind)), 0)::integer from gear_ledger l where l.account = who and l.gear = gear_held.gear
$$;

-- my_wardrobe, copied whole from 0368_client_reads_plan_once.sql: the copies held are the rows in minus the rows out, and a gear with none left is not listed.
create or replace function public.my_wardrobe()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
 set plan_cache_mode = force_generic_plan
 set jit = off
as $function$
#variable_conflict use_column
begin
  return (
  select coalesce(jsonb_agg(jsonb_build_object('gear', h.gear, 'rarity', k.rarity, 'held', h.held,
      'worn_by', coalesce((select jsonb_agg(w.character order by w.character) from characters c join gear_worn w on w.character = c.id
                           where c.owner = signed_in_account() and w.gear = h.gear), '[]'::jsonb)) order by h.gear), '[]'::jsonb)
  from (select l.gear, coalesce(sum(gear_row_sign(l.kind)), 0)::integer as held
        from gear_ledger l where l.account = signed_in_account() group by l.gear) h
  join gear_kinds k on k.key = h.gear
  where h.held > 0
  );
end
$function$;

-- ---- 2. card_ledger, card_held ----

alter table card_ledger drop constraint card_ledger_kind_check;
alter table card_ledger add constraint card_ledger_kind_check check (kind in ('bought', 'played', 'pulled', 'caught', 'returned', 'found', 'renamedOut', 'renamedIn', 'withdrawn', 'given'));
alter table card_ledger drop constraint card_ledger_check;
alter table card_ledger add constraint card_ledger_check check (
  case when kind in ('played', 'caught', 'returned', 'given') then act is not null
       when kind in ('bought', 'pulled', 'found', 'renamedIn') then act is null
       else true end);
alter table card_ledger add constraint card_ledger_given_is_free check (kind <> 'given' or price = 0);

-- Which way a card_ledger row moves a copy in a hand: +1 for a row in (`given` among them), -1 for a copy that left (a play, or a renamedOut or withdrawn row that names no Act and no pack: a copy that left the hand), and 0 for a row that only marks one
-- (a renamedOut or withdrawn row naming a back's play or a box's Act, which the play already took out; a withdrawn row naming a pack, a copy that never entered the hand). This is the one place that says which kinds are in and which are out: card_held
-- and card_leaves both count through it, so the two cannot drift (0463's `given` was added to card_held alone, and a card that left took no copy a player was given).
create or replace function public.card_row_sign(kind text, act uuid, pack uuid) returns integer
language sql immutable set search_path = public, pg_temp as $$
  select case when kind in ('bought', 'pulled', 'caught', 'returned', 'found', 'renamedIn', 'given') then 1
              when kind = 'played' or (kind in ('renamedOut', 'withdrawn') and act is null and pack is null) then -1
              else 0 end
$$;
-- Pure, reading no table: card_held, a security invoker an API role calls, counts through it, so the signed-in role may execute it (a visitor may not).
revoke execute on function card_row_sign(text, uuid, uuid) from public, anon;
grant execute on function card_row_sign(text, uuid, uuid) to authenticated, service_role;

-- card_held, copied whole from 0404_card_retirement.sql: the rows are counted through card_row_sign.
create or replace function card_held(who uuid, card text) returns integer
language sql stable set search_path = public, pg_temp as $$
  select (coalesce(sum(card_row_sign(l.kind, l.act, l.pack)), 0)
          + (select count(*) from face_down f
             where f.account = card_held.who and f.card = card_held.card and f.ends_at <= now() and not back_closed(f.play)
               and not exists (select 1 from card_ledger m where m.kind in ('renamedOut', 'withdrawn') and m.act = f.play)))::integer
  from card_ledger l where l.account = card_held.who and l.card = card_held.card
$$;

-- ---- 3. gift_box ----

alter table gift_box add column how text not null default 'spring' check (how in ('spring', 'give'));
alter table gift_box add column gear text references gear_kinds (key);
alter table gift_box alter column card drop not null;
alter table gift_box add constraint gift_box_holds_one check ((card is null) <> (gear is null) and (gear is null or how = 'give'));

-- ---- 4. place_cast, play_card ----

drop function place_cast(uuid, text, uuid, jsonb, text, text, uuid, uuid, integer, jsonb, uuid, text, jsonb, integer, uuid, integer);
CREATE OR REPLACE FUNCTION public.place_cast(caster uuid, card text, target uuid, config jsonb, message text, reach text, from_post uuid, payer uuid, price integer, marker jsonb DEFAULT '{}'::jsonb, in_board_thread uuid DEFAULT NULL::uuid, gift_card text DEFAULT NULL::text, gift_config jsonb DEFAULT NULL::jsonb, gift_price integer DEFAULT 0, as_id uuid DEFAULT NULL::uuid, gift_tokens integer DEFAULT NULL::integer, gift_how text DEFAULT 'spring'::text, gift_gear text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  target_kind text;
  author uuid;
  in_thread uuid;
  on_post uuid := target;
  written uuid := coalesce(place_cast.as_id, gen_random_uuid());
  gift_kind card_kinds%rowtype;
  -- A gift's landing at an open names the open in its marker: it is the post's own checks alone, whatever has happened to its giver since.
  opening boolean := coalesce(place_cast.marker ? 'opened', false);
  kind_of card_kinds%rowtype;
  layer integer;
  said text := coalesce(message, '');
  warded text;
  sprung jsonb;
  up integer;
  ends timestamptz;
  live_board timestamptz;
  where_words text;
  target_name text;
  staff_caster boolean;
  drive_id uuid;
  drive_up integer;
  quad text;
  w_why text;
  w_opens timestamptz;
  w_closes timestamptz;
  last_settled timestamptz;
  rode boolean := false;
  is_instant boolean;
  is_relief boolean;
  lightest integer;
  took integer;
  relief_rows jsonb;
  lifts jsonb;
  landing text;
  shown uuid;
  lands boolean := true;
  handed jsonb;
  shot_play uuid;
  shot_up_to text;
  shot_card text;
  shot_tried uuid[] := '{}';
  shot_try integer;
  passed_ward text;
  passed_back boolean := false;
  is_unban boolean;
  cut_play uuid;
  cut_words text;
  full_words text;
  frozen text;
  rewind_to uuid;
  rewind_why text;
  rewind_point timestamptz;
begin
  select c.staff is not null into staff_caster from characters c where c.id = caster;
  if staff_caster is null then raise exception 'there is no such character' using errcode = 'P0002'; end if;
  -- Nobody pays for a staff character's card, and a player's is always paid for: the two must agree before anything is written.
  if staff_caster is distinct from (payer is null) then
    raise exception 'a staff character''s card is paid by no one, and a player''s by its player' using errcode = '22023';
  end if;
  if payer is null and coalesce(price, 0) <> 0 then raise exception 'a staff character''s card costs nothing' using errcode = '22023'; end if;
  if octet_length(coalesce(config, '{}')::text) > 4096 then raise exception 'a card''s configuration is at most 4 KB' using hint = 'kayfabb.refusal', errcode = '22001'; end if;
  if char_length(said) > 200 then raise exception 'the message is at most 200 characters' using hint = 'kayfabb.refusal', errcode = '22001'; end if;
  if reach is null or reach not in ('post', 'character', 'thread', 'board') then
    raise exception 'a card lands on a post, a character, a thread or a board' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  select * into kind_of from card_kinds k where k.key = place_cast.card;
  if kind_of.key is null then raise exception 'there is no such card' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  -- A gift that writes meets the old voice at its landing too (the wrap asked it, and the voice may be off by the open): refused as any play of it is, so the open returns the gift with these words.
  if opening then perform require_old_voice(place_cast.card); end if;
  -- A card wrapped in another (design 1.4): a wrapper carries a gift and no other card does; the gift is one a present may hold, in giftProblem's words (engine/rules/cards.ts). The gift's own configuration is the Edge Function's to read with the card's rules,
  -- as every card's is; the hand's check and the price are play_card's. Left in the order the fake answers them.
  -- A present holds one of three things (0463): a Move to spring, a card to give, or a gear to give. `gift_how` says which way a card goes; a gear is always given. A box with a gift holds exactly one of a card and a gear.
  if gift_how is null or gift_how not in ('spring', 'give') then raise exception 'a present is sprung or given' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if gift_card is not null and gift_gear is not null then raise exception 'a present holds a card or a gear, not both' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if gift_gear is not null and gift_how <> 'give' then raise exception 'a gear is given, never sprung' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if kind_of.wraps and gift_card is null and gift_gear is null then raise exception '% holds a card: choose the card to wrap in it', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if not kind_of.wraps and (gift_card is not null or gift_gear is not null) then raise exception 'only a present holds a card, and % is not one', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if gift_gear is not null then
    if reach is distinct from 'post' then raise exception 'a present is left on a post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    if not exists (select 1 from gear_kinds g where g.key = gift_gear) then raise exception 'there is no gear "%"', gift_gear using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
    if gift_tokens is not null then raise exception 'a gear buys no tokens' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    if payer is null then raise exception 'a staff character''s card holds no gift' using errcode = '22023'; end if;
  elsif gift_card is not null then
    if reach is distinct from 'post' then raise exception 'a present is left on a post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    select * into gift_kind from card_kinds k where k.key = gift_card;
    if gift_kind.key is null then raise exception 'there is no card "%"', gift_card using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
    if gift_how = 'give' then
      -- A card to give is any card held, of any rarity and type, a present included (engine/rules/cards.ts, giftProblem); only an out-of-print card is not given. It lands nowhere, so it has no price, tokens or configuration of its own.
      if gift_kind.retired_at is not null then raise exception '% is out of print, so it can''t be given', gift_kind.name using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      if coalesce(gift_price, 0) <> 0 or gift_tokens is not null or coalesce(gift_config, '{}'::jsonb) <> '{}'::jsonb then raise exception 'a card that is given has no price, tokens or configuration' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    else
      if gift_kind.wraps then raise exception 'a present can''t hold another present' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      if gift_kind.play <> 'cast' or not ('post' = any (gift_kind.reaches)) then raise exception 'a present holds a Move that is cast on a post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      if gift_kind.needs_message is not null or gift_kind.replies or gift_kind.surface then raise exception 'a present can''t hold a card that needs words of its own' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      -- A card that writes is a gift (#1274): its tokens are bought now, as at any play of it, and the open lands the write with them.
      perform require_write_tokens(gift_card, gift_tokens);
      if octet_length(coalesce(gift_config, '{}')::text) > 4096 then raise exception 'a card''s configuration is at most 4 KB' using hint = 'kayfabb.refusal', errcode = '22001'; end if;
    end if;
    if payer is null then raise exception 'a staff character''s card holds no gift' using errcode = '22023'; end if;
  elsif gift_tokens is not null then
    raise exception 'only a present buys tokens for a gift' using hint = 'kayfabb.refusal', errcode = '22023';
  elsif gift_how is distinct from 'spring' then
    raise exception 'only a present is given' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- The gift's own extra price is part of the price the caller computed, and nothing else is.
  if coalesce(gift_price, 0) < 0 or (gift_card is null and coalesce(gift_price, 0) <> 0) or coalesce(gift_price, 0) > coalesce(price, 0) then
    raise exception 'a gift''s price is between 0 and what the play costs' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if kind_of.play = 'set' then raise exception '% is set face down on your own post' , kind_of.name using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if kind_of.play not in ('cast', 'use') then raise exception '% is not played on a post', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if not (reach = any (kind_of.reaches)) then
    raise exception 'this card lands on %', reach_list(kind_of.reaches) using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- A Gimmick never goes on a board, whatever its card lists (the catalog check refuses a card that lists one).
  if kind_of.play = 'use' and reach = 'board' then
    raise exception '% is never used on a board', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- A staff character casts no card that carries a gimmick (a cast earn): the settlement leaves a staff character's Acts out, so the play's Lens would claim a boost that is never paid. Plain words, no refusal hint:
  -- a pool persona is never offered one (cards.ts, staffOffers), so this is for a caller that skipped the offer.
  if staff_caster and kind_of.play = 'cast' and kind_of.gimmick is not null then
    raise exception 'a staff character casts no card that carries an earn' using errcode = '22023';
  end if;
  -- Nor a card with a discipline: infract refuses a staff character, and the staff's rulings are The System's own, which these are player moves around. Plain words, no refusal hint, for the same reason.
  if staff_caster and kind_of.play = 'cast' and kind_of.discipline is not null then
    raise exception 'a staff character casts no card that has a discipline' using errcode = '42501';
  end if;
  -- Nor a card that ends a Gimmick: the Gimmick it names is a player's play, and a persona does not choose one (the Buzzkill design, section 2.5). Plain words, no refusal hint, for the same reason.
  if staff_caster and kind_of.cuts is not null then
    raise exception 'a staff character casts no card that ends a Gimmick' using errcode = '42501';
  end if;
  -- A relief or an unban is over when it lands (card notes, Part 5): it leaves no effect, takes no place in a stack and has no time up, so it writes no `ends` and no play_reach row.
  is_relief := kind_of.discipline ->> 'kind' = 'relief';
  is_unban := coalesce(kind_of.discipline ->> 'kind' = 'unban', false);
  -- A card that cuts is over when it lands too: no `ends`, no play_reach row, no layer, no place in a stack. The play it names is read here only when it is a uuid (cut_refusal says the rest).
  is_instant := coalesce(kind_of.discipline ->> 'kind' in ('relief', 'unban'), false) or kind_of.cuts is not null;
  if kind_of.cuts is not null and config ->> 'play' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then cut_play := (config ->> 'play')::uuid; end if;

  if reach = 'post' then
    -- The target's row is locked, so plays on one post are laid one at a time and each counts the last.
    select a.kind, a.character, a.thread into target_kind, author, in_thread from acts a where a.id = target for no key update;
    if not coalesce(post_kind(target_kind), false) then raise exception 'a card lands on a post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    -- Only a post's author opens its box, so a post no account owns (a staff character's) is turned away at the wrap, in the same words for every caster: who is on staff is public. The giver's own post is allowed.
    if (gift_card is not null or gift_gear is not null) and not exists (select 1 from characters c where c.id = author and c.owner is not null) then
      raise exception 'a present is left on a player''s post, since only its author can open it' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    -- A character locked out of the post's thread plays nothing there. Asked here, before the ward, the back or anything written, so the Move that springs a lockout is not refused by the lockout it springs: the spring is
    -- written below, after this, and nothing after it asks again. It reads the public spring alone, so the same words come whoever owns the caster.
    if not opening then perform not_locked_out(caster, in_thread); end if;
    if kind_of.play = 'use' and author is distinct from caster then
      raise exception '% is used on your own post' , kind_of.name using hint = 'kayfabb.refusal', errcode = '42501';
    end if;
    -- Task 4 (section 3), taking the fall: a fall is played on a post whose author is not hidden, on a player's post, and on another character's. Both read public facts of the post's author (a staff flag, a character: who wrote a post is public),
    -- and compare characters, never accounts, so a second mask of the author's account may take the fall and no refusal differs with who owns the caster or the author. The stack count below is as for any card.
    if kind_of.discipline ->> 'kind' = 'fall' then
      -- A post under a live author veil (0357) is shown under the stand-in to everyone, and a fall is all about whose post it is: the refusals below compare the caster with the TRUE author, so the author's own
      -- masks would meet the own-post words while every other caster's fall landed. So while the veil is up a fall is refused first, in one sentence and one code for every caster alike, before anything is
      -- paid or written (no Mod Bot visits a veiled post, so a fall there could not be taken before the veil ends in any case). The time is the veil's own end, public as the veil is.
      if author_veiled(target) then
        raise exception 'this post''s author is hidden until %; nobody takes the fall for it before then', refusal_time(author_veil_ends(target)) using hint = 'kayfabb.refusal', errcode = '42501';
      end if;
      if exists (select 1 from characters c where c.id = author and c.staff is not null) then
        raise exception '% is played on a player''s post', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023';
      end if;
      if author is not distinct from caster then
        raise exception '% is played on another character''s post', kind_of.name using hint = 'kayfabb.refusal', errcode = '42501';
      end if;
    end if;
    -- A card that stops quotes is not laid on a post that holds a card face down: a back springs on a quote, and the two would pull against each other. A back is live by the predicate place_set uses (public, since
    -- the back is); the post's row is locked above and place_set takes the same row first, so the two are laid one at a time.
    if kind_of.play = 'use' and kind_of.gimmick ->> 'kind' = 'noQuote'
       and exists (select 1 from face_down f where f.post = target and f.ends_at > now()
                   and not exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = f.play::text)
                   and not exists (select 1 from acts s where s.kind = 'take_back' and (s.payload ->> 'set') = f.play::text)) then
      raise exception '% stops quotes, and this post holds a card face down; take that card back first', kind_of.name using hint = 'kayfabb.refusal', errcode = '23505';
    end if;
    -- One global order over play_reach rows: every cast takes the caster's live pierce rows up front, in ONE statement ordered by play id (a cut of a Gimmick on a character adds the named play's row to that same
    -- statement), before the loop below chooses which pierce to spend. The loop keeps its own choosing order (oldest first) but then takes no row it does not already hold, so no two casts can hold rows in opposite
    -- orders: a cut of a Cheap Shot and that Cheap Shot's spending cast, or two casts of one character, wait on one another's rows one way round only. cut_refusal is asked after the lock, so a play spent or
    -- ended while this waited is read as it now stands. The pierce loop never chooses the play a cut names: a cut spends no pierce on the Gimmick it ends (else reversing the cut would leave it ended by the pierce clause). (A pierce played after this statement by the same caster in another session is a row this one never holds.)
    if kind_of.play = 'cast' and not staff_caster then
      perform 1 from play_reach r join acts k on k.id = r.play join card_kinds ck on ck.key = k.payload ->> 'card'
      where r.character = caster and r.ends_at > now() and ck.gimmick ->> 'kind' = 'pierce'
      order by r.play for update of r;
    end if;
    -- The caster's pierce, locked last before the Ward check (no other writer locks a play_reach row), so two casts by one character take it one after the other, and the second, reading after the
    -- lock, finds it spent. A pierce is read by a cast alone (not a Use) and not by a staff character's, which holds none. A pierce found spent once the lock is held (a concurrent cast spent it) is
    -- set aside and the next live, unspent one is locked and asked in turn, at most three tries; a caster holding no other pierce goes on with none.
    if kind_of.play = 'cast' and not staff_caster then
      shot_tried := '{}';
      for shot_try in 1..3 loop
        select r.play, ck.gimmick ->> 'upTo', k.payload ->> 'card' into shot_play, shot_up_to, shot_card
        from play_reach r join acts k on k.id = r.play join card_kinds ck on ck.key = k.payload ->> 'card'
        where r.character = caster and r.ends_at > now() and ck.gimmick ->> 'kind' = 'pierce' and not card_ended(r.play) and r.play <> all (shot_tried) and r.play is distinct from cut_play
        order by k.created_at, k.id limit 1 for update of r;
        -- Asked again in a statement of its own, after the lock: a cast that held the row first may have spent it.
        exit when shot_play is null or not card_ended(shot_play);
        shot_tried := shot_tried || shot_play;
        shot_play := null; shot_up_to := null; shot_card := null;
      end loop;
    end if;
    -- A live ward Gimmick on the post turns away a cast its rarity, flavor or name covers, in the same words for everyone (cards.ts's wardWords). A pierce passes a ward whose card is no rarer than it.
    if kind_of.play = 'cast' then
      warded := ward_refusal('post', target, kind_of, shot_up_to);
      if warded is not null then raise exception '%', warded using hint = 'kayfabb.refusal', errcode = '42501'; end if;
      -- The freeze guards a play whose reach is the post, as the wards do and as the engine does (cards.ts, frozenRefusal): a card played from a rewound post at a character, a thread or a board is not on the post and is not turned away.
      -- A live rewind on the post turns away every card up to its rarity, in the same words for everyone (cards.ts's rewindWords), and a pierce passes a rewind whose card is no rarer than it. It sits right after the Ward and before
      -- the stack, the effects limit (post_room_words) and everything written: the post's row is held (above), as the limit is read under that same lock, so a rewind played at the same moment is seen by the card behind it. A rewind is face up,
      -- so the refusal reads public facts alone (the incoming card's rarity, the rewind's card and its time).
      frozen := rewind_refusal(target, kind_of, shot_up_to);
      if frozen is not null then raise exception '%', frozen using hint = 'kayfabb.refusal', errcode = '42501'; end if;
      if shot_play is not null then
        select w.card into passed_ward from wards_against('post', target, kind_of) w where rarity_rank(w.rarity) <= rarity_rank(shot_up_to) order by w.at, w.play limit 1;
      end if;
      -- What the card's landing refuses on this post (land_refusal): public facts alone, the same words for every caster, and before anything is written.
      landing := land_refusal(kind_of, target, coalesce(config, '{}'));
      if landing is not null then raise exception '%', landing using hint = 'kayfabb.refusal', errcode = land_refusal_code(landing); end if;
      -- A card that cuts: the Gimmick it names is up on this post and no rarer than its upTo (public plays and printed rarity alone, the same words for every caster). The post's row is held, so the Gimmicks are read as they stand.
      cut_words := cut_refusal(kind_of, 'post', target, coalesce(config, '{}'));
      if cut_words is not null then raise exception '%', cut_words using hint = 'kayfabb.refusal', errcode = '55000'; end if;
      -- A rewind names a point of this post's History: `to` is one of its versions, and showing that version must change what the post shows now (rewind_point_problem, the engine's words in the engine's order). A missing or malformed `to`
      -- is no version, so it gets the "pick a point" words and never a cast error. The point it names is written beside `ends` below, so the play is read as the post at that time for as long as it is up. The words read public facts alone
      -- (the post's versions and its plays), the same for every caster.
      if kind_of.rewind is not null then
        rewind_to := case when coalesce(config, '{}') ->> 'to' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (config ->> 'to')::uuid end;
        rewind_why := rewind_point_problem(target, rewind_to);
        if rewind_why is not null then raise exception '%', rewind_why using hint = 'kayfabb.refusal', errcode = '22023'; end if;
        rewind_point := rewind_point_at(target, rewind_to);
      end if;
    elsif kind_of.play = 'use' then
      -- A Use on the author's own post meets a live rewind's freeze as a Move does (a Use has no Ward asked of it and holds no pierce), in the same words and at the same place in the order, before the stack and the limit.
      frozen := rewind_refusal(target, kind_of);
      if frozen is not null then raise exception '%', frozen using hint = 'kayfabb.refusal', errcode = '42501'; end if;
    end if;
    -- A card with a time up ends at it, whatever it holds (a skim, a veil, a use card): the stack below and the end both read the play's `ends`.
    if kind_of.lasts is not null then ends := now() + kind_of.lasts; end if;
    -- The stack counts the plays still up: a caught play, an ended Use and a play beyond a post sitting here hold no place. The
    -- layer goes on from the last one taken, so no layer is taken twice (acts_card_layers); a play written before layers counts as
    -- one (0016).
    -- A skim card names the reaction quadrant it skims, one of the four, in its configuration.
    quad := coalesce(config, '{}') ->> 'quadrant';
    if kind_of.skim is not null and not coalesce(quad = any (array['excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative']), false) then
      raise exception 'this card names a reaction quadrant' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    -- A card that clears for good holds no place in its stack once its author has cleared it for every version of the post (effect_cleared with no version; the layer still counts it, so none is taken twice).
    select count(*) filter (where (k.payload ->> 'ends' is null or (k.payload ->> 'ends')::timestamptz > now()) and not card_ended(k.id)
                             and not (kind_of.clears_for_good and effect_cleared(k.id, null))),
           greatest(coalesce(max((k.payload ->> 'layer')::integer), 0), count(*)) + 1
      into up, layer
    from acts k where k.kind = 'card' and k.target_act_id = target and k.payload ->> 'card' = card and not (k.payload ? 'caught')
      and coalesce(k.payload ->> 'reach', 'post') = 'post' and not (k.payload ? 'instant');
    -- A drive card's stack is counted in the post's open drive only: the drive whose latest play, plus the card's `lasts`, is still ahead. A play joins it, or opens a drive of its own id.
    if kind_of.drive is not null then
      select d.drive, count(*) into drive_id, drive_up from drive_plays(target, card) d
      group by d.drive having max(d.created_at) + span_interval(kind_of.drive -> 'lasts') > now()
      order by max(d.created_at) desc limit 1;
      if drive_id is null then
        drive_id := written;
        up := 0;
      else
        up := drive_up;
        if up >= kind_of.stack then raise exception 'this post''s drive already carries % appeals', kind_of.stack using hint = 'kayfabb.refusal', errcode = '23505'; end if;
      end if;
    end if;
    if kind_of.skim is not null then
      -- A skim card's stack is one live play of it per quadrant on the post (the plays still up, as above), whatever the card's `stack` says.
      select count(*) into up from acts k
      where k.kind = 'card' and k.target_act_id = target and k.payload ->> 'card' = card and not (k.payload ? 'caught')
        and coalesce(k.payload ->> 'reach', 'post') = 'post' and k.payload #>> '{config,quadrant}' = quad
        and (k.payload ->> 'ends' is null or (k.payload ->> 'ends')::timestamptz > now()) and not card_ended(k.id);
      if up >= 1 then raise exception 'this post already carries that card for that quadrant' using hint = 'kayfabb.refusal', errcode = '23505'; end if;
    elsif up >= kind_of.stack then
      if kind_of.surface then raise exception 'This post is already a wall. Draw on it instead.' using hint = 'kayfabb.refusal', errcode = '23505'; end if;
      if kind_of.stack = 1 then raise exception 'this post already carries that card' using hint = 'kayfabb.refusal', errcode = '23505'; end if;
      raise exception 'this post already carries % of that card, the most it takes', kind_of.stack using hint = 'kayfabb.refusal', errcode = '23505';
    end if;
    -- A play that draws an effect takes a slot on the post, and the post's row is held, so two plays racing for the last slot land one at a time (post_room_words, 0411).
    if kind_of.draws_effect then
      full_words := post_room_words(target);
      if full_words is not null then raise exception '%', full_words using hint = 'kayfabb.refusal', errcode = '23505'; end if;
    end if;
    if kind_of.play = 'cast' then
      -- A cast on a post meets that post's back: a Trap Card that names this very card catches it, whatever its rarity, and takes it; a ride back lets it land and is paid by its votes (`did` is
      -- rode). Nothing pays out here, so spring_traps is given the card's key and neither a price nor a caster; the paying account goes only as the one who is not told of their own back.
      -- A rewind's own play lands frozen (design 2.6 and 4.3): it names a point of the post and takes hold at once, so no back already face down there catches or springs on it (the back stays set, and springs later where a trigger meets
      -- it once the rewind is over). The next play on the post meets the back as it always did, but under the rewind spring_traps springs nothing.
      if kind_of.rewind is null then
        sprung := spring_traps('cast', target, written, card, actor => payer, passing => shot_up_to, locking => caster);
      end if;
      -- A back the pierce passed answers `passed` and wrote nothing: the cast met no back.
      if sprung ->> 'passed' = 'true' then passed_back := true; sprung := null; end if;
      rode := sprung is not null and sprung -> 'payload' ->> 'did' = 'rode';
      -- The cast lands when no back caught it: it met none, or a back that rides, refunds or locks its caster out. The order is the Ward first (above), then the back, then the sign; a cast is handed back once at most.
      lands := sprung is null or sprung -> 'payload' ->> 'did' in ('rode', 'returned', 'lockedOut');
      if lands and payer is not null then
        if sprung -> 'payload' ->> 'did' = 'returned' then
          handed := jsonb_build_object('by', sprung -> 'payload' ->> 'set', 'card', sprung -> 'payload' ->> 'card');
        else
          -- The post's live refunds Gimmick: the latest play on this post whose card has refunds, is still up, names this card's flavor and has handed back fewer casts than its count. A card that cuts is never handed back by the Gimmick it names (the owner's answer, #965): the cutting card is consumed; a cut of another Gimmick is handed back by a refunds Gimmick still up as any Salty Move is. The post's row is locked
          -- above, so two casts are counted one after the other.
          select jsonb_build_object('by', k.id, 'card', k.payload ->> 'card') into handed
          from acts k join card_kinds rk on rk.key = k.payload ->> 'card'
          where k.kind = 'card' and k.target_act_id = target and coalesce(k.payload ->> 'reach', 'post') = 'post' and rk.refunds is not null
            and k.id is distinct from cut_play
            and (k.payload ->> 'ends')::timestamptz > now() and not card_ended(k.id)
            and rk.refunds -> 'flavors' ? kind_of.alignment
            and (select count(*) from acts h where h.kind = 'card' and h.target_act_id = target and h.payload #>> '{handedBack,by}' = k.id::text) < (rk.refunds ->> 'count')::integer
          order by k.created_at desc, k.id desc limit 1;
        end if;
      end if;
    end if;
  else
    -- The target's row is locked, so plays on one target are laid one at a time and each counts the last; two board cards on one
    -- board both wait here, and the second sees the first.
    if reach = 'character' then
      -- The lock order is post, then visits_open, then character, everywhere (a visit's filing takes the post's row first and, in infract, its author's character after): the post the card is played from is held `for share`
      -- before the target character's row, so a card on a character and a filing on that post never hold one each and wait on the other. (Before 0357 the character came first.)
      perform 1 from acts a where a.id = from_post and post_kind(a.kind) for share;
      perform 1 from characters c where c.id = target for no key update;
      if not found then raise exception 'there is no such character' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
      select c.name into target_name from characters c where c.id = target;
      -- The stand-in is shown in place of an author, so a card on it would be a card on whoever it stands for.
      if target is not distinct from stand_in() then raise exception 'no card is played on a stand-in' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      -- The post it is played from is held `for share` before it is read: a veil cast on that post (which takes the row `for no key update`) checks for a card played from it after taking it, so the card and the veil
      -- are laid one at a time, and whichever is second reads what the first left (a veiled post is not its character's, so the card is refused; a post a card was played from takes no veil). The post's row is
      -- held already (above, before the character's), and a veil cast holds the post's row and takes no character's row, so the order closes no cycle.
      select a.thread, a.character into in_thread, shown from acts_public a where a.id = from_post and post_kind(a.kind);
      -- A post under a live author veil is shown under the stand-in to everyone, so a card on a character played from it is a card on the stand-in whoever the caster names, the post's author included: one refusal, in the
      -- words and the code a third player meets naming the stand-in itself, and the same whoever owns the post. (A post that is not veiled is refused as it was, for a character that is not its own.)
      if shown is not null and shown is not distinct from stand_in() then raise exception 'no card is played on a stand-in' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      if in_thread is null or shown is distinct from target then raise exception 'a card on a character is played from one of its posts' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      perform not_locked_out(caster, in_thread);
      on_post := from_post;
      if kind_of.play = 'use' and target is distinct from caster then
        raise exception '% is used on your own character', kind_of.name using hint = 'kayfabb.refusal', errcode = '42501';
      end if;
      -- A card with a discipline lands on a player's character, never a staff character: who is on staff is public, and the words are the same for every caller.
      if kind_of.discipline is not null and exists (select 1 from characters c where c.id = target and c.staff is not null) then
        raise exception '% lands on a player''s character', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023';
      end if;
    elsif reach = 'thread' then
      perform 1 from threads t where t.id = target for no key update;
      if not found then raise exception 'there is no such thread' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
      select t.title into target_name from threads t where t.id = target;
      in_thread := target;
      perform not_locked_out(caster, in_thread);
      select a.id, a.character into on_post, author from acts a where a.thread = target and a.seq = 1;
      if on_post is null then raise exception 'that thread has no post yet' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
      -- A Gimmick on a thread is a match stipulation, so only on a thread the caster's own character started. Who started a thread is public, and the refusal says nothing of anyone else's.
      if kind_of.play = 'use' and author is distinct from caster then
        raise exception '% is used on a thread your own character started', kind_of.name using hint = 'kayfabb.refusal', errcode = '42501';
      end if;
    else
      perform 1 from boards b where b.id = target for no key update;
      if not found then raise exception 'there is no such board' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
      select b.name into target_name from boards_now b where b.id = target;
      -- The card is written in a thread on the board it lands on, the one the caster named: a thread's place is public, and so are the words, the same for every caller. A board with no thread at all is told to start one;
      -- a thread of another board, one that does not exist and none named are told to pick one. The caster is held to the thread's lockout as for any play in it.
      if in_board_thread is null or not exists (select 1 from threads t where t.id = in_board_thread and t.board = target) then
        if not exists (select 1 from threads t where t.board = target) then
          raise exception 'start a thread on % first', target_name using hint = 'kayfabb.refusal', errcode = '22023';
        end if;
        raise exception 'pick a thread on % to play it in', target_name using hint = 'kayfabb.refusal', errcode = '22023';
      end if;
      in_thread := in_board_thread;
      perform not_locked_out(caster, in_thread);
      on_post := null;
      -- One board card at a time, of any card.
      select max(r.ends_at) into live_board from play_reach r where r.board = target and r.ends_at > now() and not card_ended(r.play);
      if live_board is not null then
        raise exception 'this board already carries a board card until %', refusal_time(live_board) using hint = 'kayfabb.refusal', errcode = '23505';
      end if;
    end if;
    -- A scored-as card on a character names a class the instance has and a window that can be named, once for the character in that window. The window is public (settlements, seasons, settings).
    if kind_of.scores_as then
      if not exists (select 1 from class_kinds ck where ck.key = coalesce(config, '{}') ->> 'class') then
        raise exception 'there is no such class' using hint = 'kayfabb.refusal', errcode = '22023';
      end if;
      select w.opens, w.closes, w.why into w_opens, w_closes, w_why from scored_as_window(now()) w;
      if w_why is not null then raise exception '%', w_why using hint = 'kayfabb.refusal', errcode = '55000'; end if;
      select max(x.ends_at) into last_settled from settlements x;
      if exists (select 1 from play_reach r join acts k on k.id = r.play join card_kinds sk on sk.key = k.payload ->> 'card'
                 where r.character = target and sk.scores_as and k.created_at >= last_settled and not card_ended(k.id)) then
        raise exception 'this character already has a class named for the window after the next settlement' using hint = 'kayfabb.refusal', errcode = '23505';
      end if;
    end if;
    -- One global order over play_reach rows: every cast takes the caster's live pierce rows up front, in ONE statement ordered by play id (a cut of a Gimmick on a character adds the named play's row to that same
    -- statement), before the loop below chooses which pierce to spend. The loop keeps its own choosing order (oldest first) but then takes no row it does not already hold, so no two casts can hold rows in opposite
    -- orders: a cut of a Cheap Shot and that Cheap Shot's spending cast, or two casts of one character, wait on one another's rows one way round only. cut_refusal is asked after the lock, so a play spent or
    -- ended while this waited is read as it now stands. (A pierce played after this statement by the same caster in another session is a row this one never holds.)
    if kind_of.play = 'cast' and not staff_caster then
      perform 1 from play_reach r join acts k on k.id = r.play join card_kinds ck on ck.key = k.payload ->> 'card'
      where (r.character = caster and r.ends_at > now() and ck.gimmick ->> 'kind' = 'pierce') or (kind_of.cuts is not null and r.play = cut_play)
      order by r.play for update of r;
    end if;
    -- The caster's pierce, locked last before the Ward check (no other writer locks a play_reach row), so two casts by one character take it one after the other, and the second, reading after the
    -- lock, finds it spent. A pierce is read by a cast alone (not a Use) and not by a staff character's, which holds none. A pierce found spent once the lock is held (a concurrent cast spent it) is
    -- set aside and the next live, unspent one is locked and asked in turn, at most three tries; a caster holding no other pierce goes on with none.
    if kind_of.play = 'cast' and not staff_caster then
      shot_tried := '{}';
      for shot_try in 1..3 loop
        select r.play, ck.gimmick ->> 'upTo', k.payload ->> 'card' into shot_play, shot_up_to, shot_card
        from play_reach r join acts k on k.id = r.play join card_kinds ck on ck.key = k.payload ->> 'card'
        where r.character = caster and r.ends_at > now() and ck.gimmick ->> 'kind' = 'pierce' and not card_ended(r.play) and r.play <> all (shot_tried) and r.play is distinct from cut_play
        order by k.created_at, k.id limit 1 for update of r;
        -- Asked again in a statement of its own, after the lock: a cast that held the row first may have spent it.
        exit when shot_play is null or not card_ended(shot_play);
        shot_tried := shot_tried || shot_play;
        shot_play := null; shot_up_to := null; shot_card := null;
      end loop;
    end if;
    -- A live ward Gimmick on the character, thread or board turns away a cast its rarity, flavor or name covers, on its own target only. A pierce passes a ward whose card is no rarer than it.
    if kind_of.play = 'cast' then
      warded := ward_refusal(reach, target, kind_of, shot_up_to);
      if warded is not null then raise exception '%', warded using hint = 'kayfabb.refusal', errcode = '42501'; end if;
      if shot_play is not null then
        select w.card into passed_ward from wards_against(reach, target, kind_of) w where rarity_rank(w.rarity) <= rarity_rank(shot_up_to) order by w.at, w.play limit 1;
      end if;
      -- A card that cuts: the Gimmick it names is up on this character and no rarer than its upTo, asked after the Ward and after the lock above.
      cut_words := cut_refusal(kind_of, 'character', target, coalesce(config, '{}'));
      if cut_words is not null then raise exception '%', cut_words using hint = 'kayfabb.refusal', errcode = '55000'; end if;
    end if;
    -- A relief or an unban reads the character's public bar or bans with its row held (the lock infract takes, so a filing and a heart on one character go one after the other), and is
    -- refused before anything is spent or written, in the same words for every caller (a bar and a ban are public: warn_points and banned_until are on every postbit).
    if is_relief then
      -- The lightest band is the least of the three band values the settings hold; a bar with fewer points than the card takes gives what it has. The walk is read once, in one statement: the live infractions
      -- (live_infractions, the predicate warn_points sums), oldest first, each giving what is left on it until the card has taken what it says. `took` is the sum of those rows and the rows are what is
      -- written below, so the Act's words and its relief rows cannot disagree (an appeal's ruling takes no lock on the character and may land between two reads).
      lightest := (select min(v::integer) from jsonb_each_text(setting('warnBar') -> 'bands') b(k, v));
      select jsonb_agg(jsonb_build_object('infraction', w.id, 'points', w.pts) order by w.created_at, w.id), coalesce(sum(w.pts), 0)::integer into relief_rows, took
      from (
        select l.id, l.created_at,
               least(l.left_over, greatest(0, least(case when kind_of.discipline ->> 'points' = 'all' then sum(l.left_over) over () else lightest end, sum(l.left_over) over ())
                                                    - (sum(l.left_over) over (order by l.created_at, l.id) - l.left_over))) as pts
        from live_infractions(target) l where l.left_over > 0
      ) w where w.pts > 0;
      if took = 0 then raise exception 'this character''s warn bar is empty' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
    elsif is_unban then
      -- Every ban running on the character, by the end each has now: a late filing can lay a second.
      select jsonb_agg(jsonb_build_object('ban', x.id, 'until', x.ends) order by x.created_at, x.id) into lifts
      from (select b.id, b.created_at, ban_ends(b.id) as ends from acts b where b.kind = 'ban' and b.payload ->> 'character' = target::text) x where x.ends > now();
      if lifts is null then raise exception 'this character is not banned' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
    end if;
    if not is_instant then
      select count(*) into up from play_reach r join acts k on k.id = r.play
      where r.ends_at > now() and not card_ended(r.play) and k.payload ->> 'card' = card
        and case place_cast.reach when 'character' then r.character = target when 'thread' then r.thread = target else r.board = target end;
      if up >= kind_of.stack then
        where_words := 'this ' || reach;
        if kind_of.stack = 1 then raise exception '% already carries that card', where_words using hint = 'kayfabb.refusal', errcode = '23505'; end if;
        raise exception '% already carries % of that card, the most it takes', where_words, kind_of.stack using hint = 'kayfabb.refusal', errcode = '23505';
      end if;
      ends := now() + least(coalesce(kind_of.lasts, span_interval(setting('reachLasts') -> reach)), span_interval(setting('reachLasts') -> reach));
      -- A scored-as play lasts until its window closes, not a time from now.
      if kind_of.scores_as then ends := w_closes; end if;
    end if;
  end if;

  -- A card that needs words refuses a blank message in its own words, after the landing's refusals as the engine says them (decided, engine/rules/cards.ts); the message is trimmed as casterMessage trims it.
  if kind_of.needs_message is not null and btrim(said, E' \t\r\n\f\v') = '' then
    raise exception '%', kind_of.needs_message using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  begin
    insert into acts (id, character, kind, thread, target_act_id, payload)
    values (written, caster, 'card', in_thread, on_post, jsonb_build_object('card', card, 'message', said,
      'config', (case when kind_of.seeded then coalesce(config, '{}') - 'seed' else coalesce(config, '{}') end) - case when kind_of.draws is not null then array['drawn'] else '{}'::text[] end)
      || case when reach <> 'post' then jsonb_build_object('reach', reach, reach, target, 'targetName', target_name)
                || case when not is_instant then jsonb_build_object('ends', ends)
                        when is_relief then jsonb_build_object('instant', true, 'took', took)
                        when kind_of.cuts is not null then jsonb_build_object('instant', true)
                        else jsonb_build_object('instant', true, 'lifted', lifts) end
              when not lands then jsonb_build_object('caught', sprung -> 'payload' ->> 'set')
              -- A card that cuts is over when it lands: no layer, so no place in a stack and nothing for acts_card_layers to collide on. A back that rode or locked its caster out is still named.
              when kind_of.cuts is not null then jsonb_build_object('instant', true)
                || case when rode then jsonb_build_object('rode', sprung -> 'payload' ->> 'set')
                        when sprung is not null and sprung -> 'payload' ->> 'did' = 'lockedOut' then jsonb_build_object('lockedOut', sprung ->> 'id') else '{}'::jsonb end
              when rode then jsonb_build_object('layer', layer, 'rode', sprung -> 'payload' ->> 'set')
              -- A lockout back's spring names the play (`by`); the play names the spring (`lockedOut`), so the caster's alert and log line read it on from the play as a ride's are read from `rode`.
              when sprung is not null and sprung -> 'payload' ->> 'did' = 'lockedOut' then jsonb_build_object('layer', layer, 'lockedOut', sprung ->> 'id')
              else jsonb_build_object('layer', layer) end
      -- What handed the cast back to its caster's hand (the back's set play or the sign's play, with its card), as a public fact of the cast; the caster's ledger row below is the other half.
      || case when handed is not null then jsonb_build_object('handedBack', handed) else '{}'::jsonb end
      -- The Gimmick a landed cut ended (its play and its card), a public fact of the Move that card_cut_at reads; a play a back caught never lands and carries none.
      || case when kind_of.cuts is not null and lands then jsonb_build_object('cut', jsonb_build_object('play', cut_play, 'card', (select a.payload ->> 'card' from acts a where a.id = cut_play))) else '{}'::jsonb end
      -- The pierce the cast was made under, whether it lands or is caught: its play, its card, and the oldest ward it got past (a public fact of the Move, which the Lens line reads).
      || case when shot_play is not null then jsonb_build_object('pierce', jsonb_strip_nulls(jsonb_build_object('by', shot_play, 'card', shot_card, 'ward', passed_ward))) else '{}'::jsonb end
      || case when kind_of.scores_as then jsonb_build_object('starts', w_opens) else '{}'::jsonb end
      || case when kind_of.seeded then jsonb_build_object('seed', floor(random() * 2147483648)::bigint) else '{}'::jsonb end
      || case when kind_of.draws is not null then jsonb_build_object('drawn', kind_of.draws[1 + floor(random() * cardinality(kind_of.draws))::integer]) else '{}'::jsonb end
      || case when reach = 'post' and drive_id is not null then jsonb_build_object('drive', drive_id) else '{}'::jsonb end
      -- A play a back caught never lands and is never in effect, so it holds no end (0370): settle.ts boosts and skims only with a play's `ends`.
      || case when reach = 'post' and kind_of.lasts is not null and lands then jsonb_build_object('ends', ends) else '{}'::jsonb end
      -- A rewind's point, the time its version names (rewind_point_at): live_rewind reads it back, and the post is shown as of it while the play is up.
      || case when reach = 'post' and rewind_point is not null and lands then jsonb_build_object('rewind_at', rewind_point) else '{}'::jsonb end
      || coalesce(marker, '{}'::jsonb));
  exception when unique_violation then
    -- Only a writer that skipped the lock above could take the same layer.
    raise exception 'this post already carries that card' using hint = 'kayfabb.refusal', errcode = '23505';
  end;
  -- What a wrapped card is, kept for its giver alone (gift_box): written beside the box's Act once, when the box landed (a box a trap caught holds nothing, and the gift stays in the hand).
  if (gift_card is not null or gift_gear is not null) and lands then
    insert into gift_box (box, account, card, config, paid, tokens, how, gear) values (written, payer, gift_card, coalesce(gift_config, '{}'::jsonb), coalesce(gift_price, 0), gift_tokens, gift_how, gift_gear);
  end if;
  -- A cast handed back returns to its caster's hand: a `returned` row naming the cast, as a take-back writes (card_held counts it). Written beside the Act, once, whichever of the back or the sign handed it.
  if handed is not null then
    insert into card_ledger (account, card, kind, act, price) values (payer, card, 'returned', written, 0);
  end if;
  -- What a landed play on a post needs beside its Act (a veil's row): not for a play a back caught, which never lands.
  if reach = 'post' and lands then perform land_rows(written, kind_of, on_post, coalesce(config, '{}'), caster); end if;
  if kind_of.surface and reach = 'post' and lands then perform open_surface(written); end if;
  if reach <> 'post' and not is_instant then
    insert into play_reach (play, reach, character, thread, board, pins_board, ends_at)
    values (written, reach, case when reach = 'character' then target end, case when reach = 'thread' then target end,
            case when reach = 'board' then target end,
            case when reach = 'thread' and kind_of.pins then (select t.board from threads t where t.id = target) end, ends);
  end if;
  -- What a relief took, and what an unban lifted, as rows beside the play (the play's own Act is never changed): the rows the walk above gave, the ones `took` is the sum of; an unban lifts each ban it found.
  if is_relief then
    insert into warn_reliefs (play, infraction, points) select written, (e ->> 'infraction')::uuid, (e ->> 'points')::integer from jsonb_array_elements(relief_rows) e;
  elsif is_unban then
    insert into ban_lifts (play, ban) select written, (e ->> 'ban')::uuid from jsonb_array_elements(lifts) e;
  end if;
  -- A card Cast at thread reach talks down the open visits on the thread whose Mod a distraction moves (0108), once for each, as this caster's attempt.
  if reach = 'thread' and not staff_caster then perform distract_visits(caster, target, written); end if;
  if reach <> 'board' then
    perform write_alert(case reach when 'character' then target else (select a.character from acts a where a.id = on_post) end, 'cardOnYours', null, written, payer);
  end if;
  -- A caught cast tells its caster, as a card landed from a back tells the struck: a trapStruck on the caught play, naming nothing but the play (the spring names the setter's
  -- character). The setter's account is the alert's actor only so that a player's cast on their own other mask's Trap Card tells nobody; the alert reads no owner into any answer.
  if sprung is not null then
    perform write_alert(caster, 'trapStruck', null, written, (select f.account from face_down f where f.play = (sprung -> 'payload' ->> 'set')::uuid));
  end if;
  -- A back a pierce passed tells the caster alone, in the same alert a caught cast writes with a sub of `passed`; the setter is told nothing (a spring that never was).
  if passed_back then perform write_alert(caster, 'trapStruck', 'passed', written); end if;
  return act_projection(written) || case when sprung is not null then jsonb_build_object('sprung', sprung) else '{}'::jsonb end;
end $function$;
revoke execute on function place_cast(uuid, text, uuid, jsonb, text, text, uuid, uuid, integer, jsonb, uuid, text, jsonb, integer, uuid, integer, text, text) from public, anon, authenticated;

drop function play_card(uuid, text, uuid, uuid, jsonb, integer, text, text, uuid, uuid, integer, text, uuid[], uuid, text, jsonb, integer, integer);
CREATE OR REPLACE FUNCTION public.play_card(who uuid, card text, through uuid, target uuid, config jsonb, price integer, message text DEFAULT ''::text, reach text DEFAULT 'post'::text, from_post uuid DEFAULT NULL::uuid, version uuid DEFAULT NULL::uuid, tokens integer DEFAULT NULL::integer, reply text DEFAULT NULL::text, framing uuid[] DEFAULT '{}'::uuid[], in_board_thread uuid DEFAULT NULL::uuid, gift_card text DEFAULT NULL::text, gift_config jsonb DEFAULT NULL::jsonb, gift_price integer DEFAULT 0, gift_tokens integer DEFAULT NULL::integer, gift_how text DEFAULT 'spring'::text, gift_gear text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  held integer;
  said text := coalesce(message, '');
  played jsonb;
  written uuid;
  carries boolean := coalesce((select k.replies from card_kinds k where k.key = play_card.card), false);
  reply_id uuid;
  in_thread uuid;
  under jsonb;
  caught boolean;
begin
  if version is not null and reach = 'post' then
    perform 1 from accounts where id = who for no key update;
    perform 1 from acts a where a.id = target and post_kind(a.kind) for no key update;
    if found and post_version(target) is distinct from version then
      raise exception 'the post was edited; look again' using hint = 'kayfabb.refusal', errcode = '55000';
    end if;
  end if;
  perform played_by(through, who);
  perform not_banned(through);
  if octet_length(coalesce(config, '{}')::text) > 4096 then raise exception 'a card''s configuration is at most 4 KB' using hint = 'kayfabb.refusal', errcode = '22001'; end if;
  if char_length(said) > 200 then raise exception 'the message is at most 200 characters' using hint = 'kayfabb.refusal', errcode = '22001'; end if;
  if price is null or price < 0 or price > (setting('walletCap'))::integer then raise exception 'a play costs between 0 and the wallet''s cap' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if reach is null or reach not in ('post', 'character', 'thread', 'board') then
    raise exception 'a card lands on a post, a character, a thread or a board' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- A kind that replies carries a reply with a word in it, within the length a post takes, and lands on a post; any other kind is given none.
  if carries then
    if reply is null or reply !~ phrase_word_class() then raise exception 'write the reply this card carries' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    perform within('body', reply, 'postMaxLength');
    if reach <> 'post' then raise exception 'this card lands on %', reach_list('{post}') using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    reply_id := gen_random_uuid();
  elsif reply is not null then
    raise exception 'only a card that carries a reply takes one' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  perform require_old_voice(card);
  perform require_write_tokens(card, tokens);
  -- A card wrapped in a present that writes meets the old voice and buys its tokens here, at the wrap (#1274); a present with no gift, or a gift that writes nothing, buys none.
  -- A card to give is no play of it, so it meets neither the old voice nor a write's tokens (0463).
  if gift_how is distinct from 'give' then
    perform require_old_voice(gift_card);
    perform require_write_tokens(gift_card, gift_tokens);
  end if;
  -- One player's plays at a time, so two at once cannot both spend the last card.
  perform 1 from accounts where id = who for no key update;
  -- A gear to give takes set_outfit's own lock for the account, after the account's row and before anything is read of the wardrobe, so a wear and a wrap at once cannot both use the last free copy (0463). It waits only on the caller's own wear.
  if gift_gear is not null then perform pg_advisory_xact_lock(hashtext('kayfabb.outfit'), hashtext(who::text)); end if;
  held := card_held(who, play_card.card);
  if held < 1 then raise exception 'you hold no "%" card; the Vending Machine sells them', card using hint = 'kayfabb.refusal', errcode = 'P0001'; end if;
  -- A play that also posts takes the locks of a post that quotes the parent, in post()'s order and before its card is inserted (the header's lock order): the parent's row (2),
  -- then its live backs, the thread and the count rows (lock_for_quote, 2b to 5). A target that is no post is place_cast's to refuse.
  if carries then
    select a.thread into in_thread from acts a where a.id = target and post_kind(a.kind) for no key update;
    if in_thread is not null then perform lock_for_quote(through, in_thread, target); end if;
  end if;
  played := place_cast(through, card, target, config, said, reach, from_post, who, price,
    (case when tokens is null then '{}'::jsonb else jsonb_build_object('tokens', tokens) end)
    || (case when carries then jsonb_build_object('reply', reply_id) else '{}'::jsonb end), in_board_thread, gift_card, gift_config, coalesce(gift_price, 0), null, gift_tokens, coalesce(gift_how, 'spring'), gift_gear);
  written := (played ->> 'id')::uuid;
  -- A box a trap caught holds nothing: the gift stays in the hand and is not charged.
  caught := played -> 'payload' ? 'caught';
  -- A wrapped card is held too (the same hand, the same account lock): the giver pays for both cards and the gift's own price on this post, all at the wrap. Asked after place_cast's refusals of the gift itself, as the fake answers them; a refusal here undoes the box with the rest of the transaction.
  -- A card given may be the box's own card (a present given in a present): the box's `played` row is written below, so its copy is still counted here and a second must be held.
  if gift_card is not null and card_held(who, gift_card) < 1 + (gift_card = play_card.card)::integer then raise exception 'you hold no "%" card to wrap; the Vending Machine sells them', gift_card using hint = 'kayfabb.refusal', errcode = 'P0001'; end if;
  -- A gear to give: one copy the account's characters do not wear, refused in plain words, else a `wrapped` row (out) naming the box. A box a trap caught holds nothing, so it writes none. The gear's name is its key: the database holds no names.
  if gift_gear is not null then
    if gear_held(who, gift_gear) - (select count(*) from characters c join gear_worn w on w.character = c.id where c.owner = who and w.gear = gift_gear) < 1 then
      raise exception 'You hold no free %', gift_gear using hint = 'kayfabb.refusal', errcode = 'P0001';
    end if;
    if not caught then insert into gear_ledger (account, gear, kind, act) values (who, gift_gear, 'wrapped', written); end if;
  end if;
  -- A cast that landed (a ride lets it) writes its reply and the row that draws it under the parent; a caught one writes none, and the id its Act names is no post's.
  if carries and not (played -> 'payload' ? 'caught') then
    perform write_reply(through, in_thread, reply, framing, reply_id);
    insert into post_under (play, parent, reply, thread) values (written, target, reply_id, in_thread);
    under := jsonb_build_object('parent', target, 'play', written, 'act', act_projection(reply_id));
  end if;
  -- After the Act, so the wallet's record names what the Aura went on.
  perform wallet_spend(who, price - case when caught then coalesce(gift_price, 0) else 0 end, 'play', written);
  -- The box's row carries the box's own price; the wrapped card has a row of its own beside it, at the extra price it costs on this post.
  insert into card_ledger (account, card, kind, act, price) values (who, card, 'played', written, price - coalesce(gift_price, 0));
  if gift_card is not null and not caught then
    insert into card_ledger (account, card, kind, act, price) values (who, gift_card, 'played', written, coalesce(gift_price, 0));
  end if;
  return played || case when under is not null then jsonb_build_object('under', under) else '{}'::jsonb end;
end $function$;
revoke execute on function play_card(uuid, text, uuid, uuid, jsonb, integer, text, text, uuid, uuid, integer, text, uuid[], uuid, text, jsonb, integer, integer, text, text) from public, anon, authenticated;
grant execute on function play_card(uuid, text, uuid, uuid, jsonb, integer, text, text, uuid, uuid, integer, text, uuid[], uuid, text, jsonb, integer, integer, text, text) to service_role;

-- ---- 5. open_gift ----

create or replace function open_gift(who uuid, box uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  b acts%rowtype;
  post_character uuid;
  held gift_box%rowtype;
  open_id uuid;
  gift_id uuid := gen_random_uuid();
  landed jsonb;
  said text;
  hint text;
  moved integer;
  inside jsonb;
  now_key text;
  now_refund integer;
begin
  select a.* into b from acts a
  where a.id = open_gift.box and a.kind = 'card' and a.target_act_id is not null and not (a.payload ? 'caught') and coalesce(a.payload ->> 'reach', 'post') = 'post'
    and exists (select 1 from card_kinds k where k.key = a.payload ->> 'card' and k.wraps);
  if not found then raise exception 'there is no present to open' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform 1 from accounts where id = who for no key update;
  select a.character into post_character from acts a where a.id = b.target_act_id for no key update;
  if not exists (select 1 from characters c where c.id = post_character and c.owner = who) then
    raise exception 'only this post''s author can open it' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  perform 1 from acts a where a.id = b.id for no key update;
  select * into held from gift_box g where g.box = b.id for update;
  if not found then raise exception 'there is no present to open' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  if card_ended(b.id) then raise exception 'this present was already opened or ended' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
  -- What was inside is told on the open Act for every outcome, a Move that went back included (0463; design section 4). The giver's account is never locked here: a give adds rows only.
  inside := case when held.gear is not null then jsonb_build_object('gear', held.gear) else jsonb_build_object('card', held.card) end;
  -- A card given that was renamed while the box waited goes to the opener as the renamed card (the owner's answer on renames): card_leaves left the copy in the box, and the open reads the card's current key from the one source
  -- 0404 keeps (card_now, which follows `became` to the card in print). The open Act keeps `card` as the box was wrapped and adds `became` with the key the opener got, so the one shape of the open stays (box, did, how, inside, gift, why).
  -- A card that was withdrawn (the chain ends in a refund) is not given: it falls through to the returned branch below.
  if held.card is not null and held.how = 'give' then
    select n.key, n.refund into now_key, now_refund from card_now(held.card) n;
    if now_refund is null and now_key is distinct from held.card and exists (select 1 from card_kinds k where k.key = now_key and k.gone_at is null) then
      inside := jsonb_build_object('card', held.card, 'became', now_key);
      insert into acts (character, kind, thread, target_act_id, payload)
      values (post_character, 'open_gift', b.thread, b.id, jsonb_build_object('box', b.id, 'did', 'given', 'how', 'give', 'inside', inside, 'gift', null, 'why', null)) returning id into open_id;
      insert into card_ledger (account, card, kind, act, price) values (who, now_key, 'given', open_id, 0);
      return jsonb_build_object('box', b.id, 'did', 'given', 'why', null, 'open', act_projection(open_id), 'gift', null);
    end if;
  end if;
  -- A card that left the game while the box waited (card_leaves moved the copy inside already, naming this box, unless it is a given card that was renamed, handled above): nothing of it can be written, and the opener is told in the words the ledger's own refusal uses. The gift's own price (`paid`) goes back to the giver as it does when a Move is returned, the box's own price stays paid, and no card row is written.
  -- The same predicate card_ledger_gone_card reads. A gear box never comes here: a gear is not a card kind.
  if held.card is not null and exists (select 1 from card_kinds k where k.key = held.card and k.gone_at is not null) then
    said := 'that card has left the game';
    insert into acts (character, kind, thread, target_act_id, payload)
    values (post_character, 'open_gift', b.thread, b.id, jsonb_build_object('box', b.id, 'did', 'returned', 'how', held.how, 'inside', inside, 'gift', null, 'why', said)) returning id into open_id;
    if held.paid > 0 then perform wallet_move(held.account, held.paid, 'refund', null, open_id); end if;
    return jsonb_build_object('box', b.id, 'did', 'returned', 'why', said, 'open', act_projection(open_id), 'gift', null);
  end if;
  if held.how = 'give' then
    -- A card or a gear given: the open lands nothing and calls no place_cast. The item goes to the opener's account (`who`, the post's author's owner) in a row naming the open, at price 0.
    insert into acts (character, kind, thread, target_act_id, payload)
    values (post_character, 'open_gift', b.thread, b.id, jsonb_build_object('box', b.id, 'did', 'given', 'how', 'give', 'inside', inside, 'gift', null, 'why', null)) returning id into open_id;
    if held.gear is not null then
      insert into gear_ledger (account, gear, kind, act) values (who, held.gear, 'given', open_id);
    else
      insert into card_ledger (account, card, kind, act, price) values (who, held.card, 'given', open_id, 0);
    end if;
    return jsonb_build_object('box', b.id, 'did', 'given', 'why', null, 'open', act_projection(open_id), 'gift', null);
  end if;
  begin
    insert into acts (character, kind, thread, target_act_id, payload)
    values (post_character, 'open_gift', b.thread, b.id, jsonb_build_object('box', b.id, 'did', 'landed', 'how', 'spring', 'inside', inside, 'gift', gift_id, 'why', null)) returning id into open_id;
    landed := place_cast(b.character, held.card, b.target_act_id, held.config, '', 'post', null, held.account, 0, jsonb_build_object('opened', open_id) || case when held.tokens is null then '{}'::jsonb else jsonb_build_object('tokens', held.tokens) end, null, null, null, 0, gift_id);
  exception when others then
    get stacked diagnostics said = message_text, hint = pg_exception_hint;
    if hint is distinct from 'kayfabb.refusal' then raise; end if;
    landed := null;
  end;
  if landed is null then
    insert into acts (character, kind, thread, target_act_id, payload)
    values (post_character, 'open_gift', b.thread, b.id, jsonb_build_object('box', b.id, 'did', 'returned', 'how', 'spring', 'inside', inside, 'gift', null, 'why', said)) returning id into open_id;
    -- The gift's own price (the write's included) goes back with the card, once, as any refund does (the owner's answer on #1280); the box's price is the box's, and stays paid. The box's lock above is held, and a box opens once.
    if held.paid > 0 then
      perform wallet_move(held.account, held.paid, 'refund', null, open_id);
      select e.change into moved from wallet_events e where e.kind = 'refund' and e.ref = open_id and e.account = held.account order by e.id desc limit 1;
    end if;
    insert into card_ledger (account, card, kind, act, price) values (held.account, held.card, 'returned', open_id, coalesce(moved, 0));
  end if;
  return jsonb_build_object('box', b.id, 'did', case when landed is null then 'returned' else 'landed' end, 'why', said, 'open', act_projection(open_id), 'gift', landed);
end $$;
revoke execute on function open_gift(uuid, uuid) from public, anon, authenticated;
grant execute on function open_gift(uuid, uuid) to service_role;

-- ---- 6. reverse_card ----

create or replace function public.reverse_card(play uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  p acts%rowtype;
  written uuid;
  target uuid;
begin
  perform only_admins('ends a card');
  -- The play's row is locked, so two admins at once write one end between them and the second sees the first's.
  select * into p from acts a where a.id = play and (a.kind = 'card' or (a.kind = 'spring' and a.payload ->> 'did' = 'lockedOut')) for no key update;
  if not found then raise exception 'that is not a card play' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  if p.kind = 'spring' then
    -- A sprung lockout: over once its `until` has passed. It has no caught, ends, reach, keeps or refunds: those are a card play's.
    if (p.payload ->> 'until')::timestamptz <= now() then
      raise exception 'that card has already worn off' using hint = 'kayfabb.refusal', errcode = '55000';
    end if;
    if exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = p.id) then
      raise exception 'an admin has already ended that card' using hint = 'kayfabb.refusal', errcode = '55000';
    end if;
  else
  if p.payload ? 'caught' then raise exception 'that card was caught by a trap, so it never landed' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
  -- An unopened present's row is locked after the play's, as open_gift locks them, so an end and an open at once are one after the other; an opened one is the author's, no admin's to end.
  perform 1 from gift_box g where g.box = p.id for update;
  if exists (select 1 from acts o where o.kind = 'open_gift' and o.target_act_id = p.id) then
    raise exception 'that present was already opened' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- A play of a kind that keeps still counts on the posts it was up over after its time (thread_page's `kept`), so an admin may end it then.
  if ((p.payload ->> 'ends')::timestamptz <= now() or exists (select 1 from play_reach r where r.play = p.id and r.ends_at <= now()))
     and not coalesce((select ck.keeps from card_kinds ck where ck.key = p.payload ->> 'card'), false) then
    raise exception 'that card has already worn off' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = p.id) then
    raise exception 'an admin has already ended that card' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if exists (select 1 from card_write_refunds r where r.play = p.id) then
    raise exception 'That card didn''t take, so there is nothing of it on this post.' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- A play a card that cuts ended: the card that did it is named, since ending that card is what brings this one back (card_cut_at reads the cutting plays an admin has not ended).
  if card_cut_at(p.id) is not null then
    raise exception 'a % already ended that card; end that card to bring this one back',
      (select ck.name from acts c join card_kinds ck on ck.key = c.payload ->> 'card'
       where c.kind = 'card' and (c.payload -> 'cut' ->> 'play') = p.id::text and not exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = c.id)
       order by c.created_at, c.id limit 1)
      using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- Any other way a play is over (a pierce a cast spent): it is not an admin's to end again.
  if card_ended(p.id) then raise exception 'that card is already over' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
  end if;
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload)
  values (null, 'card_end', p.thread, p.id, jsonb_build_object('why', 'reversed', 'by', 'admin')) returning id into written;
  perform set_config('kayfabb.card_end_writer', '', true);
  -- An unopened present ended by an admin gives its gift back to the giver, as a refund outcome does: a card to the hand (a `returned` row naming the end), a gear to the wardrobe. A card that left the game is not returned: card_leaves moved
  -- the copy inside the box already (refunded or renamed in hand, a row naming this box), and a row for a gone card is refused at commit. The one exception is a card given that was renamed: its copy stayed in the box, and
  -- the giver gets the renamed card, as the opener would have (card_now, the one source of the card's current key).
  insert into card_ledger (account, card, kind, act, price) select g.account, g.card, 'returned', written, 0 from gift_box g
    where g.box = p.id and g.card is not null and not exists (select 1 from card_kinds k where k.key = g.card and k.gone_at is not null);
  insert into card_ledger (account, card, kind, act, price) select g.account, n.key, 'returned', written, 0 from gift_box g, card_now(g.card) n
    where g.box = p.id and g.card is not null and g.how = 'give' and n.key <> g.card and n.refund is null and exists (select 1 from card_kinds k where k.key = g.card and k.gone_at is not null)
      and exists (select 1 from card_kinds k where k.key = n.key and k.gone_at is null);
  -- A gear box gives its copy back, unworn: an `unwrapped` row (in) for the giver naming the end (0463).
  insert into gear_ledger (account, gear, kind, act) select g.account, g.gear, 'unwrapped', written from gift_box g where g.box = p.id and g.gear is not null;
  -- The caster's alert (Task 4; for a lockout, the setter's, as the spring is the setter's Act): one, in this transaction, for the caster's own player, about the card_end. write_alert writes none
  -- for a staff character (no owner), so a staff play's end tells nobody. `acting` is null: the admin is not told apart from the caster.
  perform write_alert(p.character, 'cardEnded', null, written, null);
  -- The target's alert (Task 5; design section 3), found as my_cards_ended finds the target side: the post's author at post reach, the character at character reach, the thread's starter at thread reach,
  -- the locked character for a lockout, and none at board reach. `acting` is the caster's owner, so a play on one's own other mask tells the caster alone.
  if p.kind = 'spring' then
    target := (p.payload ->> 'locks')::uuid;
  else
    select case coalesce(pr.reach, 'post')
             when 'post' then (select x.character from acts x where x.id = p.target_act_id)
             when 'character' then pr.character
             when 'thread' then (select o.character from acts o where o.thread = pr.thread and o.seq = 1)
           end
      into target from (select 1) one left join play_reach pr on pr.play = p.id;
  end if;
  perform write_alert(target, 'cardEnded', 'onYours', written, (select c.owner from characters c where c.id = p.character));
  -- The answer carries the play, and for a play beyond a post its reach, so the act function can broadcast the end on `reach`.
  return act_projection(written) || jsonb_strip_nulls(jsonb_build_object('play', p.id,
    'reach', case when p.payload ->> 'reach' in ('character', 'thread', 'board') then p.payload ->> 'reach' end));
end $function$;

-- ---- 7. my_returned_gifts ----

drop function my_returned_gifts(uuid[]);

-- ---- 8. log_page ----

-- log_page, copied whole from 0423_rulings_alerts.sql, with one change: the page also carries `gives`, what each of the caller's own boxes on the page holds ({box, how, card, gear}, from gift_box).
-- Why: the giver's wrap row names what they wrapped and how from the first minute ("You wrapped {Card} to give in {Box}", "You wrapped {Gear} in {Box}", design section 6), and until the open nothing the giver can read says
-- what a box holds: gift_box is readable only by its own account and the web reads through functions alone. A private fact, shown only to the caller: the read keys on auth.uid() and on the box Acts the page's own
-- card rows already name (at most 200, found by gift_box's primary key), so another account's page carries none of it and its cost is bounded by the page. An opened box's row is still read the same; the open Act names
-- what was inside for everyone, and a box older than this has the row as 0457 wrote it. Way out: a read; it adds no state.
create or replace function public.log_page(in_before timestamp with time zone)
 returns jsonb
 language plpgsql
 stable
 set search_path to 'public', 'pg_temp'
 set plan_cache_mode = force_generic_plan
 set jit = off
as $function$
#variable_conflict use_column
begin
  return (
  WITH RECURSIVE mine AS (
          SELECT m.id,
             m.class_since
            FROM my_characters m
         ), lg AS MATERIALIZED (
          SELECT l.settlement,
             l.starts_at,
             l.ends_at,
             l."character",
             l.reason,
             l.amount,
             l.shares_kept,
             l.params
            FROM my_ledger l
           WHERE (l.ends_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY l.ends_at DESC, l.settlement, l."character", l.reason
          LIMIT 200
         ), wl AS MATERIALIZED (
          SELECT e.settlement,
             e.kind,
             e.change,
             e.overflow,
             e.floored,
             e.balance_after,
             e.ref,
             e.at
            FROM my_wallet_events e
           WHERE (e.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY e.at DESC, e.settlement, e.kind, e.ref, e.change, e.overflow, e.floored, e.balance_after
          LIMIT 200
         ), cd AS MATERIALIZED (
          SELECT c.card,
             c.kind,
             c.act,
             c.price,
             c.at,
             c.springs,
             c.pack,
             c.repriced,
             c.pack_kind,
             c.pack_source
            FROM my_card_ledger c
           WHERE (c.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY c.at DESC, c.card, c.kind, c.act, c.price, c.pack
          LIMIT 200
         ), pk AS MATERIALIZED (
          SELECT p.id,
             p.pack,
             p.price,
             p.repriced,
             p.contents,
             p.bought_at,
             p.source
            FROM my_packs p
           WHERE (p.bought_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY p.bought_at DESC, p.id
          LIMIT 200
         ), po AS MATERIALIZED (
          SELECT p.play,
             p.post,
             p.at,
             p.reach,
             p.target_name,
             p.target_character
            FROM my_posts_played_on p
           WHERE (p.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY p.at DESC, p.play
          LIMIT 200
         ), wr AS MATERIALIZED (
          SELECT w.play,
             w.post,
             w.version,
             w.failed,
             w.opening,
             w.over,
             w.at
            FROM my_posts_written_on w
           WHERE (w.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY w.at DESC, w.play, w.version
          LIMIT 200
         ), dr AS MATERIALIZED (
          SELECT r.act,
             r.kind,
             r.play,
             r.post,
             r."character",
             r.mine,
             r.at,
             r.cells
            FROM my_draws r
           WHERE (r.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY r.at DESC, r.act, r.mine
          LIMIT 200
         ), wd AS MATERIALIZED (
          SELECT r.act,
             r.kind,
             r.play,
             r.post,
             r."character",
             r.mine,
             r.at,
             r.cells
            FROM my_walls_drawn_on r
           WHERE (r.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY r.at DESC, r.act, r.mine
          LIMIT 200
         ), sv AS MATERIALIZED (
          SELECT p.play,
             p.post,
             p.saved_at
            FROM my_posts_played_on p
           WHERE ((p.saved_at IS NOT NULL) AND (p.saved_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone)))
           ORDER BY p.saved_at DESC, p.play
          LIMIT 200
         ), se AS MATERIALIZED (
          SELECT f.play,
             f.card,
             f.post,
             f.spring,
             f.ended_at,
             f.ended_by
            FROM my_face_down f
           WHERE ((f.ended_at IS NOT NULL) AND (f.ended_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone)))
           ORDER BY f.ended_at DESC, f.play
          LIMIT 200
         ), sp AS MATERIALIZED (
          SELECT f.play,
             f.card,
             f.post,
             f.ends_at,
             f.passed_at
            FROM my_face_down f
           WHERE ((f.passed_at IS NOT NULL) AND (f.spring IS NULL) AND (f.passed_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone)))
           ORDER BY f.passed_at DESC, f.play
          LIMIT 200
         ), ca AS MATERIALIZED (
          SELECT c.play,
             c.card,
             c.post,
             c.trap,
             c.spring,
             c.price,
             c.at
            FROM my_caught c
           WHERE (c.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY c.at DESC, c.play
          LIMIT 200
         ), en AS MATERIALIZED (
          SELECT e.card_end,
             e.play,
             e.card,
             e.at,
             e.side,
             e.reach,
             e.target_name,
             e.post_author_name,
             e.caster_name,
             e."character"
            FROM my_cards_ended e
           WHERE (e.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY e.at DESC, e.card_end
          LIMIT 200
         ), inf AS MATERIALIZED (
          SELECT i.infraction,
             i."character",
             i.at,
             i.band,
             i.points,
             i.rule_number,
             i.rule,
             i.mod_name,
             i.post,
             i.post_seq,
             i.thread,
             i.expires_at,
             i.relief,
             i.emptied_at,
             i.card_relief,
             i.fall_play
            FROM my_infractions i
           WHERE (i.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY i.at DESC, i.infraction
          LIMIT 200
         ), bn AS MATERIALIZED (
          SELECT b.ban,
             b."character",
             b.at,
             b.days,
             b.until,
             b.infraction,
             b.rule,
             b.thread,
             b.ruling,
             b.own_until,
             b.lifted_at,
             b.lifted_card
            FROM my_bans b
           WHERE (b.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY b.at DESC, b.ban
          LIMIT 200
         ), fl AS MATERIALIZED (
          SELECT f.infraction,
             f."character",
             f.at,
             f.post,
             f.post_seq,
             f.thread,
             f.rule,
             f.points,
             f.mod_name,
             f.taker_name
            FROM my_falls_taken f
           WHERE (f.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY f.at DESC, f.infraction
          LIMIT 200
         ), gm AS MATERIALIZED (
          SELECT g.move,
             g."character",
             g.at,
             g.thread,
             g.seq,
             g."group",
             g.board,
             g.board_name,
             g.expires_at,
             g.landed_until,
             g.check_at,
             g.demand,
             g.office,
             g.ended_why,
             g.ended_by,
             g.ended_at,
             g.ruling,
             g.ruled_at,
             g.ruled_until,
             g.ruled_office
            FROM my_group_moves g
           WHERE (g.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY g.at DESC, g.move
          LIMIT 200
         ), rp AS MATERIALIZED (
          SELECT r.report,
             r."character",
             r.at,
             r.post,
             r.post_seq,
             r.thread,
             r.verdict,
             r.verdict_at,
             r.mod_name,
             r.refund
            FROM my_reports r
           WHERE (r.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY r.at DESC, r.report
          LIMIT 200
         ), ap AS MATERIALIZED (
          SELECT a.appeal,
             a."character",
             a.at,
             a.punishment,
             a.punishment_kind,
             a.post_seq,
             a.thread,
             a.verdict,
             a.ruled_at,
             a.points_delta,
             a.hearer_name,
             a.refund
            FROM my_appeals a
           WHERE (a.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY a.at DESC, a.appeal
          LIMIT 200
         ), cs AS MATERIALIZED (
          SELECT c.kind,
             c.id,
             c.at,
             c."character",
             c.outcome,
             c.item,
             c.text,
             c.copies,
             c.trophy,
             c.name,
             c.by,
             c.by_name,
             c.season,
             c.place,
             c.line,
             c.to_name
            FROM cosmetic_log_rows(log_page.in_before, 200) c(kind, id, at, "character", outcome, item, text, copies, trophy, name, by, by_name, season, place, line, to_name)
           ORDER BY c.at DESC, c.kind, c.id
         ), sh AS MATERIALIZED (
          SELECT s.settlement,
             s."character",
             s.reason,
             s.act,
             s.quadrant,
             s.amount,
             s.card
            FROM my_ledger_shares s
           WHERE (s.settlement IN ( SELECT x.settlement
                    FROM lg x))
         ), cp AS MATERIALIZED (
          -- The caller's own crowd rows for the settlements the wallet rows read name, with each window; a row of another player's is in no one's view (my_crowd_paid).
          -- Row bound: the wallet rows read are at most 200 settlements, and a settlement pays one player at most its `most` Acts (the cap recorded when it was paid), so at most 200 times `most` rows.
          -- `most` is that recorded cap, so the log says "the most one settlement pays" of the cap in force then, not today's setting.
          SELECT c.settlement,
             c.act,
             c.most,
             s.starts_at,
             s.ends_at
            FROM my_crowd_paid c
              JOIN settlements s ON s.id = c.settlement
           WHERE (c.settlement IN ( SELECT x.settlement
                    FROM wl x
                   WHERE ((x.kind = 'crowd'::text) AND (x.settlement IS NOT NULL))))
         ), sa AS MATERIALIZED (
          SELECT s.settlement,
             s."character",
             s.named_class,
             s.play,
             s.card,
             s.starts_at,
             s.ends_at
            FROM my_scored_as s
           WHERE (s.ends_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY s.ends_at DESC, s.settlement, s."character"
          LIMIT 200
         ), bl AS MATERIALIZED (
          SELECT b.act,
             b.poll,
             b."character",
             b.picks,
             b.created_at AS at,
             (p.payload ->> 'question'::text) AS question,
             ((p.payload ->> 'secret'::text))::boolean AS secret,
             (p.payload -> 'options'::text) AS options,
             COALESCE(( SELECT (jsonb_array_length(o.picks) > 0)
                    FROM my_ballots o
                   WHERE o.poll = b.poll AND o."character" = b."character" AND (o.created_at, o.act) < (b.created_at, b.act)
                   ORDER BY o.created_at DESC, o.act DESC
                  LIMIT 1), false) AS changed,
             jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) AS place
            FROM (((my_ballots b
              JOIN acts_public p ON ((p.id = b.poll)))
              JOIN acts_public pp ON ((pp.id = p.target_act_id)))
              JOIN threads t ON ((t.id = pp.thread)))
           WHERE (b.created_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY b.created_at DESC, b.act
          LIMIT 200
         ), pcl AS MATERIALIZED (
          SELECT k.act,
             k.poll,
             k."character",
             k.created_at AS at,
             (p.payload ->> 'question'::text) AS question,
             jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) AS place
            FROM ((((my_poll_closes k
              JOIN acts_public p ON ((p.id = k.poll)))
              JOIN acts_public pp ON ((pp.id = p.target_act_id)))
              JOIN threads t ON ((t.id = pp.thread))))
           WHERE (k.created_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY k.created_at DESC, k.act
          LIMIT 200
         ), mv AS MATERIALIZED (
          SELECT v.move,
             v.at,
             v.thread,
             v."character",
             v.from_board,
             v.to_board,
             v.title,
             v.from_name,
             v.to_name
            FROM my_threads_moved v
           WHERE (v.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY v.at DESC, v.move
          LIMIT 200
         ), tn AS MATERIALIZED (
          SELECT t.act,
             t."character",
             t.at,
             t.was
            FROM turns_announced t
           WHERE (t."character" IN ( SELECT m.id
                    FROM mine m))
         ), gv AS MATERIALIZED (
          -- 8. What the caller's own boxes on this page hold: how each was wrapped and the card or gear inside (gift_box, 0457, 0463). The boxes are the ones the page's own card rows name by Act (`cd`, at most 200),
          -- found by gift_box's primary key; and only the caller's, by account = auth.uid() as well as by gift_box's own policy, so another player's box is in no one's page. Run as the caller (this function is security invoker).
          SELECT g.box,
             g.how,
             g.card,
             g.gear
            FROM gift_box g
           WHERE ((g.account = auth.uid()) AND (g.box IN ( SELECT x.act
                    FROM cd x
                   WHERE (x.act IS NOT NULL))))
         ), named(id) AS (
          SELECT x.act
            FROM sh x
           WHERE (x.act IS NOT NULL)
         UNION
          SELECT t.act
            FROM tn t
           WHERE (EXISTS ( SELECT 1
                    FROM mine m
                   WHERE ((m.id = t."character") AND (date_trunc('milliseconds'::text, m.class_since) = date_trunc('milliseconds'::text, t.at)))))
         UNION
          SELECT x.act
            FROM cd x
           WHERE (x.act IS NOT NULL)
         UNION
          SELECT x.play
            FROM po x
         UNION
          SELECT x.post
            FROM po x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.play
            FROM wr x
         UNION
          SELECT x.post
            FROM wr x
         UNION
          SELECT x.play
            FROM dr x
         UNION
          SELECT x.post
            FROM dr x
         UNION
          SELECT x.play
            FROM wd x
         UNION
          SELECT x.post
            FROM wd x
         UNION
          SELECT x.play
            FROM sv x
         UNION
          SELECT x.post
            FROM sv x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.post
            FROM se x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.spring
            FROM se x
           WHERE (x.spring IS NOT NULL)
         UNION
          SELECT x.post
            FROM sp x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.play
            FROM ca x
         UNION
          SELECT x.post
            FROM ca x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.play
            FROM en x
         UNION
          SELECT x.ref
            FROM wl x
           WHERE ((x.kind = ANY (ARRAY['bribe'::text, 'gift_out'::text, 'gift_in'::text])) AND (x.ref IS NOT NULL))
         UNION
          SELECT x.act
            FROM cp x
         ), walk(id, depth) AS (
          SELECT n.id,
             0 AS "?column?"
            FROM named n
         UNION
          SELECT f.id,
             (w.depth + 1)
            FROM ((walk w
              JOIN acts_public a ON ((a.id = w.id)))
              CROSS JOIN LATERAL ( VALUES (
                         CASE
                             WHEN (a.kind = ANY (ARRAY['card'::text, 'spring'::text, 'set'::text, 'donation'::text])) THEN a.target_act_id
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = 'intercept'::text) AND ((a.payload ->> 'visit_act'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'visit_act'::text))::uuid
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = ANY (ARRAY['spring'::text, 'card'::text])) AND ((a.payload ->> 'spring'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'spring'::text))::uuid
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = 'spring'::text) AND ((a.payload ->> 'caught'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'caught'::text))::uuid
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = 'spring'::text) AND ((a.payload ->> 'by'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'by'::text))::uuid
                             ELSE NULL::uuid
                         END)) f(id))
           WHERE ((w.depth < 2) AND (f.id IS NOT NULL))
         ), ac AS MATERIALIZED (
          SELECT a.id,
             a."character",
             a.kind,
             a.thread,
             a.target_act_id,
             a.seq,
             a.created_at,
             a.payload,
             a.current_payload,
             a.edited_at,
             a.shown_edited_at,
             a.untaken,
             a.ends_at,
             a.hidden,
             a.any_hidden,
             a.concealing,
             a.payload_hidden,
             a.payload_concealing
            FROM acts_public a
           WHERE (a.id IN ( SELECT w.id
                    FROM walk w))
         ), reach AS MATERIALIZED (
          SELECT (a.payload ->> 'reach'::text) AS kind,
                 CASE
                     WHEN ((a.payload ->> (a.payload ->> 'reach'::text)) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) THEN ((a.payload ->> (a.payload ->> 'reach'::text)))::uuid
                     ELSE NULL::uuid
                 END AS target
            FROM ac a
           WHERE ((a.kind = 'card'::text) AND (jsonb_typeof((a.payload -> 'targetName'::text)) IS DISTINCT FROM 'string'::text) AND ((a.payload ->> 'reach'::text) = ANY (ARRAY['character'::text, 'thread'::text, 'board'::text])))
         ), pe(id) AS (
          SELECT a."character"
            FROM ac a
           WHERE ((a."character" IS NOT NULL) AND (NOT (a."character" IN ( SELECT m.id
                    FROM mine m))))
         UNION
          SELECT x."character"
            FROM dr x
           WHERE (NOT (x."character" IN ( SELECT m.id
                    FROM mine m)))
         UNION
          SELECT x."character"
            FROM wd x
           WHERE (NOT (x."character" IN ( SELECT m.id
                    FROM mine m)))
         UNION
          SELECT r.target
            FROM reach r
           WHERE ((r.kind = 'character'::text) AND (r.target IS NOT NULL) AND (NOT (r.target IN ( SELECT m.id
                    FROM mine m))))
         ), th(id) AS (
          SELECT a.thread
            FROM ac a
           WHERE (a.id IN ( SELECT t.act
                    FROM tn t
                   WHERE (EXISTS ( SELECT 1
                            FROM mine m
                           WHERE ((m.id = t."character") AND (date_trunc('milliseconds'::text, m.class_since) = date_trunc('milliseconds'::text, t.at)))))))
         UNION
          SELECT r.target
            FROM reach r
           WHERE ((r.kind = 'thread'::text) AND (r.target IS NOT NULL))
         )
  SELECT jsonb_build_object('sources', jsonb_build_object('ledger', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character", x.reason) AS jsonb_agg
            FROM lg x), '[]'::jsonb), 'wallet', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.settlement, x.kind, x.ref, x.change, x.overflow, x.floored, x.balance_after) AS jsonb_agg
            FROM wl x), '[]'::jsonb), 'cards', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.card, x.kind, x.act, x.price, x.pack) AS jsonb_agg
            FROM cd x), '[]'::jsonb), 'packs', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.bought_at DESC, x.id) AS jsonb_agg
            FROM pk x), '[]'::jsonb), 'playsOnMine', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.play) AS jsonb_agg
            FROM po x), '[]'::jsonb), 'writes', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.play, x.version) AS jsonb_agg
            FROM wr x), '[]'::jsonb), 'draws', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act, x.mine) AS jsonb_agg
            FROM dr x), '[]'::jsonb), 'wallsDrawn', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act, x.mine) AS jsonb_agg
            FROM wd x), '[]'::jsonb), 'saves', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.saved_at DESC, x.play) AS jsonb_agg
            FROM sv x), '[]'::jsonb), 'setEnds', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ended_at DESC, x.play) AS jsonb_agg
            FROM se x), '[]'::jsonb), 'setPasses', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.passed_at DESC, x.play) AS jsonb_agg
            FROM sp x), '[]'::jsonb), 'caught', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.play) AS jsonb_agg
            FROM ca x), '[]'::jsonb), 'ended', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.card_end) AS jsonb_agg
            FROM en x), '[]'::jsonb), 'infractions', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.infraction) AS jsonb_agg
            FROM inf x), '[]'::jsonb), 'bans', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.ban) AS jsonb_agg
            FROM bn x), '[]'::jsonb), 'falls', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.infraction) AS jsonb_agg
            FROM fl x), '[]'::jsonb), 'groupMoves', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.move) AS jsonb_agg
            FROM gm x), '[]'::jsonb), 'reports', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.report) AS jsonb_agg
            FROM rp x), '[]'::jsonb), 'appeals', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.appeal) AS jsonb_agg
            FROM ap x), '[]'::jsonb), 'cosmetics', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.kind, x.id) AS jsonb_agg
            FROM cs x), '[]'::jsonb), 'crowd', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.settlement DESC, ((x.act)::text COLLATE "C")) AS jsonb_agg
            FROM cp x), '[]'::jsonb), 'ballots', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act) AS jsonb_agg
            FROM bl x), '[]'::jsonb), 'pollCloses', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act) AS jsonb_agg
            FROM pcl x), '[]'::jsonb), 'moved', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.move) AS jsonb_agg
            FROM mv x), '[]'::jsonb)), 'shares', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.settlement DESC, x."character", x.reason, x.card, x.act, x.quadrant) AS jsonb_agg
            FROM sh x), '[]'::jsonb), 'scoredAs', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character") AS jsonb_agg
            FROM sa x), '[]'::jsonb), 'acts', COALESCE(( SELECT jsonb_agg(to_jsonb(a.*) ORDER BY a.created_at, ((a.id)::text COLLATE "C")) AS jsonb_agg
            FROM ac a), '[]'::jsonb), 'states', COALESCE(( SELECT jsonb_agg(to_jsonb(e.*) ORDER BY ((e.play)::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT s.play,
                     s.state,
                     s.saved_at
                    FROM effect_state s
                   WHERE (s.play IN ( SELECT v.play
                            FROM sv v))) e), '[]'::jsonb), 'people', COALESCE(( SELECT jsonb_agg(f.face ORDER BY f.name, f.id) AS jsonb_agg
            FROM ( SELECT cp.name,
                     cp.id,
                     (to_jsonb(cp.*) || jsonb_build_object('profile', ( SELECT (to_jsonb(p.*) || profile_cosmetics(p."character"))
                            FROM ( SELECT r."character",
                                     r.title,
                                     r.signature,
                                     r.avatar_square,
                                     r.avatar_portrait,
                                     r.square_frame,
                                     r.portrait_frame,
                                     r.pip_style,
                                     r.pronouns
                                    FROM character_profiles r
                                   WHERE (r."character" = cp.id)) p))) AS face
                    FROM ( SELECT c.id,
                             c.name,
                             c.joined,
                             c.staff,
                             c.office,
                             c."group"
                            FROM characters_public c
                           WHERE (c.id IN ( SELECT p.id
                                    FROM pe p))) cp) f), '[]'::jsonb), 'threads', COALESCE(( SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.created_at, ((t.id)::text COLLATE "C")) AS jsonb_agg
            FROM thread_open t
           WHERE (t.id IN ( SELECT h.id
                    FROM th h))), '[]'::jsonb), 'boards', COALESCE(( SELECT jsonb_agg(to_jsonb(b.*) ORDER BY ((b.id)::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT n.id,
                     n.slug,
                     n.name,
                     n.description,
                     n.is_system,
                     n.move_act
                    FROM boards_now n
                   WHERE (n.id IN ( SELECT r.target
                            FROM reach r
                           WHERE ((r.kind = 'board'::text) AND (r.target IS NOT NULL))))) b), '[]'::jsonb), 'standings', COALESCE(( SELECT jsonb_agg(to_jsonb(s.*) ORDER BY ((s."character")::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT c."character",
                     c.standing
                    FROM current_standings c
                   WHERE (c."character" IN ( SELECT m.id
                            FROM mine m))) s), '[]'::jsonb), 'gives', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY ((x.box)::text COLLATE "C")) AS jsonb_agg
            FROM gv x), '[]'::jsonb), 'turns', COALESCE(( SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.at, ((t.act)::text COLLATE "C")) AS jsonb_agg
            FROM tn t), '[]'::jsonb), 'season', ( SELECT to_jsonb(s.*) AS to_jsonb
            FROM current_season s
          LIMIT 1)) AS jsonb_build_object
  );
end
$function$;

-- ---- 9. my_gives ----

-- Why: log_page carries `gives` for the first page of the giver's log only, so a box on an older page, read through the views, named no gear and no "to give" until opened. The older page reads this view for the boxes its own
-- card rows name, one query keyed by gift_box's primary key. A private fact, the giver's alone: security invoker, so gift_box's own row policy (`own`, account = auth.uid(), 0457) decides the rows, and the view repeats it.
-- Another account reads none, an anonymous caller is refused. A read: it adds no state, so no way out. Cost at a busy instance's scale: a page of the log asks for at most the boxes on that page.
create view my_gives with (security_invoker = true) as
  select g.box, g.how, g.card, g.gear from gift_box g where g.account = auth.uid();
revoke all on my_gives from public, anon;
grant select on my_gives to authenticated;


-- ---- 10. cosmetic_log_rows ----

-- cosmetic_log_rows, copied whole from 0367_cursor_bounds.sql (its latest definition, with each branch bounded on its own; log_page's `cosmetics` source and my_cosmetic_log read it), with two more branches and the same columns: the caller's own gear moves.
-- Why: the log's one true row for a gear a present gave was the opener's "You opened a present" line, which is built only where the box's row and the open Act are both loaded; where the box is on an older page the gear's arrival had no row at all,
-- and an admin's end of a gear box gave the giver's copy back with nothing in the log that said so ("The fiction may lie; the log never does"). `given` is the caller's own gear_ledger row naming the open Act, `unwrapped` the giver's naming the
-- end; each row's `id` is that Act's id and `item` the gear's key, and no other column is used. The rows are the caller's alone (auth.uid() on gear_ledger.account), so another account's read carries none, and they say nothing of who the other
-- player was: the Act's public facts name the character that opened or ended. Way out: a read; it adds no state. Cost at a busy instance's scale: a branch each over gear_ledger by (account, at), indexed below, bounded by its own order by and `most` like the others.
create index gear_ledger_gives_by_time on gear_ledger (account, at) where kind in ('given', 'unwrapped');
create or replace function cosmetic_log_rows(in_before timestamptz default null, most integer default 200) returns table (
  kind text, id text, at timestamptz, "character" uuid, outcome text, item text, "text" text, copies integer, trophy text, name text, "by" text, by_name text,
  season integer, place integer, line text, to_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select u.* from (
  (select 'found'::text as kind, e.id::text as id, e.at, e.character, e.outcome, e.item, e.line_text as text, null::integer as copies,
         null::text as trophy, null::text as name, null::text as by, null::text as by_name, null::integer as season, null::integer as place, null::text as line, null::text as to_name
  from random_events e where e.account = auth.uid() and (e.at <= coalesce(in_before, 'infinity'))
   order by e.at desc, e.id::text limit least(greatest(most, 0), 1000))
  union all
  (select 'granted', min(g.id)::text, g.at, g.through, null, g.gear, null, count(*)::integer,
         null, null, null, null, null, null, null, null
  from gear_ledger g where g.kind = 'granted' and g.account = auth.uid() and (g.at <= coalesce(in_before, 'infinity')) group by g.at, g.gear, g.through
   order by g.at desc, min(g.id)::text limit least(greatest(most, 0), 1000))
  union all
  (-- A gear a present gave the caller (0463): the `given` row names the open Act, which is this row's id. The line folds into "You opened a present" where the box's row is loaded, and stands alone where it is not.
  select 'given', g.act::text, g.at, null, null, g.gear, null, 1,
         null, null, null, null, null, null, null, null
  from gear_ledger g where g.kind = 'given' and g.account = auth.uid() and g.act is not null and (g.at <= coalesce(in_before, 'infinity'))
   order by g.at desc, g.act::text limit least(greatest(most, 0), 1000))
  union all
  (-- A gear an admin's end of the caller's own unopened box gave back (0463): the `unwrapped` row names the end Act, which is this row's id.
  select 'unwrapped', g.act::text, g.at, null, null, g.gear, null, 1,
         null, null, null, null, null, null, null, null
  from gear_ledger g where g.kind = 'unwrapped' and g.account = auth.uid() and g.act is not null and (g.at <= coalesce(in_before, 'infinity'))
   order by g.at desc, g.act::text limit least(greatest(most, 0), 1000))
  union all
  (select 'awarded', a.id::text, a.at, a.character, null, null, null, null,
         a.trophy, k.name, a.by, (select c.name from acts x join characters c on c.id = x.character where x.id = a.act and a.by = 'boss'),
         (select s.number::integer from seasons s where s.id = a.season), k.season_place::integer, a.line, null
  from trophy_awards a join trophy_kinds k on k.key = a.trophy join characters o on o.id = a.character
  where o.owner = auth.uid() and (a.at <= coalesce(in_before, 'infinity'))
   order by a.at desc, a.id::text limit least(greatest(most, 0), 1000))
  union all
  (select 'reversed', a.id::text, r.at, a.character, null, null, null, null,
         a.trophy, k.name, null, null, null, null, null, null
  from trophy_reversals r join trophy_awards a on a.id = r.award join trophy_kinds k on k.key = a.trophy join characters o on o.id = a.character
  where o.owner = auth.uid() and (r.at <= coalesce(in_before, 'infinity'))
   order by r.at desc, a.id::text limit least(greatest(most, 0), 1000))
  union all
  (select 'lost', n.id::text, n.at, p.character, null, null, null, null,
         n.trophy, k.name, n.by, (select c.name from acts x join characters c on c.id = x.character where x.id = n.act and n.by = 'boss'),
         null, null, null, nc.name
  from trophy_awards n
  join trophy_kinds k on k.key = n.trophy and k.belt
  join characters nc on nc.id = n.character
  cross join lateral (select x.character from trophy_awards x
                      where x.trophy = n.trophy and (x.at, x.id) < (n.at, n.id) and not exists (select 1 from trophy_reversals r where r.award = x.id and r.at <= n.at)
                      order by x.at desc, x.id desc limit 1) p
  join characters o on o.id = p.character
  where o.owner = auth.uid() and (n.at <= coalesce(in_before, 'infinity')) and p.character <> n.character
    and n.trophy in (select a.trophy from trophy_awards a join characters c on c.id = a.character where c.owner = auth.uid())
   order by n.at desc, n.id::text limit least(greatest(most, 0), 1000))
  union all
  (-- The belt that came back: an admin took the holder's award back, and the character that held it before holds it again. Said as of the reversal, so a later one changes nothing of it.
  select 'beltBack', x.id::text, rv.at, h.character, null, null, null, null,
         x.trophy, k.name, null, null, null, null, null, xc.name
  from trophy_reversals rv
  join trophy_awards x on x.id = rv.award
  join trophy_kinds k on k.key = x.trophy and k.belt
  join characters xc on xc.id = x.character
  cross join lateral (select y.character from trophy_awards y
                      where y.trophy = x.trophy and y.id <> x.id and (y.at, y.id) < (x.at, x.id) and not exists (select 1 from trophy_reversals r where r.award = y.id and r.at <= rv.at)
                      order by y.at desc, y.id desc limit 1) h
  join characters o on o.id = h.character
  where o.owner = auth.uid() and (rv.at <= coalesce(in_before, 'infinity')) and h.character <> x.character
    and x.trophy in (select a.trophy from trophy_awards a join characters c on c.id = a.character where c.owner = auth.uid())
    and not exists (select 1 from trophy_awards z
                    where z.trophy = x.trophy and z.id <> x.id and (z.at, z.id) > (x.at, x.id) and z.at <= rv.at and not exists (select 1 from trophy_reversals r where r.award = z.id and r.at <= rv.at))
   order by rv.at desc, x.id::text limit least(greatest(most, 0), 1000))
  ) u order by u.at desc, u.kind, u.id limit least(greatest(most, 0), 1000);
$$;
revoke execute on function cosmetic_log_rows(timestamptz, integer) from public, anon, service_role;
grant execute on function cosmetic_log_rows(timestamptz, integer) to authenticated;

-- ---- 11. card_leaves ----

-- card_leaves, copied whole from 0404_card_retirement.sql, with two changes: the held copies are counted through card_row_sign, as card_held counts them (so a copy a player was given is moved as a bought one is); and the copy inside each present nobody has
-- opened or ended (gift_box) is moved as the copy in a live face-down back is, its rows naming the box's Act, so that a box whose card left can be opened and ended (open_gift and reverse_card below).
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
