-- The caller's own reads keep apart from everyone else's rows, and a staff persona is on the public list from its debut.
--
-- 1. Issue #829. Every `my_*` view a player reads runs as its owner, over every account's rows, and keeps the caller's. Without `security_barrier` the planner is free to run what the caller asks for before that
--    filter; now the view's own filter always comes first, on all of them, as my_packs has had it since 0377. What a view answers is unchanged: no column, row, grant or owner moves.
--    Cost: a view behind a barrier is planned on its own rather than merged into the query that reads it. A comparison Postgres knows to be safe (=, <, >= and `= any` on ids, times and text) still goes down to the table's
--    index, and those are what log_page, thread_page and the client ask with. Three things do not go down, and read all the caller has: a join, unless the ids are also named by value (kind_plays joined my_reactions, and
--    thread_page my_latest_ballots); a cast of a whole array (`= any (array(select ...)::uuid[])`, as log_page named its ids, now cast one by one inside the subselect); and `order by ... limit 1` with nothing else to bound it
--    (log_page's newest settlement, now asked of the tables). The functions that read these views were measured before and after for a player with a long history.
--    A later `create or replace view` must say `with (security_barrier = true)` again, or it drops it: supabase/tests/0890-own-views-barrier.sql holds every my_* view to it.
-- 2. Issue #232, the owner's answer of 2026-11-11: staff_office_now leaves out a waiting persona for `anon` and `authenticated`. The view is a barrier too, so nothing a
--    caller asks of it, or of staff_now, runs on one. Admins read them through boss_roster_names() and admin_queue().

-- ---- 1. The caller's own reads ----

alter view public.my_appeals set (security_barrier = true);
alter view public.my_ballots set (security_barrier = true);
alter view public.my_bans set (security_barrier = true);
alter view public.my_cards_ended set (security_barrier = true);
alter view public.my_caught set (security_barrier = true);
alter view public.my_characters set (security_barrier = true);
alter view public.my_crowd_paid set (security_barrier = true);
alter view public.my_duels set (security_barrier = true);
alter view public.my_effects_saved set (security_barrier = true);
alter view public.my_face_down set (security_barrier = true);
alter view public.my_falls_taken set (security_barrier = true);
alter view public.my_followed_threads set (security_barrier = true);
alter view public.my_infractions set (security_barrier = true);
alter view public.my_invites set (security_barrier = true);
alter view public.my_latest_ballots set (security_barrier = true);
alter view public.my_ledger set (security_barrier = true);
alter view public.my_ledger_shares set (security_barrier = true);
alter view public.my_letters set (security_barrier = true);
alter view public.my_poll_closes set (security_barrier = true);
alter view public.my_posts_played_on set (security_barrier = true);
alter view public.my_posts_written_on set (security_barrier = true);
alter view public.my_pound set (security_barrier = true);
alter view public.my_reactions set (security_barrier = true);
alter view public.my_reports set (security_barrier = true);
alter view public.my_reports_left set (security_barrier = true);
alter view public.my_scored_as set (security_barrier = true);
alter view public.my_seen set (security_barrier = true);
alter view public.my_threads_moved set (security_barrier = true);
alter view public.my_veiled_posts set (security_barrier = true);
alter view public.my_wallet set (security_barrier = true);
alter view public.my_wallet_events set (security_barrier = true);
alter view public.my_walls_drawn_on set (security_barrier = true);

-- Two are a `union all`, which the planner takes apart even in a barrier view: each arm is then planned as part of the query that reads it, and the option does nothing. Read from a query of its own inside the view, the
-- union stays behind the barrier. Otherwise each is copied whole from its latest definition.

-- my_card_ledger, from 0486
create or replace view public.my_card_ledger with (security_barrier = true) as
  select * from (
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
      and not exists (select 1 from card_ledger m where m.kind in ('renamedOut', 'withdrawn') and m.act = f.play)
  ) every_row;

-- my_draws, from 0517
create or replace view public.my_draws with (security_barrier = true) as
  select * from (
    select m.act, 'draw'::text as kind, m.play, m.post, m.character, s.character as mine, m.at, m.cells
    from my_stretches() s
    join surface_marks m on m.character = s.character and m.kind = 'draw'
    where (m.at >= s.from_at and m.at < s.until) is true
    union all
    select u.wash, 'cut'::text, u.play, u.post, case when u.post = any (array(select v.post from post_veils_live v where v.veil = 'author')) then (select k.id from characters k where k.staff_kind = 'anonymous') else u.washer end, s.character, u.at, sum(u.took)::integer
    from my_stretches() s
    join surface_cuts u on u.drawer = s.character
    where (u.at >= s.from_at and u.at < s.until) is true
      and not exists (select 1 from my_stretches() x where x.character = u.washer and (u.at >= x.from_at and u.at < x.until) is true)
    group by u.wash, u.play, u.post, u.washer, s.character, u.at
  ) every_row;

-- The three functions those reads are in, copied whole from their latest definitions as pg_get_functiondef gives them, so what each costs follows its page and never the caller's history
-- (supabase/tests/0890-own-reads-cost.sql). `create or replace` keeps their owner and grants. kind_plays asks `= any` in place of `in (select ...)`; thread_page adds it to its two arms over my_latest_ballots; log_page's
-- two reads of the newest settlement are from `ledger` and `wallet_events`, and its lists of ids are cast one by one.
CREATE OR REPLACE FUNCTION public.kind_plays(post uuid, card text, before_at timestamp with time zone, before_id uuid, size integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
declare
  lim integer := greatest(1, least(coalesce(kind_plays.size, 20), 50));
begin
  return (
    with page as materialized (
      select x.play, x.at from kind_play_ids(kind_plays.post, kind_plays.card, kind_plays.before_at, kind_plays.before_id, lim + 1) x order by x.at desc, x.play desc
    ), shown as materialized (
      select x.play, x.at from page x order by x.at desc, x.play desc limit lim
    ), plays as materialized (
      select a.* from acts_public a where a.kind in ('card', 'set') and a.id = any (array(select s.play from shown s))
    ), riders as materialized (
      select a.* from acts_public a where a.kind in ('spring', 'take_back') and a.id = any (array(select r from play_rider_ids(array(select s.play from shown s)) r))
    ), ends as materialized (
      select a.* from acts_public a where a.kind in ('card_end', 'open_gift') and a.target_act_id in (select p.id from plays p union all select r.id from riders r)
    ), ids as materialized (
      select p.id from plays p union select r.id from riders r union select e.id from ends e
    ), casters as materialized (
      select distinct x.c from (select p."character" as c from plays p union select r."character" from riders r) x where x.c is not null
    ), heads as materialized (
      select c.id,
             jsonb_build_object('character', jsonb_build_object('id', c.id, 'name', c.name, 'joined', c.joined, 'staff', c.staff, 'office', c.office, 'warn_points', c.warn_points, 'banned_until', c.banned_until,
                                                                'locked_until', locked_out_until(c.id, (select t.thread from acts_public t where t.id = kind_plays.post)), 'group', c."group"),
                                'profile', (select (jsonb_build_object('character', p."character", 'title', p.title, 'signature', p.signature, 'avatar_square', p.avatar_square, 'avatar_portrait', p.avatar_portrait,
                                                                       'square_frame', p.square_frame, 'portrait_frame', p.portrait_frame, 'pip_style', p.pip_style, 'pronouns', p.pronouns) || profile_cosmetics(p."character"))
                                            from character_profiles p where p."character" = c.id)) as head
      from casters k cross join lateral (select x.* from characters_public x where x.id = k.c offset 0) c
    ), spun as materialized (
      select l.* from thread_list l where l.origin_act_id in (select s.play from shown s)
    )
    select jsonb_build_object(
      'plays', coalesce((select jsonb_agg(x.j order by x.grp, x.ord, x.created_at, x.id)
                         from (select to_jsonb(p.*) as j, 0 as grp, row_number() over (order by s.at desc, s.play desc) as ord, p.created_at, p.id from plays p join shown s on s.play = p.id
                               union all select to_jsonb(r.*), 1, 0, r.created_at, r.id from riders r
                               union all select to_jsonb(e.*), 2, 0, e.created_at, e.id from ends e) x), '[]'::jsonb),
      'tallies', coalesce((select jsonb_agg(jsonb_build_object('act', t.act, 'kind', t.kind, 'count', t.count)) from reaction_tallies t where t.act in (select i.id from ids i)), '[]'::jsonb),
      'mine', coalesce((select jsonb_agg(jsonb_build_object('act', m.act, 'kind', m.kind, 'character', m."character")) from my_reactions m where m.act = any (array(select i.id from ids i))), '[]'::jsonb),
      'spun', coalesce((select jsonb_agg(to_jsonb(l.*) order by l.created_at, l.id) from spun l), '[]'::jsonb),
      'cast', coalesce((select jsonb_agg(h.head order by h.id) from heads h), '[]'::jsonb),
      'next', case when (select count(*) from page) > lim then (select jsonb_build_object('at', s.at, 'id', s.play) from shown s order by s.at, s.play limit 1) end)
  );
end $function$;

CREATE OR REPLACE FUNCTION public.thread_page(in_thread uuid, in_page integer, in_seq integer, per_page integer, effect_cards text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  v_n integer;
  -- 1. the range
  v_thread uuid; v_board uuid; v_origin_act uuid; v_first_act uuid; v_origin_place jsonb; v_summary jsonb; v_page integer; v_first_seq integer; v_end_seq integer;
  -- 2. the page's Acts
  v_range acts_public[]; v_page_acts acts_public[]; v_drawn_ids uuid[] := '{}'; v_cut jsonb := '[]'; v_post_ids uuid[] := '{}'; v_nested jsonb := '[]'; v_nested_ids uuid[] := '{}'; v_posts uuid[] := '{}';
  -- 3. what hangs on the posts
  v_on_plays uuid[] := '{}'; v_riders uuid[] := '{}'; v_board_cards uuid[] := '{}'; v_end_ids uuid[] := '{}';
  v_o_on boolean := false; v_o_plays uuid[] := '{}'; v_o_riders uuid[] := '{}'; v_o_end_ids uuid[] := '{}';
  v_ids_b uuid[] := '{}'; v_read acts_public[] := '{}'; v_on_posts acts_public[] := '{}'; v_ends acts_public[] := '{}';
  v_board_cards_json jsonb := '[]'; v_plays_json jsonb := '[]'; v_acts_json jsonb := '[]'; v_under jsonb := '[]';
  -- 4. what the posts make of them
  v_kr_thread jsonb; v_kr_authors jsonb; v_part jsonb; v_author uuid;
  v_lo timestamptz; v_hi timestamptz; v_authors uuid[] := '{}'; v_post_times timestamptz[] := '{}'; v_post_chars uuid[] := '{}';
  v_above jsonb := '[]'; v_kept jsonb := '[]'; v_kept_any boolean := false;
  v_played_ids uuid[] := '{}'; v_played_chars uuid[] := '{}'; v_played_sets uuid[] := '{}'; v_wanted uuid[] := '{}';
  -- 5. the origin box
  v_o_act_json jsonb; v_o_kind text; v_o_char uuid; v_o_target uuid; v_o_payload jsonb; v_o_shown acts_public[] := '{}'; v_o_ends acts_public[] := '{}'; v_o_cast uuid[] := '{}'; v_o_post uuid[] := '{}';
  v_o_plays_json jsonb := '[]'; v_o_counts jsonb := '[]'; v_o_at jsonb; v_o_q jsonb;
  -- 6. polls
  v_pl_post uuid[] := '{}'; v_has_poll boolean := false; v_pl_poll uuid[] := '{}'; v_pl_post_of uuid[] := '{}'; v_pl_ends timestamptz[] := '{}'; v_pl_secret boolean[] := '{}'; v_pl_cur uuid[] := '{}'; v_pl_close uuid[] := '{}'; v_pl_voter uuid[] := '{}'; v_pc jsonb := '[]'; v_p_read acts_public[] := '{}';
  v_polls jsonb := '[]'; v_polls_o jsonb := '[]'; v_more jsonb := '[]'; v_more_o jsonb := '[]'; v_voters jsonb := '[]'; v_voters_o jsonb := '[]'; v_pl_cast uuid[] := '{}'; v_pl_cast_o uuid[] := '{}';
  v_mine jsonb := '[]'; v_mine_o jsonb := '[]';
  -- 7. visits
  v_has_visit boolean := false; v_ans_visit uuid[] := '{}'; v_ans_post uuid[] := '{}'; v_ans_at timestamptz[] := '{}'; v_vis_posts uuid[] := '{}'; v_visits jsonb := '[]'; v_vis_chars uuid[] := '{}';
  v_v_ids uuid[] := '{}'; v_v_joins uuid[] := '{}'; v_v_ends uuid[] := '{}'; v_v_read acts_public[] := '{}'; v_v_infr acts_public[] := '{}'; v_v_infr_ids uuid[] := '{}'; v_v_rl uuid[] := '{}'; v_v_rl_read acts_public[] := '{}';
  -- 7b. who read a post and said nothing (0840)
  v_seen_ids uuid[] := '{}'; v_seen jsonb := '[]'; v_o_seen jsonb := '[]'; v_seen_who uuid[] := '{}'; v_o_seen_who uuid[] := '{}';
  -- 8. heads and the rest
  v_who uuid[] := '{}'; v_entr jsonb := '{}'; v_placed jsonb := '{}'; v_head_ids uuid[] := '{}'; v_heads jsonb[] := '{}'; v_people jsonb := '[]'; v_voter_cast jsonb := '[]'; v_o_cast_json jsonb := '[]';
  v_ids uuid[] := '{}'; v_tallies jsonb := '[]'; v_my_reactions jsonb := '[]'; v_faces jsonb := '[]'; v_veiled jsonb := '[]'; v_states jsonb := '[]'; v_releases jsonb := '[]'; v_spent jsonb := '[]'; v_surfaces jsonb := '{}';
  v_counts jsonb := '[]'; v_spun jsonb := '[]'; v_reading bigint; v_board_json jsonb; v_rw_plays uuid[] := '{}'; v_rw_at timestamptz[] := '{}'; v_rewinds jsonb := '[]';
  v_result jsonb; v_moves jsonb := '[]'; v_move_ids uuid[] := '{}';
begin
  -- 0. A page holds 1 to 100 posts.
  v_n := coalesce(per_page, (select ((x.settings ->> 'postsPerPage'))::integer from screen_settings x limit 1));
  if v_n is null or v_n < 1 or v_n > 100 then
    perform screen_refusal('a page holds 1 to 100 posts'::text);
  end if;

  -- 1. The range.
  select s.id, s.board, s.origin_act_id, s.first_act, s.origin_place, to_jsonb(s.*) - 'last_page'::text,
         least(s.last_page, greatest(1, coalesce(case when in_seq is not null then (greatest((1)::numeric, ceil(((in_seq)::numeric / (v_n)::numeric))))::integer else null::integer end, in_page, 1)))
    into v_thread, v_board, v_origin_act, v_first_act, v_origin_place, v_summary, v_page
    from (select o.id, o.board, o.title, o.origin_act_id, o.created_at, o.last_at, o.last_seq, o.replies, o.first_act, o.first_character, o.last_act, o.last_character, o.replies_this_week, o.origin_thread, o.origin_place,
                 (greatest((1)::numeric, ceil(((o.last_seq)::numeric / (v_n)::numeric))))::integer as last_page
            from thread_open o where o.id = in_thread) s;
  if not found then
    return null;
  end if;
  v_first_seq := ((v_page - 1) * v_n) + 1;
  v_end_seq := v_page * v_n;

  -- 2. The page's Acts (READ A of acts_public): the thread's seq range, minus edits and cards, and what is drawn under a post.
  select coalesce(array_agg(a), '{}') into v_range
    from acts_public a
   where a.thread = in_thread and a.seq >= v_first_seq and a.seq <= v_end_seq and a.kind <> all (array['edit'::text, 'card'::text]);
  -- A reply drawn under a post (by a card in force) is shown under it, not on the page: its Act is the page's `cut`, and the parent's seq (the parent need not be on this page) is read from acts, which is the view's own column.
  select coalesce(array_agg(d.id), '{}'),
         coalesce(jsonb_agg(jsonb_build_object('seq', d.seq, 'parent_seq', (select pa.seq from acts pa where pa.id = d.parent)) order by d.seq) filter (where d.kind = 'post'::text), '[]'::jsonb)
    into v_drawn_ids, v_cut
    from (select r.id, r.seq, r.kind, u.parent
            from unnest(v_range) r
            cross join lateral (select x.play, x.parent from post_under x where x.reply = r.id) u
           where not card_ended(u.play)) d;
  select coalesce(array_agg(r), '{}') into v_page_acts from unnest(v_range) r where r.id <> all (v_drawn_ids);
  select coalesce(array_agg(r.id), '{}') into v_post_ids from unnest(v_page_acts) r where post_kind(r.kind);
  -- The replies nested under the page's posts: ids from post_under (acts_public answers every Act exactly once, so each is read in B below).
  if cardinality(v_post_ids) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('play', u.play, 'parent', u.parent, 'reply', u.reply)), '[]'::jsonb), coalesce(array_agg(u.reply), '{}')
      into v_nested, v_nested_ids
      from post_under u
     where u.parent = any (v_post_ids) and not card_ended(u.play);
  end if;
  select coalesce(array_agg(distinct u), '{}') into v_posts from unnest(v_post_ids || v_nested_ids) u;

  -- 3. The plays on the posts, their riders, the board cards written on this page, what ends them, the nested replies, and the origin box's own act, plays and ends: their ids, then one read of acts_public (READ B).
  if cardinality(v_posts) > 0 then
    select coalesce(array_agg(x.play), '{}') into v_on_plays from post_play_ids(v_posts) x;
  end if;
  if cardinality(v_on_plays) > 0 then
    select coalesce(array_agg(r.r), '{}') into v_riders from play_rider_ids(v_on_plays) r(r);
  end if;
  -- The board cards written in this thread, which sit on no post (target_act_id is null): from this page's first Act up to the next page's first (page 1 from the start, the last page to the end), at most 100.
  select coalesce(array_agg(b.b), '{}') into v_board_cards from board_card_ids(in_thread, v_page, v_first_seq, v_end_seq) b(b);
  if cardinality(v_on_plays) > 0 then
    select coalesce(array_agg(e.id), '{}') into v_end_ids
      from acts e
     where e.kind = any (array['card_end'::text, 'open_gift'::text]) and e.target_act_id = any (v_on_plays || v_riders);
  end if;
  v_o_on := v_origin_act is not null and exists (select 1 from unnest(v_page_acts) a where a.id = v_first_act);
  if v_o_on then
    select coalesce(array_agg(x.play), '{}') into v_o_plays from post_play_ids(array[v_origin_act]) x;
    if cardinality(v_o_plays) > 0 then
      select coalesce(array_agg(r.r), '{}') into v_o_riders from play_rider_ids(v_o_plays) r(r);
      select coalesce(array_agg(e.id), '{}') into v_o_end_ids
        from acts e
       where e.kind = any (array['card_end'::text, 'open_gift'::text]) and e.target_act_id = any (v_o_plays || v_o_riders);
    end if;
  end if;
  v_ids_b := v_on_plays || v_riders || v_board_cards || v_end_ids || v_nested_ids || v_o_plays || v_o_riders || v_o_end_ids;
  if v_o_on then
    v_ids_b := v_ids_b || v_origin_act;
  end if;
  if cardinality(v_ids_b) > 0 then
    select coalesce(array_agg(a), '{}') into v_read from acts_public a where a.id = any (v_ids_b);
  end if;
  -- The plays on the page (and its board cards) are the Acts of those four kinds among the ids; the ends of a play on a post are the card_end and open_gift Acts that target one.
  if cardinality(v_read) > 0 then
    select coalesce(array_agg(a), '{}') into v_on_posts
      from unnest(v_read) a
     where a.kind = any (array['card'::text, 'set'::text, 'spring'::text, 'take_back'::text]) and a.id = any (v_on_plays || v_riders || v_board_cards);
    select coalesce(array_agg(e), '{}') into v_ends
      from unnest(v_read) e
     where e.kind = any (array['card_end'::text, 'open_gift'::text]) and e.target_act_id in (select o.id from unnest(v_on_posts) o where o.target_act_id is not null);
  end if;

  -- 4. What the page's posts make of them. The posts are the page's and the nested ones: their authors and their dates.
  select min(p.created_at), max(p.created_at), coalesce(array_agg(distinct p."character") filter (where p."character" is not null), '{}'), coalesce(array_agg(p.created_at), '{}'), coalesce(array_agg(p."character"), '{}')
    into v_lo, v_hi, v_authors, v_post_times, v_post_chars
    from (select a."character", a.created_at from unnest(v_page_acts) a where post_kind(a.kind)
          union all
          select a."character", a.created_at from unnest(v_read) a where a.id = any (v_nested_ids)) p;
  select coalesce(jsonb_agg(jsonb_build_object('play', x.play, 'reach', x.reach, 'target', x.target, 'ends_at', x.ends_at, 'act', x.act) order by ((x.act ->> 'created_at'::text))::timestamp with time zone, x.play), '[]'::jsonb)
    into v_above
    from effects_above(v_authors, v_thread, v_board) x(play, reach, target, ends_at, act);
  -- The plays kept past their end (a card that keeps): the plays of this thread and of the page's authors whose lives overlap the page's span of dates and are over. Each is one probe of its GiST window index, by the
  -- thread and by each author in turn (joined in one statement to the array of authors, a generic plan, which knows no length of the array, prefers a hash join that reads the window's plays of every character, and its
  -- reads grow with the instance's history: 0303, 0294), and the statement that reads their Acts runs only when a probe found one.
  v_kr_thread := '[]'::jsonb; v_kr_authors := '[]'::jsonb;
  if v_lo is not null then
    select coalesce(jsonb_agg(jsonb_build_object('play', x.play, 'reach', x.reach, 'target', coalesce(x."character", x.thread, x.board), 'ends_at', x.ends_at)), '[]'::jsonb) into v_kr_thread
      from play_reach x
     where x.thread = v_thread and tstzrange(x.started_at, x.ends_at) && tstzrange(v_lo, v_hi, '[]'::text) and x.ends_at <= now();
    foreach v_author in array v_authors loop
      select coalesce(jsonb_agg(jsonb_build_object('play', r.play, 'reach', r.reach, 'target', r."character", 'ends_at', r.ends_at)), '[]'::jsonb) into v_part
        from play_reach r
       where r."character" = v_author and tstzrange(r.started_at, r.ends_at) && tstzrange(v_lo, v_hi, '[]'::text) and r.ends_at <= now();
      v_kr_authors := v_kr_authors || v_part;
    end loop;
    v_kept_any := jsonb_array_length(v_kr_thread) + jsonb_array_length(v_kr_authors) > 0;
  end if;
  if v_kept_any then
    with kr as materialized (
      select k.play, k.reach, k.target, k.ends_at from jsonb_to_recordset(v_kr_thread || v_kr_authors) k(play uuid, reach text, target uuid, ends_at timestamptz)
    ), kw as materialized (
      select r.play, r.reach, r.target, r.ends_at, a.created_at as started, to_jsonb(a.*) as act, (a.payload ->> 'card'::text) as card
        from kr r
        join acts_public a on a.id = r.play
       where a.created_at <= v_hi
         and exists (select 1 from unnest(v_post_times, v_post_chars) p(t, c) where a.created_at <= p.t and p.t < r.ends_at and (r.reach <> 'character'::text or p.c = r.target))
    ), k as materialized (
      select w.play, w.reach, w.target, w.ends_at, w.act
        from kw w
        join card_kinds ck on ck.key = w.card and ck.keeps
       where not card_ended(w.play)
       order by w.started, w.play
       limit 100
    )
    select coalesce(jsonb_agg(jsonb_build_object('play', x.play, 'reach', x.reach, 'target', x.target, 'ends_at', x.ends_at, 'act', x.act) order by ((x.act ->> 'created_at'::text))::timestamp with time zone, x.play), '[]'::jsonb)
      into v_kept
      from k x;
  end if;
  -- `played`: the plays on the posts, those above them and those kept; their ids, authors, the sets among them, and the ones whose card the caller wants effects for.
  if cardinality(v_on_posts) > 0 or jsonb_array_length(v_above) > 0 or jsonb_array_length(v_kept) > 0 then
    select coalesce(array_agg(p.id), '{}'), coalesce(array_agg(p."character"), '{}'), coalesce(array_agg(p.id) filter (where p.kind = 'set'::text), '{}'),
           coalesce(array_agg(p.id) filter (where p.card = any (coalesce(effect_cards, '{}'::text[]))), '{}')
      into v_played_ids, v_played_chars, v_played_sets, v_wanted
      from (select o.id, o.kind, o."character", (o.payload ->> 'card'::text) as card from unnest(v_on_posts) o
            union
            select ((x.act ->> 'id'::text))::uuid, (x.act ->> 'kind'::text), ((x.act ->> 'character'::text))::uuid, ((x.act -> 'payload'::text) ->> 'card'::text) from jsonb_array_elements(v_above) j(w), lateral (select j.w -> 'act') x(act)
            union
            select ((x.act ->> 'id'::text))::uuid, (x.act ->> 'kind'::text), ((x.act ->> 'character'::text))::uuid, ((x.act -> 'payload'::text) ->> 'card'::text) from jsonb_array_elements(v_kept) j(w), lateral (select j.w -> 'act') x(act)) p;
  end if;
  select coalesce(jsonb_agg(to_jsonb(o) order by o.created_at, o.id) filter (where o.target_act_id is null), '[]'::jsonb)
    into v_board_cards_json
    from unnest(v_on_posts) o;
  select coalesce(jsonb_agg(x.j order by x.created_at, x.id), '[]'::jsonb)
    into v_plays_json
    from (select to_jsonb(o) as j, o.created_at, o.id from unnest(v_on_posts) o where o.target_act_id is not null
          union all
          select to_jsonb(e), e.created_at, e.id from unnest(v_ends) e) x;
  select coalesce(jsonb_agg((case when post_kind(a.kind) then to_jsonb(a) || jsonb_build_object('version', post_current_version(a.id)) else to_jsonb(a) end) order by a.seq), '[]'::jsonb)
    into v_acts_json
    from unnest(v_page_acts) a;
  if cardinality(v_nested_ids) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('parent', n.parent, 'play', n.play, 'act', to_jsonb(a)) order by a.seq, a.id), '[]'::jsonb)
      into v_under
      from jsonb_to_recordset(v_nested) n(play uuid, parent uuid, reply uuid)
      join unnest(v_read) a on a.id = n.reply;
  end if;

  -- 5. The origin box.
  if v_o_on then
    select to_jsonb(a), a.kind, a."character", a.target_act_id, a.payload into v_o_act_json, v_o_kind, v_o_char, v_o_target, v_o_payload from unnest(v_read) a where a.id = v_origin_act;
    if cardinality(v_o_plays) > 0 then
      select coalesce(array_agg(a), '{}') into v_o_shown
        from unnest(v_read) a
       where a.kind = any (array['card'::text, 'set'::text, 'spring'::text, 'take_back'::text]) and a.id = any (v_o_plays || v_o_riders);
      select coalesce(array_agg(e), '{}') into v_o_ends
        from unnest(v_read) e
       where e.kind = any (array['card_end'::text, 'open_gift'::text]) and e.target_act_id in (select s.id from unnest(v_o_shown) s);
    end if;
    select coalesce(array_agg(distinct w.c) filter (where w.c is not null), '{}')
      into v_o_cast
      from (select v_o_char as c
            union select s."character" from unnest(v_o_shown) s
            union select case when v_o_kind = any (array['card'::text, 'set'::text, 'spring'::text]) and (v_o_payload ->> 'reach'::text) = 'character'::text then ((v_o_payload ->> 'character'::text))::uuid else null::uuid end) w;
    select coalesce(jsonb_agg(x.j order by x.grp, x.created_at, x.id), '[]'::jsonb)
      into v_o_plays_json
      from (select to_jsonb(s) as j, 0 as grp, s.created_at, s.id from unnest(v_o_shown) s
            union all
            select to_jsonb(e), 1, e.created_at, e.id from unnest(v_o_ends) e) x;
    select coalesce(jsonb_agg(jsonb_build_object('post', k.post, 'card', k.card, 'all', k.plays, 'took', k.took) order by k.post, k.card nulls first), '[]'::jsonb)
      into v_o_counts
      from post_kind_counts(array[v_origin_act]) k;
    -- The post the box's act is about: a post itself, a poll's post, or a ballot's poll's post.
    if v_o_kind is not null then
      if post_kind(v_o_kind) then v_o_post := array[v_origin_act];
      elsif v_o_kind = 'poll' and v_o_target is not null then v_o_post := array[v_o_target];
      elsif v_o_kind = 'ballot' then
        select coalesce(array_agg(q.target_act_id), '{}') into v_o_post from acts q where q.id = v_o_target and q.target_act_id is not null;
      end if;
    end if;
    v_o_q := case
               when (v_origin_place ->> 'kind'::text) = 'play'::text then coalesce(nullif((v_origin_place -> 'at'::text), 'null'::jsonb),
                 case when (v_origin_place #>> '{on,kind}'::text[]) = 'post'::text then (v_origin_place -> 'on'::text) else nullif((v_origin_place -> 'from'::text), 'null'::jsonb) end)
               when (v_origin_place ->> 'kind'::text) = any (array['poll'::text, 'ballot'::text]) then (v_origin_place -> 'on'::text)
               else null::jsonb end;
    if jsonb_typeof(v_o_q) = 'object'::text then
      v_o_at := jsonb_build_object('thread', (v_o_q ->> 'thread'::text), 'seq', ((v_o_q ->> 'seq'::text))::integer);
    end if;
  end if;

  -- 6. Polls: only when a poll Act targets a post of the page (or the origin box's post).
  select coalesce(array_agg(distinct u), '{}') into v_pl_post from unnest(v_posts || v_o_post) u;
  if cardinality(v_pl_post) > 0 then
    select exists (select 1 from acts a where a.kind = 'poll'::text and a.target_act_id = any (v_pl_post)) into v_has_poll;
  end if;
  if v_has_poll then
    -- The ids first, from the tables and definers that answer them: the newest poll of each post, the first close of each poll, and the voters each poll lists (poll_voter_acts answers none for a secret poll). acts_public is then
    -- read once, by all of them (READ P), and every piece below is taken from that variable.
    select coalesce(array_agg(l.id), '{}') into v_pl_cur from (select distinct on (a.target_act_id) a.id from acts a where a.kind = 'poll'::text and a.target_act_id = any (v_pl_post) order by a.target_act_id, a.created_at desc, a.id desc) l;
    select coalesce(array_agg(l.id), '{}') into v_pl_close from (select distinct on (a.target_act_id) a.id from acts a where a.kind = 'poll_close'::text and a.target_act_id = any (v_pl_cur) order by a.target_act_id, a.created_at, a.id) l;
    select coalesce(jsonb_agg(to_jsonb(n)), '[]'::jsonb) into v_pc from poll_counts n where n.poll = any (v_pl_cur);
    select coalesce(array_agg(vv.act), '{}') into v_pl_voter from jsonb_to_recordset(v_pc) n(poll uuid, ends_at timestamptz) cross join lateral poll_voter_acts(n.poll, n.ends_at, 50) vv(act);
    select coalesce(array_agg(a), '{}') into v_p_read from acts_public a where a.id = any (v_pl_cur || v_pl_close || v_pl_voter);
    with cur as materialized (
      select x.id as post, l.id as poll, l.created_at, ((l.payload ->> 'secret'::text))::boolean as secret, to_jsonb(l.*) as act
        from unnest(v_pl_post) x(id)
        cross join lateral (select a.* from unnest(v_p_read) a where a.kind = 'poll'::text and a.target_act_id = x.id order by a.created_at desc, a.id desc limit 1) l
       where not (l.payload ? 'removed'::text)
    ), pl as materialized (
      select c.post, c.poll, c.created_at, c.secret, c.act, k.counts, k.voters, k.ends_at, k.closed, cl.j as close,
             exists (select 1 from acts b where b.kind = 'ballot'::text and b.target_act_id = c.poll) as balloted
        from cur c
        cross join lateral (select n.counts, n.voters, n.ends_at, n.closed from jsonb_to_recordset(v_pc) n(poll uuid, counts jsonb, voters integer, ends_at timestamptz, closed boolean) where n.poll = c.poll) k
        left join lateral (select to_jsonb(e.*) as j from unnest(v_p_read) e where e.kind = 'poll_close'::text and e.target_act_id = c.poll order by e.created_at, e.id limit 1) cl on true
    )
    select coalesce(array_agg(p.poll order by p.created_at, p.poll), '{}'), coalesce(array_agg(p.post order by p.created_at, p.poll), '{}'),
           coalesce(array_agg(p.ends_at order by p.created_at, p.poll), '{}'), coalesce(array_agg(p.secret order by p.created_at, p.poll), '{}'),
           coalesce(jsonb_agg(jsonb_build_object('post', p.post, 'act', p.act, 'counts', p.counts, 'voters', p.voters, 'ends_at', p.ends_at, 'closed', p.closed, 'close', p.close, 'balloted', p.balloted) order by p.created_at, p.poll), '[]'::jsonb),
           coalesce(jsonb_agg(jsonb_build_object('post', p.post, 'act', p.act, 'counts', p.counts, 'voters', p.voters, 'ends_at', p.ends_at, 'closed', p.closed, 'close', p.close, 'balloted', p.balloted) order by p.created_at, p.poll) filter (where p.post = any (v_o_post)), '[]'::jsonb),
           coalesce(jsonb_agg(p.poll order by p.created_at, p.poll) filter (where not p.secret and p.voters > 50), '[]'::jsonb),
           coalesce(jsonb_agg(p.poll order by p.created_at, p.poll) filter (where not p.secret and p.voters > 50 and p.post = any (v_o_post)), '[]'::jsonb)
      into v_pl_poll, v_pl_post_of, v_pl_ends, v_pl_secret, v_polls, v_polls_o, v_more, v_more_o
      from pl p;
    if exists (select 1 from unnest(v_pl_secret) s(x) where not s.x) then
      select coalesce(jsonb_agg(jsonb_build_object('poll', v.poll, 'act', v.act, 'character', v."character", 'picks', v.picks, 'at', v.created_at) order by v.poll, v.created_at desc, v.act desc), '[]'::jsonb),
             coalesce(jsonb_agg(jsonb_build_object('poll', v.poll, 'act', v.act, 'character', v."character", 'picks', v.picks, 'at', v.created_at) order by v.poll, v.created_at desc, v.act desc) filter (where v.post = any (v_o_post)), '[]'::jsonb),
             coalesce(array_agg(distinct v."character") filter (where v."character" is not null), '{}'),
             coalesce(array_agg(distinct v."character") filter (where v."character" is not null and v.post = any (v_o_post)), '{}')
        into v_voters, v_voters_o, v_pl_cast, v_pl_cast_o
        from (select p.post, p.poll, b.id as act, b."character", (b.payload -> 'picks'::text) as picks, b.created_at
                from unnest(v_pl_poll, v_pl_post_of, v_pl_secret) p(poll, post, secret)
                join unnest(v_p_read) b on b.kind = 'ballot'::text and b.target_act_id = p.poll and b.id = any (v_pl_voter)
               where not p.secret) v;
    end if;
    -- The caller's own latest ballot of each poll, whoever the caller is (before the poll ends; after it, the last one cast before).
    select coalesce(jsonb_agg(jsonb_build_object('act', m.act, 'poll', m.poll, 'character', m."character", 'picks', m.picks, 'at', m.created_at) order by m.created_at, m.act), '[]'::jsonb),
           coalesce(jsonb_agg(jsonb_build_object('act', m.act, 'poll', m.poll, 'character', m."character", 'picks', m.picks, 'at', m.created_at) order by m.created_at, m.act) filter (where m.post = any (v_o_post)), '[]'::jsonb)
      into v_mine, v_mine_o
      from (select m1.act, m1.poll, p.post, m1."character", m1.picks, m1.created_at
              from my_latest_ballots m1
              join unnest(v_pl_poll, v_pl_post_of, v_pl_ends) p(poll, post, ends_at) on p.poll = m1.poll
             where m1.poll = any (v_pl_poll) and m1.created_at < p.ends_at
            union all
            select b.act, l.poll, p.post, l."character", b.picks, b.created_at
              from my_latest_ballots l
              join unnest(v_pl_poll, v_pl_post_of, v_pl_ends) p(poll, post, ends_at) on p.poll = l.poll
              cross join lateral (select m2.act, m2.picks, m2.created_at from my_ballots m2
                                   where m2.poll = l.poll and m2."character" = l."character" and m2.created_at < p.ends_at order by m2.created_at desc, m2.act desc limit 1) b
             where l.poll = any (v_pl_poll) and l.created_at >= p.ends_at) m;
  end if;

  -- 7. Visits: only where a visit Act exists, and then only where one targets a post of the page or is answered by one.
  -- With it, the `seen` Acts (0840) on the page's posts, the replies drawn under them and the origin box's post where its Act is one: read as the visits are, by the posts they target (acts_target, by the kind), so where none
  -- is found nothing more is read. One statement with the question, so a page with none keeps no plan of its own for them.
  select exists (select 1 from acts a where a.kind = 'visit'::text),
         array(select a.id from acts a where a.kind = 'seen'::text and a.target_act_id = any (v_posts || case when v_o_on and v_o_kind in ('post', 'spin') then array[v_origin_act] else '{}'::uuid[] end))
    into v_has_visit, v_seen_ids;
  if v_has_visit then
    select coalesce(array_agg(o.visit_act), '{}'), coalesce(array_agg(o.post_act), '{}'), coalesce(array_agg(o.at), '{}')
      into v_ans_visit, v_ans_post, v_ans_at
      from outcome_page_rows(v_posts) o;
    select coalesce(array_agg(a.id), '{}') into v_vis_posts from unnest(v_page_acts) a where a.kind = any (array['post'::text, 'spin'::text]);
    v_vis_posts := v_vis_posts || v_nested_ids;
    if cardinality(v_ans_visit) = 0 then
      select exists (select 1 from acts v where v.kind = 'visit'::text and v.target_act_id = any (v_vis_posts)) into v_has_visit;
    end if;
  end if;
  if v_has_visit then
    -- The ids first: the newest visit on each post and the visits that answer a post, their joins, and the first end of each. acts_public is then read once, by all of them (READ V1).
    select coalesce(array_agg(distinct x), '{}') into v_v_ids
      from (select l.id as x from (select distinct on (a.target_act_id) a.id from acts a where a.kind = 'visit'::text and a.target_act_id = any (v_vis_posts) order by a.target_act_id, a.created_at desc, a.id desc) l
            union select u from unnest(v_ans_visit) u) w;
    select coalesce(array_agg(a.id), '{}') into v_v_joins from acts a where a.kind = 'visit_join'::text and a.target_act_id = any (v_v_ids);
    select coalesce(array_agg(l.id), '{}') into v_v_ends from (select distinct on (a.target_act_id) a.id from acts a where a.kind = 'visit_end'::text and a.target_act_id = any (v_v_ids) order by a.target_act_id, a.created_at, a.id) l;
    select coalesce(array_agg(a), '{}') into v_v_read from acts_public a where a.id = any (v_v_ids || v_v_joins || v_v_ends);
    -- A visit's ruling is the verdict of the ruling on an appeal of an infraction that names it, and an infraction names its visit only in its payload, which acts does not give: the infractions are read from acts_public
    -- (READ V2, only where an infraction names a visit of the page), and the rulings on their appeals by id (READ V3, only where one exists).
    select coalesce(array_agg(x.id), '{}') into v_v_infr_ids from visit_infractions(v_v_ids) x(id);
    if cardinality(v_v_infr_ids) > 0 then
      select coalesce(array_agg(i), '{}') into v_v_infr from acts_public i where i.id = any (v_v_infr_ids);
    end if;
    if cardinality(v_v_infr) > 0 then
      select coalesce(array_agg(r.id), '{}') into v_v_rl
        from acts r join acts ap on ap.kind = 'appeal'::text and ap.id = r.target_act_id join unnest(v_v_infr) i on i.id = ap.target_act_id
       where r.kind = 'appeal_ruling'::text;
      if cardinality(v_v_rl) > 0 then
        select coalesce(array_agg(r), '{}') into v_v_rl_read from acts_public r where r.id = any (v_v_rl);
      end if;
    end if;
    with vis as materialized (
      select v.id, v.target_act_id as post, v."character", v.created_at, v.payload from unnest(v_v_read) v where v.kind = 'visit'::text and v.id = any (v_v_ids)
    )
    select coalesce(jsonb_agg(jsonb_build_object('visit', v.id, 'post', v.post, 'mod', v."character", 'at', v.created_at, 'ends_at', (v.payload -> 'ends_at'::text), 'line', (v.payload -> 'line'::text),
             'charges', ((v.payload -> 'charges'::text) || coalesce((select jsonb_agg((j.payload -> 'charge'::text) order by j.created_at, j.id) from unnest(v_v_read) j where j.kind = 'visit_join'::text and j.target_act_id = v.id), '[]'::jsonb)),
             'challenge', (jsonb_strip_nulls(jsonb_build_object('kind', (v.payload #>> '{challenge,kind}'::text[]), 'question_index', (v.payload #> '{challenge,question_index}'::text[]), 'price', (v.payload #> '{challenge,price}'::text[]))) || coalesce(visit_quiz(v.id), '{}'::jsonb)),
             'end', (select jsonb_build_object('act', e.id, 'at', e.created_at, 'outcome', (e.payload ->> 'outcome'::text), 'by_act', (e.payload -> 'by_act'::text), 'line', (e.payload -> 'line'::text)) from unnest(v_v_read) e where e.kind = 'visit_end'::text and e.target_act_id = v.id order by e.created_at, e.id limit 1),
             'ruling', (select (r.payload ->> 'verdict'::text)
                          from unnest(v_v_infr) i
                          join acts ap on ap.kind = 'appeal'::text and ap.target_act_id = i.id
                          join unnest(v_v_rl_read) r on r.kind = 'appeal_ruling'::text and r.target_act_id = ap.id
                         where (i.payload ->> 'visit_act'::text) = (v.id)::text
                         limit 1),
             'answers', coalesce((select jsonb_agg(x.post_act order by x.t, x.post_act) from unnest(v_ans_visit, v_ans_post, v_ans_at) x(visit_act, post_act, t) where x.visit_act = v.id), '[]'::jsonb))
             order by v.created_at, v.id), '[]'::jsonb),
           coalesce(array_agg(v."character") filter (where v."character" is not null), '{}')
      into v_visits, v_vis_chars
      from vis v;
  end if;

  -- 7b. Who read a post and said nothing (0840), their ids read with step 7's first question. A post under a live author veil lists none, for every reader alike, its author included (a reader is not told whom a persona
  -- passed over); its readers are then in no list of heads either. A totals veil hides no author and changes nothing.
  if cardinality(v_seen_ids) > 0 then
    with s as materialized (
      select a.id, a.target_act_id as post, a."character" as who, a.created_at from acts_public a where a.id = any (v_seen_ids)
    ), veiled as materialized (
      select p.post from (select distinct s.post from s) p where author_veil_covers(p.post)
    ), shown as (
      select s.id, s.post, s.who, s.created_at, jsonb_build_object('act', s.id, 'post', s.post, 'by', s.who, 'at', s.created_at) as j from s where s.post not in (select v.post from veiled v)
    )
    select coalesce(jsonb_agg(x.j order by x.created_at, x.id) filter (where x.post = any (v_posts)), '[]'::jsonb),
           coalesce(jsonb_agg(x.j order by x.created_at, x.id) filter (where v_o_on and x.post = v_origin_act), '[]'::jsonb),
           coalesce(array_agg(x.who) filter (where x.post = any (v_posts)), '{}'),
           coalesce(array_agg(x.who) filter (where v_o_on and x.post = v_origin_act), '{}')
      into v_seen, v_o_seen, v_seen_who, v_o_seen_who
      from shown x;
    -- With the visits' Mods, so that each has a head in `people`.
    v_vis_chars := v_vis_chars || v_seen_who;
    v_o_cast := v_o_cast || v_o_seen_who;
  end if;

  -- 8. The heads of every character shown (characters_public, once), what follows from them, the tallies and the caller's own reactions, the threads spun from what is shown, and the rewinds.
  select coalesce(array_agg(w.c), '{}')
    into v_who
    from (select a."character" as c from unnest(v_page_acts) a
          union select a."character" from unnest(v_read) a where a.id = any (v_nested_ids)
          union select p from unnest(v_played_chars) p
          union select v from unnest(v_vis_chars) v) w
   where w.c is not null;
  if cardinality(v_pl_cast) > 0 or cardinality(v_who) > 0 or cardinality(v_o_cast) > 0 then
    select coalesce(array_agg(c.id order by c.id), '{}'), coalesce(array_agg(
             jsonb_build_object('character', jsonb_build_object('id', c.id, 'name', c.name, 'joined', c.joined, 'staff', c.staff, 'office', c.office, 'warn_points', c.warn_points, 'banned_until', c.banned_until, 'bar_full_until', case when c.banned_until is not null then bar_full_until(c.id) end, 'locked_until', locked_out_until(c.id, in_thread), 'group', c."group"),
                                'profile', (select (jsonb_build_object('character', p."character", 'title', p.title, 'signature', p.signature, 'avatar_square', p.avatar_square, 'avatar_portrait', p.avatar_portrait, 'square_frame', p.square_frame, 'portrait_frame', p.portrait_frame, 'pip_style', p.pip_style, 'pronouns', p.pronouns) || profile_cosmetics(p."character"))
                                              from character_profiles p where p."character" = c.id)) order by c.id), '{}')
      into v_head_ids, v_heads
      from (select distinct k.id from (select unnest(v_who) union select unnest(v_o_cast) union select unnest(v_pl_cast)) k(id)) k
      cross join lateral (select x.* from characters_public x where x.id = k.id offset 0) c;
  end if;
  -- Each shown character's adoptions (0555), for a reader who may read them.
  if cardinality(v_who) > 0 and has_table_privilege('public.placements_public', 'select') then
    select coalesce(jsonb_object_agg(x."character", x.list), '{}'::jsonb) into v_placed
      from (select y."character", jsonb_agg(jsonb_build_object('character', y."character", 'at', y.at, 'act', y.act) order by y.at, y.act) as list
              from placements_public y where y."character" = any (v_who) group by y."character") x;
  end if;
  if cardinality(v_who) > 0 then
    -- Who has entered, and where: one call of character_entrances for every character shown, kept by character (the debut band plan, Task 1).
    select coalesce(jsonb_object_agg(e."character", jsonb_build_object('entrance', e.entrance, 'entered', e.entered, 'returns', e."returns", 'returning', e."returning")), '{}'::jsonb) into v_entr from character_entrances(v_who) e;
    select coalesce(jsonb_agg((h.head || jsonb_build_object('posts', coalesce((select n.posts from character_post_counts n where n."character" = h.id), 0), 'standing', coalesce((select st.standing from current_standings st where st."character" = h.id), 0),
             'reveals', (select coalesce(jsonb_agg(jsonb_build_object('act', r.act, 'character', r."character", 'class', r.class, 'at', r.at, 'via', r.via, 'thread', r.thread) order by r.at, r.act), '[]'::jsonb) from class_reveals r where r."character" = h.id),
             'turns', (select coalesce(jsonb_agg(jsonb_build_object('act', u.act, 'character', u."character", 'at', u.at, 'was', u.was) order by u.at, u.act), '[]'::jsonb) from turns_announced u where u."character" = h.id),
             'placements', coalesce(v_placed -> (h.id::text), '[]'::jsonb),
             'entrance', v_entr -> (h.id::text) -> 'entrance', 'entered', coalesce((v_entr -> (h.id::text) -> 'entered')::boolean, false),
             'returns', coalesce(v_entr -> (h.id::text) -> 'returns', '[]'::jsonb), 'returning', coalesce((v_entr -> (h.id::text) -> 'returning')::boolean, false))) order by h.id), '[]'::jsonb)
      into v_people
      from unnest(v_head_ids, v_heads) h(id, head)
     where h.id = any (v_who);
  end if;
  if cardinality(v_pl_cast) > 0 then
    select coalesce(jsonb_agg(h.head order by h.id), '[]'::jsonb) into v_voter_cast from unnest(v_head_ids, v_heads) h(id, head) where h.id = any (v_pl_cast);
  end if;
  if v_o_on then
    select coalesce(jsonb_agg(h.head order by h.id), '[]'::jsonb) into v_o_cast_json
      from unnest(v_head_ids, v_heads) h(id, head)
     where h.id = any (v_o_cast || case when v_o_kind = any (array['poll'::text, 'ballot'::text]) then v_pl_cast_o else '{}'::uuid[] end);
  end if;
  if cardinality(v_posts) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('post', k.post, 'card', k.card, 'all', k.plays, 'took', k.took) order by k.post, k.card nulls first), '[]'::jsonb)
      into v_counts
      from post_kind_counts(v_posts) k;
  end if;
  -- Every Act the page shows: its own, the nested, the plays, the origin box's and the polls'.
  select coalesce(array_agg(i.id), '{}')
    into v_ids
    from (select a.id from unnest(v_page_acts) a
          union select u from unnest(v_nested_ids) u
          union select u from unnest(v_played_ids) u
          union select v_origin_act where v_o_on and v_o_act_json is not null
          union select s.id from unnest(v_o_shown) s
          union select u from unnest(v_pl_poll) u) i;
  if cardinality(v_ids) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('act', t.act, 'kind', t.kind, 'count', t.count) order by t.act, t.kind), '[]'::jsonb) into v_tallies from reaction_tallies t where t.act = any (v_ids);
    select coalesce(jsonb_agg(jsonb_build_object('act', m.act, 'kind', m.kind, 'character', m."character") order by m.act, m.kind, m."character"), '[]'::jsonb) into v_my_reactions from my_reactions m where m.act = any (v_ids);
    if exists (select 1 from threads t where t.origin_act_id = any (v_ids)) then
      select coalesce(jsonb_agg((to_jsonb(l.*) - 'n'::text) order by l.created_at, l.id), '[]'::jsonb)
        into v_spun
        from (select t.id, t.board, t.title, t.origin_act_id, t.created_at, t.last_at, t.last_seq, t.replies, t.first_act, t.first_character, t.last_act, t.last_character, t.replies_this_week, t.origin_thread, t.origin_place,
                     row_number() over (partition by t.origin_act_id order by t.created_at, t.id) as n
                from thread_list t
               where t.origin_act_id = any (v_ids)) l
       where l.n <= 200;
    end if;
  end if;
  if cardinality(v_played_sets) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('play', f.play, 'card', f.card) order by f.play), '[]'::jsonb) into v_faces from my_face_down f where f.play = any (v_played_sets);
  end if;
  if cardinality(v_posts) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('post', v.post, 'character', v."character", 'play', v.play, 'ends_at', v.ends_at) order by v.post), '[]'::jsonb) into v_veiled from my_veiled_posts v where v.post = any (v_posts);
  end if;
  if cardinality(v_wanted) > 0 or cardinality(v_o_shown) > 0 then
    v_wanted := v_wanted || coalesce((select array_agg(s.id) from unnest(v_o_shown) s where (s.payload ->> 'card'::text) = any (coalesce(effect_cards, '{}'::text[]))), '{}'::uuid[]);
  end if;
  if cardinality(v_wanted) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('play', e.play, 'state', e.state, 'saved_at', e.saved_at) order by e.play), '[]'::jsonb) into v_states from effect_state e where e.play = any (v_wanted);
    select coalesce(jsonb_agg(r.play order by r.play), '[]'::jsonb) into v_releases from effect_releases r where r.play = any (v_wanted);
  end if;
  if cardinality(v_on_posts) > 0 then
    select coalesce(jsonb_agg(o.id order by o.created_at, o.id), '[]'::jsonb)
      into v_spent
      from unnest(v_on_posts) o
      join card_kinds ck on ck.key = (o.payload ->> 'card'::text) and (ck.discipline ->> 'kind'::text) = 'fall'::text
     where o.kind = 'card'::text and fall_spent(o.id);
    select coalesce(jsonb_object_agg((sf.play)::text, jsonb_build_object('covered', sf.covered, 'live', to_jsonb(sf.live))), '{}'::jsonb)
      into v_surfaces
      from surfaces sf
     where sf.play = any (array(select o.id from unnest(v_on_posts) o where o.kind = 'card'::text));
  end if;
  -- The live rewind plays of the page's posts (and the replies drawn under them) and of the ORIGIN post: only where post_rewind_plays answers a play.
  if cardinality(v_posts) > 0 or v_o_on then
    select coalesce(array_agg(r.play), '{}'), coalesce(array_agg(r.played_at), '{}') into v_rw_plays, v_rw_at from post_rewind_plays(array(select distinct u from unnest(v_posts || case when v_o_on then array[v_origin_act] else '{}'::uuid[] end) u)) r;
  end if;
  if cardinality(v_rw_plays) > 0 then
    select coalesce(jsonb_agg(w.view order by w.played_at desc, w.play desc), '[]'::jsonb)
      into v_rewinds
      from (select r.play, r.played_at, rewind_view_of(r.play, false) as view
              from unnest(v_rw_plays, v_rw_at) r(play, played_at)) w
     where w.view is not null;
  end if;
  select r.furthest_seq into v_reading from reading r where r.thread = in_thread limit 1;
  select jsonb_build_object('id', b.id, 'slug', b.slug, 'name', b.name, 'description', b.description, 'is_system', b.is_system, 'move_act', b.move_act) into v_board_json from boards_now b where b.id = v_board;

  -- 8b. The moves the page's bands draw: its own moves, and the move each of its ends and keeps is of (an end or a keep may sit on a page of its own, away from its move). moves_now answers the same for every caller.
  select coalesce(array_agg(distinct x.id), '{}') into v_move_ids
    from (select a.id from unnest(v_page_acts) a where a.kind = 'move'
          union select a.target_act_id from unnest(v_page_acts) a where a.kind in ('move_end', 'move_keep') and a.target_act_id is not null) x;
  if cardinality(v_move_ids) > 0 then v_moves := moves_now(v_move_ids); end if;

  -- 9. The assembly.
  v_result := jsonb_build_object('summary', v_summary, 'page', v_page, 'boardCards', v_board_cards_json, 'acts', v_acts_json, 'people', v_people, 'plays', v_plays_json, 'counts', v_counts, 'above', v_above, 'kept', v_kept,
    'under', v_under, 'cut', v_cut, 'visits', v_visits, 'faces', v_faces, 'veiled', v_veiled, 'states', v_states, 'releases', v_releases, 'spent', v_spent, 'surfaces', v_surfaces, 'tallies', v_tallies, 'mine', v_my_reactions,
    'polls', v_polls, 'voters', v_voters, 'votersMore', v_more, 'voterCast', v_voter_cast, 'myBallots', v_mine, 'spun', v_spun, 'reading', v_reading, 'board', v_board_json,
    'following', following_thread(in_thread), 'presence', presence_box('thread'::text, in_thread), 'unread', my_alerts_unread(), 'rewinds', v_rewinds, 'moves', v_moves, 'seen', v_seen);
  if v_o_on then
    v_result := v_result || jsonb_build_object('origin', jsonb_build_object('act', v_o_act_json, 'plays', v_o_plays_json, 'counts', v_o_counts, 'moment', origin_moment(in_thread), 'at', v_o_at, 'cast', v_o_cast_json, 'seen', v_o_seen)
      || case when v_o_kind = any (array['poll'::text, 'ballot'::text])
              then jsonb_build_object('polls', v_polls_o, 'voters', v_voters_o, 'votersMore', v_more_o, 'myBallots', v_mine_o)
              else '{}'::jsonb end);
  end if;
  return v_result;
end
$function$;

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
  v_cs jsonb := '[]'; v_cp jsonb := '[]'; v_bl jsonb := '[]'; v_pcl jsonb := '[]'; v_mv jsonb := '[]'; v_tr jsonb := '[]'; v_le jsonb := '[]'; v_pn jsonb := '[]'; v_sn jsonb := '[]';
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
             where l.settlement = any (array(select r.id::bigint from jsonb_array_elements_text(v_k -> 'ledger') r(id)))) x;
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.settlement desc, x."character", x.reason, x.card, x.act, x.quadrant), '[]'), coalesce(array_agg(x.act) filter (where x.act is not null), '{}') into v_shares, v_a
      from (select s.settlement, s."character", s.reason, s.act, s.quadrant, s.amount, s.card from my_ledger_shares s
             where s.settlement = any (array(select r.id::bigint from jsonb_array_elements_text(v_k -> 'ledger') r(id)))) x;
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
      from (select p.id, p.pack, p.price, p.repriced, p.contents, p.bought_at, p.source from my_packs p where p.id = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'packs') r(id)))) x;
  end if;
  if v_k ? 'playsOnMine' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.play), '[]'), coalesce(array_agg(x.play) || array_agg(x.post) filter (where x.post is not null), '{}') into v_po, v_a
      from (select p.play, p.post, p.at, p.reach, p.target_name, p.target_character from my_posts_played_on p
             where p.play = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'playsOnMine') r(id)))) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'writes' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.play, x.version), '[]'), coalesce(array_agg(x.play) || array_agg(x.post), '{}') into v_wr, v_a
      from (select w.play, w.post, w.version, w.failed, w.opening, w.over, w.at from my_posts_written_on w
             where w.play = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'writes') r(id)))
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
             where p.play = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'saves') r(id)))) x;
    v_named := v_named || v_saves || v_a;
  end if;
  if v_k ?| array['setEnds', 'back'] then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.ended_at desc, x.play), '[]'), coalesce(array_agg(x.post) filter (where x.post is not null), '{}') || coalesce(array_agg(x.spring) filter (where x.spring is not null), '{}')
      into v_se, v_a
      from (select f.play, f.card, f.post, f.spring, f.ended_at, f.ended_by from my_face_down f
             where f.play = any (array(select r.id::uuid from jsonb_array_elements_text(coalesce(v_k -> 'setEnds', '[]') || coalesce(v_k -> 'back', '[]')) r(id)))) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'caught' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.play), '[]'), coalesce(array_agg(x.play) || array_agg(x.post) filter (where x.post is not null), '{}') into v_ca, v_a
      from (select c.play, c.card, c.post, c.trap, c.spring, c.price, c.at from my_caught c
             where c.play = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'caught') r(id))) and c.at >= v_lo and c.at <= v_hi) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'ended' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.card_end), '[]'), coalesce(array_agg(x.play), '{}') into v_en, v_a
      from (select e.card_end, e.play, e.card, e.at, e.side, e.reach, e.target_name, e.post_author_name, e.caster_name, e."character" from my_cards_ended e
             where e.card_end = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'ended') r(id)))) x;
    v_named := v_named || v_a;
  end if;
  if v_k ? 'infractions' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.infraction), '[]') into v_inf
      from (select i.infraction, i."character", i.at, i.band, i.points, i.rule_number, i.rule, i.mod_name, i.post, i.post_seq, i.thread, i.expires_at, i.relief, i.emptied_at, i.card_relief, i.fall_play
              from my_infractions i where i.infraction = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'infractions') r(id)))) x;
  end if;
  if v_k ? 'bans' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.ban), '[]') into v_bn
      from (select b.ban, b."character", b.at, b.days, b.until, b.infraction, b.rule, b.thread, b.ruling, b.own_until, b.lifted_at, b.lifted_card, b.play, b.card, b.against, b.against_name, b.own_amount, b.against_amount
              from my_bans b where b.ban = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'bans') r(id)))) x;
  end if;
  if v_k ? 'duels' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.ends_at desc, x.settlement, x."character", x.play), '[]') into v_du
      from (select d.settlement, d.starts_at, d.ends_at, d.play, d.card, d."character", d.against, d.against_name, d.amount, d.against_amount, d.ban, d.ban_until, d.against_ban_until from my_duels d
             where d.play = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'duels') r(id)))) x;
  end if;
  if v_k ? 'falls' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.infraction), '[]') into v_fl
      from (select f.infraction, f."character", f.at, f.post, f.post_seq, f.thread, f.rule, f.points, f.mod_name, f.taker_name from my_falls_taken f
             where f.infraction = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'falls') r(id)))) x;
  end if;
  if v_k ? 'groupMoves' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.move), '[]') into v_gm
      from (select g.move, g."character", g.at, g.thread, g.seq, g."group", g.board, g.board_name, g.expires_at, g.landed_until, g.check_at, g.demand, g.office, g.ended_why, g.ended_by, g.ended_at, g.ruling, g.ruled_at, g.ruled_until, g.ruled_office
              from my_group_moves g where g.move = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'groupMoves') r(id)))) x;
  end if;
  if v_k ? 'reports' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.report), '[]') into v_rp
      from (select r.report, r."character", r.at, r.post, r.post_seq, r.thread, r.verdict, r.verdict_at, r.mod_name, r.refund, r.verdict_act, r.visit_opened from my_reports r
             where r.report = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'reports') r(id)))) x;
  end if;
  if v_k ? 'appeals' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.appeal), '[]') into v_ap
      from (select a.appeal, a."character", a.at, a.punishment, a.punishment_kind, a.post_seq, a.thread, a.verdict, a.ruled_at, a.points_delta, a.hearer_name, a.refund, a.ruling_act from my_appeals a
             where a.appeal = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'appeals') r(id)))) x;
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
      select m.act, m.poll, m."character", m.picks, m.created_at from my_ballots m where m.act = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'ballots') r(id)))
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
              from (select m.act, m.poll, m."character", m.created_at from my_poll_closes m where m.act = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'pollCloses') r(id)))) k
              join lateral (select a.payload, a.target_act_id from acts_public a where a.id = k.poll offset 0) p on true
              join lateral (select a.thread, a.seq from acts_public a where a.id = p.target_act_id offset 0) pp on true
              join threads t on t.id = pp.thread) x;
  end if;
  -- a persona's `seen` on a post of the caller's characters (0840), with its post's place and the persona's name
  if v_k ? 'seen' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act), '[]') into v_sn
      from (select s.act, s.post, s."character", s."by", c.name as "byName", s.at, jsonb_build_object('kind', 'post', 'thread', s.thread, 'title', t.title, 'seq', s.seq) as place
              from (select m.act, m.post, m."character", m."by", m.at, m.thread, m.seq from my_seen m where m.act = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'seen') r(id)))) s
              join lateral (select p.name from characters_public p where p.id = s."by" offset 0) c on true
              join threads t on t.id = s.thread) x;
  end if;
  if v_k ? 'moved' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.move), '[]') into v_mv
      from (select v.move, v.at, v.thread, v."character", v.from_board, v.to_board, v.title, v.from_name, v.to_name from my_threads_moved v
             where v.move = any (array(select r.id::uuid from jsonb_array_elements_text(v_k -> 'moved') r(id)))) x;
  end if;
  if v_k ? 'trades' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.event, x.offer), '[]') into v_tr
      from (select t.event, t.offer, t.at, t.gave, t.got, t.want, t.ends_at from my_trade_log_rows(v_hi, jsonb_array_length(v_k -> 'trades')) t) x;
  end if;
  if v_k ? 'scoredAs' then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.ends_at desc, x.settlement, x."character"), '[]') into v_scored
      from (select s.settlement, s."character", s.named_class, s.play, s.card, s.starts_at, s.ends_at from my_scored_as s
             where s.settlement = any (array(select r.id::bigint from jsonb_array_elements_text(v_k -> 'scoredAs') r(id)))) x;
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
  -- (From the tables, whose own policies and column grants give the caller these columns of their own rows: a barrier view reads all it holds before it can give its newest.)
  select l.settlement into v_ledger_newest from ledger l where l.account = auth.uid() order by l.settlement desc limit 1;
  select e.settlement into v_crowd_newest from wallet_events e where e.account = auth.uid() and e.kind = 'crowd' and e.settlement is not null order by e.settlement desc limit 1;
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
    'before', v_next, 'newestSettlement', v_newest_settlement,
    -- beside `sources`, as `shares` is
    'seen', v_sn);
end $function$;

-- ---- 2. The staff's offices ----

-- Every persona's office, as staff_office_now had it (0082): for the views and functions that run as their owner, and granted to no client.
create view public.staff_offices_all as
  select c.staff,
    case when c.staff = b.boss then 'boss' when c.debuted_at is null then 'waiting' else coalesce(l.office, 'member') end as office,
    case when c.staff = b.boss then b.starts_at when c.debuted_at is null then null else coalesce(l.at, c.debuted_at) end as since
  from characters c
  left join lateral (select s.boss, s.starts_at from seasons s where s.ends_at is null) b on true
  left join lateral (select o.office, o.at from staff_offices o where o.staff = c.staff order by o.id desc limit 1) l on true
  where c.staff is not null and c.staff_kind = 'persona';
revoke all on public.staff_offices_all from public, anon, authenticated;

-- What a client reads leaves the waiting out, before anything the caller asks (the barrier; staff_now reads this view, so it holds there too). The view is read by functions too, and those that seat, hire or nominate a waiting
-- persona, or list the roster for an admin, need its row. Each of them runs as its owner, so the condition is on the two roles the view is granted to: `current_user` is the role a client's request runs as, and the owner's inside
-- such a function. The open season's Boss is shown whenever it is the Boss.
create or replace view public.staff_office_now with (security_barrier = true) as
  select o.staff, o.office, o.since from staff_offices_all o
  where o.office <> 'waiting' or current_user not in ('anon', 'authenticated');

-- characters_public (0553), reading the offices of all: it shows the debuted alone by its own condition, and a join to the view above would read every persona for each character asked for by id.
create or replace view public.characters_public as
  select c.id, c.name, date_trunc('month', c.debuted_at at time zone 'UTC')::date as joined, c.staff,
    case when c.staff is null then null when c.staff_kind in ('developer', 'anonymous', 'agency') then c.staff_kind else o.office end as office,
    warn_points(c.id) as warn_points, banned_until(c.id) as banned_until, group_now(c.id) as "group"
  from characters c left join staff_offices_all o on o.staff = c.staff
  where c.debuted_at is not null;
