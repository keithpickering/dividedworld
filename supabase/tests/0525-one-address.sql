-- One address, one login, the builder's own tests (docs/plans/2026-12-18-one-account-plan.md, Task 1): what the frozen acceptance file leaves to the build. The fold's edges, the backfill with its
-- collisions, a null address, and the email set to null. It raises an exception when a check fails.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create function pg_temp.keyof(folded text) returns text language sql as $$
  select encode(extensions.digest(folded, 'sha256'), 'hex')
$$;

-- ---- The door's locks, raced (each driven red by deleting the lock) ----
-- A racer is a session of its own, so what it reads is committed through tests.commit; a round is fresh, its names its own. Two asks at once read the same count or the same
-- open-flag state unless the lock makes them take turns; ten rounds, as the network race in 0526-link-signals.sql.
do $$
declare
  round integer;
  k text;
  said text[];
  passed integer;
  holder uuid;
begin
  -- register_attempt, one address from one IP: two prior asks in the hour, so a third passes and a fourth must not (perAddress 3). Two at once. The two share their
  -- IP key, so its lock makes them take turns too: this goes red with both locks deleted, not with the address key's alone.
  for round in 1 .. 10 loop
    k := 'race-addr-' || round || '@x.io';
    perform tests.commit(format($sql$insert into register_attempts (key) values (%1$L), (%1$L)$sql$, 'address:' || pg_temp.keyof(k) || '|ip:ra-' || round));
    said := tests.race_service(format('select register_attempt(%L, %L)', 'ip:ra-' || round, k), format('select register_attempt(%L, %L)', 'ip:ra-' || round, k));
    if said[1] is not null or said[2] is not null then raise exception 'address race, round %: %', round, said; end if;
    select count(*) into passed from register_attempts where key = 'address:' || pg_temp.keyof(k) || '|ip:ra-' || round;
    if passed <> 3 then raise exception 'two asks on one address at once, round %: % rows of the address key, not 3 (both passed a count of 2)', round, passed; end if;
  end loop;
  -- register_attempt, one IP key: nine prior asks from the IP (perIp 10), two different addresses at once.
  for round in 1 .. 10 loop
    perform tests.commit(format($sql$insert into register_attempts (key) select %1$L from generate_series(1, 9)$sql$, 'ip:rip-' || round));
    said := tests.race_service(format('select register_attempt(%L, %L)', 'ip:rip-' || round, 'race-ip-a' || round || '@x.io'), format('select register_attempt(%L, %L)', 'ip:rip-' || round, 'race-ip-b' || round || '@x.io'));
    if said[1] is not null or said[2] is not null then raise exception 'ip race, round %: %', round, said; end if;
    select count(*) into passed from register_attempts where key = 'ip:rip-' || round;
    if passed <> 10 then raise exception 'two asks on one IP at once, round %: % rows of the IP key, not 10', round, passed; end if;
  end loop;
  -- door_check, one account: two different variant asks at once raise one open door flag.
  for round in 1 .. 10 loop
    holder := gen_random_uuid();
    perform tests.commit(format($sql$
      insert into auth.users (id, email) values (%1$L, 'race-door-%2$s@test.invalid');
      insert into accounts (id) values (%1$L);
    $sql$, holder, round));
    said := tests.race_service(format('select door_check(%L)', 'race-door-' || round || '+a@test.invalid'), format('select door_check(%L)', 'race-door-' || round || '+b@test.invalid'));
    if said[1] is not null or said[2] is not null then raise exception 'door race, round %: %', round, said; end if;
    select count(*) into passed from link_flags where a = holder and signal = 'door';
    if passed <> 1 then raise exception 'two variant asks at once, round %: % door flags, not one', round, passed; end if;
  end loop;
end $$;

-- ---- The fold's edges ----
do $$
begin
  perform pg_temp.expect(fold_address('a.b+c@Example.ORG') = 'a.b@example.org', 'a non-gmail address keeps its dots: ' || fold_address('a.b+c@Example.ORG'));
  perform pg_temp.expect(fold_address(E'\t x.y@gmail.com \n') = 'xy@gmail.com', 'tabs and newlines are trimmed: ' || fold_address(E'\t x.y@gmail.com \n'));
  perform pg_temp.expect(fold_address('a@b@gmail.com') = 'a@b@gmail.com', 'split at the last @, so the domain is gmail.com and the local part is a@b: ' || fold_address('a@b@gmail.com'));
  perform pg_temp.expect(fold_address('a+b"@x"@z.io') = 'a@z.io', 'the split is at the LAST @ (the first would give a@x"@z.io): ' || fold_address('a+b"@x"@z.io'));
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

-- ---- register_attempt (the builder's own: limits at their edge, the hour, the setting) ----
create function pg_temp.door(per_ip integer, per_address integer) returns void language plpgsql as $$
begin
  if per_ip is null then
    delete from settings where key = 'door';
  else
    insert into settings (key, value) values ('door', jsonb_build_object('ipHeader', null, 'perIp', per_ip, 'perAddress', per_address, 'minSeconds', 2, 'throwaway', true))
    on conflict (key) do update set value = excluded.value;
  end if;
end $$;

do $$
declare
  i integer;
begin
  perform pg_temp.door(null, null);
  delete from register_attempts where true;
  for i in 1..10 loop perform pg_temp.expect(register_attempt('ip:q', 'q' || i || '@x.io') is true, 'IP call ' || i); end loop;
  perform pg_temp.expect(register_attempt('ip:q', 'q11@x.io') is false, 'the 11th IP call');
  perform pg_temp.expect((select count(*) from register_attempts where key = 'ip:q') = 10, 'a false left an IP row');
  perform pg_temp.expect(not exists (select 1 from register_attempts where key = 'address:' || pg_temp.keyof('q11@x.io') || '|ip:q'), 'a false left an address row');
  -- The fold, three from one IP then a fourth; one row a spelling under one key, holding the fold's digest and the IP key.
  perform pg_temp.expect(register_attempt('ip:f', 'f+1@x.io') and register_attempt('ip:f', 'F@x.io') and register_attempt('ip:f', 'f+2@x.io'), 'three for one fold');
  perform pg_temp.expect(register_attempt('ip:f', 'f+3@x.io') is false, 'the 4th for one fold');
  perform pg_temp.expect((select count(*) from register_attempts where key = 'address:' || pg_temp.keyof('f@x.io') || '|ip:f') = 3, 'the fold and the IP are not one key');
  perform pg_temp.expect((select count(*) from register_attempts where key = 'ip:f') = 3, 'a false on the address left an IP row');
  perform pg_temp.expect(register_attempt('ip:g', 'f@x.io') is true, 'another IP was held by the first (#2275)');
  perform pg_temp.expect(not exists (select 1 from register_attempts where key = 'address:' || pg_temp.keyof('f@x.io')), 'an address is counted alone');
  -- No IP key: nothing is counted and every ask passes.
  delete from register_attempts where true;
  for i in 1..4 loop perform pg_temp.expect(register_attempt(null, 'n@x.io') is true, 'no IP key, ask ' || i); end loop;
  perform pg_temp.expect(not exists (select 1 from register_attempts), 'no IP key left a row');
  -- An hour: 59 minutes counts, 61 minutes counts for nothing and is pruned, a day-old row is pruned too.
  for i in 1..3 loop insert into register_attempts (key, at) values ('address:' || pg_temp.keyof('h1@x.io') || '|ip:h1', now() - interval '59 minutes'); end loop;
  perform pg_temp.expect(register_attempt('ip:h1', 'h1@x.io') is false, 'rows 59 minutes old count');
  for i in 1..3 loop insert into register_attempts (key, at) values ('address:' || pg_temp.keyof('h2@x.io') || '|ip:h2', now() - interval '61 minutes'); end loop;
  insert into register_attempts (key, at) values ('ip:unrelated', now() - interval '2 hours');
  perform pg_temp.expect(register_attempt('ip:h2', 'h2@x.io') is true, 'rows 61 minutes old count for nothing');
  perform pg_temp.expect(not exists (select 1 from register_attempts where at < now() - interval '1 hour'), 'rows over an hour old stayed, of any key');
  -- The setting.
  delete from register_attempts where true;
  perform pg_temp.door(2, 1);
  perform pg_temp.expect(register_attempt('ip:s', 's1@x.io') and register_attempt('ip:s', 's2@x.io'), 'two from one IP');
  perform pg_temp.expect(register_attempt('ip:s', 's3@x.io') is false, 'door.perIp 2 held the third');
  perform pg_temp.expect(register_attempt('ip:t', 's1@x.io') is true and register_attempt('ip:t', 's1@x.io') is false, 'door.perAddress 1 held the second from one IP');
  perform pg_temp.door(null, null);
end $$;

-- ---- door_check (the builder's own) ----
do $$
declare
  holder uuid;
  flag bigint;
begin
  insert into auth.users (email) values ('dc.holder@gmail.com') returning id into holder;
  insert into accounts (id, created_at) values (holder, now());
  delete from link_flags where true;
  perform pg_temp.expect(door_check('DC.Holder@GMAIL.com ') = 'same', 'same is not case-sensitive');
  perform pg_temp.expect(door_check('dc.other@gmail.com') = 'none', 'none');
  perform pg_temp.expect(door_check('dcholder+a@googlemail.com') = 'variant', 'variant');
  perform pg_temp.expect(door_check('dcholder+b@gmail.com') = 'variant', 'variant again');
  perform pg_temp.expect((select count(*) from link_flags where a = holder and b is null and signal = 'door') = 1, 'one flag while it is open');
  select id into flag from link_flags where a = holder;
  insert into link_flag_closes (flag, as_) values (flag, 'dismissed');
  perform door_check('dcholder+c@gmail.com');
  perform pg_temp.expect((select count(*) from link_flags where a = holder) = 2, 'a new flag after the close');
end $$;

-- ---- A login whose stored address is not lowercase, or is SSO, still answers 'same' for its own address, and gets no flag ----
do $$
declare
  mixed uuid;
  sso uuid;
begin
  insert into auth.users (email) values ('Mixed.Own@Example.org') returning id into mixed;
  insert into auth.users (email, is_sso_user) values ('Sso.Own@Example.org', true) returning id into sso;
  insert into accounts (id, created_at) values (mixed, now()), (sso, now());
  delete from link_flag_closes where true;
  perform pg_temp.expect(exists (select 1 from login_keys where login = mixed) and exists (select 1 from login_keys where login = sso), 'both hold their own login_keys row');
  delete from link_flags where true;
  perform pg_temp.expect(door_check(' mixed.own@EXAMPLE.org ') = 'same', 'own-mixed: a mixed-case stored address answers same: ' || door_check(' mixed.own@EXAMPLE.org '));
  perform pg_temp.expect(door_check('Mixed.Own@Example.org') = 'same', 'own-mixed: its own spelling answers same');
  perform pg_temp.expect(door_check('sso.own@example.org') = 'same', 'own-sso: an SSO login answers same: ' || door_check('sso.own@example.org'));
  perform pg_temp.expect((select count(*) from link_flags where a in (mixed, sso)) = 0, 'flags-on-own: no door flag on the account of the address it asked with');
end $$;

-- ---- A keyless login stored not lowercase answers 'same' for its own address (the backfill's known link), and gets no flag ----
do $$
declare
  holder uuid;
  keyless uuid;
begin
  alter table auth.users disable trigger all;
  insert into auth.users (email, created_at) values ('kim.lee@example.org', '2001-01-01T00:00:00Z') returning id into holder;
  insert into auth.users (email, created_at) values ('Kim.Lee+x@Example.org', '2002-01-01T00:00:00Z') returning id into keyless;
  insert into accounts (id, created_at) values (holder, now()), (keyless, now());
  delete from login_keys where login in (holder, keyless);
  alter table auth.users enable trigger all;
  perform login_keys_backfill();
  perform pg_temp.expect(exists (select 1 from login_keys where login = holder) and not exists (select 1 from login_keys where login = keyless), 'the later login is keyless and the older holds');
  perform pg_temp.expect(exists (select 1 from known_links where a = least(holder, keyless) and b = greatest(holder, keyless)), 'the backfill linked them');
  delete from link_flags where a in (holder, keyless);
  perform pg_temp.expect(door_check('kim.lee+x@example.org') = 'same', 'the keyless login''s own address: ' || door_check('kim.lee+x@example.org'));
  perform pg_temp.expect(door_check(' KIM.LEE+X@example.org') = 'same', 'its own address in other case');
  perform pg_temp.expect((select count(*) from link_flags where a in (holder, keyless)) = 0, 'a flag was raised on the holder for a login''s own address');
  perform pg_temp.expect(door_check('kim.lee+y@example.org') = 'variant', 'another spelling is still a variant');
  -- With the link removed the keyless login's address is a variant again (the case the comment names as not covered).
  delete from known_links where a = least(holder, keyless) and b = greatest(holder, keyless);
  perform pg_temp.expect(door_check('kim.lee+x@example.org') = 'variant', 'without a known link the keyless login''s address is a variant');
end $$;

-- ---- door_check's reads of auth.users are each served by an index, not a scan of every login ----
-- It runs on every sign-in and sign-up ask, so a read that grows with the number of logins is a read that grows with the instance.
-- Every `select 1 from auth.users [alias] where …` in door_check's own source is planned (read from the source, so the guard cannot drift from it) as a generic plan
-- with the sequential scan off: on a table this small the planner scans whatever the indexes are, so the question is whether an index can serve the read at all. A plan that
-- says "Seq Scan on users" has none. The read by email must also carry the address as the index's own condition ("Index Cond: (email = …)"): wrapping the column in
-- lower(btrim(...)) keeps a partial index in the plan but reads every non-SSO login through it. A read by id must probe the primary key.
do $$
declare
  src text;
  q text;
  cnt integer := 0;
  ln record;
  plan text;
begin
  insert into auth.users (email) select 'plan.guard' || g || '@example.org' from generate_series(1, 3000) g;
  analyze auth.users;
  -- Known links enough that the third read's look from the b side has something to plan against.
  create temp table kl_pool as select gen_random_uuid() as id, g from generate_series(1, 200) g;
  insert into auth.users (id, email) select id, 'kl.pool' || g || '@example.org' from kl_pool;
  insert into accounts (id) select id from kl_pool;
  insert into known_links (a, b) select x.id, y.id from kl_pool x join kl_pool y on x.id < y.id where (x.g + y.g) % 7 = 0;
  analyze known_links;
  select prosrc into src from pg_proc where proname = 'door_check' and pronamespace = 'public'::regnamespace;
  set local enable_seqscan = off;
  set local plan_cache_mode = force_generic_plan;
  for q in select regexp_replace(regexp_replace(regexp_replace(m[1], '\maddress\M', '$1', 'g'), '\mholding\M', '$2', 'g'), '\masked\M', '$3', 'g')
           from regexp_matches(src, '(select 1 from auth\.users(?: \w+)?? where .*?)\) then return', 'g') m loop
    cnt := cnt + 1;
    plan := '';
    execute 'prepare plan_guard(text, uuid, text) as ' || q;
    for ln in execute 'explain execute plan_guard(''plan.guard77@example.org'', ''00000000-0000-0000-0000-000000000001'', ''plan.guard77@example.org'')' loop plan := plan || E'\n' || ln."QUERY PLAN"; end loop;
    deallocate plan_guard;
    perform pg_temp.expect(plan !~ 'Seq Scan on users', 'read ' || cnt || ' of auth.users in door_check reads through an index: ' || q || plan);
    perform pg_temp.expect(plan ~ 'Index', 'read ' || cnt || ' names an index: ' || q || plan);
    if q ~ 'known_links' then
      perform pg_temp.expect(plan !~ 'Seq Scan on known_links' and plan ~ 'known_links_b', 'read ' || cnt || ' reads known links from the b side through known_links_b: ' || q || plan);
    end if;
    if q !~ 'u\.id' then
      perform pg_temp.expect(plan ~ 'Index Cond: \(email = ', 'the read by email carries the address as its index condition: ' || q || plan);
    else
      perform pg_temp.expect(plan ~ 'Index Cond: \(id = ', 'a read by id probes the primary key: ' || q || plan);
    end if;
  end loop;
  perform pg_temp.expect(cnt = 3, 'door_check has three reads of auth.users and the guard planned ' || cnt);
end $$;
