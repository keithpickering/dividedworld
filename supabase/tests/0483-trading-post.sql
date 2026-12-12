-- The Trading Post's tables, ledgers and holder (supabase/migrations/0483_trading_post.sql; docs/plans/2026-11-21-trading-post-plan.md, Task 2; the design's sections 3 to 6).
--
-- trade_offers, trade_lines, trade_ends, trade_picks and pack_moves are append-only and no API role's; card_ledger and gear_ledger take the four trade kinds beside an offer, and
-- count them (card_held, gear_held, my_wardrobe, through card_row_sign and gear_row_sign); a sealed pack's holder is read from pack_moves (pack_holder), my_packs and open_pack
-- follow it, and the seed keeps a gear kind a trade line names.

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ': ' || sqlerrm;
end $$;

-- ---- 1. The tables: shapes, and no update, delete or truncate ----
do $$
declare
  ann uuid := tests.account('tp-ann');
  bob uuid := tests.account('tp-bob');
  o uuid;
  other uuid;
  pk uuid;
  t text;
  said text;
begin
  insert into gear_kinds (key, rarity) values ('tp-stache', 'common'), ('tp-hat', 'rare');
  insert into pack_kinds (key, pulls, leaves, contents) values ('tp-booster', null, '{}', array['sweetie', 'splat']);
  insert into packs (account, pack, price, contents, source) values (ann, 'tp-booster', 5, array['sweetie', 'splat'], 'bought') returning id into pk;

  insert into trade_offers (account, ends_at) values (ann, now() + interval '7 days') returning id into o;
  insert into trade_offers (account, ends_at) values (bob, now() + interval '7 days') returning id into other;
  if (select posted_at from trade_offers where id = o) is null then raise exception 'an offer has no posted_at'; end if;
  if pg_temp.refusal(format($q$insert into trade_offers (account, ends_at) values (%L, now() - interval '1 day')$q$, ann)) is null then raise exception 'an offer that ends before it was posted was accepted'; end if;
  if pg_temp.refusal($q$insert into trade_offers (account, ends_at) values (gen_random_uuid(), now() + interval '1 day')$q$) is null then raise exception 'an offer of no account was accepted'; end if;

  -- Lines: an exact card, an exact gear, a given pack, an exact pack kind, and each group.
  insert into trade_lines (offer, side, n, count, card) values (o, 'give', 1, 12, 'sweetie');
  insert into trade_lines (offer, side, n, count, gear) values (o, 'give', 2, 1, 'tp-stache');
  insert into trade_lines (offer, side, n, count, pack) values (o, 'give', 3, 1, pk);
  insert into trade_lines (offer, side, n, count, pack_kind) values (o, 'want', 1, 2, 'tp-booster');
  insert into trade_lines (offer, side, n, count, group_item, alignment, play, rarity) values (o, 'want', 2, 3, 'card', 'sweet', 'cast', 'rare');
  insert into trade_lines (offer, side, n, count, group_item) values (o, 'want', 3, 1, 'card');
  insert into trade_lines (offer, side, n, count, group_item, rarity) values (o, 'want', 4, 1, 'gear', 'common');
  insert into trade_lines (offer, side, n, count, group_item) values (o, 'want', 5, 1, 'pack');
  insert into trade_lines (offer, side, n, count, group_item, pack_kind) values (o, 'want', 6, 1, 'pack', 'tp-booster');
  insert into trade_lines (offer, side, n, count, card) values (o, 'want', 7, 1, 'splat');

  for t, said in
    select * from (values
      ('no item', format($q$insert into trade_lines (offer, side, n, count) values (%L, 'want', 20, 1)$q$, o)),
      ('a card and a gear', format($q$insert into trade_lines (offer, side, n, count, card, gear) values (%L, 'want', 20, 1, 'splat', 'tp-hat')$q$, o)),
      ('a card and a group', format($q$insert into trade_lines (offer, side, n, count, card, group_item) values (%L, 'want', 20, 1, 'splat', 'card')$q$, o)),
      ('an exact card with a rarity', format($q$insert into trade_lines (offer, side, n, count, card, rarity) values (%L, 'want', 20, 1, 'splat', 'rare')$q$, o)),
      ('an unknown card', format($q$insert into trade_lines (offer, side, n, count, card) values (%L, 'want', 20, 1, 'tp-nothing')$q$, o)),
      ('an unknown gear', format($q$insert into trade_lines (offer, side, n, count, gear) values (%L, 'want', 20, 1, 'tp-nothing')$q$, o)),
      ('an unknown pack kind', format($q$insert into trade_lines (offer, side, n, count, pack_kind) values (%L, 'want', 20, 1, 'tp-nothing')$q$, o)),
      ('a pack given twice over', format($q$insert into trade_lines (offer, side, n, count, pack) values (%L, 'give', 20, 2, %L)$q$, o, pk)),
      ('a wanted particular pack', format($q$insert into trade_lines (offer, side, n, count, pack) values (%L, 'want', 20, 1, %L)$q$, o, pk)),
      ('a given pack kind', format($q$insert into trade_lines (offer, side, n, count, pack_kind) values (%L, 'give', 20, 1, 'tp-booster')$q$, o)),
      ('a given group', format($q$insert into trade_lines (offer, side, n, count, group_item) values (%L, 'give', 20, 1, 'card')$q$, o)),
      ('a zero count', format($q$insert into trade_lines (offer, side, n, count, card) values (%L, 'want', 20, 0, 'splat')$q$, o)),
      ('a side that is neither', format($q$insert into trade_lines (offer, side, n, count, card) values (%L, 'ask', 20, 1, 'splat')$q$, o)),
      ('a line order of zero', format($q$insert into trade_lines (offer, side, n, count, card) values (%L, 'want', 0, 1, 'splat')$q$, o)),
      ('a line number twice', format($q$insert into trade_lines (offer, side, n, count, card) values (%L, 'want', 7, 1, 'splat')$q$, o)),
      ('a group of nothing', format($q$insert into trade_lines (offer, side, n, count, group_item) values (%L, 'want', 20, 1, 'banana')$q$, o)),
      ('a card group with a pack kind', format($q$insert into trade_lines (offer, side, n, count, group_item, pack_kind) values (%L, 'want', 20, 1, 'card', 'tp-booster')$q$, o)),
      ('a gear group with an alignment', format($q$insert into trade_lines (offer, side, n, count, group_item, alignment) values (%L, 'want', 20, 1, 'gear', 'sweet')$q$, o)),
      ('a gear group with a play', format($q$insert into trade_lines (offer, side, n, count, group_item, play) values (%L, 'want', 20, 1, 'gear', 'cast')$q$, o)),
      ('a pack group with a rarity', format($q$insert into trade_lines (offer, side, n, count, group_item, rarity) values (%L, 'want', 20, 1, 'pack', 'rare')$q$, o)),
      ('a pack group with an alignment', format($q$insert into trade_lines (offer, side, n, count, group_item, alignment) values (%L, 'want', 20, 1, 'pack', 'sweet')$q$, o)),
      ('an alignment that is none', format($q$insert into trade_lines (offer, side, n, count, group_item, alignment) values (%L, 'want', 20, 1, 'card', 'sour')$q$, o)),
      ('a play that is none', format($q$insert into trade_lines (offer, side, n, count, group_item, play) values (%L, 'want', 20, 1, 'card', 'keep')$q$, o)),
      ('a rarity that is none', format($q$insert into trade_lines (offer, side, n, count, group_item, rarity) values (%L, 'want', 20, 1, 'card', 'mythic')$q$, o)),
      ('a line of no offer', $q$insert into trade_lines (offer, side, n, count, card) values (gen_random_uuid(), 'want', 1, 1, 'splat')$q$)
    ) v(t, s)
  loop
    if pg_temp.refusal(said) is null then raise exception 'trade_lines accepted %', t; end if;
  end loop;

  -- Ends: a taken offer names its taker, no other end does, an offer ends once.
  if pg_temp.refusal(format($q$insert into trade_ends (offer, how, account) values (%L, 'taken', %L)$q$, o, ann)) is null then raise exception 'a taken end with no taker was accepted'; end if;
  if pg_temp.refusal(format($q$insert into trade_ends (offer, how, taker, account) values (%L, 'withdrawn', %L, %L)$q$, o, bob, ann)) is null then raise exception 'a withdrawn end with a taker was accepted'; end if;
  if pg_temp.refusal(format($q$insert into trade_ends (offer, how, account) values (%L, 'sold', %L)$q$, o, ann)) is null then raise exception 'an end of another kind was accepted'; end if;
  insert into trade_ends (offer, how, taker, account) values (o, 'taken', bob, ann);
  insert into trade_ends (offer, how, account) values (other, 'expired', bob);
  if pg_temp.refusal(format($q$insert into trade_ends (offer, how, account) values (%L, 'withdrawn', %L)$q$, o, ann)) is null then raise exception 'an offer ended twice'; end if;
  if (select at from trade_ends where trade_ends.offer = o) is null then raise exception 'an end has no time'; end if;

  -- Picks: what the taker gave to a want line, an exact item beside its count.
  insert into trade_picks (offer, line, card, count) values (o, 3, 'splat', 1);
  insert into trade_picks (offer, line, gear, count) values (o, 4, 'tp-hat', 1);
  if pg_temp.refusal(format($q$insert into trade_picks (offer, line, count) values (%L, 3, 1)$q$, o)) is null then raise exception 'a pick of nothing was accepted'; end if;
  if pg_temp.refusal(format($q$insert into trade_picks (offer, line, card, gear, count) values (%L, 3, 'splat', 'tp-hat', 1)$q$, o)) is null then raise exception 'a pick of two things was accepted'; end if;
  if pg_temp.refusal(format($q$insert into trade_picks (offer, line, card, count) values (%L, 3, 'splat', 0)$q$, o)) is null then raise exception 'a pick of zero was accepted'; end if;
  if pg_temp.refusal(format($q$insert into trade_picks (offer, line, card, count) values (%L, 99, 'splat', 1)$q$, o)) is null then raise exception 'a pick for a line the offer does not have was accepted'; end if;
  if pg_temp.refusal(format($q$insert into trade_picks (offer, line, pack, count) values (%L, 5, %L, 2)$q$, o, pk)) is null then raise exception 'a pick of one pack twice over was accepted'; end if;

  -- Append-only: an update, a delete and a truncate of each table are refused, and the triggers fire always.
  for t in select unnest(array['trade_offers', 'trade_lines', 'trade_ends', 'trade_picks']) loop
    if pg_temp.refusal(format('update %I set %s = %s', t, case t when 'trade_offers' then 'ends_at' when 'trade_lines' then 'count' when 'trade_ends' then 'at' else 'count' end,
                              case t when 'trade_offers' then 'now()' when 'trade_ends' then 'now()' else '9' end)) is null then raise exception 'an update of % was accepted', t; end if;
    if pg_temp.refusal(format('delete from %I', t)) is null then raise exception 'a delete from % was accepted', t; end if;
    if pg_temp.refusal(format('truncate %I cascade', t)) is null then raise exception 'a truncate of % was accepted', t; end if;
  end loop;
  insert into pack_moves (pack, offer, kind, to_account) values (pk, o, 'escrowed', null);
  if pg_temp.refusal('update pack_moves set at = now()') is null then raise exception 'an update of pack_moves was accepted'; end if;
  if pg_temp.refusal('delete from pack_moves') is null then raise exception 'a delete from pack_moves was accepted'; end if;
  if pg_temp.refusal('truncate pack_moves') is null then raise exception 'a truncate of pack_moves was accepted'; end if;
  if exists (select 1 from pg_trigger g where g.tgrelid in ('trade_offers'::regclass, 'trade_lines'::regclass, 'trade_ends'::regclass, 'trade_picks'::regclass, 'pack_moves'::regclass)
                                              and not g.tgisinternal and g.tgenabled <> 'A') then raise exception 'a guard of a trading table does not fire always'; end if;
  if (select count(*) from pg_trigger g where g.tgrelid in ('trade_offers'::regclass, 'trade_lines'::regclass, 'trade_ends'::regclass, 'trade_picks'::regclass, 'pack_moves'::regclass) and not g.tgisinternal) < 10 then
    raise exception 'each trading table has an update-delete guard and a truncate guard';
  end if;

  -- No API role reaches them, and row level security is on with no policy.
  for t in select unnest(array['trade_offers', 'trade_lines', 'trade_ends', 'trade_picks', 'pack_moves']) loop
    if not (select c.relrowsecurity from pg_class c where c.oid = ('public.' || t)::regclass) then raise exception '% has no row level security', t; end if;
    if exists (select 1 from pg_policy p where p.polrelid = ('public.' || t)::regclass) then raise exception '% has a policy', t; end if;
    if has_table_privilege('anon', 'public.' || t, 'select') or has_table_privilege('authenticated', 'public.' || t, 'select')
       or has_table_privilege('authenticated', 'public.' || t, 'insert') then raise exception '% is granted to an API role', t; end if;
  end loop;
  perform tests.become(ann);
  if pg_temp.refusal('select * from trade_offers') is null then raise exception 'a player read trade_offers'; end if;
  if pg_temp.refusal('select * from pack_moves') is null then raise exception 'a player read pack_moves'; end if;
  perform tests.unbecome();
end $$;

-- ---- 2. The ledgers: the four kinds, each beside an offer, counted in and out ----
do $$
declare
  ann uuid := tests.account('tp-led-ann');
  o uuid;
  seen jsonb;
begin
  insert into gear_kinds (key, rarity) values ('tp-cap', 'common');
  insert into trade_offers (account, ends_at) values (ann, now() + interval '7 days') returning id into o;
  insert into card_ledger (account, card, kind, price) select ann, 'sweetie', 'bought', 0 from generate_series(1, 5);
  insert into gear_ledger (account, gear, kind) select ann, 'tp-cap', 'granted' from generate_series(1, 3);
  if card_held(ann, 'sweetie') <> 5 or gear_held(ann, 'tp-cap') <> 3 then raise exception 'the starting counts are % and %', card_held(ann, 'sweetie'), gear_held(ann, 'tp-cap'); end if;

  -- A trade kind with no offer is refused, and an offer on any other kind.
  if pg_temp.refusal(format($q$insert into card_ledger (account, card, kind, price) values (%L, 'sweetie', 'escrowed', 0)$q$, ann)) is null then raise exception 'an escrowed card row with no offer was accepted'; end if;
  if pg_temp.refusal(format($q$insert into card_ledger (account, card, kind, price) values (%L, 'sweetie', 'traded_in', 0)$q$, ann)) is null then raise exception 'a traded_in card row with no offer was accepted'; end if;
  if pg_temp.refusal(format($q$insert into card_ledger (account, card, kind, price, offer) values (%L, 'sweetie', 'bought', 0, %L)$q$, ann, o)) is null then raise exception 'a bought card row with an offer was accepted'; end if;
  if pg_temp.refusal(format($q$insert into card_ledger (account, card, kind, price, offer) values (%L, 'sweetie', 'escrowed', 5, %L)$q$, ann, o)) is null then raise exception 'a trade card row with a price was accepted'; end if;
  if pg_temp.refusal(format($q$insert into card_ledger (account, card, kind, price, offer) values (%L, 'sweetie', 'escrowed', 0, gen_random_uuid())$q$, ann)) is null then raise exception 'a card row of an offer that does not exist was accepted'; end if;
  if pg_temp.refusal(format($q$insert into gear_ledger (account, gear, kind) values (%L, 'tp-cap', 'escrowed')$q$, ann)) is null then raise exception 'an escrowed gear row with no offer was accepted'; end if;
  if pg_temp.refusal(format($q$insert into gear_ledger (account, gear, kind) values (%L, 'tp-cap', 'traded_out')$q$, ann)) is null then raise exception 'a traded_out gear row with no offer was accepted'; end if;
  if pg_temp.refusal(format($q$insert into gear_ledger (account, gear, kind, offer) values (%L, 'tp-cap', 'granted', %L)$q$, ann, o)) is null then raise exception 'a granted gear row with an offer was accepted'; end if;
  if pg_temp.refusal(format($q$insert into gear_ledger (account, gear, kind, offer) values (%L, 'tp-cap', 'escrowed', gen_random_uuid())$q$, ann)) is null then raise exception 'a gear row of an offer that does not exist was accepted'; end if;
  if card_held(ann, 'sweetie') <> 5 or gear_held(ann, 'tp-cap') <> 3 then raise exception 'a refused row moved a count'; end if;

  -- An escrow takes copies out; an unescrow puts them back; a trade moves them out and in.
  insert into card_ledger (account, card, kind, price, offer) select ann, 'sweetie', 'escrowed', 0, o from generate_series(1, 2);
  insert into gear_ledger (account, gear, kind, offer) values (ann, 'tp-cap', 'escrowed', o);
  if card_held(ann, 'sweetie') <> 3 then raise exception 'card_held after an escrow of 2: %', card_held(ann, 'sweetie'); end if;
  if gear_held(ann, 'tp-cap') <> 2 then raise exception 'gear_held after an escrow of 1: %', gear_held(ann, 'tp-cap'); end if;
  insert into card_ledger (account, card, kind, price, offer) values (ann, 'sweetie', 'unescrowed', 0, o);
  insert into gear_ledger (account, gear, kind, offer) values (ann, 'tp-cap', 'unescrowed', o);
  if card_held(ann, 'sweetie') <> 4 or gear_held(ann, 'tp-cap') <> 3 then raise exception 'an unescrow did not give a copy back: % and %', card_held(ann, 'sweetie'), gear_held(ann, 'tp-cap'); end if;
  insert into card_ledger (account, card, kind, price, offer) values (ann, 'sweetie', 'traded_out', 0, o), (ann, 'splat', 'traded_in', 0, o), (ann, 'splat', 'traded_in', 0, o);
  insert into gear_ledger (account, gear, kind, offer) values (ann, 'tp-cap', 'traded_out', o), (ann, 'tp-cap', 'traded_in', o), (ann, 'tp-cap', 'traded_in', o);
  if card_held(ann, 'sweetie') <> 3 or card_held(ann, 'splat') <> 2 then raise exception 'card_held after a trade: % and %', card_held(ann, 'sweetie'), card_held(ann, 'splat'); end if;
  if gear_held(ann, 'tp-cap') <> 4 then raise exception 'gear_held after a trade: %', gear_held(ann, 'tp-cap'); end if;

  -- The signs say it in one place, and the wardrobe and the hand count the same way.
  if card_row_sign('escrowed', null, null) <> -1 or card_row_sign('traded_out', null, null) <> -1
     or card_row_sign('unescrowed', null, null) <> 1 or card_row_sign('traded_in', null, null) <> 1 then raise exception 'card_row_sign does not say the trade kinds'; end if;
  if gear_row_sign('escrowed') <> -1 or gear_row_sign('traded_out') <> -1 or gear_row_sign('unescrowed') <> 1 or gear_row_sign('traded_in') <> 1 then raise exception 'gear_row_sign does not say the trade kinds'; end if;
  perform tests.become(ann);
  select e into seen from jsonb_array_elements(my_wardrobe()) e where e ->> 'gear' = 'tp-cap';
  if (seen ->> 'held')::integer is distinct from 4 then raise exception 'my_wardrobe counted % copies of a gear held 4', seen ->> 'held'; end if;
  if (select held from my_cards where card = 'sweetie') is distinct from 3 then raise exception 'my_cards counted % of a card held 3', (select held from my_cards where card = 'sweetie'); end if;
  -- my_card_ledger carries the offer of a trade row, and null for any other.
  if (select count(*) from my_card_ledger where kind in ('escrowed', 'unescrowed', 'traded_out', 'traded_in') and offer is not null) is distinct from 6 then
    raise exception 'my_card_ledger carries the offer of % trade rows, not 6', (select count(*) from my_card_ledger where kind in ('escrowed', 'unescrowed', 'traded_out', 'traded_in') and offer is not null);
  end if;
  if exists (select 1 from my_card_ledger where kind = 'bought' and offer is not null) then raise exception 'a bought row carries an offer'; end if;
  perform tests.unbecome();
  -- Worn gear is the dress-up page's own count: an escrow leaves set_outfit counting through gear_held, so it cannot dress a mask in a copy that is set aside.
  if not exists (select 1 from pg_proc where proname = 'set_outfit' and pronamespace = 'public'::regnamespace and prosrc like '%gear_held%') then raise exception 'set_outfit does not count through gear_held'; end if;
end $$;

-- ---- 3. A sealed pack's holder, my_packs and open_pack ----
do $$
declare
  buyer uuid := tests.account('tp-pk-buyer');
  taker uuid := tests.account('tp-pk-taker');
  third uuid := tests.account('tp-pk-third');
  pk uuid;
  pk2 uuid;
  o uuid;
  o2 uuid;
  refused_buyer text;
  refused_missing text;
  seen jsonb;
  opened jsonb;
begin
  insert into pack_kinds (key, pulls, leaves, contents) values ('tp-fixed', null, '{}', array['sweetie', 'splat', 'blot']);
  insert into packs (account, pack, price, contents, source) values (buyer, 'tp-fixed', 5, array['sweetie', 'splat', 'blot'], 'bought') returning id into pk;
  insert into packs (account, pack, price, contents, source) values (buyer, 'tp-fixed', 5, array['blot', 'blot', 'splat'], 'bought') returning id into pk2;
  insert into trade_offers (account, ends_at) values (buyer, now() + interval '7 days') returning id into o;
  insert into trade_offers (account, ends_at) values (buyer, now() + interval '7 days') returning id into o2;

  -- With no move the buyer holds it; then an escrow has no holder; then the taker holds it. Each answer follows the latest move.
  if pack_holder(pk) is distinct from buyer then raise exception 'a pack with no move is not held by its buyer: %', pack_holder(pk); end if;
  if pack_holder(gen_random_uuid()) is not null then raise exception 'a pack that does not exist has a holder'; end if;
  if pg_temp.refusal(format($q$insert into pack_moves (pack, offer, kind, to_account) values (%L, %L, 'escrowed', %L)$q$, pk, o, buyer)) is null then raise exception 'an escrow to an account was accepted'; end if;
  if pg_temp.refusal(format($q$insert into pack_moves (pack, offer, kind, to_account) values (%L, %L, 'traded', null)$q$, pk, o)) is null then raise exception 'a trade to no one was accepted'; end if;
  if pg_temp.refusal(format($q$insert into pack_moves (pack, offer, kind, to_account) values (%L, %L, 'sold', %L)$q$, pk, o, taker)) is null then raise exception 'a move of another kind was accepted'; end if;
  insert into pack_moves (pack, offer, kind, to_account, at) values (pk, o, 'escrowed', null, now() - interval '2 hours');
  if pack_holder(pk) is not null then raise exception 'a pack in escrow has a holder: %', pack_holder(pk); end if;
  insert into pack_moves (pack, offer, kind, to_account, at) values (pk, o, 'traded', taker, now() - interval '1 hour');
  if pack_holder(pk) is distinct from taker then raise exception 'a traded pack is not held by its taker: %', pack_holder(pk); end if;
  if pack_holder(pk2) is distinct from buyer then raise exception 'another pack''s holder moved: %', pack_holder(pk2); end if;
  -- Two moves in one instant are ordered by their id.
  insert into pack_moves (pack, offer, kind, to_account, at) values (pk2, o2, 'escrowed', null, now());
  insert into pack_moves (pack, offer, kind, to_account, at) values (pk2, o2, 'unescrowed', buyer, now());
  if pack_holder(pk2) is distinct from buyer then raise exception 'two moves at one time are not ordered by id: %', pack_holder(pk2); end if;
  if has_function_privilege('anon', 'pack_holder(uuid)', 'execute') or has_function_privilege('authenticated', 'pack_holder(uuid)', 'execute') or has_function_privilege('service_role', 'pack_holder(uuid)', 'execute') then
    raise exception 'pack_holder is granted to an API role';
  end if;

  -- The buyer still sees the pack, no longer held, and no cards; the taker sees it held, still sealed.
  perform tests.become(buyer);
  select to_jsonb(m) into seen from my_packs m where m.id = pk;
  if seen is null or seen -> 'held' is distinct from 'false'::jsonb or seen -> 'contents' is distinct from 'null'::jsonb then raise exception 'the buyer reads a traded-away pack as: %', seen; end if;
  select to_jsonb(m) into seen from my_packs m where m.id = pk2;
  if seen -> 'held' is distinct from 'true'::jsonb then raise exception 'the buyer of a pack back in hand reads it as: %', seen; end if;
  perform tests.become(taker);
  select to_jsonb(m) into seen from my_packs m where m.id = pk;
  if seen is null or seen -> 'held' is distinct from 'true'::jsonb or seen -> 'contents' is distinct from 'null'::jsonb or seen ->> 'pack' is distinct from 'tp-fixed' then raise exception 'the taker reads a sealed pack as: %', seen; end if;
  if exists (select 1 from my_packs m where m.id = pk2) then raise exception 'the taker reads a pack never moved to them'; end if;
  perform tests.become(third);
  if exists (select 1 from my_packs) then raise exception 'a third account reads a pack'; end if;

  -- open_pack: a pack that is not the caller's to hold is refused in the words of a pack that does not exist, whether the buyer's own gone away, a stranger's, or in escrow.
  perform tests.become(buyer);
  refused_buyer := pg_temp.refusal(format('select open_pack(%L)', pk));
  refused_missing := pg_temp.refusal(format('select open_pack(%L)', gen_random_uuid()));
  if refused_buyer is null or refused_buyer is distinct from refused_missing then raise exception 'open_pack told a traded-away pack (%) from a missing one (%)', refused_buyer, refused_missing; end if;
  perform tests.become(third);
  if pg_temp.refusal(format('select open_pack(%L)', pk)) is distinct from refused_missing then raise exception 'open_pack told a stranger''s pack from a missing one'; end if;
  perform tests.unbecome();
  insert into trade_offers (account, ends_at) values (buyer, now() + interval '7 days') returning id into o2;
  insert into pack_moves (pack, offer, kind, to_account) values (pk2, o2, 'escrowed', null);
  perform tests.become(buyer);
  if pg_temp.refusal(format('select open_pack(%L)', pk2)) is distinct from refused_missing then raise exception 'open_pack opened or told apart a pack in escrow'; end if;
  perform tests.unbecome();
  if exists (select 1 from pack_openings where pack in (pk, pk2)) or exists (select 1 from card_ledger where pack in (pk, pk2)) then raise exception 'a refused open wrote an opening or a card'; end if;

  -- The taker opens it: the cards are theirs.
  perform tests.become(taker);
  opened := open_pack(pk);
  if (select array_agg(e.c order by e.i) from jsonb_array_elements_text(opened -> 'contents') with ordinality e(c, i)) is distinct from array['sweetie', 'splat', 'blot'] then raise exception 'open_pack answered: %', opened; end if;
  if (select count(*) from card_ledger where pack = pk and kind = 'pulled' and account = taker) is distinct from 3 or exists (select 1 from card_ledger where pack = pk and account <> taker) then
    raise exception 'the cards of a traded pack did not go to the one who opened it';
  end if;
  if card_held(taker, 'sweetie') <> 1 or card_held(buyer, 'sweetie') <> 0 then raise exception 'the opened pack''s hand is wrong'; end if;
  select to_jsonb(m) into seen from my_packs m where m.id = pk;
  if seen -> 'held' is distinct from 'true'::jsonb or seen -> 'contents' is distinct from '["sweetie", "splat", "blot"]'::jsonb or seen -> 'opened_at' = 'null'::jsonb then raise exception 'the taker reads an opened pack as: %', seen; end if;
  if pg_temp.refusal(format('select open_pack(%L)', pk)) is null then raise exception 'a pack opened twice'; end if;
  -- The buyer reads no cards, though the pack is open.
  perform tests.become(buyer);
  select to_jsonb(m) into seen from my_packs m where m.id = pk;
  if seen is null or seen -> 'held' is distinct from 'false'::jsonb or seen -> 'contents' is distinct from 'null'::jsonb then raise exception 'the buyer reads an opened, traded-away pack as: %', seen; end if;
  if exists (select 1 from my_card_ledger where pack = pk) then raise exception 'the buyer reads the cards a taker pulled in the ledger'; end if;
  perform tests.unbecome();
end $$;

-- ---- 4. The seed keeps a gear kind a trade line names ----
do $$
declare
  ann uuid := tests.account('tp-seed-ann');
  o uuid;
begin
  perform set_config('kayfabb.seeding', 'on', true);
  insert into gear_kinds (key, rarity) values ('tp-kept', 'common'), ('tp-dropped', 'common');
  insert into trade_offers (account, ends_at) values (ann, now() + interval '7 days') returning id into o;
  insert into trade_lines (offer, side, n, count, gear) values (o, 'want', 1, 1, 'tp-kept');
  perform seed_instance(jsonb_build_object('settings', '{}'::jsonb, 'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'gear', jsonb_build_array(jsonb_build_object('key', 'tp-other', 'rarity', 'rare'), jsonb_build_object('key', 'tp-stache', 'rarity', 'common'), jsonb_build_object('key', 'tp-hat', 'rarity', 'rare'), jsonb_build_object('key', 'tp-cap', 'rarity', 'common'))));
  if not exists (select 1 from gear_kinds where key = 'tp-kept') then raise exception 'a seed deleted a gear kind a trade line names'; end if;
  if exists (select 1 from gear_kinds where key = 'tp-dropped') then raise exception 'a seed kept a gear kind nothing names'; end if;
end $$;

-- ---- 5. my_packs reads the caller's packs by index, and open_pack takes no lock on a pack that is not the caller's to hold ----
do $$
declare
  me uuid := tests.account('tp-plan-me');
  gen uuid;
  other uuid;
  offer_id uuid;
  moved uuid;
  ln record;
  plan text := '';
begin
  insert into pack_kinds (key, pulls, leaves, contents) values ('tp-plan', null, '{}', array['sweetie']);
  -- A busy instance: five accounts with 600 packs each, and the caller with three, one of them moved to the caller from another.
  for i in 1..5 loop
    gen := tests.account('tp-plan-' || i);
    insert into packs (account, pack, price, contents, source) select gen, 'tp-plan', 5, array['sweetie'], 'bought' from generate_series(1, 600);
  end loop;
  insert into packs (account, pack, price, contents, source) select me, 'tp-plan', 5, array['sweetie'], 'bought' from generate_series(1, 2);
  select id into moved from packs where account = gen limit 1;
  insert into trade_offers (account, ends_at) values (gen, now() + interval '7 days') returning id into offer_id;
  insert into pack_moves (pack, offer, kind, to_account) values (moved, offer_id, 'escrowed', null);
  insert into pack_moves (pack, offer, kind, to_account) values (moved, offer_id, 'traded', me);
  analyze packs;
  analyze pack_moves;
  perform tests.become(me);
  if (select count(*) from my_packs) is distinct from 3::bigint then raise exception 'the caller reads % packs, not 3', (select count(*) from my_packs); end if;
  for ln in execute 'explain select * from my_packs' loop plan := plan || E'\n' || ln."QUERY PLAN"; end loop;
  perform tests.unbecome();
  if plan like '%Seq Scan on packs%' then raise exception 'my_packs reads every pack: %', plan; end if;

  -- One escrow of a pack for an offer, once.
  insert into trade_offers (account, ends_at) values (gen, now() + interval '7 days') returning id into other;
  insert into pack_moves (pack, offer, kind, to_account) values (moved, other, 'escrowed', null);
  if pg_temp.refusal(format($q$insert into pack_moves (pack, offer, kind, to_account) values (%L, %L, 'escrowed', null)$q$, moved, other)) is null then raise exception 'a pack was escrowed twice for one offer'; end if;
end $$;

do $$
declare
  buyer uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  pk uuid := gen_random_uuid();
  said text;
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'tp-lock-buyer@test.invalid'), (%2$L, 'tp-lock-stranger@test.invalid');
    insert into accounts (id, created_at) values (%1$L, '2000-01-01T00:00:00Z'), (%2$L, '2000-01-01T00:00:00Z');
    insert into pack_kinds (key, pulls, leaves, contents) values ('tp-lock', null, '{}', array['sweetie']) on conflict do nothing;
    insert into packs (id, account, pack, price, contents, source) values (%3$L, %1$L, 'tp-lock', 5, array['sweetie'], 'bought');
  $sql$, buyer, stranger, pk));
  -- This transaction holds the pack's row. A stranger's open_pack must be refused without waiting for it (it would otherwise wait out its lock timeout, and the wait would say the pack exists).
  perform 1 from packs where id = pk for update;
  perform extensions.dblink_connect('tp_stranger', current_setting('kayfabb.scratch_url'));
  select r into said from extensions.dblink('tp_stranger', format('select tests.raced(%L, %L)', stranger, format('select set_config(''lock_timeout'', ''1s'', true), open_pack(%L)', pk))) t(r text);
  perform extensions.dblink_disconnect('tp_stranger');
  if said is distinct from 'there is no such pack' then raise exception 'a stranger''s open_pack of a locked pack answered: %', said; end if;
end $$;
