-- kayfabb-sql: alone
-- This file holds wall-clock budgets, so it runs with nothing beside it (#1099).
-- What the origin of a spun thread's page reads at a busy instance's scale (supabase/migrations/0372_origin_in_page.sql, Task 3 of docs/plans/2026-11-14-origin-in-page-plan.md; design docs/plans/2026-11-14-origin-in-page-design.md, section 6).
--
-- thread_page carries an `origin` key on the page that holds a spun thread's first Act. The reads behind it must cost what the origin's plays in force and stand-ins cost (0410: the plays of post_play_ids, no longer the oldest 21),
-- never what the origin's history or the instance's Acts cost, and a page that has no origin must run none of them. Since 0467 thread_page runs in stages (a stage that is not needed is never planned or run), so it is no
-- one statement whose plan can be lifted out of its definition, as this file did through 0466: what it reads is the transaction's own statistics (pg_stat_get_xact_numscans, pg_stat_get_xact_tuples_fetched and
-- pg_stat_get_xact_function_calls), taken before and after one call of the function itself as the reader. The origin box's one function that nothing else on the page calls, origin_moment, says whether the origin ran.
--
-- Cases: a thread spun from a post that holds 400 plays (396 over, 4 in force), among 12,000 other posts in two threads, 6,000 plays on posts that are not the origin, and 3,000 posts each in the spun thread and a plain one.
--  1. The page that holds the first Act: the origin's plays handed on are the 4 in force (its one kind's newest and most drawn are two of them), the page fetches at most 90 rows of acts (75 measured: its own 20 posts and what the origin's
--     few plays cost, and not its 400), makes no sequential scan of `acts` (the rest of what acts_public does for each Act it shows is the view's cost, inside that count), and the document holds the 4 plays and the counts of 400.
--  2. Another page of the same thread, and a page of a thread with no origin: origin_moment is never called (zero calls), with the meter shown to see it on page 1 (one call).
--  3. The poison: with a post_play_ids that answers the origin's whole history, case 1's bound goes red (about 400 more rows of acts).
-- The fixture is written with the append-only and warn-guard triggers off for this transaction only (the runner rolls it back), and analyzed before the plan is read.

-- One call of thread_page(t, pg, null, per, cards) as `acct`, and what it read: the document, the rows of acts it fetched, its sequential scans of acts, the scans of the indexes of ballots and polls, and the calls of origin_moment
-- (which the page makes once, in the origin box, and nowhere else). Since 0467 thread_page runs in stages and is no one statement whose plan could be lifted out of its definition, so what it reads is the transaction's own
-- statistics (pg_stat_get_xact_numscans, pg_stat_get_xact_tuples_fetched and pg_stat_get_xact_function_calls), taken before and after the call.
create function pg_temp.page_read(acct uuid, t uuid, pg integer, per integer, cards text[], out doc jsonb, out acts_fetched bigint, out acts_scans bigint, out ballots_scans bigint, out polls_scans bigint, out origin_calls bigint)
  language plpgsql as $$
declare calls0 bigint;
begin
  perform set_config('track_functions', 'all', true);
  if to_regclass('pg_temp.page_before') is null then create temp table page_before (rel text, scans bigint, entries bigint, fetched bigint) on commit drop; end if;
  delete from page_before where true;
  insert into page_before select * from tests.xstats();
  calls0 := coalesce(pg_stat_get_xact_function_calls('origin_moment(uuid)'::regprocedure), 0);
  perform tests.become(acct);
  doc := thread_page(t, pg, null, per, cards);
  perform tests.unbecome();
  select coalesce(sum(x.fetched - b.fetched) filter (where x.rel = 'acts'), 0), coalesce(sum(x.scans - b.scans) filter (where x.rel = 'acts'), 0),
         coalesce(sum(x.scans - b.scans) filter (where x.rel like 'acts_ballots%'), 0), coalesce(sum(x.scans - b.scans) filter (where x.rel like 'acts_polls%'), 0)
    into acts_fetched, acts_scans, ballots_scans, polls_scans
    from tests.xstats() x join page_before b using (rel);
  origin_calls := coalesce(pg_stat_get_xact_function_calls('origin_moment(uuid)'::regprocedure), 0) - calls0;
end $$;

-- Case 1's bound, raising when it is broken: the page that holds the origin fetches at most 90 rows of acts (the page's own 20 posts, their plays and their ends, 44 to 47 measured on a page without an origin, and the origin's act and its few plays: 2 x (4 + 2 x 1) + 8 = 20 of them
-- by id, 28 more measured), makes no sequential scan of acts, and the meter sees the origin ran (one call of origin_moment).
create function pg_temp.check_origin_bound(acct uuid, t uuid) returns bigint language plpgsql as $$
declare r record;
begin
  select * into r from pg_temp.page_read(acct, t, 1, 20, array['orfx']);
  if r.origin_calls is distinct from 1::bigint or r.acts_fetched < 6 then raise exception 'the meter sees % calls of origin_moment and % rows of acts on the page that holds the origin: it cannot tell a bound', r.origin_calls, r.acts_fetched; end if;
  if r.acts_fetched > 90 then raise exception 'ROWBOUND the page that holds an origin of 400 plays (4 in force) fetched % rows of acts: at most 90', r.acts_fetched; end if;
  if r.acts_scans > 0 then raise exception 'the page that holds the origin scans acts in sequence % times', r.acts_scans; end if;
  if jsonb_array_length(r.doc -> 'origin' -> 'plays') is distinct from 4 then raise exception 'the origin shows % plays for an origin of 400 plays, 4 in force: it must be the 4', jsonb_array_length(r.doc -> 'origin' -> 'plays'); end if;
  return r.acts_fetched;
end $$;

create function pg_temp.spun_from(who uuid, through uuid, origin uuid) returns uuid language plpgsql as $$
declare made jsonb;
begin
  perform tests.become(who);
  made := spin(origin => origin, through => through, title => 'Scale spun ' || left(gen_random_uuid()::text, 6), body => 'Discuss.', at_post => null);
  perform tests.unbecome();
  return (made -> 'act' ->> 'id')::uuid;
end $$;

do $$
declare
  ann uuid := tests.account('os-ann'); spn uuid := tests.account('os-spn'); rdr uuid := tests.account('os-rdr');
  oa uuid := tests.character(ann, 'Os Author'); sp uuid := tests.character(spn, 'Os Spinner'); rd uuid := tests.character(rdr, 'Os Reader');
  casters uuid[] := '{}'; t0 uuid := tests.thread('Os origin thread'); t_other uuid := tests.thread('Os other thread'); plain uuid := tests.thread('Os plain thread');
  p uuid; s uuid; spun_t uuid; r2 record; r3 record; doc jsonb; k integer; n bigint;
begin
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts) values ('orfx', 'Os Effect', 'sweet', 'rare', 'cast', null, '{post}', null), ('orplain', 'Os Plain', 'sweet', 'common', 'cast', null, '{post}', null);
  for k in 1..5 loop casters := casters || tests.character(tests.account('os-caster-' || k), 'Os Caster ' || k); end loop;
  p := tests.post(oa, t0, 'The origin post.', now() - interval '30 days');
  s := pg_temp.spun_from(spn, sp, p);
  spun_t := (select thread from acts where id = s);

  alter table acts disable trigger user;
  -- 400 plays on the origin post (a card's layers are its own plays), a minute apart, as the casters wrote them: each over ten minutes later but the last four, which have a day to run (a post holds a few in force, never 400).
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select casters[g % 5 + 1], 'card', t0, p,
         jsonb_build_object('card', 'orplain', 'message', '', 'config', '{}'::jsonb, 'layer', g, 'ends', case when g > 396 then now() + interval '1 day' else now() - interval '20 days' + g * interval '1 minute' + interval '10 minutes' end),
         now() - interval '20 days' + g * interval '1 minute' from generate_series(1, 400) g;
  -- 12,000 other posts in two threads, and 6,000 plays on them, which the origin's reads must never touch.
  insert into acts (character, kind, thread, payload, seq, created_at)
  select casters[g % 5 + 1], 'post', case when g % 2 = 0 then t0 else t_other end, jsonb_build_object('body', 'Post ' || g), 1000 + g, now() - interval '19 days' + g * interval '1 second' from generate_series(1, 12000) g;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select a.character, 'card', a.thread, a.id, jsonb_build_object('card', 'orplain', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', a.created_at + interval '20 minutes'), a.created_at + interval '1 minute'
  from acts a where a.kind = 'post' and a.thread in (t0, t_other) and a.seq between 1001 and 7000;
  -- The spun thread holds 3,000 posts, and a plain thread 3,000 more.
  insert into acts (character, kind, thread, payload, seq, created_at)
  select casters[g % 5 + 1], 'post', spun_t, jsonb_build_object('body', 'Reply ' || g), 10 + g, now() - interval '10 days' + g * interval '1 second' from generate_series(1, 3000) g;
  insert into acts (character, kind, thread, payload, seq, created_at)
  select casters[g % 5 + 1], 'post', plain, jsonb_build_object('body', 'Plain ' || g), g, now() - interval '9 days' + g * interval '1 second' from generate_series(1, 3000) g;
  alter table acts enable trigger user;
  -- The kept rows of the plays, as the migrations' backfills fill them (the triggers that keep them were off for the bulk insert).
  insert into play_post select r.* from acts x cross join lateral play_row(x.id) r where x.kind in ('card', 'set') and x.target_act_id is not null and x.thread in (t0, t_other);
  insert into post_kinds (post, kind, plays, took) select pp.post, pp.kind, sum(c.plays), sum(c.took) from play_post pp cross join lateral play_post_counts(pp) c where pp.post in (select y.id from acts y where y.thread in (t0, t_other)) group by pp.post, pp.kind having sum(c.plays) > 0;
  analyze play_post; analyze post_kinds;
  -- The threads' counters follow the numbers written (pages are ranges of them, and the last page is the counter's).
  update threads t set next_seq = coalesce((select max(a.seq) from acts a where a.thread = t.id), 0) + 1 where t.id in (t0, t_other, spun_t, plain);
  analyze acts;
  if (select count(*) from acts where target_act_id = p and kind = 'card') is distinct from 400::bigint then raise exception 'the origin holds 400 plays'; end if;

  -- 1. The page that holds the first Act.
  -- What is bounded is what the origin's plays are looked up by: the 4 in force of the origin's 400 (the one kind's newest and most drawn are two of them) and their riders, read from acts_public by id, and no sequential scan of acts.
  -- What acts_public does besides for each Act it shows (probes of its veils, its edits and its ballots, each by a plan of its own that depends on what the instance holds) is the view's cost, the same for any Act read through it,
  -- and the page's bound of 90 holds it with the page's own 20 posts. The count is the transaction's, read around one call.
  n := pg_temp.check_origin_bound(rdr, spun_t);
  raise notice '1 the page that holds the origin fetched % rows of acts for an origin of 400 plays (4 in force), with 24,000 other Acts about', n;
  -- The document names the bound too: the 4 plays in force (no end of theirs, none was written), and the counts of 400.
  perform tests.become(rdr);
  doc := thread_page(spun_t, 1, null, 20, array['orfx']);
  perform tests.unbecome();
  if jsonb_array_length(doc -> 'origin' -> 'plays') is distinct from 4 or doc -> 'origin' ? 'more' or doc -> 'origin' -> 'counts' is distinct from jsonb_build_array(jsonb_build_object('post', p, 'card', 'orplain', 'all', 400, 'took', 400)) then
    raise exception '1 the origin shows the 4 plays in force of 400, counted 400: % %', jsonb_array_length(doc -> 'origin' -> 'plays'), doc -> 'origin' -> 'counts';
  end if;

  -- 2. A page that has no origin runs none of the origin's reads: another page of the spun thread, and a thread that was never spun.
  select * into r2 from pg_temp.page_read(rdr, spun_t, 2, 20, array['orfx']);
  select * into r3 from pg_temp.page_read(rdr, plain, 1, 20, array['orfx']);
  if r2.origin_calls > 0 then raise exception '2 page 2 of a spun thread ran a read of the origin (% calls of origin_moment)', r2.origin_calls; end if;
  if r3.origin_calls > 0 then raise exception '2 a page of a thread with no origin ran a read of the origin (% calls of origin_moment)', r3.origin_calls; end if;
  raise notice '2 a page with no origin ran none of the origin''s reads (% and % calls of origin_moment, % and % rows of acts)', r2.origin_calls, r3.origin_calls, r2.acts_fetched, r3.acts_fetched;
  -- The meter sees an origin: the same call on page 1 did run (the bound above checked it), so a zero here is a read that did not happen and not a blind meter. And the page that holds the origin costs little more than one without it.
  if r2.acts_fetched < 6 or r3.acts_fetched < 6 then raise exception '2 the meter sees % and % rows of acts on pages of 20 posts: it cannot tell a read that did not happen', r2.acts_fetched, r3.acts_fetched; end if;

  -- 3. The poison: a post_play_ids that answers the origin's whole history (400 plays) takes the page past its bound.
  declare saved text := pg_get_functiondef('post_play_ids(uuid[])'::regprocedure); got text;
  begin
    create or replace function post_play_ids(posts uuid[]) returns table (post uuid, play uuid) language sql stable security definer set search_path = public, pg_temp as $f$
      select x.post, x.play from play_post x where x.post = any (post_play_ids.posts)
    $f$;
    begin
      perform pg_temp.check_origin_bound(rdr, spun_t);
      got := null;
    exception when others then got := sqlstate || ' ' || sqlerrm;
    end;
    execute saved;
    if got is null or got not like '%ROWBOUND%' then raise exception '3 the origin''s row bound did not go red with a post_play_ids that answers the whole history: %', coalesce(got, 'it passed'); end if;
    raise notice '3 with the whole history answered: %', got;
  end;
end $$;

-- ---- 3. The polls of a page (supabase/migrations/0395_poll_reads.sql, Task 2 of docs/plans/2026-11-20-polls-plan.md) ----
-- thread_page now carries the current poll of each post it draws, with its counts and the voters of a public poll. The reads (pl_cur, pl_polls, pl_voters, pl_cast, pl_mine, and o_post that finds the origin's post) must cost what a page's
-- polls cost, bounded by the 50 voters each poll lists and by acts_ballots, never by the instance's Acts: a page of 20 posts, each with a public poll of 200 characters' ballots and 3 changes each (800 ballots a poll, 16,000 in all), among
-- the 12,000 other posts and 6,000 plays above. The reads are counted as case 1 counts them: the statistics around one call of thread_page.
--  3. The page of 20 posts with polls: no sequential scan of `acts`, and scans of acts_polls and acts_ballots; the voters handed on are 50 a poll (1,000 in all) and `votersMore` names each of the 20 polls; the counts are two passes over the 16,000 ballots at most
--     (poll_counts, inherent) and the voter list the newest of the poll's latest-ballot rows (poll_latest_ballots), stopped at 50 (60 rows of acts for the 20 polls since 2026-11-21; a walk of the newest ballots before, 3,300); the time is recorded in the notice and held to 5 s. Recorded 2026-11-20 on Postgres 16, localhost:
--     35,060 rows read under the poll CTEs, the voter lists 3,300 rows for the 20 polls (165 a poll; 25,765 in the one-statement form that read every ballot), 1,000 voters handed on, the plan's own time about 120-260 ms and the document's call about 200-370 ms (480 ms and 550 ms
--     when the voters were a DISTINCT ON over every ballot); the other cases above hold row counts (origin 423 rows for 400 plays) and no time, so these are the first.

do $$
declare
  ann uuid := tests.account('ps-ann'); rdr uuid := tests.account('ps-rdr');
  oa uuid := tests.character(ann, 'Ps Author'); rd uuid := tests.character(rdr, 'Ps Reader');
  voters uuid[] := '{}'; owners uuid[] := '{}'; t uuid := tests.thread('Ps polls'); other uuid := tests.thread('Ps other thread');
  p uuid; k integer; r record; doc jsonb; read_rows numeric; voters_out numeric; started timestamptz; took numeric; read0 numeric; read1 numeric; deep_id uuid; deep_at timestamptz; first_read numeric; deep_read numeric;
  -- The 5 s bound is nominal, scaled to the runner by tests.test_budget (docs/plans/2026-12-06-deterministic-e2e-design.md, section 4), the reference timed just before the call, and a TRIPWIRE past 2.5 times
  -- REF_NOMINAL: tests.test_budget's own reading on the machine the bound was set, 19.6 ms (median of five, 2026-12-06, an Intel Xeon at 2.30 GHz, 4 vCPUs, Postgres 16.15).
  REF_NOMINAL constant interval := interval '19.6 milliseconds';
  PAGE_BOUND constant interval := interval '5 seconds';
  live interval;
begin
  for k in 0..39 loop owners := owners || tests.account('ps-voter-' || k); end loop;
  for k in 1..200 loop voters := voters || tests.character(owners[k % 40 + 1], 'Ps Voter ' || k); end loop;
  -- 20 posts, each with a poll (a page of 20); a poll is a public one of three options.
  for k in 1..20 loop p := tests.post(oa, t, 'Poll post ' || k, now() - interval '3 days' + k * interval '1 minute'); end loop;
  alter table acts disable trigger user;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select oa, 'poll', t, a.id, jsonb_build_object('question', 'Best kart ' || a.seq || '?', 'options', '["Pipe Frame", "Badwagon", "Mach Bike"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', now() + interval '10 days'), a.created_at + interval '1 second'
  from acts a where a.thread = t and a.kind = 'post';
  -- 200 characters' ballots on each poll, and 3 changes each.
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select voters[c], 'ballot', t, l.id, jsonb_build_object('picks', jsonb_build_array((c + g + l.n) % 3)), now() - interval '2 days' + (g * 1000 + c) * interval '1 second' + l.n * interval '1 millisecond'
  from (select a.id, row_number() over (order by a.created_at) as n from acts a where a.thread = t and a.kind = 'poll') l, generate_series(1, 200) c, generate_series(1, 4) g;
  -- 12,000 other posts and 6,000 plays on them, which the page's polls must never touch.
  insert into acts (character, kind, thread, payload, seq, created_at)
  select oa, 'post', other, jsonb_build_object('body', 'Other ' || g), g, now() - interval '19 days' + g * interval '1 second' from generate_series(1, 12000) g;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select a.character, 'card', a.thread, a.id, jsonb_build_object('card', 'orplain', 'message', '', 'config', '{}'::jsonb, 'layer', 1), a.created_at + interval '1 minute'
  from acts a where a.kind = 'post' and a.thread = other and a.seq <= 6000;
  alter table acts enable trigger user;
  -- The ballots went in with the triggers off, so the latest ballot of each character (poll_latest_ballots, which the trigger keeps) is computed from them.
  perform rebuild_poll_latest_ballots();
  analyze acts;
  analyze poll_latest_ballots;
  if (select count(*) from acts where kind = 'ballot' and thread = t) is distinct from 16000::bigint then raise exception '3 the fixture holds 16,000 ballots'; end if;

  select * into r from pg_temp.page_read(rdr, t, 1, 20, '{}');
  read_rows := r.acts_fetched;
  voters_out := jsonb_array_length(r.doc -> 'voters');
  raise notice '3 a page of 20 polls of 800 ballots fetched % rows of acts and handed on % voters, among 16,000 ballots and 18,000 other Acts', read_rows, voters_out;
  if r.acts_scans > 0 then raise exception '3 the polls'' reads scan acts % times in sequence', r.acts_scans; end if;
  if r.ballots_scans < 1 or r.polls_scans < 1 then raise exception '3 the polls'' reads do not go through acts_polls and acts_ballots (% and % scans of them)', r.polls_scans, r.ballots_scans; end if;
  if voters_out is distinct from 1000::numeric then raise exception '3 the voters handed on are % for 20 polls of 200 voters: they are bounded by 50 a poll', voters_out; end if;
  -- The page's fetches are poll_counts' passes over the 16,000 ballots through acts_ballots_recent (two nodes of 16,000) and the polls' own rows; the voters' read is inside poll_voter_acts and is measured below from the
  -- statistics. A read that follows the instance's 18,000 other Acts is far above this.
  if read_rows > 2 * 16000 + 4000 then raise exception '3 the poll CTEs read % rows of acts for 16,000 ballots: two passes of the counts at most, they must be those of the polls'' own ballots and not the instance''s Acts', read_rows; end if;
  -- The voter list alone: the walk of the newest ballots stops at 50 voters, so for 20 polls it reads a few hundred rows each (64 of the newest and a probe for each), never the polls' 16,000 ballots.
  perform pg_stat_force_next_flush();
  read0 := (select idx_tup_fetch from pg_stat_xact_user_tables where relname = 'acts');
  perform count(*) from acts a, lateral poll_voter_acts(a.id, now() + interval '9 days', 50) where a.kind = 'poll' and a.thread = t;
  perform pg_stat_force_next_flush();
  read1 := (select idx_tup_fetch from pg_stat_xact_user_tables where relname = 'acts') - read0;
  raise notice '3 the voters of 20 polls of 800 ballots (50 each) fetched % rows of acts', read1;
  if read1 > 20 * 300 then raise exception '3 the voter list fetched % rows of acts for 20 polls of 800 ballots: it must walk the newest ballots and stop at 50 (a few hundred a poll), not read every ballot', read1; end if;
  -- A deep page of poll_ballots costs what the first does: page 10 of a poll of 800 ballots (the cursor is the 450th newest) fetches about as many rows of acts as page 1, since the keyset walks acts_ballots_recent from the cursor
  -- and stops at 51, where an offset would read the 450 before it.
  select b.id, b.created_at into deep_id, deep_at from acts b where b.kind = 'ballot' and b.target_act_id = (select id from acts where kind = 'poll' and thread = t order by created_at limit 1) order by b.created_at desc, b.id desc offset 449 limit 1;
  perform tests.become(rdr);
  perform pg_stat_force_next_flush();
  read0 := (select idx_tup_fetch from pg_stat_xact_user_tables where relname = 'acts');
  perform poll_ballots((select id from acts where kind = 'poll' and thread = t order by created_at limit 1));
  perform pg_stat_force_next_flush();
  first_read := (select idx_tup_fetch from pg_stat_xact_user_tables where relname = 'acts') - read0;
  read0 := (select idx_tup_fetch from pg_stat_xact_user_tables where relname = 'acts');
  perform poll_ballots((select id from acts where kind = 'poll' and thread = t order by created_at limit 1), deep_at, deep_id);
  perform pg_stat_force_next_flush();
  deep_read := (select idx_tup_fetch from pg_stat_xact_user_tables where relname = 'acts') - read0;
  perform tests.unbecome();
  raise notice '3 poll_ballots fetched % rows of acts for page 1 and % for page 10 of 800 ballots', first_read, deep_read;
  if deep_read > first_read + 100 or first_read > 600 then raise exception '3 page 10 of poll_ballots fetched % rows of acts and page 1 %: a keyset page must cost the same however deep (and a page is 50 ballots)', deep_read, first_read; end if;
  perform pg_stat_force_next_flush();
  read0 := (select idx_tup_fetch from pg_stat_xact_user_tables where relname = 'acts');
  perform tests.become(rdr);
  live := tests.test_budget(PAGE_BOUND, REF_NOMINAL);
  started := clock_timestamp();
  doc := thread_page(t, 1, null, 20, '{}');
  took := extract(epoch from clock_timestamp() - started) * 1000;
  perform tests.unbecome();
  perform pg_stat_force_next_flush();
  read1 := (select idx_tup_fetch from pg_stat_xact_user_tables where relname = 'acts') - read0;
  raise notice '3 the page of 20 polls took % ms in the document''s own call and fetched % rows of acts through indexes', round(took, 1), read1;
  if read1 > 3 * 16000 then raise exception '3 the page fetched % rows of acts for 20 polls of 800 ballots: the counts are passes over them (16,000 each) and the voters a few hundred a poll, not another pass each', read1; end if;
  if jsonb_array_length(doc -> 'polls') is distinct from 20 or jsonb_array_length(doc -> 'voters') is distinct from 1000 or jsonb_array_length(doc -> 'votersMore') is distinct from 20 or jsonb_array_length(doc -> 'voterCast') is distinct from 50 then
    raise exception '3 the document holds % polls, % voters, % polls with more, % heads: 20, 1,000, 20 and 50 are those of 20 polls of 200 voters (the 50 newest characters are the same on each poll, so 50 heads)', jsonb_array_length(doc -> 'polls'), jsonb_array_length(doc -> 'voters'), jsonb_array_length(doc -> 'votersMore'), jsonb_array_length(doc -> 'voterCast');
  end if;
  if took > extract(epoch from live) * 1000 then raise exception '3 a page of 20 polls of 800 ballots took % ms, over the bound of % ms (nominal 5000)', took, extract(epoch from live) * 1000; end if;
end $$;

-- ---- 4. A character that votes again and again (blocking finding B1 of the polls' review) ----
-- Nothing limits how often a character may change its ballot, so a poll's cost may not follow the number of ballots ever cast, only its voters: one public poll with 50 characters' single ballots and one more character that cast 20,000 ballots
-- (every one newer than the 50). The voter list (poll_voter_acts), the counts (poll_counts) and the page (thread_page) read a row of the poll's own for each character that voted (its latest ballot, poll_latest_ballots) and never walk the
-- superseded ones: each is read from the statistics, as case 3 reads them, and held to a few hundred rows however many ballots were cast. (Before the row existed: poll_voter_acts 36 s and thread_page 38 s for 200,000 re-votes.)
--  4. poll_voter_acts fetches under 1,000 rows of acts, poll_counts under 1,000 (and reads no acts by a sequential scan), the page's poll CTEs read under 1,000 rows of acts, and the counts and the voters are right: 51 voters, 50 listed.
do $$
declare
  ann uuid := tests.account('pr-ann'); rdr uuid := tests.account('pr-rdr'); fan uuid := tests.account('pr-fan');
  oa uuid := tests.character(ann, 'Pr Author'); fanc uuid := tests.character(fan, 'Pr Fan');
  voters uuid[] := '{}'; owner uuid; t uuid := tests.thread('Pr revoting'); p uuid; pl uuid; k integer; r record; doc jsonb;
  read0 numeric; read1 numeric; seq0 numeric; seq1 numeric; got record; listed integer; read_rows numeric;
begin
  for k in 1..10 loop
    owner := tests.account('pr-voter-' || k);
    for j in 1..5 loop voters := voters || tests.character(owner, 'Pr Voter ' || k || '-' || j); end loop;
  end loop;
  p := tests.post(oa, t, 'A poll that one character votes on again and again.', now() - interval '3 days');
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  values (oa, 'poll', t, p, jsonb_build_object('question', 'Re-voted?', 'options', '["Yes", "No", "Maybe"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', now() + interval '10 days'), now() - interval '3 days' + interval '1 second')
  returning id into pl;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select voters[g], 'ballot', t, pl, jsonb_build_object('picks', jsonb_build_array(g % 3)), now() - interval '2 days' + g * interval '1 second' from generate_series(1, 50) g;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select fanc, 'ballot', t, pl, jsonb_build_object('picks', jsonb_build_array(g % 3)), now() - interval '1 day' + g * interval '1 second' from generate_series(1, 20000) g;
  analyze acts;
  analyze poll_latest_ballots;
  if (select count(*) from acts where kind = 'ballot' and target_act_id = pl) is distinct from 20050::bigint then raise exception '4 the fixture holds 20,050 ballots'; end if;

  -- The voter list.
  perform pg_stat_force_next_flush();
  read0 := (select idx_tup_fetch + seq_tup_read from pg_stat_xact_user_tables where relname = 'acts');
  select count(*) into listed from poll_voter_acts(pl, now() + interval '9 days', 50);
  perform pg_stat_force_next_flush();
  read1 := (select idx_tup_fetch + seq_tup_read from pg_stat_xact_user_tables where relname = 'acts') - read0;
  raise notice '4 the voter list of a poll of 51 voters and 20,050 ballots listed % and fetched % rows of acts', listed, read1;
  if listed is distinct from 50 then raise exception '4 the voter list holds % for 51 voters (50 at most are listed)', listed; end if;
  if read1 >= 1000 then raise exception '4 the voter list fetched % rows of acts for a poll of 51 voters and 20,050 ballots: it must be bounded by the voters listed, never the ballots cast', read1; end if;

  -- The counts.
  perform pg_stat_force_next_flush();
  read0 := (select idx_tup_fetch + seq_tup_read from pg_stat_xact_user_tables where relname = 'acts');
  select c.counts, c.voters into got from poll_counts c where c.poll = pl;
  perform pg_stat_force_next_flush();
  read1 := (select idx_tup_fetch + seq_tup_read from pg_stat_xact_user_tables where relname = 'acts') - read0;
  raise notice '4 poll_counts for 51 voters and 20,050 ballots gave % of % voters and fetched % rows of acts', got.counts, got.voters, read1;
  if got.voters is distinct from 51 or (select sum(x) from unnest(got.counts) x) is distinct from 51::bigint then raise exception '4 poll_counts holds % voters and counts %: one counted ballot for each of 51 characters', got.voters, got.counts; end if;
  if read1 >= 1000 then raise exception '4 poll_counts fetched % rows of acts for 51 voters and 20,050 ballots: it must be bounded by the voters, never the ballots cast', read1; end if;

  -- The page.
  select * into r from pg_temp.page_read(rdr, t, 1, 20, '{}');
  read_rows := r.acts_fetched;
  if read_rows < 1 or r.ballots_scans + r.polls_scans < 1 then raise exception '4 the meter sees % rows of acts and % scans of the polls'' indexes on the page, so it cannot tell a bound', read_rows, r.ballots_scans + r.polls_scans; end if;
  raise notice '4 a page with that poll fetched % rows of acts', read_rows;
  -- It failed once, in a full run of 2026-12-27, and in none of some 120 runs since, so a failure says which indexes the rows came through.
  if read_rows >= 1000 then
    raise exception '4 the page fetched % rows of acts for 51 voters and 20,050 ballots: its poll reads must be bounded by the voters', read_rows
      using detail = (select string_agg(format('%s: %s scans, %s entries, %s rows', x.rel, x.scans - b.scans, x.entries - b.entries, x.fetched - b.fetched), '; ' order by x.entries - b.entries desc)
                      from tests.xstats() x join page_before b using (rel) where x.entries > b.entries);
  end if;
  -- The page of the character that voted 20,000 times: its own latest ballot is one row (my_latest_ballots), not its 20,000.
  select * into r from pg_temp.page_read(fan, t, 1, 20, '{}');
  read_rows := r.acts_fetched;
  raise notice '4 the same page for the character that voted 20,000 times fetched % rows of acts', read_rows;
  if read_rows >= 1000 then raise exception '4 the page of the character that cast 20,000 ballots fetched % rows of acts: its own ballot is one row, not its changes', read_rows; end if;
  perform tests.become(fan);
  doc := thread_page(t, 1, null, 20, '{}');
  perform tests.unbecome();
  if jsonb_array_length(doc -> 'myBallots') is distinct from 1 or (doc -> 'myBallots' -> 0 ->> 'picks') is distinct from '[2]' then raise exception '4 the re-voter reads % as its own ballots: its latest is the 20,000th, which picks 20000 %% 3 = 2', doc -> 'myBallots'; end if;
  perform tests.become(rdr);
  doc := thread_page(t, 1, null, 20, '{}');
  perform tests.unbecome();
  if jsonb_array_length(doc -> 'voters') is distinct from 50 or (doc -> 'polls' -> 0 ->> 'voters') is distinct from '51' then
    raise exception '4 the page holds % voters listed and the poll says % voters', jsonb_array_length(doc -> 'voters'), doc -> 'polls' -> 0 -> 'voters';
  end if;
end $$;

-- ---- 5. The infractions that name a visit (0467's visit_infractions) ----
-- thread_page finds the infractions that name a visit of its page through the partial index acts_infractions_by_visit (an infraction names its visit only in its payload), never by reading the instance's infractions:
-- (the infractions are of other characters, since a character's own warn points are read for its head) a page with one visit among 5,000 infractions that name other visits fetches a few rows of acts and scans acts in sequence not at all. The poison reads the infractions without the index (the payload field wrapped in a
-- concatenation, which the partial index cannot serve), and the same bound goes red on a sequential scan of acts.
--  5. The page of a thread with one visit, among 5,000 infractions of other visits: at most 60 rows of acts fetched and no sequential scan of acts; with visit_infractions read without the index, a scan.
do $$
declare
  ann uuid := tests.account('vi-ann'); rdr uuid := tests.account('vi-rdr');
  a uuid := tests.character(ann, 'Vi Author'); mod uuid; t uuid := tests.thread('Vi visits'); p uuid; v uuid; r record; got text; saved text; entries bigint;
begin
  p := tests.post(a, t, 'A visited post.', now() - interval '3 hours');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Vi Mod', 'vi-scale', 'persona', now() - interval '60 days') returning id into mod;
  perform set_config('kayfabb.staff_writer', 'on', true);
  v := tests.act(mod, 'visit', t, jsonb_build_object(
    'charges', jsonb_build_array(jsonb_build_object('rule_number', 1, 'board', (select board::text from threads where id = t), 'band', 'minor', 'cause', 'patrol', 'about_act', p::text)),
    'ends_at', now() + interval '1 hour', 'challenge', jsonb_build_object('kind', 'quiz'), 'line', 'Looking.'), p, now() - interval '2 hours');
  perform set_config('kayfabb.staff_writer', 'off', true);
  alter table acts disable trigger user;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select null, 'infraction', t, p, jsonb_build_object('character', gen_random_uuid()::text, 'about_act', p::text, 'band', 'minor', 'points', 1, 'rule_number', null, 'board', (select board::text from threads where id = t),
         'visit_act', case when g = 1 then v::text else gen_random_uuid()::text end, 'staff', 'vi', 'expires_at', (now() + interval '1 day')::text), now() - interval '1 hour' + g * interval '1 second'
  from generate_series(1, 5000) g;
  alter table acts enable trigger user;
  analyze acts;
  if (select count(*) from acts where kind = 'infraction' and payload ->> 'visit_act' = v::text) is distinct from 1::bigint then raise exception '5 the fixture holds one infraction that names the visit'; end if;
  select * into r from pg_temp.page_read(rdr, t, 1, 20, '{}');
  if jsonb_array_length(r.doc -> 'visits') is distinct from 1 then raise exception '5 the page holds % visits, not 1: the meter would see no read of them', jsonb_array_length(r.doc -> 'visits'); end if;
  if r.acts_fetched < 3 then raise exception '5 the meter sees % rows of acts on a page with a visit: it cannot tell a bound', r.acts_fetched; end if;
  if r.acts_fetched > 60 or r.acts_scans > 0 then raise exception '5 the page of a visit among 5,000 infractions fetched % rows of acts and scanned acts % times in sequence: at most 60 and none', r.acts_fetched, r.acts_scans; end if;
  raise notice '5 the page of a visit among 5,000 infractions fetched % rows of acts, no sequential scan', r.acts_fetched;
  -- The poison.
  saved := pg_get_functiondef('visit_infractions(uuid[])'::regprocedure);
  create or replace function visit_infractions(visits uuid[]) returns table (id uuid) language sql stable security definer set search_path = public, pg_temp as $f$
    select i.id from acts i where i.kind = 'infraction' and (i.payload ->> 'visit_act') || '' = any (array(select u::text from unnest(visits) u))
  $f$;
  select * into r from pg_temp.page_read(rdr, t, 1, 20, '{}');
  got := case when r.acts_fetched > 60 or r.acts_scans > 0 then 'ROWBOUND ' || r.acts_fetched || ' rows fetched, ' || r.acts_scans || ' scans' end;
  execute saved;
  if got is null then raise exception '5 the bound did not go red with the infractions read without the index'; end if;
  raise notice '5 without the index: %', got;
end $$;
