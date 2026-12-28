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

-- ---- 6. rule_request ----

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

  if rule_request.ruling = 'fulfill' then
    if office = 'boss' then
      result := apply_boss_move(rule_request.staff_key, rule_request.move, rule_request.request_act, rule_request.weekly_moves, rule_request.bank_cap);
    else
      result := apply_mod_move(rule_request.staff_key, rule_request.move, rule_request.request_act);
    end if;
    if (result ->> 'queued')::boolean or (result ->> 'existing')::boolean then
      made := (result ->> 'move')::bigint;
    else
      final := 'confer';
      why := coalesce(result ->> 'reason', 'the move was not made');
    end if;
  end if;
  insert into staff_requests (request_act, thread, asker, staff, turn_act, ruling, move, office)
  values (rule_request.request_act, req.thread, req.character, rule_request.staff_key, rule_request.turn_act, final, made, office) returning id into written;
  return jsonb_build_object('request', written, 'ruling', final, 'move', made, 'existing', false)
    || case when why is not null then jsonb_build_object('asked', 'fulfill', 'reason', why) else '{}'::jsonb end;
end $function$;

commit;
