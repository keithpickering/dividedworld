-- A sealed pack received by trade, as its new holder reads it (the Trading Post's design, docs/plans/2026-11-21-trading-post-design.md, section 5: "A sealed pack shows its kind and the month it was bought (the
-- owner's choice), never its day, its id or its buyer").
--
-- 0483's my_packs handed a pack's taker the row its buyer reads: the price, the odds, the slot, the repricing, the buyer's `source` and the exact `bought_at`. A welcome pack's `bought_at` is the second its
-- buyer's first character was made, so the taker of an anonymous offer could tie the offerer's account to a mask by it; and the log, reading that row (log_page's packs source) and the pulled rows' `pack_source`
-- (0483's my_card_ledger), told the taker "Welcome gift: a sealed ..." at the offerer's moment, or "You bought a ... for N orbs" with an Aura cost they never paid. The root cause is one: both views read the
-- buyer's purchase for whoever reads the row, where the purchase is only the buyer's fact.
--
--   1. my_packs        copied whole from 0483_trading_post.sql. To a reader who is not the pack's buyer (`packs.account`), a pack is its kind, the first instant of the month it was bought (UTC, the month an
--                      offer shows), and `source` 'traded', the way the reader came by it; `slot`, `price`, `odds` and `repriced` are null. The buyer's own rows are unchanged, traded away or not, so the log of
--                      their purchase stays true. `bought_at` keeps its name and type, truncated rather than a new column, because every reader orders and pages by it (log_page's packs source, the web's
--                      plain log read and sealedPacks): a truncated instant still orders and pages, and no reader can filter on the instant it no longer carries. `opened_at` and `contents` stay the
--                      holder's own, as 0483 made them: the opening is the holder's act.
--   2. my_card_ledger  copied whole from 0483_trading_post.sql. `pack_source` is 'traded' on a row whose pack the caller did not buy (the cards a taker pulled), so the log reads the opening of a pack received
--                      by trade as that and never as a purchase or a gift; `pack_kind` stays, as the kind is what an offer shows.
--
-- log_page is not copied: it reads both views by name, and their columns are unchanged.
-- Append-only: views only. Ways out: no state is added.
-- Masks and private facts: a pack's buyer, the second it was bought and what was paid are read by the buyer alone; a taker reads the month, which the offer they took already showed.
-- Scale at a busy instance: the same two index reads per caller as 0483's my_packs; each row adds one comparison of `packs.account` with the caller.

-- ---- 1. my_packs ----

create or replace view my_packs with (security_barrier = true) as
  select p.id,
         case when b.bought then p.slot end as slot,
         p.pack,
         case when b.bought then p.price end as price,
         case when b.bought then p.odds end as odds,
         case when (p.opened_at is not null or o.pack is not null) and h.mine then p.contents end as contents,
         case when b.bought then p.bought_at else date_trunc('month', p.bought_at at time zone 'UTC') at time zone 'UTC' end as bought_at,
         case when h.mine then coalesce(p.opened_at, o.at) end as opened_at,
         case when b.bought then p.repriced end as repriced,
         case when b.bought then p.source else 'traded' end as source,
         h.mine as held
  from packs p left join pack_openings o on o.pack = p.id
  cross join lateral (select p.account is not distinct from auth.uid() as bought) b
  cross join lateral (select case when lm.id is null then p.account else lm.to_account end is not distinct from auth.uid() as mine
                      from (select 1) one left join lateral (select x.id, x.to_account from pack_moves x where x.pack = p.id order by x.at desc, x.id desc limit 1) lm on true) h
  -- Two index reads (packs_account, pack_moves_to_account), never a scan of every pack: an `or` over the two would defeat packs_account.
  where p.id in (select b.id from packs b where b.account = auth.uid() union select m.pack from pack_moves m where m.to_account = auth.uid());
alter view my_packs set (security_invoker = false);
revoke all on my_packs from public, anon, authenticated;
grant select on my_packs to authenticated;

-- ---- 2. my_card_ledger ----

create or replace view my_card_ledger as
  select l.card, l.kind, l.act, l.price, l.at,
         case when l.kind = 'played' and a.kind = 'set' then k.trap is not null or k.play = 'cast' end as springs,
         l.pack, l.repriced, pk.pack as pack_kind,
         case when pk.id is null then null when pk.account is not distinct from auth.uid() then pk.source else 'traded' end as pack_source,
         l.offer
  from card_ledger l
  left join card_kinds k on k.key = l.card
  left join acts a on a.id = l.act
  left join packs pk on pk.id = l.pack
  where l.account = auth.uid()
  union all
  select f.card, 'returned'::text, null::uuid, 0, f.ends_at, null::boolean, null::uuid, false, null::text, null::text, null::uuid
  from face_down f
  where f.account = auth.uid() and f.ends_at <= now()
    and (select s.id from acts s where s.kind = 'spring' and (s.payload ->> 'set') = f.play::text limit 1) is null
    and (select tb.id from acts tb where tb.kind = 'take_back' and (tb.payload ->> 'set') = f.play::text limit 1) is null
    and not exists (select 1 from card_ledger m where m.kind in ('renamedOut', 'withdrawn') and m.act = f.play);
