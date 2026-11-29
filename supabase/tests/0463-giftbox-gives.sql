-- A box that gives, in the database (supabase/migrations/0463_giftbox_gives.sql; docs/plans/2026-11-28-gear-in-the-giftbox-plan.md, Task 1; design docs/plans/2026-11-28-gear-in-the-giftbox-design.md, sections 1 to 4, 8 and 9).
--   * gear_held is the rows in minus the rows out: a gear wrap writes a `wrapped` row (out), an open a `given` row (in, to the opener), an admin's end an `unwrapped` row (in, back to the giver); my_wardrobe counts the same way.
--   * a copy a mask wears is no free copy: the wrap is refused in plain words, and nothing is written.
--   * a given card: the box's open writes did `given` with `how` and `inside`, a `given` card ledger row at price 0 for the opener, and lands nothing.
--   * a returned Move's open Act names its card (my_returned_gifts is gone).
--   * an admin's end of a gear box gives the copy back, unworn; of a card to give, the card.
--   * a box holds a card or a gear, never both, and a gear is always given; the new gear rows are append-only; a trap that catches the box at the wrap holds nothing.
-- The cards and gear are this file's own (gg...). The race is 0463-giftbox-gives-race.sql.

create function pg_temp.hand(who uuid, variadic keys text[]) returns void language sql as $$
  insert into card_ledger (account, card, kind, price) select who, k, 'bought', 0 from unnest(keys) k, generate_series(1, 6)
$$;

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

-- A wrap as the Edge Function makes it: the box's card, then what it holds (a card to spring or give, or a gear to give).
create function pg_temp.wrap(who uuid, through uuid, target uuid, how text, gift_card text, gift_gear text default null, box text default 'ggbox', gift_price integer default 0, out id uuid, out said text) language plpgsql as $$
begin
  -- The giver can always pay: the wallet's own refusal is not what this file asks.
  update wallets set balance = 600 where account = who;
  perform tests.become_service();
  begin
    id := (play_card(who, box, through, target, '{}', 150, '', 'post', null, null, null, null, '{}', null, gift_card, '{}', gift_price, null, gift_how => how, gift_gear => gift_gear) ->> 'id')::uuid;
  exception when others then
    said := sqlstate || ' ' || sqlerrm;
  end;
  perform tests.unbecome();
end $$;

create function pg_temp.opened(who uuid, box uuid) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become_service();
  r := open_gift(who, box);
  perform tests.unbecome();
  return r;
end $$;

create function pg_temp.held(who uuid, card text) returns integer language sql as $$ select card_held(who, card) $$;
create function pg_temp.gear(who uuid, gear text) returns integer language sql as $$ select gear_held(who, gear) $$;

create temp table gg_fix (label text primary key, id uuid not null);
create function pg_temp.fix(l text) returns uuid language sql as $$ select id from gg_fix where label = l $$;

-- ---- The fixture ----
select tests.unbecome();
do $$
declare
  ann uuid := tests.account('gg-ann'); bob uuid := tests.account('gg-bob'); boss uuid := tests.account('gg-admin');
  a uuid := tests.character(ann, 'Gg Ann'); a2 uuid := tests.character(ann, 'Gg Ann Two'); b uuid := tests.character(bob, 'Gg Bob'); t uuid := tests.thread('Gg thread');
begin
  insert into admins (account) values (boss);
  insert into settings (key, value) values ('postEffects', '2') on conflict (key) do update set value = excluded.value;
  insert into settings (key, value) values ('cosmetics', '{"gear": {"wornMost": 3, "reach": 0.4}, "trophies": {"shownMost": 3}, "events": {"windowMinutes": 15, "dayMost": 4, "outcomes": {"line": 70, "gear": 20, "card": 10}, "gearRarity": {"common": 80}, "cardRarity": {"common": 80}}}')
    on conflict (key) do update set value = excluded.value;
  insert into gear_kinds (key, rarity) values ('gg-stache', 'common'), ('gg-hat', 'uncommon');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect, wraps) values
    ('ggbox', 'Gg Present', 'sweet', 'uncommon', 'cast', '{post}', null, 1, true, true);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect) values
    ('ggplain', 'Gg Plain', 'salty', 'common', 'cast', '{post}', null, 2, false),
    ('ggone', 'Gg One', 'salty', 'common', 'cast', '{post}', null, 1, false),
    ('ggretired', 'Gg Retired', 'salty', 'common', 'cast', '{post}', null, 2, false),
    ('ggfade', 'Gg Fade', 'salty', 'common', 'cast', '{post}', null, 2, false);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect) values ('ggrare', 'Gg Rare', 'sweet', 'legendary', 'use', '{post}', interval '1 day', 1, false);
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, draws_effect) values
    ('ggsnare', 'Gg Snare', 'salty', 'uncommon', 'set', '{"trigger": {"on": "cast"}}', '{post}', null, false);
  update card_kinds set retired_at = now() where key = 'ggretired';
  perform pg_temp.hand(ann, 'ggbox', 'ggplain', 'ggone', 'ggretired', 'ggrare', 'ggfade');
  perform pg_temp.hand(ann, 'ggbox');
  perform pg_temp.hand(ann, 'ggbox');
  perform pg_temp.hand(bob, 'ggbox', 'ggsnare');
  insert into gg_fix values ('ann', ann), ('bob', bob), ('boss', boss), ('a', a), ('a2', a2), ('b', b), ('t', t);
  insert into wallets (account, balance) values (ann, 600), (bob, 600) on conflict (account) do update set balance = excluded.balance;
end $$;

-- ---- gear_held falls by one at a wrap and rises at an unwrapped; the opener's rises by one at the open ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); boss uuid := pg_temp.fix('boss'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post that is given gear.'); q uuid := tests.post(b, t, 'A post whose gift an admin ends.'); r record; s record; res jsonb; ended jsonb; open_id uuid;
begin
  insert into gear_ledger (account, gear, kind) values (ann, 'gg-stache', 'granted'), (ann, 'gg-stache', 'granted'), (ann, 'gg-stache', 'granted');
  perform pg_temp.expect(pg_temp.gear(ann, 'gg-stache') = 3, 'three granted copies are not three held');
  r := pg_temp.wrap(ann, a, p, 'give', null, 'gg-stache'); perform pg_temp.expect(r.said is null, format('the gear wrap was refused: %s', r.said));
  perform pg_temp.expect(pg_temp.gear(ann, 'gg-stache') = 2, format('gear_held did not fall by one at a wrap: %s', pg_temp.gear(ann, 'gg-stache')));
  perform pg_temp.expect((select (l.gear, l.kind, l.act) from gear_ledger l where l.account = ann and l.kind = 'wrapped') = row('gg-stache'::text, 'wrapped'::text, r.id), 'the wrap has no wrapped row naming the box');
  perform pg_temp.expect((select (g.gear, g.card, g.how) from gift_box g where g.box = r.id) = row('gg-stache'::text, null::text, 'give'::text), 'the box row does not hold the gear to give');
  perform pg_temp.expect(not exists (select 1 from card_ledger l where l.act = r.id and l.card <> 'ggbox'), 'a gear wrap wrote a gift card ledger row');
  perform tests.become(ann);
  perform pg_temp.expect((select (w ->> 'held')::integer from jsonb_array_elements(my_wardrobe()) w where w ->> 'gear' = 'gg-stache') = 2, 'my_wardrobe does not count the wrapped copy out');
  perform tests.unbecome();
  -- The box says nothing of what it holds: its Act's payload carries no gear key.
  perform pg_temp.expect((select a2.payload::text from acts a2 where a2.id = r.id) not like '%gg-stache%', 'the box''s Act names the gear');
  -- The open: the copy goes to the opener's wardrobe, unworn, and the giver's account is not touched.
  res := pg_temp.opened(bob, r.id);
  open_id := (res #>> '{open,id}')::uuid;
  perform pg_temp.expect(res ->> 'did' = 'given' and res -> 'gift' = 'null'::jsonb, format('the open did not say given: %s', res));
  perform pg_temp.expect(pg_temp.gear(bob, 'gg-stache') = 1 and pg_temp.gear(ann, 'gg-stache') = 2, 'the opener''s gear_held did not rise by one, or the giver''s moved');
  perform pg_temp.expect((select (l.gear, l.kind, l.act) from gear_ledger l where l.account = bob) = row('gg-stache'::text, 'given'::text, open_id), 'the opener has no given row naming the open');
  perform pg_temp.expect((select o.payload from acts o where o.id = open_id) = jsonb_build_object('box', r.id, 'did', 'given', 'how', 'give', 'inside', jsonb_build_object('gear', 'gg-stache'), 'gift', null, 'why', null), format('the open Act is %s', (select o.payload from acts o where o.id = open_id)));
  perform pg_temp.expect(not exists (select 1 from gear_worn w where w.gear = 'gg-stache' and w.character = b), 'a given copy arrived worn');
  perform pg_temp.expect(card_ended(r.id), 'an opened box is still up');
  perform pg_temp.expect(pg_temp.coded(format('select open_gift(%L, %L)', bob, r.id)) is not null, 'a given box opened twice');
  -- An admin's end of an unopened gear box returns the copy, unworn: an unwrapped row for the giver naming the end.
  s := pg_temp.wrap(ann, a, q, 'give', null, 'gg-stache'); perform pg_temp.expect(s.said is null, format('the second gear wrap was refused: %s', s.said));
  perform pg_temp.expect(pg_temp.gear(ann, 'gg-stache') = 1, 'the second wrap did not take the copy out');
  perform tests.become(boss);
  ended := reverse_card(s.id);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.gear(ann, 'gg-stache') = 2, 'an admin''s end did not return the copy');
  perform pg_temp.expect((select (l.account, l.gear, l.kind) from gear_ledger l where l.act = (ended ->> 'id')::uuid) = row(ann, 'gg-stache'::text, 'unwrapped'::text), 'the end has no unwrapped row for the giver naming it');
  perform pg_temp.expect(not exists (select 1 from card_ledger l where l.act = (ended ->> 'id')::uuid), 'a gear box''s end wrote a card row');
  perform pg_temp.expect(not exists (select 1 from gear_worn w where w.gear = 'gg-stache' and w.character in (a, b)), 'a returned copy came back worn');
  -- The log reads the caller's own gear moves: the opener's `given` row (gear key, the open Act as its id) and the giver's `unwrapped` row (the end Act); a third account's reads neither.
  perform tests.become(bob);
  perform pg_temp.expect((select count(*) from cosmetic_log_rows(null, 200) c where c.kind = 'given' and c.id = open_id::text and c.item = 'gg-stache') = 1
    and (select count(*) from jsonb_array_elements(log_page(null) -> 'sources' -> 'cosmetics') c where c ->> 'kind' = 'given' and c ->> 'id' = open_id::text and c ->> 'item' = 'gg-stache') = 1
    and not exists (select 1 from cosmetic_log_rows(null, 200) c where c.kind = 'unwrapped'), 'the opener''s cosmetics read does not carry their own given row, or carries the giver''s');
  perform tests.unbecome();
  perform tests.become(ann);
  perform pg_temp.expect((select count(*) from cosmetic_log_rows(null, 200) c where c.kind = 'unwrapped' and c.id = (ended ->> 'id') and c.item = 'gg-stache') = 1
    and (select count(*) from jsonb_array_elements(log_page(null) -> 'sources' -> 'cosmetics') c where c ->> 'kind' = 'unwrapped' and c ->> 'id' = (ended ->> 'id')) = 1
    and not exists (select 1 from cosmetic_log_rows(null, 200) c where c.kind = 'given'), 'the giver''s cosmetics read does not carry their own unwrapped row, or carries the opener''s');
  perform tests.unbecome();
  perform tests.become(pg_temp.fix('cin'));
  perform pg_temp.expect(not exists (select 1 from cosmetic_log_rows(null, 200) c where c.kind in ('given', 'unwrapped')), 'a third account''s cosmetics read carries a gear move');
  perform tests.unbecome();
  perform tests.become_service();
  perform pg_temp.expect(pg_temp.coded(format('select open_gift(%L, %L)', bob, s.id)) = '55000 this present was already opened or ended', 'an ended gear box can be opened');
  perform tests.unbecome();
end $$;

-- ---- A wrap of the one copy a mask wears is refused, in the words ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); a uuid := pg_temp.fix('a'); a2 uuid := pg_temp.fix('a2'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post that is refused the worn hat.'); r record; boxes bigint := (select count(*) from gift_box); rows_before bigint;
begin
  insert into gear_ledger (account, gear, kind) values (ann, 'gg-hat', 'granted');
  rows_before := (select count(*) from gear_ledger);
  perform tests.become_service();
  perform set_outfit(ann, a2, '[{"gear": "gg-hat", "x": 0.5, "y": 0.6, "w": 0.3, "turn": 0, "layer": 0}]');
  perform tests.unbecome();
  r := pg_temp.wrap(ann, a, p, 'give', null, 'gg-hat');
  perform pg_temp.expect(r.said = 'P0001 You hold no free gg-hat', format('a wrap of the worn copy was not refused in the words: %s', r.said));
  perform pg_temp.expect((select count(*) from gift_box) = boxes and (select count(*) from gear_ledger) = rows_before and pg_temp.gear(ann, 'gg-hat') = 1, 'a refused wrap left a box or a gear row');
  perform pg_temp.expect(not exists (select 1 from acts k where k.kind = 'card' and k.target_act_id = p), 'a refused wrap left a box Act');
  -- Taken off, the same copy is free and wraps; the last copy cannot be wrapped twice; a gear is never sprung.
  perform tests.become_service();
  perform set_outfit(ann, a2, '[]');
  perform tests.unbecome();
  r := pg_temp.wrap(ann, a, p, 'give', null, 'gg-hat'); perform pg_temp.expect(r.said is null, format('a free copy was refused: %s', r.said));
  r := pg_temp.wrap(ann, a, tests.post(b, t, 'Another post.'), 'give', null, 'gg-hat');
  perform pg_temp.expect(r.said = 'P0001 You hold no free gg-hat', format('the second wrap of the last copy was not refused: %s', r.said));
  r := pg_temp.wrap(ann, a, tests.post(b, t, 'Yet another post.'), 'spring', null, 'gg-stache');
  perform pg_temp.expect(r.said is not null, 'a gear that is sprung was allowed');
end $$;

-- ---- A card to give: the open writes did given, with how and inside; the opener's hand rises by one at price 0 ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); boss uuid := pg_temp.fix('boss'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post that is given a card.'); q uuid := tests.post(b, t, 'A post whose given card an admin ends.'); r record; s record; res jsonb; open_id uuid; ann_hand integer; bob_hand integer; ended jsonb;
begin
  ann_hand := pg_temp.held(ann, 'ggplain'); bob_hand := pg_temp.held(bob, 'ggplain');
  r := pg_temp.wrap(ann, a, p, 'give', 'ggplain'); perform pg_temp.expect(r.said is null, format('the wrap of a card to give was refused: %s', r.said));
  perform pg_temp.expect(pg_temp.held(ann, 'ggplain') = ann_hand - 1, 'the card did not leave the giver''s hand at the wrap');
  perform pg_temp.expect((select (g.card, g.gear, g.how, g.paid) from gift_box g where g.box = r.id) = row('ggplain'::text, null::text, 'give'::text, 0::bigint), 'the box row does not hold the card to give');
  res := pg_temp.opened(bob, r.id);
  open_id := (res #>> '{open,id}')::uuid;
  perform pg_temp.expect(res ->> 'did' = 'given', format('the open did not say given: %s', res));
  perform pg_temp.expect((select o.payload from acts o where o.id = open_id) = jsonb_build_object('box', r.id, 'did', 'given', 'how', 'give', 'inside', jsonb_build_object('card', 'ggplain'), 'gift', null, 'why', null), format('the open Act is %s', (select o.payload from acts o where o.id = open_id)));
  perform pg_temp.expect(pg_temp.held(bob, 'ggplain') = bob_hand + 1, 'the opener''s hand did not rise by one');
  perform pg_temp.expect((select (l.account, l.card, l.kind, l.price) from card_ledger l where l.act = open_id) = row(bob, 'ggplain'::text, 'given'::text, 0), 'the opener has no given row at price 0 naming the open');
  perform pg_temp.expect(pg_temp.held(ann, 'ggplain') = ann_hand - 1, 'the giver''s hand moved at the open');
  perform pg_temp.expect(not exists (select 1 from acts k where k.kind = 'card' and k.target_act_id = p and k.payload ->> 'card' = 'ggplain'), 'a given card landed on the post');
  -- Any card goes, a Present For You and a card of any rarity or type included; a retired one does not.
  s := pg_temp.wrap(ann, a, tests.post(b, t, 'A post given a Use card.'), 'give', 'ggrare'); perform pg_temp.expect(s.said is null, format('a rare Use card was refused: %s', s.said));
  s := pg_temp.wrap(ann, a, tests.post(b, t, 'A post given a present.'), 'give', 'ggbox'); perform pg_temp.expect(s.said is null, format('a present given was refused: %s', s.said));
  s := pg_temp.wrap(ann, a, tests.post(b, t, 'A post given a retired card.'), 'give', 'ggretired');
  perform pg_temp.expect(s.said = '22023 Gg Retired is out of print, so it can''t be given', format('a retired card was not refused in the words: %s', s.said));
  -- An admin's end of an unopened box returns the card to the giver's hand.
  ann_hand := pg_temp.held(ann, 'ggone');
  s := pg_temp.wrap(ann, a, q, 'give', 'ggone'); perform pg_temp.expect(s.said is null, format('the wrap was refused: %s', s.said));
  perform tests.become(boss);
  ended := reverse_card(s.id);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.held(ann, 'ggone') = ann_hand, 'an admin''s end did not return the given card');
  perform pg_temp.expect((select (l.card, l.kind, l.price) from card_ledger l where l.act = (ended ->> 'id')::uuid) = row('ggone'::text, 'returned'::text, 0), 'the end has no returned row for the card');
end $$;

-- ---- A card that retires between the wrap and the open is still given: retired cards stay in hands (0404) ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post given a card that then retires.'); r record; res jsonb; bob_hand integer;
begin
  r := pg_temp.wrap(ann, a, p, 'give', 'ggfade'); perform pg_temp.expect(r.said is null, format('the wrap of a card to give was refused: %s', r.said));
  update card_kinds set retired_at = now() where key = 'ggfade';
  bob_hand := pg_temp.held(bob, 'ggfade');
  res := pg_temp.opened(bob, r.id);
  perform pg_temp.expect(res ->> 'did' = 'given', format('the open of a card retired since the wrap did not say given: %s', res));
  perform pg_temp.expect(pg_temp.held(bob, 'ggfade') = bob_hand + 1, 'the opener''s hand did not rise by one for a card retired since the wrap');
end $$;

-- ---- An opened gear box cannot be ended ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); boss uuid := pg_temp.fix('boss'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post given gear to keep.'); r record; ann_gear integer; bob_gear integer; rows_before bigint;
begin
  insert into gear_ledger (account, gear, kind) values (ann, 'gg-stache', 'granted'), (ann, 'gg-stache', 'granted');
  r := pg_temp.wrap(ann, a, p, 'give', null, 'gg-stache'); perform pg_temp.expect(r.said is null, format('the gear wrap was refused: %s', r.said));
  perform pg_temp.opened(bob, r.id);
  ann_gear := pg_temp.gear(ann, 'gg-stache'); bob_gear := pg_temp.gear(bob, 'gg-stache'); rows_before := (select count(*) from gear_ledger);
  perform tests.become(boss);
  perform pg_temp.expect(pg_temp.coded(format('select reverse_card(%L)', r.id)) = '55000 that present was already opened', format('an admin ends an opened gear box: %s', pg_temp.coded(format('select reverse_card(%L)', r.id))));
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.gear(ann, 'gg-stache') = ann_gear and pg_temp.gear(bob, 'gg-stache') = bob_gear and (select count(*) from gear_ledger) = rows_before, 'a refused end of an opened gear box moved a copy or wrote a gear row');
end $$;

-- ---- A returned Move's open Act names its card ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post whose present comes back.'); r record; res jsonb; open_id uuid;
begin
  r := pg_temp.wrap(ann, a, p, 'spring', 'ggone'); perform pg_temp.expect(r.said is null, format('the wrap was refused: %s', r.said));
  -- The post's one slot for the gift's card is taken before the open, so the landing is refused and the gift goes back.
  perform tests.become_service();
  perform play_card(ann, 'ggone', a, p, '{}', 0, '');
  perform tests.unbecome();
  res := pg_temp.opened(bob, r.id);
  open_id := (res #>> '{open,id}')::uuid;
  perform pg_temp.expect(res ->> 'did' = 'returned', format('the gift did not go back: %s', res));
  perform pg_temp.expect((select o.payload from acts o where o.id = open_id) = jsonb_build_object('box', r.id, 'did', 'returned', 'how', 'spring', 'inside', jsonb_build_object('card', 'ggone'), 'gift', null, 'why', res ->> 'why'), format('the open Act is %s', (select o.payload from acts o where o.id = open_id)));
  -- A landed spring names its card too.
  r := pg_temp.wrap(ann, a, tests.post(b, t, 'A post whose present lands.'), 'spring', 'ggplain');
  res := pg_temp.opened(bob, r.id);
  perform pg_temp.expect((select o.payload from acts o where o.id = (res #>> '{open,id}')::uuid) = jsonb_build_object('box', r.id, 'did', 'landed', 'how', 'spring', 'inside', jsonb_build_object('card', 'ggplain'), 'gift', res -> 'gift' -> 'id', 'why', null), format('the landed open Act is %s', (select o.payload from acts o where o.id = (res #>> '{open,id}')::uuid)));
end $$;

-- ---- A box a trap catches at the wrap holds nothing ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); boss uuid := pg_temp.fix('boss'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post with a back.'); r record; boxes bigint := (select count(*) from gift_box); before_held integer; rows_before bigint;
begin
  insert into gear_ledger (account, gear, kind) values (ann, 'gg-stache', 'granted');
  before_held := pg_temp.gear(ann, 'gg-stache');
  perform tests.become_service();
  perform set_card(bob, 'ggsnare', b, p, '{}', 0, 'ggbox');
  perform tests.unbecome();
  r := pg_temp.wrap(ann, a, p, 'give', null, 'gg-stache'); perform pg_temp.expect(r.said is null, format('the wrap was refused: %s', r.said));
  perform pg_temp.expect((select payload ? 'caught' from acts where id = r.id), 'the trap did not catch the box');
  perform pg_temp.expect((select count(*) from gift_box) = boxes and pg_temp.gear(ann, 'gg-stache') = before_held, 'a caught gear box held a copy');
  perform pg_temp.expect(not exists (select 1 from gear_ledger l where l.act = r.id), 'a caught gear box wrote a gear row');
  -- An admin's end of the caught box is refused and writes no gear row: the giver's copy never fell, so none comes back.
  rows_before := (select count(*) from gear_ledger);
  perform tests.become(boss);
  perform pg_temp.expect(pg_temp.coded(format('select reverse_card(%L)', r.id)) = '55000 that card was caught by a trap, so it never landed', format('an admin ends a caught gear box: %s', pg_temp.coded(format('select reverse_card(%L)', r.id))));
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.gear(ann, 'gg-stache') = before_held and (select count(*) from gear_ledger) = rows_before and not exists (select 1 from gear_ledger l where l.kind = 'unwrapped' and l.act = r.id), 'ending a caught gear box moved the giver''s copies or wrote a gear row');
end $$;

-- ---- A box holds a card or a gear, never both; a gear is always given ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post for a hand-made box.'); bx uuid;
begin
  bx := tests.act(a, 'card', t, jsonb_build_object('card', 'ggbox', 'message', '', 'config', '{}'::jsonb, 'layer', 1), p);
  perform pg_temp.expect(pg_temp.coded(format($q$insert into gift_box (box, account, card, gear, how, paid) values (%L, %L, 'ggplain', 'gg-stache', 'give', 0)$q$, bx, ann)) like '23514%', 'a box with a card and a gear was allowed');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into gift_box (box, account, gear, how, paid) values (%L, %L, 'gg-stache', 'spring', 0)$q$, bx, ann)) like '23514%', 'a sprung gear was allowed');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into gift_box (box, account, how, paid) values (%L, %L, 'give', 0)$q$, bx, ann)) like '23514%', 'a box with neither a card nor a gear was allowed');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into gift_box (box, account, card, how, paid) values (%L, %L, 'ggplain', 'toss', 0)$q$, bx, ann)) like '23514%', 'a box with an unknown how was allowed');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into gift_box (box, account, card, paid) values (%L, %L, 'ggplain', 0)$q$, bx, ann)) is null, 'a box with a card and no how was refused');
  perform pg_temp.expect((select how from gift_box g where g.box = bx) = 'spring', 'how did not default to spring');
end $$;

-- ---- The new gear rows are append-only, and carry an Act exactly for the three new kinds ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t'); p uuid := tests.post(b, t, 'A post for a hand-made row.'); bx uuid;
begin
  bx := tests.act(a, 'card', t, jsonb_build_object('card', 'ggbox', 'message', '', 'config', '{}'::jsonb, 'layer', 1), p);
  insert into gear_ledger (account, gear, kind, act) values (ann, 'gg-stache', 'wrapped', bx), (ann, 'gg-stache', 'given', bx), (ann, 'gg-stache', 'unwrapped', bx);
  perform pg_temp.expect(pg_temp.coded(format($q$update gear_ledger set gear = 'gg-hat' where act = %L and kind = 'wrapped'$q$, bx)) is not null, 'a wrapped row was updated');
  perform pg_temp.expect(pg_temp.coded(format($q$delete from gear_ledger where act = %L and kind = 'given'$q$, bx)) is not null, 'a given row was deleted');
  perform pg_temp.expect(pg_temp.coded($q$update gear_ledger set act = null where kind = 'unwrapped'$q$) is not null, 'an unwrapped row was updated');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into gear_ledger (account, gear, kind) values (%L, 'gg-stache', 'wrapped')$q$, ann)) like '23514%', 'a wrapped row with no Act was allowed');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into gear_ledger (account, gear, kind, act) values (%L, 'gg-stache', 'granted', %L)$q$, ann, bx)) like '23514%', 'a granted row with an Act was allowed');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into gear_ledger (account, gear, kind, act) values (%L, 'gg-stache', 'sold', %L)$q$, ann, bx)) like '23514%', 'an unknown kind was allowed');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into card_ledger (account, card, kind, price) values (%L, 'ggplain', 'given', 0)$q$, ann)) like '23514%', 'a given card row with no Act was allowed');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into card_ledger (account, card, kind, act, price) values (%L, 'ggplain', 'given', %L, 5)$q$, ann, bx)) like '23514%', 'a given card row at a price was allowed');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into card_ledger (account, card, kind, act, price) values (%L, 'ggplain', 'given', %L, 0)$q$, ann, bx)) is null, 'a given card row at price 0 naming an Act was refused');
end $$;

-- ---- The ledgers and the box stay unreadable to every account but their own ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob');
begin
  perform tests.become(ann);
  perform pg_temp.expect((select count(*) from gift_box) > 0 and (select count(*) from gear_ledger where kind = 'wrapped') > 0, 'the giver cannot read their own boxes and gear rows');
  perform tests.unbecome();
  perform tests.become(bob);
  perform pg_temp.expect((select count(*) from gift_box g where g.account = ann) = 0, 'an account read another''s gift_box rows');
  perform pg_temp.expect((select count(*) from gear_ledger l where l.account = ann) = 0, 'an account read another''s gear rows');
  perform pg_temp.expect((select count(*) from card_ledger l where l.account = ann) = 0, 'an account read another''s card rows');
  perform tests.unbecome();
end $$;

-- ---- The giver's log page names what their own unopened boxes hold, and no one else's does ----
-- Design section 6: "You wrapped {Card} to give in {Box}" and "You wrapped {Gear} in {Box}" from the first minute, so the page carries each of the caller's own boxes' `how` and `card` or `gear` (gift_box, read as the caller by its own policy, by the boxes the page's card rows name).
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post that is wrapped for.'); p2 uuid := tests.post(b, t, 'A second post that is wrapped for.'); r record; s record; doc jsonb; cin uuid := tests.account('gg-cy');
begin
  insert into gear_ledger (account, gear, kind) values (ann, 'gg-hat', 'granted');
  r := pg_temp.wrap(ann, a, p, 'give', null, 'gg-hat'); perform pg_temp.expect(r.said is null, format('the gear wrap was refused: %s', r.said));
  s := pg_temp.wrap(ann, a, p2, 'give', 'ggplain'); perform pg_temp.expect(s.said is null, format('the card wrap was refused: %s', s.said));
  perform tests.become(ann);
  doc := log_page(null);
  perform tests.unbecome();
  perform pg_temp.expect(doc #> '{gives}' is not null and jsonb_typeof(doc -> 'gives') = 'array', format('the giver''s page has no gives list: %s', left(doc::text, 200)));
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(doc -> 'gives') g where g ->> 'box' = r.id::text and g ->> 'how' = 'give' and g ->> 'gear' = 'gg-hat' and g -> 'card' = 'null'::jsonb), format('the giver''s page does not name the gear in their box: %s', doc -> 'gives'));
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(doc -> 'gives') g where g ->> 'box' = s.id::text and g ->> 'how' = 'give' and g ->> 'card' = 'ggplain' and g -> 'gear' = 'null'::jsonb), format('the giver''s page does not name the card to give in their box: %s', doc -> 'gives'));
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(doc -> 'gives') g where not exists (select 1 from gift_box x where x.box = (g ->> 'box')::uuid and x.account = ann)), 'the giver''s page names a box that is not theirs');
  -- The author of the post, and a third account, read a page that carries none of it.
  perform tests.become(bob);
  doc := log_page(null);
  perform tests.unbecome();
  perform pg_temp.expect(jsonb_array_length(coalesce(doc -> 'gives', '[]'::jsonb)) = 0 and doc::text not like '%gg-hat%', format('the author''s page carries a giver''s box: %s', doc -> 'gives'));
  perform tests.become(cin);
  doc := log_page(null);
  perform tests.unbecome();
  perform pg_temp.expect(jsonb_array_length(coalesce(doc -> 'gives', '[]'::jsonb)) = 0 and doc::text not like '%gg-hat%', format('a third account''s page carries a giver''s box: %s', doc -> 'gives'));
end $$;

-- ---- my_gives reads the caller's own boxes alone ----
select tests.unbecome();
do $$
declare ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); n integer;
begin
  perform tests.become(ann);
  select count(*) into n from my_gives where gear = 'gg-hat' and how = 'give';
  perform tests.unbecome();
  perform pg_temp.expect(n >= 1, 'the giver''s my_gives does not name the gear in their box');
  perform tests.become(bob);
  select count(*) into n from my_gives;
  perform tests.unbecome();
  perform pg_temp.expect(n = 0, format('another account reads %s of the giver''s boxes through my_gives', n));
end $$;

-- ---- my_returned_gifts is gone ----
select tests.unbecome();
do $$
begin
  perform pg_temp.expect(not exists (select 1 from pg_proc p where p.proname = 'my_returned_gifts' and p.pronamespace = 'public'::regnamespace), 'my_returned_gifts still exists');
end $$;

-- ---- A card that leaves the game takes a copy a player was given, as it takes one they bought (0404's card_leaves counts through card_row_sign, as card_held does) ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t'); r record; res jsonb; w0 bigint; w1 bigint; k integer;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect) values
    ('ggzw', 'Gg Gone W', 'salty', 'common', 'cast', '{post}', null, 2, false), ('ggzr', 'Gg Gone R', 'salty', 'common', 'cast', '{post}', null, 2, false), ('ggzn', 'Gg Gone N', 'salty', 'common', 'cast', '{post}', null, 2, false);
  perform pg_temp.hand(ann, 'ggzw', 'ggzr');
  -- Bob is given one of each and has bought one of each.
  for k in 1..2 loop
    r := pg_temp.wrap(ann, a, tests.post(b, t, format('A post given a leaving card %s.', k)), 'give', case k when 1 then 'ggzw' else 'ggzr' end); perform pg_temp.expect(r.said is null, format('the wrap was refused: %s', r.said));
    perform pg_temp.opened(bob, r.id);
  end loop;
  insert into card_ledger (account, card, kind, price) values (bob, 'ggzw', 'bought', 0), (bob, 'ggzr', 'bought', 0);
  perform pg_temp.expect(pg_temp.held(bob, 'ggzw') = 2 and pg_temp.held(bob, 'ggzr') = 2, 'bob does not hold a given and a bought copy of each');
  perform pg_temp.expect((select count(*) from card_ledger where account = bob and card = 'ggzw' and kind = 'given') = 1, 'the given copy has no given row');
  set constraints card_ledger_gone_card immediate;
  -- Withdrawn: the given copy is refunded as the bought one is.
  update wallets set balance = 0 where account = bob;
  select coalesce(sum(e.change), 0) into w0 from wallet_events e where e.account = bob and e.kind = 'withdrawal';
  perform card_leaves('ggzw', null, 10);
  select coalesce(sum(e.change), 0) into w1 from wallet_events e where e.account = bob and e.kind = 'withdrawal';
  perform pg_temp.expect(w1 - w0 = 20, format('the given copy was not refunded with the bought one: %s', w1 - w0));
  perform pg_temp.expect((select count(*) from card_ledger where account = bob and card = 'ggzw' and kind = 'withdrawn') = 2, 'bob has not a withdrawn row for each copy');
  perform pg_temp.expect(pg_temp.held(bob, 'ggzw') = 0, format('card_held shows a card that left: %s', pg_temp.held(bob, 'ggzw')));
  -- Renamed: the given copy is renamed out and in, as the bought one is.
  perform card_leaves('ggzr', 'ggzn', null);
  perform pg_temp.expect((select count(*) from card_ledger where account = bob and card = 'ggzr' and kind = 'renamedOut') = 2 and (select count(*) from card_ledger where account = bob and card = 'ggzn' and kind = 'renamedIn') = 2, 'bob has not a renamedOut and a renamedIn for each copy');
  perform pg_temp.expect(pg_temp.held(bob, 'ggzr') = 0 and pg_temp.held(bob, 'ggzn') = 2, format('card_held after the rename: old %s, new %s', pg_temp.held(bob, 'ggzr'), pg_temp.held(bob, 'ggzn')));
end $$;

-- ---- A box whose card leaves the game can still be opened and ended ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); boss uuid := pg_temp.fix('boss'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  c text; ncard text; boxes uuid[]; hows text[] := array['give', 'spring', 'give', 'spring']; i integer; r record; res jsonb; open_id uuid; ledger_before bigint; acts_before bigint; ended jsonb; w0 bigint; w1 bigint; said text; rows_after bigint;
begin
  set constraints card_ledger_gone_card immediate;
  foreach c in array array['ggyw', 'ggyr'] loop
    ncard := case c when 'ggyr' then 'ggyn' else null end;
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect) values (c, 'Gg ' || c, 'salty', 'common', 'cast', '{post}', null, 2, false);
    if ncard is not null then insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect) values (ncard, 'Gg ' || ncard, 'salty', 'common', 'cast', '{post}', null, 2, false); end if;
    perform pg_temp.hand(ann, c, 'ggbox');
    boxes := '{}';
    for i in 1..4 loop
      r := pg_temp.wrap(ann, a, tests.post(b, t, format('A post for %s box %s.', c, i)), hows[i], c); perform pg_temp.expect(r.said is null, format('the %s wrap was refused: %s', hows[i], r.said));
      boxes := boxes || r.id;
    end loop;
    perform pg_temp.expect(pg_temp.held(ann, c) = 2, 'ann does not hold the two copies left over');
    update wallets set balance = 0 where account = ann;
    select coalesce(sum(e.change), 0) into w0 from wallet_events e where e.account = ann and e.kind = 'withdrawal';
    perform card_leaves(c, ncard, case when ncard is null then 10 end);
    select coalesce(sum(e.change), 0) into w1 from wallet_events e where e.account = ann and e.kind = 'withdrawal';
    -- The six copies, the four in boxes among them, are moved once; one row for each, a box's naming the box's Act.
    perform pg_temp.expect(pg_temp.held(ann, c) = 0, format('%s: card_held keeps a card that left: %s', c, pg_temp.held(ann, c)));
    perform pg_temp.expect((select count(*) from card_ledger l where l.account = ann and l.card = c and l.kind = case when ncard is null then 'withdrawn' else 'renamedOut' end and l.act is null) = 2
      -- A renamed card's give boxes keep their copy (the owner's answer on renames: it goes to the opener as the new card), so only the two spring boxes' copies have a row; a withdrawn card refunds all four.
      and (select count(*) from card_ledger l where l.account = ann and l.card = c and l.kind = case when ncard is null then 'withdrawn' else 'renamedOut' end and l.act = any (boxes)) = case when ncard is null then 4 else 2 end, format('%s: the held copies and the boxes'' copies have not the rows they should', c));
    if ncard is null then
      perform pg_temp.expect(w1 - w0 = 60, format('%s: the giver was not refunded for the six copies: %s', c, w1 - w0));
    else
      perform pg_temp.expect((select count(*) from card_ledger l where l.account = ann and l.card = ncard and l.kind = 'renamedIn') = 4 and pg_temp.held(ann, ncard) = 4, format('%s: the giver was not given four renamed copies in hand (the two give boxes keep theirs): %s', c, pg_temp.held(ann, ncard)));
      perform pg_temp.expect(not exists (select 1 from card_ledger l where l.card in (c, ncard) and l.kind in ('renamedOut', 'renamedIn') and l.act = any (array[boxes[1], boxes[3]])), format('%s: card_leaves wrote a row naming a give box', c));
    end if;
    -- The author opens a give box and a spring box: each answers returned with the words, writes no card row and lands nothing.
    for i in 1..2 loop
      ledger_before := (select count(*) from card_ledger); acts_before := (select count(*) from acts where kind = 'card');
      perform tests.become_service();
      begin
        res := open_gift(bob, boxes[i]); said := null;
      exception when others then
        said := sqlstate || ' ' || sqlerrm;
      end;
      perform tests.unbecome();
      perform pg_temp.expect(said is null, format('%s: the author could not open a %s box whose card left: %s', c, hows[i], said));
      open_id := (res #>> '{open,id}')::uuid;
      if ncard is not null and hows[i] = 'give' then
        -- A give box under a rename: the opener is given the new card, the open Act keeps the wrapped key and names the new one.
        perform pg_temp.expect(res ->> 'did' = 'given' and res -> 'why' = 'null'::jsonb and res -> 'gift' = 'null'::jsonb, format('%s: the open of a renamed give box answered %s', c, res));
        perform pg_temp.expect((select o.payload from acts o where o.id = open_id) = jsonb_build_object('box', boxes[i], 'did', 'given', 'how', 'give', 'inside', jsonb_build_object('card', c, 'became', ncard), 'gift', null, 'why', null), format('%s: the open Act is %s', c, (select o.payload from acts o where o.id = open_id)));
        perform pg_temp.expect((select count(*) from card_ledger) = ledger_before + 1 and (select count(*) from card_ledger l where l.account = bob and l.card = ncard and l.kind = 'given' and l.act = open_id and l.price = 0) = 1 and pg_temp.held(bob, ncard) = 1 and pg_temp.held(bob, c) = 0, format('%s: the opener was not given one %s', c, ncard));
        perform pg_temp.expect((select count(*) from acts where kind = 'card') = acts_before, format('%s: the open of a give box wrote a card Act', c));
        continue;
      end if;
      perform pg_temp.expect(res ->> 'did' = 'returned' and res ->> 'why' = 'that card has left the game' and res -> 'gift' = 'null'::jsonb, format('%s: the open answered %s', c, res));
      perform pg_temp.expect((select o.payload from acts o where o.id = open_id) = jsonb_build_object('box', boxes[i], 'did', 'returned', 'how', hows[i], 'inside', jsonb_build_object('card', c), 'gift', null, 'why', 'that card has left the game'), format('%s: the open Act is %s', c, (select o.payload from acts o where o.id = open_id)));
      perform pg_temp.expect((select count(*) from card_ledger) = ledger_before and (select count(*) from acts where kind = 'card') = acts_before, format('%s: the open of a %s box wrote a card row or a card Act', c, hows[i]));
    end loop;
    -- An admin ends the other two: the end is written and no returned row.
    for i in 3..4 loop
      ledger_before := (select count(*) from card_ledger);
      perform tests.become(boss);
      begin
        ended := reverse_card(boxes[i]); said := null;
      exception when others then
        said := sqlstate || ' ' || sqlerrm;
      end;
      perform tests.unbecome();
      perform pg_temp.expect(said is null, format('%s: an admin could not end a %s box whose card left: %s', c, hows[i], said));
      perform pg_temp.expect(exists (select 1 from acts e where e.id = (ended ->> 'id')::uuid and e.kind = 'card_end' and e.target_act_id = boxes[i]), format('%s: the end of a %s box has no card_end', c, hows[i]));
      if ncard is not null and hows[i] = 'give' then
        perform pg_temp.expect((select count(*) from card_ledger) = ledger_before + 1 and (select count(*) from card_ledger l where l.account = ann and l.card = ncard and l.kind = 'returned' and l.act = (ended ->> 'id')::uuid and l.price = 0) = 1, format('%s: the end of a renamed give box did not return one %s to the giver', c, ncard));
      else
        perform pg_temp.expect((select count(*) from card_ledger) = ledger_before, format('%s: the end of a %s box wrote a card row', c, hows[i]));
      end if;
    end loop;
    perform pg_temp.expect(pg_temp.held(ann, c) = 0 and pg_temp.held(ann, coalesce(ncard, c)) = case when ncard is null then 0 else 5 end, format('%s: card_held moved after the opens and ends', c));
    -- Moved once ever: the card left already, so a second move changes nothing.
    rows_after := (select count(*) from card_ledger);
    perform pg_temp.expect(card_leaves(c, ncard, case when ncard is null then 10 end) = 0 and (select count(*) from card_ledger) = rows_after, format('%s: moving a card that left again changed something', c));
  end loop;
end $$;

-- ---- A box already opened, or already ended, when its card leaves is no copy in a box: the giver gets no row and no refund for it ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); boss uuid := pg_temp.fix('boss'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  c text; ncard text; rowkind text; opened_box uuid; ended_box uuid; live_box uuid; r record; w0 bigint; w1 bigint; said text;
begin
  set constraints card_ledger_gone_card immediate;
  foreach c in array array['ggxw', 'ggxr'] loop
    ncard := case c when 'ggxr' then 'ggxn' else null end;
    rowkind := case when ncard is null then 'withdrawn' else 'renamedOut' end;
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect) values (c, 'Gg ' || c, 'salty', 'common', 'cast', '{post}', null, 2, false);
    if ncard is not null then insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect) values (ncard, 'Gg ' || ncard, 'salty', 'common', 'cast', '{post}', null, 2, false); end if;
    perform pg_temp.hand(ann, c, 'ggbox');
    r := pg_temp.wrap(ann, a, tests.post(b, t, format('A post for the %s box that opens first.', c)), 'spring', c); perform pg_temp.expect(r.said is null, format('the spring wrap was refused: %s', r.said)); opened_box := r.id;
    r := pg_temp.wrap(ann, a, tests.post(b, t, format('A post for the %s box that ends first.', c)), 'give', c); perform pg_temp.expect(r.said is null, format('the give wrap was refused: %s', r.said)); ended_box := r.id;
    r := pg_temp.wrap(ann, a, tests.post(b, t, format('A post for the %s box that waits.', c)), 'give', c); perform pg_temp.expect(r.said is null, format('the waiting wrap was refused: %s', r.said)); live_box := r.id;
    perform pg_temp.expect((pg_temp.opened(bob, opened_box) ->> 'did') = 'landed', format('%s: the spring box did not land', c));
    perform tests.become(boss);
    perform reverse_card(ended_box);
    perform tests.unbecome();
    -- Three copies are left in hand and the ended box's copy came back: four held, and the waiting box's copy is the fifth.
    perform pg_temp.expect(pg_temp.held(ann, c) = 4, format('%s: ann holds %s after the open and the end', c, pg_temp.held(ann, c)));
    update wallets set balance = 0 where account = ann;
    select coalesce(sum(e.change), 0) into w0 from wallet_events e where e.account = ann and e.kind = 'withdrawal';
    perform card_leaves(c, ncard, case when ncard is null then 10 end);
    select coalesce(sum(e.change), 0) into w1 from wallet_events e where e.account = ann and e.kind = 'withdrawal';
    perform pg_temp.expect((select count(*) from card_ledger l where l.account = ann and l.card = c and l.kind = rowkind and l.act = any (array[opened_box, ended_box])) = 0, format('%s: the giver has a row for a box that was opened or ended', c));
    perform pg_temp.expect((select count(*) from card_ledger l where l.account = ann and l.card = c and l.kind = rowkind and l.act = live_box) = case when ncard is null then 1 else 0 end, format('%s: the waiting give box has not the rows it should', c));
    perform pg_temp.expect((select count(*) from card_ledger l where l.account = ann and l.card = c and l.kind = rowkind) = case when ncard is null then 5 else 4 end, format('%s: the giver has not the moved copies they should', c));
    if ncard is null then
      perform pg_temp.expect(w1 - w0 = 50, format('%s: the giver was refunded for a box that was opened or ended: %s', c, w1 - w0));
    else
      perform pg_temp.expect(pg_temp.held(ann, ncard) = 4, format('%s: the giver holds %s renamed copies, not four (the waiting give box keeps its copy)', c, pg_temp.held(ann, ncard)));
    end if;
  end loop;
end $$;

-- ---- The gift's own price comes back when a box's card has left: one refund, ref the open ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  r record; res jsonb; open_id uuid; refunds integer; amount bigint; refs uuid;
begin
  set constraints card_ledger_gone_card immediate;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect) values ('ggvw', 'Gg Paid', 'salty', 'common', 'cast', '{post}', null, 2, false);
  perform pg_temp.hand(ann, 'ggvw', 'ggbox');
  r := pg_temp.wrap(ann, a, tests.post(b, t, 'A post for a paid spring box.'), 'spring', 'ggvw', null, 'ggbox', 40); perform pg_temp.expect(r.said is null, format('the paid wrap was refused: %s', r.said));
  perform pg_temp.expect((select g.paid from gift_box g where g.box = r.id) = 40, 'the box does not hold a gift that cost 40');
  perform card_leaves('ggvw', null, 10);
  res := pg_temp.opened(bob, r.id); open_id := (res #>> '{open,id}')::uuid;
  perform pg_temp.expect(res ->> 'did' = 'returned' and res ->> 'why' = 'that card has left the game', format('the paid open answered %s', res));
  select count(*), coalesce(sum(e.change), 0) into refunds, amount from wallet_events e where e.account = ann and e.kind = 'refund' and e.ref = open_id;
  perform pg_temp.expect(refunds = 1 and amount = 40, format('the paid open made %s refunds of %s, not one of 40', refunds, amount));
  perform pg_temp.expect((select count(*) from wallet_events e where e.account = ann and e.kind = 'refund' and e.change = 40) = 1, 'the refund of 40 is not the only one');
end $$;

-- ---- A give box whose card is renamed gives the new card at the open; a rename after a rename gives the last; a card renamed and then withdrawn refunds the giver and the box opens returned ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  r record; box_a uuid; box_w uuid; box_s uuid; res jsonb; w0 bigint; w1 bigint; said text; before_n bigint;
begin
  set constraints card_ledger_gone_card immediate;
  -- A chain of renames: gcA to gcB to gcC; the box on gcA gives gcC.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect) values
    ('gca', 'Gg A', 'salty', 'common', 'cast', '{post}', null, 2, false), ('gcb', 'Gg B', 'salty', 'common', 'cast', '{post}', null, 2, false), ('gcc', 'Gg C', 'salty', 'common', 'cast', '{post}', null, 2, false),
    ('gcw', 'Gg W', 'salty', 'common', 'cast', '{post}', null, 2, false);
  perform pg_temp.hand(ann, 'gca', 'ggbox');
  r := pg_temp.wrap(ann, a, tests.post(b, t, 'A post for the chain box.'), 'give', 'gca'); perform pg_temp.expect(r.said is null, format('the chain wrap was refused: %s', r.said)); box_a := r.id;
  perform card_leaves('gca', 'gcb', null);
  perform card_leaves('gcb', 'gcc', null);
  res := pg_temp.opened(bob, box_a);
  perform pg_temp.expect(res ->> 'did' = 'given' and (select o.payload -> 'inside' from acts o where o.id = (res #>> '{open,id}')::uuid) = jsonb_build_object('card', 'gca', 'became', 'gcc'), format('the chain open answered %s', res));
  perform pg_temp.expect(pg_temp.held(bob, 'gcc') = 1 and pg_temp.held(bob, 'gca') = 0 and pg_temp.held(bob, 'gcb') = 0, 'the chain open did not give one gcc');
  -- A rename and then a withdrawal of the new card: the give box's copy is refunded to the giver at the withdrawal, and the open answers returned.
  perform pg_temp.hand(ann, 'gcw', 'ggbox');
  r := pg_temp.wrap(ann, a, tests.post(b, t, 'A post for the withdrawn chain box.'), 'give', 'gcw'); perform pg_temp.expect(r.said is null, format('the withdrawn chain wrap was refused: %s', r.said)); box_w := r.id;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect) values ('gcx', 'Gg X', 'salty', 'common', 'cast', '{post}', null, 2, false);
  perform card_leaves('gcw', 'gcx', null);
  perform pg_temp.expect(not exists (select 1 from card_ledger l where l.act = box_w and l.kind in ('renamedOut', 'renamedIn', 'withdrawn')), 'the rename wrote a row for the give box');
  update wallets set balance = 0 where account = ann;
  select coalesce(sum(e.change), 0) into w0 from wallet_events e where e.account = ann and e.kind = 'withdrawal';
  perform card_leaves('gcx', null, 10);
  select coalesce(sum(e.change), 0) into w1 from wallet_events e where e.account = ann and e.kind = 'withdrawal';
  perform pg_temp.expect(w1 - w0 = 60, format('the withdrawal refunded %s, not 60 (five copies in hand and the give box''s, at 10 each)', w1 - w0));
  perform pg_temp.expect((select count(*) from card_ledger l where l.account = ann and l.card = 'gcx' and l.kind = 'withdrawn' and l.act = box_w) = 1, 'the withdrawal wrote no row for the renamed give box');
  res := pg_temp.opened(bob, box_w);
  perform pg_temp.expect(res ->> 'did' = 'returned' and res ->> 'why' = 'that card has left the game' and pg_temp.held(bob, 'gcx') = 0, format('the withdrawn chain open answered %s', res));
end $$;
