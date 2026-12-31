-- More than one set of pronouns (supabase/migrations/0960_multiple_pronouns.sql; docs/plans/2026-12-30-multiple-pronouns-plan.md, Task 2).
--
-- 1. pronouns_hold's branches: the sets it takes and the ones it refuses, a bad shape answering false and never an error.
-- 2. pronouns_lowered reaches into `also`, keeps its order and leaves an empty one out.
-- 3. The `pronouns` setting takes and refuses them.
-- 4. set_profile keeps the stored others for a set with no `also` whose lowered form is the stored first one, and only then.
-- 5. A seeded persona of two sets has both, and a second seed changes nothing.
-- 6. pronoun_tokens gives the first set's words.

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
create function pg_temp.many(first jsonb, variadic others jsonb[]) returns jsonb language sql as $$
  select first || jsonb_build_object('also', to_jsonb(others))
$$;

-- ---- 1. The hold ----
do $$
declare
  good jsonb;
  bad jsonb;
  shout jsonb := '{"subject": "SHE", "object": "Her", "determiner": "her", "possessive": "hers", "reflexive": "herself", "plural": false}';
begin
  foreach good in array array[
    pg_temp.she(),
    pg_temp.many(pg_temp.she(), pg_temp.they()),
    pg_temp.many(pg_temp.it(), pg_temp.they(), pg_temp.she(), pg_temp.he(), pg_temp.xe()),
    pg_temp.she() || '{"also": []}'
  ] loop
    if pronouns_hold(good) is not true then raise exception '1: refused the good %', good; end if;
  end loop;
  foreach bad in array array[
    pg_temp.she() || '{"also": null}',
    pg_temp.she() || '{"also": "they"}',
    pg_temp.she() || '{"also": 2}',
    pg_temp.she() || '{"also": true}',
    pg_temp.she() || jsonb_build_object('also', pg_temp.they()),
    pg_temp.many(pg_temp.it(), pg_temp.they(), pg_temp.she(), pg_temp.he(), pg_temp.xe(), pg_temp.xe() || '{"subject": "ze"}'),
    pg_temp.many(pg_temp.she(), pg_temp.she()),
    pg_temp.many(pg_temp.she(), pg_temp.they(), pg_temp.they()),
    pg_temp.she() || '{"also": [null]}',
    pg_temp.she() || '{"also": ["also"]}',
    pg_temp.she() || '{"also": [5]}',
    pg_temp.she() || '{"also": [["also"]]}',
    pg_temp.she() || '{"also": [{}]}',
    pg_temp.many(pg_temp.she(), pg_temp.many(pg_temp.they(), pg_temp.he())),
    pg_temp.many(pg_temp.she(), pg_temp.they() || '{"also": []}'),
    pg_temp.many(pg_temp.she(), pg_temp.they() || '{"also": "x"}'),
    pg_temp.many(pg_temp.she(), pg_temp.they() - 'reflexive'),
    pg_temp.many(pg_temp.she(), pg_temp.they() || '{"subject": "abcdefghijklm"}'),
    pg_temp.many(pg_temp.she(), pg_temp.they() || '{"extra": "x"}'),
    pg_temp.many(pg_temp.she() - 'subject', pg_temp.they()),
    pg_temp.many(pg_temp.she() || '{"extra": "x"}', pg_temp.they()),
    '{"also": []}',
    '{"also": [{}]}',
    '["also"]',
    '"also"',
    'null',
    '5'
  ] loop
    if pronouns_hold(bad) is distinct from false then raise exception '1: did not answer false for %', bad; end if;
  end loop;
  if pronouns_hold(null) is distinct from false then raise exception '1: did not answer false for a null'; end if;
  -- A repeat that differs only in capitals is the same set once lowered, which is what every writer holds.
  if pronouns_hold(pronouns_lowered(pg_temp.many(pg_temp.she(), shout))) then raise exception '1: took the same set in capitals'; end if;
end $$;

-- ---- 2. The lowering ----
do $$
declare
  got jsonb;
  shout jsonb := '{"subject": "THEY", "object": "Them", "determiner": "their", "possessive": "THEIRS", "reflexive": "themself", "plural": true}';
begin
  got := pronouns_lowered(pg_temp.many(pg_temp.she(), shout, pg_temp.he()));
  if got is distinct from pg_temp.many(pg_temp.she(), pg_temp.they(), pg_temp.he()) then raise exception '2: lowered to %', got; end if;
  got := pronouns_lowered(pg_temp.she() || '{"also": []}');
  if got is distinct from pg_temp.she() then raise exception '2: an empty also was kept: %', got; end if;
  got := pronouns_lowered(pg_temp.many(pg_temp.she(), pg_temp.they() || '{"also": []}'));
  if got is distinct from pg_temp.many(pg_temp.she(), pg_temp.they()) then raise exception '2: an entry''s empty also was kept: %', got; end if;
  got := pronouns_lowered(pg_temp.she() || '{"also": "X"}');
  if got ->> 'also' is distinct from 'x' or pronouns_hold(got) then raise exception '2: a text also: %', got; end if;
  if pronouns_lowered('"X"') is distinct from '"X"'::jsonb or pronouns_lowered(null) is not null then raise exception '2: not an object is given back as it came'; end if;
end $$;

-- ---- 3. The setting ----
do $$
declare bad jsonb;
begin
  delete from settings where key = 'pronouns';
  insert into settings (key, value) values ('pronouns', pg_temp.many(pg_temp.she(), pg_temp.they()));
  foreach bad in array array[pg_temp.many(pg_temp.she(), pg_temp.she()), pg_temp.she() || '{"also": {}}'] loop
    begin
      update settings set value = bad where key = 'pronouns';
      raise exception '3: the setting took %', bad;
    exception when check_violation then
      if sqlerrm not like 'pronouns is %' then raise exception '3: refused as %', sqlerrm; end if;
    end;
  end loop;
  delete from settings where key = 'pronouns';
end $$;

-- ---- 4. set_profile's kept value ----
do $$
declare
  player uuid := tests.account('mpo-player');
  one uuid := tests.character(player, 'Mpo One');
  pair jsonb := pg_temp.many(pg_temp.she(), pg_temp.they());
  got jsonb;
begin
  perform tests.become(player);
  perform set_profile(one, '', '', 'default', pair);
  got := set_profile(one, '', '', 'default', pg_temp.she() || '{"subject": "SHE"}') -> 'pronouns';
  if got is distinct from pair then raise exception '4: the first set in capitals did not keep the others: %', got; end if;
  got := set_profile(one, '', '', 'default', pg_temp.she() || '{"plural": true}') -> 'pronouns';
  if got is distinct from pg_temp.she() || '{"plural": true}' then raise exception '4: a set differing only in plural did not replace: %', got; end if;
  perform set_profile(one, '', '', 'default', pair);
  got := set_profile(one, '', '', 'default', pg_temp.they()) -> 'pronouns';
  if got is distinct from pg_temp.they() then raise exception '4: a set that was listed second did not replace: %', got; end if;
  begin
    perform set_profile(one, '', '', 'default', pg_temp.many(pg_temp.she(), pg_temp.she() || '{"subject": "SHE"}'));
    raise exception '4: the first set again, in capitals, was taken';
  exception when invalid_parameter_value then null; -- the refusal, and not the column's check
  end;
  perform tests.unbecome();
end $$;

-- ---- 5. The seed ----
create temp table mpo_row (at tid);
do $$
declare
  pair jsonb := pg_temp.many(pg_temp.she(), pg_temp.they());
  seed jsonb;
  got jsonb;
  at tid;
begin
  delete from settings where key = 'pronouns';
  seed := jsonb_build_object('settings', '{}'::jsonb, 'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('firstBoss', 'mpo-boss', 'staff', jsonb_build_array(
      jsonb_build_object('key', 'mpo-boss', 'name', 'Mpo Boss', 'title', 'Boss', 'signature', 'Hi', 'pronouns', pair))));
  insert into pg_temp.mpo_row values (null);
  perform seed_instance(seed);
  select p.pronouns, p.ctid into got, at from character_profiles p join characters c on c.id = p.character where c.staff = 'mpo-boss';
  if got is distinct from pair then raise exception '5: a persona of two sets was made with %', got; end if;
  perform seed_instance(seed);
  select p.pronouns into got from character_profiles p join characters c on c.id = p.character where c.staff = 'mpo-boss';
  if got is distinct from pair then raise exception '5: a second seed left %', got; end if;
  if (select p.ctid from character_profiles p join characters c on c.id = p.character where c.staff = 'mpo-boss') is distinct from at then raise exception '5: a second seed rewrote the row'; end if;
end $$;

-- ---- 6. The stock lines' words are the first set's ----
do $$
declare
  who uuid := tests.character(tests.account('mpo-tokens'), 'Mpo Tokens');
  alone jsonb;
begin
  insert into character_profiles (character, pronouns) values (who, pg_temp.she());
  alone := pronoun_tokens('mod', who);
  update character_profiles set pronouns = pg_temp.many(pg_temp.she(), pg_temp.they()) where character = who;
  if pronoun_tokens('mod', who) is distinct from alone or alone ->> 'mod.they' is distinct from 'she' then raise exception '6: the words are %', pronoun_tokens('mod', who); end if;
end $$;
