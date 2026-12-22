-- The reads that draw a character's name in a list carry its current square avatar (docs/plans/2026-12-17-list-faces-plan.md, Task 1; design
-- docs/plans/2026-12-17-list-faces-design.md). `avatar_square` is character_profiles.avatar_square for the row's character when the read runs: null where the
-- character has no profile row or no avatar, and on a row with no character. Each function is copied whole from its latest definition and gains that one key.
--
-- 1. standings_page, copied from 0368_client_reads_plan_once.sql: a last column. A returned table cannot gain a column in place, so it is dropped and made
--    again with the grants 0030_screens_reads.sql gave.
-- 2. results_page, copied from 0368_client_reads_plan_once.sql: the same, with the grants of 0099_season_results.sql. Its query is wrapped, so the face is
--    looked up only for the page's rows. A finished season's rows keep the name frozen at its end and show the face the character has now.
-- 3. season_page, copied from 0368_client_reads_plan_once.sql: its two column lists over the functions above name the new column.
-- 4. news_faces, new: adds the face to each name in a news item's `top`, `debuts` and `turns`. A tally's and a roster entry's names are stored in an Act's
--    payload and in roster_entries.record, which are never written again, so the face is joined as they are read. An element that is no object is left as it
--    is; one that names no character gets null.
-- 5. season_news, copied from 0445_persona_lines.sql: what it returns passes its detail through news_faces.
-- 6. admin_awards, copied from 0492_sprite_trophies.sql: each award gains the awarded character's face.
-- 7. search_posts and search_threads, copied from 0393_forged_quotes.sql: `people` reads the face with the name.
--
-- Masks: an avatar is public, so every caller reads the same value and nothing is computed from who asks or from who owns a character. No state is added.
-- A busy instance: one lookup by primary key for each name on a page.

-- ------------------------------------------------------------------------------------------------------------ 1. standings_page ----

drop function standings_page(integer, integer);

create function public.standings_page(page_offset integer, page_limit integer)
 returns table("character" uuid, name text, standing integer, place bigint, avatar_square text)
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
 set plan_cache_mode = force_generic_plan
 set jit = off
as $function$
#variable_conflict use_column
begin
  return query
  with recursive start as materialized (
    select s.amount, s.name from standings s
    where s.season = (select standings_season())
    order by s.amount desc, s.name
    offset greatest(page_offset, 0) limit 1
  ), page as materialized (
    select x.character, x.name, x.amount, row_number() over (order by x.amount desc, x.name) as n
    from ((select s.character, s.name, s.amount from standings s
           where s.season = (select standings_season()) and s.amount = (select amount from start) and s.name >= (select name from start)
           order by s.name limit least(greatest(page_limit, 0), 1000))
          union all
          (select s.character, s.name, s.amount from standings s
           where s.season = (select standings_season()) and s.amount < (select amount from start)
           order by s.amount desc, s.name limit least(greatest(page_limit, 0), 1000))) x
    order by x.amount desc, x.name
    limit least(greatest(page_limit, 0), 1000)
  ), above(amount) as (
    (select s.amount from standings s where s.season = (select standings_season()) and s.amount > (select amount from start) and (select amount from start) > 0
     order by s.amount desc limit 1)
    union all
    select (select s.amount from standings s
            where s.season = (select standings_season()) and s.amount > (select amount from start) and s.amount < a.amount order by s.amount desc limit 1)
    from above a where a.amount is not null
  ), head as materialized (
    select 1 + (select count(a.amount) from above a) as place
  )
  select p.character, p.name, p.amount, case when p.amount > 0 then h.place + dense_rank() over (order by p.amount desc) - 1 end,
    (select f.avatar_square from character_profiles f where f.character = p.character)
  from page p cross join head h
  order by p.n;
end
$function$;
revoke execute on function standings_page(integer, integer) from public, anon, authenticated;
grant execute on function standings_page(integer, integer) to authenticated;

-- ------------------------------------------------------------------------------------------------------------ 2. results_page ----

drop function results_page(integer, integer);

create function public.results_page(in_season integer, page integer)
 returns table("character" uuid, name text, place integer, standing integer, shown jsonb, avatar_square text)
 language plpgsql
 stable
 set search_path to 'public', 'pg_temp'
 set plan_cache_mode = force_generic_plan
 set jit = off
as $function$
#variable_conflict use_column
begin
  return query
  -- The face is looked up for the page's own rows, never for the ones the offset passes over.
  SELECT p.*,
     (select f.avatar_square from character_profiles f where f.character = p."character")
    FROM (
    SELECT r."character",
       r.name,
       r.place,
       r.standing,
       r.shown
      FROM season_results r
     WHERE (r.season = ( SELECT f.id
              FROM seasons_finished f
             WHERE (f.number = results_page.in_season)))
     ORDER BY r.standing DESC, r.name, r."character"
    OFFSET ((LEAST(GREATEST(COALESCE(results_page.page, 1), 1), 10000) - 1) * 50)
    LIMIT 50
    ) p
   ORDER BY p.standing DESC, p.name, p."character";
end
$function$;
revoke execute on function results_page(integer, integer) from public, anon, authenticated;
grant execute on function results_page(integer, integer) to authenticated;

-- ------------------------------------------------------------------------------------------------------------ 3. season_page ----

create or replace function public.season_page(in_tab text, in_season integer, in_character uuid, in_page integer)
 returns jsonb
 language plpgsql
 stable
 set search_path to 'public', 'pg_temp'
 set plan_cache_mode = force_generic_plan
 set jit = off
as $function$
#variable_conflict use_column
begin
  return (
  WITH cur AS (
          SELECT s.number
            FROM current_season s
          LIMIT 1
         ), fin AS (
          SELECT f.number,
             f.starts_at,
             f.ends_at,
             f.results_at,
             f.characters
            FROM finished_seasons() f(number, starts_at, ends_at, results_at, characters)
         ), mode AS (
          SELECT
                 CASE
                     WHEN (in_tab = 'news'::text) THEN 'news'::text
                     WHEN ((in_season IS NULL) OR (NOT (in_season IS DISTINCT FROM ( SELECT c.number
                        FROM cur c)))) THEN 'standings'::text
                     WHEN (EXISTS ( SELECT 1
                        FROM fin f
                       WHERE (f.number = season_page.in_season))) THEN 'results'::text
                     ELSE 'missing'::text
                 END AS m
         ), pl AS (
          SELECT
                 CASE
                     WHEN ((( SELECT mode.m
                        FROM mode) = 'results'::text) AND (in_character IS NOT NULL)) THEN result_place(in_season, in_character)
                     ELSE NULL::integer
                 END AS place
         ), pg AS (
          SELECT
                 CASE
                     WHEN (in_page IS NOT NULL) THEN LEAST(GREATEST(in_page, 1), 10000)
                     ELSE LEAST(GREATEST(COALESCE(((( SELECT pl.place
                        FROM pl) / 50) + 1), 1), 1), 10000)
                 END AS page
         ), st AS (
          SELECT s."character",
             s.name,
             s.standing,
             s.place,
             s.avatar_square,
             s.n
            FROM standings_page(((( SELECT pg.page
                    FROM pg) - 1) * 50),
                 CASE
                     WHEN (( SELECT mode.m
                        FROM mode) = 'standings'::text) THEN 50
                     ELSE 0
                 END) WITH ORDINALITY s("character", name, standing, place, avatar_square, n)
         ), rs AS (
          SELECT r."character",
             r.name,
             r.place,
             r.standing,
             r.shown,
             r.avatar_square,
             r.n
            FROM results_page(
                 CASE
                     WHEN (( SELECT mode.m
                        FROM mode) = 'results'::text) THEN season_page.in_season
                     ELSE NULL::integer
                 END, ( SELECT pg.page
                    FROM pg)) WITH ORDINALITY r("character", name, place, standing, shown, avatar_square, n)
         ), nw AS (
          SELECT n.ordinality AS o,
             (to_jsonb(n.*) - 'ordinality'::text) AS item
            FROM season_news(NULL::timestamp with time zone, 20) WITH ORDINALITY n(kind, act, thread, seq, at, season, name, quote, count, detail, ordinality)
           WHERE (( SELECT mode.m
                    FROM mode) = 'news'::text)
         )
  SELECT
         CASE ( SELECT mode.m
                FROM mode)
             WHEN 'missing'::text THEN NULL::jsonb
             WHEN 'news'::text THEN jsonb_build_object('season', ( SELECT to_jsonb(s.*) AS to_jsonb
                FROM current_season s
              LIMIT 1), 'news', COALESCE(( SELECT jsonb_agg(x.item ORDER BY x.o) AS jsonb_agg
                FROM nw x), '[]'::jsonb))
             WHEN 'standings'::text THEN jsonb_build_object('season', ( SELECT to_jsonb(s.*) AS to_jsonb
                FROM current_season s
              LIMIT 1), 'finished', COALESCE(( SELECT jsonb_agg(to_jsonb(f.*) ORDER BY f.number DESC) AS jsonb_agg
                FROM fin f), '[]'::jsonb), 'page', ( SELECT pg.page
                FROM pg), 'standings', COALESCE(( SELECT jsonb_agg((to_jsonb(x.*) - 'n'::text) ORDER BY x.n) AS jsonb_agg
                FROM st x), '[]'::jsonb), 'size', ( SELECT z.characters
                FROM season_size z
              LIMIT 1), 'reveals', COALESCE(( SELECT jsonb_agg(to_jsonb(r.*) ORDER BY r.at, ((r.act)::text COLLATE "C")) AS jsonb_agg
                FROM ( SELECT v.act,
                         v."character",
                         v.class,
                         v.at,
                         v.via,
                         v.thread
                        FROM class_reveals v
                       WHERE (v."character" IN ( SELECT x."character"
                                FROM st x))) r), '[]'::jsonb), 'turns', COALESCE(( SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.at, ((t.act)::text COLLATE "C")) AS jsonb_agg
                FROM ( SELECT u.act,
                         u."character",
                         u.at,
                         u.was
                        FROM turns_announced u
                       WHERE (u."character" IN ( SELECT x."character"
                                FROM st x))) t), '[]'::jsonb))
             ELSE jsonb_build_object('season', ( SELECT to_jsonb(s.*) AS to_jsonb
                FROM current_season s
              LIMIT 1), 'finished', COALESCE(( SELECT jsonb_agg(to_jsonb(f.*) ORDER BY f.number DESC) AS jsonb_agg
                FROM fin f), '[]'::jsonb), 'page', ( SELECT pg.page
                FROM pg), 'place', ( SELECT pl.place
                FROM pl), 'results', COALESCE(( SELECT jsonb_agg((to_jsonb(x.*) - 'n'::text) ORDER BY x.n) AS jsonb_agg
                FROM rs x), '[]'::jsonb))
         END AS jsonb_build_object
  );
end
$function$;

-- ------------------------------------------------------------------------------------------------------------ 4. news_faces ----

-- A list element that is no object, or names no character, never fails the read. plpgsql with the reads' settings, as 0466 keeps the helpers a screen read reaches.
create function news_faces(detail jsonb) returns jsonb
language plpgsql stable set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $function$
begin
  return (
    select news_faces.detail || coalesce(jsonb_object_agg(l.key, coalesce((
      select jsonb_agg(case when jsonb_typeof(e.entry) = 'object' then e.entry || jsonb_build_object('avatar_square', (
               select f.avatar_square from character_profiles f
               where f.character = case when e.entry ->> 'character' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (e.entry ->> 'character')::uuid end))
             else e.entry end order by e.n)
      from jsonb_array_elements(l.value) with ordinality e(entry, n)), '[]'::jsonb)), '{}'::jsonb)
    from jsonb_each(news_faces.detail) l
    where l.key in ('top', 'debuts', 'turns') and jsonb_typeof(l.value) = 'array'
  );
end
$function$;
revoke execute on function news_faces(jsonb) from public, anon, authenticated;

-- ------------------------------------------------------------------------------------------------------------ 5. season_news ----

create or replace function public.season_news(before timestamp with time zone DEFAULT NULL::timestamp with time zone, most integer DEFAULT 20)
 returns setof season_news_row
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
 set plan_cache_mode = force_generic_plan
 set jit = off
as $function$
#variable_conflict use_column
begin
  return query
  with
  lim as (select coalesce($1, 'infinity'::timestamptz) as b, greatest(1, least(coalesce($2, 20), 50)) as k),
  ann as (select (select (s.value #>> '{}')::uuid from settings s where s.key = 'systemAnnouncements') as thread),
  r_floor as (
    select coalesce((select s.results_at from seasons s where s.results_at is not null and s.results_at < (select b from lim)
                     order by s.results_at desc, s.number desc offset (select k - 1 from lim) limit 1), '-infinity'::timestamptz) as at
  ),
  results as (
    select 'results'::text as kind, null::uuid as act, null::uuid as thread, null::integer as seq, s.results_at as at, s.number as season,
           null::text as name, null::text as quote, coalesce(s.results_count, 0) as count,
           jsonb_build_object('top', (
             select coalesce(jsonb_agg(jsonb_build_object('character', t.character, 'name', t.name, 'place', t.place, 'standing', t.standing, 'shown', t.shown)
                                       order by t.place, t.name, t.character), '[]'::jsonb)
             from (select r.* from season_results r where r.season = s.id and r.standing > 0 and r.place is not null order by r.standing desc, r.name, r.character limit 3) t)) as detail
    from seasons s
    where s.results_at is not null and s.results_at < (select b from lim) and s.results_at >= (select at from r_floor)
  ),
  t_floor as (
    select coalesce((select n.landed_at from news_landed n where n.kind in ('tally', 'announcements', 'roster') and n.landed_at < (select b from lim)
                     order by n.landed_at desc, n.act desc offset (select k - 1 from lim) limit 1), '-infinity'::timestamptz) as at
  ),
  tallies as (
    select (case when n.kind = 'roster' then 'roster' else 'tally' end)::text as kind, a.id as act, a.thread, a.seq, n.landed_at as at,
           case when n.kind = 'tally' then (a.payload ->> 'season')::integer when n.kind = 'roster' then (select s.number from seasons s where s.id = re.season) else (select s.number from seasons s where s.turns_thread = a.thread) end as season,
           null::text as name, null::text as quote,
           case when n.kind = 'tally' then tally_names(a.payload)
                when n.kind = 'roster' then coalesce((re.record ->> 'landedCount')::integer, 0)
                else (select count(*) from acts x where x.kind = 'announce' and x.thread = a.thread and x.created_at = a.created_at)::integer end as count,
           case when n.kind = 'tally' then
             jsonb_build_object('debuts', case when jsonb_typeof(a.payload -> 'debuts') = 'array' then a.payload -> 'debuts' else '[]'::jsonb end,
                                'turns', case when jsonb_typeof(a.payload -> 'turns') = 'array' then a.payload -> 'turns' else '[]'::jsonb end)
           when n.kind = 'roster' then jsonb_build_object('turns', case when jsonb_typeof(re.record -> 'landed') = 'array' then re.record -> 'landed' else '[]'::jsonb end)
           else (
             select jsonb_build_object(
               'debuts', coalesce(jsonb_agg(f.entry order by f.seq) filter (where f.what = 'debut'), '[]'::jsonb),
               'turns', coalesce(jsonb_agg(f.entry order by f.seq) filter (where f.what = 'turn'), '[]'::jsonb))
             from (
               select x.seq, x.payload ->> 'what' as what,
                      jsonb_build_object('character', x.character, 'name', c.name)
                        || case when x.payload ? 'class' then jsonb_build_object('class', x.payload -> 'class') else '{}'::jsonb end
                        || case when x.payload ? 'was' then jsonb_build_object('was', x.payload -> 'was') else '{}'::jsonb end as entry
               from acts x join characters c on c.id = x.character
               where x.kind = 'announce' and x.thread = a.thread and x.created_at = a.created_at
               order by x.seq limit 20
             ) f) end as detail
    from news_landed n join acts a on a.id = n.act
    left join roster_entries re on n.kind = 'roster' and re.acts[1] = a.id
    where n.kind in ('tally', 'announcements', 'roster') and n.landed_at < (select b from lim) and n.landed_at >= (select at from t_floor)
  ),
  boss_all as materialized (
    select 'bossArrived'::text as kind, h.boss as who, h.landed_at as at, h.number as season, 'bossArrival'::text as line, h.thread as handover_thread, h.handover as handover_id from season_boss_changes h
    where h.landed_at < (select b from lim)
    union all
    select 'bossLeft', h.outgoing, h.landed_at, case when h.cause = 'departure' then h.number else h.number - 1 end, 'bossFarewell', h.thread, h.handover from season_boss_changes h
    where h.outgoing is not null and h.landed_at < (select b from lim)
  ),
  boss_page as (
    select * from boss_all c
    where c.at >= coalesce((select c2.at from boss_all c2 order by c2.at desc offset (select k - 1 from lim) limit 1), '-infinity'::timestamptz)
  ),
  bosses as (
    select c.kind, p.id as act, p.thread, p.seq, c.at, c.season, (select ch.name from characters ch where ch.staff = c.who) as name,
           left(p.body, 600) as quote, null::integer as count, null::jsonb as detail
    from boss_page c
    -- A handover whose arrival was owed (lines_owed, 0445): the arrival is the post its payment made, by the debt's key (facts.handover), and no other post stands for it; a handover recorded before there was a debt is read as it was.
    cross join lateral (select exists (select 1 from lines_owed w where w.line_key = 'bossArrival' and w.facts ->> 'handover' = c.handover_id::text and c.line = 'bossArrival') as owed) ow
    left join lateral (
      select a.id, a.thread, a.seq, public_payload(a.payload, version_hidden(a.id), a.id) ->> 'body' as body
      from lines_owed w join lines_paid pd on pd.owed = w.id join acts a on a.id = pd.act
      where ow.owed and w.line_key = 'bossArrival' and w.facts ->> 'handover' = c.handover_id::text
      order by w.id limit 1
    ) po on true
    left join lateral (
      -- A handover with a thread of its own: the Boss's first post there, by the thread's (thread, seq) index. An older handover has none: the Boss's first post in the announcements thread at that instant, by created_at. Each branch is its own lateral so each keeps its own index; one OR across both made the planner give up the created_at probe.
      select a.id, a.thread, a.seq, public_payload(a.payload, version_hidden(a.id), a.id) ->> 'body' as body
      from characters ch join acts a on a.thread = c.handover_thread and a.character = ch.id
      where not ow.owed and c.handover_thread is not null and ch.staff = c.who and a.kind = 'post'
        and stock_lines(c.line, c.who) is not null
      order by a.seq limit 1
    ) ph on true
    left join lateral (
      select a.id, a.thread, a.seq, public_payload(a.payload, version_hidden(a.id), a.id) ->> 'body' as body
      from characters ch join acts a on a.character = ch.id
      where not ow.owed and c.handover_thread is null and ch.staff = c.who and a.created_at = c.at and a.kind = 'post' and a.thread = (select thread from ann)
        and stock_lines(c.line, c.who) is not null
      order by a.seq limit 1
    ) pa on true
    cross join lateral (select coalesce(po.id, ph.id, pa.id) as id, coalesce(po.thread, ph.thread, pa.thread) as thread, coalesce(po.seq, ph.seq, pa.seq) as seq, coalesce(po.body, ph.body, pa.body) as body) p
  ),
  merged as (
    select * from results union all select * from tallies union all select * from bosses
  )
  select m.kind, m.act, m.thread, m.seq, m.at, m.season, m.name, m.quote, m.count, news_faces(m.detail)
  from merged m
  where m.at >= coalesce((select m2.at from merged m2 order by m2.at desc offset (select k - 1 from lim) limit 1), '-infinity'::timestamptz)
  order by m.at desc, m.kind, m.act nulls first;
end
$function$;

-- ------------------------------------------------------------------------------------------------------------ 6. admin_awards ----

CREATE OR REPLACE FUNCTION public.admin_awards(before timestamp with time zone DEFAULT NULL::timestamp with time zone, most integer DEFAULT 20, before_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
declare
  size integer := least(greatest(coalesce(most, 20), 1), 100);
begin
  perform only_admins('reads the trophies given');
  return (
    with page as (
      select a as aw, row_number() over (order by a.at desc, a.id desc) as n from trophy_awards a
      -- `a.at > '-infinity'` is always true; it lets this page, and no other read, use the partial index trophy_awards_at_id.
      where a.at > '-infinity'::timestamptz and (a.at, a.id) < (coalesce(before, 'infinity'), coalesce(before_id, '00000000-0000-0000-0000-000000000000'::uuid))
      order by a.at desc, a.id desc
      limit size + 1
    )
    select jsonb_build_object(
      'awards', coalesce((select jsonb_agg(jsonb_build_object('award', (p.aw).id, 'trophy', (p.aw).trophy, 'name', k.name, 'art', k.art, 'belt', k.belt, 'character', (p.aw).character, 'to', c.name,
                            'avatar_square', (select f.avatar_square from character_profiles f where f.character = (p.aw).character),
                            'sprite', case when k.art_width <= 16 and k.art_height <= 16 then jsonb_build_object('width', k.art_width, 'height', k.art_height) end,
                            'by', trophy_given_by(p.aw), 'at', (p.aw).at, 'line', (p.aw).line,
                            'reversed', exists (select 1 from trophy_reversals r where r.award = (p.aw).id)) order by p.n)
                          from page p join trophy_kinds k on k.key = (p.aw).trophy join characters c on c.id = (p.aw).character where p.n <= size), '[]'::jsonb),
      'kinds', coalesce((select jsonb_agg(jsonb_build_object('key', k.key, 'name', k.name, 'belt', k.belt, 'made', k.made_by is not null, 'art', k.art,
                            'sprite', case when k.art_width <= 16 and k.art_height <= 16 then jsonb_build_object('width', k.art_width, 'height', k.art_height) end) order by k.name, k.key) from trophy_kinds k), '[]'::jsonb),
      'more', exists (select 1 from page p where p.n > size)));
end $function$;

-- ------------------------------------------------------------------------------------------------------------ 7. the search reads ----

create or replace function public.search_posts(q text, author uuid, board uuid, from_at timestamp with time zone, to_at timestamp with time zone, titles_only boolean, sort text, after jsonb, per_page integer)
 returns jsonb
 language plpgsql
 stable
 set search_path to 'public', 'pg_temp'
 set plan_cache_mode = force_generic_plan
 set jit = off
as $function$
#variable_conflict use_column
begin
  perform
         CASE
             WHEN (char_length(COALESCE(q, ''::text)) > 200) THEN screen_refusal('a search is at most 200 characters'::text)
             WHEN ((sort IS NOT NULL) AND (sort <> ALL (ARRAY['relevance'::text, 'newest'::text, 'oldest'::text]))) THEN screen_refusal('sort is relevance, newest or oldest'::text)
             WHEN ((COALESCE(per_page, 20) < 1) OR (COALESCE(per_page, 20) > 50)) THEN screen_refusal('a page holds 1 to 50 results'::text)
             WHEN (from_at >= to_at) THEN screen_refusal('the range ends before it begins'::text)
             WHEN ((after IS NOT NULL) AND (NOT search_cursor_ok(after, ((COALESCE(sort, 'relevance'::text) = 'relevance'::text) AND (btrim(COALESCE(q, ''::text)) <> ''::text))))) THEN screen_refusal('that is not a cursor this search gave'::text)
             ELSE NULL::integer
         END AS "case";
  return (
  WITH k AS MATERIALIZED (
          SELECT (btrim(COALESCE(q, ''::text)) <> ''::text) AS has_q
         ), cfg AS MATERIALIZED (
          SELECT COALESCE(search_posts.per_page, 20) AS pp,
             COALESCE(( SELECT ((x.settings ->> 'searchRankPool'::text))::integer AS int4
                    FROM screen_settings x
                  LIMIT 1), 5000) AS pool,
             COALESCE(( SELECT ((x.settings ->> 'postsPerPage'::text))::integer AS int4
                    FROM screen_settings x
                  LIMIT 1), 20) AS thread_pp,
                 CASE
                     WHEN (COALESCE(search_posts.sort, 'relevance'::text) = 'relevance'::text) THEN
                     CASE
                         WHEN k.has_q THEN 'relevance'::text
                         ELSE 'newest'::text
                     END
                     ELSE search_posts.sort
                 END AS s
            FROM k
         ), tsq AS MATERIALIZED (
          SELECT
                 CASE
                     WHEN ( SELECT k.has_q
                        FROM k) THEN websearch_to_tsquery(search_lang(), q)
                     ELSE NULL::tsquery
                 END AS t
         ), au AS MATERIALIZED (
          SELECT
                 CASE
                     WHEN (author IS NULL) THEN NULL::uuid
                     WHEN (EXISTS ( SELECT 1
                        FROM characters_public c
                       WHERE (c.id = search_posts.author))) THEN author
                     ELSE '00000000-0000-0000-0000-000000000000'::uuid
                 END AS id
         ), c AS MATERIALIZED (
          SELECT ((after ->> 'rank'::text))::double precision AS rank,
             ((after ->> 'at'::text))::timestamp with time zone AS at,
             ((after ->> 'act'::text))::uuid AS act
           WHERE (after IS NOT NULL)
         ), m AS MATERIALIZED (
          SELECT search_matches.act,
             search_matches.thread,
             search_matches.board,
             search_matches.title,
             search_matches."character",
             search_matches.created_at,
             search_matches.words
            FROM search_matches(search_posts.q, ( SELECT au.id
                    FROM au), search_posts.board, search_posts.from_at, search_posts.to_at, COALESCE(search_posts.titles_only, false), ( SELECT (cfg.s <> 'oldest'::text)
                    FROM cfg),
                 CASE
                     WHEN (( SELECT cfg.s
                        FROM cfg) <> 'relevance'::text) THEN ( SELECT c.at
                        FROM c)
                     ELSE NULL::timestamp with time zone
                 END,
                 CASE
                     WHEN (( SELECT cfg.s
                        FROM cfg) <> 'relevance'::text) THEN ( SELECT c.act
                        FROM c)
                     ELSE NULL::uuid
                 END,
                 CASE
                     WHEN (( SELECT cfg.s
                        FROM cfg) = 'relevance'::text) THEN (( SELECT cfg.pool
                        FROM cfg) + 1)
                     ELSE (( SELECT cfg.pp
                        FROM cfg) + 1)
                 END) search_matches(act, thread, board, title, "character", created_at, words)
         ), cnt AS MATERIALIZED (
          SELECT count(*) AS n
            FROM search_matches(search_posts.q, ( SELECT au.id
                    FROM au), search_posts.board, search_posts.from_at, search_posts.to_at, COALESCE(search_posts.titles_only, false), true, NULL::timestamp with time zone, NULL::uuid, 1001) search_matches(act, thread, board, title, "character", created_at, words)
         ), ranked AS MATERIALIZED (
          SELECT x.act,
             x.thread,
             x.board,
             x.title,
             x."character",
             x.created_at,
             x.words,
             x.rn,
                 CASE
                     WHEN (( SELECT cfg.s
                        FROM cfg) = 'relevance'::text) THEN (ts_rank_cd(x.words, ( SELECT tsq.t
                        FROM tsq), 1))::double precision
                     ELSE (0)::double precision
                 END AS rank
            FROM ( SELECT m.act,
                     m.thread,
                     m.board,
                     m.title,
                     m."character",
                     m.created_at,
                     m.words,
                     row_number() OVER (ORDER BY m.created_at DESC, m.act DESC) AS rn
                    FROM m) x
           WHERE ((( SELECT cfg.s
                    FROM cfg) <> 'relevance'::text) OR (x.rn <= ( SELECT cfg.pool
                    FROM cfg)))
         ), page AS MATERIALIZED (
          SELECT r.act,
             r.thread,
             r.board,
             r.title,
             r."character",
             r.created_at,
             r.words,
             r.rn,
             r.rank,
             row_number() OVER (ORDER BY r.rank DESC,
                 CASE
                     WHEN (cfg.s = 'oldest'::text) THEN r.created_at
                     ELSE NULL::timestamp with time zone
                 END,
                 CASE
                     WHEN (cfg.s <> 'oldest'::text) THEN r.created_at
                     ELSE NULL::timestamp with time zone
                 END DESC,
                 CASE
                     WHEN (cfg.s = 'oldest'::text) THEN r.act
                     ELSE NULL::uuid
                 END,
                 CASE
                     WHEN (cfg.s <> 'oldest'::text) THEN r.act
                     ELSE NULL::uuid
                 END DESC) AS n
            FROM ranked r,
             cfg
           WHERE ((cfg.s <> 'relevance'::text) OR (NOT (EXISTS ( SELECT 1
                    FROM c))) OR (ROW(r.rank, r.created_at, r.act) < ROW(( SELECT c.rank
                    FROM c), ( SELECT c.at
                    FROM c), ( SELECT c.act
                    FROM c))))
           ORDER BY (row_number() OVER (ORDER BY r.rank DESC,
                 CASE
                     WHEN (cfg.s = 'oldest'::text) THEN r.created_at
                     ELSE NULL::timestamp with time zone
                 END,
                 CASE
                     WHEN (cfg.s <> 'oldest'::text) THEN r.created_at
                     ELSE NULL::timestamp with time zone
                 END DESC,
                 CASE
                     WHEN (cfg.s = 'oldest'::text) THEN r.act
                     ELSE NULL::uuid
                 END,
                 CASE
                     WHEN (cfg.s <> 'oldest'::text) THEN r.act
                     ELSE NULL::uuid
                 END DESC))
          LIMIT (( SELECT cfg_1.pp
                    FROM cfg cfg_1) + 1)
         ), shown AS MATERIALIZED (
          SELECT p.act,
             p.thread,
             p.board,
             p.title,
             p."character",
             p.created_at,
             p.words,
             p.rn,
             p.rank,
             p.n
            FROM page p
           WHERE (p.n <= ( SELECT cfg.pp
                    FROM cfg))
         ), people AS MATERIALIZED (
          SELECT cp.id,
             cp.name,
             (select f.avatar_square from character_profiles f where f.character = cp.id) AS avatar_square
            FROM characters_public cp
           WHERE (cp.id IN ( SELECT s."character"
                    FROM shown s))
         ), places AS MATERIALIZED (
          SELECT b.id,
             b.slug,
             b.name
            FROM boards_now b
           WHERE (b.id IN ( SELECT s.board
                    FROM shown s))
         )
  SELECT jsonb_build_object('count', ( SELECT cnt.n
            FROM cnt), 'more', (( SELECT cnt.n
            FROM cnt) > 1000), 'pooled', ((( SELECT cfg.s
            FROM cfg) = 'relevance'::text) AND (( SELECT count(*) AS count
            FROM m) > ( SELECT cfg.pool
            FROM cfg))), 'results', COALESCE(( SELECT jsonb_agg(jsonb_build_object('act', s.act, 'thread', s.thread, 'title', s.title, 'board', s.board, 'board_slug', pl.slug, 'board_name', pl.name, 'seq', a.seq, 'page', (GREATEST((1)::numeric, ceil(((a.seq)::numeric / (( SELECT cfg.thread_pp
                    FROM cfg))::numeric))))::integer, 'character', s."character", 'name', pe.name, 'avatar_square', pe.avatar_square, 'created_at', s.created_at, 'snippet',
                 CASE
                     WHEN (( SELECT tsq.t
                        FROM tsq) IS NULL) THEN "left"(regexp_replace(bbcode_plain((a.current_payload ->> 'body'::text), act_forged(a.current_payload)), '\s+'::text, ' '::text, 'g'::text), 200)
                     ELSE ts_headline(search_lang(), bbcode_plain((a.current_payload ->> 'body'::text), act_forged(a.current_payload)), ( SELECT tsq.t
                        FROM tsq), 'StartSel=<<,StopSel=>>,MaxFragments=1,MaxWords=30,MinWords=12'::text)
                 END, 'cards', search_post_cards(s.act)) ORDER BY s.n) AS jsonb_agg
            FROM (((shown s
              JOIN acts_public a ON ((a.id = s.act)))
              LEFT JOIN people pe ON ((pe.id = s."character")))
              LEFT JOIN places pl ON ((pl.id = s.board)))), '[]'::jsonb), 'next', ( SELECT jsonb_build_object('rank', p.rank, 'at', p.created_at, 'act', p.act) AS jsonb_build_object
            FROM page p
           WHERE ((p.n = ( SELECT cfg.pp
                    FROM cfg)) AND (EXISTS ( SELECT 1
                    FROM page x
                   WHERE (x.n = (( SELECT cfg.pp
                            FROM cfg) + 1))))))) AS jsonb_build_object
  );
end
$function$;

create or replace function public.search_threads(q text, author uuid, board uuid, from_at timestamp with time zone, to_at timestamp with time zone, titles_only boolean, sort text, after jsonb, per_page integer)
 returns jsonb
 language plpgsql
 stable
 set search_path to 'public', 'pg_temp'
 set plan_cache_mode = force_generic_plan
 set jit = off
as $function$
#variable_conflict use_column
begin
  perform
         CASE
             WHEN (char_length(COALESCE(q, ''::text)) > 200) THEN screen_refusal('a search is at most 200 characters'::text)
             WHEN ((sort IS NOT NULL) AND (sort <> ALL (ARRAY['relevance'::text, 'newest'::text, 'oldest'::text]))) THEN screen_refusal('sort is relevance, newest or oldest'::text)
             WHEN ((COALESCE(per_page, 20) < 1) OR (COALESCE(per_page, 20) > 50)) THEN screen_refusal('a page holds 1 to 50 results'::text)
             WHEN (from_at >= to_at) THEN screen_refusal('the range ends before it begins'::text)
             WHEN ((after IS NOT NULL) AND (NOT search_cursor_ok(after, ((COALESCE(sort, 'relevance'::text) = 'relevance'::text) AND (btrim(COALESCE(q, ''::text)) <> ''::text))))) THEN screen_refusal('that is not a cursor this search gave'::text)
             ELSE NULL::integer
         END AS "case";
  return (
  WITH k AS MATERIALIZED (
          SELECT (btrim(COALESCE(q, ''::text)) <> ''::text) AS has_q
         ), cfg AS MATERIALIZED (
          SELECT COALESCE(search_threads.per_page, 20) AS pp,
             COALESCE(( SELECT ((x.settings ->> 'searchRankPool'::text))::integer AS int4
                    FROM screen_settings x
                  LIMIT 1), 5000) AS pool,
             COALESCE(( SELECT ((x.settings ->> 'postsPerPage'::text))::integer AS int4
                    FROM screen_settings x
                  LIMIT 1), 20) AS thread_pp,
                 CASE
                     WHEN (COALESCE(search_threads.sort, 'relevance'::text) = 'relevance'::text) THEN
                     CASE
                         WHEN k.has_q THEN 'relevance'::text
                         ELSE 'newest'::text
                     END
                     ELSE search_threads.sort
                 END AS s
            FROM k
         ), tsq AS MATERIALIZED (
          SELECT
                 CASE
                     WHEN ( SELECT k.has_q
                        FROM k) THEN websearch_to_tsquery(search_lang(), q)
                     ELSE NULL::tsquery
                 END AS t
         ), au AS MATERIALIZED (
          SELECT
                 CASE
                     WHEN (author IS NULL) THEN NULL::uuid
                     WHEN (EXISTS ( SELECT 1
                        FROM characters_public c
                       WHERE (c.id = search_threads.author))) THEN author
                     ELSE '00000000-0000-0000-0000-000000000000'::uuid
                 END AS id
         ), c AS MATERIALIZED (
          SELECT ((after ->> 'rank'::text))::double precision AS rank,
             ((after ->> 'at'::text))::timestamp with time zone AS at,
             ((after ->> 'act'::text))::uuid AS act
           WHERE (after IS NOT NULL)
         ), m AS MATERIALIZED (
          SELECT search_matches.act,
             search_matches.thread,
             search_matches.board,
             search_matches.title,
             search_matches."character",
             search_matches.created_at,
             search_matches.words
            FROM search_matches(search_threads.q, ( SELECT au.id
                    FROM au), search_threads.board, search_threads.from_at, search_threads.to_at, COALESCE(search_threads.titles_only, false), true, NULL::timestamp with time zone, NULL::uuid,
                 CASE
                     WHEN (( SELECT cfg.s
                        FROM cfg) = 'relevance'::text) THEN (( SELECT cfg.pool
                        FROM cfg) + 1)
                     ELSE 0
                 END) search_matches(act, thread, board, title, "character", created_at, words)
         ), ranked AS MATERIALIZED (
          SELECT x.act,
             x.thread,
             x.board,
             x.title,
             x."character",
             x.created_at,
             x.words,
             x.rn,
             (ts_rank_cd(x.words, ( SELECT tsq.t
                    FROM tsq), 1))::double precision AS rank
            FROM ( SELECT m.act,
                     m.thread,
                     m.board,
                     m.title,
                     m."character",
                     m.created_at,
                     m.words,
                     row_number() OVER (ORDER BY m.created_at DESC, m.act DESC) AS rn
                    FROM m) x
           WHERE (x.rn <= ( SELECT cfg.pool
                    FROM cfg))
         ), best AS MATERIALIZED (
          SELECT DISTINCT ON (r.thread) r.act,
             r.thread,
             r.board,
             r.title,
             r."character",
             r.created_at,
             r.rank
            FROM ranked r
           ORDER BY r.thread, r.rank DESC, r.created_at DESC, r.act DESC
         ), walk AS MATERIALIZED (
          SELECT search_walk.act,
             search_walk.thread,
             search_walk.board,
             search_walk.title,
             search_walk."character",
             search_walk.created_at,
             search_walk.stop
            FROM search_walk(search_threads.q, ( SELECT au.id
                    FROM au), search_threads.board, search_threads.from_at, search_threads.to_at, COALESCE(search_threads.titles_only, false), ( SELECT (cfg.s <> 'oldest'::text)
                    FROM cfg), ( SELECT c.at
                    FROM c), ( SELECT c.act
                    FROM c),
                 CASE
                     WHEN (( SELECT cfg.s
                        FROM cfg) = 'relevance'::text) THEN 0
                     ELSE (( SELECT cfg.pp
                        FROM cfg) + 1)
                 END, ( SELECT cfg.pool
                    FROM cfg)) search_walk(act, thread, board, title, "character", created_at, stop)
         ), walked AS MATERIALIZED (
          SELECT w.act,
             w.thread,
             w.board,
             w.title,
             w."character",
             w.created_at,
             (0)::double precision AS rank
            FROM walk w
           WHERE (NOT w.stop)
         ), cnt AS MATERIALIZED (
          SELECT count(*) FILTER (WHERE (NOT w.stop)) AS n,
             COALESCE(bool_or(w.stop), false) AS cut
            FROM search_walk(search_threads.q, ( SELECT au.id
                    FROM au), search_threads.board, search_threads.from_at, search_threads.to_at, COALESCE(search_threads.titles_only, false), true, NULL::timestamp with time zone, NULL::uuid, 1001, ( SELECT cfg.pool
                    FROM cfg)) w(act, thread, board, title, "character", created_at, stop)
         ), found AS MATERIALIZED (
          SELECT best.act,
             best.thread,
             best.board,
             best.title,
             best."character",
             best.created_at,
             best.rank
            FROM best
         UNION ALL
          SELECT walked.act,
             walked.thread,
             walked.board,
             walked.title,
             walked."character",
             walked.created_at,
             walked.rank
            FROM walked
         ), page AS MATERIALIZED (
          SELECT b.act,
             b.thread,
             b.board,
             b.title,
             b."character",
             b.created_at,
             b.rank,
             row_number() OVER (ORDER BY b.rank DESC,
                 CASE
                     WHEN (cfg.s = 'oldest'::text) THEN b.created_at
                     ELSE NULL::timestamp with time zone
                 END,
                 CASE
                     WHEN (cfg.s <> 'oldest'::text) THEN b.created_at
                     ELSE NULL::timestamp with time zone
                 END DESC,
                 CASE
                     WHEN (cfg.s = 'oldest'::text) THEN b.act
                     ELSE NULL::uuid
                 END,
                 CASE
                     WHEN (cfg.s <> 'oldest'::text) THEN b.act
                     ELSE NULL::uuid
                 END DESC) AS n
            FROM found b,
             cfg
           WHERE ((cfg.s <> 'relevance'::text) OR (NOT (EXISTS ( SELECT 1
                    FROM c))) OR (ROW(b.rank, b.created_at, b.act) < ROW(( SELECT c.rank
                    FROM c), ( SELECT c.at
                    FROM c), ( SELECT c.act
                    FROM c))))
           ORDER BY (row_number() OVER (ORDER BY b.rank DESC,
                 CASE
                     WHEN (cfg.s = 'oldest'::text) THEN b.created_at
                     ELSE NULL::timestamp with time zone
                 END,
                 CASE
                     WHEN (cfg.s <> 'oldest'::text) THEN b.created_at
                     ELSE NULL::timestamp with time zone
                 END DESC,
                 CASE
                     WHEN (cfg.s = 'oldest'::text) THEN b.act
                     ELSE NULL::uuid
                 END,
                 CASE
                     WHEN (cfg.s <> 'oldest'::text) THEN b.act
                     ELSE NULL::uuid
                 END DESC))
          LIMIT (( SELECT cfg_1.pp
                    FROM cfg cfg_1) + 1)
         ), shown AS MATERIALIZED (
          SELECT p.act,
             p.thread,
             p.board,
             p.title,
             p."character",
             p.created_at,
             p.rank,
             p.n
            FROM page p
           WHERE (p.n <= ( SELECT cfg.pp
                    FROM cfg))
         ), people AS MATERIALIZED (
          SELECT cp.id,
             cp.name,
             (select f.avatar_square from character_profiles f where f.character = cp.id) AS avatar_square
            FROM characters_public cp
           WHERE (cp.id IN ( SELECT s."character"
                    FROM shown s))
         ), places AS MATERIALIZED (
          SELECT b.id,
             b.slug,
             b.name
            FROM boards_now b
           WHERE (b.id IN ( SELECT s.board
                    FROM shown s))
         )
  SELECT jsonb_build_object('count', ( SELECT cnt.n
            FROM cnt), 'more', ((( SELECT cnt.n
            FROM cnt) > 1000) OR ( SELECT cnt.cut
            FROM cnt)), 'pooled', ((( SELECT cfg.s
            FROM cfg) = 'relevance'::text) AND (( SELECT count(*) AS count
            FROM m) > ( SELECT cfg.pool
            FROM cfg))), 'results', COALESCE(( SELECT jsonb_agg(jsonb_build_object('thread', s.thread, 'title', s.title, 'board', s.board, 'board_slug', pl.slug, 'board_name', pl.name, 'act', s.act, 'seq', a.seq, 'page', (GREATEST((1)::numeric, ceil(((a.seq)::numeric / (( SELECT cfg.thread_pp
                    FROM cfg))::numeric))))::integer, 'character', s."character", 'name', pe.name, 'avatar_square', pe.avatar_square, 'created_at', s.created_at, 'snippet',
                 CASE
                     WHEN (( SELECT tsq.t
                        FROM tsq) IS NULL) THEN "left"(regexp_replace(bbcode_plain((a.current_payload ->> 'body'::text), act_forged(a.current_payload)), '\s+'::text, ' '::text, 'g'::text), 200)
                     ELSE ts_headline(search_lang(), bbcode_plain((a.current_payload ->> 'body'::text), act_forged(a.current_payload)), ( SELECT tsq.t
                        FROM tsq), 'StartSel=<<,StopSel=>>,MaxFragments=1,MaxWords=30,MinWords=12'::text)
                 END, 'matches', LEAST(h.n, (100)::bigint), 'matches_more', (h.n > 100)) ORDER BY s.n) AS jsonb_agg
            FROM ((((shown s
              JOIN acts_public a ON ((a.id = s.act)))
              LEFT JOIN people pe ON ((pe.id = s."character")))
              LEFT JOIN places pl ON ((pl.id = s.board)))
              CROSS JOIN LATERAL ( SELECT search_thread_matches(s.thread, ( SELECT tsq.t
                            FROM tsq), ( SELECT au.id
                            FROM au), search_threads.from_at, search_threads.to_at, COALESCE(search_threads.titles_only, false)) AS n) h)), '[]'::jsonb), 'next', COALESCE(( SELECT jsonb_build_object('rank', p.rank, 'at', p.created_at, 'act', p.act) AS jsonb_build_object
            FROM page p
           WHERE ((p.n = ( SELECT cfg.pp
                    FROM cfg)) AND (EXISTS ( SELECT 1
                    FROM page x
                   WHERE (x.n = (( SELECT cfg.pp
                            FROM cfg) + 1)))))), ( SELECT jsonb_build_object('rank', 0, 'at', w.created_at, 'act', w.act) AS jsonb_build_object
            FROM walk w
           WHERE w.stop))) AS jsonb_build_object
  );
end
$function$;
