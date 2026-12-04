-- The helpers a screen read reaches keep their plans (docs/plans/2026-12-03-cold-reads-plan.md, Task 2; design docs/plans/2026-12-03-cold-reads-design.md, section 6).
--
-- 0368 made every stable client read `plpgsql` with a generic plan kept for the connection. The reads call helpers, and 64 of those were still `language sql` and not inlined (each has `set search_path`, is
-- `security definer`, reads a table, or holds a sub-select, which are what stop Postgres inlining one): a `language sql` function that is not inlined is planned again by every query that calls it, so a page that
-- calls one pays the planning on every request however well its own statements are kept. supabase/tests/e2e/0028-cold-read-budget.ts now finds them: on a fresh connection it makes each budgeted read's call once and
-- names every `language sql` function in `public` whose `pg_stat_get_xact_function_calls` is above zero (Postgres counts a call only of a function it did not inline; tools/test-sql.mjs sets track_functions = all).
-- Its names for the 17 reads' 32 cases (base, plain and full) are the functions below: 43 from the first run, 7 more (author_veiled, back_closed, ban_ends, card_relief, infraction_relief, lockout_ends, move_expires_at) once the full fixture had a ban and its bar, a lock, a conferGroup move, a back whose time has passed and a search by author, the data that sends banned_until, warn_points, locked_out_until, bars_of, card_held and search_thread_matches into the branches that call them (live_infractions, which they reach too, is inlined and so is not a call), and it fails on any that is neither converted nor listed with a reason, and 14 more, 12 of them (alert_line_refs, bbcode_plain_pct, bbcode_plain_trim, bbcode_plain_u16len, card_cut_at, card_end_written, card_ended, profile_cosmetics, trophy_given_by, trophy_item, trophy_shelf, visit_charges, of which bbcode_plain_trim and bbcode_plain_u16len are in Part 2) and staff_stickies and search_cursor_ok in two cases of their own (board_page on the system board, the only board whose page reads the staff stickies, and a search given a cursor), once the full fixture had characters with profiles, worn gear and a trophy shelf (profile_cosmetics, trophy_shelf, trophy_item and trophy_given_by, which every face on a page runs), the reader's ruling, gift and drew alerts (alert_line_refs), a fall the reader's character took under a visit (visit_charges), plays in force that reach a board, a thread and a character (card_ended, card_cut_at), a live author veil (card_end_written) and a search hit with a link, a video and a quote (bbcode_plain_pct, bbcode_plain_trim, bbcode_plain_u16len); it fails on any that is neither converted nor listed with a reason, so a later helper cannot arrive as `language sql`.
--
-- Part 1 writes each of 60 of them again as `plpgsql`, from its definition in a database with every migration applied (pg_get_functiondef): the same arguments, defaults, return type, volatility, parallel safety, security,
-- cost, rows and settings, and `plan_cache_mode = force_generic_plan` and `jit = off` as 0368 gave the reads (a kept plan is not kept with its JIT output). The owner and the grants are kept by `create or replace`
-- and none is restated. The body is its one statement: `return (...)` where it returned one value (each reads at most one row: an aggregate, a key, or the unique index characters_one_anonymous) and `return query`
-- where it returned a set, with `#variable_conflict use_column` so a name that is both a parameter and a column means the column, as it did in SQL; `$1` and the other positions stay as they were. No planner setting is added
-- (0434 moved play_row to plpgsql for the reason it records: a kept SQL plan named an index that a later statement dropped; a plpgsql plan is made again, so this direction is the safe one).
-- fold_text is immutable and stays so: two trigram indexes (characters_name_trgm, threads_title_trgm) use it, and its body calls a stable function, which is why Postgres never inlined it.
-- version_hidden(uuid, uuid) is already plpgsql and is not rewritten; version_hidden(uuid) is.
-- search_suggest_threads is dropped and made again with the same grants (authenticated and service_role, as 0117 gave): its parameter `board` and its result column `board` are one name in plpgsql, which refuses
-- it, and `create or replace` cannot rename a parameter, so the parameter is `in_board`. Every caller passes it by position (search_suggest, 0368), and nothing depends on it in the catalog.
--
-- Part 2 does the other thing section 6 allows, for the four helpers that are one immutable expression with no table read and no argument used twice that a caller passes expensive (post_kind, card_row_sign, and bbcode_plain_trim and bbcode_plain_u16len, which only the bbcode parser's own variables are passed to): their
-- `set search_path` is removed, which is what stopped Postgres inlining them, so each is the expression in its caller's plan and no call (explain (verbose) of a caller shows it). Every name in their bodies is an operator
-- or a function of pg_catalog, which is searched first on any search_path, so none needs a schema in front of it. Their volatility is kept: views depend on post_kind and card_row_sign (my_cards_ended, my_posts_written_on), and no policy, index or
-- generated column does of any of the four. shown_payload and span_interval are the same kind of expression and were tried the same way, but Postgres still does not inline them where their callers (acts_public, alerts_page) pass an
-- argument they use more than once that costs more than a few operators (a function call, setting('presenceWindow')), so the helper check still named them; they are in Part 1, immutable as before.
--
-- The trade: a connection that has run these reads holds the kept plans of the helpers as well, so the cold budgets in 0028 rise: by 0.4 to 1.9 MB a page on the base, plain and full cases as they were measured (thread_page's full case the most), and by more on the full cases once the full fixture was made to reach these helpers' branches (search_threads' 2.3 MB, alerts_page's 1.8, board_page's 1.4 and thread_page's 1.3 more), which is part the fixture (the page now holds profiles, gear, trophies, alerts, an effect on the board, a search hit with markup) and part the kept plans of the helpers that data runs. Two more effects of the form: `return query` fills a
-- set-returning helper's rows before its caller reads them, where a SQL function streamed them (bars_of, which barred and not_barred ask under `exists`: a few rows for each character, small); and
-- search_suggest_threads' arguments are named differently (`in_board`, above), which changes what a call by name means, with no caller by name in the repository or the web.
--
-- Masks: no function reads or answers anything it did not; a security definer function is still one with the same search_path. Ways out: no state is added. A busy instance: the plans are made once for each connection,
-- and each helper's statement is the one it ran.

-- ---- 1. Written again as plpgsql ----

CREATE OR REPLACE FUNCTION public.act_forged(p jsonb)
 RETURNS uuid[]
 LANGUAGE plpgsql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce((select array_agg(lower(x.v)::uuid order by x.o) from jsonb_array_elements_text(case when jsonb_typeof(p -> 'forged') = 'array' then p -> 'forged' else '[]'::jsonb end) with ordinality x (v, o)
                     where x.v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'), '{}'::uuid[])
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.act_projection(written uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select to_jsonb(a) from acts_public a where a.id = written
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.alerts_news(before timestamp with time zone, most integer)
 RETURNS SETOF alert_row
 LANGUAGE plpgsql
 STABLE
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  with
    floor_at as (
      select coalesce((select x.created_at from acts x where x.kind = 'update' and x.created_at < $1 order by x.created_at desc offset greatest($2, 1) - 1 limit 1), '-infinity'::timestamptz) as at
    ),
    updates_news as (
      select 'update'::text as kind, null::text as sub, a.id as act, null::uuid as character, a.created_at as at, a.thread, c.name, a.payload ->> 'title' as title, null::integer as count
      from acts a join characters c on c.id = a.character
      where a.kind = 'update' and a.created_at < $1 and a.created_at >= (select at from floor_at)
    ),
    season as (
      select 'seasonNews'::text as kind, n.kind as sub, n.act, null::uuid as character, n.at, n.thread, n.name, null::text as title, n.count
      from season_news($1, greatest($2, 1)) n
    )
    select * from updates_news union all select * from season;
end
$function$;

CREATE OR REPLACE FUNCTION public.alerts_news_unread(seen timestamp with time zone)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select (select count(*) from (select 1 from acts a where a.kind = 'update' and a.created_at > $1 limit 10) u)::integer
         + (select count(*) from (select 1 from news_landed n where n.landed_at > $1 limit 10) r)::integer
         + (select count(*) from (select 1 from seasons s where s.results_at > $1 limit 10) q)::integer
         + (select count(*) from (
             select 1 from season_boss_changes h where h.landed_at > $1
             union all
             select 1 from season_boss_changes h where h.landed_at > $1 and h.outgoing is not null
             limit 10) b)::integer
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.ballot_secret(poll uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce((select (p.payload ->> 'secret')::boolean from acts p where p.id = ballot_secret.poll and p.kind = 'poll'), false)
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.banned_until(who uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select max(e.ends)
    from acts b
    cross join lateral (select ban_ends(b.id) as ends) e
    where b.kind = 'ban' and b.payload ->> 'character' = who::text and e.ends > now()
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.bars_of(in_character uuid)
 RETURNS TABLE(board uuid, move_act uuid, "group" text, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  select (a.payload #>> '{params,board}')::uuid, o.move_act, a.payload #>> '{params,group}', move_expires_at(o.move_act)
    from acts a join open_moves o on o.move_act = a.id
    where a.kind = 'move' and a.payload ->> 'kind' = 'conferGroup' and a.payload #>> '{params,character}' = in_character::text
      and a.payload #> '{params,board}' is not null and jsonb_typeof(a.payload #> '{params,board}') = 'string'
      and coalesce(move_expires_at(o.move_act) > now(), true);
end
$function$;

CREATE OR REPLACE FUNCTION public.bbcode_plain(body text, forged uuid[] DEFAULT '{}'::uuid[])
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select w.plain from bbcode_walk(body, null, forged) w
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.board_card_ids(in_thread uuid, in_page integer, in_first integer, in_end integer)
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  select x.id
    from acts x
    where x.thread = in_thread and x.kind = 'card' and x.payload ->> 'reach' = 'board' and not (x.payload ? 'caught')
      and (in_page = 1 or x.created_at >= (select f.created_at from acts f where f.thread = in_thread and f.seq = in_first))
      and x.created_at < coalesce((select n.created_at from acts n where n.thread = in_thread and n.seq = in_end + 1), 'infinity'::timestamptz)
    order by x.created_at, x.id
    limit 100;
end
$function$;

CREATE OR REPLACE FUNCTION public.board_page_ids(in_board uuid, in_offset integer, in_limit integer)
 RETURNS TABLE(id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER ROWS 20
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  select t.id
    from threads t
    where t.board = in_board
      and t.id is distinct from (select (u.value #>> '{}')::uuid from settings u where u.key = 'updatesThread')
      and not exists (select 1 from unlisted_threads x where x.thread = t.id)
    order by t.last_at desc
    offset in_offset
    limit in_limit;
end
$function$;

CREATE OR REPLACE FUNCTION public.board_stubs(in_board uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce(jsonb_agg(jsonb_build_object('id', s.thread, 'title', s.title, 'moved_to', s.board, 'moved_to_slug', n.slug, 'moved_to_name', n.name, 'moved_at', s.left_at)
                             order by s.left_at desc, s.thread), '[]'::jsonb)
    from (
      select * from (
        select distinct on (d.thread) d.thread, d.left_at, t.title, t.board
        from thread_departures d
        join threads t on t.id = d.thread
        where d.from_board = in_board and d.left_at >= now() - moved_stub_days() * interval '1 day' and t.board <> in_board
          and not exists (select 1 from acts e where e.kind = 'move_end' and e.target_act_id = d.act and e.payload ->> 'why' in ('reversed', 'overturned'))
        order by d.thread, d.left_at desc
      ) latest
      order by left_at desc, thread
      limit 50
    ) s
    join boards_now n on n.id = s.board
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.boss_roster()
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  with listed as (
      select r.key, r.ord from jsonb_array_elements_text(coalesce((select s.value from settings s where s.key = 'bossRoster' and jsonb_typeof(s.value) = 'array'), '[]'::jsonb)) with ordinality r(key, ord)
    ), personas as (
      select c.staff, coalesce(l.ord, 1000000) as ord from characters c
      join staff_office_now o on o.staff = c.staff left join listed l on l.key = c.staff
      where c.retired_at is null and o.office <> 'benched'
        and coalesce((select x.office from staff_offices x where x.staff = c.staff order by x.id desc limit 1), 'member') <> 'benched'
    )
    select coalesce(array_agg(p.staff order by p.ord, p.staff), '{}') from personas p
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.card_held(who uuid, card text)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select (coalesce(sum(card_row_sign(l.kind, l.act, l.pack)), 0)
            + (select count(*) from face_down f
               where f.account = card_held.who and f.card = card_held.card and f.ends_at <= now() and not back_closed(f.play)
                 and not exists (select 1 from card_ledger m where m.kind in ('renamedOut', 'withdrawn') and m.act = f.play)))::integer
    from card_ledger l where l.account = card_held.who and l.card = card_held.card
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.cosmetic_log_rows(in_before timestamp with time zone DEFAULT NULL::timestamp with time zone, most integer DEFAULT 200)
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
    from trophy_awards a join trophy_kinds k on k.key = a.trophy join characters o on o.id = a.character
    where o.owner = auth.uid() and (a.at <= coalesce(in_before, 'infinity'))
     order by a.at desc, a.id::text limit least(greatest(most, 0), 1000))
    union all
    (select 'reversed', a.id::text, r.at, a.character, null, null, null, null,
           a.trophy, k.name, null, null, null, null, null, null
    from trophy_reversals r join trophy_awards a on a.id = r.award join trophy_kinds k on k.key = a.trophy join characters o on o.id = a.character
    where o.owner = auth.uid() and (r.at <= coalesce(in_before, 'infinity'))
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
    join characters o on o.id = p.character
    where o.owner = auth.uid() and (n.at <= coalesce(in_before, 'infinity')) and p.character <> n.character
      and n.trophy in (select a.trophy from trophy_awards a join characters c on c.id = a.character where c.owner = auth.uid())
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
    join characters o on o.id = h.character
    where o.owner = auth.uid() and (rv.at <= coalesce(in_before, 'infinity')) and h.character <> x.character
      and x.trophy in (select a.trophy from trophy_awards a join characters c on c.id = a.character where c.owner = auth.uid())
      and not exists (select 1 from trophy_awards z
                      where z.trophy = x.trophy and z.id <> x.id and (z.at, z.id) > (x.at, x.id) and z.at <= rv.at and not exists (select 1 from trophy_reversals r where r.award = z.id and r.at <= rv.at))
     order by rv.at desc, x.id::text limit least(greatest(most, 0), 1000))
    ) u order by u.at desc, u.kind, u.id limit least(greatest(most, 0), 1000);
end
$function$;

CREATE OR REPLACE FUNCTION public.fall_spent(play uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select exists (select 1 from acts i where i.kind = 'infraction' and i.payload ? 'fall_play' and i.payload ->> 'fall_play' = play::text)
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.fold_text(t text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE PARALLEL SAFE
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, t))
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.hidden_refs(v uuid)
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce(array_agg(r.quoted order by r.quoted), '{}'::uuid[]) from quote_refs r
    where r.act = v and quote_hidden(r.quoted) and r.quoted <> all (act_forged((select x.payload from acts x where x.id = v)))
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.locked_out_until(who uuid, in_thread uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select max(e.ends)
    from acts s
    cross join lateral (select lockout_ends(s.id) as ends) e
    where s.kind = 'spring' and s.payload ->> 'did' = 'lockedOut' and s.thread = in_thread and s.payload ->> 'locks' = who::text and e.ends > now()
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.outcome_page_rows(posts uuid[])
 RETURNS TABLE(visit_act uuid, post_act uuid, kind text, at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  select o.visit_act, o.post_act, o.kind, o.at from outcome_posts o where o.post_act = any (outcome_page_rows.posts) and o.visit_act is not null
      and exists (select 1 from acts_public v where v.id = o.visit_act and v.kind = 'visit');
end
$function$;

CREATE OR REPLACE FUNCTION public.play_rider_ids(plays uuid[])
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER ROWS 4
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  select a.id from acts a where a.kind = 'spring' and (a.payload ->> 'set') = any (play_rider_ids.plays::text[])
    union all
    select a.id from acts a where a.kind = 'take_back' and (a.payload ->> 'set') = any (play_rider_ids.plays::text[]);
end
$function$;

CREATE OR REPLACE FUNCTION public.post_current_version(post uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select post_version(post_current_version.post)
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.post_kind_counts(posts uuid[])
 RETURNS TABLE(post uuid, card text, plays integer, took integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER ROWS 8
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  select k.post, nullif(k.kind, ''), k.plays, k.took from post_kinds k where k.post = any (post_kind_counts.posts);
end
$function$;

CREATE OR REPLACE FUNCTION public.post_play_ids(posts uuid[])
 RETURNS TABLE(post uuid, play uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER ROWS 16
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  select p.post, p.play from play_post p where p.post = any (post_play_ids.posts) and p.over_at is null and p.ends_at is null
    union
    select p.post, p.play from play_post p where p.post = any (post_play_ids.posts) and p.over_at is null and p.ends_at > now()
    union
    select p.post, p.play from play_post p where p.post = any (post_play_ids.posts) and p.lock_until > now()
    union
    select k.post, n.play from post_kinds k
      cross join lateral (select p.play from play_post p where p.post = k.post and p.kind = k.kind and (p.kind <> '' or p.sprung) order by p.played_at desc, p.play desc limit 1) n
    where k.post = any (post_play_ids.posts)
    union
    select k.post, d.play from post_kinds k
      cross join lateral (select p.play from play_post p where p.post = k.post and p.kind = k.kind and (p.kind <> '' or p.sprung) order by p.drawn desc, p.played_at desc, p.play desc limit 1) d
    where k.post = any (post_play_ids.posts);
end
$function$;

CREATE OR REPLACE FUNCTION public.post_rewind_plays(posts uuid[])
 RETURNS TABLE(post uuid, play uuid, played_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER ROWS 4
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  select p.post, p.play, p.played_at from play_post p join card_kinds ck on ck.key = p.kind and ck.rewind is not null
    where p.post = any (post_rewind_plays.posts) and p.over_at is null and p.ends_at is null and p.reach = 'post'
    union all
    select p.post, p.play, p.played_at from play_post p join card_kinds ck on ck.key = p.kind and ck.rewind is not null
    where p.post = any (post_rewind_plays.posts) and p.over_at is null and p.ends_at > now() and p.reach = 'post';
end
$function$;

CREATE OR REPLACE FUNCTION public.post_version(post uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce((select x.id from acts x where x.kind = 'edit' and x.target_act_id = post order by x.created_at desc, x.id desc limit 1), post)
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.public_payload(p jsonb, hidden boolean, v uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select case when hidden or p is null or jsonb_typeof(p -> 'body') is distinct from 'string' then shown_payload(p, hidden, false, true, null)
                else (select shown_payload(p, false, c.refs, c.ready, c.body) from conceal_layer(v) c) end
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.quote_hidden(q uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select exists (select 1 from conduct_decisions x where x.post = q and x.outcome in ('hide', 'hideUntilEdited', 'unhide', 'approve'))
       and (version_hidden(q, q) or exists (select 1 from acts e where e.kind = 'edit' and e.target_act_id = q and version_hidden(e.id, q)))
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.search_lang()
 RETURNS regconfig
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce((select (s.value #>> '{}')::regconfig from settings s where s.key = 'searchLanguage'), 'simple'::regconfig)
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.search_post_cards(act uuid)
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
  select coalesce((
      select jsonb_agg(l.card order by l.created_at, l.id)
      from (select o.payload ->> 'card' as card, o.created_at, o.id from acts_public o
            where o.kind in ('card', 'spring') and o.target_act_id = $1 and coalesce(o.payload ->> 'reach', 'post') = 'post'
              and not exists (select 1 from acts_public e where e.kind in ('card_end', 'open_gift') and e.target_act_id = o.id)
            order by o.created_at, o.id limit 8) l), '[]'::jsonb)
  );
end
$function$;

-- pg_trgm's settings are known to Postgres only once its library is loaded in this session; until then
-- `set "pg_trgm.word_similarity_threshold"` below is a placeholder, which Supabase's postgres, not a superuser, may not
-- attach to a function (issue #1437; tools/check-extension-settings.mjs). A call of one of its functions loads it.
select extensions.word_similarity('a', 'b');

drop function public.search_suggest_threads(text, uuid, boolean, integer);

CREATE FUNCTION public.search_suggest_threads(prefix text, in_board uuid, exclude_system boolean, most integer)
 RETURNS TABLE(id uuid, title text, board uuid)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET "pg_trgm.word_similarity_threshold" TO '0.3'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  with p as materialized (
      select fold_text(btrim(coalesce($1, ''))) as fp,
             replace(replace(replace(fold_text(btrim(coalesce($1, ''))), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat
    )
    select h.id, h.title, h.board
    from (
      (select t.id, t.title, t.board
       from threads t join boards bb on bb.id = t.board
       where (select p.fp from p) <> ''
         and (fold_text(t.title) like (select p.pat from p) or (select p.fp from p) operator(extensions.<%) fold_text(t.title))
         and t.id is distinct from search_updates_thread()
         and ($2 is null or t.board = $2)
         and (not coalesce($3, false) or not bb.is_system)
       order by extensions.word_similarity((select p.fp from p), fold_text(t.title)) desc, t.last_at desc nulls last, t.id desc
       limit $4)
      union all
      (select t.id, t.title, t.board
       from threads t join boards bb on bb.id = t.board
       where (select p.fp from p) = ''
         and t.id is distinct from search_updates_thread()
         and ($2 is null or t.board = $2)
         and (not coalesce($3, false) or not bb.is_system)
       order by t.last_at desc nulls last, t.id desc
       limit $4)
    ) h;
end
$function$;

revoke all on function public.search_suggest_threads(text, uuid, boolean, integer) from public, anon;
grant execute on function public.search_suggest_threads(text, uuid, boolean, integer) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.search_thread_matches(thread uuid, tsq tsquery, author uuid, from_at timestamp with time zone, to_at timestamp with time zone, titles_only boolean)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select count(*) from (
      select 1 from post_search p2
      where p2.thread = $1
        and ($2 is null or p2.words @@ $2)
        and (not coalesce($6, false) or $2 is null or ts_filter(p2.words, '{a}') @@ $2)
        and ($3 is null or case when $3 is not distinct from stand_in() then author_veiled(p2.act) else p2."character" = $3 and not author_veiled(p2.act) end)
        and p2.created_at >= coalesce($4, '-infinity') and p2.created_at < coalesce($5, 'infinity')
        and (not coalesce($6, false) or exists (select 1 from acts_public f where f.id = p2.act and f.seq = 1))
      limit 101) z
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.search_updates_thread()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select (u.value #>> '{}')::uuid from settings u where u.key = 'updatesThread'
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.settled_ids(who uuid, lo bigint, hi bigint, after timestamp with time zone, before timestamp with time zone, most integer)
 RETURNS TABLE(id bigint, n integer)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  select u.id, max(u.n)::integer from (
      (select l.settlement as id, count(distinct l.character) as n from ledger l
       where l.account = who and l.settlement >= lo and l.settlement <= hi
         and (select s.applied_at > after and s.applied_at < before from settlements s where s.id = l.settlement)
       group by l.settlement order by l.settlement desc limit most)
      union all
      (select e.settlement, 0 from wallet_events e
       where e.account = who and e.kind = 'crowd' and e.settlement >= lo and e.settlement <= hi
         and (select s.applied_at > after and s.applied_at < before from settlements s where s.id = e.settlement)
       group by e.settlement order by e.settlement desc limit most)
    ) u group by u.id order by u.id desc limit most;
end
$function$;

CREATE OR REPLACE FUNCTION public.shown_author(act uuid, "character" uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select case when exists (select 1 from post_veils_live v where v.post = shown_author.act and v.veil = 'author') then stand_in() else shown_author."character" end
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.shown_payload(p jsonb, hidden boolean, refs boolean, ready boolean, layer text)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select case
      when p is null or jsonb_typeof(p -> 'body') is distinct from 'string' then p
      when hidden then jsonb_set(p, '{body}', 'null'::jsonb)
      when not refs then p
      when ready then jsonb_set(p, '{body}', to_jsonb(layer))
      else jsonb_set(p, '{body}', 'null'::jsonb)
    end
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.span_interval(span jsonb)
 RETURNS interval
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select (span ->> 'count')::integer * case span ->> 'unit' when 'minute' then interval '1 minute' when 'hour' then interval '1 hour' when 'day' then interval '1 day'
      when 'week' then interval '1 week' when 'month' then interval '1 month' end
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.stand_in()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select c.id from characters c where c.staff_kind = 'anonymous'
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.standings_season()
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce((select id from seasons where ends_at is null), (select id from seasons order by starts_at desc limit 1))
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.suggest_characters(prefix text, most integer)
 RETURNS TABLE(id uuid, name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET "pg_trgm.word_similarity_threshold" TO '0.3'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  with p as materialized (
      select fold_text(btrim(coalesce($1, ''))) as fp,
             replace(replace(replace(fold_text(btrim(coalesce($1, ''))), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat
    )
    select c.id, c.name
    from characters c
    where c.debuted_at is not null and (select p.fp from p) <> ''
      and (fold_text(c.name) like (select p.pat from p) or (select p.fp from p) operator(extensions.<%) fold_text(c.name))
    order by extensions.word_similarity((select p.fp from p), fold_text(c.name)) desc, c.name, c.id
    limit $2;
end
$function$;

CREATE OR REPLACE FUNCTION public.version_hidden(w uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select a.kind in ('post', 'edit') and version_hidden(a.id, case when a.kind = 'edit' then a.target_act_id else a.id end)
    from acts a where a.id = w
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.warn_points(who uuid)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce(sum(l.left_over), 0)::integer from live_infractions(who) l
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.author_veiled(act uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select exists (select 1 from post_veils_live v where v.post = author_veiled.act and v.veil = 'author')
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.back_closed(play uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select (select s.id from acts s where s.kind = 'spring' and (s.payload ->> 'set') = back_closed.play::text limit 1) is not null
        or (select tb.id from acts tb where tb.kind = 'take_back' and (tb.payload ->> 'set') = back_closed.play::text limit 1) is not null
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.ban_ends(ban uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select least(e.ends, l.lifted_at)
    from acts b
    cross join lateral (
      select coalesce((select (r.payload ->> 'until')::timestamptz from acts a join acts r on r.kind = 'appeal_ruling' and r.target_act_id = a.id
                       where a.kind = 'appeal' and a.target_act_id = b.id and r.payload ? 'until' order by r.created_at desc, r.id desc limit 1),
                      (b.payload ->> 'until')::timestamptz) as ends
    ) e
    cross join lateral (
      select min(k.created_at) as lifted_at from ban_lifts x join acts k on k.id = x.play where x.ban = b.id and not card_ended(k.id)
    ) l
    where b.id = ban_ends.ban and b.kind = 'ban'
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.card_relief(infraction uuid)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce(sum(w.points), 0)::integer from warn_reliefs w where w.infraction = card_relief.infraction and not card_ended(w.play)
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.infraction_relief(infraction uuid)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce(max(greatest(0, -(r.payload ->> 'points_delta')::integer)), 0)::integer
    from acts a join acts r on r.kind = 'appeal_ruling' and r.target_act_id = a.id
    where a.kind = 'appeal' and a.target_act_id = infraction_relief.infraction
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.lockout_ends(spring uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select least((s.payload ->> 'until')::timestamptz, (select min(e.created_at) from acts e where e.kind = 'card_end' and e.target_act_id = s.id))
    from acts s
    where s.id = lockout_ends.spring and s.kind = 'spring' and s.payload ->> 'did' = 'lockedOut'
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.move_expires_at(in_move uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce(
      (select (r.payload ->> 'until')::timestamptz from acts a join acts r on r.kind = 'appeal_ruling' and r.target_act_id = a.id
       where a.kind = 'appeal' and a.target_act_id = m.id and r.payload ? 'until' order by r.created_at desc, r.id desc limit 1),
      (m.payload ->> 'expires_at')::timestamptz)
    from acts m where m.id = in_move and m.kind = 'move'
  );
end
$function$;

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

CREATE OR REPLACE FUNCTION public.bbcode_plain_pct(s text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce(string_agg(
           case when m[1] ~ '^%' then
                  case when substr(m[1], 2, 2) ~ '^[0-7][0-9a-fA-F]$' and substr(m[1], 2, 2) <> '00' then chr(('x' || substr(m[1], 2, 2))::bit(8)::int) else '~' end
                else m[1] end, '' order by o), '')
  from regexp_matches(replace(s, '+', ' '), '(%[0-9A-Fa-f]{2}|[^%]|%)', 'g') with ordinality as r (m, o)
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.card_cut_at(play uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select min(c.created_at) from acts c
  where c.kind = 'card' and (c.payload -> 'cut' ->> 'play') = card_cut_at.play::text
    and not exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = c.id)
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.card_end_written(play uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET enable_seqscan TO 'off'
 SET enable_bitmapscan TO 'off'
 SET enable_sort TO 'off'
 SET enable_incremental_sort TO 'off'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  -- a scalar subquery, not `exists`: Postgres drops an EXISTS subquery's ORDER BY and LIMIT, and with them the order that makes the other paths cost a sort
  select (select e.id from acts e where e.kind = 'card_end' and e.target_act_id between card_end_written.play and card_end_written.play order by e.target_act_id limit 1) is not null
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.card_ended(play uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select exists (select 1 from acts e where e.kind in ('card_end', 'open_gift') and e.target_act_id = card_ended.play)
      or exists (select 1 from card_write_refunds r where r.play = card_ended.play)
      or exists (select 1 from acts c where c.kind = 'card' and c.payload ? 'pierce' and (c.payload #>> '{pierce,by}') = card_ended.play::text)
      or card_cut_at(card_ended.play) is not null
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.profile_cosmetics(of_character uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select case when exists (select 1 from characters_public c where c.id = of_character)
                or exists (select 1 from characters c where c.id = of_character and c.owner = auth.uid()) then
    jsonb_build_object(
      'portrait_tallness', (select p.portrait_tallness from character_profiles p where p.character = of_character),
      'outfit', coalesce((select jsonb_agg(jsonb_build_object('gear', w.gear, 'x', w.x, 'y', w.y, 'w', w.w, 'turn', w.turn, 'view', w.view, 'layer', w.layer) order by w.layer)
                          from gear_worn w where w.character = of_character), '[]'::jsonb),
      'trophies', trophy_shelf(of_character))
  else jsonb_build_object('portrait_tallness', null, 'outfit', '[]'::jsonb, 'trophies', '[]'::jsonb) end
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.trophy_given_by(a trophy_awards)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select case a."by" when 'season' then 'the season' when 'demand' then 'a met demand' when 'admin' then 'an admin'
           else coalesce((select c.name || ', the Boss' from acts x join characters c on c.id = x.character where x.id = a.act), 'the Boss') end
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.trophy_item(a trophy_awards)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select jsonb_build_object('award', a.id, 'trophy', a.trophy, 'name', k.name, 'line', coalesce(a.line, k.line), 'art', k.art, 'belt', k.belt, 'at', a.at,
    'by', trophy_given_by(a),
    'season', (select s.number from seasons s where s.id = a.season),
    'move', (select jsonb_build_object('act', x.id, 'thread', x.thread, 'seq', x.seq) from acts_public x where x.id = a.act and x.kind = 'move'),
    'shown', exists (select 1 from trophies_shown s where s.award = a.id),
    'held', case when k.belt then a.id = (select x.id from trophy_awards x where x.trophy = a.trophy
                                            and not exists (select 1 from trophy_reversals r where r.award = x.id)
                                          order by x.at desc, x.id desc limit 1) end)
  from trophy_kinds k where k.key = a.trophy
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.trophy_shelf(of_character uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce(jsonb_agg(q.item order by q.grp, q.ord, q.at desc), '[]'::jsonb)
  from (
    select trophy_item(a) as item, 0 as grp, s.position as ord, a.at
    from trophies_shown s join trophy_awards a on a.id = s.award
    where s.character = of_character and not exists (select 1 from trophy_reversals r where r.award = a.id)
    union all
    select i.item, 1, 0, a.at
    from trophy_awards a join trophy_kinds k on k.key = a.trophy and k.belt, lateral (select trophy_item(a) as item) i
    where a.character = of_character and not exists (select 1 from trophy_reversals r where r.award = a.id)
      and (i.item ->> 'held')::boolean and not exists (select 1 from trophies_shown s where s.award = a.id)
  ) q
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.visit_charges(visit uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce(jsonb_agg(x.c order by x.k, x.n), '[]'::jsonb)
  from (
    select e.c, 0 as k, e.n from acts v, jsonb_array_elements(v.payload -> 'charges') with ordinality e(c, n) where v.id = visit and v.kind = 'visit'
    union all
    select j.payload -> 'charge', 1, row_number() over (order by j.created_at, j.id) from acts j where j.kind = 'visit_join' and j.target_act_id = visit
  ) x
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.staff_stickies(in_board uuid)
 RETURNS TABLE(thread uuid, pinned_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 ROWS 5
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  select p.thread, p.at
  from staff_pin_events p
  join threads t on t.id = p.thread and t.board = in_board
  where p.season = (select x.id from seasons x where x.ends_at is null) and p.event = 'pinned'
    and not exists (select 1 from staff_pin_events q where q.season = p.season and q.thread = p.thread and q.id > p.id)
  order by p.at, p.id;
end
$function$;

CREATE OR REPLACE FUNCTION public.search_cursor_ok(c jsonb, relevance boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce(jsonb_typeof(c) = 'object' and jsonb_typeof(c -> 'at') = 'string' and (c ->> 'at') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9:.]+(Z|[+-][0-9:]+)?$'
                  and jsonb_typeof(c -> 'act') = 'string' and (c ->> 'act') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                  and case when coalesce(relevance, false) then jsonb_typeof(c -> 'rank') = 'number'
                           else not (c ? 'rank') or jsonb_typeof(c -> 'rank') = 'number' end
                  and search_cursor_cast(c), false)
  );
end
$function$;

-- ---- 2. Inlinable: the same expression, with no setting to stop Postgres inlining it ----

create or replace function public.card_row_sign(kind text, act uuid, pack uuid)
 returns integer
 language sql
 immutable
as $function$
  select case when kind in ('bought', 'pulled', 'caught', 'returned', 'found', 'renamedIn', 'given') then 1
              when kind = 'played' or (kind in ('renamedOut', 'withdrawn') and act is null and pack is null) then -1
              else 0 end
$function$;

create or replace function public.post_kind(kind text)
 returns boolean
 language sql
 immutable
as $function$
  select kind in ('post', 'spin')
$function$;

create or replace function public.bbcode_plain_trim(t text)
 returns text
 language sql
 immutable parallel safe
as $function$
  select regexp_replace(t, '^[\u0009-\u000d    -     　﻿]+|[\u0009-\u000d    -     　﻿]+$', '', 'g')
$function$;

create or replace function public.bbcode_plain_u16len(t text)
 returns integer
 language sql
 immutable parallel safe
as $function$
  select length(t) + length(regexp_replace(t, '[^\U00010000-\U0010FFFF]', '', 'g'))
$function$;
