-- The door's way out for a second person (docs/plans/2026-12-18-one-account-design.md, section 9: "A second person whose address folds into an account: the
-- variant email: reply, and an admin makes their login and marks the pair known"; issue #2007). The builder's own cases for the allowance an admin writes on
-- a door flag (address_allowances), what it lets through (login_keys_hold, door_check), what it becomes when the newcomer's account opens (a known link and a
-- use row), how it is listed (admin_links) and removed (remove_address_allowance), and who may call what. It raises an exception when a check fails.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
-- A statement's refusal: its sqlstate and hint, its message after a bar; null when it went through.
create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
declare h text; m text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics h = pg_exception_hint, m = message_text;
  return sqlstate || '|' || coalesce(h, '') || '|' || m;
end $$;
create function pg_temp.as_admin(adm uuid, stmt text) returns text language plpgsql as $$
declare said text;
begin
  perform tests.become(adm);
  said := pg_temp.refusal(stmt);
  perform tests.unbecome();
  return said;
end $$;
create function pg_temp.door_flag(holder uuid) returns bigint language sql as $$
  select f.id from link_flags f where f.a = holder and f.signal = 'door' and not exists (select 1 from link_flag_closes c where c.flag = f.id) order by f.id desc limit 1
$$;

-- ---- The holder and the newcomer opening their accounts at the same moment leave the one known link (#2014; driven red by dropping open_account's holder lock) ----
-- Committed for the racers, so it runs before this file's own transaction writes anything they would wait on; both sequential orders are held below.
do $$
declare
  h uuid;
  n uuid;
  said text[];
  round integer;
  unlinked integer := 0;
  links integer;
begin
  perform tests.commit($sql$insert into settings (key, value) values ('registrationMode', '"open"') on conflict (key) do update set value = excluded.value$sql$);
  for round in 1 .. 20 loop
    h := gen_random_uuid();
    n := gen_random_uuid();
    perform tests.commit(format($sql$
      insert into auth.users (id, email) values (%1$L, 'race-open-%3$s@example.org');
      with f as (insert into link_flags (a, signal) values (%1$L, 'door') returning id)
      insert into address_allowances (address, holder, flag) select 'race-open-%3$s+new@example.org', %1$L, f.id from f;
      insert into auth.users (id, email) values (%2$L, 'race-open-%3$s+new@example.org');
    $sql$, h, n, round));
    said := tests.race(h, 'select open_account(null)', n, 'select open_account(null)');
    if said[1] is not null or said[2] is not null then raise exception 'open race, round %: %', round, said; end if;
    perform pg_temp.expect((select count(*) from accounts where id in (h, n)) = 2, format('open race, round %s: not both accounts opened', round));
    select count(*) into links from known_links k where k.a = least(h, n) and k.b = greatest(h, n);
    if links <> 1 then unlinked := unlinked + 1; end if;
  end loop;
  perform pg_temp.expect(unlinked = 0, format('%s of 20 rounds ended with both accounts open and not exactly one known link', unlinked));
end $$;

-- ---- The table and the functions: no client reads the table; the two writes are an admin's, checked inside ----
do $$
declare
  r text;
  fn text;
begin
  perform pg_temp.expect(exists (select 1 from pg_class where relname = 'address_allowances' and relnamespace = 'public'::regnamespace and relrowsecurity), 'address_allowances has no row-level security');
  perform pg_temp.expect(exists (select 1 from pg_class where relname = 'address_allowance_uses' and relnamespace = 'public'::regnamespace and relrowsecurity), 'address_allowance_uses has no row-level security');
  foreach r in array array['anon', 'authenticated'] loop
    perform pg_temp.expect(not has_table_privilege(r, 'public.address_allowances', 'select') and not has_table_privilege(r, 'public.address_allowances', 'insert'), r || ' reaches address_allowances');
    perform pg_temp.expect(not has_table_privilege(r, 'public.address_allowance_uses', 'select') and not has_table_privilege(r, 'public.address_allowance_uses', 'insert'), r || ' reaches address_allowance_uses');
  end loop;
  foreach fn in array array['public.allow_door_address(bigint,text)', 'public.remove_address_allowance(bigint)'] loop
    perform pg_temp.expect(has_function_privilege('authenticated', fn, 'execute'), 'authenticated cannot call ' || fn);
    perform pg_temp.expect(not has_function_privilege('anon', fn, 'execute'), 'anon calls ' || fn);
    perform pg_temp.expect((select prosecdef and proconfig[array_length(proconfig, 1)] like 'search_path=%pg_temp' from pg_proc where oid = fn::regprocedure), fn || ' is not a definer with its search_path pinned, ending in pg_temp');
  end loop;
end $$;

-- ---- The whole way out: a variant is held, an admin allows that one address, its login is made, its account opens as a known link ----
do $$
declare
  adm uuid := tests.account('da-admin');
  stranger uuid := tests.account('da-stranger');
  h uuid;
  f bigint;
  w bigint;
  newcomer uuid;
  said text;
  page jsonb;
begin
  insert into admins (account) values (adm);
  insert into auth.users (email) values ('j@corp.example') returning id into h;
  insert into accounts (id, created_at) values (h, now());
  insert into settings (key, value) values ('registrationMode', '"open"') on conflict (key) do update set value = excluded.value;

  -- Before: the variant is held, at the door and at Auth's insert.
  perform pg_temp.expect(door_check('j+x@corp.example') = 'variant', 'before: the variant is not a variant');
  f := pg_temp.door_flag(h);
  perform pg_temp.expect(f is not null, 'before: no door flag on the holder');
  said := pg_temp.refusal($q$insert into auth.users (email) values ('j+x@corp.example')$q$);
  perform pg_temp.expect(said like '23505|%', 'before: the variant''s login was not refused by the unique key: ' || coalesce(said, 'it went through'));

  -- Who may allow, and what.
  perform tests.become(stranger);
  said := pg_temp.refusal(format('select allow_door_address(%s, %L)', f, 'j+x@corp.example'));
  perform tests.unbecome();
  perform pg_temp.expect(said like '22023|kayfabb.refusal|only an admin%', 'a player allows an address: ' || coalesce(said, 'it went through'));
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', f, 'k@corp.example'));
  perform pg_temp.expect(said like '22023|kayfabb.refusal|that address is not a spelling of%', 'an address of another mailbox: ' || coalesce(said, 'it went through'));
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', f, ' J@Corp.example '));
  perform pg_temp.expect(said like '22023|kayfabb.refusal|that is the account''s own address%', 'the holder''s own address: ' || coalesce(said, 'it went through'));
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', f, '  '));
  perform pg_temp.expect(said like '22023|kayfabb.refusal|type the address%', 'a blank address: ' || coalesce(said, 'it went through'));
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', -1, 'j+x@corp.example'));
  perform pg_temp.expect(said like '22023|kayfabb.refusal|that flag is not open%', 'no such flag: ' || coalesce(said, 'it went through'));
  perform pg_temp.expect(not exists (select 1 from address_allowances where holder = h), 'a refusal wrote an allowance');
  perform pg_temp.expect(pg_temp.door_flag(h) = f, 'a refusal closed the flag');

  -- The allowance: the exact address, lowercased and trimmed; the flag closed as known by the admin.
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', f, ' J+X@Corp.example '));
  perform pg_temp.expect(said is null, 'the admin''s allowance was refused: ' || coalesce(said, ''));
  select x.id into w from address_allowances x where x.address = 'j+x@corp.example' and x.holder = h and x.by = adm and x.flag = f;
  perform pg_temp.expect(w is not null, 'the allowance is not the exact address against the holder, by the admin, from the flag');
  perform pg_temp.expect(exists (select 1 from link_flag_closes c where c.flag = f and c.as_ = 'known' and c.by = adm), 'the flag is not closed as known by the admin');
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', f, 'j+x@corp.example'));
  perform pg_temp.expect(said like '22023|kayfabb.refusal|that flag is not open%', 'a closed flag allowed again: ' || coalesce(said, 'it went through'));

  -- The page lists it.
  perform tests.become(adm);
  page := admin_links();
  perform tests.unbecome();
  perform pg_temp.expect(jsonb_array_length(page -> 'allowed') = 1, format('the page does not list the allowance: %s', page -> 'allowed'));
  perform pg_temp.expect((page -> 'allowed' -> 0 ->> 'id')::bigint = w and page -> 'allowed' -> 0 ->> 'address' = 'j+x@corp.example'
    and page -> 'allowed' -> 0 -> 'holder' ->> 'account' = h::text and (page -> 'allowed' -> 0 ->> 'at') is not null, format('the listed allowance: %s', page -> 'allowed' -> 0));

  -- The door: that exact address asks as any address does, and raises nothing; any other spelling is still a variant.
  perform pg_temp.expect(door_check('j+x@corp.example') = 'none', 'the allowed address is still held at the door');
  perform pg_temp.expect(door_check(' J+X@corp.example') = 'none', 'the allowed address in capitals is still held');
  perform pg_temp.expect(pg_temp.door_flag(h) is null, 'the allowed address raised a flag');
  perform pg_temp.expect(door_check('j+y@corp.example') = 'variant', 'another spelling was let through');
  perform pg_temp.expect(pg_temp.door_flag(h) is not null, 'another spelling raised no flag');

  -- Auth's insert: the allowed address makes a login, which holds no key; another spelling is still refused.
  said := pg_temp.refusal($q$insert into auth.users (email) values ('j+x@corp.example')$q$);
  perform pg_temp.expect(said is null, 'the allowed address''s login was refused: ' || coalesce(said, ''));
  select u.id into newcomer from auth.users u where u.email = 'j+x@corp.example';
  perform pg_temp.expect(not exists (select 1 from login_keys where login = newcomer), 'the allowed login holds a key');
  perform pg_temp.expect((select login from login_keys where key = address_key('j@corp.example')) = h, 'the holder lost its key');
  said := pg_temp.refusal($q$insert into auth.users (email) values ('j+z@corp.example')$q$);
  perform pg_temp.expect(said like '23505|%', 'another spelling''s login went through: ' || coalesce(said, ''));
  perform pg_temp.expect(door_check('j+x@corp.example') = 'same', 'the newcomer''s own address is not same once their login is made');

  -- The account opens: the pair becomes a known link, by the admin who allowed it, and the allowance is used.
  perform tests.become(newcomer);
  perform open_account(null);
  perform tests.unbecome();
  perform pg_temp.expect(exists (select 1 from known_links k where k.a = least(h, newcomer) and k.b = greatest(h, newcomer) and k.by = adm), 'the two accounts are no known link');
  perform pg_temp.expect((select u.account from address_allowance_uses u where u.allowance = w) = newcomer, 'the allowance has no use naming the newcomer');
  perform tests.become(adm);
  page := admin_links();
  perform tests.unbecome();
  perform pg_temp.expect(jsonb_array_length(page -> 'allowed') = 0, format('a used allowance is still listed: %s', page -> 'allowed'));
  said := pg_temp.as_admin(adm, format('select remove_address_allowance(%s)', w));
  perform pg_temp.expect(said like '22023|kayfabb.refusal|that address has been used%', 'a used allowance: ' || coalesce(said, 'it was removed'));
  -- Its way out from here is the known link's.
  said := pg_temp.as_admin(adm, format('select remove_known_link(%L, %L)', h, newcomer));
  perform pg_temp.expect(said is null, 'the known link it became is not removable: ' || coalesce(said, ''));
end $$;

-- ---- An allowance not yet used: listed, removed by an admin alone, and then the address is a variant again ----
do $$
declare
  adm uuid := tests.account('dr-admin');
  stranger uuid := tests.account('dr-stranger');
  holder uuid;
  flag bigint;
  allowance bigint;
  said text;
begin
  insert into admins (account) values (adm);
  insert into auth.users (email) values ('r.holder@gmail.com') returning id into holder;
  insert into accounts (id, created_at) values (holder, now());
  perform door_check('rholder+new@gmail.com');
  flag := pg_temp.door_flag(holder);
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', flag, 'R.Holder+New@googlemail.com'));
  perform pg_temp.expect(said is null, 'a gmail spelling through googlemail is refused: ' || coalesce(said, ''));
  select id into allowance from address_allowances where address = 'r.holder+new@googlemail.com';
  perform pg_temp.expect(allowance is not null, 'the googlemail spelling is stored as typed, lowercased');
  perform pg_temp.expect(door_check('r.holder+new@googlemail.com') = 'none', 'the allowed spelling is held');
  perform pg_temp.expect(door_check('rholder+new@gmail.com') = 'variant', 'a different spelling of the same mailbox is allowed: the allowance is for one exact address');

  -- A second allowance of the same address on the next flag is refused.
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', pg_temp.door_flag(holder), 'r.holder+new@googlemail.com'));
  perform pg_temp.expect(said like '22023|kayfabb.refusal|that address is already allowed%', 'an address allowed twice: ' || coalesce(said, 'it went through'));

  perform tests.become(stranger);
  said := pg_temp.refusal(format('select remove_address_allowance(%s)', allowance));
  perform tests.unbecome();
  perform pg_temp.expect(said like '22023|kayfabb.refusal|only an admin%', 'a player removes an allowance: ' || coalesce(said, 'it went through'));
  said := pg_temp.as_admin(adm, format('select remove_address_allowance(%s)', allowance));
  perform pg_temp.expect(said is null, 'the admin cannot remove an unused allowance: ' || coalesce(said, ''));
  perform pg_temp.expect(not exists (select 1 from address_allowances where id = allowance), 'the allowance stayed');
  said := pg_temp.as_admin(adm, format('select remove_address_allowance(%s)', allowance));
  perform pg_temp.expect(said like '22023|kayfabb.refusal|that allowance is not there%', 'a second removal: ' || coalesce(said, 'it went through'));
  perform pg_temp.expect(door_check('r.holder+new@googlemail.com') = 'variant', 'a removed allowance still lets the address through the door');
  said := pg_temp.refusal($q$insert into auth.users (email) values ('r.holder+new@googlemail.com')$q$);
  perform pg_temp.expect(said like '23505|%', 'a removed allowance still lets the login be made: ' || coalesce(said, 'it went through'));
end $$;

-- ---- Refusals that need their own state: a flag that is not a door's, a login that already has the address ----
do $$
declare
  adm uuid := tests.account('dn-admin');
  p uuid := tests.account('dn-p');
  q uuid := tests.account('dn-q');
  holder uuid;
  keyless uuid;
  net bigint;
  flag bigint;
  said text;
begin
  insert into admins (account) values (adm);
  insert into link_flags (a, b, signal, evidence) values (least(p, q), greatest(p, q), 'network', '{"sign_ins": 2, "days": 30}') returning id into net;
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', net, 'dn-p+x@test.invalid'));
  perform pg_temp.expect(said like '22023|kayfabb.refusal|only a door flag%', 'a network flag allows an address: ' || coalesce(said, 'it went through'));

  -- A login the backfill left keyless already has its address: it needs no allowance.
  alter table auth.users disable trigger all;
  insert into auth.users (email, created_at) values ('kl.holder@example.org', '2001-01-01') returning id into holder;
  insert into auth.users (email, created_at) values ('kl.holder+old@example.org', '2002-01-01') returning id into keyless;
  alter table auth.users enable trigger all;
  insert into login_keys (login, key) values (holder, address_key('kl.holder@example.org'));
  insert into accounts (id, created_at) values (holder, now());
  perform door_check('kl.holder+other@example.org');
  flag := pg_temp.door_flag(holder);
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', flag, 'KL.Holder+Old@example.org'));
  perform pg_temp.expect(said like '22023|kayfabb.refusal|a login already has that address%', 'an address a login has is allowed: ' || coalesce(said, 'it went through'));
end $$;

-- ---- The allowance is the holder's: once the holder's login moves to another mailbox, it lets nothing through ----
do $$
declare
  adm uuid := tests.account('dm-admin');
  holder uuid;
  said text;
begin
  insert into admins (account) values (adm);
  insert into auth.users (email) values ('m.holder@example.org') returning id into holder;
  insert into accounts (id, created_at) values (holder, now());
  perform door_check('m.holder+new@example.org');
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', pg_temp.door_flag(holder), 'm.holder+new@example.org'));
  perform pg_temp.expect(said is null, 'the allowance was refused: ' || coalesce(said, ''));
  update auth.users set email = 'moved@example.org' where id = holder;
  -- The fold is free now, so the address is none at the door and its login takes the key, as any new address does.
  perform pg_temp.expect(door_check('m.holder+new@example.org') = 'none', 'a free fold is none');
  insert into auth.users (email) values ('m.holder+new@example.org');
  perform pg_temp.expect(exists (select 1 from login_keys l join auth.users u on u.id = l.login where u.email = 'm.holder+new@example.org'), 'a login on a free fold holds its key');
end $$;

-- ---- The allowance never frees a fold someone else has come to hold (driven red by deleting door_check's holder test, and login_keys_hold's holder join) ----
do $$
declare
  adm uuid := tests.account('ds-admin');
  holder uuid;
  taker uuid;
  said text;
begin
  insert into admins (account) values (adm);
  insert into auth.users (email) values ('s.holder@example.org') returning id into holder;
  insert into accounts (id, created_at) values (holder, now());
  perform door_check('s.holder+new@example.org');
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', pg_temp.door_flag(holder), 's.holder+new@example.org'));
  perform pg_temp.expect(said is null, 'the allowance was refused: ' || coalesce(said, ''));
  update auth.users set email = 'elsewhere@example.org' where id = holder;
  insert into auth.users (email) values ('s.holder+taker@example.org') returning id into taker;
  perform pg_temp.expect(exists (select 1 from login_keys where login = taker), 'the new login did not take the free fold');
  perform pg_temp.expect(door_check('s.holder+new@example.org') = 'variant', 'an allowance against the old holder let its address past the fold''s new holder at the door');
  perform pg_temp.expect(pg_temp.door_flag(taker) is not null, 'no door flag on the new holder');
  said := pg_temp.refusal($q$insert into auth.users (email) values ('s.holder+new@example.org')$q$);
  perform pg_temp.expect(said like '23505|%', 'an allowance against the old holder made a login beside the new holder: ' || coalesce(said, 'it went through'));
end $$;

-- ---- An allowance whose newcomer login already exists cannot be removed: the login signs in, and its account opens as a known link ----
do $$
declare
  adm uuid := tests.account('dl-admin');
  holder uuid;
  allowance bigint;
  said text;
begin
  insert into admins (account) values (adm);
  insert into auth.users (email) values ('l.holder@example.org') returning id into holder;
  insert into accounts (id, created_at) values (holder, now());
  perform door_check('l.holder+new@example.org');
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', pg_temp.door_flag(holder), 'l.holder+new@example.org'));
  perform pg_temp.expect(said is null, 'the allowance was refused: ' || coalesce(said, ''));
  select id into allowance from address_allowances where address = 'l.holder+new@example.org';
  insert into auth.users (email) values ('l.holder+new@example.org');
  said := pg_temp.as_admin(adm, format('select remove_address_allowance(%s)', allowance));
  perform pg_temp.expect(said = '22023|kayfabb.refusal|a login already has that address: its account opens at its first sign-in, and the two accounts then become a known link',
    'an allowance whose login exists was removed or refused otherwise: ' || coalesce(said, 'it was removed'));
  perform pg_temp.expect(exists (select 1 from address_allowances where id = allowance), 'the refused removal took the allowance');
end $$;

-- ---- An email change into an allowed address is refused as any variant is: the allowance is for a newcomer's new login ----
do $$
declare
  adm uuid := tests.account('du-admin');
  holder uuid;
  other uuid;
  said text;
begin
  insert into admins (account) values (adm);
  insert into auth.users (email) values ('u.holder@example.org') returning id into holder;
  insert into accounts (id, created_at) values (holder, now());
  insert into auth.users (email) values ('u.other@example.org') returning id into other;
  perform door_check('u.holder+new@example.org');
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', pg_temp.door_flag(holder), 'u.holder+new@example.org'));
  perform pg_temp.expect(said is null, 'the allowance was refused: ' || coalesce(said, ''));
  said := pg_temp.refusal(format('update auth.users set email = %L where id = %L', 'u.holder+new@example.org', other));
  perform pg_temp.expect(said like '23505|%', 'a login changed its email into an allowed address: ' || coalesce(said, 'it went through'));
  perform pg_temp.expect(exists (select 1 from login_keys where login = other), 'the refused change cost the login its key');
  perform pg_temp.expect((select email from auth.users where id = other) = 'u.other@example.org', 'the refused change moved the email');
end $$;

-- ---- open_account: an ordinary login writes no use and no known link; an allowance whose holder is the opening account does nothing ----
do $$
declare
  p uuid := tests.account('do-p');
  q uuid := tests.account('do-q');
  plain uuid;
  me uuid;
  fl bigint;
begin
  insert into settings (key, value) values ('registrationMode', '"open"') on conflict (key) do update set value = excluded.value;
  insert into auth.users (email) values ('o.plain@example.org') returning id into plain;
  perform tests.become(plain);
  perform open_account(null);
  perform tests.unbecome();
  perform pg_temp.expect(exists (select 1 from accounts where id = plain), 'the ordinary login has no account');
  perform pg_temp.expect(not exists (select 1 from address_allowance_uses u where u.account = plain), 'an ordinary login wrote a use row');
  perform pg_temp.expect(not exists (select 1 from known_links k where plain in (k.a, k.b)), 'an ordinary login has a known link');

  insert into auth.users (email) values ('o.me@example.org') returning id into me;
  insert into link_flags (a, b, signal, evidence) values (least(p, q), greatest(p, q), 'network', '{"sign_ins": 2, "days": 30}') returning id into fl;
  alter table address_allowances disable trigger all;
  insert into address_allowances (address, holder, flag) values ('o.me@example.org', me, fl);
  alter table address_allowances enable trigger all;
  perform tests.become(me);
  perform open_account(null);
  perform tests.unbecome();
  perform pg_temp.expect(exists (select 1 from accounts where id = me), 'the account did not open');
  perform pg_temp.expect(not exists (select 1 from address_allowance_uses u where u.account = me), 'an allowance held by the opening account was used');
  perform pg_temp.expect(not exists (select 1 from known_links k where me in (k.a, k.b)), 'an allowance held by the opening account made a known link');
end $$;

-- ---- admin_address_set: the admin pages' strip asks one boolean (an admin's read of whether Settings.conduct.adminAddress is set), null for anyone else ----
do $$
declare
  adm uuid := tests.account('aas-admin');
  stranger uuid := tests.account('aas-stranger');
  got boolean;
begin
  insert into admins (account) values (adm);
  perform pg_temp.expect(has_function_privilege('authenticated', 'public.admin_address_set()', 'execute') and not has_function_privilege('anon', 'public.admin_address_set()', 'execute'), 'admin_address_set is not authenticated''s alone');
  insert into settings (key, value) values ('conduct', '{"openReportsMost": 5, "adminAddress": null}') on conflict (key) do update set value = excluded.value;
  perform tests.become(adm);
  got := admin_address_set();
  perform tests.unbecome();
  perform pg_temp.expect(got is false, 'a null address: the admin was told ' || coalesce(got::text, 'null'));
  update settings set value = '{"openReportsMost": 5, "adminAddress": "admin@example.org"}' where key = 'conduct';
  perform tests.become(adm);
  got := admin_address_set();
  perform tests.unbecome();
  perform pg_temp.expect(got is true, 'an address set: the admin was told ' || coalesce(got::text, 'null'));
  perform tests.become(stranger);
  got := admin_address_set();
  perform tests.unbecome();
  perform pg_temp.expect(got is null, 'a player was told ' || coalesce(got::text, 'null') || ', not refused');
end $$;

-- ---- A holder that has not opened its account (#2014): the variant raises a flag naming the login, an admin allows on it, and the known link lands whichever account opens last ----
do $$
declare
  adm uuid := tests.account('dh-admin');
  h1 uuid; n1 uuid; h2 uuid; n2 uuid;
  f1 bigint; f2 bigint;
  said text;
  page jsonb;
  flag jsonb;
begin
  insert into admins (account) values (adm);
  insert into settings (key, value) values ('registrationMode', '"open"') on conflict (key) do update set value = excluded.value;
  insert into auth.users (email) values ('h1.holder@example.org') returning id into h1;
  insert into auth.users (email) values ('h2.holder@example.org') returning id into h2;
  perform pg_temp.expect(door_check('h1.holder+x@example.org') = 'variant', 'a variant of a login with no account is not a variant');
  perform pg_temp.expect(door_check('h1.holder+y@example.org') = 'variant', 'a second variant is not a variant');
  perform pg_temp.expect((select count(*) from link_flags where a = h1 and signal = 'door') = 1, 'a login with no account has not one open door flag');
  f1 := pg_temp.door_flag(h1);

  -- The row says so plainly.
  perform tests.become(adm);
  page := admin_links();
  perform tests.unbecome();
  select x into flag from jsonb_array_elements(page -> 'flags') x where (x ->> 'id')::bigint = f1;
  perform pg_temp.expect(flag ->> 'opened' = 'false' and flag -> 'a' ->> 'account' = h1::text and flag -> 'a' -> 'characters' = '[]'::jsonb, format('the row of a login with no account: %s', flag));

  -- Known and Act need an account, in words; Dismiss does not.
  said := pg_temp.as_admin(adm, format('select close_link_flag(%s, %L)', f1, 'known'));
  perform pg_temp.expect(said like '22023|kayfabb.refusal|that login has not opened its account yet%', 'known on a login with no account: ' || coalesce(said, 'it went through'));
  said := pg_temp.as_admin(adm, format('select close_link_flag(%s, %L)', f1, 'acted'));
  perform pg_temp.expect(said like '22023|kayfabb.refusal|that login has not opened its account yet%', 'acted on a login with no account: ' || coalesce(said, 'it went through'));
  perform pg_temp.expect(pg_temp.door_flag(h1) = f1, 'a refusal closed the flag');

  -- Order 1: the newcomer's account opens first; the known link waits for the holder's.
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', f1, 'h1.holder+x@example.org'));
  perform pg_temp.expect(said is null, 'allow on a login with no account was refused: ' || coalesce(said, ''));
  perform pg_temp.expect(door_check('h1.holder+x@example.org') = 'none', 'the allowed address is held');
  insert into auth.users (email) values ('h1.holder+x@example.org') returning id into n1;
  perform tests.become(n1);
  perform open_account(null);
  perform tests.unbecome();
  perform pg_temp.expect(exists (select 1 from address_allowance_uses u where u.account = n1), 'the use was not written');
  perform pg_temp.expect(not exists (select 1 from known_links k where n1 in (k.a, k.b)), 'a known link was made with an account that does not exist');
  perform tests.become(h1);
  perform open_account(null);
  perform tests.unbecome();
  perform pg_temp.expect((select count(*) from known_links k where k.a = least(h1, n1) and k.b = greatest(h1, n1) and k.by = adm) = 1, 'order 1: not one known link by the admin');

  -- Order 2: the holder opens first, its flag still open and now read with its account; then the newcomer's.
  perform door_check('h2.holder+x@example.org');
  f2 := pg_temp.door_flag(h2);
  perform tests.become(h2);
  perform open_account(null);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.door_flag(h2) = f2, 'the holder''s opening closed or replaced its flag');
  perform tests.become(adm);
  page := admin_links();
  perform tests.unbecome();
  select x into flag from jsonb_array_elements(page -> 'flags') x where (x ->> 'id')::bigint = f2;
  perform pg_temp.expect(flag ->> 'opened' = 'true', format('the row after the account opened: %s', flag));
  said := pg_temp.as_admin(adm, format('select allow_door_address(%s, %L)', f2, 'h2.holder+x@example.org'));
  perform pg_temp.expect(said is null, 'allow after the account opened was refused: ' || coalesce(said, ''));
  insert into auth.users (email) values ('h2.holder+x@example.org') returning id into n2;
  perform tests.become(n2);
  perform open_account(null);
  perform tests.unbecome();
  perform pg_temp.expect((select count(*) from known_links k where k.a = least(h2, n2) and k.b = greatest(h2, n2) and k.by = adm) = 1, 'order 2: not one known link by the admin');

  -- Dismiss works on a login with no account.
  insert into auth.users (email) values ('h3.holder@example.org');
  perform door_check('h3.holder+x@example.org');
  said := pg_temp.as_admin(adm, format('select close_link_flag(%s, %L)', pg_temp.door_flag((select id from auth.users where email = 'h3.holder@example.org')), 'dismissed'));
  perform pg_temp.expect(said is null, 'dismiss on a login with no account: ' || coalesce(said, ''));
end $$;

-- ---- remove_address_allowance's look for a login on the address is served by an index, not a scan of every login ----
-- Read from the function's own source and planned with the sequential scan off, as 0504's guard on door_check is.
do $$
declare
  q text;
  ln record;
  plan text := '';
begin
  insert into auth.users (email) select 'rm.guard' || g || '@example.org' from generate_series(1, 3000) g;
  analyze auth.users;
  select (regexp_match(prosrc, '(select 1 from address_allowances w join auth\.users .*?)\) then'))[1] into q from pg_proc where proname = 'remove_address_allowance' and pronamespace = 'public'::regnamespace;
  perform pg_temp.expect(q is not null, 'the guard did not find the read of auth.users in remove_address_allowance');
  set local enable_seqscan = off;
  set local plan_cache_mode = force_generic_plan;
  execute 'prepare rm_guard(bigint) as ' || replace(q, 'remove_address_allowance.allowance', '$1');
  for ln in execute 'explain execute rm_guard(1)' loop plan := plan || E'\n' || ln."QUERY PLAN"; end loop;
  deallocate rm_guard;
  perform pg_temp.expect(plan !~ 'Seq Scan on users' and plan ~ 'Index Cond: \(email = ', 'the removal reads every login: ' || plan);
end $$;
