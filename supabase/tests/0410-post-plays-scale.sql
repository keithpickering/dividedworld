-- What the plays on a post cost to read at a busy instance's scale (supabase/migrations/0410_post_plays.sql, Task 3 of docs/plans/2026-11-21-post-plays-plan.md; design docs/plans/2026-11-21-post-plays-design.md, section 2, "At a busy instance's scale").
--
-- A page reads, for each post, one probe for the plays in force and two for each kind the post has had: bounded by the instance's stacks and its number of cards, at any age of the post. post_play_ids and kind_play_ids are each one statement, so their reads are
-- read from the plan, in the form of 0372-origin-scale.sql's earlier versions: the statement is lifted out of its definition, prepared with its arguments as parameters (the plan is then the generic one, which is the plan the reads keep: plan_cache_mode = force_generic_plan),
-- and run under `explain (analyze, format json)`; the nodes that read a relation are counted (each scan node's rows, plus those its filter and its recheck removed, times its loops).
-- thread_page is not one statement since 0467 (it runs in stages, and a statement a stage skips is never planned), so there is no one plan to lift: its reads are the transaction's own statistics, taken before and after one call of the function itself
-- (pg_stat_get_xact_numscans, pg_stat_get_xact_tuples_returned and pg_stat_get_xact_tuples_fetched of each relation): the rows of acts it fetched, the entries of play_post's indexes it read, and the sequential scans it made.
-- The kept tables are no signed-in player's, so the two reads of them (post_play_ids and kind_play_ids, the definers behind post_plays, kind_plays and thread_page) are measured as the test's own role; thread_page is called as a reader.
--
-- The fixture: one post of 5,000 plays of 6 kinds, 4 in force (one each of four kinds), 300 of them drawn, in a thread of 6,000 posts, among 12,000 other posts in two threads with 6,000 plays between them.
--     Two backs that sprang into lockouts still ahead are on the post as well (#993, option a: play_post_lock's probe reads them, and their springs ride): over for the stack and the counts, up on the page.
--  1. post_play_ids reads at most 4 + 2 + 2 x 6 + 8 rows of play_post (the 4 in force, the 2 locked-out backs, the stand-ins) and no row of acts, and does not scan play_post or post_kinds sequentially. It was 4 + 2 x 6 + 8 = 24 before the lockouts' probe.
--  2. thread_page, for the page that holds the post, called as a reader, fetches at most 4 x (4 + 2 + 2 x 6) + 8 = 80 rows of acts (67 measured), reads at most 52 entries of play_post's indexes, and makes no sequential scan of
--     acts, play_post or post_kinds. The rows of acts are all of the page's (the post, the plays' own and their ends), and a post_play_ids that answered the whole history takes it far past.
--  3. kind_play_ids reads at most `size` + the plays of the kind in force + 1 rows of play_post, on the first page and on a page deep in the kind's history.
--  4. The poison: with play_post_drawn dropped, the row bound of 1 goes red; so does the bound of 3 with play_post_newest dropped, and the bound of 2 with a post_play_ids that answers the post's whole history.
-- The fixture is written with the append-only and warn-guard triggers off for this transaction only (the runner rolls it back), the kept tables are filled from play_row as the migration's backfill fills them, and analyzed before the plan is read.

-- The nodes of a plan that read a relation, optionally only those under the named CTEs.
create function pg_temp.scan_nodes(plan jsonb, under text[]) returns setof jsonb language sql as $$
  select d from jsonb_path_query(plan, '$.**') c, jsonb_path_query(c, '$.**') d
  where jsonb_typeof(c) = 'object' and (under is null and c ? 'Plan' or c ->> 'Subplan Name' = any (under))
    and jsonb_typeof(d) = 'object' and d ? 'Node Type'
$$;

-- The rows of a relation that a plan's scan nodes read: a node's rows passed up, plus those its filter and its recheck removed, times its loops.
create function pg_temp.rows_read(plan jsonb, rel text, under text[] default null, idx text default null) returns numeric language sql as $$
  select coalesce(sum(((n ->> 'Actual Rows')::numeric + coalesce((n ->> 'Rows Removed by Filter')::numeric, 0) + coalesce((n ->> 'Rows Removed by Index Recheck')::numeric, 0)) * (n ->> 'Actual Loops')::numeric), 0)
  from (select distinct d from pg_temp.scan_nodes(plan, under) d) z(n)
  where n ->> 'Relation Name' = rel and n ->> 'Node Type' in ('Seq Scan', 'Index Scan', 'Index Only Scan', 'Bitmap Heap Scan') and (idx is null or n ->> 'Index Name' = idx)
$$;

create function pg_temp.seq_scans(plan jsonb, rel text, under text[] default null, filter_like text default null) returns bigint language sql as $$
  select count(*) from (select distinct d from pg_temp.scan_nodes(plan, under) d) z(n)
  where n ->> 'Node Type' = 'Seq Scan' and n ->> 'Relation Name' = rel and (filter_like is null or coalesce(n ->> 'Filter', '') like filter_like)
$$;

-- The statement of a function, from its definition: the body of a `language sql` function, between the dollar quotes; of a `plpgsql` one (post_play_ids, since 0466) the statement
-- between its `begin return query` and its `end`.
create function pg_temp.sql_body(fn regprocedure) returns text language plpgsql as $$
declare def text := pg_get_functiondef(fn); body text;
begin
  body := substring(def from E'(?s)\\$function\\$\\n?(.*?)\\n?\\$function\\$');
  if body is null then raise exception 'the statement of % is not found in its definition: the scale test cannot read its plan', fn; end if;
  body := regexp_replace(regexp_replace(body, '^\s*#variable_conflict[^\n]*\s*begin\s*return query\s*', ''), ';\s*end\s*$', '');
  return body;
end $$;

-- The plan of a prepared statement, generic, run as the current role: `prep` is the `prepare` text (with its parameter types), `call` the execute text.
create function pg_temp.generic_plan_of(prep text, call text) returns jsonb language plpgsql as $$
declare plan jsonb;
begin
  execute prep;
  perform set_config('plan_cache_mode', 'force_generic_plan', true);
  perform set_config('jit', 'off', true);
  execute 'explain (analyze, format json) ' || call into plan;
  execute 'deallocate ppl_q';
  perform set_config('plan_cache_mode', 'auto', true);
  return plan;
end $$;

-- post_play_ids's plan for `posts`.
create function pg_temp.ids_plan(posts uuid[]) returns jsonb language plpgsql as $$
declare body text := pg_temp.sql_body('post_play_ids(uuid[])'::regprocedure);
begin
  body := regexp_replace(body, '\mpost_play_ids\.posts\M', '$1', 'g');
  return pg_temp.generic_plan_of('prepare ppl_q(uuid[]) as ' || body, format('execute ppl_q(%L)', posts));
end $$;

-- kind_play_ids's plan: the page of a kind's plays that are over.
create function pg_temp.page_plan(p uuid, k text, b_at timestamptz, b_id uuid, lim integer) returns jsonb language plpgsql as $$
declare body text := pg_temp.sql_body('kind_play_ids(uuid, text, timestamptz, uuid, integer)'::regprocedure);
begin
  body := regexp_replace(body, '\mkind_play_ids\.post\M', '$1', 'g');
  body := regexp_replace(body, '\mkind_play_ids\.card\M', '$2', 'g');
  body := regexp_replace(body, '\mkind_play_ids\.before_at\M', '$3', 'g');
  body := regexp_replace(body, '\mkind_play_ids\.before_id\M', '$4', 'g');
  body := regexp_replace(body, '\mkind_play_ids\.lim\M', '$5', 'g');
  return pg_temp.generic_plan_of('prepare ppl_q(uuid, text, timestamptz, uuid, integer) as ' || body, format('execute ppl_q(%L, %L, %L, %L, %s)', p, k, b_at, b_id, lim));
end $$;

-- Case 1's bound, raising when it is broken: the plays of a post read at most 4 in force + 2 backs in a lockout + 2 stand-ins for each of 6 kinds + 8 of slack, and nothing of acts.
create function pg_temp.check_ids_bound(p uuid) returns numeric language plpgsql as $$
declare plan jsonb := pg_temp.ids_plan(array[p]); n numeric := pg_temp.rows_read(plan, 'play_post');
begin
  if n > 4 + 2 + 2 * 6 + 8 then raise exception 'ROWBOUND post_play_ids read % rows of play_post for a post of 5,000 plays: at most 4 + 2 + 2 x 6 + 8 = 26', n; end if;
  if pg_temp.rows_read(plan, 'acts') > 0 then raise exception 'post_play_ids reads acts: %', plan; end if;
  if pg_temp.seq_scans(plan, 'play_post') + pg_temp.seq_scans(plan, 'post_kinds') + pg_temp.seq_scans(plan, 'acts') > 0 then raise exception 'post_play_ids scans a table in sequence: %', plan; end if;
  return n;
end $$;

-- A relation's reads in this transaction so far: the scans it began, the entries its scans returned and the rows fetched from it (a table's: by its bitmap scans and, as pg_stat_all_tables.idx_tup_fetch adds them, by each of its indexes; an index's own is not added again).
create function pg_temp.xstats() returns table (rel text, scans bigint, entries bigint, fetched bigint) language sql as $$
  select c.relname::text, pg_stat_get_xact_numscans(c.oid), pg_stat_get_xact_tuples_returned(c.oid),
         pg_stat_get_xact_tuples_fetched(c.oid) + case when c.relkind = 'r' then coalesce((select sum(pg_stat_get_xact_tuples_fetched(i.indexrelid)) from pg_index i where i.indrelid = c.oid), 0)::bigint else 0 end
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'i')
$$;

-- What one call of thread_page(t, 1, null, 20, '{ppsk1}') read, as `acct`: the change in each relation's statistics across the call, as a table's reads (fetched, scans) and its indexes' (entries).
create function pg_temp.page_reads(acct uuid, t uuid, out acts_fetched bigint, out acts_scans bigint, out play_post_entries bigint, out play_post_scans bigint, out post_kinds_scans bigint) language plpgsql as $$
begin
  if to_regclass('pg_temp.page_before') is null then create temp table page_before (rel text, scans bigint, entries bigint, fetched bigint) on commit drop; end if;
  delete from page_before where true;
  insert into page_before select * from pg_temp.xstats();
  perform tests.become(acct);
  perform thread_page(t, 1, null, 20, array['ppsk1']);
  perform tests.unbecome();
  select coalesce(sum(x.fetched - b.fetched) filter (where x.rel = 'acts'), 0), coalesce(sum(x.scans - b.scans) filter (where x.rel = 'acts'), 0),
         coalesce(sum(x.entries - b.entries) filter (where x.rel like 'play_post%' and x.rel <> 'play_post'), 0), coalesce(sum(x.scans - b.scans) filter (where x.rel = 'play_post'), 0),
         coalesce(sum(x.scans - b.scans) filter (where x.rel = 'post_kinds'), 0)
  into acts_fetched, acts_scans, play_post_entries, play_post_scans, post_kinds_scans
  from pg_temp.xstats() x join page_before b using (rel);
  end $$;

-- Case 2's bound, raising when it is broken: thread_page, for the page that holds the post (the page is the post alone: the thread's other posts are numbered from 1,001), called as a reader, fetches at most 4 x (4 + 2 + 2 x 6) + 8 = 80 rows of
-- acts (the post's in force, its backs in a lockout and its stand-ins: each is read as an Act, again for its end, and by the probes acts_public makes for each Act it shows, measured 67 with the post itself), reads at most 52 entries of
-- play_post's indexes, and scans none of acts, play_post or post_kinds in sequence. A post_play_ids that answers the post's whole history reads its 5,000 plays and takes both far past.
create function pg_temp.check_page_lookup(acct uuid, t uuid) returns bigint language plpgsql as $$
declare r record;
begin
  select * into r from pg_temp.page_reads(acct, t);
  if r.acts_fetched > 4 * (4 + 2 + 2 * 6) + 8 then raise exception 'ROWBOUND thread_page fetched % rows of acts for a page of a post of 5,000 plays: at most 80', r.acts_fetched; end if;
  if r.play_post_entries > 52 then raise exception 'ROWBOUND thread_page read % entries of play_post''s indexes for a post of 5,000 plays: at most 52', r.play_post_entries; end if;
  if r.acts_fetched < 6 or r.play_post_entries < 6 then raise exception 'the meter sees % rows of acts and % entries of play_post, so it cannot tell a bound: %', r.acts_fetched, r.play_post_entries, r; end if;
  if r.acts_scans + r.play_post_scans + r.post_kinds_scans > 0 then raise exception 'thread_page scans a table in sequence: acts %, play_post %, post_kinds %', r.acts_scans, r.play_post_scans, r.post_kinds_scans; end if;
  raise notice '2 the page fetched % rows of acts and read % entries of play_post', r.acts_fetched, r.play_post_entries;
  return r.acts_fetched;
end $$;

-- Case 3's bound: a page of `lim` of a kind's plays that are over reads at most lim + the kind's plays in force + 1 rows of play_post.
create function pg_temp.check_page_bound(p uuid, k text, b_at timestamptz, b_id uuid, lim integer, in_force integer) returns numeric language plpgsql as $$
declare plan jsonb := pg_temp.page_plan(p, k, b_at, b_id, lim + 1); n numeric := pg_temp.rows_read(plan, 'play_post');
begin
  -- kind_plays asks for one more than the page, to know whether more are left.
  if n > lim + in_force + 1 then raise exception 'ROWBOUND kind_play_ids read % rows of play_post for a page of %: at most % + % + 1', n, lim, lim, in_force; end if;
  if pg_temp.rows_read(plan, 'acts') > 0 then raise exception 'kind_play_ids reads acts: %', plan; end if;
  if pg_temp.seq_scans(plan, 'play_post') + pg_temp.seq_scans(plan, 'post_kinds') + pg_temp.seq_scans(plan, 'acts') > 0 then raise exception 'kind_play_ids scans a table in sequence: %', plan; end if;
  return n;
end $$;

create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

do $$
declare
  ann uuid := tests.account('pps-ann'); a uuid := tests.character(ann, 'Pps Author'); rdr uuid := tests.account('pps-rdr'); rc uuid := tests.character(rdr, 'Pps Reader');
  casters uuid[] := '{}'; t0 uuid := tests.thread('Pps famous thread'); t_other uuid := tests.thread('Pps other thread');
  p uuid; k integer; n numeric; first_page_last timestamptz; nid uuid; nat timestamptz; doc jsonb; got text;
begin
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, stack)
  select 'ppsk' || g, 'Pps Kind ' || g, 'sweet', 'common', 'cast', null, '{post}', null, 8 from generate_series(1, 6) g;
  for k in 1..5 loop casters := casters || tests.character(tests.account('pps-caster-' || k), 'Pps Caster ' || k); end loop;
  p := tests.post(a, t0, 'The famous post.', now() - interval '90 days');

  alter table acts disable trigger user;
  -- 5,000 plays of 6 kinds on the famous post, a minute apart, each over 10 minutes later but the last four, which have a day to run (one each of four kinds).
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select casters[g % 5 + 1], 'card', t0, p,
         jsonb_build_object('card', 'ppsk' || (g % 6 + 1), 'message', '', 'config', '{}'::jsonb, 'layer', g,
                            'ends', case when g > 4996 then now() + interval '1 day' else now() - interval '60 days' + g * interval '1 minute' + interval '10 minutes' end),
         now() - interval '60 days' + g * interval '1 minute'
  from generate_series(1, 5000) g;
  -- 12,000 other posts in two threads, and 6,000 plays on them, which the famous post's reads must never touch.
  insert into acts (character, kind, thread, payload, seq, created_at)
  select casters[g % 5 + 1], 'post', case when g % 2 = 0 then t0 else t_other end, jsonb_build_object('body', 'Post ' || g), 1000 + g, now() - interval '59 days' + g * interval '1 second' from generate_series(1, 12000) g;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select a2.character, 'card', a2.thread, a2.id, jsonb_build_object('card', 'ppsk' || (a2.seq % 6 + 1), 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', a2.created_at + interval '20 minutes'), a2.created_at + interval '1 minute'
  from acts a2 where a2.kind = 'post' and a2.thread in (t0, t_other) and a2.seq between 1001 and 7000;
  alter table acts enable trigger user;
  update threads t set next_seq = coalesce((select max(x.seq) from acts x where x.thread = t.id), 0) + 1 where t.id in (t0, t_other);

  -- The kept tables of the fixture's own threads (earlier files of a run may have committed plays, whose rows the triggers kept), as the migrations' backfills fill them; then the draw, as react's tallies add it.
  insert into play_post select r.* from acts x cross join lateral play_row(x.id) r where x.kind in ('card', 'set') and x.target_act_id is not null and x.thread in (t0, t_other);
  insert into post_kinds (post, kind, plays, took) select pp.post, pp.kind, sum(c.plays), sum(c.took) from play_post pp cross join lateral play_post_counts(pp) c where pp.post in (select y.id from acts y where y.thread in (t0, t_other)) group by pp.post, pp.kind having sum(c.plays) > 0;
  insert into reaction_tallies (act, kind, count)
  select x.id, 'up', (extract(epoch from x.created_at)::bigint % 41)::integer + 1 from acts x where x.target_act_id = p and x.kind = 'card' and (extract(epoch from x.created_at)::bigint / 60) % 17 = 0;
  analyze acts; analyze play_post; analyze post_kinds; analyze threads;
  if (select count(*) from play_post where post = p) is distinct from 5000::bigint or (select count(*) from play_post where post = p and over_at is null and (ends_at is null or ends_at > now())) is distinct from 4::bigint
     or (select count(*) from post_kinds where post = p) is distinct from 6::bigint then
    raise exception 'the fixture is not a post of 5,000 plays of 6 kinds with 4 in force: % % %', (select count(*) from play_post where post = p), (select count(*) from play_post where post = p and over_at is null and (ends_at is null or ends_at > now())), (select count(*) from post_kinds where post = p);
  end if;
  if (select count(*) from play_post where post = p and drawn > 0) < 200 then raise exception 'the fixture draws too little'; end if;
  if exists (select 1 from play_post_drift()) then raise exception 'the fixture drifts'; end if;
  -- Two backs set by the post's author, each sprung into a lockout of the first caster that ends in a day: written with the triggers on, so the kept rows are the triggers' (the 4 in force are as they were; a back that sprang is over).
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts) values ('ppsback', 'Pps Back', 'sweet', 'uncommon', 'set', '{"trigger": {"on": "cast"}, "match": {"flavors": ["salty"]}}', '{post}', null);
  declare s uuid; begin
    for k in 1..2 loop
      s := tests.act(a, 'set', t0, '{}', p, now() - interval '30 days' + k * interval '1 minute');
      insert into face_down (play, account, card, post, thread, round, ends_at) values (s, ann, 'ppsback', p, t0, k, now() + interval '1 day');
      perform tests.act(a, 'spring', t0, jsonb_build_object('set', s::text, 'card', 'ppsback', 'trigger', 'cast', 'did', 'lockedOut', 'locks', casters[1]::text, 'until', (now() + interval '1 day')::text), p, now() - interval '30 days' + k * interval '1 minute' + interval '1 second');
    end loop;
  end;

  -- 1. post_play_ids.
  n := pg_temp.check_ids_bound(p);
  raise notice '1 post_play_ids read % rows of play_post for a post of 5,000 plays of 6 kinds (4 in force), with 17,000 others about', n;
  -- The answer: the 4 in force and each kind's newest and most drawn, distinct.
  if (select count(*) from post_play_ids(array[p])) not between 6 and 16 then raise exception '1 post_play_ids answered % plays', (select count(*) from post_play_ids(array[p])); end if;

  -- 2. thread_page: the page that holds the famous post, as a reader.
  n := pg_temp.check_page_lookup(rdr, t0);
  raise notice '2 thread_page fetched % rows of acts for the page of the post, which holds 5,000 plays', n;
  -- Every page of the thread, as a reader, answers the plays of the famous post: 4 in force and at most 12 stand-ins.
  perform tests.become(rdr);
  doc := thread_page(t0, 1, null, 20, array['ppsk1']);
  perform tests.unbecome();
  if (select count(*) from jsonb_array_elements(doc -> 'plays') x where x ->> 'target_act_id' = p::text and x ->> 'kind' = 'card') not between 6 and 16 then raise exception '2 the page holds % plays of the famous post', (select count(*) from jsonb_array_elements(doc -> 'plays') x where x ->> 'target_act_id' = p::text); end if;
  if jsonb_array_length(doc -> 'counts') is distinct from (select count(distinct coalesce(x ->> 'card', '')) from jsonb_array_elements(doc -> 'counts') x where x ->> 'post' = p::text) + (select count(*) from jsonb_array_elements(doc -> 'counts') x where x ->> 'post' <> p::text) then raise exception '2 counts'; end if;

  -- 3. kind_play_ids: the first page and a page deep in the kind's history.
  n := pg_temp.check_page_bound(p, 'ppsk1', null, null, 20, 1);
  raise notice '3 the first page of 20 of a kind of 833 plays read % rows of play_post', n;
  select x.played_at, x.play into nat, nid from play_post x where x.post = p and x.kind = 'ppsk1' and not (x.over_at is null and (x.ends_at is null or x.ends_at > now())) order by x.played_at desc, x.play desc offset 400 limit 1;
  n := pg_temp.check_page_bound(p, 'ppsk1', nat, nid, 20, 0);  -- the plays in force are newer than the cursor and are never read
  raise notice '3 a page of 20 after the 400th read % rows of play_post', n;
  -- A kind with a play in force skips it: ppsk6's (g = 4997) is the newest and in force.
  n := pg_temp.check_page_bound(p, 'ppsk6', null, null, 20, 1);
  raise notice '3 a page of a kind with a play in force read % rows of play_post', n;

  -- 4. The poison: the same bounds go red with the index the bound rests on withheld.
  drop index play_post_drawn;
  got := pg_temp.coded(format('select pg_temp.check_ids_bound(%L)', p));
  if got is null or got not like '%ROWBOUND%' then raise exception '4 post_play_ids''s row bound did not go red with play_post_drawn dropped: %', coalesce(got, 'it passed'); end if;
  raise notice '4 without play_post_drawn: %', got;
  drop index play_post_newest;
  got := pg_temp.coded(format('select pg_temp.check_page_bound(%L, %L, null, null, 20, 1)', p, 'ppsk1'));
  if got is null or got not like '%ROWBOUND%' then raise exception '4 kind_play_ids''s row bound did not go red with play_post_newest dropped: %', coalesce(got, 'it passed'); end if;
  raise notice '4 without play_post_newest: %', got;
  -- And case 2's: a post_play_ids that answers the whole history of the post (5,000 plays) takes the page's lookup past its bound.
  create or replace function post_play_ids(posts uuid[]) returns table (post uuid, play uuid) language sql stable security definer set search_path = public, pg_temp as $f$
    select x.post, x.play from play_post x where x.post = any (post_play_ids.posts)
  $f$;
  got := pg_temp.coded(format('select pg_temp.check_page_lookup(%L, %L)', rdr, t0));
  if got is null or got not like '%ROWBOUND%' then raise exception '4 the page''s lookup bound did not go red with a post_play_ids that answers the whole history: %', coalesce(got, 'it passed'); end if;
  raise notice '4 with the whole history answered: %', got;
end $$;
