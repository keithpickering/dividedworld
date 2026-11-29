-- The digest as parts (docs/plans/2026-11-27-staff-reliability-plan.md, Task 2; design docs/plans/2026-11-27-staff-reliability-design.md, D2; issue #1211).
-- system_digest (0433) is one statement of about four hundred lines with one 8 s limit: when any list is slow the whole meeting has no digest. The meeting reads thirteen parts instead, one function for each list, each its own statement with its own
-- planning and its own limit, and then the names of the characters the parts named in one last call.
--
-- 1. The parts
--   digest_threads, digest_boards, digest_standings, digest_moves, digest_quotes, digest_boss_reactions, digest_excerpts, digest_conversations, digest_polls_list, digest_spins_list, digest_plays_list, digest_standouts_list, digest_requests,
--   each (since, until) returning jsonb `{ "list": <what system_digest's key of that name held>, "named": [<ids of the characters the list names>] }`. digest_boards also carries `boardDays` and digest_requests `requestsWaiting`, the two
--   keys of system_digest that are not lists; `since` and `until` are the caller's. Every key of system_digest has one owner: threads, boards (+ boardDays), standings, moves, quotes, bossReactions, excerpts, conversations, polls, spins,
--   plays, standouts, requests (+ requestsWaiting), and `characters` is digest_characters below. (The lists are named `*_list` where 0433's helpers digest_polls, digest_spins, digest_plays and digest_standouts already hold the plain name; those
--   helpers stay as they are and are called by the parts.)
--   Each part holds only the CTEs its list needs, copied from system_digest: `w` (the window's posts) is the same text in digest_excerpts as there, and in digest_threads and digest_quotes without its two excerpt columns, which those lists never
--   read; `ex`, `ex_by`, `org` and `see_by` (what the board shows with a shown post) are the same text in the four parts that show posts, over that part's own shown posts instead of every part's. The window check, the settings fallbacks (an
--   instance seeded before a setting reads its default) and the day scaling with its ceilings are system_digest's, verbatim where they apply: the scaled lists (threads, excerpts, conversations, polls, spins, plays) hold their setting a day of the
--   window up to the ceiling DIGEST_MOST (engine/system/digest.ts) holds for them, which a window of the meeting's longest, seven days, reaches long before it ends; the others stay the setting.
--   `named` is what system_digest's `named` CTE held for that list: the quoting pairs' two sides (digest_quotes), the standings' characters, the excerpts' authors, the characters who met a move (digest_moves) and a conversation's persona, the
--   characters it answered and the author of the reply it quoted (digest_conversations); the other parts name none.
--   Settings: `set jit = off` as 0426's functions carry; the others (enable_seqscan, enable_bitmapscan) are not set, as system_digest does not.
--
-- 2. digest_characters(ids)
--   The `characters` list of system_digest for the ids given: only those that are in characters_public (a character that never debuted, or was deleted, is not in it and is not answered), sorted by id, with the same `id`, `name`, `staff` and
--   `pronouns` fields. The ids come from the caller, who can therefore learn nothing of a private character by asking for its id: the answer is the same as for an id that is no one's. Owned and granted as the parts are.
--
-- 3. Ownership and grants
--   Each function is security definer, stable, owned by kayfabb_digest, revoked from public, anon and authenticated, granted to service_role: as system_digest is. system_digest and the parts stay together for one release (the old meet function
--   calls system_digest between the schema job and the functions job of the release that carries this migration); the first migration after that release drops system_digest.
-- Ways out: no state is added. Masks: each part reads what system_digest read, through the same views and helpers, and names only characters_public ones; digest_characters answers only for characters_public.

grant create on schema public to kayfabb_digest;


-- The threads list: the window's posts by thread, ranked by posts then controversy, cut to digestThreads a day (at most 25). `w` is system_digest's, without the excerpt columns this list never reads.
create function digest_threads(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  threads_cap integer := (setting('digestThreads'))::integer;
  days integer;
  hours numeric;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  days := greatest(1, ceil(extract(epoch from (until - since)) / 86400))::integer;
  threads_cap := least(threads_cap * days, 25);
  hours := greatest(extract(epoch from (until - since)) / 3600.0, 1.0 / 60);
  with
  w as (
    select p.id, p.thread, p.character, p.target_act_id, p.created_at
    from acts_public p
    where p.kind = 'post' and p.created_at >= since and p.created_at < until and p.character is not null
  ),
  react as (
    select w.thread, reaction_quadrant(t.act, t.kind) as quadrant, sum(t.count)::integer as n
    from w join reaction_tallies_open t on t.act = w.id
    group by w.thread, reaction_quadrant(t.act, t.kind)
  ),
  split as (
    select r.thread, sum(r.n) as total, max(r.n) as biggest from react r group by r.thread
  ),
  hot as (
    select tl.id as thread, left(tl.title, 120) as title, tl.board as board_id, h.posts,
           round(h.posts / hours, 2) as heat,
           round(coalesce(1 - s.biggest::numeric / nullif(s.total, 0), 0), 4) as controversy,
           tl.last_seq as length
    from (select w.thread, count(*) as posts from w group by w.thread) h
    -- thread_list of each thread of the window by its key (`offset 0` keeps the view a lookup, so no plan joins the view's every thread with the whole of `acts` for their origins); the view still says which threads are listed.
    cross join lateral (select l.id, l.title, l.board, l.last_seq from thread_list l where l.id = h.thread offset 0) tl
    left join split s on s.thread = h.thread
    order by h.posts desc, coalesce(1 - s.biggest::numeric / nullif(s.total, 0), 0) desc, tl.id
    limit threads_cap
  )
  select jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('thread', h.thread, 'title', h.title, 'board', (select bn.name from boards_now bn where bn.id = h.board_id), 'posts', h.posts,
                          'heat', h.heat, 'controversy', h.controversy, 'length', h.length)
                         order by h.posts desc, h.controversy desc, h.thread) from hot h), '[]'::jsonb),
    'named', '[]'::jsonb) into result;
  return result;
end $$;
alter function digest_threads(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_threads(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_threads(timestamptz, timestamptz) to service_role;

-- The board lines: every open board that is not The System's with its posts over the board days before the window's end, the busiest half and the quietest half. Names no character.
create function digest_boards(since timestamptz, until timestamptz) returns jsonb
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
  -- (threads.board, which a move that landed has already changed). Public posts of public characters only, counted per board and read from nothing else: no owner,
  -- account, class or reaction. The count is one range of the partial index acts_posts_by_time and one primary-key read per thread's post, grouped by board; the lines are the
  -- number of boards, which a busy instance keeps small. When there are more than `board_cap`, the busiest half (the odd one too) and the quietest half; the numbering is over
  -- the ordered whole, so the two halves cannot overlap, and a cap the boards do not reach keeps them all.
  board_posts as (
    select tl.board, count(*)::integer as n
    from acts_public p join threads tl on tl.id = p.thread
    where p.kind = 'post' and p.character is not null and p.created_at >= until - make_interval(days => board_days) and p.created_at < until
    group by tl.board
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
alter function digest_boards(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_boards(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_boards(timestamptz, timestamptz) to service_role;

-- The standings of the season, shown only when a settlement ended in the window, cut to digestExcerpts (unscaled).
create function digest_standings(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  short_cap integer := (setting('digestExcerpts'))::integer;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  with
  -- Order and cut first, number after. The order is the standings screen's, amount then name (then the character, for
  -- a tie of both), so the top rows come off standings_season_amount (season, amount desc, name; 0030) already in order
  -- and stop at the cap: the season's rows are never sorted, only the few of a tie are. The rank is numbered over the cut.
  -- A row that is not a public character is skipped inside the cut, so the cap is still full.
  stand as (
    select row_number() over (order by top.amount desc, top.name, top.character) as rank, top.character, top.amount
    from (
      select s.character, s.amount, s.name
      from standings s
      where s.season = standings_season()
        and exists (select 1 from settlements x where x.ends_at > since and x.ends_at <= until)
        and exists (select 1 from characters_public cp where cp.id = s.character)
      order by s.amount desc, s.name, s.character
      limit short_cap
    ) top
  )
  select jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('rank', s.rank, 'character', s.character, 'amount', s.amount) order by s.rank) from stand s), '[]'::jsonb),
    'named', coalesce((select jsonb_agg(n.id order by n.id) from (
      select s.character as id from stand s
    ) n), '[]'::jsonb)) into result;
  return result;
end $$;
alter function digest_standings(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_standings(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_standings(timestamptz, timestamptz) to service_role;

-- The moves in force and those that ended or were held in the window, each with its progress, and for a move that ended met the characters who met it (the characters this part names), cut to digestExcerpts (unscaled).
create function digest_moves(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  short_cap integer := (setting('digestExcerpts'))::integer;
  result jsonb;
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  met_by_most constant integer := 8;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  with
  -- The moves in force (open_moves: a handful of rows, whatever the instance's history) and those whose end fell in the window,
  -- each capped (the reversals first, so a met move's end cannot crowd one out); the merge below orders and caps them again. An end after the window is not the digest's yet.
  -- The moves in force by their own table, read first and whole (a handful of rows), each Act then probed by its key: a plan that walks acts_public in time order and asks open_moves of each Act, which one that believes the table large takes, reads every Act.
  open_moves_now as materialized (select om.move_act from open_moves om),
  open_m as (
    select a.id as act, a.created_at as landed_at, a.payload, null::jsonb as ended, 1 as grp, 'inForce'::text as state, a.created_at as sort_at, null::timestamptz as held_at, null::text as why
    from open_moves_now o
    cross join lateral (select p.id, p.created_at, p.payload from acts_public p where p.id = o.move_act offset 0) a
    where a.created_at < until
    order by a.created_at desc, a.id
    limit short_cap
  ),
  ended_m as (
    select a.id as act, a.created_at as landed_at, a.payload,
           jsonb_build_object('why', e.payload ->> 'why', 'by', e.payload ->> 'by', 'at', e.created_at) as ended,
           case when e.payload ->> 'by' = 'admin' then 0 else 2 end as grp, 'ended'::text as state, e.created_at as sort_at, null::timestamptz as held_at, null::text as why
    from acts_public e join acts_public a on a.id = e.target_act_id
    where e.kind = 'move_end' and e.created_at >= since and e.created_at < until
    order by (e.payload ->> 'by' = 'admin') desc, e.created_at desc, e.id
    limit short_cap
  ),
  -- A move an admin held in the window never landed, so it has no Act: its row in the queue (the columns the digest role may read).
  held_m as (
    select null::uuid as act, null::timestamptz as landed_at,
           jsonb_build_object('kind', q.kind, 'params', q.params, 'demand', q.demand, 'expires_at', q.expires_at) as payload,
           null::jsonb as ended, 0 as grp, 'held'::text as state, q.held_at as sort_at, q.held_at, q.why
    from queued_moves q
    where q.held_at >= since and q.held_at < until
    order by q.held_at desc, q.id
    limit short_cap
  ),
  moved as (
    select * from (select * from open_m union all select * from ended_m union all select * from held_m) u order by u.grp, u.sort_at desc, u.act limit short_cap
  ),
  -- The moves in the list that ended `met`, with the params of their demand read as the demand evaluator reads them. A param that is
  -- not what its kind needs reads null, so one malformed move cannot stop the digest.
  met_m as materialized (
    select m.act, m.landed_at, (m.ended ->> 'at')::timestamptz as end_at, m.payload #>> '{demand,kind}' as dkind,
           case when m.payload #>> '{demand,params,board}' ~ uuid_re then (m.payload #>> '{demand,params,board}')::uuid end as board,
           case when m.payload #>> '{demand,params,thread}' ~ uuid_re then (m.payload #>> '{demand,params,thread}')::uuid end as thread,
           case when m.payload #>> '{demand,params,character}' ~ uuid_re then (m.payload #>> '{demand,params,character}')::uuid end as character,
           case when m.payload #>> '{demand,params,a}' ~ uuid_re then (m.payload #>> '{demand,params,a}')::uuid end as a,
           case when m.payload #>> '{demand,params,b}' ~ uuid_re then (m.payload #>> '{demand,params,b}')::uuid end as b,
           m.payload #>> '{demand,params,quadrant}' as quadrant,
           case when m.payload #>> '{demand,params,count}' ~ '^[0-9]{1,9}$' then (m.payload #>> '{demand,params,count}')::integer end as cnt
    from moved m
    where m.state = 'ended' and m.ended ->> 'why' = 'met' and jsonb_typeof(m.payload -> 'demand') = 'object'
  ),
  -- Who met a move: the public, non-staff characters whose public Acts counted toward its demand, from the landing to the end. For the
  -- two board counts, whoever posted on the board in between, in the order they first did; for a quadrant, the authors of the posts whose
  -- public tallies counted, the most reacted first; for a post in a thread, the character named; for a crossQuote, the two. A staff
  -- character's Acts never count (the evaluator skips them) and are never listed. Only public relations, and never a reactor.
  met_credit as (
    select p.act, p.character, min(p.created_at) as first_at, 0::bigint as weight
    from (
      -- postsOnBoard: the posts demand_progress counted, the first `count` after the landing (oldest first, staff skipped), read as it
      -- reads them: the Acts in time order from the landing, limited to `count` matches (the header says what that does and doesn't
      -- bound). A post after the count was reached, before the tick noticed, is not the move's.
      select mm.act, x.character, x.created_at
      from met_m mm
      cross join lateral (
        select a.character, a.created_at
        from acts_public a
        join characters_public c on c.id = a.character
        where a.thread in (select tl.id from thread_list tl where tl.board = mm.board)
          and a.kind = 'post' and a.created_at > mm.landed_at and a.created_at <= mm.end_at and c.staff is null
        order by a.created_at, a.id
        limit mm.cnt
      ) x
      where mm.dkind = 'postsOnBoard' and mm.cnt >= 1
    ) p
    group by p.act, p.character
    union all
    -- distinctCharactersOnBoard: the first `count` distinct characters to post after the landing, in the order they first did. Each step
    -- finds the next post, in time order from the previous step's, by a character not yet found; every post skipped on the way is by one
    -- already found (or a staff character), so the steps are the characters' first posts in order, and the walk reads the Acts up to the
    -- `count`th new character's first post and no further.
    select w.act, w.character, w.created_at, 0::bigint
    from (
      with recursive walk(act, board, end_at, cnt, n, character, created_at, id, found) as (
        select mm.act, mm.board, mm.end_at, mm.cnt, 0, null::uuid, mm.landed_at, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid, '{}'::uuid[]
        from met_m mm
        where mm.dkind = 'distinctCharactersOnBoard' and mm.cnt >= 1
        union all
        select w.act, w.board, w.end_at, w.cnt, w.n + 1, x.character, x.created_at, x.id, w.found || x.character
        from walk w
        cross join lateral (
          select a.character, a.created_at, a.id
          from acts_public a
          join characters_public c on c.id = a.character
          where a.thread in (select tl.id from thread_list tl where tl.board = w.board)
            and a.kind = 'post' and a.created_at >= w.created_at and a.created_at <= w.end_at and (a.created_at, a.id) > (w.created_at, w.id)
            and a.character <> all (w.found) and c.staff is null
          order by a.created_at, a.id
          limit 1
        ) x
        where w.n < w.cnt
      )
      select * from walk where n >= 1
    ) w
    union all
    -- quadrantOnBoard: the public tally as it stands when the digest is built, not as of the move's end. A reaction after the end can raise
    -- it, and a public tally keeps no time per reaction (a reaction's time is private, and is never read here), so this credit may include
    -- an author a later reaction put in the quadrant.
    -- Each move's own read is a lateral aggregate, so a plan runs it once for each quadrant move that met (none, usually) and never joins the board's threads to every character first.
    select mm.act, q.character, q.first_at, q.weight
    from met_m mm
    cross join lateral (
      select a.character, min(a.created_at) as first_at, -sum(t.count)::bigint as weight
      from thread_list tl
      join acts_public a on a.thread = tl.id
      join characters_public c on c.id = a.character
      join reaction_tallies_open t on t.act = a.id
      where tl.board = mm.board and reaction_quadrant(t.act, t.kind) = mm.quadrant
        and a.kind = 'post' and a.created_at > mm.landed_at and a.created_at <= mm.end_at and c.staff is null
      group by a.character
      having sum(t.count) > 0
    ) q
    where mm.dkind = 'quadrantOnBoard'
    union all
    select mm.act, a.character, min(a.created_at), 0::bigint
    from met_m mm
    join acts_public a on a.thread = mm.thread and a.character = mm.character
    join characters_public c on c.id = a.character
    where mm.dkind = 'characterPostsInThread'
      and a.kind = 'post' and a.created_at > mm.landed_at and a.created_at <= mm.end_at and c.staff is null
    group by mm.act, a.character
    union all
    select mm.act, c.id, mm.landed_at, (case when c.id = mm.a then 0 else 1 end)::bigint
    from met_m mm
    join characters_public c on c.id in (mm.a, mm.b)
    where mm.dkind = 'crossQuote' and c.staff is null
  ),
  met_top as (
    select r.act, r.character, r.rank
    from (select x.act, x.character, row_number() over (partition by x.act order by x.weight, x.first_at, x.character) as rank from met_credit x) r
    where r.rank <= met_by_most
  )
  select jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('act', m.act, 'kind', m.payload ->> 'kind', 'params', m.payload -> 'params',
                          'demand', m.payload -> 'demand', 'expiresAt', m.payload -> 'expires_at', 'landedAt', m.landed_at,
                          'progress', case when m.state = 'held' then null else demand_progress_or_error(m.act) end, 'ended', m.ended, 'state', m.state)
                          || case when m.state = 'held' then jsonb_build_object('heldAt', m.held_at, 'why', m.why) else '{}'::jsonb end
                          || case when m.state = 'ended' and m.ended ->> 'why' = 'met'
                                  then jsonb_build_object('metBy', coalesce((select jsonb_agg(t.character order by t.rank) from met_top t where t.act = m.act), '[]'::jsonb))
                                  else '{}'::jsonb end
                          order by m.grp, m.sort_at desc, m.act) from moved m), '[]'::jsonb),
    'named', coalesce((select jsonb_agg(n.id order by n.id) from (
      select t.character as id from met_top t
    ) n), '[]'::jsonb)) into result;
  return result;
end $$;
alter function digest_moves(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_moves(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_moves(timestamptz, timestamptz) to service_role;

-- Who quoted whom in the window, the most quoting pairs first, cut to digestExcerpts (unscaled). `w` is system_digest's, without the excerpt columns this list never reads.
create function digest_quotes(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  short_cap integer := (setting('digestExcerpts'))::integer;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  with
  w as (
    select p.id, p.thread, p.character, p.target_act_id, p.created_at
    from acts_public p
    where p.kind = 'post' and p.created_at >= since and p.created_at < until and p.character is not null
  ),
  quoted as (
    select w.character as q_from, tgt.character as q_to, count(*) as n
    from w join acts_public tgt on tgt.id = w.target_act_id
    where tgt.kind = 'post' and tgt.character is not null and tgt.character <> w.character
    group by w.character, tgt.character
    order by count(*) desc, w.character, tgt.character
    limit short_cap
  )
  select jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('from', q.q_from, 'to', q.q_to, 'count', q.n) order by q.n desc, q.q_from, q.q_to) from quoted q), '[]'::jsonb),
    'named', coalesce((select jsonb_agg(n.id order by n.id) from (
      select q.q_from as id from quoted q
      union select q.q_to from quoted q
    ) n), '[]'::jsonb)) into result;
  return result;
end $$;
alter function digest_quotes(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_quotes(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_quotes(timestamptz, timestamptz) to service_role;

-- The Boss's own Acts of the window and the one window before it that drew reactions, most reacted first, each with its words and what the board shows with it. Names no character.
create function digest_boss_reactions(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  short_cap integer := (setting('digestExcerpts'))::integer;
  chars integer := (setting('digestExcerptChars'))::integer;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  with
  boss as (
    select cp.id from characters_public cp where cp.staff is not null and cp.staff = current_boss()
  ),
  boss_acts as (
    select a.id, a.thread, left(a.current_payload ->> 'body', chars) as excerpt, coalesce(length(a.current_payload ->> 'body') > chars, false) as cut, a.current_payload ? 'body' as has_body
    from acts_public a
    where a.character in (select id from boss) and a.kind in ('post', 'spin', 'card')
      and a.created_at >= since - (until - since) and a.created_at < until
  ),
  boss_tally as (
    select ba.id as act, ba.thread, sum(t.count)::integer as total, jsonb_object_agg(t.kind, t.count order by t.kind) as tally, ba.excerpt, ba.cut, ba.has_body
    from boss_acts ba join reaction_tallies_open t on t.act = ba.id
    group by ba.id, ba.thread, ba.excerpt, ba.cut, ba.has_body
    order by sum(t.count) desc, ba.id
    limit short_cap
  ),
  shown_ids as (
    select bt.act, bt.thread from boss_tally bt
  ),
  -- One call of post_extras for all of them (at most 200: the caps' ceilings add up to 84), each answer keyed by its post, without the post and the body.
  ex as materialized (select post_extras(array(select s.act from shown_ids s)) as j),
  ex_by as (
    select coalesce(jsonb_object_agg(e.x ->> 'post', e.x - 'post' - 'body'), '{}'::jsonb) as j from ex, jsonb_array_elements(ex.j) e(x)
  ),
  -- A shown post that opens a spun thread (its thread's first post, the thread having an origin Act the board shows, a back left out): the origin as pool_read_origin reads it, without the post it stands on.
  org as (
    select s.act, jsonb_build_object('kind', o.kind, 'place', tl.origin_place, 'at', o.made_at, 'spunAt', tl.created_at, 'moment', o.kind in ('card', 'set', 'spring'), 'post', null) as j
    from shown_ids s
    cross join lateral (select l.first_act, l.origin_act_id, l.origin_place, l.created_at from thread_list l where l.id = s.thread offset 0) tl
    cross join lateral digest_origin(tl.origin_act_id) o
    where tl.first_act = s.act and tl.origin_act_id is not null
  ),
  see_by as (
    select coalesce(jsonb_object_agg(s.act::text, jsonb_build_object('extras', (select x.j from ex_by x) -> s.act::text, 'origin', (select g.j from org g where g.act = s.act))), '{}'::jsonb) as j
    from shown_ids s
  )
  select jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('act', bt.act, 'thread', bt.thread, 'total', bt.total, 'tally', bt.tally)
                                                     || case when bt.has_body then jsonb_build_object('text', bt.excerpt, 'cut', bt.cut) else '{}'::jsonb end
                                                     || coalesce((select sb.j from see_by sb) -> bt.act::text, '{}'::jsonb)
                                                     order by bt.total desc, bt.act) from boss_tally bt), '[]'::jsonb),
    'named', '[]'::jsonb) into result;
  return result;
end $$;
alter function digest_boss_reactions(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_boss_reactions(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_boss_reactions(timestamptz, timestamptz) to service_role;

-- The window's most reacted posts, cut to digestExcerpts a day (at most 20), each with its words and what the board shows with it.
create function digest_excerpts(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  short_cap integer := (setting('digestExcerpts'))::integer;
  chars integer := (setting('digestExcerptChars'))::integer;
  days integer;
  top_cap integer;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  days := greatest(1, ceil(extract(epoch from (until - since)) / 86400))::integer;
  top_cap := least(short_cap * days, 20);
  with
  w as (
    select p.id, p.thread, p.character, p.target_act_id, p.created_at, left(p.current_payload ->> 'body', chars) as excerpt,
           coalesce(length(p.current_payload ->> 'body') > chars, false) as cut
    from acts_public p
    where p.kind = 'post' and p.created_at >= since and p.created_at < until and p.character is not null
  ),
  excerpted as (
    select w.id as act, w.thread, w.character, coalesce(sum(t.count), 0)::integer as reactions, w.excerpt, w.cut, w.created_at
    from w left join reaction_tallies_open t on t.act = w.id
    group by w.id, w.thread, w.character, w.excerpt, w.cut, w.created_at
    order by coalesce(sum(t.count), 0) desc, w.created_at desc, w.id
    limit top_cap
  ),
  shown_ids as (
    select e.act, e.thread from excerpted e
  ),
  -- One call of post_extras for all of them (at most 200: the caps' ceilings add up to 84), each answer keyed by its post, without the post and the body.
  ex as materialized (select post_extras(array(select s.act from shown_ids s)) as j),
  ex_by as (
    select coalesce(jsonb_object_agg(e.x ->> 'post', e.x - 'post' - 'body'), '{}'::jsonb) as j from ex, jsonb_array_elements(ex.j) e(x)
  ),
  -- A shown post that opens a spun thread (its thread's first post, the thread having an origin Act the board shows, a back left out): the origin as pool_read_origin reads it, without the post it stands on.
  org as (
    select s.act, jsonb_build_object('kind', o.kind, 'place', tl.origin_place, 'at', o.made_at, 'spunAt', tl.created_at, 'moment', o.kind in ('card', 'set', 'spring'), 'post', null) as j
    from shown_ids s
    cross join lateral (select l.first_act, l.origin_act_id, l.origin_place, l.created_at from thread_list l where l.id = s.thread offset 0) tl
    cross join lateral digest_origin(tl.origin_act_id) o
    where tl.first_act = s.act and tl.origin_act_id is not null
  ),
  see_by as (
    select coalesce(jsonb_object_agg(s.act::text, jsonb_build_object('extras', (select x.j from ex_by x) -> s.act::text, 'origin', (select g.j from org g where g.act = s.act))), '{}'::jsonb) as j
    from shown_ids s
  )
  select jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('act', e.act, 'thread', e.thread, 'character', e.character, 'reactions', e.reactions, 'text', e.excerpt, 'cut', e.cut)
                          || coalesce((select sb.j from see_by sb) -> e.act::text, '{}'::jsonb)
                          || coalesce((select jsonb_build_object('poll', jsonb_build_object('question', p.payload ->> 'question',
                                         'options', (select coalesce(jsonb_agg(jsonb_build_object('text', o.t, 'count', coalesce(c.counts[o.n::integer], 0)) order by o.n), '[]'::jsonb)
                                                     from jsonb_array_elements_text(p.payload -> 'options') with ordinality o(t, n)),
                                         'closed', c.closed))
                                       from (select a.id, a.payload from acts_public a where a.kind = 'poll' and a.target_act_id = e.act order by a.created_at desc, a.id desc limit 1) p
                                       join poll_counts c on c.poll = p.id), '{}'::jsonb)
                          order by e.reactions desc, e.created_at desc, e.act) from excerpted e), '[]'::jsonb),
    'named', coalesce((select jsonb_agg(n.id order by n.id) from (
      select e.character as id from excerpted e
    ) n), '[]'::jsonb)) into result;
  return result;
end $$;
alter function digest_excerpts(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_excerpts(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_excerpts(timestamptz, timestamptz) to service_role;

-- A persona's conversations of the window, ranked by reactions then turns, cut to digestConversations a day (at most 12), each with who it answered and its hottest exchange.
create function digest_conversations(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  chars integer := (setting('digestExcerptChars'))::integer;
  conv_cap integer;
  days integer;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  begin conv_cap := (setting('digestConversations'))::integer; exception when no_data_found then conv_cap := 6; end;
  days := greatest(1, ceil(extract(epoch from (until - since)) / 86400))::integer;
  conv_cap := least(conv_cap * days, 12);
  with
  -- The conversations (0415): a persona's turns in one thread over the window, from pool_turns, each turn's post read through acts_public (a removed post is not a turn the digest shows) and its reactions the public
  -- total, as an excerpt's are. Ranked by the reactions, then the turns, then the thread and persona; cut to the setting. The persona is read through characters_public, so one that never debuted is not listed.
  turn_r as (
    select t.id as turn, t.thread, t.staff, t.at, t.post_act, t.quoting,
           (select coalesce(sum(rt.count), 0)::integer from reaction_tallies_open rt where rt.act = t.post_act) as reactions
    from pool_turns t
    -- each turn's post by its key through acts_public (a lookup, so no plan hashes the view's whole of `acts` against the turns' ids)
    cross join lateral (select p.id from acts_public p where p.id = t.post_act offset 0) pa
    -- `day` is the UTC day of the session a turn belongs to, which began no later than the turn; the day bounds (a day wider before, for a session that ran past midnight) let the (day) index serve the read, the `at` bounds make it exact.
    where t.day >= (since at time zone 'UTC')::date - 1 and t.day <= (until at time zone 'UTC')::date and t.at >= since and t.at < until
  ),
  conv as (
    select g.thread, g.staff, g.turns, g.reactions, left(tl.title, 120) as title, cp.id as persona
    from (select tr.thread, tr.staff, count(*)::integer as turns, sum(tr.reactions)::integer as reactions from turn_r tr group by tr.thread, tr.staff) g
    -- thread_list of each conversation's thread by its key (see digest_threads)
    cross join lateral (select l.title from thread_list l where l.id = g.thread offset 0) tl
    join characters_public cp on cp.staff = g.staff
    order by g.reactions desc, g.turns desc, g.thread, g.staff
    limit conv_cap
  ),
  -- Who a conversation answered: the public authors of the replies its turns answered (pool_answered), the most answered first, at most 8.
  conv_with as (
    select x.thread, x.staff, x.character, x.name
    from (
      select c.thread, c.staff, r.character, cp.name, row_number() over (partition by c.thread, c.staff order by count(*) desc, r.character) as rn
      from conv c
      join turn_r tr on tr.thread = c.thread and tr.staff = c.staff
      join pool_answered pan on pan.turn = tr.turn
      cross join lateral (select y.character from acts_public y where y.id = pan.reply offset 0) r
      join characters_public cp on cp.id = r.character
      group by c.thread, c.staff, r.character, cp.name
    ) x
    where x.rn <= 8
  ),
  -- The hottest exchange: the turn the crowd reacted to most (the later one on a tie) whose quoted reply the board shows with an author, and that reply, each cut to the excerpt setting. The turns of a conversation are taken in that order
  -- and each one's quoted reply is read by its key through acts_public until one is shown (`limit 1`), so a conversation reads its hottest turn's reply and rarely another; its turn's post is then read by key as well.
  conv_best as (
    select c.thread, c.staff, pa.id as turn_act, k.reply_act, k.reply_thread,
           left(pa.current_payload ->> 'body', chars) as turn_text, coalesce(length(pa.current_payload ->> 'body') > chars, false) as turn_cut,
           k.reply_by, left(k.reply_payload ->> 'body', chars) as reply_text, coalesce(length(k.reply_payload ->> 'body') > chars, false) as reply_cut
    from conv c
    cross join lateral (
      select t.post_act, q.id as reply_act, q.thread as reply_thread, q.character as reply_by, q.current_payload as reply_payload
      from (select tr.post_act, tr.quoting, tr.reactions, tr.at, tr.turn from turn_r tr where tr.thread = c.thread and tr.staff = c.staff order by tr.reactions desc, tr.at desc, tr.turn desc offset 0) t
      cross join lateral (select y.id, y.thread, y.character, y.current_payload from acts_public y where y.id = t.quoting and y.character is not null offset 0) q
      -- The order is stated beside the limit, so the turn chosen never rests on a plan keeping its input's order; the subquery's own order lets the plan stop at the first shown reply.
      order by t.reactions desc, t.at desc, t.turn desc
      limit 1
    ) k
    cross join lateral (select y.id, y.current_payload from acts_public y where y.id = k.post_act offset 0) pa
  ),
  shown_ids as (
    select b.turn_act as act, b.thread from conv_best b
    union select b.reply_act, b.reply_thread from conv_best b
  ),
  -- One call of post_extras for all of them (at most 200: the caps' ceilings add up to 84), each answer keyed by its post, without the post and the body.
  ex as materialized (select post_extras(array(select s.act from shown_ids s)) as j),
  ex_by as (
    select coalesce(jsonb_object_agg(e.x ->> 'post', e.x - 'post' - 'body'), '{}'::jsonb) as j from ex, jsonb_array_elements(ex.j) e(x)
  ),
  -- A shown post that opens a spun thread (its thread's first post, the thread having an origin Act the board shows, a back left out): the origin as pool_read_origin reads it, without the post it stands on.
  org as (
    select s.act, jsonb_build_object('kind', o.kind, 'place', tl.origin_place, 'at', o.made_at, 'spunAt', tl.created_at, 'moment', o.kind in ('card', 'set', 'spring'), 'post', null) as j
    from shown_ids s
    cross join lateral (select l.first_act, l.origin_act_id, l.origin_place, l.created_at from thread_list l where l.id = s.thread offset 0) tl
    cross join lateral digest_origin(tl.origin_act_id) o
    where tl.first_act = s.act and tl.origin_act_id is not null
  ),
  see_by as (
    select coalesce(jsonb_object_agg(s.act::text, jsonb_build_object('extras', (select x.j from ex_by x) -> s.act::text, 'origin', (select g.j from org g where g.act = s.act))), '{}'::jsonb) as j
    from shown_ids s
  )
  select jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('thread', c.thread, 'title', c.title, 'persona', jsonb_build_object('staff', c.staff, 'character', c.persona),
                          'with', coalesce((select jsonb_agg(jsonb_build_object('id', w.character, 'name', w.name) order by w.name, w.character) from conv_with w where w.thread = c.thread and w.staff = c.staff), '[]'::jsonb),
                          'turns', c.turns, 'reactions', c.reactions,
                          'exchange', (select jsonb_build_object('text', b.turn_text, 'cut', b.turn_cut, 'reply', jsonb_build_object('character', b.reply_by, 'text', b.reply_text, 'cut', b.reply_cut)
                                                                                 || coalesce((select sb.j from see_by sb) -> b.reply_act::text, '{}'::jsonb))
                                              || coalesce((select sb.j from see_by sb) -> b.turn_act::text, '{}'::jsonb)
                                       from conv_best b where b.thread = c.thread and b.staff = c.staff))
                          order by c.reactions desc, c.turns desc, c.thread, c.staff) from conv c), '[]'::jsonb),
    'named', coalesce((select jsonb_agg(n.id order by n.id) from (
      select c.persona as id from conv c
      union select w.character from conv_with w
      union select b.reply_by from conv_best b
    ) n), '[]'::jsonb)) into result;
  return result;
end $$;
alter function digest_conversations(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_conversations(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_conversations(timestamptz, timestamptz) to service_role;

-- The polls open in the window, most voters first, cut to digestPolls a day (at most 20), each with its post's extras. Names no character.
create function digest_polls_list(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  polls_cap integer;
  days integer;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  begin polls_cap := (setting('digestPolls'))::integer; exception when no_data_found then polls_cap := 5; end;
  days := greatest(1, ceil(extract(epoch from (until - since)) / 86400))::integer;
  polls_cap := least(polls_cap * days, 20);
  with
  poll_rank as (
    select pc.poll, pc.post, pc.created_at, c.voters
    from digest_polls(since, until) pc
    -- poll_counts by the poll's key, one probe for each candidate (a lateral subquery behind `offset 0`: a planner that believes the polls many reads every poll of the history and hashes them)
    cross join lateral (select k.voters from poll_counts k where k.poll = pc.poll offset 0) c
    order by c.voters desc, pc.created_at desc, pc.poll
    limit polls_cap
  ),
  poll_v as (
    select r.poll, r.post, r.created_at, r.voters, ap.thread, ap.seq, left(tl.title, 120) as title, tl.board as board_id
    from poll_rank r
    cross join lateral (select x.thread, x.seq from acts_public x where x.id = r.post and x.hidden is not true and x.kind in ('post', 'spin') offset 0) ap
    cross join lateral (select l.title, l.board from thread_list l where l.id = ap.thread offset 0) tl
  ),
  shown_ids as (
    select p.post as act, p.thread from poll_v p
  ),
  -- One call of post_extras for all of them (at most 200: the caps' ceilings add up to 84), each answer keyed by its post, without the post and the body.
  ex as materialized (select post_extras(array(select s.act from shown_ids s)) as j),
  ex_by as (
    select coalesce(jsonb_object_agg(e.x ->> 'post', e.x - 'post' - 'body'), '{}'::jsonb) as j from ex, jsonb_array_elements(ex.j) e(x)
  )
  select jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('poll', p.poll, 'post', p.post, 'thread', p.thread, 'title', p.title, 'board', (select bn.name from boards_now bn where bn.id = p.board_id),
                          'seq', p.seq, 'extras', (select x.j from ex_by x) -> p.post::text) order by p.voters desc, p.created_at desc, p.poll) from poll_v p), '[]'::jsonb),
    'named', '[]'::jsonb) into result;
  return result;
end $$;
alter function digest_polls_list(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_polls_list(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_polls_list(timestamptz, timestamptz) to service_role;

-- The threads spun in the window, most replied first, cut to digestSpins a day (at most 20). Names no character.
create function digest_spins_list(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  spins_cap integer;
  days integer;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  begin spins_cap := (setting('digestSpins'))::integer; exception when no_data_found then spins_cap := 5; end;
  days := greatest(1, ceil(extract(epoch from (until - since)) / 86400))::integer;
  spins_cap := least(spins_cap * days, 20);
  with
  spin_v as (
    select tl.id as thread, left(tl.title, 120) as title, tl.replies, tl.created_at,
           jsonb_build_object('kind', o.kind, 'place', tl.origin_place, 'at', o.made_at, 'spunAt', tl.created_at, 'moment', o.kind in ('card', 'set', 'spring'), 'post', null) as origin
    from digest_spins(since, until, spins_cap) sp
    cross join lateral (select l.id, l.title, l.replies, l.created_at, l.origin_act_id, l.origin_place from thread_list l where l.id = sp.thread offset 0) tl
    cross join lateral digest_origin(tl.origin_act_id) o
  )
  select jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('thread', s.thread, 'title', s.title, 'origin', s.origin) order by s.replies desc, s.created_at desc, s.thread) from spin_v s), '[]'::jsonb),
    'named', '[]'::jsonb) into result;
  return result;
end $$;
alter function digest_spins_list(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_spins_list(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_spins_list(timestamptz, timestamptz) to service_role;

-- The plays played in the window, most drawn first, cut to digestPlays a day (at most 20). The caster is named by its public name in the row; no character id is named.
create function digest_plays_list(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  plays_cap integer;
  days integer;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  begin plays_cap := (setting('digestPlays'))::integer; exception when no_data_found then plays_cap := 5; end;
  days := greatest(1, ceil(extract(epoch from (until - since)) / 86400))::integer;
  plays_cap := least(plays_cap * days, 20);
  with
  play_v as (
    select pr.play, pr.post, pr.drawn, pr.played_at, pr.card, pr.made_at, pr.caster, pr.config, pr.state, pr.words, pr.covered, ap.thread, ap.seq, left(tl.title, 120) as title
    from digest_plays(since, until, plays_cap) pr
    cross join lateral (select x.thread, x.seq from acts_public x where x.id = pr.post and x.hidden is not true and x.kind in ('post', 'spin') offset 0) ap
    cross join lateral (select l.title from thread_list l where l.id = ap.thread offset 0) tl
  )
  select jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('play', p.play, 'card', p.card, 'at', p.made_at, 'by', p.caster, 'config', p.config, 'state', p.state, 'text', p.words, 'covered', p.covered,
                          'post', p.post, 'thread', p.thread, 'title', p.title, 'seq', p.seq) order by p.drawn desc, p.played_at desc, p.play desc) from play_v p), '[]'::jsonb),
    'named', '[]'::jsonb) into result;
  return result;
end $$;
alter function digest_plays_list(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_plays_list(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_plays_list(timestamptz, timestamptz) to service_role;

-- The standouts of the span of digestStandoutDays days ending with the window: the top three of each category, by public name. Names no character.
create function digest_standouts_list(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  stand_days integer;
  span_from timestamptz;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  begin stand_days := (setting('digestStandoutDays'))::integer; exception when no_data_found then stand_days := 7; end;
  span_from := until - make_interval(days => stand_days);
  with
  -- The standouts: the helper counts the five categories of public Acts; the sixth, exchanges, is the repliers (public, not staff) whose replies a persona's turn in the span answered, read as the conversations read them.
  -- The span's turns and the replies each answered, read once (a materialized step: a plan that joins the characters to the replies first runs the turns' and replies' probes again for each of them), then named.
  so_pairs as materialized (
    select a.character, pan.reply
    from pool_turns t
    -- the turn's post and each reply by its id, one probe for each (a lateral subquery behind `offset 0`: acts_public is a union over every Act, and a planner that believes the turns or replies many hashes it whole)
    cross join lateral (select 1 from acts_public pa where pa.id = t.post_act offset 0) pk
    join pool_answered pan on pan.turn = t.id
    cross join lateral (select x."character" from acts_public x where x.id = pan.reply and x."character" is not null offset 0) a
    where t.day >= (span_from at time zone 'UTC')::date - 1 and t.day <= (until at time zone 'UTC')::date and t.at >= span_from and t.at < until
  ),
  so_x as (
    select 'exchanges'::text as category, r.character, r.name, r.n::integer as n
    from (
      select z.character, z.name, z.n, row_number() over (order by z.n desc, z.name, z.character) as rn
      from (
        select sp.character, cp.name, count(distinct sp.reply) as n
        from so_pairs sp
        join characters_public cp on cp.id = sp.character and cp.staff is null
        group by sp.character, cp.name
      ) z
    ) r where r.rn <= 3
  ),
  so as (
    select s.category, s.character, s.name, s.n from digest_standouts(span_from, until) s
    union all select x.category, x.character, x.name, x.n from so_x x
  )
  select jsonb_build_object('list', jsonb_build_object('days', stand_days,'cards', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'name', s.name, 'count', s.n) order by s.n desc, s.name, s.character) from so s where s.category = 'cards'), '[]'::jsonb),
        'received', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'name', s.name, 'count', s.n) order by s.n desc, s.name, s.character) from so s where s.category = 'received'), '[]'::jsonb),
        'polls', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'name', s.name, 'count', s.n) order by s.n desc, s.name, s.character) from so s where s.category = 'polls'), '[]'::jsonb),
        'ballots', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'name', s.name, 'count', s.n) order by s.n desc, s.name, s.character) from so s where s.category = 'ballots'), '[]'::jsonb),
        'spun', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'name', s.name, 'count', s.n) order by s.n desc, s.name, s.character) from so s where s.category = 'spun'), '[]'::jsonb),
        'exchanges', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'name', s.name, 'count', s.n) order by s.n desc, s.name, s.character) from so s where s.category = 'exchanges'), '[]'::jsonb)),
    'named', '[]'::jsonb) into result;
  return result;
end $$;
alter function digest_standouts_list(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_standouts_list(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_standouts_list(timestamptz, timestamptz) to service_role;

-- The staff requests waiting for a meeting (staffRequests.meetingMost of them) and how many wait in all. Names no character.
create function digest_requests(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  req_most integer;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  begin req_most := ((setting('staffRequests')) ->> 'meetingMost')::integer; exception when no_data_found then req_most := 10; end;
  select jsonb_build_object('list', requests_waiting(req_most),
    'named', '[]'::jsonb,
    'requestsWaiting', requests_waiting_total()) into result;
  return result;
end $$;
alter function digest_requests(timestamptz, timestamptz) owner to kayfabb_digest;
revoke execute on function digest_requests(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function digest_requests(timestamptz, timestamptz) to service_role;

-- The characters the parts named: the `characters` list of system_digest, for the ids given, public ones only.
create function digest_characters(ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', cp.id, 'name', cp.name, 'staff', cp.staff is not null and cp.office is distinct from 'anonymous',
                                                       'pronouns', (select p.pronouns from character_profiles p where p.character = cp.id)) order by cp.id)
                   from characters_public cp where cp.id = any (digest_characters.ids)), '[]'::jsonb);
end $$;
alter function digest_characters(uuid[]) owner to kayfabb_digest;
revoke execute on function digest_characters(uuid[]) from public, anon, authenticated;
grant execute on function digest_characters(uuid[]) to service_role;

revoke create on schema public from kayfabb_digest;
