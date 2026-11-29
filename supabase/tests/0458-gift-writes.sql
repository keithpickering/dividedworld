-- A present holds a card that writes (supabase/migrations/0458_gift_writes.sql; docs/plans/2026-11-27-season-two-cards-plan.md, Task 12; the owner's answer on #1274: the giver pays the write at the wrap, a calculated risk).
--   * the wrap of a card that writes: the old voice must be on; the tokens are bought at the wrap (1 to 2,000) and kept in gift_box.tokens; the price of the write is the gift's own price, charged with the box's; nothing about the gift is
--     in the box's Act.
--   * the open lands the gift carrying the tokens the wrap bought, so its write is queued and the worker is handed the tokens; the open charges nothing.
--   * a box never opened, or ended by an admin, returns the card and refunds none of the write's price.
--   * a voice turned off since the wrap returns the gift at the open, with the old voice's own words, and the gift's own price (the write's included, never the box's) is refunded once, as a refund in the wallet's events and the return's ledger row (the owner's answer on #1280).
--   * a write that fails after the gift landed is refunded as any failed write is: the giver's card and the gift's own price come back, once, and the box's price does not.
-- The cards are this file's own (gw...).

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

-- A wrap as the Edge Function makes it: the box (150) and the gift's own price (70 for a writer), with the tokens the writer bought.
create function pg_temp.wrap(who uuid, through uuid, target uuid, gift text, gift_price integer, gift_tokens integer default null, out id uuid, out said text) language plpgsql as $$
begin
  update wallets set balance = 600 where account = who;
  perform tests.become_service();
  begin
    id := (play_card(who, 'gwbox', through, target, '{}', 150 + gift_price, '', 'post', null, null, null, null, '{}', null, gift, '{}', gift_price, gift_tokens) ->> 'id')::uuid;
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
create function pg_temp.balance(who uuid) returns integer language sql as $$ select balance::integer from wallets where account = who $$;

create temp table gw_fix (label text primary key, id uuid not null);
create function pg_temp.fix(l text) returns uuid language sql as $$ select id from gw_fix where label = l $$;

select tests.unbecome();
do $$
declare
  ann uuid := tests.account('gw-ann'); bob uuid := tests.account('gw-bob'); boss uuid := tests.account('gw-admin');
  a uuid := tests.character(ann, 'Gw Ann'); b uuid := tests.character(bob, 'Gw Bob'); t uuid := tests.thread('Gw thread');
begin
  insert into admins (account) values (boss);
  insert into settings (key, value) values ('postEffects', '2'), ('oldVoice', 'true') on conflict (key) do update set value = excluded.value;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect, wraps) values ('gwbox', 'Gw Present', 'sweet', 'uncommon', 'cast', '{post}', null, 1, true, true);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect, writes) values ('gwwrite', 'Gw Write', 'salty', 'common', 'cast', '{post}', null, 1, false, true);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect) values ('gwplain', 'Gw Plain', 'salty', 'common', 'cast', '{post}', null, 2, false);
  perform pg_temp.hand(ann, 'gwbox', 'gwwrite', 'gwplain');
  insert into wallets (account, balance) values (ann, 600), (bob, 600) on conflict (account) do update set balance = excluded.balance;
  insert into gw_fix values ('ann', ann), ('bob', bob), ('boss', boss), ('a', a), ('b', b), ('t', t);
end $$;

-- ---- The catalog ----
select tests.unbecome();
do $$
begin
  perform pg_temp.expect(exists (select 1 from information_schema.columns where table_name = 'gift_box' and column_name = 'tokens' and is_nullable = 'YES'), 'gift_box has no tokens column');
  perform pg_temp.expect(pg_temp.coded('insert into gift_box (box, account, card, paid, tokens) values (gen_random_uuid(), null, ''gwwrite'', 0, 0)') is not null, 'tokens 0 was taken');
end $$;

-- ---- The wrap: the old voice, the tokens' bounds, what is charged and kept ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post that gets a writing present.'); r record; payload jsonb; before_boxes bigint := (select count(*) from gift_box);
begin
  update settings set value = 'false' where key = 'oldVoice';
  r := pg_temp.wrap(ann, a, p, 'gwwrite', 70, 40);
  perform pg_temp.expect(r.said = '55000 The old voice isn''t running on this forum, so this card can''t be played.', format('a writing gift with the old voice off: %s', r.said));
  update settings set value = 'true' where key = 'oldVoice';
  r := pg_temp.wrap(ann, a, p, 'gwwrite', 70);
  perform pg_temp.expect(r.said = '22023 a card that writes buys between 1 and 2,000 tokens', format('no tokens: %s', r.said));
  r := pg_temp.wrap(ann, a, p, 'gwwrite', 70, 2001);
  perform pg_temp.expect(r.said = '22023 a card that writes buys between 1 and 2,000 tokens', format('too many tokens: %s', r.said));
  r := pg_temp.wrap(ann, a, p, 'gwplain', 0, 40);
  perform pg_temp.expect(r.said = '22023 only a card that writes buys tokens', format('tokens for a gift that writes nothing: %s', r.said));
  perform pg_temp.expect(pg_temp.balance(ann) = 600 and (select count(*) from gift_box) = before_boxes and pg_temp.held(ann, 'gwwrite') = 6 and pg_temp.held(ann, 'gwbox') = 6, 'a refused wrap charged or kept something');
  r := pg_temp.wrap(ann, a, p, 'gwwrite', 70, 40);
  perform pg_temp.expect(r.said is null, format('the wrap was refused: %s', r.said));
  insert into gw_fix values ('p', p), ('box', r.id);
  perform pg_temp.expect(pg_temp.balance(ann) = 600 - 220, format('the wrap did not charge the box and the write: %s', pg_temp.balance(ann)));
  perform pg_temp.expect(pg_temp.held(ann, 'gwwrite') = 5 and pg_temp.held(ann, 'gwbox') = 5, 'both cards did not leave the hand');
  perform pg_temp.expect((select (g.card, g.paid, g.tokens) from gift_box g where g.box = r.id) = row('gwwrite'::text, 70::bigint, 40), 'gift_box does not hold the write''s price and tokens');
  perform pg_temp.expect((select array_agg((l.card, l.price)::text order by l.card) from card_ledger l where l.act = r.id and l.kind = 'played') = array['(gwbox,150)', '(gwwrite,70)'], 'the ledger does not say what each card cost');
  select a2.payload into payload from acts a2 where a2.id = r.id;
  perform pg_temp.expect(payload = jsonb_build_object('card', 'gwbox', 'message', '', 'config', '{}'::jsonb, 'layer', 1), format('the box''s payload names the gift or its tokens: %s', payload));
  perform pg_temp.expect(not exists (select 1 from card_writes w where w.post = p), 'a write was queued for a box');
  perform pg_temp.expect(pg_temp.coded('update gift_box set tokens = 1 where true') is not null, 'gift_box.tokens was edited');
end $$;

-- ---- The open lands the write with the tokens the wrap bought, and charges nothing ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); p uuid := pg_temp.fix('p'); bx uuid := pg_temp.fix('box'); res jsonb; gift uuid; claimed jsonb; before_balance integer := pg_temp.balance(ann);
begin
  update settings set value = '"x"'::jsonb where false;
  res := pg_temp.opened(bob, bx);
  perform pg_temp.expect(res ->> 'did' = 'landed', format('the open did not land: %s', res));
  gift := (res #>> '{gift,id}')::uuid;
  perform pg_temp.expect((select (k.payload ->> 'tokens')::integer from acts k where k.id = gift) = 40, 'the gift''s Act does not carry the tokens the wrap bought');
  perform pg_temp.expect(exists (select 1 from card_writes w where w.play = gift and w.post = p), 'the gift''s write was not queued');
  perform tests.become_service();
  claimed := claim_card_writes(10, p);
  perform tests.unbecome();
  perform pg_temp.expect(claimed -> 0 ->> 'play' = gift::text and (claimed -> 0 ->> 'tokens')::integer = 40 and claimed -> 0 ->> 'card' = 'gwwrite', format('the worker is not handed the write with its tokens: %s', claimed));
  perform pg_temp.expect(pg_temp.balance(ann) = before_balance, 'the open charged the giver');
  insert into gw_fix values ('gift', gift);
end $$;

-- ---- A write that fails after the gift landed is refunded as any failed write is: the card and the gift's own price, once; never the box's ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); p uuid := pg_temp.fix('p'); gift uuid := pg_temp.fix('gift'); done jsonb; again jsonb; balance_before integer := pg_temp.balance(ann); hand integer := pg_temp.held(ann, 'gwwrite');
begin
  perform tests.become_service();
  done := finish_card_write(gift, p, null, 'unreachable');
  again := finish_card_write(gift, p, null, 'unreachable');
  perform tests.unbecome();
  perform pg_temp.expect((done -> 'refund' ->> 'refunded')::boolean and (done -> 'refund' ->> 'amount')::integer = 70, format('the failed write was not refunded the write''s price: %s', done));
  perform pg_temp.expect(pg_temp.balance(ann) = balance_before + 70, format('the giver''s wallet is %s, not the gift''s price back', pg_temp.balance(ann)));
  perform pg_temp.expect(pg_temp.held(ann, 'gwwrite') = hand + 1, 'the gift''s card did not come back');
  perform pg_temp.expect((select (l.card, l.kind, l.price) from card_ledger l where l.act = gift and l.kind = 'returned') = row('gwwrite'::text, 'returned'::text, 70), 'the return is not in the giver''s ledger at the write''s price');
  perform pg_temp.expect(coalesce((again -> 'refund' ->> 'refunded')::boolean, false) is not true and pg_temp.balance(ann) = balance_before + 70, 'a second failure refunded again');
end $$;

-- ---- A box never opened, or ended by an admin, refunds nothing of the write ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); boss uuid := pg_temp.fix('boss'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post whose present an admin ends.'); r record; hand integer; ended jsonb; paid integer;
begin
  r := pg_temp.wrap(ann, a, p, 'gwwrite', 70, 40); perform pg_temp.expect(r.said is null, format('the wrap was refused: %s', r.said));
  hand := pg_temp.held(ann, 'gwwrite'); paid := pg_temp.balance(ann);
  perform tests.become(boss);
  ended := reverse_card(r.id);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.held(ann, 'gwwrite') = hand + 1, 'an admin''s end did not return the gift''s card');
  perform pg_temp.expect(pg_temp.balance(ann) = paid, 'an admin''s end refunded the write''s Aura');
  perform pg_temp.expect(not exists (select 1 from card_writes w where w.post = p) and not exists (select 1 from card_write_refunds w join acts k on k.id = w.play where k.target_act_id = p), 'a write was queued or refunded for an unopened box');
end $$;

-- ---- A voice turned off since the wrap returns the gift at the open, in the voice's own words; the gift's price comes back ----
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post opened after the voice went quiet.'); r record; res jsonb; hand integer; paid integer; open_id uuid;
begin
  r := pg_temp.wrap(ann, a, p, 'gwwrite', 70, 40); perform pg_temp.expect(r.said is null, format('the wrap was refused: %s', r.said));
  hand := pg_temp.held(ann, 'gwwrite'); paid := pg_temp.balance(ann);
  update settings set value = 'false' where key = 'oldVoice';
  res := pg_temp.opened(bob, r.id);
  update settings set value = 'true' where key = 'oldVoice';
  open_id := (res #>> '{open,id}')::uuid;
  perform pg_temp.expect(res ->> 'did' = 'returned' and res ->> 'why' = 'The old voice isn''t running on this forum, so this card can''t be played.', format('the open did not return the gift with the voice''s words: %s', res));
  perform pg_temp.expect(pg_temp.held(ann, 'gwwrite') = hand + 1, 'the returned gift did not come back to the hand');
  perform pg_temp.expect(pg_temp.balance(ann) = paid + 70, format('a returned writing gift did not refund the gift''s price (and only it): %s from %s', pg_temp.balance(ann), paid));
  perform pg_temp.expect((select count(*) from wallet_events e where e.kind = 'refund' and e.ref = open_id and e.change = 70) = 1, 'the refund is not one refund event naming the open');
  perform pg_temp.expect((select (l.card, l.kind, l.price) from card_ledger l where l.act = open_id) = row('gwwrite'::text, 'returned'::text, 70), 'the return is not in the ledger at the gift''s price');
  perform pg_temp.expect(not exists (select 1 from acts k where k.kind = 'card' and k.target_act_id = p and k.payload ->> 'card' = 'gwwrite') and not exists (select 1 from card_writes w where w.post = p), 'a returned gift left a play or a write');
  perform pg_temp.expect((select o.payload from acts o where o.id = open_id) = jsonb_build_object('box', r.id, 'did', 'returned', 'gift', null, 'why', res ->> 'why'), 'the open Act does not say why');
end $$;

-- ---- The card of a returned gift reaches the post's author alone, and only once the open has sent it back (#1288's neighbor: the owner's "name the item") ----
-- The open Act is public and holds gift: null; gift_box is the giver's alone. my_returned_gifts is the one path that names the card to the author, for a box the caller's own character's post holds whose open returned it.
select tests.unbecome();
do $$
declare
  ann uuid := pg_temp.fix('ann'); bob uuid := pg_temp.fix('bob'); cy uuid := tests.account('gw-cy'); a uuid := pg_temp.fix('a'); b uuid := pg_temp.fix('b'); t uuid := pg_temp.fix('t');
  p uuid := tests.post(b, t, 'A post whose present comes back, and one that waits.'); q uuid := tests.post(b, t, 'A post whose present lands.'); shut record; back record; landed record; res jsonb; found text[]; boxes uuid[];
begin
  back := pg_temp.wrap(ann, a, p, 'gwwrite', 70, 40); perform pg_temp.expect(back.said is null, format('the wrap was refused: %s', back.said));
  landed := pg_temp.wrap(ann, a, q, 'gwplain', 0); perform pg_temp.expect(landed.said is null, format('the wrap was refused: %s', landed.said));
  shut := pg_temp.wrap(ann, a, tests.post(b, t, 'A post whose present stays shut.'), 'gwplain', 0); perform pg_temp.expect(shut.said is null, format('the wrap was refused: %s', shut.said));
  boxes := array[back.id, landed.id, shut.id];
  -- Before any open: nobody reads a card, the author included.
  perform tests.become(bob);
  perform pg_temp.expect((select count(*) from my_returned_gifts(boxes)) = 0, 'the author read a gift before opening the box');
  perform tests.unbecome();
  update settings set value = 'false' where key = 'oldVoice';
  res := pg_temp.opened(bob, back.id);
  update settings set value = 'true' where key = 'oldVoice';
  perform pg_temp.expect(res ->> 'did' = 'returned', format('the gift did not go back: %s', res));
  res := pg_temp.opened(bob, landed.id);
  perform pg_temp.expect(res ->> 'did' = 'landed', format('the gift did not land: %s', res));
  -- The author reads the card of the returned box and no other.
  perform tests.become(bob);
  select array_agg(r.box::text || ':' || r.card order by r.box) into found from my_returned_gifts(boxes) r;
  perform tests.unbecome();
  perform pg_temp.expect(found = array[back.id::text || ':gwwrite'], format('the author did not read exactly the returned gift: %s', found));
  -- Nobody else does: not the giver (who reads their own gift_box instead), not a stranger.
  perform tests.become(ann);
  perform pg_temp.expect((select count(*) from my_returned_gifts(boxes)) = 0, 'the giver read a gift through the author''s function');
  perform pg_temp.expect((select g.card from gift_box g where g.box = back.id) = 'gwwrite', 'the giver cannot read their own gift_box row');
  perform tests.unbecome();
  perform tests.become(cy);
  perform pg_temp.expect((select count(*) from my_returned_gifts(boxes)) = 0, 'a stranger read a returned gift');
  perform pg_temp.expect((select count(*) from gift_box g where g.box = back.id) = 0, 'a stranger read a gift_box row');
  perform tests.unbecome();
  -- The open Act and the public projection still hold no card.
  perform pg_temp.expect(not exists (select 1 from acts o where o.kind = 'open_gift' and o.target_act_id = back.id and o.payload::text like '%gwwrite%'), 'the open Act names the card');
  perform pg_temp.expect(pg_temp.coded('select my_returned_gifts(array[gen_random_uuid()])') is null, 'a read of an unknown box failed');
  perform tests.become_anon();
  perform pg_temp.expect(pg_temp.coded('select * from my_returned_gifts(array[gen_random_uuid()])') is not null, 'a visitor called my_returned_gifts');
  perform tests.unbecome();
end $$;
