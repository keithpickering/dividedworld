-- Acceptance for Task 2 of docs/plans/2026-12-30-multiple-pronouns-plan.md: the database holds more than one set of pronouns, through
-- set_profile, create_character, save_application and open_account, each called as a signed-in player or, for save_application, as the
-- account function calls it. The applications part is last.

create function pg_temp.she() returns jsonb language sql as $$
  select '{"subject": "she", "object": "her", "determiner": "her", "possessive": "hers", "reflexive": "herself", "plural": false}'::jsonb
$$;
create function pg_temp.he() returns jsonb language sql as $$
  select '{"subject": "he", "object": "him", "determiner": "his", "possessive": "his", "reflexive": "himself", "plural": false}'::jsonb
$$;
create function pg_temp.they() returns jsonb language sql as $$
  select '{"subject": "they", "object": "them", "determiner": "their", "possessive": "theirs", "reflexive": "themself", "plural": true}'::jsonb
$$;
create function pg_temp.it() returns jsonb language sql as $$
  select '{"subject": "it", "object": "it", "determiner": "its", "possessive": "its", "reflexive": "itself", "plural": false}'::jsonb
$$;
create function pg_temp.xe() returns jsonb language sql as $$
  select '{"subject": "xe", "object": "xem", "determiner": "xyr", "possessive": "xyrs", "reflexive": "xemself", "plural": false}'::jsonb
$$;
create function pg_temp.ze() returns jsonb language sql as $$
  select '{"subject": "ze", "object": "zir", "determiner": "zir", "possessive": "zirs", "reflexive": "zirself", "plural": false}'::jsonb
$$;
-- A first set with the others listed after it.
create function pg_temp.many(first jsonb, variadic others jsonb[]) returns jsonb language sql as $$
  select first || jsonb_build_object('also', to_jsonb(others))
$$;

create function pg_temp.stored(of_character uuid) returns jsonb language sql as $$
  select pronouns from character_profiles where character = of_character
$$;
create function pg_temp.titled(of_character uuid) returns text language sql as $$
  select title from character_profiles where character = of_character
$$;

-- set_profile as the player: what it answered, or {"refused": words, "hint": hint}.
create function pg_temp.edit(player uuid, through uuid, pronouns jsonb, title text default '') returns jsonb language plpgsql as $$
declare answered jsonb; why text;
begin
  perform tests.become(player);
  answered := set_profile(through, title, '', 'default', pronouns);
  perform tests.unbecome();
  return answered;
exception when others then
  get stacked diagnostics why = pg_exception_hint;
  return jsonb_build_object('refused', sqlerrm, 'hint', why);
end $$;

-- create_character as the player, answered the same way.
create function pg_temp.make(player uuid, name text, pronouns jsonb) returns jsonb language plpgsql as $$
declare answered jsonb; why text;
begin
  perform tests.become(player);
  answered := create_character(name, 'alpha', pronouns);
  perform tests.unbecome();
  return answered;
exception when others then
  get stacked diagnostics why = pg_exception_hint;
  return jsonb_build_object('refused', sqlerrm, 'hint', why);
end $$;

do $$
declare
  player uuid := tests.account('mp-player');
  one uuid := tests.character(player, 'Mp One');
  two uuid := tests.character(player, 'Mp Two');
  pair jsonb := pg_temp.many(pg_temp.she(), pg_temp.they());
  answered jsonb;
  made uuid;
  bad record;
  before integer;
  old jsonb;
begin
  -- 1. Edit profile stores them.
  answered := pg_temp.edit(player, one, pair);
  if answered ? 'refused' then raise exception '1: two sets were refused: %', answered; end if;
  if pg_temp.stored(one) is distinct from pair then raise exception '1: stored %', pg_temp.stored(one); end if;
  if answered -> 'pronouns' is distinct from pair then raise exception '1: answered %', answered -> 'pronouns'; end if;
  answered := pg_temp.edit(player, two, pg_temp.many(
    '{"subject": "SHE", "object": "Her", "determiner": "HER", "possessive": "Hers", "reflexive": "HERSELF", "plural": false}',
    '{"subject": "They", "object": "THEM", "determiner": "Their", "possessive": "THEIRS", "reflexive": "Themself", "plural": true}'));
  if pg_temp.stored(two) is distinct from pair then raise exception '1: in capitals, stored % (answered %)', pg_temp.stored(two), answered; end if;

  -- 2. An old tab.
  answered := pg_temp.edit(player, one, pg_temp.she(), 'New title');
  if pg_temp.stored(one) is distinct from pair then raise exception '2: the first set alone did not keep the others: %', pg_temp.stored(one); end if;
  if pg_temp.titled(one) is distinct from 'New title' then raise exception '2: the title is %', pg_temp.titled(one); end if;
  answered := pg_temp.edit(player, one, null);
  if answered ? 'refused' or pg_temp.stored(one) is distinct from pair then raise exception '2: null did not leave what is stored: %', pg_temp.stored(one); end if;
  answered := pg_temp.edit(player, one, pg_temp.he());
  if pg_temp.stored(one) is distinct from pg_temp.he() then raise exception '2: another first set stored %', pg_temp.stored(one); end if;

  -- 3. Back to one.
  answered := pg_temp.edit(player, two, pg_temp.she() || '{"also": []}');
  if answered ? 'refused' or pg_temp.stored(two) is distinct from pg_temp.she() then raise exception '3: stored % (answered %)', pg_temp.stored(two), answered; end if;

  -- 4. A new character.
  answered := pg_temp.make(player, 'Mp Three', pg_temp.many(pg_temp.they(), pg_temp.xe()));
  if answered ? 'refused' then raise exception '4: refused: %', answered; end if;
  made := (answered ->> 'id')::uuid;
  if pg_temp.stored(made) is distinct from pg_temp.many(pg_temp.they(), pg_temp.xe()) then raise exception '4: stored %', pg_temp.stored(made); end if;

  -- 5. Refused, and nothing changes.
  answered := pg_temp.edit(player, two, pair, 'Stands');
  select count(*) into before from characters where owner = player;
  for bad in select * from (values
    ('five others', pg_temp.many(pg_temp.she(), pg_temp.they(), pg_temp.he(), pg_temp.it(), pg_temp.xe(), pg_temp.ze())),
    ('the first set again', pg_temp.many(pg_temp.she(), pg_temp.she())),
    ('also an object', pg_temp.she() || jsonb_build_object('also', pg_temp.they())),
    ('an entry with its own also', pg_temp.many(pg_temp.she(), pg_temp.many(pg_temp.they(), pg_temp.he()))),
    ('an entry with a form missing', pg_temp.many(pg_temp.she(), pg_temp.they() - 'reflexive'))
  ) v(what, set) loop
    answered := pg_temp.edit(player, two, bad.set, 'Changed');
    if answered ->> 'refused' is distinct from 'pronouns are five words of 1 to 12 letters' or answered ->> 'hint' is distinct from 'kayfabb.refusal' then
      raise exception '5: set_profile, %: %', bad.what, answered;
    end if;
    if pg_temp.stored(two) is distinct from pair or pg_temp.titled(two) is distinct from 'Stands' then raise exception '5: set_profile, %: something changed', bad.what; end if;
    answered := pg_temp.make(player, 'Mp Refused', bad.set);
    if answered ->> 'refused' is distinct from 'pronouns are five words of 1 to 12 letters' or answered ->> 'hint' is distinct from 'kayfabb.refusal' then
      raise exception '5: create_character, %: %', bad.what, answered;
    end if;
    if (select count(*) from characters where owner = player) is distinct from before then raise exception '5: create_character, %: a character was made', bad.what; end if;
  end loop;

  -- 6. What was stored is still good.
  foreach old in array array[pg_temp.he(), pg_temp.xe()] loop
    update character_profiles set pronouns = old where character = one;
    answered := pg_temp.edit(player, one, null, 'Read');
    if answered -> 'pronouns' is distinct from old or pg_temp.stored(one) is distinct from old then raise exception '6: read: %', answered; end if;
    answered := pg_temp.edit(player, one, old, 'Saved');
    if answered -> 'pronouns' is distinct from old or pg_temp.stored(one) is distinct from old or pg_temp.titled(one) is distinct from 'Saved' then
      raise exception '6: saved: %', answered;
    end if;
  end loop;
end $$;

update settings set value = '"open"' where key = 'registrationMode';

-- 7. An application waits with them.
do $$
declare
  waiting record;
  login uuid;
  got jsonb;
begin
  for waiting in select * from (values
    ('mp-two-sets@test.invalid', 'Mp Both', pg_temp.many(pg_temp.she(), pg_temp.they())),
    ('mp-one-set@test.invalid', 'Mp Alone', pg_temp.she())
  ) v(address, name, set) loop
    login := gen_random_uuid();
    insert into auth.users (id, email) values (login, waiting.address);
    perform tests.become_service();
    perform save_application(jsonb_build_object('address', waiting.address, 'name', waiting.name, 'class', 'beta', 'pronouns', waiting.set, 'invite', null, 'conduct', 1));
    perform tests.unbecome();
    perform tests.become(login);
    perform open_account(null);
    perform tests.unbecome();
    select p.pronouns into got from characters c join character_profiles p on p.character = c.id where c.owner = login and c.name = waiting.name;
    if got is distinct from waiting.set then raise exception '7: % opened with %', waiting.name, got; end if;
  end loop;
end $$;
