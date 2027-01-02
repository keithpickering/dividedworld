-- Acceptance for Task 2 of docs/plans/2027-01-02-door-trap-and-email-limit-plan.md, database cases 1 to 7: door_email_counted(address).
-- One file, one case: it raises an exception when a check fails. The function is called as the service; the table is read as the owner.
--
-- Not decided by the Spec, so not asserted: how the rows are keyed, the IP's part in anything (there is none to hand in), two calls at once
-- (the build's own race test), an address with no '@', and whether the door setting's limits change the three.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- What the service is answered: 'true', 'false', 'null', or the error it is refused with.
create function pg_temp.ask(address text) returns text language plpgsql as $$
declare said boolean;
begin
  set local role service_role;
  said := public.door_email_counted(address);
  reset role;
  return coalesce(said::text, 'null');
exception when others then
  return 'error ' || sqlstate || ' ' || sqlerrm;
end $$;

-- The same for register_attempt.
create function pg_temp.attempt(ip_key text, address text) returns boolean language plpgsql as $$
declare said boolean;
begin
  set local role service_role;
  said := public.register_attempt(ip_key, address);
  reset role;
  return said;
end $$;

create function pg_temp.rows() returns bigint language sql as $$ select count(*) from public.register_attempts $$;

-- 1. Three calls for one address are true, then false, and a false one adds no row.
do $$
declare
  i integer;
  said text;
  held bigint;
begin
  delete from register_attempts where true;
  for i in 1..3 loop
    said := pg_temp.ask('one@example.test');
    perform pg_temp.expect(said = 'true', format('1: call %s for one address was %s', i, said));
  end loop;
  held := pg_temp.rows();
  for i in 4..5 loop
    said := pg_temp.ask('one@example.test');
    perform pg_temp.expect(said = 'false', format('1: call %s for one address was %s', i, said));
    perform pg_temp.expect(pg_temp.rows() = held, format('1: the false of call %s added a row', i));
  end loop;
end $$;

-- 2. Spellings of one address share the three; another address has its own.
do $$
declare
  spelled text;
  said text;
  i integer;
begin
  delete from register_attempts where true;
  foreach spelled in array array['N.ame+a@gmail.com', 'name@googlemail.com', ' NAME@gmail.com '] loop
    said := pg_temp.ask(spelled);
    perform pg_temp.expect(said = 'true', format('2: "%s" was %s', spelled, said));
  end loop;
  foreach spelled in array array['name@gmail.com', 'N.ame+a@gmail.com', 'name@googlemail.com', ' NAME@gmail.com '] loop
    said := pg_temp.ask(spelled);
    perform pg_temp.expect(said = 'false', format('2: after three for the fold, "%s" was %s', spelled, said));
  end loop;
  for i in 1..3 loop
    said := pg_temp.ask('other@gmail.com');
    perform pg_temp.expect(said = 'true', format('2: call %s for another address was %s', i, said));
  end loop;
  said := pg_temp.ask('other@gmail.com');
  perform pg_temp.expect(said = 'false', format('2: call 4 for another address was %s', said));
end $$;

-- 3. It and register_attempt do not count against each other.
do $$
declare
  i integer;
  said text;
begin
  delete from register_attempts where true;
  for i in 1..3 loop perform pg_temp.ask('mine@example.test'); end loop;
  said := pg_temp.ask('mine@example.test');
  perform pg_temp.expect(said = 'false', format('3: the address''s three were not used: %s', said));
  for i in 1..3 loop
    perform pg_temp.expect(pg_temp.attempt('ip:three', 'mine@example.test') is true, format('3: register_attempt call %s was held by the emails'' count', i));
  end loop;

  delete from register_attempts where true;
  for i in 1..3 loop perform pg_temp.attempt('ip:four', 'theirs@example.test'); end loop;
  perform pg_temp.expect(pg_temp.attempt('ip:four', 'theirs@example.test') is false, '3: register_attempt''s limit for the address was not used up');
  for i in 1..3 loop
    said := pg_temp.ask('theirs@example.test');
    perform pg_temp.expect(said = 'true', format('3: call %s after register_attempt''s limit was %s', i, said));
  end loop;
end $$;

-- 4. No row it writes holds the address, its local part or its domain.
do $$
declare
  said text;
  held text;
begin
  delete from register_attempts where true;
  said := pg_temp.ask('Zq.Lurker@hidden-host.example');
  perform pg_temp.expect(said = 'true', format('4: the call was %s', said));
  perform pg_temp.expect(pg_temp.rows() > 0, '4: a true wrote no row');
  select lower(string_agg(r::text, ' ')) into held from register_attempts r;
  perform pg_temp.expect(position('zq.lurker@hidden-host.example' in held) = 0, '4: a row holds the address: ' || held);
  perform pg_temp.expect(position('zq.lurker' in held) = 0 and position('zqlurker' in held) = 0, '4: a row holds the local part: ' || held);
  perform pg_temp.expect(position('hidden-host' in held) = 0, '4: a row holds the domain: ' || held);
end $$;

-- 5. The hour: 61 minutes on, the next call is true and no old row of any key is left; 59 minutes on, it is still false.
do $$
declare
  i integer;
  said text;
begin
  delete from register_attempts where true;
  for i in 1..3 loop perform pg_temp.ask('hour@example.test'); end loop;
  insert into register_attempts (key, at) values ('ip:stale', now()), ('another:stale', now());
  update register_attempts set at = now() - interval '61 minutes' where true;
  said := pg_temp.ask('hour@example.test');
  perform pg_temp.expect(said = 'true', format('5: 61 minutes after three, the next call was %s', said));
  perform pg_temp.expect(not exists (select 1 from register_attempts where at < now() - interval '1 hour'), '5: a row over an hour old was left');

  delete from register_attempts where true;
  for i in 1..3 loop perform pg_temp.ask('hour@example.test'); end loop;
  update register_attempts set at = now() - interval '59 minutes' where true;
  said := pg_temp.ask('hour@example.test');
  perform pg_temp.expect(said = 'false', format('5: 59 minutes after three, the next call was %s', said));
end $$;

-- 6. No address is false, and writes nothing.
do $$
declare
  none text;
  said text;
begin
  delete from register_attempts where true;
  foreach none in array array[null, '', '   ', E' \t\r\n'] loop
    said := pg_temp.ask(none);
    perform pg_temp.expect(said = 'false', format('6: %s was %s', quote_nullable(none), said));
    perform pg_temp.expect(pg_temp.rows() = 0, format('6: %s wrote a row', quote_nullable(none)));
  end loop;
end $$;

-- 7. Only the service may call it.
do $$
declare
  r text;
begin
  perform pg_temp.expect(has_function_privilege('service_role', 'public.door_email_counted(text)', 'execute'), '7: service_role cannot call door_email_counted');
  foreach r in array array['anon', 'authenticated'] loop
    perform pg_temp.expect(not has_function_privilege(r, 'public.door_email_counted(text)', 'execute'), '7: ' || r || ' can call door_email_counted');
  end loop;
end $$;
