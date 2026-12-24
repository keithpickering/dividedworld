-- adoption_names and name_nfd made cheaper (supabase/migrations/0585_adoption_names_cost.sql; #2593): the same answers as before, which the copies below of 0011's folds and 0575's read give, and a bound on the
-- work of the read. The bound counts rows and calls, never seconds, so it does not move with the machine. What the read answers, case by case, is in 0553-agency.sql.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- ---- as they were: name_nfd and name_skeleton (0011), adoption_names (0575) ----
create function pg_temp.nfd_before(s text) returns text
language plpgsql stable as $$
declare
  chars text[] := '{}';
  classes integer[] := '{}';
  c text;
  d text;
  x text;
  k integer;
  i integer;
begin
  -- Plain ASCII has no decomposition and no mark: itself, with no lookup.
  if s !~ '[^\x01-\x7f]' then return coalesce(s, ''); end if;
  foreach c in array coalesce(string_to_array(s, null), '{}') loop
    select target into d from name_maps where kind = 'decompose' and source = c;
    foreach x in array string_to_array(coalesce(d, name_hangul(c), c), null) loop
      select class into k from name_classes where source = x;
      k := coalesce(k, 0);
      i := coalesce(array_length(chars, 1), 0);
      if k <> 0 then
        while i >= 1 and classes[i] > k loop i := i - 1; end loop;
      end if;
      chars := chars[1:i] || x || chars[i + 1:];
      classes := classes[1:i] || k || classes[i + 1:];
    end loop;
  end loop;
  return array_to_string(chars, '');
end $$;
create function pg_temp.skeleton_before(name text) returns text
language sql stable as $$
  select pg_temp.nfd_before(name_mapped(pg_temp.nfd_before(name_mapped(pg_temp.nfd_before(name_mapped(pg_temp.nfd_before(name), 'fold')), 'confusable')), 'fold'))
$$;
create function pg_temp.names_before(of_file uuid) returns jsonb
language sql stable as $$
  with own as materialized (
    select c.id, array[c.name_key, pg_temp.skeleton_before(normalize(c.name, NFKC))] as keys
    from adoption_files f join pound_stays s on s.id = f.stay join characters c on c.id = s."character" where f.id = of_file
  ),
  readings as materialized (
    select row_number() over () as r, d.reading
    from (
      select distinct btrim(regexp_replace(v.t, '[\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+', ' ', 'g'), ' ') as reading
      from adoption_letters l
      cross join lateral (select regexp_replace(l.body, '[\u00AD\u034F\u0600-\u0605\u061C\u06DD\u070F\u0890-\u0891\u08E2\u115F-\u1160\u17B4-\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFFB\U000110BD\U000110CD\U00013430-\U0001343F\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0000-\U000E0FFF]', '', 'g') as t) s
      cross join lateral (values (normalize(s.t, NFC)), (normalize(s.t, NFKC))) n(t)
      cross join lateral (values (n.t), (regexp_replace(n.t, '\[/?[a-z][a-z0-9]*(=[^\]]*)?\]|[*~`]|__+', '', 'gi'))) v(t)
      where l.file = of_file
    ) d
  ),
  pieces as materialized (
    select x.r, m.n, m.found[1] as piece
    from readings x
    cross join lateral regexp_matches(x.reading, '((?:(?![\u24B6-\u24E9\U0001F130-\U0001F189])[[:alnum:]\u0300-\u036F])+|.)', 'g') with ordinality m(found, n)
  ),
  -- name_skeleton costs milliseconds a call, so it is called for fifty characters at a time (a longer text costs more a character) and never once a piece: a fold works a character at a time, so a piece's key is its characters' folds put
  -- together. A newline, which no reading and no name holds, keeps them apart.
  folded as materialized (
    select u.ch, coalesce(u.key, '') as key
    from (
      select array_agg(d.ch order by d.ch) as chs, string_agg(d.ch, E'\n' order by d.ch) as joined
      from (select c.ch, (row_number() over () - 1) / 50 as chunk from (select distinct s.ch from readings x cross join lateral string_to_table(x.reading, null) s(ch)) c) d
      group by d.chunk
    ) g
    cross join lateral unnest(g.chs, string_to_array(pg_temp.skeleton_before(g.joined), E'\n')) u(ch, key)
  ),
  keyed as materialized (
    select d.piece, string_agg(f.key, '' order by s.k) as key
    from (select distinct p.piece from pieces p) d
    cross join lateral string_to_table(d.piece, null) with ordinality s(ch, k)
    join folded f on f.ch = s.ch
    group by d.piece
  ),
  placed as materialized (
    select p.r, p.n, p.piece = ' ' as blank, (sum(length(p.piece)) over w)::integer as ends, (sum(length(f.key)) over w)::integer as folds,
      -- The folds of the forty pieces that start here, so a candidate is cut from a short text: cutting one from the whole reading would walk the reading for every candidate.
      string_agg(f.key, '') over (partition by p.r order by p.n rows between current row and 39 following) as ahead
    from pieces p join keyed f on f.piece = p.piece
    window w as (partition by p.r order by p.n)
  ),
  -- Where each piece of a reading ends, in the reading and in its pieces' folds put end to end.
  laid as materialized (
    select q.r, array_agg(q.ends order by q.n) as ends, array_agg(q.folds order by q.n) as folds, array_agg(q.blank order by q.n) as blank from placed q group by q.r
  ),
  spans as materialized (
    select h.r, h.n as i, j, left(h.ahead, l.folds[j] - coalesce(l.folds[h.n - 1], 0)) as key
    from placed h join laid l on l.r = h.r
    cross join lateral generate_series(h.n::integer, least(cardinality(l.ends), h.n::integer + 39)) j
    where not h.blank and not l.blank[j] and l.ends[j] - coalesce(l.ends[h.n - 1], 0) <= 40
  ),
  -- How far the character's own name reaches, said at a piece or before it: a candidate that ends by there is inside it.
  mine as materialized (
    select h.r, h.n as i, max(o.j) over (partition by h.r order by h.n) as reach
    from placed h left join (select s.r, s.i, max(s.j) as j from spans s join own o on s.key = any (o.keys) group by s.r, s.i) o on o.r = h.r and o.i = h.n
  ),
  said as materialized (
    select distinct s.key from spans s join mine m on m.r = s.r and m.i = s.i where s.j > coalesce(m.reach, 0)
  ),
  -- The names not in NFKC form, folded from their plain spelling in the same way, twenty at a time.
  compat as materialized (
    select u.id, u.name, u.key
    from (
      select array_agg(d.id order by d.id) as ids, array_agg(d.name order by d.id) as names, string_agg(normalize(d.name, NFKC), E'\n' order by d.id) as joined
      from (select c.id, c.name, (row_number() over () - 1) / 20 as chunk from (select x.id, x.name from characters x where x.name is not nfkc normalized offset 0) c) d
      group by d.chunk
    ) g
    cross join lateral unnest(g.ids, g.names, string_to_array(pg_temp.skeleton_before(g.joined), E'\n')) u(id, name, key)
  ),
  found as (
    -- By the key, one probe each: the fence keeps the planner from reading the cast instead.
    select c.id, c.name from said k cross join lateral (select x.id, x.name from characters x where x.name_key = k.key offset 0) c
    union
    select c.id, c.name from compat c join said k on k.key = c.key
  )
  select coalesce(jsonb_agg(f.name order by f.name), '[]'::jsonb) from found f where f.id not in (select o.id from own o)
$$;

-- A whole number below `below`, and a pick from a list: the same for the same seed on every run.
create function pg_temp.roll(seed text, below integer) returns integer language sql immutable as $$
  select ((hashtextextended(seed, 0) % below + below) % below)::integer $$;
create function pg_temp.one(seed text, of_list text[]) returns text language sql immutable as $$
  select of_list[1 + pg_temp.roll(seed, cardinality(of_list))] $$;
-- Letters, look-alikes across scripts, marks alone and composed, circled and squared letters, what NFKC spells out, tags' and emphasis' marks, private and unmapped characters.
create function pg_temp.scraps(seed text, many integer) returns text language sql as $$
  select string_agg(pg_temp.one(seed || i, array['a', 'b', 'B', 'I', 'l', '1', '0', 'O', 'o', '-', '''', '’', '.', '[', ']', '(', ')', ' ', ' ', '_', 'é', E'e\u0301', E'\u0301', E'\u0327\u0301', '²', '①', 'Ⓐ', 'ⓑ', '🄰',
    'ﬁ', '™', '한', '가', 'а', 'ｂ', '⁗', '…', '⑽', 'ﷺ', '㍿', '*', 'ß', 'ſ', E'\u212A', 'Å', '½', '¨', '~', E'\uE000', '漢', '😀', '𝐚']), '' order by i) from generate_series(1, many) i $$;
-- A letter that says some names: as they are, in capitals, decomposed, and broken by a tag, a mark or a character no reader sees.
create function pg_temp.body(seed text, names text[], many integer) returns text language sql as $$
  select left(string_agg(case pg_temp.roll(seed || 'k' || i, 9)
    when 0 then ' ' when 1 then n.name when 2 then upper(n.name) when 3 then normalize(n.name, NFKD) when 4 then ', '
    when 5 then left(n.name, length(n.name) / 2) || pg_temp.one(seed || 't' || i, array['[b]', '[/b]', '**', '__', '_', '~~', '[h1]', '[url=x]', '`', E'\u200B', E'\u00AD', E'\n', E'\u3000'])
      || substr(n.name, length(n.name) / 2 + 1)
    else pg_temp.scraps(seed || 's' || i, 1 + i % 3) end, '' order by i), 1000)
  from generate_series(1, many) i cross join lateral (select pg_temp.one(seed || 'n' || i, names) as name) n $$;
-- A file and its letters written straight into the tables, on a stay of `own`: only what the read itself asks for.
create function pg_temp.file_of(own uuid, bodies text[]) returns uuid language plpgsql as $$
declare stay uuid := gen_random_uuid(); made uuid := gen_random_uuid();
begin
  set local session_replication_role = replica;
  insert into pound_stays (id, "character", owner, class_key, act) values (stay, own, gen_random_uuid(), 'alpha', gen_random_uuid());
  insert into adoption_files (id, stay, closes_at) values (made, stay, now());
  insert into adoption_letters (file, account, class_key, body, price) select made, gen_random_uuid(), 'alpha', b, 0 from unnest(bodies) b;
  set local session_replication_role = origin;
  return made;
end $$;

-- ---- the folds ----
-- One fold of all a file's characters is only cheap while a long text costs its length. The fold this replaced copied the text once a character: about half a minute here, where this one takes a fifth of a second, so the bound is far from both.
set local statement_timeout = '10s';
do $$ begin perform name_nfd((select string_agg(chr(983040 + i), '' order by i) from generate_series(1, 32000) i)); end $$;
set local statement_timeout to default;

do $$
declare bad text; long text; marks text[] := array(select z.source from name_classes z order by z.source collate "C");
begin
  select string_agg(distinct m.source, ' ') into bad from name_maps m where name_nfd(m.source) is distinct from pg_temp.nfd_before(m.source);
  perform pg_temp.expect(bad is null, 'name_nfd of a character: ' || bad);
  -- Runs of marks in every order, over starters, first in the text, and between Hangul.
  select string_agg(q.s, ' | ') into bad
  from (select (select string_agg(case when pg_temp.roll(i || 'w' || k, 4) = 0 then pg_temp.scraps(i || 'x' || k, 1) else pg_temp.one(i || 'c' || k, marks) end, '' order by k)
                from generate_series(1, 12) k) as s
        from generate_series(1, 300) i) q
  where name_nfd(q.s) is distinct from pg_temp.nfd_before(q.s) or name_skeleton(q.s) is distinct from pg_temp.skeleton_before(q.s);
  perform pg_temp.expect(bad is null, 'name_nfd of marks in a run: ' || bad);
  perform pg_temp.expect(name_nfd('') = '' and name_nfd(null) = '' and name_nfd(E'\u0301') = E'\u0301', 'name_nfd of nothing and of a mark alone');
  -- What adoption_names builds on: no character folds to nothing, and one that no fold mentions and that is no Hangul syllable is its own key.
  perform pg_temp.expect(not exists (select 1 from name_maps where target = ''), 'a character folds to nothing, and adoption_names keeps no place for it');
  select string_agg(chr(i), E'\n' order by i) into long from generate_series(161, 201546) i
  where i not between 44032 and 55203 and i not between 55296 and 57343 and (i < 12000 or i % 23 = 0) and not exists (select 1 from name_maps m where m.source = chr(i));
  perform pg_temp.expect(name_skeleton(long) = long, 'a character no fold mentions is not its own key');
  -- With JIT on, as a database has it unless told otherwise, each call compiled its query for a third of a second. The suite's own databases may have it off, so the setting itself is asked for.
  select string_agg(p.proname, ', ') into bad from pg_proc p where p.oid in ('name_nfd(text)'::regprocedure, 'adoption_names(uuid)'::regprocedure) and 'jit=off' <> all (coalesce(p.proconfig, '{}'));
  perform pg_temp.expect(bad is null, 'left to compile its query a call: ' || bad);
end $$;

-- ---- adoption_names answers as it did ----
do $$
declare names text[]; ids uuid[]; own integer; made uuid; turn integer; was jsonb; is_now jsonb; found integer := 0;
begin
  insert into characters (name, staff, staff_kind, debuted_at)
  select q.name, 'an-' || q.i, 'persona', now()
  from (select i, btrim(regexp_replace(pg_temp.scraps('name' || i, 1 + i % 7), ' +', ' ', 'g')) as name from generate_series(1, 160) i
        union all select 1000 + n, x from unnest(array['Biscuit', 'Old Biscuit', 'Old Biscuit Tin', 'Mr. T.', 'Az_Mark', '-', '--', '-.-', 'A.Z.B.Y.C.X.D.W.E.V.F.U.G.T.H.S.I.R.J.Q.']) with ordinality u(x, n)) q
  where q.name <> '' order by q.i on conflict do nothing;
  select array_agg(c.name order by c.staff), array_agg(c.id order by c.staff) into names, ids from characters c where c.staff like 'an-%';
  analyze characters;
  for turn in 1 .. 40 loop
    own := 1 + pg_temp.roll('own' || turn, cardinality(ids));
    made := pg_temp.file_of(ids[own], array(
      select pg_temp.body(turn || '/' || k, names[own] || array(select pg_temp.one(turn || 'pool' || p, names) from generate_series(1, 9) p), 10 + (turn * 7 + k * 5) % 50) from generate_series(1, 1 + turn % 3) k));
    was := pg_temp.names_before(made);
    is_now := adoption_names(made);
    perform pg_temp.expect(is_now = was, format('file %s of %s: %s, and it was %s; letters: %s', turn, names[own], is_now, was, (select jsonb_agg(l.body) from adoption_letters l where l.file = made)));
    found := found + jsonb_array_length(was);
  end loop;
  -- Forty characters is the longest name, and forty of the letter's is as far as one is looked for: spelled out in forty-one, a name with one letter that folds to two is not found, as it never was.
  insert into characters (name, staff, staff_kind, debuted_at) values ('ß' || repeat('ab-', 13), 'an-edge', 'persona', now());
  made := pg_temp.file_of(ids[1], array['So, ß' || repeat('ab-', 13) || ' it is.']);
  perform pg_temp.expect(adoption_names(made) @> jsonb_build_array('ß' || repeat('ab-', 13)) and adoption_names(made) = pg_temp.names_before(made), 'a name of forty characters: ' || adoption_names(made)::text);
  made := pg_temp.file_of(ids[1], array['So, ss' || repeat('ab-', 13) || ' it is.']);
  perform pg_temp.expect(not adoption_names(made) @> jsonb_build_array('ß' || repeat('ab-', 13)) and adoption_names(made) = pg_temp.names_before(made), 'a name spelled out in forty-one: ' || adoption_names(made)::text);
  perform pg_temp.expect(found > 400, 'the letters say too few names to compare by: ' || found);
end $$;

-- ---- what the read costs ----
-- Every row each step of the read handles, kept or passed over, from the plan as it ran: a count, so the same on a slow machine and a fast one.
create function pg_temp.work(made uuid) returns bigint language plpgsql as $$
declare plan json;
begin
  execute 'explain (analyze, timing off, format json) ' || replace((select p.prosrc from pg_proc p where p.oid = 'adoption_names(uuid)'::regprocedure), 'of_file', quote_literal(made) || '::uuid') into plan;
  return (select sum(((n ->> 'Actual Rows')::numeric + coalesce((n ->> 'Rows Removed by Filter')::numeric, 0) + coalesce((n ->> 'Rows Removed by Join Filter')::numeric, 0)) * (n ->> 'Actual Loops')::numeric)
          from jsonb_path_query(plan::jsonb, 'strict $.** ? (exists (@."Actual Loops"))') n)::bigint;
end $$;
do $$
declare own uuid; made uuid; label text; marks text[]; worked bigint; chars integer; folds bigint;
begin
  -- Names a few writers could hold to make their letters dear: each the start of the next.
  insert into characters (name, staff, staff_kind, debuted_at) select left(repeat('-.', 20), i), 'an-deep-' || i, 'persona', now() from generate_series(4, 40) i on conflict do nothing;
  -- And many not in NFKC form, which no index holds by their plain spelling, that begin as those letters do.
  insert into characters (name, staff, staff_kind, debuted_at) select '-' || substr(md5(i::text), 1, 20) || '²', 'an-many-' || i, 'persona', now() from generate_series(1, 400) i;
  analyze characters;
  select c.id into own from characters c where c.name = 'Biscuit';
  foreach label in array array['circled', 'opened out', 'nested'] loop
    marks := case label
      when 'circled' then array(select chr(9398 + k) from generate_series(0, 51) k) || array['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
      -- One character that NFKC makes three or four of, each a piece of its own.
      when 'opened out' then array['⁗', '⨌', '…', '⑴', '⑵', '⩴']
      else array['-', '.', '-.', '…', 'Ⓐ'] end;
    made := pg_temp.file_of(own, array(select left('[b]' || string_agg(pg_temp.one(label || k || '/' || c, marks), '' order by c), 1000) from generate_series(1, 6) k cross join generate_series(1, 997) c group by k));
    -- The letters' four readings, in characters.
    select sum(2 * (length(normalize(l.body, NFC)) + length(normalize(l.body, NFKC)))) into chars from adoption_letters l where l.file = made;
    worked := pg_temp.work(made);
    raise notice '%: % rows for % characters, % a character', label, worked, chars, round(worked::numeric / chars, 1);
    perform pg_temp.expect(worked < 60 * chars, format('adoption_names of %s letters handles %s rows for %s characters: %s for each, and 60 is the most', label, worked, chars, round(worked::numeric / chars, 1)));
  end loop;
  -- Twenty letters of a thousand different characters: folded together and never a few at a time.
  made := pg_temp.file_of(own, array(select string_agg(chr(19968 + k * 1000 + c), '' order by c) from generate_series(0, 19) k cross join generate_series(0, 999) c group by k));
  select coalesce(sum(f.calls), 0) into folds from pg_stat_xact_user_functions f where f.funcid = 'name_skeleton(text)'::regprocedure;
  perform adoption_names(made);
  select coalesce(sum(f.calls), 0) - folds into folds from pg_stat_xact_user_functions f where f.funcid = 'name_skeleton(text)'::regprocedure;
  perform pg_temp.expect(folds between 1 and 4, 'adoption_names folds in ' || folds || ' calls: the letters'' characters and the character''s own name are one each, and the names not in NFKC form two');
end $$;
