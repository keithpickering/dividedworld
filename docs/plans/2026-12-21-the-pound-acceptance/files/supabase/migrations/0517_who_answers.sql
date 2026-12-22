-- Stub for the acceptance tests of The Pound, Task 4: the build writes the real migration here.
create function write_alert_to(account uuid, "character" uuid, kind text, sub text, about uuid, acting uuid default null) returns void language sql as $$ select $$;
revoke all on function write_alert_to(uuid, uuid, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function write_alert_to(uuid, uuid, text, text, uuid, uuid) to service_role;
