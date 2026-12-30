-- The waiting reads on a database that has never been analyzed (#2882), which is what a large instance is just after an import: tools/import-instance.mjs runs no `analyze`. With one persona's history of 200,000
-- summonses settled, and nothing analyzed, the planner guesses a table's size from its pages and nothing about its values, and a waiting read ran to about 1.5 million blocks, on every tick and presence box:
--
--   - Whether a reply was answered was, so, a read of all of `pool_answered` for the persona. It is read by the reply, behind `offset 0`.
--   - The attempts that gave up on a waiting post were a join the planner started from the persona's attempts: every attempt the persona ever had, read once for each post waiting. The attempt's replies are now
--     read by the post's own id first, behind `offset 0`, and each attempt by its key.
--   - The passed test of a tag read the settled row by the tag's act and the persona together, which `summons_settled_latest`, led by the persona, can also answer: all the persona's rows, once for each tag. The
--     persona is now asked in a form no index takes (`is true`), so the row is found by its act, the primary key's first column, or by one reading of the table.
--     The test stays an anti join rather than a probe behind `offset 0`, which would cost every waiting tag its own probe: the planner still hashes it when many tags wait.
--   - The persona's own posts (rows and board) were read by kind through a partial index of `acts` that does not lead with the character, so all of that index. They are read by the character and their time,
--     behind `offset 0`, and their kind asked afterwards. Its spins are read as before, by the openers index (0420).
--
-- The same rows come back, under the same rules, and the three reads still change together. Each function is copied whole from its latest definition (0830's, taken from a replayed database), with only these
-- reads changed; their grants stay. A call in flight: same arguments, same answer. Masks: nothing new is read. Cost at a busy instance's scale: as before with fresh statistics; without them, a few blocks for each post or
-- tag waiting within the window, the persona's own Acts of the window, and one reading of `summons_settled` where the planner hashes it.


CREATE OR REPLACE FUNCTION public.pool_waiting_rows(staff_keys text[], since timestamp with time zone)
 RETURNS TABLE(staff text, thread uuid, act uuid, author uuid, at timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    -- The persona's posts: its Acts of the window by its character and their time, and only then their kind (0860). With `acts` never analyzed, a read by kind took a partial index that does not lead
    -- with the character, and so read all of it.
    select p.id, p.thread from (
      select a.id, a.thread, a.kind from acts a where a.character = c.id
        and a.created_at >= pool_waiting_rows.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day' offset 0) p
    where p.kind = 'post'
    union all
    select p.id, p.thread from acts p
    where p.character = c.id and p.kind = 'spin' and p.seq = 1
      and p.created_at >= pool_waiting_rows.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
  ) mine
  cross join lateral (
    -- Every filter that makes a reply waiting is inside, before the cap, so the cap is the newest 200 waiting replies to a post. q.at is the reply's own time: post_quotes_quoted_at bounds and orders the read.
    -- One row for each (persona's post, reply) pair, not made distinct: the presence box asks `exists` of this and must stop at the first row, which a distinct would not let it do.
    select x.id, x.thread, x.character, x.created_at from post_quotes q
    -- Behind `offset 0` the reply and its writer are each read by key: on stale statistics a plain join started from every post of the thread, or every player's character, and probed each.
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind from acts y join characters w on w.id = y.character and w.staff is null where y.id = q.act offset 0) x
    where q.quoted = mine.id and q.at >= pool_waiting_rows.since and x.thread = mine.thread and x.kind = 'post'
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      -- By the reply first, behind `offset 0`, and then whose it is: planned freely, this read all the persona ever answered (0860).
      and not exists (select 1 from (select w.staff from pool_answered w where w.reply = x.id offset 0) a where a.staff = c.staff)
      -- A reply a failed turn gave up on: refused once by the provider, or rejected twice (record_turn_attempt, 0419); or one the persona passed over (pass_summons, 0830). A failed (transport or database) attempt
      -- leaves it waiting.
      -- By the post first, then each attempt by its key, behind `offset 0`: planned freely, this read all the persona's attempts for each post (0860).
      and not exists (select 1 from (select r.reply, r.attempt from pool_attempt_replies r where r.reply = x.id offset 0) ar
                      cross join lateral (select t.staff, t.outcome from pool_attempts t where t.id = ar.attempt offset 0) pa
                      where pa.staff = c.staff and pa.outcome in ('refused', 'rejected', 'passed')
                      group by ar.reply having bool_or(pa.outcome in ('refused', 'passed')) or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      -- A thread that takes no post from the persona now is not listed: under a run each minute, an answer the write then refused would be paid for again and again.
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by q.at desc, q.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_rows.staff_keys) and c.staff_kind = 'persona'
    -- Public: the persona's post is not under a live author veil (a veiled reply was left out above, and is named nowhere).
    and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = mine.id)
  union all
  -- The tags (persona_tags): the same filters as the replies above, for the persona tagged whether or not it has posted in the thread. A post that also quotes it is listed by both, with the same values.
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select x.id, x.thread, x.character, x.created_at
    -- The tags first, newest first off their index, behind `offset 0`: then each Act by its key, and only until the cap is full.
    -- A tag already answered or passed over is left out here, by the tag's own act, before its Act is read: a persona that has answered everything read every tag's Act to learn it.
    from (select g.act, g.at from persona_tags g where g.tagged = c.id and g.at >= pool_waiting_rows.since and not exists (select 1 from pool_answered a where a.reply = g.act and a.staff = c.staff)
            -- Passed over (0830). The settled row by the tag's act: `is true` keeps its staff out of the choice of an index (0860). The attempts' test below runs only on the tags read.
            and not exists (select 1 from summons_settled s where s.act = g.act and (s.staff = c.staff) is true and s.passed)
          order by g.at desc, g.act desc offset 0) g
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind, y.seq from acts y join characters w on w.id = y.character and w.staff is null where y.id = g.act offset 0) x
    where (x.kind = 'post' or x.kind = 'spin' and x.seq = 1)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      -- By the post first, then each attempt by its key, behind `offset 0`: planned freely, this read all the persona's attempts for each post (0860).
      and not exists (select 1 from (select r.reply, r.attempt from pool_attempt_replies r where r.reply = x.id offset 0) ar
                      cross join lateral (select t.staff, t.outcome from pool_attempts t where t.id = ar.attempt offset 0) pa
                      where pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by g.at desc, g.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_rows.staff_keys) and c.staff_kind = 'persona'
$function$
;


CREATE OR REPLACE FUNCTION public.pool_waiting_in_thread(in_thread uuid, staff_keys text[], since timestamp with time zone)
 RETURNS TABLE(staff text, thread uuid, act uuid, author uuid, at timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select p.id, p.thread from acts p
    where p.character = c.id and p.kind = 'post'
      and p.thread = pool_waiting_in_thread.in_thread
      and p.created_at >= pool_waiting_in_thread.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
    union all
    select p.id, p.thread from acts p
    where p.character = c.id and p.kind = 'spin' and p.seq = 1
      and p.thread = pool_waiting_in_thread.in_thread
      and p.created_at >= pool_waiting_in_thread.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
  ) mine
  cross join lateral (
    -- Every filter that makes a reply waiting is inside, before the cap, so the cap is the newest 200 waiting replies to a post. q.at is the reply's own time: post_quotes_quoted_at bounds and orders the read.
    -- One row for each (persona's post, reply) pair, not made distinct: the presence box asks `exists` of this and must stop at the first row, which a distinct would not let it do.
    select x.id, x.thread, x.character, x.created_at from post_quotes q
    -- Behind `offset 0` the reply and its writer are each read by key: on stale statistics a plain join started from every post of the thread, or every player's character, and probed each.
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind from acts y join characters w on w.id = y.character and w.staff is null where y.id = q.act offset 0) x
    where q.quoted = mine.id and q.at >= pool_waiting_in_thread.since and x.thread = mine.thread and x.kind = 'post'
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      -- By the reply first, behind `offset 0`, and then whose it is: planned freely, this read all the persona ever answered (0860).
      and not exists (select 1 from (select w.staff from pool_answered w where w.reply = x.id offset 0) a where a.staff = c.staff)
      -- A reply a failed turn gave up on: refused once by the provider, or rejected twice (record_turn_attempt, 0419); or one the persona passed over (pass_summons, 0830). A failed (transport or database) attempt
      -- leaves it waiting.
      -- By the post first, then each attempt by its key, behind `offset 0`: planned freely, this read all the persona's attempts for each post (0860).
      and not exists (select 1 from (select r.reply, r.attempt from pool_attempt_replies r where r.reply = x.id offset 0) ar
                      cross join lateral (select t.staff, t.outcome from pool_attempts t where t.id = ar.attempt offset 0) pa
                      where pa.staff = c.staff and pa.outcome in ('refused', 'rejected', 'passed')
                      group by ar.reply having bool_or(pa.outcome in ('refused', 'passed')) or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      -- A thread that takes no post from the persona now is not listed: under a run each minute, an answer the write then refused would be paid for again and again.
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by q.at desc, q.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_thread.staff_keys) and c.staff_kind = 'persona'
    -- Public: the persona's post is not under a live author veil (a veiled reply was left out above, and is named nowhere).
    and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = mine.id)
  union all
  -- The tags (persona_tags): the same filters as the replies above, for the persona tagged whether or not it has posted in the thread. A post that also quotes it is listed by both, with the same values.
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select x.id, x.thread, x.character, x.created_at
    -- The tags first, newest first off their index, behind `offset 0`: then each Act by its key, and only until the cap is full.
    -- A tag already answered or passed over is left out here, by the tag's own act, before its Act is read: a persona that has answered everything read every tag's Act to learn it.
    from (select g.act, g.at from persona_tags g where g.tagged = c.id and g.at >= pool_waiting_in_thread.since and g.thread = pool_waiting_in_thread.in_thread and not exists (select 1 from pool_answered a where a.reply = g.act and a.staff = c.staff)
            -- Passed over (0830). The settled row by the tag's act: `is true` keeps its staff out of the choice of an index (0860). The attempts' test below runs only on the tags read.
            and not exists (select 1 from summons_settled s where s.act = g.act and (s.staff = c.staff) is true and s.passed)
          order by g.at desc, g.act desc offset 0) g
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind, y.seq from acts y join characters w on w.id = y.character and w.staff is null where y.id = g.act offset 0) x
    where (x.kind = 'post' or x.kind = 'spin' and x.seq = 1)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      -- By the post first, then each attempt by its key, behind `offset 0`: planned freely, this read all the persona's attempts for each post (0860).
      and not exists (select 1 from (select r.reply, r.attempt from pool_attempt_replies r where r.reply = x.id offset 0) ar
                      cross join lateral (select t.staff, t.outcome from pool_attempts t where t.id = ar.attempt offset 0) pa
                      where pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by g.at desc, g.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_thread.staff_keys) and c.staff_kind = 'persona'
$function$
;


CREATE OR REPLACE FUNCTION public.pool_waiting_in_board(in_board uuid, staff_keys text[], since timestamp with time zone)
 RETURNS TABLE(staff text, thread uuid, act uuid, author uuid, at timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    -- The persona's posts: its Acts of the window by its character and their time, and only then their kind (0860). With `acts` never analyzed, a read by kind took a partial index that does not lead
    -- with the character, and so read all of it.
    select p.id, p.thread from (
      select a.id, a.thread, a.kind from acts a where a.character = c.id
        and a.created_at >= pool_waiting_in_board.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day' offset 0) p
    join threads pt on pt.id = p.thread and pt.board = pool_waiting_in_board.in_board
    where p.kind = 'post'
    union all
    select p.id, p.thread from acts p
    join threads pt on pt.id = p.thread and pt.board = pool_waiting_in_board.in_board
    where p.character = c.id and p.kind = 'spin' and p.seq = 1
      and p.created_at >= pool_waiting_in_board.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
  ) mine
  cross join lateral (
    -- Every filter that makes a reply waiting is inside, before the cap, so the cap is the newest 200 waiting replies to a post. q.at is the reply's own time: post_quotes_quoted_at bounds and orders the read.
    -- One row for each (persona's post, reply) pair, not made distinct: the presence box asks `exists` of this and must stop at the first row, which a distinct would not let it do.
    select x.id, x.thread, x.character, x.created_at from post_quotes q
    -- Behind `offset 0` the reply and its writer are each read by key: on stale statistics a plain join started from every post of the thread, or every player's character, and probed each.
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind from acts y join characters w on w.id = y.character and w.staff is null where y.id = q.act offset 0) x
    where q.quoted = mine.id and q.at >= pool_waiting_in_board.since and x.thread = mine.thread and x.kind = 'post'
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      -- By the reply first, behind `offset 0`, and then whose it is: planned freely, this read all the persona ever answered (0860).
      and not exists (select 1 from (select w.staff from pool_answered w where w.reply = x.id offset 0) a where a.staff = c.staff)
      -- A reply a failed turn gave up on: refused once by the provider, or rejected twice (record_turn_attempt, 0419); or one the persona passed over (pass_summons, 0830). A failed (transport or database) attempt
      -- leaves it waiting.
      -- By the post first, then each attempt by its key, behind `offset 0`: planned freely, this read all the persona's attempts for each post (0860).
      and not exists (select 1 from (select r.reply, r.attempt from pool_attempt_replies r where r.reply = x.id offset 0) ar
                      cross join lateral (select t.staff, t.outcome from pool_attempts t where t.id = ar.attempt offset 0) pa
                      where pa.staff = c.staff and pa.outcome in ('refused', 'rejected', 'passed')
                      group by ar.reply having bool_or(pa.outcome in ('refused', 'passed')) or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      -- A thread that takes no post from the persona now is not listed: under a run each minute, an answer the write then refused would be paid for again and again.
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by q.at desc, q.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_board.staff_keys) and c.staff_kind = 'persona'
    -- Public: the persona's post is not under a live author veil (a veiled reply was left out above, and is named nowhere).
    and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = mine.id)
  union all
  -- The tags (persona_tags): the same filters as the replies above, for the persona tagged whether or not it has posted in the thread. A post that also quotes it is listed by both, with the same values.
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select x.id, x.thread, x.character, x.created_at
    -- The tags first, newest first off their index, behind `offset 0`: then each Act by its key, and only until the cap is full.
    -- A tag already answered or passed over is left out here, by the tag's own act, before its Act is read: a persona that has answered everything read every tag's Act to learn it.
    from (select g.act, g.at from persona_tags g join threads bt on bt.id = g.thread and bt.board = pool_waiting_in_board.in_board where g.tagged = c.id and g.at >= pool_waiting_in_board.since and not exists (select 1 from pool_answered a where a.reply = g.act and a.staff = c.staff)
            -- Passed over (0830). The settled row by the tag's act: `is true` keeps its staff out of the choice of an index (0860). The attempts' test below runs only on the tags read.
            and not exists (select 1 from summons_settled s where s.act = g.act and (s.staff = c.staff) is true and s.passed)
          order by g.at desc, g.act desc offset 0) g
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind, y.seq from acts y join characters w on w.id = y.character and w.staff is null where y.id = g.act offset 0) x
    where (x.kind = 'post' or x.kind = 'spin' and x.seq = 1)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      -- By the post first, then each attempt by its key, behind `offset 0`: planned freely, this read all the persona's attempts for each post (0860).
      and not exists (select 1 from (select r.reply, r.attempt from pool_attempt_replies r where r.reply = x.id offset 0) ar
                      cross join lateral (select t.staff, t.outcome from pool_attempts t where t.id = ar.attempt offset 0) pa
                      where pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by g.at desc, g.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_board.staff_keys) and c.staff_kind = 'persona'
$function$
;
