-- Acceptance for Task 3 of docs/plans/2026-12-30-short-application-plan.md, cases 10 to 16: an application waits by address and the first
-- sign-in opens the account with its character. Logins are rows of auth.users; "opens" is open_account as that login; my_application is
-- called with the caller's claims set and the role left alone, since nothing grants it yet.

create function pg_temp.she() returns jsonb language sql as $$
  select '{"subject": "she", "object": "her", "determiner": "her", "possessive": "hers", "reflexive": "herself", "plural": false}'::jsonb
$$;

create function pg_temp.login(email text) returns uuid language plpgsql as $$
declare made uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values (made, email);
  return made;
end $$;

-- An application, saved as the account function saves it.
create function pg_temp.apply(address text, name text, class text default 'beta', invite text default null, conduct integer default 1) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform save_application(jsonb_build_object('address', address, 'name', name, 'class', class, 'pronouns', pg_temp.she(), 'invite', invite, 'conduct', conduct));
  perform tests.unbecome();
end $$;

-- What open_account answered, or {"refused": words}.
create function pg_temp.opens(login uuid, code text default null) returns jsonb language plpgsql as $$
declare answered jsonb;
begin
  perform tests.become(login);
  answered := open_account(code);
  perform tests.unbecome();
  return answered;
exception when others then
  return jsonb_build_object('refused', sqlerrm);
end $$;

create function pg_temp.mine(login uuid) returns jsonb language plpgsql as $$
declare answered jsonb;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', login, 'role', 'authenticated')::text, true);
  answered := my_application();
  perform set_config('request.jwt.claims', '', true);
  return answered;
end $$;

-- An account's characters, each as name, class and pronouns.
create function pg_temp.made(of_account uuid) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'class', h.class_key, 'pronouns', p.pronouns) order by c.name), '[]'::jsonb)
  from characters c join class_history h on h.character = c.id join character_profiles p on p.character = c.id
  where c.owner = of_account
$$;

create function pg_temp.one(name text, class text default 'beta') returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('name', name, 'class', class, 'pronouns', pg_temp.she()))
$$;

create function pg_temp.waiting(for_address text) returns integer language sql as $$
  select count(*)::integer from applications where address = for_address
$$;

create function pg_temp.open_to(name text) returns boolean language plpgsql as $$
declare answered boolean;
begin
  perform tests.become_service();
  answered := name_open(name);
  perform tests.unbecome();
  return answered;
end $$;

insert into pack_kinds (key, pulls, leaves, contents) values ('ap-starter', null, '{}', array['sweetie', 'splat']);
insert into settings (key, value) values ('startingPack', '"ap-starter"') on conflict (key) do update set value = excluded.value;
update settings set value = '"open"' where key = 'registrationMode';

-- 10. It opens with the character.
do $$
declare
  one uuid := pg_temp.login('ap-ten@test.invalid');
  old uuid := pg_temp.login('ap-ten-old@test.invalid');
  answered jsonb;
begin
  perform pg_temp.apply(E'  AP-Ten@Test.Invalid\t ', 'Ap Ten');
  if pg_temp.waiting('ap-ten@test.invalid') is distinct from 1 then raise exception '10: the address is kept lowercase and trimmed'; end if;
  answered := pg_temp.opens(one);
  if (answered ->> 'opened')::boolean is not true then raise exception '10: the login did not open: %', answered; end if;
  if pg_temp.made(one) is distinct from pg_temp.one('Ap Ten') then raise exception '10: the character made: %', pg_temp.made(one); end if;
  if not exists (select 1 from conduct_acceptances where account = one and version = 1) then raise exception '10: the current conduct version is accepted'; end if;
  if (select count(*) from packs where account = one and source = 'welcome') is distinct from 1 then raise exception '10: the account has its welcome pack'; end if;
  if pg_temp.waiting('ap-ten@test.invalid') is distinct from 0 then raise exception '10: the row is left'; end if;
  -- A version that is not the current one is not recorded, and the character is made all the same.
  perform pg_temp.apply('ap-ten-old@test.invalid', 'Ap Ten Old', 'alpha', null, 7);
  answered := pg_temp.opens(old);
  if pg_temp.made(old) is distinct from pg_temp.one('Ap Ten Old', 'alpha') then raise exception '10: the character made: % %', answered, pg_temp.made(old); end if;
  if exists (select 1 from conduct_acceptances where account = old) then raise exception '10: a version that is not current was accepted'; end if;
end $$;

-- 11. The latest wins.
do $$
declare
  one uuid := pg_temp.login('ap-eleven@test.invalid');
begin
  perform pg_temp.apply('ap-eleven@test.invalid', 'Ap First', 'alpha');
  perform pg_temp.apply('Ap-Eleven@test.invalid', 'Ap Second', 'beta');
  if pg_temp.waiting('ap-eleven@test.invalid') is distinct from 1 then raise exception '11: one row for an address'; end if;
  perform pg_temp.opens(one);
  if pg_temp.made(one) is distinct from pg_temp.one('Ap Second') then raise exception '11: the character made: %', pg_temp.made(one); end if;
end $$;

-- 12. A taken name.
do $$
declare
  one uuid := pg_temp.login('ap-twelve@test.invalid');
  holder uuid := tests.account('ap-holder');
  answered jsonb;
  wanted jsonb := jsonb_build_object('name', 'Ap Twelve', 'class', 'beta', 'pronouns', pg_temp.she());
begin
  perform pg_temp.apply('ap-twelve@test.invalid', 'Ap Twelve');
  if pg_temp.open_to('Ap Twelve') is not true then raise exception '12: name_open is over characters alone, never a waiting application'; end if;
  perform tests.character(holder, 'Ap Twelve');
  if pg_temp.open_to('Ap Twelve') is not false or pg_temp.open_to('AP TWELVE') is not false then raise exception '12: a character''s name is not open'; end if;
  answered := pg_temp.opens(one);
  if (answered ->> 'opened')::boolean is not true then raise exception '12: the account did not open: %', answered; end if;
  if pg_temp.made(one) is distinct from '[]'::jsonb then raise exception '12: a character was made: %', pg_temp.made(one); end if;
  if pg_temp.mine(one) is distinct from wanted then raise exception '12: my_application: %', pg_temp.mine(one); end if;
  if pg_temp.mine(holder) is not null then raise exception '12: another player read it: %', pg_temp.mine(holder); end if;
  perform tests.become(one);
  perform create_character('Ap Other', 'alpha', pg_temp.she());
  perform tests.unbecome();
  if pg_temp.made(one) is distinct from pg_temp.one('Ap Other', 'alpha') then raise exception '12: New character made %', pg_temp.made(one); end if;
  if pg_temp.mine(one) is not null then raise exception '12: the row is still read once a character is made: %', pg_temp.mine(one); end if;
end $$;

-- 13. Lapsed.
do $$
declare
  late uuid := pg_temp.login('ap-late@test.invalid');
  marked uuid := pg_temp.login('ap-marked@test.invalid');
  answered jsonb;
begin
  perform pg_temp.apply('ap-late@test.invalid', 'Ap Late');
  perform pg_temp.apply('ap-never@test.invalid', 'Ap Never');
  if not exists (select 1 from applications where address = 'ap-late@test.invalid'
    and expires_at between now() + interval '7 days' - interval '1 minute' and now() + interval '7 days' + interval '1 minute')
    then raise exception '13: an application waits seven days'; end if;
  perform pg_temp.apply('ap-marked@test.invalid', 'Ap Twelve');
  perform pg_temp.opens(marked);
  if pg_temp.mine(marked) is null then raise exception '13: the fixture has no marked row'; end if;
  update applications set expires_at = now() - interval '1 second' where address in ('ap-late@test.invalid', 'ap-never@test.invalid', 'ap-marked@test.invalid');
  if pg_temp.mine(marked) is not null then raise exception '13: a lapsed row is still read'; end if;
  answered := pg_temp.opens(late);
  if (answered ->> 'opened')::boolean is not true then raise exception '13: the account did not open: %', answered; end if;
  if pg_temp.made(late) is distinct from '[]'::jsonb then raise exception '13: a lapsed application made %', pg_temp.made(late); end if;
  if pg_temp.mine(late) is not null then raise exception '13: my_application of a lapsed row: %', pg_temp.mine(late); end if;
  perform pg_temp.apply('ap-next@test.invalid', 'Ap Next');
  if pg_temp.waiting('ap-late@test.invalid') + pg_temp.waiting('ap-never@test.invalid') + pg_temp.waiting('ap-marked@test.invalid') is distinct from 0
    then raise exception '13: the next save left a lapsed row'; end if;
  if pg_temp.waiting('ap-next@test.invalid') is distinct from 1 then raise exception '13: the next save wrote nothing'; end if;
end $$;

-- 14. A stranger's form.
do $$
declare
  owned uuid := tests.account('ap-owned');
  marked uuid := pg_temp.login('ap-held@test.invalid');
  before jsonb;
  held jsonb;
  answered jsonb;
begin
  perform pg_temp.apply('ap-owned@test.invalid', 'Ap Stranger');
  if pg_temp.mine(owned) is not null then raise exception '14: the player reads a stranger''s form: %', pg_temp.mine(owned); end if;
  answered := pg_temp.opens(owned);
  if (answered ->> 'opened')::boolean is not false then raise exception '14: opened: %', answered; end if;
  if pg_temp.made(owned) is distinct from '[]'::jsonb then raise exception '14: a stranger''s form made %', pg_temp.made(owned); end if;
  if pg_temp.waiting('ap-owned@test.invalid') is distinct from 0 then raise exception '14: the stranger''s row is left'; end if;
  if pg_temp.mine(owned) is not null then raise exception '14: the player reads a stranger''s form after opening: %', pg_temp.mine(owned); end if;
  -- An account that holds a marked row keeps it as it was.
  perform pg_temp.apply('ap-held@test.invalid', 'Ap Twelve');
  perform pg_temp.opens(marked);
  held := pg_temp.mine(marked);
  select to_jsonb(a) into before from applications a where a.account = marked;
  if before is null then raise exception '14: the fixture has no marked row'; end if;
  perform pg_temp.apply('ap-held@test.invalid', 'Ap Intruder', 'alpha');
  if (select jsonb_agg(to_jsonb(a)) from applications a where a.address = 'ap-held@test.invalid') is distinct from jsonb_build_array(before)
    then raise exception '14: a stranger''s form changed a marked row'; end if;
  answered := pg_temp.opens(marked);
  if (answered ->> 'opened')::boolean is not false then raise exception '14: opened again: %', answered; end if;
  if pg_temp.mine(marked) is distinct from held or pg_temp.made(marked) is distinct from '[]'::jsonb then raise exception '14: the marked row changed on opening: %', pg_temp.mine(marked); end if;
end $$;

-- 15. Invites.
update settings set value = '"invite"' where key = 'registrationMode';
do $$
declare
  inviter uuid := tests.account('ap-inviter');
  first uuid := pg_temp.login('ap-inv-a@test.invalid');
  second uuid := pg_temp.login('ap-inv-b@test.invalid');
  third uuid := pg_temp.login('ap-inv-c@test.invalid');
  answered jsonb;
begin
  insert into invites (code_hash, inviter) select invite_hash(c), inviter from unnest(array['ap-code-a', 'ap-code-spare', 'ap-code-fresh']) c;
  perform pg_temp.apply('ap-inv-a@test.invalid', 'Ap Invited', 'beta', 'ap-code-a');
  if (select invite_hash from applications where address = 'ap-inv-a@test.invalid') is distinct from invite_hash('ap-code-a') then raise exception '15: the invite is kept hashed'; end if;
  if exists (select 1 from applications a where to_jsonb(a)::text like '%ap-code-a%') then raise exception '15: an invite is kept as written'; end if;
  answered := pg_temp.opens(first, 'ap-code-spare');
  if (answered ->> 'opened')::boolean is not true then raise exception '15: the application''s invite did not open: %', answered; end if;
  if (select used_by from invites where code_hash = invite_hash('ap-code-a')) is distinct from first then raise exception '15: the application''s invite is spent'; end if;
  if (select used_by from invites where code_hash = invite_hash('ap-code-spare')) is not null then raise exception '15: the application''s invite is tried first'; end if;
  if pg_temp.made(first) is distinct from pg_temp.one('Ap Invited') then raise exception '15: the character made: %', pg_temp.made(first); end if;
  -- The application's invite was spent meanwhile: a fresh code opens it, and the character is still made.
  perform pg_temp.apply('ap-inv-b@test.invalid', 'Ap Fresh', 'beta', 'ap-code-a');
  answered := pg_temp.opens(second, 'ap-code-fresh');
  if (answered ->> 'opened')::boolean is not true then raise exception '15: a fresh code did not open: %', answered; end if;
  if (select used_by from invites where code_hash = invite_hash('ap-code-fresh')) is distinct from second then raise exception '15: the fresh code is spent'; end if;
  if pg_temp.made(second) is distinct from pg_temp.one('Ap Fresh') then raise exception '15: the character made: %', pg_temp.made(second); end if;
  -- Neither opens.
  perform pg_temp.apply('ap-inv-c@test.invalid', 'Ap Neither', 'beta', 'ap-code-a');
  foreach answered in array array[pg_temp.opens(third), pg_temp.opens(third, 'ap-code-fresh')] loop
    if answered ->> 'refused' is distinct from 'that invite opens nothing' then raise exception '15: with no invite that opens: %', answered; end if;
  end loop;
  if exists (select 1 from accounts where id = third) then raise exception '15: an account exists'; end if;
  if not exists (select 1 from applications where address = 'ap-inv-c@test.invalid' and account is null) then raise exception '15: the row no longer waits'; end if;
end $$;

-- 16. Closed to everyone.
do $$
declare
  player uuid := tests.account('ap-prying');
  stmt text;
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    foreach stmt in array array['select address from applications', $q$select save_application('{}'::jsonb)$q$, $q$select name_open('Anyone')$q$] loop
      if role_name = 'anon' then perform tests.become_anon(); else perform tests.become(player); end if;
      begin
        execute stmt;
        raise exception '16: % ran: %', role_name, stmt;
      exception when insufficient_privilege then null;
      end;
      perform tests.unbecome();
    end loop;
  end loop;
end $$;
