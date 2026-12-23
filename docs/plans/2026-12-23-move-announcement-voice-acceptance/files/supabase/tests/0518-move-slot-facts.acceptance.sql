-- A machine move's slot has a name and a price (the move announcement voice plan, Task 1).
--
-- 1. system_line_fill fills {slotName}, for a move kind that derives it, in the kind's words and in the template: the slot's card's name; for a slot that sells a pack, the pack's name from the setting
--    packNames, or its key where the setting has none; "a slot" where params.slot is no slot of the machine or no uuid. A null template answers the kind's words, filled.
-- 2. write_staff_act gives a reprice's and a flash sale's Act `slotPrice` {was, price}, in hundredths, where params.slot is a slot; no other kind, and a slot that is not there, has the key.
-- 3. move_slots(items) answers {key, card, pack, was, price} for an `act` that is a landed pull, reprice or flash sale (was and price from the Act's slotPrice), and for a `slot` when the caller is an admin;
--    anything else adds nothing; only the first 50 items are read; the answer for an act is the same for every signed-in caller; anon cannot call it.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

-- ---- 0. The world: a Boss, two cards, a named pack and an unnamed one, and a slot for each ----
do $$
begin
  perform seed_instance(jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24,
      'packNames', jsonb_build_object('ms-pack', 'Fancy Pack'),
      'systemMoveWords', jsonb_build_object(
        'pullSlot', 'the pulling of {slotName} from the machine', 'repriceSlot', 'the repricing of {slotName} at the machine',
        'flashSale', 'a flash sale on {slotName} at the machine', 'renameBoard', 'the renaming of a board')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'ms-boss',
      'staff', jsonb_build_array(jsonb_build_object('key', 'ms-boss', 'name', 'Slot Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', '[]'::jsonb,
      'moves', jsonb_build_array(
        jsonb_build_object('key', 'pullSlot', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss'), 'derived', jsonb_build_array('slotName')),
        jsonb_build_object('key', 'repriceSlot', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss'), 'derived', jsonb_build_array('slotName')),
        jsonb_build_object('key', 'flashSale', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss'), 'derived', jsonb_build_array('slotName')),
        jsonb_build_object('key', 'renameBoard', 'structural', true, 'shapesBoard', true, 'offices', jsonb_build_array('boss'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard')))));

  insert into card_kinds (key, name, alignment, rarity) values ('ms-a', 'Card A', 'sweet', 'common'), ('ms-b', 'Card B', 'salty', 'common'), ('ms-c', 'Card C', 'salty', 'common'), ('ms-d', 'Card D', 'sweet', 'common');
  insert into pack_kinds (key, pulls, leaves) values ('ms-pack', '[{"weights": {"common": 1}}]', '{}'), ('ms-plain', '[{"weights": {"common": 1}}]', '{}');
  insert into machine_slots (position, card, availability, price) values
    (9201, 'ms-a', 'onSale', 100), (9202, 'ms-b', 'onSale', 101), (9203, 'ms-c', 'hidden', 300), (9204, 'ms-d', 'onSale', 4);
  insert into machine_slots (position, pack, availability, price) values (9210, 'ms-pack', 'onSale', 300), (9211, 'ms-plain', 'onSale', 200);

  create temp table w (name text primary key, id uuid not null);
  insert into w select 'A', id from machine_slots where card = 'ms-a';
  insert into w select 'B', id from machine_slots where card = 'ms-b';
  insert into w select 'C', id from machine_slots where card = 'ms-c';
  insert into w select 'D', id from machine_slots where card = 'ms-d';
  insert into w select 'pack', id from machine_slots where pack = 'ms-pack';
  insert into w select 'plain', id from machine_slots where pack = 'ms-plain';
  insert into w values ('none', gen_random_uuid());
  insert into w select 'ann', tests.account('ms-ann');
  insert into w select 'bob', tests.account('ms-bob');
  insert into w select 'admin', tests.account('ms-admin');
  insert into admins (account) select id from w where name = 'admin';
  grant select on w to public;
end $$;

create function pg_temp.id(name text) returns uuid language sql as $$ select id from w where w.name = $1 $$;
create function pg_temp.fill(template text, kind text, params jsonb) returns text language sql as $$
  select system_line_fill(template, kind, params, 'ms-boss')
$$;
create function pg_temp.slot(name text) returns jsonb language sql as $$ select jsonb_build_object('slot', pg_temp.id(name)) $$;
create function pg_temp.sysboard_thread(title text) returns uuid language sql as $$
  insert into threads (board, title) select id, title from boards where is_system returning id
$$;
-- A move as the tick writes it.
create function pg_temp.move(kind text, params jsonb) returns uuid language plpgsql as $$
begin
  return (write_staff_act('ms-boss', 'move', pg_temp.sysboard_thread(kind), null, jsonb_build_object('kind', kind, 'body', 'Landed.', 'params', params)) ->> 'id')::uuid;
end $$;
create function pg_temp.payload(act uuid) returns jsonb language sql as $$ select a.payload from acts a where a.id = act $$;
create function pg_temp.act(act uuid) returns jsonb language sql as $$ select jsonb_build_object('act', act) $$;
create function pg_temp.answer(key uuid, card text, pack text, was integer, price integer) returns jsonb language sql as $$
  select jsonb_build_object('key', key, 'card', card, 'pack', pack, 'was', was, 'price', price)
$$;

-- ---- 1. The words ----
do $$
declare
  got text;
begin
  got := pg_temp.fill(null, 'pullSlot', pg_temp.slot('A'));
  perform pg_temp.expect(got = 'the pulling of Card A from the machine', 'a null template answers the kind''s words with the card''s name, not: ' || coalesce(got, 'null'));
  got := pg_temp.fill('Look: {slotName}! That was {move}.', 'repriceSlot', pg_temp.slot('B') || '{"percent": 50}');
  perform pg_temp.expect(got = 'Look: Card B! That was the repricing of Card B at the machine.', 'the template and {move} hold the card''s name: ' || coalesce(got, 'null'));
  got := pg_temp.fill(null, 'flashSale', pg_temp.slot('pack') || '{"hours": 24}');
  perform pg_temp.expect(got = 'a flash sale on Fancy Pack at the machine', 'a slot that sells a named pack: ' || coalesce(got, 'null'));
  got := pg_temp.fill('{slotName}', 'flashSale', pg_temp.slot('plain'));
  perform pg_temp.expect(got = 'ms-plain', 'a pack packNames has no name for is said by its key: ' || coalesce(got, 'null'));
  got := pg_temp.fill(null, 'pullSlot', pg_temp.slot('none'));
  perform pg_temp.expect(got = 'the pulling of a slot from the machine', 'a uuid that is no slot: ' || coalesce(got, 'null'));
  got := pg_temp.fill('{slotName}', 'pullSlot', '{"slot": "not-a-uuid"}');
  perform pg_temp.expect(got = 'a slot', 'a slot that is no uuid: ' || coalesce(got, 'null'));
  got := pg_temp.fill('{slotName}', 'pullSlot', '{}');
  perform pg_temp.expect(got = 'a slot', 'params with no slot: ' || coalesce(got, 'null'));
  -- With no packNames setting at all the pack is said by its key.
  delete from settings where key = 'packNames';
  got := pg_temp.fill('{slotName}', 'flashSale', pg_temp.slot('pack'));
  perform pg_temp.expect(got = 'ms-pack', 'a pack with no packNames setting: ' || coalesce(got, 'null'));
  insert into settings (key, value) values ('packNames', '{"ms-pack": "Fancy Pack"}');
end $$;

-- ---- 2. The price on the Act, and 3. what move_slots answers ----
do $$
declare
  flash uuid;
  half uuid;
  uneven uuid;
  floor uuid;
  boxed uuid;
  pull uuid;
  missing uuid;
  renamed uuid;
  posted uuid;
  got jsonb;
  want jsonb;
  junk jsonb;
  asked jsonb;
begin
  flash := pg_temp.move('flashSale', pg_temp.slot('C') || '{"hours": 24}');
  half := pg_temp.move('repriceSlot', pg_temp.slot('A') || '{"percent": 50}');
  uneven := pg_temp.move('repriceSlot', pg_temp.slot('B') || '{"percent": 65}');
  floor := pg_temp.move('repriceSlot', pg_temp.slot('D') || '{"percent": 10}');
  boxed := pg_temp.move('repriceSlot', pg_temp.slot('pack') || '{"percent": 150}');
  pull := pg_temp.move('pullSlot', pg_temp.slot('A'));
  missing := pg_temp.move('repriceSlot', pg_temp.slot('none') || '{"percent": 50}');
  renamed := pg_temp.move('renameBoard', pg_temp.slot('A') || '{"name": "Elsewhere"}');
  posted := tests.post(tests.character(pg_temp.id('ann'), 'Ms Ann'), tests.thread('Talk'));

  got := pg_temp.payload(half) -> 'slotPrice';
  perform pg_temp.expect(got = '{"was": 100, "price": 50}', '100 at 50 percent: ' || coalesce(got::text, 'no slotPrice'));
  got := pg_temp.payload(flash) -> 'slotPrice';
  perform pg_temp.expect(got = '{"was": 300, "price": 300}', 'a flash sale''s price is what it was: ' || coalesce(got::text, 'no slotPrice'));
  got := pg_temp.payload(uneven) -> 'slotPrice';
  perform pg_temp.expect(got = '{"was": 101, "price": 66}', '101 at 65 percent is rounded: ' || coalesce(got::text, 'no slotPrice'));
  got := pg_temp.payload(floor) -> 'slotPrice';
  perform pg_temp.expect(got = '{"was": 4, "price": 1}', 'a price is at least 1: ' || coalesce(got::text, 'no slotPrice'));
  got := pg_temp.payload(boxed) -> 'slotPrice';
  perform pg_temp.expect(got = '{"was": 300, "price": 450}', 'a pack''s slot reprices as a card''s does: ' || coalesce(got::text, 'no slotPrice'));
  -- [holds] Another kind, and a slot that is not there, add no key.
  perform pg_temp.expect(not (pg_temp.payload(pull) ? 'slotPrice'), 'a pull has no slotPrice');
  perform pg_temp.expect(not (pg_temp.payload(renamed) ? 'slotPrice'), 'another kind has no slotPrice');
  perform pg_temp.expect(not (pg_temp.payload(missing) ? 'slotPrice'), 'a slot that is not there adds no slotPrice');

  -- The slot's price changes after: the Acts keep what they said.
  update machine_slots set price = 999 where id in (pg_temp.id('A'), pg_temp.id('C'));

  want := jsonb_build_object(
    half::text, pg_temp.answer(half, 'ms-a', null, 100, 50),
    flash::text, pg_temp.answer(flash, 'ms-c', null, 300, 300),
    boxed::text, pg_temp.answer(boxed, null, 'ms-pack', 300, 450),
    pull::text, pg_temp.answer(pull, 'ms-a', null, null, null));
  asked := jsonb_build_array(pg_temp.act(half), pg_temp.act(flash), pg_temp.act(boxed), pg_temp.act(pull));

  perform tests.become(pg_temp.id('ann'));
  got := move_slots(asked);
  perform pg_temp.expect(jsonb_typeof(got) = 'array' and jsonb_array_length(got) = 4, 'four landed machine moves answer four objects: ' || coalesce(got::text, 'null'));
  got := (select jsonb_object_agg(e ->> 'key', e) from jsonb_array_elements(got) e);
  perform pg_temp.expect(got = want, 'each object holds key, card, pack, was and price, as the Act was written: ' || got::text);
  -- Nothing else adds anything: a slot for one who is no admin, another kind of move, a post, an unknown id, a value that is no uuid.
  got := move_slots(jsonb_build_array(pg_temp.slot('A'), pg_temp.slot('pack'), pg_temp.act(renamed), pg_temp.act(posted), pg_temp.act(pg_temp.id('none')),
    '{"act": "not-a-uuid"}'::jsonb, '{"slot": "not-a-uuid"}'::jsonb));
  perform pg_temp.expect(got = '[]', 'nothing but a landed machine move adds an object for a player: ' || got::text);
  got := move_slots(null);
  perform pg_temp.expect(got = '[]', 'a null list answers an empty array: ' || coalesce(got::text, 'null'));
  got := move_slots('{"act": 1}');
  perform pg_temp.expect(got = '[]', 'an object in place of the list: ' || coalesce(got::text, 'null'));
  got := move_slots('"words"');
  perform pg_temp.expect(got = '[]', 'a string in place of the list: ' || coalesce(got::text, 'null'));
  -- Only the first 50 items are read.
  junk := (select jsonb_agg(jsonb_build_object('act', gen_random_uuid())) from generate_series(1, 49));
  got := move_slots(junk || pg_temp.act(half));
  perform pg_temp.expect(got = jsonb_build_array(want -> half::text), 'the fiftieth item is read: ' || got::text);
  got := move_slots(junk || jsonb_build_array(jsonb_build_object('act', gen_random_uuid())) || pg_temp.act(half));
  perform pg_temp.expect(got = '[]', 'the fifty-first item is not read: ' || got::text);
  perform tests.unbecome();

  perform tests.become(pg_temp.id('bob'));
  got := move_slots(jsonb_build_array(pg_temp.act(half)));
  perform pg_temp.expect(got = jsonb_build_array(want -> half::text), 'another player reads the same answer: ' || got::text);
  perform tests.unbecome();

  perform tests.become(pg_temp.id('admin'));
  got := move_slots(jsonb_build_array(pg_temp.act(half)));
  perform pg_temp.expect(got = jsonb_build_array(want -> half::text), 'an admin reads the same answer for an Act: ' || got::text);
  got := move_slots(jsonb_build_array(pg_temp.slot('A')));
  perform pg_temp.expect(got = jsonb_build_array(pg_temp.answer(pg_temp.id('A'), 'ms-a', null, null, null)), 'an admin asks by slot: ' || got::text);
  got := move_slots(jsonb_build_array(pg_temp.slot('pack')));
  perform pg_temp.expect(got = jsonb_build_array(pg_temp.answer(pg_temp.id('pack'), null, 'ms-pack', null, null)), 'an admin asks by a pack''s slot: ' || got::text);
  got := move_slots(jsonb_build_array(pg_temp.slot('none'), '{"slot": "not-a-uuid"}'::jsonb));
  perform pg_temp.expect(got = '[]', 'no slot, no object, even for an admin: ' || got::text);
  perform tests.unbecome();

  perform tests.become_anon();
  perform pg_temp.expect(pg_temp.refusal('select move_slots(''[]''::jsonb)') like '42501%', 'anon can call move_slots');
  perform tests.unbecome();
end $$;
