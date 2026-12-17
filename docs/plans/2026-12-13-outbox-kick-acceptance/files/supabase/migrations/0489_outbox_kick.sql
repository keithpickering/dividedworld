-- STUB (acceptance pack, outbox kick, Task 1): kick_outbox exists and does nothing, so the acceptance test fails on what
-- it asserts and not on a missing function. The build replaces this file with the real migration.
create function kick_outbox() returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  null;
end $$;
