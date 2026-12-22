-- The appeal of a play's ban (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 4; design docs/plans/2026-12-21-loser-leaves-town-design.md).
-- A ban that names a play (0507) was filed by no Mod, breaks no rule and is about no post of an infraction, so what the appeal reads of a ban from the warn bar is not there. Each function and view here is copied
-- whole from its latest definition on main (taken from a replayed database), with only the change named. Which kind a ban is, ban_from_bar alone says.
--
--   1. open_appeal          a play's ban answers `post` null and the match as `details`: the card's name (its key where the catalog has none), the other side's public name, both sums from the appellant's side and
--                           whether they tied. The price, the budget, the locks, the once-only rule and every other punishment's answer are as they were.
--   2. spin_answer_place    `on` for the appeal of a play's ban is the post the play was played from.
--   3. my_appeals, moves_log  the appeal of a play's ban, and its ruling, name that same post. Columns and every other row are as they were.
--   4. ban_from_bar         also executable by anon and service_role: each may read moves_log (service_role my_appeals and my_infractions too), which now calls it, and a view's functions run as its reader (0461). Pure, reading no table, and the answer is one key of a public Act.
--
-- close_appeal and appeal_hearer are unchanged, so a play's ban is heard by the season's Boss and moved as any ban is. Ways out: as 0507's (it ends by itself at `until`, by an unban or by this appeal).
-- Masks: the details hold the two characters and sums the ban's public payload already does, and no owner is read for them. Busy instance: each new read is one primary-key probe per appeal row or ruling.
-- Cost: no model call here; an appeal's one call is the staff function's, unchanged in number.

CREATE OR REPLACE FUNCTION public.open_appeal(through uuid, punishment_act uuid, plea text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  caller uuid;
  pun acts%rowtype;
  bots jsonb := coalesce((select s.value from settings s where s.key = 'modBots'), '{}'::jsonb);
  price integer := coalesce((bots ->> 'appealPrice')::integer, 50);
  budget integer := coalesce((bots ->> 'judgmentsPerDay')::integer, 60);
  said text := btrim(coalesce(plea, ''));
  hearer text;
  aid uuid;
  board record;
  me text;
  inf acts%rowtype;
  details jsonb;
  cast_it boolean;
  own integer;
  theirs integer;
  bars uuid;
  bars_name text;
  own_end timestamptz;
begin
  caller := acting(through);
  if regexp_replace(said, '[\s ​-‍⁠　﻿]', '', 'g') = '' then
    raise exception 'say why this punishment should change' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if char_length(said) > 1000 then
    raise exception 'a plea is at most 1000 characters' using hint = 'kayfabb.refusal', errcode = '22001';
  end if;
  if not coalesce((select s.value = 'true'::jsonb from settings s where s.key = 'systemEnabled'), false) then
    raise exception 'there is no one on duty to hear an appeal right now' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- An infraction or a ban of THIS character, or a group move that punishes it: the same words for one that is another's, a favor, and one that is none.
  select * into pun from acts a where a.id = open_appeal.punishment_act and (
    (a.kind in ('infraction', 'ban') and a.payload ->> 'character' = open_appeal.through::text)
    or (a.kind = 'move' and a.payload ->> 'kind' = 'conferGroup' and lower(a.payload #>> '{params,character}') = open_appeal.through::text
        and exists (select 1 from group_kinds g where g.key = a.payload #>> '{params,group}' and g.tone = 'punishment')));
  if not found then raise exception 'that is not a punishment of this character' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  if not punishment_running(pun.id) then raise exception 'that punishment has already run out' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
  hearer := appeal_hearer(pun.id);
  if hearer is null then raise exception 'there is no one on duty to hear an appeal right now' using hint = 'kayfabb.refusal', errcode = '55000'; end if;

  -- One decision per punishment, then the instance's budget (the reports' lock: the two share one count).
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.appeal.for.' || pun.id::text, 0));
  if appeal_blocks(pun.id) then
    raise exception 'this punishment has already been appealed; each punishment is appealed once' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.reports', 0));
  if judgment_load_today() >= budget then
    raise exception 'the Mods have heard all the appeals they will today; appeals open again after midnight UTC' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;

  perform set_config('kayfabb.appeal_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload)
  values (through, 'appeal', pun.thread, pun.id, jsonb_build_object('plea', said)) returning id into aid;
  perform set_config('kayfabb.appeal_writer', '', true);
  perform wallet_spend(caller, price, 'appeal', aid);

  select c.name into me from characters c where c.id = through;
  if pun.kind = 'move' then
    -- The board the judgment reads is the one the move bars, if it bars one; else the board of the thread the move was announced in.
    bars := case when lower(pun.payload #>> '{params,board}') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then lower(pun.payload #>> '{params,board}')::uuid end;
    select b.name into bars_name from boards_now b where b.id = bars;
    select b.id, b.name, b.premise into board from boards_now b where b.id = coalesce(bars, (select t.board from threads t where t.id = pun.thread));
    own_end := (pun.payload ->> 'expires_at')::timestamptz;
    details := jsonb_build_object('kind', 'move', 'filed_at', pun.created_at, 'filed_by', (select c.staff from characters c where c.id = pun.character),
      'group', coalesce((select g.name from group_kinds g where g.key = pun.payload #>> '{params,group}'), pun.payload #>> '{params,group}'),
      'group_key', pun.payload #>> '{params,group}', 'bars', bars_name, 'until', own_end,
      'days', case when own_end is null then null else round(extract(epoch from own_end - pun.created_at) / 86400.0, 2) end,
      'apology', pun.payload #>> '{demand,kind}' = 'apologyAccepted');
    return jsonb_build_object('appeal', aid, 'punishment', pun.id, 'post', null, 'thread', pun.thread, 'staff', hearer, 'price', price, 'plea', said,
      'kind', 'move', 'details', details,
      'board', jsonb_build_object('id', board.id, 'name', board.name, 'premise', board.premise),
      'appellant', jsonb_build_object('id', through, 'name', me));
  end if;

  select b.id, b.name, b.premise into board from threads t join boards_now b on b.id = t.board where t.id = pun.thread;
  if pun.kind = 'ban' and not ban_from_bar(pun.payload) then
    -- A play's ban was filed by no one and breaks no rule, and is about no post: the hearer is told the match, from the appellant's side.
    cast_it := pun.payload #>> '{duel,caster}' = through::text;
    own := (pun.payload #>> case when cast_it then '{duel,caster_amount}'::text[] else '{duel,target_amount}'::text[] end)::integer;
    theirs := (pun.payload #>> case when cast_it then '{duel,target_amount}'::text[] else '{duel,caster_amount}'::text[] end)::integer;
    details := jsonb_build_object('kind', 'ban', 'filed_at', pun.created_at, 'days', (pun.payload ->> 'days')::integer, 'until', pun.payload ->> 'until',
      'card', coalesce((select k.name from card_kinds k where k.key = pun.payload #>> '{duel,card}'), pun.payload #>> '{duel,card}'),
      'against', (select c.name from characters c where c.id = (pun.payload #>> case when cast_it then '{duel,target}'::text[] else '{duel,caster}'::text[] end)::uuid),
      'amount', own, 'against_amount', theirs, 'tied', own = theirs);
    return jsonb_build_object('appeal', aid, 'punishment', pun.id, 'post', null, 'thread', pun.thread, 'staff', hearer, 'price', price, 'plea', said,
      'kind', 'ban', 'details', details,
      'board', jsonb_build_object('id', board.id, 'name', board.name, 'premise', board.premise),
      'appellant', jsonb_build_object('id', through, 'name', me));
  end if;
  if pun.kind = 'ban' then select * into inf from acts i where i.id = (pun.payload ->> 'infraction_act')::uuid; else inf := pun; end if;
  details := jsonb_build_object('kind', pun.kind, 'filed_at', pun.created_at, 'band', inf.payload ->> 'band', 'points', (inf.payload ->> 'points')::integer,
    'rule', punishment_words(inf.id), 'filed_by', inf.payload ->> 'staff')
    || case when pun.kind = 'ban' then jsonb_build_object('days', (pun.payload ->> 'days')::integer, 'until', pun.payload ->> 'until') else '{}'::jsonb end;
  return jsonb_build_object('appeal', aid, 'punishment', pun.id, 'post', inf.payload ->> 'about_act', 'thread', pun.thread, 'staff', hearer, 'price', price, 'plea', said,
    'kind', pun.kind, 'details', details,
    'board', jsonb_build_object('id', board.id, 'name', board.name, 'premise', board.premise),
    'appellant', jsonb_build_object('id', through, 'name', me));
end $function$
;;

CREATE OR REPLACE FUNCTION public.spin_answer_place(origin uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when xa.id is not null and (xc.staff_kind is not null or xcp.id is not null) then jsonb_build_object(
           'kind', 'answer',
           'spun', case when o.kind in ('report', 'appeal') then 'ask' else 'answer' end,
           'ask', xa.kind,
           'asker', jsonb_build_object('id', xc.id, 'name', coalesce(xcp.name, xc.name)),
           'staff', case when coalesce(xv.id, xr.id, xg.id) is not null and (xs.staff_kind is not null or xsp.id is not null) then jsonb_build_object('id', xs.id, 'name', coalesce(xsp.name, xs.name)) end,
           'punishment', xp.kind,
           'group', case when xp.kind = 'move' then xp.payload #>> '{params,group}' end,
           'on', case when xl.seq is not null then jsonb_build_object('kind', 'post', 'thread', xl.thread, 'title', xlt.title, 'seq', xl.seq) end) end
  from acts o
  left join acts xa on xa.id = case when o.kind in ('report', 'appeal') then o.id when o.kind in ('report_verdict', 'appeal_ruling') then o.target_act_id end
  left join characters xc on xc.id = case when exists (select 1 from post_veil_cover c join post_veils_live v on v.play = c.play and v.veil = 'author' where c.act = xa.id)
                                          then (select k.id from characters k where k.staff_kind = 'anonymous') else xa."character" end
  left join characters_public xcp on xcp.id = xc.id and xc.staff_kind is null
  left join acts xv on xv.id = o.id and o.kind in ('report_verdict', 'appeal_ruling')
  left join acts xr on xr.target_act_id = xa.id and o.kind = 'report' and xr.kind = 'report_verdict'
  left join acts xg on xg.target_act_id = xa.id and o.kind = 'appeal' and xg.kind = 'appeal_ruling'
  left join characters xs on xs.id = coalesce(xv."character", xr."character", xg."character")
  left join characters_public xsp on xsp.id = xs.id and xs.staff_kind is null
  left join acts xp on xp.id = xa.target_act_id and xa.kind = 'appeal'
  left join acts xb on xb.id = case when xp.kind = 'ban' then (xp.payload ->> 'infraction_act')::uuid end
  left join acts xk on xk.id = case when xp.kind = 'ban' and not ban_from_bar(xp.payload) then (xp.payload ->> 'play_act')::uuid end
  left join acts xl on xl.id = case when xa.kind = 'report' then xa.target_act_id
                                    when xp.kind = 'infraction' then (xp.payload ->> 'about_act')::uuid
                                    when xp.kind = 'ban' then coalesce(xk.target_act_id, (xb.payload ->> 'about_act')::uuid)
                                    when xp.kind = 'move' then xp.id end
  left join threads xlt on xlt.id = xl.thread
  where o.id = origin
$function$
;;

create or replace view my_appeals as
 SELECT a.id AS appeal,
    c.id AS "character",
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
   FROM characters c
     JOIN acts a ON a.kind = 'appeal'::text AND a."character" = c.id
     JOIN acts p ON p.id = a.target_act_id
     LEFT JOIN acts r ON r.kind = 'appeal_ruling'::text AND r.target_act_id = a.id
  WHERE c.owner = auth.uid();

create or replace view moves_log as
 SELECT a.id,
    c.staff,
    a.payload ->> 'kind'::text AS kind,
    a.payload -> 'params'::text AS params,
    a.payload -> 'demand'::text AS demand,
    move_expires_at(a.id) AS expires_at,
    a.thread,
    a.created_at AS at,
    e.payload ->> 'why'::text AS ended_why,
    e.payload ->> 'by'::text AS ended_by,
    e.created_at AS ended_at,
    k.staff AS kept_by,
    k.at AS kept_at,
    bq.bundle,
    bq.role
   FROM characters c
     CROSS JOIN LATERAL ( SELECT x.id,
            x."character",
            x.kind,
            x.thread,
            x.target_act_id,
            x.payload,
            x.seq,
            x.created_at
           FROM acts x
          WHERE x."character" = c.id AND x.kind = 'move'::text) a
     LEFT JOIN LATERAL ( SELECT x.id,
            x."character",
            x.kind,
            x.thread,
            x.target_act_id,
            x.payload,
            x.seq,
            x.created_at
           FROM acts x
          WHERE x.kind = 'move_end'::text AND x.target_act_id = a.id
          ORDER BY x.created_at DESC, x.seq DESC NULLS LAST, x.id DESC
         LIMIT 1) e ON true
     LEFT JOIN LATERAL ( SELECT kc.staff,
            ka.created_at AS at
           FROM acts ka
             JOIN characters kc ON kc.id = ka."character"
          WHERE ka.kind = 'move_keep'::text AND ka.target_act_id = a.id
          ORDER BY ka.created_at DESC, ka.id DESC
         LIMIT 1) k ON true
     LEFT JOIN queued_moves bq ON bq.landed_act = a.id
  WHERE c.staff IS NOT NULL
UNION ALL
 SELECT v.id,
    c.staff,
    'visit'::text AS kind,
    jsonb_build_object('post', p.seq, 'rule', v.payload #>> '{charges,0,rule}'::text[], 'rule_number', v.payload #> '{charges,0,rule_number}'::text[], 'band', v.payload #>> '{charges,0,band}'::text[], 'cause', v.payload #>> '{charges,0,cause}'::text[]) AS params,
    NULL::jsonb AS demand,
    (v.payload ->> 'ends_at'::text)::timestamp with time zone AS expires_at,
    v.thread,
    v.created_at AS at,
        CASE
            WHEN (e.payload ->> 'outcome'::text) = 'reversed'::text AND (e.payload ->> 'by_act'::text) IS NULL THEN 'dropped'::text
            ELSE e.payload ->> 'outcome'::text
        END AS ended_why,
    NULL::text AS ended_by,
    e.created_at AS ended_at,
    NULL::text AS kept_by,
    NULL::timestamp with time zone AS kept_at,
    NULL::uuid AS bundle,
    NULL::text AS role
   FROM characters c
     JOIN acts v ON v."character" = c.id AND v.kind = 'visit'::text
     JOIN acts p ON p.id = v.target_act_id
     LEFT JOIN acts e ON e.kind = 'visit_end'::text AND e.target_act_id = v.id
  WHERE c.staff IS NOT NULL
UNION ALL
 SELECT d.id,
    c.staff,
    'report'::text AS kind,
    jsonb_build_object('post', p.seq, 'verdict', d.payload ->> 'verdict'::text, 'visited', d.payload ? 'visit_act'::text) AS params,
    NULL::jsonb AS demand,
    NULL::timestamp with time zone AS expires_at,
    d.thread,
    d.created_at AS at,
    d.payload ->> 'verdict'::text AS ended_why,
    NULL::text AS ended_by,
    d.created_at AS ended_at,
    NULL::text AS kept_by,
    NULL::timestamp with time zone AS kept_at,
    NULL::uuid AS bundle,
    NULL::text AS role
   FROM characters c
     JOIN acts d ON d."character" = c.id AND d.kind = 'report_verdict'::text
     JOIN acts r ON r.id = d.target_act_id
     JOIN acts p ON p.id = r.target_act_id
  WHERE c.staff IS NOT NULL
UNION ALL
 SELECT u.id,
    c.staff,
    'appeal'::text AS kind,
    jsonb_build_object('post', ( SELECT x.seq
           FROM acts x
          WHERE x.id =
                CASE
                    WHEN pu.kind = 'infraction'::text THEN (pu.payload ->> 'about_act'::text)::uuid
                    WHEN pu.kind = 'ban'::text AND NOT ban_from_bar(pu.payload) THEN ( SELECT k.target_act_id
                       FROM acts k
                      WHERE k.id = ((pu.payload ->> 'play_act'::text)::uuid))
                    ELSE ( SELECT (i.payload ->> 'about_act'::text)::uuid AS uuid
                       FROM acts i
                      WHERE i.id = ((pu.payload ->> 'infraction_act'::text)::uuid))
                END), 'punishment', pu.kind, 'verdict', u.payload ->> 'verdict'::text, 'points_delta', u.payload -> 'points_delta'::text) ||
        CASE
            WHEN pu.kind = 'move'::text THEN jsonb_build_object('group', pu.payload #>> '{params,group}'::text[], 'until', u.payload ->> 'until'::text)
            ELSE '{}'::jsonb
        END AS params,
    NULL::jsonb AS demand,
    NULL::timestamp with time zone AS expires_at,
    u.thread,
    u.created_at AS at,
    u.payload ->> 'verdict'::text AS ended_why,
    NULL::text AS ended_by,
    u.created_at AS ended_at,
    NULL::text AS kept_by,
    NULL::timestamp with time zone AS kept_at,
    NULL::uuid AS bundle,
    NULL::text AS role
   FROM characters c
     JOIN acts u ON u."character" = c.id AND u.kind = 'appeal_ruling'::text
     JOIN acts ap ON ap.id = u.target_act_id
     JOIN acts pu ON pu.id = ap.target_act_id
  WHERE c.staff IS NOT NULL
UNION ALL
 SELECT q.request_act AS id,
    q.staff,
    'request'::text AS kind,
    jsonb_build_object('thread', q.thread, 'title', t.title, 'post', p.seq, 'ruling', q.ruling, 'by', q.office, 'move_kind', ( SELECT m.kind
           FROM queued_moves m
          WHERE m.id = COALESCE(g.move, q.move)), 'ruled',
        CASE
            WHEN o.request IS NOT NULL THEN NULL::text
            ELSE COALESCE(g.ruling, q.ruling)
        END, 'lapses_at',
        CASE
            WHEN o.request IS NOT NULL THEN q.at + make_interval(days => staff_request_days())
            ELSE NULL::timestamp with time zone
        END) AS params,
    NULL::jsonb AS demand,
    NULL::timestamp with time zone AS expires_at,
    q.thread,
    q.at,
        CASE
            WHEN q.ruling = 'confer'::text AND o.request IS NULL THEN g.ruling
            ELSE NULL::text
        END AS ended_why,
    NULL::text AS ended_by,
        CASE
            WHEN q.ruling = 'confer'::text AND o.request IS NULL THEN g.at
            ELSE NULL::timestamp with time zone
        END AS ended_at,
    NULL::text AS kept_by,
    NULL::timestamp with time zone AS kept_at,
    NULL::uuid AS bundle,
    NULL::text AS role
   FROM staff_requests q
     LEFT JOIN staff_request_rulings g ON g.request = q.id
     LEFT JOIN staff_requests_open o ON o.request = q.id
     JOIN threads t ON t.id = q.thread
     JOIN acts p ON p.id = q.request_act;

-- The reason is in the header, 4: without it every read of the log by a visitor or by the service is refused.
grant execute on function ban_from_bar(jsonb) to anon, service_role;
