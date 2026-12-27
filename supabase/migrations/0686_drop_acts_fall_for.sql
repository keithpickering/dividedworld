-- Drop acts_fall_for (0361), which acts_fall_for_at (0685) replaces (docs/plans/2026-12-27-log-page-reads-plan.md, Task 1). No query loses an index: the new one has the same predicate and leads with the same expression.
--
-- A file of its own, because of what it locks. DROP INDEX takes access exclusive on acts. Inside 0685's transaction, which holds share row exclusive on acts, asking for that deadlocks with a writer that has read acts and is
-- waiting to write it. A second transaction inside one file is no way either: the release (`supabase db push`) records a file only when the whole of it has run, so a failure after a commit leaves the first part applied and
-- unrecorded, and every retry fails on what is already there.
--
-- The drop takes milliseconds, but access exclusive waits for every read of acts in flight, and every read and write of acts that arrives later queues behind it. So each try waits at most 2 seconds (lock_timeout), under the
-- API roles' own statement timeouts: a request queued behind it is delayed, not failed. A try that does not get the lock is rolled back, which gives up its place in the queue, and after a second the next one is made. Cold
-- reads here take tens of seconds and a failed file fails the whole release, so the tries go on for 2 minutes; then the last error rises, with nothing done, and the release is run again.
--
-- statement_timeout is off around the block, set outside it because a statement's timer is set as it starts: the role's own would cut the tries short. Both settings are `set`, not `set local`, so they hold however the file is
-- sent, and `reset` gives the next file the session's own.

set statement_timeout = 0;
set lock_timeout = '2s';
do $$
declare
  give_up constant timestamptz := clock_timestamp() + interval '2 minutes';
begin
  loop
    begin
      drop index if exists public.acts_fall_for;
      exit;
    exception when lock_not_available then
      if clock_timestamp() >= give_up then raise; end if;
    end;
    perform pg_sleep(1);
  end loop;
end $$;
reset lock_timeout;
reset statement_timeout;
