-- pool_named (0600) made cheap on a busy window (#2644). It answers exactly what it did; supabase/tests/0615-pool-named-cost.sql holds it to a copy of the old one, and to a bound on its work.
--
-- Two things grew badly with the window's distinct words:
--   1. Each was folded by a call of its own, and name_skeleton costs far more a call than a character. Now all are folded in two calls: one for the plain ASCII words, whose
--      text name_nfd (0585) answers as it is, and one for the rest, so one accent or curly quote in the window does not send every word through its character by character pass.
--   2. Each post looked for its words by reading the whole list of them, so the work was the posts times the words. Now it finds each by key.
--
-- Discloses nothing new; the same owner and grants, which `create or replace` keeps. No state is added.

create or replace function pool_named(timestamptz, timestamptz) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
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
  -- The folds work a character at a time and never reach across a space or a line break, so a post's folded words are its words' folds put back with the spaces between. Each distinct word of the window is folded once, the ASCII ones
  -- in one call and the rest in another, a line break between them (no word holds one: the body's were made spaces), and each post finds its words' folds by key in one map. A join would do the same on a good plan; on a bad one each
  -- post read every word.
  spoken as materialized (
    select array_agg(distinct x.word) as said from posts p cross join lateral unnest(string_to_array(p.body, ' ')) x(word) group by x.word ~ '[^\x01-\x7f]'
  ),
  folds as materialized (
    select jsonb_object_agg(f.word, coalesce(f.folded, '')) as of_word
    from spoken s cross join lateral unnest(s.said, string_to_array(name_skeleton(array_to_string(s.said, E'\n')), E'\n')) f(word, folded)
  ),
  words as materialized (
    select p.id, p.thread, p.created_at, p.author_staff,
           (select string_agg((select f.of_word from folds f) ->> x.word, ' ' order by x.n) from unnest(string_to_array(p.body, ' ')) with ordinality x(word, n)) as folded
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
