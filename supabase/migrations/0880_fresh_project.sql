-- What a new project needs before and just after its seed: its jobs leave nothing behind until there is an instance, and an alerts page is read by key before anything has been analyzed. And a bar's refusal is true.
--
-- 1. The jobs' records (#2749). An import goes into an empty database, and the migrations schedule jobs that run from the first minute, before any settings exist. note_job_scheduled (0450) writes no row until the
--    instance has settings, but record_job_run had no such condition, nor had start_landed_check's own record (0692) or claim_job_run (0650), so a project was no longer empty a minute after its first migrations.
--    Now none of the three writes until there are settings. When the settings arrive, settings_begin_job_rows (0450) begins every scheduled job's row, as it did. A log check on a project with no settings finds no record to go on with, and ends.
--    A function called by hand on such a project claims nothing and is told that it may not run: there is no instance for it to work on.
--    A project already migrated and not yet seeded holds the rows its jobs left. They are taken out here, where there are no settings; an instance that has any keeps every row.
-- 2. alerts_page (#2802). Its second step joined the chain of Acts to acts_public. With no statistics, as on a new or a just restored database, the planner takes the chain for a hundred times what it is, computes the
--    view for every Act there is and hashes that. Each Act is now a lateral read by its id, `offset 0` as in 0665 and 0706, in the chain and in the list of what it reached. What is read grows with the page's alerts, never with
--    the instance's history. The answers are the same (supabase/tests/0706-alert-lines-by-id.sql holds what is read, and e2e/0044 the answers).
-- 3. not_barred and spin_places (#1136). A character may hold several bars on one board, and max() skips one with no end, so it was told an end after which it was still barred. While any of them has no end, no end is named:
--    "until a time not yet set", and a null `until`. The bars themselves, and how each ends, are as they were.
--
-- Latest definitions copied: record_job_run 0450, claim_job_run 0650, start_landed_check 0692, alerts_page 0471, not_barred 0138, spin_places 0444. `create or replace` keeps each one's owner and grants; no grant is added.
-- Masks: whether an instance has settings is no player's fact, and nothing here is computed from who owns a character, a class or who reacted.

-- ---- 1. The jobs' records ----

CREATE OR REPLACE FUNCTION public.record_job_run(job text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if job is null or job !~ '^kayfabb-[a-z-]+$' then
    raise exception 'record_job_run: % is not a job name', coalesce(job, 'null') using errcode = '22023';
  end if;
  insert into job_runs as r (job, last_ok_at) select record_job_run.job, now() where exists (select 1 from settings)
  on conflict on constraint job_runs_pkey do update set last_ok_at = now();
end $function$;

CREATE OR REPLACE FUNCTION public.claim_job_run(job text, claim uuid, seconds integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if job is null or job !~ '^kayfabb-[a-z-]+$' then
    raise exception 'claim_job_run: % is not a job name', coalesce(job, 'null') using errcode = '22023';
  end if;
  if claim is null or seconds is null or seconds < 1 then raise exception 'claim_job_run needs a claim and at least a second' using errcode = '22023'; end if;
  insert into job_runs as r (job, claim, claimed_until)
  select claim_job_run.job, claim_job_run.claim, clock_timestamp() + make_interval(secs => claim_job_run.seconds) where exists (select 1 from settings)
  on conflict on constraint job_runs_pkey do update set claim = excluded.claim, claimed_until = excluded.claimed_until
    where r.claimed_until is null or r.claimed_until <= clock_timestamp() or r.claim = excluded.claim;
  return found;
end $function$;

CREATE OR REPLACE FUNCTION public.start_landed_check(newest_acts integer DEFAULT 50000, least_acts integer DEFAULT 20000, least_rows integer DEFAULT 10000, pass_nights integer DEFAULT landed_pass_nights())
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET jit TO 'off'
AS $function$
declare
  began constant timestamptz := clock_timestamp();
begin
  insert into landed_check (one) select true where exists (select 1 from settings) on conflict do nothing;
  update landed_check c set
    run_began = began,
    last_run = began,
    new_at = coalesce(greatest(
      (select r.last_ok_at - interval '2 days' from job_runs r where r.job = 'kayfabb-log-check'),
      (select a.created_at from acts a order by a.created_at desc offset newest_acts - 1 limit 1),
      case when c.run_began is not null then c.new_at end), '-infinity'),  -- where a run that was cut off had come to
    walk_began = coalesce(c.walk_began, began),
    key_began = coalesce(c.key_began, began),
    walk_due = case when landed_nights(c.walk_began, began) >= pass_nights then null
                    else greatest(least_acts, ceil((select t.reltuples from pg_class t where t.oid = 'public.acts'::regclass) / 25)) end,
    key_due = case when landed_nights(c.key_began, began) >= pass_nights then null
                   else greatest(least_rows, ceil((select t.reltuples from pg_class t where t.oid = 'public.landed'::regclass) / 25)) end,
    walk_parts = 0, key_parts = 0, run_mended = 0, left_whats = '{}', left_refs = '{}'
  where c.one;
exception when others then
  raise exception 'the check of the log''s list did not finish (%)', sqlstate using errcode = sqlstate;
end $function$;

delete from job_runs where not exists (select 1 from settings);
delete from landed_check where not exists (select 1 from settings);

-- ---- 2. alerts_page ----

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
  -- Each is looked up by its id: `offset 0` keeps the planner from computing the view for every Act and joining that instead.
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
            FROM chain c CROSS JOIN LATERAL (SELECT y.target_act_id FROM acts_public y WHERE y.id = c.id OFFSET 0) x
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
            FROM ( SELECT DISTINCT c.id FROM chain c) i CROSS JOIN LATERAL (SELECT y.* FROM acts_public y WHERE y.id = i.id OFFSET 0) a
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

-- ---- 3. not_barred and spin_places ----

CREATE OR REPLACE FUNCTION public.not_barred(who uuid, on_board uuid)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  until timestamptz;
begin
  -- No end while any of them has none.
  select case when bool_or(b.expires_at is null) then null else max(b.expires_at) end into until from bars_of(who) b where b.board = on_board;
  if exists (select 1 from bars_of(who) b where b.board = on_board) then
    raise exception '% is barred from posting on % until %',
      (select c.name from characters c where c.id = who), coalesce((select n.name from boards_now n where n.id = on_board), 'this board'),
      coalesce(to_char(date_trunc('minute', until + interval '59.999999 seconds') at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC', 'a time not yet set')
      using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.spin_places(origin uuid, through uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
begin
  perform acting(through);
  return jsonb_build_object(
    'default', (select n.slug from boards_now n where n.id = spin_board(spin_places.origin)),
    'boards', coalesce((
      with bars as (select x.board, case when bool_or(x.expires_at is null) then null else max(x.expires_at) end as until from bars_of(spin_places.through) x group by x.board)
      select jsonb_agg(jsonb_build_object('slug', n.slug, 'name', n.name, 'barred', bs.board is not null,
                                          'until', bs.until) order by n.created_at, n.id)
      from boards_now n left join bars bs on bs.board = n.id
      where not n.is_system and not n.closed), '[]'::jsonb));
end $function$;
