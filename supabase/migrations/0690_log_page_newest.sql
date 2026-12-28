-- The log's views over `landed` (docs/plans/2026-12-27-log-page-reads-plan.md, Task 2, "The views"; design docs/plans/2026-12-27-log-page-reads-design.md). Nine of the views the log reads are written again: my_posts_played_on,
-- my_effects_saved, my_posts_written_on, my_cards_ended, my_caught, my_duels, my_scored_as, my_poll_closes and my_threads_moved. Each walked every Act a player's characters ever wrote, or everything ever written under them, to find
-- the few lines it had. Each now starts at `landed` (0685), which keeps one row for each thing that landed on a character: from my_stretches() to `landed` by character, kind and `held_at` inside the stretch, without the rows whose
-- `by` the caller held at `by_at` (play, save, endMine), then to the Acts for the words. Same columns, order, types and grants, and the same rows, duplicates among them. No Act is touched and no index is added.
--
-- The joins. A view's id stays the Act's own (`play`, `card_end`, `act`, `move`, the settlement's id), so a caller's `= any (…)` finds rows by an index, and `landed` is then found by its primary key, (what, ref = id::text,
-- character). A player's own lines are found by landed_line, (character, what, at), and need the way back, id = ref::uuid: the cast is inside a `case` on `what`, so no other kind's ref (the numbers of `write` and `scoredAs`) is
-- ever cast, in whatever order the planner looks. A duel's side and a moved thread's opening Act are asked in a lateral with `offset 0`, so that each is a probe of the row already found and never where a plan starts.
--
-- Why the rows are the same. `landed_rows` (0685) is taken from these views' own text, and triggers keep the table with it: it agrees while landed_drift() answers nothing (a row whose trigger failed is missing from the log until
-- `refresh_landed` mends it). Beyond that each view hangs on:
--   my_posts_played_on    a play's target is read once, at the play (acts are never edited; a thread's opener is its seq 1, written before any play on it); play_reach_pkey (one reach a play), play_reach_check2 (a reach's one target is its kind's).
--   my_effects_saved      effect_state_pkey (one row a play); `landed_on_effect_saved` moves `held_at` with `saved_at`.
--   my_posts_written_on   nothing more.
--   my_cards_ended        play_reach_check2: an `onMine` play's reach is its pr row's (no row: `post`), so one branch gives what the arms gave.
--   my_caught             the `played` row is still asked for the caller (card_ledger.account = auth.uid()). `landed` adds that the caller held the caster at the play's time, which holds because a `played` row is written with its Act, for the
--                         account that holds the caster then (play_card). Nothing in the schema says it.
--   my_duels              duel_results_play_key (a play is decided once), duel_results_check (two different sides). duel_sides holds the two sides of a duel and no other, as play_card writes them; the join to it stays, so a side without a
--                         result's row, or the reverse, answers nothing as before.
--   my_scored_as          scored_as_pkey (one row a settlement and character).
--   my_poll_closes        nothing more.
--   my_threads_moved      thread_departures_pkey (one departure an act), and one seq 1 to a thread.
--
-- Ways out: nothing here is a state a player is in. Masks: `landed` holds characters that played under a veil or by a caster who is veiled; no view gives `landed`'s `character` except where it is the caller's own, or `by` at all.
-- A card's caster on an `onMine` end still comes from acts_public, and a post's author as before. `landed` has no grant: the views, their owner's, are all that reads it.

create or replace view public.my_posts_played_on as
  select k.id as play, k.target_act_id as post, k.created_at as at, e.saved_at, coalesce(pr.reach, 'post') as reach,
         case pr.reach
           when 'character' then coalesce(k.payload ->> 'targetName', tc.name)
           when 'thread' then coalesce(k.payload ->> 'targetName', th.title)
         end as target_name,
         l."character" as target_character
  from my_stretches() s
  join landed l on l."character" = s."character" and l.what = 'play' and (l.held_at >= s.from_at and l.held_at < s.until) is true
  join acts k on k.id = case when l.what = 'play' then l.ref::uuid end and l.ref = k.id::text
  left join play_reach pr on pr.play = k.id
  left join characters tc on tc.id = pr."character"
  left join threads th on th.id = pr.thread
  left join effect_state e on e.play = k.id
  where not exists (select 1 from my_stretches() x where x."character" = l.by and (l.by_at >= x.from_at and l.by_at < x.until) is true);

create or replace view public.my_effects_saved as
  select k.id as play, k.target_act_id as post, e.saved_at
  from my_stretches() s
  join landed l on l."character" = s."character" and l.what = 'save' and (l.held_at >= s.from_at and l.held_at < s.until) is true
  join acts k on k.id = case when l.what = 'save' then l.ref::uuid end and l.ref = k.id::text
  join effect_state e on e.play = k.id
  where not exists (select 1 from my_stretches() x where x."character" = l.by and (l.by_at >= x.from_at and l.by_at < x.until) is true);

create or replace view public.my_posts_written_on as
  select x.play, k.target_act_id as post, x.version, x.failed is not null as failed,
         not exists (select 1 from card_texts y where y.play = x.play and y.id < x.id and y.text is not null) as opening,
         x.failed is not null and exists (select 1 from card_write_refunds r where r.play = x.play)
           and not exists (select 1 from card_texts y where y.play = x.play and y.id > x.id) as over,
         x.created_at as at
  from my_stretches() s
  join landed l on l."character" = s."character" and l.what = 'write' and (l.held_at >= s.from_at and l.held_at < s.until) is true
  join card_texts x on x.id = case when l.what = 'write' then l.ref::bigint end and l.ref = x.id::text
  join acts k on k.id = x.play;

create or replace view public.my_cards_ended as
  with plays as (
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
  )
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
  from plays pl;

create or replace view public.my_caught as
  select k.id as play, c.card, k.target_act_id as post, c.at, sp.payload ->> 'card' as trap, sp.id as spring, c.price
  from my_stretches() s
  join landed l on l."character" = s."character" and l.what = 'caught' and (l.held_at >= s.from_at and l.held_at < s.until) is true
  join acts k on k.id = case when l.what = 'caught' then l.ref::uuid end and l.ref = k.id::text
  join card_ledger c on c.act = k.id and c.kind = 'played' and c.account = auth.uid()
  join acts sp on sp.kind = 'spring' and (sp.payload ->> 'set') = (k.payload ->> 'caught');

create or replace view public.my_duels as
  select r.settlement, st.starts_at, st.ends_at, r.play, k.payload ->> 'card' as card, h."character", o.id as against, o.name as against_name,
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
  join acts k on k.id = r.play
  cross join lateral (select r.caster = h."character" as cast_it) d
  join characters o on o.id = case when d.cast_it then r.target else r.caster end;

create or replace view public.my_scored_as as
  select s.settlement, s."character", s.class_key as named_class, s.play, k.payload ->> 'card' as card, st.starts_at, st.ends_at
  from my_stretches() h
  join landed l on l."character" = h."character" and l.what = 'scoredAs' and (l.held_at >= h.from_at and l.held_at < h.until) is true
  join settlements st on st.id = case when l.what = 'scoredAs' then l.ref::bigint end and l.ref = st.id::text
  join scored_as s on s.settlement = st.id and s."character" = l."character"
  join acts k on k.id = s.play;

create or replace view public.my_poll_closes as
  select k.id as act, k.target_act_id as poll, p."character", k.created_at
  from my_stretches() s
  join landed l on l."character" = s."character" and l.what = 'close' and (l.held_at >= s.from_at and l.held_at < s.until) is true
  join acts k on k.id = case when l.what = 'close' then l.ref::uuid end and l.ref = k.id::text
  join acts p on p.id = k.target_act_id;

create or replace view public.my_threads_moved as
  select d.act as move, m.created_at as at, d.thread, s."character", d.from_board,
         case when jsonb_typeof(m.payload #> '{params,board}') = 'string' then (m.payload #>> '{params,board}')::uuid end as to_board,
         t.title,
         (select b.name from boards_now b where b.id = d.from_board) as from_name,
         (select b.name from boards_now b where b.id = case when jsonb_typeof(m.payload #> '{params,board}') = 'string' then (m.payload #>> '{params,board}')::uuid end) as to_name
  from my_stretches() mc
  join landed l on l."character" = mc."character" and l.what = 'moved' and (l.held_at >= mc.from_at and l.held_at < mc.until) is true
  join thread_departures d on d.act = case when l.what = 'moved' then l.ref::uuid end and l.ref = d.act::text
  join acts m on m.id = d.act
  cross join lateral (select s."character" from acts s where s.thread = d.thread and s.seq = 1 and s."character" = l."character" offset 0) s
  join threads t on t.id = d.thread;

-- Acceptance stub (docs/plans/2026-12-27-log-page-reads-plan.md, Task 2): the new read's signature, answering a nearly empty document, granted to nobody.
-- The build replaces this file.
create function public.log_page(in_before timestamptz, in_most integer) returns jsonb
language sql stable security invoker set search_path = public, pg_temp
as $$ select '{"sources": {}}'::jsonb $$;
revoke all on function public.log_page(timestamptz, integer) from public, anon, authenticated, service_role;
