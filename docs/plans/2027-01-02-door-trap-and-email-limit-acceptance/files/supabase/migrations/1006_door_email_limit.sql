-- Stub: the signature alone (docs/plans/2027-01-02-door-trap-and-email-limit-plan.md, Task 2).
create function door_email_counted(address text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$ begin raise exception 'not built'; end $$;
revoke execute on function door_email_counted(text) from public, anon, authenticated, service_role;
grant execute on function door_email_counted(text) to service_role;
