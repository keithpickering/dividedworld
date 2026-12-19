-- One address, one login, the builder's own tests (docs/plans/2026-12-18-one-account-plan.md, Task 1): what the frozen acceptance file leaves to the build. The fold's edges, the backfill with its
-- collisions, a null address, and the email set to null. It raises an exception when a check fails.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create function pg_temp.keyof(folded text) returns text language sql as $$
  select encode(extensions.digest(folded, 'sha256'), 'hex')
$$;

-- ---- The fold's edges ----
do $$
begin
  perform pg_temp.expect(fold_address('a.b+c@Example.ORG') = 'a.b@example.org', 'a non-gmail address keeps its dots: ' || fold_address('a.b+c@Example.ORG'));
  perform pg_temp.expect(fold_address(E'\t x.y@gmail.com \n') = 'xy@gmail.com', 'tabs and newlines are trimmed: ' || fold_address(E'\t x.y@gmail.com \n'));
  perform pg_temp.expect(fold_address('a@b@gmail.com') = 'a@b@gmail.com', 'split at the last @, so the domain is gmail.com and the local part is a@b: ' || fold_address('a@b@gmail.com'));
  perform pg_temp.expect(fold_address('nobody') = 'nobody', 'no @: lowercased as is');
  perform pg_temp.expect(fold_address(null) is null, 'null folds to null');
  perform pg_temp.expect(fold_address('x@gmail.com.evil.io') = 'x@gmail.com.evil.io', 'only the whole domain gmail.com is special');
  perform pg_temp.expect(fold_address('a.b@notgmail.com') = 'a.b@notgmail.com', 'a domain that ends in gmail.com keeps its dots');
  perform pg_temp.expect(fold_address(fold_address('A.b+c@googlemail.com')) = fold_address('A.b+c@googlemail.com'), 'the fold is idempotent');
end $$;

-- ---- An email set to null releases its key; a null address counts and checks as none ----
do $$
declare
  who uuid;
begin
  insert into auth.users (email) values ('goes.null@example.org') returning id into who;
  perform pg_temp.expect(exists (select 1 from login_keys where login = who), 'the login holds a key');
  update auth.users set email = null where id = who;
  perform pg_temp.expect(not exists (select 1 from login_keys where login = who), 'a login with no address holds no key');
  perform pg_temp.expect(door_check(null) = 'none', 'a null address is none');
end $$;

-- ---- The backfill: a login present when it runs gets its key, oldest first; a collision is a known link and never an error ----
do $$
declare
  old_one uuid;
  new_one uuid;
  third uuid;
  bare uuid;
begin
  -- Logins as they stood before the migration: no key rows, the unique guard out of the way.
  alter table auth.users disable trigger all;
  delete from login_keys where true;
  insert into auth.users (email, created_at) values ('bf.name@gmail.com', '2001-01-01T00:00:00Z') returning id into old_one;
  insert into auth.users (email, created_at) values ('b.f.name+x@googlemail.com', '2002-01-01T00:00:00Z') returning id into new_one;
  insert into auth.users (email, created_at) values ('BF.Name@gmail.com', '2003-01-01T00:00:00Z') returning id into third;
  insert into auth.users (email, created_at) values ('bf.bare@example.org', '2004-01-01T00:00:00Z') returning id into bare;
  insert into accounts (id, created_at) values (old_one, now()), (new_one, now()), (third, now());
  alter table auth.users enable trigger all;

  perform login_keys_backfill();

  perform pg_temp.expect((select login from login_keys where key = pg_temp.keyof('bfname@gmail.com')) = old_one, 'the oldest login of a fold holds its key');
  perform pg_temp.expect(not exists (select 1 from login_keys where login in (new_one, third)), 'a later login of a held fold gets no row');
  perform pg_temp.expect(exists (select 1 from login_keys where login = bare), 'a login with no collision gets its key');
  perform pg_temp.expect((select count(*) from known_links where by is null) >= 2, 'each later account is linked to the holder');
  perform pg_temp.expect(exists (select 1 from known_links where a = least(old_one, new_one) and b = greatest(old_one, new_one) and by is null), 'old and new are a known link');
  perform pg_temp.expect(exists (select 1 from known_links where a = least(old_one, third) and b = greatest(old_one, third) and by is null), 'old and third are a known link');
  perform pg_temp.expect(not exists (select 1 from known_links where a = bare or b = bare), 'a login with no account is in no link');
  -- Run again: nothing fails, nothing doubles.
  perform login_keys_backfill();
  perform pg_temp.expect((select count(*) from known_links where a in (old_one, new_one, third) and b in (old_one, new_one, third)) = 2, 'the backfill is repeatable');
end $$;

-- ---- A collision with a login without an account records no link ----
do $$
declare
  holder uuid;
  later uuid;
begin
  alter table auth.users disable trigger all;
  delete from login_keys where true;
  insert into auth.users (email, created_at) values ('nl.one@gmail.com', '2001-01-01T00:00:00Z') returning id into holder;
  insert into auth.users (email, created_at) values ('nlone@gmail.com', '2002-01-01T00:00:00Z') returning id into later;
  insert into accounts (id, created_at) values (later, now());
  alter table auth.users enable trigger all;
  perform login_keys_backfill();
  perform pg_temp.expect(not exists (select 1 from known_links where a = later or b = later), 'one side with no account: no known link');
end $$;

-- ---- A keyless login signs in as before: an update that does not change its email is not refused ----
do $$
declare
  holder uuid;
  keyless uuid;
  before_keys text;
begin
  alter table auth.users disable trigger all;
  delete from login_keys where true;
  insert into auth.users (email, created_at) values ('kl.one@gmail.com', '2001-01-01T00:00:00Z') returning id into holder;
  insert into auth.users (email, created_at) values ('klone+x@gmail.com', '2002-01-01T00:00:00Z') returning id into keyless;
  alter table auth.users enable trigger all;
  perform login_keys_backfill();
  perform pg_temp.expect(not exists (select 1 from login_keys where login = keyless), 'the later login is keyless');
  before_keys := (select string_agg(login || key, ',' order by login) from login_keys);
  update auth.users set email = email where id = keyless;
  update auth.users set encrypted_password = 'x' where id = keyless;
  perform pg_temp.expect(not exists (select 1 from login_keys where login = keyless), 'an update that changed nothing gave the keyless login a key');
  perform pg_temp.expect((select string_agg(login || key, ',' order by login) from login_keys) is not distinct from before_keys, 'login_keys changed');
end $$;

-- ---- A blank email is no email ----
do $$
declare
  a uuid;
  b uuid;
begin
  insert into auth.users (email) values ('') returning id into a;
  insert into auth.users (email) values ('   ') returning id into b;
  perform pg_temp.expect(not exists (select 1 from login_keys where login in (a, b)), 'a blank email held a key');
  perform pg_temp.expect(door_check('') = 'none', 'a blank address is none');
end $$;

-- ---- The helpers are for no role ----
do $$
begin
  perform pg_temp.expect(not has_function_privilege('service_role', 'public.address_key(text)', 'execute'), 'service_role calls address_key');
  perform pg_temp.expect(not has_function_privilege('service_role', 'public.login_keys_hold()', 'execute'), 'service_role calls login_keys_hold');
end $$;
