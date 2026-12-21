-- Pool chains (docs/plans/2026-12-21-staff-loop-plan.md, Task 1; design docs/plans/2026-12-21-staff-loop-design.md, sections 1 to 3): how deep a run of staff posts a post ends, and the player nobody has answered, read for the
-- back-off, the re-aim and the pull of a chain.
--
--   pool_chains(acts)    for each distinct id among the first 200 of `acts` that names a post (an Act of kind post, or a thread's first Act, a spin's included): {act, thread, depth, authors, reaim}. A staff post is a post of a character with a staff
--                        key whose staff_kind is 'persona', not under a live author veil (tested as pool_waiting_rows tests one, 0420). depth is 0 for a post that is not a staff post, else 1 plus one for each further staff post met by following
--                        target_act_id inside the same thread, stopping at a post that is not a staff post, at no target, at a target in another thread, or at 12; authors are those posts' staff keys, each once, in the order met.
--                        reaim is null at depth 0, else the newest post of the thread written after the post (later by (created_at, id), the order the pool's other reads use) by a character with no staff key, not under a live author veil, and that no staff post answers; null where none.
--                        An id that names no post is left out; an empty or null list returns []. Stable, security definer, search_path public, pg_temp as the pool's other reads set it; execute is the service role's alone, as pool_waiting's is.
--   setting_pool         (0495's text) also accepts `backoff`, an object of exactly `keep`, a number above 0 and at most 1 (a refusal names backoff), and `strengths.chain`, a whole number of at least 1. A row without either is still accepted,
--                        and a strengths key that is no trigger is still refused.
--   pool_spends.trigger  (0089's check, the newest: no later migration replaces it) accepts 'chain' beside the nine values it accepts today.
--
-- Latest definitions copied: setting_pool (0495_staff_pitches.sql, the newest: 0085, 0415, 0421 and 0495 define it, and no later one); the check on pool_spends.trigger (0089_pool_spends.sql). The replaced function keeps its search_path and its revoked grants (create or replace).
-- Masks: nothing here reads who owns a character, a class or who reacted. A staff persona's key and the thread are public; a post under a live author veil is judged by the post alone (post_veil_cover joined to post_veils_live), never by who wrote it, so a
--   veiled post gets the same answer from every author, and it is treated as no one's: it ends a chain and is never a re-aim. The answer is computed from public Acts only and is one object for each post asked, whoever the asker is.
-- Ways out: no state is added that a player, a character or a post can be put in. A function that reads, a setting check that accepts two more things and a spend trigger that may now say 'chain'.
-- A busy instance: the walk is at most 12 rows of acts by primary key for each asked post, and at most 200 posts are asked, so at most 2,400 probes of acts_pkey and as many of characters_pkey however long the thread. The re-aim reads the
--   thread's posts newest first (kind = 'post' implies the index's predicate), ordered (created_at, id), through acts_patrol_posts (thread, created_at desc, id desc) where kind in ('post', 'spin') (0110); no index is added. Its lower bound is the asked post's own (created_at, id), so it
--   reads no row from before the post, and the index holds no card, ballot, visit or other non-post Act, so those are never read however many follow the post. It stops at the first row that qualifies. The rows it passes are later posts that do not
--   qualify: a staff persona's post, a post under a live author veil, or a post a staff post answers (one probe of acts_target each). What no constant bounds: a run of later posts that are all of those, which is as long as the staff's
--   posts, the veils and the answered posts are in that thread after the asked post, and when none qualifies the scan reads that whole run; a thread's many players' posts never lengthen it, because the newest unanswered one ends it. A veil is one probe of
--   post_veil_cover's key for each post looked at.
-- The tests that drive it red are supabase/tests/0502-pool-chains.acceptance.sql and supabase/tests/0502-pool-chains.sql.

create function pool_chains(acts uuid[]) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with recursive ids as (
    select distinct x as id from unnest(pool_chains.acts[1:200]) x where x is not null
  ),
  -- The asked ids that name a post.
  asked as (
    select a.id, a.thread, a.created_at from ids join acts a on a.id = ids.id where a.kind = 'post' or a.seq = 1
  ),
  -- The walk: the staff post asked, then the staff post it answers, and so on inside the thread, 12 posts at most.
  walk(root, n, thread, staff, target) as (
    select s.id, 1, a.thread, c.staff, a.target_act_id
    from asked s join acts a on a.id = s.id join characters c on c.id = a.character
    where c.staff is not null and c.staff_kind = 'persona'
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = a.id)
    union all
    select w.root, w.n + 1, b.thread, c.staff, b.target_act_id
    from walk w join acts b on b.id = w.target and b.thread = w.thread and (b.kind = 'post' or b.seq = 1)
    join characters c on c.id = b.character
    where w.n < 12 and c.staff is not null and c.staff_kind = 'persona'
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = b.id)
  ),
  met as (select root, staff, min(n) as first_n from walk group by root, staff),
  chains as (
    select m.root, (select max(w.n) from walk w where w.root = m.root) as depth,
           jsonb_agg(m.staff order by m.first_n) as authors
    from met m group by m.root
  )
  select coalesce(jsonb_agg(jsonb_build_object('act', s.id, 'thread', s.thread, 'depth', coalesce(h.depth, 0), 'authors', coalesce(h.authors, '[]'::jsonb), 'reaim', r.id)), '[]'::jsonb)
  from asked s
  left join chains h on h.root = s.id
  left join lateral (
    -- The newest later post of a player (no staff key), not veiled, that no staff post answers. Newest first by (created_at, id) through acts_patrol_posts (posts and spins only), the first row that qualifies ends the read.
    select x.id from acts x join characters xc on xc.id = x.character and xc.staff is null
    where h.depth > 0 and x.thread = s.thread and x.kind = 'post' and (x.created_at, x.id) > (s.created_at, s.id)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (
        select 1 from acts y join characters yc on yc.id = y.character
        where y.target_act_id = x.id and (y.kind = 'post' or y.seq = 1) and yc.staff is not null and yc.staff_kind = 'persona'
          and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = y.id))
    order by x.created_at desc, x.id desc limit 1
  ) r on true
$$;
revoke execute on function pool_chains(uuid[]) from public, anon, authenticated;
grant execute on function pool_chains(uuid[]) to service_role;

-- ================================================================================================== the settings ====
create or replace function setting_pool(v jsonb) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  fields text[] := array['weekly', 'holdback', 'threadsWeekly', 'cardRarityMost', 'priorityDays', 'notesRead', 'chatterThreadPosts', 'strengths', 'sessions', 'turns', 'charsPerDay', 'readMost', 'chatterCron', 'pitchesWeekly', 'backoff'];
  triggers text[] := array['named', 'quoted', 'legacy', 'successorStumbles', 'oldFlame', 'homeTurf', 'seasonTurn', 'hotOnBeat'];
  shape text := 'an object giving weekly, priorityDays, notesRead and chatterThreadPosts (whole numbers, at least 1), threadsWeekly (a whole number, at least 0), pitchesWeekly (a whole number from 0 to 7), backoff (optional: an object of exactly keep, the odds that a staff reason to reply to a post is kept, multiplied once for each staff post in a row that the post sits on, a number above 0 and at most 1), '
    'holdback (from 0 to 0.5), cardRarityMost (common, uncommon, rare or legendary), strengths (a whole number, at least 1, for each of '
    'named, quoted, legacy, successorStumbles, oldFlame, homeTurf, seasonTurn, hotOnBeat, and optionally chain) sessions (perDay, a whole number from 0 to 8; minutes, least and most, whole, from 10 to 180, the least not above the most; waking, from and to, whole UTC hours from 0 to 23), '
    'turns (waitHours, a whole number from 1 to 168; perThread, from 1 to 6; perSession, from perThread to 12), charsPerDay (a whole number from 0 to 20,000,000), readMost (a whole number from 1,000 to 200,000) and chatterCron (a five-field cron expression, each field inside its range)';
  k text;
  b jsonb;
  s jsonb;
  t jsonb;
begin
  if jsonb_typeof(v) is distinct from 'object' then return shape; end if;
  select e into k from jsonb_object_keys(v) e where e <> all (fields) limit 1;
  if k is not null then return format('%s; "%s" is not one of its fields', shape, k); end if;
  foreach k in array array['weekly', 'priorityDays', 'notesRead', 'chatterThreadPosts'] loop
    if not setting_whole(v -> k, 1) then return format('%s; "%s" is not', shape, k); end if;
  end loop;
  if not setting_whole(v -> 'threadsWeekly', 0) then return shape || '; "threadsWeekly" is not'; end if;
  if not coalesce(jsonb_typeof(v -> 'holdback') = 'number' and (v ->> 'holdback')::numeric >= 0 and (v ->> 'holdback')::numeric <= 0.5, false) then
    return shape || '; "holdback" is not';
  end if;
  if not coalesce(jsonb_typeof(v -> 'cardRarityMost') = 'string' and rarity_rank(v ->> 'cardRarityMost') is not null, false) then
    return shape || '; "cardRarityMost" is not';
  end if;
  if not setting_cron(v -> 'chatterCron') then return shape || '; "chatterCron" is not'; end if;
  -- sessions: exactly perDay, minutes and waking (0415; `sessionsHeld` in engine/rules/instance.ts).
  s := v -> 'sessions';
  if jsonb_typeof(s) is distinct from 'object' or (select count(*) from jsonb_object_keys(s)) <> 3
     or not setting_whole(s -> 'perDay', 0, 8)
     or jsonb_typeof(s -> 'minutes') is distinct from 'object' or (select count(*) from jsonb_object_keys(s -> 'minutes')) <> 2
     or not setting_whole(s -> 'minutes' -> 'least', 10, 180) or not setting_whole(s -> 'minutes' -> 'most', 10, 180)
     or (s -> 'minutes' -> 'least') > (s -> 'minutes' -> 'most')
     or jsonb_typeof(s -> 'waking') is distinct from 'object' or (select count(*) from jsonb_object_keys(s -> 'waking')) <> 2
     or not setting_whole(s -> 'waking' -> 'from', 0, 23) or not setting_whole(s -> 'waking' -> 'to', 0, 23) then
    return shape || '; "sessions" is not';
  end if;
  -- turns: exactly waitHours, perThread and perSession (0415, perDay gone in 0421; `turnsHeld` in engine/rules/instance.ts). The day's budget is charsPerDay, in characters.
  t := v -> 'turns';
  if jsonb_typeof(t) is distinct from 'object' or (select count(*) from jsonb_object_keys(t)) <> 3
     or not setting_whole(t -> 'waitHours', 1, 168) or not setting_whole(t -> 'perThread', 1, 6)
     or not setting_whole(t -> 'perSession', case when setting_whole(t -> 'perThread', 1, 6) then (t ->> 'perThread')::numeric else 1 end, 12) then
    return shape || '; "turns" is not';
  end if;
  -- charsPerDay: the characters of model-written words the staff may spend in a UTC day; readMost: the most characters of a thread a turn's read holds (0421; `POOL_WHOLE` in engine/rules/instance.ts).
  if not setting_whole(v -> 'charsPerDay', 0, 20000000) then return shape || '; "charsPerDay" is not'; end if;
  if not setting_whole(v -> 'readMost', 1000, 200000) then return shape || '; "readMost" is not'; end if;
  -- pitchesWeekly (0495): the pitches a week the staff may have written, a whole number from 0 to 7; a row without it is still held (the release writes it into the seed).
  if v ? 'pitchesWeekly' and not setting_whole(v -> 'pitchesWeekly', 0, 7) then return shape || '; "pitchesWeekly" is not'; end if;
  -- backoff (0502): optional, exactly `keep`, a number above 0 and at most 1; a row without it is still held (the release writes it into the seed).
  if v ? 'backoff' then
    b := v -> 'backoff';
    if jsonb_typeof(b) is distinct from 'object' or (select count(*) from jsonb_object_keys(b)) <> 1 or jsonb_typeof(b -> 'keep') is distinct from 'number'
       or (b ->> 'keep')::numeric <= 0 or (b ->> 'keep')::numeric > 1 then
      return shape || '; "backoff" is not';
    end if;
  end if;
  if jsonb_typeof(v -> 'strengths') is distinct from 'object' then return shape || '; "strengths" is not'; end if;
  select e into k from jsonb_object_keys(v -> 'strengths') e where e <> all (triggers) and e <> 'chain' limit 1;
  if k is not null then return format('%s; "strengths.%s" is not a trigger', shape, k); end if;
  foreach k in array triggers loop
    if not setting_whole(v -> 'strengths' -> k, 1) then return format('%s; "strengths.%s" is not', shape, k); end if;
  end loop;
  -- strengths.chain (0502): optional, a whole number of at least 1; the engine holds its default (5) where it is not set.
  if v -> 'strengths' ? 'chain' and not setting_whole(v -> 'strengths' -> 'chain', 1) then return format('%s; "strengths.chain" is not', shape); end if;
  return null;
end $$;

-- ============================================================================================ the spend's trigger ====
alter table pool_spends drop constraint pool_spends_trigger_check;
alter table pool_spends add constraint pool_spends_trigger_check
  check (trigger in ('named', 'quoted', 'legacy', 'successorStumbles', 'oldFlame', 'homeTurf', 'seasonTurn', 'hotOnBeat', 'adopted', 'chain'));
