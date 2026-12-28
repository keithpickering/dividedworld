-- pool_named made cheap on a busy window (supabase/migrations/0615_pool_named_cost.sql; #2644): the same answers as before, which the copy below of 0600's gives, and a bound on its work. The bound counts rows and calls, never seconds,
-- so it does not move with the machine. What the signal answers, case by case, is in 0090-pool-signals.sql and 0600-staff-mentions.sql.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- ---- as it was (0600) ----
create function pg_temp.named_before(timestamptz, timestamptz) returns jsonb
language sql stable as $$
  with
  names as (
    select cp.staff, cp.id, regexp_replace(name_skeleton(cp.name), '\s+', ' ', 'g') as folded
    from characters_public cp
    where cp.staff is not null and cp.office is distinct from 'developer' and cp.office is distinct from 'anonymous' and cp.office is distinct from 'agency'
  ),
  pat as (
    select '(?<![[:alnum:]])(' || string_agg(regexp_replace(n.folded, '([^[:alnum:][:space:]])', '\\\1', 'g'), '|' order by length(n.folded) desc, n.folded)
           || ')(?![[:alnum:]])' as re
    from names n where n.folded <> ''
  ),
  posts as (
    select p.id, p.thread, p.created_at, c.staff as author_staff, p.current_payload ->> 'body' as raw, regexp_replace(coalesce(p.current_payload ->> 'body', ''), '\s+', ' ', 'g') as body
    from acts_public p join characters_public c on c.id = p.character
    where p.kind = 'post' and p.created_at >= $1 and p.created_at < $2
  ),
  -- The folds work a character at a time and never reach across a space, so a post's folded words are its words' folds put back with the
  -- spaces between: each distinct word of the day is folded once, not each occurrence. The test file holds this to the folds themselves.
  folded as materialized (
    select w.word, name_skeleton(w.word) as folded
    from (select x.word from posts p cross join lateral unnest(string_to_array(p.body, ' ')) x(word) group by x.word) w
  ),
  words as (
    select p.id, p.thread, p.created_at, p.author_staff,
           (select string_agg(f.folded, ' ' order by x.n) from unnest(string_to_array(p.body, ' ')) with ordinality x(word, n) join folded f on f.word = x.word) as folded
    from posts p
  ),
  -- Each post's mentions by id (pool_mentioned, 0600), read once a post: a post may say a name as often as it likes, and a player writes it.
  tagged as materialized (
    select p.id as post, m.id as who from posts p cross join lateral mention_ids(p.raw) m where p.raw like '%@[%'
  ),
  hits as (
    select distinct p.id, p.thread, p.created_at, n.staff
    from words p
    cross join pat
    cross join lateral regexp_matches(p.folded, pat.re, 'g') m
    join names n on n.folded = m[1]
    where n.staff is distinct from p.author_staff
      -- A post that mentions that persona counts as `mentioned` only.
      and not exists (select 1 from tagged g where g.post = p.id and g.who = n.id)
  ),
  ranked as (
    select h.*, row_number() over (partition by h.staff order by h.created_at desc, h.id desc) as rn, count(*) over (partition by h.staff) as n from hits h
  )
  select coalesce(jsonb_agg(jsonb_build_object('staff', r.staff, 'act', r.id, 'thread', r.thread, 'n', r.n) order by r.staff, r.created_at desc, r.id desc), '[]'::jsonb)
  from ranked r where r.rn <= 5
$$;

-- A whole number below `below`, and a pick from a list: the same for the same seed on every run.
create function pg_temp.roll(seed text, below integer) returns integer language sql immutable as $$
  select ((hashtextextended(seed, 0) % below + below) % below)::integer $$;
create function pg_temp.one(seed text, of_list text[]) returns text language sql immutable as $$
  select of_list[1 + pg_temp.roll(seed, cardinality(of_list))] $$;
-- A post: names as they are, in capitals, decomposed, in look-alikes, run into a word or broken by a space or a line break; mentions by id; odd words, loose marks and every kind of space.
create function pg_temp.body(seed text, names text[], ids uuid[], many integer) returns text language sql as $$
  select string_agg(case pg_temp.roll(seed || 'k' || i, 12)
    when 0 then n.name when 1 then upper(n.name) when 2 then normalize(n.name, NFKD) when 3 then translate(n.name, 'aeop', 'аеор')
    when 4 then n.name || pg_temp.one(seed || 'g' || i, array['s', '''s', '.', '1', E'\u0301', '']) when 5 then replace(n.name, ' ', pg_temp.one(seed || 'b' || i, array['  ', E'\n', E'\t', E'\u00A0', E'\r\n', E'\u2003']))
    when 6 then format('@[%s](%s)', n.name, n.id)
    else pg_temp.one(seed || 'w' || i, array['a', 'the', 'The', 'é', E'e\u0301', E'\u0301', E'\u0327\u0301b', '한글', '가', 'ｂot', '™', 'ß', '"', E'\\', '{}', '%', '[b]', '[/b]', '😀', E'\uE000', '', ' ', 'null']) end,
    pg_temp.one(seed || 's' || i, array[' ', ' ', ' ', '  ', E'\n', E'\n\n', '', E'\u00A0', E'\u2028']) order by i)
  from generate_series(1, many) i
  cross join lateral (select names[r.at] as name, ids[r.at] as id from (select 1 + pg_temp.roll(seed || 'n' || i, cardinality(names)) as at) r) n $$;

-- ---- the cast ----
do $$
begin
  perform tests.character(tests.account('pc-ann'), 'Pc Ann');
  insert into characters (name, staff, staff_kind, debuted_at)
  select x.name, 'pc-' || x.i, 'persona', now()
  from unnest(array['Clerk', 'Clerk of Works', 'Works', 'Old Zoë', 'Mr. T.', 'Bot (2)', 'Straße', 'A', '한글 Bot', 'Back\Slash', 'x*y', 'Pope']) with ordinality x(name, i);
end $$;

-- ---- pool_named answers as it did ----
do $$
declare
  ann uuid := (select id from characters where name = 'Pc Ann'); th uuid := tests.thread('Pc same');
  names text[]; ids uuid[]; base timestamptz := '2045-03-01T00:00:00Z'; turn integer; i integer; many integer; words integer; p uuid; was jsonb; is_now jsonb; found integer := 0;
begin
  select array_agg(c.name order by c.staff), array_agg(c.id order by c.staff) into names, ids from characters c where c.staff like 'pc-%';
  for turn in 1 .. 60 loop
    many := pg_temp.roll('many' || turn, 9);   -- none, some of the time
    for i in 1 .. many loop
      words := 1 + pg_temp.roll(turn || 'len' || i, 25);
      if pg_temp.roll(turn || 'by' || i, 4) = 0 then
        perform set_config('kayfabb.staff_writer', 'on', true);
        perform tests.post(ids[1 + pg_temp.roll(turn || 'who' || i, cardinality(ids))], th, 'x' || pg_temp.body(turn || '/' || i, names, ids, words), base + turn * interval '1 hour' + i * interval '1 second');
        perform set_config('kayfabb.staff_writer', '', true);
      else
        p := tests.post(ann, th, 'x ' || pg_temp.body(turn || '/' || i, names, ids, words), base + turn * interval '1 hour' + i * interval '1 second');
        if pg_temp.roll(turn || 'edit' || i, 5) = 0 then
          perform tests.act(ann, 'edit', th, jsonb_build_object('body', 'y ' || pg_temp.body(turn || 'e' || i, names, ids, words)), p, base + turn * interval '1 hour' + interval '1 minute');
        end if;
      end if;
    end loop;
    was := pg_temp.named_before(base + turn * interval '1 hour', base + turn * interval '1 hour' + interval '30 minutes');
    is_now := pool_named(base + turn * interval '1 hour', base + turn * interval '1 hour' + interval '30 minutes');
    perform pg_temp.expect(is_now = was, format('window %s: %s, and it was %s', turn, is_now, was));
    found := found + jsonb_array_length(was);
  end loop;
  was := pg_temp.named_before(base, base + interval '30 days');
  is_now := pool_named(base, base + interval '30 days');
  perform pg_temp.expect(is_now = was and (select max((e ->> 'n')::integer) from jsonb_array_elements(was) e) > 20, format('every window at once: %s, and it was %s', is_now, was));
  perform pg_temp.expect(found > 300, 'the posts name too few to compare by: ' || found);
  perform pg_temp.expect(pool_named(base - interval '2 days', base - interval '1 day') = '[]', 'a window with no post names someone');
end $$;

-- ---- what it costs ----
-- Every row each step handles, kept or passed over, from the plan as it ran: a count, so the same on a slow machine and a fast one.
create function pg_temp.work(since timestamptz, until timestamptz) returns bigint language plpgsql as $$
declare plan json;
begin
  execute 'explain (analyze, timing off, format json) ' || replace(replace((select p.prosrc from pg_proc p where p.oid = 'pool_named(timestamptz,timestamptz)'::regprocedure), '$1', quote_literal(since) || '::timestamptz'), '$2', quote_literal(until) || '::timestamptz') into plan;
  return (select sum(((n ->> 'Actual Rows')::numeric + coalesce((n ->> 'Rows Removed by Filter')::numeric, 0) + coalesce((n ->> 'Rows Removed by Join Filter')::numeric, 0)) * (n ->> 'Actual Loops')::numeric)
          from jsonb_path_query(plan::jsonb, 'strict $.** ? (exists (@."Actual Loops"))') n)::bigint;
end $$;
create function pg_temp.folds(since timestamptz, until timestamptz) returns bigint language plpgsql as $$
declare before bigint;
begin
  select coalesce(sum(f.calls), 0) into before from pg_stat_xact_user_functions f where f.funcid = 'name_skeleton(text)'::regprocedure;
  perform pool_named(since, until);
  return (select coalesce(sum(f.calls), 0) - before from pg_stat_xact_user_functions f where f.funcid = 'name_skeleton(text)'::regprocedure);
end $$;
-- The characters name_nfd looks up one by one: none of a plain ASCII text's, all of any other's. One read of name_classes each.
create function pg_temp.looked_up(since timestamptz, until timestamptz) returns bigint language plpgsql as $$
declare before bigint;
begin
  select coalesce(s.seq_scan, 0) + coalesce(s.idx_scan, 0) into before from pg_stat_xact_user_tables s where s.relid = 'name_classes'::regclass;
  perform pool_named(since, until);
  return (select coalesce(s.seq_scan, 0) + coalesce(s.idx_scan, 0) - before from pg_stat_xact_user_tables s where s.relid = 'name_classes'::regclass);
end $$;
do $$
declare
  ann uuid := (select id from characters where name = 'Pc Ann'); th uuid := tests.thread('Pc cost');
  small timestamptz := '2046-03-01T00:00:00Z'; big timestamptz := '2046-04-01T00:00:00Z'; few bigint; lots bigint; calls_few bigint; calls_lots bigint;
begin
  -- Posts whose words are each said once, and one with a curly quote that every post says: two hundred, then sixteen hundred, on the statistics a window fresh since the last analyze has, and again on true ones.
  perform tests.post(ann, th, md5('a' || i) || ' ' || md5('b' || i) || ' and the Clerk’s', small + i * interval '1 second') from generate_series(1, 200) i;
  perform tests.post(ann, th, md5('c' || i) || ' ' || md5('d' || i) || ' and the Clerk’s', big + i * interval '1 second') from generate_series(1, 1600) i;
  calls_few := pg_temp.folds(small, small + interval '1 day');
  calls_lots := pg_temp.folds(big, big + interval '1 day');
  perform pg_temp.expect(calls_few > 0 and calls_lots = calls_few, format('the names and words of 200 posts fold in %s calls, and of 1600 in %s', calls_few, calls_lots));
  few := pg_temp.looked_up(small, small + interval '1 day');
  lots := pg_temp.looked_up(big, big + interval '1 day');
  raise notice 'characters looked up: % for 200 posts, % for 1600', few, lots;
  perform pg_temp.expect(few > 0 and lots = few, format('the same odd word in every post has %s characters looked up in 200 posts, and %s in 1600', few, lots));
  for turn in 1 .. 2 loop
    few := pg_temp.work(small, small + interval '1 day');
    lots := pg_temp.work(big, big + interval '1 day');
    raise notice 'rows handled: % for 200 posts, % for 1600', few, lots;
    perform pg_temp.expect(lots < 12 * few, format('eight times the posts take %s times the rows (%s, then %s), and 12 is the most', round(lots::numeric / few, 1), few, lots));
    analyze acts;
  end loop;
end $$;
