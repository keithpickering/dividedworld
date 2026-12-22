-- Pool chains (docs/plans/2026-12-21-staff-loop-plan.md, Task 1; design docs/plans/2026-12-21-staff-loop-design.md, sections 1 to 3): how deep a run of staff posts a post ends, and the player nobody has answered, read for the
-- back-off, the re-aim and the pull of a chain.
--
--   pool_chains(acts)    for each distinct id among the first 200 of `acts` that names a post (an Act of kind post, or a thread's first Act, a spin's included): {act, thread, depth, authors, reaim}. A staff post is a post of a character with a staff
--                        key whose staff_kind is 'persona', not under a live author veil (author_veil_covers, 0434: post_veils_live's rule, the one pool_waiting_rows applies, read by key). depth is 0 for a post that is not a staff post, else 1 plus one for each further staff post met by following
--                        target_act_id inside the same thread, stopping at a post that is not a staff post, at no target, at a target in another thread, or at 12; authors are those posts' staff keys, each once, in the order met.
--                        reaim is null at depth 0, else the newest post of the thread written after the post (later by (created_at, id), the order the pool's other reads use) by a character with no staff key, not under a live author veil, and that no staff post answers; null where none.
--                        An id that names no post is left out; an empty or null list returns []. Stable, security definer, search_path public, pg_temp as the pool's other reads set it; execute is the service role's alone, as pool_waiting's is.
--   setting_pool         (0495's text) also accepts `backoff`, an object of exactly `keep`, a number above 0 and at most 1 (a refusal names backoff), and `strengths.chain`, a whole number of at least 1. A row without either is still accepted,
--                        and a strengths key that is no trigger is still refused.
--   pool_spends.trigger  (0089's check, the newest: no later migration replaces it) accepts 'chain' beside the nine values it accepts today.
--
-- Latest definitions copied: setting_pool (0495_staff_pitches.sql, the newest: 0085, 0415, 0421 and 0495 define it, and no later one); the check on pool_spends.trigger (0089_pool_spends.sql). The replaced function keeps its search_path and its revoked grants (create or replace).
-- Masks: nothing here reads who owns a character, a class or who reacted. A staff persona's key and the thread are public; a post under a live author veil is judged by the post alone (author_veil_covers, which reads post_veil_cover, post_veils and card ends by key), never by who wrote it, so a
--   veiled post gets the same answer from every author, and it is treated as no one's: it ends a chain and is never a re-aim. The answer is computed from public Acts only and is one object for each post asked, whoever the asker is.
-- Ways out: no state is added that a player, a character or a post can be put in. A function that reads, a setting check that accepts two more things and a spend trigger that may now say 'chain'.
--   pool_chain_reaim, pool_chain_answered   the re-aim and its "does a staff post answer this post" test, each a plpgsql function with settings of its own; no role runs them.
-- A busy instance: the walk is at most 12 rows of acts by primary key for each asked post, and at most 200 posts are asked, so at most 2,400 probes of acts_pkey and as many of characters_pkey however long the thread. The re-aim and the answer test
--   are plpgsql functions with sequential, bitmap scans and sorts off, so no plan can turn either into a join over the instance's Acts (0425's way). The re-aim reads the thread's posts newest first, ordered (created_at, id), through
--   acts_patrol_posts (0110), from the newest end down to the asked post's own (created_at, id), so it reads no earlier row and no card, ballot, visit or other non-post Act. For each row it passes it probes the character by key, the veil by key, and
--   acts_target by (target, kind) for the posts and spins that answer it, then each of those rows' character and veil by key. Its cost follows the rows it passes and the replies to them, never the instance's history or other threads (measured: the
--   same rows of acts at 20,000, 100,000 and 400,000 posts). It stops at the first row that qualifies. What no constant bounds: a run of later posts that are all staff, veiled or answered is read in full when none qualifies, and so are the posts and
--   spins answering each. plpgsql's loop fetches rows a few at a time (10, then 50), so up to that many more rows of the thread are fetched than passed. No index is added.
-- The tests that drive it red are supabase/tests/0502-pool-chains.acceptance.sql and supabase/tests/0502-pool-chains.sql.

-- The two helpers the re-aim is read through. Each is a plpgsql function with settings of its own, so no planner can flatten it into a join over the instance's Acts (0425's and 0434's way): each statement inside reads by a key, under
-- settings that leave no sequential scan, bitmap scan or sort free of a disabled node. Only pool_chains calls them, as their owner; no role runs them.

-- Whether a staff post answers the post `to_act`: a post (kind post, or a spin that is its thread's first Act) targeting it, by a staff persona, not under a live author veil. The kinds are those a writer can make a thread's first Act with a
-- target (a spin) or a post: every other Act with a target is written in its target's own thread, after it, so it is never a first Act. Reads acts_target by (target, kind), then each row's character by its key and its veil by key.
create function pool_chain_answered(to_act uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp set enable_seqscan = off set enable_bitmapscan = off set enable_sort = off set enable_incremental_sort = off as $$
declare
  y record;
begin
  for y in select a.id, a.character from acts a
           where a.target_act_id between pool_chain_answered.to_act and pool_chain_answered.to_act and a.kind in ('post', 'spin') and (a.kind = 'post' or a.seq = 1)
           order by a.target_act_id loop
    if exists (select 1 from characters c where c.id = y.character and c.staff is not null and c.staff_kind = 'persona') and not author_veil_covers(y.id) then
      return true;
    end if;
  end loop;
  return false;
end $$;
revoke execute on function pool_chain_answered(uuid) from public, anon, authenticated, service_role;

-- The newest post of the thread after (after_at, after_id) by a character with no staff key, not under a live author veil, that no staff post answers; null where none. The thread's posts, newest first, are read from acts_patrol_posts in its own
-- order from the newest end down to the post asked, and the first that qualifies ends the read; each row's character, veil and answer are read by key.
create function pool_chain_reaim(in_thread uuid, after_at timestamptz, after_id uuid) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp set enable_seqscan = off set enable_bitmapscan = off set enable_sort = off set enable_incremental_sort = off as $$
declare
  x record;
begin
  for x in select a.id, a.character from acts a
           where a.thread = pool_chain_reaim.in_thread and a.kind = 'post' and (a.created_at, a.id) > (pool_chain_reaim.after_at, pool_chain_reaim.after_id)
           order by a.created_at desc, a.id desc loop
    if exists (select 1 from characters c where c.id = x.character and c.staff is null) and not author_veil_covers(x.id) and not pool_chain_answered(x.id) then
      return x.id;
    end if;
  end loop;
  return null;
end $$;
revoke execute on function pool_chain_reaim(uuid, timestamptz, uuid) from public, anon, authenticated, service_role;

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
      and not author_veil_covers(a.id)
    union all
    select w.root, w.n + 1, b.thread, c.staff, b.target_act_id
    from walk w join acts b on b.id = w.target and b.thread = w.thread and (b.kind = 'post' or b.seq = 1)
    join characters c on c.id = b.character
    where w.n < 12 and c.staff is not null and c.staff_kind = 'persona'
      and not author_veil_covers(b.id)
  ),
  met as (select root, staff, min(n) as first_n from walk group by root, staff),
  chains as (
    select m.root, (select max(w.n) from walk w where w.root = m.root) as depth,
           jsonb_agg(m.staff order by m.first_n) as authors
    from met m group by m.root
  )
  select coalesce(jsonb_agg(jsonb_build_object('act', s.id, 'thread', s.thread, 'depth', coalesce(h.depth, 0), 'authors', coalesce(h.authors, '[]'::jsonb), 'reaim', case when h.depth > 0 then pool_chain_reaim(s.thread, s.created_at, s.id) end)), '[]'::jsonb)
  from asked s
  left join chains h on h.root = s.id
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
