-- alerts_page, staged (docs/plans/2026-12-03-cold-reads-plan.md, Task 8; design docs/plans/2026-12-03-cold-reads-design.md, section 3).
--
-- alerts_page was one statement: the caller's page of alerts (my_alerts), the chain of Acts each alert points at and the Acts it reaches (`chain`, `ac` over acts_public), the people those Acts show (characters_public,
-- character_profiles, profile_cosmetics) and the openings and reading of the threads a followed alert names, all planned the first time the function ran, whatever the page held. A page with no alert, or with alerts that point at no Act
-- and no thread, planned the lot to read nothing. plpgsql keeps one plan for each statement it runs and plans a statement the first time it runs. Measured on 2026-12-03 on Postgres 17.11 (the statement prepared with its argument as a
-- parameter under force_generic_plan, the planning time of the statement cut after each group of CTEs, a fresh connection each, median of three), on the cold-read fixtures' full reader: the alerts and the account's own two reads about 8 ms,
-- chain and ac about 5 more, the people about 4 more, and the openings and reading about 5 more, 22 ms in all, so about 14 ms of it is what follows the page of alerts. (my_alerts, which the page calls, plans and keeps its own statement,
-- and is not in these figures.)
--
-- It is now a few plpgsql steps, each a small statement whose result is held in a variable (a jsonb or an array of ids; no temporary table, which a stable function may not make and which would remake every plan on the connection).
-- A step that does not run is never planned. The same argument, the same JSON, the same grants, owner, search_path, plan_cache_mode, jit and `stable`.
--
-- The steps, in order:
--   1. The page of alerts (my_alerts), as before: the rows as JSON in their order, and from the same rows whether any names an Act and which threads the followed ones name.
--   2. The Acts the alerts name and what they reach (`chain`, `ac` over acts_public, once), only when an alert names an Act; and the characters of the Acts at the third link of a chain.
--   3. The people (characters_public, character_profiles, profile_cosmetics), only when a chain reached a third link.
--   4. The openings and the reading of the threads the followed alerts name, only when the page holds a followed alert that names a thread.
--   5. The assembly: the document from the variables, with the account's own `seenAt` and `openedAt`, and for a ruling, a gift or a drew row what alert_line_refs adds (as 0423 did, unchanged).
-- Every branch is on the caller's own page of alerts, which only the caller is shown: alerts_page reads my_alerts, which answers the caller's own rows (signed_in_account()), and every later step reads by ids those rows named. What a step is
-- given to do depends only on rows the caller's own account holds, so no other account's request can observe it. Nothing here is computed from who owns a character other than the caller's, a class or who reacted.
-- The people are listed by name and then id (the old query ordered by name alone; names are unique, so no list changes).
--
-- Masks: a branch is on whether the caller's own page holds a thing, never on a private fact of anyone else. Ways out: no state is added. A busy instance: the page is 30 rows, so each step reads by the lists of ids those rows named,
-- by primary key and by the thread and seq keys, whatever the size of the instance.

CREATE OR REPLACE FUNCTION public.alerts_page(in_before timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  -- 1. the page
  v_alerts jsonb := '[]'; v_has_act boolean := false; v_th uuid[] := '{}';
  -- 2 to 4. what the alerts reach
  v_acts jsonb := '[]'; v_pe uuid[] := '{}'; v_people jsonb := '[]'; v_openings jsonb := '[]'; v_reading jsonb := '[]';
  v_doc jsonb;
begin
  -- 1. The page of alerts: each row as JSON, in my_alerts's order, whether any row names an Act (the chain starts there) and the threads the followed rows name.
  SELECT COALESCE(jsonb_agg((to_jsonb(a.*) - 'ordinality'::text) ORDER BY a.ordinality), '[]'::jsonb),
         COALESCE(bool_or(a.act IS NOT NULL), false),
         COALESCE(array_agg(DISTINCT a.thread) FILTER (WHERE a.kind = 'followed' AND a.thread IS NOT NULL), '{}'::uuid[])
    INTO v_alerts, v_has_act, v_th
    FROM my_alerts(alerts_page.in_before, 30) WITH ORDINALITY a(kind, sub, act, "character", at, thread, name, title, count, ordinality);

  -- 2. The Acts the alerts name, and what each reaches: the Act, the Act it targets, and for a card an admin ended the one after that (the chain), each read once through acts_public.
  if v_has_act then
    WITH RECURSIVE al AS (
          SELECT j FROM jsonb_array_elements(v_alerts) j
         ), chain(id, depth, ended) AS (
          SELECT ((al.j ->> 'act'::text))::uuid AS uuid,
             1 AS "?column?",
             ((al.j ->> 'kind'::text) = 'cardEnded'::text) AS "?column?"
            FROM al
           WHERE ((al.j ->> 'act'::text) IS NOT NULL)
         UNION
          SELECT x.target_act_id,
             (c.depth + 1),
             c.ended
            FROM (chain c
              JOIN acts_public x ON ((x.id = c.id)))
           WHERE (((c.depth < 2) OR ((c.depth < 3) AND c.ended)) AND (x.target_act_id IS NOT NULL))
         ), ac AS (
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
           WHERE (a.id IN ( SELECT c.id
                    FROM chain c))
         )
    SELECT COALESCE(jsonb_agg(to_jsonb(a.*) ORDER BY a.created_at, ((a.id)::text COLLATE "C")), '[]'::jsonb),
           COALESCE(array_agg(a."character") FILTER (WHERE a."character" IS NOT NULL AND a.id IN ( SELECT h.id FROM chain h WHERE h.depth = 3)), '{}'::uuid[])
      INTO v_acts, v_pe
      FROM ac a;
  end if;

  -- 3. The people the chains' third links show (characters_public, character_profiles, profile_cosmetics).
  if cardinality(v_pe) > 0 then
    SELECT COALESCE(jsonb_agg(f.face ORDER BY f.name, f.id), '[]'::jsonb)
      INTO v_people
      FROM ( SELECT cp.id,
               cp.name,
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
                     WHERE (c.id = ANY (v_pe))) cp) f;
  end if;

  -- 4. The opening post and the caller's own reading of each thread a followed alert names.
  if cardinality(v_th) > 0 then
    SELECT COALESCE(( SELECT jsonb_agg(to_jsonb(a.*) ORDER BY ((a.thread)::text COLLATE "C"))
                        FROM acts_public a
                       WHERE ((a.thread = ANY (v_th)) AND (a.seq = 1))), '[]'::jsonb),
           COALESCE(( SELECT jsonb_agg(to_jsonb(r.*) ORDER BY ((r.thread)::text COLLATE "C"))
                        FROM ( SELECT g.thread,
                                 g.furthest_seq
                                FROM reading g
                               WHERE (g.thread = ANY (v_th))) r), '[]'::jsonb)
      INTO v_openings, v_reading;
  end if;

  -- 5. The assembly, and what the page's ruling, gift and drew rows name (alert_line_refs, 0423, merged into the lists above).
  v_doc := jsonb_build_object('alerts', v_alerts, 'seenAt', ( SELECT p.alerts_seen_at
            FROM account_preferences p
          LIMIT 1), 'openedAt', my_account_opened(), 'acts', v_acts, 'people', v_people, 'openings', v_openings, 'reading', v_reading);
  if v_alerts @? '$[*] ? (@.kind == "ruling" || @.kind == "gift" || @.sub == "drew")' then
    return alert_line_refs(v_doc);
  end if;
  return v_doc || '{"boards": [], "threads": []}';
end
$function$;
