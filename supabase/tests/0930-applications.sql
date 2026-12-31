-- The builder's own cases for migration 0930 (the acceptance file, 0930-applications.acceptance.sql, holds the plan's): a refused opening leaves no account
-- (#1503), who may reach what, an error that is not a refusal, the refusals that are not a taken name, a save over a lapsed or another's row, names a retired
-- character holds, and the two functions with no application.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create function pg_temp.words(subject text default 'they') returns jsonb language sql as $$
  select jsonb_build_object('subject', subject, 'object', 'them', 'determiner', 'their', 'possessive', 'theirs', 'reflexive', 'themself', 'plural', true)
$$;

create function pg_temp.login(email text) returns uuid language plpgsql as $$
declare made uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values (made, email);
  return made;
end $$;

create function pg_temp.apply(address text, name text, class text default 'beta', invite text default null, conduct integer default 1, pronouns jsonb default null) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform save_application(jsonb_build_object('address', address, 'name', name, 'class', class, 'pronouns', coalesce(pronouns, pg_temp.words()), 'invite', invite, 'conduct', conduct));
  perform tests.unbecome();
end $$;

-- What open_account answered, or {"refused": words}.
create function pg_temp.opens(login uuid, code text default null, conduct integer default null) returns jsonb language plpgsql as $$
declare answered jsonb;
begin
  perform tests.become(login);
  answered := open_account(code, conduct);
  perform tests.unbecome();
  return answered;
exception when others then
  return jsonb_build_object('refused', sqlerrm);
end $$;

create function pg_temp.row_of(for_address text) returns applications language sql as $$ select a from applications a where a.address = for_address $$;

update settings set value = '"invite"' where key = 'registrationMode';

-- #1503: a refused opening leaves no account and the application waiting, in invite mode with no code that opens and in closed mode.
do $$
declare
  one uuid := pg_temp.login('apo-refused@test.invalid');
begin
  perform pg_temp.apply('apo-refused@test.invalid', 'Apo Refused', 'beta', 'apo-no-such-code');
  perform pg_temp.expect(pg_temp.opens(one, 'apo-nor-this') ->> 'refused' = 'that invite opens nothing', '#1503: invite mode refuses');
  perform pg_temp.expect(not exists (select 1 from accounts where id = one), '#1503: an accounts row is left after a refused invite');
  perform pg_temp.expect((select count(*) from applications where address = 'apo-refused@test.invalid' and account is null) = 1, '#1503: the application no longer waits');
  update settings set value = '"closed"' where key = 'registrationMode';
  perform pg_temp.expect(pg_temp.opens(one) ->> 'refused' = 'registration is closed', '#1503: closed mode refuses');
  perform pg_temp.expect(not exists (select 1 from accounts where id = one), '#1503: an accounts row is left after a closed refusal');
  perform pg_temp.expect((select count(*) from applications where address = 'apo-refused@test.invalid' and account is null) = 1, '#1503: the application no longer waits when closed');
  update settings set value = '"invite"' where key = 'registrationMode';
end $$;

-- Who may reach what: my_application is nobody's until the lift, the two server functions are the service role's alone, and no API role touches the table.
do $$
declare role_name text;
begin
  foreach role_name in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.expect(not has_function_privilege(role_name, 'my_application()', 'execute'), 'my_application is granted to ' || role_name);
    perform pg_temp.expect(not has_table_privilege(role_name, 'applications', 'select, insert, update, delete, truncate, references, trigger'), 'the table is granted to ' || role_name);
    perform pg_temp.expect(has_function_privilege(role_name, 'save_application(jsonb)', 'execute') = (role_name = 'service_role'), 'save_application and ' || role_name);
    perform pg_temp.expect(has_function_privilege(role_name, 'name_open(text)', 'execute') = (role_name = 'service_role'), 'name_open and ' || role_name);
  end loop;
  perform tests.become_service();
  begin
    perform 1 from applications;
    raise exception 'the service role read the table';
  exception when insufficient_privilege then null;
  end;
  perform tests.unbecome();
end $$;

-- A save that fails says nothing of what it was given.
do $$
declare
  payload jsonb;
  said text; detail text; context text;
begin
  foreach payload in array array[
    '{"address": "apo-secret@test.invalid", "class": "beta", "conduct": 1}'::jsonb,
    '{"address": "apo-secret@test.invalid", "name": "Apo Secret", "class": "beta", "conduct": "apo-secret"}'::jsonb,
    '{"name": "Apo Secret", "class": "beta", "conduct": 1}'::jsonb] loop
    said := null;
    begin
      perform save_application(payload);
    exception when others then
      get stacked diagnostics said = message_text, detail = pg_exception_detail, context = pg_exception_context;
    end;
    perform pg_temp.expect(said is not null, 'a bad payload saved: ' || payload::text);
    perform pg_temp.expect(concat(said, ' ', detail, ' ', context) !~* 'apo.secret', 'the error carries the row: ' || concat(said, ' ', detail));
  end loop;
end $$;

-- An error of create_character that is not a refusal is raised: no account, the invite unspent, the row waiting.
create function pg_temp.broken() returns trigger language plpgsql as $$
begin
  if new.name = 'Apo Broken' then raise exception 'the database broke'; end if;
  return new;
end $$;
create trigger apo_broken before insert on characters for each row execute function pg_temp.broken();
do $$
declare
  inviter uuid := tests.account('apo-inviter-a');
  one uuid := pg_temp.login('apo-broken@test.invalid');
  answered jsonb;
begin
  insert into invites (code_hash, inviter) values (invite_hash('apo-code-broken'), inviter);
  perform pg_temp.apply('apo-broken@test.invalid', 'Apo Broken', 'beta', 'apo-code-broken');
  answered := pg_temp.opens(one);
  perform pg_temp.expect(answered ->> 'refused' = 'the database broke', 'an error that is no refusal is raised: ' || answered::text);
  perform pg_temp.expect(not exists (select 1 from accounts where id = one), 'an account is left after an error');
  perform pg_temp.expect((select used_by is null from invites where code_hash = invite_hash('apo-code-broken')), 'the invite was spent by an opening that failed');
  perform pg_temp.expect((pg_temp.row_of('apo-broken@test.invalid')).account is null and (pg_temp.row_of('apo-broken@test.invalid')).name = 'Apo Broken', 'the row no longer waits');
end $$;
drop trigger apo_broken on characters;

-- A class the instance no longer has, and pronouns that do not hold: the account, the spent invite and the conduct acceptance stay, and the row is marked.
do $$
declare
  inviter uuid := tests.account('apo-inviter-b');
  gone uuid := pg_temp.login('apo-gone@test.invalid');
  odd uuid := pg_temp.login('apo-odd@test.invalid');
  who uuid; address text; answered jsonb;
begin
  insert into invites (code_hash, inviter) select invite_hash(c), inviter from unnest(array['apo-code-gone', 'apo-code-odd']) c;
  perform pg_temp.apply('apo-gone@test.invalid', 'Apo Gone', 'no-such-class', 'apo-code-gone');
  perform pg_temp.apply('apo-odd@test.invalid', 'Apo Odd', 'beta', 'apo-code-odd', 1, pg_temp.words('1234'));
  foreach who in array array[gone, odd] loop
    address := (select email from auth.users where id = who);
    answered := pg_temp.opens(who);
    perform pg_temp.expect(answered = jsonb_build_object('account', who, 'opened', true), address || ': the answer: ' || answered::text);
    perform pg_temp.expect(exists (select 1 from accounts where id = who), address || ': no account');
    perform pg_temp.expect(exists (select 1 from invites where used_by = who), address || ': the invite is not spent');
    perform pg_temp.expect(exists (select 1 from conduct_acceptances where account = who and version = 1), address || ': the conduct is not accepted');
    perform pg_temp.expect(not exists (select 1 from characters where owner = who), address || ': a character was made');
    perform pg_temp.expect((pg_temp.row_of(address)).account = who, address || ': the row is not marked');
  end loop;
  -- A new save over a lapsed marked row waits again.
  update applications a set expires_at = now() - interval '1 second' where a.address = 'apo-gone@test.invalid';
  perform pg_temp.apply('apo-gone@test.invalid', 'Apo Again');
  perform pg_temp.expect((pg_temp.row_of('apo-gone@test.invalid')).name = 'Apo Again' and (pg_temp.row_of('apo-gone@test.invalid')).account is null
    and (pg_temp.row_of('apo-gone@test.invalid')).expires_at > now(), 'a lapsed marked row is not replaced');
end $$;

-- A live waiting row for one address is untouched by another's save.
do $$
declare before jsonb;
begin
  perform pg_temp.apply('apo-mine@test.invalid', 'Apo Mine');
  select to_jsonb(a) into before from applications a where a.address = 'apo-mine@test.invalid';
  perform pg_temp.apply('apo-theirs@test.invalid', 'Apo Theirs', 'alpha');
  perform pg_temp.expect((select to_jsonb(a) from applications a where a.address = 'apo-mine@test.invalid') = before, 'another''s save changed a waiting row');
end $$;

-- A later form replaces every part of the earlier one, the invite put right among them.
do $$
declare held applications;
begin
  perform pg_temp.apply('apo-later@test.invalid', 'Apo Sooner', 'alpha', 'apo-code-wrong', 1, pg_temp.words('she'));
  perform pg_temp.apply('apo-later@test.invalid', 'Apo Later', 'beta', 'apo-code-right', 2, pg_temp.words('he'));
  held := pg_temp.row_of('apo-later@test.invalid');
  perform pg_temp.expect((held.name, held.class, held.invite_hash, held.conduct, held.pronouns) is not distinct from ('Apo Later', 'beta', invite_hash('apo-code-right'), 2, pg_temp.words('he')),
    'the later form is not the one held: ' || to_jsonb(held)::text);
end $$;

-- A row marked with one account is never another login's application, though its address is now theirs.
do $$
declare
  holder uuid := tests.account('apo-moved');
  inviter uuid := tests.account('apo-inviter-e');
  newcomer uuid := pg_temp.login('apo-reused@test.invalid');
begin
  insert into invites (code_hash, inviter) values (invite_hash('apo-code-reused'), inviter);
  insert into applications (address, name, class, account, expires_at) values ('apo-reused@test.invalid', 'Apo Moved', 'beta', holder, now() + interval '7 days');
  perform pg_temp.expect((pg_temp.opens(newcomer, 'apo-code-reused') ->> 'opened')::boolean, 'the newcomer''s account did not open');
  perform pg_temp.expect(not exists (select 1 from characters where owner = newcomer), 'another account''s marked row made a character');
  perform pg_temp.expect((pg_temp.row_of('apo-reused@test.invalid')).account = holder, 'another account''s marked row was taken');
end $$;

-- A retired character's name is still not open.
do $$
declare mask uuid := tests.character(tests.account('apo-retired'), 'Apo Retired');
begin
  update characters set retired_at = now() where id = mask;
  perform pg_temp.expect(not name_open('apo retired'), 'a retired character''s name is open');
  perform pg_temp.expect(not name_open(' Apo Retired '), 'spaces at a name''s ends make it open');
  perform pg_temp.expect(name_open('Apo Nobody'), 'a name nobody holds is not open');
  -- A name that only looks like one held: create_character would refuse it, so it is not open.
  perform tests.character(tests.account('apo-looks'), 'Apo Ian');
  perform pg_temp.expect(not name_open('Apo lan'), 'a name that looks like a character''s is open');
end $$;

-- With no row, both functions do as before; and a player's New character touches no row that is not marked with their account.
do $$
declare
  inviter uuid := tests.account('apo-inviter-c');
  plain uuid := pg_temp.login('apo-plain@test.invalid');
  answered jsonb;
begin
  insert into invites (code_hash, inviter) values (invite_hash('apo-code-plain'), inviter);
  answered := pg_temp.opens(plain, 'apo-code-plain', 1);
  perform pg_temp.expect(answered = jsonb_build_object('account', plain, 'opened', true), 'no application, the answer: ' || answered::text);
  perform pg_temp.expect(exists (select 1 from conduct_acceptances where account = plain and version = 1), 'no application: the argument''s conduct');
  perform pg_temp.expect(not exists (select 1 from characters where owner = plain), 'no application made a character');
  perform pg_temp.apply('apo-plain-other@test.invalid', 'Apo Waiting');
  perform tests.become(plain);
  perform create_character('Apo Plain', 'alpha', pg_temp.words());
  perform tests.unbecome();
  perform pg_temp.expect((pg_temp.row_of('apo-plain-other@test.invalid')).name = 'Apo Waiting' and (pg_temp.row_of('apo-gone@test.invalid')).name = 'Apo Again', 'New character deleted another''s row');
  perform pg_temp.expect(pg_temp.opens(plain) = jsonb_build_object('account', plain, 'opened', false), 'an open account answers as before');
end $$;

-- The application's conduct version is what counts over the argument's, current or not.
do $$
declare
  inviter uuid := tests.account('apo-inviter-d');
  current_one uuid := pg_temp.login('apo-conduct-a@test.invalid');
  old_one uuid := pg_temp.login('apo-conduct-b@test.invalid');
begin
  insert into invites (code_hash, inviter) select invite_hash(c), inviter from unnest(array['apo-code-ca', 'apo-code-cb']) c;
  perform pg_temp.apply('apo-conduct-a@test.invalid', 'Apo Conduct A', 'beta', 'apo-code-ca', 1);
  perform pg_temp.apply('apo-conduct-b@test.invalid', 'Apo Conduct B', 'beta', 'apo-code-cb', 7);
  perform pg_temp.opens(current_one, null, 7);
  perform pg_temp.opens(old_one, null, 1);
  perform pg_temp.expect(exists (select 1 from conduct_acceptances where account = current_one and version = 1), 'the application''s current version is not accepted');
  perform pg_temp.expect(not exists (select 1 from conduct_acceptances where account = old_one), 'the argument''s version was taken over the application''s');
  perform pg_temp.expect((select count(*) from applications where address like 'apo-conduct-%') = 0, 'the row is left after the character is made');
end $$;
