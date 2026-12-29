-- Overtime and the last word, the database (docs/plans/2026-12-29-summoned-staff-plan.md, Task 3). A visit that somebody is still talking to runs over: ten more minutes at a time, thirty at most. No Act is touched.
--
--   1. staff_overtime            one row for each extension: the visit and the time it now runs until. Append-only and closed to every API role, as staff_sessions is. One row for one end (the unique key), so two
--                                runs at once add one.
--   2. overtime_most             the thirty minutes, which run_overtime and sessions_awake both read.
--   3. session_ends_at           the one reader of when a visit ends: its drawn end, or the latest `until` of its rows. A visit in overtime gives way to the persona's next one, so there is one visit at a time
--                                in the presence box and in the limits, also where the next day's visits are drawn after the overtime was given.
--      sessions_open             the visits open at a time, by that end. Its candidates come off an index on each table's end, so it never reads the visits of the past. The next visit is found by a new index on
--                                (staff, starts_at).
--   4. run_overtime              writes the rows: a visit about to end (within the next minute, or passed in the last two), where a character that is not staff summoned the persona in the last ten minutes (a reply, a
--                                quote or a tag, answered or not) in a thread that has room for a turn, and the visit has a turn left. A summons under a live author veil, or to a post of the persona under one, is left
--                                out as the waiting reads leave it out: a persona seen to stay for it would tell who is behind the veil. So are a thread the persona is locked out of and one on a board shut to staff.
--                                The numbers ten (minutes of each extension), ten (minutes the summons is recent) and two (minutes late) stand here alone.
--   5. sessions_awake            as 0810 wrote it, over sessions_open: `endsAt` with the overtime, and `overtimeLeft`, the minutes the visit may still gain.
--   6. presence_box              copied whole from its latest definition, reading sessions_open for who is in session. sessions_day, which the picks and pitches use, keeps the drawn end.
--      write_staff_turn          copied whole from its latest definition, asking session_ends_at whether the visit is open.
--   7. summons_tick              as 0810 wrote it, calling run_overtime first, so a summons just before the end is answered. It writes now, so it is volatile.
--
-- A call in flight: the deployed functions call these with the same arguments and find every field they read. Masks: every read is of public posts by characters and of the staff's own rows; none reads who owns a
-- character, a class or who reacted. Ways out: overtime ends by itself, ten minutes after the last one given and thirty after the drawn end at most. Cost at a busy instance's scale: a quiet minute probes the visits
-- and the rows by their ends; a visit about to end reads the last ten minutes' posts by their time and its persona's tags of the same ten minutes.

-- ---- 1. staff_overtime ----

create table public.staff_overtime (
  id bigint generated always as identity primary key,
  session bigint not null references public.staff_sessions (id),
  until timestamptz not null,
  at timestamptz not null default now(),
  unique (session, until)
);
create index staff_overtime_until on public.staff_overtime (until);
-- session_ends_at asks each extended visit for its persona's next one.
create index staff_sessions_of_staff on public.staff_sessions (staff, starts_at);

alter table public.staff_overtime enable row level security;
revoke all on public.staff_overtime from public, anon, authenticated, service_role;
create trigger staff_overtime_no_update before update or delete on public.staff_overtime for each row execute function public.staff_rows_append_only();
create trigger staff_overtime_no_truncate before truncate on public.staff_overtime for each statement execute function public.staff_rows_append_only();
alter table public.staff_overtime enable always trigger staff_overtime_no_update;
alter table public.staff_overtime enable always trigger staff_overtime_no_truncate;

-- ---- 2. overtime_most ----

create function public.overtime_most() returns interval
language sql immutable set search_path = public, pg_temp as $$
  select interval '30 minutes'
$$;
revoke all on function public.overtime_most() from public, anon, authenticated, service_role;

-- ---- 3. when a visit ends ----

-- Both are plpgsql, which keeps its plan for the connection: every reader of a presence box asks them, and a `language sql` body that pins its search_path is planned again at every call.
create function public.session_ends_at(session bigint) returns timestamptz
language plpgsql stable set search_path = public, pg_temp as $$
begin
  -- The next visit is looked for only where there is overtime: a drawn end stands as drawn. least() passes over the null of no next visit.
  return (select case when o.until is null then s.ends_at
              else least(o.until, (select min(n.starts_at) from staff_sessions n where n.staff = s.staff and n.starts_at >= s.ends_at)) end
  from staff_sessions s
  cross join lateral (select max(x.until) as until from staff_overtime x where x.session = s.id) o
  where s.id = session_ends_at.session);
end $$;
revoke all on function public.session_ends_at(bigint) from public, anon, authenticated, service_role;

create function public.sessions_open(at timestamptz) returns table (id bigint, staff text, starts_at timestamptz, ends_at timestamptz)
language plpgsql stable rows 10 set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  return query select s.id, s.staff, s.starts_at, e.ends_at
  -- Each half by its own index: one `or` over both would read every visit ever drawn.
  -- A plan kept for every call does not know the time it is asked about, and a lone `>` is then taken to keep a third of a table, which is read whole. The second bound, which keeps every row, makes it a
  -- range, taken to keep very little.
  from (select x.id from staff_sessions x where x.ends_at > sessions_open.at and x.ends_at < 'infinity'
        union
        select o.session from staff_overtime o where o.until > sessions_open.at and o.until < 'infinity') c
  -- Then each by its key, whatever the plan thinks of the two halves' size.
  cross join lateral (select v.id, v.staff, v.starts_at from staff_sessions v where v.id = c.id offset 0) s
  cross join lateral (select session_ends_at(s.id) as ends_at offset 0) e
  where s.starts_at <= sessions_open.at and e.ends_at > sessions_open.at;
end $$;
revoke all on function public.sessions_open(timestamptz) from public, anon, authenticated, service_role;

-- ---- 4. run_overtime ----

create function public.run_overtime() returns void
language plpgsql volatile set search_path = public, pg_temp as $$
declare
  extension constant interval := interval '10 minutes';
  recent constant interval := interval '10 minutes';
  late constant interval := interval '2 minutes';
  soon constant interval := interval '1 minute';
  turns jsonb;
  oldest timestamptz;
  v record;
begin
  select g.value -> 'turns', now() - coalesce((g.value -> 'turns' ->> 'waitHours')::integer, 48) * interval '1 hour' - coalesce((g.value ->> 'priorityDays')::integer, 28) * interval '1 day'
    into turns, oldest from settings g where g.key = 'pool';
  if turns is null then return; end if;
  -- The visits about to end first, by a small read: with none, which is nearly every minute, the summonses are not looked for, nor that read planned.
  for v in
    select s.id, p.id as who, least(e.until + extension, s.ends_at + overtime_most()) as until
    from (select x.id from staff_sessions x where x.ends_at between now() - late and now() + soon
          union
          select o.session from staff_overtime o where o.until between now() - late and now() + soon) c
    cross join lateral (select y.id, y.staff, y.starts_at, y.ends_at from staff_sessions y where y.id = c.id offset 0) s
    join characters p on p.staff = s.staff and p.staff_kind = 'persona'
    -- The end as the rows have it, the next visit aside.
    cross join lateral (select coalesce((select max(x.until) from staff_overtime x where x.session = s.id), s.ends_at) as until) e
    where e.until between now() - late and now() + soon and s.starts_at <= now()
      and least(e.until + extension, s.ends_at + overtime_most()) > e.until
      -- A persona whose next visit is on by then is not leaving.
      and not exists (select 1 from staff_sessions n where n.staff = s.staff and n.starts_at >= s.ends_at and n.starts_at <= greatest(e.until, now()))
      and (select count(*) from pool_turns t where t.session = s.id) < (turns ->> 'perSession')::integer
  loop
    insert into staff_overtime (session, until)
    select v.id, v.until
    where exists (
      select 1 from (
        -- A reply or a quote: from the posts of the last minutes, what each quotes, then the quoted post by its key. Behind `offset 0` each step is read in that order whatever the statistics say.
        select r.id, r.thread, r.character
        from (select a.id, a.thread, a.character from acts a where a.kind = 'post' and a.created_at >= now() - recent offset 0) r
        cross join lateral (select q.quoted from post_quotes q where q.act = r.id offset 0) q
        cross join lateral (select m.id, m.thread, m.character, m.created_at from acts m where m.id = q.quoted offset 0) m
        -- As far back as the waiting reads look for a post of the persona: a reply under an older one is never answered, so it keeps nobody online.
        where m.character = v.who and m.thread = r.thread and m.created_at >= oldest
          and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = m.id)
        union all
        -- A tag, in a post or a spin's opening Act. The second bound, which keeps every row, is sessions_open's: under a plan made once for every call the tags are still read by their index.
        select y.id, y.thread, y.character
        from (select g.act from persona_tags g where g.tagged = v.who and g.at >= now() - recent and g.at < 'infinity' offset 0) g
        cross join lateral (select a.id, a.thread, a.character, a.kind, a.seq from acts a where a.id = g.act offset 0) y
        where y.kind = 'post' or y.kind = 'spin' and y.seq = 1
      ) h
      where exists (select 1 from characters w where w.id = h.character and w.staff is null)
        and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = h.id)
        and (select count(*) from pool_turns t where t.session = v.id and t.thread = h.thread) < (turns ->> 'perThread')::integer
        and locked_out_until(v.who, h.thread) is null
        and (select th.board from threads th where th.id = h.thread) <> all (array(select b.id from boards_shut_to_staff b)))
    on conflict (session, until) do nothing;
  end loop;
end $$;
revoke all on function public.run_overtime() from public, anon, authenticated, service_role;

-- ---- 5. sessions_awake ----

create or replace function public.sessions_awake(at timestamptz) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('staff', s.staff, 'session', s.id, 'startsAt', s.starts_at, 'endsAt', s.ends_at,
      'overtimeLeft', (select greatest(0, floor(extract(epoch from overtime_most() - coalesce(max(o.until) - d.ends_at, interval '0')) / 60))::integer
                       from staff_sessions d left join staff_overtime o on o.session = d.id where d.id = s.id group by d.id),
      'spent', (select count(*) from pool_turns t where t.session = s.id),
      'spentByThread', coalesce((select jsonb_object_agg(g.thread, g.n) from (select t.thread, count(*) as n from pool_turns t where t.session = s.id group by t.thread) g), '{}'::jsonb))
    order by s.starts_at, s.id), '[]'::jsonb)
  from sessions_open(sessions_awake.at) s
$$;

-- ---- 6. who is in session ----

CREATE OR REPLACE FUNCTION public.presence_box(in_kind text, in_place uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
declare
  win interval := span_interval(setting('presenceWindow'));
  cap integer := (setting('presenceNames') #>> '{}')::integer;
  wait interval := coalesce(((select g.value from settings g where g.key = 'pool') -> 'turns' ->> 'waitHours')::integer, 48) * interval '1 hour';
  at_board uuid;
  shown jsonb;
  total integer;
begin
  if in_kind = 'thread' then
    select t.board into at_board from threads t where t.id = in_place;
    if at_board is null then raise exception 'there is no such thread' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  elsif in_kind = 'board' then
    select b.id into at_board from boards b where b.id = in_place;
    if at_board is null then raise exception 'there is no such board' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  elsif in_kind is distinct from 'index' then
    raise exception 'there is no such place to browse' using hint = 'kayfabb.refusal', errcode = 'P0002';
  end if;

  -- The box, read by one statement per kind of place (0041). A board's box reads a staff character's rows (one per thread it posted in)
  -- as one name; the index lists a staff character only while it is in session. A thread's box also lists a Mod on an open visit in it, once.
  if in_kind = 'thread' then
    with seen as (
      select l.id, l.name, l.staff, l.place_since, null::integer as visit_post from presence_listed l
      where l.place = in_place and l.seen_at >= now() - win
      union all
      select m.id, m.name, true, v.created_at, p.seq
      from acts v
      join visits_open o on o.visit_act = v.id
      join acts p on p.id = o.post
      join characters m on m.id = v.character
      where v.kind = 'visit' and v.thread = in_place and m.staff is not null and m.staff_kind is distinct from 'developer' and m.debuted_at is not null and m.retired_at is null
      union all
      select c.id, c.name, true, s.starts_at, null::integer
      from sessions_open(now()) s
      join characters c on c.staff = s.staff and c.staff_kind = 'persona' and c.debuted_at is not null and c.retired_at is null
      where not exists (select 1 from staff_office_now o where o.staff = s.staff and o.office in ('waiting', 'benched'))
        and presence_staff_in_thread(in_place, c.id, s.staff, s.starts_at, wait)),
    one as (
      select s.id, s.name, bool_or(s.staff) as staff, min(s.place_since) as place_since, min(s.visit_post) as visit_post from seen s group by s.id, s.name),
    f as (select * from one order by one.place_since, one.id limit cap)
    select (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'staff', f.staff, 'banned_until', banned_until(f.id), 'group', group_now(f.id))
                                      || case when f.visit_post is not null then jsonb_build_object('visit_post', f.visit_post) else '{}'::jsonb end
                                      order by f.place_since, f.id), '[]'::jsonb) from f),
           (select count(*) from one)
      into shown, total;
  elsif in_kind = 'board' then
    with b0 as (
      select l.id, l.name, l.staff, min(l.place_since) as place_since from presence_listed l
      where l.board = in_place and l.seen_at >= now() - win group by l.id, l.name, l.staff
      union all
      select c.id, c.name, true, s.starts_at
      from sessions_open(now()) s
      join characters c on c.staff = s.staff and c.staff_kind = 'persona' and c.debuted_at is not null and c.retired_at is null
      where not exists (select 1 from staff_office_now o where o.staff = s.staff and o.office in ('waiting', 'benched'))
        and presence_staff_in_board(in_place, c.id, s.staff, s.starts_at, wait)),
    b as (select x.id, x.name, bool_or(x.staff) as staff, min(x.place_since) as place_since from b0 x group by x.id, x.name),
    f as (select * from b order by b.place_since, b.id limit cap)
    select (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'staff', f.staff, 'banned_until', banned_until(f.id), 'group', group_now(f.id)) order by f.place_since, f.id), '[]'::jsonb) from f),
           (select count(*) from b)
      into shown, total;
  else
    -- The players, capped; and every persona in session beside them, outside the cap, once however many threads it is on. `total` is the players plus the personas shown, so "others" counts players alone.
    with f as (
      select l.id, l.name, false as staff, l.online_since from presence_listed l
      where not l.staff and l.seen_at >= now() - win order by l.online_since, l.id limit cap),
    g as (
      select c.id, c.name, true as staff, min(s.starts_at) as online_since
      from sessions_open(now()) s
      join characters c on c.staff = s.staff and c.staff_kind = 'persona' and c.debuted_at is not null and c.retired_at is null
      where not exists (select 1 from staff_office_now o where o.staff = s.staff and o.office in ('waiting', 'benched'))
      group by c.id, c.name),
    u as (select * from f union all select * from g)
    select (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'staff', u.staff, 'banned_until', banned_until(u.id), 'group', group_now(u.id)) order by u.online_since, u.id), '[]'::jsonb) from u),
           (select count(*) from presence_listed l where not l.staff and l.seen_at >= now() - win) + (select count(*) from g)
      into shown, total;
  end if;
  return jsonb_build_object('names', shown, 'others', greatest(0, total - jsonb_array_length(shown)));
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
  if not (sess.starts_at <= now() and now() < session_ends_at(sess.id)) then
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

-- ---- 7. summons_tick ----

create or replace function public.summons_tick() returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  pool jsonb;
  visits bigint[];
  keys text[];
begin
  -- First, and whatever the answer: a visit somebody is still talking to runs over, so that what was just said to it is answered.
  perform run_overtime();
  select g.value into pool from settings g where g.key = 'pool';
  if pool is null then return false; end if;
  -- The open visits with a turn left, of personas holding a posting office.
  select array_agg(s.id), array_agg(distinct s.staff) into visits, keys
  from sessions_open(now()) s join staff_office_now o on o.staff = s.staff and o.office in ('boss', 'mod', 'member')
  where (select count(*) from pool_turns t where t.session = s.id) < (pool -> 'turns' ->> 'perSession')::integer;
  if visits is null then return false; end if;
  if turn_chars_since(now() - interval '24 hours') >= (pool ->> 'charsPerDay')::bigint then return false; end if;
  -- `exists` stops at the first summons the waiting read gives that has room.
  return exists (
    select 1 from pool_waiting_rows(keys, now() - coalesce((pool -> 'turns' ->> 'waitHours')::integer, 48) * interval '1 hour') w
    where exists (select 1 from staff_sessions s where s.id = any (visits) and s.staff = w.staff
                  and (select count(*) from pool_turns t where t.session = s.id and t.thread = w.thread) < (pool -> 'turns' ->> 'perThread')::integer));
end $$;
