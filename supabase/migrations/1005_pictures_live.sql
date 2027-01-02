-- Stub (Task 5): the trigger that asks for a picture's description, the back-fill, the grant and the job.
-- `ask_old_pictures()`, doing nothing.
create function ask_old_pictures() returns void
language sql security definer set search_path = public, pg_temp as $$ $$;
revoke execute on function ask_old_pictures() from public, anon, authenticated, service_role;
