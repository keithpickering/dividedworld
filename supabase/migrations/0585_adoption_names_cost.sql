-- adoption_names (0553, 0575) made cheap enough to be asked on any letters (#2593). It answers exactly what it did; supabase/tests/0585-adoption-names-cost.sql holds it to a copy of the old one, and to a bound on its work.
--
-- Why: PostgREST's statements are cut at 8 s (the service role has no limit of its own and takes `authenticator`'s), and letters written to be slow took longer. A ruling cut off waits, is asked again each run and ends in the
-- 48-hour refund, so a few writers could have kept a character from being adopted. Two things cost:
--   1. Forty candidates, one for each length a name may have, were cut out, sorted and looked up at every place a name could begin.
--      Now each place makes one probe, for the nearest name at or before what follows it, and only that name's own beginnings can be the names said there.
--   2. name_nfd (0011) copied its whole text once a character, so name_skeleton had to be fed fifty characters at a time, at milliseconds a call.
--      Now it is one ordered pass, and a file's distinct characters are folded in one call.
--
--   name_nfd                 the same decomposition and order of marks; every key of a name is what it was. engine/rules/names.ts is unchanged.
--   characters_name_key_c    name_key in the order of its characters whatever the database's collation, for the nearest name before a text.
--   adoption_names           the same signature and grants: the service's alone.
--
-- Discloses nothing new. No state is added.
-- Busy instance: the read costs with one file's letters and one probe for each distinct place in them, whatever the cast. Only the names not in NFKC form are read and folded whole, by their own index, as before: that part
-- grows with how many there are, and never with how many there are times the places in the letters.

-- Canonical decomposition, as 0011 says: each code point to its full decomposition, then each run of marks after a starter (combining class 0) in order of class, marks of one class keeping theirs. Said as a sort: by how
-- many starters came so far, then class, then place. The two reads are keyed lookups inside the row, so a short name pays for its own characters and never for the tables, and the plan is kept, so it is
-- not planned a call. Without `jit = off` the planner, which takes any text for a thousand characters, has the query compiled for every short name: a third of a second a call where the database's JIT is on.
create or replace function name_nfd(s text) returns text
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
begin
  -- Plain ASCII has no decomposition and no mark: itself, with no lookup.
  if s !~ '[^\x01-\x7f]' then return coalesce(s, ''); end if;
  return (
    select coalesce(string_agg(r.x, '' order by r.run, r.class, r.n, r.k), '')
    from (
      select p.x, p.n, p.k, p.class, count(*) filter (where p.class = 0) over (order by p.n, p.k) as run
      from (
        select x.ch as x, c.n, x.k, coalesce((select z.class from name_classes z where z.source = x.ch), 0) as class
        from string_to_table(s, null) with ordinality c(ch, n)
        cross join lateral string_to_table(coalesce(
          (select m.target from name_maps m where m.kind = 'decompose' and m.source = c.ch),
          case when ascii(c.ch) between 44032 and 55203 then name_hangul(c.ch) end,
          c.ch), null) with ordinality x(ch, k)
      ) p
    ) r);
end $$;

create index characters_name_key_c on characters (name_key collate "C");

-- The characters some letter of a file names, for the check that holds the agency's line (engine/system/adoption.ts, which checks again by its own rule): this list may be wider than that rule and never narrower. A
-- letter is read as that code reads it: without the characters no reader sees, composed and folded, each also without its formatting tags and marks of emphasis (0575 says which, and what that misses), with single spaces.
-- A name may begin and end at the edge of a run of letters and digits, or at any other character but a space (the circled and squared letters, which Postgres counts as letters and the check does not, are each on their
-- own), and spans at most 40 characters, the longest name. What lies between is looked up by its skeleton, which is what name_key holds. A name said inside the file's own character's name ("Biscuit" in "Old Biscuit") does
-- not count.
create or replace function adoption_names(of_file uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp set jit = off as $$
  with own as materialized (
    select c.id, array[c.name_key, name_skeleton(normalize(c.name, NFKC))] as keys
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
  -- Each distinct character once. One that no fold mentions, and that is no Hangul syllable, is its own key; the rest are folded in one call, kept apart by a newline, which no reading and no name holds.
  alphabet as materialized (
    select d.ch, ascii(d.ch) between 44032 and 55203 or exists (select 1 from name_maps m where m.source = d.ch) as folds
    from (select distinct s.ch from readings x cross join lateral string_to_table(x.reading, null) s(ch)) d
  ),
  folded as materialized (
    select k.ch, k.key collate "C" as key, k.ch = ' ' as blank, k.ch ~ '(?![\u24B6-\u24E9\U0001F130-\U0001F189])[[:alnum:]\u0300-\u036F]' as word
    from (
      select a.ch, a.ch as key from alphabet a where not a.folds
      union all
      select u.ch, u.key
      from (select array_agg(a.ch order by a.ch) as chs, string_agg(a.ch, E'\n' order by a.ch) as joined from alphabet a where a.folds) g
      cross join lateral unnest(g.chs, string_to_array(name_skeleton(g.joined), E'\n')) u(ch, key)
    ) k
  ),
  -- The readings a character a row: its fold, where that begins in the reading's folds put end to end, how far the folds of the forty characters from here reach, and whether a name may begin here. `ends` is as long as the
  -- fold, with an x at its last place where a name may end, so that one cut of the two texts keeps them in step.
  laid as materialized (
    select s.r, s.n, s.r * 1000000 + (s.n - 1) / 40 as block, s.key, s."before", coalesce(lead(s."before", 40) over (partition by s.r order by s.n), 2147483647) - s."before" as ahead, not s.blank and not (s.word and s.follows) as starts,
      lpad(case when s.blank or s.word and s.followed then ' ' else 'x' end, length(s.key)) as ends
    from (
      select x.r, c.n::integer as n, f.key, f.blank, f.word, coalesce(lag(f.word) over w, false) as follows, coalesce(lead(f.word) over w, false) as followed,
        (sum(length(f.key)) over w)::integer - length(f.key) as "before"
      from readings x cross join lateral string_to_table(x.reading, null) with ordinality c(ch, n) join folded f on f.ch = c.ch
      window w as (partition by x.r order by c.n)
    ) s
  ),
  -- Those texts in blocks of forty characters, each with the next, so that a cut is made from a short text and never walks the whole reading.
  -- A block's number is its own among all the readings', so that the two meet on one key: on a reading and a place in it, Postgres 17 joined by the reading alone and threw the other blocks away one by one.
  blocks as materialized (
    select b.block, b."before", b.key || coalesce(lead(b.key) over w, '') as key, b.ends || coalesce(lead(b.ends) over w, '') as ends
    from (
      select l.r, l.block, min(l."before") as "before", string_agg(l.key, '' order by l.n) as key, string_agg(l.ends, '' order by l.n) as ends
      from laid l group by l.r, l.block
    ) b
    window w as (partition by b.r order by b.block)
  ),
  starts as materialized (
    select l.r, l.n, l."before", substr(b.key, l."before" - b."before" + 1, l.ahead) as key, substr(b.ends, l."before" - b."before" + 1, l.ahead) as ends
    from laid l join blocks b on b.block = l.block where l.starts
  ),
  -- How far into what follows the character's own name reaches, said here or before: a name that ends by there is inside it.
  mine as materialized (
    select s.key, s.ends, max(s."before" + s.own) over (partition by s.r order by s.n) - s."before" as inside
    from (
      select z.r, z.n, z."before", z.key, z.ends, greatest(
        case when starts_with(z.key, o.keys[1]) and substr(z.ends, length(o.keys[1]), 1) = 'x' then length(o.keys[1]) end,
        case when starts_with(z.key, o.keys[2]) and substr(z.ends, length(o.keys[2]), 1) = 'x' then length(o.keys[2]) end) as own
      from starts z cross join own o
    ) s
  ),
  -- What follows a place, with the ends left in it: the same wherever it stands, so each is looked up once.
  openings as materialized (
    select distinct m.key, m.ends
    from (select q.key, case when q.inside > 0 then overlay(q.ends placing repeat(' ', least(q.inside, length(q.ends))) from 1) else q.ends end as ends from mine q) m
    where strpos(m.ends, 'x') > 0
  ),
  -- The names not in NFKC form, by their plain spelling, folded in two calls: those spelled in ASCII, which name_nfd takes at once, and the rest.
  compat as materialized (
    select u.id, u.key collate "C" as key
    from (
      select array_agg(c.id order by c.id) as ids, string_agg(c.plain, E'\n' order by c.id) as joined
      from (select x.id, normalize(x.name, NFKC) as plain from characters x where x.name is not nfkc normalized offset 0) c
      group by c.plain ~ '[^\x01-\x7f]'
    ) g
    cross join lateral unnest(g.ids, string_to_array(name_skeleton(g.joined), E'\n')) u(id, key)
  ),
  -- The nearest name at or before an opening. Every name the opening begins with sorts between itself and the opening, and so does all that begins with that name: the nearest is one of them, or begins with each. So the
  -- names said there are among the nearest one's own beginnings, looked up once for each nearest name. No more of an opening matters than the nearest one's length, and cut to that, most are the same; where the two
  -- do not share a first character, no name is said.
  -- By name_key the index gives it. The names of `compat` have no index, so they are sorted in among the openings and the last one passed is the nearest: one sort, however many there are, and never each against each.
  nearest as materialized (
    select distinct left(n.key, length(n.name)) as key, left(n.ends, length(n.name)) as ends, n.name
    from (
      select o.key, o.ends, c.name_key as name from openings o
      cross join lateral (select x.name_key from characters x where x.name_key collate "C" <= o.key order by x.name_key collate "C" desc limit 1) c
      union all
      select s.key, s.ends, s.name
      from (
        select w.key, w.ends, max(w.name) over (order by w.key) as name
        from (select o.key, o.ends, null as name from openings o where exists (select 1 from compat) union all select c.key, null, c.key from compat c) w
      ) s
      where s.ends is not null
    ) n
    where left(n.name, 1) = left(n.key, 1)
  ),
  beginnings as materialized (
    select k.name as nearest, left(k.name, m) as key from (select distinct n.name from nearest n) k cross join lateral generate_series(1, length(k.name)) m
  ),
  stems as materialized (
    select b.nearest, c.id, b.key from beginnings b cross join lateral (select x.id from characters x where x.name_key = b.key offset 0) c
    union all
    select b.nearest, c.id, b.key from beginnings b join compat c on c.key = b.key
  ),
  found as materialized (
    select distinct s.id from nearest n join stems s on s.nearest = n.name where starts_with(n.key, s.key) and substr(n.ends, length(s.key), 1) = 'x'
  )
  select coalesce(jsonb_agg(c.name order by c.name), '[]'::jsonb) from found f join characters c on c.id = f.id where f.id not in (select o.id from own o)
$$;
