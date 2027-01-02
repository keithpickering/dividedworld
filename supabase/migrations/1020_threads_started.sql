-- Threads started (#3111, docs/plans/2027-01-01-profiles-and-people-plan.md, Task 1; design docs/plans/2027-01-01-profiles-and-people-design.md, section 2). A started thread is a `post` Act with `seq = 1`;
-- a spun one is a `spin` and keeps its own count, and Posts goes on counting opening posts, so no figure changes meaning.
--
--   1. the index          acts_thread_starts, the opening posts of each character in time order.
--   2. the count          character_post_counts_base.threads, counted by acts_count_character and rebuilt by backfill_character_post_counts.
--   3. the veil           post_veils.post_opens, and the four views carry `threads` as their last column, so a thread started under a live author veil is counted for the stand-in; stand_in_acts takes the kind 'thread'.
--   4. the screens        record_page's kind 'thread'; `titles` on record_page and profile_page (thread id to its title now, for the opening posts among their Acts); `counts.threads` on both and on my_characters_page.
--   5. the fill           what the instance already holds, in one statement.
--
-- Every function replaced is copied whole from its latest definition (taken from a replayed database), with only the change named; their grants stay, and no argument list changes. A view replaced keeps its grants, a column added last.
--
-- The order is for a live server, in one transaction. Writes of Acts wait from the lock until commit (reads go on), so a post in flight at the lock is waited for and counted by the fill, and a later one meets the new trigger: each
-- thread is counted once. The index is built first, while the counts are still read; the exclusive locks on the counts, on post_veils (a new column each) and on the four views and post_veils_live are held only for the views, the functions and the fill, which reads the index. acts is locked first, as every
-- writer takes it before its count row, but for a quoting post (lock_for_quotes), whose window is its own transaction: should the two meet, Postgres fails one of them, and the release or the post is tried again. A page that reads the counts and the veils in the other order can meet the
-- exclusive locks the same way, in that short stretch, with the same end: one of the two fails and nothing is half done.
--
-- Masks: a title is read only for the opening posts among the Acts an answer already holds, which acts_public has shown under the stand-in where a veil is live, so the true author's answers hold no veiled thread.
-- The count and the view of opening posts move with the veil as the other counts and views do.

begin;
set local statement_timeout = 0;

lock table public.acts in share row exclusive mode;

-- ---- 1. the index ----
create index acts_thread_starts on public.acts ("character", created_at desc, id desc) where kind = 'post' and seq = 1;

-- ---- 2. the count ----
alter table public.character_post_counts_base add column threads integer not null default 0 check (threads >= 0);

-- One more where the post opened its thread (seq is taken before the row is written, by acts_take_seq).
create or replace function public.acts_count_character()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  p integer := case when new.kind = 'post' then 1 else 0 end;
  s integer := case when new.kind = 'spin' then 1 else 0 end;
  k integer := case when new.kind = 'card' then 1 else 0 end;
  t integer := case when new.kind = 'post' and new.seq = 1 then 1 else 0 end;
begin
  insert into character_post_counts_base as c (character, posts, spins, cards, threads) values (new.character, p, s, k, t)
  on conflict (character) do update set posts = c.posts + p, spins = c.spins + s, cards = c.cards + k, threads = c.threads + t;
  return new;
end $function$;

create or replace function public.backfill_character_post_counts()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  insert into character_post_counts_base (character, posts, spins, cards, threads)
  select a.character, count(*) filter (where a.kind = 'post'), count(*) filter (where a.kind = 'spin'), count(*) filter (where a.kind = 'card'),
         count(*) filter (where a.kind = 'post' and a.seq = 1)
  from acts a where a.kind in ('post', 'spin', 'card') and a.character is not null group by a.character
  on conflict (character) do update set posts = excluded.posts, spins = excluded.spins, cards = excluded.cards, threads = excluded.threads
$function$;

-- ---- 3. the veil ----
-- Whether the veiled post opened its thread, kept on the veil's own row as its kind is (post_veils.post_kind, 0375, which says why): a count reads no Act for it. A post's seq never changes. The rows that exist are filled from
-- their posts, with the append-only trigger off for that one fill.
alter table public.post_veils add column post_opens boolean;
alter table public.post_veils disable trigger post_veils_no_update;
update public.post_veils v set post_opens = (select a.kind = 'post' and a.seq is not distinct from 1 from acts a where a.id = v.post) where v.post_opens is null;
alter table public.post_veils enable always trigger post_veils_no_update;
alter table public.post_veils alter column post_opens set not null;

create or replace function public.post_veils_kind()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  select coalesce(new.post_kind, a.kind), coalesce(new.post_opens, a.kind = 'post' and a.seq is not distinct from 1)
    into new.post_kind, new.post_opens from acts a where a.id = new.post;
  return new;
end $function$;

create or replace view post_veils_live as
  select v.play, v.post, v.veil, v.author, v.caster_account, v.ends_at, v.post_kind, v.post_opens
  from post_veils v
  where v.ends_at > now()
    and not exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = v.play)
    and not exists (select 1 from card_write_refunds r where r.play = v.play);

-- A veiled post that opened its thread is a thread started: the count moves with the post. Read by the post's key.
create or replace view character_veiled_counts as
  select v.author, (case when v.post_kind = 'post' then 1 else 0 end) as posts,
         ((select count(*) from acts k where k.kind = 'card' and k.target_act_id = v.post and k.character = v.author)
          + (select count(*) from post_veil_cards c join acts k on k.id = c.card
             where c.post = v.post and c.author = v.author
               and not exists (select 1 from post_veils_live w where w.veil = 'author' and w.post = k.target_act_id and w.author = c.author)))::integer as cards,
         (case when v.post_kind = 'spin' then 1 else 0 end) as spins,
         (case when v.post_opens then 1 else 0 end) as threads
  from (select distinct l.post, l.author, l.post_kind, l.post_opens from post_veils_live l where l.veil = 'author') v;

create or replace view character_count_moves as
  select s.character, sum(s.posts)::integer as posts, sum(s.cards)::integer as cards, sum(s.spins)::integer as spins, sum(s.threads)::integer as threads
  from (
    select v.author as character, -v.posts as posts, -v.cards as cards, -v.spins as spins, -v.threads as threads from character_veiled_counts v
    union all
    select (select k.id from characters k where k.staff_kind = 'anonymous') as character, v.posts, v.cards, v.spins, v.threads from character_veiled_counts v
  ) s
  group by s.character;

create or replace view character_counts_shown as
  select u.character, u.posts, u.spins, u.cards, u.threads
  from (
    select b.character, b.posts + coalesce(m.posts, 0) as posts, b.spins + coalesce(m.spins, 0) as spins, b.cards + coalesce(m.cards, 0) as cards, b.threads + coalesce(m.threads, 0) as threads
    from character_post_counts_base b
    left join character_count_moves m on m.character = b.character
    union all
    select m.character, m.posts, m.spins, m.cards, m.threads
    from character_count_moves m
    where m.character = (select k.id from characters k where k.staff_kind = 'anonymous')
      and not exists (select 1 from character_post_counts_base b where b.character = m.character)
  ) u;

create or replace view character_post_counts as
  select u.character, u.posts, u.spins, u.cards, u.threads
  from character_counts_shown u
  where exists (select 1 from characters_public p where p.id = u.character);

-- 'thread' among the kinds is a post that opened its thread; no Act has that kind.
create or replace function public.stand_in_acts(in_character uuid, kinds text[], skip integer, take integer)
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET enable_seqscan TO 'off'
 SET enable_bitmapscan TO 'off'
 SET enable_sort TO 'off'
 SET enable_incremental_sort TO 'off'
AS $function$
declare
  pl uuid;
  x uuid;
  r record;
  seen uuid[] := '{}'::uuid[];
  ids uuid[] := '{}'::uuid[];
  ats timestamptz[] := '{}'::timestamptz[];
begin
  if in_character is null or in_character is distinct from stand_in() then return null; end if;
  if coalesce(take, 0) <= 0 then return '{}'::uuid[]; end if;
  for pl in select v.play from post_veils v where v.veil = 'author' and v.ends_at > now() order by v.veil, v.ends_at loop
    continue when not author_veil_live(pl);
    for x in select c.act from post_veil_cover c where c.play between pl and pl order by c.play, c.act loop
      continue when x = any (seen);
      seen := seen || x;
      select a.created_at, a.kind, a.target_act_id, a.seq into r from acts a where a.id = x;
      -- never a secret ballot, which acts_public shows as no one's: listed here, the veiled author's alone would name its voter (author_veil_covers, above)
      continue when r.kind = 'ballot' and ballot_secret(r.target_act_id);
      if r.kind = any (kinds) or (r.kind = 'post' and r.seq = 1 and 'thread' = any (kinds)) then ids := ids || x; ats := ats || r.created_at; end if;
    end loop;
  end loop;
  return coalesce(array(select u.id from unnest(ids, ats) as u(id, at) order by u.at desc, u.id desc offset greatest(coalesce(skip, 0), 0) limit take), '{}'::uuid[]);
end $function$;

-- ---- 4. the screens ----
create or replace function public.profile_page(in_character uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  -- 1 and 2. the character, and the stand-in's newest five
  v_character jsonb; v_sid uuid[];
  -- 3. the page's Acts, and the Acts the plays among them aimed at
  v_acts jsonb := '[]'; v_aimed uuid[] := '{}'; v_opened uuid[] := '{}';
  -- 4. reveals and Turns
  v_reveals jsonb := '[]'; v_turns jsonb := '[]'; v_turn_acts uuid[] := '{}';
  v_placements jsonb := '[]';
  -- 5. targets
  v_targets jsonb := '[]';
begin
  -- 1. The character.
  select to_jsonb(c.*) into v_character
    from (select x.id, x.name, x.joined, x.staff, x.office, x.warn_points, x.banned_until, x."group"
            from characters_public x where x.id = profile_page.in_character) c;
  if v_character is null then return null; end if;

  -- 2. The stand-in's newest five, null for every other character.
  v_sid := stand_in_acts(profile_page.in_character, ARRAY['post'::text, 'spin'::text, 'card'::text], 0, 5);

  -- 3. The Acts of the page, read once.
  if v_sid is null then
    select coalesce(jsonb_agg(to_jsonb(a.*) order by a.created_at desc), '[]'::jsonb),
           coalesce(array_agg(a.target_act_id) filter (where a.kind = 'card' and a.target_act_id is not null), '{}'),
           coalesce(array_agg(a.thread) filter (where a.kind = 'post' and a.seq = 1), '{}')
      into v_acts, v_aimed, v_opened
      from (select x.id, x."character", x.kind, x.thread, x.target_act_id, x.seq, x.created_at, x.payload, x.current_payload, x.edited_at, x.shown_edited_at, x.untaken, x.ends_at,
                   x.hidden, x.any_hidden, x.concealing, x.payload_hidden, x.payload_concealing
              from acts_public x
             where x."character" = profile_page.in_character and x.kind = any (ARRAY['post'::text, 'spin'::text, 'card'::text])
             order by x.created_at desc limit 5) a;
  else
    select coalesce(jsonb_agg(to_jsonb(a.*) order by a.created_at desc, a.id desc), '[]'::jsonb),
           coalesce(array_agg(a.target_act_id) filter (where a.kind = 'card' and a.target_act_id is not null), '{}'),
           coalesce(array_agg(a.thread) filter (where a.kind = 'post' and a.seq = 1), '{}')
      into v_acts, v_aimed, v_opened
      from (select x.id, x."character", x.kind, x.thread, x.target_act_id, x.seq, x.created_at, x.payload, x.current_payload, x.edited_at, x.shown_edited_at, x.untaken, x.ends_at,
                   x.hidden, x.any_hidden, x.concealing, x.payload_hidden, x.payload_concealing
              from acts_public x
             where x.id = any (v_sid) and x."character" = profile_page.in_character) a;
  end if;

  -- 4. The reveals and the Turns.
  select coalesce(jsonb_agg(to_jsonb(r.*) order by r.at, ((r.act)::text COLLATE "C")), '[]'::jsonb)
    into v_reveals
    from (select y.act, y."character", y.class, y.at, y.via, y.thread from class_reveals y where y."character" = profile_page.in_character) r;
  select coalesce(jsonb_agg(to_jsonb(t.*) order by t.at, ((t.act)::text COLLATE "C")), '[]'::jsonb),
         coalesce(array_agg(t.act), '{}')
    into v_turns, v_turn_acts
    from (select y.act, y."character", y.at, y.was from turns_announced y where y."character" = profile_page.in_character) t;

  -- The character's adoptions (0555), for a reader who may read them.
  if has_table_privilege('public.placements_public', 'select') then
    select coalesce(jsonb_agg(jsonb_build_object('character', y."character", 'at', y.at, 'act', y.act) order by y.at, y.act), '[]'::jsonb) into v_placements
      from placements_public y where y."character" = profile_page.in_character;
  end if;

  -- 5. The targets: the Acts the plays among the five aimed at and the Acts that announced a Turn.
  if cardinality(v_aimed) > 0 or cardinality(v_turn_acts) > 0 then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.id), '[]'::jsonb) into v_targets
      from acts_public x where x.id = any (v_aimed || v_turn_acts);
  end if;

  -- 6. The profile, the counts, the standing, the seasons and the unread count.
  return jsonb_build_object('character', v_character,
    'profile', (select (to_jsonb(p.*) || profile_cosmetics(p."character"))
                  from (select f."character", f.title, f.signature, f.avatar_square, f.avatar_portrait, f.square_frame, f.portrait_frame, f.pip_style, f.pronouns
                          from character_profiles f where f."character" = profile_page.in_character) p),
    'counts', (select to_jsonb(n.*)
                 from (select k."character", k.posts, k.spins, k.cards, k.threads from character_post_counts k where k."character" = profile_page.in_character) n),
    'standing', standing_place(profile_page.in_character),
    'settled_at', (select s.ends_at from settlements s order by s.ends_at desc limit 1),
    'season', (select to_jsonb(s.*) from current_season s limit 1),
    'reveals', v_reveals, 'turns', v_turns, 'placements', v_placements, 'acts', v_acts, 'targets', v_targets,
    'titles', coalesce((select jsonb_object_agg(h.id, h.title) from threads h where h.id = any (v_opened)), '{}'::jsonb),
    'seasons', coalesce((select jsonb_agg(to_jsonb(a.*) order by a.at desc, a.season desc)
                           from (select f.number as season, r.place, r.standing, f.results_at as at
                                   from season_results r join seasons_finished f on f.id = r.season
                                  where r."character" = profile_page.in_character
                                  order by f.results_at desc, f.number desc limit 50) a), '[]'::jsonb),
    'unread', my_alerts_unread());
end
$function$;

create or replace function public.record_page(in_character uuid, in_kind text, in_page integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  v_placements jsonb := '[]';
begin
  -- The character's adoptions (0555), for a reader who may read them.
  if has_table_privilege('public.placements_public', 'select') then
    select coalesce(jsonb_agg(jsonb_build_object('character', y."character", 'at', y.at, 'act', y.act) order by y.at, y.act), '[]'::jsonb) into v_placements
      from placements_public y where y."character" = record_page.in_character;
  end if;
  return (
  WITH c AS (
          SELECT characters_public.id,
             characters_public.name,
             characters_public.joined,
             characters_public.staff,
             characters_public.office,
             characters_public.warn_points,
             characters_public.banned_until,
             characters_public."group"
            FROM characters_public
           WHERE (characters_public.id = record_page.in_character)
         ), k AS (
          SELECT
                 CASE
                     WHEN (in_kind = ANY (ARRAY['all'::text, 'post'::text, 'spin'::text, 'card'::text, 'thread'::text, 'class'::text, 'seasons'::text])) THEN in_kind
                     ELSE 'all'::text
                 END AS kind,
             LEAST(GREATEST(COALESCE(in_page, 1), 1), 10000) AS page
         ), rv AS (
          SELECT r.act,
             r."character",
             r.class,
             r.at,
             r.via,
             r.thread
            FROM class_reveals r,
             k
           WHERE ((r."character" = record_page.in_character) AND (k.kind = ANY (ARRAY['all'::text, 'class'::text])))
         ), tn AS (
          SELECT t.act,
             t."character",
             t.at,
             t.was
            FROM turns_announced t,
             k
           WHERE ((t."character" = record_page.in_character) AND (k.kind = ANY (ARRAY['all'::text, 'class'::text])))
         ), seasons_read AS (
          SELECT f.number AS season,
             r.place,
             r.standing,
             f.results_at AS at
            FROM (season_results r
              JOIN seasons_finished f ON ((f.id = r.season))),
             k
           WHERE ((k.kind = ANY (ARRAY['all'::text, 'seasons'::text])) AND (r."character" = record_page.in_character))
           ORDER BY f.results_at DESC, f.number DESC
          LIMIT 50
         ), w AS (
          SELECT
                 CASE k.kind
                     WHEN 'all'::text THEN ARRAY['post'::text, 'spin'::text, 'card'::text]
                     WHEN 'post'::text THEN ARRAY['post'::text]
                     WHEN 'spin'::text THEN ARRAY['spin'::text]
                     WHEN 'card'::text THEN ARRAY['card'::text]
                     WHEN 'thread'::text THEN ARRAY['thread'::text]
                     ELSE ARRAY[]::text[]
                 END AS kinds,
                 CASE
                     WHEN (k.kind = 'all'::text) THEN GREATEST((0)::bigint, (((k.page - 1) * 20) - ((( SELECT count(*) AS count
                        FROM rv) + ( SELECT count(*) AS count
                        FROM tn)) + ( SELECT count(*) AS count
                        FROM seasons_read))))
                     ELSE (((k.page - 1) * 20))::bigint
                 END AS from_row,
                 CASE
                     WHEN (k.kind = 'all'::text) THEN (((k.page - 1) * 20) + 20)
                     ELSE 20
                 END AS base
            FROM k
         ), sid AS (
          -- the stand-in's page, read from the live veils (stand_in_acts, 0434); null for any other character
          SELECT stand_in_acts(record_page.in_character, w.kinds, (w.from_row)::integer, (CASE WHEN (k.kind = 'all'::text) THEN (w.base - w.from_row) ELSE (20)::bigint END)::integer) AS ids
            FROM w,
             k
         ), acts_read AS (
          (SELECT a.id,
             a."character",
             a.kind,
             a.thread,
             a.target_act_id,
             a.seq,
             a.created_at,
             a.payload,
             a.current_payload,
             a.edited_at,
             a.shown_edited_at,
             a.untaken,
             a.ends_at,
             a.hidden,
             a.any_hidden,
             a.concealing,
             a.payload_hidden,
             a.payload_concealing
            FROM acts_public a
           WHERE ((a."character" = record_page.in_character) AND (a.kind = ANY (( SELECT w.kinds
                    FROM w)::text[])) AND (( SELECT sid.ids FROM sid) IS NULL) AND (( SELECT k.kind FROM k) <> 'thread'::text))
           ORDER BY a.created_at DESC
          OFFSET ( SELECT w.from_row
                    FROM w)
          LIMIT ( SELECT
                         CASE
                             WHEN (k.kind = 'all'::text) THEN (w.base - w.from_row)
                             ELSE (20)::bigint
                         END AS "case"
                    FROM w,
                     k))
          UNION ALL
          -- the opening posts: the kind and the seq written out, so the read walks their own index (acts_thread_starts)
          (SELECT a.id,
             a."character",
             a.kind,
             a.thread,
             a.target_act_id,
             a.seq,
             a.created_at,
             a.payload,
             a.current_payload,
             a.edited_at,
             a.shown_edited_at,
             a.untaken,
             a.ends_at,
             a.hidden,
             a.any_hidden,
             a.concealing,
             a.payload_hidden,
             a.payload_concealing
            FROM acts_public a
           WHERE ((a."character" = record_page.in_character) AND (a.kind = 'post'::text) AND (a.seq = 1) AND (( SELECT k.kind FROM k) = 'thread'::text) AND (( SELECT sid.ids FROM sid) IS NULL))
           ORDER BY a.created_at DESC, a.id DESC
          OFFSET ( SELECT w.from_row
                    FROM w)
          LIMIT 20)
          UNION ALL
          SELECT a.id,
             a."character",
             a.kind,
             a.thread,
             a.target_act_id,
             a.seq,
             a.created_at,
             a.payload,
             a.current_payload,
             a.edited_at,
             a.shown_edited_at,
             a.untaken,
             a.ends_at,
             a.hidden,
             a.any_hidden,
             a.concealing,
             a.payload_hidden,
             a.payload_concealing
            FROM acts_public a
           WHERE ((a.id = ANY (( SELECT sid.ids FROM sid)::uuid[])) AND (a."character" = record_page.in_character))
         )
  SELECT
         CASE
             WHEN (NOT (EXISTS ( SELECT 1
                FROM c))) THEN NULL::jsonb
             ELSE jsonb_build_object('kind', ( SELECT k.kind
                FROM k), 'page', ( SELECT k.page
                FROM k), 'character', ( SELECT to_jsonb(c.*) AS to_jsonb
                FROM c), 'profile', ( SELECT (to_jsonb(p.*) || profile_cosmetics(p."character"))
                FROM ( SELECT character_profiles."character",
                         character_profiles.title,
                         character_profiles.signature,
                         character_profiles.avatar_square,
                         character_profiles.avatar_portrait,
                         character_profiles.square_frame,
                         character_profiles.portrait_frame,
                         character_profiles.pip_style,
                         character_profiles.pronouns
                        FROM character_profiles
                       WHERE (character_profiles."character" = record_page.in_character)) p), 'counts', ( SELECT to_jsonb(n.*) AS to_jsonb
                FROM ( SELECT character_post_counts."character",
                         character_post_counts.posts,
                         character_post_counts.spins,
                         character_post_counts.cards,
                         character_post_counts.threads
                        FROM character_post_counts
                       WHERE ((character_post_counts."character" = record_page.in_character) AND (( SELECT k.kind
                                FROM k) = ANY (ARRAY['all'::text, 'post'::text, 'spin'::text, 'card'::text, 'thread'::text])))) n), 'reveals', COALESCE(( SELECT jsonb_agg(to_jsonb(r.*) ORDER BY r.at, ((r.act)::text COLLATE "C")) AS jsonb_agg
                FROM rv r), '[]'::jsonb), 'turns', COALESCE(( SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.at, ((t.act)::text COLLATE "C")) AS jsonb_agg
                FROM tn t), '[]'::jsonb), 'placements', v_placements, 'seasons', COALESCE(( SELECT jsonb_agg(to_jsonb(a.*) ORDER BY a.at DESC, a.season DESC) AS jsonb_agg
                FROM seasons_read a), '[]'::jsonb), 'acts', COALESCE(( SELECT jsonb_agg(to_jsonb(a.*) ORDER BY a.created_at DESC) AS jsonb_agg
                FROM acts_read a), '[]'::jsonb), 'targets', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*)) AS jsonb_agg
                FROM acts_public x
               WHERE (x.id IN ( SELECT a.target_act_id
                        FROM acts_read a
                       WHERE ((a.kind = 'card'::text) AND (a.target_act_id IS NOT NULL))
                     UNION
                      SELECT t.act
                        FROM tn t))), '[]'::jsonb), 'titles', COALESCE(( SELECT jsonb_object_agg(h.id, h.title) AS jsonb_object_agg
                FROM threads h
               WHERE (h.id = ANY (ARRAY( SELECT a.thread
                        FROM acts_read a
                       WHERE ((a.kind = 'post'::text) AND (a.seq = 1)))))), '{}'::jsonb), 'unread', my_alerts_unread())
         END AS jsonb_build_object
  );
end
$function$;

create or replace function public.my_characters_page()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  v_placed jsonb := '{}';
begin
  -- The adoptions of the caller's own characters (0555), by character, for a reader who may read them.
  if has_table_privilege('public.placements_public', 'select') then
    select coalesce(jsonb_object_agg(x."character", x.list), '{}'::jsonb) into v_placed
      from (select y."character", jsonb_agg(jsonb_build_object('character', y."character", 'at', y.at, 'act', y.act) order by y.at, y.act) as list
              from placements_public y
             where y."character" = any (array(select o.id from characters o where o.owner = auth.uid())) group by y."character") x;
  end if;
  return (
  SELECT jsonb_build_object('characters', COALESCE(( SELECT jsonb_agg((to_jsonb(c.*) || jsonb_build_object('face', ( SELECT (to_jsonb(cp.*) || jsonb_build_object('profile', ( SELECT (to_jsonb(p.*) || profile_cosmetics(p."character"))
                            FROM ( SELECT r."character",
                                     r.title,
                                     r.signature,
                                     r.avatar_square,
                                     r.avatar_portrait,
                                     r.square_frame,
                                     r.portrait_frame,
                                     r.pip_style,
                                     r.pronouns
                                    FROM character_profiles r
                                   WHERE (r."character" = cp.id)) p)))
                    FROM characters_public cp
                   WHERE (cp.id = c.id)), 'counts', ( SELECT to_jsonb(n.*) AS to_jsonb
                    FROM ( SELECT k."character",
                             k.posts,
                             k.spins,
                             k.cards,
                             k.threads
                            FROM character_post_counts k
                           WHERE (k."character" = c.id)) n), 'standing', ( SELECT s.standing
                    FROM current_standings s
                   WHERE (s."character" = c.id)), 'reveals', COALESCE(( SELECT jsonb_agg(to_jsonb(r.*) ORDER BY r.at, ((r.act)::text COLLATE "C")) AS jsonb_agg
                    FROM ( SELECT v.act,
                             v."character",
                             v.class,
                             v.at,
                             v.via,
                             v.thread
                            FROM class_reveals v
                           WHERE (v."character" = c.id)) r), '[]'::jsonb), 'turns', COALESCE(( SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.at, ((t.act)::text COLLATE "C")) AS jsonb_agg
                    FROM ( SELECT u.act,
                             u."character",
                             u.at,
                             u.was
                            FROM turns_announced u
                           WHERE (u."character" = c.id)) t), '[]'::jsonb), 'placements', COALESCE(v_placed -> (c.id)::text, '[]'::jsonb))) ORDER BY c.name) AS jsonb_agg
            FROM my_characters c), '[]'::jsonb), 'nextSettlementAt', next_settlement_at()) AS jsonb_build_object
  );
end
$function$;

-- ---- 5. the fill ----
-- Only the rows of characters that have started a thread are written. Every such character has its row: the trigger made one for each post.
update character_post_counts_base b set threads = n.threads
  from (select a.character, count(*)::integer as threads from acts a where a.kind = 'post' and a.seq = 1 and a.character is not null group by a.character) n
  where b.character = n.character and b.threads is distinct from n.threads;

commit;
