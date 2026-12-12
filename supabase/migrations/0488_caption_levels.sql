-- The Captions preference, saved (docs/plans/2026-12-11-caption-levels-design.md, sections 2.2, 2.6 and 4; plan Task 3).
--
-- account_preferences gains captions, off, important or all, important until the player chooses. preferences_answer (0487's, whole) names it, and set_preferences (0484's, whole, with its trade toast kinds) takes captions at the
-- end of its list: any other value is refused, a call that leaves it null keeps the saved one. The old signature is dropped and the grants restated. boot (0487's, whole) returns the column with the caller's
-- own preferences, which no other account can read (the table's row policy is unchanged). Released with the web build that reads it, in one release.

alter table account_preferences
  add column captions text not null default 'important' check (captions in ('off', 'important', 'all'));

create or replace function preferences_answer(kept account_preferences) returns jsonb
language sql stable set search_path = pg_temp as $$
  select jsonb_build_object('theme', kept.theme, 'postbit', kept.postbit, 'motion', kept.motion,
    'smoke', kept.smoke, 'contrast', kept.contrast, 'text_size', kept.text_size, 'tilt', kept.tilt, 'effects', kept.effects, 'game_sound', kept.game_sound, 'game_volume', kept.game_volume, 'interface_sound', kept.interface_sound, 'interface_volume', kept.interface_volume, 'mode', kept.mode, 'cues_closed', to_jsonb(kept.cues_closed), 'cues_followed', to_jsonb(kept.cues_followed),
    'alerts_seen_at', kept.alerts_seen_at, 'settlement_seen', kept.settlement_seen, 'toasts', to_jsonb(kept.toasts),
    'welcomed_at', kept.welcomed_at, 'tips', kept.tips, 'tips_seen', to_jsonb(kept.tips_seen),
    'titlebar_from', kept.titlebar_from, 'titlebar_to', kept.titlebar_to, 'captions', kept.captions)
$$;
revoke execute on function preferences_answer(account_preferences) from public, anon, authenticated;

drop function set_preferences(text, text, text, text, text, integer, text, text, text, integer, text, integer, text, text[], boolean, text, text, boolean);

create function set_preferences(theme text default null, postbit text default null, motion text default null,
  smoke text default null, contrast text default null, text_size integer default null, tilt text default null, effects text default null,
  game_sound text default null, game_volume integer default null, interface_sound text default null, interface_volume integer default null, mode text default null,
  toasts text[] default null, toasts_default boolean default false,
  titlebar_from text default null, titlebar_to text default null, titlebar_default boolean default false,
  captions text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := signed_in_account();
  kept account_preferences%rowtype;
  known text[] := array['quote', 'cardOnYours', 'trapStruck', 'trapSprang', 'hint', 'ruling', 'settlement', 'followed', 'update', 'seasonNews', 'cardEnded', 'framed', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct', 'mention', 'tradeTaken', 'tradeExpired', 'tradeClosed'];
  bad text;
  once text[];
begin
  if theme is not null and theme !~ '^[a-z][a-z0-9-]{0,39}$' then raise exception 'a theme is named in lowercase words joined by hyphens' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if postbit is not null and postbit not in ('side', 'stacked') then raise exception 'the postbit is side or stacked' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if motion is not null and motion not in ('system', 'reduce', 'full', 'snappy') then raise exception 'motion follows the system, or is off, smooth or snappy' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if smoke is not null and smoke not in ('full', 'low', 'off') then raise exception 'the smoke is full, low or off' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if contrast is not null and contrast not in ('standard', 'high') then raise exception 'contrast is standard or high' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if text_size is not null and text_size not in (100, 125, 150, 200) then raise exception 'text size is 100, 125, 150 or 200 percent' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if tilt is not null and tilt not in ('off', 'on') then raise exception 'tilt is off or on' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if effects is not null and effects not in ('standard', 'bright') then raise exception 'effects are standard or bright' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if game_sound is not null and game_sound not in ('off', 'on') then raise exception 'game sounds are off or on' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if interface_sound is not null and interface_sound not in ('off', 'on') then raise exception 'interface sounds are off or on' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if game_volume is not null and (game_volume not between 0 and 100 or game_volume % 5 <> 0) then raise exception 'a volume is 0 to 100, in steps of 5' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if interface_volume is not null and (interface_volume not between 0 and 100 or interface_volume % 5 <> 0) then raise exception 'a volume is 0 to 100, in steps of 5' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if mode is not null and mode not in ('system', 'light', 'dark') then raise exception 'the mode follows the device, or is light or dark' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if toasts is not null and coalesce(toasts_default, false) then raise exception 'the toasts are chosen or put back to the defaults, not both' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if toasts is not null then
    select string_agg(coalesce(k, '(blank)'), ', ' order by first) into bad from (select k, min(n) as first from unnest(toasts) with ordinality t(k, n) where k is null or not k = any (known) group by k) u;
    if bad is not null then raise exception 'not a kind of alert: %', bad using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    -- Repaired, not refused: the same kind named twice is the kind once, in the order it was first named.
    select coalesce(array_agg(k order by first), '{}') into once from (select k, min(n) as first from unnest(toasts) with ordinality t(k, n) group by k) d;
  end if;
  if titlebar_from is not null then titlebar_from := lower(titlebar_from); end if;
  if titlebar_to is not null then titlebar_to := lower(titlebar_to); end if;
  if (titlebar_from is not null and titlebar_from !~ '^#[0-9a-f]{6}$') or (titlebar_to is not null and titlebar_to !~ '^#[0-9a-f]{6}$') then raise exception 'a title bar color is #rrggbb' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if (titlebar_from is not null or titlebar_to is not null) and coalesce(titlebar_default, false) then raise exception 'the title bar colors are chosen or put back to the defaults, not both' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if captions is not null and captions not in ('off', 'important', 'all') then raise exception 'captions are off, important or all' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  insert into account_preferences as p (account, theme, postbit, motion, smoke, contrast, text_size, tilt, effects, game_sound, game_volume, interface_sound, interface_volume, mode, toasts, titlebar_from, titlebar_to,
    captions)
  values (caller, coalesce(theme, 'default'), coalesce(postbit, 'side'), coalesce(motion, 'system'),
    coalesce(smoke, 'full'), coalesce(contrast, 'standard'), coalesce(text_size, 100), coalesce(tilt, 'off'), coalesce(effects, 'standard'),
    coalesce(game_sound, 'off'), coalesce(game_volume, 80), coalesce(interface_sound, 'off'), coalesce(interface_volume, 80), coalesce(mode, 'system'), once, titlebar_from, titlebar_to, coalesce(captions, 'important'))
  on conflict (account) do update set theme = coalesce(set_preferences.theme, p.theme), postbit = coalesce(set_preferences.postbit, p.postbit),
    motion = coalesce(set_preferences.motion, p.motion), smoke = coalesce(set_preferences.smoke, p.smoke),
    contrast = coalesce(set_preferences.contrast, p.contrast), text_size = coalesce(set_preferences.text_size, p.text_size),
    tilt = coalesce(set_preferences.tilt, p.tilt), effects = coalesce(set_preferences.effects, p.effects),
    game_sound = coalesce(set_preferences.game_sound, p.game_sound), game_volume = coalesce(set_preferences.game_volume, p.game_volume),
    interface_sound = coalesce(set_preferences.interface_sound, p.interface_sound), interface_volume = coalesce(set_preferences.interface_volume, p.interface_volume), mode = coalesce(set_preferences.mode, p.mode),
    toasts = case when coalesce(set_preferences.toasts_default, false) then null when set_preferences.toasts is not null then once else p.toasts end,
    titlebar_from = case when coalesce(set_preferences.titlebar_default, false) then null else coalesce(set_preferences.titlebar_from, p.titlebar_from) end,
    titlebar_to = case when coalesce(set_preferences.titlebar_default, false) then null else coalesce(set_preferences.titlebar_to, p.titlebar_to) end,
    captions = coalesce(set_preferences.captions, p.captions)
  returning * into kept;
  return preferences_answer(kept);
end $$;

revoke execute on function set_preferences(text, text, text, text, text, integer, text, text, text, integer, text, integer, text, text[], boolean, text, text, boolean, text) from public, anon;
grant execute on function set_preferences(text, text, text, text, text, integer, text, text, text, integer, text, integer, text, text[], boolean, text, text, boolean, text) to authenticated;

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
