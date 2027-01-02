-- Acceptance for Task 5 of docs/plans/2027-01-01-profiles-and-people-plan.md, cases 1 to 6: the profile lines in the database. The
-- setting is two lines, `place` ("Place", 10, one) and `about` ("About", 40, many).
--
-- Case 5 calls report_profile, admin_profile_reports, decide_profile_report and put_back_profile, which Task 3 adds.
--
-- Not decided by the Spec, so not asserted: the words of any refusal but the one given; the hint or code of a refusal; whether the words
-- of a one-line field are trimmed; what set_profile answers; what my_characters_page looks like (only that an undeclared line's words are
-- nowhere in it); the version rows the take-down writes; what characters_say answers for ids that are no character.

-- set_profile as the player, with the lines: null where it was saved, else the words of the refusal.
create function pg_temp.save(player uuid, through uuid, title text, fields jsonb) returns text language plpgsql as $$
declare why text;
begin
  perform tests.become(player);
  perform set_profile(through, title, '', 'default', null, fields);
  perform tests.unbecome();
  return null;
exception when others then
  return sqlerrm;
end $$;

create function pg_temp.page(viewer uuid, of_character uuid) returns jsonb language plpgsql as $$
declare answered jsonb;
begin
  perform tests.become(viewer);
  answered := profile_page(of_character);
  perform tests.unbecome();
  return answered;
end $$;

-- The lines a profile's page holds.
create function pg_temp.lines(viewer uuid, of_character uuid) returns jsonb language sql as $$
  select pg_temp.page(viewer, of_character) -> 'fields'
$$;

create function pg_temp.said(ids jsonb) returns jsonb language plpgsql as $$
declare answered jsonb;
begin
  perform tests.become_service();
  answered := characters_say(ids);
  perform tests.unbecome();
  return answered;
end $$;

create function pg_temp.declare_lines(value jsonb) returns void language sql as $$
  insert into settings (key, value) values ('profileFields', value) on conflict (key) do update set value = excluded.value
$$;

do $$
declare
  player uuid := tests.account('pl-player'); other uuid := tests.account('pl-other'); boss uuid := tests.account('pl-boss');
  one uuid := tests.character(player, 'Pl One'); bare uuid := tests.character(player, 'Pl Bare'); moved uuid := tests.character(player, 'Pl Moved');
  kept uuid := tests.character(player, 'Pl Kept');
  both_lines jsonb := '[{"key": "place", "label": "Place", "max": 10, "lines": "one"}, {"key": "about", "label": "About", "max": 40, "lines": "many"}]';
  place_only jsonb := '[{"key": "place", "label": "Place", "max": 10, "lines": "one"}]';
  why text; got jsonb; bad record; ten text := repeat('🎉', 10); report bigint; taken bigint; item jsonb;
begin
  insert into admins (account) values (boss);
  perform pg_temp.declare_lines(both_lines);

  -- 1. Saved.
  why := pg_temp.save(player, one, 'T', '{"place": "a swamp", "about": "Likes mud."}');
  if why is not null then raise exception '1: saving two lines was refused: %', why; end if;
  got := pg_temp.lines(other, one);
  if got is distinct from '{"place": "a swamp", "about": "Likes mud."}'::jsonb then raise exception '1: the page holds %', got; end if;
  why := pg_temp.save(player, one, 'T2', null);
  got := pg_temp.lines(other, one);
  if why is not null or got is distinct from '{"place": "a swamp", "about": "Likes mud."}'::jsonb then raise exception '1: with fields null both stay: % %', why, got; end if;
  why := pg_temp.save(player, one, 'T2', '{"place": "a lake"}');
  got := pg_temp.lines(other, one);
  if why is not null or got is distinct from '{"place": "a lake", "about": "Likes mud."}'::jsonb then raise exception '1: with one key the other stays: % %', why, got; end if;
  why := pg_temp.save(player, one, 'T2', '{"about": ""}');
  got := pg_temp.lines(other, one);
  if why is not null or got is distinct from '{"place": "a lake"}'::jsonb then raise exception '1: an empty line is gone: % %', why, got; end if;
  why := pg_temp.save(player, one, 'T2', '{"place": "   "}');
  got := pg_temp.lines(other, one);
  if why is not null or coalesce(got, '{}') is distinct from '{}'::jsonb then raise exception '1: a blank line is gone: % %', why, got; end if;

  -- 2. Held.
  why := pg_temp.save(player, one, 'T', jsonb_build_object('place', E'a\nb', 'about', E'c\nd'));
  got := pg_temp.lines(other, one);
  if why is not null or got is distinct from jsonb_build_object('place', 'a b', 'about', E'c\nd') then raise exception '2: line breaks: % %', why, got; end if;
  why := pg_temp.save(player, one, 'T', jsonb_build_object('about', E'c\r\nd'));
  got := pg_temp.lines(other, one);
  if why is not null or got ->> 'about' is distinct from E'c\nd' then raise exception '2: CR LF becomes LF: % %', why, got; end if;
  why := pg_temp.save(player, one, 'T', jsonb_build_object('about', E'c\n\n\n\n\nd'));
  got := pg_temp.lines(other, one);
  if why is not null or got ->> 'about' is distinct from E'c\n\nd' then raise exception '2: five breaks become two: % %', why, got; end if;

  why := pg_temp.save(player, one, 'Before', '{"place": "a lake", "about": "Old."}');
  if why is not null then raise exception '2: the starting save was refused: %', why; end if;
  for bad in select * from (values
    ('an unknown key', '{"about": "New.", "shoe": "9"}'::jsonb),
    ('a number', '{"about": "New.", "place": 5}'),
    ('11 characters in place', '{"about": "New.", "place": "abcdefghijk"}')
  ) v(what, fields) loop
    why := pg_temp.save(player, one, 'After', bad.fields);
    if why is null then raise exception '2: % was taken', bad.what; end if;
    if bad.what = '11 characters in place' and why is distinct from 'Place is at most 10 characters' then raise exception '2: 11 characters are refused as: %', why; end if;
    got := pg_temp.lines(other, one);
    if got is distinct from '{"place": "a lake", "about": "Old."}'::jsonb then raise exception '2: after %, the lines are %', bad.what, got; end if;
    if (select p.title from character_profiles p where p.character = one) is distinct from 'Before' then raise exception '2: after %, the title was saved', bad.what; end if;
  end loop;
  why := pg_temp.save(player, one, 'Before', jsonb_build_object('place', ten));
  got := pg_temp.lines(other, one);
  if why is not null or got ->> 'place' is distinct from ten then raise exception '2: ten emoji are ten characters: % %', why, got; end if;

  -- 3. Undeclared.
  why := pg_temp.save(player, kept, '', '{"place": "a lake", "about": "Zebrawood."}');
  if why is not null then raise exception '3: the starting save was refused: %', why; end if;
  perform pg_temp.declare_lines(place_only);
  got := pg_temp.page(other, kept);
  if got -> 'fields' is distinct from '{"place": "a lake"}'::jsonb or got::text like '%Zebrawood%' then raise exception '3: an undeclared line is on the page: %', got; end if;
  perform tests.become(player);
  got := my_characters_page();
  perform tests.unbecome();
  if got::text like '%Zebrawood%' then raise exception '3: an undeclared line is in my_characters_page'; end if;
  got := pg_temp.said(jsonb_build_array(kept));
  if got::text like '%Zebrawood%' then raise exception '3: an undeclared line is in characters_say: %', got; end if;
  why := pg_temp.save(player, kept, '', '{"place": "a hill"}');
  if why is not null then raise exception '3: saving with a line undeclared was refused: %', why; end if;
  perform pg_temp.declare_lines(both_lines);
  got := pg_temp.lines(other, kept);
  if got is distinct from '{"place": "a hill", "about": "Zebrawood."}'::jsonb then raise exception '3: declared again, the page holds %', got; end if;

  -- 4. With the mask.
  why := pg_temp.save(player, moved, '', '{"place": "a lake", "about": "Mine."}');
  if why is not null then raise exception '4: the starting save was refused: %', why; end if;
  update characters set owner = other where id = moved;
  got := pg_temp.lines(player, moved);
  if got is distinct from '{"place": "a lake", "about": "Mine."}'::jsonb then raise exception '4: after the owner changed, the page holds %', got; end if;
  why := pg_temp.save(other, moved, '', '{"about": "Now mine."}');
  got := pg_temp.lines(player, moved);
  if why is not null or got is distinct from '{"place": "a lake", "about": "Now mine."}'::jsonb then raise exception '4: the new holder''s change: % %', why, got; end if;

  -- 5. Reported.
  why := pg_temp.save(player, one, '', '{"place": "a lake", "about": "Rude words."}');
  if why is not null then raise exception '5: the starting save was refused: %', why; end if;
  perform tests.become(other);
  report := report_profile(one, 'mask');
  perform tests.unbecome();
  perform tests.become(boss);
  got := admin_profile_reports();
  perform tests.unbecome();
  select p into item from jsonb_array_elements(got -> 'reports') r, jsonb_array_elements(r -> 'parts') p
    where (r ->> 'id')::bigint = report and p ->> 'part' = 'field:about';
  if item is null or item ->> 'label' is distinct from 'About' or item ->> 'words' is distinct from 'Rude words.' then raise exception '5: the report keeps %', got; end if;
  perform tests.become(boss);
  got := decide_profile_report(report, '[{"outcome": "takeDown", "note": "n"}]', array['field:about']);
  perform tests.unbecome();
  if got -> 'left' is distinct from '[]'::jsonb then raise exception '5: taking down answered %', got; end if;
  got := pg_temp.lines(other, one);
  if got is distinct from '{"place": "a lake"}'::jsonb then raise exception '5: after the take-down the page holds %', got; end if;
  perform tests.become(boss);
  got := admin_profile_reports();
  select (t ->> 'decision')::bigint into taken from jsonb_array_elements(got -> 'taken_down') t where t ->> 'character' = one::text and t ->> 'part' = 'field:about';
  if taken is not null then perform put_back_profile(taken, 'field:about'); end if;
  perform tests.unbecome();
  if taken is null then raise exception '5: the line is not listed as taken down: %', got; end if;
  got := pg_temp.lines(other, one);
  if got is distinct from '{"place": "a lake", "about": "Rude words."}'::jsonb then raise exception '5: put back, the page holds %', got; end if;

  -- 6. For staff's prompts.
  why := pg_temp.save(player, one, '', '{"place": "a lake", "about": "Likes mud."}');
  got := pg_temp.said(jsonb_build_array(one, bare));
  if why is not null or got is distinct from jsonb_build_object(one::text, '{"place": "a lake", "about": "Likes mud."}'::jsonb) then raise exception '6: characters_say answers % %', got, why; end if;
  begin
    perform tests.become(other);
    perform characters_say(jsonb_build_array(one));
    raise exception '6: authenticated called characters_say';
  exception when insufficient_privilege then null;
  end;
  perform tests.unbecome();
  begin
    perform tests.become_anon();
    perform characters_say(jsonb_build_array(one));
    raise exception '6: anon called characters_say';
  exception when insufficient_privilege then null;
  end;
  perform tests.unbecome();
  begin
    perform tests.become(player);
    if exists (select 1 from character_profile_fields) then raise exception '6: authenticated read the table'; end if;
  exception when insufficient_privilege then null;
  end;
  perform tests.unbecome();
  begin
    perform tests.become_anon();
    if exists (select 1 from character_profile_fields) then raise exception '6: anon read the table'; end if;
  exception when insufficient_privilege then null;
  end;
  perform tests.unbecome();
end $$;
