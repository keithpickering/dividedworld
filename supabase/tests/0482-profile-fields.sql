-- Profile fields, stored and edited (supabase/migrations/0482_profile_fields.sql; docs/plans/2026-12-05-fighter-application-plan.md, Task 3; design docs/plans/2026-12-05-fighter-application-design.md, section 4).
--  1. A player sets their character's bio and reads it back, through the table the public read draws on.
--  2. Another player's character is refused; so is a visitor.
--  3. A key the instance does not declare is refused, and nothing is stored (not even the declared key sent beside it).
--  4. 501 characters is refused with the count named; 500 is kept. A value that is not text is refused.
--  5. An undebuted character's fields are not in the public read; its owner reads them through their own.
--  6. An empty value removes the row; a key left out of a later call is left as it was.
--  7. No Act is made, and the row holds no time.
--  9. screen_settings carries the declared fields, and a JSON null while the setting is absent.
--  8. The setting itself: a malformed `profileFields` and `applicationLifetime` are refused by the settings trigger.
-- The instance below declares bio (500) and home (40, not read by the Mod Bots); the setting rows are this file's own.

insert into settings (key, value) values
  ('profileFields', '[{"key": "bio", "label": "Bio", "max": 500, "modelReads": true}, {"key": "home", "label": "Home", "max": 40, "modelReads": false}]'),
  ('applicationLifetime', '{"unit": "day", "count": 7}')
on conflict (key) do update set value = excluded.value;

select tests.unbecome();
do $$
declare
  ann uuid := tests.account('pf-ann'); bob uuid := tests.account('pf-bob');
  a uuid := tests.character(ann, 'Pf Ann'); b uuid := tests.character(bob, 'Pf Bob');
  w uuid := tests.waiting(ann, 'Pf Waiting');
  acts_before bigint := (select count(*) from acts);
  got text; n integer;
begin
  -- 1. A player sets their bio and reads it back as another player would.
  perform tests.become(ann);
  perform set_profile_fields(a, '{"bio": "Raised by wolves."}');
  perform tests.become(bob);
  got := (select f.value from character_profile_fields f where f."character" = a and f.field = 'bio');
  if got is distinct from 'Raised by wolves.' then raise exception 'another player does not read the bio: %', got; end if;

  -- 2. Another player's character is refused; so is a visitor.
  begin
    perform set_profile_fields(a, '{"bio": "Mine now."}');
    raise exception 'a player set another player''s character''s bio';
  exception when others then
    if sqlerrm is distinct from 'you do not play that character' or sqlstate is distinct from '42501' then raise exception 'another player''s character: % (%)', sqlerrm, sqlstate; end if;
  end;
  perform tests.become_anon();
  begin
    perform set_profile_fields(a, '{"bio": "Hi."}');
    raise exception 'a visitor set a bio';
  exception when others then
    if sqlstate is distinct from '42501' then raise exception 'a visitor: % (%)', sqlerrm, sqlstate; end if;
  end;
  begin
    perform 1 from character_profile_fields;
    raise exception 'a visitor reads the fields';
  exception when insufficient_privilege then null;
  end;

  -- 3. An undeclared key is refused, and the declared key beside it is not stored.
  perform tests.become(ann);
  begin
    perform set_profile_fields(a, '{"bio": "Changed.", "pet": "Fido"}');
    raise exception 'an undeclared key was accepted';
  exception when others then
    if sqlerrm = 'an undeclared key was accepted' then raise; end if;
    if sqlerrm is distinct from 'there is no profile field "pet"' or sqlstate is distinct from '22023' then raise exception 'the refusal does not name the key: %', sqlerrm; end if;
  end;
  if (select f.value from character_profile_fields f where f."character" = a and f.field = 'bio') is distinct from 'Raised by wolves.' then
    raise exception 'a refused call changed the bio';
  end if;

  -- 4. 501 characters is refused with the count named; 500 is kept; a non-text value is refused.
  begin
    perform set_profile_fields(a, jsonb_build_object('bio', repeat('x', 501)));
    raise exception 'a 501-character bio was accepted';
  exception when others then
    if sqlerrm = 'a 501-character bio was accepted' then raise; end if;
    if sqlerrm is distinct from 'the bio has 501 characters; at most 500' then raise exception 'the refusal reads: %', sqlerrm; end if;
  end;
  perform set_profile_fields(a, jsonb_build_object('bio', repeat('é', 500)));
  if (select char_length(f.value) from character_profile_fields f where f."character" = a and f.field = 'bio') is distinct from 500 then raise exception '500 characters were not kept'; end if;
  begin
    perform set_profile_fields(a, '{"bio": 7}');
    raise exception 'a number was accepted as a bio';
  exception when others then
    if sqlerrm is distinct from 'the bio is text' or sqlstate is distinct from '22023' then raise exception 'a number: % (%)', sqlerrm, sqlstate; end if;
  end;
  begin
    perform set_profile_fields(a, '["bio"]');
    raise exception 'a list was accepted as the fields';
  exception when others then
    if sqlerrm is distinct from 'the fields are an object of each field''s key and its text' or sqlstate is distinct from '22023' then raise exception 'a list: % (%)', sqlerrm, sqlstate; end if;
  end;

  -- 5. (the waiting character's debut is 6b) An undebuted character's fields are not in the public read; its owner sets them (an application opens into one) and reads them.
  perform set_profile_fields(w, '{"bio": "Not yet."}');
  perform tests.become(bob);
  n := (select count(*) from character_profile_fields f where f."character" = w);
  if n is distinct from 0 then raise exception 'an undebuted character''s fields are public (% rows)', n; end if;
  perform tests.become(ann);
  n := (select count(*) from character_profile_fields f where f."character" = w);
  if n is distinct from 1 then raise exception 'the owner does not read an undebuted character''s fields (% rows)', n; end if;

  -- 6. An empty value removes the row; a key left out is left as it was.
  perform set_profile_fields(a, '{"home": "Under the bridge"}');
  perform set_profile_fields(a, '{"home": ""}');
  if exists (select 1 from character_profile_fields f where f."character" = a and f.field = 'home') then raise exception 'an empty value left its row'; end if;
  if (select count(*) from character_profile_fields f where f."character" = a and f.field = 'bio') is distinct from 1 then raise exception 'a call that left the bio out removed it'; end if;
  perform set_profile_fields(a, '{"bio": "   "}');
  if (select count(*) from character_profile_fields f where f."character" = a and f.field = 'bio') is distinct from 0 then raise exception 'a blank value was kept'; end if;

  -- 6b. A waiting character's fields are hidden from others, and shown once it debuts.
  perform tests.unbecome();
  update characters set debuted_at = now() where id = w;
  perform tests.become(bob);
  if (select count(*) from character_profile_fields f where f."character" = w) is distinct from 1 then raise exception 'a debuted character''s fields are not public'; end if;

  -- 6c. A stored key the setting stops declaring is kept, not drawn by the setting, and not refused on a later save of other fields.
  perform tests.unbecome();
  update settings set value = '[{"key": "bio", "label": "Bio", "max": 500, "modelReads": true}]' where key = 'profileFields';
  perform tests.become(ann);
  perform set_profile_fields(a, '{"bio": "Still here."}');
  perform tests.unbecome();
  insert into character_profile_fields ("character", field, value) values (a, 'home', 'Kept though undeclared');
  perform tests.become(ann);
  perform set_profile_fields(a, '{"bio": "Saved again."}');
  if (select f.value from character_profile_fields f where f."character" = a and f.field = 'home') is distinct from 'Kept though undeclared' then raise exception 'an undeclared stored key was lost'; end if;

  -- 7. No Act, and no time on the row.
  perform tests.unbecome();
  if (select count(*) from acts) is distinct from acts_before then raise exception 'setting fields made an Act'; end if;
  if exists (select 1 from information_schema.columns where table_name = 'character_profile_fields' and column_name ~ '(_at|time)$') then
    raise exception 'the fields row holds a time';
  end if;
end $$;

-- 8. The settings trigger holds the two settings.
do $$
declare bad text[] := array[
  'profileFields|{}', 'profileFields|"bio"', 'profileFields|[{"key": "Bio", "label": "Bio", "max": 5, "modelReads": true}]',
  'profileFields|[{"key": "bio", "label": "", "max": 5, "modelReads": true}]',
  'profileFields|[{"key": "bio", "label": "Bio", "max": 0, "modelReads": true}]',
  'profileFields|[{"key": "bio", "label": "Bio", "max": 2001, "modelReads": true}]',
  'profileFields|[{"key": "bio", "label": "Bio", "max": 5, "modelReads": "yes"}]',
  'profileFields|[{"key": "bio", "label": "Bio", "max": 5, "modelReads": true}, {"key": "bio", "label": "B", "max": 5, "modelReads": true}]',
  'applicationLifetime|{"unit": "day", "count": 0}', 'applicationLifetime|{"unit": "hour", "count": 3}', 'applicationLifetime|7'];
  b text;
begin
  foreach b in array bad loop
    begin
      update settings set value = split_part(b, '|', 2)::jsonb where key = split_part(b, '|', 1);
      raise exception 'the settings trigger took %', b;
    exception when check_violation then null;
    end;
  end loop;
end $$;

-- 9. screen_settings carries the declared fields, and carries none while the setting is absent.
do $$
begin
  if (select settings -> 'profileFields' -> 0 ->> 'key' from screen_settings) is distinct from 'bio' then raise exception 'screen_settings does not carry profileFields'; end if;
  if (select settings -> 'applicationLifetime' ->> 'count' from screen_settings) is distinct from '7' then raise exception 'screen_settings does not carry applicationLifetime'; end if;
  delete from settings where key = 'profileFields';
  if (select settings -> 'profileFields' from screen_settings) is distinct from 'null'::jsonb then
    raise exception 'screen_settings invents profileFields: %', (select settings -> 'profileFields' from screen_settings);
  end if;
end $$;
