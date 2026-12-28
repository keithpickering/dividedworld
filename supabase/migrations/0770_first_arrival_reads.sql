-- Cheaper reads for a first arrival (docs/plans/2026-12-28-first-arrival-plan.md, Task 1; design, section 3). boot, index_page and the online box cost less to plan. What they answer does not change.
--
-- boot and index_page named a board's newest thread through thread_list, which is thread_open and all its joins, to read five columns. thread_last answers those five columns from `threads` and the Act at the thread's last
-- place alone, with thread_open's own stand-in for a veiled author and its test that leaves out the Updates thread, and thread_list's test of unlisted_threads. A change to any of those in the two older views is made
-- here too. Like them it reads as its owner, since a player reads neither post_veils_live nor unlisted_threads, and it discloses only what thread_list shows a signed-in player.
--
-- presence_listed's staff arm asked acts_public which posts a persona wrote. It now asks `acts`, leaving out a post whose author a live veil covers (author_veil_covers, which acts_public itself asks), so the post
-- acts_public gives to the stand-in is left out as before.
--
-- Latest definitions copied whole: boot, index_page and presence_listed as pg_get_functiondef and pg_get_viewdef give them after every earlier migration. Only `thread_list t` becomes `thread_last t`, and only the
-- staff arm's source and its one added condition change. `create or replace` keeps each one's owner, grants and settings. Adds no state.

create view public.thread_last as
  select t.board,
         t.id,
         t.title,
         t.last_at,
         case
           when exists (select 1 from post_veils_live sv where sv.post = l.id and sv.veil = 'author')
             then (select sk.id from characters sk where sk.staff_kind = 'anonymous')
           else l."character"
         end as last_character
    from threads t
    left join acts l on l.thread = t.id and l.seq = t.next_seq - 1
   where t.id is distinct from (select (u.value #>> '{}')::uuid from settings u where u.key = 'updatesThread')
     and not exists (select 1 from unlisted_threads x where x.thread = t.id);

revoke all on public.thread_last from public, anon, authenticated;
grant select on public.thread_last to authenticated;

CREATE OR REPLACE FUNCTION public.boot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  SELECT jsonb_build_object('settings', ( SELECT s.settings
            FROM screen_settings s
          LIMIT 1), 'account', ( SELECT to_jsonb(whoami()) AS to_jsonb), 'preferences', ( SELECT to_jsonb(p.*) AS to_jsonb
            FROM ( SELECT a.theme,
                     a.postbit,
                     a.motion,
                     a.smoke,
                     a.contrast,
                     a.text_size,
                     a.tilt,
                     a.effects,
                     a.game_sound,
                     a.game_volume,
                     a.interface_sound,
                     a.interface_volume,
                     a.mode,
                     a.cues_closed,
                     a.cues_followed,
                     a.alerts_seen_at,
                     a.settlement_seen,
                     a.toasts,
                     a.welcomed_at,
                     a.tips,
                     a.tips_seen,
                     a.titlebar_from,
                     a.titlebar_to,
                     a.captions
                    FROM account_preferences a
                  LIMIT 1) p), 'characters', COALESCE(( SELECT jsonb_agg(to_jsonb(c.*) ORDER BY c.name) AS jsonb_agg
            FROM my_characters c), '[]'::jsonb), 'faces', COALESCE(( SELECT jsonb_agg(f.face ORDER BY f.name) AS jsonb_agg
            FROM ( SELECT cp.name,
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
                    FROM characters_public cp
                   WHERE (cp.id IN ( SELECT m.id
                            FROM my_characters m))) f), '[]'::jsonb), 'wallet', ( SELECT to_jsonb(w.*) AS to_jsonb
            FROM ( SELECT mw.balance,
                     mw.cap
                    FROM my_wallet mw
                  LIMIT 1) w), 'cards', COALESCE(( SELECT jsonb_agg(to_jsonb(k.*) ORDER BY k.card) AS jsonb_agg
            FROM ( SELECT mc.card,
                     mc.held
                    FROM my_cards mc) k), '[]'::jsonb), 'boards', COALESCE(( SELECT jsonb_agg(jsonb_build_object('id', b.id, 'slug', b.slug, 'name', b.name, 'description', b.description, 'is_system', b.is_system, 'move_act', b.move_act, 'thread_count', COALESCE(bc.threads, 0), 'last_at', l.last_at, 'last_character', l.last_character, 'last_thread', l.id, 'last_title', l.title) ORDER BY b.created_at, b.id) AS jsonb_agg
            FROM ((boards_now b
              LEFT JOIN board_counts bc ON ((bc.board = b.id)))
              LEFT JOIN LATERAL ( SELECT t.id,
                     t.title,
                     t.last_at,
                     t.last_character
                    FROM thread_last t
                   WHERE (t.board = b.id)
                   ORDER BY t.last_at DESC
                  LIMIT 1) l ON (true))), '[]'::jsonb), 'admin', COALESCE(is_admin(), false), 'unread',
         CASE
             WHEN (whoami() IS NULL) THEN 0
             ELSE my_alerts_unread()
         END, 'nextSettlementAt', next_settlement_at(), 'auraMultiplier', multiplier_in_force(coalesce(( SELECT max(s.ends_at) FROM settlements s), now())), 'auraMultiplierUntil', next_settlement_at(( SELECT max(s.ends_at) FROM settlements s)), 'lastSettledAt', ( SELECT s.ends_at
            FROM settlements s
           ORDER BY s.ends_at DESC
          LIMIT 1), 'newestSettlement', ( SELECT s.ends_at
            FROM settlements s
           WHERE (s.id = ( SELECT max(l.settlement) AS max
                    FROM ( SELECT m.settlement FROM my_ledger m
                          UNION ALL
                          SELECT c.settlement FROM my_crowd_paid c) l)))) AS jsonb_build_object
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.index_page()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  WITH bs AS MATERIALIZED (
          SELECT b.id,
             b.slug,
             b.name,
             b.description,
             b.is_system,
             b.move_act,
             b.created_at,
             COALESCE(c.threads, 0) AS thread_count,
             l.id AS last_thread,
             l.title AS last_title,
             l.last_at,
             l.last_character
            FROM ((boards_now b
              LEFT JOIN board_counts c ON ((c.board = b.id)))
              LEFT JOIN LATERAL ( SELECT t.id,
                     t.title,
                     t.last_at,
                     t.last_character
                    FROM thread_last t
                   WHERE (t.board = b.id)
                   ORDER BY t.last_at DESC
                  LIMIT 1) l ON (true))
           WHERE (NOT b.closed)
         )
  SELECT jsonb_build_object('boards', ( SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'slug', b.slug, 'name', b.name, 'description', b.description, 'is_system', b.is_system, 'move_act', b.move_act, 'thread_count', b.thread_count, 'last_at', b.last_at, 'last_character', b.last_character, 'last_thread', b.last_thread, 'last_title', b.last_title) ORDER BY b.created_at, b.id), '[]'::jsonb) AS "coalesce"
            FROM bs b), 'characters', ( SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'joined', c.joined, 'staff', c.staff, 'office', c.office, 'profile',
                 CASE
                     WHEN (f."character" IS NULL) THEN NULL::jsonb
                     ELSE (jsonb_build_object('title', f.title, 'signature', f.signature, 'avatar_square', f.avatar_square, 'avatar_portrait', f.avatar_portrait, 'square_frame', f.square_frame, 'portrait_frame', f.portrait_frame, 'pip_style', f.pip_style, 'pronouns', f.pronouns) || profile_cosmetics(f."character"))
                 END)), '[]'::jsonb) AS "coalesce"
            FROM (characters_public c
              LEFT JOIN character_profiles f ON ((f."character" = c.id)))
           WHERE (c.id IN ( SELECT b.last_character
                    FROM bs b
                   WHERE (b.last_character IS NOT NULL)))), 'presence', presence_box('index'::text, NULL::uuid), 'unread', my_alerts_unread()) AS jsonb_build_object
  );
end
$function$;

create or replace view public.presence_listed as
 SELECT c.id,
    c.name,
    p.place_kind,
    p.place,
    p.board,
    p.place_since,
    p.online_since,
    p.seen_at,
    false AS staff
   FROM presence p
     JOIN characters c ON c.id = p."character"
  WHERE c.debuted_at IS NOT NULL AND c.retired_at IS NULL AND NOT (EXISTS ( SELECT 1
           FROM pound_stays_open o
          WHERE o."character" = c.id)) AND NOT (EXISTS ( SELECT 1
           FROM presence_hidden h
          WHERE h."character" = p."character"))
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
   FROM characters c
     CROSS JOIN LATERAL ( SELECT x.thread,
            max(x.created_at) AS last_at
           FROM acts x
          WHERE x."character" = c.id AND x.kind = 'post'::text AND x.created_at >= (now() - COALESCE(span_interval(( SELECT s.value
                   FROM settings s
                  WHERE s.key = 'presenceWindow'::text)), '00:00:00'::interval)) AND NOT author_veil_covers(x.id)
          GROUP BY x.thread) a
     JOIN threads t ON t.id = a.thread
  WHERE c.staff IS NOT NULL AND (c.staff_kind <> ALL (ARRAY['developer'::text, 'anonymous'::text, 'agency'::text])) AND c.debuted_at IS NOT NULL AND c.retired_at IS NULL;
