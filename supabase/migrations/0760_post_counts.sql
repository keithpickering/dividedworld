-- The staff's post counts stay quick all season (docs/plans/2026-12-28-post-counts-plan.md, Task 1; design docs/plans/2026-12-28-post-counts-design.md; #2704 and F2 of #491).
-- supabase/tests/0760-post-counts*.sql hold it.
--
-- site_activity, digest_boards and handoff_facts counted posts through acts_public, which works out everything a reader sees of a post, to use only that it exists. At 740 posts a day, 88 days into a season, site_activity
-- read 982,000 pages (2 s) and handoff_facts 202,000 (1.4 s); at ten times that, 10,444,000 pages (27 s) and 2,657,000 (14 s), past the 8 s statement limit. Each now counts from acts_posts_by_time (0325), which holds
-- each post's time and thread, and looks up only the posts an admin's decision ever hid. What they answer does not change. No index is added and nothing new is stored.
--
--   posts_by_board         every post of [since, until), by the board its thread is on now, hidden or not: every post has a character (acts_character_null), so this is the public count, veiled posts included. It answers
--                          counts by board and nothing else. A definer because the digest's role, which digest_boards runs as, has no grant on acts. Executed by the service role and kayfabb_digest.
--   hidden_posts_between   the posts of [since, until) whose newest version is hidden (acts_public.hidden). It starts from the posts of conduct_decisions that hid one, from a day before `since` (a decision comes after its
--                          post; the day covers two transactions that began the other way round), so it never reads the posts of the stretch. Executed by the service role alone.
--   digest_boards          (0464) counts from posts_by_board. Its owner stays kayfabb_digest.
--   handoff_facts          (0337) counts from posts_by_board, to a microsecond past the season's end, which the season includes.
--   site_activity          (0473) counts the posts by UTC day from the index, less hidden_posts_between by the same day.
--
-- The one edge that differs: with no `anonymous` character seeded, the two board counts used to drop a post under a live author veil; they now count it (every seeded instance has the character).
-- The masks ("A response never proves a private fact"): nothing new reaches a player. The counts are of public posts by day and by board, the same whoever wrote them; no owner, class, reaction or account is read.
--
-- Costs, a call: the index's range of the stretch, about one page for each 200 posts, and a look at a post's own page where the visibility map does not yet cover it, until a vacuum.
-- Over a range never vacuumed the planner may take acts_created (0001's index of every kind of Act by time) and each Act's own page instead: 10,579 pages for 60,000 posts, 513 after a vacuum. The two board counts add one probe of
-- `threads` for each thread posted in. site_activity adds a read of conduct_decisions (whole: it has no index by time, and holds only what admins decided) and about 12 pages for each post a decision hid. No write changes.
-- Latest definitions copied: site_activity (0473), digest_boards (0464), handoff_facts (0337).

create function posts_by_board(since timestamptz, until timestamptz) returns table (board uuid, posts integer)
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
begin
  return query
  select t.board, sum(g.n)::integer
  from (select a.thread, count(*) as n from acts a
        where a.kind = 'post' and a.created_at >= posts_by_board.since and a.created_at < posts_by_board.until
        group by a.thread) g
  join threads t on t.id = g.thread
  group by t.board;
end $$;
revoke execute on function posts_by_board(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function posts_by_board(timestamptz, timestamptz) to service_role, kayfabb_digest;

create function hidden_posts_between(since timestamptz, until timestamptz) returns table (post uuid, at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
begin
  return query
  select p.id, p.created_at
  from (select distinct d.post from conduct_decisions d
        where d.outcome in ('hide', 'hideUntilEdited') and d.at >= hidden_posts_between.since - interval '1 day') c
  cross join lateral (
    select a.id, a.created_at from acts a
    where a.id = c.post and a.kind = 'post' and a.created_at >= hidden_posts_between.since and a.created_at < hidden_posts_between.until
    offset 0) p
  where version_hidden(coalesce((select e.id from acts e where e.kind = 'edit' and e.target_act_id = p.id order by e.created_at desc, e.id desc limit 1), p.id), p.id);
end $$;
revoke execute on function hidden_posts_between(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function hidden_posts_between(timestamptz, timestamptz) to service_role;

-- The board lines (0464), counted by posts_by_board.
create or replace function digest_boards(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  board_cap integer;
  board_days integer;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  begin board_cap := (setting('digestBoards'))::integer; exception when no_data_found then board_cap := 30; end;
  begin board_days := (setting('digestBoardDays'))::integer; exception when no_data_found then board_days := 21; end;
  with
  -- The board lines: each open board that is not The System's, with the posts on it over the `board_days` days before the window's end, on the board each thread is on now
  -- (threads.board, which a move that landed has already changed). Every post has a character, so these are the public posts, hidden or not; counted by posts_by_board (0760), which
  -- reads the partial index acts_posts_by_time by the range and one thread a key, and answers counts by board and nothing else: no owner, account, class or reaction. The lines are the
  -- number of boards, which a busy instance keeps small. When there are more than `board_cap`, the busiest half (the odd one too) and the quietest half; the numbering is over
  -- the ordered whole, so the two halves cannot overlap, and a cap the boards do not reach keeps them all.
  board_posts as (
    select p.board, p.posts as n from posts_by_board(until - make_interval(days => board_days), until) p
  ),
  board_all as (
    select bn.id, left(bn.name, 120) as name, left(bn.premise, 200) as premise, coalesce(bp.n, 0) as n,
           row_number() over (order by coalesce(bp.n, 0) desc, bn.id) as rn, count(*) over () as total
    from boards_now bn left join board_posts bp on bp.board = bn.id
    where not bn.is_system and not bn.closed
  ),
  board_lines as (
    select x.id, x.name, x.premise, x.n, x.rn from board_all x
    where x.rn <= (board_cap + 1) / 2 or x.rn > x.total - board_cap / 2
  )
  select jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'premise', l.premise, 'posts', l.n) order by l.rn) from board_lines l), '[]'::jsonb),
    'named', '[]'::jsonb,
    'boardDays', board_days) into result;
  return result;
end $$;

-- The facts of a season (0337), its boards' posts counted by posts_by_board.
create or replace function handoff_facts(in_season bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with
  s as (select x.starts_at, coalesce(x.ends_at, 'infinity'::timestamptz) as ends_at from seasons x where x.id = handoff_facts.in_season),
  landed as (
    select a.id, a.payload from acts a, s
    where a.kind = 'move' and a.payload ->> 'kind' in ('createBoard', 'mergeBoard') and a.created_at >= s.starts_at and a.created_at <= s.ends_at
  ),
  made as (
    select bn.id, left(bn.name, 120) as name, l.id as move_act from landed l join boards b on b.created_by_act = l.id join boards_now bn on bn.id = b.id
    where l.payload ->> 'kind' = 'createBoard'
  ),
  joined as (
    select bn.id, left(bn.name, 120) as name, tn.id as into_id, left(tn.name, 120) as into_name, l.id as move_act
    from landed l
    join open_moves o on o.move_act = l.id
    join boards_now bn on bn.id::text = lower(l.payload #>> '{params,board}')
    join boards_now tn on tn.id::text = lower(l.payload #>> '{params,into}')
    where l.payload ->> 'kind' = 'mergeBoard'
  ),
  ended as (
    select bn.id, left(bn.name, 120) as name, e.created_at as at
    from acts e, s
    join boards b on true
    join boards_now bn on bn.id = b.id
    where e.kind = 'move_end' and b.created_by_act = e.target_act_id and e.created_at >= s.starts_at and e.created_at <= s.ends_at
  ),
  in_force as (
    select a.id, a.created_at, a.payload, c.name as by_name, (select b.name from boards b where lower(a.payload #>> '{params,board}') = b.id::text) as board_name
    from open_moves o join acts a on a.id = o.move_act left join characters c on c.id = a.character, s
    where a.created_at <= s.ends_at
    order by a.created_at, a.id limit 20
  ),
  posts as (
    -- From the season's start to its end, both included: a microsecond past the end, which the count's range stops short of.
    select p.board, p.posts as n from s cross join lateral posts_by_board(s.starts_at, s.ends_at + interval '1 microsecond') p
  ),
  ranked as (
    select bn.id, left(bn.name, 120) as name, coalesce(po.n, 0) as n, row_number() over (order by coalesce(po.n, 0) desc, bn.id) as rn, count(*) over () as total
    from boards_now bn left join posts po on po.board = bn.id
    where not bn.is_system and not bn.closed
  )
  select jsonb_build_object(
    'created', coalesce((select jsonb_agg(jsonb_build_object('board', m.id, 'name', m.name) order by m.name, m.id) from made m), '[]'::jsonb),
    'merged', coalesce((select jsonb_agg(jsonb_build_object('board', j.id, 'name', j.name, 'into', j.into_id, 'intoName', j.into_name) order by j.name, j.id) from joined j), '[]'::jsonb),
    'closed', coalesce((select jsonb_agg(jsonb_build_object('board', e.id, 'name', e.name) order by e.at, e.id) from ended e), '[]'::jsonb),
    'beats', coalesce((select jsonb_agg(jsonb_build_object('staff', v.staff, 'beat', v.beat, 'at', v.at) order by v.id)
      from arc_beat_events v where v.season = handoff_facts.in_season and v.event = 'played'), '[]'::jsonb),
    'moves', coalesce((select jsonb_agg(jsonb_build_object('act', f.id, 'kind', f.payload ->> 'kind', 'params', f.payload -> 'params', 'landedAt', f.created_at,
        'expiresAt', f.payload -> 'expires_at', 'by', coalesce(f.by_name, ''), 'boardName', f.board_name) order by f.created_at, f.id) from in_force f), '[]'::jsonb),
    'busiest', coalesce((select jsonb_agg(jsonb_build_object('board', r.id, 'name', r.name, 'posts', r.n) order by r.rn) from ranked r where r.rn <= 5), '[]'::jsonb),
    'quietest', coalesce((select jsonb_agg(jsonb_build_object('board', r.id, 'name', r.name, 'posts', r.n) order by r.rn desc) from ranked r where r.rn > 5 and r.rn > r.total - 5), '[]'::jsonb))
$$;

-- The site's two numbers (0473): the posts of the window and the median whole day, hidden posts left out. Posts by UTC day are counted from the index in one pass from the earlier of the window's start and the first whole
-- day, and the hidden ones of the same stretch are taken off the same days.
create or replace function site_activity(since timestamptz, until timestamptz, season_start timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  posts integer;
  med numeric;
  s timestamp := site_activity.season_start at time zone 'UTC';
  first_day timestamp;
  stop_day timestamp := date_trunc('day', site_activity.until at time zone 'UTC');
  from_at timestamptz;
begin
  if site_activity.since is null or site_activity.until is null or site_activity.until <= site_activity.since or site_activity.season_start is null then
    raise exception 'activity covers a window that ends after it starts, in a season that has begun' using errcode = '22023';
  end if;
  first_day := case when date_trunc('day', s) = s then s else date_trunc('day', s) + interval '1 day' end;
  from_at := least(site_activity.since, first_day at time zone 'UTC');
  with written as (
    select date_trunc('day', a.created_at at time zone 'UTC') as day, count(*) as n, count(*) filter (where a.created_at >= site_activity.since) as in_window
    from acts a where a.kind = 'post' and a.created_at >= from_at and a.created_at < site_activity.until
    group by 1
  ),
  gone as (
    select date_trunc('day', h.at at time zone 'UTC') as day, count(*) as n, count(*) filter (where h.at >= site_activity.since) as in_window
    from hidden_posts_between(from_at, site_activity.until) h
    group by 1
  ),
  per_day as materialized (
    select w.day, w.n - coalesce(g.n, 0) as n, w.in_window - coalesce(g.in_window, 0) as in_window
    from written w left join gone g on g.day = w.day
  )
  select (select coalesce(sum(x.in_window), 0)::integer from per_day x),
         case when first_day < stop_day then
           coalesce((select percentile_cont(0.5) within group (order by coalesce(c.n, 0))::numeric
                     from generate_series(first_day, stop_day - interval '1 day', interval '1 day') d(day) left join per_day c on c.day = d.day), 0)
         else 0 end
  into posts, med;
  return jsonb_build_object('posts', posts, 'medianDay', med);
end $$;
