-- The digest reads the profile fields the instance lets the Mod Bots read (supabase/migrations/0483_profile_fields_for_the_model.sql; docs/plans/2026-12-05-fighter-application-plan.md, Task 4;
-- design docs/plans/2026-12-05-fighter-application-design.md, section 4).
--  1. A character in the window carries each `modelReads` field it has, as {key: value} under `fields`.
--  2. A character outside the window is not in the digest at all, so neither are its fields.
--  3. A field the instance declares with `modelReads: false` is absent from `fields`, though the character has it.
--  4. A character with no field row carries an empty `fields`; an instance with no `profileFields` setting digests as before.
--  5. Turning `modelReads` off for a key takes it out of the next digest.
-- The window is far from now (2040), as 0050's is: other files commit rows a window around now would count.

insert into settings (key, value) values
  ('profileFields', '[{"key": "bio", "label": "Bio", "max": 500, "modelReads": true}, {"key": "home", "label": "Home", "max": 40, "modelReads": false}]')
on conflict (key) do update set value = excluded.value;
insert into settings (key, value) values ('digestExcerptChars', '100'), ('digestExcerpts', '5'), ('digestThreads', '3'), ('digestConversations', '2'),
  ('digestPolls', '3'), ('digestSpins', '2'), ('digestPlays', '2'), ('digestStandoutDays', '7')
on conflict (key) do update set value = excluded.value;

do $$
declare
  base timestamptz := '2040-06-01T12:00:00Z';
  oa uuid := tests.account('pm-a'); ob uuid := tests.account('pm-b'); oc uuid := tests.account('pm-c');
  a uuid := tests.character(oa, 'Pm In', 'alpha', base - interval '10 days');
  b uuid := tests.character(ob, 'Pm Out', 'alpha', base - interval '10 days');
  c uuid := tests.character(oc, 'Pm Bare', 'alpha', base - interval '10 days');
  th uuid := tests.thread('Pm thread');
  d jsonb;
  fa jsonb; fc jsonb; w uuid;
begin
  perform tests.post(a, th, 'In the window.', base + interval '1 hour');
  perform tests.post(c, th, 'Also in the window.', base + interval '2 hours');
  perform tests.post(b, th, 'Before the window.', base - interval '3 days');
  insert into character_profile_fields ("character", field, value) values
    (a, 'bio', 'Raised by wolves.'), (a, 'home', 'The Moon'), (b, 'bio', 'Outside bio.');

  d := system_digest(base, base + interval '1 day');
  fa := (select e -> 'fields' from jsonb_array_elements(d -> 'characters') e where (e ->> 'id')::uuid = a);
  fc := (select e -> 'fields' from jsonb_array_elements(d -> 'characters') e where (e ->> 'id')::uuid = c);
  if fa is distinct from '{"bio": "Raised by wolves."}'::jsonb then raise exception '1. the character in the window carries % ', fa; end if;
  if exists (select 1 from jsonb_array_elements(d -> 'characters') e where (e ->> 'id')::uuid = b) then raise exception '2. a character outside the window is in the digest'; end if;
  if d::text like '%Outside bio%' then raise exception '2. the outside bio is in the digest'; end if;
  if d::text like '%The Moon%' then raise exception '3. a field with modelReads false is in the digest'; end if;
  if fc is distinct from '{}'::jsonb then raise exception '4. a character with no fields carries %', fc; end if;

  -- 6. The parts' digest_characters (0464) answers the same fields for the ids it is given, and the id of a character that is no one's changes nothing.
  if (select e -> 'fields' from jsonb_array_elements(digest_characters(array[a, c, gen_random_uuid()])) e where (e ->> 'id')::uuid = a) is distinct from '{"bio": "Raised by wolves."}'::jsonb then
    raise exception '6. digest_characters does not carry the bio'; end if;
  -- 7. An undebuted character with a bio is absent from both; a value is cut to 400 characters; at most six fields, the first six declared.
  w := tests.waiting(oa, 'Pm Waiting');
  insert into character_profile_fields ("character", field, value) values (w, 'bio', 'Unseen.');
  if exists (select 1 from jsonb_array_elements(digest_characters(array[w])) e) or exists (select 1 from jsonb_array_elements(system_digest(base, base + interval '1 day') -> 'characters') e where (e ->> 'id')::uuid = w) then
    raise exception '7. an undebuted character is in the digest'; end if;
  update settings set value = '[{"key": "k1", "label": "A", "max": 2000, "modelReads": true}, {"key": "k2", "label": "A", "max": 2000, "modelReads": true}, {"key": "k3", "label": "A", "max": 2000, "modelReads": true}, {"key": "k4", "label": "A", "max": 2000, "modelReads": true}, {"key": "k5", "label": "A", "max": 2000, "modelReads": true}, {"key": "k6", "label": "A", "max": 2000, "modelReads": true}, {"key": "k7", "label": "A", "max": 2000, "modelReads": true}]' where key = 'profileFields';
  insert into character_profile_fields ("character", field, value) select a, 'k' || i, repeat('x', 1000) from generate_series(1, 7) i;
  fa := (select e -> 'fields' from jsonb_array_elements(system_digest(base, base + interval '1 day') -> 'characters') e where (e ->> 'id')::uuid = a);
  if (select count(*) from jsonb_object_keys(fa)) is distinct from 6 or fa ? 'k7' or fa ? 'bio' then raise exception '7. the six-field cap or the declared order: %', fa; end if;
  if (select max(char_length(v)) from jsonb_each_text(fa) x(k, v)) is distinct from 400 then raise exception '7. a value is not cut to 400'; end if;
  fa := (select e -> 'fields' from jsonb_array_elements(digest_characters(array[a])) e);
  if (select count(*) from jsonb_object_keys(fa)) is distinct from 6 or fa ? 'k7' or (select max(char_length(v)) from jsonb_each_text(fa) x(k, v)) is distinct from 400 then raise exception '7. digest_characters: %', fa; end if;
  update settings set value = '[{"key": "bio", "label": "Bio", "max": 500, "modelReads": false}, {"key": "home", "label": "Home", "max": 40, "modelReads": false}]' where key = 'profileFields';
  d := system_digest(base, base + interval '1 day');
  fa := (select e -> 'fields' from jsonb_array_elements(d -> 'characters') e where (e ->> 'id')::uuid = a);
  if fa is distinct from '{}'::jsonb then raise exception '5. a field turned off is still read: %', fa; end if;

  delete from settings where key = 'profileFields';
  d := system_digest(base, base + interval '1 day');
  if (select count(*) from jsonb_array_elements(d -> 'characters') e where e -> 'fields' is distinct from '{}'::jsonb) > 0 then raise exception '4. an instance with no profileFields reads some'; end if;
end $$;
