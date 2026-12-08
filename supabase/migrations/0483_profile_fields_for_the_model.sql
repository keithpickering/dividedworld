-- The digest reads the profile fields the instance lets the Mod Bots read (docs/plans/2026-12-05-fighter-application-plan.md, Task 4; design docs/plans/2026-12-05-fighter-application-design.md, section 4).
-- system_digest (0433) gives each character it names a `fields` object: {key: value} for each declared `profileFields` key whose `modelReads` is true and that the character has set. The characters are the ones
-- the digest already names (`named`, bounded by the window's caps), so the cost grows with the window, never with all characters; the read is one probe of character_profile_fields (its primary key) for each of them.
-- Masks: only public (debuted) characters are in `characters`, and the digest role's policy below shows it only the fields of a public character, as 0127 does for pronouns. Nothing here is computed from who owns a
-- character, its class or who reacted. A value is player text and travels as data: the renderer (engine/system/digest.ts) quotes it, never reads it as instruction.
-- An instance that sets no `profileFields` digests as before (every `fields` is empty). Copied whole from 0433; the declared list read, the grant, the policy and the `fields` key are all that change.
-- Ways out: a key's value is the player's to change or remove (0482), and an admin or the instance turns `modelReads` off in the setting; the next digest then leaves it out.

grant select (character, field, value) on character_profile_fields to kayfabb_digest;
create policy digest_reads on character_profile_fields for select to kayfabb_digest
  using (exists (select 1 from characters_public c where c.id = character_profile_fields."character"));

grant create on schema public to kayfabb_digest;

create or replace function system_digest(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  threads_cap integer := (setting('digestThreads'))::integer;
  short_cap integer := (setting('digestExcerpts'))::integer;
  chars integer := (setting('digestExcerptChars'))::integer;
  board_cap integer;
  board_days integer;
  conv_cap integer;
  days integer;
  top_cap integer;
  polls_cap integer;
  spins_cap integer;
  plays_cap integer;
  stand_days integer;
  span_from timestamptz;
  req_most integer;
  hours numeric;
  result jsonb;
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  met_by_most constant integer := 8;
  model_fields text[] := '{}';
begin
  -- The declared fields the Mod Bots read; an instance that declares none (no setting) reads none.
  begin
    model_fields := coalesce((select (array_agg(x.k order by x.n))[1:6] from (select e ->> 'key' as k, n from jsonb_array_elements(setting('profileFields')) with ordinality as t(e, n) where e ->> 'modelReads' = 'true') x), '{}');
  exception when sqlstate 'P0002' then model_fields := '{}';
  end;
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  -- The board lines' two settings: an instance that has not set them (seeded before them) reads the defaults, as inheritance_due reads inheritanceGraceDays.
  begin board_cap := (setting('digestBoards'))::integer; exception when no_data_found then board_cap := 30; end;
  begin board_days := (setting('digestBoardDays'))::integer; exception when no_data_found then board_days := 21; end;
  -- The conversations' setting (0415): an instance seeded before it reads the default of 6.
  begin conv_cap := (setting('digestConversations'))::integer; exception when no_data_found then conv_cap := 6; end;
  -- The requests' setting (0424): an instance seeded before it reads the default of 10.
  begin req_most := ((setting('staffRequests')) ->> 'meetingMost')::integer; exception when no_data_found then req_most := 10; end;
  -- The new lists' settings (0433): an instance seeded before them reads the defaults the instance sets (5, 5, 5 and 7).
  begin polls_cap := (setting('digestPolls'))::integer; exception when no_data_found then polls_cap := 5; end;
  begin spins_cap := (setting('digestSpins'))::integer; exception when no_data_found then spins_cap := 5; end;
  begin plays_cap := (setting('digestPlays'))::integer; exception when no_data_found then plays_cap := 5; end;
  begin stand_days := (setting('digestStandoutDays'))::integer; exception when no_data_found then stand_days := 7; end;
  -- The window's days, rounded up, at least one: each list that is a window's flow holds its setting a day, so a longer window reads as much of each day, within the ceiling DIGEST_MOST (engine/system/digest.ts) holds for it. The caps of the lists that are
  -- no window's flow (the standings, the moves, the quotes, the Boss's reactions) stay the setting, unscaled.
  days := greatest(1, ceil(extract(epoch from (until - since)) / 86400))::integer;
  threads_cap := least(threads_cap * days, 25);
  top_cap := least(short_cap * days, 20);
  conv_cap := least(conv_cap * days, 12);
  polls_cap := least(polls_cap * days, 20);
  spins_cap := least(spins_cap * days, 20);
  plays_cap := least(plays_cap * days, 20);
  span_from := until - make_interval(days => stand_days);
  hours := greatest(extract(epoch from (until - since)) / 3600.0, 1.0 / 60);
  with
  w as (
    select p.id, p.thread, p.character, p.target_act_id, p.created_at, left(p.current_payload ->> 'body', chars) as excerpt,
           coalesce(length(p.current_payload ->> 'body') > chars, false) as cut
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
    join thread_list tl on tl.id = h.thread
    left join split s on s.thread = h.thread
    order by h.posts desc, coalesce(1 - s.biggest::numeric / nullif(s.total, 0), 0) desc, tl.id
    limit threads_cap
  ),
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
  ),
  quoted as (
    select w.character as q_from, tgt.character as q_to, count(*) as n
    from w join acts_public tgt on tgt.id = w.target_act_id
    where tgt.kind = 'post' and tgt.character is not null and tgt.character <> w.character
    group by w.character, tgt.character
    order by count(*) desc, w.character, tgt.character
    limit short_cap
  ),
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
  excerpted as (
    select w.id as act, w.thread, w.character, coalesce(sum(t.count), 0)::integer as reactions, w.excerpt, w.cut, w.created_at
    from w left join reaction_tallies_open t on t.act = w.id
    group by w.id, w.thread, w.character, w.excerpt, w.cut, w.created_at
    order by coalesce(sum(t.count), 0) desc, w.created_at desc, w.id
    limit top_cap
  ),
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
  ),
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
  ),
  -- The conversations (0415): a persona's turns in one thread over the window, from pool_turns, each turn's post read through acts_public (a removed post is not a turn the digest shows) and its reactions the public
  -- total, as an excerpt's are. Ranked by the reactions, then the turns, then the thread and persona; cut to the setting. The persona is read through characters_public, so one that never debuted is not listed.
  turn_r as (
    select t.id as turn, t.thread, t.staff, t.at, t.post_act, t.quoting,
           (select coalesce(sum(rt.count), 0)::integer from reaction_tallies_open rt where rt.act = t.post_act) as reactions
    from pool_turns t join acts_public pa on pa.id = t.post_act
    -- `day` is the UTC day of the session a turn belongs to, which began no later than the turn; the day bounds (a day wider before, for a session that ran past midnight) let the (day) index serve the read, the `at` bounds make it exact.
    where t.day >= (since at time zone 'UTC')::date - 1 and t.day <= (until at time zone 'UTC')::date and t.at >= since and t.at < until
  ),
  conv as (
    select g.thread, g.staff, g.turns, g.reactions, left(tl.title, 120) as title, cp.id as persona
    from (select tr.thread, tr.staff, count(*)::integer as turns, sum(tr.reactions)::integer as reactions from turn_r tr group by tr.thread, tr.staff) g
    join thread_list tl on tl.id = g.thread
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
      join acts_public r on r.id = pan.reply
      join characters_public cp on cp.id = r.character
      group by c.thread, c.staff, r.character, cp.name
    ) x
    where x.rn <= 8
  ),
  -- The hottest exchange: the turn the crowd reacted to most (the later one on a tie) and the reply it quoted, each cut to the excerpt setting.
  conv_best as (
    select distinct on (c.thread, c.staff) c.thread, c.staff, pa.id as turn_act, q.id as reply_act, q.thread as reply_thread,
           left(pa.current_payload ->> 'body', chars) as turn_text, coalesce(length(pa.current_payload ->> 'body') > chars, false) as turn_cut,
           q.character as reply_by, left(q.current_payload ->> 'body', chars) as reply_text, coalesce(length(q.current_payload ->> 'body') > chars, false) as reply_cut
    from conv c
    join turn_r tr on tr.thread = c.thread and tr.staff = c.staff
    join acts_public pa on pa.id = tr.post_act
    join acts_public q on q.id = tr.quoting and q.character is not null
    order by c.thread, c.staff, tr.reactions desc, tr.at desc, tr.turn desc
  ),
  -- Everything below is 0433. The posts the digest shows (the top posts, both sides of each exchange, the Boss's reacted posts, the polls' posts and the plays'), each with its thread.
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
  play_v as (
    select pr.play, pr.post, pr.drawn, pr.played_at, pr.card, pr.made_at, pr.caster, pr.config, pr.state, pr.words, pr.covered, ap.thread, ap.seq, left(tl.title, 120) as title
    from digest_plays(since, until, plays_cap) pr
    cross join lateral (select x.thread, x.seq from acts_public x where x.id = pr.post and x.hidden is not true and x.kind in ('post', 'spin') offset 0) ap
    cross join lateral (select l.title from thread_list l where l.id = ap.thread offset 0) tl
  ),
  shown_ids as (
    select e.act, e.thread from excerpted e
    union select b.turn_act, b.thread from conv_best b
    union select b.reply_act, b.reply_thread from conv_best b
    union select bt.act, bt.thread from boss_tally bt
    union select p.post, p.thread from poll_v p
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
  ),
  spin_v as (
    select tl.id as thread, left(tl.title, 120) as title, tl.replies, tl.created_at,
           jsonb_build_object('kind', o.kind, 'place', tl.origin_place, 'at', o.made_at, 'spunAt', tl.created_at, 'moment', o.kind in ('card', 'set', 'spring'), 'post', null) as origin
    from digest_spins(since, until, spins_cap) sp
    cross join lateral (select l.id, l.title, l.replies, l.created_at, l.origin_act_id, l.origin_place from thread_list l where l.id = sp.thread offset 0) tl
    cross join lateral digest_origin(tl.origin_act_id) o
  ),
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
  ),
  named as (
    select q_from as id from quoted union select q_to from quoted union select character from stand union select character from excerpted
    union select character from met_top
    union select persona from conv union select character from conv_with union select reply_by from conv_best
  )
  select jsonb_build_object(
    'since', since,
    'until', until,
    'threads', coalesce((select jsonb_agg(jsonb_build_object('thread', h.thread, 'title', h.title, 'board', (select bn.name from boards_now bn where bn.id = h.board_id), 'posts', h.posts,
                          'heat', h.heat, 'controversy', h.controversy, 'length', h.length)
                         order by h.posts desc, h.controversy desc, h.thread) from hot h), '[]'::jsonb),
    'boards', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'premise', l.premise, 'posts', l.n) order by l.rn) from board_lines l), '[]'::jsonb),
    'boardDays', board_days,
    'standings', coalesce((select jsonb_agg(jsonb_build_object('rank', s.rank, 'character', s.character, 'amount', s.amount) order by s.rank) from stand s), '[]'::jsonb),
    'moves', coalesce((select jsonb_agg(jsonb_build_object('act', m.act, 'kind', m.payload ->> 'kind', 'params', m.payload -> 'params',
                          'demand', m.payload -> 'demand', 'expiresAt', m.payload -> 'expires_at', 'landedAt', m.landed_at,
                          'progress', case when m.state = 'held' then null else demand_progress_or_error(m.act) end, 'ended', m.ended, 'state', m.state)
                          || case when m.state = 'held' then jsonb_build_object('heldAt', m.held_at, 'why', m.why) else '{}'::jsonb end
                          || case when m.state = 'ended' and m.ended ->> 'why' = 'met'
                                  then jsonb_build_object('metBy', coalesce((select jsonb_agg(t.character order by t.rank) from met_top t where t.act = m.act), '[]'::jsonb))
                                  else '{}'::jsonb end
                          order by m.grp, m.sort_at desc, m.act) from moved m), '[]'::jsonb),
    'quotes', coalesce((select jsonb_agg(jsonb_build_object('from', q.q_from, 'to', q.q_to, 'count', q.n) order by q.n desc, q.q_from, q.q_to) from quoted q), '[]'::jsonb),
    'bossReactions', coalesce((select jsonb_agg(jsonb_build_object('act', bt.act, 'thread', bt.thread, 'total', bt.total, 'tally', bt.tally)
                                                     || case when bt.has_body then jsonb_build_object('text', bt.excerpt, 'cut', bt.cut) else '{}'::jsonb end
                                                     || coalesce((select sb.j from see_by sb) -> bt.act::text, '{}'::jsonb)
                                                     order by bt.total desc, bt.act) from boss_tally bt), '[]'::jsonb),
    'excerpts', coalesce((select jsonb_agg(jsonb_build_object('act', e.act, 'thread', e.thread, 'character', e.character, 'reactions', e.reactions, 'text', e.excerpt, 'cut', e.cut)
                          || coalesce((select sb.j from see_by sb) -> e.act::text, '{}'::jsonb)
                          || coalesce((select jsonb_build_object('poll', jsonb_build_object('question', p.payload ->> 'question',
                                         'options', (select coalesce(jsonb_agg(jsonb_build_object('text', o.t, 'count', coalesce(c.counts[o.n::integer], 0)) order by o.n), '[]'::jsonb)
                                                     from jsonb_array_elements_text(p.payload -> 'options') with ordinality o(t, n)),
                                         'closed', c.closed))
                                       from (select a.id, a.payload from acts_public a where a.kind = 'poll' and a.target_act_id = e.act order by a.created_at desc, a.id desc limit 1) p
                                       join poll_counts c on c.poll = p.id), '{}'::jsonb)
                          order by e.reactions desc, e.created_at desc, e.act) from excerpted e), '[]'::jsonb),
    'conversations', coalesce((select jsonb_agg(jsonb_build_object('thread', c.thread, 'title', c.title, 'persona', jsonb_build_object('staff', c.staff, 'character', c.persona),
                          'with', coalesce((select jsonb_agg(jsonb_build_object('id', w.character, 'name', w.name) order by w.name, w.character) from conv_with w where w.thread = c.thread and w.staff = c.staff), '[]'::jsonb),
                          'turns', c.turns, 'reactions', c.reactions,
                          'exchange', (select jsonb_build_object('text', b.turn_text, 'cut', b.turn_cut, 'reply', jsonb_build_object('character', b.reply_by, 'text', b.reply_text, 'cut', b.reply_cut)
                                                                                 || coalesce((select sb.j from see_by sb) -> b.reply_act::text, '{}'::jsonb))
                                              || coalesce((select sb.j from see_by sb) -> b.turn_act::text, '{}'::jsonb)
                                       from conv_best b where b.thread = c.thread and b.staff = c.staff))
                          order by c.reactions desc, c.turns desc, c.thread, c.staff) from conv c), '[]'::jsonb),
    'polls', coalesce((select jsonb_agg(jsonb_build_object('poll', p.poll, 'post', p.post, 'thread', p.thread, 'title', p.title, 'board', (select bn.name from boards_now bn where bn.id = p.board_id),
                          'seq', p.seq, 'extras', (select x.j from ex_by x) -> p.post::text) order by p.voters desc, p.created_at desc, p.poll) from poll_v p), '[]'::jsonb),
    'spins', coalesce((select jsonb_agg(jsonb_build_object('thread', s.thread, 'title', s.title, 'origin', s.origin) order by s.replies desc, s.created_at desc, s.thread) from spin_v s), '[]'::jsonb),
    'plays', coalesce((select jsonb_agg(jsonb_build_object('play', p.play, 'card', p.card, 'at', p.made_at, 'by', p.caster, 'config', p.config, 'state', p.state, 'text', p.words, 'covered', p.covered,
                          'post', p.post, 'thread', p.thread, 'title', p.title, 'seq', p.seq) order by p.drawn desc, p.played_at desc, p.play desc) from play_v p), '[]'::jsonb),
    'standouts', jsonb_build_object('days', stand_days,
      'cards', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'name', s.name, 'count', s.n) order by s.n desc, s.name, s.character) from so s where s.category = 'cards'), '[]'::jsonb),
      'received', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'name', s.name, 'count', s.n) order by s.n desc, s.name, s.character) from so s where s.category = 'received'), '[]'::jsonb),
      'polls', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'name', s.name, 'count', s.n) order by s.n desc, s.name, s.character) from so s where s.category = 'polls'), '[]'::jsonb),
      'ballots', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'name', s.name, 'count', s.n) order by s.n desc, s.name, s.character) from so s where s.category = 'ballots'), '[]'::jsonb),
      'spun', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'name', s.name, 'count', s.n) order by s.n desc, s.name, s.character) from so s where s.category = 'spun'), '[]'::jsonb),
      'exchanges', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'name', s.name, 'count', s.n) order by s.n desc, s.name, s.character) from so s where s.category = 'exchanges'), '[]'::jsonb)),
    'requests', requests_waiting(req_most),
    'requestsWaiting', requests_waiting_total(),
    'characters', coalesce((select jsonb_agg(jsonb_build_object('id', cp.id, 'name', cp.name, 'staff', cp.staff is not null and cp.office is distinct from 'anonymous',
                                                                'pronouns', (select p.pronouns from character_profiles p where p.character = cp.id),
                                                                'fields', coalesce((select jsonb_object_agg(f.field, left(f.value, 400)) from character_profile_fields f where f."character" = cp.id and f.field = any (model_fields)), '{}'::jsonb)) order by cp.id)
                            from characters_public cp where cp.id in (select id from named)), '[]'::jsonb)
  ) into result;
  return result;
end $$;

alter function system_digest(timestamptz, timestamptz) owner to kayfabb_digest;
revoke create on schema public from kayfabb_digest;
revoke execute on function system_digest(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function system_digest(timestamptz, timestamptz) to service_role;

-- The same `fields` in the characters the digest's parts named (0464): digest_characters(ids) answers what system_digest's `characters` does, so the two agree (0464's test compares them). The ids come
-- from the caller and an id that is no public character's is answered as one that is no one's; the fields are read for the ids given only.
create or replace function digest_characters(ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  model_fields text[] := '{}';
begin
  begin
    model_fields := coalesce((select (array_agg(x.k order by x.n))[1:6] from (select e ->> 'key' as k, n from jsonb_array_elements(setting('profileFields')) with ordinality as t(e, n) where e ->> 'modelReads' = 'true') x), '{}');
  exception when sqlstate 'P0002' then model_fields := '{}';
  end;
  return coalesce((select jsonb_agg(jsonb_build_object('id', cp.id, 'name', cp.name, 'staff', cp.staff is not null and cp.office is distinct from 'anonymous',
                                                       'pronouns', (select p.pronouns from character_profiles p where p.character = cp.id),
                                                       'fields', coalesce((select jsonb_object_agg(f.field, left(f.value, 400)) from character_profile_fields f where f."character" = cp.id and f.field = any (model_fields)), '{}'::jsonb)) order by cp.id)
                   from characters_public cp where cp.id = any (digest_characters.ids)), '[]'::jsonb);
end $$;
alter function digest_characters(uuid[]) owner to kayfabb_digest;
revoke execute on function digest_characters(uuid[]) from public, anon, authenticated;
grant execute on function digest_characters(uuid[]) to service_role;
