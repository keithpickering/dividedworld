-- The window starts at the last good meeting (supabase/migrations/0465_points_age.sql; docs/plans/2026-11-27-staff-reliability-plan.md, Task 4; design D4).
-- The migration carries two tasks and so does this file: Task 4 (meeting_context().lastSlot is the newest `ok` meeting's slot, whatever failed since)
-- first; Task 5 (staff_points_latest(staff_key, at) and settings_held's talkingPointsHours branch) adds its own sections below.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- Task 4. lastSlot reads `ok` alone.
do $$
declare
  d25 timestamptz := '2026-11-25T09:23:00Z';
  d26 timestamptz := '2026-11-26T09:23:00Z';
  d27 timestamptz := '2026-11-27T09:23:00Z';
  m bigint;
begin
  perform pg_temp.expect(meeting_context() -> 'lastSlot' = 'null'::jsonb, 'no meeting at all: lastSlot is null, got ' || coalesce((meeting_context() -> 'lastSlot')::text, 'sql null'));

  -- Only failed, rejected and off meetings: none is ok, so none is where a window starts.
  m := (begin_meeting(d25 - interval '3 days') ->> 'meeting')::bigint;
  perform fail_meeting(m, 'failed', 'x');
  m := (begin_meeting(d25 - interval '2 days') ->> 'meeting')::bigint;
  perform fail_meeting(m, 'rejected', 'x');
  m := (begin_meeting(d25 - interval '1 day') ->> 'meeting')::bigint;
  perform fail_meeting(m, 'off', null);
  perform pg_temp.expect(meeting_context() -> 'lastSlot' = 'null'::jsonb, 'with none ok, lastSlot is null, got ' || coalesce((meeting_context() -> 'lastSlot')::text, 'sql null'));

  -- ok on the 25th, failed on the 26th: the 25th's slot.
  m := (begin_meeting(d25) ->> 'meeting')::bigint;
  update meetings set finished_at = now(), outcome = 'ok' where id = m;
  m := (begin_meeting(d26) ->> 'meeting')::bigint;
  perform fail_meeting(m, 'failed', 'upstream 500');
  perform pg_temp.expect((meeting_context() ->> 'lastSlot')::timestamptz = d25, 'ok on the 25th and failed on the 26th: lastSlot is the 25th, got ' || (meeting_context() ->> 'lastSlot'));

  -- A later rejected or off meeting changes nothing; a later ok moves it.
  m := (begin_meeting(d26 + interval '6 hours') ->> 'meeting')::bigint;
  perform fail_meeting(m, 'rejected', 'x');
  perform pg_temp.expect((meeting_context() ->> 'lastSlot')::timestamptz = d25, 'a rejected meeting after it did not move lastSlot, got ' || (meeting_context() ->> 'lastSlot'));
  m := (begin_meeting(d27) ->> 'meeting')::bigint;
  update meetings set finished_at = now(), outcome = 'ok' where id = m;
  perform pg_temp.expect((meeting_context() ->> 'lastSlot')::timestamptz = d27, 'a later ok moves lastSlot to its slot, got ' || (meeting_context() ->> 'lastSlot'));
end $$;

-- The security as 0051 gave it, kept by the replacement.
do $$
begin
  perform pg_temp.expect(not has_function_privilege('anon', 'meeting_context()', 'execute') and not has_function_privilege('authenticated', 'meeting_context()', 'execute')
    and has_function_privilege('service_role', 'meeting_context()', 'execute'), 'meeting_context is executable by service_role alone');
  perform pg_temp.expect((select prosecdef from pg_proc where oid = 'meeting_context()'::regprocedure), 'meeting_context stays security definer');
end $$;

-- Task 5. staff_points_latest(staff_key, at): the newest ok meeting's point for a persona, or null when that meeting's slot is more than talkingPointsHours before `at`.
do $$
declare
  s_ok timestamptz := '2027-01-10T09:23:00Z';
  s_bad timestamptz := '2027-01-11T09:23:00Z';
  m_ok bigint;
  m_bad bigint;
  r jsonb;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Age Boss', 'age-boss', 'persona', now()), ('Age Other', 'age-other', 'persona', now());
  m_ok := (begin_meeting(s_ok) ->> 'meeting')::bigint;
  update meetings set finished_at = now(), outcome = 'ok' where id = m_ok;
  insert into staff_points (meeting, staff, line) values (m_ok, 'age-boss', 'Needle the Boss.');

  -- 29 hours old: returned, with its slot.
  r := staff_points_latest('age-boss', s_ok + interval '29 hours');
  perform pg_temp.expect(r ->> 'line' = 'Needle the Boss.', 'a point 29 hours old is returned, got ' || coalesce(r::text, 'null'));
  perform pg_temp.expect((r ->> 'slot')::timestamptz = s_ok, 'the point carries its meeting''s slot, got ' || coalesce(r::text, 'null'));
  -- The edge: exactly the setting's hours still counts (more than 30 hours is what lapses).
  perform pg_temp.expect(staff_points_latest('age-boss', s_ok + interval '30 hours') is not null, 'a point exactly 30 hours old is still returned');
  -- 31 hours old: null.
  perform pg_temp.expect(staff_points_latest('age-boss', s_ok + interval '31 hours') is null, 'a point 31 hours old is null');
  -- A persona the meeting left out has none.
  perform pg_temp.expect(staff_points_latest('age-other', s_ok + interval '1 hour') is null, 'a persona with no point has null');

  -- The setting's row at 48 keeps a 31-hour point; at 1 it lapses within two hours.
  insert into settings (key, value) values ('talkingPointsHours', '48');
  perform pg_temp.expect(staff_points_latest('age-boss', s_ok + interval '31 hours') ->> 'line' = 'Needle the Boss.', 'with talkingPointsHours 48 a 31-hour point is kept');
  perform pg_temp.expect(staff_points_latest('age-boss', s_ok + interval '49 hours') is null, 'with talkingPointsHours 48 a 49-hour point lapses');
  update settings set value = '1' where key = 'talkingPointsHours';
  perform pg_temp.expect(staff_points_latest('age-boss', s_ok + interval '2 hours') is null, 'with talkingPointsHours 1 a 2-hour point lapses');
  delete from settings where key = 'talkingPointsHours';

  -- A failed meeting's point is never returned: the newest ok meeting is where it is read from.
  m_bad := (begin_meeting(s_bad) ->> 'meeting')::bigint;
  perform fail_meeting(m_bad, 'failed', 'upstream 500');
  insert into staff_points (meeting, staff, line) values (m_bad, 'age-boss', 'From a failed meeting.');
  r := staff_points_latest('age-boss', s_bad + interval '1 hour');
  perform pg_temp.expect(r ->> 'line' = 'Needle the Boss.' and (r ->> 'slot')::timestamptz = s_ok, 'a failed meeting''s point is never returned, got ' || coalesce(r::text, 'null'));
  -- The 25 Nov case: the next meeting failed, and the point is 50 hours old at the call: nothing.
  perform pg_temp.expect(staff_points_latest('age-boss', s_ok + interval '50 hours') is null, 'a point 50 hours old, the next meeting failed, is null');

  -- The one-argument version is kept for the old function: it still answers the line alone, however old.
  perform pg_temp.expect(staff_points_latest('age-boss') = 'Needle the Boss.', 'the one-argument version is unchanged');
end $$;

-- The two-argument function is owned and granted as the one-argument one is; `at` has no default.
do $$
declare one regprocedure := 'staff_points_latest(text)'::regprocedure; two regprocedure := 'staff_points_latest(text, timestamptz)'::regprocedure;
begin
  perform pg_temp.expect((select prosecdef from pg_proc where oid = two), 'staff_points_latest(text, timestamptz) is security definer');
  perform pg_temp.expect((select proowner from pg_proc where oid = two) = (select proowner from pg_proc where oid = one), 'it has the one-argument version''s owner');
  perform pg_temp.expect((select proconfig from pg_proc where oid = two) = (select proconfig from pg_proc where oid = one), 'it has the one-argument version''s search_path');
  perform pg_temp.expect((select pronargdefaults from pg_proc where oid = two) = 0, 'at has no default');
  perform pg_temp.expect(has_function_privilege('service_role', two, 'execute') and not has_function_privilege('anon', two, 'execute')
    and not has_function_privilege('authenticated', two, 'execute'), 'staff_points_latest(text, timestamptz) is executable by service_role alone');
end $$;
