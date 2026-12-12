-- The account's two cue lists (docs/plans/2026-12-11-effect-cues-plan.md, Task 1; design docs/plans/2026-12-11-effect-cues-design.md, section 8).
--
-- account_preferences.cards_met meant "met" under the first-time callout's rule, which no longer exists, so it is dropped and two lists take its place: cues_closed (the cards whose cue the account closed with the
-- cross) and cues_followed (the cards whose cue the account followed). close_cue and follow_cue are meet_card's (0151) body on their own column: a key in lowercase words joined by hyphens (it may open with a digit),
-- kept once, at most 64 of each, refused with its own words. meet_card is dropped. restore_tips (0068's, whole) empties both lists where it emptied cards_met, preferences_answer (0482's, whole) names both and not
-- the old one, and boot (0482's, whole) returns both with the caller's own preferences, which no other account can read (the table's row policy is unchanged). No player is waiting on what the old list held.

alter table account_preferences
  add column cues_closed text[] not null default '{}',
  add column cues_followed text[] not null default '{}';

-- preferences_answer and boot read the column, so they are re-created before it is dropped.
create or replace function preferences_answer(kept account_preferences) returns jsonb
language sql stable set search_path = pg_temp as $$
  select jsonb_build_object('theme', kept.theme, 'postbit', kept.postbit, 'motion', kept.motion,
    'smoke', kept.smoke, 'contrast', kept.contrast, 'text_size', kept.text_size, 'tilt', kept.tilt, 'effects', kept.effects, 'game_sound', kept.game_sound, 'game_volume', kept.game_volume, 'interface_sound', kept.interface_sound, 'interface_volume', kept.interface_volume, 'mode', kept.mode, 'cues_closed', to_jsonb(kept.cues_closed), 'cues_followed', to_jsonb(kept.cues_followed),
    'alerts_seen_at', kept.alerts_seen_at, 'settlement_seen', kept.settlement_seen, 'toasts', to_jsonb(kept.toasts),
    'welcomed_at', kept.welcomed_at, 'tips', kept.tips, 'tips_seen', to_jsonb(kept.tips_seen),
    'titlebar_from', kept.titlebar_from, 'titlebar_to', kept.titlebar_to)
$$;
revoke execute on function preferences_answer(account_preferences) from public, anon, authenticated;

create or replace function restore_tips() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := signed_in_account();
  kept account_preferences%rowtype;
begin
  insert into account_preferences as p (account) values (caller)
  on conflict (account) do update set tips = 'on', tips_seen = '{}', cues_closed = '{}', cues_followed = '{}'
  returning * into kept;
  return preferences_answer(kept);
end $$;

create or replace function public.boot()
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
                     a.titlebar_to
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
                    FROM thread_list t
                   WHERE (t.board = b.id)
                   ORDER BY t.last_at DESC
                  LIMIT 1) l ON (true))), '[]'::jsonb), 'admin', COALESCE(is_admin(), false), 'unread',
         CASE
             WHEN (whoami() IS NULL) THEN 0
             ELSE my_alerts_unread()
         END, 'nextSettlementAt', next_settlement_at(), 'lastSettledAt', ( SELECT s.ends_at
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

create function close_cue(card text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := signed_in_account();
  kept account_preferences%rowtype;
begin
  if card is null or card !~ '^[a-z0-9][a-z0-9-]{0,39}$' then raise exception 'a card is named in lowercase words joined by hyphens' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  insert into account_preferences (account) values (caller) on conflict (account) do nothing;
  select * into kept from account_preferences where account = caller for update;
  if not card = any (kept.cues_closed) and cardinality(kept.cues_closed) >= 64 then raise exception 'at most 64 cues are kept as closed' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  update account_preferences set cues_closed = case when card = any (cues_closed) then cues_closed else cues_closed || card end
  where account = caller returning * into kept;
  return preferences_answer(kept);
end $$;

create function follow_cue(card text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := signed_in_account();
  kept account_preferences%rowtype;
begin
  if card is null or card !~ '^[a-z0-9][a-z0-9-]{0,39}$' then raise exception 'a card is named in lowercase words joined by hyphens' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  insert into account_preferences (account) values (caller) on conflict (account) do nothing;
  select * into kept from account_preferences where account = caller for update;
  if not card = any (kept.cues_followed) and cardinality(kept.cues_followed) >= 64 then raise exception 'at most 64 cues are kept as followed' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  update account_preferences set cues_followed = case when card = any (cues_followed) then cues_followed else cues_followed || card end
  where account = caller returning * into kept;
  return preferences_answer(kept);
end $$;

revoke execute on function close_cue(text), follow_cue(text) from public, anon;
grant execute on function close_cue(text), follow_cue(text) to authenticated;

drop function meet_card(text);
alter table account_preferences drop column cards_met;
