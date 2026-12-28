-- The Pound: what the screens read (docs/plans/2026-12-21-the-pound-plan.md, Task 9; design docs/plans/2026-12-21-the-pound-design.md, section 4). Each function and view replaced here is copied whole from its
-- latest definition on main, named below (checked against a replayed database), with only the change named.
--
--   1. pound_stays_open, pound_stays_by_owner
--                            a new table of the stays with no leave, one for a character, kept by triggers on pound_stays and pound_leaves and filled here from the stays open now; and an index for my_pound.
--                            pound_stays is never edited, so ended stays pile up, and what asks who waits reads this instead.
--   2. pound_setting (0545)   the same answer, now plpgsql with a kept plan: pound_page, a screen read, asks it, and a `language sql` function is planned at every call.
--   3. pound_page             new, definer: the characters waiting, newest first, 25 a page. It reads no caller.
--   4. placements_public, my_letters, my_pound
--                            new views, read as their owner.
--   5. current_standings (0030)
--                            in_pound, at its end.
--   6. my_characters (0550)   in_pound_since, file_closes_at and reclaim_waits, at its end. my_characters_page hands on the view's whole row.
--   7. thread_page (0518), profile_page (0470), record_page (0434), my_characters_page (0368), season_page (0504)
--                            `placements` beside `turns`; season_page's standings rows gain in_pound.
--   8. log_page (0545)        the sources `letters` and `pound`, each windowed and capped at 200 as the others are.
--   9. punishments_now         new, definer: the bans and bars in force on a character, with their apologies and whether each was appealed, for whoever holds it now (#2467). The service's alone until the lift.
--  10. presence_listed (0553)  asks pound_stays_open, so its cost no longer grows with how often characters were given up (#2457).
--
-- log_page's `turns` are only for its latest-Turn line, and reveal_season settles a season and hands no screen a character, so neither carries placements.
--
-- Dark: pound_stays_open is the service's alone for good. pound_page, punishments_now and the three new views are the service's alone until the lift. The page functions run as their caller, so each asks whether its caller may read the view before it does; until the lift's grant
-- a player is answered an empty list, and nothing is planned for it. The lift grants all five to authenticated (the plan's Task 16 names every one but punishments_now, which #2467 asks for), and the pages fill with no change to them. in_pound and
-- my_characters' columns are false or null until somebody can give a character up.
--
-- Masks: pound_page reads public facts and one more, whether a file holds the most letters it can. Nothing it answers, or the order or size of it, depends on fewer letters, on who wrote, gave up or holds a
-- character, or on a class. A placement is a public Act. my_letters and my_pound are the caller's own rows. my_pound holds only stays whose giver is the caller, so it says nothing of a later holder's. punishments_now
-- answers only whoever holds the character now, the same text whoever held it before; presence_listed lists whom it listed.
--
-- A busy instance: what asks who waits reads pound_stays_open, whose size is the number waiting, never the instance's past stays; each other read is by an index from the characters or the account it names.
-- Measured on Postgres 17 with 100,000 ended stays: pound_page 0.2 ms with 5 waiting and 0.4 ms with 925 or 5,000; with 5 waiting, a walk of pound_stays took 20 ms. The online box with 5,000 online took 6.7, 6.7
-- and 7.0 ms at 0, 4 and 20 past stays each, where 0540's view took 5.8, 11 and 46. A give-up and each way out write one row here besides their own.
--
-- Cost: no model call.
-- Ways out: nothing here adds a state.

-- The stays with no leave, one for a character: the partial index an append-only file cannot have, as adoption_files_open is for files. Kept by the two triggers, so a stay or a leave written by anything is seen.
-- A restore (a replica's write) fires neither, so its rows are exported and imported as every table's are, and the import holds them to the stays and leaves.
create table pound_stays_open (
  stay uuid primary key references pound_stays (id),
  "character" uuid not null unique references characters (id),
  at timestamptz not null
);
create index pound_stays_open_newest on pound_stays_open (at desc, "character" desc);
create index pound_stays_by_owner on pound_stays (owner);
alter table pound_stays_open enable row level security;
revoke all on pound_stays_open from public, anon, authenticated, service_role;
grant select on pound_stays_open to service_role;

create function pound_stays_open_add() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into pound_stays_open (stay, "character", at) values (new.id, new."character", new.at);
  return null;
end $$;
create function pound_stays_open_remove() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from pound_stays_open o where o.stay = new.stay;
  return null;
end $$;
revoke all on function pound_stays_open_add(), pound_stays_open_remove() from public, anon, authenticated, service_role;
create trigger pound_stays_opened after insert on pound_stays for each row execute function pound_stays_open_add();
create trigger pound_leaves_closed after insert on pound_leaves for each row execute function pound_stays_open_remove();

-- The stays open as this runs. The triggers are already there, and creating them holds off writers of both tables until this commits.
insert into pound_stays_open (stay, "character", at)
select s.id, s."character", s.at from pound_stays s where not exists (select 1 from pound_leaves l where l.stay = s.id);

create or replace function pound_setting() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
begin
  return (
    select '{"letterPrice": 50, "fileHours": 24, "staleHours": 48, "lettersMost": 8, "rulingsPerDay": 20}'::jsonb
      || coalesce((select s.value from settings s where s.key = 'pound'), '{}'::jsonb));
end $$;

create or replace function pound_page(before_at timestamptz default null, before_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
declare
  most constant integer := (pound_setting() ->> 'lettersMost')::integer;
begin
  return (
    with found as materialized (
      -- A cursor is a time and an id. No time: the first page. A time with no id: what is older than it.
      select s.stay, s."character", s.at from pound_stays_open s
      where (s.at, s."character") < (coalesce(pound_page.before_at, 'infinity'::timestamptz), coalesce(pound_page.before_id, '00000000-0000-0000-0000-000000000000'::uuid))
      order by s.at desc, s."character" desc
      limit 26
    ), page as materialized (
      select f.*, row_number() over (order by f.at desc, f."character" desc) as n from found f
    )
    select jsonb_build_object(
      'masks', coalesce((
        select jsonb_agg(jsonb_build_object('id', p."character", 'name', c.name, 'pronouns', o.pronouns, 'tagline', coalesce(o.title, ''),
                 'standing', coalesce((select t.amount from standings t where t.season = (select standings_season()) and t."character" = p."character"), 0),
                 'since', p.at,
                 'file', (select jsonb_build_object('closes_at', f.closes_at, 'full', (select count(*) from adoption_letters x where x.file = f.id) >= most)
                            from adoption_files f join adoption_files_open u on u.file = f.id where f.stay = p.stay)) order by p.n)
          from page p join characters c on c.id = p."character" left join character_profiles o on o."character" = p."character"
         where p.n <= 25), '[]'::jsonb),
      'next', (select jsonb_build_object('at', p.at, 'id', p."character") from page p where p.n = 25 and exists (select 1 from page q where q.n = 26))));
end $$;
revoke all on function pound_page(timestamptz, uuid) from public, anon, authenticated;
grant execute on function pound_page(timestamptz, uuid) to service_role;

create view placements_public as
  select s."character", l.at, l.act from pound_leaves l join pound_stays s on s.id = l.stay where l.how = 'adoption';

create view my_letters as
  select x.id as letter, s."character", c.name, x.class_key as class, x.body, x.price, x.at, f.closes_at, r.at as ruled_at,
         case when r.file is null then 'waiting'
              when r.letter = x.id then 'chosen'
              when e.why = 'setAside' then 'setAside'
              when r.verdict in ('failed', 'off') then 'unruled'
              else 'notChosen' end as outcome,
         e.letter is not null as refunded
  from adoption_letters x
  join adoption_files f on f.id = x.file
  join pound_stays s on s.id = f.stay
  join characters c on c.id = s."character"
  left join adoption_rulings r on r.file = f.id
  left join letter_refunds e on e.letter = x.id
  where x.account = auth.uid();

-- Read from the stays the caller gave up, so every row is of their own stretch. Where the caller's own letter was chosen they have the character back and their letter's row says so: no `adopted` and no
-- `reclaimDropped`. A dropped reclaim of a character somebody else was chosen for says it was adopted, so no `adopted` beside it (as the alerts have it).
create view my_pound as
  select e.act, e.kind, s."character", c.name, e.at, e.why
  from pound_stays s
  join characters c on c.id = s."character"
  cross join lateral (
    select s.act, 'gaveUp'::text as kind, s.at, null::text as why
    union all
    select l.act, 'tookBack', l.at, null from pound_leaves l where l.stay = s.id and l.how = 'reclaim'
    union all
    select null::uuid, 'reclaimWaits', w.at, null from adoption_files f join pound_reclaims w on w.file = f.id where f.stay = s.id
    union all
    select r.act, 'reclaimDropped', d.at, d.why
    from adoption_files f join pound_reclaim_ends d on d.file = f.id and d.how = 'dropped' join adoption_rulings r on r.file = f.id
    where f.stay = s.id and not exists (select 1 from adoption_letters x where x.id = r.letter and x.account = s.owner)
    union all
    select l.act, 'adopted', l.at, null from pound_leaves l
    where l.stay = s.id and l.how = 'adoption'
      and not exists (select 1 from adoption_files f join pound_reclaim_ends d on d.file = f.id where f.stay = s.id and d.why = 'chosen')
      and not exists (select 1 from adoption_files f join adoption_rulings r on r.file = f.id join adoption_letters x on x.id = r.letter where f.stay = s.id and x.account = s.owner)
  ) e
  where s.owner = auth.uid();

revoke all on placements_public, my_letters, my_pound from public, anon, authenticated;
grant select on placements_public, my_letters, my_pound to service_role;

create or replace view current_standings as
  select s."character", s.amount as standing,
         -- Whether it waits in the Pound (0555).
         exists (select 1 from pound_stays_open o where o."character" = s."character") as in_pound
  from standings s
  where s.season = standings_season();

create or replace view my_characters as
  select c.id, c.name, h.class_key as class, h.started_at as class_since,
         case when t.at > now() then t.at end as turn_opens_at,
         c.debuted_at, c.retired_at,
         p.class_key as pending_class, p.loudness as pending_loudness, p.show_from as pending_show_from, p.show_to as pending_show_to,
         case when p.character is not null then next_settlement_at(now()) end as takes_effect_at,
         exists (select 1 from presence_hidden x where x.character = c.id) as presence_hidden,
         h.due_at as class_due_at,
         banned_until(c.id) as banned_until,
         (select cp.pronouns from character_profiles cp where cp.character = c.id) as pronouns,
         group_now(c.id) as "group",
         coalesce((select jsonb_agg(jsonb_build_object('board', b.board, 'move', b.move_act, 'group', b."group", 'expires_at', b.expires_at) order by b.board, b.move_act)
                   from bars_of(c.id) b), '[]'::jsonb) as bars,
         (select max(r.at) from class_reveals r where r.character = c.id and r.class = h.class_key and r.at >= h.started_at) as class_shown_at,
         coalesce((select jsonb_agg(jsonb_build_object('thread', l.thread, 'until', l.ends) order by l.ends, l.thread)
                   from (select s.thread, lockout_ends(s.id) as ends from acts s
                         where s.kind = 'spring' and s.payload ->> 'did' = 'lockedOut' and s.payload ->> 'locks' = c.id::text and (s.payload ->> 'until')::timestamptz > now()) l
                   where l.ends > now()), '[]'::jsonb) as lockouts,
         p.announce_act as pending_announce_act,
         n.thread as pending_announce_thread,
         n.seq as pending_announce_seq,
         n.title as pending_announce_title,
         -- The two waits (0550), each while it is ahead. Written out here: a function in a view is checked against its reader, and none that answers a wait is granted to one.
         (select case when w.ends > now() then w.ends end
          from (select s.at + span_interval((select x.value -> 'takeBack' from settings x where x.key = 'poundWaits')) as ends from pound_stays s
                where s."character" = c.id and not exists (select 1 from pound_leaves l where l.stay = s.id)) w) as take_back_opens_at,
         (select case when w.ends > now() then w.ends end
          from (select case when y.how in ('reclaim', 'adoption') then y.at + span_interval((select x.value -> 'giveUp' from settings x where x.key = 'poundWaits')) end as ends
                from (select l.how, l.at from pound_stays s left join pound_leaves l on l.stay = s.id where s."character" = c.id order by s.at desc, l.at desc limit 1) y) w) as give_up_opens_at,
         -- The Pound (0555): the open stay, its file while no ruling is on it, and whether a take-back waits for that ruling.
         (select s.at from pound_stays_open s where s."character" = c.id) as in_pound_since,
         (select f.closes_at from pound_stays_open s join adoption_files f on f.stay = s.stay join adoption_files_open o on o.file = f.id where s."character" = c.id) as file_closes_at,
         exists (select 1 from pound_stays_open s join adoption_files f on f.stay = s.stay join pound_reclaims r on r.file = f.id
                 where s."character" = c.id and not exists (select 1 from pound_reclaim_ends e where e.file = r.file)) as reclaim_waits
  from characters c
  cross join lateral (select x.class_key, x.started_at, x.due_at from class_history x where x.character = c.id order by x.started_at desc limit 1) h
  cross join lateral (
    select (select max(x.started_at) from class_history x
            where x.character = c.id and x.started_at > (select min(f.started_at) from class_history f where f.character = c.id))
           + span_interval((select s.value from settings s where s.key = 'turnCooldown')) as at
  ) t
  left join pending_turns p on p.character = c.id
  left join lateral (select a.thread, a.seq, th.title from acts a join threads th on th.id = a.thread where a.id = p.announce_act) n on true
  where c.owner = auth.uid();

CREATE OR REPLACE FUNCTION public.thread_page(in_thread uuid, in_page integer, in_seq integer, per_page integer, effect_cards text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  v_n integer;
  -- 1. the range
  v_thread uuid; v_board uuid; v_origin_act uuid; v_first_act uuid; v_origin_place jsonb; v_summary jsonb; v_page integer; v_first_seq integer; v_end_seq integer;
  -- 2. the page's Acts
  v_range acts_public[]; v_page_acts acts_public[]; v_drawn_ids uuid[] := '{}'; v_cut jsonb := '[]'; v_post_ids uuid[] := '{}'; v_nested jsonb := '[]'; v_nested_ids uuid[] := '{}'; v_posts uuid[] := '{}';
  -- 3. what hangs on the posts
  v_on_plays uuid[] := '{}'; v_riders uuid[] := '{}'; v_board_cards uuid[] := '{}'; v_end_ids uuid[] := '{}';
  v_o_on boolean := false; v_o_plays uuid[] := '{}'; v_o_riders uuid[] := '{}'; v_o_end_ids uuid[] := '{}';
  v_ids_b uuid[] := '{}'; v_read acts_public[] := '{}'; v_on_posts acts_public[] := '{}'; v_ends acts_public[] := '{}';
  v_board_cards_json jsonb := '[]'; v_plays_json jsonb := '[]'; v_acts_json jsonb := '[]'; v_under jsonb := '[]';
  -- 4. what the posts make of them
  v_kr_thread jsonb; v_kr_authors jsonb; v_part jsonb; v_author uuid;
  v_lo timestamptz; v_hi timestamptz; v_authors uuid[] := '{}'; v_post_times timestamptz[] := '{}'; v_post_chars uuid[] := '{}';
  v_above jsonb := '[]'; v_kept jsonb := '[]'; v_kept_any boolean := false;
  v_played_ids uuid[] := '{}'; v_played_chars uuid[] := '{}'; v_played_sets uuid[] := '{}'; v_wanted uuid[] := '{}';
  -- 5. the origin box
  v_o_act_json jsonb; v_o_kind text; v_o_char uuid; v_o_target uuid; v_o_payload jsonb; v_o_shown acts_public[] := '{}'; v_o_ends acts_public[] := '{}'; v_o_cast uuid[] := '{}'; v_o_post uuid[] := '{}';
  v_o_plays_json jsonb := '[]'; v_o_counts jsonb := '[]'; v_o_at jsonb; v_o_q jsonb;
  -- 6. polls
  v_pl_post uuid[] := '{}'; v_has_poll boolean := false; v_pl_poll uuid[] := '{}'; v_pl_post_of uuid[] := '{}'; v_pl_ends timestamptz[] := '{}'; v_pl_secret boolean[] := '{}'; v_pl_cur uuid[] := '{}'; v_pl_close uuid[] := '{}'; v_pl_voter uuid[] := '{}'; v_pc jsonb := '[]'; v_p_read acts_public[] := '{}';
  v_polls jsonb := '[]'; v_polls_o jsonb := '[]'; v_more jsonb := '[]'; v_more_o jsonb := '[]'; v_voters jsonb := '[]'; v_voters_o jsonb := '[]'; v_pl_cast uuid[] := '{}'; v_pl_cast_o uuid[] := '{}';
  v_mine jsonb := '[]'; v_mine_o jsonb := '[]';
  -- 7. visits
  v_has_visit boolean := false; v_ans_visit uuid[] := '{}'; v_ans_post uuid[] := '{}'; v_ans_at timestamptz[] := '{}'; v_vis_posts uuid[] := '{}'; v_visits jsonb := '[]'; v_vis_chars uuid[] := '{}';
  v_v_ids uuid[] := '{}'; v_v_joins uuid[] := '{}'; v_v_ends uuid[] := '{}'; v_v_read acts_public[] := '{}'; v_v_infr acts_public[] := '{}'; v_v_infr_ids uuid[] := '{}'; v_v_rl uuid[] := '{}'; v_v_rl_read acts_public[] := '{}';
  -- 8. heads and the rest
  v_who uuid[] := '{}'; v_entr jsonb := '{}'; v_placed jsonb := '{}'; v_head_ids uuid[] := '{}'; v_heads jsonb[] := '{}'; v_people jsonb := '[]'; v_voter_cast jsonb := '[]'; v_o_cast_json jsonb := '[]';
  v_ids uuid[] := '{}'; v_tallies jsonb := '[]'; v_my_reactions jsonb := '[]'; v_faces jsonb := '[]'; v_veiled jsonb := '[]'; v_states jsonb := '[]'; v_releases jsonb := '[]'; v_spent jsonb := '[]'; v_surfaces jsonb := '{}';
  v_counts jsonb := '[]'; v_spun jsonb := '[]'; v_reading bigint; v_board_json jsonb; v_rw_plays uuid[] := '{}'; v_rw_at timestamptz[] := '{}'; v_rewinds jsonb := '[]';
  v_result jsonb; v_moves jsonb := '[]'; v_move_ids uuid[] := '{}';
begin
  -- 0. A page holds 1 to 100 posts.
  v_n := coalesce(per_page, (select ((x.settings ->> 'postsPerPage'))::integer from screen_settings x limit 1));
  if v_n is null or v_n < 1 or v_n > 100 then
    perform screen_refusal('a page holds 1 to 100 posts'::text);
  end if;

  -- 1. The range.
  select s.id, s.board, s.origin_act_id, s.first_act, s.origin_place, to_jsonb(s.*) - 'last_page'::text,
         least(s.last_page, greatest(1, coalesce(case when in_seq is not null then (greatest((1)::numeric, ceil(((in_seq)::numeric / (v_n)::numeric))))::integer else null::integer end, in_page, 1)))
    into v_thread, v_board, v_origin_act, v_first_act, v_origin_place, v_summary, v_page
    from (select o.id, o.board, o.title, o.origin_act_id, o.created_at, o.last_at, o.last_seq, o.replies, o.first_act, o.first_character, o.last_act, o.last_character, o.replies_this_week, o.origin_thread, o.origin_place,
                 (greatest((1)::numeric, ceil(((o.last_seq)::numeric / (v_n)::numeric))))::integer as last_page
            from thread_open o where o.id = in_thread) s;
  if not found then
    return null;
  end if;
  v_first_seq := ((v_page - 1) * v_n) + 1;
  v_end_seq := v_page * v_n;

  -- 2. The page's Acts (READ A of acts_public): the thread's seq range, minus edits and cards, and what is drawn under a post.
  select coalesce(array_agg(a), '{}') into v_range
    from acts_public a
   where a.thread = in_thread and a.seq >= v_first_seq and a.seq <= v_end_seq and a.kind <> all (array['edit'::text, 'card'::text]);
  -- A reply drawn under a post (by a card in force) is shown under it, not on the page: its Act is the page's `cut`, and the parent's seq (the parent need not be on this page) is read from acts, which is the view's own column.
  select coalesce(array_agg(d.id), '{}'),
         coalesce(jsonb_agg(jsonb_build_object('seq', d.seq, 'parent_seq', (select pa.seq from acts pa where pa.id = d.parent)) order by d.seq) filter (where d.kind = 'post'::text), '[]'::jsonb)
    into v_drawn_ids, v_cut
    from (select r.id, r.seq, r.kind, u.parent
            from unnest(v_range) r
            cross join lateral (select x.play, x.parent from post_under x where x.reply = r.id) u
           where not card_ended(u.play)) d;
  select coalesce(array_agg(r), '{}') into v_page_acts from unnest(v_range) r where r.id <> all (v_drawn_ids);
  select coalesce(array_agg(r.id), '{}') into v_post_ids from unnest(v_page_acts) r where post_kind(r.kind);
  -- The replies nested under the page's posts: ids from post_under (acts_public answers every Act exactly once, so each is read in B below).
  if cardinality(v_post_ids) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('play', u.play, 'parent', u.parent, 'reply', u.reply)), '[]'::jsonb), coalesce(array_agg(u.reply), '{}')
      into v_nested, v_nested_ids
      from post_under u
     where u.parent = any (v_post_ids) and not card_ended(u.play);
  end if;
  select coalesce(array_agg(distinct u), '{}') into v_posts from unnest(v_post_ids || v_nested_ids) u;

  -- 3. The plays on the posts, their riders, the board cards written on this page, what ends them, the nested replies, and the origin box's own act, plays and ends: their ids, then one read of acts_public (READ B).
  if cardinality(v_posts) > 0 then
    select coalesce(array_agg(x.play), '{}') into v_on_plays from post_play_ids(v_posts) x;
  end if;
  if cardinality(v_on_plays) > 0 then
    select coalesce(array_agg(r.r), '{}') into v_riders from play_rider_ids(v_on_plays) r(r);
  end if;
  -- The board cards written in this thread, which sit on no post (target_act_id is null): from this page's first Act up to the next page's first (page 1 from the start, the last page to the end), at most 100.
  select coalesce(array_agg(b.b), '{}') into v_board_cards from board_card_ids(in_thread, v_page, v_first_seq, v_end_seq) b(b);
  if cardinality(v_on_plays) > 0 then
    select coalesce(array_agg(e.id), '{}') into v_end_ids
      from acts e
     where e.kind = any (array['card_end'::text, 'open_gift'::text]) and e.target_act_id = any (v_on_plays || v_riders);
  end if;
  v_o_on := v_origin_act is not null and exists (select 1 from unnest(v_page_acts) a where a.id = v_first_act);
  if v_o_on then
    select coalesce(array_agg(x.play), '{}') into v_o_plays from post_play_ids(array[v_origin_act]) x;
    if cardinality(v_o_plays) > 0 then
      select coalesce(array_agg(r.r), '{}') into v_o_riders from play_rider_ids(v_o_plays) r(r);
      select coalesce(array_agg(e.id), '{}') into v_o_end_ids
        from acts e
       where e.kind = any (array['card_end'::text, 'open_gift'::text]) and e.target_act_id = any (v_o_plays || v_o_riders);
    end if;
  end if;
  v_ids_b := v_on_plays || v_riders || v_board_cards || v_end_ids || v_nested_ids || v_o_plays || v_o_riders || v_o_end_ids;
  if v_o_on then
    v_ids_b := v_ids_b || v_origin_act;
  end if;
  if cardinality(v_ids_b) > 0 then
    select coalesce(array_agg(a), '{}') into v_read from acts_public a where a.id = any (v_ids_b);
  end if;
  -- The plays on the page (and its board cards) are the Acts of those four kinds among the ids; the ends of a play on a post are the card_end and open_gift Acts that target one.
  if cardinality(v_read) > 0 then
    select coalesce(array_agg(a), '{}') into v_on_posts
      from unnest(v_read) a
     where a.kind = any (array['card'::text, 'set'::text, 'spring'::text, 'take_back'::text]) and a.id = any (v_on_plays || v_riders || v_board_cards);
    select coalesce(array_agg(e), '{}') into v_ends
      from unnest(v_read) e
     where e.kind = any (array['card_end'::text, 'open_gift'::text]) and e.target_act_id in (select o.id from unnest(v_on_posts) o where o.target_act_id is not null);
  end if;

  -- 4. What the page's posts make of them. The posts are the page's and the nested ones: their authors and their dates.
  select min(p.created_at), max(p.created_at), coalesce(array_agg(distinct p."character") filter (where p."character" is not null), '{}'), coalesce(array_agg(p.created_at), '{}'), coalesce(array_agg(p."character"), '{}')
    into v_lo, v_hi, v_authors, v_post_times, v_post_chars
    from (select a."character", a.created_at from unnest(v_page_acts) a where post_kind(a.kind)
          union all
          select a."character", a.created_at from unnest(v_read) a where a.id = any (v_nested_ids)) p;
  select coalesce(jsonb_agg(jsonb_build_object('play', x.play, 'reach', x.reach, 'target', x.target, 'ends_at', x.ends_at, 'act', x.act) order by ((x.act ->> 'created_at'::text))::timestamp with time zone, x.play), '[]'::jsonb)
    into v_above
    from effects_above(v_authors, v_thread, v_board) x(play, reach, target, ends_at, act);
  -- The plays kept past their end (a card that keeps): the plays of this thread and of the page's authors whose lives overlap the page's span of dates and are over. Each is one probe of its GiST window index, by the
  -- thread and by each author in turn (joined in one statement to the array of authors, a generic plan, which knows no length of the array, prefers a hash join that reads the window's plays of every character, and its
  -- reads grow with the instance's history: 0303, 0294), and the statement that reads their Acts runs only when a probe found one.
  v_kr_thread := '[]'::jsonb; v_kr_authors := '[]'::jsonb;
  if v_lo is not null then
    select coalesce(jsonb_agg(jsonb_build_object('play', x.play, 'reach', x.reach, 'target', coalesce(x."character", x.thread, x.board), 'ends_at', x.ends_at)), '[]'::jsonb) into v_kr_thread
      from play_reach x
     where x.thread = v_thread and tstzrange(x.started_at, x.ends_at) && tstzrange(v_lo, v_hi, '[]'::text) and x.ends_at <= now();
    foreach v_author in array v_authors loop
      select coalesce(jsonb_agg(jsonb_build_object('play', r.play, 'reach', r.reach, 'target', r."character", 'ends_at', r.ends_at)), '[]'::jsonb) into v_part
        from play_reach r
       where r."character" = v_author and tstzrange(r.started_at, r.ends_at) && tstzrange(v_lo, v_hi, '[]'::text) and r.ends_at <= now();
      v_kr_authors := v_kr_authors || v_part;
    end loop;
    v_kept_any := jsonb_array_length(v_kr_thread) + jsonb_array_length(v_kr_authors) > 0;
  end if;
  if v_kept_any then
    with kr as materialized (
      select k.play, k.reach, k.target, k.ends_at from jsonb_to_recordset(v_kr_thread || v_kr_authors) k(play uuid, reach text, target uuid, ends_at timestamptz)
    ), kw as materialized (
      select r.play, r.reach, r.target, r.ends_at, a.created_at as started, to_jsonb(a.*) as act, (a.payload ->> 'card'::text) as card
        from kr r
        join acts_public a on a.id = r.play
       where a.created_at <= v_hi
         and exists (select 1 from unnest(v_post_times, v_post_chars) p(t, c) where a.created_at <= p.t and p.t < r.ends_at and (r.reach <> 'character'::text or p.c = r.target))
    ), k as materialized (
      select w.play, w.reach, w.target, w.ends_at, w.act
        from kw w
        join card_kinds ck on ck.key = w.card and ck.keeps
       where not card_ended(w.play)
       order by w.started, w.play
       limit 100
    )
    select coalesce(jsonb_agg(jsonb_build_object('play', x.play, 'reach', x.reach, 'target', x.target, 'ends_at', x.ends_at, 'act', x.act) order by ((x.act ->> 'created_at'::text))::timestamp with time zone, x.play), '[]'::jsonb)
      into v_kept
      from k x;
  end if;
  -- `played`: the plays on the posts, those above them and those kept; their ids, authors, the sets among them, and the ones whose card the caller wants effects for.
  if cardinality(v_on_posts) > 0 or jsonb_array_length(v_above) > 0 or jsonb_array_length(v_kept) > 0 then
    select coalesce(array_agg(p.id), '{}'), coalesce(array_agg(p."character"), '{}'), coalesce(array_agg(p.id) filter (where p.kind = 'set'::text), '{}'),
           coalesce(array_agg(p.id) filter (where p.card = any (coalesce(effect_cards, '{}'::text[]))), '{}')
      into v_played_ids, v_played_chars, v_played_sets, v_wanted
      from (select o.id, o.kind, o."character", (o.payload ->> 'card'::text) as card from unnest(v_on_posts) o
            union
            select ((x.act ->> 'id'::text))::uuid, (x.act ->> 'kind'::text), ((x.act ->> 'character'::text))::uuid, ((x.act -> 'payload'::text) ->> 'card'::text) from jsonb_array_elements(v_above) j(w), lateral (select j.w -> 'act') x(act)
            union
            select ((x.act ->> 'id'::text))::uuid, (x.act ->> 'kind'::text), ((x.act ->> 'character'::text))::uuid, ((x.act -> 'payload'::text) ->> 'card'::text) from jsonb_array_elements(v_kept) j(w), lateral (select j.w -> 'act') x(act)) p;
  end if;
  select coalesce(jsonb_agg(to_jsonb(o) order by o.created_at, o.id) filter (where o.target_act_id is null), '[]'::jsonb)
    into v_board_cards_json
    from unnest(v_on_posts) o;
  select coalesce(jsonb_agg(x.j order by x.created_at, x.id), '[]'::jsonb)
    into v_plays_json
    from (select to_jsonb(o) as j, o.created_at, o.id from unnest(v_on_posts) o where o.target_act_id is not null
          union all
          select to_jsonb(e), e.created_at, e.id from unnest(v_ends) e) x;
  select coalesce(jsonb_agg((case when post_kind(a.kind) then to_jsonb(a) || jsonb_build_object('version', post_current_version(a.id)) else to_jsonb(a) end) order by a.seq), '[]'::jsonb)
    into v_acts_json
    from unnest(v_page_acts) a;
  if cardinality(v_nested_ids) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('parent', n.parent, 'play', n.play, 'act', to_jsonb(a)) order by a.seq, a.id), '[]'::jsonb)
      into v_under
      from jsonb_to_recordset(v_nested) n(play uuid, parent uuid, reply uuid)
      join unnest(v_read) a on a.id = n.reply;
  end if;

  -- 5. The origin box.
  if v_o_on then
    select to_jsonb(a), a.kind, a."character", a.target_act_id, a.payload into v_o_act_json, v_o_kind, v_o_char, v_o_target, v_o_payload from unnest(v_read) a where a.id = v_origin_act;
    if cardinality(v_o_plays) > 0 then
      select coalesce(array_agg(a), '{}') into v_o_shown
        from unnest(v_read) a
       where a.kind = any (array['card'::text, 'set'::text, 'spring'::text, 'take_back'::text]) and a.id = any (v_o_plays || v_o_riders);
      select coalesce(array_agg(e), '{}') into v_o_ends
        from unnest(v_read) e
       where e.kind = any (array['card_end'::text, 'open_gift'::text]) and e.target_act_id in (select s.id from unnest(v_o_shown) s);
    end if;
    select coalesce(array_agg(distinct w.c) filter (where w.c is not null), '{}')
      into v_o_cast
      from (select v_o_char as c
            union select s."character" from unnest(v_o_shown) s
            union select case when v_o_kind = any (array['card'::text, 'set'::text, 'spring'::text]) and (v_o_payload ->> 'reach'::text) = 'character'::text then ((v_o_payload ->> 'character'::text))::uuid else null::uuid end) w;
    select coalesce(jsonb_agg(x.j order by x.grp, x.created_at, x.id), '[]'::jsonb)
      into v_o_plays_json
      from (select to_jsonb(s) as j, 0 as grp, s.created_at, s.id from unnest(v_o_shown) s
            union all
            select to_jsonb(e), 1, e.created_at, e.id from unnest(v_o_ends) e) x;
    select coalesce(jsonb_agg(jsonb_build_object('post', k.post, 'card', k.card, 'all', k.plays, 'took', k.took) order by k.post, k.card nulls first), '[]'::jsonb)
      into v_o_counts
      from post_kind_counts(array[v_origin_act]) k;
    -- The post the box's act is about: a post itself, a poll's post, or a ballot's poll's post.
    if v_o_kind is not null then
      if post_kind(v_o_kind) then v_o_post := array[v_origin_act];
      elsif v_o_kind = 'poll' and v_o_target is not null then v_o_post := array[v_o_target];
      elsif v_o_kind = 'ballot' then
        select coalesce(array_agg(q.target_act_id), '{}') into v_o_post from acts q where q.id = v_o_target and q.target_act_id is not null;
      end if;
    end if;
    v_o_q := case
               when (v_origin_place ->> 'kind'::text) = 'play'::text then coalesce(nullif((v_origin_place -> 'at'::text), 'null'::jsonb),
                 case when (v_origin_place #>> '{on,kind}'::text[]) = 'post'::text then (v_origin_place -> 'on'::text) else nullif((v_origin_place -> 'from'::text), 'null'::jsonb) end)
               when (v_origin_place ->> 'kind'::text) = any (array['poll'::text, 'ballot'::text]) then (v_origin_place -> 'on'::text)
               else null::jsonb end;
    if jsonb_typeof(v_o_q) = 'object'::text then
      v_o_at := jsonb_build_object('thread', (v_o_q ->> 'thread'::text), 'seq', ((v_o_q ->> 'seq'::text))::integer);
    end if;
  end if;

  -- 6. Polls: only when a poll Act targets a post of the page (or the origin box's post).
  select coalesce(array_agg(distinct u), '{}') into v_pl_post from unnest(v_posts || v_o_post) u;
  if cardinality(v_pl_post) > 0 then
    select exists (select 1 from acts a where a.kind = 'poll'::text and a.target_act_id = any (v_pl_post)) into v_has_poll;
  end if;
  if v_has_poll then
    -- The ids first, from the tables and definers that answer them: the newest poll of each post, the first close of each poll, and the voters each poll lists (poll_voter_acts answers none for a secret poll). acts_public is then
    -- read once, by all of them (READ P), and every piece below is taken from that variable.
    select coalesce(array_agg(l.id), '{}') into v_pl_cur from (select distinct on (a.target_act_id) a.id from acts a where a.kind = 'poll'::text and a.target_act_id = any (v_pl_post) order by a.target_act_id, a.created_at desc, a.id desc) l;
    select coalesce(array_agg(l.id), '{}') into v_pl_close from (select distinct on (a.target_act_id) a.id from acts a where a.kind = 'poll_close'::text and a.target_act_id = any (v_pl_cur) order by a.target_act_id, a.created_at, a.id) l;
    select coalesce(jsonb_agg(to_jsonb(n)), '[]'::jsonb) into v_pc from poll_counts n where n.poll = any (v_pl_cur);
    select coalesce(array_agg(vv.act), '{}') into v_pl_voter from jsonb_to_recordset(v_pc) n(poll uuid, ends_at timestamptz) cross join lateral poll_voter_acts(n.poll, n.ends_at, 50) vv(act);
    select coalesce(array_agg(a), '{}') into v_p_read from acts_public a where a.id = any (v_pl_cur || v_pl_close || v_pl_voter);
    with cur as materialized (
      select x.id as post, l.id as poll, l.created_at, ((l.payload ->> 'secret'::text))::boolean as secret, to_jsonb(l.*) as act
        from unnest(v_pl_post) x(id)
        cross join lateral (select a.* from unnest(v_p_read) a where a.kind = 'poll'::text and a.target_act_id = x.id order by a.created_at desc, a.id desc limit 1) l
       where not (l.payload ? 'removed'::text)
    ), pl as materialized (
      select c.post, c.poll, c.created_at, c.secret, c.act, k.counts, k.voters, k.ends_at, k.closed, cl.j as close,
             exists (select 1 from acts b where b.kind = 'ballot'::text and b.target_act_id = c.poll) as balloted
        from cur c
        cross join lateral (select n.counts, n.voters, n.ends_at, n.closed from jsonb_to_recordset(v_pc) n(poll uuid, counts jsonb, voters integer, ends_at timestamptz, closed boolean) where n.poll = c.poll) k
        left join lateral (select to_jsonb(e.*) as j from unnest(v_p_read) e where e.kind = 'poll_close'::text and e.target_act_id = c.poll order by e.created_at, e.id limit 1) cl on true
    )
    select coalesce(array_agg(p.poll order by p.created_at, p.poll), '{}'), coalesce(array_agg(p.post order by p.created_at, p.poll), '{}'),
           coalesce(array_agg(p.ends_at order by p.created_at, p.poll), '{}'), coalesce(array_agg(p.secret order by p.created_at, p.poll), '{}'),
           coalesce(jsonb_agg(jsonb_build_object('post', p.post, 'act', p.act, 'counts', p.counts, 'voters', p.voters, 'ends_at', p.ends_at, 'closed', p.closed, 'close', p.close, 'balloted', p.balloted) order by p.created_at, p.poll), '[]'::jsonb),
           coalesce(jsonb_agg(jsonb_build_object('post', p.post, 'act', p.act, 'counts', p.counts, 'voters', p.voters, 'ends_at', p.ends_at, 'closed', p.closed, 'close', p.close, 'balloted', p.balloted) order by p.created_at, p.poll) filter (where p.post = any (v_o_post)), '[]'::jsonb),
           coalesce(jsonb_agg(p.poll order by p.created_at, p.poll) filter (where not p.secret and p.voters > 50), '[]'::jsonb),
           coalesce(jsonb_agg(p.poll order by p.created_at, p.poll) filter (where not p.secret and p.voters > 50 and p.post = any (v_o_post)), '[]'::jsonb)
      into v_pl_poll, v_pl_post_of, v_pl_ends, v_pl_secret, v_polls, v_polls_o, v_more, v_more_o
      from pl p;
    if exists (select 1 from unnest(v_pl_secret) s(x) where not s.x) then
      select coalesce(jsonb_agg(jsonb_build_object('poll', v.poll, 'act', v.act, 'character', v."character", 'picks', v.picks, 'at', v.created_at) order by v.poll, v.created_at desc, v.act desc), '[]'::jsonb),
             coalesce(jsonb_agg(jsonb_build_object('poll', v.poll, 'act', v.act, 'character', v."character", 'picks', v.picks, 'at', v.created_at) order by v.poll, v.created_at desc, v.act desc) filter (where v.post = any (v_o_post)), '[]'::jsonb),
             coalesce(array_agg(distinct v."character") filter (where v."character" is not null), '{}'),
             coalesce(array_agg(distinct v."character") filter (where v."character" is not null and v.post = any (v_o_post)), '{}')
        into v_voters, v_voters_o, v_pl_cast, v_pl_cast_o
        from (select p.post, p.poll, b.id as act, b."character", (b.payload -> 'picks'::text) as picks, b.created_at
                from unnest(v_pl_poll, v_pl_post_of, v_pl_secret) p(poll, post, secret)
                join unnest(v_p_read) b on b.kind = 'ballot'::text and b.target_act_id = p.poll and b.id = any (v_pl_voter)
               where not p.secret) v;
    end if;
    -- The caller's own latest ballot of each poll, whoever the caller is (before the poll ends; after it, the last one cast before).
    select coalesce(jsonb_agg(jsonb_build_object('act', m.act, 'poll', m.poll, 'character', m."character", 'picks', m.picks, 'at', m.created_at) order by m.created_at, m.act), '[]'::jsonb),
           coalesce(jsonb_agg(jsonb_build_object('act', m.act, 'poll', m.poll, 'character', m."character", 'picks', m.picks, 'at', m.created_at) order by m.created_at, m.act) filter (where m.post = any (v_o_post)), '[]'::jsonb)
      into v_mine, v_mine_o
      from (select m1.act, m1.poll, p.post, m1."character", m1.picks, m1.created_at
              from my_latest_ballots m1
              join unnest(v_pl_poll, v_pl_post_of, v_pl_ends) p(poll, post, ends_at) on p.poll = m1.poll
             where m1.created_at < p.ends_at
            union all
            select b.act, l.poll, p.post, l."character", b.picks, b.created_at
              from my_latest_ballots l
              join unnest(v_pl_poll, v_pl_post_of, v_pl_ends) p(poll, post, ends_at) on p.poll = l.poll
              cross join lateral (select m2.act, m2.picks, m2.created_at from my_ballots m2
                                   where m2.poll = l.poll and m2."character" = l."character" and m2.created_at < p.ends_at order by m2.created_at desc, m2.act desc limit 1) b
             where l.created_at >= p.ends_at) m;
  end if;

  -- 7. Visits: only where a visit Act exists, and then only where one targets a post of the page or is answered by one.
  select exists (select 1 from acts a where a.kind = 'visit'::text) into v_has_visit;
  if v_has_visit then
    select coalesce(array_agg(o.visit_act), '{}'), coalesce(array_agg(o.post_act), '{}'), coalesce(array_agg(o.at), '{}')
      into v_ans_visit, v_ans_post, v_ans_at
      from outcome_page_rows(v_posts) o;
    select coalesce(array_agg(a.id), '{}') into v_vis_posts from unnest(v_page_acts) a where a.kind = any (array['post'::text, 'spin'::text]);
    v_vis_posts := v_vis_posts || v_nested_ids;
    if cardinality(v_ans_visit) = 0 then
      select exists (select 1 from acts v where v.kind = 'visit'::text and v.target_act_id = any (v_vis_posts)) into v_has_visit;
    end if;
  end if;
  if v_has_visit then
    -- The ids first: the newest visit on each post and the visits that answer a post, their joins, and the first end of each. acts_public is then read once, by all of them (READ V1).
    select coalesce(array_agg(distinct x), '{}') into v_v_ids
      from (select l.id as x from (select distinct on (a.target_act_id) a.id from acts a where a.kind = 'visit'::text and a.target_act_id = any (v_vis_posts) order by a.target_act_id, a.created_at desc, a.id desc) l
            union select u from unnest(v_ans_visit) u) w;
    select coalesce(array_agg(a.id), '{}') into v_v_joins from acts a where a.kind = 'visit_join'::text and a.target_act_id = any (v_v_ids);
    select coalesce(array_agg(l.id), '{}') into v_v_ends from (select distinct on (a.target_act_id) a.id from acts a where a.kind = 'visit_end'::text and a.target_act_id = any (v_v_ids) order by a.target_act_id, a.created_at, a.id) l;
    select coalesce(array_agg(a), '{}') into v_v_read from acts_public a where a.id = any (v_v_ids || v_v_joins || v_v_ends);
    -- A visit's ruling is the verdict of the ruling on an appeal of an infraction that names it, and an infraction names its visit only in its payload, which acts does not give: the infractions are read from acts_public
    -- (READ V2, only where an infraction names a visit of the page), and the rulings on their appeals by id (READ V3, only where one exists).
    select coalesce(array_agg(x.id), '{}') into v_v_infr_ids from visit_infractions(v_v_ids) x(id);
    if cardinality(v_v_infr_ids) > 0 then
      select coalesce(array_agg(i), '{}') into v_v_infr from acts_public i where i.id = any (v_v_infr_ids);
    end if;
    if cardinality(v_v_infr) > 0 then
      select coalesce(array_agg(r.id), '{}') into v_v_rl
        from acts r join acts ap on ap.kind = 'appeal'::text and ap.id = r.target_act_id join unnest(v_v_infr) i on i.id = ap.target_act_id
       where r.kind = 'appeal_ruling'::text;
      if cardinality(v_v_rl) > 0 then
        select coalesce(array_agg(r), '{}') into v_v_rl_read from acts_public r where r.id = any (v_v_rl);
      end if;
    end if;
    with vis as materialized (
      select v.id, v.target_act_id as post, v."character", v.created_at, v.payload from unnest(v_v_read) v where v.kind = 'visit'::text and v.id = any (v_v_ids)
    )
    select coalesce(jsonb_agg(jsonb_build_object('visit', v.id, 'post', v.post, 'mod', v."character", 'at', v.created_at, 'ends_at', (v.payload -> 'ends_at'::text), 'line', (v.payload -> 'line'::text),
             'charges', ((v.payload -> 'charges'::text) || coalesce((select jsonb_agg((j.payload -> 'charge'::text) order by j.created_at, j.id) from unnest(v_v_read) j where j.kind = 'visit_join'::text and j.target_act_id = v.id), '[]'::jsonb)),
             'challenge', (jsonb_strip_nulls(jsonb_build_object('kind', (v.payload #>> '{challenge,kind}'::text[]), 'question_index', (v.payload #> '{challenge,question_index}'::text[]), 'price', (v.payload #> '{challenge,price}'::text[]))) || coalesce(visit_quiz(v.id), '{}'::jsonb)),
             'end', (select jsonb_build_object('act', e.id, 'at', e.created_at, 'outcome', (e.payload ->> 'outcome'::text), 'by_act', (e.payload -> 'by_act'::text), 'line', (e.payload -> 'line'::text)) from unnest(v_v_read) e where e.kind = 'visit_end'::text and e.target_act_id = v.id order by e.created_at, e.id limit 1),
             'ruling', (select (r.payload ->> 'verdict'::text)
                          from unnest(v_v_infr) i
                          join acts ap on ap.kind = 'appeal'::text and ap.target_act_id = i.id
                          join unnest(v_v_rl_read) r on r.kind = 'appeal_ruling'::text and r.target_act_id = ap.id
                         where (i.payload ->> 'visit_act'::text) = (v.id)::text
                         limit 1),
             'answers', coalesce((select jsonb_agg(x.post_act order by x.t, x.post_act) from unnest(v_ans_visit, v_ans_post, v_ans_at) x(visit_act, post_act, t) where x.visit_act = v.id), '[]'::jsonb))
             order by v.created_at, v.id), '[]'::jsonb),
           coalesce(array_agg(v."character") filter (where v."character" is not null), '{}')
      into v_visits, v_vis_chars
      from vis v;
  end if;

  -- 8. The heads of every character shown (characters_public, once), what follows from them, the tallies and the caller's own reactions, the threads spun from what is shown, and the rewinds.
  select coalesce(array_agg(w.c), '{}')
    into v_who
    from (select a."character" as c from unnest(v_page_acts) a
          union select a."character" from unnest(v_read) a where a.id = any (v_nested_ids)
          union select p from unnest(v_played_chars) p
          union select v from unnest(v_vis_chars) v) w
   where w.c is not null;
  if cardinality(v_pl_cast) > 0 or cardinality(v_who) > 0 or cardinality(v_o_cast) > 0 then
    select coalesce(array_agg(c.id order by c.id), '{}'), coalesce(array_agg(
             jsonb_build_object('character', jsonb_build_object('id', c.id, 'name', c.name, 'joined', c.joined, 'staff', c.staff, 'office', c.office, 'warn_points', c.warn_points, 'banned_until', c.banned_until, 'locked_until', locked_out_until(c.id, in_thread), 'group', c."group"),
                                'profile', (select (jsonb_build_object('character', p."character", 'title', p.title, 'signature', p.signature, 'avatar_square', p.avatar_square, 'avatar_portrait', p.avatar_portrait, 'square_frame', p.square_frame, 'portrait_frame', p.portrait_frame, 'pip_style', p.pip_style, 'pronouns', p.pronouns) || profile_cosmetics(p."character"))
                                              from character_profiles p where p."character" = c.id)) order by c.id), '{}')
      into v_head_ids, v_heads
      from (select distinct k.id from (select unnest(v_who) union select unnest(v_o_cast) union select unnest(v_pl_cast)) k(id)) k
      cross join lateral (select x.* from characters_public x where x.id = k.id offset 0) c;
  end if;
  -- Each shown character's adoptions (0555), for a reader who may read them.
  if cardinality(v_who) > 0 and has_table_privilege('public.placements_public', 'select') then
    select coalesce(jsonb_object_agg(x."character", x.list), '{}'::jsonb) into v_placed
      from (select y."character", jsonb_agg(jsonb_build_object('character', y."character", 'at', y.at, 'act', y.act) order by y.at, y.act) as list
              from placements_public y where y."character" = any (v_who) group by y."character") x;
  end if;
  if cardinality(v_who) > 0 then
    -- Who has entered, and where: one call of character_entrances for every character shown, kept by character (the debut band plan, Task 1).
    select coalesce(jsonb_object_agg(e."character", jsonb_build_object('entrance', e.entrance, 'entered', e.entered)), '{}'::jsonb) into v_entr from character_entrances(v_who) e;
    select coalesce(jsonb_agg((h.head || jsonb_build_object('posts', coalesce((select n.posts from character_post_counts n where n."character" = h.id), 0), 'standing', coalesce((select st.standing from current_standings st where st."character" = h.id), 0),
             'reveals', (select coalesce(jsonb_agg(jsonb_build_object('act', r.act, 'character', r."character", 'class', r.class, 'at', r.at, 'via', r.via, 'thread', r.thread) order by r.at, r.act), '[]'::jsonb) from class_reveals r where r."character" = h.id),
             'turns', (select coalesce(jsonb_agg(jsonb_build_object('act', u.act, 'character', u."character", 'at', u.at, 'was', u.was) order by u.at, u.act), '[]'::jsonb) from turns_announced u where u."character" = h.id),
             'placements', coalesce(v_placed -> (h.id::text), '[]'::jsonb),
             'entrance', v_entr -> (h.id::text) -> 'entrance', 'entered', coalesce((v_entr -> (h.id::text) -> 'entered')::boolean, false))) order by h.id), '[]'::jsonb)
      into v_people
      from unnest(v_head_ids, v_heads) h(id, head)
     where h.id = any (v_who);
  end if;
  if cardinality(v_pl_cast) > 0 then
    select coalesce(jsonb_agg(h.head order by h.id), '[]'::jsonb) into v_voter_cast from unnest(v_head_ids, v_heads) h(id, head) where h.id = any (v_pl_cast);
  end if;
  if v_o_on then
    select coalesce(jsonb_agg(h.head order by h.id), '[]'::jsonb) into v_o_cast_json
      from unnest(v_head_ids, v_heads) h(id, head)
     where h.id = any (v_o_cast || case when v_o_kind = any (array['poll'::text, 'ballot'::text]) then v_pl_cast_o else '{}'::uuid[] end);
  end if;
  if cardinality(v_posts) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('post', k.post, 'card', k.card, 'all', k.plays, 'took', k.took) order by k.post, k.card nulls first), '[]'::jsonb)
      into v_counts
      from post_kind_counts(v_posts) k;
  end if;
  -- Every Act the page shows: its own, the nested, the plays, the origin box's and the polls'.
  select coalesce(array_agg(i.id), '{}')
    into v_ids
    from (select a.id from unnest(v_page_acts) a
          union select u from unnest(v_nested_ids) u
          union select u from unnest(v_played_ids) u
          union select v_origin_act where v_o_on and v_o_act_json is not null
          union select s.id from unnest(v_o_shown) s
          union select u from unnest(v_pl_poll) u) i;
  if cardinality(v_ids) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('act', t.act, 'kind', t.kind, 'count', t.count) order by t.act, t.kind), '[]'::jsonb) into v_tallies from reaction_tallies t where t.act = any (v_ids);
    select coalesce(jsonb_agg(jsonb_build_object('act', m.act, 'kind', m.kind, 'character', m."character") order by m.act, m.kind, m."character"), '[]'::jsonb) into v_my_reactions from my_reactions m where m.act = any (v_ids);
    if exists (select 1 from threads t where t.origin_act_id = any (v_ids)) then
      select coalesce(jsonb_agg((to_jsonb(l.*) - 'n'::text) order by l.created_at, l.id), '[]'::jsonb)
        into v_spun
        from (select t.id, t.board, t.title, t.origin_act_id, t.created_at, t.last_at, t.last_seq, t.replies, t.first_act, t.first_character, t.last_act, t.last_character, t.replies_this_week, t.origin_thread, t.origin_place,
                     row_number() over (partition by t.origin_act_id order by t.created_at, t.id) as n
                from thread_list t
               where t.origin_act_id = any (v_ids)) l
       where l.n <= 200;
    end if;
  end if;
  if cardinality(v_played_sets) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('play', f.play, 'card', f.card) order by f.play), '[]'::jsonb) into v_faces from my_face_down f where f.play = any (v_played_sets);
  end if;
  if cardinality(v_posts) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('post', v.post, 'character', v."character", 'play', v.play, 'ends_at', v.ends_at) order by v.post), '[]'::jsonb) into v_veiled from my_veiled_posts v where v.post = any (v_posts);
  end if;
  if cardinality(v_wanted) > 0 or cardinality(v_o_shown) > 0 then
    v_wanted := v_wanted || coalesce((select array_agg(s.id) from unnest(v_o_shown) s where (s.payload ->> 'card'::text) = any (coalesce(effect_cards, '{}'::text[]))), '{}'::uuid[]);
  end if;
  if cardinality(v_wanted) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('play', e.play, 'state', e.state, 'saved_at', e.saved_at) order by e.play), '[]'::jsonb) into v_states from effect_state e where e.play = any (v_wanted);
    select coalesce(jsonb_agg(r.play order by r.play), '[]'::jsonb) into v_releases from effect_releases r where r.play = any (v_wanted);
  end if;
  if cardinality(v_on_posts) > 0 then
    select coalesce(jsonb_agg(o.id order by o.created_at, o.id), '[]'::jsonb)
      into v_spent
      from unnest(v_on_posts) o
      join card_kinds ck on ck.key = (o.payload ->> 'card'::text) and (ck.discipline ->> 'kind'::text) = 'fall'::text
     where o.kind = 'card'::text and fall_spent(o.id);
    select coalesce(jsonb_object_agg((sf.play)::text, jsonb_build_object('covered', sf.covered, 'live', to_jsonb(sf.live))), '{}'::jsonb)
      into v_surfaces
      from surfaces sf
     where sf.play = any (array(select o.id from unnest(v_on_posts) o where o.kind = 'card'::text));
  end if;
  -- The live rewind plays of the page's posts (and the replies drawn under them) and of the ORIGIN post: only where post_rewind_plays answers a play.
  if cardinality(v_posts) > 0 or v_o_on then
    select coalesce(array_agg(r.play), '{}'), coalesce(array_agg(r.played_at), '{}') into v_rw_plays, v_rw_at from post_rewind_plays(array(select distinct u from unnest(v_posts || case when v_o_on then array[v_origin_act] else '{}'::uuid[] end) u)) r;
  end if;
  if cardinality(v_rw_plays) > 0 then
    select coalesce(jsonb_agg(w.view order by w.played_at desc, w.play desc), '[]'::jsonb)
      into v_rewinds
      from (select r.play, r.played_at, rewind_view_of(r.play, false) as view
              from unnest(v_rw_plays, v_rw_at) r(play, played_at)) w
     where w.view is not null;
  end if;
  select r.furthest_seq into v_reading from reading r where r.thread = in_thread limit 1;
  select jsonb_build_object('id', b.id, 'slug', b.slug, 'name', b.name, 'description', b.description, 'is_system', b.is_system, 'move_act', b.move_act) into v_board_json from boards_now b where b.id = v_board;

  -- 8b. The moves the page's bands draw: its own moves, and the move each of its ends and keeps is of (an end or a keep may sit on a page of its own, away from its move). moves_now answers the same for every caller.
  select coalesce(array_agg(distinct x.id), '{}') into v_move_ids
    from (select a.id from unnest(v_page_acts) a where a.kind = 'move'
          union select a.target_act_id from unnest(v_page_acts) a where a.kind in ('move_end', 'move_keep') and a.target_act_id is not null) x;
  if cardinality(v_move_ids) > 0 then v_moves := moves_now(v_move_ids); end if;

  -- 9. The assembly.
  v_result := jsonb_build_object('summary', v_summary, 'page', v_page, 'boardCards', v_board_cards_json, 'acts', v_acts_json, 'people', v_people, 'plays', v_plays_json, 'counts', v_counts, 'above', v_above, 'kept', v_kept,
    'under', v_under, 'cut', v_cut, 'visits', v_visits, 'faces', v_faces, 'veiled', v_veiled, 'states', v_states, 'releases', v_releases, 'spent', v_spent, 'surfaces', v_surfaces, 'tallies', v_tallies, 'mine', v_my_reactions,
    'polls', v_polls, 'voters', v_voters, 'votersMore', v_more, 'voterCast', v_voter_cast, 'myBallots', v_mine, 'spun', v_spun, 'reading', v_reading, 'board', v_board_json,
    'following', following_thread(in_thread), 'presence', presence_box('thread'::text, in_thread), 'unread', my_alerts_unread(), 'rewinds', v_rewinds, 'moves', v_moves);
  if v_o_on then
    v_result := v_result || jsonb_build_object('origin', jsonb_build_object('act', v_o_act_json, 'plays', v_o_plays_json, 'counts', v_o_counts, 'moment', origin_moment(in_thread), 'at', v_o_at, 'cast', v_o_cast_json)
      || case when v_o_kind = any (array['poll'::text, 'ballot'::text])
              then jsonb_build_object('polls', v_polls_o, 'voters', v_voters_o, 'votersMore', v_more_o, 'myBallots', v_mine_o)
              else '{}'::jsonb end);
  end if;
  return v_result;
end
$function$;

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
  v_acts jsonb := '[]'; v_aimed uuid[] := '{}';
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
           coalesce(array_agg(a.target_act_id) filter (where a.kind = 'card' and a.target_act_id is not null), '{}')
      into v_acts, v_aimed
      from (select x.id, x."character", x.kind, x.thread, x.target_act_id, x.seq, x.created_at, x.payload, x.current_payload, x.edited_at, x.shown_edited_at, x.untaken, x.ends_at,
                   x.hidden, x.any_hidden, x.concealing, x.payload_hidden, x.payload_concealing
              from acts_public x
             where x."character" = profile_page.in_character and x.kind = any (ARRAY['post'::text, 'spin'::text, 'card'::text])
             order by x.created_at desc limit 5) a;
  else
    select coalesce(jsonb_agg(to_jsonb(a.*) order by a.created_at desc, a.id desc), '[]'::jsonb),
           coalesce(array_agg(a.target_act_id) filter (where a.kind = 'card' and a.target_act_id is not null), '{}')
      into v_acts, v_aimed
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
                 from (select k."character", k.posts, k.spins, k.cards from character_post_counts k where k."character" = profile_page.in_character) n),
    'standing', standing_place(profile_page.in_character),
    'settled_at', (select s.ends_at from settlements s order by s.ends_at desc limit 1),
    'season', (select to_jsonb(s.*) from current_season s limit 1),
    'reveals', v_reveals, 'turns', v_turns, 'placements', v_placements, 'acts', v_acts, 'targets', v_targets,
    'seasons', coalesce((select jsonb_agg(to_jsonb(a.*) order by a.at desc, a.season desc)
                           from (select f.number as season, r.place, r.standing, f.results_at as at
                                   from season_results r join seasons_finished f on f.id = r.season
                                  where r."character" = profile_page.in_character
                                  order by f.results_at desc, f.number desc limit 50) a), '[]'::jsonb),
    'unread', my_alerts_unread());
end
$function$;

CREATE OR REPLACE FUNCTION public.record_page(in_character uuid, in_kind text, in_page integer)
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
                     WHEN (in_kind = ANY (ARRAY['all'::text, 'post'::text, 'spin'::text, 'card'::text, 'class'::text, 'seasons'::text])) THEN in_kind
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
                    FROM w)::text[])) AND (( SELECT sid.ids FROM sid) IS NULL))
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
                         character_post_counts.cards
                        FROM character_post_counts
                       WHERE ((character_post_counts."character" = record_page.in_character) AND (( SELECT k.kind
                                FROM k) = ANY (ARRAY['all'::text, 'post'::text, 'spin'::text, 'card'::text])))) n), 'reveals', COALESCE(( SELECT jsonb_agg(to_jsonb(r.*) ORDER BY r.at, ((r.act)::text COLLATE "C")) AS jsonb_agg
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
                        FROM tn t))), '[]'::jsonb), 'unread', my_alerts_unread())
         END AS jsonb_build_object
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.my_characters_page()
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
                             k.cards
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

CREATE OR REPLACE FUNCTION public.season_page(in_tab text, in_season integer, in_character uuid, in_page integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  v_page jsonb;
begin
  v_page := (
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
             WHEN 'standings'::text THEN jsonb_build_object('placements', '[]'::jsonb, 'season', ( SELECT to_jsonb(s.*) AS to_jsonb
                FROM current_season s
              LIMIT 1), 'finished', COALESCE(( SELECT jsonb_agg(to_jsonb(f.*) ORDER BY f.number DESC) AS jsonb_agg
                FROM fin f), '[]'::jsonb), 'page', ( SELECT pg.page
                FROM pg), 'standings', COALESCE(( SELECT jsonb_agg((to_jsonb(x.*) - 'n'::text) || jsonb_build_object('in_pound', COALESCE(( SELECT cs.in_pound FROM current_standings cs WHERE cs."character" = x."character"), false)) ORDER BY x.n) AS jsonb_agg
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
  -- The adoptions of the characters on the standings (0555), for a reader who may read them.
  if v_page ? 'standings' and has_table_privilege('public.placements_public', 'select') then
    v_page := jsonb_set(v_page, '{placements}', (
      select coalesce(jsonb_agg(jsonb_build_object('character', y."character", 'at', y.at, 'act', y.act) order by y.at, y.act), '[]'::jsonb)
        from placements_public y
       where y."character" = any (array(select (x.row_ ->> 'character')::uuid from jsonb_array_elements(v_page -> 'standings') x(row_)))));
  end if;
  return v_page;
end
$function$;

CREATE OR REPLACE FUNCTION public.log_page(in_before timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  -- 1. the sources
  v_sources jsonb; v_shares jsonb; v_scored jsonb; v_turns jsonb;
  v_named uuid[] := '{}'; v_mine uuid[] := '{}'; v_pe uuid[] := '{}'; v_turn_acts uuid[] := '{}'; v_saves uuid[] := '{}'; v_card_acts uuid[] := '{}';
  -- 2. the Acts
  v_acts jsonb := '[]'; v_ac_people uuid[] := '{}'; v_reach_people uuid[] := '{}'; v_th uuid[] := '{}'; v_reach_threads uuid[] := '{}'; v_reach_boards uuid[] := '{}';
  -- 3 to 8. what the rows show
  v_people jsonb := '[]'; v_threads jsonb := '[]'; v_boards jsonb := '[]'; v_states jsonb := '[]'; v_gives jsonb := '[]'; v_standings jsonb := '[]'; v_season jsonb;
begin
  -- 1. The sources.
    WITH mine AS (
          SELECT m.id,
             m.class_since
            FROM my_characters m
         ), lg AS MATERIALIZED (
          SELECT l.settlement,
             l.starts_at,
             l.ends_at,
             l."character",
             l.reason,
             l.amount,
             l.shares_kept,
             l.params
            FROM my_ledger l
           WHERE (l.ends_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY l.ends_at DESC, l.settlement, l."character", l.reason
          LIMIT 200
         ), wl AS MATERIALIZED (
          SELECT e.settlement,
             e.kind,
             e.change,
             e.overflow,
             e.floored,
             e.balance_after,
             e.ref,
             e.at
            FROM my_wallet_events e
           WHERE (e.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY e.at DESC, e.settlement, e.kind, e.ref, e.change, e.overflow, e.floored, e.balance_after
          LIMIT 200
         ), cd AS MATERIALIZED (
          SELECT c.card,
             c.kind,
             c.act,
             c.price,
             c.at,
             c.springs,
             c.pack,
             c.repriced,
             c.pack_kind,
             c.pack_source
            FROM my_card_ledger c
           WHERE (c.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
             AND (c.kind <> ALL (ARRAY['escrowed'::text, 'unescrowed'::text, 'traded_out'::text, 'traded_in'::text]))
           ORDER BY c.at DESC, c.card, c.kind, c.act, c.price, c.pack
          LIMIT 200
         ), pk AS MATERIALIZED (
          SELECT p.id,
             p.pack,
             p.price,
             p.repriced,
             p.contents,
             p.bought_at,
             p.source
            FROM my_packs p
           WHERE (p.bought_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY p.bought_at DESC, p.id
          LIMIT 200
         ), po AS MATERIALIZED (
          SELECT p.play,
             p.post,
             p.at,
             p.reach,
             p.target_name,
             p.target_character
            FROM my_posts_played_on p
           WHERE (p.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY p.at DESC, p.play
          LIMIT 200
         ), wr AS MATERIALIZED (
          SELECT w.play,
             w.post,
             w.version,
             w.failed,
             w.opening,
             w.over,
             w.at
            FROM my_posts_written_on w
           WHERE (w.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY w.at DESC, w.play, w.version
          LIMIT 200
         ), dr AS MATERIALIZED (
          SELECT r.act,
             r.kind,
             r.play,
             r.post,
             r."character",
             r.mine,
             r.at,
             r.cells
            FROM my_draws r
           WHERE (r.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY r.at DESC, r.act, r.mine
          LIMIT 200
         ), wd AS MATERIALIZED (
          SELECT r.act,
             r.kind,
             r.play,
             r.post,
             r."character",
             r.mine,
             r.at,
             r.cells
            FROM my_walls_drawn_on r
           WHERE (r.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY r.at DESC, r.act, r.mine
          LIMIT 200
         ), sv AS MATERIALIZED (
          SELECT p.play,
             p.post,
             p.saved_at
            FROM my_effects_saved p
           WHERE ((p.saved_at IS NOT NULL) AND (p.saved_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone)))
           ORDER BY p.saved_at DESC, p.play
          LIMIT 200
         ), se AS MATERIALIZED (
          SELECT f.play,
             f.card,
             f.post,
             f.spring,
             f.ended_at,
             f.ended_by
            FROM my_face_down f
           WHERE ((f.ended_at IS NOT NULL) AND (f.ended_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone)))
           ORDER BY f.ended_at DESC, f.play
          LIMIT 200
         ), sp AS MATERIALIZED (
          SELECT f.play,
             f.card,
             f.post,
             f.ends_at,
             f.passed_at
            FROM my_face_down f
           WHERE ((f.passed_at IS NOT NULL) AND (f.spring IS NULL) AND (f.passed_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone)))
           ORDER BY f.passed_at DESC, f.play
          LIMIT 200
         ), ca AS MATERIALIZED (
          SELECT c.play,
             c.card,
             c.post,
             c.trap,
             c.spring,
             c.price,
             c.at
            FROM my_caught c
           WHERE (c.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY c.at DESC, c.play
          LIMIT 200
         ), en AS MATERIALIZED (
          SELECT e.card_end,
             e.play,
             e.card,
             e.at,
             e.side,
             e.reach,
             e.target_name,
             e.post_author_name,
             e.caster_name,
             e."character"
            FROM my_cards_ended e
           WHERE (e.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY e.at DESC, e.card_end
          LIMIT 200
         ), inf AS MATERIALIZED (
          SELECT i.infraction,
             i."character",
             i.at,
             i.band,
             i.points,
             i.rule_number,
             i.rule,
             i.mod_name,
             i.post,
             i.post_seq,
             i.thread,
             i.expires_at,
             i.relief,
             i.emptied_at,
             i.card_relief,
             i.fall_play
            FROM my_infractions i
           WHERE (i.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY i.at DESC, i.infraction
          LIMIT 200
         ), bn AS MATERIALIZED (
          SELECT b.ban,
             b."character",
             b.at,
             b.days,
             b.until,
             b.infraction,
             b.rule,
             b.thread,
             b.ruling,
             b.own_until,
             b.lifted_at,
             b.lifted_card,
             b.play,
             b.card,
             b.against,
             b.against_name,
             b.own_amount,
             b.against_amount
            FROM my_bans b
           WHERE (b.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY b.at DESC, b.ban
          LIMIT 200
         ), du AS MATERIALIZED (
          SELECT d.settlement,
             d.starts_at,
             d.ends_at,
             d.play,
             d.card,
             d."character",
             d.against,
             d.against_name,
             d.amount,
             d.against_amount,
             d.ban,
             d.ban_until,
             d.against_ban_until
            FROM my_duels d
           WHERE (d.ends_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY d.ends_at DESC, d.settlement, d."character", d.play
          LIMIT 200
         ), fl AS MATERIALIZED (
          SELECT f.infraction,
             f."character",
             f.at,
             f.post,
             f.post_seq,
             f.thread,
             f.rule,
             f.points,
             f.mod_name,
             f.taker_name
            FROM my_falls_taken f
           WHERE (f.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY f.at DESC, f.infraction
          LIMIT 200
         ), gm AS MATERIALIZED (
          SELECT g.move,
             g."character",
             g.at,
             g.thread,
             g.seq,
             g."group",
             g.board,
             g.board_name,
             g.expires_at,
             g.landed_until,
             g.check_at,
             g.demand,
             g.office,
             g.ended_why,
             g.ended_by,
             g.ended_at,
             g.ruling,
             g.ruled_at,
             g.ruled_until,
             g.ruled_office
            FROM my_group_moves g
           WHERE (g.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY g.at DESC, g.move
          LIMIT 200
         ), rp AS MATERIALIZED (
          SELECT r.report,
             r."character",
             r.at,
             r.post,
             r.post_seq,
             r.thread,
             r.verdict,
             r.verdict_at,
             r.mod_name,
             r.refund,
             r.verdict_act,
             r.visit_opened
            FROM my_reports r
           WHERE (r.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY r.at DESC, r.report
          LIMIT 200
         ), ap AS MATERIALIZED (
          SELECT a.appeal,
             a."character",
             a.at,
             a.punishment,
             a.punishment_kind,
             a.post_seq,
             a.thread,
             a.verdict,
             a.ruled_at,
             a.points_delta,
             a.hearer_name,
             a.refund,
             a.ruling_act
            FROM my_appeals a
           WHERE (a.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY a.at DESC, a.appeal
          LIMIT 200
         ), cs AS MATERIALIZED (
          SELECT c.kind,
             c.id,
             c.at,
             c."character",
             c.outcome,
             c.item,
             c.text,
             c.copies,
             c.trophy,
             c.name,
             c.by,
             c.by_name,
             c.season,
             c.place,
             c.line,
             c.to_name
            FROM cosmetic_log_rows(log_page.in_before, 200) c(kind, id, at, "character", outcome, item, text, copies, trophy, name, by, by_name, season, place, line, to_name)
           ORDER BY c.at DESC, c.kind, c.id
         ), sh AS MATERIALIZED (
          SELECT s.settlement,
             s."character",
             s.reason,
             s.act,
             s.quadrant,
             s.amount,
             s.card
            FROM my_ledger_shares s
           WHERE (s.settlement IN ( SELECT x.settlement
                    FROM lg x))
         ), cp AS MATERIALIZED (
          -- The caller's own crowd rows for the settlements the wallet rows read name, with each window; a row of another player's is in no one's view (my_crowd_paid).
          -- Row bound: the wallet rows read are at most 200 settlements, and a settlement pays one player at most its `most` Acts (the cap recorded when it was paid), so at most 200 times `most` rows.
          -- `most` is that recorded cap, so the log says "the most one settlement pays" of the cap in force then, not today's setting.
          SELECT c.settlement,
             c.act,
             c.most,
             s.starts_at,
             s.ends_at
            FROM my_crowd_paid c
              JOIN settlements s ON s.id = c.settlement
           WHERE (c.settlement IN ( SELECT x.settlement
                    FROM wl x
                   WHERE ((x.kind = 'crowd'::text) AND (x.settlement IS NOT NULL))))
         ), sa AS MATERIALIZED (
          SELECT s.settlement,
             s."character",
             s.named_class,
             s.play,
             s.card,
             s.starts_at,
             s.ends_at
            FROM my_scored_as s
           WHERE (s.ends_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY s.ends_at DESC, s.settlement, s."character"
          LIMIT 200
         ), bl AS MATERIALIZED (
          SELECT b.act,
             b.poll,
             b."character",
             b.picks,
             b.created_at AS at,
             (p.payload ->> 'question'::text) AS question,
             ((p.payload ->> 'secret'::text))::boolean AS secret,
             (p.payload -> 'options'::text) AS options,
             COALESCE(( SELECT (jsonb_array_length(o.picks) > 0)
                    FROM my_ballots o
                   WHERE o.poll = b.poll AND o."character" = b."character" AND (o.created_at, o.act) < (b.created_at, b.act)
                   ORDER BY o.created_at DESC, o.act DESC
                  LIMIT 1), false) AS changed,
             jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) AS place
            FROM (((my_ballots b
              JOIN acts_public p ON ((p.id = b.poll)))
              JOIN acts_public pp ON ((pp.id = p.target_act_id)))
              JOIN threads t ON ((t.id = pp.thread)))
           WHERE (b.created_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY b.created_at DESC, b.act
          LIMIT 200
         ), pcl AS MATERIALIZED (
          SELECT k.act,
             k.poll,
             k."character",
             k.created_at AS at,
             (p.payload ->> 'question'::text) AS question,
             jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) AS place
            FROM ((((my_poll_closes k
              JOIN acts_public p ON ((p.id = k.poll)))
              JOIN acts_public pp ON ((pp.id = p.target_act_id)))
              JOIN threads t ON ((t.id = pp.thread))))
           WHERE (k.created_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY k.created_at DESC, k.act
          LIMIT 200
         ), mv AS MATERIALIZED (
          SELECT v.move,
             v.at,
             v.thread,
             v."character",
             v.from_board,
             v.to_board,
             v.title,
             v.from_name,
             v.to_name
            FROM my_threads_moved v
           WHERE (v.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY v.at DESC, v.move
          LIMIT 200
         ), tr AS MATERIALIZED (
          SELECT t.event,
             t.offer,
             t.at,
             t.gave,
             t.got,
             t.want,
             t.ends_at
            FROM my_trade_log_rows(log_page.in_before, 200) t
           ORDER BY t.at DESC, t.event, t.offer
         ), tn AS MATERIALIZED (
          SELECT t.act,
             t."character",
             t.at,
             t.was
            FROM turns_announced t
           WHERE (t."character" IN ( SELECT m.id
                    FROM mine m))
           ), named(id) AS (
          SELECT x.act
            FROM sh x
           WHERE (x.act IS NOT NULL)
         UNION
          SELECT t.act
            FROM tn t
           WHERE (EXISTS ( SELECT 1
                    FROM mine m
                   WHERE ((m.id = t."character") AND (date_trunc('milliseconds'::text, m.class_since) = date_trunc('milliseconds'::text, t.at)))))
         UNION
          SELECT x.act
            FROM cd x
           WHERE (x.act IS NOT NULL)
         UNION
          SELECT x.play
            FROM po x
         UNION
          SELECT x.post
            FROM po x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.play
            FROM wr x
         UNION
          SELECT x.post
            FROM wr x
         UNION
          SELECT x.play
            FROM dr x
         UNION
          SELECT x.post
            FROM dr x
         UNION
          SELECT x.play
            FROM wd x
         UNION
          SELECT x.post
            FROM wd x
         UNION
          SELECT x.play
            FROM sv x
         UNION
          SELECT x.post
            FROM sv x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.post
            FROM se x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.spring
            FROM se x
           WHERE (x.spring IS NOT NULL)
         UNION
          SELECT x.post
            FROM sp x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.play
            FROM ca x
         UNION
          SELECT x.post
            FROM ca x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.play
            FROM en x
         UNION
          SELECT x.ref
            FROM wl x
           WHERE ((x.kind = ANY (ARRAY['bribe'::text, 'gift_out'::text, 'gift_in'::text])) AND (x.ref IS NOT NULL))
         UNION
          SELECT x.act
            FROM cp x
         )
  SELECT jsonb_build_object('ledger', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character", x.reason) AS jsonb_agg
            FROM lg x), '[]'::jsonb), 'wallet', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.settlement, x.kind, x.ref, x.change, x.overflow, x.floored, x.balance_after) AS jsonb_agg
            FROM wl x), '[]'::jsonb), 'cards', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.card, x.kind, x.act, x.price, x.pack) AS jsonb_agg
            FROM cd x), '[]'::jsonb), 'packs', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.bought_at DESC, x.id) AS jsonb_agg
            FROM pk x), '[]'::jsonb), 'playsOnMine', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.play) AS jsonb_agg
            FROM po x), '[]'::jsonb), 'writes', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.play, x.version) AS jsonb_agg
            FROM wr x), '[]'::jsonb), 'draws', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act, x.mine) AS jsonb_agg
            FROM dr x), '[]'::jsonb), 'wallsDrawn', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act, x.mine) AS jsonb_agg
            FROM wd x), '[]'::jsonb), 'saves', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.saved_at DESC, x.play) AS jsonb_agg
            FROM sv x), '[]'::jsonb), 'setEnds', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ended_at DESC, x.play) AS jsonb_agg
            FROM se x), '[]'::jsonb), 'setPasses', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.passed_at DESC, x.play) AS jsonb_agg
            FROM sp x), '[]'::jsonb), 'caught', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.play) AS jsonb_agg
            FROM ca x), '[]'::jsonb), 'ended', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.card_end) AS jsonb_agg
            FROM en x), '[]'::jsonb), 'infractions', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.infraction) AS jsonb_agg
            FROM inf x), '[]'::jsonb), 'bans', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.ban) AS jsonb_agg
            FROM bn x), '[]'::jsonb), 'duels', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character", x.play) AS jsonb_agg
            FROM du x), '[]'::jsonb), 'falls', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.infraction) AS jsonb_agg
            FROM fl x), '[]'::jsonb), 'groupMoves', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.move) AS jsonb_agg
            FROM gm x), '[]'::jsonb), 'reports', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.report) AS jsonb_agg
            FROM rp x), '[]'::jsonb), 'appeals', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.appeal) AS jsonb_agg
            FROM ap x), '[]'::jsonb), 'cosmetics', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.kind, x.id) AS jsonb_agg
            FROM cs x), '[]'::jsonb), 'crowd', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.settlement DESC, ((x.act)::text COLLATE "C")) AS jsonb_agg
            FROM cp x), '[]'::jsonb), 'ballots', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act) AS jsonb_agg
            FROM bl x), '[]'::jsonb), 'pollCloses', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act) AS jsonb_agg
            FROM pcl x), '[]'::jsonb), 'moved', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.move) AS jsonb_agg
            FROM mv x), '[]'::jsonb), 'trades', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.event, x.offer) AS jsonb_agg
            FROM tr x), '[]'::jsonb)),
         COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.settlement DESC, x."character", x.reason, x.card, x.act, x.quadrant) AS jsonb_agg
            FROM sh x), '[]'::jsonb),
         COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character") AS jsonb_agg
            FROM sa x), '[]'::jsonb),
         COALESCE(( SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.at, ((t.act)::text COLLATE "C")) AS jsonb_agg
            FROM tn t), '[]'::jsonb),
         array(SELECT n.id FROM named n),
         array(SELECT m.id FROM mine m),
         array(SELECT x."character" FROM dr x WHERE (NOT (x."character" IN ( SELECT m.id FROM mine m)))
               UNION SELECT x."character" FROM wd x WHERE (NOT (x."character" IN ( SELECT m.id FROM mine m)))
               -- The masks the caller once held and does not hold now: their rows above are the caller's still, and name them.
               UNION SELECT s."character" FROM my_stretches() s WHERE ((s.until < 'infinity'::timestamp with time zone) AND (NOT (s."character" IN ( SELECT m.id FROM mine m))))),
         array(SELECT t.act FROM tn t
                WHERE (EXISTS ( SELECT 1 FROM mine m WHERE ((m.id = t."character") AND (date_trunc('milliseconds'::text, m.class_since) = date_trunc('milliseconds'::text, t.at)))))),
         array(SELECT v.play FROM sv v),
         array(SELECT x.act FROM cd x WHERE (x.act IS NOT NULL))
    INTO v_sources, v_shares, v_scored, v_turns, v_named, v_mine, v_pe, v_turn_acts, v_saves, v_card_acts;

  -- The caller's letters and what became of the characters they gave up (0555), windowed and capped as the other sources are, each for a reader who may read its view.
  v_sources := v_sources || '{"letters": [], "pound": []}'::jsonb;
  if has_table_privilege('public.my_letters', 'select') then
    v_sources := jsonb_set(v_sources, '{letters}', (
      select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.letter), '[]'::jsonb)
        from (select l.* from my_letters l where l.at <= coalesce(log_page.in_before, 'infinity'::timestamptz) order by l.at desc, l.letter limit 200) x));
  end if;
  if has_table_privilege('public.my_pound', 'select') then
    v_sources := jsonb_set(v_sources, '{pound}', (
      select coalesce(jsonb_agg(to_jsonb(x.*) order by x.at desc, x.act, x.kind, x.character), '[]'::jsonb)
        from (select p.* from my_pound p where p.at <= coalesce(log_page.in_before, 'infinity'::timestamptz) order by p.at desc, p.act, p.kind, p.character limit 200) x));
  end if;

  -- 2. The Acts the rows name, and what they reach. walk follows an Act to the Acts it points at, two steps out; ac is those Acts through acts_public; reach is what a card on them reaches.
  if cardinality(v_named) > 0 then
    WITH RECURSIVE walk(id, depth) AS (
          SELECT n.id,
             0 AS "?column?"
            FROM unnest(v_named) n(id)
         UNION
          SELECT f.id,
             (w.depth + 1)
            FROM ((walk w
              JOIN acts_public a ON ((a.id = w.id)))
              CROSS JOIN LATERAL ( VALUES (
                         CASE
                             WHEN (a.kind = ANY (ARRAY['card'::text, 'spring'::text, 'set'::text, 'donation'::text])) THEN a.target_act_id
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = 'intercept'::text) AND ((a.payload ->> 'visit_act'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'visit_act'::text))::uuid
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = ANY (ARRAY['spring'::text, 'card'::text])) AND ((a.payload ->> 'spring'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'spring'::text))::uuid
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = 'spring'::text) AND ((a.payload ->> 'caught'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'caught'::text))::uuid
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = 'spring'::text) AND ((a.payload ->> 'by'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'by'::text))::uuid
                             ELSE NULL::uuid
                         END)) f(id))
           WHERE ((w.depth < 2) AND (f.id IS NOT NULL))
         ), ac AS MATERIALIZED (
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
           WHERE (a.id IN ( SELECT w.id
                    FROM walk w))
         ), reach AS MATERIALIZED (
          SELECT (a.payload ->> 'reach'::text) AS kind,
                 CASE
                     WHEN ((a.payload ->> (a.payload ->> 'reach'::text)) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) THEN ((a.payload ->> (a.payload ->> 'reach'::text)))::uuid
                     ELSE NULL::uuid
                 END AS target
            FROM ac a
           WHERE ((a.kind = 'card'::text) AND (jsonb_typeof((a.payload -> 'targetName'::text)) IS DISTINCT FROM 'string'::text) AND ((a.payload ->> 'reach'::text) = ANY (ARRAY['character'::text, 'thread'::text, 'board'::text])))
         )
    SELECT COALESCE(( SELECT jsonb_agg(to_jsonb(a.*) ORDER BY a.created_at, ((a.id)::text COLLATE "C")) AS jsonb_agg
            FROM ac a), '[]'::jsonb),
           array(SELECT a."character" FROM ac a WHERE ((a."character" IS NOT NULL) AND (NOT (a."character" = ANY (v_mine))))),
           array(SELECT r.target FROM reach r WHERE ((r.kind = 'character'::text) AND (r.target IS NOT NULL) AND (NOT (r.target = ANY (v_mine))))),
           array(SELECT a.thread FROM ac a WHERE ((a.id = ANY (v_turn_acts)) AND (a.thread IS NOT NULL))),
           array(SELECT r.target FROM reach r WHERE ((r.kind = 'thread'::text) AND (r.target IS NOT NULL))),
           array(SELECT r.target FROM reach r WHERE ((r.kind = 'board'::text) AND (r.target IS NOT NULL)))
      INTO v_acts, v_ac_people, v_reach_people, v_th, v_reach_threads, v_reach_boards;
    v_pe := v_pe || v_ac_people || v_reach_people;
    v_th := v_th || v_reach_threads;
  end if;

  -- 3. The people the rows show.
  if cardinality(v_pe) > 0 then
    SELECT jsonb_agg(f.face ORDER BY f.name, f.id) AS jsonb_agg
            FROM ( SELECT cp.name,
                     cp.id,
                     (to_jsonb(cp.*) || jsonb_build_object('profile', ( SELECT (to_jsonb(p.*) || profile_cosmetics(p."character"))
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
                                   WHERE (r."character" = cp.id)) p))) AS face
                    FROM ( SELECT c.id,
                             c.name,
                             c.joined,
                             c.staff,
                             c.office,
                             c."group"
                            FROM characters_public c
                           WHERE (c.id = ANY (v_pe))) cp) f
      INTO v_people;
    v_people := COALESCE(v_people, '[]'::jsonb);
  end if;

  -- 4. The threads a Turn's Act or a card's reach names.
  if cardinality(v_th) > 0 then
    SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.created_at, ((t.id)::text COLLATE "C")) AS jsonb_agg
            FROM thread_open t
           WHERE (t.id = ANY (v_th))
      INTO v_threads;
    v_threads := COALESCE(v_threads, '[]'::jsonb);
  end if;

  -- 5. The boards a card's reach names.
  if cardinality(v_reach_boards) > 0 then
    SELECT jsonb_agg(to_jsonb(b.*) ORDER BY ((b.id)::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT n.id,
                     n.slug,
                     n.name,
                     n.description,
                     n.is_system,
                     n.move_act
                    FROM boards_now n
                   WHERE (n.id = ANY (v_reach_boards))) b
      INTO v_boards;
    v_boards := COALESCE(v_boards, '[]'::jsonb);
  end if;

  -- 6. The states of the plays the caller saved.
  if cardinality(v_saves) > 0 then
    SELECT jsonb_agg(to_jsonb(e.*) ORDER BY ((e.play)::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT s.play,
                     s.state,
                     s.saved_at
                    FROM effect_state s
                   WHERE (s.play = ANY (v_saves))) e
      INTO v_states;
    v_states := COALESCE(v_states, '[]'::jsonb);
  end if;

  -- 7. What the caller's own boxes on this page hold: how each was wrapped and the card or gear inside (gift_box, 0457, 0463). The boxes are the ones the page's own card rows name by Act (at most 200),
  -- found by gift_box's primary key; and only the caller's, by account = auth.uid() as well as by gift_box's own policy, so another player's box is in no one's page. Run as the caller (this function is security invoker).
  if cardinality(v_card_acts) > 0 then
    SELECT COALESCE(jsonb_agg(to_jsonb(x.*) ORDER BY ((x.box)::text COLLATE "C")), '[]'::jsonb)
      INTO v_gives
      FROM ( SELECT g.box, g.how, g.card, g.gear
               FROM gift_box g
              WHERE ((g.account = auth.uid()) AND (g.box = ANY (v_card_acts)))) x;
  end if;

  -- 8. The caller's standings, for the caller's own characters, and the season.
  if cardinality(v_mine) > 0 then
    SELECT jsonb_agg(to_jsonb(s.*) ORDER BY ((s."character")::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT c."character",
                     c.standing
                    FROM current_standings c
                   WHERE (c."character" = ANY (v_mine))) s
      INTO v_standings;
    v_standings := COALESCE(v_standings, '[]'::jsonb);
  end if;
  SELECT to_jsonb(s.*) INTO v_season FROM current_season s LIMIT 1;

  -- 9. The assembly.
  return jsonb_build_object('sources', v_sources, 'shares', v_shares, 'scoredAs', v_scored, 'acts', v_acts, 'states', v_states, 'people', v_people, 'threads', v_threads,
    'boards', v_boards, 'standings', v_standings, 'gives', v_gives, 'turns', v_turns, 'season', v_season,
    -- Since when the caller has held each character of theirs that was ever away, from the caller's own stretch: the lines say nothing of what was settled while somebody else held it. A character held from the
    -- beginning is not named, and a give-up taken back is no break (no stretch begins).
    'heldSince', coalesce((select jsonb_agg(jsonb_build_object('character', s."character", 'at', s.from_at)) from my_stretches() s where s.until = 'infinity' and s.from_at > '-infinity'), '[]'::jsonb));
end
$function$;

-- The punishments in force on a character, for whoever holds it now (#2467): the next player may appeal a ban, or apologize for or appeal a bar, that the last one earned, as open_appeal and apologize already allow.
-- my_bans, my_apologies and my_appeals keep to the caller's own stretch. Every value is one the punishment's public Acts say, and nothing is computed from who held the character. Anyone else, and no caller, read
-- the empty lists. `appealed` is appeal_blocks, which open_appeal refuses by. A `returned` apology has no ruling and blocks nothing, so it is left out.
create function punishments_now(in_character uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
declare
  banned jsonb := '[]';
  barred_from jsonb := '[]';
begin
  if exists (select 1 from characters c where c.id = in_character and c.owner = auth.uid()) then
    select coalesce(jsonb_agg(jsonb_build_object('ban', x.id, 'at', x.created_at, 'until', x.ends, 'days', x.days, 'rule', punishment_words(x.infraction), 'appealed', appeal_blocks(x.id)) order by x.ends desc, x.id), '[]') into banned
    from (select b.id, b.created_at, ban_ends(b.id) as ends, (b.payload ->> 'days')::integer as days, (b.payload ->> 'infraction_act')::uuid as infraction
          from acts b where b.kind = 'ban' and b.payload ->> 'character' = in_character::text offset 0) x
    where x.ends > now();
    select coalesce(jsonb_agg(jsonb_build_object('move', b.move_act, 'board', b.board, 'group', b."group", 'until', b.expires_at, 'appealed', appeal_blocks(b.move_act),
             'apologies', coalesce((select jsonb_agg(jsonb_build_object('state', x.state, 'at', x.created_at, 'next_at', x.created_at + make_interval(hours => apology_setting('apologyEveryHours'))) order by x.created_at desc, x.id desc)
                                    from apologies x where x.move_act = b.move_act and x."character" = in_character and x.state in ('pending', 'accepted', 'rejected')), '[]'))
             order by b.board, b.move_act), '[]') into barred_from
    from bars_of(in_character) b;
  end if;
  return jsonb_build_object('bans', banned, 'bars', barred_from);
end $$;
revoke all on function punishments_now(uuid) from public, anon, authenticated;
grant execute on function punishments_now(uuid) to service_role;

-- Whether a character waits (#2457), written into the view so that no function is called for each character online.
create or replace view presence_listed as
 SELECT c.id,
    c.name,
    p.place_kind,
    p.place,
    p.board,
    p.place_since,
    p.online_since,
    p.seen_at,
    false AS staff
   FROM (presence p
     JOIN characters c ON ((c.id = p."character")))
  WHERE ((c.debuted_at IS NOT NULL) AND (c.retired_at IS NULL) AND (NOT (EXISTS ( SELECT 1 FROM pound_stays_open o WHERE (o."character" = c.id)))) AND (NOT (EXISTS ( SELECT 1
           FROM presence_hidden h
          WHERE (h."character" = p."character")))))
UNION ALL
 SELECT c.id,
    c.name,
    'thread'::text AS place_kind,
    a.thread AS place,
    t.board,
    a.last_at AS place_since,
    a.last_at AS online_since,
    a.last_at AS seen_at,
    true AS staff
   FROM ((characters c
     CROSS JOIN LATERAL ( SELECT x.thread,
            max(x.created_at) AS last_at
           FROM acts_public x
          WHERE ((x."character" = c.id) AND (x.kind = 'post'::text) AND (x.created_at >= (now() - COALESCE(span_interval(( SELECT s.value
                   FROM settings s
                  WHERE (s.key = 'presenceWindow'::text))), '00:00:00'::interval))))
          GROUP BY x.thread) a)
     JOIN threads t ON ((t.id = a.thread)))
  WHERE ((c.staff IS NOT NULL) AND (c.staff_kind <> ALL (ARRAY['developer'::text, 'anonymous'::text, 'agency'::text])) AND (c.debuted_at IS NOT NULL) AND (c.retired_at IS NULL));
