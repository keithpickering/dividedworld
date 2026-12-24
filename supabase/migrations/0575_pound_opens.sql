-- The Pound opens (docs/plans/2026-12-21-the-pound-plan.md, Task 16; design docs/plans/2026-12-21-the-pound-design.md, sections 1, 4 and 5). Grants, to signed-in players, and one function read more widely. No table or view changes.
--
--   give_up, reclaim (0550)        the caller's own character into the Pound and back. Each asks who owns the character before anything else.
--   write_letter (0545)            a letter for a waiting character, from a player who may adopt it.
--   pound_page (0555)              the characters waiting, the same for every caller.
--   punishments_now (0555, #2467)  the bans and bars on a character, for whoever holds it now.
--   placements_public (0555)       the adoptions, a character and a time, both public on the Act.
--   my_letters, my_pound (0555)    the caller's own letters and give-ups.
--
-- The page functions (0555) already ask whether their caller may read each of the three views, so they fill with no change to them.
--
-- Masks: give_up and reclaim refuse another player's character in the words they refuse no character. pound_page reads no caller, and no answer of it depends on who wrote, gave up or holds a character.
-- placements_public never says who took a character. my_letters and my_pound are filtered by auth.uid(). punishments_now answers the holder alone, and empty lists to anyone else.
-- Ways out: a waiting character is taken back by its player, adopted, or retired by an admin (0540). A letter's price comes back where its file is not ruled on (0545). Nothing here adds a state.
-- Busy instance: each read was measured with these grants on (supabase/tests/e2e/0028-cold-read-budget.ts); pound_page reads the stays open now, never the instance's past ones.
--
-- anon gets nothing. What the service alone runs (close_file, file_letters, files_due, refund_stale_files, move_mask, the adoption reads) and the Pound's tables stay as they were.

grant execute on function give_up(uuid), reclaim(uuid), write_letter(uuid, text, text), pound_page(timestamptz, uuid), punishments_now(uuid) to authenticated;
grant select on placements_public, my_letters, my_pound to authenticated;

-- adoption_names (0553), copied whole; it stays the service's alone. Only the second of a letter's two readings changes, so that a name a letter breaks with marks reaches the check that keeps it out of the
-- agency's line (#2311; `readings` in engine/system/adoption.ts takes the same marks out): without its tags, it is now also without a tag-like mark with a figure in it (`Grub[h1]ba`) and without the marks of
-- emphasis (`Grub**ba**`). It is one reading and not a third, since each reading costs as much as the first and the worst letters already take seconds.
-- What it misses: a name broken by single underscores (`Grub_ba_`), which are kept because names hold them, and a name broken by a tag
-- that itself holds one of the marks taken out, or is joined to the next word by one (`Grub[i]ba[/i]~Zed`).
create or replace function adoption_names(of_file uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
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
    cross join lateral unnest(g.chs, string_to_array(name_skeleton(g.joined), E'\n')) u(ch, key)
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
    cross join lateral unnest(g.ids, g.names, string_to_array(name_skeleton(g.joined), E'\n')) u(id, name, key)
  ),
  found as (
    -- By the key, one probe each: the fence keeps the planner from reading the cast instead.
    select c.id, c.name from said k cross join lateral (select x.id, x.name from characters x where x.name_key = k.key offset 0) c
    union
    select c.id, c.name from compat c join said k on k.key = c.key
  )
  select coalesce(jsonb_agg(f.name order by f.name), '[]'::jsonb) from found f where f.id not in (select o.id from own o)
$$;
