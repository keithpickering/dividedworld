-- Three of the door's own emails to one address in an hour (#3018; docs/plans/2027-01-02-door-trap-and-email-limit-design.md, section 3).
-- The door sends two emails itself, to an address with no account and to a variant of an account's, and Auth's limits see neither. The account
-- function asks door_email_counted before it sends either: true and the email has one of the address's three, false and nothing is sent. Codes
-- are never counted.
--
-- The rows are in register_attempts, the door's hourly counter (0530), keyed 'mail:' and address_key(address), so they add nothing to the limit
-- on requests, nor those to this one. The key is of the fold and not the spelling, so a new +tag or dot is no new address, and the row holds no
-- address a person can read. No IP key is part of it: the limit is on the mailbox that is written to, whoever asks and from wherever, and where a
-- request has no IP key nothing else limits these emails. One lock for each address, so two asks at once cannot both be the third.
--
-- The prune takes only the expired rows nobody else holds (for update skip locked). register_attempt and connection_counted prune the same table
-- under other locks, and their plans may walk the expired rows in another order than this one's; a prune that waited on a row could then
-- deadlock with one of theirs. A row passed over may still be visible here, so the count ignores expired rows itself.
create function door_email_counted(address text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  counted text := 'mail:' || address_key(address);
begin
  if nullif(btrim(address, E' \t\r\n'), '') is null then return false; end if;
  perform pg_advisory_xact_lock(hashtext(counted));
  delete from register_attempts where ctid = any(array(select r.ctid from register_attempts r where r.at < now() - interval '1 hour' for update skip locked));
  if (select count(*) from register_attempts where key = counted and at >= now() - interval '1 hour') >= 3 then return false; end if;
  insert into register_attempts (key) values (counted);
  return true;
end $$;

revoke execute on function door_email_counted(text) from public, anon, authenticated, service_role;
grant execute on function door_email_counted(text) to service_role;
