-- Last active and the member list (#3113, docs/plans/2027-01-01-profiles-and-people-plan.md, Task 2; design docs/plans/2027-01-01-profiles-and-people-design.md, sections 3, 4, 9 and 10).
--
--   1. last_active        the time of a character's newest post, spun thread or card play, as the board shows its author: an Act under a live author veil is skipped, and so is a card a trap laid. A walk down
--                         acts_last_active (1024). The stand-in's is the newest among the Acts the live veils put under it.
--   2. the indexes        of the member list's orders: by name, by joined month then name, and the counts' by posts.
--   3. member_count       how many members there are: debuted_count's players and the debuted staff who are members.
--   4. members_page       the member list, 50 rows, by name, joined month or posts shown.
--   5. profile_page       gains `last_active`.
--
-- A member is every character that has debuted but the stand-in, the adoption agency and the developer persona; the predicate is written the same in the indexes and the functions, so the planner can use them.
--
-- The masks. Everything answered is computed as the board shows authors: last active and the posts shown skip or move what a live author veil covers, nothing names an owner, and a joined date is only its month
-- (0030), so within a month and among equal counts the order is by name.
--
-- By name is lower(name) in the "C" collation, the letters as written whatever their case. Not name_key, which folds look-alike letters ("m" reads as "rn"), so a Mrs would sort after a Pipewrench. Two characters
-- share a lower(name) only where "İ" stands against "i" (their name_keys differ), so name_key, which is unique, comes last and every page places them alike.
--
-- profile_page is an invoker, so last_active is executable by a signed-in player, as stand_in_acts is (the plan said definer functions only). It answers from public facts alone, so calling it directly tells nothing.
--
-- Locks. The three indexes are built plainly, on characters and the counts, both small (the whole file applied in 0.08 s beside 1,000,000 Acts): writes of them wait for the transaction's end, reads go on.
--
-- A busy instance: a page reads 50 rows along an index in its order, and one probe of acts_last_active for each; only the characters a live veil moves are placed by hand. A page far down the posts order reads
-- the entries before it (0.8 s for the last of 2,000 pages, over 100,000 members, however many a live veil moves), and a tie group of equal counts is sorted by name as it is reached.
--
-- profile_page is copied whole from its latest definition (taken from a replayed database), with only 'last_active' added; it keeps its grants.

begin;

-- ---- 1. last active ----

create function public.last_active(of_character uuid) returns timestamptz
language plpgsql stable security definer
set search_path = public, pg_temp
set plan_cache_mode = force_generic_plan
set jit = off
set enable_seqscan = off
set enable_bitmapscan = off
set enable_sort = off
as $$
#variable_conflict use_column
begin
  -- A character that has not debuted is shown nowhere; no character, or none of that id, has no time either.
  if not exists (select 1 from characters c where c.id = last_active.of_character and c.debuted_at is not null) then return null; end if;

  -- The stand-in's Acts are the ones the live author veils put under it (stand_in_acts, 0434), read by key.
  if last_active.of_character = stand_in() then
    return (select max(a.created_at) from acts a
             where a.id = any (stand_in_acts(last_active.of_character, array['post', 'spin', 'card'], 0, 2147483647))
               and not (a.kind = 'card' and a.payload ? 'spring'));
  end if;

  -- Newest first down acts_last_active, whose predicate these words are; the first Act no live author veil covers.
  return (select a.created_at from acts a
           where a."character" = last_active.of_character
             and a.kind in ('post', 'spin', 'card') and not (a.kind = 'card' and a.payload ? 'spring')
             and not author_veil_covers(a.id)
           order by a.created_at desc limit 1);
end $$;

-- ---- 2. the indexes of the orders ----

create index characters_members_name on public.characters ((lower(name)) collate "C", name_key collate "C")
  where debuted_at is not null and (staff_kind is null or staff_kind not in ('developer', 'anonymous', 'agency'));
create index characters_members_joined on public.characters ((date_trunc('month', debuted_at at time zone 'UTC')) desc, (lower(name)) collate "C", name_key collate "C")
  where debuted_at is not null and (staff_kind is null or staff_kind not in ('developer', 'anonymous', 'agency'));
create index character_post_counts_posts on public.character_post_counts_base (posts desc) where posts > 0;

-- ---- 3. how many members ----

create or replace function public.member_count() returns integer
language plpgsql stable security definer
set search_path = public, pg_temp
set plan_cache_mode = force_generic_plan
set jit = off
as $$
begin
  -- debuted_count counts the players (no staff) that have debuted; the staff are few, and read by characters_staff.
  return coalesce((select sum(d.characters) from debuted_count d), 0)
       + (select count(*) from characters c where c.staff is not null and c.debuted_at is not null and c.staff_kind not in ('developer', 'anonymous', 'agency'));
end $$;

-- ---- 4. the member list ----

create or replace function public.members_page(in_sort text default 'name', in_page integer default 1) returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
set plan_cache_mode = force_generic_plan
set jit = off
set enable_seqscan = off
set enable_bitmapscan = off
as $$
#variable_conflict use_column
declare
  v_sort text := case when members_page.in_sort in ('joined', 'posts') then members_page.in_sort else 'name' end;
  v_page integer := least(greatest(coalesce(members_page.in_page, 1), 1), 10000);
  v_skip integer := (least(greatest(coalesce(members_page.in_page, 1), 1), 10000) - 1) * 50;
  -- The members whose posts a live author veil moves, with the posts shown for each.
  m_ids uuid[]; m_shown integer[]; m_names text[]; m_keys text[];
  -- The unmoved members fetched for the posts order, and the place they start at.
  a_ids uuid[]; a_shown integer[]; a_names text[]; a_keys text[]; b_ids uuid[]; b_names text[]; b_keys text[];
  v_moved integer; v_from integer; v_ask integer; v_posted integer := 0;
  v_ids uuid[];
begin
  select coalesce(array_agg(c.id), '{}'), coalesce(array_agg(coalesce(b.posts, 0) + v.posts), '{}'), coalesce(array_agg(lower(c.name)), '{}'), coalesce(array_agg(c.name_key), '{}')
    into m_ids, m_shown, m_names, m_keys
    from character_count_moves v
    join characters c on c.id = v."character"
    left join character_post_counts_base b on b."character" = v."character"
   where v.posts <> 0 and (c.debuted_at is not null and (c.staff_kind is null or c.staff_kind not in ('developer', 'anonymous', 'agency')));

  if v_sort = 'name' then
    v_ids := array(select c.id from characters c
                    where (c.debuted_at is not null and (c.staff_kind is null or c.staff_kind not in ('developer', 'anonymous', 'agency')))
                    order by lower(c.name) collate "C", c.name_key collate "C" offset v_skip limit 50);
  elsif v_sort = 'joined' then
    v_ids := array(select c.id from characters c
                    where (c.debuted_at is not null and (c.staff_kind is null or c.staff_kind not in ('developer', 'anonymous', 'agency')))
                    order by date_trunc('month', c.debuted_at at time zone 'UTC') desc, lower(c.name) collate "C", c.name_key collate "C" offset v_skip limit 50);
  else
    -- By posts shown, most first, then name. The unmoved members are already in order along indexes, in two arms: those with posts (character_post_counts_posts), then those with none (no count row, or 0; by name).
    -- The m moved ones are placed by the number shown. Fetch the unmoved from place s0 = skip - m (held at 0), 50 + m of them, merge the moved in, and take the page at skip - s0. That is exact: the s0 unmoved
    -- left out all sort before every one fetched, so a fetched one stands at s0 plus its place in the merge; at most m moved ones can sit among those left out, and each of them stands before skip, and before
    -- skip - s0 in the merge. Where there are fewer than s0 unmoved at all, the page is past the end and both are empty.
    -- The moved are left out through a subselect, which is hashed once; `<> all (m_ids)` compares every entry walked with every moved member.
    v_moved := cardinality(m_ids);
    v_from := greatest(v_skip - v_moved, 0);
    v_ask := 50 + v_moved;

    select coalesce(array_agg(x.id order by x.posts desc, x.lname collate "C", x.name_key collate "C"), '{}'), coalesce(array_agg(x.posts order by x.posts desc, x.lname collate "C", x.name_key collate "C"), '{}'),
           coalesce(array_agg(x.lname order by x.posts desc, x.lname collate "C", x.name_key collate "C"), '{}'), coalesce(array_agg(x.name_key order by x.posts desc, x.lname collate "C", x.name_key collate "C"), '{}')
      into a_ids, a_shown, a_names, a_keys
      from (select c.id, b.posts, lower(c.name) as lname, c.name_key
              from character_post_counts_base b join characters c on c.id = b."character"
             where b.posts > 0 and not (b."character" = any (select unnest(m_ids))) and (c.debuted_at is not null and (c.staff_kind is null or c.staff_kind not in ('developer', 'anonymous', 'agency')))
             order by b.posts desc, lower(c.name) collate "C", c.name_key collate "C" offset v_from limit v_ask) x;

    if cardinality(a_ids) < v_ask then
      -- The second arm starts where the first ended; only where the first gave nothing does that need its count.
      if cardinality(a_ids) = 0 and v_from > 0 then
        select count(*) into v_posted from character_post_counts_base b join characters c on c.id = b."character"
         where b.posts > 0 and not (b."character" = any (select unnest(m_ids))) and (c.debuted_at is not null and (c.staff_kind is null or c.staff_kind not in ('developer', 'anonymous', 'agency')));
      end if;
      select coalesce(array_agg(x.id order by x.lname collate "C", x.name_key collate "C"), '{}'), coalesce(array_agg(x.lname order by x.lname collate "C", x.name_key collate "C"), '{}'),
             coalesce(array_agg(x.name_key order by x.lname collate "C", x.name_key collate "C"), '{}')
        into b_ids, b_names, b_keys
        from (select c.id, lower(c.name) as lname, c.name_key from characters c
               where (c.debuted_at is not null and (c.staff_kind is null or c.staff_kind not in ('developer', 'anonymous', 'agency')))
                 and not (c.id = any (select unnest(m_ids)))
                 and not exists (select 1 from character_post_counts_base b where b."character" = c.id and b.posts > 0)
               order by lower(c.name) collate "C", c.name_key collate "C"
               offset (case when cardinality(a_ids) = 0 then greatest(v_from - v_posted, 0) else 0 end) limit v_ask - cardinality(a_ids)) x;
      a_ids := a_ids || b_ids;
      a_shown := a_shown || array_fill(0, array[cardinality(b_ids)]);
      a_names := a_names || b_names;
      a_keys := a_keys || b_keys;
    end if;

    v_ids := array(select u.id from (select * from unnest(a_ids, a_shown, a_names, a_keys) union all select * from unnest(m_ids, m_shown, m_names, m_keys)) u(id, shown, lname, name_key)
                    order by u.shown desc, u.lname collate "C", u.name_key collate "C" offset v_skip - v_from limit 50);
  end if;

  -- The rows of those 50 alone.
  return jsonb_build_object('sort', v_sort, 'page', v_page, 'total', member_count(),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'staff', p.staff, 'office', p.office, 'group', p."group", 'joined', p.joined,
               'posts', coalesce(m_shown[array_position(m_ids, p.id)], b.posts, 0), 'last_active', last_active(p.id),
               'in_pound', exists (select 1 from pound_stays_open s where s."character" = p.id)) order by u.n)
        from unnest(v_ids) with ordinality u(id, n)
        join characters_public p on p.id = u.id
        left join character_post_counts_base b on b."character" = u.id), '[]'::jsonb));
end $$;

revoke all on function public.last_active(uuid), public.member_count(), public.members_page(text, integer) from public, anon, authenticated, service_role;
grant execute on function public.last_active(uuid), public.member_count(), public.members_page(text, integer) to authenticated, service_role;

-- ---- 5. the profile ----

CREATE OR REPLACE FUNCTION public.profile_page(in_character uuid)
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
    'last_active', last_active(profile_page.in_character),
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

commit;
