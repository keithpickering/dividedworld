-- profile_page, staged (docs/plans/2026-12-03-cold-reads-plan.md, Task 7; design docs/plans/2026-12-03-cold-reads-design.md, section 3).
--
-- profile_page was one statement: `c` (characters_public), `sid` (stand_in_acts), `acts5` (acts_public twice, once by the character and once by the stand-in's ids, a union), `rv` (class_reveals), `tn` (turns_announced), and a select
-- of twelve parts, one of them a third read of acts_public (`targets`: the Acts the card plays among the five aimed at, and the Acts that announced a Turn). plpgsql keeps one plan for each statement it runs and plans a statement the first
-- time it runs, so a connection's first call planned and kept all of it, whoever the character was: both of the union's reads of acts_public, the third read, and a page for a character that characters_public does not show.
--
-- Measured on 2026-12-03 on Postgres 17.11 (the statement prepared with its argument as a parameter under force_generic_plan, `explain (generic_plan, summary)` of it cut after each group of its parts, a fresh connection each, median of three;
-- the plain and the full fixture of supabase/tests/e2e/cold-shapes.ts, read by another account): the whole statement plans in about 32 ms. The counts (`character_post_counts`, a union of kept tables) are about 11 of them, the acts of the
-- page (`acts5` and its stand-in branch) about 8, the `targets` read about 5, the seasons about 5, and everything else (the character, the profile, the reveals, the Turns, the season, the standing) a millisecond or two each. The reveals and
-- the Turns are read for every character, since only reading them says whether a character has one (a Turn can be named by a tally of The System's, which no Act of the character's own says), and the counts too.
--
-- After it, on the same fixtures, a first call keeps 6.032 MB (6.215 before) for the base case, 5.990 (6.437) where the character has no play aimed at an Act and no Turn (the plain case: the targets read is never planned), and 6.462 (6.645) for the full case,
-- which has plays; a cold first call takes about 52 ms where it took 61 and a warm one is unchanged (about 4 ms). The stand-in's profile plans its ids read only when it is read, and every other character's the read by its own Acts only.
--
-- It is now a few plpgsql steps, each a small statement whose result is held in a variable (a jsonb, or an array of ids; no temporary table, which a stable function may not make and which would remake every plan on the connection).
-- A step that does not run is never planned. The same argument, the same JSON, the same grants, owner, search_path, plan_cache_mode, jit and `stable`.
--
-- The steps, in order:
--   1. The character (characters_public). A character it does not show answers null, as before, and nothing after it is planned.
--   2. The stand-in's newest five (`stand_in_acts`, as 0434 wrote it: null for every other character). It is called for every character alike and answers its rows, or null, from a public fact of the character.
--   3. The Acts of the page, read once from acts_public: for the stand-in, by the ids step 2 named; for any other character, its own newest five. The ids the card plays among them aimed at are kept.
--   4. The reveals (class_reveals) and the Turns (turns_announced), for every character: the Acts that announced the Turns are kept.
--   5. The targets (acts_public), only where a play among the five aimed at an Act or the character has an announced Turn.
--   6. The profile (character_profiles and profile_cosmetics), the counts, the seasons it finished and the settled-at time, the open season; the assembly adds the standing and the unread count.
-- Every branch is on a public fact about the profiled character or what its page holds (it is the stand-in, a play among its newest five aims at an Act, it has an announced Turn). None reads the caller, and the caller's own unread count
-- is read for every caller alike. A profile read by its owner and by a stranger runs the same steps; nothing here is computed from who owns a character, a class or who reacted. Reveals and Turns are public (the Acts that announce them are
-- public Acts), and a character with neither runs the same two statements as one with both.
-- The lists the function gave in no order (the targets) are given an order here (by id); a character's own newest five keep 0434's order (`created_at desc` alone, which acts_character (character, created_at) answers directly), and the stand-in's keep stand_in_acts' order.
--
-- Masks: no branch is on a private fact. Ways out: no state is added. A busy instance: a profile reads five Acts, the reveals and Turns of one character, and the targets of those five and the Turns by lists of ids, an index read each.

CREATE OR REPLACE FUNCTION public.profile_page(in_character uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  -- 1 and 2. the character, and the stand-in's newest five
  v_character jsonb; v_sid uuid[];
  -- 3. the page's Acts, and the Acts the plays among them aimed at
  v_acts jsonb := '[]'; v_aimed uuid[] := '{}';
  -- 4. reveals and Turns
  v_reveals jsonb := '[]'; v_turns jsonb := '[]'; v_turn_acts uuid[] := '{}';
  -- 5. targets
  v_targets jsonb := '[]';
begin
  -- 1. The character.
  select to_jsonb(c.*) into v_character
    from (select x.id, x.name, x.joined, x.staff, x.office, x.warn_points, x.banned_until, x."group"
            from characters_public x where x.id = profile_page.in_character) c;
  if v_character is null then return null; end if;

  -- 2. The stand-in's newest five, null for every other character.
  v_sid := stand_in_acts(profile_page.in_character, ARRAY['post'::text, 'spin'::text, 'card'::text], 0, 5);

  -- 3. The Acts of the page, read once.
  if v_sid is null then
    select coalesce(jsonb_agg(to_jsonb(a.*) order by a.created_at desc), '[]'::jsonb),
           coalesce(array_agg(a.target_act_id) filter (where a.kind = 'card' and a.target_act_id is not null), '{}')
      into v_acts, v_aimed
      from (select x.id, x."character", x.kind, x.thread, x.target_act_id, x.seq, x.created_at, x.payload, x.current_payload, x.edited_at, x.shown_edited_at, x.untaken, x.ends_at,
                   x.hidden, x.any_hidden, x.concealing, x.payload_hidden, x.payload_concealing
              from acts_public x
             where x."character" = profile_page.in_character and x.kind = any (ARRAY['post'::text, 'spin'::text, 'card'::text])
             order by x.created_at desc limit 5) a;
  else
    select coalesce(jsonb_agg(to_jsonb(a.*) order by a.created_at desc, a.id desc), '[]'::jsonb),
           coalesce(array_agg(a.target_act_id) filter (where a.kind = 'card' and a.target_act_id is not null), '{}')
      into v_acts, v_aimed
      from (select x.id, x."character", x.kind, x.thread, x.target_act_id, x.seq, x.created_at, x.payload, x.current_payload, x.edited_at, x.shown_edited_at, x.untaken, x.ends_at,
                   x.hidden, x.any_hidden, x.concealing, x.payload_hidden, x.payload_concealing
              from acts_public x
             where x.id = any (v_sid) and x."character" = profile_page.in_character) a;
  end if;

  -- 4. The reveals and the Turns.
  select coalesce(jsonb_agg(to_jsonb(r.*) order by r.at, ((r.act)::text COLLATE "C")), '[]'::jsonb)
    into v_reveals
    from (select y.act, y."character", y.class, y.at, y.via, y.thread from class_reveals y where y."character" = profile_page.in_character) r;
  select coalesce(jsonb_agg(to_jsonb(t.*) order by t.at, ((t.act)::text COLLATE "C")), '[]'::jsonb),
         coalesce(array_agg(t.act), '{}')
    into v_turns, v_turn_acts
    from (select y.act, y."character", y.at, y.was from turns_announced y where y."character" = profile_page.in_character) t;

  -- 5. The targets: the Acts the plays among the five aimed at and the Acts that announced a Turn.
  if cardinality(v_aimed) > 0 or cardinality(v_turn_acts) > 0 then
    select coalesce(jsonb_agg(to_jsonb(x.*) order by x.id), '[]'::jsonb) into v_targets
      from acts_public x where x.id = any (v_aimed || v_turn_acts);
  end if;

  -- 6. The profile, the counts, the standing, the seasons and the unread count.
  return jsonb_build_object('character', v_character,
    'profile', (select (to_jsonb(p.*) || profile_cosmetics(p."character"))
                  from (select f."character", f.title, f.signature, f.avatar_square, f.avatar_portrait, f.square_frame, f.portrait_frame, f.pip_style, f.pronouns
                          from character_profiles f where f."character" = profile_page.in_character) p),
    'counts', (select to_jsonb(n.*)
                 from (select k."character", k.posts, k.spins, k.cards from character_post_counts k where k."character" = profile_page.in_character) n),
    'standing', standing_place(profile_page.in_character),
    'settled_at', (select s.ends_at from settlements s order by s.ends_at desc limit 1),
    'season', (select to_jsonb(s.*) from current_season s limit 1),
    'reveals', v_reveals, 'turns', v_turns, 'acts', v_acts, 'targets', v_targets,
    'seasons', coalesce((select jsonb_agg(to_jsonb(a.*) order by a.at desc, a.season desc)
                           from (select f.number as season, r.place, r.standing, f.results_at as at
                                   from season_results r join seasons_finished f on f.id = r.season
                                  where r."character" = profile_page.in_character
                                  order by f.results_at desc, f.number desc limit 50) a), '[]'::jsonb),
    'unread', my_alerts_unread());
end
$function$;
