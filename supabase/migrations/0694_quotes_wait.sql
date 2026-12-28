-- A reply waits on every staff character it quotes (docs/plans/2026-12-28-staff-quotes-plan.md, Task 4; design docs/plans/2026-12-28-staff-quotes-design.md, sections 4 and 6). The waiting replies are read from post_quotes
-- (0689), so a post that quotes posts of two personas waits on both, and each answers it, gives it up and is locked out of it for itself. No Act is touched ("Append-only").
--
--   1. post_quotes           gains `at`, the quoting Act's created_at, so that one index bounds and orders the replies to a post by time. The table is append-only and players write it, so it is not updated: a second
--                            table is filled beside it, and takes its name, its keys, grants and append-only triggers. A new trigger, post_quotes_at, sets `at` on every insert, so no writer names it.
--   2. pool_answered         gains `staff`, the persona that answered, filled from its turn; the key becomes (reply, staff). No foreign key on it: it is the turn's, whose staff has one, and one here would lock
--                            characters. The fill is one update with the no-update trigger off, then `enable always` again (it fires always).
--   3. pool_answered_staff   a new trigger that sets `staff` from the row's own turn on every insert, so the column cannot disagree with pool_turns, and a write_staff_turn that began before this file committed, which
--                            inserts (reply, turn) alone, still lands its paid turn.
--   4. pool_waiting_rows, pool_waiting_in_thread, pool_waiting_in_board   found through post_quotes in place of target_act_id; the reply is in the persona's post's thread; answers and attempts count for the persona
--                            whose they are. pool_waiting lists a reply once however many of a persona's posts it quotes.
--   5. record_turn_attempt, write_staff_turn   count the replies named, not the rows the read lists; write_staff_turn refuses what this persona answered, not what another did.
--   6. rule_request (0424)   also takes a reply with no target that quotes a post of the one who rules, since such a post waits now; without this the turn would stand and its ruling be lost.
--                            The same move, if it already stands for the request, whoever on staff made it, is recorded as the one granted, and nothing is queued or spent. Another move of the Boss's, or one that
--                            has ended, is no longer taken for a grant.
--   7. move_about, request_granted   new: what a move acts on, and that standing move. requests_ruled (0424) reads it too: a meeting that grants the second copy of a request records the same move and writes no second reply, where it recorded a refusal.
--   8. system_tick (0580)    owes no line that a request lapsed to an asker who was given a move for it.
--
-- On a live server, in one transaction. What is locked, in this order: nothing while the new post_quotes is filled, keyed and indexed (it only reads); pool_answered, `access exclusive`, from step 2 to the commit,
-- which holds staff turns, pool_waiting and the presence box; then post_quotes, `access exclusive`, from the catch-up to the commit, which holds posts that quote and reads of the list. The time under lock is one
-- update of pool_answered and one read of each post_quotes table. The order is fixed: a staff turn reads pool_answered before it writes post_quotes, so the reverse would deadlock with it.
-- A call in flight: a post waiting on post_quotes at the commit finds the new table by name and is listed; an old write_staff_turn lands its row through the trigger of step 3 (all but one
-- that waited on the lock for a reply quoting two posts of its persona: it counts rows, is refused, and the reply waits for the next round); a post committed during the fill is
-- found by the catch-up (READ COMMITTED: each statement sees every commit up to the lock), and one in flight at the lock is waited for.
-- Masks: the reads say what they said, of the same public posts: who is quoted is public, and `at` is the Act's own public time. No API role may read either table or run the trigger functions. Ways out: no state is
-- added. A reply waiting on two personas stops waiting on each by itself, as before: answered, given up on, or past the wait.
-- Cost at a busy instance's scale: each waiting read probes the persona's posts, and for each the quotes of it since the wait began, newest first and capped at 200, whatever the instance holds.

begin;
set local statement_timeout = 0;

-- ---- 1. post_quotes, filled beside the old one with no lock ----

create table public.post_quotes_new (
  act uuid not null,
  n integer not null constraint post_quotes_n_check check (n >= 1),
  quoted uuid not null,
  at timestamptz not null
);
-- A left join: a row whose Act were missing would refuse the migration, never be left behind.
insert into public.post_quotes_new (act, n, quoted, at)
select q.act, q.n, q.quoted, a.created_at from public.post_quotes q left join public.acts a on a.id = q.act;
alter table public.post_quotes_new add constraint post_quotes_new_pkey primary key (act, n), add constraint post_quotes_new_quoted_act_key unique (quoted, act);
create index post_quotes_quoted_at on public.post_quotes_new (quoted, at, act);
analyze public.post_quotes_new;
alter table public.post_quotes_new enable row level security;
revoke all on table public.post_quotes_new from public, anon, authenticated, service_role;

-- ---- 2. pool_answered ----

alter table public.pool_answered add column staff text;
alter table public.pool_answered disable trigger pool_answered_no_update;
update public.pool_answered p set staff = t.staff from public.pool_turns t where t.id = p.turn;
alter table public.pool_answered enable always trigger pool_answered_no_update;
alter table public.pool_answered
  alter column staff set not null,
  drop constraint pool_answered_pkey,
  add constraint pool_answered_pkey primary key (reply, staff);

-- ---- 3. the persona of an answer is its turn's ----

-- A row of no turn keeps a null staff, and is refused.
create function public.pool_answered_staff() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.staff := (select t.staff from pool_turns t where t.id = new.turn);
  return new;
end $$;
revoke all on function public.pool_answered_staff() from public, anon, authenticated, service_role;
create trigger pool_answered_staff before insert on public.pool_answered for each row execute function public.pool_answered_staff();

-- ---- 1, continued: the lock, the catch-up and the swap ----

lock table public.post_quotes in access exclusive mode;

with late as materialized (
  select q.act, q.n, q.quoted from public.post_quotes q where not exists (select 1 from public.post_quotes_new k where k.act = q.act and k.n = q.n)
)
insert into public.post_quotes_new (act, n, quoted, at)
select l.act, l.n, l.quoted, a.created_at from late l left join public.acts a on a.id = l.act;

drop table public.post_quotes;
alter table public.post_quotes_new rename to post_quotes;
alter table public.post_quotes rename constraint post_quotes_new_pkey to post_quotes_pkey;
alter table public.post_quotes rename constraint post_quotes_new_quoted_act_key to post_quotes_quoted_act_key;

create trigger post_quotes_no_update before update or delete on public.post_quotes for each row execute function public.post_quotes_append_only();
create trigger post_quotes_no_truncate before truncate on public.post_quotes for each statement execute function public.post_quotes_append_only();
alter table public.post_quotes enable always trigger post_quotes_no_update;
alter table public.post_quotes enable always trigger post_quotes_no_truncate;

-- A row of no Act keeps a null `at`, and is refused. An import, which runs as a replica, carries the column.
create function public.post_quotes_at() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.at := (select a.created_at from acts a where a.id = new.act);
  return new;
end $$;
revoke all on function public.post_quotes_at() from public, anon, authenticated, service_role;
create trigger post_quotes_at before insert on public.post_quotes for each row execute function public.post_quotes_at();

-- ---- 4. the waiting reads ----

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
    order by q.at desc, q.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_rows.staff_keys) and c.staff_kind = 'persona'
    -- Public: the persona's post is not under a live author veil (a veiled reply was left out above, and is named nowhere).
    and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = mine.id)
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
    order by q.at desc, q.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_thread.staff_keys) and c.staff_kind = 'persona'
    -- Public: the persona's post is not under a live author veil (a veiled reply was left out above, and is named nowhere).
    and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = mine.id)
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
    order by q.at desc, q.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_board.staff_keys) and c.staff_kind = 'persona'
    -- Public: the persona's post is not under a live author veil (a veiled reply was left out above, and is named nowhere).
    and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = mine.id)
$function$;

CREATE OR REPLACE FUNCTION public.pool_waiting(staff_keys text[], since timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('staff', g.staff, 'thread', g.thread,
      'heat', coalesce((select sum(tt.count) from pool_turns t join reaction_tallies_open tt on tt.act = t.post_act where t.staff = g.staff and t.thread = g.thread), 0),
      'replies', g.replies) order by g.staff, g.thread), '[]'::jsonb)
  -- A reply that quotes two posts of a persona is one reply waiting on it.
  from (
    select t.staff, t.thread, t.replies
    from (select r.staff, r.thread, jsonb_agg(jsonb_build_object('act', r.act, 'author', r.author, 'at', r.at) order by r.at, r.act) as replies,
                 row_number() over (partition by r.staff order by max(r.at) desc, r.thread) as rank
          from (select w.*, row_number() over (partition by w.staff, w.thread order by w.at desc, w.act desc) as n
                from (select distinct * from pool_waiting_rows(staff_keys, since)) w) r
          where r.n <= 20 group by r.staff, r.thread) t
    where t.rank <= 12) g
$function$;

-- ---- 5. the two writers ----

CREATE OR REPLACE FUNCTION public.record_turn_attempt(staff_key text, in_session bigint, in_thread uuid, answers uuid[], outcome text, paid boolean, in_chars integer)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  sess staff_sessions;
  wanted uuid[];
  made bigint;
begin
  select * into sess from staff_sessions s where s.id = in_session;
  if sess.id is null or sess.staff is distinct from staff_key then
    raise exception 'that session is not %''s', staff_key using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if coalesce(cardinality(answers), 0) = 0 or array_position(answers, null) is not null then
    raise exception 'an attempt names the replies it answers' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  select array_agg(distinct x) into wanted from unnest(answers) x;
  if (select count(distinct w.act) from pool_waiting_in_thread(in_thread, array[staff_key], now() - coalesce(((select g.value from settings g where g.key = 'pool') -> 'turns' ->> 'waitHours')::integer, 48) * interval '1 hour') w
      where w.act = any (wanted)) is distinct from cardinality(wanted) then
    raise exception 'an attempt names the replies waiting on its own posts in its thread' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  insert into pool_attempts (day, staff, session, thread, outcome, paid, chars)
  values (sess.day, staff_key, in_session, in_thread, record_turn_attempt.outcome, record_turn_attempt.paid, in_chars) returning id into made;
  insert into pool_attempt_replies (attempt, reply) select made, x from unnest(wanted) x;
  return made;
end $function$;

CREATE OR REPLACE FUNCTION public.write_staff_turn(staff_key text, in_session bigint, in_thread uuid, quoting uuid, answers uuid[], body text, in_chars integer, in_ruling jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  who uuid;
  sess staff_sessions;
  wanted uuid[];
  written jsonb;
  made bigint;
  out jsonb;
  ruled jsonb;
begin
  select c.id into who from characters c where c.staff = staff_key and c.staff_kind = 'persona';
  if who is null then raise exception 'there is no persona "%"', staff_key using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kayfabb-staff-turn:' || staff_key, 0));
  select * into sess from staff_sessions s where s.id = in_session;
  if sess.id is null or sess.staff is distinct from staff_key then
    raise exception 'that session is not %''s', staff_key using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if not (sess.starts_at <= now() and now() < sess.ends_at) then
    raise exception 'that session is not open now' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  select coalesce(array_agg(distinct x), '{}') into wanted from unnest(answers) x;
  if cardinality(wanted) = 0 or write_staff_turn.quoting is null or not (write_staff_turn.quoting = any (wanted)) then
    raise exception 'a turn quotes one of the replies it answers' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- A persona answers a reply once; another persona it quotes may answer it too. Two guards: the persona's lock above serializes its turns, so the second of two racing turns finds the first's pool_answered rows here; and
  -- pool_answered's primary key (reply, staff) refuses a duplicate whatever got past this read, rolling the whole turn back.
  if exists (select 1 from pool_answered p where p.reply = any (wanted) and p.staff = staff_key) then
    raise exception 'a reply is answered once' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- Each answer is waiting now, by the very read that finds waiting replies (pool_waiting_in_thread): a public post by a character that is not staff, quoting a post of this persona in this thread, within the wait, not
  -- under an author veil, not in a thread the persona is locked out of. That read lists a reply once for each post of the persona it quotes.
  if (select count(distinct w.act) from pool_waiting_in_thread(in_thread, array[staff_key], now() - coalesce(((select g.value from settings g where g.key = 'pool') -> 'turns' ->> 'waitHours')::integer, 48) * interval '1 hour') w
      where w.act = any (wanted)) is distinct from cardinality(wanted) then
    raise exception 'a turn answers the replies waiting on its own posts in its thread' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  perform within('body', body, 'postMaxLength');
  written := write_staff_act(staff_key, 'post', in_thread, write_staff_turn.quoting, jsonb_build_object('body', resolve_tags(body, who)));
  perform staff_post_alerts((written ->> 'id')::uuid, answers);
  insert into pool_turns (day, staff, session, thread, post_act, quoting, chars)
  values (sess.day, staff_key, in_session, in_thread, (written ->> 'id')::uuid, write_staff_turn.quoting, in_chars) returning id into made;
  insert into pool_answered (reply, turn) select x, made from unnest(wanted) x;
  out := jsonb_build_object('turn', made, 'post', written);
  if in_ruling is not null and in_ruling <> 'null'::jsonb then
    begin
      ruled := rule_request(staff_key, (in_ruling ->> 'reply')::uuid, (written ->> 'id')::uuid, in_ruling ->> 'ruling', nullif(in_ruling -> 'move', 'null'::jsonb),
        (in_ruling ->> 'weekly_moves')::numeric, (in_ruling ->> 'bank_cap')::numeric);
      out := out || jsonb_build_object('ruling', ruled);
    exception when invalid_parameter_value or check_violation or invalid_text_representation then
      out := out || jsonb_build_object('refused', jsonb_build_object('code', sqlstate, 'message', sqlerrm));
    end;
  end if;
  return out;
end $function$;

-- ---- 6. One move for one request ----

-- move_about: what a move acts on, for the kinds a request may draw: the thread moved, the rule and its board, the member with the group and its board, the board renamed or merged, the name of the board made. Two moves of a kind about
-- the same thing are one move on other terms (a length, a band, the board a thread goes to, a new name); about different things they are two moves. A kind not listed is told apart by all its params.
create function move_about(kind text, params jsonb) returns jsonb language sql immutable set search_path to 'public', 'pg_temp' as $$
  select case kind
    when 'moveThread' then jsonb_build_array(lower(params ->> 'thread'))
    when 'setRule' then jsonb_build_array(lower(params ->> 'board'), params ->> 'predicate', lower(params ->> 'param'))
    when 'conferGroup' then jsonb_build_array(lower(params ->> 'character'), params ->> 'group', lower(params ->> 'board'))
    when 'renameBoard' then jsonb_build_array(lower(params ->> 'board'))
    when 'mergeBoard' then jsonb_build_array(lower(params ->> 'board'))
    when 'createBoard' then jsonb_build_array(lower(btrim(params ->> 'name')))
    else params end
$$;
revoke execute on function move_about(text, jsonb) from public, anon, authenticated;

-- request_granted: the move that was made for the request, by anyone on staff, of the kind asked and about the same thing, and still stands: not held, not refused, and once landed neither ended nor past its time. Null when there is
-- none. Since a post may be a request of two staff, the second to grant it is granted this one, whatever terms the second named. One probe of queued_moves_cause for each staff member. It takes no lock: where a
-- Mod's turn overlaps a meeting's grant of the same request, each may queue the move, as two staff's moves for one post always could, and each is paid for and logged as its own.
create function request_granted(request_act uuid, move jsonb) returns bigint language sql stable set search_path to 'public', 'pg_temp' as $$
  select q.id from characters c join queued_moves q on q.staff = c.staff and q.cause_act = request_granted.request_act
  where c.staff is not null and q.kind = request_granted.move ->> 'kind' and move_about(q.kind, q.params) = move_about(q.kind, request_granted.move -> 'params')
    and q.held_at is null and q.refused_at is null
    and (q.landed_act is null or (coalesce(move_expires_at(q.landed_act) > now(), true) and not exists (select 1 from acts e where e.kind = 'move_end' and e.target_act_id = q.landed_act)))
  order by q.id limit 1
$$;
revoke execute on function request_granted(uuid, jsonb) from public, anon, authenticated;

-- ---- 7. rule_request ----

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
  select a.thread, a.kind, a.target_act_id, a.character into req from acts a where a.id = rule_request.request_act;
  if not found or req.kind <> 'post' or req.thread is null then raise exception 'a request is a reply' using errcode = '22023'; end if;
  -- A reply names its target, or, with none, quotes a post of the one who rules in this thread: how pool_waiting_in_thread finds what waits on a persona (0694).
  if req.target_act_id is null and not exists (select 1 from post_quotes q join acts m on m.id = q.quoted
      where q.act = rule_request.request_act and m.character = who and m.thread = req.thread and (m.kind = 'post' or m.kind = 'spin' and m.seq = 1)) then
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

-- ---- 8. requests_ruled ----

CREATE OR REPLACE FUNCTION public.requests_ruled(in_meeting bigint, answers jsonb, room integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  most integer := coalesce((select (s.value ->> 'meetingMost')::integer from settings s where s.key = 'staffRequests'), 10);
  boss text := current_boss();
  post_most integer := (select (s.value #>> '{}')::integer from settings s where s.key = 'postMaxLength');
  left_room integer := greatest(coalesce(requests_ruled.room, 0), 0);
  ans jsonb;
  n integer := 0;
  rid bigint;
  rq staff_requests%rowtype;
  decided text;
  line text;
  result jsonb;
  made bigint;
  why text;
  said uuid;
  unsaid text;
  spent integer := 0;
  out jsonb := '[]';
  skipped jsonb := '[]';
begin
  if not exists (select 1 from meetings x where x.id = requests_ruled.in_meeting) then
    raise exception 'there is no meeting %', requests_ruled.in_meeting using errcode = '22023';
  end if;
  if jsonb_typeof(answers) is distinct from 'array' then
    return jsonb_build_object('spent', 0, 'rulings', out, 'skipped', skipped);
  end if;
  if boss is null then raise exception 'there is no Boss to rule on a request' using errcode = '22023'; end if;
  for ans in select value from jsonb_array_elements(answers) loop
    n := n + 1;
    rid := case when jsonb_typeof(ans) = 'object' and jsonb_typeof(ans -> 'id') = 'number' and (ans ->> 'id') ~ '^[0-9]{1,15}$' then (ans ->> 'id')::bigint end;
    if n > most then
      skipped := skipped || jsonb_build_array(jsonb_build_object('id', rid, 'why', 'a meeting reads at most ' || most || ' answers'));
      continue;
    end if;
    if rid is null then skipped := skipped || jsonb_build_array(jsonb_build_object('id', null, 'why', 'an answer names a request by its id')); continue; end if;
    decided := ans ->> 'ruling';
    if decided is null or decided not in ('fulfill', 'reject') then
      skipped := skipped || jsonb_build_array(jsonb_build_object('id', rid, 'why', 'an answer rules fulfill or reject'));
      continue;
    end if;
    -- The tick's pass try-locks this key before it replies and writes its lapse; a meeting that holds it is waited for, so the lapse is the one that is left to the next tick.
    perform pg_advisory_xact_lock(hashtextextended('kayfabb.request.' || rid, 0));
    select * into rq from staff_requests q where q.id = rid;
    if not found or rq.ruling <> 'confer' or exists (select 1 from staff_request_rulings g where g.request = rid) then
      skipped := skipped || jsonb_build_array(jsonb_build_object('id', rid, 'why', 'that request is not waiting'));
      continue;
    end if;
    if not exists (select 1 from acts_public a where a.id = rq.request_act and a.hidden is not true) then
      skipped := skipped || jsonb_build_array(jsonb_build_object('id', rid, 'why', 'that request post is no longer public'));
      continue;
    end if;
    line := nullif(btrim(coalesce(ans ->> 'line', ''), E' \t\n\r\f\v'), '');
    if line is not null and post_most is not null then line := left(line, post_most); end if;
    made := null;
    why := null;
    said := null;
    if decided = 'fulfill' then
      made := request_granted(rq.request_act, ans -> 'move');
      if made is not null then
        -- Granted already, in a turn or in this meeting: the same move, nothing spent, and the post that told the asker stands for this one too. Where that post was not written, this one is.
        select x.told into said from (
          select case when g.move = made then g.post_act else q.turn_act end as told, q.id
          from characters c join staff_requests q on q.staff = c.staff and q.request_act = rq.request_act left join staff_request_rulings g on g.request = q.id
          where c.staff is not null and coalesce(g.move, q.move) = made) x
        where x.told is not null order by x.id limit 1;
      elsif spent >= left_room then
        decided := 'reject';
        why := 'the bank could not pay for another move';
        line := null;
      else
        result := boss_move_queue(boss, ans -> 'move', rq.request_act, requests_ruled.in_meeting);
        if (result ->> 'queued')::boolean then
          made := (result ->> 'move')::bigint;
          spent := spent + 1;
        else
          decided := 'reject';
          line := null;
          why := case when (result ->> 'existing')::boolean then 'the Boss has already made a move for that request' else coalesce(result ->> 'reason', 'the move was not made') end;
        end if;
      end if;
    end if;
    unsaid := null;
    begin
      if said is null then said := boss_request_reply(boss, rq.thread, rq.request_act, case when decided = 'fulfill' then 'requestGranted' else 'requestRefused' end, line); end if;
    exception when others then
      said := null;
      unsaid := 'the Boss''s reply was not posted: ' || sqlerrm;
      raise warning 'requests_ruled: the reply to request % was not posted: % (%)', rid, sqlerrm, sqlstate;
    end;
    insert into staff_request_rulings (request, ruling, move, meeting, post_act, reason)
    values (rid, decided, made, requests_ruled.in_meeting, said, left(nullif(concat_ws('; ', why, unsaid), ''), 500));
    out := out || jsonb_build_array(jsonb_build_object('id', rid, 'requestAct', rq.request_act, 'thread', rq.thread, 'staff', rq.staff, 'ruling', decided, 'move', made, 'reason', why,
      'postAct', said, 'replyFailed', unsaid));
  end loop;
  return jsonb_build_object('spent', spent, 'rulings', out, 'skipped', skipped);
end $function$;

-- ---- 9. system_tick ----

CREATE OR REPLACE FUNCTION public.system_tick()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  enabled boolean := coalesce((select s.value = 'true'::jsonb from settings s where s.key = 'systemEnabled'), false);
  check_every interval := make_interval(mins => coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'demandCheckMinutes'), 5));
  cap integer := coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'demandChecksPerTick'), 40);
  budget_ends timestamptz := clock_timestamp() + make_interval(secs => coalesce(nullif(current_setting('kayfabb.tick_budget_seconds', true), '')::numeric, 20));
  due record;
  inforce record;
  written uuid;
  why text;
  clash text;
  ended_by text;
  counted jsonb;
  expires timestamptz;
  did_end boolean;
  landed integer := 0;
  met integer := 0;
  expired integer := 0;
  failed integer := 0;
  unmet integer := 0;
  arcs integer := 0;
  awards_failed integer := 0;
  checked integer := 0;
  out_of_time boolean := false;
  superseded integer := 0;
  filed integer := 0;
  tries integer;
  late record;
  check_at timestamptz;
  filing_grace interval := make_interval(mins => coalesce((select (s.value #>> '{filingGraceMinutes}')::integer from settings s where s.key = 'modBots'), 10));
  boss text := current_boss();
  -- The instant the open season's Boss was seated: the latest Boss-changing handover of the open season (a departure's included), else the season's start.
  handed timestamptz := coalesce((select h.at from season_boss_changes h join seasons x on x.id = h.season and x.ends_at is null order by h.landed_at desc, h.handover desc limit 1),
                                  (select x.starts_at from seasons x where x.ends_at is null));
  grace interval := make_interval(days => coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'inheritanceGraceDays'), 3));
  first_before uuid;
  was record;
  dep record;
  lp jsonb;
  rk text;
  resolved uuid;
  lapsed_n integer := 0;
  rq record;
  asked record;
  owed_late record;
  owed_error text;
  owed_paid integer := 0;
  rq_public boolean;
  mt uuid;
  ann_mt uuid;
  ann_why text;
  place_mt uuid;
  place_why text;
  act_p jsonb;
  quiz_grace interval := make_interval(mins => coalesce((select (s.value ->> 'quizWriteMinutes')::integer from settings s where s.key = 'modBots'), 15));
  quiz_late record;
  quiz_bank jsonb;
  quiz_banked integer := 0;
  conc_grace interval := make_interval(mins => coalesce((select (s.value ->> 'concessionWriteMinutes')::integer from settings s where s.key = 'modBots'), 15));
  conc_late record;
  conc_lapsed integer := 0;
  ban_late record;
  ban_lapsed integer := 0;
  -- Owed concessions and ban entries are read from the open sets (concessions_owed_open, bans_owed_open), which hold only what is unpaid and have no age bound: no debt is too old to be paid, and a paid one leaves the set.
  posted_now jsonb;
  unruled record;
  apologies_returned integer := 0;
  returns_end timestamptz;
begin
  if not pg_try_advisory_xact_lock(hashtext('kayfabb.system_tick')) then return jsonb_build_object('skipped', true); end if;

  -- The one lock order (0339): the global place key before anything is written. A lasting move due to land, or one in force that this tick may end (an expiry, a demand met, a superseded one), writes places, so
  -- the key is taken first. A landing move also opens a thread of its own on the system board and writes its Act into it, a thread no one else holds until the tick commits; an admin's reversal takes the key
  -- and only then writes its end into the move's thread. A non-lasting landing therefore has no row a reversal waits for, and the key is needed only where a lasting move is due or in force, which is the test
  -- below. The one key is held to the end of the tick; the tick's own rows are the only thing it waits for before it is taken.
  if exists (select 1 from queued_moves q join move_kinds k on k.key = q.kind
             where k.lasting and q.landed_act is null and q.held_at is null and q.refused_at is null and q.go_live_at <= now())
     or exists (select 1 from open_moves o join acts a on a.id = o.move_act join move_kinds k on k.key = a.payload ->> 'kind' where k.lasting) then
    perform lock_thread_places();
  end if;

  -- 1. Landing: only while The System is on. A landed move is written in a thread of its own on the staff's board (below), so it needs no thread made beforehand.
  if enabled then
    for due in
      select q.id, q.staff, q.kind, q.params, q.demand, q.expires_at, q.admin_description, q.bundle, q.depends_on, q.line from queued_moves q where q.landed_act is null and q.held_at is null and q.refused_at is null and q.go_live_at <= now() order by q.go_live_at, q.id for update skip locked
    loop
      -- A machine move is checked against the machine as it is now, so it waits for the machine's one lock (0141's admin functions take it to take a pack off sale or
      -- reorder), taken here and not inside the block below so that a timeout is not swallowed as a failed move. Without it a Pull landing as an admin took the last pack
      -- holding its card off sale could each miss the other and leave a Pull with no pack on sale. The tick holds only queued_moves rows (and Acts it inserts) when it
      -- waits here, and those functions never lock those rows, so there is no cycle. Taken only when a machine move is about to be checked, and held to the end of
      -- the tick, so the checks below read what the admin committed.
      if due.kind in ('pullSlot', 'repriceSlot', 'flashSale') then perform pg_advisory_xact_lock(hashtext('kayfabb.machine')); end if;
      begin
        -- A part of a bundle (0329) lands after the parts it builds on, and not before: one of them still waiting, and this one waits; one refused, and it is refused with it (nothing
        -- will ever make the board it names); one held (an admin's hold follows its dependents at once, so this only meets a row queued after the hold), and it is held with it. Then each
        -- role in its params is the board the part it names made, in the Act, so the Act says which board it moved to and the log can name it.
        lp := due.params;
        if due.depends_on is not null then
          select d.id, d.held_at, d.held_by, d.refused_at, d.role into dep from queued_moves d
          where d.id = any (due.depends_on) and d.landed_act is null order by (d.refused_at is not null) desc, (d.held_at is not null) desc, d.id limit 1;
          if found then
            if dep.refused_at is not null then
              update queued_moves set failed_at = now(), failure = left('that move cannot land: the move it builds on was refused', 500), refused_at = now() where id = due.id;
            elsif dep.held_at is not null then
              update queued_moves set held_at = dep.held_at, held_by = dep.held_by where id = due.id;
            end if;
            continue;
          end if;
        end if;
        for rk in select e.key from jsonb_each(lp) e where jsonb_typeof(e.value) = 'object' and e.value ? 'role' loop
          resolved := case when (lp -> rk) ? 'beat'
            then beat_role_board(meeting_season((select q.meeting from queued_moves q where q.id = due.id)), due.staff, lp #>> array[rk, 'beat'], lp #>> array[rk, 'role'], lp #>> array[rk, 'of'])
            else role_board(due.bundle, lp #>> array[rk, 'role']) end;
          if resolved is null then exit; end if;
          lp := jsonb_set(lp, array[rk], to_jsonb(resolved::text));
        end loop;
        if resolved is null and exists (select 1 from jsonb_each(lp) e where jsonb_typeof(e.value) = 'object' and e.value ? 'role') then
          update queued_moves set failed_at = now(), failure = left('that move cannot land: a part it names made no board', 500), refused_at = now() where id = due.id;
          continue;
        end if;
        -- Two rules that conflict may have waited together; the one that lands second meets the first. It is refused for good, with the reason.
        if due.kind = 'setRule' then
          clash := rule_conflict(nullif(lp ->> 'board', '')::uuid, lp ->> 'predicate', nullif(lp -> 'param', 'null'::jsonb));
          if clash is not null then
            update queued_moves set failed_at = now(), failure = left('that rule would leave no post that follows the rules: ' || clash, 500), refused_at = now() where id = due.id;
            continue;
          end if;
        end if;
        -- The machine's moves are checked against the machine as it is now (0140): a slot an admin has since changed, a card no pack on sale can give, a pull too many.
        -- Refused for good with the reason, as a rule is, and never applied: it is no Act, so nothing was put on the machine and nothing needs reversing.
        if due.kind in ('pullSlot', 'repriceSlot', 'flashSale') then
          clash := machine_move_problem(due.kind, lp, due.demand, (select q.go_live_at from queued_moves q where q.id = due.id), due.expires_at, true);
          if clash is not null then
            update queued_moves set failed_at = now(), failure = left('that machine move cannot land: ' || clash, 500), refused_at = now() where id = due.id;
            continue;
          end if;
        end if;
        -- The three moves that build the board are checked against the boards and threads as they are now (0320), as a machine move is against the machine: state changes between
        -- the queue and the landing (a board closed, a thread gone, a merge that would now make a cycle). Refused for good, with the reason; it is no Act, so nothing needs reversing.
        if due.kind in ('createBoard', 'moveThread', 'mergeBoard') then
          -- The writers of a place wait for each other (0339): the global key (already held, taken before the loop; a second take costs nothing), and for a merge the key of the board it closes, which a
          -- thread insert on that board tries shared, so a thread started there is committed before the merge reads its threads, or is refused at once. Both are held to the end of the tick.
          perform lock_thread_places();
          if due.kind = 'mergeBoard' then perform lock_board_closing(safe_uuid(lp ->> 'board')); end if;
          clash := lasting_move_problem(due.kind, lp);
          if clash is not null then
            update queued_moves set failed_at = now(), failure = left('that move cannot land: ' || clash, 500), refused_at = now() where id = due.id;
            continue;
          end if;
          first_before := first_open_board();
        end if;
        -- The Boss's trophy (0208) is checked against the instance as it is now: a character that has since become staff or retired, a trophy it was given meanwhile, a belt it
        -- already holds. Refused for good with the reason, as the machine's moves are, and never applied: it is no Act, so no award was written and nothing needs reversing.
        if due.kind = 'awardTrophy' then
          clash := trophy_move_problem(due.params, due.demand);
          if clash is not null then
            update queued_moves set failed_at = now(), failure = left('that trophy cannot be given: ' || clash, 500), refused_at = now() where id = due.id;
            continue;
          end if;
        end if;
        -- The move's thread (the staff-board threads design, section 6): a part of a bundle goes in the thread of the bundle's earliest landed part, whenever that landed; anything else, and a bundle's first part,
        -- opens a staff thread of its own, titled for its kind. It is opened here, inside this move's block, so a part that fails to land takes its thread with it and the next one that lands opens it again.
        mt := null;
        ann_mt := null;
        ann_why := null;
        place_mt := null;
        place_why := null;
        if due.bundle is not null then
          -- A bundle an announced beat played lands in that beat's announcement thread (arc_announcements, read through the play it announces); one with no announcement (a beat with no `announce` block, or a bundle played
          -- before announcements) goes where 0437 sent it: the thread of the bundle's earliest landed part.
          select n.thread into ann_mt from arc_announcements n join arc_beat_events e on e.id = n.play where e.bundle = due.bundle limit 1;
          mt := ann_mt;
          if mt is null then
            select a.thread into mt from queued_moves p join acts a on a.id = p.landed_act where p.bundle = due.bundle and p.landed_act is not null order by a.created_at, a.seq, a.id limit 1;
          end if;
        end if;
        -- Then the move's own place (move places design, section 3), when neither of those chose: the Act is written there below, and the thread of its own is opened only if that fails.
        if mt is null then select q.place into place_mt from queued_moves q where q.id = due.id; end if;
        if mt is null and place_mt is null then mt := open_staff_thread(due.staff, move_thread_title(due.kind, lp, due.staff)); end if;
        act_p := jsonb_build_object('kind', due.kind, 'params', lp, 'body', case when nullif(btrim(due.line, E' \t\n\r\f\v'), '') is not null then system_line_fill(btrim(due.line, E' \t\n\r\f\v'), due.kind, lp, due.staff)
            else system_line(case when due.kind = 'setRule' then 'ruleSet' else 'moveLanded' end, due.kind, lp, due.staff) end)
          || case when due.demand is not null then jsonb_build_object('demand', due.demand) else '{}'::jsonb end
          || case when due.expires_at is not null then jsonb_build_object('expires_at', due.expires_at) else '{}'::jsonb end;
        if ann_mt is not null then
          -- A part the announcement thread will not take (a refusal of write_staff_act) does not wait on it for good: it falls back to where 0437 sent a bundle (the thread of the bundle's earliest landed part outside the
          -- announcement's, else a thread of its own), and the row says so. A thread moved to another board takes it as before: a move's Act is written in the thread wherever it stands.
          begin
            written := (write_staff_act(due.staff, 'move', ann_mt, null, act_p) ->> 'id')::uuid;
          exception when others then
            ann_why := left(sqlerrm, 300);
            raise warning 'system_tick: queued move % could not land in its announcement thread %: % (%)', due.id, ann_mt, sqlerrm, sqlstate;
            select a.thread into mt from queued_moves p join acts a on a.id = p.landed_act where p.bundle = due.bundle and p.landed_act is not null and a.thread <> ann_mt order by a.created_at, a.seq, a.id limit 1;
            if mt is null then mt := open_staff_thread(due.staff, move_thread_title(due.kind, lp, due.staff)); end if;
            written := (write_staff_act(due.staff, 'move', mt, null, act_p) ->> 'id')::uuid;
          end;
        elsif place_mt is not null then
          -- The chosen thread takes the move now (move_place_refusal) and the write succeeds, else the move lands in a staff thread of its own and the row says why. The write is a sub-block of its own, so a
          -- failure undoes only what it wrote and not the move's other effects; the thread of its own is opened only on the fallback, so none is left empty.
          place_why := move_place_refusal(place_mt);
          if place_why is null then
            begin
              written := (write_staff_act(due.staff, 'move', place_mt, null, act_p) ->> 'id')::uuid;
            exception when others then
              place_why := left(sqlerrm, 300);
              raise warning 'system_tick: queued move % could not land in its place %: % (%)', due.id, place_mt, sqlerrm, sqlstate;
            end;
          end if;
          if place_why is not null then
            mt := open_staff_thread(due.staff, move_thread_title(due.kind, lp, due.staff));
            written := (write_staff_act(due.staff, 'move', mt, null, act_p) ->> 'id')::uuid;
          end if;
        else
          written := (write_staff_act(due.staff, 'move', mt, null, act_p) ->> 'id')::uuid;
        end if;
        update queued_moves set landed_act = written where id = due.id;
        if ann_why is not null then
          update queued_moves set failed_at = now(), failure = left('landed in a thread of its own: the announcement thread would not take it (' || ann_why || ')', 500) where id = due.id;
        end if;
        if place_why is not null then
          update queued_moves set failed_at = now(), failure = left('landed in a thread of its own: its chosen thread would not take it (' || left(place_why, 300) || ')', 500) where id = due.id;
        end if;
        -- A ruling on a player's own character (design section 2): the member a Boss put in a group is told, as is the starter of a thread the Boss moved. A mergeBoard and a group left alert no one.
        if due.kind = 'conferGroup' then
          perform write_alert(safe_uuid(lp ->> 'character'), 'ruling', 'grouped', written, null);
        elsif due.kind = 'moveThread' then
          perform write_alert((select a.character from acts a where a.thread = safe_uuid(lp ->> 'thread') and a.seq = 1), 'ruling', 'threadMoved', written, null);
        end if;
        -- What it was built on, recorded now that it has landed: an admin's reversal of one of them follows it (reverse_move).
        if due.depends_on is not null then
          insert into move_dependencies (act, on_act) select written, d.landed_act from queued_moves d where d.id = any (due.depends_on) and d.landed_act is not null and d.landed_act <> written on conflict do nothing;
        end if;
        -- The award is the move's whole effect and outlasts it: written in this transaction, naming the move's Act, and the move ends at once (`spent`, as a nomination does). If
        -- either fails, the Act goes with them (this block's rollback) and the move is left due, with the failure recorded below.
        if due.kind = 'awardTrophy' then
          insert into trophy_awards (trophy, character, by, act) values (due.params ->> 'trophy', (due.params ->> 'character')::uuid, 'boss', written);
          perform end_move(written, 'spent', 'award');
        end if;
        if due.kind = 'renameBoard' and due.admin_description is not null then
          perform write_describe((lp ->> 'board')::uuid, due.admin_description, written);
        end if;
        -- A made board is a row (its slug from its name), pointing at the Act that made it; a moved thread ends the move of the same thread that was in force, as superseded; then the
        -- threads the move touched are rebuilt (lasting_rebuild), so the stored board follows the Acts.
        if due.kind = 'createBoard' then
          insert into boards (slug, name, description, created_by_act) values (board_slug_for(lp ->> 'name'), lp ->> 'name', coalesce(lp ->> 'description', ''), written);
        elsif due.kind = 'moveThread' then
          for was in
            select o.move_act from open_moves o join acts a on a.id = o.move_act
            where a.payload ->> 'kind' = 'moveThread' and lower(a.payload #>> '{params,thread}') = lower(lp ->> 'thread') and a.id <> written
            order by o.landed_at, o.move_act
          loop
            if (end_move(was.move_act, 'superseded', 'landing') ->> 'ended')::boolean then perform say_move_end(was.move_act, 'superseded'); end if;
          end loop;
        end if;
        if due.kind in ('createBoard', 'moveThread', 'mergeBoard') then perform lasting_rebuild(written, first_before); end if;
        landed := landed + 1;
      exception when others then
        failed := failed + 1;
        raise warning 'system_tick: queued move % did not land: % (%)', due.id, sqlerrm, sqlstate;
        -- Recorded on the row (the latest failure), so the admin queue can show it and an admin can hold the row. The row stays due.
        update queued_moves set failed_at = now(), failure = left(sqlerrm || ' (' || sqlstate || ')', 500) where id = due.id;
      end;
    end loop;
  end if;

  -- 1b. Arcs (0332): after landing, so a bundle that landed in this tick has unlocked what waited on it in the same one. Only while The System is on (a beat unlocks for a meeting). The pass reads the
  -- season's Boss alone and costs the same however many Acts there are; a failure of it is counted and warned about and never stops the rest of the tick.
  if enabled then
    begin
      lp := arc_pass();
      arcs := (lp ->> 'unlocked')::integer + (lp ->> 'lapsed')::integer;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: the arc pass failed: % (%)', sqlerrm, sqlstate;
    end;
  end if;

  -- 2. Expiry: whatever the switch says, for every move in force, every tick. It is a comparison.
  for inforce in
    select o.move_act, a.character, a.thread, a.payload from open_moves o join acts a on a.id = o.move_act order by o.landed_at, o.move_act
  loop
    expires := move_expires_at(inforce.move_act);
    if expires is not null and expires <= now() then
      begin
        did_end := (end_move(inforce.move_act, 'expired', 'expiry') ->> 'ended')::boolean;
        if did_end then expired := expired + 1; perform say_move_end(inforce.move_act, 'expired'); end if;
      exception when others then
        failed := failed + 1;
        raise warning 'system_tick: move % did not end: % (%)', inforce.move_act, sqlerrm, sqlstate;
      end;
    end if;
  end loop;

  -- 2b. The handover's leftovers, whatever the switch says. A nomination in force whose Boss is not the season's is spent (a nomination that
  -- landed after the handover it was for); a move that shapes a board and is not the season's Boss's, still unaddressed `inheritanceGraceDays`
  -- after the handover that seated the Boss, the latest of the season's (a departure's included), or after it landed, if later, ends `superseded`: the new Boss's review never came, or never reached it. A move the
  -- Boss kept is its own (move_owner), so it never ends here. The read is of the moves in force, a handful of rows.
  if boss is not null then
    for inforce in
      select o.move_act, a.payload ->> 'kind' as kind, o.landed_at
      from open_moves o join acts a on a.id = o.move_act join move_kinds k on k.key = a.payload ->> 'kind' and (k.shapes_board or k.key = 'nameSuccessor') and not k.lasting
      where move_owner(o.move_act) is distinct from boss
      order by o.landed_at, o.move_act
    loop
      begin
        if inforce.kind = 'nameSuccessor' then
          perform end_move(inforce.move_act, 'spent', 'handover');
        elsif greatest(inforce.landed_at, handed) + grace <= now() then
          did_end := (end_move(inforce.move_act, 'superseded', 'inheritance') ->> 'ended')::boolean;
          if did_end then superseded := superseded + 1; perform say_move_end(inforce.move_act, 'superseded'); end if;
        end if;
      exception when others then
        failed := failed + 1;
        raise warning 'system_tick: inherited move % did not end: % (%)', inforce.move_act, sqlerrm, sqlstate;
      end;
    end loop;
  end if;

  -- 3. Demands: the moves least recently checked, at most `cap`, none checked within `check_every`, and none once the budget is spent.
  -- A move with no demand is never read. `checked_at` is set before the read, so a move whose progress errors takes its turn like the
  -- rest instead of holding the front of the line; the count it read is stored beside it (`open_moves.progress`, 0053).
  for inforce in
    select o.move_act, a.thread, a.payload from open_moves o join acts a on a.id = o.move_act where jsonb_typeof(a.payload -> 'demand') = 'object' and not (a.payload ->> 'kind' = 'conferGroup' and a.payload #> '{params,checkAt}' is not null) and (o.checked_at is null or o.checked_at <= now() - check_every) order by o.checked_at nulls first, o.move_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    update open_moves set checked_at = now() where move_act = inforce.move_act;
    checked := checked + 1;
    did_end := false;
    counted := null;
    begin
      counted := demand_progress_or_error(inforce.move_act);
      if coalesce((counted ->> 'met')::boolean, false) then
        -- The count is stored before the end, so the end (which reads it from the row, and the move_end trigger then removes the row) records this pass's count and not the last tick's (0493).
        if not (counted ? 'error') then update open_moves set progress = counted where move_act = inforce.move_act; end if;
        did_end := (end_move(inforce.move_act, 'met', 'demand') ->> 'ended')::boolean;
        if did_end then
          met := met + 1;
          -- The met demand's trophy to each character that made it (0206), in a block of its own: the move is ended whatever happens here. A failure is a warning, a row
          -- (trophy_award_failures) and a count in the tick's answer, and an admin can give the trophy by hand.
          begin
            perform award_demand_trophies(inforce.move_act);
          exception when others then
            awards_failed := awards_failed + 1;
            raise warning 'system_tick: the trophies for move % were not given: % (%)', inforce.move_act, sqlerrm, sqlstate;
            begin
              insert into trophy_award_failures (move_act, error) values (inforce.move_act, left(sqlerrm || ' (' || sqlstate || ')', 500))
              on conflict (move_act) do update set error = excluded.error, at = now();
            exception when others then null;
            end;
          end;
        end if;
      end if;
    exception when others then
      failed := failed + 1;
      did_end := false;
      raise warning 'system_tick: move % did not end: % (%)', inforce.move_act, sqlerrm, sqlstate;
    end;
    -- What it read is kept on the move's row (a move just ended has no row left, and the update finds none), outside the block above so
    -- that a failure in ending the move does not take the count with it. The board and the admin queue read this, not the evaluator.
    if counted is not null then update open_moves set progress = counted where move_act = inforce.move_act; end if;
    -- The Boss says it. The move is ended whether or not the line is posted.
    if did_end then perform say_move_end(inforce.move_act, 'met'); end if;
  end loop;

  -- 3b. Favors: a favor is a group conferred with a check (`params.checkAt`) and the demand it reads. It is not ended `met` by the pass above: a favor met is kept to its
  -- expiry. At its check, one whose demand is not met is stripped, `unmet`, and the Boss says so. A demand that cannot be evaluated (progress carries an `error`) is no evidence:
  -- the favor is left and read again at the next turn. The moves in force that carry a check are a handful; one past its check is read at most once in `demandCheckMinutes`, the
  -- least recently checked first, and none once the budget is spent. One already recorded met (open_moves.progress) is not read again: a demand only ever grows, and the favor
  -- is kept to its expiry.
  for inforce in
    select o.move_act, a.payload from open_moves o join acts a on a.id = o.move_act
    where a.payload ->> 'kind' = 'conferGroup' and a.payload #> '{params,checkAt}' is not null and (o.checked_at is null or o.checked_at <= now() - check_every)
      and coalesce((o.progress ->> 'met')::boolean, false) is not true
      -- Only a favor whose check has come (the case keeps a malformed time from being cast: the guard refuses one, and a move written any other way must not stop the tick).
      and case when a.payload #>> '{params,checkAt}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (a.payload #>> '{params,checkAt}')::timestamptz end <= now()
    order by o.checked_at nulls first, o.move_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      check_at := (inforce.payload #>> '{params,checkAt}')::timestamptz;
      if check_at <= now() then
        update open_moves set checked_at = now() where move_act = inforce.move_act;
        checked := checked + 1;
        counted := demand_progress_or_error(inforce.move_act);
        if not (counted ? 'error') then update open_moves set progress = counted where move_act = inforce.move_act; end if;
        if counted ? 'error' then
          failed := failed + 1;
          raise warning 'system_tick: favor % could not be read at its check: % ', inforce.move_act, counted ->> 'error';
        elsif not coalesce((counted ->> 'met')::boolean, false) then
          did_end := (end_move(inforce.move_act, 'unmet', 'check') ->> 'ended')::boolean;
          if did_end then unmet := unmet + 1; perform say_move_end(inforce.move_act, 'unmet'); end if;
        end if;
      end if;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: favor % was not checked: % (%)', inforce.move_act, sqlerrm, sqlstate;
    end;
  end loop;

  -- 4. Visits: each open visit `filingGraceMinutes` past its end is filed with the stock line, so nothing waits on a model. Whatever the switch says: a
  -- visit that has started is filed even if The System is turned off, and even if its Mod has left the staff. By visits_open_due, oldest first, and none once
  -- the budget is spent, at most `demandChecksPerTick` (the tick's one count for work per run; visits have no setting of their own); one that has failed goes behind the
  -- rest, by its last failure; file_visit locks the visit, so the filing cron racing this files it once. One that fails is left for the next tick.
  for late in
    select o.visit_act from visits_open o where o.ends_at <= now() - filing_grace order by o.failed_at nulls first, o.ends_at, o.visit_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      if (file_visit(late.visit_act, null) ->> 'filed')::boolean then filed := filed + 1; end if;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: visit % did not file: % (%)', late.visit_act, sqlerrm, sqlstate;
      -- Recorded, and sent behind the others (the order above), so a visit that keeps failing never starves the rest.
      update visits_open set failed_at = now(), attempts = attempts + 1 where visit_act = late.visit_act returning attempts into tries;
      insert into visit_file_failures (visit_act, attempts, error) values (late.visit_act, coalesce(tries, 1), left(sqlerrm || ' (' || sqlstate || ')', 500))
      on conflict (visit_act) do update set attempts = excluded.attempts, error = excluded.error, at = now();
      -- The ceiling: a visit that cannot be filed after `visit_file_attempts_most` tries is dropped (ended `dropped`, no infraction), so it is never stuck for good.
      if coalesce(tries, 1) >= 10 then
        begin
          perform end_visit(late.visit_act, 'dropped', null, 'This visit could not be filed and was dropped.');
        exception when others then
          raise warning 'system_tick: visit % could not be dropped: % (%)', late.visit_act, sqlerrm, sqlstate;
        end;
      end if;
    end;
  end loop;

  -- 5. Staff requests (0424): a request a persona conferred and no meeting has ruled lapses `staffRequests.daysMost` days after it was conferred (staff_requests_now.lapses_at), and one whose request post is
  -- hidden, or gone, lapses at the next tick. Whatever the switch says, as a visit is filed: a state's way out is time, so a request does not wait on The System being on. The oldest first, at most `demandChecksPerTick`
  -- (the tick's one count for work per run), and none once the budget is spent. Where the post is still public and The System is on, the Boss replies in the thread to the request post with the stock line
  -- `requestLapsed` ({boss}, {asker}: the asker as the post's public author shows, so a veiled one is the anonymous name); an instance with no such line says nothing, and a post that cannot be written is
  -- a warning, never a request left waiting (boss_request_reply writes it, as requests_ruled's replies are). The reply is written before its ruling row (which names it), so the request's key is held first: try-locked, never waited on, so a meeting ruling the same
  -- request (requests_ruled holds the same key) and this pass cannot wait on each other; one it holds is left to the next tick. It reads the queue (staff_requests_open), the requests that wait and no other, so a row is read per
  -- waiting request, which the days they wait bound, and never one per request ruled in the past. As visits are (4 above), a request that failed to lapse, or was held by a meeting, goes behind the rest by its last
  -- failure (failed_at, then the oldest first), so one request that keeps raising or keeps being held never holds a slot of the pass from the others; it is still read when the others have been, and a meeting can rule it.
  for rq in select d.id, d.request_act, d.thread from staff_requests_due(cap) d
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      if not pg_try_advisory_xact_lock(hashtextextended('kayfabb.request.' || rq.id, 0)) then
        -- A meeting holds it (the row may be one its transaction has already ruled): behind the others, and never waited for (skip locked), so the tick does not wait on that transaction either.
        update staff_requests_open set failed_at = now() where request = (select x.request from staff_requests_open x where x.request = rq.id for update skip locked);
        continue;
      end if;
      if exists (select 1 from staff_request_rulings g where g.request = rq.id) then continue; end if;
      rq_public := staff_request_post_public(rq.request_act);
      -- An asker given a move for this request, by another staff member it quoted, is not told that it lapsed, unless the move was held or refused and so never made (0694).
      if rq_public and enabled and boss is not null
         and not exists (select 1 from characters c join queued_moves q on q.staff = c.staff and q.cause_act = rq.request_act
                         where c.staff is not null and q.held_at is null and q.refused_at is null) then
        begin
          select s.asker_name, s.body into asked from staff_request_shown(rq.id) s;
          perform owe_line(boss, 'requestLapsed', rq.thread, rq.request_act, rq.request_act, rq.id,
            jsonb_build_object('asker', coalesce(asked.asker_name, ''), 'body', left(coalesce(asked.body, ''), 600)));
        exception when others then
          raise warning 'system_tick: the lapse of request % was not owed: % (%)', rq.id, sqlerrm, sqlstate;
        end;
      end if;
      insert into staff_request_rulings (request, ruling) values (rq.id, 'lapsed');
      lapsed_n := lapsed_n + 1;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: request % did not lapse: % (%)', rq.id, sqlerrm, sqlstate;
      -- Recorded and sent behind the others (the order above). The block's own writes are undone, so this is the one write left; a row a meeting is ruling is not waited for.
      update staff_requests_open set failed_at = now(), attempts = attempts + 1 where request = (select x.request from staff_requests_open x where x.request = rq.id for update skip locked);
    end;
  end loop;

  -- 6. Owed lines (the persona lines plan, Task 4): a line a move's end, a request's lapse or a handover's arrival owes its speaker (lines_owed_open), not paid by the staff run within `owedLines.graceMinutes`, is posted from the
  -- speaker's stock (pay_owed_line with no body); with The System off it is paid `unsaid` ('The System is off') and nothing is posted, as the lapse above says nothing then. Whatever the switch says otherwise: the line's act has happened. The
  -- oldest first (a row that failed goes behind the rest, by its last failure, so one line that keeps raising never holds the pass), at most `demandChecksPerTick` (the tick's one count for work per run), and none once the budget is spent.
  -- The queue is the lines not yet paid, which the grace bounds, and never one per line paid in the past. A row the staff run holds is skipped (skip locked) and paid by whoever has it. A line that raises (only a transient failure gets here:
  -- pay_owed_line pays every other failure `unsaid` itself) is counted and sent behind the others (the attempts, a record and no cap), and is tried again on a later tick, so a run of transient failures never turns a line into an unsaid one.
  for owed_late in
    select o.owed from lines_owed_open o where o.at <= now() - make_interval(mins => owed_grace_minutes()) order by o.failed_at nulls first, o.at, o.owed limit cap for update of o skip locked
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      if enabled then
        perform pay_owed_line(owed_late.owed, null);
      else
        perform pay_owed_unsaid(owed_late.owed, 'The System is off');
      end if;
      owed_paid := owed_paid + 1;
    exception when others then
      failed := failed + 1;
      owed_error := left(sqlerrm || ' (' || sqlstate || ')', 400);
      raise warning 'system_tick: owed line % was not paid: %', owed_late.owed, owed_error;
      update lines_owed_open set failed_at = now(), attempts = attempts + 1 where owed = owed_late.owed;
    end;
  end loop;

  -- 7. Pending quizzes (the written quiz plan, Task 1): a quiz visit with no question row whose start is `modBots.quizWriteMinutes` or more in the past is given its bank question (snapshotted into the row, so a reseed of
  -- the bank cannot change it), whatever the switch says: the staff run writes the model's question sooner where it can, and no visit waits longer than this. The oldest first, found by the partial index on visits_open
  -- (the pending ones alone), at most `demandChecksPerTick`, and none once the budget is spent. A visit whose persona has no bank question for it (a reseed removed it) is not scanned at all, so it can never hold the head of the scan and starve the rest (pending_quizzes leaves it out for the same reason); it ends with its visit, or is banked once a reseed gives the bank that question back. Best effort per visit: one that fails is warned and left for the next tick; a row
  -- the staff run wrote first is left as it stands (write_visit_quiz answers it and writes nothing).
  for quiz_late in
    select o.visit_act from visits_open o where o.quiz_at is not null and o.quiz_at <= now() - quiz_grace
      and exists (select 1 from acts v join characters c on c.id = v.character join staff_quiz_questions q on q.staff = c.staff and q.idx = (v.payload #>> '{challenge,question_index}')::integer where v.id = o.visit_act)
    order by o.quiz_at, o.visit_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      quiz_bank := bank_quiz_for(quiz_late.visit_act);
      if quiz_bank is null then
        raise warning 'system_tick: quiz visit % has no bank question to fall back on', quiz_late.visit_act;
        continue;
      end if;
      if (write_visit_quiz(quiz_late.visit_act, 'bank', quiz_bank ->> 'question', quiz_bank -> 'choices', quiz_bank ->> 'answer') ->> 'written')::boolean then
        quiz_banked := quiz_banked + 1;
      end if;
    exception when others then
      raise warning 'system_tick: the question for visit % was not banked: % (%)', quiz_late.visit_act, sqlerrm, sqlstate;
    end;
  end loop;

  -- 8. Owed concessions (the outcome posts plan, Task 1): a talk-down whose concession no staff run wrote within `modBots.concessionWriteMinutes` has the persona's stock line posted (the line its visit's id draws, `{who}` filled), whatever the
  -- switch says: the staff run writes the Mod's own words sooner where it can, and no talk-down waits longer than this. A persona with no stock line records `no line` and posts nothing. The oldest first, found by the index on the
  -- owed row's time, at most `demandChecksPerTick`, and none once the budget is spent. Best effort per visit: one that fails is warned and left for the next tick; one the staff run posted first is left as it stands (post_outcome finds it).
  for conc_late in
    select c.visit_act from concessions_owed_open c
    where c.at <= now() - conc_grace
    order by c.at, c.visit_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      posted_now := post_stock_concession(conc_late.visit_act);
      if not coalesce((posted_now ->> 'existing')::boolean, false) then conc_lapsed := conc_lapsed + 1; end if;
    exception when others then
      raise warning 'system_tick: the concession for visit % was not settled: % (%)', conc_late.visit_act, sqlerrm, sqlstate;
    end;
  end loop;

  -- 9. Owed ban entries (the outcome posts plan, Task 1): a ban whose entry no staff run wrote and no ruling posted within `owedLines.graceMinutes` has its entry posted from stock (the code line and a `banEntry` line), whatever the
  -- switch says: the ban has happened. The oldest first, at most `demandChecksPerTick` (the tick's one count for work per run, the owed lines' grace bound), and none once the budget is spent.
  for ban_late in
    select b.ban_act from bans_owed_open b
    where b.at <= now() - make_interval(mins => owed_grace_minutes())
    order by b.at, b.ban_act limit cap
  loop
    if clock_timestamp() > budget_ends then out_of_time := true; exit; end if;
    begin
      posted_now := post_ban_entry(ban_late.ban_act, null, 'stock');
      if not coalesce((posted_now ->> 'existing')::boolean, false) then ban_lapsed := ban_lapsed + 1; end if;
    exception when others then
      raise warning 'system_tick: the entry for ban % was not posted: % (%)', ban_late.ban_act, sqlerrm, sqlstate;
    end;
  end loop;

  -- 10. Unruled apologies (the apology return plan, Task 1): one still `pending` `apology.apologyStaleHours` after it was written is handed back, whatever the switch says, so the character can write
  -- another whether or not a judge ever runs. Through rule_apology, the one way an apology is returned, which locks the row and tells the player.
  -- Time of its own: its deadline is the tick's budget or two seconds from here, whichever is later. The steps above can spend the whole budget on every tick, and a return that waited for what they
  -- left would then never happen, which is the fault this step fixes.
  -- Oldest first, at most `demandChecksPerTick` RETURNED, with no limit on the read: apologies has no failed_at to send a failing row behind the rest, so a row whose return keeps raising costs its turn
  -- and not a place in the pass. A row another session holds (a judge ruling it) is skipped, never waited for. The read is of the pending rows alone (apologies_one_pending), at most one for each move.
  returns_end := greatest(budget_ends, clock_timestamp() + interval '2 seconds');
  for unruled in
    select x.id from apologies x where x.state = 'pending' and x.created_at <= now() - make_interval(hours => apology_setting('apologyStaleHours'))
    order by x.created_at, x.id for update skip locked
  loop
    exit when apologies_returned >= cap;
    if clock_timestamp() > returns_end then out_of_time := true; exit; end if;
    begin
      if not coalesce((rule_apology(unruled.id, 'returned', '') ->> 'already')::boolean, false) then apologies_returned := apologies_returned + 1; end if;
    exception when others then
      failed := failed + 1;
      raise warning 'system_tick: apology % was not returned: % (%)', unruled.id, sqlerrm, sqlstate;
    end;
  end loop;

  return jsonb_build_object('landed', landed, 'met', met, 'expired', expired, 'superseded', superseded, 'unmet', unmet, 'failed', failed, 'checked', checked, 'visits', filed, 'beats', arcs, 'budget', out_of_time,
    'awardsFailed', awards_failed, 'requestsLapsed', lapsed_n, 'owedPaid', owed_paid, 'quizzesBanked', quiz_banked, 'concessionsLapsed', conc_lapsed, 'banEntriesLapsed', ban_lapsed,
    'apologiesReturned', apologies_returned);
end $function$;

commit;
