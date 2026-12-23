-- A player's own reads keep to the stretch they held a mask for (docs/plans/2026-12-21-the-pound-plan.md, Task 3; design docs/plans/2026-12-21-the-pound-design.md,
-- section 3). Each read below asked for the characters that are the caller's now; each now asks who held the mask at the row's own moment, so a mask that moves leaves its old rows
-- with the player who made them and shows its next player none. A mask that never moved has one stretch, from -infinity to infinity, and reads as it did.
-- Each view and function is copied whole from its latest definition on main, named above it, with only the ownership test changed.
-- following_thread's plan settings are written out, since 0368 set them with an alter and a replaced function keeps only the settings its definition states.
--
--   1. my_stretches            new: the caller's own stretches, stretches_of(auth.uid()). A view checks the functions it calls against whoever reads the view, so the views cannot call
--                              stretches_of, which takes any account and which no API role but service_role may run. This one takes no argument and answers the caller alone.
--   2. class_history's own     started_at.
--   3. the views               my_ballots, my_latest_ballots: the ballot's created_at. my_poll_closes: the close's. my_veiled_posts: the post's. my_posts_played_on, my_cards_ended: the
--                              play's; a lockout's is its spring's for the locked mask, and its set's for the setter, so the line goes to the player whose card it was. my_posts_written_on: the
--                              written text's. my_draws, my_walls_drawn_on: the mark's or the cut's at. my_threads_moved, my_group_moves: the move's. my_appeals, my_reports, my_infractions,
--                              my_falls_taken: the Act's. my_bans: the Act's, and for a duel's ban its settlement's applied_at (the ban may be written a moment after it), so that my_duels
--                              and my_bans show one duel to one player. my_duels: its settlement's applied_at.
--                              my_scored_as: the play's. my_followed_threads: the opening post's. my_reports_left lists the masks held now and counts the caller's own reports.
--   4. the functions           following_thread: the opening post's. my_alerts_unread: as my_followed_threads, whose rows it counts. my_apologies: the apology's. my_hidden_version,
--                              my_conduct_log: the version's. cosmetic_log_rows: the award's or the reversal's at.
--   5. log_page                reads the views above, and names in `people` the masks the caller once held and does not hold now, which its rows name and my_characters does not.
--
-- "Not mine" is asked at the same moment as "mine": a play, a mark, a wash or a post by a mask the caller held then is the caller's own then, whoever holds the mask now.
-- Each test of a moment is written `(at >= from_at and at < until) is true`. The `is true` changes no answer; it keeps the planner from taking the two bounds as an index range. A stretch is
-- nearly always the whole of time, so a range on created_at can read every row of its kind in the instance: over 368,000 Acts, my_appeals took five times as long without it and my_group_moves twice.
-- my_cards_ended finds the caller's posts, and the plays on them, each in a lateral of its own (offset 0, as my_posts_written_on does), for the same reason: joined flat, the test of the moment alone tied a play to
-- a stretch, and log_page's plan began at every play in the instance.
-- What stays on the owner now, and why, is in tools/check-owner-reads.mjs, which holds every read of a character's owner to a list.
-- Grants: my_stretches to authenticated and service_role, as the views that call it. Nothing else is granted; a replaced view or function keeps the grants it had.
-- Masks: my_stretches says when the caller's own hold of a mask began and ended, which a public Act says as well, and nothing of who held it before or after.
-- Busy instance: a caller's stretches are found by character_owners_owner, one row for each mask the player has ever held. Every other table is then read as it was before, by the
-- character's index in nearly every read (my_posts_played_on and my_latest_ballots read every play and every latest ballot, as they did).
-- Cost: no model call.

create function my_stretches() returns table ("character" uuid, from_at timestamptz, until timestamptz)
language plpgsql stable security definer rows 6 set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
begin
  return query select s."character", s.from_at, s.until from stretches_of(auth.uid()) s;
end $$;
revoke execute on function my_stretches() from public, anon;
grant execute on function my_stretches() to authenticated, service_role;

-- class_history's own, from 0001
alter policy own on class_history
  using (exists (select 1 from my_stretches() s where s."character" = class_history."character" and (class_history.started_at >= s.from_at and class_history.started_at < s.until) is true));

-- my_ballots, from 0395
create or replace view my_ballots as
  select b.id as act, b.target_act_id as poll, b."character" as character, b.payload -> 'picks' as picks, b.created_at
  from my_stretches() s join acts b on b.kind = 'ballot' and b."character" = s."character"
  where (b.created_at >= s.from_at and b.created_at < s.until) is true;

-- my_latest_ballots, from 0395
create or replace view my_latest_ballots as
  select r.act, r.poll, r."character" as character, r.picks, r.created_at
  from my_stretches() s join poll_latest_ballots r on r."character" = s."character"
  where (r.created_at >= s.from_at and r.created_at < s.until) is true;

-- my_poll_closes, from 0396
create or replace view my_poll_closes as
  select k.id as act, k.target_act_id as poll, p."character" as "character", k.created_at
  from acts k join acts p on p.id = k.target_act_id and p.kind = 'poll' join my_stretches() s on s."character" = p."character"
  where k.kind = 'poll_close' and k.payload ->> 'by' = 'admin' and (k.created_at >= s.from_at and k.created_at < s.until) is true;

-- my_veiled_posts, from 0357
create or replace view my_veiled_posts as
  select v.post, v.author as character, v.play, v.ends_at
  from my_stretches() s join post_veils_live v on v.author = s.character join acts p on p.id = v.post
  where v.veil = 'author' and (p.created_at >= s.from_at and p.created_at < s.until) is true;

-- my_posts_played_on, from 0056
create or replace view my_posts_played_on as
  select k.id as play, k.target_act_id as post, k.created_at as at, e.saved_at,
         coalesce(pr.reach, 'post') as reach,
         case pr.reach when 'character' then coalesce(k.payload ->> 'targetName', tc.name) when 'thread' then coalesce(k.payload ->> 'targetName', th.title) end as target_name,
         case coalesce(pr.reach, 'post') when 'post' then pc.id when 'character' then tc.id when 'thread' then sc.id end as target_character
  from acts k
  left join play_reach pr on pr.play = k.id
  left join acts p on p.id = k.target_act_id
  left join characters pc on pc.id = p.character
  left join characters tc on tc.id = pr.character
  left join threads th on th.id = pr.thread
  left join acts opening on opening.thread = pr.thread and opening.seq = 1
  left join characters sc on sc.id = opening.character
  left join effect_state e on e.play = k.id
  where k.kind = 'card' and k.character is not null
    and not exists (select 1 from my_stretches() s where s.character = k.character and (k.created_at >= s.from_at and k.created_at < s.until) is true)
    and exists (select 1 from my_stretches() s
                where s.character = case coalesce(pr.reach, 'post') when 'post' then pc.id when 'character' then tc.id when 'thread' then sc.id end
                  and (k.created_at >= s.from_at and k.created_at < s.until) is true)
    and (pr.play is not null or coalesce(k.payload ->> 'reach', 'post') = 'post');

-- my_posts_written_on, from 0375
create or replace view my_posts_written_on as
  select x.play, k.post, x.version, (x.failed is not null) as failed,
         not exists (select 1 from card_texts y where y.play = x.play and y.id < x.id and y.text is not null) as opening,
         (x.failed is not null and exists (select 1 from card_write_refunds r where r.play = x.play)
            and not exists (select 1 from card_texts y where y.play = x.play and y.id > x.id)) as over,
         x.created_at as at
  from my_stretches() s
  cross join lateral (select p.id from acts p where p.character = s.character and post_kind(p.kind) offset 0) p
  cross join lateral (select k.id, k.kind, k.target_act_id as post from acts k where k.target_act_id = p.id and k.kind in ('card', 'set', 'spring') and coalesce(k.payload ->> 'reach', 'post') = 'post' offset 0) k
  cross join lateral (select x.* from card_texts x where x.play = k.id offset 0) x
  where k.kind = 'card' and (x.created_at >= s.from_at and x.created_at < s.until) is true;

-- my_draws, from 0357
create or replace view my_draws as
  select m.act, 'draw'::text as kind, m.play, m.post, m.character, s.character as mine, m.at, m.cells
  from my_stretches() s
  join surface_marks m on m.character = s.character and m.kind = 'draw'
  where (m.at >= s.from_at and m.at < s.until) is true
  union all
  select u.wash, 'cut'::text, u.play, u.post, case when u.post = any (array(select v.post from post_veils_live v where v.veil = 'author')) then (select k.id from characters k where k.staff_kind = 'anonymous') else u.washer end, s.character, u.at, sum(u.took)::integer
  from my_stretches() s
  join surface_cuts u on u.drawer = s.character
  where (u.at >= s.from_at and u.at < s.until) is true
    and not exists (select 1 from my_stretches() x where x.character = u.washer and (u.at >= x.from_at and u.at < x.until) is true)
  group by u.wash, u.play, u.post, u.washer, s.character, u.at;

-- my_walls_drawn_on, from 0317
create or replace view my_walls_drawn_on as
  select m.act, m.kind, m.play, m.post, m.character, s.character as mine, m.at, m.cells
  from my_stretches() s
  join surface_marks m on m.author = s.character
  where (m.at >= s.from_at and m.at < s.until) is true
    and (m.kind = 'wash' or not exists (select 1 from my_stretches() x where x.character = m.character and (m.at >= x.from_at and m.at < x.until) is true));

-- my_cards_ended, from 0402
create or replace view my_cards_ended as
  with mine as (select s.character as id, s.from_at, s.until from my_stretches() s),
  plays as (
    select e.id as card_end, k.id as play, k.payload ->> 'card' as card, e.created_at as at, 'cast'::text as side,
           k.character as caster, coalesce(pr.reach, 'post') as reach, k.target_act_id, k.payload ->> 'targetName' as named,
           pr.character as reach_character, pr.thread as reach_thread, pr.board as reach_board, k.character as mine_character
    from mine
    join acts k on k.character = mine.id and k.kind = 'card' and (k.created_at >= mine.from_at and k.created_at < mine.until) is true
    join acts e on e.target_act_id = k.id and e.kind = 'card_end'
    left join play_reach pr on pr.play = k.id
    where pr.play is not null or coalesce(k.payload ->> 'reach', 'post') = 'post'
    union all
    select e.id, k.id, k.payload ->> 'card', e.created_at, 'onMine', k.character, 'post', k.target_act_id, null, null, null, null, p.character
    from mine
    cross join lateral (select p.id, p.character from acts p where p.character = mine.id and post_kind(p.kind) offset 0) p
    cross join lateral (select k.* from acts k where k.target_act_id = p.id and k.kind = 'card' and (k.created_at >= mine.from_at and k.created_at < mine.until) is true offset 0) k
    join acts e on e.target_act_id = k.id and e.kind = 'card_end'
    where coalesce(k.payload ->> 'reach', 'post') = 'post' and not exists (select 1 from play_reach x where x.play = k.id)
      and k.character is not null and not exists (select 1 from mine x where x.id = k.character and (k.created_at >= x.from_at and k.created_at < x.until) is true)
    union all
    select e.id, k.id, k.payload ->> 'card', e.created_at, 'onMine', k.character, 'character', k.target_act_id, k.payload ->> 'targetName', pr.character, null, null, pr.character
    from mine
    join play_reach pr on pr.character = mine.id
    join acts k on k.id = pr.play and k.kind = 'card' and (k.created_at >= mine.from_at and k.created_at < mine.until) is true
    join acts e on e.target_act_id = k.id and e.kind = 'card_end'
    where k.character is not null and not exists (select 1 from mine x where x.id = k.character and (k.created_at >= x.from_at and k.created_at < x.until) is true)
    union all
    select e.id, k.id, k.payload ->> 'card', e.created_at, 'onMine', k.character, 'thread', k.target_act_id, k.payload ->> 'targetName', null, pr.thread, null, o.character
    from mine
    join acts o on o.character = mine.id and o.seq = 1
    join play_reach pr on pr.thread = o.thread
    join acts k on k.id = pr.play and k.kind = 'card' and (k.created_at >= mine.from_at and k.created_at < mine.until) is true
    join acts e on e.target_act_id = k.id and e.kind = 'card_end'
    where k.character is not null and not exists (select 1 from mine x where x.id = k.character and (k.created_at >= x.from_at and k.created_at < x.until) is true)
    union all
    -- A lockedOut spring an admin ended (0402): the setter's own Act ('cast', the setter's character) and, for the locked character's player, the spring that locks it ('onMine'); each is read only by the player whose character the line is about, and a spring both own is one row, the setter's.
    select e.id, k.id, k.payload ->> 'card', e.created_at, 'cast', k.character, 'post', k.target_act_id, null, null, null, null, k.character
    from mine
    join acts k on k.character = mine.id and k.kind = 'spring' and k.payload ->> 'did' = 'lockedOut'
    left join acts st on st.id = (k.payload ->> 'set')::uuid
    join acts e on e.target_act_id = k.id and e.kind = 'card_end'
    where (coalesce(st.created_at, k.created_at) >= mine.from_at and coalesce(st.created_at, k.created_at) < mine.until) is true
    union all
    select e.id, k.id, k.payload ->> 'card', e.created_at, 'onMine', k.character, 'post', k.target_act_id, null, null, null, null, mine.id
    from mine
    join acts k on k.kind = 'spring' and k.payload ->> 'did' = 'lockedOut' and k.payload ->> 'locks' = mine.id::text and (k.created_at >= mine.from_at and k.created_at < mine.until) is true
    left join acts st on st.id = (k.payload ->> 'set')::uuid
    join acts e on e.target_act_id = k.id and e.kind = 'card_end'
    where k.character is not null and not exists (select 1 from mine x where x.id = k.character and (coalesce(st.created_at, k.created_at) >= x.from_at and coalesce(st.created_at, k.created_at) < x.until) is true)
  )
  select pl.card_end, pl.play, pl.card, pl.at, pl.side, pl.reach,
         case pl.reach
           when 'character' then coalesce(pl.named, (select cp.name from characters_public cp where cp.id = pl.reach_character))
           when 'thread' then coalesce(pl.named, (select th.title from threads th where th.id = pl.reach_thread))
           when 'board' then coalesce(pl.named, (select bd.name from boards bd where bd.id = pl.reach_board))
         end as target_name,
         case when pl.reach = 'post' then (select cp.name from acts pa join characters_public cp on cp.id = case when exists (select 1 from post_veils_live sv where sv.post = pa.id and sv.veil = 'author') then (select sk.id from characters sk where sk.staff_kind = 'anonymous') else pa.character end where pa.id = pl.target_act_id) end as post_author_name,
         case when pl.side = 'cast' then (select cp.name from characters_public cp where cp.id = pl.caster)
              else (select cp.name from acts_public ap join characters_public cp on cp.id = ap."character" where ap.id = pl.play) end as caster_name,
         pl.mine_character as character
  from plays pl;

-- my_threads_moved, from 0436
create or replace view my_threads_moved as
  select d.act as move, m.created_at as at, d.thread, s.character, d.from_board, case when jsonb_typeof(m.payload #> '{params,board}') = 'string' then (m.payload #>> '{params,board}')::uuid end as to_board,
         t.title, (select b.name from boards_now b where b.id = d.from_board) as from_name,
         (select b.name from boards_now b where b.id = case when jsonb_typeof(m.payload #> '{params,board}') = 'string' then (m.payload #>> '{params,board}')::uuid end) as to_name
  from my_stretches() mc
  join acts s on s.character = mc.character and s.seq = 1
  join thread_departures d on d.thread = s.thread
  join acts m on m.id = d.act and m.kind = 'move'
  join threads t on t.id = d.thread
  where (m.created_at >= mc.from_at and m.created_at < mc.until) is true;

-- my_group_moves, from 0357
create or replace view my_group_moves with (security_invoker = true) as
  select m.id as move, s.character, m.created_at as at, m.thread, m.seq, m.payload #>> '{params,group}' as "group",
         case when jsonb_typeof(m.payload #> '{params,board}') = 'string' then (m.payload #>> '{params,board}')::uuid end as board,
         (select b.name from boards_now b where b.id = case when jsonb_typeof(m.payload #> '{params,board}') = 'string' then (m.payload #>> '{params,board}')::uuid end) as board_name,
         move_expires_at(m.id) as expires_at, case when jsonb_typeof(m.payload -> 'expires_at') = 'string' then (m.payload ->> 'expires_at')::timestamptz end as landed_until,
         case when jsonb_typeof(m.payload #> '{params,checkAt}') = 'string' then (m.payload #>> '{params,checkAt}')::timestamptz end as check_at,
         m.payload #>> '{demand,kind}' as demand,
         coalesce(nullif(m.payload ->> 'office', ''), 'boss') as office,
         e.payload ->> 'why' as ended_why, e.payload ->> 'by' as ended_by, e.created_at as ended_at,
         r.payload ->> 'verdict' as ruling, r.created_at as ruled_at,
         case when jsonb_typeof(r.payload -> 'until') = 'string' then (r.payload ->> 'until')::timestamptz end as ruled_until,
         nullif(r.payload ->> 'office', '') as ruled_office
  from my_stretches() s
  join acts_public m on m.kind = 'move' and m.payload ->> 'kind' = 'conferGroup' and m.payload #>> '{params,character}' = s.character::text
  left join acts_public e on e.kind = 'move_end' and e.target_act_id = m.id
  left join lateral (
    select ru.payload, ru.created_at from acts_public ap join acts_public ru on ru.kind = 'appeal_ruling' and ru.target_act_id = ap.id
    where ap.kind = 'appeal' and ap.target_act_id = m.id order by ru.created_at desc, ru.id desc limit 1
  ) r on true
  where (m.created_at >= s.from_at and m.created_at < s.until) is true;

-- my_appeals, from 0508
create or replace view my_appeals as
 SELECT a.id AS appeal,
    s."character",
    a.created_at AS at,
    a.target_act_id AS punishment,
    p.kind AS punishment_kind,
    ( SELECT x.seq
           FROM acts x
          WHERE x.id =
                CASE
                    WHEN p.kind = 'infraction'::text THEN (p.payload ->> 'about_act'::text)::uuid
                    WHEN p.kind = 'ban'::text AND NOT ban_from_bar(p.payload) THEN ( SELECT k.target_act_id
                       FROM acts k
                      WHERE k.id = ((p.payload ->> 'play_act'::text)::uuid))
                    ELSE ( SELECT (i.payload ->> 'about_act'::text)::uuid AS uuid
                       FROM acts i
                      WHERE i.id = ((p.payload ->> 'infraction_act'::text)::uuid))
                END) AS post_seq,
    a.thread,
    r.payload ->> 'verdict'::text AS verdict,
    r.created_at AS ruled_at,
    (r.payload ->> 'points_delta'::text)::integer AS points_delta,
    ( SELECT m.name
           FROM characters m
          WHERE m.id = r."character") AS hearer_name,
    ( SELECT f.why
           FROM appeal_refunds f
          WHERE f.appeal_act = a.id) AS refund,
    r.id AS ruling_act
   FROM my_stretches() s
     JOIN acts a ON a.kind = 'appeal'::text AND a."character" = s."character"
     JOIN acts p ON p.id = a.target_act_id
     LEFT JOIN acts r ON r.kind = 'appeal_ruling'::text AND r.target_act_id = a.id
  WHERE (a.created_at >= s.from_at AND a.created_at < s.until) IS TRUE;

-- my_reports, from 0505
create or replace view my_reports as
  select r.id as report, s.character, r.created_at as at, r.target_act_id as post, (select p.seq from acts p where p.id = r.target_act_id) as post_seq, r.thread,
         v.payload ->> 'verdict' as verdict, v.created_at as verdict_at, (select m.name from characters m where m.id = v.character) as mod_name,
         (select f.why from report_refunds f where f.report_act = r.id) as refund,
         v.id as verdict_act,
         v.payload ? 'visit_act' as visit_opened
  from my_stretches() s
  join acts r on r.kind = 'report' and r.character = s.character
  left join acts v on v.kind = 'report_verdict' and v.target_act_id = r.id
  where (r.created_at >= s.from_at and r.created_at < s.until) is true;

-- my_reports_left, from 0111
create or replace view my_reports_left as
  with mine as materialized (select s.character, s.from_at, s.until from my_stretches() s)
  select c.id as character,
         greatest(0, coalesce((select (s.value ->> 'reportsPerDay')::integer from settings s where s.key = 'modBots'), 3) - (
           select count(*) from acts r
           where r.kind = 'report' and r.character = c.id and r.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
             and exists (select 1 from mine s where s.character = r.character and (r.created_at >= s.from_at and r.created_at < s.until) is true)
             and not exists (select 1 from report_refunds f where f.report_act = r.id and f.why = 'failed')))::integer as "left"
  from characters c
  where c.owner = auth.uid();

-- my_infractions, from 0507
create or replace view my_infractions as
 SELECT i.id AS infraction,
    s."character",
    i.created_at AS at,
    (i.payload ->> 'band'::text) AS band,
    ((i.payload ->> 'points'::text))::integer AS points,
    ((i.payload ->> 'rule_number'::text))::integer AS rule_number,
    punishment_words(i.id) AS rule,
    ( SELECT m.name
           FROM characters m
          WHERE (m.staff = (i.payload ->> 'staff'::text))) AS mod_name,
    ((i.payload ->> 'about_act'::text))::uuid AS post,
    ( SELECT p.seq
           FROM acts p
          WHERE (p.id = ((i.payload ->> 'about_act'::text))::uuid)) AS post_seq,
    i.thread,
    ((i.payload ->> 'expires_at'::text))::timestamp with time zone AS expires_at,
    infraction_relief(i.id) AS relief,
    ( SELECT min(b.created_at) AS min
           FROM acts b
          WHERE ((b.kind = 'ban'::text) AND ban_from_bar(b.payload) AND ((b.payload ->> 'character'::text) = (s."character")::text) AND (b.created_at > i.created_at))) AS emptied_at,
    card_relief(i.id) AS card_relief,
    ((i.payload ->> 'fall_play'::text))::uuid AS fall_play
   FROM (my_stretches() s
     JOIN acts i ON (((i.kind = 'infraction'::text) AND ((i.payload ->> 'character'::text) = (s."character")::text))))
  WHERE ((i.created_at >= s.from_at) AND (i.created_at < s.until)) IS TRUE;

-- my_bans, from 0507
create or replace view my_bans as
 SELECT b.id AS ban,
    s."character",
    b.created_at AS at,
    ((b.payload ->> 'days'::text))::integer AS days,
    ban_ends(b.id) AS until,
    ((b.payload ->> 'infraction_act'::text))::uuid AS infraction,
    punishment_words(((b.payload ->> 'infraction_act'::text))::uuid) AS rule,
    b.thread,
    ( SELECT (r.payload ->> 'verdict'::text)
           FROM (acts a
             JOIN acts r ON (((r.kind = 'appeal_ruling'::text) AND (r.target_act_id = a.id))))
          WHERE ((a.kind = 'appeal'::text) AND (a.target_act_id = b.id))
          ORDER BY r.created_at DESC, r.id DESC
         LIMIT 1) AS ruling,
    ((b.payload ->> 'until'::text))::timestamp with time zone AS own_until,
    l.lifted_at,
    l.lifted_card,
    ((b.payload ->> 'play_act'::text))::uuid AS play,
    (b.payload #>> '{duel,card}'::text[]) AS card,
    o.id AS against,
    o.name AS against_name,
    ((b.payload #>> CASE WHEN d.cast_it THEN '{duel,caster_amount}'::text[] ELSE '{duel,target_amount}'::text[] END))::integer AS own_amount,
    ((b.payload #>> CASE WHEN d.cast_it THEN '{duel,target_amount}'::text[] ELSE '{duel,caster_amount}'::text[] END))::integer AS against_amount
   FROM ((my_stretches() s
     JOIN acts b ON (((b.kind = 'ban'::text) AND ((b.payload ->> 'character'::text) = (s."character")::text))))
     LEFT JOIN LATERAL ( SELECT k.created_at AS lifted_at,
            (k.payload ->> 'card'::text) AS lifted_card
           FROM (ban_lifts x
             JOIN acts k ON ((k.id = x.play)))
          WHERE ((x.ban = b.id) AND (NOT card_ended(k.id)))
          ORDER BY k.created_at, k.id
         LIMIT 1) l ON (true))
     CROSS JOIN LATERAL ( SELECT ((b.payload #>> '{duel,caster}'::text[]) = (s."character")::text) AS cast_it) d
     LEFT JOIN characters o ON ((o.id = (
        CASE
            WHEN d.cast_it THEN (b.payload #>> '{duel,target}'::text[])
            ELSE (b.payload #>> '{duel,caster}'::text[])
        END)::uuid))
     CROSS JOIN LATERAL ( SELECT
                CASE
                    WHEN (b.payload ? 'duel'::text) THEN COALESCE(( SELECT st.applied_at
                       FROM (duel_results dr
                         JOIN settlements st ON ((st.id = dr.settlement)))
                      WHERE (dr.play = ((b.payload ->> 'play_act'::text))::uuid)), b.created_at)
                    ELSE b.created_at
                END AS held_at) m
  WHERE ((m.held_at >= s.from_at) AND (m.held_at < s.until)) IS TRUE;

-- my_falls_taken, from 0361
create or replace view my_falls_taken as
  select i.id as infraction, s.character, i.created_at as at, p.id as post, p.seq as post_seq, i.thread, punishment_words(i.id) as rule,
         (i.payload ->> 'points')::integer as points, (select m.name from characters m where m.staff = i.payload ->> 'staff') as mod_name,
         (select k.name from characters k where k.id = (i.payload ->> 'character')::uuid) as taker_name
  from my_stretches() s
  join acts i on i.kind = 'infraction' and i.payload ? 'fall_for' and i.payload ->> 'fall_for' = s.character::text
  join acts p on p.id = (i.payload ->> 'about_act')::uuid
  where (i.created_at >= s.from_at and i.created_at < s.until) is true;

-- my_duels, from 0513
create or replace view my_duels as
  select r.settlement, st.starts_at, st.ends_at, r.play, k.payload ->> 'card' as card, h."character", o.id as against, o.name as against_name,
    case when d.cast_it then r.caster_amount else r.target_amount end as amount,
    case when d.cast_it then r.target_amount else r.caster_amount end as against_amount,
    case when d.cast_it then r.caster_ban else r.target_ban end as ban,
    ban_ends(case when d.cast_it then r.caster_ban else r.target_ban end) as ban_until,
    ban_ends(case when d.cast_it then r.target_ban else r.caster_ban end) as against_ban_until
  from my_stretches() h
  join duel_sides s on s.character = h.character
  join duel_results r on r.play = s.play
  join settlements st on st.id = r.settlement
  join acts k on k.id = r.play
  cross join lateral (select r.caster = h.character as cast_it) d
  join characters o on o.id = case when d.cast_it then r.target else r.caster end
  where (st.applied_at >= h.from_at and st.applied_at < h.until) is true;

-- my_scored_as, from 0151
create or replace view my_scored_as as
  select s.settlement, s.character, s.class_key as named_class, s.play, k.payload ->> 'card' as card, st.starts_at, st.ends_at
  from scored_as s
  join my_stretches() h on h.character = s.character
  join settlements st on st.id = s.settlement
  join acts k on k.id = s.play
  where (k.created_at >= h.from_at and k.created_at < h.until) is true;

-- my_followed_threads, from 0076
create or replace view my_followed_threads as
  with mine as materialized (select s.character, s.from_at, s.until from my_stretches() s),
  followed as (
    select o.thread from mine s join acts o on o.character = s.character and o.seq = 1 where (o.created_at >= s.from_at and o.created_at < s.until) is true
    union
    select f.thread from thread_follows f where f.account = auth.uid() and f.follow
  ),
  ranked as (
    select th.id as thread, th.board, th.title, r.furthest_seq, q.newest_at
    from followed fo
    join threads th on th.id = fo.thread
    left join reading r on r.account = auth.uid() and r.thread = th.id
    cross join lateral (
      select a.created_at as newest_at
      from acts a
      where a.thread = th.id and a.kind = 'post' and a.seq > coalesce(r.furthest_seq, 0) and a.character is not null and not exists (select 1 from mine s where s.character = a.character and (a.created_at >= s.from_at and a.created_at < s.until) is true)
      order by a.seq desc limit 1
    ) q
    where th.next_seq - 1 > coalesce(r.furthest_seq, 0)
      and not exists (select 1 from thread_follows u where u.account = auth.uid() and u.thread = th.id and not u.follow)
    order by q.newest_at desc
    limit 50
  )
  select rk.thread, rk.board, rk.title, n.new_posts, rk.newest_at
  from ranked rk
  cross join lateral (
    select count(*)::integer as new_posts
    from (select 1
          from acts a
          where a.thread = rk.thread and a.kind = 'post' and a.seq > coalesce(rk.furthest_seq, 0) and a.character is not null and not exists (select 1 from mine s where s.character = a.character and (a.created_at >= s.from_at and a.created_at < s.until) is true)
          order by a.seq desc limit 100) p
  ) n
  order by rk.newest_at desc;

-- following_thread, from 0059
create or replace function following_thread(in_thread uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
declare
  caller uuid := signed_in_account();
  chosen boolean;
begin
  select follow into chosen from thread_follows where account = caller and thread = in_thread;
  if chosen is not null then return chosen; end if;
  return exists (select 1 from acts o join stretches_of(caller) s on s.character = o.character
                 where o.thread = in_thread and o.seq = 1 and (o.created_at >= s.from_at and o.created_at < s.until) is true);
end $$;

-- my_alerts_unread, from 0423
create or replace function public.my_alerts_unread()
 returns integer
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
 set plan_cache_mode = force_generic_plan
 set jit = off
as $function$
#variable_conflict use_column
begin
  return (
  with me as materialized (select signed_in_account() as id),
  mine as materialized (select s.character, s.from_at, s.until from stretches_of(signed_in_account()) s),
  seen as (
    select coalesce((select p.alerts_seen_at from account_preferences p where p.account = (select id from me)),
                    (select a.created_at from accounts a where a.id = (select id from me))) as at
  ),
  first as (select min(s0.id) as id from settlements s0 where s0.applied_at > (select at from seen)),
  parts as (
    select (select count(*) from (select 1 from alerts a where a.account = (select id from me) and a.at > (select at from seen) limit 10) w) as n
    union all
    -- Followed threads, by their own probe that stops at ten and not by the view that reads every one (0059): the threads the caller
    -- started (acts_thread_openers) and chose, less the ones unfollowed, kept where a post by a character they do not own sits past
    -- their place and after the mark. A thread whose last Act is no newer than the mark (threads.last_at, 0030) is skipped from its
    -- own row; the post is looked for from the newest back, so a thread with one is answered by the first row.
    select (select count(*) from (
      select 1 from (
        select o.thread from mine s join acts o on o.character = s.character and o.seq = 1 where (o.created_at >= s.from_at and o.created_at < s.until) is true
        union
        select f.thread from thread_follows f where f.account = (select id from me) and f.follow
      ) fo
      join threads th on th.id = fo.thread
      left join reading r on r.account = (select id from me) and r.thread = th.id
      where th.last_at > (select at from seen)
        and not exists (select 1 from thread_follows u where u.account = (select id from me) and u.thread = th.id and not u.follow)
        and exists (select 1 from acts a
                    where a.thread = th.id and a.kind = 'post' and a.seq > coalesce(r.furthest_seq, 0) and a.created_at > (select at from seen)
                      and a.character is not null and not exists (select 1 from mine s where s.character = a.character and (a.created_at >= s.from_at and a.created_at < s.until) is true)
                    order by a.seq desc limit 1)
      limit 10) f)
    union all
    -- Settlements, as my_alerts lists them (settled_ids), read only where one is newer than the mark.
    select case when (select id from first) is not null
                then (select count(*) from settled_ids((select id from me), (select id from first), 9223372036854775807, (select at from seen), 'infinity', 10)) else 0 end
    union all
    select alerts_news_unread((select at from seen))
  )
  select least(10, sum(n))::integer from parts
  );
end
$function$;

-- my_apologies, from 0368
create or replace function public.my_apologies(in_character uuid)
 returns table(move_act uuid, state text, created_at timestamp with time zone, next_at timestamp with time zone)
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
 set plan_cache_mode = force_generic_plan
 set jit = off
as $function$
#variable_conflict use_column
begin
  return query
  select x.move_act, x.state, x.created_at,
         case when x.state = 'returned' then null else x.created_at + make_interval(hours => apology_setting('apologyEveryHours')) end
  from apologies x
  where x.character = in_character
    and exists (select 1 from stretches_of(auth.uid()) s where s.character = x.character and (x.created_at >= s.from_at and x.created_at < s.until) is true)
  order by x.created_at desc, x.id desc;
end
$function$;

-- my_hidden_version, from 0393
create or replace function my_hidden_version(act uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
declare
  p acts;
  cur acts;
  d conduct_decisions;
  hidden boolean;
  answer jsonb := null;
  mine boolean;
begin
  select * into p from acts a where a.id = my_hidden_version.act;
  if found and p.kind = 'edit' then
    select * into p from acts a where a.id = p.target_act_id;
  end if;
  if not found or p.kind <> 'post' then return null; end if;
  -- "A response never proves a private fact": whose post this is must not change how long the answer takes. So the post's latest version, whether it is hidden and the
  -- decision on it are looked up for every caller alike, whoever they are, and the ownership check is the last thing, deciding only whether the answer is given.
  select * into cur from acts e where e.kind = 'edit' and e.target_act_id = p.id order by e.created_at desc, e.id desc limit 1;
  if not found then cur := p; end if;
  hidden := version_hidden(cur.id, p.id);
  select * into d from conduct_decisions x
  where x.post = p.id and x.version_act = cur.id and x.outcome in ('hide', 'hideUntilEdited', 'unhide', 'approve')
  order by x.id desc limit 1;
  if hidden then
    if found then
      if d.outcome = 'hideUntilEdited' then answer := jsonb_build_object('status', 'hiddenUntilEdited', 'version', cur.id, 'words', cur.payload ->> 'body', 'forged', coalesce(cur.payload -> 'forged', '[]'::jsonb)); end if;
    else
      answer := jsonb_build_object('status', 'waiting', 'version', cur.id, 'words', cur.payload ->> 'body', 'forged', coalesce(cur.payload -> 'forged', '[]'::jsonb));
    end if;
  end if;
  select auth.uid() is not null and exists (select 1 from stretches_of(auth.uid()) s where s.character = p.character and (cur.created_at >= s.from_at and cur.created_at < s.until) is true) into mine;
  return case when mine then answer end;
end $$;

-- my_conduct_log, from 0368
create or replace function public.my_conduct_log(most integer DEFAULT 100)
 returns table(decision bigint, outcome text, version_act uuid, post uuid, thread uuid, at timestamp with time zone)
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
 set plan_cache_mode = force_generic_plan
 set jit = off
as $function$
#variable_conflict use_column
begin
  return query
  with mine as materialized (select s.character, s.from_at, s.until from stretches_of(auth.uid()) s)
  select d.id, d.outcome, d.version_act, d.post, a.thread, d.at
  from conduct_decisions d
  join acts a on a.id = d.version_act
  join mine s on s.character = a.character and (a.created_at >= s.from_at and a.created_at < s.until) is true
  where d.outcome in ('hide', 'hideUntilEdited', 'unhide', 'approve')
  order by d.id desc
  limit greatest(least(most, 500), 0);
end
$function$;

-- cosmetic_log_rows, from 0466
create or replace function public.cosmetic_log_rows(in_before timestamp with time zone DEFAULT NULL::timestamp with time zone, most integer DEFAULT 200)
 RETURNS TABLE(kind text, id text, at timestamp with time zone, "character" uuid, outcome text, item text, text text, copies integer, trophy text, name text, by text, by_name text, season integer, place integer, line text, to_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  with mine as materialized (select s.character, s.from_at, s.until from stretches_of(auth.uid()) s)
  select u.* from (
    (select 'found'::text as kind, e.id::text as id, e.at, e.character, e.outcome, e.item, e.line_text as text, null::integer as copies,
           null::text as trophy, null::text as name, null::text as by, null::text as by_name, null::integer as season, null::integer as place, null::text as line, null::text as to_name
    from random_events e where e.account = auth.uid() and (e.at <= coalesce(in_before, 'infinity'))
     order by e.at desc, e.id::text limit least(greatest(most, 0), 1000))
    union all
    (select 'granted', min(g.id)::text, g.at, g.through, null, g.gear, null, count(*)::integer,
           null, null, null, null, null, null, null, null
    from gear_ledger g where g.kind = 'granted' and g.account = auth.uid() and (g.at <= coalesce(in_before, 'infinity')) group by g.at, g.gear, g.through
     order by g.at desc, min(g.id)::text limit least(greatest(most, 0), 1000))
    union all
    (-- A gear a present gave the caller (0463): the `given` row names the open Act, which is this row's id. The line folds into "You opened a present" where the box's row is loaded, and stands alone where it is not.
    select 'given', g.act::text, g.at, null, null, g.gear, null, 1,
           null, null, null, null, null, null, null, null
    from gear_ledger g where g.kind = 'given' and g.account = auth.uid() and g.act is not null and (g.at <= coalesce(in_before, 'infinity'))
     order by g.at desc, g.act::text limit least(greatest(most, 0), 1000))
    union all
    (-- A gear an admin's end of the caller's own unopened box gave back (0463): the `unwrapped` row names the end Act, which is this row's id.
    select 'unwrapped', g.act::text, g.at, null, null, g.gear, null, 1,
           null, null, null, null, null, null, null, null
    from gear_ledger g where g.kind = 'unwrapped' and g.account = auth.uid() and g.act is not null and (g.at <= coalesce(in_before, 'infinity'))
     order by g.at desc, g.act::text limit least(greatest(most, 0), 1000))
    union all
    (select 'awarded', a.id::text, a.at, a.character, null, null, null, null,
           a.trophy, k.name, a.by, (select c.name from acts x join characters c on c.id = x.character where x.id = a.act and a.by = 'boss'),
           (select s.number::integer from seasons s where s.id = a.season), k.season_place::integer, a.line, null
    from trophy_awards a join trophy_kinds k on k.key = a.trophy join mine o on o.character = a.character and (a.at >= o.from_at and a.at < o.until) is true
    where (a.at <= coalesce(in_before, 'infinity'))
     order by a.at desc, a.id::text limit least(greatest(most, 0), 1000))
    union all
    (select 'reversed', a.id::text, r.at, a.character, null, null, null, null,
           a.trophy, k.name, null, null, null, null, null, null
    from trophy_reversals r join trophy_awards a on a.id = r.award join trophy_kinds k on k.key = a.trophy join mine o on o.character = a.character and (r.at >= o.from_at and r.at < o.until) is true
    where (r.at <= coalesce(in_before, 'infinity'))
     order by r.at desc, a.id::text limit least(greatest(most, 0), 1000))
    union all
    (select 'lost', n.id::text, n.at, p.character, null, null, null, null,
           n.trophy, k.name, n.by, (select c.name from acts x join characters c on c.id = x.character where x.id = n.act and n.by = 'boss'),
           null, null, null, nc.name
    from trophy_awards n
    join trophy_kinds k on k.key = n.trophy and k.belt
    join characters nc on nc.id = n.character
    cross join lateral (select x.character from trophy_awards x
                        where x.trophy = n.trophy and (x.at, x.id) < (n.at, n.id) and not exists (select 1 from trophy_reversals r where r.award = x.id and r.at <= n.at)
                        order by x.at desc, x.id desc limit 1) p
    join mine o on o.character = p.character and (n.at >= o.from_at and n.at < o.until) is true
    where (n.at <= coalesce(in_before, 'infinity')) and p.character <> n.character
      and n.trophy in (select a.trophy from trophy_awards a join mine c on c.character = a.character)
     order by n.at desc, n.id::text limit least(greatest(most, 0), 1000))
    union all
    (-- The belt that came back: an admin took the holder's award back, and the character that held it before holds it again. Said as of the reversal, so a later one changes nothing of it.
    select 'beltBack', x.id::text, rv.at, h.character, null, null, null, null,
           x.trophy, k.name, null, null, null, null, null, xc.name
    from trophy_reversals rv
    join trophy_awards x on x.id = rv.award
    join trophy_kinds k on k.key = x.trophy and k.belt
    join characters xc on xc.id = x.character
    cross join lateral (select y.character from trophy_awards y
                        where y.trophy = x.trophy and y.id <> x.id and (y.at, y.id) < (x.at, x.id) and not exists (select 1 from trophy_reversals r where r.award = y.id and r.at <= rv.at)
                        order by y.at desc, y.id desc limit 1) h
    join mine o on o.character = h.character and (rv.at >= o.from_at and rv.at < o.until) is true
    where (rv.at <= coalesce(in_before, 'infinity')) and h.character <> x.character
      and x.trophy in (select a.trophy from trophy_awards a join mine c on c.character = a.character)
      and not exists (select 1 from trophy_awards z
                      where z.trophy = x.trophy and z.id <> x.id and (z.at, z.id) > (x.at, x.id) and z.at <= rv.at and not exists (select 1 from trophy_reversals r where r.award = z.id and r.at <= rv.at))
     order by rv.at desc, x.id::text limit least(greatest(most, 0), 1000))
    ) u order by u.at desc, u.kind, u.id limit least(greatest(most, 0), 1000);
end
$function$;

-- log_page, from 0513
create or replace function public.log_page(in_before timestamp with time zone)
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
            FROM my_posts_played_on p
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
    'boards', v_boards, 'standings', v_standings, 'gives', v_gives, 'turns', v_turns, 'season', v_season);
end
$function$;
