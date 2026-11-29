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
