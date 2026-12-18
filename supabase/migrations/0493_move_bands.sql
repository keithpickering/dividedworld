-- What a move is now, and the count it ended on (docs/plans/2026-12-17-move-band-plan.md, Task 1; design docs/plans/2026-12-17-move-band-design.md, section 7).
--
-- A move's band is drawn from what the move is now: its words and demand, the count it stands at while it is in force, the end it ended on and the keep that kept it. A move that ended did so on a count, and the count is the one thing
-- that was never kept: the open_moves row that holds it goes with the end. So the end records it.
--
-- 1. end_move, whole from 0437 (the latest): the same signature, owner, grants and search_path. The one change: before it inserts the `move_end` it reads the move's open_moves row, and where that row holds a stored count (`progress` not null,
--    with no `error` key, and `checked_at` not null) the end's payload gains `progress` {done, of, met, checkedAt}, the stored count and the instant it was counted, as move_progress answers them. A tick that counts and ends the same move
--    in one pass has stored the count in that transaction and records it. Otherwise the payload has no `progress` key; an end written before this migration has none, and nothing here guesses one.
-- 2. moves_now(acts uuid[]): one object for each distinct id that is a move, thirteen keys (act, seq, thread, character, office, kind, params, demand, landedAt, expiresAt, progress, end, keep). A move's latest end and latest keep are
--    one probe each of acts_target (target_act_id, kind, created_at desc, id desc), whatever the number of Acts in the move's thread. Security definer for open_moves (as move_progress is), the same for every caller, granted to the signed-in
--    roles and not to anon, as the other readers behind thread_page are.
-- 3. thread_page, whole from 0491 (the latest): the same arguments, grants, owner, search_path, plan_cache_mode, jit and stable. The one change: its answer gains `moves`, moves_now of the ids of the page's moves and of the targets of the
--    page's ends and keeps. Every other key is as before.
--
-- 4. system_tick, whole from 0451 (the latest): the same signature, owner, grants and search_path (create or replace keeps them). The one change: in the demand pass, a move found met has its count stored to open_moves before end_move is called, not
--    after. The store after the block finds no row once the move_end trigger has deleted it, so end_move (change 1) read the previous tick's count and a move met in this pass recorded a stale one (done < of, met false, or none).
--    The store after the block stays for a move that did not end.
-- 5. end_move reads its open_moves row `for update` (the row goes with this transaction's end, so a tick's count committing at the same moment is waited for and recorded), and records a count only where the stored `progress` is a
--    JSON object.
--
-- Masks: a move, its end and its keep are public Acts of staff characters, and a count is characters, posts and public tallies; nothing here reads an owner, a class or a reactor, and the answer is the same for every caller. Ways out: no state is
-- added. A busy instance: the cost of a page is a handful of probes for each move it shows, never a read of the thread.

-- end_move (the first change above). Everything else as 0437 wrote it.
create or replace function end_move(move_act uuid, why text, by text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m acts%rowtype;
  existing uuid;
  written uuid;
  lasting boolean;
  first_before uuid;
  shaped uuid;
  stored record;
  recorded jsonb := '{}'::jsonb;
begin
  if why is null or why not in ('met', 'expired', 'reversed', 'superseded', 'spent', 'unmet', 'overturned') then raise exception 'a move ends as met, expired, reversed, superseded, spent, unmet or overturned, not %', coalesce(why, 'nothing') using errcode = '22023'; end if;
  if by is null or char_length(by) not between 1 and 40 then raise exception 'a move''s end says who ended it' using errcode = '22023'; end if;
  -- A lasting move's end rewrites places: the global key first, before the per-move key (the tick holds the global key when it ends a superseded move, so this is the one order), and before anything is read.
  if coalesce((select k.lasting from acts a join move_kinds k on k.key = a.payload ->> 'kind' where a.id = move_act and a.kind = 'move'), false) then perform lock_thread_places(); end if;
  perform pg_advisory_xact_lock(hashtext('kayfabb.end_move'), hashtext(move_act::text));
  select * into m from acts where id = move_act and kind = 'move';
  if not found then raise exception 'there is no such move' using errcode = 'P0002'; end if;
  lasting := coalesce((select k.lasting from move_kinds k where k.key = m.payload ->> 'kind'), false);
  -- A move has one end of each class: superseded, and any other. A lasting move ended as superseded may take one later end, reversed or overturned, so an admin can undo
  -- any lasting move after it lands (a new move_end Act beside the first, never an update). Any other second end is refused, as before.
  select e.id into existing from acts e where e.kind = 'move_end' and e.target_act_id = move_act and ((e.payload ->> 'why' = 'superseded') = (why = 'superseded')) limit 1;
  if existing is null and exists (select 1 from acts e where e.kind = 'move_end' and e.target_act_id = move_act)
     and not (lasting and why in ('reversed', 'overturned')
              and not exists (select 1 from acts e where e.kind = 'move_end' and e.target_act_id = move_act and e.payload ->> 'why' <> 'superseded')) then
    select e.id into existing from acts e where e.kind = 'move_end' and e.target_act_id = move_act limit 1;
  end if;
  if existing is not null then return jsonb_build_object('act', existing, 'ended', false); end if;
  if lasting then
    -- The board a merge or a creation takes out of play (or back): a start on it is refused at once while this end is open (0339), and after it lands on the board it should or is refused with the new home named.
    shaped := case m.payload ->> 'kind' when 'mergeBoard' then safe_uuid(m.payload #>> '{params,board}') when 'createBoard' then (select b.id from boards b where b.created_by_act = move_act) end;
    if shaped is not null then perform lock_board_closing(shaped); end if;
    first_before := first_open_board();
  end if;
  -- A tick that read the old expiry before a ruling moved it is too late: the ruling is a fact of the lock's holder, read here under the lock.
  if why = 'expired' and exists (select 1 from acts a join acts r on r.kind = 'appeal_ruling' and r.target_act_id = a.id
                                 where a.kind = 'appeal' and a.target_act_id = move_act and (r.payload ->> 'until')::timestamptz > now()) then
    return jsonb_build_object('act', null, 'ended', false, 'extended', true);
  end if;
  -- The count the move ends on (design section 7): the stored count, read from its open_moves row here, before the row goes, so that a tick that counted the move and ends it in one pass records the count it just stored. A move with no
  -- stored count, one counted with an error, or one never counted (no checked_at) records none: no progress key at all, never a guess.
  select o.progress, o.checked_at into stored from open_moves o where o.move_act = end_move.move_act for update;
  if jsonb_typeof(stored.progress) = 'object' and not stored.progress ? 'error' and stored.checked_at is not null then
    recorded := jsonb_build_object('progress', jsonb_build_object('done', stored.progress -> 'done', 'of', stored.progress -> 'of', 'met', stored.progress -> 'met', 'checkedAt', stored.checked_at));
  end if;
  perform set_config('kayfabb.move_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  values (null, 'move_end', m.thread, move_act, jsonb_build_object('why', why, 'by', by) || recorded, clock_timestamp()) returning id into written;
  perform set_config('kayfabb.move_end_writer', '', true);
  if lasting then perform lasting_rebuild(move_act, first_before); end if;
  return jsonb_build_object('act', written, 'ended', true);
end $$;

-- moves_now (the second change above). plpgsql returning one statement, with plan_cache_mode = force_generic_plan and jit = off, as every client read is (0320-client-reads-plan-once); the parameter is named `acts`
-- (the plan's name) and so is the table, so the parameter is always written moves_now.acts.
create function moves_now(acts uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
begin
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'act', m.id,
    'seq', m.seq,
    'thread', m.thread,
    'character', m."character",
    'office', case when m.payload ->> 'office' in ('boss', 'mod') then m.payload ->> 'office' end,
    'kind', m.payload -> 'kind',
    'params', m.payload -> 'params',
    'demand', case when jsonb_typeof(m.payload -> 'demand') not in ('null') then m.payload -> 'demand' end,
    'landedAt', m.created_at,
    'expiresAt', move_expires_at(m.id),
    'progress', case when e.id is null and jsonb_typeof(m.payload -> 'demand') not in ('null') then move_progress(m.id) end,
    'end', case when e.id is not null then jsonb_build_object('act', e.id, 'why', e.payload -> 'why', 'by', e.payload -> 'by', 'at', e.created_at,
                                                              'progress', case when jsonb_typeof(e.payload -> 'progress') = 'object' then e.payload -> 'progress' end) end,
    'keep', case when k.id is not null then jsonb_build_object('act', k.id, 'character', k."character", 'at', k.created_at) end
  )), '[]'::jsonb)
    from (select distinct u.id from unnest(moves_now.acts) u(id) where u.id is not null) ids
    join acts m on m.id = ids.id and m.kind = 'move'
    left join lateral (select x.id, x.payload, x.created_at from acts x
                        where x.kind = 'move_end' and x.target_act_id = m.id order by x.created_at desc, x.id desc limit 1) e on true
    left join lateral (select x.id, x."character", x.created_at from acts x
                        where x.kind = 'move_keep' and x.target_act_id = m.id order by x.created_at desc, x.id desc limit 1) k on true);
end $$;
revoke execute on function moves_now(uuid[]) from public, anon;
grant execute on function moves_now(uuid[]) to authenticated, service_role;

-- thread_page (the third change above). Everything else as 0491 wrote it.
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
  -- 8. heads and the rest
  v_who uuid[] := '{}'; v_entr jsonb := '{}'; v_head_ids uuid[] := '{}'; v_heads jsonb[] := '{}'; v_people jsonb := '[]'; v_voter_cast jsonb := '[]'; v_o_cast_json jsonb := '[]';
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
             where m1.created_at < p.ends_at
            union all
            select b.act, l.poll, p.post, l."character", b.picks, b.created_at
              from my_latest_ballots l
              join unnest(v_pl_poll, v_pl_post_of, v_pl_ends) p(poll, post, ends_at) on p.poll = l.poll
              cross join lateral (select m2.act, m2.picks, m2.created_at from my_ballots m2
                                   where m2.poll = l.poll and m2."character" = l."character" and m2.created_at < p.ends_at order by m2.created_at desc, m2.act desc limit 1) b
             where l.created_at >= p.ends_at) m;
  end if;

  -- 7. Visits: only where a visit Act exists, and then only where one targets a post of the page or is answered by one.
  select exists (select 1 from acts a where a.kind = 'visit'::text) into v_has_visit;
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
             jsonb_build_object('character', jsonb_build_object('id', c.id, 'name', c.name, 'joined', c.joined, 'staff', c.staff, 'office', c.office, 'warn_points', c.warn_points, 'banned_until', c.banned_until, 'locked_until', locked_out_until(c.id, in_thread), 'group', c."group"),
                                'profile', (select (jsonb_build_object('character', p."character", 'title', p.title, 'signature', p.signature, 'avatar_square', p.avatar_square, 'avatar_portrait', p.avatar_portrait, 'square_frame', p.square_frame, 'portrait_frame', p.portrait_frame, 'pip_style', p.pip_style, 'pronouns', p.pronouns) || profile_cosmetics(p."character"))
                                              from character_profiles p where p."character" = c.id)) order by c.id), '{}')
      into v_head_ids, v_heads
      from (select distinct k.id from (select unnest(v_who) union select unnest(v_o_cast) union select unnest(v_pl_cast)) k(id)) k
      cross join lateral (select x.* from characters_public x where x.id = k.id offset 0) c;
  end if;
  if cardinality(v_who) > 0 then
    -- Who has entered, and where: one call of character_entrances for every character shown, kept by character (the debut band plan, Task 1).
    select coalesce(jsonb_object_agg(e."character", jsonb_build_object('entrance', e.entrance, 'entered', e.entered)), '{}'::jsonb) into v_entr from character_entrances(v_who) e;
    select coalesce(jsonb_agg((h.head || jsonb_build_object('posts', coalesce((select n.posts from character_post_counts n where n."character" = h.id), 0), 'standing', coalesce((select st.standing from current_standings st where st."character" = h.id), 0),
             'reveals', (select coalesce(jsonb_agg(jsonb_build_object('act', r.act, 'character', r."character", 'class', r.class, 'at', r.at, 'via', r.via, 'thread', r.thread) order by r.at, r.act), '[]'::jsonb) from class_reveals r where r."character" = h.id),
             'turns', (select coalesce(jsonb_agg(jsonb_build_object('act', u.act, 'character', u."character", 'at', u.at, 'was', u.was) order by u.at, u.act), '[]'::jsonb) from turns_announced u where u."character" = h.id),
             'entrance', v_entr -> (h.id::text) -> 'entrance', 'entered', coalesce((v_entr -> (h.id::text) -> 'entered')::boolean, false))) order by h.id), '[]'::jsonb)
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
      from (select r.play, r.played_at, rewind_view(r.play) as view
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
    'following', following_thread(in_thread), 'presence', presence_box('thread'::text, in_thread), 'unread', my_alerts_unread(), 'rewinds', v_rewinds, 'moves', v_moves);
  if v_o_on then
    v_result := v_result || jsonb_build_object('origin', jsonb_build_object('act', v_o_act_json, 'plays', v_o_plays_json, 'counts', v_o_counts, 'moment', origin_moment(in_thread), 'at', v_o_at, 'cast', v_o_cast_json)
      || case when v_o_kind = any (array['poll'::text, 'ballot'::text])
              then jsonb_build_object('polls', v_polls_o, 'voters', v_voters_o, 'votersMore', v_more_o, 'myBallots', v_mine_o)
              else '{}'::jsonb end);
  end if;
  return v_result;
end
$function$;

-- system_tick (the fourth change above). Whole from 0451 (the latest); everything else as it wrote it. In the demand pass, the count a move is found met on is stored to its open_moves row before end_move runs.
create or replace function system_tick() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  enabled boolean := coalesce((select s.value = 'true'::jsonb from settings s where s.key = 'systemEnabled'), false);
  check_every interval := make_interval(mins => coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'demandCheckMinutes'), 5));
  cap integer := coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'demandChecksPerTick'), 40);
  budget_ends timestamptz := clock_timestamp() + make_interval(secs => coalesce(nullif(current_setting('kayfabb.tick_budget_seconds', true), '')::numeric, 20));
  due record;
  inforce record;
  written uuid;
  why text;
  clash text;
  ended_by text;
  counted jsonb;
  expires timestamptz;
  did_end boolean;
  landed integer := 0;
  met integer := 0;
  expired integer := 0;
  failed integer := 0;
  unmet integer := 0;
  arcs integer := 0;
  awards_failed integer := 0;
  checked integer := 0;
  out_of_time boolean := false;
  superseded integer := 0;
  filed integer := 0;
  tries integer;
  late record;
  check_at timestamptz;
  filing_grace interval := make_interval(mins => coalesce((select (s.value #>> '{filingGraceMinutes}')::integer from settings s where s.key = 'modBots'), 10));
  boss text := current_boss();
  -- The instant the open season's Boss was seated: the latest Boss-changing handover of the open season (a departure's included), else the season's start.
  handed timestamptz := coalesce((select h.at from season_boss_changes h join seasons x on x.id = h.season and x.ends_at is null order by h.landed_at desc, h.handover desc limit 1),
                                  (select x.starts_at from seasons x where x.ends_at is null));
  grace interval := make_interval(days => coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'inheritanceGraceDays'), 3));
  first_before uuid;
  was record;
  dep record;
  lp jsonb;
  rk text;
  resolved uuid;
  lapsed_n integer := 0;
  rq record;
  asked record;
  owed_late record;
  owed_error text;
  owed_paid integer := 0;
  rq_public boolean;
  mt uuid;
  ann_mt uuid;
  ann_why text;
  act_p jsonb;
  quiz_grace interval := make_interval(mins => coalesce((select (s.value ->> 'quizWriteMinutes')::integer from settings s where s.key = 'modBots'), 15));
  quiz_late record;
  quiz_bank jsonb;
  quiz_banked integer := 0;
  conc_grace interval := make_interval(mins => coalesce((select (s.value ->> 'concessionWriteMinutes')::integer from settings s where s.key = 'modBots'), 15));
  conc_late record;
  conc_lapsed integer := 0;
  ban_late record;
  ban_lapsed integer := 0;
  -- Owed concessions and ban entries are read from the open sets (concessions_owed_open, bans_owed_open), which hold only what is unpaid and have no age bound: no debt is too old to be paid, and a paid one leaves the set.
  posted_now jsonb;
begin
  if not pg_try_advisory_xact_lock(hashtext('kayfabb.system_tick')) then return jsonb_build_object('skipped', true); end if;

  -- The one lock order (0339): the global place key before anything is written. A lasting move due to land, or one in force that this tick may end (an expiry, a demand met, a superseded one), writes places, so
  -- the key is taken first. A landing move also opens a thread of its own on the system board and writes its Act into it, a thread no one else holds until the tick commits; an admin's reversal takes the key
  -- and only then writes its end into the move's thread. A non-lasting landing therefore has no row a reversal waits for, and the key is needed only where a lasting move is due or in force, which is the test
  -- below. The one key is held to the end of the tick; the tick's own rows are the only thing it waits for before it is taken.
  if exists (select 1 from queued_moves q join move_kinds k on k.key = q.kind
             where k.lasting and q.landed_act is null and q.held_at is null and q.refused_at is null and q.go_live_at <= now())
     or exists (select 1 from open_moves o join acts a on a.id = o.move_act join move_kinds k on k.key = a.payload ->> 'kind' where k.lasting) then
    perform lock_thread_places();
  end if;

  -- 1. Landing: only while The System is on. A landed move is written in a thread of its own on the staff's board (below), so it needs no thread made beforehand.
  if enabled then
    for due in
      select q.id, q.staff, q.kind, q.params, q.demand, q.expires_at, q.admin_description, q.bundle, q.depends_on, q.line from queued_moves q where q.landed_act is null and q.held_at is null and q.refused_at is null and q.go_live_at <= now() order by q.go_live_at, q.id for update skip locked
    loop
      -- A machine move is checked against the machine as it is now, so it waits for the machine's one lock (0141's admin functions take it to take a pack off sale or
      -- reorder), taken here and not inside the block below so that a timeout is not swallowed as a failed move. Without it a Pull landing as an admin took the last pack
      -- holding its card off sale could each miss the other and leave a Pull with no pack on sale. The tick holds only queued_moves rows (and Acts it inserts) when it
      -- waits here, and those functions never lock those rows, so there is no cycle. Taken only when a machine move is about to be checked, and held to the end of
      -- the tick, so the checks below read what the admin committed.
      if due.kind in ('pullSlot', 'repriceSlot', 'flashSale') then perform pg_advisory_xact_lock(hashtext('kayfabb.machine')); end if;
      begin
        -- A part of a bundle (0329) lands after the parts it builds on, and not before: one of them still waiting, and this one waits; one refused, and it is refused with it (nothing
        -- will ever make the board it names); one held (an admin's hold follows its dependents at once, so this only meets a row queued after the hold), and it is held with it. Then each
        -- role in its params is the board the part it names made, in the Act, so the Act says which board it moved to and the log can name it.
        lp := due.params;
        if due.depends_on is not null then
          select d.id, d.held_at, d.held_by, d.refused_at, d.role into dep from queued_moves d
          where d.id = any (due.depends_on) and d.landed_act is null order by (d.refused_at is not null) desc, (d.held_at is not null) desc, d.id limit 1;
          if found then
            if dep.refused_at is not null then
              update queued_moves set failed_at = now(), failure = left('that move cannot land: the move it builds on was refused', 500), refused_at = now() where id = due.id;
            elsif dep.held_at is not null then
              update queued_moves set held_at = dep.held_at, held_by = dep.held_by where id = due.id;
            end if;
            continue;
          end if;
        end if;
        for rk in select e.key from jsonb_each(lp) e where jsonb_typeof(e.value) = 'object' and e.value ? 'role' loop
          resolved := case when (lp -> rk) ? 'beat'
            then beat_role_board(meeting_season((select q.meeting from queued_moves q where q.id = due.id)), due.staff, lp #>> array[rk, 'beat'], lp #>> array[rk, 'role'], lp #>> array[rk, 'of'])
            else role_board(due.bundle, lp #>> array[rk, 'role']) end;
          if resolved is null then exit; end if;
          lp := jsonb_set(lp, array[rk], to_jsonb(resolved::text));
        end loop;
        if resolved is null and exists (select 1 from jsonb_each(lp) e where jsonb_typeof(e.value) = 'object' and e.value ? 'role') then
          update queued_moves set failed_at = now(), failure = left('that move cannot land: a part it names made no board', 500), refused_at = now() where id = due.id;
          continue;
        end if;
        -- Two rules that conflict may have waited together; the one that lands second meets the first. It is refused for good, with the reason.
        if due.kind = 'setRule' then
          clash := rule_conflict(nullif(lp ->> 'board', '')::uuid, lp ->> 'predicate', nullif(lp -> 'param', 'null'::jsonb));
          if clash is not null then
            update queued_moves set failed_at = now(), failure = left('that rule would leave no post that follows the rules: ' || clash, 500), refused_at = now() where id = due.id;
            continue;
          end if;
        end if;
        -- The machine's moves are checked against the machine as it is now (0140): a slot an admin has since changed, a card no pack on sale can give, a pull too many.
        -- Refused for good with the reason, as a rule is, and never applied: it is no Act, so nothing was put on the machine and nothing needs reversing.
        if due.kind in ('pullSlot', 'repriceSlot', 'flashSale') then
          clash := machine_move_problem(due.kind, lp, due.demand, (select q.go_live_at from queued_moves q where q.id = due.id), due.expires_at, true);
          if clash is not null then
            update queued_moves set failed_at = now(), failure = left('that machine move cannot land: ' || clash, 500), refused_at = now() where id = due.id;
            continue;
          end if;
        end if;
        -- The three moves that build the board are checked against the boards and threads as they are now (0320), as a machine move is against the machine: state changes between
        -- the queue and the landing (a board closed, a thread gone, a merge that would now make a cycle). Refused for good, with the reason; it is no Act, so nothing needs reversing.
        if due.kind in ('createBoard', 'moveThread', 'mergeBoard') then
          -- The writers of a place wait for each other (0339): the global key (already held, taken before the loop; a second take costs nothing), and for a merge the key of the board it closes, which a
          -- thread insert on that board tries shared, so a thread started there is committed before the merge reads its threads, or is refused at once. Both are held to the end of the tick.
          perform lock_thread_places();
          if due.kind = 'mergeBoard' then perform lock_board_closing(safe_uuid(lp ->> 'board')); end if;
          clash := lasting_move_problem(due.kind, lp);
          if clash is not null then
            update queued_moves set failed_at = now(), failure = left('that move cannot land: ' || clash, 500), refused_at = now() where id = due.id;
            continue;
          end if;
          first_before := first_open_board();
        end if;
        -- The Boss's trophy (0208) is checked against the instance as it is now: a character that has since become staff or retired, a trophy it was given meanwhile, a belt it
        -- already holds. Refused for good with the reason, as the machine's moves are, and never applied: it is no Act, so no award was written and nothing needs reversing.
        if due.kind = 'awardTrophy' then
          clash := trophy_move_problem(due.params, due.demand);
          if clash is not null then
            update queued_moves set failed_at = now(), failure = left('that trophy cannot be given: ' || clash, 500), refused_at = now() where id = due.id;
            continue;
          end if;
        end if;
        -- The move's thread (the staff-board threads design, section 6): a part of a bundle goes in the thread of the bundle's earliest landed part, whenever that landed; anything else, and a bundle's first part,
        -- opens a staff thread of its own, titled for its kind. It is opened here, inside this move's block, so a part that fails to land takes its thread with it and the next one that lands opens it again.
        mt := null;
        ann_mt := null;
        ann_why := null;
        if due.bundle is not null then
          -- A bundle an announced beat played lands in that beat's announcement thread (arc_announcements, read through the play it announces); one with no announcement (a beat with no `announce` block, or a bundle played
          -- before announcements) goes where 0437 sent it: the thread of the bundle's earliest landed part.
          select n.thread into ann_mt from arc_announcements n join arc_beat_events e on e.id = n.play where e.bundle = due.bundle limit 1;
          mt := ann_mt;
          if mt is null then
            select a.thread into mt from queued_moves p join acts a on a.id = p.landed_act where p.bundle = due.bundle and p.landed_act is not null order by a.created_at, a.seq, a.id limit 1;
          end if;
        end if;
        if mt is null then mt := open_staff_thread(due.staff, move_thread_title(due.kind, lp, due.staff)); end if;
        act_p := jsonb_build_object('kind', due.kind, 'params', lp, 'body', case when nullif(btrim(due.line, E' \t\n\r\f\v'), '') is not null then system_line_fill(btrim(due.line, E' \t\n\r\f\v'), due.kind, lp, due.staff)
            else system_line(case when due.kind = 'setRule' then 'ruleSet' else 'moveLanded' end, due.kind, lp, due.staff) end)
          || case when due.demand is not null then jsonb_build_object('demand', due.demand) else '{}'::jsonb end
          || case when due.expires_at is not null then jsonb_build_object('expires_at', due.expires_at) else '{}'::jsonb end;
        if ann_mt is not null then
          -- A part the announcement thread will not take (a refusal of write_staff_act) does not wait on it for good: it falls back to where 0437 sent a bundle (the thread of the bundle's earliest landed part outside the
          -- announcement's, else a thread of its own), and the row says so. A thread moved to another board takes it as before: a move's Act is written in the thread wherever it stands.
          begin
            written := (write_staff_act(due.staff, 'move', ann_mt, null, act_p) ->> 'id')::uuid;
          exception when others then
            ann_why := left(sqlerrm, 300);
            raise warning 'system_tick: queued move % could not land in its announcement thread %: % (%)', due.id, ann_mt, sqlerrm, sqlstate;
            select a.thread into mt from queued_moves p join acts a on a.id = p.landed_act where p.bundle = due.bundle and p.landed_act is not null and a.thread <> ann_mt order by a.created_at, a.seq, a.id limit 1;
            if mt is null then mt := open_staff_thread(due.staff, move_thread_title(due.kind, lp, due.staff)); end if;
            written := (write_staff_act(due.staff, 'move', mt, null, act_p) ->> 'id')::uuid;
          end;
        else
          written := (write_staff_act(due.staff, 'move', mt, null, act_p) ->> 'id')::uuid;
        end if;
        update queued_moves set landed_act = written where id = due.id;
        if ann_why is not null then
          update queued_moves set failed_at = now(), failure = left('landed in a thread of its own: the announcement thread would not take it (' || ann_why || ')', 500) where id = due.id;
        end if;
        -- A ruling on a player's own character (design section 2): the member a Boss put in a group is told, as is the starter of a thread the Boss moved. A mergeBoard and a group left alert no one.
        if due.kind = 'conferGroup' then
          perform write_alert(safe_uuid(lp ->> 'character'), 'ruling', 'grouped', written, null);
        elsif due.kind = 'moveThread' then
          perform write_alert((select a.character from acts a where a.thread = safe_uuid(lp ->> 'thread') and a.seq = 1), 'ruling', 'threadMoved', written, null);
        end if;
        -- What it was built on, recorded now that it has landed: an admin's reversal of one of them follows it (reverse_move).
        if due.depends_on is not null then
          insert into move_dependencies (act, on_act) select written, d.landed_act from queued_moves d where d.id = any (due.depends_on) and d.landed_act is not null and d.landed_act <> written on conflict do nothing;
        end if;
        -- The award is the move's whole effect and outlasts it: written in this transaction, naming the move's Act, and the move ends at once (`spent`, as a nomination does). If
        -- either fails, the Act goes with them (this block's rollback) and the move is left due, with the failure recorded below.
        if due.kind = 'awardTrophy' then
          insert into trophy_awards (trophy, character, by, act) values (due.params ->> 'trophy', (due.params ->> 'character')::uuid, 'boss', written);
          perform end_move(written, 'spent', 'award');
        end if;
        if due.kind = 'renameBoard' and due.admin_description is not null then
          perform write_describe((lp ->> 'board')::uuid, due.admin_description, written);
        end if;
        -- A made board is a row (its slug from its name), pointing at the Act that made it; a moved thread ends the move of the same thread that was in force, as superseded; then the
        -- threads the move touched are rebuilt (lasting_rebuild), so the stored board follows the Acts.
        if due.kind = 'createBoard' then
          insert into boards (slug, name, description, created_by_act) values (board_slug_for(lp ->> 'name'), lp ->> 'name', coalesce(lp ->> 'description', ''), written);
        elsif due.kind = 'moveThread' then
          for was in
            select o.move_act from open_moves o join acts a on a.id = o.move_act
            where a.payload ->> 'kind' = 'moveThread' and lower(a.payload #>> '{params,thread}') = lower(lp ->> 'thread') and a.id <> written
            order by o.landed_at, o.move_act
          loop
            if (end_move(was.move_act, 'superseded', 'landing') ->> 'ended')::boolean then perform say_move_end(was.move_act, 'superseded'); end if;
          end loop;
        end if;
        if due.kind in ('createBoard', 'moveThread', 'mergeBoard') then perform lasting_rebuild(written, first_before); end if;
        landed := landed + 1;
      exception when others then
        failed := failed + 1;
        raise warning 'system_tick: queued move % did not land: % (%)', due.id, sqlerrm, sqlstate;
        -- Recorded on the row (the latest failure), so the admin queue can show it and an admin can hold the row. The row stays due.
        update queued_moves set failed_at = now(), failure = left(sqlerrm || ' (' || sqlstate || ')', 500) where id = due.id;
      end;
    end loop;
  end if;

  -- 1b. Arcs (0332): after landing, so a bundle that landed in this tick has unlocked what waited on it in the same one. Only while The System is on (a beat unlocks for a meeting). The pass reads the
  -- season's Boss alone and costs the same however many Acts there are; a failure of it is counted and warned about and never stops the rest of the tick.
  if enabled then
    begin
      lp := arc_pass();
      arcs := (lp ->> 'unlocked')::integer + (lp ->> 'lapsed')::integer;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: the arc pass failed: % (%)', sqlerrm, sqlstate;
    end;
  end if;

  -- 2. Expiry: whatever the switch says, for every move in force, every tick. It is a comparison.
  for inforce in
    select o.move_act, a.character, a.thread, a.payload from open_moves o join acts a on a.id = o.move_act order by o.landed_at, o.move_act
  loop
    expires := move_expires_at(inforce.move_act);
    if expires is not null and expires <= now() then
      begin
        did_end := (end_move(inforce.move_act, 'expired', 'expiry') ->> 'ended')::boolean;
        if did_end then expired := expired + 1; perform say_move_end(inforce.move_act, 'expired'); end if;
      exception when others then
        failed := failed + 1;
        raise warning 'system_tick: move % did not end: % (%)', inforce.move_act, sqlerrm, sqlstate;
      end;
    end if;
  end loop;

  -- 2b. The handover's leftovers, whatever the switch says. A nomination in force whose Boss is not the season's is spent (a nomination that
  -- landed after the handover it was for); a move that shapes a board and is not the season's Boss's, still unaddressed `inheritanceGraceDays`
  -- after the handover that seated the Boss, the latest of the season's (a departure's included), or after it landed, if later, ends `superseded`: the new Boss's review never came, or never reached it. A move the
  -- Boss kept is its own (move_owner), so it never ends here. The read is of the moves in force, a handful of rows.
  if boss is not null then
    for inforce in
      select o.move_act, a.payload ->> 'kind' as kind, o.landed_at
      from open_moves o join acts a on a.id = o.move_act join move_kinds k on k.key = a.payload ->> 'kind' and (k.shapes_board or k.key = 'nameSuccessor') and not k.lasting
      where move_owner(o.move_act) is distinct from boss
      order by o.landed_at, o.move_act
    loop
      begin
        if inforce.kind = 'nameSuccessor' then
          perform end_move(inforce.move_act, 'spent', 'handover');
        elsif greatest(inforce.landed_at, handed) + grace <= now() then
          did_end := (end_move(inforce.move_act, 'superseded', 'inheritance') ->> 'ended')::boolean;
          if did_end then superseded := superseded + 1; perform say_move_end(inforce.move_act, 'superseded'); end if;
        end if;
      exception when others then
        failed := failed + 1;
        raise warning 'system_tick: inherited move % did not end: % (%)', inforce.move_act, sqlerrm, sqlstate;
      end;
    end loop;
  end if;

  -- 3. Demands: the moves least recently checked, at most `cap`, none checked within `check_every`, and none once the budget is spent.
  -- A move with no demand is never read. `checked_at` is set before the read, so a move whose progress errors takes its turn like the
  -- rest instead of holding the front of the line; the count it read is stored beside it (`open_moves.progress`, 0053).
  for inforce in
    select o.move_act, a.thread, a.payload from open_moves o join acts a on a.id = o.move_act where jsonb_typeof(a.payload -> 'demand') = 'object' and not (a.payload ->> 'kind' = 'conferGroup' and a.payload #> '{params,checkAt}' is not null) and (o.checked_at is null or o.checked_at <= now() - check_every) order by o.checked_at nulls first, o.move_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    update open_moves set checked_at = now() where move_act = inforce.move_act;
    checked := checked + 1;
    did_end := false;
    counted := null;
    begin
      counted := demand_progress_or_error(inforce.move_act);
      if coalesce((counted ->> 'met')::boolean, false) then
        -- The count is stored before the end, so the end (which reads it from the row, and the move_end trigger then removes the row) records this pass's count and not the last tick's (0493).
        if not (counted ? 'error') then update open_moves set progress = counted where move_act = inforce.move_act; end if;
        did_end := (end_move(inforce.move_act, 'met', 'demand') ->> 'ended')::boolean;
        if did_end then
          met := met + 1;
          -- The met demand's trophy to each character that made it (0206), in a block of its own: the move is ended whatever happens here. A failure is a warning, a row
          -- (trophy_award_failures) and a count in the tick's answer, and an admin can give the trophy by hand.
          begin
            perform award_demand_trophies(inforce.move_act);
          exception when others then
            awards_failed := awards_failed + 1;
            raise warning 'system_tick: the trophies for move % were not given: % (%)', inforce.move_act, sqlerrm, sqlstate;
            begin
              insert into trophy_award_failures (move_act, error) values (inforce.move_act, left(sqlerrm || ' (' || sqlstate || ')', 500))
              on conflict (move_act) do update set error = excluded.error, at = now();
            exception when others then null;
            end;
          end;
        end if;
      end if;
    exception when others then
      failed := failed + 1;
      did_end := false;
      raise warning 'system_tick: move % did not end: % (%)', inforce.move_act, sqlerrm, sqlstate;
    end;
    -- What it read is kept on the move's row (a move just ended has no row left, and the update finds none), outside the block above so
    -- that a failure in ending the move does not take the count with it. The board and the admin queue read this, not the evaluator.
    if counted is not null then update open_moves set progress = counted where move_act = inforce.move_act; end if;
    -- The Boss says it. The move is ended whether or not the line is posted.
    if did_end then perform say_move_end(inforce.move_act, 'met'); end if;
  end loop;

  -- 3b. Favors: a favor is a group conferred with a check (`params.checkAt`) and the demand it reads. It is not ended `met` by the pass above: a favor met is kept to its
  -- expiry. At its check, one whose demand is not met is stripped, `unmet`, and the Boss says so. A demand that cannot be evaluated (progress carries an `error`) is no evidence:
  -- the favor is left and read again at the next turn. The moves in force that carry a check are a handful; one past its check is read at most once in `demandCheckMinutes`, the
  -- least recently checked first, and none once the budget is spent. One already recorded met (open_moves.progress) is not read again: a demand only ever grows, and the favor
  -- is kept to its expiry.
  for inforce in
    select o.move_act, a.payload from open_moves o join acts a on a.id = o.move_act
    where a.payload ->> 'kind' = 'conferGroup' and a.payload #> '{params,checkAt}' is not null and (o.checked_at is null or o.checked_at <= now() - check_every)
      and coalesce((o.progress ->> 'met')::boolean, false) is not true
      -- Only a favor whose check has come (the case keeps a malformed time from being cast: the guard refuses one, and a move written any other way must not stop the tick).
      and case when a.payload #>> '{params,checkAt}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (a.payload #>> '{params,checkAt}')::timestamptz end <= now()
    order by o.checked_at nulls first, o.move_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      check_at := (inforce.payload #>> '{params,checkAt}')::timestamptz;
      if check_at <= now() then
        update open_moves set checked_at = now() where move_act = inforce.move_act;
        checked := checked + 1;
        counted := demand_progress_or_error(inforce.move_act);
        if not (counted ? 'error') then update open_moves set progress = counted where move_act = inforce.move_act; end if;
        if counted ? 'error' then
          failed := failed + 1;
          raise warning 'system_tick: favor % could not be read at its check: % ', inforce.move_act, counted ->> 'error';
        elsif not coalesce((counted ->> 'met')::boolean, false) then
          did_end := (end_move(inforce.move_act, 'unmet', 'check') ->> 'ended')::boolean;
          if did_end then unmet := unmet + 1; perform say_move_end(inforce.move_act, 'unmet'); end if;
        end if;
      end if;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: favor % was not checked: % (%)', inforce.move_act, sqlerrm, sqlstate;
    end;
  end loop;

  -- 4. Visits: each open visit `filingGraceMinutes` past its end is filed with the stock line, so nothing waits on a model. Whatever the switch says: a
  -- visit that has started is filed even if The System is turned off, and even if its Mod has left the staff. By visits_open_due, oldest first, and none once
  -- the budget is spent, at most `demandChecksPerTick` (the tick's one count for work per run; visits have no setting of their own); one that has failed goes behind the
  -- rest, by its last failure; file_visit locks the visit, so the filing cron racing this files it once. One that fails is left for the next tick.
  for late in
    select o.visit_act from visits_open o where o.ends_at <= now() - filing_grace order by o.failed_at nulls first, o.ends_at, o.visit_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      if (file_visit(late.visit_act, null) ->> 'filed')::boolean then filed := filed + 1; end if;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: visit % did not file: % (%)', late.visit_act, sqlerrm, sqlstate;
      -- Recorded, and sent behind the others (the order above), so a visit that keeps failing never starves the rest.
      update visits_open set failed_at = now(), attempts = attempts + 1 where visit_act = late.visit_act returning attempts into tries;
      insert into visit_file_failures (visit_act, attempts, error) values (late.visit_act, coalesce(tries, 1), left(sqlerrm || ' (' || sqlstate || ')', 500))
      on conflict (visit_act) do update set attempts = excluded.attempts, error = excluded.error, at = now();
      -- The ceiling: a visit that cannot be filed after `visit_file_attempts_most` tries is dropped (ended `dropped`, no infraction), so it is never stuck for good.
      if coalesce(tries, 1) >= 10 then
        begin
          perform end_visit(late.visit_act, 'dropped', null, 'This visit could not be filed and was dropped.');
        exception when others then
          raise warning 'system_tick: visit % could not be dropped: % (%)', late.visit_act, sqlerrm, sqlstate;
        end;
      end if;
    end;
  end loop;

  -- 5. Staff requests (0424): a request a persona conferred and no meeting has ruled lapses `staffRequests.daysMost` days after it was conferred (staff_requests_now.lapses_at), and one whose request post is
  -- hidden, or gone, lapses at the next tick. Whatever the switch says, as a visit is filed: a state's way out is time, so a request does not wait on The System being on. The oldest first, at most `demandChecksPerTick`
  -- (the tick's one count for work per run), and none once the budget is spent. Where the post is still public and The System is on, the Boss replies in the thread to the request post with the stock line
  -- `requestLapsed` ({boss}, {asker}: the asker as the post's public author shows, so a veiled one is the anonymous name); an instance with no such line says nothing, and a post that cannot be written is
  -- a warning, never a request left waiting (boss_request_reply writes it, as requests_ruled's replies are). The reply is written before its ruling row (which names it), so the request's key is held first: try-locked, never waited on, so a meeting ruling the same
  -- request (requests_ruled holds the same key) and this pass cannot wait on each other; one it holds is left to the next tick. It reads the queue (staff_requests_open), the requests that wait and no other, so a row is read per
  -- waiting request, which the days they wait bound, and never one per request ruled in the past. As visits are (4 above), a request that failed to lapse, or was held by a meeting, goes behind the rest by its last
  -- failure (failed_at, then the oldest first), so one request that keeps raising or keeps being held never holds a slot of the pass from the others; it is still read when the others have been, and a meeting can rule it.
  for rq in select d.id, d.request_act, d.thread from staff_requests_due(cap) d
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      if not pg_try_advisory_xact_lock(hashtextextended('kayfabb.request.' || rq.id, 0)) then
        -- A meeting holds it (the row may be one its transaction has already ruled): behind the others, and never waited for (skip locked), so the tick does not wait on that transaction either.
        update staff_requests_open set failed_at = now() where request = (select x.request from staff_requests_open x where x.request = rq.id for update skip locked);
        continue;
      end if;
      if exists (select 1 from staff_request_rulings g where g.request = rq.id) then continue; end if;
      rq_public := staff_request_post_public(rq.request_act);
      if rq_public and enabled and boss is not null then
        begin
          select s.asker_name, s.body into asked from staff_request_shown(rq.id) s;
          perform owe_line(boss, 'requestLapsed', rq.thread, rq.request_act, rq.request_act, rq.id,
            jsonb_build_object('asker', coalesce(asked.asker_name, ''), 'body', left(coalesce(asked.body, ''), 600)));
        exception when others then
          raise warning 'system_tick: the lapse of request % was not owed: % (%)', rq.id, sqlerrm, sqlstate;
        end;
      end if;
      insert into staff_request_rulings (request, ruling) values (rq.id, 'lapsed');
      lapsed_n := lapsed_n + 1;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: request % did not lapse: % (%)', rq.id, sqlerrm, sqlstate;
      -- Recorded and sent behind the others (the order above). The block's own writes are undone, so this is the one write left; a row a meeting is ruling is not waited for.
      update staff_requests_open set failed_at = now(), attempts = attempts + 1 where request = (select x.request from staff_requests_open x where x.request = rq.id for update skip locked);
    end;
  end loop;

  -- 6. Owed lines (the persona lines plan, Task 4): a line a move's end, a request's lapse or a handover's arrival owes its speaker (lines_owed_open), not paid by the staff run within `owedLines.graceMinutes`, is posted from the
  -- speaker's stock (pay_owed_line with no body); with The System off it is paid `unsaid` ('The System is off') and nothing is posted, as the lapse above says nothing then. Whatever the switch says otherwise: the line's act has happened. The
  -- oldest first (a row that failed goes behind the rest, by its last failure, so one line that keeps raising never holds the pass), at most `demandChecksPerTick` (the tick's one count for work per run), and none once the budget is spent.
  -- The queue is the lines not yet paid, which the grace bounds, and never one per line paid in the past. A row the staff run holds is skipped (skip locked) and paid by whoever has it. A line that raises (only a transient failure gets here:
  -- pay_owed_line pays every other failure `unsaid` itself) is counted and sent behind the others (the attempts, a record and no cap), and is tried again on a later tick, so a run of transient failures never turns a line into an unsaid one.
  for owed_late in
    select o.owed from lines_owed_open o where o.at <= now() - make_interval(mins => owed_grace_minutes()) order by o.failed_at nulls first, o.at, o.owed limit cap for update of o skip locked
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      if enabled then
        perform pay_owed_line(owed_late.owed, null);
      else
        perform pay_owed_unsaid(owed_late.owed, 'The System is off');
      end if;
      owed_paid := owed_paid + 1;
    exception when others then
      failed := failed + 1;
      owed_error := left(sqlerrm || ' (' || sqlstate || ')', 400);
      raise warning 'system_tick: owed line % was not paid: %', owed_late.owed, owed_error;
      update lines_owed_open set failed_at = now(), attempts = attempts + 1 where owed = owed_late.owed;
    end;
  end loop;

  -- 7. Pending quizzes (the written quiz plan, Task 1): a quiz visit with no question row whose start is `modBots.quizWriteMinutes` or more in the past is given its bank question (snapshotted into the row, so a reseed of
  -- the bank cannot change it), whatever the switch says: the staff run writes the model's question sooner where it can, and no visit waits longer than this. The oldest first, found by the partial index on visits_open
  -- (the pending ones alone), at most `demandChecksPerTick`, and none once the budget is spent. A visit whose persona has no bank question for it (a reseed removed it) is not scanned at all, so it can never hold the head of the scan and starve the rest (pending_quizzes leaves it out for the same reason); it ends with its visit, or is banked once a reseed gives the bank that question back. Best effort per visit: one that fails is warned and left for the next tick; a row
  -- the staff run wrote first is left as it stands (write_visit_quiz answers it and writes nothing).
  for quiz_late in
    select o.visit_act from visits_open o where o.quiz_at is not null and o.quiz_at <= now() - quiz_grace
      and exists (select 1 from acts v join characters c on c.id = v.character join staff_quiz_questions q on q.staff = c.staff and q.idx = (v.payload #>> '{challenge,question_index}')::integer where v.id = o.visit_act)
    order by o.quiz_at, o.visit_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      quiz_bank := bank_quiz_for(quiz_late.visit_act);
      if quiz_bank is null then
        raise warning 'system_tick: quiz visit % has no bank question to fall back on', quiz_late.visit_act;
        continue;
      end if;
      if (write_visit_quiz(quiz_late.visit_act, 'bank', quiz_bank ->> 'question', quiz_bank -> 'choices', quiz_bank ->> 'answer') ->> 'written')::boolean then
        quiz_banked := quiz_banked + 1;
      end if;
    exception when others then
      raise warning 'system_tick: the question for visit % was not banked: % (%)', quiz_late.visit_act, sqlerrm, sqlstate;
    end;
  end loop;

  -- 8. Owed concessions (the outcome posts plan, Task 1): a talk-down whose concession no staff run wrote within `modBots.concessionWriteMinutes` has the persona's stock line posted (the line its visit's id draws, `{who}` filled), whatever the
  -- switch says: the staff run writes the Mod's own words sooner where it can, and no talk-down waits longer than this. A persona with no stock line records `no line` and posts nothing. The oldest first, found by the index on the
  -- owed row's time, at most `demandChecksPerTick`, and none once the budget is spent. Best effort per visit: one that fails is warned and left for the next tick; one the staff run posted first is left as it stands (post_outcome finds it).
  for conc_late in
    select c.visit_act from concessions_owed_open c
    where c.at <= now() - conc_grace
    order by c.at, c.visit_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      posted_now := post_stock_concession(conc_late.visit_act);
      if not coalesce((posted_now ->> 'existing')::boolean, false) then conc_lapsed := conc_lapsed + 1; end if;
    exception when others then
      raise warning 'system_tick: the concession for visit % was not settled: % (%)', conc_late.visit_act, sqlerrm, sqlstate;
    end;
  end loop;

  -- 9. Owed ban entries (the outcome posts plan, Task 1): a ban whose entry no staff run wrote and no ruling posted within `owedLines.graceMinutes` has its entry posted from stock (the code line and a `banEntry` line), whatever the
  -- switch says: the ban has happened. The oldest first, at most `demandChecksPerTick` (the tick's one count for work per run, the owed lines' grace bound), and none once the budget is spent.
  for ban_late in
    select b.ban_act from bans_owed_open b
    where b.at <= now() - make_interval(mins => owed_grace_minutes())
    order by b.at, b.ban_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      posted_now := post_ban_entry(ban_late.ban_act, null, 'stock');
      if not coalesce((posted_now ->> 'existing')::boolean, false) then ban_lapsed := ban_lapsed + 1; end if;
    exception when others then
      raise warning 'system_tick: the entry for ban % was not posted: % (%)', ban_late.ban_act, sqlerrm, sqlstate;
    end;
  end loop;

  return jsonb_build_object('landed', landed, 'met', met, 'expired', expired, 'superseded', superseded, 'unmet', unmet, 'failed', failed, 'checked', checked, 'visits', filed, 'beats', arcs, 'budget', out_of_time,
    'awardsFailed', awards_failed, 'requestsLapsed', lapsed_n, 'owedPaid', owed_paid, 'quizzesBanked', quiz_banked, 'concessionsLapsed', conc_lapsed, 'banEntriesLapsed', ban_lapsed);
end $$;
