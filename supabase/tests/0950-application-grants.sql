-- The builder's own cases for the application's lift (the acceptance file, 0950-application-grants.acceptance.sql, holds the plan's): who reaches my_application and
-- which row it shows, whether a login is ever told by door_check that its own address has none (Sign in now makes no login, so such a player would be told to apply),
-- and two sign-ins at once over a waiting application.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- ---- Two sign-ins at once (a code and a link): one account, one character, and neither is refused. ----
-- Committed, since a racer is a session of its own; it comes first, so this file holds no lock a racer waits on.
do $$
declare
  round integer;
  who uuid;
  address text;
  said text[];
begin
  for round in 1 .. 10 loop
    who := gen_random_uuid();
    address := 'lift-race-' || round || '@test.invalid';
    perform tests.commit(format($sql$
      update settings set value = '"open"' where key = 'registrationMode';
      insert into auth.users (id, email) values (%1$L, %2$L);
      insert into applications (address, name, class, expires_at) values (%2$L, %3$L, 'beta', now() + interval '7 days');
    $sql$, who, address, 'Lift Race ' || round));
    said := tests.race(who, 'select open_account(null)', who, 'select open_account(null)');
    perform pg_temp.expect(said[1] is null and said[2] is null, format('round %s: a sign-in was refused: %s', round, said));
    perform pg_temp.expect((select count(*) from accounts where id = who) = 1, format('round %s: not one account', round));
    perform pg_temp.expect((select count(*) from characters where owner = who) = 1, format('round %s: not one character', round));
    perform pg_temp.expect(not exists (select 1 from applications a where a.address = 'lift-race-' || round || '@test.invalid'), format('round %s: the row is left', round));
  end loop;
end $$;

-- ---- my_application: a player's, and their own marked row alone. ----
do $$
declare
  one uuid := tests.account('lift-one');
  two uuid := tests.account('lift-two');
  none uuid := tests.account('lift-none');
begin
  insert into applications (address, name, class, account, expires_at) values
    ('lift-one@test.invalid', 'Lift One', 'alpha', one, now() + interval '7 days'),
    ('lift-two@test.invalid', 'Lift Two', 'beta', two, now() + interval '7 days'),
    -- A form sent for a third player's address, waiting: it is no one's to read.
    ('lift-none@test.invalid', 'Lift Stranger', 'beta', null, now() + interval '7 days');
  perform tests.become(one);
  perform pg_temp.expect(my_application() ->> 'name' = 'Lift One', 'one reads: ' || coalesce(my_application()::text, 'null'));
  perform tests.unbecome();
  perform tests.become(two);
  perform pg_temp.expect(my_application() ->> 'name' = 'Lift Two', 'two reads: ' || coalesce(my_application()::text, 'null'));
  perform tests.unbecome();
  perform tests.become(none);
  perform pg_temp.expect(my_application() is null, 'a waiting row was read');
  perform tests.unbecome();

  perform pg_temp.expect(has_function_privilege('authenticated', 'my_application()', 'execute'), 'authenticated cannot call my_application');
  perform pg_temp.expect(not has_function_privilege('anon', 'my_application()', 'execute'), 'anon can call my_application');
  perform pg_temp.expect(not has_function_privilege('service_role', 'my_application()', 'execute'), 'service_role can call my_application');
  perform tests.become_service();
  begin
    perform my_application();
    raise exception 'service_role called my_application';
  exception when insufficient_privilege then null;
  end;
  perform tests.unbecome();
end $$;

-- ---- The door miss: does a login ever get 'none' for its own address? ----
-- Every way a login can come to exist. `own` asks as the address is stored and in capitals with spaces, which must answer alike.
create function pg_temp.own(stored text) returns text language plpgsql as $$
declare
  plain text := door_check(stored);
  loud text := door_check(E' \t' || upper(stored) || E' \r\n');
begin
  if plain is distinct from loud then raise exception '% answers % as stored and % in capitals with spaces', stored, plain, loud; end if;
  return plain;
end $$;

-- A login as it can stand without a key: made with the triggers off, then the backfill run over it.
create function pg_temp.keyless(email text, sso boolean default false) returns uuid language plpgsql as $$
declare made uuid;
begin
  alter table auth.users disable trigger all;
  insert into auth.users (email, is_sso_user, created_at) values (email, sso, now() + interval '1 second') returning id into made;
  alter table auth.users enable trigger all;
  perform login_keys_backfill();
  if exists (select 1 from login_keys where login = made) then raise exception '% holds a key', email; end if;
  return made;
end $$;

do $$
declare
  holder uuid;
  other uuid;
  flag bigint;
begin
  -- Ordinary, stored as Auth stores it (lowercased and trimmed).
  insert into auth.users (email) values ('dm.plain@example.org');
  perform pg_temp.expect(pg_temp.own('dm.plain@example.org') = 'same', 'an ordinary login');
  -- Stored not lowercase, or through single sign-on, holding its key: found by the key.
  insert into auth.users (email) values ('DM.Loud@Example.org');
  perform pg_temp.expect(pg_temp.own('dm.loud@example.org') = 'same', 'a login stored not lowercase');
  insert into auth.users (email, is_sso_user) values ('dm.sso@example.org', true);
  perform pg_temp.expect(pg_temp.own('dm.sso@example.org') = 'same', 'a single sign-on login');

  -- Keyless from the backfill, with a known link to the holder (both had accounts).
  holder := tests.account('dmlinked');
  update auth.users set email = 'dm.linked@gmail.com' where id = holder;
  other := pg_temp.keyless('DM.Linked+x@gmail.com');
  insert into accounts (id) values (other);
  perform login_keys_backfill();
  insert into known_links (a, b) values (least(holder, other), greatest(holder, other)) on conflict do nothing;
  perform pg_temp.expect(pg_temp.own('dm.linked+x@gmail.com') = 'same', 'a keyless login, stored oddly, with a known link');
  -- The link removed (an admin's): stored oddly it is a variant, stored lowercase it is still found.
  delete from known_links where a = least(holder, other) and b = greatest(holder, other);
  perform pg_temp.expect(pg_temp.own('dm.linked+x@gmail.com') = 'variant', 'a keyless login, stored oddly, with no link');
  update auth.users set encrypted_password = '' where id = other;
  alter table auth.users disable trigger all;
  update auth.users set email = 'dm.linked+x@gmail.com' where id = other;
  alter table auth.users enable trigger all;
  perform pg_temp.expect(pg_temp.own('dm.linked+x@gmail.com') = 'same', 'a keyless login, stored lowercase, with no link');
  -- The holder with no account, so no link was ever made: the same two answers.
  insert into auth.users (email) values ('dm.bare@gmail.com');
  other := pg_temp.keyless('DM.Bare+x@gmail.com');
  perform pg_temp.expect(pg_temp.own('dm.bare+x@gmail.com') = 'variant', 'a keyless login, stored oddly, its holder with no account');
  insert into auth.users (email) values ('dm.low@gmail.com');
  other := pg_temp.keyless('dm.low+x@gmail.com');
  perform pg_temp.expect(pg_temp.own('dm.low+x@gmail.com') = 'same', 'a keyless login, stored lowercase, its holder with no account');

  -- An address an admin allowed against a holder: its login holds no key and is found by its address.
  holder := tests.account('dmallow');
  insert into link_flags (a, signal) values (holder, 'door') returning id into flag;
  insert into address_allowances (address, holder, flag) values ('dmallow+two@test.invalid', holder, flag), ('dmallow+three@test.invalid', holder, flag);
  insert into auth.users (email) values ('dmallow+two@test.invalid') returning id into other;
  perform pg_temp.expect(not exists (select 1 from login_keys where login = other), 'the allowed login holds a key');
  perform pg_temp.expect(pg_temp.own('dmallow+two@test.invalid') = 'same', 'an allowed address''s login');

  -- THE MISSES. Both take a login that holds no key and is stored in a form Auth does not write (not lowercased, or a single sign-on login, which this project does
  -- not configure), so door_check's probe of the stored address misses it. Supabase Auth lowercases the address of every login it makes by code, password or
  -- invite. Such a player is not shut out: the no-account email's form asks Auth for a code, which signs an existing login in.
  -- 1: an allowed address whose newcomer has signed in and not yet opened an account: the allowance answers 'none'.
  insert into auth.users (email) values ('DMallow+Three@test.invalid');
  perform pg_temp.expect(pg_temp.own('dmallow+three@test.invalid') = 'none', 'miss 1 has changed: an allowed login stored oddly, with no account');
  -- 2: a keyless login whose fold no login holds any longer, the holder's having gone.
  insert into auth.users (email) values ('dm.gone@gmail.com') returning id into holder;
  other := pg_temp.keyless('DM.Gone+x@gmail.com');
  delete from auth.users where id = holder;
  perform pg_temp.expect(pg_temp.own('dm.gone+x@gmail.com') = 'none', 'miss 2 has changed: a keyless login stored oddly, its holder gone');
end $$;

-- ---- An applicant whose login was made and never confirmed, with no account, asks at Sign in. ----
-- door_check answers 'same', so Auth is asked for a code and the no-account email is not sent (the account function's core.application.test.ts holds that half), and the
-- sign-in the code makes opens the account with the waiting application's character. auth.users here has no confirmation column, so its being unread is held by the words
-- of the two functions a confirmation could reach the answer through.
do $$
declare
  login uuid;
  fn regprocedure;
begin
  for fn in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and (p.prosrc ~ 'login_keys' or p.proname = 'door_check') loop
    perform pg_temp.expect(pg_get_functiondef(fn) !~* 'confirmed_at|confirmation_sent|last_sign_in', fn || ' reads whether a login is confirmed');
  end loop;
  insert into applications (address, name, class, expires_at) values ('dm.applied@example.org', 'Dm Applied', 'beta', now() + interval '7 days');
  insert into auth.users (email) values ('dm.applied@example.org') returning id into login;
  perform pg_temp.expect(pg_temp.own('dm.applied@example.org') = 'same', 'an unconfirmed applicant''s login');
  perform tests.become(login);
  perform open_account(null);
  perform tests.unbecome();
  perform pg_temp.expect((select count(*) from characters where owner = login and name = 'Dm Applied') = 1, 'the waiting application made no character');
  perform pg_temp.expect(not exists (select 1 from applications where address = 'dm.applied@example.org'), 'the application is left waiting');
end $$;
