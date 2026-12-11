-- The Trading Post's reads, the log and the alerts' engine side (docs/plans/2026-11-21-trading-post-plan.md, Task 4; design docs/plans/2026-11-21-trading-post-design.md, sections 5, 6, 8 and 9).
-- 0483 made the tables and 0484 the moves (and trade_alert and the three alert kinds); this file reads them: the fill that "Only ones I can fill" runs, the Trading Post's two pages, a player's log of their own trades,
-- and the settings screen's `trading`.
--
--   1. trade_instant, trade_fill(want, holdings)   new: SQL's twin of engine/rules/trades.ts's fillOffer, in the same JSON shapes as engine/rules/trade-fills.json, which supabase/tests/0485-trade-reads.sql runs both through. Keys compare
--                         collate "C"; packs by the instant bought, newest first, ties by id. Pure, and no API role's.
--   2. trade_give_lines, trade_want_lines, trade_pick_lines   new, internal: the lines an offer shows (a pack as its kind and the month it was bought, never its id).
--   3. trading_page(tab, item, can_fill, before) (an invoker wrapper, the screen function), trading_page_rows (the definer behind it), trades_recent(before)   new, authenticated: the open and mine tabs and Recently traded, a keyset of 25. No account, taker or pack id at any depth. Open offers are read from
--                         trade_open (0484), which holds only the offers still open, so a page's cost does not grow with every offer ever posted. Two partial indexes on trade_ends serve Recently traded and a player's log.
--   4. my_trade_log_rows(in_before, most)   new (security definer, the caller's own, as cosmetic_log_rows is): one row for each trade event the caller was party to.
--   5. log_page   copied whole from 0468_log_page_staged.sql: a `trades` source from it, and the cards source leaves out the four trade kinds (escrowed, unescrowed, traded_out, traded_in). cosmetic_log_rows needs no change: it reads
--                         gear rows by the kinds granted, given and unwrapped, none of them a trade kind, so a gear's escrow and trade rows never reach the cosmetics source (a test says so).
--   6. screen_settings   copied whole from 0442_guide_settings.sql: `trading` joins its keys.
--
-- Append-only: nothing here writes a row but through the functions of 0484; every read is a function or a view over what is there.
-- Ways out: no state is added. A taker finds an offer's state in the list at once ("no longer open" is Take's answer when a row went stale); an offerer's log says where their goods went.
-- Masks and private facts: the pages are the same for every viewer but one bit, `mine`, which tells the caller only what they know; "Only ones I can fill" is computed from the caller's own hand; no answer names an account,
--   a taker or a pack id; the log names no other side. A pack's month is coarse on purpose (design, 5). The taker of a trade is read by no function an API role may call.
-- Scale at a busy instance: the open list reads trade_open (at most openMost for each account, 5,000 offers at a thousand accounts), 26 rows by posted time and id; the item filter probes the lines' indexes joined to
--   trade_open; "Only ones I can fill" reads the caller's hand once, drops offers with an exact line the hand cannot cover by a lookup in that hand, and runs the fill over what is left (a bounded set), stopping at 26.
--   Recently traded and the log read trade_ends by its partial indexes, 26 and `most` rows.
--   "Only ones I can fill" fills at most 250 candidates in a call and one offer for each distinct want signature: a page may hold fewer than 25 rows, even none, with a non-null `next` (the last offer scanned), and the pages
--   together are the whole set. The log's ended offers are read through trade_offers_account, within 31 days of the `most`-th newest ended offer's post, and lines are built only for the rows the limit leaves.

-- ---- 1. trade_fill: SQL's twin of fillOffer ----

-- A time read as an instant; one that cannot be read sorts as the oldest, as fillOffer's `instant` does.
create function trade_instant(t text) returns timestamptz
language plpgsql stable set search_path = public, pg_temp as $$
begin
  return t::timestamptz;
exception when others then
  return '-infinity'::timestamptz;
end $$;
revoke execute on function trade_instant(text) from public, anon, authenticated, service_role;

-- engine/rules/trades.ts's fillOffer, and trade-fills.json holds the two to the same answers. `want` is a list of {"exact": {"item", "card"|"gear"|"kind"}, "n"} or {"group": {"item", "alignment"?, "play"?,
-- "rarity"?, "kind"?}, "n"}; `holdings` is {"cards": [{card, alignment, play, rarity, count}], "gear": [{gear, rarity, count}], "packs": [{id, kind, boughtAt}]}. It answers {"picks": [[pick]], "missing": [n]}, a pick
-- {"item": "card", "card", "n"}, {"item": "gear", "gear", "n"} or {"item": "pack", "pack": <the id given>, "n": 1}.
--   1. Exact lines first, in line order. 2. Then group lines, narrowest first (by how many of the HELD kinds, before any line took from them, the group matches; ties in line order).
--   3. A stack is the largest remaining, one at a time, ties by key (`card <key>`, `gear <key>`) compared collate "C"; packs by the instant bought, newest first, ties by id collate "C".
-- Pure: it reads nothing but its two arguments, so the page's "only ones I can fill" and a test run it on the same inputs. Cost declared high so a filter orders its cheaper conditions before it.
create function trade_fill(want jsonb, holdings jsonb) returns jsonb
language plpgsql stable cost 1000 set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
#variable_conflict use_column
declare
  nl integer := coalesce(jsonb_array_length(want), 0);
  s_key text[] := '{}'; s_item text[] := '{}'; s_name text[] := '{}'; s_al text[] := '{}'; s_pl text[] := '{}'; s_ra text[] := '{}'; s_left integer[] := '{}';
  ns integer;
  p_id text[]; p_kind text[]; p_taken boolean[];
  np integer;
  picks jsonb[] := '{}'; missing integer[] := '{}'; width integer[] := '{}';
  l jsonb; g jsonb; e jsonb;
  i integer; j integer; best integer; k integer; take integer;
  it text; ikey text; kinds text[];
  exact_key text; kind_want text; ok boolean;
  ordered integer[];
begin
  select coalesce(array_agg('card ' || (c ->> 'card')), '{}'), coalesce(array_agg('card'::text), '{}'), coalesce(array_agg(c ->> 'card'), '{}'), coalesce(array_agg(c ->> 'alignment'), '{}'),
         coalesce(array_agg(c ->> 'play'), '{}'), coalesce(array_agg(c ->> 'rarity'), '{}'), coalesce(array_agg((c ->> 'count')::integer), '{}')
    into s_key, s_item, s_name, s_al, s_pl, s_ra, s_left
  from jsonb_array_elements(coalesce(holdings -> 'cards', '[]')) c where (c ->> 'count')::integer > 0;
  ns := cardinality(s_key);
  select s_key || coalesce(array_agg('gear ' || (c ->> 'gear')), '{}'), s_item || coalesce(array_agg('gear'::text), '{}'), s_name || coalesce(array_agg(c ->> 'gear'), '{}'),
         s_al || coalesce(array_agg(null::text), '{}'), s_pl || coalesce(array_agg(null::text), '{}'), s_ra || coalesce(array_agg(c ->> 'rarity'), '{}'), s_left || coalesce(array_agg((c ->> 'count')::integer), '{}')
    into s_key, s_item, s_name, s_al, s_pl, s_ra, s_left
  from jsonb_array_elements(coalesce(holdings -> 'gear', '[]')) c where (c ->> 'count')::integer > 0;
  ns := cardinality(s_key);
  select coalesce(array_agg(x.id order by x.t desc, x.id collate "C"), '{}'), coalesce(array_agg(x.kind order by x.t desc, x.id collate "C"), '{}')
    into p_id, p_kind
  from (select p ->> 'id' as id, p ->> 'kind' as kind, trade_instant(p ->> 'boughtAt') as t from jsonb_array_elements(coalesce(holdings -> 'packs', '[]')) p) x;
  np := cardinality(p_id);
  p_taken := array_fill(false, array[np]);
  kinds := coalesce((select array_agg(distinct pk) from unnest(p_kind) pk), '{}');
  for i in 1..nl loop
    picks := picks || '[]'::jsonb;
    missing := missing || (want -> (i - 1) ->> 'n')::integer;
  end loop;

  -- 1. Exact lines, in line order.
  for i in 1..nl loop
    l := want -> (i - 1);
    continue when not (l ? 'exact');
    e := l -> 'exact';
    it := e ->> 'item';
    if it = 'pack' then
      for j in 1..np loop
        exit when missing[i] = 0;
        if not p_taken[j] and p_kind[j] = e ->> 'kind' then
          p_taken[j] := true; missing[i] := missing[i] - 1;
          picks[i] := picks[i] || jsonb_build_object('item', 'pack', 'pack', p_id[j], 'n', 1);
        end if;
      end loop;
    else
      exact_key := it || ' ' || (e ->> it);
      while missing[i] > 0 loop
        best := null;
        for j in 1..ns loop
          if s_left[j] > 0 and s_key[j] = exact_key then best := j; exit; end if;
        end loop;
        exit when best is null;
        take := least(s_left[best], missing[i]);
        s_left[best] := s_left[best] - take; missing[i] := missing[i] - take;
        picks[i] := picks[i] || jsonb_build_object('item', it, it, s_name[best], 'n', take);
      end loop;
    end if;
  end loop;

  -- 2. Group lines, narrowest first: how many held kinds each matches, on the holdings as given.
  for i in 1..nl loop
    width := width || 0;
    l := want -> (i - 1);
    continue when not (l ? 'group');
    g := l -> 'group';
    it := g ->> 'item';
    if it = 'pack' then
      width[i] := (select count(*) from unnest(kinds) pk where g ->> 'kind' is null or g ->> 'kind' = pk);
    else
      width[i] := (select count(*) from generate_subscripts(s_key, 1) sx
                   where s_item[sx] = it and (g ->> 'rarity' is null or g ->> 'rarity' = s_ra[sx])
                     and (it = 'gear' or ((g ->> 'alignment' is null or g ->> 'alignment' = s_al[sx]) and (g ->> 'play' is null or g ->> 'play' = s_pl[sx]))));
    end if;
  end loop;
  select coalesce(array_agg(x.gs order by x.w, x.gs), '{}') into ordered
  from (select gs, width[gs] as w from generate_series(1, nl) gs where want -> (gs - 1) ? 'group') x;
  foreach i in array ordered loop
    g := want -> (i - 1) -> 'group';
    it := g ->> 'item';
    if it = 'pack' then
      for j in 1..np loop
        exit when missing[i] = 0;
        if not p_taken[j] and (g ->> 'kind' is null or g ->> 'kind' = p_kind[j]) then
          p_taken[j] := true; missing[i] := missing[i] - 1;
          picks[i] := picks[i] || jsonb_build_object('item', 'pack', 'pack', p_id[j], 'n', 1);
        end if;
      end loop;
    else
      while missing[i] > 0 loop
        best := null;
        for j in 1..ns loop
          continue when s_left[j] <= 0 or s_item[j] <> it;
          continue when g ->> 'rarity' is not null and g ->> 'rarity' <> s_ra[j];
          continue when it = 'card' and ((g ->> 'alignment' is not null and g ->> 'alignment' <> s_al[j]) or (g ->> 'play' is not null and g ->> 'play' <> s_pl[j]));
          if best is null or s_left[j] > s_left[best] or (s_left[j] = s_left[best] and s_key[j] collate "C" < s_key[best] collate "C") then best := j; end if;
        end loop;
        exit when best is null;
        take := least(s_left[best], missing[i]);
        s_left[best] := s_left[best] - take; missing[i] := missing[i] - take;
        picks[i] := picks[i] || jsonb_build_object('item', it, it, s_name[best], 'n', take);
      end loop;
    end if;
  end loop;
  return jsonb_build_object('picks', coalesce(to_jsonb(picks), '[]'::jsonb), 'missing', coalesce(to_jsonb(missing), '[]'::jsonb));
end $$;
revoke execute on function trade_fill(jsonb, jsonb) from public, anon, authenticated, service_role;

-- ---- 2. The lines an offer shows, in the words the pages share ----

-- Three internal readers, no API role's (the definers below call them): an offer's give lines, its want lines in the engine's WantLine shape, and what its taker gave. A pack is its kind and the month it was bought (UTC), never its
-- id; a card or gear is its key and a count. No line carries an account.
create function trade_give_lines(offer uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(case when l.card is not null then jsonb_build_object('item', 'card', 'card', l.card, 'n', l.count)
                                 when l.gear is not null then jsonb_build_object('item', 'gear', 'gear', l.gear, 'n', l.count)
                                 else jsonb_build_object('item', 'pack', 'kind', p.pack, 'month', to_char(p.bought_at at time zone 'UTC', 'YYYY-MM'), 'n', 1) end order by l.n), '[]'::jsonb)
  from trade_lines l left join packs p on p.id = l.pack
  where l.offer = trade_give_lines.offer and l.side = 'give'
$$;
revoke execute on function trade_give_lines(uuid) from public, anon, authenticated, service_role;

create function trade_want_lines(offer uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(case
           when l.group_item is null then jsonb_build_object('exact', case when l.card is not null then jsonb_build_object('item', 'card', 'card', l.card)
                                                                           when l.gear is not null then jsonb_build_object('item', 'gear', 'gear', l.gear)
                                                                           else jsonb_build_object('item', 'pack', 'kind', l.pack_kind) end, 'n', l.count)
           else jsonb_build_object('group', jsonb_strip_nulls(jsonb_build_object('item', l.group_item, 'alignment', l.alignment, 'play', l.play, 'rarity', l.rarity, 'kind', l.pack_kind)), 'n', l.count) end order by l.n), '[]'::jsonb)
  from trade_lines l
  where l.offer = trade_want_lines.offer and l.side = 'want'
$$;
revoke execute on function trade_want_lines(uuid) from public, anon, authenticated, service_role;

-- What the taker gave: one entry for each card, gear, or kind and month of pack, in the order of the first line it filled; copies of one thing are summed.
create function trade_pick_lines(offer uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.j order by x.line, x.item, x.sort_key collate "C"), '[]'::jsonb)
  from (select min(k.line) as line, k.item, k.sort_key,
               case k.item when 'card' then jsonb_build_object('item', 'card', 'card', k.key, 'n', sum(k.count))
                           when 'gear' then jsonb_build_object('item', 'gear', 'gear', k.key, 'n', sum(k.count))
                           else jsonb_build_object('item', 'pack', 'kind', k.key, 'month', k.month, 'n', sum(k.count)) end as j
        from (select t.line, t.count,
                     case when t.card is not null then 'card' when t.gear is not null then 'gear' else 'pack' end as item,
                     coalesce(t.card, t.gear, p.pack) as key,
                     to_char(p.bought_at at time zone 'UTC', 'YYYY-MM') as month,
                     coalesce(t.card, t.gear, p.pack) || ' ' || coalesce(to_char(p.bought_at at time zone 'UTC', 'YYYY-MM'), '') as sort_key
              from trade_picks t left join packs p on p.id = t.pack
              where t.offer = trade_pick_lines.offer) k
        group by k.item, k.key, k.month, k.sort_key) x
$$;
revoke execute on function trade_pick_lines(uuid) from public, anon, authenticated, service_role;

-- ---- 3. The pages ----

-- The open list's order is posted time, then id (a keyset); each key is read through these.
create index trade_ends_taken on trade_ends (at desc, offer desc) where how = 'taken';
create index trade_ends_taker on trade_ends (taker, at desc) where taker is not null;

-- trading_page(tab, item, can_fill, before): a page of 25 offers, newest first. `tab` is 'open' (every open offer, the caller's own marked `mine`) or 'mine' (the caller's open offers). `item` narrows to the offers a line
-- of which names that item exactly, on either side: {"item": "card", "card"}, {"item": "gear", "gear"} or {"item": "pack", "kind"} (a pack given is read by its kind). `can_fill` (the open tab) keeps the offers the
-- caller's own hand fills in full, their own never, by the same trade_fill that Take's prefill agrees with. `before` is the keyset, {"at", "id"}, the `next` of the page before.
-- Answers {rows: [{id, give, want, posted_at, ends_at, mine}], next: {at, id} | null, open: <the caller's open offers>, openMost}. With `can_fill` a call fills at most 250 candidates, so a page may hold fewer than 25 rows, or none,
-- and still have a non-null `next`: the key of the last offer scanned. A caller goes on with `next` until it is null (the pages together are the whole set), and keeps asking when a page is short and `next` is not null. No account, taker or pack id at any depth.
-- Open offers are read from trade_open (bounded by openMost for each account), never by an anti-join over every offer ever posted. The caller's hand is read once; the fill runs over the offers left after the cheap
-- tests (an exact line the hand cannot cover ends an offer's candidacy before the fill is asked).
create function trading_page_rows(tab text, item jsonb, can_fill boolean, before jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  -- Read from the settings row and not through setting(), which refuses an instance that has none: a page of an instance without the Trading Post's setting answers openMost null.
  most integer := (select (s.value ->> 'openMost')::integer from settings s where s.key = 'trading');
  offers uuid[];
  hold jsonb;
  ids uuid[] := '{}';
  cands uuid[];
  cand uuid;
  last_scanned uuid;
  scanned integer := 0;
  bounded boolean := false;
  memo jsonb := '{}';
  sig text;
  fits boolean;
  b_at timestamptz := nullif(trading_page_rows.before ->> 'at', '')::timestamptz;
  b_id uuid := nullif(trading_page_rows.before ->> 'id', '')::uuid;
  v_rows jsonb;
  v_next jsonb;
  v_open integer := 0;
  ikey text;
begin
  if trading_page_rows.tab is null or trading_page_rows.tab not in ('open', 'mine') then raise exception 'tab is open or mine' using errcode = '22023'; end if;
  if trading_page_rows.item is not null and jsonb_typeof(trading_page_rows.item) <> 'null' and jsonb_typeof(trading_page_rows.item) <> 'object' then raise exception 'item is a card, a gear or a pack kind' using errcode = '22023'; end if;
  if trading_page_rows.item is not null and jsonb_typeof(trading_page_rows.item) = 'object' then
    ikey := trading_page_rows.item ->> 'item';
    if ikey = 'card' and jsonb_typeof(trading_page_rows.item -> 'card') = 'string' then
      offers := array(select l.offer from trade_lines l join trade_open t on t.offer = l.offer where l.card = trading_page_rows.item ->> 'card' and t.ends_at > now());
    elsif ikey = 'gear' and jsonb_typeof(trading_page_rows.item -> 'gear') = 'string' then
      offers := array(select l.offer from trade_lines l join trade_open t on t.offer = l.offer where l.gear = trading_page_rows.item ->> 'gear' and t.ends_at > now());
    elsif ikey = 'pack' and jsonb_typeof(trading_page_rows.item -> 'kind') = 'string' then
      offers := array(select l.offer from trade_lines l join trade_open t on t.offer = l.offer where l.pack_kind = trading_page_rows.item ->> 'kind' and t.ends_at > now()
                      union select l.offer from trade_lines l join packs p on p.id = l.pack join trade_open t on t.offer = l.offer where p.pack = trading_page_rows.item ->> 'kind' and t.ends_at > now());
    else raise exception 'item is a card, a gear or a pack kind' using errcode = '22023'; end if;
  end if;
  if me is null then return jsonb_build_object('rows', '[]'::jsonb, 'next', null, 'open', 0, 'openMost', most); end if;
  select count(*) into v_open from trade_open t where t.account = me and t.ends_at > now();

  if trading_page_rows.tab = 'mine' then
    select coalesce(array_agg(x.id order by x.posted_at desc, x.id desc), '{}') into ids
    from (select o.id, o.posted_at from trade_open t join trade_offers o on o.id = t.offer
          where t.account = me and t.ends_at > now() and (b_at is null or (o.posted_at, o.id) < (b_at, b_id)) and (offers is null or o.id = any (offers))
          order by o.posted_at desc, o.id desc limit 26) x;
  elsif not coalesce(trading_page_rows.can_fill, false) then
    select coalesce(array_agg(x.id order by x.posted_at desc, x.id desc), '{}') into ids
    from (select o.id, o.posted_at from trade_open t join trade_offers o on o.id = t.offer
          where t.ends_at > now() and (b_at is null or (o.posted_at, o.id) < (b_at, b_id)) and (offers is null or o.id = any (offers))
          order by o.posted_at desc, o.id desc limit 26) x;
  else
    -- The caller's hand, once: cards by what card_held counts (a keep card is never held to trade), gear free of what their characters wear, and the sealed packs they hold.
    hold := jsonb_build_object(
      'cards', coalesce((select jsonb_agg(jsonb_build_object('card', k.key, 'alignment', k.alignment, 'play', k.play, 'rarity', k.rarity, 'count', h.n))
                         from (select c.card, card_held(me, c.card) as n from (select distinct l.card from card_ledger l where l.account = me) c) h
                         join card_kinds k on k.key = h.card where h.n > 0 and k.play in ('cast', 'set', 'use')), '[]'::jsonb),
      'gear', coalesce((select jsonb_agg(jsonb_build_object('gear', k.key, 'rarity', k.rarity, 'count', h.n))
                        from (select g.gear, gear_held(me, g.gear) - coalesce((select count(*) from characters c join gear_worn w on w.character = c.id where c.owner = me and w.gear = g.gear), 0) as n
                              from (select distinct l.gear from gear_ledger l where l.account = me) g) h
                        join gear_kinds k on k.key = h.gear where h.n > 0), '[]'::jsonb),
      'packs', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.pack, 'boughtAt', p.bought_at))
                         from packs p
                         where p.id in (select b.id from packs b where b.account = me union select m.pack from pack_moves m where m.to_account = me)
                           and p.opened_at is null and not exists (select 1 from pack_openings po where po.pack = p.id) and pack_holder(p.id) = me), '[]'::jsonb));
    -- The offers left after the cheap tests, newest first (the keyset applied), then the fill over them one at a time until a page and one more are found: an order by with a limit would run the fill over every
    -- candidate before it sorted. The cheap tests are sound for the fill: exact lines are filled first and from their own item, so an exact line the hand cannot cover cannot be filled; and a group line needs as many
    -- copies in the hand that match it as it asks for, whatever the other lines take.
    with held as materialized (
      select 'card' as it, e ->> 'card' as k, e ->> 'alignment' as al, e ->> 'play' as pl, e ->> 'rarity' as ra, (e ->> 'count')::integer as c from jsonb_array_elements(hold -> 'cards') e
      union all select 'gear', e ->> 'gear', null, null, e ->> 'rarity', (e ->> 'count')::integer from jsonb_array_elements(hold -> 'gear') e
      union all select 'pack', e ->> 'kind', null, null, null, 1 from jsonb_array_elements(hold -> 'packs') e),
    kinds as materialized (select h.it, h.k, h.al, h.pl, h.ra, sum(h.c)::integer as c from held h group by h.it, h.k, h.al, h.pl, h.ra),
    -- The open offers first, on their own (a join of trade_open and trade_offers the planner can hash), then the tests above them.
    open_now as materialized (select o.id, o.posted_at from trade_open t join trade_offers o on o.id = t.offer
                              where t.ends_at > now() and t.account <> me and (b_at is null or (o.posted_at, o.id) < (b_at, b_id)) and (offers is null or o.id = any (offers)))
    select coalesce(array_agg(x.id order by x.posted_at desc, x.id desc), '{}') into cands
    from (select o.id, o.posted_at from open_now o
          where not exists (select 1 from trade_lines l
                            where l.offer = o.id and l.side = 'want'
                              and case when l.group_item is null
                                       then coalesce((select h.c from kinds h where h.it = case when l.card is not null then 'card' when l.gear is not null then 'gear' else 'pack' end
                                                                                 and h.k = coalesce(l.card, l.gear, l.pack_kind)), 0)
                                       else coalesce((select sum(h.c) from kinds h where h.it = l.group_item and (l.alignment is null or l.alignment = h.al) and (l.play is null or l.play = h.pl)
                                                                                      and (l.rarity is null or l.rarity = h.ra) and (l.group_item <> 'pack' or l.pack_kind is null or l.pack_kind = h.k)), 0) end < l.count)
            and (select sum(l.count) from trade_lines l where l.offer = o.id and l.side = 'want') <= (select coalesce(sum(h.c), 0) from kinds h)
          order by o.posted_at desc, o.id desc) x;
    -- At most 250 candidates are filled in a call, and an offer whose want lines are the same as one already filled in this call is not filled again (a busy instance's offers are many of a few shapes). A call that
    -- reaches the 250th before it has a page and one more returns the rows it has, which may be fewer than 25 or none, with `next` the key of the last offer it scanned: the next call goes on from there, and the pages
    -- together are the whole set.
    foreach cand in array cands loop
      if scanned = 250 then bounded := true; exit; end if;
      scanned := scanned + 1;
      last_scanned := cand;
      sig := md5(trade_want_lines(cand)::text);
      if memo ? sig then
        fits := (memo ->> sig)::boolean;
      else
        fits := not exists (select 1 from jsonb_array_elements_text(trade_fill(trade_want_lines(cand), hold) -> 'missing') m where m <> '0');
        memo := memo || jsonb_build_object(sig, fits);
      end if;
      if fits then
        ids := ids || cand;
        exit when cardinality(ids) = 26;
      end if;
    end loop;
  end if;

  if bounded and cardinality(ids) <= 25 then
    select jsonb_build_object('at', o.posted_at, 'id', o.id) into v_next from trade_offers o where o.id = last_scanned;
  elsif cardinality(ids) > 25 then
    select jsonb_build_object('at', o.posted_at, 'id', o.id) into v_next from trade_offers o where o.id = ids[25];
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'give', trade_give_lines(o.id), 'want', trade_want_lines(o.id), 'posted_at', o.posted_at, 'ends_at', o.ends_at, 'mine', o.account = me)
                            order by o.posted_at desc, o.id desc), '[]'::jsonb) into v_rows
  from trade_offers o where o.id = any (ids[1:25]);
  return jsonb_build_object('rows', v_rows, 'next', v_next, 'open', v_open, 'openMost', most);
end $$;
-- trading_page_rows is the definer that reads the closed tables; the screen function the web calls, trading_page, is an invoker wrapper over it, as the screen-function guard (e2e/0016-screen-reads.ts) holds every `*_page` to be
-- (a SCREEN_HELPERS entry, as cosmetic_log_rows is for log_page). The helper takes the caller from auth.uid() and returns what the wrapper returns.
revoke execute on function trading_page_rows(text, jsonb, boolean, jsonb) from public, anon, service_role;
grant execute on function trading_page_rows(text, jsonb, boolean, jsonb) to authenticated;

create function trading_page(tab text, item jsonb, can_fill boolean, before jsonb) returns jsonb
language plpgsql stable set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
#variable_conflict use_column
begin
  return trading_page_rows(trading_page.tab, trading_page.item, trading_page.can_fill, trading_page.before);
end $$;
revoke execute on function trading_page(text, jsonb, boolean, jsonb) from public, anon, service_role;
grant execute on function trading_page(text, jsonb, boolean, jsonb) to authenticated;

-- trades_recent(before): taken offers by the time they were taken, newest first, 25 to a page. Each: {id, give: the offer's lines, got: what the taker gave (cards and gear by key, a pack by kind and month), at: the end's time}.
-- {rows, next}. No account, no taker, no pack id: an offer id is a random key of the offer alone. The taker is nowhere in the answer.
create function trades_recent(before jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
#variable_conflict use_column
declare
  b_at timestamptz := nullif(trades_recent.before ->> 'at', '')::timestamptz;
  b_id uuid := nullif(trades_recent.before ->> 'id', '')::uuid;
  ids uuid[];
  v_next jsonb;
  v_rows jsonb;
begin
  if auth.uid() is null then return jsonb_build_object('rows', '[]'::jsonb, 'next', null); end if;
  select coalesce(array_agg(x.offer order by x.at desc, x.offer desc), '{}') into ids
  from (select e.offer, e.at from trade_ends e where e.how = 'taken' and (b_at is null or (e.at, e.offer) < (b_at, b_id)) order by e.at desc, e.offer desc limit 26) x;
  if cardinality(ids) > 25 then
    select jsonb_build_object('at', e.at, 'id', e.offer) into v_next from trade_ends e where e.offer = ids[25];
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', e.offer, 'give', trade_give_lines(e.offer), 'got', trade_pick_lines(e.offer), 'at', e.at) order by e.at desc, e.offer desc), '[]'::jsonb) into v_rows
  from trade_ends e where e.offer = any (ids[1:25]);
  return jsonb_build_object('rows', v_rows, 'next', v_next);
end $$;
revoke execute on function trades_recent(jsonb) from public, anon, service_role;
grant execute on function trades_recent(jsonb) to authenticated;

-- ---- 4. The log's trade lines ----

-- my_trade_log_rows(in_before, most): one row for each trade event the caller was party to, newest first, `most` at most (1000): `posted` (what was set aside, what it asks and when it ends), `taken` (the caller's offer was
-- taken: what went out, what came in), `took` (the caller took an offer: what they gave, what they got), `withdrawn`, `expired` and `closed` (what came back). Columns: event, offer (the caller's own offer or the one they took),
-- at, gave, got, want, ends_at. `gave` and `got` are lists of {item, card|gear|kind+month, n}. Never the other side: no account, no character, no pack id.
create function my_trade_log_rows(in_before timestamptz default null, most integer default 200)
returns table (event text, offer uuid, at timestamptz, gave jsonb, got jsonb, want jsonb, ends_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  cap integer := least(greatest(my_trade_log_rows.most, 0), 1000);
  upto timestamptz := coalesce(my_trade_log_rows.in_before, 'infinity');
  floor timestamptz;
begin
  if me is null then return; end if;
  -- The caller's ended offers by the time they ended, bound through trade_offers_account (account, posted_at) and not by reading every offer they ever posted. An end follows its post by at most an offer's life (720 hours, the
  -- most trading.offerHours may be) and the sweep's lag, taken as a day: so the `cap` newest ends are among the offers posted no earlier than 31 days before the post of the `cap`-th newest-posted offer that has ended
  -- (that offer's own end is no earlier than its post, so `cap` ends are at least that late). `floor` is that post less 31 days, and the start of time when the caller has fewer than `cap` ended offers.
  select coalesce(min(x.posted_at) - interval '31 days', '-infinity') into floor
  from (select o.posted_at from trade_offers o where o.account = me and o.posted_at <= upto and exists (select 1 from trade_ends e where e.offer = o.id and e.at <= upto)
        order by o.posted_at desc limit cap) x
  having count(*) = cap;
  floor := coalesce(floor, '-infinity');
  -- The rows first, as (event, offer, at) alone and cut to `cap`; the lines are built only for the rows that survive.
  return query
  select u.event, u.offer, u.at,
         case when u.event in ('posted', 'taken') then trade_give_lines(u.offer) when u.event = 'took' then trade_pick_lines(u.offer) end,
         case when u.event = 'posted' then null when u.event = 'taken' then trade_pick_lines(u.offer) else trade_give_lines(u.offer) end,
         case when u.event = 'posted' then trade_want_lines(u.offer) end,
         case when u.event = 'posted' then o.ends_at end
  from (select r.event, r.offer, r.at from (
    (select 'posted'::text as event, o.id as offer, o.posted_at as at from trade_offers o where o.account = me and o.posted_at <= upto order by o.posted_at desc, o.id desc limit cap)
    union all
    (select e.how, o.id, e.at from trade_offers o join trade_ends e on e.offer = o.id where o.account = me and o.posted_at between floor and upto and e.at <= upto order by e.at desc, o.id desc limit cap)
    union all
    (select 'took', e.offer, e.at from trade_ends e where e.taker = me and e.at <= upto order by e.at desc, e.offer desc limit cap)
  ) r order by r.at desc, r.event, r.offer limit cap) u
  join trade_offers o on o.id = u.offer
  order by u.at desc, u.event, u.offer;
end $$;
revoke execute on function my_trade_log_rows(timestamptz, integer) from public, anon, service_role;
grant execute on function my_trade_log_rows(timestamptz, integer) to authenticated;

-- ---- 5. log_page: a `trades` source, and the trade kinds out of `cards` ----

-- log_page, copied whole from 0468_log_page_staged.sql (its latest definition): a `trades` source from my_trade_log_rows, and the cards source leaves out the four trade kinds of the card ledger (a trade is one line of its
-- own, so nothing shows twice). The cosmetics source needed no change: cosmetic_log_rows reads gear rows by named kinds (granted, given, unwrapped), none of them a trade kind.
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
            FROM bn x), '[]'::jsonb), 'falls', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.infraction) AS jsonb_agg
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
               UNION SELECT x."character" FROM wd x WHERE (NOT (x."character" IN ( SELECT m.id FROM mine m)))),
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


-- ---- 6. screen_settings lists `trading` ----

-- screen_settings, copied whole from 0442_guide_settings.sql (its latest): the `trading` setting joins the key list (offerHours, openMost, linesMost and copiesMost, which the page's forms read). Grants as they were.
create or replace view screen_settings as
  select coalesce(jsonb_object_agg(s.key, s.value), '{}'::jsonb)
         || jsonb_build_object('cardEconomy', (
              select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
              from settings x cross join lateral jsonb_each(x.value) e
              where x.key = 'economy' and jsonb_typeof(x.value) = 'object'
                and e.key in (select unnest(k.reads) from card_kinds k)))
         || jsonb_build_object('groups', (
              select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', g.key, 'name', g.name, 'badge', g.badge, 'color', g.color, 'stripe', g.stripe, 'staff', g.condition = 'staff'))
                                        order by g.source = 'conferred', coalesce(g.rung, 0), g.key), '[]'::jsonb) from group_kinds g)) as settings
  from settings s
  where s.key in ('postsPerPage', 'hotReplies', 'editGrace', 'reactionCap', 'crowdPayEach', 'crowdFloor', 'crowdPayMost', 'charactersPerPlayer', 'invitesPerPlayer', 'inviteLifetime',
                  'turnCooldown', 'walletCap', 'postMaxLength', 'titleMaxLength', 'registrationMode', 'settlementLength', 'cardSettings',
                  'presencePollSeconds', 'presenceWindow', 'toastDefaults', 'economy', 'searchLanguage', 'searchRankPool', 'pronouns', 'setLasts',
                  'oldVoiceWindow', 'oldVoicePromptFloor',
                  'pollOptionsMax', 'pollQuestionMax', 'pollOptionMax', 'pollLastsMin', 'pollLastsMax',
                  'systemEnabled', 'seasonLength',
                  'trading');
