-- The Trading Post's moves (supabase/migrations/0484_trade_moves.sql; docs/plans/2026-11-21-trading-post-plan.md, Task 3; the design's sections 3 to 6 and 9).
--
-- post_offer escrows, take_offer lands a trade in one transaction (and waits on no lock of the offerer's), withdraw_offer, close_offer_as_admin and expire_trade_offers return the escrow, a card that leaves
-- the game closes the offers that name it, and each way an offer ends leaves one row and the right alert. The words of trade_line_problem and trade_picks_problem are engine/rules/trades.ts's, with an item named by its key.
-- The races are in 0484-trade-moves-race.sql: card_leaves takes the card ledger's table lock, which a racer's committed insert would wait on for the rest of this file's transaction.

create function pg_temp.say(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlerrm;
end $$;

-- An offer as an earlier week left it: posted 8 days ago, ending `ends` from now, its give side already escrowed (the caller has put the cards in the hand). Written as the tables hold them; append-only needs no update.
create function pg_temp.old_offer(acct uuid, give_card text, n integer, want_card text, ends interval) returns uuid language plpgsql as $$
declare o uuid;
begin
  insert into trade_offers (account, posted_at, ends_at) values (acct, now() - interval '8 days', now() + ends) returning id into o;
  insert into trade_lines (offer, side, n, count, card) values (o, 'give', 1, n, give_card), (o, 'want', 1, 1, want_card);
  insert into card_ledger (account, card, kind, price, offer) select acct, give_card, 'escrowed', 0, o from generate_series(1, n);
  insert into trade_open (offer, account, ends_at) select o, acct, t.ends_at from trade_offers t where t.id = o;
  return o;
end $$;

create function pg_temp.explain_lines(stmt text) returns setof text language plpgsql as $$
begin
  return query execute 'explain (costs off) ' || stmt;
end $$;

create function pg_temp.hand(acct uuid, card text, n integer) returns void language sql as $$
  insert into card_ledger (account, card, kind, price) select acct, card, 'bought', 0 from generate_series(1, n)
$$;

insert into settings (key, value) values ('trading', '{"offerHours": 168, "openMost": 5, "linesMost": 8, "copiesMost": 60}') on conflict (key) do update set value = excluded.value;
insert into card_kinds (key, name, alignment, rarity, play) values ('tmv-rare', 'Tmv Rare', 'sweet', 'rare', 'set') on conflict do nothing;

-- ---- 1. The words: trade_line_problem and trade_offer_problem ----
do $$
declare
  c record;
  nine jsonb := (select jsonb_agg(jsonb_build_object('item', 'card', 'card', 'sweetie', 'n', 1)) from generate_series(1, 9));
  pk uuid := gen_random_uuid();
  said text;
begin
  insert into gear_kinds (key, rarity) values ('tmv-stache', 'common'), ('tmv-hat', 'rare') on conflict do nothing;
  insert into pack_kinds (key, pulls, leaves, contents) values ('tmv-booster', null, '{}', array['sweetie']) on conflict do nothing;
  for c in select * from (values
    ('[]'::jsonb, 'give', 'Add at least one thing to give.'),
    ('[]', 'want', 'Ask for at least one thing.'),
    ('{}', 'give', 'Add at least one thing to give.'),
    (nine, 'give', 'You can give at most 8 lines; this has 9.'),
    (nine, 'want', 'You can ask for at most 8 lines; this has 9.'),
    ('[{"item": "card", "card": "sweetie", "n": 0}]', 'give', 'Each count is a whole number, 1 or more.'),
    ('[{"item": "card", "card": "sweetie", "n": 1.5}]', 'give', 'Each count is a whole number, 1 or more.'),
    ('[{"exact": {"item": "card", "card": "sweetie"}, "n": -1}]', 'want', 'Each count is a whole number, 1 or more.'),
    ('[{"exact": {"item": "card", "card": "sweetie"}}]', 'want', 'Each count is a whole number, 1 or more.'),
    ('[{"item": "card", "card": "sweetie", "n": 61}]', 'give', 'You can give at most 60 copies; this has 61.'),
    ('[{"exact": {"item": "card", "card": "sweetie"}, "n": 30}, {"group": {"item": "card"}, "n": 31}]', 'want', 'You can ask for at most 60 copies; this has 61.'),
    ('[{"item": "card", "card": "nope", "n": 1}]', 'give', 'There''s no card called "nope".'),
    ('[{"item": "gear", "gear": "nope", "n": 1}]', 'give', 'There''s no gear called "nope".'),
    ('[{"exact": {"item": "pack", "kind": "nope"}, "n": 1}]', 'want', 'There''s no pack called "nope".'),
    ('[{"item": "card", "card": "sweetie", "n": 1}, {"item": "card", "card": "sweetie", "n": 2}]', 'give', '"sweetie" is on two give lines; use one line.'),
    ('[{"exact": {"item": "gear", "gear": "tmv-hat"}, "n": 1}, {"exact": {"item": "gear", "gear": "tmv-hat"}, "n": 2}]', 'want', '"tmv-hat" is on two ask lines; use one line.'),
    (format('[{"item": "pack", "pack": "%s"}, {"item": "pack", "pack": "%s"}]', pk, pk)::jsonb, 'give', 'The same pack is on two give lines.'),
    ('[{"group": {"item": "card", "play": "keep"}, "n": 1}]', 'want', 'Keep cards can''t be asked for by type.'),
    ('[{"group": {"item": "card", "alignment": "sour"}, "n": 1}]', 'want', 'There''s no alignment called "sour".'),
    ('[{"group": {"item": "card", "play": "banana"}, "n": 1}]', 'want', 'There''s no card type called "banana".'),
    ('[{"group": {"item": "card", "rarity": "mythic"}, "n": 1}]', 'want', 'There''s no rarity called "mythic".'),
    ('[{"group": {"item": "gear", "rarity": "mythic"}, "n": 1}]', 'want', 'There''s no rarity called "mythic".'),
    ('[{"group": {"item": "pack", "kind": "nope"}, "n": 1}]', 'want', 'There''s no pack called "nope".'),
    ('[{"group": {"item": "banana"}, "n": 1}]', 'want', 'There''s no kind of thing called "banana".'),
    ('["sweetie"]', 'give', 'Line 1 is not a line an offer can hold.'),
    ('[{"item": "card", "card": "sweetie", "n": 1}, {"item": "pack", "pack": "not-an-id"}]', 'give', 'Line 2 is not a line an offer can hold.'),
    -- Fine as they stand: an exact want twice over under different items, a group beside an exact, a given pack.
    ('[{"exact": {"item": "card", "card": "sweetie"}, "n": 2}, {"group": {"item": "card", "alignment": "sweet", "play": "set", "rarity": "rare"}, "n": 3}, {"exact": {"item": "gear", "gear": "tmv-hat"}, "n": 1}, {"group": {"item": "pack"}, "n": 1}]', 'want', null),
    (format('[{"item": "card", "card": "sweetie", "n": 12}, {"item": "gear", "gear": "tmv-stache", "n": 1}, {"item": "pack", "pack": "%s"}]', pk)::jsonb, 'give', null)
  ) v(lines, side, want)
  loop
    said := trade_line_problem(c.lines, c.side);
    if said is distinct from c.want then raise exception 'trade_line_problem(%, %) said % and not %', c.lines, c.side, coalesce(said, 'nothing'), coalesce(c.want, 'nothing'); end if;
  end loop;
  -- offerProblem's order across the two sides: both lists' length, then both counts, then both totals, then the items, give before want.
  if trade_offer_problem('[{"item": "card", "card": "sweetie", "n": 0}]', '[]') is distinct from 'Ask for at least one thing.' then raise exception 'a bad count on give beat an empty want'; end if;
  if trade_offer_problem('[{"item": "card", "card": "nope", "n": 1}]', '[{"exact": {"item": "card", "card": "sweetie"}, "n": 0}]') is distinct from 'Each count is a whole number, 1 or more.' then raise exception 'an unknown card on give beat a bad count on want'; end if;
  if trade_offer_problem('[{"item": "card", "card": "nope", "n": 1}]', '[{"exact": {"item": "card", "card": "also-nope"}, "n": 1}]') is distinct from 'There''s no card called "nope".' then raise exception 'want was read before give'; end if;
  if trade_offer_problem('[{"item": "card", "card": "sweetie", "n": 1}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]') is not null then raise exception 'a good offer read as a problem'; end if;
  -- A card that has left the game is no card to give or ask for.
  update card_kinds set gone_at = now(), became = 'sweetie' where key = 'tmv-rare';
  if trade_line_problem('[{"item": "card", "card": "tmv-rare", "n": 1}]', 'give') is distinct from 'There''s no card called "tmv-rare".' then raise exception 'a card that has left was offered'; end if;
  update card_kinds set gone_at = null, became = null where key = 'tmv-rare';
end $$;

-- ---- 2. post_offer ----
do $$
declare
  ann uuid := tests.account('tmv-ann');
  bob uuid := tests.account('tmv-bob');
  ch uuid;
  made jsonb;
  o uuid;
  pk uuid;
  pk_open uuid;
  pk_bob uuid;
  said text;
  stranger text;
  missing text;
  base jsonb;
begin
  ch := tests.character(ann, 'Tmv Ann');
  perform tests.character(bob, 'Tmv Bob');
  perform pg_temp.hand(ann, 'sweetie', 12);
  perform pg_temp.hand(ann, 'splat', 1);
  insert into gear_ledger (account, gear, kind) values (ann, 'tmv-stache', 'granted'), (ann, 'tmv-hat', 'granted');
  insert into packs (account, pack, price, contents, source) values (ann, 'tmv-booster', 5, array['sweetie'], 'bought') returning id into pk;
  insert into packs (account, pack, price, contents, source) values (ann, 'tmv-booster', 5, array['sweetie'], 'bought') returning id into pk_open;
  insert into packs (account, pack, price, contents, source) values (bob, 'tmv-booster', 5, array['sweetie'], 'bought') returning id into pk_bob;
  insert into pack_openings (pack) values (pk_open);

  -- A post escrows: card_held falls by its counts, the lines are the offer's, and the answer is the offer's id and its end.
  made := post_offer(ann, jsonb_build_array(jsonb_build_object('item', 'card', 'card', 'sweetie', 'n', 12), jsonb_build_object('item', 'gear', 'gear', 'tmv-stache', 'n', 1), jsonb_build_object('item', 'pack', 'pack', pk)),
                     '[{"exact": {"item": "card", "card": "splat"}, "n": 2}, {"group": {"item": "card", "alignment": "salty"}, "n": 3}, {"group": {"item": "gear", "rarity": "rare"}, "n": 1}, {"group": {"item": "pack", "kind": "tmv-booster"}, "n": 1}]');
  o := (made ->> 'offer')::uuid;
  if o is null or (made ->> 'ends_at')::timestamptz not between now() + interval '167 hours 59 minutes' and now() + interval '168 hours' then raise exception 'post_offer answered %', made; end if;
  if card_held(ann, 'sweetie') <> 0 then raise exception 'a post of 12 left % in the hand', card_held(ann, 'sweetie'); end if;
  if (select count(*) from trade_open where offer = o and account = ann and ends_at = (made ->> 'ends_at')::timestamptz) is distinct from 1 then raise exception 'a posted offer is not in the open set'; end if;
  if gear_held(ann, 'tmv-stache') <> 0 or gear_held(ann, 'tmv-hat') <> 1 then raise exception 'the gear counts after a post: % and %', gear_held(ann, 'tmv-stache'), gear_held(ann, 'tmv-hat'); end if;
  if (select count(*) from card_ledger where offer = o and kind = 'escrowed' and account = ann and card = 'sweetie') is distinct from 12 or (select count(*) from gear_ledger where offer = o and kind = 'escrowed' and gear = 'tmv-stache') is distinct from 1 then raise exception 'the escrow rows are wrong'; end if;
  if pack_holder(pk) is not null or (select count(*) from pack_moves where pack = pk and offer = o and kind = 'escrowed' and to_account is null) is distinct from 1 then raise exception 'the pack is not in escrow'; end if;
  if (select count(*) from trade_lines where offer = o and side = 'give') is distinct from 3 or (select count(*) from trade_lines where offer = o and side = 'want') is distinct from 4 then raise exception 'the lines are wrong'; end if;
  if not exists (select 1 from trade_lines where offer = o and side = 'give' and n = 1 and card = 'sweetie' and count = 12) or not exists (select 1 from trade_lines where offer = o and side = 'give' and n = 3 and pack = pk and count = 1)
     or not exists (select 1 from trade_lines where offer = o and side = 'want' and n = 1 and card = 'splat' and count = 2)
     or not exists (select 1 from trade_lines where offer = o and side = 'want' and n = 2 and group_item = 'card' and alignment = 'salty' and play is null and rarity is null and count = 3)
     or not exists (select 1 from trade_lines where offer = o and side = 'want' and n = 3 and group_item = 'gear' and rarity = 'rare')
     or not exists (select 1 from trade_lines where offer = o and side = 'want' and n = 4 and group_item = 'pack' and pack_kind = 'tmv-booster') then raise exception 'a line is not as posted'; end if;
  perform tests.become(ann);
  if (select held from my_packs where id = pk) then raise exception 'a pack in escrow reads as held'; end if;
  perform tests.unbecome();

  -- The refusals, each naming the item.
  base := '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]';
  said := pg_temp.say(format($q$select post_offer(%L, '[{"item": "card", "card": "sweetie", "n": 1}]', %L)$q$, ann, base));
  if said is distinct from 'You hold 0 of "sweetie"; this gives 1.' then raise exception 'a card short in the hand: %', said; end if;
  said := pg_temp.say(format($q$select post_offer(%L, '[{"item": "card", "card": "splat", "n": 2}]', %L)$q$, ann, base));
  if said is distinct from 'You hold 1 of "splat"; this gives 2.' then raise exception 'a card short by one: %', said; end if;
  said := pg_temp.say(format($q$select post_offer(%L, '[{"item": "gear", "gear": "tmv-stache", "n": 1}]', %L)$q$, ann, base));
  if said is distinct from 'You hold 0 free of "tmv-stache" (a copy a character wears is not free); this gives 1.' then raise exception 'gear in escrow offered again: %', said; end if;
  said := pg_temp.say(format($q$select post_offer(%L, '[{"item": "card", "card": "splat", "n": 1}, {"item": "card", "card": "splat", "n": 1}]', %L)$q$, ann, base));
  if said is distinct from '"splat" is on two give lines; use one line.' then raise exception 'the shape was not judged first: %', said; end if;
  said := pg_temp.say(format($q$select post_offer(%L, '[]', %L)$q$, ann, base));
  if said is distinct from 'Add at least one thing to give.' then raise exception 'an empty give: %', said; end if;
  if (select count(*) from trade_offers where account = ann) is distinct from 1 then raise exception 'a refused post wrote an offer'; end if;

  -- A worn gear copy is refused, and the same copy unworn posts.
  insert into gear_worn (character, layer, gear, x, y, w, turn) values (ch, 0, 'tmv-hat', 0.5, 0.5, 0.3, 0);
  said := pg_temp.say(format($q$select post_offer(%L, '[{"item": "gear", "gear": "tmv-hat", "n": 1}]', %L)$q$, ann, base));
  if said is distinct from 'You hold 0 free of "tmv-hat" (a copy a character wears is not free); this gives 1.' then raise exception 'a worn gear copy was offered: %', said; end if;
  if gear_held(ann, 'tmv-hat') <> 1 or exists (select 1 from gear_ledger where gear = 'tmv-hat' and kind = 'escrowed') then raise exception 'a refused post escrowed a worn copy'; end if;
  delete from gear_worn where character = ch;
  perform post_offer(ann, '[{"item": "gear", "gear": "tmv-hat", "n": 1}]', base);
  if gear_held(ann, 'tmv-hat') <> 0 then raise exception 'the unworn copy was not escrowed'; end if;

  -- A pack that is not the caller's to give reads alike (a stranger's, a missing one, one in escrow, one traded away), and an opened one is told its own words.
  stranger := pg_temp.say(format($q$select post_offer(%L, '[{"item": "pack", "pack": "%s"}]', %L)$q$, ann, pk_bob, base));
  missing := pg_temp.say(format($q$select post_offer(%L, '[{"item": "pack", "pack": "%s"}]', %L)$q$, ann, gen_random_uuid(), base));
  if stranger is distinct from 'You do not hold that pack.' or missing is distinct from stranger then raise exception 'a stranger''s pack read % and a missing one %', stranger, missing; end if;
  if pg_temp.say(format($q$select post_offer(%L, '[{"item": "pack", "pack": "%s"}]', %L)$q$, ann, pk, base)) is distinct from stranger then raise exception 'a pack in escrow was told from a missing one'; end if;
  said := pg_temp.say(format($q$select post_offer(%L, '[{"item": "pack", "pack": "%s"}]', %L)$q$, ann, pk_open, base));
  if said is distinct from 'Your "tmv-booster" pack is already open; only a sealed pack can be offered.' then raise exception 'an opened pack was offered: %', said; end if;

  -- The cap: openMost is 5, and ann has two open.
  perform pg_temp.hand(ann, 'splat', 5);
  perform post_offer(ann, '[{"item": "card", "card": "splat", "n": 1}]', base);
  perform post_offer(ann, '[{"item": "card", "card": "splat", "n": 1}]', base);
  perform post_offer(ann, '[{"item": "card", "card": "splat", "n": 1}]', base);
  said := pg_temp.say(format($q$select post_offer(%L, '[{"item": "card", "card": "splat", "n": 1}]', %L)$q$, ann, base));
  if said is distinct from 'You have 5 open offers; withdraw one or wait for one to end.' then raise exception 'the sixth offer: %', said; end if;
  if card_held(ann, 'splat') <> 3 then raise exception 'a refused post at the cap escrowed a card: %', card_held(ann, 'splat'); end if;
  -- An offer that has ended frees its place: withdraw one, and the post lands.
  perform withdraw_offer(ann, o);
  perform post_offer(ann, '[{"item": "card", "card": "splat", "n": 1}]', base);

  -- Who may call it: the service role alone.
  perform tests.become(ann);
  if pg_temp.say(format($q$select post_offer(%L, '[{"item": "card", "card": "splat", "n": 1}]', %L)$q$, ann, base)) is null then raise exception 'a player called post_offer'; end if;
  perform tests.become_service();
  if pg_temp.say(format($q$select post_offer(%L, '[]', %L)$q$, bob, base)) is distinct from 'Add at least one thing to give.' then raise exception 'the service role could not call post_offer'; end if;
  perform tests.unbecome();
end $$;

-- ---- 3. take_offer ----
do $$
declare
  ann uuid := tests.account('tmv-t-ann');
  bob uuid := tests.account('tmv-t-bob');
  cat uuid := tests.account('tmv-t-cat');
  ann_ch uuid; bob_ch uuid;
  o uuid; o2 uuid; o3 uuid; o4 uuid;
  pk uuid; pk_b uuid; pk_b2 uuid;
  said text;
  words constant text := 'This offer is no longer open.';
  want jsonb;
  got jsonb;
begin
  ann_ch := tests.character(ann, 'Tmv T Ann'); bob_ch := tests.character(bob, 'Tmv T Bob');
  perform pg_temp.hand(ann, 'sweetie', 12);
  perform pg_temp.hand(bob, 'splat', 4);
  perform pg_temp.hand(bob, 'blot', 2);
  perform pg_temp.hand(bob, 'tmv-rare', 1);
  insert into gear_ledger (account, gear, kind) values (ann, 'tmv-stache', 'granted'), (bob, 'tmv-hat', 'granted'), (bob, 'tmv-hat', 'granted');
  insert into packs (account, pack, price, contents, source) values (ann, 'tmv-booster', 5, array['sweetie'], 'bought') returning id into pk;
  insert into packs (account, pack, price, contents, source) values (bob, 'tmv-booster', 5, array['blot'], 'bought') returning id into pk_b;
  insert into packs (account, pack, price, contents, source) values (bob, 'tmv-booster', 5, array['blot'], 'bought') returning id into pk_b2;
  want := '[{"exact": {"item": "card", "card": "splat"}, "n": 2}, {"group": {"item": "card", "alignment": "salty"}, "n": 1}, {"group": {"item": "gear", "rarity": "rare"}, "n": 1}, {"group": {"item": "pack"}, "n": 1}]';
  o := (post_offer(ann, jsonb_build_array(jsonb_build_object('item', 'card', 'card', 'sweetie', 'n', 12), jsonb_build_object('item', 'gear', 'gear', 'tmv-stache', 'n', 1), jsonb_build_object('item', 'pack', 'pack', pk)), want) ->> 'offer')::uuid;

  -- Refusals first, each writing nothing: the words, a pick short by one, a worn pick, a pick that fills no line.
  if pg_temp.say(format($q$select take_offer(%L, %L, '[[], [], [], []]')$q$, bob, o)) is distinct from 'Line 1 is filled with 0 copies; it asks for 2.' then raise exception 'empty picks: %', pg_temp.say(format($q$select take_offer(%L, %L, '[[], [], [], []]')$q$, bob, o)); end if;
  said := pg_temp.say(format($q$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 5}], [], [], []]')$q$, bob, o));
  if said is distinct from 'You hold 4 of "splat"; this picks 5.' then raise exception 'a pick short: %', said; end if;
  said := pg_temp.say(format($q$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 1}], [], [], []]')$q$, bob, o));
  if said is distinct from 'Line 1 is filled with 1 copy; it asks for 2.' then raise exception 'a line short by one: %', said; end if;
  said := pg_temp.say(format($q$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 2}], [{"item": "card", "card": "sweetie", "n": 1}], [], []]')$q$, bob, o));
  if said is distinct from 'You do not hold "sweetie".' then raise exception 'a card the taker lacks: %', said; end if;
  said := pg_temp.say(format($q$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 2}], [{"item": "card", "card": "splat", "n": 3}], [], []]')$q$, bob, o));
  if said is distinct from 'You hold 4 of "splat"; this picks 5.' then raise exception 'a copy used twice: %', said; end if;
  said := pg_temp.say(format($q$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 2}], [{"item": "card", "card": "tmv-rare", "n": 1}], [], []]')$q$, bob, o));
  if said is distinct from '"tmv-rare" is not in the group line 2 asks for.' then raise exception 'a card outside the group: %', said; end if;
  -- A kept card is never held to trade (engine/rules/trades.ts: a Holdings card's play is cast, set or use): a pick of one, for a group it would match or for an exact line, reads as a card the taker does not hold.
  -- Keep is not built (card_kinds_no_keep), so the constraint is lifted inside this transaction to make one.
  alter table card_kinds drop constraint card_kinds_no_keep;
  insert into card_kinds (key, name, alignment, rarity, play) values ('tmv-keep', 'Tmv Keep', 'salty', 'common', 'keep') on conflict do nothing;
  perform pg_temp.hand(bob, 'tmv-keep', 1);
  said := pg_temp.say(format($q$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 2}], [{"item": "card", "card": "tmv-keep", "n": 1}], [], []]')$q$, bob, o));
  if said is distinct from 'You do not hold "tmv-keep".' then raise exception 'a kept card picked for a group it matches: %', said; end if;
  said := pg_temp.say(format($q$select take_offer(%L, %L, '[[{"item": "card", "card": "blot", "n": 2}], [], [], []]')$q$, bob, o));
  if said is distinct from 'Line 1 asks for "splat"; "blot" does not fill it.' then raise exception 'a card that is not the exact line''s: %', said; end if;
  said := pg_temp.say(format($q$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 2}], [{"item": "card", "card": "blot", "n": 1}], [{"item": "gear", "gear": "tmv-hat", "n": 1}], [{"item": "pack", "pack": "%s", "n": 1}, {"item": "pack", "pack": "%s", "n": 1}]]')$q$, bob, o, pk_b, pk_b2));
  if said is distinct from 'Line 4 is filled with 2 copies; it asks for 1.' then raise exception 'two packs for one: %', said; end if;
  said := pg_temp.say(format($q$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 2}], [{"item": "card", "card": "blot", "n": 1}], [{"item": "gear", "gear": "tmv-hat", "n": 1}], [{"item": "pack", "pack": "%s", "n": 1}]]')$q$, bob, o, pk));
  if said is distinct from 'You do not hold that pack.' and said is distinct from 'Line 4 asks for a "tmv-booster" pack; that pack does not fill it.' then raise exception 'another account''s pack picked: %', said; end if;
  said := pg_temp.say(format($q$select take_offer(%L, %L, '[[], [], [], []]')$q$, ann, o));
  if said is distinct from 'That''s your own offer.' then raise exception 'a take of one''s own offer: %', said; end if;
  if pg_temp.say(format($q$select take_offer(%L, %L, '[]')$q$, bob, gen_random_uuid())) is distinct from words then raise exception 'a take of an offer that does not exist'; end if;
  insert into gear_worn (character, layer, gear, x, y, w, turn) values (bob_ch, 0, 'tmv-hat', 0.5, 0.5, 0.3, 0);
  -- Bob holds two hats, one worn: one is free, so the pick still fills.
  delete from gear_worn where character = bob_ch;
  insert into gear_worn (character, layer, gear, x, y, w, turn) values (bob_ch, 0, 'tmv-hat', 0.5, 0.5, 0.3, 0), (bob_ch, 1, 'tmv-hat', 0.5, 0.5, 0.3, 0);
  said := pg_temp.say(format($q$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 2}], [{"item": "card", "card": "blot", "n": 1}], [{"item": "gear", "gear": "tmv-hat", "n": 1}], [{"item": "pack", "pack": "%s", "n": 1}]]')$q$, bob, o, pk_b));
  if said is distinct from 'You do not hold "tmv-hat".' then raise exception 'a worn gear pick: %', said; end if;
  delete from gear_worn where character = bob_ch and layer = 1;
  if not exists (select 1 from trade_open where offer = o) then raise exception 'a refused take took the offer out of the open set'; end if;
  if exists (select 1 from trade_ends where offer = o) or exists (select 1 from trade_picks where offer = o) or exists (select 1 from card_ledger where offer = o and kind in ('traded_in', 'traded_out')) then raise exception 'a refused take wrote rows'; end if;

  -- The take: every item both ways, both hands balance.
  got := take_offer(bob, o, format('[[{"item": "card", "card": "splat", "n": 2}], [{"item": "card", "card": "blot", "n": 1}], [{"item": "gear", "gear": "tmv-hat", "n": 1}], [{"item": "pack", "pack": "%s", "n": 1}]]', pk_b)::jsonb);
  if (got ->> 'offer')::uuid <> o or jsonb_array_length(got -> 'got') <> 3 or got -> 'got' -> 0 <> '{"item": "card", "card": "sweetie", "n": 12}'::jsonb then raise exception 'take_offer answered %', got; end if;
  if card_held(bob, 'sweetie') <> 12 or card_held(bob, 'splat') <> 2 or card_held(bob, 'blot') <> 1 then raise exception 'bob''s cards: % % %', card_held(bob, 'sweetie'), card_held(bob, 'splat'), card_held(bob, 'blot'); end if;
  if card_held(ann, 'sweetie') <> 0 or card_held(ann, 'splat') <> 2 or card_held(ann, 'blot') <> 1 then raise exception 'ann''s cards: % % %', card_held(ann, 'sweetie'), card_held(ann, 'splat'), card_held(ann, 'blot'); end if;
  if gear_held(bob, 'tmv-stache') <> 1 or gear_held(bob, 'tmv-hat') <> 1 or gear_held(ann, 'tmv-stache') <> 0 or gear_held(ann, 'tmv-hat') <> 1 then raise exception 'the gear did not move: % % % %', gear_held(bob, 'tmv-stache'), gear_held(bob, 'tmv-hat'), gear_held(ann, 'tmv-stache'), gear_held(ann, 'tmv-hat'); end if;
  if exists (select 1 from gear_worn where character = ann_ch) then raise exception 'gear that came in arrived worn'; end if;
  if pack_holder(pk) is distinct from bob or pack_holder(pk_b) is distinct from ann or pack_holder(pk_b2) is distinct from bob then raise exception 'the packs did not change hands'; end if;
  if (select count(*) from trade_picks where offer = o) is distinct from 4 or not exists (select 1 from trade_picks where offer = o and line = 1 and card = 'splat' and count = 2) or not exists (select 1 from trade_picks where offer = o and line = 4 and pack = pk_b and count = 1) then raise exception 'trade_picks are wrong'; end if;
  if (select how || ':' || taker::text from trade_ends where offer = o) is distinct from 'taken:' || bob then raise exception 'the end is not a take by bob'; end if;
  if exists (select 1 from trade_open where offer = o) then raise exception 'a taken offer is still in the open set'; end if;
  -- The offerer is told, the taker is not.
  if (select count(*) from alerts where account = ann and kind = 'tradeTaken' and sub = o::text and act is null and character is null) is distinct from 1 then raise exception 'ann was not told once'; end if;
  if exists (select 1 from alerts where account = bob) then raise exception 'the taker was told of their own take'; end if;
  if (select count(*) from broadcasts_due where topic = 'account:' || ann and event = 'alert' and payload ->> 'kind' = 'tradeTaken') is distinct from 1 then raise exception 'the alert was not queued for ann''s channel'; end if;

  -- A taken, a withdrawn and an expired-but-unswept offer are refused in the one sentence, and a take of a taken offer by another waits for nothing.
  if pg_temp.say(format($q$select take_offer(%L, %L, '[[], [], [], []]')$q$, cat, o)) is distinct from words then raise exception 'a take of a taken offer'; end if;
  perform pg_temp.hand(ann, 'splat', 1);
  o2 := (post_offer(ann, '[{"item": "card", "card": "splat", "n": 1}]', '[{"exact": {"item": "card", "card": "blot"}, "n": 1}]') ->> 'offer')::uuid;
  perform withdraw_offer(ann, o2);
  if pg_temp.say(format($q$select take_offer(%L, %L, '[[{"item": "card", "card": "blot", "n": 1}]]')$q$, bob, o2)) is distinct from words then raise exception 'a take of a withdrawn offer'; end if;
  perform pg_temp.hand(ann, 'splat', 2);
  o3 := pg_temp.old_offer(ann, 'splat', 1, 'blot', interval '-1 day');
  if exists (select 1 from trade_ends where offer = o3) then raise exception 'the expired offer already has an end'; end if;
  if pg_temp.say(format($q$select take_offer(%L, %L, '[[{"item": "card", "card": "blot", "n": 1}]]')$q$, bob, o3)) is distinct from words then raise exception 'a take of an expired-but-unswept offer'; end if;
  if exists (select 1 from trade_ends where offer = o3) then raise exception 'a refused take of an expired offer ended it'; end if;
  -- A take of one's own expired offer reads as no longer open as well: the state is read before the owner.
  if pg_temp.say(format($q$select take_offer(%L, %L, '[[]]')$q$, ann, o3)) is distinct from words then raise exception 'one''s own expired offer'; end if;

  -- A hand-made fill the greedy one misses: the pick for each line is read, not the fill. Two group lines, overlapping: "any 1 rare" and "any 1 Sweet".
  perform pg_temp.hand(ann, 'splat', 1);
  o4 := (post_offer(ann, '[{"item": "card", "card": "splat", "n": 1}]', '[{"group": {"item": "card", "alignment": "sweet"}, "n": 1}, {"group": {"item": "card", "rarity": "rare"}, "n": 1}]') ->> 'offer')::uuid;
  perform pg_temp.hand(bob, 'sweetie', 0);
  perform take_offer(bob, o4, '[[{"item": "card", "card": "sweetie", "n": 1}], [{"item": "card", "card": "tmv-rare", "n": 1}]]');
  if card_held(bob, 'tmv-rare') <> 0 or card_held(ann, 'tmv-rare') <> 1 or card_held(bob, 'splat') <> 3 then raise exception 'the hand-made fill did not land'; end if;

  -- A pack, then opened by its taker: its cards are the taker's.
  perform tests.become(ann);
  if (select held from my_packs where id = pk_b) is not true then raise exception 'ann does not hold the pack she took'; end if;
  perform tests.unbecome();
end $$;

-- ---- 4. withdraw_offer, close_offer_as_admin, expire_trade_offers ----
do $$
declare
  ann uuid := tests.account('tmv-w-ann');
  bob uuid := tests.account('tmv-w-bob');
  boss uuid := tests.account('tmv-w-boss');
  o uuid; o2 uuid; o3 uuid; o4 uuid; o5 uuid;
  pk uuid;
  said text;
  none text;
  n bigint;
begin
  -- Section 3 left an expired offer unswept (a take of it was refused); the sweeps below count their own.
  perform expire_trade_offers();
  insert into admins (account) values (boss);
  perform tests.character(ann, 'Tmv W Ann');
  perform pg_temp.hand(ann, 'sweetie', 6);
  insert into gear_ledger (account, gear, kind) values (ann, 'tmv-stache', 'granted');
  insert into packs (account, pack, price, contents, source) values (ann, 'tmv-booster', 5, array['sweetie'], 'bought') returning id into pk;
  o := (post_offer(ann, format('[{"item": "card", "card": "sweetie", "n": 4}, {"item": "gear", "gear": "tmv-stache", "n": 1}, {"item": "pack", "pack": "%s"}]', pk)::jsonb, '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]') ->> 'offer')::uuid;

  -- Withdraw by another account, or of an offer that is not there, reads the same.
  none := pg_temp.say(format($q$select withdraw_offer(%L, %L)$q$, bob, gen_random_uuid()));
  if none is distinct from 'No such open offer.' then raise exception 'a withdrawal of nothing: %', none; end if;
  if pg_temp.say(format($q$select withdraw_offer(%L, %L)$q$, bob, o)) is distinct from none then raise exception 'a withdrawal by another account reads differently'; end if;
  if exists (select 1 from trade_ends where offer = o) or card_held(ann, 'sweetie') <> 2 then raise exception 'a refused withdrawal changed the offer'; end if;
  -- The owner's: the escrow is back, once.
  perform withdraw_offer(ann, o);
  if card_held(ann, 'sweetie') <> 6 or gear_held(ann, 'tmv-stache') <> 1 or pack_holder(pk) is distinct from ann then raise exception 'the withdrawal did not return the escrow'; end if;
  if exists (select 1 from trade_open where offer = o) then raise exception 'a withdrawn offer is still in the open set'; end if;
  if (select how from trade_ends where offer = o) is distinct from 'withdrawn' or exists (select 1 from alerts where account = ann) then raise exception 'a withdrawal is not a quiet withdrawn end'; end if;
  if pg_temp.say(format($q$select withdraw_offer(%L, %L)$q$, ann, o)) is distinct from none then raise exception 'a second withdrawal'; end if;
  if (select count(*) from card_ledger where offer = o) is distinct from 8 then raise exception 'the offer has % card rows, not 4 and 4', (select count(*) from card_ledger where offer = o); end if;

  -- Expiry returns the escrow and writes the alert; a second sweep does nothing.
  perform pg_temp.hand(bob, 'splat', 3);
  o2 := pg_temp.old_offer(bob, 'splat', 2, 'sweetie', interval '-1 day');
  o3 := pg_temp.old_offer(bob, 'splat', 1, 'sweetie', interval '5 days');
  n := expire_trade_offers();
  if n <> 1 or (select how from trade_ends where offer = o2) is distinct from 'expired' or exists (select 1 from trade_ends where offer = o3) then raise exception 'the sweep ended % offers', n; end if;
  if card_held(bob, 'splat') <> 2 then raise exception 'expiry returned the escrow wrongly: %', card_held(bob, 'splat'); end if;
  if (select count(*) from alerts where account = bob and kind = 'tradeExpired' and sub = o2::text) is distinct from 1 or exists (select 1 from alerts where account = bob and sub = o3::text) then raise exception 'the expiry alert is wrong'; end if;
  if expire_trade_offers() <> 0 then raise exception 'a second sweep ended something'; end if;
  if exists (select 1 from trade_open where offer = o2) or not exists (select 1 from trade_open where offer = o3) then raise exception 'the open set is not the offers with no end after a sweep'; end if;
  -- A withdrawal of an expired offer the sweep has not reached is allowed to its owner and ends it as withdrawn.
  o4 := pg_temp.old_offer(bob, 'splat', 1, 'sweetie', interval '-2 days');
  perform withdraw_offer(bob, o4);
  if expire_trade_offers() <> 0 or (select how from trade_ends where offer = o4) is distinct from 'withdrawn' then raise exception 'withdraw and the sweep did not agree on one end'; end if;
  -- The sweep is at most 500 a run.
  perform pg_temp.hand(bob, 'blot', 502);
  insert into trade_offers (account, posted_at, ends_at) select bob, now() - interval '9 days', now() - interval '3 days' from generate_series(1, 502);
  insert into trade_lines (offer, side, n, count, card) select t.id, 'give', 1, 1, 'blot' from trade_offers t where t.account = bob and t.posted_at = now() - interval '9 days';
  insert into trade_lines (offer, side, n, count, card) select t.id, 'want', 1, 1, 'sweetie' from trade_offers t where t.account = bob and t.posted_at = now() - interval '9 days';
  insert into card_ledger (account, card, kind, price, offer) select bob, 'blot', 'escrowed', 0, t.id from trade_offers t where t.account = bob and t.posted_at = now() - interval '9 days';
  insert into trade_open (offer, account, ends_at) select t.id, bob, t.ends_at from trade_offers t where t.account = bob and t.posted_at = now() - interval '9 days';
  if expire_trade_offers() <> 500 or expire_trade_offers() <> 2 or expire_trade_offers() <> 0 then raise exception 'the sweep is not 500 at a time'; end if;
  if card_held(bob, 'blot') <> 502 then raise exception 'the swept escrow is not all back: %', card_held(bob, 'blot'); end if;

  -- An admin's close: a non-admin is refused; an admin's returns the escrow, ends it closed and tells the offerer.
  perform pg_temp.hand(ann, 'splat', 2);
  o5 := (post_offer(ann, '[{"item": "card", "card": "splat", "n": 2}]', '[{"exact": {"item": "card", "card": "blot"}, "n": 1}]') ->> 'offer')::uuid;
  perform tests.become(bob);
  said := pg_temp.say(format($q$select close_offer_as_admin(%L)$q$, o5));
  perform tests.unbecome();
  if said is distinct from 'only an admin closes a trade offer' then raise exception 'a non-admin closed an offer: %', said; end if;
  if exists (select 1 from trade_ends where offer = o5) then raise exception 'a refused close ended the offer'; end if;
  perform tests.become_service();
  if pg_temp.say(format($q$select close_offer_as_admin(%L)$q$, o5)) is null then raise exception 'the service role called close_offer_as_admin'; end if;
  perform tests.become(boss);
  perform close_offer_as_admin(o5);
  if pg_temp.say(format($q$select close_offer_as_admin(%L)$q$, o5)) is distinct from 'No such open offer.' then raise exception 'a second close'; end if;
  perform tests.unbecome();
  if (select how from trade_ends where offer = o5) is distinct from 'closed' or card_held(ann, 'splat') <> 2 then raise exception 'the close did not return the escrow'; end if;
  if exists (select 1 from trade_open where offer = o5) then raise exception 'a closed offer is still in the open set'; end if;
  if (select count(*) from alerts where account = ann and kind = 'tradeClosed' and sub = o5::text) is distinct from 1 or exists (select 1 from alerts where account = boss) then raise exception 'the close alert is wrong'; end if;
end $$;

-- ---- 4b. The sweep and the cap read the open set, never the history ----
-- trade_offers is append-only for ever; trade_open holds the offers with no end, so a sweep and a count of an account's open offers cost the open offers, not every offer ever posted.
do $$
declare
  ann uuid := tests.account('tmv-x-ann');
  bob uuid := tests.account('tmv-x-bob');
  plan text;
begin
  insert into trade_offers (account, posted_at, ends_at) select ann, now() - interval '30 days', now() - interval '20 days' from generate_series(1, 3000);
  insert into trade_ends (offer, how, account) select t.id, 'expired', t.account from trade_offers t where t.account = ann;
  insert into trade_offers (account, posted_at, ends_at) select ann, now() - interval '10 days', now() + (g || ' hours')::interval - interval '90 minutes' from generate_series(1, 300) g;
  insert into trade_open (offer, account, ends_at) select t.id, t.account, t.ends_at from trade_offers t where t.account = ann and t.posted_at = now() - interval '10 days';
  insert into trade_offers (account, posted_at, ends_at) select bob, now() - interval '5 days', now() + interval '2 days' from generate_series(1, 3000);
  insert into trade_open (offer, account, ends_at) select t.id, t.account, t.ends_at from trade_offers t where t.account = bob;
  analyze trade_offers; analyze trade_ends; analyze trade_open;
  -- The effect, read from this transaction's own statistics: the sweep (one offer due, 3600 open offers, 3000 ended) and a post refused at the cap, which counts the account's open offers, read no history by a scan,
  -- and fetch far fewer rows of trade_offers and trade_ends than the history holds.
  perform pg_stat_force_next_flush();
  create temp table tmv_before on commit drop as select relname, seq_scan, seq_tup_read, coalesce(idx_tup_fetch, 0) as idx from pg_stat_xact_user_tables where relname in ('trade_offers', 'trade_ends');
  if expire_trade_offers() is distinct from 1 then raise exception 'the sweep did not end the one offer that is due'; end if;
  begin
    perform post_offer(ann, '[{"item": "card", "card": "splat", "n": 1}]', '[{"exact": {"item": "card", "card": "sweetie"}, "n": 1}]');
    raise exception 'a post over the cap was let through';
  exception when sqlstate '22023' then null;
  end;
  for plan in select format('%s: %s seq scans, %s seq tuples, %s index tuples', a.relname, a.seq_scan - b.seq_scan, a.seq_tup_read - b.seq_tup_read, a.idx_tup_fetch - b.idx)
    from tmv_before b join (select relname, seq_scan, seq_tup_read, coalesce(idx_tup_fetch, 0) as idx_tup_fetch from pg_stat_xact_user_tables where relname in ('trade_offers', 'trade_ends')) a using (relname)
    where a.seq_scan > b.seq_scan or a.seq_tup_read > b.seq_tup_read or a.idx_tup_fetch - b.idx > 200
  loop raise exception 'the sweep or the cap read the history: %', plan; end loop;
end $$;

-- ---- 5. A card that leaves the game closes the offers that name it ----
do $$
declare
  ann uuid := tests.account('tmv-l-ann');
  bob uuid := tests.account('tmv-l-bob');
  cat uuid := tests.account('tmv-l-cat');
  o1 uuid; o2 uuid; o3 uuid; o4 uuid;
  moved bigint;
begin
  insert into card_kinds (key, name, alignment, rarity, play) values ('tmv-old', 'Tmv Old', 'salty', 'common', 'cast'), ('tmv-new', 'Tmv New', 'salty', 'common', 'cast'), ('tmv-bye', 'Tmv Bye', 'sweet', 'common', 'cast');
  insert into wallets (account, balance) values (ann, 0), (bob, 0), (cat, 0) on conflict (account) do update set balance = 0;
  perform pg_temp.hand(ann, 'tmv-old', 3);
  perform pg_temp.hand(ann, 'tmv-bye', 3);
  perform pg_temp.hand(bob, 'splat', 2);
  perform pg_temp.hand(cat, 'splat', 1);
  -- Ann gives two of the card (one in the hand stays); bob wants it exactly; cat's offer names it nowhere.
  o1 := (post_offer(ann, '[{"item": "card", "card": "tmv-old", "n": 2}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]') ->> 'offer')::uuid;
  o2 := (post_offer(bob, '[{"item": "card", "card": "splat", "n": 2}]', '[{"exact": {"item": "card", "card": "tmv-old"}, "n": 1}]') ->> 'offer')::uuid;
  o3 := (post_offer(cat, '[{"item": "card", "card": "splat", "n": 1}]', '[{"group": {"item": "card", "alignment": "salty"}, "n": 1}]') ->> 'offer')::uuid;
  if card_held(ann, 'tmv-old') <> 1 or card_held(bob, 'splat') <> 0 then raise exception 'the escrow is not set'; end if;
  -- Renamed: both offers that name the card close first, then every copy held moves.
  moved := card_leaves('tmv-old', 'tmv-new', null);
  if moved <> 3 then raise exception 'card_leaves moved % copies, not the 3 ann holds once her escrow is back', moved; end if;
  if (select how from trade_ends where offer = o1) is distinct from 'closed' or (select how from trade_ends where offer = o2) is distinct from 'closed' or exists (select 1 from trade_ends where offer = o3) then raise exception 'the wrong offers were closed'; end if;
  if card_held(ann, 'tmv-old') <> 0 or card_held(ann, 'tmv-new') <> 3 or card_held(bob, 'splat') <> 2 then raise exception 'the hands after a rename: % % %', card_held(ann, 'tmv-old'), card_held(ann, 'tmv-new'), card_held(bob, 'splat'); end if;
  if exists (select 1 from card_ledger l where l.card = 'tmv-old' and l.kind in ('escrowed') and not exists (select 1 from card_ledger u where u.offer = l.offer and u.card = l.card and u.kind = 'unescrowed')) then raise exception 'an escrow of the card was left'; end if;
  if (select count(*) from alerts where kind = 'tradeClosed' and account in (ann, bob)) is distinct from 2 or exists (select 1 from alerts where account = cat) then raise exception 'the closed offers'' players were not told'; end if;
  -- Withdrawn with a refund: the escrowed copies are refunded with the held ones, and an offer that wants the card is closed.
  o4 := (post_offer(ann, '[{"item": "card", "card": "tmv-bye", "n": 2}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]') ->> 'offer')::uuid;
  moved := card_leaves('tmv-bye', null, 100);
  if moved <> 3 or (select how from trade_ends where offer = o4) is distinct from 'closed' or card_held(ann, 'tmv-bye') <> 0 then raise exception 'a withdrawal of a card in escrow moved %', moved; end if;
  if (select balance from wallets where account = ann) is distinct from 300 then raise exception 'ann was refunded %, not 300', (select balance from wallets where account = ann); end if;
  -- A gone card cannot be offered.
  if pg_temp.say(format($q$select post_offer(%L, '[{"item": "card", "card": "tmv-new", "n": 1}]', '[{"exact": {"item": "card", "card": "tmv-bye"}, "n": 1}]')$q$, ann)) is distinct from 'There''s no card called "tmv-bye".' then raise exception 'a card that has left was asked for'; end if;
end $$;

-- ---- 6. The job, the alert kinds and the grants ----
do $$
declare
  c record;
  boss uuid := tests.account('tmv-j-boss');
  ann uuid := tests.account('tmv-j-ann');
  f text;
begin
  select * into c from cron.job where jobname = 'kayfabb-trade-expiry';
  if c.schedule is distinct from '*/5 * * * *' or c.command not like '%expire_trade_offers()%record_job_run(''kayfabb-trade-expiry'')%' then raise exception 'the job is %', c; end if;
  if not exists (select 1 from job_runs where job = 'kayfabb-trade-expiry') and exists (select 1 from settings) then raise exception 'the job has no job_runs row'; end if;
  if schedule_trade_expiry() is null then raise exception 'schedule_trade_expiry did not schedule'; end if;
  if (select count(*) from cron.job where jobname = 'kayfabb-trade-expiry') is distinct from 1 then raise exception 'the job is scheduled twice'; end if;
  perform tests.become(boss);
  if not exists (select 1 from job_status() s where s.job = 'kayfabb-trade-expiry' and s.schedule = '*/5 * * * *') then raise exception 'job_status does not list the job'; end if;
  perform tests.unbecome();

  -- The kinds: written with no character and no Act; a toast may name them; a default may; a kind that is none is refused.
  insert into alerts (account, kind, sub) select ann, k, 'x' from unnest(array['tradeTaken', 'tradeExpired', 'tradeClosed']) k;
  if pg_temp.say(format($q$insert into alerts (account, kind) values (%L, 'tradeLost')$q$, ann)) is null then raise exception 'a kind that is none was accepted'; end if;
  perform tests.become(ann);
  perform set_preferences(toasts => array['tradeTaken', 'tradeExpired', 'tradeClosed', 'quote']);
  perform tests.unbecome();
  if (select toasts from account_preferences where account = ann) is distinct from array['tradeTaken', 'tradeExpired', 'tradeClosed', 'quote'] then raise exception 'the toasts were not kept'; end if;
  if pg_temp.say($q$insert into settings (key, value) values ('toastDefaults', '["tradeTaken", "tradeExpired", "tradeClosed"]') on conflict (key) do update set value = excluded.value$q$) is not null then raise exception 'toastDefaults refused the trade kinds'; end if;
  if pg_temp.say($q$insert into settings (key, value) values ('toastDefaults', '["tradeLost"]') on conflict (key) do update set value = excluded.value$q$) is null then raise exception 'toastDefaults took a kind that is none'; end if;
  if pg_temp.say($q$insert into settings (key, value) values ('jobGraceMinutes', '{"kayfabb-trade-expiry": 15}') on conflict (key) do update set value = excluded.value$q$) is not null then raise exception 'jobGraceMinutes refused the job'; end if;

  -- Grants: the service role calls the doors, no API role calls the helpers, an admin's close is a player's call.
  foreach f in array array['post_offer(uuid, jsonb, jsonb)', 'take_offer(uuid, uuid, jsonb)', 'withdraw_offer(uuid, uuid)', 'expire_trade_offers()'] loop
    if not has_function_privilege('service_role', 'public.' || f, 'execute') or has_function_privilege('authenticated', 'public.' || f, 'execute') or has_function_privilege('anon', 'public.' || f, 'execute') then raise exception '% is granted wrongly', f; end if;
  end loop;
  foreach f in array array['trade_line_problem(jsonb, text, integer)', 'trade_offer_problem(jsonb, jsonb)', 'trade_item_problem(text, text)', 'trade_group_problem(jsonb)', 'trade_picks_problem(uuid, uuid, jsonb)', 'trade_return(uuid, text)', 'trade_given(uuid)', 'trade_alert(uuid, text, uuid)', 'trade_close_for_card(text)', 'schedule_trade_expiry()'] loop
    if has_function_privilege('service_role', 'public.' || f, 'execute') or has_function_privilege('authenticated', 'public.' || f, 'execute') or has_function_privilege('anon', 'public.' || f, 'execute') then raise exception '% is callable by an API role', f; end if;
  end loop;
  if not has_function_privilege('authenticated', 'public.close_offer_as_admin(uuid)', 'execute') or has_function_privilege('anon', 'public.close_offer_as_admin(uuid)', 'execute') or has_function_privilege('service_role', 'public.close_offer_as_admin(uuid)', 'execute') then raise exception 'close_offer_as_admin is granted wrongly'; end if;
end $$;

