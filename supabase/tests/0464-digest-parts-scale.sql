-- What the digest's parts cost at a busy instance's scale (supabase/migrations/0464_digest_parts.sql; docs/plans/2026-11-27-staff-reliability-plan.md, Task 2; carries supabase/tests/0433-digest-sees-the-board-scale.sql to the parts).
--
-- The fixture is 0433's busy week (supabase/tests/fixtures/digest-busy-week.sql, shared with that file and with tools/measure-digest.mjs): a window of the last day, the standouts' span of seven days, 6,000 replies, 2,400 plays, 30 polls with 120 voters each,
-- 20 spun threads, a persona's 82 turns (11 of them in the last day), 600 replies in the last day that each quote one of the week's, and 14,000 older Acts and 3,000 older polls outside the span. In each of three regimes (empty statistics, empty with generic plans, true statistics, as 0433's file sets them) each part is called once to plan
-- it and then read: the rows of `acts` its second call reads are held to the bound its share of 0433's bound 3 states. That bound was the sum of its parts' own: the four helpers' (1 and 2), 2 x P for board_posts (P the posts of the board range), and 4 x (W + T + R)
-- for the reads by key of the window's posts W, a persona's turns T and the replies they answered R. The parts take the terms they read:
--   digest_standouts_list   bound 1 (digest_standouts: the plays, ballots, polls and spins of the span) + 2 x (T + R) for so_pairs (the turns' posts and the replies, by key, once through acts_public)
--   digest_polls_list       bound 2 for digest_polls (6 x the polls created in the 16 days + 20) + 5 x (2 + 3 x the plays on a post) for the five polls it shows (the post twice by key, and the extras' read of each of its plays about three times)
--   digest_spins_list       bound 2 for digest_spins (2 x the threads of the window + 20)
--   digest_plays_list       bound 2 for digest_plays (5 x its cap + 10)
--   digest_boards           2 x P (board_posts through acts_public)
--   digest_threads          2 x W (w, and thread_list of each thread of the window by its key: a thread's origin Act, at most one for each thread, and a thread of the window holds a post of w)
--   digest_quotes           4 x W (w, and the quoted post by key, each read through acts_public)
--   digest_excerpts         4 x W (w and the ranked posts again, by key, and the extras of the cap)
--   digest_conversations    4 x (T + R) (the turns' posts, the replies they answered and the replies they quoted, each once by key through acts_public, and the two posts of each conversation's hottest exchange again)
--   digest_boss_reactions, digest_standings, digest_moves, digest_requests: the Boss's reacted posts, the standings, the moves in force and the waiting requests read no persona's turn and no window's post; what they read is a handful of Acts
--     whatever the window (measured here: 0 to 31), and a flat 200 is the ceiling a handful stays under, with the growth check (within 2%) holding each to the same reading with 10,000 more Acts. It is the one constant left in the bounds: every other
--     bound is its share of 0433's bound 3, with no slack added.
-- The sum of the parts' bounds is stated beside 0433's bound 3, and the rows each part read, so a log shows how much the parts together read against the one statement. No part reads an Act outside the span or the board range, so no bound has a term in the older
-- Acts, and the growth check holds each part to the same reading, within 2%, with 10,000 more Acts outside the span in each regime. Every part is held to its bound and to the growth check over every window it is measured over (the day and, for the four lists
-- made of a window's posts and a persona's turns, the week), in all three regimes. digest_threads and digest_conversations read `acts` by key (a lookup of thread_list, or of acts_public, for each thread, turn or reply the window holds) and not through a join
-- the planner may turn into a read of the whole table (a hash of `acts` for the origins of every thread, or for every post a turn quoted): measured here over the week they read 36,291 and 66,996 rows of `acts` on empty statistics and 7,170 and 37,875 on
-- true ones, against bounds of about 13,000 and 1,300, before they were written so. The poison, on true statistics: with acts_digest_plays_at dropped (and again with acts_digest_ballots_at dropped)
-- digest_standouts_list goes over its bound; with every index of the five dropped each of digest_standouts_list goes over its bound; with acts_digest_polls_at dropped digest_polls_list's helper is no longer planned over it, with play_post_digest_at dropped digest_plays_list's is not, and with threads_created_at
-- dropped digest_spins_list's is not, and each of the three lists is then over its bound or off the index (the rows counters count no entry a filter inside an index skips, so of the three only digest_spins_list is seen to read more rows).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create function pg_temp.rows_read(rel text) returns bigint language sql as $$
  select coalesce(sum(seq_tup_read + idx_tup_fetch), 0)::bigint from pg_stat_xact_all_tables where relname = rel
$$;

-- Whether the statement of a helper, lifted from its own definition with its arguments given (the window of the last day, a cap of 5), is planned over the index `idx`. The rows it fetches are the polls and plays of the window either way, and
-- what an index ordered by time saves is the entries it need not walk (the row counters count no entry a filter inside an index skips), so these two are read from the plan.
create function pg_temp.plan_uses(fn regprocedure, idx text) returns boolean language plpgsql as $$
declare def text := pg_get_functiondef(fn); nm text := (select proname from pg_proc where oid = fn); stmt text; plan jsonb;
begin
  stmt := coalesce(substring(def from '(?s)return query\s*(select .*?);\s*end \$[a-z]*\$'), substring(def from '(?s)AS \$[a-z]*\$\s*(select .*?)\s*\$[a-z]*\$'));
  stmt := replace(replace(replace(replace(stmt, nm || '.since', '''2050-01-07T12:00:00Z''::timestamptz'), nm || '.until', '''2050-01-08T12:00:00Z''::timestamptz'), nm || '.most', '5'), 'lasts', 'interval ''14 days''');
  perform set_config('enable_seqscan', 'off', true); perform set_config('enable_bitmapscan', 'off', true);
  execute 'explain (format json) ' || stmt into plan;
  return exists (select 1 from jsonb_path_query(plan, '$.**') n where jsonb_typeof(n) = 'object' and n ->> 'Index Name' = idx);
end $$;

select set_config('kayfabb.digest_day_rows', 'on', false);
\i supabase/tests/fixtures/digest-busy-week.sql
-- The rows of `rel` a statement reads: the difference of the transaction's counters around it.
create function pg_temp.reads(rel text, stmt text) returns bigint language plpgsql as $$
declare before bigint := pg_temp.rows_read(rel);
begin
  execute stmt;
  return pg_temp.rows_read(rel) - before;
end $$;


-- The statistics a plan is made on, and the plans: each regime states the same bounds (as 0426's test measures its reads: empty statistics, the same with generic plans, and true statistics). The fixture's tables are emptied as 0426 empties `acts`
-- (no column statistics, a table the planner believes empty and sizes by its pages), `analyze` makes them true, and the plans cached from another regime are thrown away, so each regime's plans are its own.
create function pg_temp.regime_empty() returns void language plpgsql as $$
declare t text;
begin
  foreach t in array array['acts', 'play_post', 'threads', 'poll_latest_ballots', 'pool_turns', 'pool_answered', 'characters', 'staff_sessions'] loop
    delete from pg_statistic where starelid = t::regclass;
    update pg_class set relpages = 0, reltuples = 0 where oid = t::regclass;
    if (select reltuples from pg_class where oid = t::regclass) is distinct from 0 then raise exception 'the statistics of % were not emptied', t; end if;
  end loop;
  discard plans;
end $$;
create function pg_temp.regime_true() returns void language plpgsql as $$
begin
  analyze acts; analyze play_post; analyze threads; analyze poll_latest_ballots; analyze pool_turns; analyze pool_answered; analyze characters; analyze staff_sessions;
  discard plans;
end $$;


-- the counts the bounds of the week's lists are stated from
insert into sc values ('posts_span', (select count(*) from acts where kind = 'post' and created_at >= '2050-01-01T12:00:00Z' and created_at < '2050-01-08T12:00:00Z'));


-- the turns and replies of the last day (11 turns, answering 33 replies), for the bounds of the day's reading
insert into sc values ('plays_per_post', (select max(c) from (select count(*) c from play_post pp join acts a on a.id = pp.post and a.thread = (select id from threads where title = 'Dsc busy') group by pp.post) z)),
                      ('turns_day', (select count(*) from pool_turns where at >= '2050-01-07T12:00:00Z' and at < '2050-01-08T12:00:00Z')),
                      ('answered_day', (select count(*) from pool_answered where turn in (select id from pool_turns where at >= '2050-01-07T12:00:00Z' and at < '2050-01-08T12:00:00Z')));

create temp table parts (fn text primary key, weekly boolean not null);
insert into parts values ('digest_threads', true), ('digest_boards', false), ('digest_standings', false), ('digest_moves', false), ('digest_quotes', true), ('digest_boss_reactions', false), ('digest_excerpts', true), ('digest_conversations', true),
  ('digest_polls_list', false), ('digest_spins_list', false), ('digest_plays_list', false), ('digest_standouts_list', false), ('digest_requests', false);
grant all on parts to public;

-- The rows of `acts` a statement reads in its second call (the first plans it), and that the part's answer is what the busy week fills where it fills a list: a list that came back empty read nothing and proved nothing.
create function pg_temp.part_reads(fn text, since_at timestamptz, until_at timestamptz, must_fill boolean) returns bigint language plpgsql as $$
declare n bigint; d jsonb; len integer;
begin
  perform tests.become_service();
  execute format('select %I(%L, %L)', fn, since_at, until_at) into d;
  n := pg_temp.reads('acts', format('select %I(%L, %L)', fn, since_at, until_at));
  perform tests.unbecome();
  len := case fn when 'digest_standouts_list' then jsonb_array_length(d -> 'list' -> 'cards') else coalesce(jsonb_array_length(d -> 'list'), 0) end;
  perform pg_temp.expect(not must_fill or case fn when 'digest_polls_list' then len = 5 when 'digest_spins_list' then len = 5 when 'digest_plays_list' then len = 5 when 'digest_standouts_list' then len = 3
                         when 'digest_threads' then len > 0 when 'digest_boards' then len > 0 when 'digest_excerpts' then len > 0 when 'digest_conversations' then len > 0
                         else true end, fn || ' did not fill on the busy week: ' || left(d::text, 300));
  return n;
end $$;

-- every part's reading in one regime: over the last day (the window of 0433's file), and for the four lists made of the week's posts and turns also over the week, the longest window a meeting reads. system_digest's own readings are taken beside them.
create function pg_temp.measure_parts(prefix text, label text) returns void language plpgsql as $$
declare f text; n bigint; w boolean; d1 timestamptz := '2050-01-07T12:00:00Z'; d7 timestamptz := '2050-01-01T12:00:00Z'; u timestamptz := '2050-01-08T12:00:00Z';
begin
  for f, w in select fn, weekly from parts order by fn loop
    n := pg_temp.part_reads(f, d1, u, not w);
    insert into sc values (prefix || 'day ' || f || ' ' || label, n) on conflict (k) do update set v = excluded.v;
    raise notice '[%] % % over the day read % rows of acts', label, prefix, f, n;
    if w then
      n := pg_temp.part_reads(f, d7, u, true);
      insert into sc values (prefix || 'week ' || f || ' ' || label, n) on conflict (k) do update set v = excluded.v;
      raise notice '[%] % % over the week read % rows of acts', label, prefix, f, n;
    end if;
  end loop;
  perform tests.become_service();
  perform system_digest(d1, u);
  n := pg_temp.reads('acts', format('select system_digest(%L, %L)', d1, u));
  insert into sc values (prefix || 'day system_digest ' || label, n) on conflict (k) do update set v = excluded.v;
  raise notice '[%] % system_digest over the day read % rows of acts', label, prefix, n;
  perform system_digest(d7, u);
  n := pg_temp.reads('acts', format('select system_digest(%L, %L)', d7, u));
  insert into sc values (prefix || 'week system_digest ' || label, n) on conflict (k) do update set v = excluded.v;
  raise notice '[%] % system_digest over the week read % rows of acts', label, prefix, n;
  perform tests.unbecome();
end $$;

select pg_temp.regime_empty();
select pg_temp.measure_parts('', 'empty statistics');
set local plan_cache_mode = force_generic_plan;
select pg_temp.regime_empty();
select pg_temp.measure_parts('', 'empty statistics, generic plans');
reset plan_cache_mode;
select pg_temp.regime_true();
select pg_temp.measure_parts('', 'true statistics');
insert into sc values ('acts_total', (select count(*) from acts));

-- the same, with 10,000 more Acts outside the span (older posts, plays and ballots, as 0433's file adds them)
do $$
declare
  until_at timestamptz := '2050-01-08T12:00:00Z';
  told uuid := (select id from threads where title = 'Dsc old'); chars uuid[] := array(select id from characters where name like 'Dsc %' order by name);
  old_post uuid := (select id from acts where thread = told and seq = 100001);
begin
  alter table acts disable trigger user;
  insert into acts (character, kind, thread, payload, seq, created_at)
  select chars[g % 200 + 1], 'post', told, jsonb_build_object('body', 'Older ' || g), 300000 + g, until_at - interval '120 days' + g * interval '1 minute' from generate_series(1, 4000) g;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select chars[g % 200 + 1], 'card', told, old_post, jsonb_build_object('card', 'dsk1', 'message', '', 'config', '{}'::jsonb, 'layer', 10000 + g), until_at - interval '110 days' + g * interval '1 minute' from generate_series(1, 3000) g;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select chars[g % 200 + 1], 'ballot', told, (select id from acts where kind = 'poll' and thread = told limit 1), '{"picks": [0]}', until_at - interval '100 days' + g * interval '1 second' from generate_series(1, 3000) g;
  alter table acts enable trigger user;
end $$;
select pg_temp.regime_empty();
select pg_temp.measure_parts('grown ', 'empty statistics');
set local plan_cache_mode = force_generic_plan;
select pg_temp.regime_empty();
select pg_temp.measure_parts('grown ', 'empty statistics, generic plans');
reset plan_cache_mode;
select pg_temp.regime_true();
select pg_temp.measure_parts('grown ', 'true statistics');
insert into sc values ('acts_total_grown', (select count(*) from acts));

-- The bound of each part: its share of 0433's bound 3 (see the head of this file), for the window it is read over.
create function pg_temp.bound_of(fn text, win text) returns bigint language sql as $$
  select case fn
    when 'digest_standouts_list' then (2 * (select v from sc where k = 'cards') + (select v from sc where k = 'ballots') + 3 * 31 + 3 * 20 + 20) + 2 * ((select v from sc where k = 'turns') + (select v from sc where k = 'answered'))
    when 'digest_polls_list' then (6 * (select v from sc where k = 'polls_all') + 20) + 5 * (2 + 3 * (select v from sc where k = 'plays_per_post'))
    when 'digest_spins_list' then 2 * (select v from sc where k = 'threads_window') + 20
    when 'digest_plays_list' then 5 * 5 + 10
    when 'digest_boards' then 2 * (select v from sc where k = 'posts_board')
    when 'digest_threads' then 2 * (select v from sc where k = case win when 'week' then 'posts_span' else 'posts_window' end)
    when 'digest_quotes' then 4 * (select v from sc where k = case win when 'week' then 'posts_span' else 'posts_window' end)
    when 'digest_excerpts' then 4 * (select v from sc where k = case win when 'week' then 'posts_span' else 'posts_window' end)
    when 'digest_conversations' then 4 * ((select v from sc where k = case win when 'week' then 'turns' else 'turns_day' end) + (select v from sc where k = case win when 'week' then 'answered' else 'answered_day' end))
    else 200 end
$$;

-- What the whole of 0433's statement is held to over a window: its bound 3, from the same terms.
create function pg_temp.whole_bound_of(win text) returns bigint language sql as $$
  select (2 * (select v from sc where k = 'cards') + (select v from sc where k = 'ballots') + 3 * 31 + 3 * 20 + 20) + (6 * (select v from sc where k = 'polls_all') + 20) + (2 * (select v from sc where k = 'threads_window') + 20) + (5 * 5 + 10)
         + 2 * (select v from sc where k = 'posts_board')
         + 4 * ((select v from sc where k = case win when 'week' then 'posts_span' else 'posts_window' end) + (select v from sc where k = 'turns') + (select v from sc where k = 'answered'))
$$;

do $$
declare
  label text; f text; win text; n1 bigint; n2 bigint; b bigint; sum_bounds bigint; all1 bigint; all2 bigint;
begin
  foreach win in array array['day', 'week'] loop
    sum_bounds := (select sum(pg_temp.bound_of(fn, case when weekly then win else 'day' end)) from parts);
    raise notice 'the % window: 0433''s whole bound %, the sum of the parts'' bounds %', win, pg_temp.whole_bound_of(win), sum_bounds;
    foreach label in array array['empty statistics', 'empty statistics, generic plans', 'true statistics'] loop
            for f in select fn from parts where win = 'day' or weekly order by fn loop
        n1 := (select v from sc where k = win || ' ' || f || ' ' || label); n2 := (select v from sc where k = 'grown ' || win || ' ' || f || ' ' || label);
        b := pg_temp.bound_of(f, win);
        raise notice '[%] % over the %: % rows of acts, % with 10,000 more Acts, bound %', label, f, win, n1, n2, b;
        perform pg_temp.expect(n1 <= b, '[' || label || '] ' || f || ' over the ' || win || ' read ' || n1 || ' rows of acts, over its bound of ' || b);
        perform pg_temp.expect(n2 <= b, '[' || label || '] ' || f || ' over the ' || win || ' read ' || n2 || ' rows of acts with 10,000 more Acts, over its bound of ' || b);
        perform pg_temp.expect(n2 <= n1 * 1.02 + 5, '[' || label || '] ' || f || ' over the ' || win || ' read ' || n1 || ' rows of acts, then ' || n2 || ' with 10,000 more Acts outside the span');
      end loop;
      -- all thirteen parts: each over the window it is read over (the week for the four lists made of its posts and turns when the week is the window, else the day)
      select sum((select v from sc where k = case when p.weekly and win = 'week' then 'week ' else 'day ' end || p.fn || ' ' || label)),
             sum((select v from sc where k = 'grown ' || case when p.weekly and win = 'week' then 'week ' else 'day ' end || p.fn || ' ' || label)) into all1, all2 from parts p;
      perform pg_temp.expect(all1 <= pg_temp.whole_bound_of(win) and all2 <= pg_temp.whole_bound_of(win),
        '[' || label || '] over the ' || win || ' the parts read ' || all1 || ' rows of acts (' || all2 || ' with 10,000 more Acts), over 0433''s whole bound of ' || pg_temp.whole_bound_of(win));
      raise notice '[%] over the %: the parts together read % rows of acts (% with 10,000 more Acts); system_digest read % (% grown); 0433''s whole bound is %; the sum of the parts'' bounds %', label, win, all1, all2,
        (select v from sc where k = win || ' system_digest ' || label), (select v from sc where k = 'grown ' || win || ' system_digest ' || label), pg_temp.whole_bound_of(win), sum_bounds;
    end loop;
  end loop;
end $$;

-- 4. the poison, on true statistics, over the last day (0433's section 4, carried to the part that reads each index): each index withheld in turn sends the part that reads it over its bound, or off its plan
do $$
declare
  d1 timestamptz := '2050-01-07T12:00:00Z'; u timestamptz := '2050-01-08T12:00:00Z'; b bigint := pg_temp.bound_of('digest_standouts_list', 'day'); n bigint; idef text; total bigint; f text;
begin
  perform pg_temp.regime_true();
  n := pg_temp.part_reads('digest_standouts_list', d1, u, true);
  raise notice '4 digest_standouts_list with its indexes read % rows of acts (bound %)', n, b;
  perform pg_temp.expect(n <= b, '4 digest_standouts_list is over its bound before any index is withheld: ' || n);
  idef := pg_get_indexdef('acts_digest_plays_at'::regclass);
  drop index acts_digest_plays_at;
  n := pg_temp.part_reads('digest_standouts_list', d1, u, false);
  raise notice '4 digest_standouts_list without acts_digest_plays_at read % rows of acts', n;
  perform pg_temp.expect(n > b, '4 the bound of digest_standouts_list does not go red without acts_digest_plays_at: ' || n);
  execute idef;
  drop index acts_digest_ballots_at;
  n := pg_temp.part_reads('digest_standouts_list', d1, u, false);
  raise notice '4 digest_standouts_list without acts_digest_ballots_at read % rows of acts', n;
  perform pg_temp.expect(n > b, '4 the bound of digest_standouts_list does not go red without acts_digest_ballots_at: ' || n);
  drop index acts_digest_polls_at;
  n := pg_temp.part_reads('digest_polls_list', d1, u, false);
  raise notice '4 digest_polls_list without acts_digest_polls_at read % rows of acts (bound %)', n, pg_temp.bound_of('digest_polls_list', 'day');
  -- the list itself: over its bound, or its helper (the one statement it plans over the index) off the index
  perform pg_temp.expect(n > pg_temp.bound_of('digest_polls_list', 'day') or not pg_temp.plan_uses('digest_polls(timestamptz, timestamptz)'::regprocedure, 'acts_digest_polls_at'),
    '4 digest_polls_list is within its bound and still planned over acts_digest_polls_at without it: ' || n);
  raise notice '4 digest_polls_list''s helper without acts_digest_polls_at is planned over it: %', pg_temp.plan_uses('digest_polls(timestamptz, timestamptz)'::regprocedure, 'acts_digest_polls_at');
  perform pg_temp.expect(not pg_temp.plan_uses('digest_polls(timestamptz, timestamptz)'::regprocedure, 'acts_digest_polls_at'), '4 the plan check of digest_polls_list does not go red without acts_digest_polls_at');
  drop index play_post_digest_at;
  n := pg_temp.part_reads('digest_plays_list', d1, u, false);
  raise notice '4 digest_plays_list without play_post_digest_at read % rows of acts (bound %)', n, pg_temp.bound_of('digest_plays_list', 'day');
  perform pg_temp.expect(n > pg_temp.bound_of('digest_plays_list', 'day') or not pg_temp.plan_uses('digest_plays(timestamptz, timestamptz, integer)'::regprocedure, 'play_post_digest_at'),
    '4 digest_plays_list is within its bound and still planned over play_post_digest_at without it: ' || n);
  perform pg_temp.expect(not pg_temp.plan_uses('digest_plays(timestamptz, timestamptz, integer)'::regprocedure, 'play_post_digest_at'), '4 the plan check of digest_plays_list does not go red without play_post_digest_at');
  drop index threads_created_at;
  n := pg_temp.part_reads('digest_spins_list', d1, u, false);
  raise notice '4 digest_spins_list without threads_created_at read % rows of acts (bound %)', n, pg_temp.bound_of('digest_spins_list', 'day');
  perform pg_temp.expect(n > pg_temp.bound_of('digest_spins_list', 'day') or not pg_temp.plan_uses('digest_spins(timestamptz, timestamptz, integer)'::regprocedure, 'threads_created_at'),
    '4 digest_spins_list is within its bound and still planned over threads_created_at without it: ' || n);
  perform pg_temp.expect(not pg_temp.plan_uses('digest_spins(timestamptz, timestamptz, integer)'::regprocedure, 'threads_created_at'), '4 the plan check of digest_spins_list does not go red without threads_created_at');
  -- every one of the five is dropped now: the parts together read more than 0433's whole bound, and digest_standouts_list is over its own
  n := pg_temp.part_reads('digest_standouts_list', d1, u, false);
  total := 0;
  for f in select fn from parts order by fn loop total := total + pg_temp.part_reads(f, d1, u, false); end loop;
  raise notice '4 without the five indexes digest_standouts_list read % rows of acts and the thirteen parts % (0433''s whole bound is %)', n, total, pg_temp.whole_bound_of('day');
  perform pg_temp.expect(n > b, '4 the bound of digest_standouts_list does not go red without the indexes: ' || n);
  perform pg_temp.expect(total > pg_temp.whole_bound_of('day'), '4 the parts together stay within 0433''s whole bound without the five indexes: ' || total);
end $$;
