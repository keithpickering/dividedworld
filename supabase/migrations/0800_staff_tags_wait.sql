-- A tag waits for a persona as a reply does (docs/plans/2026-12-29-summoned-staff-plan.md, Task 1; design docs/plans/2026-12-29-summoned-staff-design.md, sections 1 and 7). A tagged persona is found in a small table
-- written with the post, never by scanning posts. No Act is touched ("Append-only"), and an edit adds nothing.
--
--   1. persona_tags           the personas a post or a spin tags, with the Act's own time; append-only by the triggers post_quotes has.
--   2. persona_tags_of        the one reading of a tag: mention_ids' grammar over the words outside any [quote], [code] and [noparse], the first five distinct characters tagged, as for alerts.
--      write_persona_tags writes one Act's rows from it, keeping the personas.
--   3. pool_waiting_rows, pool_waiting_in_thread, pool_waiting_in_board   each gains a branch over persona_tags with every filter of the reply branch, and both branches leave out a thread that takes no post
--                             from a persona: one on The System's board, or on a closed board (boards_shut_to_staff). A closed board's summonses come back if it opens again within the wait. The three still change together. A post that both
--                             quotes and tags a persona is listed by both branches with one row's values: pool_waiting makes them distinct and the two writers count distinct Acts.
--   4. pool_mentioned         a staff character's tag alone: a player's is a summons now, and no reason for the daily pick.
--   5. rule_request (0694)    also takes a post that tags the one who rules, a spin's opening Act included, since such a post waits now; without this the turn would stand and its ruling be lost.
--   6. the fill of the last 48 hours, the trigger and the catch-up, so that a tag written just before this file is not lost between the old reading and the new.
--
-- The failure policy is post_quotes' (0689): the trigger never stops a player's post. To mend an Act it missed: `select write_persona_tags(a) from acts a where a.id = '<that Act>'`.
--
-- On a live server, in one transaction: the table and functions; the fill (it only reads acts, one walk of each post of the last 48 hours that holds `@[`, so players write on); `share row exclusive` on acts, so
-- reads go on and writes wait; the trigger; and the catch-up of what was written during the fill, which reads the window's ids from an index and fetches only the late ones. The lock is held for that and the commit.
-- No post is missed: one committed before the fill is in the list the fill made, one committed after it is found by the catch-up (READ COMMITTED: each statement sees every commit up to the lock), one in flight at the
-- lock is waited for, and one that starts later meets the trigger.
-- A call in flight: the deployed chatter calls the same functions with the same arguments and reads the same fields, and it finds more replies.
-- Masks: who is tagged is public in the post's words, and `at` is the Act's own public time; no API role may read the table or call anything here. A tag of a post under a live author veil waits on nobody, as a reply does.
-- Ways out: a summons ends answered, given up on, or past the wait, as a reply does.
-- Cost at a busy instance's scale: a post with no `@[` runs nothing. Each waiting read probes a persona's tags of the wait, newest first: of every thread by (tagged, at), of one thread by (tagged, thread, at), of one board's threads by either, and reads an Act by its key only for a tag
-- it has come to, capped at 200, whatever the instance holds.

begin;
set local statement_timeout = 0;

-- ---- 1. persona_tags ----

-- No foreign keys, as post_quotes has none: every row is made from an Act in hand, and Acts and characters are never deleted.
-- `thread` is the Act's, which never changes: a read of one thread or one board finds its tags without reading the persona's others (with `act` and `at` alone, a thread with no tag read every recent tag of the persona, and
-- its Acts).
create table public.persona_tags (
  act uuid not null,
  tagged uuid not null,
  thread uuid not null,
  at timestamptz not null,
  primary key (act, tagged)
);
create index persona_tags_tagged_at on public.persona_tags (tagged, at desc, act desc);
create index persona_tags_tagged_thread_at on public.persona_tags (tagged, thread, at desc, act desc);
alter table public.persona_tags enable row level security;
revoke all on table public.persona_tags from public, anon, authenticated, service_role;

create function public.persona_tags_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'what a post tags is never edited or removed (%); an Act''s words do not change', tg_op using errcode = 'P0001';
end $$;
revoke all on function public.persona_tags_append_only() from public, anon, authenticated, service_role;
create trigger persona_tags_no_update before update or delete on public.persona_tags for each row execute function public.persona_tags_append_only();
create trigger persona_tags_no_truncate before truncate on public.persona_tags for each statement execute function public.persona_tags_append_only();
-- Always: a session in replica mode, as a restore with triggers disabled runs, fires them too.
alter table public.persona_tags enable always trigger persona_tags_no_update;
alter table public.persona_tags enable always trigger persona_tags_no_truncate;

-- ---- 2. The one reading of a tag ----

-- Only a mention's id is read, so its typed name is blanked first: `[quote](` and `@[/code](` inside a mention are no tags, as the parser reads the mention before it reads a tag. That pass takes [code] and [noparse]
-- blocks in the same left-to-right reading (kept, with a space after), so a mention inside one is left as written and its closer still closes. Then those blocks go, as the walk reads them: raw from the opener to the
-- first closer, and an opener with no closer is words; a line break stands where they were, so the words on either side never join into a tag. The walk answers what is quoted: each opener it takes for a quote is made
-- a real one (one the site shows as plain words is left alone), and its `unquoted` is the body with each cut out to where the walk closes it. Past the walk's depth cap a counterfeit opener made real is cut too.
create function public.persona_tags_of(body text) returns table (tagged uuid)
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  words text := body;
begin
  if words is null or strpos(words, '@[') = 0 then return; end if;
  -- mention_ids' grammar; the whole expression is made non-greedy by the `{1,1}?`.
  words := regexp_replace(words, '(?:(\[code\].*?\[/code\]|\[noparse\].*?\[/noparse\])|((?<![A-Za-z0-9])@\[)[^]\n\r]{1,40}(\]\([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\))){1,1}?', '\1\2 \3', 'gi');
  if words ~* '\[(code|noparse)\]' then words := regexp_replace(words, '(?:\[code\].*?\[/code\]|\[noparse\].*?\[/noparse\]){1,1}?', E'\n', 'gi'); end if;
  if words ~* '\[quote' then
    -- The walk's own tokens and its own test of a quote's opener: a tag no longer than its cap, `quote` then the end, `=` or a blank, and a head the parser reads.
    select string_agg(case when k.tok ~* '^\[quote([]=\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff])'
                             and length(k.tok) - 2 <= 2064 and bbcode_plain_u16len(substr(k.tok, 2, length(k.tok) - 2)) <= 2064
                             and bbcode_plain_quote_head(substr(k.tok, 7, length(k.tok) - 7)) is not null
                           then '[quote=00000000-0000-0000-0000-000000000000]' else k.tok end, '' order by k.o)
      into words
    from (select coalesce(m[1], m[2]) as tok, o from regexp_matches(words, '(\[[^\[\]]*\])|([^\[]+|\[)', 'g') with ordinality r (m, o)) k;
    select w.unquoted into words from bbcode_walk(words, null) w;
  end if;
  return query select m.id from mention_ids(words) m order by m.n limit 5;
end $$;
revoke all on function public.persona_tags_of(text) from public, anon, authenticated, service_role;

create function public.write_persona_tags(a public.acts) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  insert into persona_tags (act, tagged, thread, at)
  select a.id, c.id, a.thread, a.created_at from persona_tags_of(case when jsonb_typeof(a.payload -> 'body') = 'string' then a.payload ->> 'body' end) t
  join characters c on c.id = t.tagged and c.staff_kind = 'persona';
end $$;
revoke all on function public.write_persona_tags(public.acts) from public, anon, authenticated, service_role;

-- ---- 3. the waiting reads ----
-- The boards that take no post from a persona now: The System's, and a closed one. One view, so every branch below asks one rule, and each reads it once a query, as an array (an InitPlan): as a join, every waiting row
-- was read before the first could be given, and board_is_open asked for each row cost most of a millisecond a row. It is asked only of a board a move has ended or a merge has named: no other can be closed.
create view public.boards_shut_to_staff with (security_invoker = true) as
select bd.id from boards bd
where bd.is_system
   or ((exists (select 1 from acts e where e.kind = 'move_end' and e.target_act_id = bd.created_by_act)
        or exists (select 1 from acts m where m.kind = 'move' and m.payload ->> 'kind' = 'mergeBoard' and lower(m.payload #>> '{params,board}') = bd.id::text))
       and not board_is_open(bd.id));
revoke all on public.boards_shut_to_staff from public, anon, authenticated, service_role;


CREATE OR REPLACE FUNCTION public.pool_waiting_rows(staff_keys text[], since timestamp with time zone)
 RETURNS TABLE(staff text, thread uuid, act uuid, author uuid, at timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select p.id, p.thread from acts p
    where p.character = c.id and p.kind = 'post'
      and p.created_at >= pool_waiting_rows.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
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
      and not exists (select 1 from pool_answered a where a.reply = x.id and a.staff = c.staff)
      -- A reply a failed turn gave up on: refused once by the provider, or rejected twice (record_turn_attempt, 0419). A failed (transport or database) attempt leaves it waiting.
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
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
    from (select g.act, g.at from persona_tags g where g.tagged = c.id and g.at >= pool_waiting_rows.since order by g.at desc, g.act desc offset 0) g
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind, y.seq from acts y join characters w on w.id = y.character and w.staff is null where y.id = g.act offset 0) x
    where (x.kind = 'post' or x.kind = 'spin' and x.seq = 1)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_answered a where a.reply = x.id and a.staff = c.staff)
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by g.at desc, g.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_rows.staff_keys) and c.staff_kind = 'persona'
$function$;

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
      and not exists (select 1 from pool_answered a where a.reply = x.id and a.staff = c.staff)
      -- A reply a failed turn gave up on: refused once by the provider, or rejected twice (record_turn_attempt, 0419). A failed (transport or database) attempt leaves it waiting.
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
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
    from (select g.act, g.at from persona_tags g where g.tagged = c.id and g.at >= pool_waiting_in_thread.since and g.thread = pool_waiting_in_thread.in_thread order by g.at desc, g.act desc offset 0) g
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind, y.seq from acts y join characters w on w.id = y.character and w.staff is null where y.id = g.act offset 0) x
    where (x.kind = 'post' or x.kind = 'spin' and x.seq = 1)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_answered a where a.reply = x.id and a.staff = c.staff)
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by g.at desc, g.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_thread.staff_keys) and c.staff_kind = 'persona'
$function$;

CREATE OR REPLACE FUNCTION public.pool_waiting_in_board(in_board uuid, staff_keys text[], since timestamp with time zone)
 RETURNS TABLE(staff text, thread uuid, act uuid, author uuid, at timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select p.id, p.thread from acts p
    join threads pt on pt.id = p.thread and pt.board = pool_waiting_in_board.in_board
    where p.character = c.id and p.kind = 'post'
      and p.created_at >= pool_waiting_in_board.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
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
      and not exists (select 1 from pool_answered a where a.reply = x.id and a.staff = c.staff)
      -- A reply a failed turn gave up on: refused once by the provider, or rejected twice (record_turn_attempt, 0419). A failed (transport or database) attempt leaves it waiting.
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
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
    from (select g.act, g.at from persona_tags g join threads bt on bt.id = g.thread and bt.board = pool_waiting_in_board.in_board where g.tagged = c.id and g.at >= pool_waiting_in_board.since order by g.at desc, g.act desc offset 0) g
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind, y.seq from acts y join characters w on w.id = y.character and w.staff is null where y.id = g.act offset 0) x
    where (x.kind = 'post' or x.kind = 'spin' and x.seq = 1)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_answered a where a.reply = x.id and a.staff = c.staff)
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by g.at desc, g.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_board.staff_keys) and c.staff_kind = 'persona'
$function$;


-- ---- 4. pool_mentioned ----

create or replace function pool_mentioned(timestamptz, timestamptz) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with
  names as (
    select cp.staff, cp.id
    from characters_public cp
    where cp.staff is not null and cp.office is distinct from 'developer' and cp.office is distinct from 'anonymous' and cp.office is distinct from 'agency'
  ),
  hits as (
    select p.id, p.thread, p.created_at, n.staff
    from acts_public p
    -- A staff character's words alone: a player's tag summons the persona (persona_tags), and is answered as a reply is. A post under an author veil reads as the anonymous stand-in, a staff character that wrote nothing.
    join characters_public w on w.id = p.character and w.staff is not null and w.office is distinct from 'anonymous'
    cross join lateral mention_ids(p.current_payload ->> 'body') m
    join names n on n.id = m.id
    where p.kind = 'post' and p.created_at >= $1 and p.created_at < $2 and p.current_payload ->> 'body' like '%@[%' and n.id is distinct from p.character
  ),
  ranked as (
    select h.*, row_number() over (partition by h.staff order by h.created_at desc, h.id desc) as rn, count(*) over (partition by h.staff) as n from hits h
  )
  select coalesce(jsonb_agg(jsonb_build_object('staff', r.staff, 'act', r.id, 'thread', r.thread, 'n', r.n) order by r.staff, r.created_at desc, r.id desc), '[]'::jsonb)
  from ranked r where r.rn <= 5
$$;

-- ---- 5. rule_request ----

CREATE OR REPLACE FUNCTION public.rule_request(staff_key text, request_act uuid, turn_act uuid, ruling text, move jsonb, weekly_moves numeric DEFAULT NULL::numeric, bank_cap numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  who uuid;
  office text;
  req record;
  turn record;
  prior staff_requests%rowtype;
  result jsonb;
  final text := rule_request.ruling;
  why text;
  made bigint;
  written bigint;
begin
  if rule_request.ruling is null or rule_request.ruling not in ('fulfill', 'reject', 'confer') then
    raise exception 'a request is ruled fulfill, reject or confer' using errcode = '22023';
  end if;
  select c.id into who from characters c where c.staff = rule_request.staff_key;
  if not found then raise exception 'there is no staff member "%"', rule_request.staff_key using errcode = '22023'; end if;
  select o.office into office from staff_office_now o where o.staff = rule_request.staff_key;
  if office is null or office not in ('boss', 'mod') then raise exception 'only the Boss and a Mod Bot rule on a request' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.request-ask.' || rule_request.staff_key || '.' || rule_request.request_act::text, 0));
  select * into prior from staff_requests q where q.staff = rule_request.staff_key and q.request_act = rule_request.request_act;
  if found then return jsonb_build_object('request', prior.id, 'ruling', prior.ruling, 'move', prior.move, 'existing', true); end if;
  select a.thread, a.kind, a.seq, a.target_act_id, a.character into req from acts a where a.id = rule_request.request_act;
  if not found or not (req.kind = 'post' or req.kind = 'spin' and req.seq = 1) or req.thread is null then raise exception 'a request is a reply' using errcode = '22023'; end if;
  -- How pool_waiting_in_thread finds what waits on a persona: a post that tags the one who rules (persona_tags; a spin's opening Act too), or a reply that names its target, or, with none, quotes a post of theirs in this thread (0694).
  if not exists (select 1 from persona_tags g where g.act = rule_request.request_act and g.tagged = who)
     and (req.kind <> 'post' or req.target_act_id is null and not exists (select 1 from post_quotes q join acts m on m.id = q.quoted
      where q.act = rule_request.request_act and m.character = who and m.thread = req.thread and (m.kind = 'post' or m.kind = 'spin' and m.seq = 1))) then
    raise exception 'a request is a reply' using errcode = '22023';
  end if;
  select a.thread, a.kind, a.character into turn from acts a where a.id = rule_request.turn_act;
  if not found or turn.kind <> 'post' or turn.character is distinct from who then raise exception 'the turn is the persona''s own post' using errcode = '22023'; end if;
  if turn.thread is distinct from req.thread then raise exception 'the request and the turn are in one thread' using errcode = '22023'; end if;
  if req.character = who then raise exception 'a persona does not rule on its own post' using errcode = '22023'; end if;

  -- The same move, if it already stands for the request, is the one granted: nothing more is queued or spent (request_granted).
  if rule_request.ruling = 'fulfill' then made := request_granted(rule_request.request_act, rule_request.move); end if;
  if rule_request.ruling = 'fulfill' and made is null then
    if office = 'boss' then
      result := apply_boss_move(rule_request.staff_key, rule_request.move, rule_request.request_act, rule_request.weekly_moves, rule_request.bank_cap);
    else
      result := apply_mod_move(rule_request.staff_key, rule_request.move, rule_request.request_act);
    end if;
    -- `existing`: this staff member's move for the request, made while this call waited for the meeting, or another move, or one that no longer stands. Only the first is the move granted.
    made := case when (result ->> 'queued')::boolean then (result ->> 'move')::bigint
                 when (result ->> 'existing')::boolean then request_granted(rule_request.request_act, rule_request.move) end;
    if made is null then
      final := 'confer';
      why := case when (result ->> 'existing')::boolean then 'the Boss has already made a move for that request' else coalesce(result ->> 'reason', 'the move was not made') end;
    end if;
  end if;
  insert into staff_requests (request_act, thread, asker, staff, turn_act, ruling, move, office)
  values (rule_request.request_act, req.thread, req.character, rule_request.staff_key, rule_request.turn_act, final, made, office) returning id into written;
  return jsonb_build_object('request', written, 'ruling', final, 'move', made, 'existing', false)
    || case when why is not null then jsonb_build_object('asked', 'fulfill', 'reason', why) else '{}'::jsonb end;
end $function$;

-- ---- 6. the fill, the trigger and the catch-up ----

create function public.acts_persona_tags() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform write_persona_tags(new);
  exception when others then
    -- A player's words are never lost to this table. Mend: select write_persona_tags(a) from acts a where a.id = <the id logged>.
    raise log 'persona_tags: % was not listed (%)', new.id, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.acts_persona_tags() from public, anon, authenticated, service_role;

-- The posts and spins of the last 48 hours, the default wait; an edit is another kind and adds nothing. The list is what the catch-up does not read again.
create temp table persona_tags_looked on commit drop as
  select id from public.acts where kind in ('post', 'spin') and created_at >= now() - interval '48 hours';
analyze persona_tags_looked;
select public.write_persona_tags(a) from persona_tags_looked l join public.acts a on a.id = l.id where a.payload ->> 'body' like '%@[%';

lock table public.acts in share row exclusive mode;

create trigger acts_persona_tags after insert on public.acts for each row
  when (new.kind in ('post', 'spin') and new.payload ->> 'body' like '%@[%')
  execute function public.acts_persona_tags();

-- The catch-up, while writes wait: the window's ids come from an index, and each late Act is fetched by its key.
with late as materialized (
  select p.id from public.acts p where p.kind in ('post', 'spin') and p.created_at >= now() - interval '48 hours'
    and not exists (select 1 from persona_tags_looked l where l.id = p.id)
)
select public.write_persona_tags(x) from late cross join lateral (select a from public.acts a where a.id = late.id offset 0) y(x) where (x).payload ->> 'body' like '%@[%';
analyze public.persona_tags;

commit;
