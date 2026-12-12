-- The Trading Post's reads, log and alerts (supabase/migrations/0485_trade_reads.sql; docs/plans/2026-11-21-trading-post-plan.md, Task 4; the design's sections 5, 6, 8 and 9).
--
-- trade_fill is the SQL twin of engine/rules/trades.ts's fillOffer, held to the same answers by engine/rules/trade-fills.json; trading_page and trades_recent read open and taken offers and name no account, taker
-- or pack id; the log shows one line per trade event the caller was party to and no ledger line of a trade kind; the alert is the offerer's and never the taker's.

create function pg_temp.say_err(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlerrm;
end $$;

create function pg_temp.hand(acct uuid, card text, n integer) returns void language sql as $$
  insert into card_ledger (account, card, kind, price) select acct, card, 'bought', 0 from generate_series(1, n)
$$;

-- Whether any object, at any depth, has the key `k`.
create function pg_temp.has_key(j jsonb, k text) returns boolean language sql as $$
  select exists (select 1 from jsonb_path_query(j, 'strict $.**') v where jsonb_typeof(v) = 'object' and v ? k)
$$;

-- The check that names a key at any depth is itself held: it finds one inside an array of objects, and passes a payload without it.
do $$
begin
  if not pg_temp.has_key('{"a": [{"pack": 1}]}', 'pack') then raise exception 'has_key did not find a pack key inside an array'; end if;
  if not pg_temp.has_key('{"a": {"b": {"account": "x"}}}', 'account') then raise exception 'has_key did not find a nested key'; end if;
  if pg_temp.has_key('{"a": [{"kind": "k", "month": "2026-01"}], "rows": []}', 'pack') then raise exception 'has_key found a key a clean payload lacks'; end if;
end $$;

insert into settings (key, value) values ('trading', '{"offerHours": 168, "openMost": 40, "linesMost": 8, "copiesMost": 60}') on conflict (key) do update set value = excluded.value;
insert into card_kinds (key, name, alignment, rarity, play) values ('trr-rare', 'Trr Rare', 'sweet', 'rare', 'set') on conflict do nothing;
insert into gear_kinds (key, rarity) values ('trr-hat', 'rare'), ('trr-stache', 'common') on conflict do nothing;
insert into pack_kinds (key, pulls, leaves, contents) values ('trr-booster', null, '{}', array['sweetie']) on conflict do nothing;

-- ---- 1. The agreement test: trade_fill answers each case of engine/rules/trade-fills.json as fillOffer does ----
-- The file is read by psql from the repository root, where `npm run test:sql` runs, and handed to the block as a setting, which lasts to the end of the transaction.
\set trade_fills `cat engine/rules/trade-fills.json`
select set_config('kayfabb.trade_fills', :'trade_fills', true) \gset

do $$
declare
  c record;
  got jsonb;
  seen integer := 0;
begin
  for c in select e ->> 'name' as name, e -> 'want' as want, e -> 'holdings' as holdings, e -> 'expect' as expect from jsonb_array_elements(current_setting('kayfabb.trade_fills')::jsonb) e loop
    got := trade_fill(c.want, c.holdings);
    seen := seen + 1;
    if got is distinct from c.expect then raise exception 'trade_fill disagrees with fillOffer on "%": got % and the table says %', c.name, got, c.expect; end if;
  end loop;
  if seen < 25 then raise exception 'the case table held % cases', seen; end if;
  -- Keys are compared as code units (`B` before `a`), not by a locale; and a time is an instant, not text.
  got := trade_fill('[{"group": {"item": "card"}, "n": 1}]', '{"cards": [{"card": "a", "alignment": "sweet", "play": "cast", "rarity": "common", "count": 1}, {"card": "B", "alignment": "sweet", "play": "cast", "rarity": "common", "count": 1}], "gear": [], "packs": []}');
  if got -> 'picks' -> 0 -> 0 ->> 'card' is distinct from 'B' then raise exception 'a tie went to % and not to B (code-unit order)', got; end if;
  got := trade_fill('[{"group": {"item": "pack"}, "n": 1}]', '{"cards": [], "gear": [], "packs": [{"id": "x", "kind": "k", "boughtAt": "not a time"}, {"id": "y", "kind": "k", "boughtAt": "2020-01-01T00:00:00Z"}]}');
  if got -> 'picks' -> 0 -> 0 ->> 'pack' is distinct from 'y' then raise exception 'a pack of an unreadable time was taken before a dated one: %', got; end if;
end $$;

-- ---- 2. The pages: who is shown what ----
do $$
declare
  ann uuid := tests.account('trr-ann');
  bob uuid := tests.account('trr-bob');
  cat uuid := tests.account('trr-cat');
  pk uuid;
  pk_cat uuid;
  o1 uuid; o2 uuid; o3 uuid; o4 uuid;
  made jsonb;
  pg jsonb;
  ids uuid[];
  r jsonb;
  month text;
  txt text;
begin
  perform tests.character(ann, 'Trr Ann');
  perform tests.character(bob, 'Trr Bob');
  perform tests.character(cat, 'Trr Cat');
  perform pg_temp.hand(ann, 'sweetie', 60);
  insert into gear_ledger (account, gear, kind) values (ann, 'trr-hat', 'granted');
  insert into packs (account, pack, price, contents, source, bought_at) values (ann, 'trr-booster', 5, array['sweetie'], 'bought', '2026-03-15T12:00:00Z') returning id into pk;
  perform pg_temp.hand(bob, 'splat', 3);
  o1 := (post_offer(ann, '[{"item": "card", "card": "sweetie", "n": 3}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 2}]') ->> 'offer')::uuid;
  o2 := (post_offer(ann, '[{"item": "gear", "gear": "trr-hat", "n": 1}]', '[{"group": {"item": "card", "alignment": "sweet"}, "n": 2}]') ->> 'offer')::uuid;
  o3 := (post_offer(ann, jsonb_build_array(jsonb_build_object('item', 'pack', 'pack', pk)), '[{"group": {"item": "pack"}, "n": 1}]') ->> 'offer')::uuid;
  o4 := (post_offer(bob, '[{"item": "card", "card": "splat", "n": 1}]', '[{"exact": {"item": "card", "card": "sweetie"}, "n": 1}]') ->> 'offer')::uuid;

  -- The open tab, as the viewer cat (no offers of her own).
  perform tests.become(cat);
  pg := trading_page('open', null, false, null);
  perform tests.unbecome();
  if jsonb_array_length(pg -> 'rows') <> 4 then raise exception 'the open tab held % offers, not 4: %', jsonb_array_length(pg -> 'rows'), pg; end if;
  if exists (select 1 from jsonb_array_elements(pg -> 'rows') e where (e ->> 'mine')::boolean) then raise exception 'an offer was mine to a viewer with none'; end if;
  foreach txt in array array['account', 'taker', 'pack', 'owner'] loop
    if pg_temp.has_key(pg, txt) then raise exception 'the open tab has a key %: %', txt, pg; end if;
  end loop;
  if pg::text like '%' || ann::text || '%' or pg::text like '%' || bob::text || '%' or pg::text like '%' || pk::text || '%' then raise exception 'the open tab names an account or a pack id: %', pg; end if;
  -- A row: its id, its lines (a pack as kind and month, never its id), its times and `mine`.
  r := (select e from jsonb_array_elements(pg -> 'rows') e where (e ->> 'id')::uuid = o3);
  if r is null or r -> 'give' -> 0 is distinct from jsonb_build_object('item', 'pack', 'kind', 'trr-booster', 'month', '2026-03', 'n', 1) then raise exception 'a pack give line read %', r -> 'give'; end if;
  if r -> 'want' -> 0 is distinct from '{"group": {"item": "pack"}, "n": 1}'::jsonb then raise exception 'a pack group want line read %', r -> 'want'; end if;
  r := (select e from jsonb_array_elements(pg -> 'rows') e where (e ->> 'id')::uuid = o1);
  if r -> 'give' is distinct from '[{"item": "card", "card": "sweetie", "n": 3}]'::jsonb or r -> 'want' is distinct from '[{"exact": {"item": "card", "card": "splat"}, "n": 2}]'::jsonb then raise exception 'offer 1 read %', r; end if;
  if (r ->> 'posted_at')::timestamptz is distinct from now() or (r ->> 'ends_at')::timestamptz is distinct from now() + interval '168 hours' then raise exception 'offer 1 times read %', r; end if;
  r := (select e from jsonb_array_elements(pg -> 'rows') e where (e ->> 'id')::uuid = o2);
  if r -> 'give' is distinct from '[{"item": "gear", "gear": "trr-hat", "n": 1}]'::jsonb or r -> 'want' is distinct from '[{"group": {"item": "card", "alignment": "sweet"}, "n": 2}]'::jsonb then raise exception 'offer 2 read %', r; end if;

  -- `mine` is true only on the caller's own offers.
  perform tests.become(bob);
  pg := trading_page('open', null, false, null);
  perform tests.unbecome();
  ids := (select array_agg((e ->> 'id')::uuid) from jsonb_array_elements(pg -> 'rows') e where (e ->> 'mine')::boolean);
  if ids is distinct from array[o4] then raise exception 'bob''s offers read mine on %', ids; end if;
  perform tests.become(ann);
  pg := trading_page('open', null, false, null);
  perform tests.unbecome();
  ids := (select array_agg((e ->> 'id')::uuid order by e ->> 'id') from jsonb_array_elements(pg -> 'rows') e where (e ->> 'mine')::boolean);
  if ids is distinct from (select array_agg(x order by x::text) from unnest(array[o1, o2, o3]) x) then raise exception 'ann''s offers read mine on %', ids; end if;

  -- The mine tab: only the caller's open offers, with the count and the most.
  perform tests.become(ann);
  pg := trading_page('mine', null, false, null);
  perform tests.unbecome();
  if jsonb_array_length(pg -> 'rows') <> 3 or (pg ->> 'open')::integer <> 3 or (pg ->> 'openMost')::integer <> 40 then raise exception 'ann''s mine tab read %', pg; end if;
  if exists (select 1 from jsonb_array_elements(pg -> 'rows') e where not (e ->> 'mine')::boolean) then raise exception 'the mine tab held an offer that is not mine'; end if;
  foreach txt in array array['account', 'taker', 'pack'] loop
    if pg_temp.has_key(pg, txt) then raise exception 'the mine tab has a key %', txt; end if;
  end loop;
  perform tests.become(cat);
  pg := trading_page('mine', null, false, null);
  perform tests.unbecome();
  if jsonb_array_length(pg -> 'rows') <> 0 or (pg ->> 'open')::integer <> 0 then raise exception 'cat''s mine tab read %', pg; end if;
  -- A tab that is neither is refused; a visitor reads nothing.
  -- An item that is not an object is refused, as a tab that is neither is (a JSON null means no filter).
  foreach txt in array array['"card"', '[1]', '5', 'true', '{"item": "orb"}', '{"item": "card"}'] loop
    if pg_temp.say_err(format($q$select trading_page('open', %L::jsonb, false, null)$q$, txt)) is null then raise exception 'item % was answered', txt; end if;
  end loop;
  if pg_temp.say_err($q$select trading_page('open', 'null'::jsonb, false, null)$q$) is not null then raise exception 'a JSON null item was refused'; end if;
  if pg_temp.say_err($q$select trading_page('nope', null, false, null)$q$) is null then raise exception 'a tab "nope" was answered'; end if;

  -- The item filter: an exact card, gear or pack kind, on either side.
  perform tests.become(cat);
  ids := (select array_agg((e ->> 'id')::uuid order by e ->> 'id') from jsonb_array_elements(trading_page('open', '{"item": "card", "card": "splat"}', false, null) -> 'rows') e);
  if ids is distinct from (select array_agg(x order by x::text) from unnest(array[o1, o4]) x) then raise exception 'the splat filter read %', ids; end if;
  ids := (select array_agg((e ->> 'id')::uuid) from jsonb_array_elements(trading_page('open', '{"item": "gear", "gear": "trr-hat"}', false, null) -> 'rows') e);
  if ids is distinct from array[o2] then raise exception 'the hat filter read %', ids; end if;
  ids := (select array_agg((e ->> 'id')::uuid) from jsonb_array_elements(trading_page('open', '{"item": "pack", "kind": "trr-booster"}', false, null) -> 'rows') e);
  if ids is distinct from array[o3] then raise exception 'the booster filter (a pack given) read %', ids; end if;
  if jsonb_array_length(trading_page('open', '{"item": "card", "card": "trr-rare"}', false, null) -> 'rows') <> 0 then raise exception 'a filter on a card nobody offers read a row'; end if;
  perform tests.unbecome();

  -- can_fill keeps exactly the open offers the caller's own hand fills (their own never): cat holds 2 splat only.
  perform pg_temp.hand(cat, 'splat', 2);
  perform tests.become(cat);
  ids := (select array_agg((e ->> 'id')::uuid) from jsonb_array_elements(trading_page('open', null, true, null) -> 'rows') e);
  perform tests.unbecome();
  if ids is distinct from array[o1] then raise exception 'two splat fill %, not offer 1', ids; end if;
  -- Two sweeties more fill "any 2 Sweet" and bob's "1 sweetie".
  perform pg_temp.hand(cat, 'sweetie', 2);
  perform tests.become(cat);
  ids := (select array_agg((e ->> 'id')::uuid order by e ->> 'id') from jsonb_array_elements(trading_page('open', null, true, null) -> 'rows') e);
  perform tests.unbecome();
  if ids is distinct from (select array_agg(x order by x::text) from unnest(array[o1, o2, o4]) x) then raise exception 'two splat and two sweeties fill %', ids; end if;
  -- A sealed pack of hers fills "any sealed pack"; an open one does not.
  insert into packs (account, pack, price, contents, source) values (cat, 'trr-booster', 5, array['sweetie'], 'bought') returning id into pk_cat;
  insert into packs (account, pack, price, contents, source) values (cat, 'trr-booster', 5, array['sweetie'], 'bought');
  insert into pack_openings (pack) select id from packs where account = cat and id <> pk_cat;
  perform tests.become(cat);
  ids := (select array_agg((e ->> 'id')::uuid order by e ->> 'id') from jsonb_array_elements(trading_page('open', null, true, null) -> 'rows') e);
  perform tests.unbecome();
  if ids is distinct from (select array_agg(x order by x::text) from unnest(array[o1, o2, o3, o4]) x) then raise exception 'a sealed pack added to the hand fills %', ids; end if;
  -- Held as the Take counts it: a pack she traded away, or a copy in escrow, is not in the hand. Her hand is filtered by the same fill that agrees with fillOffer.
  perform tests.become(cat);
  ids := (select array_agg((e ->> 'id')::uuid) from jsonb_array_elements(trading_page('open', '{"item": "gear", "gear": "trr-hat"}', true, null) -> 'rows') e);
  perform tests.unbecome();
  if ids is distinct from array[o2] then raise exception 'can_fill with an item filter read %', ids; end if;
  perform tests.become(bob);
  ids := (select array_agg((e ->> 'id')::uuid order by e ->> 'id') from jsonb_array_elements(trading_page('open', null, true, null) -> 'rows') e);
  perform tests.unbecome();
  if exists (select 1 from unnest(ids) x where x = o4) then raise exception 'can_fill showed bob his own offer'; end if;

  -- A taken offer and a withdrawn one leave the open tab; only the taken one is in trades_recent.
  perform take_offer(cat, o1, '[[{"item": "card", "card": "splat", "n": 2}]]');
  perform withdraw_offer(bob, o4);
  perform tests.become(cat);
  pg := trading_page('open', null, false, null);
  perform tests.unbecome();
  ids := (select array_agg((e ->> 'id')::uuid order by e ->> 'id') from jsonb_array_elements(pg -> 'rows') e);
  if ids is distinct from (select array_agg(x order by x::text) from unnest(array[o2, o3]) x) then raise exception 'the open tab after a take and a withdrawal read %', ids; end if;

  perform tests.become(bob);
  pg := trades_recent(null);
  perform tests.unbecome();
  if jsonb_array_length(pg -> 'rows') <> 1 then raise exception 'trades_recent held % rows, not the one taken offer: %', jsonb_array_length(pg -> 'rows'), pg; end if;
  r := pg -> 'rows' -> 0;
  if r -> 'give' is distinct from '[{"item": "card", "card": "sweetie", "n": 3}]'::jsonb or r -> 'got' is distinct from '[{"item": "card", "card": "splat", "n": 2}]'::jsonb then raise exception 'the taken offer read %', r; end if;
  if (r ->> 'at')::timestamptz is distinct from now() then raise exception 'the end''s time read %', r ->> 'at'; end if;
  foreach txt in array array['account', 'taker', 'pack', 'owner'] loop
    if pg_temp.has_key(pg, txt) then raise exception 'trades_recent has a key %: %', txt, pg; end if;
  end loop;
  -- Bob escrowed a card and withdrew it; his cards and cosmetics sources show no line of a trade kind.
  perform tests.become(bob);
  pg := log_page(null);
  perform tests.unbecome();
  if exists (select 1 from jsonb_array_elements(pg -> 'sources' -> 'cards' || (pg -> 'sources' -> 'cosmetics')) e where e ->> 'kind' in ('escrowed', 'unescrowed', 'traded_in', 'traded_out')) then raise exception 'a trade-kind line is in the offerer''s cards or cosmetics source'; end if;
  if jsonb_array_length(pg -> 'sources' -> 'trades') is distinct from 2 then raise exception 'bob posted and withdrew: his trade events read %', pg -> 'sources' -> 'trades'; end if;
  if pg::text like '%' || ann::text || '%' or pg::text like '%' || cat::text || '%' then raise exception 'trades_recent names an account: %', pg; end if;
end $$;


-- ---- 3. Paging: a keyset of 25, newest first ----
do $$
declare
  dan uuid := tests.account('trr-dan');
  eve uuid := tests.account('trr-eve');
  o uuid;
  pg jsonb;
  more jsonb;
  seen uuid[] := '{}';
  n integer;
begin
  perform tests.character(dan, 'Trr Dan');
  perform tests.character(eve, 'Trr Eve');
  perform pg_temp.hand(dan, 'sweetie', 60);
  perform pg_temp.hand(eve, 'splat', 80);
  -- 30 offers in one transaction share one posted_at: the keyset must break the tie by id, or a page repeats and drops rows.
  for n in 1..30 loop
    o := (post_offer(dan, '[{"item": "card", "card": "sweetie", "n": 1}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]') ->> 'offer')::uuid;
    perform take_offer(eve, o, '[[{"item": "card", "card": "splat", "n": 1}]]') where n % 2 = 0;
  end loop;
  -- 15 open and 15 taken here, and two offers still open from the section before: eve's 20 more make 37 open.
  for n in 1..20 loop
    perform post_offer(eve, '[{"item": "card", "card": "splat", "n": 1}]', '[{"exact": {"item": "card", "card": "sweetie"}, "n": 1}]');
  end loop;
  perform tests.become(dan);
  pg := trading_page('open', null, false, null);
  perform tests.unbecome();
  if jsonb_array_length(pg -> 'rows') <> 25 or pg -> 'next' is null then raise exception 'the first page held % rows with next %', jsonb_array_length(pg -> 'rows'), pg -> 'next'; end if;
  seen := (select array_agg((e ->> 'id')::uuid) from jsonb_array_elements(pg -> 'rows') e);
  perform tests.become(dan);
  more := trading_page('open', null, false, pg -> 'next');
  perform tests.unbecome();
  if jsonb_array_length(more -> 'rows') is distinct from 12 or jsonb_typeof(more -> 'next') is distinct from 'null' then raise exception 'the second page held % rows with next %', jsonb_array_length(more -> 'rows'), more -> 'next'; end if;
  seen := seen || (select array_agg((e ->> 'id')::uuid) from jsonb_array_elements(more -> 'rows') e);
  if cardinality(seen) is distinct from 37 or (select count(distinct x) from unnest(seen) x) is distinct from 37 then raise exception 'the pages repeated or dropped an offer: % of %', (select count(distinct x) from unnest(seen) x), cardinality(seen); end if;
  -- trades_recent: the 15 taken here and the one taken before, by the end's time, newest first, in one page.
  perform tests.become(dan);
  pg := trades_recent(null);
  perform tests.unbecome();
  if jsonb_array_length(pg -> 'rows') <> 16 then raise exception 'trades_recent held % rows, not 16', jsonb_array_length(pg -> 'rows'); end if;
  for n in 1..15 loop
    perform take_offer(eve, (post_offer(dan, '[{"item": "card", "card": "sweetie", "n": 1}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]') ->> 'offer')::uuid, '[[{"item": "card", "card": "splat", "n": 1}]]');
  end loop;
  perform tests.become(dan);
  pg := trades_recent(null);
  more := trades_recent(pg -> 'next');
  perform tests.unbecome();
  if jsonb_array_length(pg -> 'rows') <> 25 or jsonb_array_length(more -> 'rows') <> 6 then raise exception 'trades_recent pages read % and %', jsonb_array_length(pg -> 'rows'), jsonb_array_length(more -> 'rows'); end if;
  seen := (select array_agg((e ->> 'id')::uuid) from jsonb_array_elements(pg -> 'rows') e) || (select array_agg((e ->> 'id')::uuid) from jsonb_array_elements(more -> 'rows') e);
  if (select count(distinct x) from unnest(seen) x) is distinct from 31 then raise exception 'trades_recent repeated or dropped an offer'; end if;
end $$;

-- ---- 4. The log: one line for each trade event, and no ledger line of a trade kind ----
do $$
declare
  fay uuid := tests.account('trr-fay');
  gus uuid := tests.account('trr-gus');
  hal uuid := tests.account('trr-hal');
  fc uuid;
  gc uuid;
  pk uuid;
  tk uuid; wd uuid; ex uuid; cl uuid;
  pg jsonb;
  rows jsonb;
  said text;
  n integer;
begin
  fc := tests.character(fay, 'Trr Fay');
  gc := tests.character(gus, 'Trr Gus');
  perform tests.character(hal, 'Trr Hal');
  perform pg_temp.hand(fay, 'sweetie', 12);
  perform pg_temp.hand(gus, 'splat', 5);
  insert into gear_ledger (account, gear, kind) values (fay, 'trr-stache', 'granted');
  insert into packs (account, pack, price, contents, source, bought_at) values (fay, 'trr-booster', 5, array['sweetie'], 'bought', '2026-02-02T00:00:00Z') returning id into pk;
  tk := (post_offer(fay, jsonb_build_array(jsonb_build_object('item', 'card', 'card', 'sweetie', 'n', 4), jsonb_build_object('item', 'pack', 'pack', pk)), '[{"group": {"item": "card", "alignment": "salty"}, "n": 3}]') ->> 'offer')::uuid;
  wd := (post_offer(fay, '[{"item": "gear", "gear": "trr-stache", "n": 1}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]') ->> 'offer')::uuid;
  ex := (post_offer(fay, '[{"item": "card", "card": "sweetie", "n": 2}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]') ->> 'offer')::uuid;
  cl := (post_offer(fay, '[{"item": "card", "card": "sweetie", "n": 1}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]') ->> 'offer')::uuid;
  perform take_offer(gus, tk, '[[{"item": "card", "card": "splat", "n": 3}]]');
  perform withdraw_offer(fay, wd);
  -- An expiry and an admin's close, as the sweep and the admin write them (their own rows, through the functions).
  perform trade_return(ex, 'expired');
  perform trade_return(cl, 'closed');

  perform tests.become(fay);
  pg := log_page(null);
  rows := pg -> 'sources' -> 'trades';
  perform tests.unbecome();
  if jsonb_typeof(rows) is distinct from 'array' then raise exception 'log_page has no trades source: %', pg -> 'sources' -> 'trades'; end if;
  said := (select string_agg(e ->> 'event', ',' order by e ->> 'event') from jsonb_array_elements(rows) e);
  if said is distinct from 'closed,expired,posted,posted,posted,posted,taken,withdrawn' then raise exception 'fay''s trade events read %', said; end if;
  -- What went out and what came in: the taken offer's give lines out, the taker's picks in; no account, and no pack id.
  if (select e -> 'gave' from jsonb_array_elements(rows) e where e ->> 'event' = 'taken') is distinct from '[{"item": "card", "card": "sweetie", "n": 4}, {"item": "pack", "kind": "trr-booster", "month": "2026-02", "n": 1}]'::jsonb then
    raise exception 'the taken line gave %', (select e -> 'gave' from jsonb_array_elements(rows) e where e ->> 'event' = 'taken'); end if;
  if (select e -> 'got' from jsonb_array_elements(rows) e where e ->> 'event' = 'taken') is distinct from '[{"item": "card", "card": "splat", "n": 3}]'::jsonb then
    raise exception 'the taken line got %', (select e -> 'got' from jsonb_array_elements(rows) e where e ->> 'event' = 'taken'); end if;
  if (select e -> 'got' from jsonb_array_elements(rows) e where e ->> 'event' = 'withdrawn') is distinct from '[{"item": "gear", "gear": "trr-stache", "n": 1}]'::jsonb then raise exception 'the withdrawn line got back %', (select e -> 'got' from jsonb_array_elements(rows) e where e ->> 'event' = 'withdrawn'); end if;
  if (select e -> 'want' from jsonb_array_elements(rows) e where e ->> 'event' = 'posted' and e ->> 'offer' = tk::text) is distinct from '[{"group": {"item": "card", "alignment": "salty"}, "n": 3}]'::jsonb then raise exception 'the posted line wants %', rows; end if;
  if rows::text like '%' || gus::text || '%' or rows::text like '%' || pk::text || '%' or pg_temp.has_key(rows, 'account') or pg_temp.has_key(rows, 'taker') or pg_temp.has_key(rows, 'pack') then raise exception 'the trade log names the other side or a pack: %', rows; end if;
  -- No ledger line of a trade kind in the cards source (and none in the cosmetics source for gear).
  if exists (select 1 from jsonb_array_elements(pg -> 'sources' -> 'cards') e where e ->> 'kind' in ('escrowed', 'unescrowed', 'traded_in', 'traded_out')) then raise exception 'a ledger line of a trade kind is in the cards source'; end if;
  if exists (select 1 from jsonb_array_elements(pg -> 'sources' -> 'cosmetics') e where e ->> 'kind' in ('escrowed', 'unescrowed', 'traded_in', 'traded_out')) then raise exception 'a gear ledger line of a trade kind is in the cosmetics source'; end if;
  -- The bought pack keeps its bought line in the buyer's log, with no cards shown for a pack she traded away.
  if not exists (select 1 from jsonb_array_elements(pg -> 'sources' -> 'packs') e where e ->> 'id' = pk::text) then raise exception 'the bought pack''s line is gone from the buyer''s log'; end if;

  -- The taker's side: one line, "took", the picks out and the offer's give lines in.
  perform tests.become(gus);
  rows := log_page(null) -> 'sources' -> 'trades';
  perform tests.unbecome();
  if (select count(*) from jsonb_array_elements(rows) e) is distinct from 1 or rows -> 0 ->> 'event' <> 'took' then raise exception 'gus''s trade events read %', rows; end if;
  if rows -> 0 -> 'gave' is distinct from '[{"item": "card", "card": "splat", "n": 3}]'::jsonb or rows -> 0 -> 'got' is distinct from '[{"item": "card", "card": "sweetie", "n": 4}, {"item": "pack", "kind": "trr-booster", "month": "2026-02", "n": 1}]'::jsonb then raise exception 'the took line read %', rows -> 0; end if;
  -- The taker's own cards and cosmetics sources have no ledger line of a trade kind either.
  perform tests.become(gus);
  pg := log_page(null);
  perform tests.unbecome();
  if exists (select 1 from jsonb_array_elements(pg -> 'sources' -> 'cards' || (pg -> 'sources' -> 'cosmetics')) e where e ->> 'kind' in ('escrowed', 'unescrowed', 'traded_in', 'traded_out')) then raise exception 'a trade-kind line is in the taker''s cards or cosmetics source'; end if;
  -- A bystander's log has none; the rows function answers the caller's own only.
  perform tests.become(hal);
  rows := log_page(null) -> 'sources' -> 'trades';
  perform tests.unbecome();
  if jsonb_array_length(rows) <> 0 then raise exception 'a bystander''s log read %', rows; end if;
  -- The cursor: a page before an instant leaves out what came after it.
  perform tests.become(fay);
  if (select count(*) from my_trade_log_rows(now() - interval '1 day', 200)) is distinct from 0 then raise exception 'in_before did not bound the trade log'; end if;
  perform tests.unbecome();

  -- The alert is the offerer's, never the taker's: each end that tells writes one row for fay, none for gus.
  if (select count(*) from alerts where account = fay and kind = 'tradeTaken' and sub = tk::text and act is null and character is null) is distinct from 1 then raise exception 'the offerer was not told of the take'; end if;
  if (select count(*) from alerts where account = fay and kind = 'tradeExpired' and sub = ex::text) is distinct from 1 or (select count(*) from alerts where account = fay and kind = 'tradeClosed' and sub = cl::text) is distinct from 1 then raise exception 'the offerer was not told of an expiry and a close'; end if;
  if exists (select 1 from alerts where account in (gus, hal) and kind like 'trade%') then raise exception 'a taker or a bystander was told'; end if;
  if exists (select 1 from alerts where account = fay and kind like 'trade%' and sub = wd::text) then raise exception 'a withdrawal told the offerer who did it'; end if;
end $$;

-- ---- 5. The settings screen lists `trading`, and who may call what ----
do $$
begin
  if (select settings -> 'trading' from screen_settings) is distinct from (select value from settings where key = 'trading') then raise exception 'screen_settings does not carry trading: %', (select settings -> 'trading' from screen_settings); end if;
  if has_function_privilege('anon', 'trading_page(text,jsonb,boolean,jsonb)', 'execute') or has_function_privilege('anon', 'trades_recent(jsonb)', 'execute') or has_function_privilege('anon', 'my_trade_log_rows(timestamptz,integer)', 'execute') then raise exception 'a visitor may call a trading read'; end if;
  if not (has_function_privilege('authenticated', 'trading_page(text,jsonb,boolean,jsonb)', 'execute') and has_function_privilege('authenticated', 'trades_recent(jsonb)', 'execute')) then raise exception 'a player may not call a trading read'; end if;
  if not has_function_privilege('authenticated', 'trading_page_rows(text,jsonb,boolean,jsonb)', 'execute') or has_function_privilege('anon', 'trading_page_rows(text,jsonb,boolean,jsonb)', 'execute') then raise exception 'trading_page_rows is granted wrongly'; end if;
  -- trading_page is the screen function: an invoker (the guard holds every *_page to it), over the definer helper.
  if (select prosecdef from pg_proc where proname = 'trading_page') or not (select prosecdef from pg_proc where proname = 'trading_page_rows') then raise exception 'trading_page is not an invoker over a definer helper'; end if;
  if has_function_privilege('authenticated', 'trade_fill(jsonb,jsonb)', 'execute') or has_function_privilege('anon', 'trade_fill(jsonb,jsonb)', 'execute') then raise exception 'an API role may call trade_fill'; end if;
end $$;

-- ---- 6. The log reads by index and builds lines for the rows it returns ----
-- One account with 600 ended offers, one a day: `most` rows must cost about `most` rows read, not the account's history; and a line is built only for a row that survives the limit.
do $$
declare
  ivy uuid := tests.account('trr-ivy');
  o uuid;
  i integer;
  base_o bigint; base_e bigint; base_f bigint;
  rows integer;
  reads bigint;
  built bigint;
begin
  perform tests.character(ivy, 'Trr Ivy');
  for i in 1..600 loop
    insert into trade_offers (account, posted_at, ends_at) values (ivy, now() - make_interval(days => i), now() - make_interval(days => i) + interval '2 hours') returning id into o;
    insert into trade_lines (offer, side, n, count, card) values (o, 'give', 1, 1, 'sweetie'), (o, 'want', 1, 1, 'splat');
    insert into trade_ends (offer, how, account, at) values (o, 'withdrawn', ivy, now() - make_interval(days => i) + interval '1 hour');
  end loop;
  analyze trade_offers; analyze trade_ends; analyze trade_lines;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', ivy, 'role', 'authenticated')::text, true);
  perform set_config('enable_seqscan', 'off', true);
  select coalesce(sum(idx_tup_fetch + seq_tup_read), 0) into base_o from pg_stat_xact_user_tables where relname in ('trade_offers', 'trade_ends');
  select coalesce(sum(calls), 0) into base_f from pg_stat_xact_user_functions where funcname in ('trade_give_lines', 'trade_want_lines', 'trade_pick_lines');
  select count(*) into rows from my_trade_log_rows(null, 20) r;
  select coalesce(sum(idx_tup_fetch + seq_tup_read), 0) - base_o into reads from pg_stat_xact_user_tables where relname in ('trade_offers', 'trade_ends');
  select coalesce(sum(calls), 0) - base_f into built from pg_stat_xact_user_functions where funcname in ('trade_give_lines', 'trade_want_lines', 'trade_pick_lines');
  perform set_config('enable_seqscan', 'on', true);
  perform set_config('request.jwt.claims', '', true);
  if rows is distinct from 20 then raise exception 'the log of 600 ended offers read % rows, not 20', rows; end if;
  if reads > 400 then raise exception 'twenty log rows read % tuples of trade_offers and trade_ends: the history is read, not the page', reads; end if;
  if built is distinct from 30 then raise exception 'twenty log rows (10 posted, 10 ended) built % line lists, not 30: lines are built only for the rows the limit left', built; end if;
end $$;

-- ---- 6b. The log reads an ended offer whenever it ended: a 720-hour offer expired 33 days after its post is not dropped ----
do $$
declare
  jo uuid := tests.account('trr-jo');
  o uuid;
  i integer;
  found boolean;
begin
  perform tests.character(jo, 'Trr Jo');
  -- the old offer: posted 60 days ago, a 720-hour life, ended 27 days ago (33 days after its post)
  insert into trade_offers (account, posted_at, ends_at) values (jo, now() - interval '60 days', now() - interval '60 days' + interval '720 hours') returning id into o;
  insert into trade_lines (offer, side, n, count, card) values (o, 'give', 1, 1, 'sweetie'), (o, 'want', 1, 1, 'splat');
  insert into trade_ends (offer, how, account, at) values (o, 'expired', jo, now() - interval '27 days');
  -- newer ones, posted after it and ended before it
  for i in 1..5 loop
    insert into trade_offers (account, posted_at, ends_at) values (jo, now() - interval '50 days' + make_interval(days => i), now() - interval '40 days') returning id into o;
    insert into trade_lines (offer, side, n, count, card) values (o, 'give', 1, 1, 'sweetie'), (o, 'want', 1, 1, 'splat');
    insert into trade_ends (offer, how, account, at) values (o, 'withdrawn', jo, now() - interval '49 days' + make_interval(days => i));
  end loop;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', jo, 'role', 'authenticated')::text, true);
  -- ended events by time: the 27-day-old end is the newest; 5 posts are newer than the 60-day post, so cap 6 ended + posted cut the old post out but never the end
  select exists (select 1 from my_trade_log_rows(null, 3) r where r.event = 'expired') into found;
  perform set_config('request.jwt.claims', '', true);
  if not found then raise exception 'an offer that expired 33 days after its post is missing from the log'; end if;
end $$;

-- ---- 7. "Only ones I can fill" is bounded: a page scans at most 250 candidates ----
-- 300 open offers a hand passes the cheap tests for and the fill refuses (any 1 Sweet and any 2 common: the greedy fill takes the Sweet common card and leaves the second line short), then 2 the hand fills, older.
-- A page that hits the bound returns the rows found so far (here none) with `next` set to the last offer scanned, and its continuation finds the rest: the pages together are the unbounded set.
do $$
declare
  jon uuid := tests.account('trr-jon');
  kay uuid := tests.account('trr-kay');
  o uuid;
  i integer;
  pg jsonb;
  found uuid[] := '{}';
  expected uuid[];
  pages integer := 0;
  first_rows integer;
  first_next jsonb;
  cut boolean := false;
begin
  perform tests.character(jon, 'Trr Jon'); perform tests.character(kay, 'Trr Kay');
  insert into card_kinds (key, name, alignment, rarity, play) values ('trr-wa', 'Trr Wa', 'sweet', 'common', 'cast'), ('trr-wr', 'Trr Wr', 'sweet', 'rare', 'use'), ('trr-wx', 'Trr Wx', 'salty', 'common', 'cast') on conflict do nothing;
  insert into card_ledger (account, card, kind, price) values (kay, 'trr-wa', 'bought', 0), (kay, 'trr-wr', 'bought', 0), (kay, 'trr-wx', 'bought', 0);
  for i in 1..300 loop
    insert into trade_offers (account, posted_at, ends_at) values (jon, now() - make_interval(secs => i), now() + interval '2 days') returning id into o;
    insert into trade_open (offer, account, ends_at) values (o, jon, now() + interval '2 days');
    insert into trade_lines (offer, side, n, count, card) values (o, 'give', 1, 1, 'sweetie');
    insert into trade_lines (offer, side, n, count, group_item, alignment) values (o, 'want', 1, 1, 'card', 'sweet');
    insert into trade_lines (offer, side, n, count, group_item, rarity) values (o, 'want', 2, 2, 'card', 'common');
  end loop;
  for i in 1..2 loop
    insert into trade_offers (account, posted_at, ends_at) values (jon, now() - interval '1 hour' - make_interval(secs => i), now() + interval '2 days') returning id into o;
    insert into trade_open (offer, account, ends_at) values (o, jon, now() + interval '2 days');
    insert into trade_lines (offer, side, n, count, card) values (o, 'give', 1, 1, 'sweetie'), (o, 'want', 1, 1, 'trr-wx');
    found := found;
  end loop;
  -- What the hand fills, by the fill itself over every open offer that is not hers (no bound).
  expected := (select coalesce(array_agg(t.offer order by o2.posted_at desc, t.offer desc), '{}') from trade_open t join trade_offers o2 on o2.id = t.offer
               where t.account <> kay and t.ends_at > now()
                 and not exists (select 1 from jsonb_array_elements_text(trade_fill(trade_want_lines(t.offer), (
                   select jsonb_build_object('cards', jsonb_agg(jsonb_build_object('card', k.key, 'alignment', k.alignment, 'play', k.play, 'rarity', k.rarity, 'count', 1)), 'gear', '[]'::jsonb, 'packs', '[]'::jsonb)
                   from card_kinds k where k.key in ('trr-wa', 'trr-wr', 'trr-wx'))) -> 'missing') m where m <> '0'));
  if cardinality(expected) < 2 then raise exception 'the fixture has % fillable offers', cardinality(expected); end if;
  perform tests.become(kay);
  pg := trading_page('open', null, true, null);
  first_rows := jsonb_array_length(pg -> 'rows');
  first_next := pg -> 'next';
  loop
    found := found || (select coalesce(array_agg((e ->> 'id')::uuid), '{}') from jsonb_array_elements(pg -> 'rows') e);
    pages := pages + 1;
    exit when jsonb_typeof(pg -> 'next') is distinct from 'object' or pages > 100;
    if jsonb_array_length(pg -> 'rows') < 25 then cut := true; end if;
    pg := trading_page('open', null, true, pg -> 'next');
  end loop;
  perform tests.unbecome();
  if not cut or jsonb_typeof(first_next) is distinct from 'object' then raise exception 'no page was cut short by the bound: first page % rows, next %', first_rows, first_next; end if;
  if first_rows >= 25 then raise exception 'the first page held % rows: the bound did not cut it', first_rows; end if;
  if (select array_agg(x order by x::text) from unnest(found) x) is distinct from (select array_agg(x order by x::text) from unnest(expected) x) then raise exception 'the pages found % and the unbounded set is %', found, expected; end if;
  if pages < 2 then raise exception 'one page held it all'; end if;
end $$;
