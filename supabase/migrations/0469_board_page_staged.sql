-- board_page, staged (docs/plans/2026-12-03-cold-reads-plan.md, Task 5; design docs/plans/2026-12-03-cold-reads-design.md, section 3).
--
-- board_page was one statement of 14 CTEs and a select of fifteen parts: the board, its counts, where a closed board's threads went, a page's ids, the staff stickies, the threads (`thread_list`, twice), the pins
-- (`pinned_threads`), the banner (`effects_above`), the marked Acts and what hangs on them (states, releases, tallies, the caller's reactions), the caller's reading, the views, the people, the stubs, the presence box and the unread
-- count. plpgsql keeps one plan for each statement it runs and plans a statement the first time it runs, so a connection's first call planned and kept all of it, and called the helpers behind it whatever the board held.
-- Measured on 2026-12-03 on Postgres 17.11 (the statement prepared with its arguments as parameters under force_generic_plan, `explain (generic_plan, summary)` of it cut after each group of CTEs, a fresh connection each,
-- median of three, on the plain fixture of supabase/tests/e2e/cold-shapes.ts): the thread rows (`thread_list`, twice) took about 22 of the 29 ms of the statement's own planning and the other twelve CTEs and the select
-- together about 7; and a connection's first call kept 9.7 MB, of which the statement's own plan was 1.0 MB and `pinned_threads`' plan, which a board with no pin never needs, another 1.0 MB, with `effects_above`'s and `board_stubs`'s 0.13 MB each.
--
-- After it, on the same fixtures, a first call keeps 7.2 MB for a plain board (9.7 before): the thread rows' statement alone is 0.5 MB, and `pinned_threads`, `effects_above` and `board_stubs` are neither planned nor kept where the board has none of what they read.
--
-- It is now a few plpgsql steps, each a small statement whose result is held in a variable (a jsonb, or an array of ids; no temporary table, which a stable function may not make and which would remake every plan on the connection).
-- A step that does not run is never planned and its helper is never called. The same arguments, the same JSON, the same grants, owner, search_path, plan_cache_mode, jit and `stable`.
--
-- The steps, in order:
--   1. The board (`boards_now`), by slug or id; none found answers null, as before.
--   2. An open board's count and the page asked for, clamped to the pages there are. A closed board has neither: total 0, page 1, no stubs, no threads, pins, banner or presence, as before.
--   3. A closed board: where its threads went (`board_closed_to`).
--   4. An open board: the ids of the page (`board_page_ids`), and, on page 1 of a system board, the staff stickies (`staff_stickies`).
--   5. The thread rows of the page and the stickies (`thread_list`), read once; and the ids of the threads and of their first and last characters.
--   6. Pins (page 1 only) and banner, only where `play_reach` holds a play that is not over yet for this board: pins on page 1 (`pinned_threads`) where one pins the board, the banner (`effects_above`) where one reaches the board. play_reach is
--      what both helpers read first (a play's reach and its end), a public fact of the board, readable by every signed-in caller; a play that is over but not yet ended by a card still shows nothing, as the helpers decide.
--   7. The Acts the pins and the banner mark, and what hangs on them (states, releases, tallies, and the caller's own reactions), only where there are marked Acts. With none, those four are empty whoever reads.
--   8. The caller's reading, the views and the people, once for the page's threads, the pinned threads and the marked Acts' characters: only where a thread or a character is shown.
--   9. The assembly: the jsonb_build_object of before, from the variables, with the stubs on page 1 of an open board, its presence box and the unread count.
-- Every branch is on a public fact about the board or its page (it is closed, it is a system board, it holds a live reach, it has threads or marked Acts). None reads the caller: the caller's own reactions (`my_reactions`) and reading
-- (`reading`) are read in the same steps for every signed-in caller, whether or not the caller has reacted or read, and a signed-in caller who has done neither gets the same steps as one who has done both. Nothing here is computed from
-- who owns a character, a class or who reacted. The stubs are staged inside `board_stubs` (below): the table they read is no one's to read but a definer's, so the probe lives in the definer.
--
-- Masks: no branch is on a private fact. Ways out: no state is added. A busy instance: a page is at most 20 threads and the stickies at most 5; every later step reads by lists of ids those steps named, an index read each.

CREATE OR REPLACE FUNCTION public.board_page(in_slug text, in_page integer, effect_cards text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  -- 1 to 4. the board
  v_board jsonb; v_id uuid; v_closed boolean; v_system boolean;
  v_total integer := 0; v_page integer := 1; v_went jsonb;
  v_page_ids uuid[] := '{}'; v_sticky uuid[] := '{}';
  -- 5. the threads
  v_listed jsonb := '[]'; v_stickies jsonb := '[]'; v_threads uuid[] := '{}'; v_people uuid[] := '{}';
  -- 6 and 7. pins, banner and what hangs on them
  v_has_pins boolean := false; v_has_banner boolean := false; v_pins jsonb := '[]'; v_banner jsonb := '[]';
  v_marked uuid[] := '{}'; v_wanted uuid[] := '{}';
  v_states jsonb := '[]'; v_releases jsonb := '[]'; v_tallies jsonb := '[]'; v_mine jsonb := '[]';
  -- 8. reading, views, people
  v_reading jsonb := '[]'; v_views jsonb := '[]'; v_characters jsonb := '[]';
begin
  -- 1. The board.
  select to_jsonb(s.*) - 'closed', s.id, s.closed, s.is_system
    into v_board, v_id, v_closed, v_system
    from (select x.id, x.slug, x.name, x.description, x.is_system, x.move_act, x.closed
            from boards_now x
           where x.slug = board_page.in_slug or x.id::text = board_page.in_slug
           order by (x.slug = board_page.in_slug) desc
           limit 1) s;
  if v_id is null then return null; end if;

  if v_closed then
    -- 3. Where a closed board's threads went.
    v_went := board_closed_to(v_id);
  else
    -- 2. The count and the page.
    v_total := coalesce((select n.threads from board_counts n where n.board = v_id), 0);
    v_page := least(greatest(coalesce(board_page.in_page, 1), 1), greatest(1, (ceil(v_total::numeric / 20.0))::integer));
    -- 4. The page's ids and the staff stickies.
    select coalesce(array_agg(g.id), '{}') into v_page_ids from board_page_ids(v_id, (v_page - 1) * 20, 20) g;
    if v_page = 1 and v_system then
      select coalesce(array_agg(s.thread order by s.ord), '{}') into v_sticky from staff_stickies(v_id) with ordinality s(thread, pinned_at, ord);
    end if;
    -- 5. The thread rows, read once.
    if cardinality(v_page_ids) > 0 or cardinality(v_sticky) > 0 then
      with f as (
        select l.id, l.board, l.title, l.origin_act_id, l.created_at, l.last_at, l.last_seq, l.replies, l.first_act, l.first_character, l.last_act, l.last_character,
               l.replies_this_week, l.origin_thread, l.origin_place
          from thread_list l
         where l.id = any (v_page_ids || v_sticky)
      )
      select (select coalesce(jsonb_agg(to_jsonb(f.*) order by f.last_at desc, f.id), '[]'::jsonb) from f where f.id = any (v_page_ids)),
             (select coalesce(jsonb_agg(to_jsonb(f.*) order by s.ord), '[]'::jsonb) from unnest(v_sticky) with ordinality s(thread, ord) join f on f.id = s.thread),
             array(select f.id from f),
             array(select f.first_character from f union all select f.last_character from f)
        into v_listed, v_stickies, v_threads, v_people;
    end if;
    -- 6. Pins and banner, where a play that is not over reaches the board.
    if v_page = 1 then
      v_has_pins := exists (select 1 from play_reach r where r.pins_board = v_id and r.ends_at > now());
    end if;
    v_has_banner := exists (select 1 from play_reach r where r.board = v_id and r.ends_at > now());
    if v_has_pins then
      select coalesce(jsonb_agg(to_jsonb(x.*) order by ((x.act ->> 'created_at'))::timestamptz desc, x.play desc), '[]'::jsonb)
        into v_pins from pinned_threads(v_id) x;
    end if;
    if v_has_banner then
      select coalesce(jsonb_agg(to_jsonb(x.*) order by ((x.act ->> 'created_at'))::timestamptz, x.play), '[]'::jsonb)
        into v_banner from effects_above('{}'::uuid[], null::uuid, v_id) x;
    end if;
    -- 7. The marked Acts, the pinned threads' ids and people, and what hangs on the marked Acts.
    if jsonb_array_length(v_pins) > 0 or jsonb_array_length(v_banner) > 0 then
      with marks as (
        select e -> 'act' as act from jsonb_array_elements(v_pins) e
        union all
        select e -> 'act' from jsonb_array_elements(v_banner) e
      ), pinned as (
        select e -> 'thread' as thread from jsonb_array_elements(v_pins) e
      )
      select array(select ((m.act ->> 'id'))::uuid from marks m),
             array(select ((m.act ->> 'id'))::uuid from marks m where (m.act #>> '{payload,card}') = any (coalesce(board_page.effect_cards, '{}'::text[]))),
             v_threads || array(select ((p.thread ->> 'id'))::uuid from pinned p),
             v_people || array(select ((p.thread ->> 'first_character'))::uuid from pinned p) || array(select ((p.thread ->> 'last_character'))::uuid from pinned p)
                      || array(select ((m.act ->> 'character'))::uuid from marks m)
        into v_marked, v_wanted, v_threads, v_people;
      if cardinality(v_wanted) > 0 then
        select (select coalesce(jsonb_agg(jsonb_build_object('play', s.play, 'state', s.state, 'saved_at', s.saved_at) order by s.play), '[]'::jsonb) from effect_state s where s.play = any (v_wanted)),
               (select coalesce(jsonb_agg(jsonb_build_object('play', r.play) order by r.play), '[]'::jsonb) from effect_releases r where r.play = any (v_wanted))
          into v_states, v_releases;
      end if;
      if cardinality(v_marked) > 0 then
        select (select coalesce(jsonb_agg(jsonb_build_object('act', t.act, 'kind', t.kind, 'count', t.count) order by t.act, t.kind), '[]'::jsonb) from reaction_tallies t where t.act = any (v_marked)),
               (select coalesce(jsonb_agg(jsonb_build_object('act', r.act, 'kind', r.kind, 'character', r."character") order by r.act, r.kind), '[]'::jsonb) from my_reactions r where r.act = any (v_marked))
          into v_tallies, v_mine;
      end if;
    end if;
    -- 8. The caller's reading, the views and the people the page shows.
    if cardinality(v_threads) > 0 or cardinality(v_people) > 0 then
      select (select coalesce(jsonb_agg(jsonb_build_object('thread', r.thread, 'furthest_seq', r.furthest_seq) order by r.thread), '[]'::jsonb) from reading r where r.thread = any (v_threads)),
             (select coalesce(jsonb_agg(jsonb_build_object('thread', v.thread, 'views', v.views) order by v.thread), '[]'::jsonb) from thread_view_counts v where v.thread = any (v_threads)),
             (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'joined', c.joined, 'staff', c.staff, 'office', c.office, 'profile',
                 case when f."character" is null then null::jsonb
                      else (jsonb_build_object('title', f.title, 'signature', f.signature, 'avatar_square', f.avatar_square, 'avatar_portrait', f.avatar_portrait, 'square_frame', f.square_frame,
                                               'portrait_frame', f.portrait_frame, 'pip_style', f.pip_style, 'pronouns', f.pronouns) || profile_cosmetics(f."character")) end) order by c.id), '[]'::jsonb)
                from characters_public c left join character_profiles f on f."character" = c.id
               where c.id = any (v_people))
        into v_reading, v_views, v_characters;
    end if;
  end if;

  -- 9. The assembly.
  return jsonb_build_object('board', v_board, 'closed', v_closed, 'mergedInto', v_went -> 'mergedInto', 'goesTo', v_went -> 'goesTo', 'fallback', v_went -> 'fallback',
    'stubs', case when not v_closed and v_page = 1 then board_stubs(v_id) else '[]'::jsonb end, 'total', v_total, 'page', v_page,
    'threads', v_listed, 'pins', v_pins, 'stickies', v_stickies, 'banner', v_banner, 'states', v_states, 'releases', v_releases, 'tallies', v_tallies, 'mine', v_mine,
    'reading', v_reading, 'views', v_views, 'characters', v_characters,
    'presence', case when v_closed then null::jsonb else presence_box('board'::text, v_id) end, 'unread', my_alerts_unread());
end
$function$;

-- board_stubs, with the same staging inside it (the probe below is the only addition): board_page asks for a board's stubs on page 1 of every open board, and the one statement that reads them (thread_departures, threads, boards_now, acts)
-- was planned and kept by a connection's first call whether or not the board had ever had a thread moved off it. A stub needs a departure from the board inside the stub days, so a board with none answers the empty list from a one-row
-- probe of the same rows (thread_departures is what the stubs are read from; no API role reads it, which is why this is a definer and the probe is in it). The answer is the same: the main statement keeps only rows of those departures.
-- A public fact of the board, the same for every caller; nothing here is computed from who owns a character, a class or who reacted.
CREATE OR REPLACE FUNCTION public.board_stubs(in_board uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  if not exists (select 1 from thread_departures d where d.from_board = in_board and d.left_at >= now() - moved_stub_days() * interval '1 day') then
    return '[]'::jsonb;
  end if;
  return (
  select coalesce(jsonb_agg(jsonb_build_object('id', s.thread, 'title', s.title, 'moved_to', s.board, 'moved_to_slug', n.slug, 'moved_to_name', n.name, 'moved_at', s.left_at)
                             order by s.left_at desc, s.thread), '[]'::jsonb)
    from (
      select * from (
        select distinct on (d.thread) d.thread, d.left_at, t.title, t.board
        from thread_departures d
        join threads t on t.id = d.thread
        where d.from_board = in_board and d.left_at >= now() - moved_stub_days() * interval '1 day' and t.board <> in_board
          and not exists (select 1 from acts e where e.kind = 'move_end' and e.target_act_id = d.act and e.payload ->> 'why' in ('reversed', 'overturned'))
        order by d.thread, d.left_at desc
      ) latest
      order by left_at desc, thread
      limit 50
    ) s
    join boards_now n on n.id = s.board
  );
end
$function$;
