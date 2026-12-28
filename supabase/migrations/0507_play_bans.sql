-- A ban that names a play, off the warn ladder (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 3; design docs/plans/2026-12-21-loser-leaves-town-design.md).
-- Until now every ban came from a full warn bar and named the infraction that filled it. A play's ban names the card's play instead, and the match it decided: the card, its two characters and what each settled at. It bans as any
-- ban does (banned_until, an unban and an appeal's end read it with no change), and it is no part of the warn bar: it empties no bar and is no step of the season's ladder.
-- Each function and view here is copied whole from its latest definition on main (taken from a replayed database), with only the change named.
--
--   1. ban_from_bar          the one test of which kind a ban is; everything about the bar asks it.
--   2. acts_ban_payload      a ban names exactly one of `infraction_act` and `play_act`, and `duel` with a play alone. A ban infract wrote passes as it did.
--   3. acts_warn_guard       a play's ban is of one side of its play, says the play's own card and characters, and is in its thread.
--   4. play_ban              the one writer of a play's ban, with its alert. No API role runs it.
--   5. live_infractions, punishment_running, infract, my_infractions   count, and empty the bar on, a ban from the bar alone.
--   6. my_bans               six columns for a play's ban, each null on a ban from the bar.
--   7. alert_line_refs       the page's people gain the other side of a play's ban, which its alert names.
--
-- Ways out: a play's ban ends by itself at `until`, by an unban (ban_lifts, read by ban_ends) or by an appeal. Masks: a ban's payload is public, and holds two characters its play already names in public and two sums each standing
-- already moved by; nothing reads an owner but the alert, which goes to the banned character's own player. Busy instance: each read is the one index probe on a character's bans it was. Cost: no model call.

create function ban_from_bar(payload jsonb) returns boolean language sql immutable as $$ select payload ? 'infraction_act' $$;
comment on function ban_from_bar(jsonb) is 'Whether a ban''s payload is of a ban from a full warn bar (it names the infraction that filled it), and not of one a play laid.';
revoke execute on function ban_from_bar(jsonb) from public, anon, service_role;
-- my_infractions calls it, and a view's functions run as its reader.
grant execute on function ban_from_bar(jsonb) to authenticated;

alter table acts drop constraint acts_ban_payload;
alter table acts add constraint acts_ban_payload check (kind <> 'ban' or (
  jsonb_typeof(payload -> 'character') = 'string' and payload ->> 'character' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and jsonb_typeof(payload -> 'days') = 'number' and payload ->> 'days' ~ '^[1-9][0-9]{0,8}$'
  and jsonb_typeof(payload -> 'until') = 'string'
  and jsonb_typeof(payload -> 'season') = 'number' and payload ->> 'season' ~ '^[0-9]{1,9}$'
  and case when payload ? 'infraction_act' then
    payload - 'character' - 'days' - 'until' - 'infraction_act' - 'season' = '{}'::jsonb
    and jsonb_typeof(payload -> 'infraction_act') = 'string' and payload ->> 'infraction_act' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  else
    payload - 'character' - 'days' - 'until' - 'play_act' - 'duel' - 'season' = '{}'::jsonb
    and jsonb_typeof(payload -> 'play_act') = 'string' and payload ->> 'play_act' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and jsonb_typeof(payload -> 'duel') = 'object'
    and (payload -> 'duel') - array['card', 'caster', 'target', 'caster_amount', 'target_amount'] = '{}'::jsonb
    and jsonb_typeof(payload #> '{duel,card}') = 'string' and payload #>> '{duel,card}' <> ''
    and jsonb_typeof(payload #> '{duel,caster}') = 'string' and payload #>> '{duel,caster}' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and jsonb_typeof(payload #> '{duel,target}') = 'string' and payload #>> '{duel,target}' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and case when jsonb_typeof(payload #> '{duel,caster_amount}') = 'number' and payload #>> '{duel,caster_amount}' ~ '^-?[0-9]{1,10}$' then (payload #>> '{duel,caster_amount}')::bigint between -2147483648 and 2147483647 else false end
    and case when jsonb_typeof(payload #> '{duel,target_amount}') = 'number' and payload #>> '{duel,target_amount}' ~ '^-?[0-9]{1,10}$' then (payload #>> '{duel,target_amount}')::bigint between -2147483648 and 2147483647 else false end
  end) is true);

CREATE OR REPLACE FUNCTION public.acts_warn_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if coalesce(current_setting('kayfabb.warn_writer', true), '') <> 'on' then
    raise exception 'an infraction or a ban is written only through infract or play_ban' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if not exists (select 1 from characters c where c.id = (new.payload ->> 'character')::uuid and c.staff is null) then
    raise exception 'an infraction or a ban is against a player''s character' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'infraction' then
    perform (new.payload ->> 'expires_at')::timestamptz;
    -- Either a post of the character's with no fall on it, or a post of another's whose fall the character took: the infraction then names the play (the character's own card Act of a fall kind on that post, the same
    -- test infract makes) and the post's author (`fall_for`). The key is checked whenever it is present, so a fall_play on an infraction about the character's own post, where a fall is never cast, is refused.
    if not exists (select 1 from acts p where p.id = (new.payload ->> 'about_act')::uuid and p.kind in ('post', 'spin') and p.thread = new.thread
                   and (case when new.payload ? 'fall_play' or new.payload ? 'fall_for'
                        then new.payload ->> 'fall_for' = p.character::text and p.character is distinct from (new.payload ->> 'character')::uuid
                             and exists (select 1 from acts k join card_kinds ck on ck.key = k.payload ->> 'card'
                                         where k.id = (new.payload ->> 'fall_play')::uuid and k.kind = 'card' and k.character = (new.payload ->> 'character')::uuid
                                           and k.target_act_id = p.id and coalesce(k.payload ->> 'reach', 'post') = 'post' and ck.discipline ->> 'kind' = 'fall')
                        else p.character = (new.payload ->> 'character')::uuid end)) then
      raise exception 'an infraction is about a post of that character''s, or one whose fall it took, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
    end if;
    if jsonb_typeof(new.payload -> 'visit_act') = 'string' and not exists (select 1 from acts v where v.id = (new.payload ->> 'visit_act')::uuid) then
      raise exception 'an infraction names a visit that is an Act' using hint = 'kayfabb.refusal', errcode = '23514';
    end if;
  else
    perform (new.payload ->> 'until')::timestamptz;
    if not ban_from_bar(new.payload) then
      -- A play's ban: the play's own card and characters, the banned one a side of it, in the play's thread. Whether the card has a duel is play_ban's to ask, when it writes.
      if not exists (select 1 from acts k where k.id = (new.payload ->> 'play_act')::uuid and k.kind = 'card' and k.thread = new.thread
                     and k.payload ->> 'card' = new.payload #>> '{duel,card}' and k.character::text = new.payload #>> '{duel,caster}' and k.payload ->> 'character' = new.payload #>> '{duel,target}'
                     and new.payload ->> 'character' in (k.character::text, k.payload ->> 'character')) then
        raise exception 'a ban that names a play is of one of its two characters, names its card and both, and is in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
      end if;
    elsif not exists (select 1 from acts i where i.id = (new.payload ->> 'infraction_act')::uuid and i.kind = 'infraction'
                   and i.payload ->> 'character' = new.payload ->> 'character' and i.thread = new.thread) then
      raise exception 'a ban follows an infraction of the same character, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
    end if;
  end if;
  return new;
end $function$;

-- `who` is the side that is banned; the card and both sides are read from the play. Its refusals are a caller's faults, which no player meets.
create function play_ban(who uuid, play uuid, days integer, caster_amount integer, target_amount integer) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
#variable_conflict use_variable
declare
  k acts%rowtype;
  at timestamptz;
  ends timestamptz;
  made uuid;
begin
  if days is null or days < 1 then raise exception 'a play''s ban is at least 1 day, not %', coalesce(days::text, 'nothing') using errcode = '22023'; end if;
  select a.* into k from acts a join card_kinds c on c.key = a.payload ->> 'card' where a.id = play and a.kind = 'card' and c.duel is not null;
  if not found then raise exception 'a play''s ban names the play of a card with a duel' using errcode = 'P0002'; end if;
  if who is null or who::text not in (k.character::text, coalesce(k.payload ->> 'character', '')) then raise exception 'a play''s ban is of one of the play''s two characters' using errcode = '22023'; end if;
  -- The character's row, as infract and a heart take it: a ban, a filing and an unban on one character go one after the other. A caller that bans both sides takes both rows first, in id order.
  perform 1 from characters c where c.id = who and c.staff is null for no key update;
  if not found then raise exception 'a staff character is never banned' using errcode = '22023'; end if;
  at := clock_timestamp();
  ends := at + make_interval(days => days);
  perform set_config('kayfabb.warn_writer', 'on', true);
  insert into acts (character, kind, thread, payload, created_at)
  values (null, 'ban', k.thread, jsonb_build_object('character', who, 'days', days, 'until', ends, 'season', coalesce((select max(s.number) from seasons s), 0), 'play_act', k.id,
    'duel', jsonb_build_object('card', k.payload ->> 'card', 'caster', k.character, 'target', k.payload ->> 'character', 'caster_amount', caster_amount, 'target_amount', target_amount)), at)
  returning id into made;
  perform set_config('kayfabb.warn_writer', '', true);
  perform write_alert(who, 'ruling', 'ban', made, null);
  return jsonb_build_object('ban', made, 'until', ends);
end $$;
revoke execute on function play_ban(uuid, uuid, integer, integer, integer) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.live_infractions(who uuid)
 RETURNS TABLE(id uuid, created_at timestamp with time zone, points integer, left_over integer)
 LANGUAGE sql
 STABLE
AS $function$
  select i.id, i.created_at, (i.payload ->> 'points')::integer,
         greatest(0, (i.payload ->> 'points')::integer - public.infraction_relief(i.id) - public.card_relief(i.id))
  from public.acts i
  where i.kind = 'infraction' and i.payload ->> 'character' = who::text
    and (i.payload ->> 'expires_at')::timestamptz > now()
    and i.created_at > coalesce((select max(b.created_at) from public.acts b where b.kind = 'ban' and public.ban_from_bar(b.payload) and b.payload ->> 'character' = who::text), '-infinity'::timestamptz)
$function$;

CREATE OR REPLACE FUNCTION public.punishment_running(punishment uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((
    select case p.kind
      when 'infraction' then (p.payload ->> 'expires_at')::timestamptz > now()
        and p.created_at > coalesce((select max(b.created_at) from acts b where b.kind = 'ban' and ban_from_bar(b.payload) and b.payload ->> 'character' = p.payload ->> 'character'), '-infinity'::timestamptz)
      when 'move' then exists (select 1 from open_moves o where o.move_act = p.id) and coalesce(move_expires_at(p.id) > now(), true)
      else ban_ends(p.id) > now()
    end
    from acts p where p.id = punishment_running.punishment and p.kind in ('infraction', 'ban', 'move')), false)
$function$;

CREATE OR REPLACE FUNCTION public.infract(who uuid, band text, about_act uuid, staff text, rule_number integer DEFAULT NULL::integer, visit_act uuid DEFAULT NULL::uuid, fall_play uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  bar jsonb;
  pts integer;
  in_thread uuid;
  on_board uuid;
  at timestamptz;
  inf uuid;
  total integer;
  made uuid;
  season_no integer;
  prior integer;
  steps jsonb;
  days integer;
  ends timestamptz;
  ban_at timestamptz;
  author uuid;
begin
  if band is null or band not in ('minor', 'moderate', 'severe') then raise exception 'there is no band "%"; a breach is minor, moderate or severe', coalesce(band, '') using errcode = '22023'; end if;
  if staff is null or staff = '' then raise exception 'an infraction names the Mod that filed it' using errcode = '22023'; end if;
  perform 1 from characters c where c.id = who and c.staff is null for no key update;
  if not found then raise exception 'there is no player character to warn' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  if fall_play is null then
    select a.thread, t.board into in_thread, on_board from acts a join threads t on t.id = a.thread where a.id = about_act and a.kind in ('post', 'spin') and a.character = who;
    if in_thread is null then raise exception 'an infraction is for a post this character wrote' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  else
    -- A fall (card notes, Part 5): the post is another's, and the play is this character's own card Act of a fall kind on that very post, on the post's reach. Only who and where are held to the play: whether
    -- an admin has ended it since, or a filing spent it, is for the caller to decide (file_visit takes a live one; an appeal's `increased` names the one the first infraction named).
    select a.thread, t.board, a.character into in_thread, on_board, author from acts a join threads t on t.id = a.thread
    where a.id = about_act and a.kind in ('post', 'spin')
      and exists (select 1 from acts k join card_kinds ck on ck.key = k.payload ->> 'card'
                  where k.id = fall_play and k.kind = 'card' and k.character = who and k.target_act_id = a.id and coalesce(k.payload ->> 'reach', 'post') = 'post' and ck.discipline ->> 'kind' = 'fall');
    if in_thread is null then raise exception 'a fall is the play of a fall card by this character, on the post' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  end if;
  if visit_act is not null and not exists (select 1 from acts v where v.id = visit_act) then raise exception 'there is no such visit' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  -- The time and the bar are taken with the row held: a filing that waited for another's ban lands after it, and sees its bar.
  at := clock_timestamp();
  bar := setting('warnBar');
  pts := (bar -> 'bands' ->> band)::integer;
  perform set_config('kayfabb.warn_writer', 'on', true);
  insert into acts (character, kind, thread, payload, created_at)
  values (null, 'infraction', in_thread,
    jsonb_build_object('character', who, 'band', band, 'points', pts, 'rule_number', rule_number, 'board', on_board, 'about_act', about_act, 'visit_act', visit_act,
                       'staff', staff, 'expires_at', at + span_interval(bar -> 'decay'))
      || case when fall_play is not null then jsonb_build_object('fall_play', fall_play, 'fall_for', author) else '{}'::jsonb end, at)
  returning id into inf;
  total := warn_points(who);
  if total >= (bar ->> 'size')::integer then
    -- This season's bans of this character from a full bar (a play's ban is no step of the ladder), this one counting: a new season has none, so the ladder starts again. A ban an appeal overturned is not counted.
    -- With no season open (between one and the next) it is the latest season's; 0 only where no season was ever made.
    season_no := coalesce((select max(s.number) from seasons s), 0);
    select count(*) into prior from acts b where b.kind = 'ban' and ban_from_bar(b.payload) and b.payload ->> 'character' = who::text and (b.payload ->> 'season')::integer = season_no
      and not exists (select 1 from acts ap join acts r on r.kind = 'appeal_ruling' and r.target_act_id = ap.id
                      where ap.kind = 'appeal' and ap.target_act_id = b.id and r.payload ->> 'verdict' = 'overturned');
    steps := bar -> 'banDays';
    days := (steps ->> least(prior, jsonb_array_length(steps) - 1))::integer;
    ban_at := greatest(clock_timestamp(), at + interval '1 microsecond');
    ends := ban_at + make_interval(days => days);
    insert into acts (character, kind, thread, payload, created_at)
    values (null, 'ban', in_thread, jsonb_build_object('character', who, 'days', days, 'until', ends, 'infraction_act', inf, 'season', season_no), ban_at)
    returning id into made;
    -- The ban owes its entry (design, section 8): the Mod whose infraction filled the bar writes it, or the tick posts it from stock. infract is the one writer of a ban from the bar.
    -- A key no staff character holds (only a test writes one) can write no entry, so owes none.
    insert into bans_owed (ban_act, staff, season) select made, staff, season_no where exists (select 1 from characters c where c.staff = infract.staff);
    total := 0;
  end if;
  perform set_config('kayfabb.warn_writer', '', true);
  return jsonb_build_object('infraction', inf, 'points', pts, 'warn_points', total, 'ban', made, 'until', ends);
end $function$;

create or replace view my_infractions as
 SELECT i.id AS infraction,
    c.id AS "character",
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
          WHERE ((b.kind = 'ban'::text) AND ban_from_bar(b.payload) AND ((b.payload ->> 'character'::text) = (c.id)::text) AND (b.created_at > i.created_at))) AS emptied_at,
    card_relief(i.id) AS card_relief,
    ((i.payload ->> 'fall_play'::text))::uuid AS fall_play
   FROM (characters c
     JOIN acts i ON (((i.kind = 'infraction'::text) AND ((i.payload ->> 'character'::text) = (c.id)::text))))
  WHERE (c.owner = auth.uid());

create or replace view my_bans as
 SELECT b.id AS ban,
    c.id AS "character",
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
   FROM ((characters c
     JOIN acts b ON (((b.kind = 'ban'::text) AND ((b.payload ->> 'character'::text) = (c.id)::text))))
     LEFT JOIN LATERAL ( SELECT k.created_at AS lifted_at,
            (k.payload ->> 'card'::text) AS lifted_card
           FROM (ban_lifts x
             JOIN acts k ON ((k.id = x.play)))
          WHERE ((x.ban = b.id) AND (NOT card_ended(k.id)))
          ORDER BY k.created_at, k.id
         LIMIT 1) l ON (true))
     CROSS JOIN LATERAL ( SELECT ((b.payload #>> '{duel,caster}'::text[]) = (c.id)::text) AS cast_it) d
     LEFT JOIN characters o ON ((o.id = (
        CASE
            WHEN d.cast_it THEN (b.payload #>> '{duel,target}'::text[])
            ELSE (b.payload #>> '{duel,caster}'::text[])
        END)::uuid))
  WHERE (c.owner = auth.uid());

CREATE OR REPLACE FUNCTION public.alert_line_refs(doc jsonb)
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
  with l as materialized (
    select j ->> 'kind' as line, j ->> 'sub' as sub, x.kind, x."character", x.target_act_id, x.payload
    from jsonb_array_elements(doc -> 'alerts') j join acts_public x on x.id = case when j ->> 'act' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (j ->> 'act')::uuid end
    where j ->> 'kind' in ('ruling', 'gift') or (j ->> 'kind' = 'cardOnYours' and j ->> 'sub' = 'drew')
  ),
  -- The third link of a gift's or a drew's chain: the target of the Act the alert's Act targets.
  deep as materialized (
    select y.target_act_id as id from l join acts_public y on y.id = l.target_act_id
    where l.line in ('gift', 'cardOnYours') and y.target_act_id is not null
  ),
  ac as materialized (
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
           WHERE a.id IN (SELECT d.id FROM deep d)
              OR a.id IN (SELECT (l.payload ->> 'about_act')::uuid FROM l
                          WHERE l.line = 'ruling' AND l.kind = 'infraction' AND l.payload ->> 'about_act' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  ),
  pe as (
    select a."character" as id from ac a where a.id in (select d.id from deep d)
    union select l."character" from l where l.line = 'cardOnYours'
    union select case when l.payload ->> 'character' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (l.payload ->> 'character')::uuid end from l
          where l.line = 'ruling' and l.sub = 'fallTaken' and l.kind = 'infraction'
    -- The other side of the match a play's ban came from.
    union select x.id::uuid from l cross join lateral (values (l.payload #>> '{duel,caster}'), (l.payload #>> '{duel,target}')) x(id)
          where l.line = 'ruling' and l.sub = 'ban' and l.kind = 'ban' and l.payload ? 'duel' and x.id is distinct from l.payload ->> 'character'
    union select c.id from characters_public c
          where c.staff in (select l.payload ->> 'staff' from l where l.line = 'ruling' and l.sub = 'warning' and l.kind = 'infraction')
  ),
  moved as (
    select case when l.payload #>> '{params,board}' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (l.payload #>> '{params,board}')::uuid end as board,
           case when l.payload #>> '{params,thread}' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (l.payload #>> '{params,thread}')::uuid end as thread
    from l where l.line = 'ruling' and l.sub = 'threadMoved' and l.kind = 'move'
  )
  select doc || jsonb_build_object(
    'acts', (select coalesce(jsonb_agg(u.v order by (u.v ->> 'created_at')::timestamptz, (u.v ->> 'id') collate "C"), '[]')
             from (select distinct on (e.v ->> 'id') e.v from (select v from jsonb_array_elements(doc -> 'acts') v union all select to_jsonb(a.*) from ac a) e) u),
    'people', (select coalesce(jsonb_agg(u.v order by u.v ->> 'name'), '[]')
               from (select distinct on (e.v ->> 'id') e.v from (select v from jsonb_array_elements(doc -> 'people') v union all select f.face from ( SELECT cp.name,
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
                           WHERE c.id IN (SELECT p.id FROM pe p)) cp) f) e) u),
    'boards', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.id::text collate "C") from boards_now b
                        where b.id in (select m.board from moved m)), '[]'),
    'threads', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title) order by t.id::text collate "C") from threads t
                         where t.id in (select m.thread from moved m) and t.id is distinct from search_updates_thread()), '[]'))
  );
end
$function$;
