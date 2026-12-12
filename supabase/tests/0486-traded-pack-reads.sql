-- A sealed pack received by trade, as its new holder reads it (supabase/migrations/0486_traded_pack_reads.sql; the Trading Post's design, docs/plans/2026-11-21-trading-post-design.md, section 5:
-- "A sealed pack shows its kind and the month it was bought ... never its day, its id or its buyer").
--
-- The holder who did not buy a pack reads its kind and the month it was bought, and `source` 'traded': no price, no odds, no slot, no repricing, no buyer's source and no instant finer than the month, through
-- my_packs and so through log_page's packs source; the cards they pull from it carry `pack_source` 'traded' in my_card_ledger, so their log makes no bought or gift line of it. The buyer reads their own pack as
-- before, traded away or not. The poison is 0483's my_packs and 0483's my_card_ledger, which hand the taker the offerer's purchase: a welcome pack's exact second (the second the offerer's first character was
-- made) and source, or a bought pack's price.

-- The scenario, in one block: Ann posts both packs, Bob takes them, Bob opens the bought one.
do $$
declare
  ann uuid := tests.account('tpr-ann');
  bob uuid := tests.account('tpr-bob');
  welcome_pk uuid;
  bought_pk uuid;
  o uuid;
  seen jsonb;
  pg jsonb;
  row_ jsonb;
begin
  insert into settings (key, value) values ('trading', '{"offerHours": 168, "openMost": 40, "linesMost": 8, "copiesMost": 60}') on conflict (key) do update set value = excluded.value;
  insert into pack_kinds (key, pulls, leaves, contents) values ('tpr-fixed', null, '{}', array['sweetie', 'splat', 'blot']) on conflict do nothing;
  -- Ann's welcome pack, given the second her first character would have been made (no character is made here, so no other welcome pack is given), and a pack she bought at a moved price.
  insert into packs (account, pack, price, contents, source, bought_at) values (ann, 'tpr-fixed', 0, array['sweetie', 'splat', 'blot'], 'welcome', '2026-03-15T12:34:56.789Z') returning id into welcome_pk;
  insert into packs (account, pack, price, contents, source, bought_at, repriced) values (ann, 'tpr-fixed', 450, array['blot', 'splat', 'sweetie'], 'bought', '2026-04-20T08:09:10Z', true) returning id into bought_pk;

  -- Ann posts both packs for nothing in return but one card Bob holds; Bob takes the offer.
  insert into card_ledger (account, card, kind, price) values (bob, 'splat', 'bought', 0);
  o := (post_offer(ann, jsonb_build_array(jsonb_build_object('item', 'pack', 'pack', welcome_pk), jsonb_build_object('item', 'pack', 'pack', bought_pk)), '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]') ->> 'offer')::uuid;
  perform take_offer(bob, o, '[[{"item": "card", "card": "splat", "n": 1}]]');

  -- Bob reads each pack's kind and the month it was bought, held and sealed, and nothing finer: no price, odds, slot or repricing, no buyer's source, and the first instant of the month (UTC).
  perform tests.become(bob);
  select to_jsonb(m) into seen from my_packs m where m.id = welcome_pk;
  if seen is null or seen -> 'held' is distinct from 'true'::jsonb or seen ->> 'pack' is distinct from 'tpr-fixed' then raise exception 'bob does not hold the welcome pack he took: %', seen; end if;
  if (seen ->> 'bought_at')::timestamptz is distinct from '2026-03-01T00:00:00Z'::timestamptz then raise exception 'the taker reads the welcome pack''s time finer than its month: %', seen ->> 'bought_at'; end if;
  if seen ->> 'source' is distinct from 'traded' then raise exception 'the taker reads the welcome pack''s source as %', seen ->> 'source'; end if;
  if seen -> 'price' is distinct from 'null'::jsonb or seen -> 'odds' is distinct from 'null'::jsonb or seen -> 'slot' is distinct from 'null'::jsonb or seen -> 'repriced' is distinct from 'null'::jsonb then
    raise exception 'the taker reads the welcome pack''s purchase: %', seen;
  end if;
  select to_jsonb(m) into seen from my_packs m where m.id = bought_pk;
  if (seen ->> 'bought_at')::timestamptz is distinct from '2026-04-01T00:00:00Z'::timestamptz or seen ->> 'source' is distinct from 'traded'
     or seen -> 'price' is distinct from 'null'::jsonb or seen -> 'repriced' is distinct from 'null'::jsonb or seen -> 'slot' is distinct from 'null'::jsonb then
    raise exception 'the taker reads the bought pack''s purchase: %', seen;
  end if;
  -- No predicate on my_packs finds the exact second either.
  if exists (select 1 from my_packs m where m.bought_at = '2026-03-15T12:34:56.789Z'::timestamptz) then raise exception 'a filter on my_packs found the offerer''s exact second'; end if;

  -- The log's packs source is my_packs: the same rows, the same month, nothing the purchase said.
  pg := log_page(null);
  for row_ in select e from jsonb_array_elements(pg -> 'sources' -> 'packs') e where e ->> 'id' in (welcome_pk::text, bought_pk::text) loop
    if row_ ->> 'source' is distinct from 'traded' or row_ -> 'price' is distinct from 'null'::jsonb or row_ -> 'repriced' is distinct from 'null'::jsonb
       or date_trunc('month', (row_ ->> 'bought_at')::timestamptz at time zone 'UTC') at time zone 'UTC' is distinct from (row_ ->> 'bought_at')::timestamptz then
      raise exception 'the taker''s log reads a pack as %', row_;
    end if;
  end loop;
  if (select count(*) from jsonb_array_elements(pg -> 'sources' -> 'packs') e where e ->> 'id' in (welcome_pk::text, bought_pk::text)) is distinct from 2::bigint then
    raise exception 'the taker''s log packs source holds %', pg -> 'sources' -> 'packs';
  end if;
  if pg::text like '%2026-03-15%' or pg::text like '%12:34:56%' or pg::text like '%08:09:10%' then raise exception 'the taker''s log carries the offerer''s instant: %', pg -> 'sources' -> 'packs'; end if;
  -- No row of Bob's makes a bought or gift line: no welcome source and no bought source on a pack he did not buy.
  if exists (select 1 from jsonb_array_elements(pg -> 'sources' -> 'packs') e where e ->> 'source' in ('welcome', 'bought')) then raise exception 'the taker''s log has a purchase or a gift of his own'; end if;

  -- Bob opens the bought pack: his pulled rows say it came by trade, not the buyer's source.
  perform open_pack(bought_pk);
  if exists (select 1 from my_card_ledger where pack = bought_pk and pack_source is distinct from 'traded') or not exists (select 1 from my_card_ledger where pack = bought_pk) then
    raise exception 'the taker''s pulled rows read %', (select jsonb_agg(to_jsonb(l)) from my_card_ledger l where l.pack = bought_pk);
  end if;
  pg := log_page(null);
  if exists (select 1 from jsonb_array_elements(pg -> 'sources' -> 'cards') e where e ->> 'pack' = bought_pk::text and e ->> 'pack_source' is distinct from 'traded') then raise exception 'the taker''s log cards source says the buyer''s source'; end if;
  -- The opened pack's contents are his, in pull order; its time is still the month.
  select to_jsonb(m) into seen from my_packs m where m.id = bought_pk;
  if seen -> 'contents' is distinct from '["blot", "splat", "sweetie"]'::jsonb or (seen ->> 'bought_at')::timestamptz is distinct from '2026-04-01T00:00:00Z'::timestamptz or seen -> 'opened_at' = 'null'::jsonb then
    raise exception 'the taker reads his opened pack as %', seen;
  end if;

  -- Ann's own rows are as they were: her exact second, price, source and repricing, no longer held.
  perform tests.become(ann);
  select to_jsonb(m) into seen from my_packs m where m.id = welcome_pk;
  if (seen ->> 'bought_at')::timestamptz is distinct from '2026-03-15T12:34:56.789Z'::timestamptz or seen ->> 'source' is distinct from 'welcome' or (seen ->> 'price')::numeric is distinct from 0 or seen -> 'held' is distinct from 'false'::jsonb then
    raise exception 'the buyer reads her traded-away welcome pack as %', seen;
  end if;
  select to_jsonb(m) into seen from my_packs m where m.id = bought_pk;
  if (seen ->> 'bought_at')::timestamptz is distinct from '2026-04-20T08:09:10Z'::timestamptz or seen ->> 'source' is distinct from 'bought' or (seen ->> 'price')::numeric is distinct from 450
     or seen -> 'repriced' is distinct from 'true'::jsonb or seen -> 'contents' is distinct from 'null'::jsonb then
    raise exception 'the buyer reads her traded-away bought pack as %', seen;
  end if;
  pg := log_page(null);
  if (select e ->> 'source' from jsonb_array_elements(pg -> 'sources' -> 'packs') e where e ->> 'id' = welcome_pk::text) is distinct from 'welcome'
     or (select (e ->> 'price')::numeric from jsonb_array_elements(pg -> 'sources' -> 'packs') e where e ->> 'id' = bought_pk::text) is distinct from 450 then
    raise exception 'the buyer''s log lost her purchase or gift: %', pg -> 'sources' -> 'packs';
  end if;
  perform tests.unbecome();
end $$;
