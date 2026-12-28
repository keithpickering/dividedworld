-- An old Act answers to the player who made it (docs/plans/2026-12-21-the-pound-plan.md, Task 4; design docs/plans/2026-12-21-the-pound-design.md, section 3). A mask can move (move_mask, 0514; nothing calls it
-- yet), so what follows an old Act asks who held the mask then, or which account paid, not whose it is now. A mask that never moved has one stretch, from -infinity, and every answer, alert, poke and refusal is as it
-- was. Each function replaced here is copied whole from its latest definition on main, named below (taken from a replayed database), with only the change named.
--
--   1. holder_at             new: who held a mask at a moment; null for a staff, unknown or null character. Inline SQL, as held_by (0514).
--   2. play_payer            new: the account a card came from: a spring's and a spring-laid card's, its back's; a card landed from a present, the giver; else the `played` ledger row; null where nothing was paid.
--   3. write_alert_to        new: one alert and its broadcast to a named account; none for no account or for the actor. write_alert (0061) looks up the owner now and calls it.
--   4. conduct_author, conduct_decisions_well_formed (0340): the author of a version is who held the mask when it was written.
--   5. totals_withheld (0358): the veiled author is who held it when the post was made. The caster arm is as before.
--   6. spring_facts, spring_traps (0512): `trapSprang` goes to the back's account, and `trapStruck`'s own-player suppression reads it. spring_facts no longer reads the setter's owner, and its type drops
--      setter_owner; every other read is as before, in the same order.
--   7. fire_hint (0065): the holder when the hinted Act was made.
--   8. close_appeal (0497), refund_appeal, close_report, refund_report (0423): the holder when the appeal or the report was made. The warning or ban an increased ruling adds is also told to whoever holds the mask now, where that is another player.
--   9. refund_card_write (0458): the `refunded` alert goes to the payer, as the Aura does.
--  10. decide (0423): the `conduct` alert goes to the version's author (conduct_author), as the mail does.
--  11. land_rows (0359): a veil's caster_account is the account that paid (play_payer), else the owner now of the caster, who at a cast is the payer (the ledger row is written after).
--  12. reverse_card (0463): the caster's alert goes to play_payer, else who held the mask when the Act was made (no write of the game leaves a player's play without a payer); that account is the actor of the target's alert, which stays on the owner now.
--  13. open_report (0357): the day's count is of the reports made while the caller held the mask, as my_reports_left (0517) counts.
--  14. intercept (0500): one quiz try for each player, by who held each interceptor when it tried.
--  15. take_back (0404): a live back a move left with no one to take it says so, in two refusals; every other case answers as before.
--  16. act_self_characters (0516): now returns the character and a moment, null for the holder now; acts_self (0516), ban_lifts_self and warn_reliefs_self (0455) poke the player a change is about: who held the
--      mask at the Act's moment, and, where the mask's state changes, who holds it now. An upheld ruling changes nothing about the mask, so it pokes the holders then alone. An appeal in the chain pokes its appellant.
--  17. my_effects_saved      new (issue #2484): the effects saved on the caller's posts, each by who held the post's mask at saved_at, not at the play's moment. A play with no character, and one by a mask
--                              the caller held at its created_at, are left out, as my_posts_played_on leaves them out. log_page (0517) reads its `saves` from it; nothing else of log_page changes.
--
-- What stays on the owner now, by design: donate, and write_alert for a quote, a mention, a card, a gift, a trophy, a group, a ban or a warning. The list of every read of an owner is in tools/check-owner-reads.mjs.
-- Grants: holder_at and write_alert_to to service_role; play_payer and act_self_characters to no one; my_effects_saved to authenticated and service_role, as my_posts_played_on. A replaced function keeps the grants it had.
-- Locks: none new.
-- Ways out: no new state. A back a move left that nobody may take back ends by itself at its own time, and take_back says when.
-- Masks: who held a mask stays private. An alert or a poke goes to the account the thing is about, on its own channel, and each refusal of take_back is read from the caller's own facts: the mask it acts
-- through, or a back it set itself.
-- Busy instance: a holder is one probe of character_owners' key, a payer one probe of face_down, gift_box or card_ledger_play; intercept reads the caller's stretches and their tries, and the pokes of a statement
-- that writes many Acts read each chain Act once, by key. take_back finds a back's spring and its take-back each by its own partial index (acts_one_spring, acts_one_take_back). my_effects_saved starts at the caller's stretches and reads their posts, the plays on each and each play's state by index.
-- Cost: no model call.

-- No `set` clause and not security definer, as held_by (0514), so that it can be inlined where the planner will.
create function holder_at(of_character uuid, at timestamptz) returns uuid
language sql stable as $$
  select (
    select o.owner from public.character_owners o
    where o."character" = holder_at.of_character and o.from_at <= holder_at.at
    order by o.from_at desc limit 1)
$$;
revoke all on function holder_at(uuid, timestamptz) from public, anon, authenticated;
grant execute on function holder_at(uuid, timestamptz) to service_role;

-- Two `played` rows of one account may name one play, so one is taken.
create function play_payer(play uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when k.kind = 'spring' or k.payload ? 'spring' then
      (select f.account from face_down f
       where f.play = self_uuid(case when k.kind = 'spring' then k.payload ->> 'set' else (select s.payload ->> 'set' from acts s where s.id = self_uuid(k.payload ->> 'spring')) end))
    when k.payload ? 'opened' then
      (select g.account from acts o join gift_box g on g.box = o.target_act_id where o.id = self_uuid(k.payload ->> 'opened') and o.kind = 'open_gift')
    else (select l.account from card_ledger l where l.kind = 'played' and l.act = k.id limit 1)
  end
  from acts k where k.id = play_payer.play
$$;
revoke all on function play_payer(uuid) from public, anon, authenticated, service_role;

create function write_alert_to(account uuid, "character" uuid, kind text, sub text, about uuid, acting uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  made timestamptz;
  made_id uuid;
begin
  if write_alert_to.account is null or write_alert_to.account is not distinct from write_alert_to.acting then return; end if;
  insert into alerts (account, kind, sub, act, "character")
  values (write_alert_to.account, write_alert_to.kind, write_alert_to.sub, write_alert_to.about, write_alert_to."character")
  returning alerts.at, alerts.id into made, made_id;
  perform broadcast_later('account:' || write_alert_to.account, 'alert',
    jsonb_build_object('id', made_id, 'kind', write_alert_to.kind, 'sub', write_alert_to.sub, 'act', write_alert_to.about, 'character', write_alert_to."character", 'at', made));
end $$;
revoke all on function write_alert_to(uuid, uuid, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function write_alert_to(uuid, uuid, text, text, uuid, uuid) to service_role;

CREATE OR REPLACE FUNCTION public.write_alert(of_character uuid, kind text, sub text, about uuid, acting uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  owner_of uuid;
begin
  if of_character is null then return; end if;
  select c.owner into owner_of from characters c where c.id = of_character;
  perform write_alert_to(owner_of, of_character, kind, sub, about, acting);
end $function$;

CREATE OR REPLACE FUNCTION public.conduct_author(version uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select holder_at(a.character, a.created_at) from acts a where a.id = version
$function$;

CREATE OR REPLACE FUNCTION public.conduct_decisions_well_formed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  k text;
  p uuid;
  reported uuid;
begin
  if not exists (select 1 from admins a where a.account = new.admin) then
    raise exception 'only an admin decides' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.version_act is not null then
    select a.kind, case when a.kind = 'edit' then a.target_act_id else a.id end into k, p from acts a where a.id = new.version_act;
    if k is null or k not in ('post', 'edit') then
      raise exception 'a decision about a version names a post or an edit' using hint = 'kayfabb.refusal', errcode = '23514';
    end if;
    new.post := p;
    select holder_at(a.character, a.created_at) into new.author_account from acts a where a.id = new.version_act;
  end if;
  new.author_account := coalesce(new.author_account, new.account);
  if new.report is not null then
    select r.version_act into reported from conduct_reports r where r.id = new.report;
    if new.version_act is not null and new.version_act is distinct from reported then
      raise exception 'a decision on a report names the version it reports' using hint = 'kayfabb.refusal', errcode = '23514';
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.totals_withheld(act uuid, account uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  return exists (select 1 from post_veils_live v where v.post = totals_withheld.act and v.veil = 'totals')
     and not exists (
       select 1 from post_veils_live v
       where v.post = totals_withheld.act and v.veil = 'totals'
         and (v.caster_account = totals_withheld.account or exists (select 1 from acts p where p.id = v.post and held_by(v.author, totals_withheld.account, p.created_at))));
end $function$;

CREATE OR REPLACE FUNCTION public.spring_facts(fd face_down, trigger text, by_act uuid, incoming_card text)
 RETURNS spring_facts
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  f spring_facts;
  k card_kinds%rowtype;
  named text;
  in_character integer;
  in_thread integer;
  in_board integer;
  walked_plain text;
  raw_body text;
  raw_forged uuid[];
  walked_excerpt text;
  ic card_kinds%rowtype;
  m jsonb;
  ic_rank integer;
  up_rank integer;
  own_rank integer;
  flavor_ok boolean;
  matched boolean;
  quoter_staff boolean;
  setter_banned timestamptz;
  quoter_banned timestamptz;
  setter_busy boolean;
  quoter_busy boolean;
  veiled boolean;
  wards integer;
begin
  -- 1. The setter's character, and what decides whether it can act (retired, not debuted) and whether it is staff.
  select a.character into f.setter_character from acts a where a.id = fd.play;
  select c.retired_at, c.debuted_at, c.staff is not null into f.setter_retired, f.setter_debuted, f.setter_staff from characters c where c.id = f.setter_character;
  -- 2. The back's card kind.
  select * into k from card_kinds x where x.key = fd.card;
  f.kind_play := case when k.gone_at is null then k.play end; f.kind_trap := case when k.gone_at is null then k.trap end; f.kind_stack := k.stack; f.kind_seeded := k.seeded;
  f.kind_skim := k.skim is not null; f.kind_scores := k.scores_as; f.kind_veil := k.veil; f.kind_duel := k.duel is not null;
  f.reach := coalesce(k.reaches[1], 'post');
  -- 3. The Act that met the back: its kind, character, thread, board and words, and the thread's first post (a board card is written in a thread on the board, which a Act on it always has). For a cast
  -- or a visit by_act is not a post, or not yet written, and these find what they find.
  select a.kind, a.character, a.thread, case when coalesce(version_hidden(a.id), false) then null else a.payload ->> 'body' end, act_forged(a.payload), t.board into f.by_kind, f.by_character, f.by_thread, raw_body, raw_forged, f.by_board
  from acts a left join threads t on t.id = a.thread where a.id = by_act;
  select a.id into f.first_post from acts a where a.thread = f.by_thread and a.seq = 1 and post_kind(a.kind);
  -- 4. The stack at the would-be target and reach, for every reach: the plays of the card still up on the Act (a post's), the layer to go on from, and the plays of it still up on
  -- the Act's character, thread and board (a play beyond a post's), counted as place_cast counts them. Which reach the card takes is then a choice among values already read.
  f.target := case f.reach when 'post' then by_act when 'character' then f.by_character when 'thread' then f.by_thread else f.by_board end;
  -- Each play found is asked whether an admin ended it, whatever card it is (card_ended is a read of its own, and the subquery cannot be flattened away, so it is made for every play found and not only
  -- for the ones of this back's card): which card is counted is chosen after the reads.
  select count(*) filter (where l.card is not distinct from fd.card and (l.ends is null or l.ends > now()) and not l.ended and not l.cleared_for_good),
         greatest(coalesce(max(l.layer) filter (where l.card is not distinct from fd.card), 0), count(*) filter (where l.card is not distinct from fd.card)) + 1,
         count(*) filter (where l.card is not distinct from fd.card and (l.ends is null or l.ends > now()) and not l.ended and not l.cleared_for_good and l.quadrant is not distinct from (fd.config ->> 'quadrant'))
    into f.up, f.layer, f.quadrant_up
  from (select k2.payload ->> 'card' as card, (k2.payload ->> 'ends')::timestamptz as ends, (k2.payload ->> 'layer')::integer as layer, card_ended(k2.id) as ended,
               k2.payload #>> '{config,quadrant}' as quadrant,
               -- A play of a card that clears for good, cleared for every version of the post, holds no place in the stack (place_cast counts it the same way); the layer still counts it. Asked only of plays of the card counted (fd.card), so the probe is not run for the post's other plays.
               coalesce(ck.clears_for_good, false) and k2.payload ->> 'card' = fd.card and effect_cleared(k2.id, null) as cleared_for_good
        from acts k2 left join card_kinds ck on ck.key = k2.payload ->> 'card' where k2.kind = 'card' and k2.target_act_id = by_act and not (k2.payload ? 'caught') and coalesce(k2.payload ->> 'reach', 'post') = 'post' offset 0) l;
  f.quadrant_ok := (fd.config ->> 'quadrant') = any (array['excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative']);
  -- The window a scored-as play would name, and whether the quoting character already has a class named for it: a play of any scored-as card made at or after the last settled window's end, not ended.
  select w.opens, w.closes, w.why into f.window_opens, f.window_closes, f.window_why from scored_as_window(now()) w;
  f.class_ok := exists (select 1 from class_kinds ck where ck.key = fd.config ->> 'class');
  select count(*) filter (where l.card = fd.card and not l.ended and l.character = f.by_character), count(*) filter (where l.card = fd.card and not l.ended and l.thread = f.by_thread),
         count(*) filter (where l.card = fd.card and not l.ended and l.board = f.by_board),
         count(*) filter (where l.scores and not l.ended and l.character = f.by_character and l.at >= (select max(x.ends_at) from settlements x)) > 0,
         -- The live Wards on the quoting character that would turn this card away, counted here (for 6c) and not asked of ward_refusal: it asks card_ended only of a Ward that covers the card, so how long it
         -- took would say what the card is. Here every play found is asked already. What covers is wards_against's test (0400), and 0512's test holds the two to one answer.
         count(*) filter (where l.ward and not l.ended and l.character = f.by_character)
    into in_character, in_thread, in_board, f.class_taken, wards
  from (select k2.payload ->> 'card' as card, r.character, r.thread, r.board, card_ended(r.play) as ended, k2.created_at as at, coalesce(ck.scores_as, false) as scores,
               coalesce(ck.gimmick ->> 'kind' = 'ward' and (rarity_rank(k.rarity) <= rarity_rank(ck.gimmick ->> 'upTo') or coalesce(ck.gimmick -> 'flavors' ? k.alignment, false) or coalesce(ck.gimmick -> 'cards' ? k.key, false)), false) as ward
        from play_reach r join acts k2 on k2.id = r.play left join card_kinds ck on ck.key = k2.payload ->> 'card'
        where r.ends_at > now() and (r.character = f.by_character or r.thread = f.by_thread or r.board = f.by_board) offset 0) l;
  f.reach_up := case f.reach when 'character' then in_character when 'thread' then in_thread else in_board end;
  -- 4b. Whether a live ward Gimmick on the Act turns the card away: place_cast turns a cast away by the same test (ward_refusal), and a Move does not land through it either.
  f.warded := ward_refusal('post', by_act, k) is not null;
  -- 4c. What the card's landing refuses on the Act (land_refusal): the same reads, from public facts, for every back whatever it holds. A Move that is refused here does not land and its back stays set.
  f.land_why := land_refusal(k, by_act, fd.config);
  -- 4d. Whether the Act has room for the card's effect: a card that draws takes a slot there, as place_cast asks of any play (post_room_words). A card that draws nothing always has room. The Act's room is read
  -- for every back whatever it holds, first and on its own, so that whether the probe runs (and how long the read takes) never turns on whether the hidden card draws; only the answer does, as the design accepts.
  f.room := post_room_words(by_act) is null;
  f.room := f.room or not coalesce(k.draws_effect, false);
  -- 5. A board's live card, whatever the card's reach.
  select max(r.ends_at) into f.live_board from play_reach r where r.board = f.by_board and r.ends_at > now() and not card_ended(r.play);
  -- 6. The named catch (a back with none reads its own card's row, so the read finds one row either way: a null key would be a read of nothing), compared with the incoming card.
  select x.key into named from card_kinds x where x.key = coalesce(fd.catches, fd.card);
  -- 6b. The back's match, and the incoming card's printed row, for every back whatever it holds (a back with no match reads the same row and asks the same questions of an empty one): the card's
  -- flavor in the match's `flavors`, its rarity at or below the match's `upTo` and at or below the back's own card's. A cast back springs on the card it names or on one its match holds.
  select * into ic from card_kinds x where x.key = incoming_card;
  m := case when jsonb_typeof(k.trap -> 'match') = 'object' then k.trap -> 'match' else '{}'::jsonb end;
  ic_rank := rarity_rank(ic.rarity); up_rank := rarity_rank(coalesce(m ->> 'upTo', 'legendary')); own_rank := rarity_rank(k.rarity);
  flavor_ok := case when jsonb_typeof(m -> 'flavors') = 'array' then (m -> 'flavors') ? ic.alignment else true end;
  matched := jsonb_typeof(k.trap -> 'match') = 'object' and ic.key is not null and flavor_ok and ic_rank <= up_rank and ic_rank <= own_rank;
  f.caught := (fd.catches is not null and fd.catches = incoming_card and named is not null) or coalesce(matched, false);
  -- 6c. Whether a duel card may land on the quoting character, as a cast by the setter's character on it would (place_cast, 0511). Every read is made for every back, whatever it holds and whatever met it, each into
  -- its own local before anything is decided, so how long a quote takes says nothing of what is under the back. The window is read already (step 4) and so are the Wards (step 4). No owner is read.
  select c.staff is not null into quoter_staff from characters c where c.id = f.by_character;
  setter_banned := banned_until(f.setter_character);
  quoter_banned := banned_until(f.by_character);
  select d.closes > now() or d.rests_until > now() into setter_busy from duel_last(f.setter_character) d;
  select d.closes > now() or d.rests_until > now() into quoter_busy from duel_last(f.by_character) d;
  veiled := author_veiled(fd.post);
  f.duel_ok := coalesce(f.window_why is null and f.window_closes is not null
    and not coalesce(setter_busy, false) and not coalesce(quoter_busy, false)
    and setter_banned is null and quoter_banned is null
    and not f.setter_staff and not quoter_staff
    and f.setter_character <> f.by_character
    and not veiled and wards = 0, false);
  -- 7. ONE walk of the Act's words for every back: its own visible words, and the excerpt of the quotes of the back's post (null for a cast or a visit, whose by_act holds no words). A function in a FROM
  -- clause runs once however many columns are taken from it, and both are taken here, so the walk costs the same whatever the back holds.
  select w.plain, w.excerpt, w.unquoted into walked_plain, walked_excerpt, f.by_body from bbcode_walk(raw_body, fd.post, raw_forged) w;
  -- A quote of a post an admin hid carries its words, so the Quotes condition does not read them (the Act's own words, with every quote cut out, are all `by_body` and Says read).
  if coalesce(quote_hidden(fd.post), false) then walked_excerpt := ''; end if;
  if raw_body is null then f.by_body := null; end if;
  -- 8. Both probes, for every back, whatever it holds: phrase_probe folds the text and compiles and runs a pattern of one shape (a back with no such condition has a pattern built around its own id, which
  -- cannot match), the Says over the Act's own words and the Quotes, on a token of its own, over the excerpt. And the Who check, against an empty list for Anyone.
  f.phrase_hit := coalesce(phrase_probe(walked_plain, fd.phrase, fd.play::text), false);
  f.passage_hit := coalesce(phrase_probe(walked_excerpt, fd.passage, fd.play::text || 'p'), false);
  f.who_hit := coalesce(f.by_character = any (coalesce(fd.who, '{}')), false);
  return f;
end $function$;

-- Nothing reads the setter mask's owner now: a spring tells the account on the back.
alter type spring_facts drop attribute setter_owner;

CREATE OR REPLACE FUNCTION public.spring_traps(trigger text, post uuid, by_act uuid, incoming_card text DEFAULT NULL::text, held uuid[] DEFAULT NULL::uuid[], actor uuid DEFAULT NULL::uuid, passing text DEFAULT NULL::text, locking uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  fd face_down%rowtype;
  f spring_facts;
  back_trigger text;
  springs boolean;
  lands boolean;
  did text;
  sprung uuid;
  laid uuid;
  flag text;
  held_when jsonb;
  back_rarity text;
begin
  -- A post under a live rewind springs no back, on any trigger (a cast, a quote, a staff persona's quote, a visit, a reply, a reaction): the post is shown as it was, and nothing may happen to it that its readers could not see on it. The back stays
  -- set, untouched, and springs when the rewind ends and a trigger meets it, as a back does that no trigger met. Asked before the back is locked, so a rewound post never waits on one.
  if exists (select 1 from live_rewind(spring_traps.post)) then return null; end if;
  select x.* into fd from face_down x
  where x.post = spring_traps.post and x.ends_at > now() and (held is null or x.play = any (held))
    and not exists (select 1 from acts tb where tb.kind = 'take_back' and (tb.payload ->> 'set') = x.play::text)
  order by x.round desc limit 1 for update;
  if fd.play is null then return null; end if;
  -- After the lock, so a spring that landed while this waited is seen.
  if exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = fd.play::text) then return null; end if;
  if exists (select 1 from acts tb where tb.kind = 'take_back' and (tb.payload ->> 'set') = fd.play::text) then return null; end if;
  -- The same reads for every back, before anything is decided.
  f := spring_facts(fd, trigger, by_act, incoming_card);
  -- The decision, from the locals. A Move springs on a quote that meets every condition its back holds; a Gimmick on its own trigger, or never (a Bluff).
  back_trigger := case f.kind_play when 'cast' then 'quote' else f.kind_trap #>> '{trigger,on}' end;
  springs := back_trigger is not distinct from trigger
    and case trigger when 'quote' then (fd.phrase is null or f.phrase_hit) and (fd.passage is null or f.passage_hit) and (fd.who is null or f.who_hit <> fd.who_except)
                     when 'cast' then f.caught when 'visit' then true else false end;
  -- A Move lands on what quoted it, at its first reach, if it can: its stack there has room, a board has no live card, the thread has its first post and a board card the board it lands on, which holds the thread that met it.
  -- A skim card's stack is one live play per quadrant (its quadrant is a quadrant and free); a scored-as card lands only when its class is one, its window can be named and has no other; a duel card only where a cast
  -- of it on the quoting character would land (spring_facts, 6c).
  lands := coalesce(f.by_kind = 'post' and case f.reach
      when 'post' then case when f.kind_skim then f.quadrant_ok and f.quadrant_up = 0 else f.up < f.kind_stack end and not f.warded and f.land_why is null and f.room
      when 'character' then f.by_character is not null and f.reach_up < f.kind_stack and (not f.kind_scores or (f.class_ok and f.window_why is null and not f.class_taken)) and (not f.kind_duel or f.duel_ok)
      when 'thread' then f.first_post is not null and f.reach_up < f.kind_stack
      else f.by_board is not null and f.live_board is null and f.reach_up < f.kind_stack end, false);
  if not springs then return null; end if;
  -- A staff cast has no hand to hand a card back to, so a refund back passes over it and stays set; the caster's staff flag is public.
  if back_trigger = 'cast' and f.kind_trap #>> '{outcome,kind}' = 'refund' and actor is null then return null; end if;
  -- A setter's character that can no longer act (retired, until an admin restores it) springs nothing: its back stays set until its time, and the write that met it lands as if no
  -- back were there (acts_well_formed would refuse the spring, and with it the write). A Move that cannot land leaves its back set for the next quote.
  if f.setter_retired is not null or f.setter_debuted is null then return null; end if;
  if back_trigger = 'quote' and not lands then return null; end if;
  did := case back_trigger when 'quote' then 'landed' when 'cast' then case f.kind_trap #>> '{outcome,kind}' when 'ride' then 'rode' when 'refund' then 'returned' when 'lockout' then 'lockedOut' else 'caught' end else 'ended' end;
  -- A pierce gets the cast past a catch no rarer than it: the back stays set and unsprung, and nothing is written or told (Cheap Shot's design, section 3.3). A ride or a refund springs as before.
  if trigger = 'cast' and did = 'caught' and passing is not null then
    select k.rarity into back_rarity from card_kinds k where k.key = fd.card;
    if rarity_rank(back_rarity) <= rarity_rank(passing) then return '{"passed": true}'::jsonb; end if;
  end if;
  -- What the quote met, to be shown: the Says phrase and the passage the back held (the setter chose them to be matched, and the spring says so), and the quoter only where the Who was Only these.
  -- An Anyone but list, and with it who it spared, is never written.
  held_when := case when trigger = 'quote' then jsonb_strip_nulls(jsonb_build_object('says', fd.phrase, 'passage', fd.passage)) end;
  if held_when = '{}'::jsonb then held_when := null; end if;
  flag := coalesce(current_setting('kayfabb.staff_writer', true), '');
  if f.setter_staff then perform set_config('kayfabb.staff_writer', 'on', true); end if;
  insert into acts (character, kind, thread, target_act_id, payload)
  values (f.setter_character, 'spring', fd.thread, fd.post, jsonb_strip_nulls(jsonb_build_object(
    'card', fd.card, 'trigger', trigger, 'did', did, 'set', fd.play::text, 'by', by_act::text,
    'caught', case when trigger = 'cast' and did = 'caught' then by_act::text end,
    'drawn', case when back_trigger = 'quote' then surface_draft_fits(fd.play) end,
    'quadrant', case when did = 'rode' then fd.config ->> 'quadrant' end,
    -- A lockout locks the character that played the Move out of the back's thread until `until`, fixed now as a ban's is. `locking` is that character: the Move's Act is not written yet when it springs.
    'locks', case when did = 'lockedOut' then coalesce(locking, f.by_character)::text end,
    'until', case when did = 'lockedOut' then now() + make_interval(hours => (f.kind_trap #>> '{outcome,hours}')::int) end,
    'when', held_when,
    -- `for` is the quoter where the Who was Only these: a clue the setter chose, public as the quote's author. A landed author veil hides that author, so its spring never names the quoter (the screens read the quote's
    -- own character, which is the stand-in while the veil is up, and `for` only where the quote could not be read).
    'for', case when trigger = 'quote' and fd.who is not null and not fd.who_except and f.kind_veil is distinct from 'author' then f.by_character::text end))) returning id into sprung;
  if f.setter_staff then perform set_config('kayfabb.staff_writer', flag, true); end if;
  perform write_alert_to(fd.account, f.setter_character, 'trapSprang', null, sprung, coalesce(actor, auth.uid()));
  if back_trigger = 'quote' then
    -- The window goes with it, as it was decided on: a settlement can commit between the two, and a second read could then name none and fail the quote.
    laid := lay_sprung(f.setter_character, fd.card, fd.config, f.target, f.reach, sprung, by_act, f.window_opens, f.window_closes);
    perform write_alert(f.by_character, 'trapStruck', null, laid, fd.account);
    -- The landed card goes out with the spring, so it reaches readers live as the spring does.
    return act_projection(sprung) || jsonb_build_object('struck', act_projection(laid));
  elsif back_trigger = 'cast' and fd.account is not null and did = 'caught' then
    -- The caught card is the setter's: one more row in their own ledger, beside the caster's `played` row. A staff setter has no hand and takes nothing.
    insert into card_ledger (account, card, kind, act, price) values (fd.account, incoming_card, 'caught', sprung, 0);
  end if;
  return act_projection(sprung);
end $function$;

CREATE OR REPLACE FUNCTION public.fire_hint(about uuid, pattern text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  author uuid;
  owner_of uuid;
  made timestamptz;
  written integer;
begin
  if about is null or pattern is null or pattern !~ '^(leading:(excitedPositive|excitedNegative|calmPositive|boredNegative)|divisive|thunder)$' then
    raise exception 'a hint names an Act and one of the engine''s patterns' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  select a.character, a.created_at into author, made from acts a where a.id = about;
  if not found then raise exception 'there is no such Act' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  owner_of := holder_at(author, made);
  if owner_of is null then return false; end if;
  insert into hints_fired (act, pattern) values (about, pattern) on conflict do nothing;
  get diagnostics written = row_count;
  if written is distinct from 1 then return false; end if;
  perform write_alert_to(owner_of, author, 'hint', pattern, about, null);
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.close_appeal(appeal_act uuid, verdict text, line text DEFAULT NULL::text, staff text DEFAULT NULL::text, most_days integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  ap acts%rowtype;
  pun acts%rowtype;
  ruling acts%rowtype;
  mod_key text;
  who uuid;
  appellant text;
  said text := left(btrim(coalesce(close_appeal.line, '')), 2000);
  v text := close_appeal.verdict;
  pts integer;
  delta integer := 0;
  payload jsonb;
  hit jsonb;
  new_until timestamptz;
  days integer;
  paid record;
  amount integer := 0;
  written uuid;
  key text;
  own_end timestamptz;
  length interval;
  most_all numeric;
  most numeric;
  ended boolean := false;
  from_model boolean;
  posted boolean := false;
  entry_post uuid;
begin
  select * into ap from acts a where a.id = close_appeal.appeal_act and a.kind = 'appeal';
  if not found then raise exception 'there is no such appeal' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  -- The appeal's own lock: closing and refunding it are one decision, so it is closed once, or refunded once, never both.
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.appeal.' || ap.id::text, 0));
  select * into ruling from acts a where a.kind = 'appeal_ruling' and a.target_act_id = ap.id;
  if found then
    -- The ruling's own numbers, so a retry after a lost answer reports the true outcome.
    return jsonb_build_object('closed', false, 'existing', true, 'ruling_act', ruling.id, 'verdict', ruling.payload ->> 'verdict', 'line', ruling.payload ->> 'line',
      'points_delta', (ruling.payload ->> 'points_delta')::integer,
      'refunded_amount', coalesce((select f.amount from appeal_refunds f where f.appeal_act = ap.id and f.why = 'overturned'), 0))
      || case when ruling.payload ? 'until' then jsonb_build_object('until', ruling.payload ->> 'until') else '{}'::jsonb end;
  end if;
  if exists (select 1 from appeal_refunds f where f.appeal_act = ap.id) then
    return jsonb_build_object('closed', false, 'refunded', true);
  end if;
  if v is null or v not in ('overturned', 'upheld', 'reduced', 'increased') then
    raise exception 'an appeal is answered with overturned, upheld, reduced or increased, not %', coalesce(v, 'nothing') using errcode = '22023';
  end if;
  select * into pun from acts a where a.id = ap.target_act_id;
  -- A move ends under its own lock (end_move's): the ruling, the tick and an apology's end are then one after another, and a move one of them ended is seen as ended here.
  if pun.kind = 'move' then perform pg_advisory_xact_lock(hashtext('kayfabb.end_move'), hashtext(pun.id::text)); end if;
  -- The punishment ran out while the appeal waited: nothing is left to rule on, and an increase must not revive it. No ruling; the price comes back (the appeal stays used).
  if not punishment_running(pun.id) then
    perform refund_appeal(ap.id, 'expired');
    return jsonb_build_object('closed', false, 'refunded', true, 'expired', true, 'reason', 'that punishment had already run out before the appeal was heard, so nothing was ruled and your Aura is back');
  end if;
  mod_key := appeal_hearer(pun.id);
  if mod_key is null then raise exception 'no one is on staff to hear an appeal' using errcode = '55000'; end if;
  if close_appeal.staff is not null and close_appeal.staff <> mod_key then
    raise exception 'this appeal is heard by someone else now' using errcode = '55000';
  end if;
  who := ap.character;
  appellant := (select c.name from characters c where c.id = who);

  if pun.kind = 'move' then
    own_end := (pun.payload ->> 'expires_at')::timestamptz;
    -- A move that ends only by an apology or an admin has no length to halve or add to: the model's other verdicts are written as upheld, in the stock line.
    if own_end is null and v in ('reduced', 'increased') then v := 'upheld'; said := ''; end if;
  end if;
  payload := jsonb_build_object('appeal_act', ap.id, 'verdict', v);

  if pun.kind = 'infraction' then
    pts := (pun.payload ->> 'points')::integer;
    if v = 'overturned' then delta := -pts;
    elsif v = 'reduced' then delta := -least(pts, greatest(1, (pts + 1) / 2));
    elsif v = 'increased' then
      -- One more infraction of the same band for the same post: at most one band's points, and a full bar bans. A fall's infraction names its play again, so the increase lands on the same character, the one who appealed (Task 4).
      hit := infract(who, pun.payload ->> 'band', (pun.payload ->> 'about_act')::uuid, mod_key, nullif(pun.payload ->> 'rule_number', '')::integer, nullif(pun.payload ->> 'visit_act', '')::uuid, nullif(pun.payload ->> 'fall_play', '')::uuid);
      delta := (hit ->> 'points')::integer;
      payload := payload || jsonb_build_object('infraction_act', hit ->> 'infraction');
    end if;
  elsif pun.kind = 'move' then
    -- Its length is from its landing to its own end. A reduction ends it at landing plus half the length (the end may be behind us); an increase adds half the length, but
    -- never past the phase's most days from landing (the smaller of the phase's number and the instance's own).
    length := own_end - pun.created_at;
    if v = 'overturned' then new_until := now();
    elsif v = 'reduced' then new_until := pun.created_at + length / 2;
    elsif v = 'increased' then
      -- The instance's setting is the outer limit (setting() raises where it is missing); the phase's number, where the call has one, can only lower it.
      most_all := (setting('moveExpiryMostDays') #>> '{}')::numeric;
      most := greatest(1, least(coalesce(close_appeal.most_days, most_all), most_all));
      new_until := own_end + least(length / 2, greatest(interval '0', most * interval '1 day' - length));
    end if;
    if new_until is not null then payload := payload || jsonb_build_object('until', new_until); end if;
  else
    -- A ban: its length is its days; a reduction counts half of them from the ban's start, an increase runs half of them past its end.
    days := (pun.payload ->> 'days')::integer;
    if v = 'overturned' then new_until := now();
    elsif v = 'reduced' then new_until := pun.created_at + days * interval '12 hours';
    elsif v = 'increased' then new_until := (pun.payload ->> 'until')::timestamptz + days * interval '12 hours';
    end if;
    if new_until is not null then payload := payload || jsonb_build_object('until', new_until); end if;
  end if;

  key := 'appeal' || initcap(v);
  from_model := nullif(said, '') is not null;
  said := coalesce(nullif(said, ''), appeal_line(key, mod_key, appellant));
  payload := payload || jsonb_build_object('points_delta', delta, 'line', said);
  written := (write_staff_act(mod_key, 'appeal_ruling', ap.thread, ap.id, payload) ->> 'id')::uuid;
  -- The appellant hears the ruling, about the ruling Act. An `increased` verdict's extra points or ban are told in this one alert: its call to infract above writes no warning or ban of its own.
  perform write_alert_to(holder_at(ap.character, ap.created_at), ap.character, 'ruling', 'appealAnswered', written, null);
  -- Where the mask has moved since the appeal, those points or that ban land on another player's mask: whoever holds it now is told of them, as of any warning or ban. The appellant is the actor, so a mask that never moved writes no second alert.
  if hit is not null then
    perform write_alert(ap.character, 'ruling', case when hit ->> 'ban' is not null then 'ban' else 'warning' end, coalesce((hit ->> 'ban')::uuid, (hit ->> 'infraction')::uuid), holder_at(ap.character, ap.created_at));
  end if;

  -- The ruling is a post where its story is (design, sections 8 and 10), best effort and inside post_outcome's own block: an infraction's in the punished post's thread, quoting the post; a move's in the move's thread,
  -- quoting the move, wherever the move stands except the announcements archive, which takes nothing new (0497); a ban's in its season's Banlist, quoting the ban's entry (posted first, from stock, where it is still owed; quoting nothing where the entry was refused), for a ban that owes an
  -- entry (a ban from before this posts nothing). The ruling Act keeps its `line`, and the Lens shows it where the post was refused.
  begin
    if pun.kind = 'infraction' then
      perform post_outcome(written, 'ruling', nullif(pun.payload ->> 'visit_act', '')::uuid, mod_key, pun.thread, (pun.payload ->> 'about_act')::uuid, said, case when from_model then 'model' else 'stock' end);
    elsif pun.kind = 'move' then
      if pun.thread is distinct from setting_thread('systemAnnouncements') then
        posted := coalesce((post_outcome(written, 'move_ruling', null, mod_key, pun.thread, pun.id, said, case when from_model then 'model' else 'stock' end) ->> 'posted')::boolean, false);
      end if;
    elsif exists (select 1 from bans_owed o where o.ban_act = pun.id) then
      perform post_ban_entry(pun.id, null, 'stock');
      entry_post := (select o.post_act from outcome_posts o where o.about_act = pun.id);
      perform post_outcome(written, 'ban_ruling', null, mod_key, null, entry_post, said, case when from_model then 'model' else 'stock' end, (select o.season from bans_owed o where o.ban_act = pun.id));
    end if;
  exception when others then
    raise warning 'close_appeal: the ruling % posted nothing: % (%)', written, sqlerrm, sqlstate;
  end;

  -- A move's effect: overturned ends it at once; a reduction that has already run its course ends it now. Each is end_move's, so a move something else just ended is not ended twice.
  if pun.kind = 'move' then
    if v = 'overturned' then
      ended := (end_move(pun.id, 'overturned', 'appeal') ->> 'ended')::boolean;
      if ended and not posted then perform say_move_end(pun.id, 'overturned'); end if;
    elsif v = 'reduced' and new_until <= now() then
      ended := (end_move(pun.id, 'expired', 'appeal') ->> 'ended')::boolean;
      if ended and not posted then perform say_move_end(pun.id, 'expired'); end if;
    end if;
  end if;

  -- An overturned appeal gets its price back.
  if v = 'overturned' then
    select w.account, -w.change as price into paid from wallet_events w where w.kind = 'appeal' and w.ref = ap.id;
    amount := coalesce(paid.price, 0);
    insert into appeal_refunds (appeal_act, amount, why) values (ap.id, amount, 'overturned');
    if amount > 0 then perform wallet_move(paid.account, amount, 'refund', null, ap.id); end if;
  end if;
  return jsonb_build_object('closed', true, 'ruling_act', written, 'verdict', v, 'staff', mod_key, 'line', said, 'points_delta', delta, 'refunded_amount', amount)
    || case when new_until is not null then jsonb_build_object('until', new_until) else '{}'::jsonb end
    || case when ended then jsonb_build_object('ended', true) else '{}'::jsonb end
    || case when hit is not null then jsonb_build_object('infraction', hit ->> 'infraction', 'ban', hit -> 'ban') else '{}'::jsonb end;
end $function$;

CREATE OR REPLACE FUNCTION public.refund_appeal(appeal_act uuid, why text DEFAULT 'failed'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  ap acts%rowtype;
  paid record;
  amount integer;
begin
  select * into ap from acts a where a.id = refund_appeal.appeal_act and a.kind = 'appeal';
  if not found then raise exception 'there is no such appeal' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.appeal.' || ap.id::text, 0));
  if exists (select 1 from acts a where a.kind = 'appeal_ruling' and a.target_act_id = ap.id) then
    return jsonb_build_object('refunded', false, 'closed', true);
  end if;
  if exists (select 1 from appeal_refunds f where f.appeal_act = ap.id) then
    return jsonb_build_object('refunded', false, 'already', true);
  end if;
  select w.account, -w.change as price into paid from wallet_events w where w.kind = 'appeal' and w.ref = ap.id;
  amount := coalesce(paid.price, 0);
  insert into appeal_refunds (appeal_act, amount, why) values (ap.id, amount, coalesce(refund_appeal.why, 'failed'));
  if amount > 0 then perform wallet_move(paid.account, amount, 'refund', null, ap.id); end if;
  -- The one place a refund of an unheard appeal is told: close_appeal's expired path and the stale sweep both come through here, so each refund writes it once (the checks above return before any second refund).
  perform write_alert_to(holder_at(ap.character, ap.created_at), ap.character, 'ruling', 'appealRefunded', ap.id, null);
  return jsonb_build_object('refunded', true, 'amount', amount);
end $function$;

CREATE OR REPLACE FUNCTION public.close_report(report_act uuid, verdict text, line text DEFAULT NULL::text, charge jsonb DEFAULT NULL::jsonb, staff text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  r acts%rowtype;
  v acts%rowtype;
  thr_board uuid;
  board record;
  mod_key text;
  reporter text;
  said text := left(btrim(coalesce(close_report.line, '')), 280);
  rn integer;
  house boolean;
  rule_row rules_now%rowtype;
  ch jsonb;
  band text;
  words text;
  started jsonb;
  target uuid;
  payload jsonb;
  written uuid;
  repaired boolean := false;
  reason text;
  amount integer;
begin
  select * into r from acts a where a.id = close_report.report_act and a.kind = 'report';
  if not found then raise exception 'there is no such report' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  -- The report's own lock: closing and refunding it are one decision, so it is closed once, or refunded once, never both.
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.report.' || r.id::text, 0));
  -- The verdict is checked first: a no-visit report holds a verdict and a refund, so a refund found first would answer a retried close with "refunded before the Mod answered
  -- it", which is false. A verdict answers as it did, with its refund where it has one; a refund with no verdict is a report refunded before it was judged.
  select * into v from acts a where a.kind = 'report_verdict' and a.target_act_id = r.id;
  if found then
    return jsonb_build_object('closed', false, 'existing', true, 'verdict_act', v.id, 'verdict', v.payload ->> 'verdict') ||
      case when v.payload ? 'visit_act' then jsonb_build_object('visit', v.payload -> 'visit_act') else '{}'::jsonb end ||
      coalesce((select jsonb_build_object('refund', jsonb_build_object('why', f.why, 'amount', f.amount)) from report_refunds f where f.report_act = r.id), '{}'::jsonb);
  end if;
  if exists (select 1 from report_refunds f where f.report_act = r.id) then
    return jsonb_build_object('closed', false, 'refunded', true);
  end if;
  if close_report.verdict is null or close_report.verdict not in ('visit', 'dismissed', 'backfire') then
    raise exception 'a report is answered with a visit, a dismissal or a backfire, not %', coalesce(close_report.verdict, 'nothing') using errcode = '22023';
  end if;
  select t.board into thr_board from threads t where t.id = r.thread;
  select b.id, b.name, b.premise into board from boards_now b where b.id = thr_board;
  mod_key := case when close_report.staff is not null and exists (select 1 from staff_now n where n.staff = close_report.staff) then close_report.staff else beat_of(board.id) end;
  if mod_key is null then raise exception 'no Mod is on staff to answer a report' using errcode = '55000'; end if;
  reporter := (select c.name from characters c where c.id = r.character);

  if close_report.verdict = 'visit' then
    -- The charge, repaired: a rule in force on the board (or a house rule, when it says so) with the rule's own band, else the board's premise at the minor band.
    if jsonb_typeof(close_report.charge) = 'object' then
      if jsonb_typeof(close_report.charge -> 'rule_number') = 'number' and (close_report.charge ->> 'rule_number')::numeric = trunc((close_report.charge ->> 'rule_number')::numeric)
         and (close_report.charge ->> 'rule_number')::numeric between 1 and 100000 then
        rn := (close_report.charge ->> 'rule_number')::integer;
      end if;
      house := coalesce(close_report.charge -> 'house' = 'true'::jsonb, false);
      band := close_report.charge ->> 'band';
    end if;
    if rn is not null then
      select * into rule_row from rules_now x where x.number = rn and case when house then x.board is null else x.board = board.id end limit 1;
    end if;
    if rule_row.move_act is not null then
      select 'Rule ' || rule_row.number || ': ' || fill_tokens(x.plain, jsonb_build_object('param', coalesce(rule_row.param #>> '{}', ''))) into words from rule_predicates x where x.key = rule_row.predicate;
      if rule_row.board is null then words := 'House ' || words; end if;
      ch := jsonb_build_object('rule_number', rule_row.number, 'board', board.id, 'band', rule_row.band, 'cause', 'report', 'about_act', r.target_act_id, 'predicate', rule_row.predicate, 'rule', words);
    else
      if rn is not null or band is null or band not in ('minor', 'moderate', 'severe') then band := 'minor'; repaired := rn is not null; end if;
      ch := jsonb_build_object('rule_number', null, 'board', board.id, 'band', band, 'cause', 'report', 'about_act', r.target_act_id, 'rule', 'the premise of ' || board.name);
    end if;
    started := start_visit(r.target_act_id, mod_key, ch);
    -- A visit that opened none: the reason start_visit named, or a fault. Nothing is written for a reason a report cannot meet (the staff function then refunds the report as failed).
    if started ->> 'visit' is null then
      reason := case when started ->> 'veiled' = 'true' then 'veiled' when started ->> 'repeat' = 'true' then 'visited' end;
      if reason is null then
        raise exception 'a report''s visit opened none, for no reason a report can meet: %', started using errcode = 'P0001';
      end if;
    end if;
    said := coalesce(nullif(said, ''), visit_line('visitArrived', mod_key, jsonb_build_array(ch)));
  elsif close_report.verdict = 'dismissed' then
    said := coalesce(nullif(said, ''), report_line('reportDismissed', mod_key, reporter));
  else
    -- The reporter's latest post, charged minor with wasting the staff's time. A reporter with no post has nothing to visit: the verdict still lands.
    select a.id into target from acts a where a.character = r.character and a.kind in ('post', 'spin') order by a.created_at desc, a.id desc limit 1;
    if target is not null then
      started := start_visit(target, mod_key, jsonb_build_object('rule_number', null, 'board', (select t.board from threads t join acts a on a.thread = t.id where a.id = target), 'band', 'minor',
        'cause', 'backfire', 'about_act', target, 'rule', 'wasting the staff''s time'));
    end if;
    said := coalesce(nullif(said, ''), report_line('reportBackfired', mod_key, reporter));
  end if;

  payload := jsonb_build_object('report_act', r.id, 'verdict', close_report.verdict, 'line', said);
  if started is not null and started ->> 'visit' is not null then payload := payload || jsonb_build_object('visit_act', started ->> 'visit'); end if;
  written := (write_staff_act(mod_key, 'report_verdict', r.thread, r.id, payload) ->> 'id')::uuid;
  perform write_alert_to(holder_at(r.character, r.created_at), r.character, 'ruling', 'reportJudged', written, null);
  if reason is not null then amount := pay_report_back(r.id, reason); end if;
  return jsonb_build_object('closed', true, 'verdict_act', written, 'verdict', close_report.verdict, 'staff', mod_key, 'line', said, 'charge_repaired', repaired)
    || case when started is not null then jsonb_build_object('visit', started ->> 'visit', 'started', started) else '{}'::jsonb end
    || case when reason is not null then jsonb_build_object('refund', jsonb_build_object('why', reason, 'amount', amount)) else '{}'::jsonb end;
end $function$;

CREATE OR REPLACE FUNCTION public.refund_report(report_act uuid, why text DEFAULT 'failed'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  r acts%rowtype;
  amount integer;
begin
  -- A no-visit refund (veiled, visited) is written by close_report beside its verdict and by nothing else, so no call can write one without it.
  if refund_report.why is not null and refund_report.why not in ('failed', 'stale') then
    raise exception 'refund_report refunds a failed or a stale report, not %', refund_report.why using errcode = '22023';
  end if;
  select * into r from acts a where a.id = refund_report.report_act and a.kind = 'report';
  if not found then raise exception 'there is no such report' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.report.' || r.id::text, 0));
  if exists (select 1 from acts a where a.kind = 'report_verdict' and a.target_act_id = r.id) then
    return jsonb_build_object('refunded', false, 'closed', true);
  end if;
  if exists (select 1 from report_refunds f where f.report_act = r.id) then
    return jsonb_build_object('refunded', false, 'already', true);
  end if;
  amount := pay_report_back(r.id, coalesce(refund_report.why, 'failed'));
  -- A report refunded unheard is told here, once (the checks above return before a second refund). close_report's no-visit refund (veiled, visited) is beside a verdict and is told by that verdict's reportJudged.
  perform write_alert_to(holder_at(r.character, r.created_at), r.character, 'ruling', 'reportRefunded', r.id, null);
  return jsonb_build_object('refunded', true, 'amount', amount);
end $function$;

CREATE OR REPLACE FUNCTION public.refund_card_write(play uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  k acts%rowtype;
  payer record;
  paid integer;
  moved integer := 0;
  gift_paid integer;
begin
  select * into k from acts a where a.id = refund_card_write.play and a.kind = 'card';
  if not found then raise exception 'there is no such card play' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.card_write.' || k.id::text, 0));
  -- The play's Act row, the lock reverse_card takes, so a refund and an admin's end of the same play never both commit: whichever comes second
  -- waits for the first and then sees its end or its refund. The order is the advisory lock, then the row, as finish_card_write reaches here
  -- (it holds the advisory lock first); reverse_card takes the row alone and never the advisory lock, and play_card takes the account and the
  -- post, never an existing play's row, so no two of them can wait on each other.
  perform 1 from acts a where a.id = k.id for no key update;
  if exists (select 1 from card_write_refunds r where r.play = k.id) then return jsonb_build_object('refunded', false, 'already', true); end if;
  -- A play an admin ended is over, and ending a card refunds nothing (reverse_card, 0092): the worker's late failure moves nothing either.
  if exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = k.id) then
    delete from card_writes w where w.play = k.id;
    return jsonb_build_object('refunded', false, 'over', true);
  end if;
  if exists (select 1 from card_texts x where x.play = k.id and x.text is not null) then return jsonb_build_object('refunded', false, 'kept', true); end if;
  select l.account, l.card into payer from card_ledger l where l.kind = 'played' and l.act = k.id;
  -- A gift that landed from a present has no `played` row of its own (the wrap wrote the giver's, naming the box): its payer is the box's giver, and what comes back is the gift's own price, as paid at the wrap (gift_box, 0458).
  -- The box's price is not part of it: the present was opened, and the box did its work.
  if payer.account is null and k.payload ? 'opened' then
    select g.account, g.card, g.paid::integer into payer.account, payer.card, gift_paid
    from gift_box g join acts o on o.id = (k.payload ->> 'opened')::uuid and g.box = o.target_act_id and o.kind = 'open_gift';
  end if;
  if payer.account is null then
    insert into card_write_refunds (play, amount) values (k.id, null);
    delete from card_writes w where w.play = k.id;
    return jsonb_build_object('refunded', false, 'payer', false, 'over', true);
  end if;
  select coalesce(gift_paid, coalesce(-sum(w.change), 0)::integer) into paid from wallet_events w where w.kind = 'play' and w.ref = k.id and w.account = payer.account;
  if paid > 0 then
    perform wallet_move(payer.account, paid, 'refund', null, k.id);
    select e.change into moved from wallet_events e where e.kind = 'refund' and e.ref = k.id and e.account = payer.account order by e.id desc limit 1;
  end if;
  insert into card_write_refunds (play, amount) values (k.id, moved);
  delete from card_writes w where w.play = k.id;
  insert into card_ledger (account, card, kind, act, price) values (payer.account, payer.card, 'returned', k.id, moved);
  -- The account that paid is told the write failed and was refunded (section 6): once, because the refund row above is written once and a second call returns before it. A Mod Bot's play (no payer) was no one's to refund, and its character has no account.
  perform write_alert_to(payer.account, k.character, 'cardEnded', 'refunded', k.id, null);
  return jsonb_build_object('refunded', true, 'amount', moved);
end $function$;

CREATE OR REPLACE FUNCTION public.decide(account uuid, version_act uuid, outcome text, until timestamp with time zone DEFAULT NULL::timestamp with time zone, note text DEFAULT ''::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  who uuid := decide.account;
  made bigint;
begin
  perform only_admins('decides');
  perform signed_in_account();
  if outcome is null or outcome not in ('none', 'nudge', 'hide', 'hideUntilEdited', 'suspend', 'ban', 'unhide', 'lift', 'approve', 'close') then
    raise exception 'that is not an outcome' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if decide.account is null and decide.version_act is null then
    raise exception 'name an account or a version' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if outcome in ('suspend', 'ban', 'lift', 'nudge') and who is null then who := conduct_author(decide.version_act); end if;
  if outcome in ('suspend', 'ban', 'lift', 'nudge') and who is null then
    raise exception 'that version has no player account' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if outcome in ('hide', 'hideUntilEdited', 'unhide', 'approve') and decide.version_act is null then
    raise exception '% names a version' , outcome using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  made := conduct_write(null, decide.version_act, case when outcome in ('suspend', 'ban', 'lift', 'nudge') then who else decide.account end, outcome, decide.until, decide.note);
  if outcome in ('hide', 'hideUntilEdited', 'unhide', 'approve') then
    perform write_alert_to(conduct_author(decide.version_act), (select a.character from acts a where a.id = decide.version_act), 'conduct', outcome, decide.version_act, null);
  end if;
  perform mail_for_decision(made);
  return made;
end $function$;

CREATE OR REPLACE FUNCTION public.land_rows(play uuid, kind_of card_kinds, post uuid, config jsonb, caster uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  e text;
begin
  if kind_of.veil is not null then
    insert into post_veils (play, post, veil, author, caster_account, ends_at)
    select land_rows.play, land_rows.post, kind_of.veil, a.character, coalesce(play_payer(land_rows.play), (select c.owner from characters c where c.id = land_rows.caster)), (k.payload ->> 'ends')::timestamptz
    from acts a, acts k where a.id = land_rows.post and k.id = land_rows.play
    on conflict on constraint post_veils_pkey do nothing;
  end if;
  if kind_of.adds_reaction then
    e := local_emoji(land_rows.config);
    insert into post_reaction_kinds (post, key, emoji, quadrant, play)
    values (land_rows.post, local_reaction_key(e), e, land_rows.config ->> 'quadrant', land_rows.play)
    on conflict on constraint post_reaction_kinds_play_key do nothing;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.reverse_card(play uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  p acts%rowtype;
  written uuid;
  target uuid;
  told uuid;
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
  -- The caster's alert (Task 4; for a lockout, the setter's, as the spring is the setter's Act): one, in this transaction, about the card_end, to the account the card came from (play_payer), whoever holds the mask
  -- now. Every play the game writes for a player's character has a payer. An Act with none is a staff play, whose end tells nobody, or one written with no record of its payment (as the SQL tests write them by
  -- hand), whose end tells who held the mask when it was made. `acting` is null: the admin is not told apart from the caster.
  told := coalesce(play_payer(p.id), holder_at(p.character, p.created_at));
  perform write_alert_to(told, p.character, 'cardEnded', null, written, null);
  -- The target's alert (Task 5; design section 3), found as my_cards_ended finds the target side: the post's author at post reach, the character at character reach, the thread's starter at thread reach,
  -- the locked character for a lockout, and none at board reach. `acting` is the account told as the caster, so a play on one's own other mask tells the caster alone.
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
  perform write_alert(target, 'cardEnded', 'onYours', written, told);
  -- The answer carries the play, and for a play beyond a post its reach, so the act function can broadcast the end on `reach`.
  return act_projection(written) || jsonb_strip_nulls(jsonb_build_object('play', p.id,
    'reach', case when p.payload ->> 'reach' in ('character', 'thread', 'board') then p.payload ->> 'reach' end));
end $function$;

CREATE OR REPLACE FUNCTION public.open_report(through uuid, post uuid, reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  caller uuid;
  p record;
  bots jsonb := coalesce((select s.value from settings s where s.key = 'modBots'), '{}'::jsonb);
  price integer := coalesce((bots ->> 'reportPrice')::integer, 25);
  per_day integer := coalesce((bots ->> 'reportsPerDay')::integer, 3);
  budget integer := coalesce((bots ->> 'judgmentsPerDay')::integer, 60);
  day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  said text := btrim(coalesce(reason, ''));
  mod_key text;
  rid uuid;
  board record;
  me text;
begin
  caller := acting(through);
  perform not_banned(through);
  if regexp_replace(said, '[\s ​-‍⁠　﻿]', '', 'g') = '' then
    raise exception 'say why you are reporting this post' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if char_length(said) > 280 then
    raise exception 'a reason is at most 280 characters' using hint = 'kayfabb.refusal', errcode = '22001';
  end if;
  if not coalesce((select s.value = 'true'::jsonb from settings s where s.key = 'systemEnabled'), false) then
    raise exception 'there is no one on duty to hear a report right now' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  select a.id, a.thread, t.board, c.staff is not null as by_staff into p
  from acts a join threads t on t.id = a.thread join characters c on c.id = a.character where a.id = open_report.post and a.kind in ('post', 'spin');
  if not found then raise exception 'there is no such post to report' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  if p.by_staff then raise exception 'a post by the staff is not reported' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
  -- A report asks a Mod Bot to visit, which names the author: refused while the author is hidden, before anything is paid, in words that say when. Public, and the same for every reporter.
  if author_veiled(open_report.post) then
    raise exception 'this post''s author is hidden until %; report it after', refusal_time(author_veil_ends(open_report.post)) using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  mod_key := beat_of(p.board);
  if mod_key is null then raise exception 'there is no one on duty to hear a report right now' using hint = 'kayfabb.refusal', errcode = '55000'; end if;

  -- The checks and the write are one decision: one lock for the instance, taken before the count of the day is read.
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.reports', 0));
  -- The instance's budget first, and before anything is paid: one count (the ledger's judgments and the reports in flight), and the same words for everyone.
  if judgment_load_today() >= budget then
    raise exception 'the Mods have heard all the reports they will today; reports open again after midnight UTC' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- This character's quota, and only this character's, over the reports made while the caller held it (as my_reports_left counts them): a report refunded for a failed judgment is not one of the day's (the player may report again); one swept for
  -- never being judged is.
  if (select count(*) from acts r where r.kind = 'report' and r.character = open_report.through and r.created_at >= day_start and held_by(r.character, caller, r.created_at)
        and not exists (select 1 from report_refunds f where f.report_act = r.id and f.why = 'failed')) >= per_day then
    raise exception 'this character has made its % reports for today', per_day using hint = 'kayfabb.refusal', errcode = '55000';
  end if;

  perform set_config('kayfabb.report_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload)
  values (through, 'report', p.thread, open_report.post, jsonb_build_object('reason', said)) returning id into rid;
  perform set_config('kayfabb.report_writer', '', true);
  perform wallet_spend(caller, price, 'report', rid);

  select b.id, b.name, b.premise into board from boards_now b where b.id = p.board;
  select c.name into me from characters c where c.id = through;
  return jsonb_build_object('report', rid, 'post', open_report.post, 'thread', p.thread, 'staff', mod_key, 'price', price, 'reason', said,
    'board', jsonb_build_object('id', board.id, 'name', board.name, 'premise', board.premise),
    'reporter', jsonb_build_object('id', through, 'name', me));
end $function$;

CREATE OR REPLACE FUNCTION public.intercept(through uuid, visit_act uuid, answer text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  caller uuid;
  v acts%rowtype;
  ckind text;
  price integer;
  mod_key text;
  mod_name text;
  me text;
  said text := btrim(coalesce(answer, ''));
  wanted text;
  shown jsonb;
  ok boolean;
  iid uuid;
  until timestamptz;
  hours integer := coalesce((select (m.value ->> 'tailHours')::integer from settings m where m.key = 'modBots'), 24);
  held numeric;
  closed jsonb;
begin
  caller := acting(through);
  perform not_banned(through);
  select * into v from acts a where a.id = intercept.visit_act and a.kind = 'visit';
  if not found then raise exception 'there is no such visit' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  -- The visit's open row, taken for update: a filing or another interception waits, then finds the visit over. A visit with no open row has ended.
  perform 1 from visits_open o where o.visit_act = v.id for update;
  if not found then raise exception 'this visit is over' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
  if exists (select 1 from acts i where i.kind = 'intercept' and i.character = through and i.payload ->> 'visit_act' = v.id::text) then
    raise exception 'this character has already tried this visit' using hint = 'kayfabb.refusal', errcode = '23505';
  end if;
  ckind := v.payload #>> '{challenge,kind}';
  -- One quiz try per player (#2089): another of the caller's own characters has answered this visit's quiz. Read from the characters the caller has held, each in the caller's own stretch of it, so the refusal and its
  -- timing tell the caller only what it already knows; it comes after the lock and the check above, the same place for every caller.
  if ckind = 'quiz' and exists (
    select 1 from stretches_of(caller) s join acts i on i.character = s.character and i.kind = 'intercept' and i.payload ->> 'visit_act' = v.id::text
    where (i.created_at >= s.from_at and i.created_at < s.until) is true
  ) then
    raise exception 'you''ve already answered this quiz with one of your characters' using hint = 'kayfabb.refusal', errcode = '23505';
  end if;
  select c.staff, c.name into mod_key, mod_name from characters c where c.id = v.character;
  select c.name into me from characters c where c.id = through;
  if ckind = 'quiz' then
    -- The question is the visit's own row. With none written yet the quiz is pending: refused in the same words for everyone, before anything is written, so the character's one try is not spent.
    select q.answer, q.choices into wanted, shown from visit_quizzes q where q.visit_act = v.id;
    if not found then raise exception 'the question is still being written; try again in a few minutes' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
    if said = '' then raise exception 'pick an answer' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    -- An answer is one of the choices shown: anything else (or something far too long) is refused the same way for everyone, before anything is written.
    if char_length(said) > 200 or not shown ? said then raise exception 'pick one of the answers shown' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    ok := said = wanted;
  elsif ckind = 'bribe' then
    price := (v.payload #>> '{challenge,price}')::integer;
    select w.balance into held from wallets w where w.account = caller;
    if coalesce(held, 0) < price then
      raise exception 'that costs %, and your wallet holds %', price, coalesce(held, 0) using hint = 'kayfabb.refusal', errcode = 'P0001';
    end if;
    ok := true;
    said := '';
  else
    raise exception 'this Mod is moved by a card played on the thread, not by an answer or a payment' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  perform set_config('kayfabb.intercept_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload)
  values (through, 'intercept', v.thread, v.target_act_id, jsonb_build_object('visit_act', v.id, 'kind', ckind, 'succeeded', ok) || case when ckind = 'quiz' then jsonb_build_object('answer', said) else '{}'::jsonb end)
  returning id into iid;
  perform set_config('kayfabb.intercept_writer', '', true);
  if ckind = 'bribe' then perform wallet_spend(caller, price, 'bribe', iid); end if;
  if ok then
    closed := end_visit(v.id, 'intercepted', iid, me || ' got past ' || mod_name || '''s ' || case ckind when 'quiz' then 'quiz' else 'price' end || '.');
    -- The talk-down owes the Mod's concession (design, section 2): the staff run writes it from the thread, or the tick posts the persona's stock past `concessionWriteMinutes`. Nothing is posted here.
    if (closed ->> 'ended')::boolean then
      insert into concessions_owed (visit_act, end_act, interceptor, how, intercept_act)
      values (v.id, (closed ->> 'end_act')::uuid, through, case ckind when 'quiz' then 'answered' else 'paid' end, iid);
    end if;
  else
    until := now() + make_interval(hours => hours);
    insert into tails (character, staff, intercept_act, until) values (through, mod_key, iid, until);
  end if;
  return jsonb_build_object('intercept', iid, 'visit', v.id, 'kind', ckind, 'succeeded', ok, 'ended', ok, 'tail_until', until);
end $function$;

CREATE OR REPLACE FUNCTION public.take_back(who uuid, through uuid, set_act uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  on_post uuid;
  fd face_down%rowtype;
  author uuid;
  written uuid;
  nothing constant text := 'there is no face-down card to take back there';
  gone card_kinds%rowtype;
  final card_kinds%rowtype;
  day constant text := 'FMMon FMDD, YYYY';
  over_at timestamptz;
begin
  perform played_by(through, take_back.who);
  perform not_banned(through);
  -- 1. The account's row, as set_card takes it.
  perform 1 from accounts a0 where a0.id = take_back.who for no key update;
  -- The caller's own back, found without a lock; anything else is no back to them, and takes no more.
  select f.post into on_post from face_down f where f.play = take_back.set_act and f.account = take_back.who;
  -- A mask that moved leaves a back that is still live with nobody who may take it: the setter has to be the caller's own now, and the back the caller's account's. Each is said, and only from the caller's
  -- own facts (the mask it acts through, or a back it set), before any lock. A back that is over is no back to anyone, and answers as every other does.
  if on_post is null then
    select f.ends_at into over_at from acts s join face_down f on f.play = s.id
    where s.id = take_back.set_act and s.character = take_back.through and f.ends_at > now()
      and not exists (select 1 from acts x where x.kind = 'spring' and (x.payload ->> 'set') = f.play::text)
      and not exists (select 1 from acts x where x.kind = 'take_back' and (x.payload ->> 'set') = f.play::text);
    if found then
      raise exception 'that card was set by another player, so it can''t be taken back; it ends by itself on %', to_char(over_at at time zone 'UTC', day) using hint = 'kayfabb.refusal', errcode = 'P0001';
    end if;
  else
    select f.ends_at into over_at from acts s join face_down f on f.play = s.id join characters c on c.id = s.character
    where s.id = take_back.set_act and c.owner is distinct from take_back.who and f.ends_at > now()
      and not exists (select 1 from acts x where x.kind = 'spring' and (x.payload ->> 'set') = f.play::text)
      and not exists (select 1 from acts x where x.kind = 'take_back' and (x.payload ->> 'set') = f.play::text);
    if found then
      raise exception 'the character that set that card is no longer yours, so it can''t be taken back; it ends by itself on %', to_char(over_at at time zone 'UTC', day) using hint = 'kayfabb.refusal', errcode = 'P0001';
    end if;
  end if;
  if on_post is not null then
    -- 2. The post's row, as set_card takes it, then 3. the back's, as a spring does; read again under the lock, so a spring or a take-back that landed while this waited is seen.
    perform 1 from acts a where a.id = on_post for no key update;
    select f.* into fd from face_down f where f.play = take_back.set_act for update;
    select a.character into author from acts a where a.id = take_back.set_act;
  end if;
  -- A set Act that is not the caller's own back, by the character the caller acts through.
  if on_post is null or author is distinct from through then
    raise exception '%', nothing using hint = 'kayfabb.refusal', errcode = 'P0002';
  end if;
  -- A back already sprung, taken back or past its time.
  if fd.ends_at <= now()
     or exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = fd.play::text)
     or exists (select 1 from acts s where s.kind = 'take_back' and (s.payload ->> 'set') = fd.play::text) then
    raise exception '%', nothing using hint = 'kayfabb.refusal', errcode = 'P0002';
  end if;
  -- A back of a card that left: its copy moved or was refunded when the seed ran, so there is nothing to take back, and the words say what happened. Only the back's own setter reaches this.
  select k.* into gone from card_kinds k where k.key = fd.card and k.gone_at is not null;
  if found then
    -- Where the card ended: the card it is now, or the withdrawal its copies were refunded in (a name renamed more than once reaches the last, and its own date is not the date of that rename).
    select k.* into final from card_kinds k join card_now(fd.card) n on n.key = k.key;
    raise exception '%', case
      when final.refund is not null
        then format('%s was withdrawn on %s, and this copy was refunded then. Its back ends by itself on %s.', final.name, to_char(final.gone_at at time zone 'UTC', day), to_char(fd.ends_at at time zone 'UTC', day))
      when exists (select 1 from card_kinds l where l.became = final.key and l.key <> gone.key and l.gone_at >= gone.gone_at)
        then format('%s is now %s, and this copy is in your hand as one. Its back ends by itself on %s.', gone.name, final.name, to_char(fd.ends_at at time zone 'UTC', day))
      else format('%s was renamed to %s on %s, and this copy is in your hand as one. Its back ends by itself on %s.', gone.name, final.name, to_char(gone.gone_at at time zone 'UTC', day), to_char(fd.ends_at at time zone 'UTC', day)) end
      using hint = 'kayfabb.refusal', errcode = 'P0001';
  end if;
  insert into acts (character, kind, thread, target_act_id, payload)
  values (author, 'take_back', fd.thread, fd.post, jsonb_build_object('set', fd.play::text)) returning id into written;
  insert into card_ledger (account, card, kind, act, price) values (take_back.who, fd.card, 'returned', written, 0);
  -- A surface card's draft goes with the back: nothing can spring it now.
  delete from face_down_draws d where d.play = fd.play;
  return act_projection(written);
end $function$;

-- The return type changes, so it is dropped and made again, with the grants it had (none).
drop function act_self_characters(uuid);
CREATE FUNCTION public.act_self_characters(in_act uuid)
 RETURNS TABLE("character" uuid, at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
begin
  return query
  with recursive chain (id, hop, kind, "character", payload, target_act_id, made) as (
    select a.id, 0, a.kind, a.character, a.payload, a.target_act_id, a.created_at from acts a where a.id = in_act
    union all
    select t.id, c.hop + 1, t.kind, t.character, t.payload, t.target_act_id, t.created_at
    from chain c join acts t on t.id = c.target_act_id
    where c.hop < 2 and c.kind in ('move_end', 'card_end', 'appeal_ruling', 'appeal')
  )
  -- `at` null is the holder now; a moment is who held the character then.
  select distinct w.character, w.at from (
    -- A character an Act names. The Act itself changes it for who holds it now. An Act it ends or rules on is read by the player of that moment, and the mask's state changes for who holds it now,
    -- except under an upheld ruling, which changes nothing.
    select n.character, v.at
    from (
      select self_uuid(c.payload ->> 'character') as character, c.hop, c.made from chain c
      union all select self_uuid(c.payload #>> '{params,character}'), c.hop, c.made from chain c
      union all select self_uuid(c.payload ->> 'locks'), c.hop, c.made from chain c
    ) n cross join lateral (values
      (case when n.hop > 0 then n.made end, true),
      (null::timestamptz, n.hop > 0 and not exists (select 1 from chain r where r.hop = 0 and r.kind = 'appeal_ruling' and r.payload ->> 'verdict' = 'upheld'))
    ) v(at, keep)
    where v.keep
    -- An appeal ruled on is its appellant's, when they made it.
    union all select c.character, c.made from chain c where c.hop > 0 and c.kind = 'appeal'
    union all select c.character, null from chain c where c.hop = 0 and c.kind = 'unmask'
    union all select self_uuid(b.payload ->> 'character'), v.at from chain c join ban_lifts l on l.play = c.id join acts b on b.id = l.ban cross join lateral (values (b.created_at), (null::timestamptz)) v(at)
    -- An open names the opener (its own character) and the box's character, the giver's, whose hand a return changes (open_gift).
    union all select c.character, null from chain c where c.hop = 0 and c.kind = 'open_gift'
    union all select b.character, b.created_at from chain c join acts b on b.id = c.target_act_id where c.hop = 0 and c.kind = 'open_gift'
  ) w where w.character is not null;
end $function$;
revoke execute on function act_self_characters(uuid) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.acts_self()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
declare one record;
begin
  if not exists (select 1 from new_acts n where n.kind = any (self_kinds())) then return null; end if;
  for one in
    -- Each owner is asked for by its character's key, in a subquery of its own, so no plan kept from a statement of many Acts reads every character for a statement of one.
    select distinct o.owner from (
      select case when w.at is null then (select c.owner from characters c where c.id = w.character) else holder_at(w.character, w.at) end as owner
      from new_acts n cross join lateral act_self_characters(n.id) as w
      where n.kind = any (self_kinds()) offset 0) o
    where o.owner is not null
  loop
    perform poke_self(one.owner);
  end loop;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.ban_lifts_self()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare one record;
begin
  for one in select distinct o.owner from new_rows n join acts b on b.id = n.ban cross join lateral (values ((select c.owner from characters c where c.id = self_uuid(b.payload ->> 'character'))), (holder_at(self_uuid(b.payload ->> 'character'), b.created_at))) o(owner) where o.owner is not null loop perform poke_self(one.owner); end loop;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.warn_reliefs_self()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare one record;
begin
  for one in select distinct o.owner from new_rows n join acts i on i.id = n.infraction cross join lateral (values ((select c.owner from characters c where c.id = self_uuid(i.payload ->> 'character'))), (holder_at(self_uuid(i.payload ->> 'character'), i.created_at))) o(owner) where o.owner is not null loop perform poke_self(one.owner); end loop;
  return null;
end $function$;

-- The effects saved on the caller's posts, each the caller's while it held the post's mask when it was saved. The posts, and the plays on each, are found in a lateral of their own (offset 0), as my_cards_ended
-- finds them (0517), and so is each play's state, so that the plan starts at the caller's masks and reads no other play.
create view my_effects_saved as
  select k.id as play, k.target_act_id as post, e.saved_at
  from my_stretches() s
  cross join lateral (select p.id from acts p where p.character = s.character and post_kind(p.kind) offset 0) p
  cross join lateral (select k.id, k.character, k.target_act_id, k.created_at from acts k
                      where k.target_act_id = p.id and k.kind = 'card' and coalesce(k.payload ->> 'reach', 'post') = 'post' offset 0) k
  cross join lateral (select e.saved_at from effect_state e where e.play = k.id offset 0) e
  where (e.saved_at >= s.from_at and e.saved_at < s.until) is true
    and k.character is not null
    and not exists (select 1 from my_stretches() x where x.character = k.character and (k.created_at >= x.from_at and k.created_at < x.until) is true);
revoke all on my_effects_saved from anon, public, authenticated;
grant select on my_effects_saved to authenticated;

CREATE OR REPLACE FUNCTION public.log_page(in_before timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  -- 1. the sources
  v_sources jsonb; v_shares jsonb; v_scored jsonb; v_turns jsonb;
  v_named uuid[] := '{}'; v_mine uuid[] := '{}'; v_pe uuid[] := '{}'; v_turn_acts uuid[] := '{}'; v_saves uuid[] := '{}'; v_card_acts uuid[] := '{}';
  -- 2. the Acts
  v_acts jsonb := '[]'; v_ac_people uuid[] := '{}'; v_reach_people uuid[] := '{}'; v_th uuid[] := '{}'; v_reach_threads uuid[] := '{}'; v_reach_boards uuid[] := '{}';
  -- 3 to 8. what the rows show
  v_people jsonb := '[]'; v_threads jsonb := '[]'; v_boards jsonb := '[]'; v_states jsonb := '[]'; v_gives jsonb := '[]'; v_standings jsonb := '[]'; v_season jsonb;
begin
  -- 1. The sources.
    WITH mine AS (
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
             AND (c.kind <> ALL (ARRAY['escrowed'::text, 'unescrowed'::text, 'traded_out'::text, 'traded_in'::text]))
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
            FROM my_effects_saved p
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
             b.lifted_card,
             b.play,
             b.card,
             b.against,
             b.against_name,
             b.own_amount,
             b.against_amount
            FROM my_bans b
           WHERE (b.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY b.at DESC, b.ban
          LIMIT 200
         ), du AS MATERIALIZED (
          SELECT d.settlement,
             d.starts_at,
             d.ends_at,
             d.play,
             d.card,
             d."character",
             d.against,
             d.against_name,
             d.amount,
             d.against_amount,
             d.ban,
             d.ban_until,
             d.against_ban_until
            FROM my_duels d
           WHERE (d.ends_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY d.ends_at DESC, d.settlement, d."character", d.play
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
             r.refund,
             r.verdict_act,
             r.visit_opened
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
             a.refund,
             a.ruling_act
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
         ), tr AS MATERIALIZED (
          SELECT t.event,
             t.offer,
             t.at,
             t.gave,
             t.got,
             t.want,
             t.ends_at
            FROM my_trade_log_rows(log_page.in_before, 200) t
           ORDER BY t.at DESC, t.event, t.offer
         ), tn AS MATERIALIZED (
          SELECT t.act,
             t."character",
             t.at,
             t.was
            FROM turns_announced t
           WHERE (t."character" IN ( SELECT m.id
                    FROM mine m))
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
         )
  SELECT jsonb_build_object('ledger', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character", x.reason) AS jsonb_agg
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
            FROM bn x), '[]'::jsonb), 'duels', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character", x.play) AS jsonb_agg
            FROM du x), '[]'::jsonb), 'falls', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.infraction) AS jsonb_agg
            FROM fl x), '[]'::jsonb), 'groupMoves', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.move) AS jsonb_agg
            FROM gm x), '[]'::jsonb), 'reports', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.report) AS jsonb_agg
            FROM rp x), '[]'::jsonb), 'appeals', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.appeal) AS jsonb_agg
            FROM ap x), '[]'::jsonb), 'cosmetics', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.kind, x.id) AS jsonb_agg
            FROM cs x), '[]'::jsonb), 'crowd', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.settlement DESC, ((x.act)::text COLLATE "C")) AS jsonb_agg
            FROM cp x), '[]'::jsonb), 'ballots', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act) AS jsonb_agg
            FROM bl x), '[]'::jsonb), 'pollCloses', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act) AS jsonb_agg
            FROM pcl x), '[]'::jsonb), 'moved', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.move) AS jsonb_agg
            FROM mv x), '[]'::jsonb), 'trades', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.event, x.offer) AS jsonb_agg
            FROM tr x), '[]'::jsonb)),
         COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.settlement DESC, x."character", x.reason, x.card, x.act, x.quadrant) AS jsonb_agg
            FROM sh x), '[]'::jsonb),
         COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character") AS jsonb_agg
            FROM sa x), '[]'::jsonb),
         COALESCE(( SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.at, ((t.act)::text COLLATE "C")) AS jsonb_agg
            FROM tn t), '[]'::jsonb),
         array(SELECT n.id FROM named n),
         array(SELECT m.id FROM mine m),
         array(SELECT x."character" FROM dr x WHERE (NOT (x."character" IN ( SELECT m.id FROM mine m)))
               UNION SELECT x."character" FROM wd x WHERE (NOT (x."character" IN ( SELECT m.id FROM mine m)))
               -- The masks the caller once held and does not hold now: their rows above are the caller's still, and name them.
               UNION SELECT s."character" FROM my_stretches() s WHERE ((s.until < 'infinity'::timestamp with time zone) AND (NOT (s."character" IN ( SELECT m.id FROM mine m))))),
         array(SELECT t.act FROM tn t
                WHERE (EXISTS ( SELECT 1 FROM mine m WHERE ((m.id = t."character") AND (date_trunc('milliseconds'::text, m.class_since) = date_trunc('milliseconds'::text, t.at)))))),
         array(SELECT v.play FROM sv v),
         array(SELECT x.act FROM cd x WHERE (x.act IS NOT NULL))
    INTO v_sources, v_shares, v_scored, v_turns, v_named, v_mine, v_pe, v_turn_acts, v_saves, v_card_acts;

  -- 2. The Acts the rows name, and what they reach. walk follows an Act to the Acts it points at, two steps out; ac is those Acts through acts_public; reach is what a card on them reaches.
  if cardinality(v_named) > 0 then
    WITH RECURSIVE walk(id, depth) AS (
          SELECT n.id,
             0 AS "?column?"
            FROM unnest(v_named) n(id)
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
         )
    SELECT COALESCE(( SELECT jsonb_agg(to_jsonb(a.*) ORDER BY a.created_at, ((a.id)::text COLLATE "C")) AS jsonb_agg
            FROM ac a), '[]'::jsonb),
           array(SELECT a."character" FROM ac a WHERE ((a."character" IS NOT NULL) AND (NOT (a."character" = ANY (v_mine))))),
           array(SELECT r.target FROM reach r WHERE ((r.kind = 'character'::text) AND (r.target IS NOT NULL) AND (NOT (r.target = ANY (v_mine))))),
           array(SELECT a.thread FROM ac a WHERE ((a.id = ANY (v_turn_acts)) AND (a.thread IS NOT NULL))),
           array(SELECT r.target FROM reach r WHERE ((r.kind = 'thread'::text) AND (r.target IS NOT NULL))),
           array(SELECT r.target FROM reach r WHERE ((r.kind = 'board'::text) AND (r.target IS NOT NULL)))
      INTO v_acts, v_ac_people, v_reach_people, v_th, v_reach_threads, v_reach_boards;
    v_pe := v_pe || v_ac_people || v_reach_people;
    v_th := v_th || v_reach_threads;
  end if;

  -- 3. The people the rows show.
  if cardinality(v_pe) > 0 then
    SELECT jsonb_agg(f.face ORDER BY f.name, f.id) AS jsonb_agg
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
                           WHERE (c.id = ANY (v_pe))) cp) f
      INTO v_people;
    v_people := COALESCE(v_people, '[]'::jsonb);
  end if;

  -- 4. The threads a Turn's Act or a card's reach names.
  if cardinality(v_th) > 0 then
    SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.created_at, ((t.id)::text COLLATE "C")) AS jsonb_agg
            FROM thread_open t
           WHERE (t.id = ANY (v_th))
      INTO v_threads;
    v_threads := COALESCE(v_threads, '[]'::jsonb);
  end if;

  -- 5. The boards a card's reach names.
  if cardinality(v_reach_boards) > 0 then
    SELECT jsonb_agg(to_jsonb(b.*) ORDER BY ((b.id)::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT n.id,
                     n.slug,
                     n.name,
                     n.description,
                     n.is_system,
                     n.move_act
                    FROM boards_now n
                   WHERE (n.id = ANY (v_reach_boards))) b
      INTO v_boards;
    v_boards := COALESCE(v_boards, '[]'::jsonb);
  end if;

  -- 6. The states of the plays the caller saved.
  if cardinality(v_saves) > 0 then
    SELECT jsonb_agg(to_jsonb(e.*) ORDER BY ((e.play)::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT s.play,
                     s.state,
                     s.saved_at
                    FROM effect_state s
                   WHERE (s.play = ANY (v_saves))) e
      INTO v_states;
    v_states := COALESCE(v_states, '[]'::jsonb);
  end if;

  -- 7. What the caller's own boxes on this page hold: how each was wrapped and the card or gear inside (gift_box, 0457, 0463). The boxes are the ones the page's own card rows name by Act (at most 200),
  -- found by gift_box's primary key; and only the caller's, by account = auth.uid() as well as by gift_box's own policy, so another player's box is in no one's page. Run as the caller (this function is security invoker).
  if cardinality(v_card_acts) > 0 then
    SELECT COALESCE(jsonb_agg(to_jsonb(x.*) ORDER BY ((x.box)::text COLLATE "C")), '[]'::jsonb)
      INTO v_gives
      FROM ( SELECT g.box, g.how, g.card, g.gear
               FROM gift_box g
              WHERE ((g.account = auth.uid()) AND (g.box = ANY (v_card_acts)))) x;
  end if;

  -- 8. The caller's standings, for the caller's own characters, and the season.
  if cardinality(v_mine) > 0 then
    SELECT jsonb_agg(to_jsonb(s.*) ORDER BY ((s."character")::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT c."character",
                     c.standing
                    FROM current_standings c
                   WHERE (c."character" = ANY (v_mine))) s
      INTO v_standings;
    v_standings := COALESCE(v_standings, '[]'::jsonb);
  end if;
  SELECT to_jsonb(s.*) INTO v_season FROM current_season s LIMIT 1;

  -- 9. The assembly.
  return jsonb_build_object('sources', v_sources, 'shares', v_shares, 'scoredAs', v_scored, 'acts', v_acts, 'states', v_states, 'people', v_people, 'threads', v_threads,
    'boards', v_boards, 'standings', v_standings, 'gives', v_gives, 'turns', v_turns, 'season', v_season);
end
$function$;
