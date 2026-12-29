-- One Log read (docs/plans/2026-12-27-log-page-reads-plan.md, Task 4). log_page(in_before), the read before 0690, is gone, and log_page(in_before, in_most) is the only one, with in_most 200 where a call names none.
--
--   log_page(timestamptz)            dropped.
--   log_page(timestamptz, integer)   0705's text, whole, with two changes: `in_most` is 200 by default, and a comment no longer points at the dropped read. Its grants stay as 0695 gave them (authenticated alone).
--   my_gives (0463)                  dropped: the older pages of the read before 0695 asked it for what a page's boxes hold, and the page carries that itself (`gives`).
--   my_cosmetic_log (0213)           dropped: the same older pages were its only reader.
--
-- Kept: cosmetic_log_rows and my_trade_log_rows, which log_page calls, and every other my_* view of the log, which it reads.
--
-- A browser tab opened before the release that holds 0695 calls log_page with `in_before` alone. The default answers it: the same document, with `before` and `newestSettlement` beside what it knows. The drop comes first, since beside
-- the old function a call with one argument would fit both. This file is one transaction, so no call finds neither.
--
-- Nothing is a new state, so there is no way out to name. No Act, table, index or row is touched.
begin;

drop function public.log_page(timestamptz);

CREATE OR REPLACE FUNCTION public.log_page(in_before timestamp with time zone, in_most integer DEFAULT 200)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  v_most integer := least(greatest(coalesce(log_page.in_most, 200), 1), 200);
  -- the page's window, both ends in it
  v_lo timestamptz := '-infinity';
  v_hi timestamptz := coalesce(log_page.in_before, 'infinity');
  v_next timestamptz;
  v_keys integer; v_newest timestamptz; v_oldest timestamptz; v_at timestamptz[];
  v_what text[]; v_ref text[];
  v_k jsonb := '{}';
  -- the sources
  v_ledger jsonb := '[]'; v_wallet jsonb := '[]'; v_cards jsonb := '[]'; v_packs jsonb := '[]'; v_po jsonb := '[]'; v_wr jsonb := '[]'; v_dr jsonb := '[]'; v_wd jsonb := '[]'; v_sv jsonb := '[]';
  v_se jsonb := '[]'; v_ca jsonb := '[]'; v_en jsonb := '[]'; v_inf jsonb := '[]'; v_bn jsonb := '[]'; v_du jsonb := '[]'; v_fl jsonb := '[]'; v_gm jsonb := '[]'; v_rp jsonb := '[]'; v_ap jsonb := '[]';
  v_cs jsonb := '[]'; v_cp jsonb := '[]'; v_bl jsonb := '[]'; v_pcl jsonb := '[]'; v_mv jsonb := '[]'; v_tr jsonb := '[]'; v_le jsonb := '[]'; v_pn jsonb := '[]';
  v_shares jsonb := '[]'; v_scored jsonb := '[]'; v_turns jsonb := '[]';
  -- what the rows name
  v_named uuid[] := '{}'; v_mine uuid[] := '{}'; v_since timestamptz[] := '{}'; v_pe uuid[] := '{}'; v_turn_acts uuid[] := '{}'; v_saves uuid[] := '{}'; v_card_acts uuid[] := '{}';
  v_acts jsonb := '[]'; v_ac_people uuid[] := '{}'; v_reach_people uuid[] := '{}'; v_th uuid[] := '{}'; v_reach_threads uuid[] := '{}'; v_reach_boards uuid[] := '{}'; v_reached uuid[];
  v_people jsonb := '[]'; v_threads jsonb := '[]'; v_boards jsonb := '[]'; v_states jsonb := '[]'; v_gives jsonb := '[]'; v_standings jsonb := '[]'; v_season jsonb;
  v_ledger_newest bigint; v_crowd_newest bigint; v_settled bigint; v_ends timestamptz; v_newest_settlement jsonb := 'null';
  v_a uuid[];
begin
  -- 1. The lines' names, and the page's edge.
  select array_agg(k.what), array_agg(k.ref), array_agg(k.at) into v_what, v_ref, v_at from log_keys(log_page.in_before, v_most) k;
  v_keys := coalesce(cardinality(v_at), 0);
  if v_keys > v_most then
    select max(a), min(a) into v_newest, v_oldest from unnest(v_at) a;
    if v_newest = v_oldest then
      v_lo := v_newest;
      v_hi := v_newest;
      if v_newest > '-infinity' then
        if exists (select 1 from log_keys(v_newest - interval '1 microsecond', 1)) then v_next := v_newest - interval '1 microsecond'; end if;
      end if;
    else
      -- the (in_most + 1)th's time: the page is every line newer than it, and the next starts at it. Nothing is older than '-infinity', whose successor is the earliest finite time.
      v_next := v_oldest;
      v_lo := case when v_oldest = '-infinity' then timestamptz '4713-01-01 00:00:00+00 BC' else v_oldest + interval '1 microsecond' end;
    end if;
  end if;
  select coalesce(jsonb_object_agg(g.what, g.refs), '{}') into v_k
    from (select u.what, jsonb_agg(u.ref) as refs from unnest(v_what, v_ref, v_at) u(what, ref, at) where u.at >= v_lo group by u.what) g;

  -- 2. The details, only of the sources that have a line on the page. A name asked with `= any` holds only the page's keys, so no time is asked beside it: a plan could else walk every Act of the window by acts_created.
  if v_k ? 'ledger' then
    v_a := '{}';
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.ends_at desc, x.settlement, x."character", x.reason), '[]') into v_ledger
      from (select l.settlement, l.starts_at, l.ends_at, l."character", l.reason, l.amount, l.shares_kept, l.params, l.multiplier from my_ledger l
             where l.settlement = any (array(select jsonb_array_elements_text(v_k -> 'ledger'))::bigint[])) x;
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.settlement desc, x."character", x.reason, x.card, x.act, x.quadrant), '[]'), coalesce(array_agg(x.act) filter (where x.act is not null), '{}') into v_shares, v_a
      from (select s.settlement, s."character", s.reason, s.act, s.quadrant, s.amount, s.card from my_ledger_shares s
             where s.settlement = any (array(select jsonb_array_elements_text(v_k -> 'ledger'))::bigint[])) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'wallet' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.settlement, x.kind, x.ref, x.change, x.overflow, x.floored, x.balance_after), '[]'),
           coalesce(array_agg(x.ref) filter (where x.kind in ('bribe', 'gift_out', 'gift_in') and x.ref is not null), '{}')
      into v_wallet, v_a
      from (select e.settlement, e.kind, e.change, e.overflow, e.floored, e.balance_after, e.ref, e.at from my_wallet_events e where e.at >= v_lo and e.at <= v_hi) x;
    v_named := v_named || v_a;
    -- the caller's own crowd rows for the settlements the page's wallet rows name, with each window
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.settlement desc, x.act::text collate "C"), '[]'), coalesce(array_agg(x.act), '{}') into v_cp, v_a
      from (select c.settlement, c.act, c.most, s.starts_at, s.ends_at from my_crowd_paid c join settlements s on s.id = c.settlement
             where c.settlement = any (array(select (w ->> 'settlement')::bigint from jsonb_array_elements(v_wallet) w where w ->> 'kind' = 'crowd' and w ->> 'settlement' is not null))) x;
    v_named := v_named || v_a;
  end if;
  if v_k ?| array['cards', 'back'] then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.card, x.kind, x.act, x.price, x.pack), '[]'), coalesce(array_agg(x.act) filter (where x.act is not null), '{}') into v_cards, v_card_acts
      from (select c.card, c.kind, c.act, c.price, c.at, c.springs, c.pack, c.repriced, c.pack_kind, c.pack_source from my_card_ledger c
             where c.at >= v_lo and c.at <= v_hi and c.offer is null) x;
    v_named := v_named || v_card_acts;
  end if;
  if v_k ? 'packs' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.bought_at desc, x.id), '[]') into v_packs
      from (select p.id, p.pack, p.price, p.repriced, p.contents, p.bought_at, p.source from my_packs p where p.id = any (array(select jsonb_array_elements_text(v_k -> 'packs'))::uuid[])) x;
  end if;
  if v_k ? 'playsOnMine' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.play), '[]'), coalesce(array_agg(x.play) || array_agg(x.post) filter (where x.post is not null), '{}') into v_po, v_a
      from (select p.play, p.post, p.at, p.reach, p.target_name, p.target_character from my_posts_played_on p
             where p.play = any (array(select jsonb_array_elements_text(v_k -> 'playsOnMine'))::uuid[])) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'writes' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.play, x.version), '[]'), coalesce(array_agg(x.play) || array_agg(x.post), '{}') into v_wr, v_a
      from (select w.play, w.post, w.version, w.failed, w.opening, w.over, w.at from my_posts_written_on w
             where w.play = any (array(select jsonb_array_elements_text(v_k -> 'writes'))::uuid[])
               and w.at >= v_lo and w.at <= v_hi) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'draws' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act, x.mine), '[]'), coalesce(array_agg(x.play) || array_agg(x.post), '{}'), coalesce(array_agg(x."character"), '{}') into v_dr, v_a, v_reach_people
      from (select r.act, r.kind, r.play, r.post, r."character", r.mine, r.at, r.cells from my_draws r where r.at >= v_lo and r.at <= v_hi) x;
    v_named := v_named || v_a;
    v_pe := v_pe || v_reach_people;
  end if;
  if v_k ? 'wallsDrawn' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act, x.mine), '[]'), coalesce(array_agg(x.play) || array_agg(x.post), '{}'), coalesce(array_agg(x."character"), '{}') into v_wd, v_a, v_reach_people
      from (select r.act, r.kind, r.play, r.post, r."character", r.mine, r.at, r.cells from my_walls_drawn_on r where r.at >= v_lo and r.at <= v_hi) x;
    v_named := v_named || v_a;
    v_pe := v_pe || v_reach_people;
  end if;
  if v_k ? 'saves' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.saved_at desc, x.play), '[]'), coalesce(array_agg(x.play), '{}'), coalesce(array_agg(x.post) filter (where x.post is not null), '{}') into v_sv, v_saves, v_a
      from (select p.play, p.post, p.saved_at from my_effects_saved p
             where p.play = any (array(select jsonb_array_elements_text(v_k -> 'saves'))::uuid[])) x;
    v_named := v_named || v_saves || v_a;
  end if;
  if v_k ?| array['setEnds', 'back'] then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.ended_at desc, x.play), '[]'), coalesce(array_agg(x.post) filter (where x.post is not null), '{}') || coalesce(array_agg(x.spring) filter (where x.spring is not null), '{}')
      into v_se, v_a
      from (select f.play, f.card, f.post, f.spring, f.ended_at, f.ended_by from my_face_down f
             where f.play = any (array(select jsonb_array_elements_text(coalesce(v_k -> 'setEnds', '[]') || coalesce(v_k -> 'back', '[]')))::uuid[])) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'caught' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.play), '[]'), coalesce(array_agg(x.play) || array_agg(x.post) filter (where x.post is not null), '{}') into v_ca, v_a
      from (select c.play, c.card, c.post, c.trap, c.spring, c.price, c.at from my_caught c
             where c.play = any (array(select jsonb_array_elements_text(v_k -> 'caught'))::uuid[]) and c.at >= v_lo and c.at <= v_hi) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'ended' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.card_end), '[]'), coalesce(array_agg(x.play), '{}') into v_en, v_a
      from (select e.card_end, e.play, e.card, e.at, e.side, e.reach, e.target_name, e.post_author_name, e.caster_name, e."character" from my_cards_ended e
             where e.card_end = any (array(select jsonb_array_elements_text(v_k -> 'ended'))::uuid[])) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'infractions' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.infraction), '[]') into v_inf
      from (select i.infraction, i."character", i.at, i.band, i.points, i.rule_number, i.rule, i.mod_name, i.post, i.post_seq, i.thread, i.expires_at, i.relief, i.emptied_at, i.card_relief, i.fall_play
              from my_infractions i where i.infraction = any (array(select jsonb_array_elements_text(v_k -> 'infractions'))::uuid[])) x;
  end if;
  if v_k ? 'bans' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.ban), '[]') into v_bn
      from (select b.ban, b."character", b.at, b.days, b.until, b.infraction, b.rule, b.thread, b.ruling, b.own_until, b.lifted_at, b.lifted_card, b.play, b.card, b.against, b.against_name, b.own_amount, b.against_amount
              from my_bans b where b.ban = any (array(select jsonb_array_elements_text(v_k -> 'bans'))::uuid[])) x;
  end if;
  if v_k ? 'duels' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.ends_at desc, x.settlement, x."character", x.play), '[]') into v_du
      from (select d.settlement, d.starts_at, d.ends_at, d.play, d.card, d."character", d.against, d.against_name, d.amount, d.against_amount, d.ban, d.ban_until, d.against_ban_until from my_duels d
             where d.play = any (array(select jsonb_array_elements_text(v_k -> 'duels'))::uuid[])) x;
  end if;
  if v_k ? 'falls' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.infraction), '[]') into v_fl
      from (select f.infraction, f."character", f.at, f.post, f.post_seq, f.thread, f.rule, f.points, f.mod_name, f.taker_name from my_falls_taken f
             where f.infraction = any (array(select jsonb_array_elements_text(v_k -> 'falls'))::uuid[])) x;
  end if;
  if v_k ? 'groupMoves' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.move), '[]') into v_gm
      from (select g.move, g."character", g.at, g.thread, g.seq, g."group", g.board, g.board_name, g.expires_at, g.landed_until, g.check_at, g.demand, g.office, g.ended_why, g.ended_by, g.ended_at, g.ruling, g.ruled_at, g.ruled_until, g.ruled_office
              from my_group_moves g where g.move = any (array(select jsonb_array_elements_text(v_k -> 'groupMoves'))::uuid[])) x;
  end if;
  if v_k ? 'reports' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.report), '[]') into v_rp
      from (select r.report, r."character", r.at, r.post, r.post_seq, r.thread, r.verdict, r.verdict_at, r.mod_name, r.refund, r.verdict_act, r.visit_opened from my_reports r
             where r.report = any (array(select jsonb_array_elements_text(v_k -> 'reports'))::uuid[])) x;
  end if;
  if v_k ? 'appeals' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.appeal), '[]') into v_ap
      from (select a.appeal, a."character", a.at, a.punishment, a.punishment_kind, a.post_seq, a.thread, a.verdict, a.ruled_at, a.points_delta, a.hearer_name, a.refund, a.ruling_act from my_appeals a
             where a.appeal = any (array(select jsonb_array_elements_text(v_k -> 'appeals'))::uuid[])) x;
  end if;
  if v_k ? 'cosmetics' then
    -- the page's cosmetic lines are the newest n at or before v_hi, n being their keys
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.kind, x.id), '[]') into v_cs
      from (select c.kind, c.id, c.at, c."character", c.outcome, c.item, c.text, c.copies, c.trophy, c.name, c.by, c.by_name, c.season, c.place, c.line, c.to_name
              from cosmetic_log_rows(v_hi, jsonb_array_length(v_k -> 'cosmetics')) c(kind, id, at, "character", outcome, item, text, copies, trophy, name, by, by_name, season, place, line, to_name)) x;
  end if;
  if v_k ? 'ballots' then
    -- each one's poll and post by id (0680). `changed` is whether the same character's ballot before it on the poll held a pick: read once for all of the page's polls, from the caller's own ballots on them, with no order by and limit
    -- over the view, which a plan can answer by walking the poll's ballots in time order, every other voter's among them (#2720).
    with b as materialized (
      select m.act, m.poll, m."character", m.picks, m.created_at from my_ballots m where m.act = any (array(select jsonb_array_elements_text(v_k -> 'ballots'))::uuid[])
    ), own as materialized (
      select o.act, lag(o.picks) over (partition by o.poll, o."character" order by o.created_at, o.act) as before from my_ballots o where o.poll = any (array(select b.poll from b)) and o."character" = any (array(select b."character" from b))
    )
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act), '[]') into v_bl
      from (select b.act, b.poll, b."character", b.picks, b.created_at as at, p.payload ->> 'question' as question, (p.payload ->> 'secret')::boolean as secret, p.payload -> 'options' as options,
                   coalesce(jsonb_array_length(own.before) > 0, false) as changed, jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) as place
              from b
              join own on own.act = b.act
              join lateral (select a.payload, a.target_act_id from acts_public a where a.id = b.poll offset 0) p on true
              join lateral (select a.thread, a.seq from acts_public a where a.id = p.target_act_id offset 0) pp on true
              join threads t on t.id = pp.thread) x;
  end if;
  if v_k ? 'pollCloses' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act), '[]') into v_pcl
      from (select k.act, k.poll, k."character", k.created_at as at, p.payload ->> 'question' as question, jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) as place
              from (select m.act, m.poll, m."character", m.created_at from my_poll_closes m where m.act = any (array(select jsonb_array_elements_text(v_k -> 'pollCloses'))::uuid[])) k
              join lateral (select a.payload, a.target_act_id from acts_public a where a.id = k.poll offset 0) p on true
              join lateral (select a.thread, a.seq from acts_public a where a.id = p.target_act_id offset 0) pp on true
              join threads t on t.id = pp.thread) x;
  end if;
  if v_k ? 'moved' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.move), '[]') into v_mv
      from (select v.move, v.at, v.thread, v."character", v.from_board, v.to_board, v.title, v.from_name, v.to_name from my_threads_moved v
             where v.move = any (array(select jsonb_array_elements_text(v_k -> 'moved'))::uuid[])) x;
  end if;
  if v_k ? 'trades' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.event, x.offer), '[]') into v_tr
      from (select t.event, t.offer, t.at, t.gave, t.got, t.want, t.ends_at from my_trade_log_rows(v_hi, jsonb_array_length(v_k -> 'trades')) t) x;
  end if;
  if v_k ? 'scoredAs' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.ends_at desc, x.settlement, x."character"), '[]') into v_scored
      from (select s.settlement, s."character", s.named_class, s.play, s.card, s.starts_at, s.ends_at from my_scored_as s
             where s.settlement = any (array(select jsonb_array_elements_text(v_k -> 'scoredAs'))::bigint[])) x;
  end if;
  -- the caller's letters and what became of the characters they gave up (0555), each for a reader who may read its view
  if v_k ? 'letters' and has_table_privilege('public.my_letters', 'select') then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.letter), '[]') into v_le
      from (select l.* from my_letters l where l.at >= v_lo and l.at <= v_hi) x;
  end if;
  if v_k ? 'pound' and has_table_privilege('public.my_pound', 'select') then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act, x.kind, x."character"), '[]') into v_pn
      from (select p.* from my_pound p where p.at >= v_lo and p.at <= v_hi) x;
  end if;

  -- 3. The caller's characters and their announced Turns, one for each at its class's start: its Act is on every page.
  select coalesce(array_agg(m.id), '{}'), coalesce(array_agg(m.class_since), '{}') into v_mine, v_since from my_characters m;
  if cardinality(v_mine) > 0 then
    select coalesce(jsonb_agg(to_jsonb(t.*) order by t.at, t.act::text collate "C"), '[]'), coalesce(array_agg(t.act), '{}') into v_turns, v_turn_acts
      from (select n.act, n."character", n.at, n.was from turns_announced n
              join unnest(v_mine, v_since) m(id, class_since) on m.id = n."character" and date_trunc('milliseconds', m.class_since) = date_trunc('milliseconds', n.at)
             where n."character" = any (v_mine)) t;
    v_named := v_named || v_turn_acts;
  end if;

  -- 4. The Acts the rows name, and what they reach (log_reached follows the pointers; acts_public is read once), and what a card on them reaches.
  if cardinality(v_named) > 0 then
    v_reached := log_reached(v_named);
    with ac as materialized (
      select a.id, a."character", a.kind, a.thread, a.target_act_id, a.seq, a.created_at, a.payload, a.current_payload, a.edited_at, a.shown_edited_at, a.untaken, a.ends_at, a.hidden, a.any_hidden, a.concealing, a.payload_hidden, a.payload_concealing
        from acts_public a where a.id = any (v_reached)
    ), reach as materialized (
      select a.payload ->> 'reach' as kind,
             case when a.payload ->> (a.payload ->> 'reach') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (a.payload ->> (a.payload ->> 'reach'))::uuid end as target
        from ac a
       where a.kind = 'card' and jsonb_typeof(a.payload -> 'targetName') is distinct from 'string' and a.payload ->> 'reach' in ('character', 'thread', 'board')
    )
    select coalesce((select jsonb_agg(to_jsonb(a.*) order by a.created_at, a.id::text collate "C") from ac a), '[]'),
           array(select a."character" from ac a where a."character" is not null and not a."character" = any (v_mine)),
           array(select r.target from reach r where r.kind = 'character' and r.target is not null and not r.target = any (v_mine)),
           array(select a.thread from ac a where a.id = any (v_turn_acts) and a.thread is not null),
           array(select r.target from reach r where r.kind = 'thread' and r.target is not null),
           array(select r.target from reach r where r.kind = 'board' and r.target is not null)
      into v_acts, v_ac_people, v_reach_people, v_th, v_reach_threads, v_reach_boards;
    v_pe := v_pe || v_ac_people || v_reach_people;
    v_th := v_th || v_reach_threads;
  end if;

  -- 5. The people the lines name (a name, not a face), and every character the caller once held and does not now.
  v_pe := array(select p from unnest(v_pe) p where p is not null and not p = any (v_mine))
    || array(select s."character" from my_stretches() s where s.until < 'infinity' and not s."character" = any (v_mine));
  if cardinality(v_pe) > 0 then
    select coalesce(jsonb_agg(to_jsonb(f.*) order by f.name, f.id), '[]') into v_people
      from (select c.id, c.name, c.joined, c.staff, c.office, c."group" from characters_public c where c.id = any (v_pe)) f;
  end if;

  -- 6. The rest.
  if cardinality(v_th) > 0 then
    select coalesce(jsonb_agg(to_jsonb(t.*) order by t.created_at, t.id::text collate "C"), '[]') into v_threads from thread_open t where t.id = any (v_th);
  end if;
  if cardinality(v_reach_boards) > 0 then
    select coalesce(jsonb_agg(to_jsonb(b.*) order by b.id::text collate "C"), '[]') into v_boards
      from (select n.id, n.slug, n.name, n.description, n.is_system, n.move_act from boards_now n where n.id = any (v_reach_boards)) b;
  end if;
  if cardinality(v_saves) > 0 then
    select coalesce(jsonb_agg(to_jsonb(e.*) order by e.play::text collate "C"), '[]') into v_states
      from (select s.play, s.state, s.saved_at from effect_state s where s.play = any (v_saves)) e;
  end if;
  -- what the caller's own boxes on this page hold (gift_box, 0457, 0463)
  if cardinality(v_card_acts) > 0 then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.box::text collate "C"), '[]') into v_gives
      from (select g.box, g.how, g.card, g.gear from gift_box g where g.account = auth.uid() and g.box = any (v_card_acts)) x;
  end if;
  if cardinality(v_mine) > 0 then
    select coalesce(jsonb_agg(to_jsonb(s.*) order by s."character"::text collate "C"), '[]') into v_standings
      from (select c."character", c.standing from current_standings c where c."character" = any (v_mine)) s;
  end if;
  select to_jsonb(s.*) into v_season from current_season s limit 1;

  -- 7. The newest settlement that holds a ledger line or crowd pay of the caller's, and the time from which its wallet rows are read, whatever page is asked for. Ids rise with ends_at.
  select l.settlement into v_ledger_newest from my_ledger l order by l.settlement desc limit 1;
  select e.settlement into v_crowd_newest from my_wallet_events e where e.kind = 'crowd' and e.settlement is not null order by e.settlement desc limit 1;
  if v_ledger_newest is not null or v_crowd_newest is not null then
    select t.id, t.ends_at into v_settled, v_ends from settlements t where t.id = any (array[v_ledger_newest, v_crowd_newest]) order by t.ends_at desc limit 1;
    v_newest_settlement := jsonb_build_object('ends_at', v_ends, 'from', greatest(v_ends, (select max(e.at) from my_wallet_events e where e.at > v_ends and e.settlement = v_settled)));
  end if;

  -- 8. The assembly.
  return jsonb_build_object(
    'sources', jsonb_build_object('ledger', v_ledger, 'wallet', v_wallet, 'cards', v_cards, 'packs', v_packs, 'playsOnMine', v_po, 'writes', v_wr, 'draws', v_dr, 'wallsDrawn', v_wd, 'saves', v_sv, 'setEnds', v_se,
                 'setPasses', '[]'::jsonb, 'caught', v_ca, 'ended', v_en, 'infractions', v_inf, 'bans', v_bn, 'duels', v_du, 'falls', v_fl, 'groupMoves', v_gm, 'reports', v_rp)
               || jsonb_build_object('appeals', v_ap, 'cosmetics', v_cs, 'crowd', v_cp, 'ballots', v_bl, 'pollCloses', v_pcl, 'moved', v_mv, 'trades', v_tr, 'letters', v_le, 'pound', v_pn),
    'shares', v_shares, 'scoredAs', v_scored, 'acts', v_acts, 'states', v_states, 'people', v_people, 'threads', v_threads, 'boards', v_boards, 'standings', v_standings, 'gives', v_gives, 'turns', v_turns, 'season', v_season,
    -- since when the caller has held each character of theirs that was ever away
    'heldSince', coalesce((select jsonb_agg(jsonb_build_object('character', s."character", 'at', s.from_at)) from my_stretches() s where s.until = 'infinity' and s.from_at > '-infinity'), '[]'),
    'before', v_next, 'newestSettlement', v_newest_settlement);
end $function$
;

drop view public.my_gives;
drop view public.my_cosmetic_log;

commit;
