-- A machine move's slot has a name and a price (supabase/migrations/0523_move_slot_facts.sql): what the acceptance test (0518-move-slot-facts.acceptance.sql) does not hold.
--
-- 1. A move Act landed before the migration (no slotPrice) answers was and price null.
-- 2. A hidden slot asked about by a player answers exactly as a uuid that is no slot does.
-- 3. The grants of write_staff_act, system_line_fill and move_slots.
-- 4. slotPrice is beside the office stamp; a caller's own slotPrice is not kept; `was` is the admin's price and not an earlier move's; a percent that is not a number adds no key and raises nothing.
--    A staff post that carries a move's kind is not stamped; a caller's slotPrice is dropped where the slot is not there; a price past the integer limit is held to it, and the move lands.
-- 5. A kind that does not derive slotName leaves {slotName} alone.
-- 6. Non-object items, duplicate items and null items raise nothing.
-- 7. Two machine moves landed by one system_tick: each Act holds its price, and its line and thread title name the card.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

do $$
begin
  perform seed_instance(jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24,
      'economy', jsonb_build_object('machine.pullMost', 2, 'machine.moveDaysMost', 7, 'machine.repriceLeast', 50, 'machine.repriceMost', 200, 'machine.flashHoursLeast', 24, 'machine.flashHoursMost', 48),
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.')),
      'systemThreadTitles', jsonb_build_object('repriceSlot', 'New price: {slotName}', 'flashSale', 'Sale: {slotName}!'),
      'systemMoveWords', jsonb_build_object('repriceSlot', 'the repricing of {slotName}', 'flashSale', 'a flash sale on {slotName}', 'renameBoard', 'the renaming of {slotName}')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'mf-boss',
      'staff', jsonb_build_array(jsonb_build_object('key', 'mf-boss', 'name', 'Fact Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', '[]'::jsonb,
      'moves', jsonb_build_array(
        jsonb_build_object('key', 'repriceSlot', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss'), 'derived', jsonb_build_array('slotName')),
        jsonb_build_object('key', 'flashSale', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss'), 'derived', jsonb_build_array('slotName')),
        jsonb_build_object('key', 'renameBoard', 'structural', true, 'shapesBoard', true, 'offices', jsonb_build_array('boss'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard')))));
  insert into card_kinds (key, name, alignment, rarity) values ('mf-a', 'Card A', 'sweet', 'common'), ('mf-h', 'Card H', 'salty', 'common'), ('mf-s', 'Card S', 'salty', 'common');
  insert into machine_slots (position, card, availability, price) values (9301, 'mf-a', 'onSale', 100), (9302, 'mf-h', 'hidden', 300), (9303, 'mf-s', 'onSale', 1);
  create temp table w (name text primary key, id uuid not null);
  insert into w select 'A', id from machine_slots where card = 'mf-a';
  insert into w select 'H', id from machine_slots where card = 'mf-h';
  insert into w select 'S', id from machine_slots where card = 'mf-s';
  insert into w values ('none', gen_random_uuid());
  insert into w select 'ann', tests.account('mf-ann');
  grant select on w to public;
end $$;

create function pg_temp.id(name text) returns uuid language sql as $$ select id from w where w.name = $1 $$;
create function pg_temp.slot(name text) returns jsonb language sql as $$ select jsonb_build_object('slot', pg_temp.id(name)) $$;
create function pg_temp.thread(title text) returns uuid language sql as $$
  insert into threads (board, title) select id, title from boards where is_system returning id
$$;
create function pg_temp.move(kind text, params jsonb, extra jsonb default '{}') returns uuid language plpgsql as $$
begin
  return (write_staff_act('mf-boss', 'move', pg_temp.thread(kind), null, jsonb_build_object('kind', kind, 'body', 'Landed.', 'params', params) || extra) ->> 'id')::uuid;
end $$;
create function pg_temp.payload(act uuid) returns jsonb language sql as $$ select a.payload from acts a where a.id = act $$;

-- ---- 1. A move landed before the migration ----
do $$
declare
  old uuid;
  got jsonb;
  who uuid;
begin
  select c.id into who from characters c where c.staff = 'mf-boss';
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into acts (character, kind, thread, payload, created_at)
  values (who, 'move', pg_temp.thread('Old'), jsonb_build_object('kind', 'repriceSlot', 'body', 'Old.', 'params', pg_temp.slot('A') || '{"percent": 50}'), clock_timestamp()) returning id into old;
  perform set_config('kayfabb.staff_writer', '', true);
  perform tests.become(pg_temp.id('ann'));
  got := move_slots(jsonb_build_array(jsonb_build_object('act', old)));
  perform tests.unbecome();
  perform pg_temp.expect(got = jsonb_build_array(jsonb_build_object('key', old, 'card', 'mf-a', 'pack', null, 'was', null, 'price', null)), 'an Act with no slotPrice answers nulls: ' || got::text);
end $$;

-- ---- 2. A player cannot tell a hidden slot from no slot; 6. junk items ----
do $$
declare
  hidden jsonb;
  unknown jsonb;
  renamed uuid;
  got jsonb;
  flash uuid;
begin
  flash := pg_temp.move('flashSale', pg_temp.slot('H') || '{"hours": 24}');
  perform tests.become(pg_temp.id('ann'));
  hidden := move_slots(jsonb_build_array(pg_temp.slot('H')));
  unknown := move_slots(jsonb_build_array(pg_temp.slot('none')));
  perform pg_temp.expect(hidden = '[]' and unknown = '[]', 'a player learns nothing of a slot by its id: ' || hidden::text || ' / ' || unknown::text);
  -- An item with both keys is read as its act.
  got := move_slots(jsonb_build_array(jsonb_build_object('act', gen_random_uuid(), 'slot', pg_temp.id('A'))));
  perform pg_temp.expect(got = '[]', 'an item with both keys is an act: ' || got::text);
  got := move_slots(jsonb_build_array(7, 'slot', 'act', null, jsonb_build_array('act'), '{}'::jsonb, '{"act": null}'::jsonb, '{"act": {"a": 1}}'::jsonb));
  perform pg_temp.expect(got = '[]', 'items that are no items add nothing: ' || got::text);
  got := move_slots(jsonb_build_array(jsonb_build_object('act', flash), 7, jsonb_build_object('act', flash)));
  perform pg_temp.expect(jsonb_array_length(got) = 2 and got -> 0 = got -> 1 and got -> 0 ->> 'card' = 'mf-h', 'a duplicate item answers twice: ' || got::text);
  perform pg_temp.expect(move_slots('null') = '[]' and move_slots(null) = '[]', 'a null list answers an empty array');
  perform tests.unbecome();
end $$;

-- ---- 3. Grants ----
do $$
declare
  f text;
  got text;
begin
  foreach f in array array['write_staff_act(text,text,uuid,uuid,jsonb)', 'system_line_fill(text,text,jsonb,text)', 'move_slots(jsonb)'] loop
    got := concat_ws(' ', case when has_function_privilege('anon', f, 'execute') then 'anon' end,
                          case when has_function_privilege('authenticated', f, 'execute') then 'authenticated' end,
                          case when has_function_privilege('service_role', f, 'execute') then 'service_role' end);
    perform pg_temp.expect(got = case when f like 'move_slots%' then 'authenticated service_role' else 'service_role' end, f || ' is granted to: ' || got);
  end loop;
end $$;

-- ---- 4. The stamp ----
do $$
declare
  got jsonb;
  act uuid;
begin
  act := pg_temp.move('repriceSlot', pg_temp.slot('A') || '{"percent": 50}', '{"slotPrice": {"was": 1, "price": 1}}');
  got := pg_temp.payload(act);
  perform pg_temp.expect(got -> 'slotPrice' = '{"was": 100, "price": 50}', 'a caller''s slotPrice is not kept: ' || got::text);
  perform pg_temp.expect(got ->> 'office' = 'boss', 'the office is beside the price: ' || got::text);
  -- A second reprice over the one in force: was is the admin's price, not the 50 the first move made.
  got := pg_temp.payload(pg_temp.move('repriceSlot', pg_temp.slot('A') || '{"percent": 50}')) -> 'slotPrice';
  perform pg_temp.expect(got = '{"was": 100, "price": 50}', 'was is the admin''s price: ' || got::text);
  got := pg_temp.payload(pg_temp.move('repriceSlot', pg_temp.slot('S') || '{"percent": 10}')) -> 'slotPrice';
  perform pg_temp.expect(got = '{"was": 1, "price": 1}', 'a price is at least 1: ' || coalesce(got::text, 'none'));
  got := pg_temp.payload(pg_temp.move('repriceSlot', pg_temp.slot('A') || '{"percent": "half"}'));
  perform pg_temp.expect(not got ? 'slotPrice' and got ->> 'office' = 'boss', 'a percent that is no number: ' || got::text);
  got := pg_temp.payload(pg_temp.move('repriceSlot', pg_temp.slot('A')));
  perform pg_temp.expect(not got ? 'slotPrice', 'no percent: ' || got::text);
  got := pg_temp.payload(pg_temp.move('flashSale', '{"slot": "not-a-uuid", "hours": 24}'));
  perform pg_temp.expect(not got ? 'slotPrice', 'a slot that is no uuid: ' || got::text);
  got := pg_temp.payload((write_staff_act('mf-boss', 'post', pg_temp.thread('A post'), null, jsonb_build_object('kind', 'flashSale', 'body', 'Words.', 'params', pg_temp.slot('A') || '{"hours": 24}')) ->> 'id')::uuid);
  perform pg_temp.expect(got ->> 'kind' = 'flashSale' and not got ? 'slotPrice', 'a post is no move: ' || got::text);
  got := pg_temp.payload(pg_temp.move('flashSale', pg_temp.slot('none') || '{"hours": 24}', '{"slotPrice": {"was": 1, "price": 1}}'));
  perform pg_temp.expect(not got ? 'slotPrice', 'a caller''s slotPrice where the slot is not there: ' || got::text);
  update machine_slots set price = 2000000000 where id = pg_temp.id('S');
  got := pg_temp.payload(pg_temp.move('repriceSlot', pg_temp.slot('S') || '{"percent": 200}')) -> 'slotPrice';
  perform pg_temp.expect(got = '{"was": 2000000000, "price": 2147483647}', 'a price past the limit: ' || coalesce(got::text, 'none'));
  update machine_slots set price = 1 where id = pg_temp.id('S');
end $$;

-- ---- 5. A kind that does not derive slotName ----
do $$
declare
  got text;
begin
  got := system_line_fill('{slotName} / {move}', 'renameBoard', pg_temp.slot('A'), 'mf-boss');
  perform pg_temp.expect(got = '{slotName} / the renaming of {slotName}', 'a kind that does not derive slotName leaves it: ' || got);
  -- Params that are no object, for a kind that does derive it: no raw token reaches a player.
  got := system_line_fill('{slotName} / {move}', 'flashSale', null, 'mf-boss');
  perform pg_temp.expect(got = 'a slot / a flash sale on a slot', 'null params: ' || coalesce(got, 'null'));
  got := system_line_fill(null, 'flashSale', '7', 'mf-boss');
  perform pg_temp.expect(got = 'a flash sale on a slot', 'params that are a number: ' || coalesce(got, 'null'));
end $$;

-- ---- 7. Two machine moves in one tick ----
do $$
declare
  m bigint;
  live timestamptz := now() - interval '1 minute';
  half bigint;
  flash bigint;
  got record;
  n integer := 0;
begin
  -- The moves of section 4 are in force on these slots and the tick refuses a second move on one, so they are reversed first.
  perform end_move(a.id, 'reversed', 'admin') from acts a where a.kind = 'move' and not exists (select 1 from acts e where e.kind = 'move_end' and e.target_act_id = a.id);
  insert into meetings (started_at, slot, finished_at, outcome) values (now(), clock_timestamp(), now(), 'ok') returning id into m;
  insert into queued_moves (meeting, staff, kind, params, why, go_live_at, expires_at, structural)
  values (m, 'mf-boss', 'repriceSlot', pg_temp.slot('A') || '{"percent": 50}', 'because', live, live + interval '48 hours', false) returning id into half;
  insert into queued_moves (meeting, staff, kind, params, why, go_live_at, expires_at, structural)
  values (m, 'mf-boss', 'flashSale', pg_temp.slot('H') || '{"hours": 24}', 'because', live, live + interval '24 hours', false) returning id into flash;
  perform system_tick();
  for got in
    select q.kind, a.payload, t.title from queued_moves q join acts a on a.id = q.landed_act join threads t on t.id = a.thread where q.id in (half, flash)
  loop
    n := n + 1;
    if got.kind = 'repriceSlot' then
      perform pg_temp.expect(got.payload -> 'slotPrice' = '{"was": 100, "price": 50}' and got.payload ->> 'body' = 'It is done: the repricing of Card A.' and got.title = 'New price: Card A',
        'the landed reprice: ' || got.title || ' ' || got.payload::text);
    else
      perform pg_temp.expect(got.payload -> 'slotPrice' = '{"was": 300, "price": 300}' and got.payload ->> 'body' = 'It is done: a flash sale on Card H.' and got.title = 'Sale: Card H!',
        'the landed flash sale: ' || got.title || ' ' || got.payload::text);
    end if;
  end loop;
  perform pg_temp.expect(n = 2, 'both machine moves landed in the one tick, not ' || n || ': ' || coalesce((select string_agg(q.failure, '; ') from queued_moves q), ''));
end $$;
