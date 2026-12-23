-- One address, one login (docs/plans/2026-12-18-one-account-plan.md, Task 1; boundary supabase/migrations/0525_one_address.sql): fold_address, login_keys and the trigger that
-- keeps it, the doors' grants, register_attempt and door_check. One file, one case: it raises an exception when a check fails.
--
-- Not decided by the Spec, so not asserted: the backfill (it runs when the migration does, on a database with no logins, and this file runs after it); the address with no '@'
-- or an empty local part; what an email change to a variant of another login's address does (the trigger's own words are "after update of email" and no more); who `by`
-- is on a known link; how register_attempt keys a fold and an IP together (only what is counted is asserted); two register_attempt calls at once (one lock; a race is not one file's work); the door setting written with only some of its keys (0526 holds the
-- whole shape, so a whole one is written here, whose other keys the functions do not read); the exact words of an error.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- The SQLSTATE and message a statement is refused with (null when it ran). The statement runs in a subtransaction, so a refused call leaves nothing behind.
create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

-- The key a login's address holds: the plain SHA-256 digest of its fold, in hex.
create function pg_temp.keyof(folded text) returns text language sql as $$
  select encode(extensions.digest(folded, 'sha256'), 'hex')
$$;

-- A login with an account, as tests.account makes one but with the address given.
create function pg_temp.login(address text, with_account boolean default true) returns uuid language plpgsql as $$
declare made uuid;
begin
  insert into auth.users (email) values (address) returning id into made;
  if with_account then insert into accounts (id, created_at) values (made, '2000-01-01T00:00:00Z'); end if;
  return made;
end $$;

-- The door setting, whole, with the two limits given (null: no row, so the defaults).
create function pg_temp.door(per_ip integer, per_address integer) returns void language plpgsql as $$
begin
  if per_ip is null then
    delete from settings where key = 'door';
  else
    insert into settings (key, value) values ('door', jsonb_build_object('ipHeader', null, 'perIp', per_ip, 'perAddress', per_address, 'minSeconds', 2, 'throwaway', true))
    on conflict (key) do update set value = excluded.value;
  end if;
end $$;

-- ---- The fold ----
do $$
begin
  perform pg_temp.expect(fold_address(' Name+Alt@GMail.com ') = 'name@gmail.com', format('trimmed, lowercased, cut at the +, dots kept off: %s', fold_address(' Name+Alt@GMail.com ')));
  perform pg_temp.expect(fold_address('n.a.me@googlemail.com') = 'name@gmail.com', format('googlemail.com is gmail.com, and gmail.com loses its dots: %s', fold_address('n.a.me@googlemail.com')));
  perform pg_temp.expect(fold_address('first.last+x@example.org') = 'first.last@example.org', format('another domain keeps its dots: %s', fold_address('first.last+x@example.org')));
  perform pg_temp.expect(fold_address('a+b+c@x.io') = 'a@x.io', format('cut at the first +: %s', fold_address('a+b+c@x.io')));
  perform pg_temp.expect(fold_address('q"x@y"@z.io') = 'q"x@y"@z.io', format('split at the last @, lowercased as is: %s', fold_address('q"x@y"@z.io')));
  perform pg_temp.expect(fold_address('Q"X@Y"@Z.io') = 'q"x@y"@z.io', format('the same, lowercased: %s', fold_address('Q"X@Y"@Z.io')));
  perform pg_temp.expect(fold_address('N.A.M.E@GoogleMail.COM') = 'name@gmail.com', format('case does not matter: %s', fold_address('N.A.M.E@GoogleMail.COM')));
  perform pg_temp.expect(fold_address('a.b@gmail.com') = fold_address('ab+z@googlemail.com'), 'two spellings of one gmail address fold alike');
  perform pg_temp.expect((select provolatile from pg_proc where proname = 'fold_address' and pronamespace = 'public'::regnamespace) = 'i', 'fold_address is immutable');
end $$;

-- ---- Who may reach what ----
do $$
declare
  t text;
  r text;
  p text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    perform pg_temp.expect(not has_function_privilege(r, 'public.fold_address(text)', 'execute'), r || ' calls fold_address');
    perform pg_temp.expect(not has_function_privilege(r, 'public.register_attempt(text, text)', 'execute'), r || ' calls register_attempt');
    perform pg_temp.expect(not has_function_privilege(r, 'public.door_check(text)', 'execute'), r || ' calls door_check');
    foreach t in array array['login_keys', 'known_links', 'link_flags', 'link_flag_closes', 'register_attempts'] loop
      foreach p in array array['select', 'insert', 'update', 'delete'] loop
        perform pg_temp.expect(not has_table_privilege(r, 'public.' || t, p), format('%s has %s on %s', r, p, t));
      end loop;
    end loop;
  end loop;
  perform pg_temp.expect(has_function_privilege('service_role', 'public.fold_address(text)', 'execute'), 'service_role cannot call fold_address');
  perform pg_temp.expect(has_function_privilege('service_role', 'public.register_attempt(text, text)', 'execute'), 'service_role cannot call register_attempt');
  perform pg_temp.expect(has_function_privilege('service_role', 'public.door_check(text)', 'execute'), 'service_role cannot call door_check');
  foreach t in array array['login_keys', 'known_links', 'link_flags', 'link_flag_closes', 'register_attempts'] loop
    perform pg_temp.expect((select relrowsecurity from pg_class where relname = t and relnamespace = 'public'::regnamespace), t || ' has no row-level security');
  end loop;
end $$;

-- ---- A login holds its fold ----
do $$
declare
  first_login uuid := pg_temp.login('Name+Alt@GMail.com');
  said text;
  held text;
  other uuid;
begin
  select key into held from login_keys where login = first_login;
  perform pg_temp.expect(held = pg_temp.keyof('name@gmail.com'), format('a login holds the SHA-256 digest of its fold in hex: %s', coalesce(held, 'no row')));
  said := pg_temp.coded($q$insert into auth.users (email) values ('n.a.me@googlemail.com')$q$);
  perform pg_temp.expect(said like '23505%', format('a variant of a held address is a unique violation: %s', coalesce(said, 'it was inserted')));
  perform pg_temp.expect(not exists (select 1 from auth.users where email = 'n.a.me@googlemail.com'), 'the refused variant left a login');
  said := pg_temp.coded($q$insert into auth.users (email) values ('NAME@gmail.com')$q$);
  perform pg_temp.expect(said like '23505%', format('a capital-letter variant is refused too: %s', coalesce(said, 'it was inserted')));
  perform pg_temp.expect((select count(*) from login_keys where key = pg_temp.keyof('name@gmail.com')) = 1, 'the fold is held once');
  -- A different address folds to a different key, and its login is made.
  other := pg_temp.login('other.person@example.org', false);
  perform pg_temp.expect((select key from login_keys where login = other) = pg_temp.keyof('other.person@example.org'), 'a second address holds its own key');
  -- A login that goes takes its row with it, and its fold is free.
  delete from auth.users where id = other;
  perform pg_temp.expect(not exists (select 1 from login_keys where login = other), 'a login removed left its key');
  other := pg_temp.login('other.person+again@example.org', false);
  perform pg_temp.expect(exists (select 1 from login_keys where login = other), 'the fold of a removed login could not be held again');
end $$;

-- ---- An email that changes changes its key ----
do $$
declare
  who uuid := pg_temp.login('upd.one@example.org');
  later_login uuid;
begin
  update auth.users set email = 'upd.two@example.org' where id = who;
  perform pg_temp.expect((select count(*) from login_keys where login = who) = 1, 'a login holds one key');
  perform pg_temp.expect((select key from login_keys where login = who) = pg_temp.keyof('upd.two@example.org'), 'the key follows the email');
  later_login := pg_temp.login('upd.one@example.org');
  perform pg_temp.expect(exists (select 1 from login_keys where login = later_login), 'the old fold stayed held after the email changed');
end $$;

-- ---- register_attempt: the IP key ----
-- The address is counted for each IP apart (the owner's answer on #2275): one key per fold and IP, so asks for an address from one IP never hold
-- asks for it from another; with no IP key the address is not counted at all. Rows are read here only by the IP key and by their total.
do $$
declare
  i integer;
  said boolean;
  before_rows bigint;
begin
  perform pg_temp.door(null, null);
  delete from register_attempts where true;
  for i in 1..10 loop
    said := register_attempt('ip:t1', 'ra-' || i || '@x.io');
    perform pg_temp.expect(said is true, format('call %s from one IP was %s', i, said));
  end loop;
  before_rows := (select count(*) from register_attempts);
  said := register_attempt('ip:t1', 'ra-11@x.io');
  perform pg_temp.expect(said is false, format('the 11th call from one IP within the hour was %s', said));
  perform pg_temp.expect((select count(*) from register_attempts where key = 'ip:t1') = 10, 'a false left a row against the IP');
  perform pg_temp.expect((select count(*) from register_attempts) = before_rows, 'a false left a row');
  perform pg_temp.expect(register_attempt('ip:t2', 'ra-1@x.io') is true, 'another IP was held by the first');
  -- A true is a row for its IP key.
  perform pg_temp.expect((select count(*) from register_attempts where key = 'ip:t2') = 1, 'a true left no row for its IP key');
end $$;

-- ---- register_attempt: the address, by fold, from one IP ----
do $$
begin
  perform pg_temp.door(null, null);
  delete from register_attempts where true;
  perform pg_temp.expect(register_attempt('ip:u1', 'a+1@x.io') is true, 'first spelling');
  perform pg_temp.expect(register_attempt('ip:u1', 'a+2@x.io') is true, 'second spelling');
  perform pg_temp.expect(register_attempt('ip:u1', 'A@x.io') is true, 'third spelling');
  perform pg_temp.expect(register_attempt('ip:u1', 'a+3@x.io') is false, 'the 4th ask for one fold from one IP passed: its spellings are not one count');
  perform pg_temp.expect((select count(*) from register_attempts where key = 'ip:u1') = 3, 'a false left a row against its IP');
  -- #2275: someone else's asks, from another IP, never hold the address's owner.
  perform pg_temp.expect(register_attempt('ip:u2', 'a+3@x.io') is true, 'three asks for a fold from one IP held an ask for it from another IP');
  perform pg_temp.expect(register_attempt('ip:u1', 'b@x.io') is true, 'another address from the same IP was held by the first');
end $$;

-- ---- register_attempt: no IP, the hour, and the setting ----
do $$
declare
  i integer;
begin
  delete from register_attempts where true;
  -- Without an IP key nothing is counted: the address is not counted alone (#2275), so every ask passes and leaves no row.
  for i in 1..12 loop
    perform pg_temp.expect(register_attempt(null, 'nn-' || i || '@x.io') is true, format('no IP key: ask %s of new addresses', i));
  end loop;
  for i in 1..5 loop
    perform pg_temp.expect(register_attempt(null, 'n1@x.io') is true, format('no IP key: ask %s for one address was held', i));
  end loop;
  perform pg_temp.expect((select count(*) from register_attempts) = 0, 'no IP key: a row was written');
end $$;

do $$
declare
  i integer;
begin
  perform pg_temp.door(null, null);
  delete from register_attempts where true;
  -- Rows older than an hour count for nothing, for either limit, and are pruned.
  for i in 1..10 loop insert into register_attempts (key, at) values ('ip:old', now() - interval '61 minutes'); end loop;
  perform pg_temp.expect(register_attempt('ip:old', 'old@x.io') is true, 'rows an hour old held a new ask');
  perform pg_temp.expect(register_attempt('ip:old', 'old@x.io') is true and register_attempt('ip:old', 'old@x.io') is true, 'old@x.io: second and third');
  update register_attempts set at = now() - interval '61 minutes' where true;
  perform pg_temp.expect(register_attempt('ip:old', 'old@x.io') is true, 'three asks for one address from one IP an hour ago held a new one');
  perform pg_temp.expect(not exists (select 1 from register_attempts where at < now() - interval '1 hour'), 'rows older than an hour were left in the table');
  -- Rows inside the hour count.
  delete from register_attempts where true;
  for i in 1..3 loop perform register_attempt('ip:near', 'near@x.io'); end loop;
  update register_attempts set at = now() - interval '59 minutes' where true;
  perform pg_temp.expect(register_attempt('ip:near', 'near@x.io') is false, 'three asks 59 minutes ago did not hold the address from that IP');
  for i in 1..10 loop insert into register_attempts (key, at) values ('ip:near2', now() - interval '59 minutes'); end loop;
  perform pg_temp.expect(register_attempt('ip:near2', 'fresh@x.io') is false, 'ten asks 59 minutes ago did not hold the IP');
end $$;

do $$
begin
  delete from register_attempts where true;
  perform pg_temp.door(2, 1);
  perform pg_temp.expect(register_attempt('ip:s1', 's1@x.io') is true, 'door limits 2 and 1: first');
  perform pg_temp.expect(register_attempt('ip:s1', 's2@x.io') is true, 'door limits 2 and 1: second from one IP');
  perform pg_temp.expect(register_attempt('ip:s1', 's3@x.io') is false, 'door.perIp of 2 did not hold the third from one IP');
  perform pg_temp.expect(register_attempt('ip:s2', 's1@x.io') is true, 'door.perAddress counted another IP''s ask for the address');
  perform pg_temp.expect(register_attempt('ip:s2', 's1@x.io') is false, 'door.perAddress of 1 did not hold the second for one address from one IP');
  perform pg_temp.expect(register_attempt('ip:s3', 's4@x.io') is true, 'another IP and address passed');
  -- Raised, they let more through.
  perform pg_temp.door(3, 2);
  perform pg_temp.expect(register_attempt('ip:s1', 's5@x.io') is true, 'door.perIp of 3 did not let a third from one IP through');
  perform pg_temp.expect(register_attempt('ip:s1', 's6@x.io') is false, 'door.perIp of 3 let a fourth from one IP through');
  perform pg_temp.expect(register_attempt('ip:s2', 's1@x.io') is true, 'door.perAddress of 2 did not let a second ask for one address from one IP through');
  perform pg_temp.expect(register_attempt('ip:s2', 's1@x.io') is false, 'door.perAddress of 2 let a third ask for one address from one IP through');
  perform pg_temp.door(null, null);
end $$;

-- ---- door_check ----
do $$
declare
  holder uuid := pg_temp.login('doorholder@gmail.com');
  bare uuid := pg_temp.login('noacct@gmail.com', false);
  said text;
  before_count integer;
  first_flag bigint;
begin
  perform pg_temp.expect(door_check('doorholder@gmail.com') = 'same', 'the address of a login is "same"');
  perform pg_temp.expect(door_check('DOORHOLDER@gmail.com') = 'same', 'capitals of a login''s address are "same"');
  perform pg_temp.expect(door_check('  doorholder@gmail.com ') = 'same', 'spaces around a login''s address are "same"');
  perform pg_temp.expect(door_check('other@gmail.com') = 'none', 'an address no login holds is "none"');
  perform pg_temp.expect(not exists (select 1 from link_flags), 'a "same" or a "none" raised a flag');

  said := door_check('door.holder+x@googlemail.com');
  perform pg_temp.expect(said = 'variant', format('a variant is "variant": %s', said));
  perform pg_temp.expect((select count(*) from link_flags) = 1, 'a variant raised one flag');
  perform pg_temp.expect(exists (select 1 from link_flags where a = holder and b is null and signal = 'door' and evidence = '{}'::jsonb), 'the flag is a door flag on the login''s account, with no second account and no evidence');
  perform pg_temp.expect(door_check('do.orholder+y@gmail.com') = 'variant', 'a second variant is still "variant"');
  perform pg_temp.expect((select count(*) from link_flags) = 1, 'a flag was raised while a door flag on that account was open');

  select id into first_flag from link_flags where a = holder and signal = 'door';
  insert into link_flag_closes (flag, as_) values (first_flag, 'dismissed');
  perform pg_temp.expect(door_check('d.o.o.r.holder+z@googlemail.com') = 'variant', 'a variant after a close is "variant"');
  perform pg_temp.expect((select count(*) from link_flags where a = holder and signal = 'door') = 2, 'no new flag was raised once the first was closed');
  perform pg_temp.expect(door_check('doorholder@gmail.com') = 'same', 'the login''s own address is "same" after flags');
  perform pg_temp.expect((select count(*) from link_flags) = 2, 'a "same" raised a flag');

  -- A login with no account: variant, and a door flag that names the login, so an admin can act on it (#2014).
  before_count := (select count(*) from link_flags);
  perform pg_temp.expect(door_check('no.acct+z@gmail.com') = 'variant', 'a variant of a login with no account is "variant"');
  perform pg_temp.expect((select count(*) from link_flags) = before_count + 1
    and exists (select 1 from link_flags where a = bare and b is null and signal = 'door'), 'a variant of a login with no account raised no door flag naming it');

  -- Another account's door flag is its own.
  before_count := (select count(*) from link_flags);
  perform pg_temp.login('someone@example.org');
  perform pg_temp.expect(door_check('Someone+tag@example.org') = 'variant', 'a variant of another login');
  perform pg_temp.expect((select count(*) from link_flags) = before_count + 1, 'a variant of another login raised no flag of its own');
end $$;
