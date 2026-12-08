-- Applications, and opening an account from one (supabase/migrations/0484_applications.sql; docs/plans/2026-12-05-fighter-application-plan.md, Task 5 and the amendment of 2026-12-08;
-- design docs/plans/2026-12-05-fighter-application-design.md, sections 2 to 2.2 and 5).
--  1. A saved application opens the account with its character, class, pronouns and bio, debuted now, and is marked opened.
--  2. A second save for the same address (any case, any padding) replaces the first.
--  3. An expired application opens the account and makes nothing; save_application sweeps every expired row on its way in.
--  4. A taken name opens the account, makes no character and leaves the row for my_application(); dismiss_application() deletes it.
--  5. An address with an account already open drops the row and makes nothing.
--  6. name_open is false for a look-alike of an existing name and true for a name only an application holds.
--  7. anon and authenticated cannot read the table or call the service functions; my_application() is the caller's own row alone.
--  8. The theme: fan-site opens into account_preferences; none leaves the default; an existing account's row is never touched.
--  9. register_attempt counts a submission by its two keys, refuses the 11th for one IP key and the 4th for one address key in an hour, records nothing on a refusal, and prunes rows past an hour; no API role reaches it.
-- The setting rows below are this file's own.

insert into settings (key, value) values
  ('profileFields', '[{"key": "bio", "label": "Bio", "max": 500, "modelReads": true}]'),
  ('applicationLifetime', '{"unit": "day", "count": 7}'),
  ('registrationMode', '"open"')
on conflict (key) do update set value = excluded.value;

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlerrm; end $$;
create function pg_temp.login(email text) returns uuid language plpgsql as $$
declare made uuid := gen_random_uuid();
begin insert into auth.users (id, email) values (made, email); return made; end $$;
-- Save an application as the Edge Function does: the service role, one payload.
create function pg_temp.apply(payload jsonb) returns void language plpgsql as $$
begin perform tests.become_service(); perform save_application(payload); perform tests.unbecome(); end $$;

select tests.unbecome();

-- ---- 1, 2 and 8. A saved application opens the account with its character; a second save replaces the first ----
do $$
declare
  u uuid := pg_temp.login('app-new@test.invalid');
  c characters%rowtype;
  got jsonb;
begin
  perform pg_temp.apply('{"address": "  App-New@Test.Invalid ", "name": "First Try", "class": "alpha", "fields": {"bio": "Old."}}');
  perform pg_temp.apply('{"address": "app-new@test.invalid", "name": "App Fighter", "class": "alpha", "pronouns": {"subject": "xe", "object": "xem", "determiner": "xyr", "possessive": "xyrs", "reflexive": "xemself", "plural": false}, "fields": {"bio": "Raised by wolves."}, "theme": "fan-site"}');
  if (select count(*) from applications where address like 'app-new@%') is distinct from 1 then raise exception 'a second save did not replace the first'; end if;
  if (select address from applications where address like 'app-new@%') is distinct from 'app-new@test.invalid' then raise exception 'the address is not lowercased and trimmed'; end if;
  if (select status from applications where address like 'app-new@%') is distinct from 'received' then raise exception 'a saved application is not received'; end if;
  if (select expires_at from applications where address like 'app-new@%') not between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour' then raise exception 'the expiry is not applicationLifetime from now'; end if;

  perform tests.become(u);
  got := open_account(null);
  perform tests.unbecome();
  if (got ->> 'opened')::boolean is not true then raise exception 'the account was not opened: %', got; end if;
  select * into c from characters where owner = u;
  if c.id is null or c.name is distinct from 'App Fighter' then raise exception 'the application made no character, or the wrong one: %', c.name; end if;
  if c.debuted_at is null or c.debuted_at > now() then raise exception 'the character did not debut now'; end if;
  if (select class_key from class_history where character = c.id) is distinct from 'alpha' then raise exception 'the character has the wrong class'; end if;
  if (select pronouns ->> 'subject' from character_profiles where character = c.id) is distinct from 'xe' then raise exception 'the pronouns were not kept'; end if;
  perform tests.become(u);
  if (select f.value from character_profile_fields f where f."character" = c.id and f.field = 'bio') is distinct from 'Raised by wolves.' then raise exception 'the bio was not kept'; end if;
  perform tests.unbecome();
  if (select status from applications where address = 'app-new@test.invalid') is distinct from 'opened' then raise exception 'the row is not marked opened'; end if;
  -- 8. The theme went into the new account's preferences.
  if (select theme from account_preferences where account = u) is distinct from 'fan-site' then raise exception 'the theme did not open into preferences: %', (select theme from account_preferences where account = u); end if;
end $$;

-- ---- 8. No theme leaves the default; an account already open keeps its theme ----
do $$
declare
  plain uuid := pg_temp.login('app-plain@test.invalid');
  old uuid := tests.account('app-old');
begin
  perform pg_temp.apply('{"address": "app-plain@test.invalid", "name": "Plain Fighter", "class": "alpha"}');
  perform tests.become(plain); perform open_account(null); perform tests.unbecome();
  if not exists (select 1 from characters where owner = plain and name = 'Plain Fighter') then raise exception 'no character from an application with no bio, pronouns or theme'; end if;
  if exists (select 1 from account_preferences where account = plain and theme is distinct from 'default') then raise exception 'no theme should leave the default'; end if;

  -- 5 and 8. An address with an account open: the row is dropped, nothing is made, the account's own theme stands.
  perform tests.become(old); perform set_preferences(theme => 'dark-theme'); perform tests.unbecome();
  perform pg_temp.apply('{"address": "app-old@test.invalid", "name": "Old Hand", "class": "alpha", "theme": "fan-site"}');
  if not exists (select 1 from applications where address = 'app-old@test.invalid') then raise exception 'the row was not written for an address with an account'; end if;
  perform tests.become(old);
  if (open_account(null) ->> 'opened')::boolean is not false then raise exception 'an open account was opened again'; end if;
  perform tests.unbecome();
  if exists (select 1 from applications where address = 'app-old@test.invalid') then raise exception 'the row stayed after the account was found open'; end if;
  if exists (select 1 from characters where name = 'Old Hand') then raise exception 'a character was made for an account already open'; end if;
  if (select theme from account_preferences where account = old) is distinct from 'dark-theme' then raise exception 'an existing account''s theme was touched'; end if;
end $$;

-- ---- 3. An expired application opens the account and makes nothing; a save sweeps every expired row ----
do $$
declare
  u uuid := pg_temp.login('app-late@test.invalid');
begin
  perform pg_temp.apply('{"address": "app-late@test.invalid", "name": "Too Late", "class": "alpha", "theme": "fan-site"}');
  update applications set expires_at = now() - interval '1 minute' where address = 'app-late@test.invalid';
  perform tests.become(u);
  if (open_account(null) ->> 'opened')::boolean is not true then raise exception 'an expired application stopped the account opening'; end if;
  if my_application() is not null then raise exception 'my_application() shows an expired row'; end if;
  perform tests.unbecome();
  if exists (select 1 from characters where owner = u) then raise exception 'an expired application made a character'; end if;
  if exists (select 1 from account_preferences where account = u and theme = 'fan-site') then raise exception 'an expired application set a theme'; end if;
  -- The sweep: another address's save deletes every expired row.
  perform pg_temp.apply('{"address": "app-sweeper@test.invalid", "name": "Sweeper", "class": "alpha"}');
  if exists (select 1 from applications where address = 'app-late@test.invalid') then raise exception 'save_application left an expired row'; end if;
end $$;

-- ---- 4. A taken name opens the account, makes nothing and leaves the row for my_application() ----
do $$
declare
  holder uuid := tests.account('app-holder');
  u uuid := pg_temp.login('app-taken@test.invalid');
  other uuid := pg_temp.login('app-other@test.invalid');
  got jsonb;
begin
  perform tests.character(holder, 'Taken Name');
  perform pg_temp.apply('{"address": "app-taken@test.invalid", "name": "taken name", "class": "alpha", "pronouns": {"subject": "xe", "object": "xem", "determiner": "xyr", "possessive": "xyrs", "reflexive": "xemself", "plural": false}, "fields": {"bio": "Mine."}, "theme": "fan-site"}');
  perform tests.become(u);
  if (open_account(null) ->> 'opened')::boolean is not true then raise exception 'a taken name stopped the account opening'; end if;
  if exists (select 1 from characters where owner = u) then raise exception 'a character was made under a taken name'; end if;
  got := my_application();
  if got ->> 'name' is distinct from 'taken name' or got ->> 'class' is distinct from 'alpha' or got #>> '{pronouns,subject}' is distinct from 'xe' or got #>> '{fields,bio}' is distinct from 'Mine.' then
    raise exception 'my_application() does not hold the application: %', got;
  end if;
  if got ? 'address' or got ? 'theme' or got ? 'invite' then raise exception 'my_application() shows more than name, class, pronouns and fields: %', got; end if;
  perform tests.unbecome();
  if (select theme from account_preferences where account = u) is distinct from 'fan-site' then raise exception 'a taken name lost the theme'; end if;
  if (select status from applications where address = 'app-taken@test.invalid') is distinct from 'received' then raise exception 'the row was not left received'; end if;
  -- 7. Another player sees nothing of it.
  perform tests.become(other); perform open_account(null);
  if my_application() is not null then raise exception 'a player read another address''s application'; end if;
  perform tests.unbecome();
  -- New character has made the character: dismiss deletes the row.
  perform tests.become(u); perform dismiss_application(); perform tests.unbecome();
  if exists (select 1 from applications where address = 'app-taken@test.invalid') then raise exception 'dismiss_application left the row'; end if;
end $$;

-- ---- 6. name_open: a look-alike of an existing name is not open; a name only an application holds is ----
do $$
declare
  holder uuid := tests.account('app-nameholder');
begin
  perform tests.character(holder, 'Looks Alike');
  perform pg_temp.apply('{"address": "app-held@test.invalid", "name": "Only Applied", "class": "alpha"}');
  perform tests.become_service();
  if name_open('Looks Alike') then raise exception 'an existing name is open'; end if;
  if name_open('  looks alike ') then raise exception 'the same name in another case is open'; end if;
  if name_open('L00ks A1ike') then raise exception 'a look-alike of an existing name is open'; end if;
  if not name_open('Only Applied') then raise exception 'a name only an application holds is not open'; end if;
  if not name_open('Entirely Fresh') then raise exception 'a free name is not open'; end if;
  perform tests.unbecome();
end $$;

-- ---- 7. No API role reads the table or calls the service functions ----
do $$
declare
  u uuid := pg_temp.login('app-deny@test.invalid');
begin
  perform tests.become_anon();
  if pg_temp.refusal('select * from applications') is null then raise exception 'a visitor read applications'; end if;
  if pg_temp.refusal($q$select save_application('{"address": "a@b.c", "name": "X", "class": "alpha"}')$q$) is null then raise exception 'a visitor saved an application'; end if;
  if pg_temp.refusal('select name_open(''X'')') is null then raise exception 'a visitor called name_open'; end if;
  perform tests.become(u);
  if pg_temp.refusal('select * from applications') is null then raise exception 'a player read applications'; end if;
  if pg_temp.refusal('insert into applications (address, expires_at) values (''x@y.z'', now())') is null then raise exception 'a player wrote applications'; end if;
  if pg_temp.refusal($q$select save_application('{"address": "a@b.c", "name": "X", "class": "alpha"}')$q$) is null then raise exception 'a player saved an application'; end if;
  if pg_temp.refusal('select name_open(''X'')') is null then raise exception 'a player called name_open'; end if;
  perform tests.become_service();
  if pg_temp.refusal('select * from applications') is null then raise exception 'the service role read applications directly'; end if;
  perform tests.unbecome();
end $$;

-- ---- The swallow branch: a field over its limit opens the account, makes no character and no pack, and leaves the row received ----
do $$
declare
  u uuid := pg_temp.login('app-long@test.invalid');
begin
  perform pg_temp.apply(jsonb_build_object('address', 'app-long@test.invalid', 'name', 'Too Wordy', 'class', 'alpha', 'fields', jsonb_build_object('bio', repeat('x', 501))));
  perform tests.become(u);
  if (open_account(null) ->> 'opened')::boolean is not true then raise exception 'an over-long field stopped the account opening'; end if;
  perform tests.unbecome();
  if exists (select 1 from characters where owner = u or name = 'Too Wordy') then raise exception 'a character survived a refused field'; end if;
  if exists (select 1 from packs where account = u) then raise exception 'a pack survived a refused field'; end if;
  if (select status from applications where address = 'app-long@test.invalid') is distinct from 'received' then raise exception 'the row was not left received'; end if;
end $$;

-- ---- The application's invite and conduct version come ahead of the code argument ----
insert into settings (key, value) values ('registrationMode', '"invite"'), ('conductVersion', '1') on conflict (key) do update set value = excluded.value;
do $$
declare
  ann uuid := tests.account('app-inviter');
  c1 text; c2 text; c3 text; c4 text; c5 text;
  u4 uuid := pg_temp.login('app-inv4@test.invalid');
  u5 uuid := pg_temp.login('app-inv5@test.invalid');
  u1 uuid := pg_temp.login('app-inv1@test.invalid');
  u2 uuid := pg_temp.login('app-inv2@test.invalid');
  u3 uuid := pg_temp.login('app-inv3@test.invalid');
  why text;
begin
  update settings set value = '8' where key = 'invitesPerPlayer';
  perform tests.become(ann);
  c1 := create_invite() ->> 'code'; c2 := create_invite() ->> 'code'; c3 := create_invite() ->> 'code'; c4 := create_invite() ->> 'code'; c5 := create_invite() ->> 'code';
  perform tests.unbecome();
  -- The invite is held as its hash, never as written.
  perform pg_temp.apply(jsonb_build_object('address', 'app-inv1@test.invalid', 'name', 'Invited One', 'class', 'alpha', 'invite', c1, 'conduct', 1));
  if (select invite_hash from applications where address = 'app-inv1@test.invalid') is distinct from invite_hash(c1) then raise exception 'the invite is not held as its hash'; end if;
  perform tests.become(u1);
  if (open_account(null) ->> 'opened')::boolean is not true then raise exception 'the application''s invite did not open the account with a null code'; end if;
  perform tests.unbecome();
  if (select used_by from invites where code_hash = invite_hash(c1)) is distinct from u1 then raise exception 'the application''s invite was not spent'; end if;
  if not exists (select 1 from conduct_acceptances where account = u1 and version = 1) then raise exception 'the application''s conduct version was not recorded'; end if;
  if not exists (select 1 from characters where owner = u1 and name = 'Invited One') then raise exception 'no character from the invited application'; end if;
  -- A spent code in the argument does not matter: the application's invite is the one.
  perform pg_temp.apply(jsonb_build_object('address', 'app-inv2@test.invalid', 'name', 'Invited Two', 'class', 'alpha', 'invite', c2));
  perform tests.become(u2);
  if (open_account(c1) ->> 'opened')::boolean is not true then raise exception 'a spent code in the argument stopped the application''s invite'; end if;
  perform tests.unbecome();
  if (select used_by from invites where code_hash = invite_hash(c2)) is distinct from u2 then raise exception 'the second application''s invite was not spent'; end if;
  -- A bad invite in the application is not a refusal: the argument's invite is checked as today, the account opens with it, and the application's character is made.
  perform pg_temp.apply(jsonb_build_object('address', 'app-inv3@test.invalid', 'name', 'Invited Three', 'class', 'alpha', 'invite', 'not-a-real-code'));
  perform tests.become(u3);
  why := pg_temp.refusal(format('select open_account(%L)', c3));
  perform tests.unbecome();
  if why is not null then raise exception 'a bad application invite refused a good argument: %', why; end if;
  if (select used_by from invites where code_hash = invite_hash(c3)) is distinct from u3 then raise exception 'the good argument''s invite was not spent'; end if;
  if not exists (select 1 from characters where owner = u3 and name = 'Invited Three') then raise exception 'the application''s character was not made'; end if;
  -- The row's invite was spent before the code was used: a fresh invite typed on Open account opens the account, and is the one spent.
  perform pg_temp.apply(jsonb_build_object('address', 'app-inv4@test.invalid', 'name', 'Invited Four', 'class', 'alpha', 'invite', c4));
  update invites set used_by = ann, used_at = now() where code_hash = invite_hash(c4);
  perform tests.become(u4);
  why := pg_temp.refusal(format('select open_account(%L)', c5));
  perform tests.unbecome();
  if why is not null then raise exception 'a spent application invite refused a fresh one: %', why; end if;
  if (select used_by from invites where code_hash = invite_hash(c5)) is distinct from u4 then raise exception 'the fresh invite was not spent'; end if;
  if not exists (select 1 from characters where owner = u4 and name = 'Invited Four') then raise exception 'no character after the fresh invite'; end if;
  perform pg_temp.apply(jsonb_build_object('address', 'app-inv5@test.invalid', 'name', 'Invited Five', 'class', 'alpha', 'invite', 'also-dead'));
  -- Neither opens anything: refused as today, nothing left behind.
  perform tests.become(u5);
  why := pg_temp.refusal('select open_account(''nope'')');
  perform tests.unbecome();
  if why is distinct from 'that invite opens nothing' then raise exception 'two dead invites did not refuse: %', why; end if;
end $$;

-- ---- 9. The rate limits: 10 an hour for one IP key, 3 an hour for one address key, pruned past an hour, service only ----
do $$
declare
  ok boolean;
  why text;
begin
  perform tests.become_service();
  for i in 1..3 loop
    if not register_attempt('ip:a', 'addr:a') then raise exception 'submission % for one address was refused', i; end if;
  end loop;
  if register_attempt('ip:a', 'addr:a') then raise exception 'the fourth submission for one address in an hour was not refused'; end if;
  perform tests.unbecome();
  if (select count(*) from register_attempts) is distinct from 6 then raise exception 'a refused submission was recorded'; end if;
  perform tests.become_service();
  -- The IP key's own limit: seven more under other addresses reach ten, the eleventh is refused.
  for i in 1..7 loop
    if not register_attempt('ip:a', 'addr:other' || i) then raise exception 'submission % for one IP was refused early', i + 3; end if;
  end loop;
  if register_attempt('ip:a', 'addr:fresh') then raise exception 'the eleventh submission for one IP in an hour was not refused'; end if;
  if not register_attempt('ip:b', 'addr:fresh') then raise exception 'another IP and address was refused'; end if;
  -- Rows older than an hour are pruned and stop counting.
  perform tests.unbecome();
  update register_attempts set at = now() - interval '61 minutes' where true;
  perform tests.become_service();
  if not register_attempt('ip:a', 'addr:a') then raise exception 'an hour-old attempt still counted'; end if;
  why := pg_temp.refusal($q$select register_attempt('', 'x')$q$);
  perform tests.unbecome();
  if (select count(*) from register_attempts) is distinct from 2 then raise exception 'rows past an hour were not pruned'; end if;
  -- With no IP key only the address is counted: the address limit holds and no row has a null key.
  perform tests.become_service();
  for i in 1..3 loop
    if not register_attempt(null, 'addr:noip') then raise exception 'a submission with no IP was refused early'; end if;
  end loop;
  if register_attempt(null, 'addr:noip') then raise exception 'the address limit did not hold with no IP'; end if;
  perform tests.unbecome();
  if exists (select 1 from register_attempts where key is null) then raise exception 'a null key was recorded'; end if;
  if why is null then raise exception 'an empty key was counted'; end if;
  -- No API role reads the table or calls the function.
  if has_table_privilege('anon', 'register_attempts', 'select,insert,update,delete') or has_table_privilege('authenticated', 'register_attempts', 'select,insert,update,delete') or has_table_privilege('service_role', 'register_attempts', 'select,insert,update,delete') then raise exception 'an API role reaches register_attempts'; end if;
  if has_function_privilege('anon', 'register_attempt(text, text, integer, integer)', 'execute') or has_function_privilege('authenticated', 'register_attempt(text, text, integer, integer)', 'execute') or not has_function_privilege('service_role', 'register_attempt(text, text, integer, integer)', 'execute') then raise exception 'register_attempt is not the service role''s alone'; end if;
end $$;
