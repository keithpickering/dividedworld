-- alert_line_refs looks each Act an alert's line names up by its id (#2717).
--
-- An alerts page that holds a ruling, a gift or a card that drew on yours runs it once. It asked acts_public for the Acts whose id was in one list or in another, and an `or` of two subqueries cannot be looked up by key, so
-- every Act ever written was read, twice, however few alerts the page held. The two lists are now gathered into one, and each id is a lateral read by key, its `offset 0` as in 0665. What is read grows with the page's alerts,
-- never with the instance's history. The answers are the same: supabase/tests/0706-alert-lines-by-id.sql holds it to a copy of the old one, and to a ceiling on what it reads.
--
-- Latest definition copied: 0507. Only `ids` is added and `ac`'s source changed. Discloses nothing new, adds no state, and `create or replace` keeps its owner and grants.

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
  -- The Acts the page's lines name, each once: the third links above and the posts the infractions are about.
  ids as materialized (
    select d.id from deep d
    union
    select (l.payload ->> 'about_act')::uuid from l
    where l.line = 'ruling' and l.kind = 'infraction' and l.payload ->> 'about_act' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ),
  -- Each looked up by its id. `offset 0` keeps the planner from computing the view for every Act and joining that instead.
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
            FROM ids CROSS JOIN LATERAL (SELECT x.* FROM acts_public x WHERE x.id = ids.id OFFSET 0) a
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
