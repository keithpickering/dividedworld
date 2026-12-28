-- The staff's post counts (supabase/migrations/0760_post_counts.sql; docs/plans/2026-12-28-post-counts-plan.md, Task 1). The builder's own tests, beside the acceptance files.
--
--  1. Cost and plans at 20,000 planted posts (1 in 100 hidden), analyzed: site_activity, digest_boards and handoff_facts make no sequential scan of acts, and each reads at most `page_cap` pages. First in the file, so that
--     the bodies before 0760 are red on it. The season and the 21 days are a part of the log, as on an instance that has a past.
--  2. The three answer what their bodies before 0760 answered (kept below under pg_temp.old_*), over hidden, shown again, hidden until edited and then edited, veiled and moved posts, at the edges of a window, a UTC day and
--     a season; and hidden_posts_between and posts_by_board answer what acts_public says.
--  3. Who may call the two new functions, that they are definers with a pinned search path, what posts_by_board answers, and that digest_boards is still the digest role's.

create function pg_temp.old_site_activity(since timestamp with time zone, until timestamp with time zone, season_start timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET jit TO 'off'
AS $function$
declare
  posts integer;
  med numeric;
  s timestamp := old_site_activity.season_start at time zone 'UTC';
  first_day timestamp;
  stop_day timestamp := date_trunc('day', old_site_activity.until at time zone 'UTC');
begin
  if old_site_activity.since is null or old_site_activity.until is null or old_site_activity.until <= old_site_activity.since or old_site_activity.season_start is null then
    raise exception 'activity covers a window that ends after it starts, in a season that has begun' using errcode = '22023';
  end if;
  first_day := case when date_trunc('day', s) = s then s else date_trunc('day', s) + interval '1 day' end;
  -- One scan of the public posts from the earlier of the window's start and the first whole day to `until`; the window's count and the days' counts are both read from it.
  with seen as materialized (
    select p.created_at from acts p
    cross join lateral (select a.id from acts_public a where a.id = p.id and a.hidden is not true offset 0) v
    where p.kind = 'post' and p.created_at >= least(old_site_activity.since, first_day at time zone 'UTC') and p.created_at < old_site_activity.until
  ),
  per_day as (
    select date_trunc('day', x.created_at at time zone 'UTC') as day, count(*) as n from seen x
    where x.created_at >= (first_day at time zone 'UTC') and x.created_at < (stop_day at time zone 'UTC') group by 1
  )
  select (select count(*)::integer from seen x where x.created_at >= old_site_activity.since),
         case when first_day < stop_day then
           coalesce((select percentile_cont(0.5) within group (order by coalesce(c.n, 0))::numeric
                     from generate_series(first_day, stop_day - interval '1 day', interval '1 day') d(day) left join per_day c on c.day = d.day), 0)
         else 0 end
  into posts, med;
  return jsonb_build_object('posts', posts, 'medianDay', med);
end $function$;

create function pg_temp.old_digest_boards(since timestamp with time zone, until timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET jit TO 'off'
AS $function$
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
end $function$;

create function pg_temp.old_handoff_facts(in_season bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with
  s as (select x.starts_at, coalesce(x.ends_at, 'infinity'::timestamptz) as ends_at from seasons x where x.id = old_handoff_facts.in_season),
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
    select tl.board, count(*)::integer as n
    from acts_public p join threads tl on tl.id = p.thread, s
    where p.kind = 'post' and p.character is not null and p.created_at >= s.starts_at and p.created_at <= s.ends_at
    group by tl.board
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
      from arc_beat_events v where v.season = old_handoff_facts.in_season and v.event = 'played'), '[]'::jsonb),
    'moves', coalesce((select jsonb_agg(jsonb_build_object('act', f.id, 'kind', f.payload ->> 'kind', 'params', f.payload -> 'params', 'landedAt', f.created_at,
        'expiresAt', f.payload -> 'expires_at', 'by', coalesce(f.by_name, ''), 'boardName', f.board_name) order by f.created_at, f.id) from in_force f), '[]'::jsonb),
    'busiest', coalesce((select jsonb_agg(jsonb_build_object('board', r.id, 'name', r.name, 'posts', r.n) order by r.rn) from ranked r where r.rn <= 5), '[]'::jsonb),
    'quietest', coalesce((select jsonb_agg(jsonb_build_object('board', r.id, 'name', r.name, 'posts', r.n) order by r.rn desc) from ranked r where r.rn > 5 and r.rn > r.total - 5), '[]'::jsonb))
$function$;

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.board(of_slug text) returns uuid language sql as $$ select id from boards where slug = of_slug $$;
create function pg_temp.thread(on_slug text) returns uuid language sql as $$
  insert into threads (board, title) values (pg_temp.board(on_slug), 'Thread ' || gen_random_uuid()) returning id
$$;
create function pg_temp.posts(by_c uuid, in_thread uuid, n integer, at timestamptz) returns void language plpgsql as $$
begin
  for i in 1..n loop perform tests.post(by_c, in_thread, 'Post ' || i, at); end loop;
end $$;
create function pg_temp.decide(version uuid, outcome text, at timestamptz) returns void language sql as $$
  insert into conduct_decisions (version_act, admin, outcome, note, at)
  values (version, (select id from auth.users where email = 'pc-admin@test.invalid'), outcome, 'test', at)
$$;
create function pg_temp.edit(by_c uuid, in_thread uuid, post uuid, at timestamptz) returns uuid language sql as $$
  select tests.act(by_c, 'edit', in_thread, jsonb_build_object('body', 'Edited.'), post, at)
$$;

-- What acts_public says is hidden, and what it counts by board, in [a, b): the reference the two new functions are held to.
create function pg_temp.hidden_as_shown(a timestamptz, b timestamptz) returns uuid[] language sql as $$
  select coalesce(array_agg(p.id order by p.id), '{}') from acts_public p where p.kind = 'post' and p.hidden and p.created_at >= a and p.created_at < b
$$;
create function pg_temp.hidden_found(a timestamptz, b timestamptz) returns uuid[] language plpgsql as $$
begin
  return (select coalesce(array_agg(h.post order by h.post), '{}') from hidden_posts_between(a, b) h);
end $$;
create function pg_temp.boards_as_shown(a timestamptz, b timestamptz) returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(x.board, x.n), '{}') from (select t.board, count(*) as n from acts_public p join threads t on t.id = p.thread where p.kind = 'post' and p.created_at >= a and p.created_at < b group by t.board) x
$$;
create function pg_temp.boards_found(a timestamptz, b timestamptz) returns jsonb language plpgsql as $$
begin
  return (select coalesce(jsonb_object_agg(x.board, x.posts), '{}') from posts_by_board(a, b) x);
end $$;

-- ---------------------------------------------------------------------------------------------------- cost and plans ----
do $$
declare
  -- The most pages a call may read at 20,000 posts; the bodies before 0760 read 30,440 (site_activity), 3,900 (digest_boards) and 7,958 (handoff_facts).
  page_cap constant bigint := 3000;
  today timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  season_at timestamptz;
  acct uuid;
  author uuid;
  adm uuid;
  made uuid;
  b uuid;
  in_threads uuid[] := '{}';
  season bigint;
  calls text[];
  call text;
  j json;
  pages bigint;
  before bigint;
  after bigint;
  said text := '';
begin
  season_at := today - interval '40 days';
  perform set_config('jit', 'off', true);
  perform set_config('max_parallel_workers_per_gather', '0', true);
  begin
    update seasons set starts_at = season_at where ends_at is null returning id into season;
    acct := tests.account('pc-scale'); author := tests.character(acct, 'Pc Scale');
    adm := tests.account('pc-scale-admin'); insert into admins (account) values (adm);
    for i in 1..4 loop
      insert into boards (slug, name) values ('pc-scale-' || i, 'Pc Scale ' || i) returning id into b;
      for k in 1..10 loop
        insert into threads (board, title) values (b, 'Pc scale ' || i || ' ' || k) returning id into made;
        in_threads := in_threads || made;
      end loop;
    end loop;
    alter table acts disable trigger user;
    -- 50 posts a day over 400 days, in time order: the season's are 2,000.
    insert into acts (character, kind, thread, seq, payload, created_at)
    select author, 'post', in_threads[g % 40 + 1], g / 40 + 1, jsonb_build_object('body', 'Post ' || g), today - interval '400 days' + g * (interval '400 days' / 20000)
    from generate_series(0, 19999) g order by g;
    alter table acts enable trigger user;
    insert into conduct_decisions (version_act, admin, outcome, note, at)
    select a.id, adm, 'hide', 'x', a.created_at + interval '1 hour' from acts a where a.character = author and a.kind = 'post' and a.seq % 100 = 0;
    analyze acts; analyze threads; analyze boards; analyze conduct_decisions;

    calls := array[format('select site_activity(%L, %L, %L)', season_at, today, season_at), format('select digest_boards(%L, %L)', today - interval '1 day', today), format('select handoff_facts(%s)', season)];
    foreach call in array calls loop
      execute call;
      select x.seq_scan into before from pg_stat_xact_user_tables x where x.relname = 'acts';
      execute 'explain (analyze, buffers, format json) ' || call into j;
      select x.seq_scan into after from pg_stat_xact_user_tables x where x.relname = 'acts';
      pages := (j -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (j -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
      if after > before then said := said || format(' %s reads acts by a sequential scan (%s).', split_part(call, '(', 1), after - before); end if;
      if pages > page_cap then said := said || format(' %s reads %s pages.', split_part(call, '(', 1), pages); end if;
    end loop;
    raise exception using errcode = 'PC001', message = 'take the posts back';
  exception when sqlstate 'PC001' then
    null;
  end;
  if said <> '' then raise exception 'at 20,000 posts:%', said; end if;
end $$;

-- ------------------------------------------------------------------------------------------------ what is counted ----
do $$
declare
  today timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  us constant interval := interval '1 microsecond';
  day constant interval := interval '24 hours';
  m timestamptz;    -- hidden, veiled and moved posts
  h timestamptz;    -- the decision margin
  s timestamptz;    -- a season's edges
  d timestamptz;    -- the digest's edges
  a timestamptz;    -- the site's days
  season_m bigint;
  season_s bigint;
  season_open bigint;
  acct uuid;
  author uuid;
  other uuid;
  t uuid;
  moved uuid;
  p uuid;
  e uuid;
  e2 uuid;
  play uuid;
  at_post timestamptz;
  u timestamptz;
  want uuid[] := '{}';    -- the posts of stretch M that are hidden
  seen uuid[] := '{}';    -- and those that are not
  margin uuid[] := '{}';
  r jsonb;
  x record;
  since timestamptz;
  until timestamptz;
begin
  m := today - interval '500 days';
  h := today - interval '400 days' + interval '12 hours';
  s := today - interval '300 days';
  d := today - interval '200 days';
  a := today - interval '100 days';
  insert into admins (account) values (tests.account('pc-admin'));
  acct := tests.account('pc-author');
  author := tests.character(acct, 'Pc Author');
  other := tests.character(tests.account('pc-other'), 'Pc Other');
  update seasons set starts_at = m, ends_at = m + 10 * day where ends_at is null returning id into season_m;
  insert into seasons (number, starts_at, ends_at) values (2, s, s + 10 * day) returning id into season_s;
  insert into seasons (number, starts_at) values (3, today - interval '30 days') returning id into season_open;
  insert into boards (slug, name, description) values ('pc-a', 'Pc A', 'a'), ('pc-from', 'Pc From', 'f'), ('pc-to', 'Pc To', 't'), ('pc-s', 'Pc S', 's'), ('pc-d', 'Pc D', 'd'), ('pc-o', 'Pc O', 'o'), ('pc-site', 'Pc Site', 'x');

  -- ---- Stretch M. ----
  at_post := m + 2 * day;
  t := pg_temp.thread('pc-a');
  seen := seen || tests.post(author, t, 'Plain.', at_post);
  p := tests.post(author, t, 'Hidden.', at_post); perform pg_temp.decide(p, 'hide', at_post + 3 * day); want := want || p;
  p := tests.post(author, t, 'Shown again.', at_post); perform pg_temp.decide(p, 'hide', at_post + interval '1 hour'); perform pg_temp.decide(p, 'unhide', at_post + interval '2 hours'); seen := seen || p;
  p := tests.post(author, t, 'Approved.', at_post); perform pg_temp.decide(p, 'hide', at_post + interval '1 hour'); perform pg_temp.decide(p, 'approve', at_post + interval '2 hours'); seen := seen || p;
  p := tests.post(author, t, 'Waiting for an edit.', at_post); perform pg_temp.decide(p, 'hideUntilEdited', at_post + interval '1 hour'); want := want || p;
  p := tests.post(author, t, 'Edited after.', at_post); perform pg_temp.decide(p, 'hideUntilEdited', at_post + interval '1 hour'); perform pg_temp.edit(author, t, p, at_post + interval '2 hours'); seen := seen || p;
  p := tests.post(author, t, 'Edited, then the edit hidden.', at_post); e := pg_temp.edit(author, t, p, at_post + interval '1 hour'); perform pg_temp.decide(e, 'hideUntilEdited', at_post + interval '2 hours'); want := want || p;
  p := tests.post(author, t, 'Hidden outright then edited.', at_post); perform pg_temp.decide(p, 'hide', at_post + interval '1 hour'); perform pg_temp.edit(author, t, p, at_post + interval '2 hours'); want := want || p;
  p := tests.post(author, t, 'An older version hidden after an edit.', at_post); perform pg_temp.edit(author, t, p, at_post + interval '1 hour'); perform pg_temp.decide(p, 'hide', at_post + interval '2 hours'); seen := seen || p;
  p := tests.post(author, t, 'Hidden twice.', at_post); perform pg_temp.decide(p, 'hideUntilEdited', at_post + interval '1 hour'); perform pg_temp.decide(p, 'hide', at_post + interval '2 hours'); want := want || p;
  -- Two edits at one instant: the newest is the greater id, as acts_public has it.
  p := tests.post(author, t, 'Tie, newest hidden.', at_post);
  e := pg_temp.edit(author, t, p, at_post + interval '1 hour'); e2 := pg_temp.edit(author, t, p, at_post + interval '1 hour');
  perform pg_temp.decide(greatest(e, e2), 'hide', at_post + interval '2 hours'); want := want || p;
  p := tests.post(author, t, 'Tie, older hidden.', at_post);
  e := pg_temp.edit(author, t, p, at_post + interval '1 hour'); e2 := pg_temp.edit(author, t, p, at_post + interval '1 hour');
  perform pg_temp.decide(least(e, e2), 'hide', at_post + interval '2 hours'); seen := seen || p;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Pc Nobody', 'pc-nobody', 'anonymous', now());
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('pc-veil', 'Pc Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  for i in 1..2 loop
    p := tests.post(author, t, 'Veiled.', at_post);
    play := tests.act(other, 'card', t, jsonb_build_object('card', 'pc-veil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), p, at_post + interval '1 hour');
    insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', author, now() + interval '1 day');
    if i = 2 then perform pg_temp.decide(p, 'hide', at_post + interval '2 hours'); want := want || p; else seen := seen || p; end if;
  end loop;
  -- A thread of two posts moved to another board.
  moved := pg_temp.thread('pc-from');
  perform pg_temp.posts(author, moved, 2, at_post);
  alter table threads disable trigger threads_board_by_rebuild;
  update threads set board = pg_temp.board('pc-to') where id = moved;
  alter table threads enable always trigger threads_board_by_rebuild;

  -- ---- The margin: posts at `h`, decisions dated a minute and 23 hours before them, and one dated as a day earlier still. ----
  t := pg_temp.thread('pc-a');
  p := tests.post(author, t, 'Decided a minute early.', h); perform pg_temp.decide(p, 'hide', h - interval '1 minute'); margin := margin || p;
  p := tests.post(author, t, 'Decided 23 hours early.', h); perform pg_temp.decide(p, 'hide', h - interval '23 hours'); margin := margin || p;
  p := tests.post(author, t, 'Decided early and until edited.', h); perform pg_temp.decide(p, 'hideUntilEdited', h - interval '23 hours'); margin := margin || p;

  -- ---- A season's edges. ----
  t := pg_temp.thread('pc-s');
  perform pg_temp.posts(author, t, 2, s - us);
  perform pg_temp.posts(author, t, 1, s);
  perform pg_temp.posts(author, t, 1, s + 5 * day);
  perform pg_temp.posts(author, t, 1, s + 10 * day);
  p := tests.post(author, t, 'Hidden at the end.', s + 10 * day); perform pg_temp.decide(p, 'hide', s + 11 * day);
  perform pg_temp.posts(author, t, 4, s + 10 * day + us);
  t := pg_temp.thread('pc-o');
  perform pg_temp.posts(author, t, 3, today - interval '30 days' - us);
  perform pg_temp.posts(author, t, 1, today - interval '30 days');
  perform pg_temp.posts(author, t, 1, now() + 2 * day);

  -- ---- The digest's window, [until - 21 days, until). ----
  u := d + 30 * day + interval '12 hours';
  t := pg_temp.thread('pc-d');
  perform pg_temp.posts(author, t, 5, u - 21 * day - us);
  perform pg_temp.posts(author, t, 1, u - 21 * day);
  perform pg_temp.posts(author, t, 1, u - us);
  perform pg_temp.posts(author, t, 3, u);

  -- ---- The site's days. The season starts an hour into day 0, so day 1 is the first whole one. ----
  t := pg_temp.thread('pc-site');
  perform pg_temp.posts(author, t, 3, a + day - us);                         -- day 0
  perform pg_temp.posts(author, t, 1, a + day);                              -- day 1: 3
  perform pg_temp.posts(author, t, 1, a + day + interval '12 hours');
  perform pg_temp.posts(author, t, 1, a + 2 * day - us);
  perform pg_temp.posts(author, t, 1, a + 2 * day);                          -- day 2: 2
  perform pg_temp.posts(author, t, 1, a + 3 * day - us);
  perform pg_temp.posts(author, t, 1, a + 3 * day);                          -- day 3: 5
  perform pg_temp.posts(author, t, 4, a + 3 * day + interval '12 hours');
  perform pg_temp.posts(author, t, 2, a + 5 * day + interval '1 hour');      -- day 4 is empty; day 5: 2, and 3 hidden
  for i in 1..3 loop
    p := tests.post(author, t, 'Hidden ' || i, a + 5 * day + interval '2 hours');
    perform pg_temp.decide(p, 'hide', a + 5 * day + interval '3 hours');
  end loop;
  perform pg_temp.decide(p, 'hide', a + 5 * day + interval '4 hours');                     -- one of them decided twice: taken off once
  p := tests.post(author, t, 'Hidden at until.', a + 6 * day + interval '12 hours'); perform pg_temp.decide(p, 'hide', a + 6 * day + interval '13 hours');
  perform pg_temp.posts(author, t, 1, a + 6 * day + interval '12 hours' - us);  -- the day of `until`
  perform pg_temp.posts(author, t, 1, a + 6 * day + interval '12 hours');      -- at `until`: not counted

  -- ---- The answers, as numbers. ----
  r := site_activity(a + 3 * day, a + 6 * day + interval '12 hours', a + interval '1 hour');
  perform pg_temp.expect(r = '{"posts": 8, "medianDay": 2}', 'site_activity, the window from day 3 (8, 2): ' || r::text);
  r := site_activity(a, a + 6 * day + interval '12 hours', a + interval '1 hour');
  perform pg_temp.expect(r = '{"posts": 16, "medianDay": 2}', 'site_activity, a window from before the first whole day (16, 2): ' || r::text);
  r := site_activity(a + 5 * day, a + 6 * day + interval '12 hours', a + interval '1 hour');
  perform pg_temp.expect(r = '{"posts": 3, "medianDay": 2}', 'site_activity, a window after the first whole day (3, 2): ' || r::text);
  r := site_activity(a + 3 * day, a + 3 * day + interval '13 hours', a + 3 * day + interval '1 hour');
  perform pg_temp.expect(r = '{"posts": 5, "medianDay": 0}', 'site_activity, no whole day (5, 0): ' || r::text);
  r := site_activity(h, h + day, h);
  perform pg_temp.expect(r = '{"posts": 0, "medianDay": 0}', 'site_activity counts a post hidden by a decision dated before it: ' || r::text);
  r := digest_boards(u - day, u);
  perform pg_temp.expect((select (y ->> 'posts')::integer from jsonb_array_elements(r -> 'list') y where (y ->> 'id')::uuid = pg_temp.board('pc-d')) = 2, 'digest_boards, [until - 21 days, until): ' || r::text);
  r := handoff_facts(season_s);
  perform pg_temp.expect((select (y ->> 'posts')::integer from jsonb_array_elements(r -> 'busiest') y where (y ->> 'board')::uuid = pg_temp.board('pc-s')) = 4, 'handoff_facts, both ends of a season, hidden or not: ' || r::text);
  r := handoff_facts(season_open);
  perform pg_temp.expect((select (y ->> 'posts')::integer from jsonb_array_elements(r -> 'busiest') y where (y ->> 'board')::uuid = pg_temp.board('pc-o')) = 2, 'handoff_facts, an open season: ' || r::text);
  r := handoff_facts(season_m);
  perform pg_temp.expect((select (y ->> 'posts')::integer from jsonb_array_elements(r -> 'busiest') y where (y ->> 'board')::uuid = pg_temp.board('pc-to')) = 2, 'handoff_facts, a moved thread: ' || r::text);

  -- ---- The three answer as their old bodies did. ----
  for x in select * from (values
      (m, m + 10 * day, m), (m + 2 * day, m + 2 * day + us, m), (m + 2 * day - us, m + 2 * day, m),
      (h, h + day, h), (h - day, h + day, h - 3 * day),
      (a + 3 * day, a + 6 * day + interval '12 hours', a + interval '1 hour'), (a, a + 6 * day + interval '12 hours', a + interval '1 hour'),
      (a + day, a + 5 * day + interval '2 hours', a + day), (a + day - us, a + 2 * day, a), (a + 2 * day - us, a + 3 * day, a + day),
      (a + 3 * day, a + 3 * day + interval '13 hours', a + 3 * day + interval '1 hour'), (a + 4 * day, a + 5 * day, a), (a + 5 * day + interval '2 hours', a + 7 * day, a),
      (a - 5 * day, a + 7 * day, a - day)) v(since, until, season_start)
  loop
    perform pg_temp.expect(site_activity(x.since, x.until, x.season_start) = pg_temp.old_site_activity(x.since, x.until, x.season_start),
      format('site_activity %s %s %s: new %s, old %s', x.since, x.until, x.season_start, site_activity(x.since, x.until, x.season_start), pg_temp.old_site_activity(x.since, x.until, x.season_start)));
  end loop;
  for x in select * from (values (m, m + 10 * day), (m + day, m + 3 * day), (u - day, u), (u - 2 * day, u - us), (u - day, u + us), (h - day, h + day), (s - day, s + 11 * day), (today - day, today)) v(since, until)
  loop
    perform pg_temp.expect(digest_boards(x.since, x.until) = pg_temp.old_digest_boards(x.since, x.until),
      format('digest_boards %s %s: new %s, old %s', x.since, x.until, digest_boards(x.since, x.until), pg_temp.old_digest_boards(x.since, x.until)));
  end loop;
  for x in select id from seasons order by id loop
    perform pg_temp.expect(handoff_facts(x.id) = pg_temp.old_handoff_facts(x.id), format('handoff_facts %s: new %s, old %s', x.id, handoff_facts(x.id), pg_temp.old_handoff_facts(x.id)));
  end loop;
  perform pg_temp.expect(handoff_facts(-1) = pg_temp.old_handoff_facts(-1), 'handoff_facts, a season that does not exist: ' || handoff_facts(-1)::text);

  -- ---- The two helpers. ----
  perform pg_temp.expect(pg_temp.hidden_found(m, m + 10 * day) = (select array_agg(i order by i) from unnest(want) i), format('hidden_posts_between, stretch M: %s', pg_temp.hidden_found(m, m + 10 * day)));
  perform pg_temp.expect(not (pg_temp.hidden_found(m, m + 10 * day) && seen), 'hidden_posts_between lists a post that is shown');
  perform pg_temp.expect(pg_temp.hidden_found(h, h + us) = (select array_agg(i order by i) from unnest(margin) i), format('hidden_posts_between misses a decision dated before its post: %s', pg_temp.hidden_found(h, h + us)));
  perform pg_temp.expect(pg_temp.hidden_found(h - us, h) = '{}', 'hidden_posts_between takes the post at `until`');
  perform pg_temp.expect((select bool_and(z.at = (select c.created_at from acts c where c.id = z.post)) from hidden_posts_between(m, today) z), 'hidden_posts_between answers another time than the post''s');
  for x in select * from (values (m, m + 10 * day), (m + 2 * day, m + 2 * day + us), (m + 2 * day - us, m + 2 * day), (h, h + us), (a, a + 6 * day + interval '12 hours'), (a + 5 * day, a + 5 * day + interval '2 hours'),
      (s + 10 * day, s + 10 * day + us), (today - 600 * day, today)) v(since, until)
  loop
    perform pg_temp.expect(pg_temp.hidden_found(x.since, x.until) = pg_temp.hidden_as_shown(x.since, x.until), format('hidden_posts_between %s %s: %s, shown %s', x.since, x.until, pg_temp.hidden_found(x.since, x.until), pg_temp.hidden_as_shown(x.since, x.until)));
  end loop;
  for x in select * from (values (m + 2 * day, m + 2 * day + us), (m + 2 * day - us, m + 2 * day), (u - 21 * day, u), (u - 21 * day - us, u - us), (s, s + 10 * day), (s, s + 10 * day + us), (a + 3 * day, a + 6 * day + interval '12 hours'), (today - 600 * day, today + 9 * day)) v(since, until)
  loop
    perform pg_temp.expect(pg_temp.boards_found(x.since, x.until) = pg_temp.boards_as_shown(x.since, x.until), format('posts_by_board %s %s: %s, shown %s', x.since, x.until, pg_temp.boards_found(x.since, x.until), pg_temp.boards_as_shown(x.since, x.until)));
  end loop;
end $$;

-- ------------------------------------------------------------------------------------------- who may call them ----
do $$
declare
  f text;
  r text;
begin
  foreach f in array array['posts_by_board(timestamptz, timestamptz)', 'hidden_posts_between(timestamptz, timestamptz)'] loop
    perform pg_temp.expect((select p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=public, pg_temp', 'jit=off'] from pg_proc p where p.oid = f::regprocedure), f || ' is not a stable definer with its search path pinned');
    perform pg_temp.expect(not exists (select 1 from pg_proc p, aclexplode(p.proacl) x where p.oid = f::regprocedure and x.grantee = 0) and (select p.proacl is not null from pg_proc p where p.oid = f::regprocedure), f || ' is executable by PUBLIC');
    perform pg_temp.expect(has_function_privilege('service_role', f, 'execute'), 'service_role cannot execute ' || f);
    foreach r in array array['anon', 'authenticated'] loop
      perform pg_temp.expect(not has_function_privilege(r, f, 'execute'), r || ' can execute ' || f);
    end loop;
  end loop;
  perform pg_temp.expect(has_function_privilege('kayfabb_digest', 'posts_by_board(timestamptz, timestamptz)', 'execute'), 'the digest role cannot execute posts_by_board, which digest_boards runs as');
  perform pg_temp.expect(not has_function_privilege('kayfabb_digest', 'hidden_posts_between(timestamptz, timestamptz)', 'execute'), 'the digest role can execute hidden_posts_between');
  perform pg_temp.expect(pg_get_function_result('posts_by_board(timestamptz, timestamptz)'::regprocedure) = 'TABLE(board uuid, posts integer)', 'posts_by_board answers more than a count by board');
  perform pg_temp.expect((select p.proowner::regrole::text from pg_proc p where p.oid = 'digest_boards(timestamptz, timestamptz)'::regprocedure) = 'kayfabb_digest', 'digest_boards is not the digest role''s');
end $$;
