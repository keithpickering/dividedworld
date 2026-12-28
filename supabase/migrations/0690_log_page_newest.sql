-- The log's views over `landed` (docs/plans/2026-12-27-log-page-reads-plan.md, Task 2, "The views"; design docs/plans/2026-12-27-log-page-reads-design.md). Nine of the views the log reads are written again: my_posts_played_on,
-- my_effects_saved, my_posts_written_on, my_cards_ended, my_caught, my_duels, my_scored_as, my_poll_closes and my_threads_moved. Each walked every Act a player's characters ever wrote, or everything ever written under them, to find
-- the few lines it had. Each now starts at `landed` (0685), which keeps one row for each thing that landed on a character: from my_stretches() to `landed` by character, kind and `held_at` inside the stretch, without the rows whose
-- `by` the caller held at `by_at` (play, save, endMine), then to the Acts for the words. Same columns, order, types and grants, and the same rows, duplicates among them. No Act is touched and no index is added.
--
-- The joins. A view's id stays the Act's own (`play`, `card_end`, `act`, `move`, the settlement's id), so a caller's `= any (…)` finds rows by an index, and `landed` is then found by its primary key, (what, ref = id::text,
-- character). A player's own lines are found by landed_line, (character, what, at), and need the way back, id = ref::uuid: the cast is inside a `case` on `what`, so no other kind's ref (the numbers of `write` and `scoredAs`) is
-- ever cast, in whatever order the planner looks. A duel's side and a moved thread's opening Act are asked in a lateral with `offset 0`, so that each is a probe of the row already found and never where a plan starts.
--
-- What a newest 200 costs. A view asked for its newest rows has no index to stop early: the order is over all of the caller's stretches, so every line of the kind is found first and sorted. What is read once for each line is only
-- what decides whether it is a row, or what it sorts by. A column the answer only shows is a subquery in the select list, which Postgres runs after the sort and the limit, for the rows it gives.
-- my_cards_ended has no `with`: a view with one is not merged into the query that reads it, and its names were read for every line.
--
-- Why the rows are the same. `landed_rows` (0685) is taken from these views' own text, and triggers keep the table with it: it agrees while landed_drift() answers nothing (a row whose trigger failed is missing from the log until
-- `refresh_landed` mends it). Beyond that each view hangs on:
--   my_posts_played_on    a play's target is read once, at the play (acts are never edited; a thread's opener is its seq 1, written before any play on it); play_reach_pkey (one reach a play), play_reach_check2 (a reach's one target is its kind's).
--   my_effects_saved      effect_state_pkey (one row a play); a saved play's Act is there (effect_state's foreign key); `landed_on_effect_saved` moves `held_at` with `saved_at`.
--   my_posts_written_on   a text's play is there (card_texts' foreign key).
--   my_cards_ended        play_reach_check2: an `onMine` play's reach is its pr row's (no row: `post`), so one branch gives what the arms gave.
--   my_caught             the `played` row is still asked for the caller (card_ledger.account = auth.uid()). `landed` adds that the caller held the caster at the play's time, which holds because a `played` row is written with its Act, for the
--                         account that holds the caster then (play_card). Nothing in the schema says it.
--   my_duels              a play's Act and a side's character are there (their foreign keys and Acts that are never deleted); duel_results_play_key (a play is decided once), duel_results_check (two different sides). duel_sides holds the two sides of a duel and no other, as play_card writes them; the join to it stays, so a side without a
--                         result's row, or the reverse, answers nothing as before.
--   my_scored_as          scored_as_pkey (one row a settlement and character).
--   my_poll_closes        nothing more.
--   my_threads_moved      thread_departures_pkey (one departure an act), and one seq 1 to a thread.
--
-- Ways out: nothing here is a state a player is in. Masks: `landed` holds characters that played under a veil or by a caster who is veiled; no view gives `landed`'s `character` except where it is the caller's own, or `by` at all.
-- A card's caster on an `onMine` end still comes from acts_public, and a post's author as before. `landed` has no grant: the views, their owner's, are all that reads it.

create or replace view public.my_posts_played_on as
  select k.id as play, k.target_act_id as post, k.created_at as at,
         (select e.saved_at from effect_state e where e.play = k.id) as saved_at,
         coalesce((select pr.reach from play_reach pr where pr.play = k.id), 'post') as reach,
         (select case pr.reach
                   when 'character' then coalesce(k.payload ->> 'targetName', (select tc.name from characters tc where tc.id = pr."character"))
                   when 'thread' then coalesce(k.payload ->> 'targetName', (select th.title from threads th where th.id = pr.thread))
                 end
            from play_reach pr where pr.play = k.id) as target_name,
         l."character" as target_character
  from my_stretches() s
  join landed l on l."character" = s."character" and l.what = 'play' and (l.held_at >= s.from_at and l.held_at < s.until) is true
  join acts k on k.id = case when l.what = 'play' then l.ref::uuid end and l.ref = k.id::text
  where not exists (select 1 from my_stretches() x where x."character" = l.by and (l.by_at >= x.from_at and l.by_at < x.until) is true);

create or replace view public.my_effects_saved as
  select e.play, (select k.target_act_id from acts k where k.id = e.play) as post, e.saved_at
  from my_stretches() s
  join landed l on l."character" = s."character" and l.what = 'save' and (l.held_at >= s.from_at and l.held_at < s.until) is true
  join effect_state e on e.play = case when l.what = 'save' then l.ref::uuid end and l.ref = e.play::text
  where not exists (select 1 from my_stretches() x where x."character" = l.by and (l.by_at >= x.from_at and l.by_at < x.until) is true);

create or replace view public.my_posts_written_on as
  select x.play, (select k.target_act_id from acts k where k.id = x.play) as post, x.version, x.failed is not null as failed,
         not exists (select 1 from card_texts y where y.play = x.play and y.id < x.id and y.text is not null) as opening,
         x.failed is not null and exists (select 1 from card_write_refunds r where r.play = x.play)
           and not exists (select 1 from card_texts y where y.play = x.play and y.id > x.id) as over,
         x.created_at as at
  from my_stretches() s
  join landed l on l."character" = s."character" and l.what = 'write' and (l.held_at >= s.from_at and l.held_at < s.until) is true
  join card_texts x on x.id = case when l.what = 'write' then l.ref::bigint end and l.ref = x.id::text;

create or replace view public.my_cards_ended as
  select card_end, play, card, at, side, reach,
         case reach
           when 'character' then coalesce(named, (select cp.name from characters_public cp where cp.id = pl.reach_character))
           when 'thread' then coalesce(named, (select th.title from threads th where th.id = pl.reach_thread))
           when 'board' then coalesce(named, (select bd.name from boards bd where bd.id = pl.reach_board))
         end as target_name,
         case when reach = 'post' then
           (select cp.name from acts pa
            join characters_public cp on cp.id = case
                when exists (select 1 from post_veils_live sv where sv.post = pa.id and sv.veil = 'author')
                then (select sk.id from characters sk where sk.staff_kind = 'anonymous')
                else pa."character" end
            where pa.id = pl.target_act_id)
         end as post_author_name,
         case when side = 'cast' then (select cp.name from characters_public cp where cp.id = pl.caster)
              else (select cp.name from acts_public ap join characters_public cp on cp.id = ap."character" where ap.id = pl.play)
         end as caster_name,
         mine_character as "character"
  from (
    select e.id as card_end, k.id as play, k.payload ->> 'card' as card, e.created_at as at,
           case l.what when 'endCast' then 'cast' else 'onMine' end as side,
           k."character" as caster, coalesce(pr.reach, 'post') as reach, k.target_act_id, k.payload ->> 'targetName' as named,
           pr."character" as reach_character, pr.thread as reach_thread, pr.board as reach_board, l."character" as mine_character
    from my_stretches() s
    join landed l on l."character" = s."character" and l.what in ('endCast', 'endMine') and (l.held_at >= s.from_at and l.held_at < s.until) is true
    join acts e on e.id = case when l.what in ('endCast', 'endMine') then l.ref::uuid end and l.ref = e.id::text
    join acts k on k.id = e.target_act_id
    left join play_reach pr on pr.play = k.id and k.kind = 'card'
    where l.what = 'endCast'
       or not exists (select 1 from my_stretches() x where x."character" = l.by and (l.by_at >= x.from_at and l.by_at < x.until) is true)
  ) pl;

create or replace view public.my_caught as
  select k.id as play, c.card, k.target_act_id as post, c.at, sp.payload ->> 'card' as trap, sp.id as spring, c.price
  from my_stretches() s
  join landed l on l."character" = s."character" and l.what = 'caught' and (l.held_at >= s.from_at and l.held_at < s.until) is true
  join acts k on k.id = case when l.what = 'caught' then l.ref::uuid end and l.ref = k.id::text
  join card_ledger c on c.act = k.id and c.kind = 'played' and c.account = auth.uid()
  join acts sp on sp.kind = 'spring' and (sp.payload ->> 'set') = (k.payload ->> 'caught');

create or replace view public.my_duels as
  select r.settlement, st.starts_at, st.ends_at, r.play,
         (select k.payload ->> 'card' from acts k where k.id = r.play) as card, h."character",
         case when d.cast_it then r.target else r.caster end as against,
         (select o.name from characters o where o.id = case when d.cast_it then r.target else r.caster end) as against_name,
         case when d.cast_it then r.caster_amount else r.target_amount end as amount,
         case when d.cast_it then r.target_amount else r.caster_amount end as against_amount,
         case when d.cast_it then r.caster_ban else r.target_ban end as ban,
         ban_ends(case when d.cast_it then r.caster_ban else r.target_ban end) as ban_until,
         ban_ends(case when d.cast_it then r.target_ban else r.caster_ban end) as against_ban_until
  from my_stretches() h
  join landed l on l."character" = h."character" and l.what = 'duel' and (l.held_at >= h.from_at and l.held_at < h.until) is true
  join duel_results r on r.play = case when l.what = 'duel' then l.ref::uuid end and l.ref = r.play::text
  cross join lateral (select from duel_sides sd where sd.play = r.play and sd."character" = l."character" offset 0) sd
  join settlements st on st.id = r.settlement
  cross join lateral (select r.caster = h."character" as cast_it) d;

create or replace view public.my_scored_as as
  select s.settlement, s."character", s.class_key as named_class, s.play,
         (select k.payload ->> 'card' from acts k where k.id = s.play) as card,
         st.starts_at, st.ends_at
  from my_stretches() h
  join landed l on l."character" = h."character" and l.what = 'scoredAs' and (l.held_at >= h.from_at and l.held_at < h.until) is true
  join scored_as s on s.settlement = case when l.what = 'scoredAs' then l.ref::bigint end and l.ref = s.settlement::text and s."character" = l."character"
  join settlements st on st.id = s.settlement;

create or replace view public.my_poll_closes as
  select k.id as act, k.target_act_id as poll, l."character", k.created_at
  from my_stretches() s
  join landed l on l."character" = s."character" and l.what = 'close' and (l.held_at >= s.from_at and l.held_at < s.until) is true
  join acts k on k.id = case when l.what = 'close' then l.ref::uuid end and l.ref = k.id::text;

create or replace view public.my_threads_moved as
  select d.act as move, m.created_at as at, d.thread, s."character", d.from_board,
         case when jsonb_typeof(m.payload #> '{params,board}') = 'string' then (m.payload #>> '{params,board}')::uuid end as to_board,
         (select t.title from threads t where t.id = d.thread) as title,
         (select b.name from boards_now b where b.id = d.from_board) as from_name,
         (select b.name from boards_now b where b.id = case when jsonb_typeof(m.payload #> '{params,board}') = 'string' then (m.payload #>> '{params,board}')::uuid end) as to_name
  from my_stretches() mc
  join landed l on l."character" = mc."character" and l.what = 'moved' and (l.held_at >= mc.from_at and l.held_at < mc.until) is true
  join thread_departures d on d.act = case when l.what = 'moved' then l.ref::uuid end and l.ref = d.act::text
  join acts m on m.id = d.act
  cross join lateral (select s."character" from acts s where s.thread = d.thread and s.seq = 1 and s."character" = l."character" offset 0) s;

-- ---- The new read ----
-- log_page(in_before, in_most): the newest `in_most` lines of the caller's log at or before the cursor, of every kind (docs/plans/2026-12-27-log-page-reads-plan.md, Task 2; design docs/plans/2026-12-27-log-page-reads-design.md,
-- sections 3 to 8). Beside log_page(in_before), which a page open across the release still calls and which Task 4 removes. A line is one row of a source; a settlement's ledger rows are one line at its ends_at; crowd rows and shares
-- are none; a back whose time passed is one line, though it gives a `cards` row and a `setEnds` row.
--
--   log_keys      names the lines: each source's newest in_most + 1 (what, ref, at) at or before the cursor, through an index, then the newest in_most + 1 of them all; where those are one instant, every key of that instant.
--   log_page      finds the page's window [v_lo, v_hi] from those keys, then reads the details of that window alone, only for the sources that have a key in it: by name (the view rows the kept list names) or by the window
--                 itself (a source whose rows are one index range of the caller's). The wallet's, cards' and draws' rows are asked by window, since the page holds every line newer than its edge; the cosmetics and the trades are
--                 the newest n of cosmetic_log_rows and my_trade_log_rows at v_hi, n being the count of their keys.
--   log_reached   the Acts the rows name, and what they point at, two steps out; acts_public is then read once for them.
--
-- Whose line it is is each view's own rule: a line of a character's belongs to whoever held it at its moment (the stretches of 0514), a line of an account's (wallet, cards, packs, trades, gear, events, letters, the Pound) to the account.
-- The kept list (`landed`, 0685) has no account and hides nothing by itself; a row whose `by` the caller held at `by_at` is the player's own doing and is left out, as the views leave it out.
--
-- Masks ("A response never proves a private fact"). log_keys takes no account and answers for auth.uid() alone, and returns (what, ref, at) of the caller's own lines: no character and no `by`. log_page returns no `landed` column.
-- log_reached follows only target_act_id and the payload pointers visit_act, spring, caught and by, over `acts`: acts_public shows those unchanged for every Act (shown_payload only rewrites `body`; a secret ballot's payload is
-- replaced whole, and no pointer is read from a ballot), and hides no Act, so the walk goes nowhere a walk of acts_public would not. It answers ids alone, to a signed-in caller alone, and acts_public is what is read for them.
--
-- Ids of settlements rise with ends_at (apply_settlement refuses a window that does not start at the newest settlement's end, 0004 and 0524), so the caller's newest settlements are the newest ids of ledger_account
-- (account, settlement), read from under the cursor.
--
-- Cost at a busy instance's scale: each key step is an index range of the caller's own rows, cut at in_most + 1 (per stretch for what is by character), so the read follows the caller's history and no one else's, and nothing
-- reads a walk of the Acts. Not bounded by the page: a lapsed back is found by walking the caller's own face-down cards newest first past the sprung ones; packs received in trade are read for all the caller received (both few);
-- log_reached costs in proportion to the ids it is given (a page names at most a few hundred; a caller calling it straight pays for what they send).
-- Nothing is granted here: Task 3 grants log_page, log_keys and log_reached to authenticated, and no other new function is called by log_page, so no other grant is needed.
create function public.log_keys(in_before timestamptz, in_most integer)
returns table (what text, ref text, at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off
as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  v_most integer := least(greatest(coalesce(log_keys.in_most, 200), 1), 200);
  v_n integer := least(greatest(coalesce(log_keys.in_most, 200), 1), 200) + 1;
  v_lo timestamptz := '-infinity';
  v_hi timestamptz := coalesce(log_keys.in_before, 'infinity');
  -- the settlement ids the window can hold; ids rise with ends_at
  v_s_lo bigint := 0;
  v_s_hi bigint := 9223372036854775807;
  -- a source of 0555 is for a reader who may read its view
  v_role text := coalesce(nullif(current_setting('role', true), 'none'), session_user);
  v_letters boolean;
  v_pound boolean;
  v_what text[]; v_ref text[]; v_at timestamptz[];
  v_instant boolean := false;
begin
  if me is null then return; end if;
  v_letters := has_table_privilege(v_role, 'public.my_letters', 'select');
  v_pound := has_table_privilege(v_role, 'public.my_pound', 'select');
  if v_hi < 'infinity' then
    v_s_hi := coalesce((select t.id from settlements t where t.ends_at <= v_hi order by t.ends_at desc limit 1), 0);
  end if;
  loop
    with mine as materialized (
      select s."character" as c, s.from_at, s.until from stretches_of(me) s
    )
    select array_agg(k.what order by k.at desc), array_agg(k.ref order by k.at desc), array_agg(k.at order by k.at desc)
      into v_what, v_ref, v_at
    from (
      select u.what, u.ref, u.at from (
        -- a settlement the caller has ledger lines in: one key, its lines and shares with it
        (select 'ledger'::text as what, d.settlement::text as ref, t.ends_at as at
           from (select distinct l.settlement from ledger l where l.account = me and l.settlement >= v_s_lo and l.settlement <= v_s_hi order by l.settlement desc limit v_n) d
           join settlements t on t.id = d.settlement
          where t.ends_at >= v_lo and t.ends_at <= v_hi)
        union all
        (select 'wallet', w.id::text, w.at from wallet_events w where w.account = me and w.at >= v_lo and w.at <= v_hi order by w.at desc limit v_n)
        union all
        (select 'cards', l.id::text, l.at from card_ledger l where l.account = me and l.offer is null and l.at >= v_lo and l.at <= v_hi order by l.at desc limit v_n)
        union all
        -- a back whose time passed: its returned card (where my_card_ledger gives one) and its setEnds row, one line
        (select 'back', f.play::text, f.ends_at from face_down f
          where f.account = me and f.ends_at >= v_lo and f.ends_at <= least(v_hi, now())
            and not exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = f.play::text)
            and not exists (select 1 from acts s where s.kind = 'take_back' and (s.payload ->> 'set') = f.play::text)
          order by f.ends_at desc limit v_n)
        union all
        -- packs as my_packs dates them: one bought at its time, one received in trade at its month
        (select 'packs', p.id::text, p.bought_at from packs p where p.account = me and p.bought_at >= v_lo and p.bought_at <= v_hi order by p.bought_at desc limit v_n)
        union all
        (select 'packs', p.id::text, m.at
           from (select distinct pm.pack from pack_moves pm where pm.to_account = me) g
           join packs p on p.id = g.pack
           cross join lateral (select date_trunc('month', p.bought_at at time zone 'UTC') at time zone 'UTC' as at) m
          where p.account is distinct from me and m.at >= v_lo and m.at <= v_hi
          order by m.at desc limit v_n)
        union all
        -- the surface: draws and cuts of the caller's drawings, and others' marks on the caller's posts (one key for a wash that cut several of a character's drawings)
        (select 'draws', x.ref, x.at from mine s cross join lateral (
           select m.act::text as ref, m.at from surface_marks m
            where m."character" = s.c and m.kind = 'draw' and m.at >= greatest(v_lo, s.from_at) and m.at <= v_hi and m.at < s.until
            order by m.at desc limit v_n) x)
        union all
        (select 'draws', x.ref, x.at from mine s cross join lateral (
           select u.wash::text as ref, u.at from surface_cuts u
            where u.drawer = s.c and u.at >= greatest(v_lo, s.from_at) and u.at <= v_hi and u.at < s.until
              and not exists (select 1 from mine y where y.c = u.washer and u.at >= y.from_at and u.at < y.until)
            group by u.at, u.wash, u.play, u.post, u.washer
            order by u.at desc limit v_n) x)
        union all
        (select 'wallsDrawn', x.ref, x.at from mine s cross join lateral (
           select m.act::text as ref, m.at from surface_marks m
            where m.author = s.c and m.at >= greatest(v_lo, s.from_at) and m.at <= v_hi and m.at < s.until
              and (m.kind = 'wash' or not exists (select 1 from mine y where y.c = m."character" and m.at >= y.from_at and m.at < y.until))
            order by m.at desc limit v_n) x)
        union all
        -- the kept list: a row a character of a stretch, by (character, what, at). held_at <= at for every kind but a duel (applied_at), so the stretch's start bounds the range; for the kinds where held_at = at, so does its end.
        -- (a written text's key names its play: my_posts_written_on has no row id)
        (select w.src, case when w.what = 'write' then (select t.play::text from card_texts t where t.id = x.ref::bigint) else x.ref end, x.at from mine s
           cross join (values ('play', 'playsOnMine'), ('save', 'saves'), ('write', 'writes'), ('endCast', 'ended'), ('endMine', 'ended'), ('setEnd', 'setEnds'), ('duel', 'duels'), ('scoredAs', 'scoredAs'),
                              ('close', 'pollCloses'), ('moved', 'moved'), ('reversed', 'cosmetics'), ('lost', 'cosmetics'), ('beltBack', 'cosmetics')) w(what, src)
           cross join lateral (
             select l.ref, l.at from landed l
              where l."character" = s.c and l.what = w.what
                and l.at >= greatest(v_lo, case when w.what = 'duel' then '-infinity'::timestamptz else s.from_at end)
                and l.at <= least(v_hi, case when w.what in ('play', 'save', 'write', 'endMine', 'close', 'moved', 'reversed', 'lost', 'beltBack') then s.until else 'infinity'::timestamptz end)
                and l.held_at >= s.from_at and l.held_at < s.until
                and (l.by is null or not exists (select 1 from mine y where y.c = l.by and l.by_at >= y.from_at and l.by_at < y.until))
              order by l.at desc limit v_n) x)
        union all
        -- a caught play has a row of my_caught for each of the caller's `played` rows (two with a gift card), where the kept list has one row
        (select 'caught', x.ref, k.at from mine s
           cross join lateral (
             select l.ref, l.at from landed l
              where l."character" = s.c and l.what = 'caught' and l.at >= greatest(v_lo, s.from_at) and l.at <= v_hi and l.held_at >= s.from_at and l.held_at < s.until
              order by l.at desc limit v_n) x
           join card_ledger k on k.act = x.ref::uuid and k.kind = 'played' and k.account = me and k.at >= v_lo and k.at <= v_hi
          where exists (select 1 from acts p join acts t on t.kind = 'spring' and (t.payload ->> 'set') = (p.payload ->> 'caught') where p.id = k.act))
        union all
        -- the cosmetic log, as cosmetic_log_rows reads it (reversed, lost and beltBack are the kept list's, above)
        (select 'cosmetics', e.id::text, e.at from random_events e where e.account = me and e.at >= v_lo and e.at <= v_hi order by e.at desc limit v_n)
        union all
        (select 'cosmetics', min(g.id)::text, g.at from gear_ledger g where g.kind = 'granted' and g.account = me and g.at >= v_lo and g.at <= v_hi
          group by g.at, g.gear, g.through order by g.at desc limit v_n)
        union all
        (select 'cosmetics', g.act::text, g.at from gear_ledger g where g.kind in ('given', 'unwrapped') and g.account = me and g.act is not null and g.at >= v_lo and g.at <= v_hi order by g.at desc limit v_n)
        union all
        (select 'cosmetics', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.at from trophy_awards a where a."character" = s.c and a.at >= greatest(v_lo, s.from_at) and a.at <= v_hi and a.at < s.until order by a.at desc limit v_n) x)
        union all
        (select 'trades', o.id::text, o.posted_at from trade_offers o where o.account = me and o.posted_at >= v_lo and o.posted_at <= v_hi order by o.posted_at desc limit v_n)
        union all
        (select 'trades', e.offer::text, e.at from trade_ends e where e.account = me and e.at >= v_lo and e.at <= v_hi order by e.at desc limit v_n)
        union all
        (select 'trades', e.offer::text, e.at from trade_ends e where e.taker = me and e.at >= v_lo and e.at <= v_hi order by e.at desc limit v_n)
        union all
        -- the Acts of the caller's characters, each by its own index
        (select 'ballots', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.created_at as at from acts a
            where a.kind = 'ballot' and a."character" = s.c and a.created_at >= greatest(v_lo, s.from_at) and a.created_at <= v_hi and a.created_at < s.until
            order by a.created_at desc limit v_n) x)
        union all
        (select 'reports', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.created_at as at from acts a
            where a.kind = 'report' and a."character" = s.c and a.created_at >= greatest(v_lo, s.from_at) and a.created_at <= v_hi and a.created_at < s.until
            order by a.created_at desc limit v_n) x)
        union all
        (select 'appeals', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.created_at as at from acts a
            where a.kind = 'appeal' and a."character" = s.c and a.created_at >= greatest(v_lo, s.from_at) and a.created_at <= v_hi and a.created_at < s.until
              and exists (select 1 from acts p where p.id = a.target_act_id)
            order by a.created_at desc limit v_n) x)
        union all
        (select 'infractions', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.created_at as at from acts a
            where a.kind = 'infraction' and (a.payload ->> 'character') = s.c::text and a.created_at >= greatest(v_lo, s.from_at) and a.created_at <= v_hi and a.created_at < s.until
            order by a.created_at desc limit v_n) x)
        union all
        -- a ban's line is held at its duel's settling, not at the Act's time, so the stretch is asked before the limit (my_bans)
        (select 'bans', x.ref, x.at from mine s cross join lateral (
           select b.id::text as ref, b.created_at as at from acts b
            cross join lateral (select case when b.payload ? 'duel' then coalesce((select st.applied_at from duel_results dr join settlements st on st.id = dr.settlement
                                                                                   where dr.play = (b.payload ->> 'play_act')::uuid), b.created_at) else b.created_at end as held_at) h
            where b.kind = 'ban' and (b.payload ->> 'character') = s.c::text and b.created_at >= v_lo and b.created_at <= v_hi and h.held_at >= s.from_at and h.held_at < s.until
            order by b.created_at desc limit v_n) x)
        union all
        (select 'falls', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.created_at as at from acts a
            where a.kind = 'infraction' and a.payload ? 'fall_for' and (a.payload ->> 'fall_for') = s.c::text and a.created_at >= greatest(v_lo, s.from_at) and a.created_at <= v_hi and a.created_at < s.until
              and exists (select 1 from acts p where p.id = (a.payload ->> 'about_act')::uuid)
            order by a.created_at desc limit v_n) x)
        union all
        (select 'groupMoves', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.created_at as at from acts a
            where a.kind = 'move' and (a.payload ->> 'kind') = 'conferGroup' and (a.payload #>> '{params,character}') = s.c::text
              and a.created_at >= greatest(v_lo, s.from_at) and a.created_at <= v_hi and a.created_at < s.until
            order by a.created_at desc limit v_n) x)
        union all
        (select 'letters', l.letter::text, l.at from my_letters l where v_letters and l.at >= v_lo and l.at <= v_hi order by l.at desc limit v_n)
        union all
        (select 'pound', coalesce(p.act::text, p.kind), p.at from my_pound p where v_pound and p.at >= v_lo and p.at <= v_hi order by p.at desc limit v_n)
      ) u
      order by u.at desc
      limit case when v_instant then null else v_n end
    ) k;
    exit when v_instant or coalesce(cardinality(v_at), 0) <= v_most or v_at[1] <> v_at[v_n];
    -- the newest in_most + 1 are one instant: every key of that instant
    v_instant := true;
    v_lo := v_at[1];
    v_hi := v_at[1];
    v_n := null;
    v_s_lo := coalesce((select t.id from settlements t where t.ends_at = v_hi), 0);
    v_s_hi := v_s_lo;
  end loop;
  return query select u.w, u.r, u.a from unnest(v_what, v_ref, v_at) u(w, r, a);
end $$;
revoke all on function public.log_keys(timestamptz, integer) from public, anon, authenticated, service_role;

create function public.log_reached(named uuid[]) returns uuid[]
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off
as $$
declare reached uuid[];
begin
  if auth.uid() is null or coalesce(cardinality(log_reached.named), 0) = 0 then return '{}'; end if;
  with recursive walk(id, depth) as (
    select n.id, 0 from unnest(log_reached.named) n(id)
    union
    select f.id, w.depth + 1
    from walk w
    cross join lateral (select x.kind, x.target_act_id, x.payload from acts x where x.id = w.id offset 0) a
    cross join lateral (values
      (case when a.kind in ('card', 'spring', 'set', 'donation') then a.target_act_id end),
      (case when a.kind = 'intercept' and a.payload ->> 'visit_act' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (a.payload ->> 'visit_act')::uuid end),
      (case when a.kind in ('spring', 'card') and a.payload ->> 'spring' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (a.payload ->> 'spring')::uuid end),
      (case when a.kind = 'spring' and a.payload ->> 'caught' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (a.payload ->> 'caught')::uuid end),
      (case when a.kind = 'spring' and a.payload ->> 'by' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (a.payload ->> 'by')::uuid end)) f(id)
    where w.depth < 2 and f.id is not null
  )
  select array(select distinct w.id from walk w) into reached;
  return reached;
end $$;
revoke all on function public.log_reached(uuid[]) from public, anon, authenticated, service_role;

create function public.log_page(in_before timestamptz, in_most integer) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off
as $$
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
      from (select l.settlement, l.starts_at, l.ends_at, l."character", l.reason, l.amount, l.shares_kept, l.params from my_ledger l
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

  -- 6. The rest, as log_page(null) reads them.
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
end $$;
revoke all on function public.log_page(timestamptz, integer) from public, anon, authenticated, service_role;
