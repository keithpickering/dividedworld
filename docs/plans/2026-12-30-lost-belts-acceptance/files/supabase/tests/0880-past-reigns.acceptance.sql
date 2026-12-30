-- A lost belt looks lost (docs/plans/2026-12-30-lost-belts-plan.md, Task 1, spec 1 to 12 in the database). Each part has a belt of its own, so no part's reigns are another's.
-- A and B are the plan's two characters, C a third, and D plays A in spec 9 and 10 so that A's other belts are not on the shelf; every belt kind has the line "One at a time.".

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
declare hint text; msg text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics hint = pg_exception_hint;
  msg := sqlerrm;
  if hint is distinct from 'kayfabb.refusal' then return 'NOT A REFUSAL (' || coalesce(hint, 'no hint') || '): ' || msg; end if;
  return msg;
end $$;

-- An award as trophies_of lists it for its character.
create function pg_temp.item(of_character uuid, of_award uuid) returns jsonb language sql as $$
  select x from jsonb_array_elements(trophies_of(of_character, null, 100) -> 'awards') x where x ->> 'award' = of_award::text
$$;

-- The awards on a character's postbit and page, in order.
create function pg_temp.shelf(of_character uuid) returns text language sql as $$
  select coalesce(string_agg(x ->> 'award', ',' order by n), '') from jsonb_array_elements(profile_projection(of_character) -> 'trophies') with ordinality t(x, n)
$$;

create function pg_temp.saved(of_character uuid) returns text language sql security definer as $$
  select coalesce(string_agg(s.award::text, ',' order by s.position), '') from public.trophies_shown s where s.character = of_character
$$;

select tests.unbecome();
insert into settings (key, value) values ('cosmetics', '{"gear": {"wornMost": 3, "reach": 0.4}, "trophies": {"shownMost": 3}, "events": {"windowMinutes": 15, "dayMost": 4, "outcomes": {"line": 70, "gear": 20, "card": 10}, "gearRarity": {"common": 80}, "cardRarity": {"common": 80}}}')
  on conflict (key) do update set value = excluded.value;
insert into trophy_kinds (key, name, line, belt) select 'pr-belt-' || n, 'The Belt ' || n, 'One at a time.', true from generate_series(1, 9) n;
insert into trophy_kinds (key, name, line, belt) values ('pr-pet', 'Pet', 'A good one.', false);

do $$
declare
  ann uuid := tests.account('pr-ann'); bob uuid := tests.account('pr-bob'); cam uuid := tests.account('pr-cam'); dee uuid := tests.account('pr-dee'); boss uuid := tests.account('pr-boss');
  a uuid := tests.character(ann, 'Pr Ann'); b uuid := tests.character(bob, 'Pr Bob'); c uuid := tests.character(cam, 'Pr Cam'); d uuid := tests.character(dee, 'Pr Dee');
  one uuid; two uuid; three uuid; pet uuid; x jsonb; y jsonb; said text; lineage_ended timestamptz;
  low uuid := '00000000-0000-4000-8000-000000000001'; high uuid := '00000000-0000-4000-8000-000000000002';
  moment timestamptz := '2026-10-18T12:00:00Z';
begin
  insert into admins (account) values (boss);
  insert into character_profiles (character) values (a), (b), (c), (d);

  -- 1. A held belt.
  perform tests.become(boss);
  one := (award_trophy('pr-belt-1', a) ->> 'award')::uuid;
  x := pg_temp.item(a, one);
  if not (x ? 'ended') or x -> 'ended' is distinct from 'null'::jsonb or x -> 'held' is distinct from 'true'::jsonb then
    raise exception '1: a held belt has the key ended, null, and is held: %', x;
  end if;

  -- 2. Then the belt to B: A''s reign ends at B''s award, as belt_lineage says.
  two := (award_trophy('pr-belt-1', b) ->> 'award')::uuid;
  x := pg_temp.item(a, one);
  y := pg_temp.item(b, two);
  select (r ->> 'ended')::timestamptz into lineage_ended from jsonb_array_elements(belt_lineage('pr-belt-1') -> 'reigns') r where r ->> 'award' = one::text;
  if (x ->> 'ended')::timestamptz is distinct from (y ->> 'at')::timestamptz or (x ->> 'ended')::timestamptz is distinct from lineage_ended or x -> 'held' is distinct from 'false'::jsonb then
    raise exception '2: A''s reign ends at B''s award (%), as in the lineage (%): %', y ->> 'at', lineage_ended, x;
  end if;
  if not (y ? 'ended') or y -> 'ended' is distinct from 'null'::jsonb then raise exception '2: B''s reign has no end: %', y; end if;

  -- 3. A trophy that is no belt, also after another character is given it.
  pet := (award_trophy('pr-pet', a) ->> 'award')::uuid;
  x := pg_temp.item(a, pet);
  if not (x ? 'ended') or x -> 'ended' is distinct from 'null'::jsonb or x -> 'held' is distinct from 'null'::jsonb then raise exception '3: a trophy that is no belt has ended and held null: %', x; end if;
  perform award_trophy('pr-pet', b);
  x := pg_temp.item(a, pet);
  if not (x ? 'ended') or x -> 'ended' is distinct from 'null'::jsonb or x -> 'held' is distinct from 'null'::jsonb then raise exception '3: a trophy that is no belt has no reign to end: %', x; end if;

  -- 4. A, B, A in turn.
  one := (award_trophy('pr-belt-2', a) ->> 'award')::uuid;
  two := (award_trophy('pr-belt-2', b) ->> 'award')::uuid;
  three := (award_trophy('pr-belt-2', a) ->> 'award')::uuid;
  if (pg_temp.item(a, one) ->> 'ended')::timestamptz is distinct from (pg_temp.item(b, two) ->> 'at')::timestamptz or pg_temp.item(a, three) ->> 'ended' is not null
     or pg_temp.item(a, three) -> 'held' is distinct from 'true'::jsonb then
    raise exception '4: A''s first reign ends at B''s award and A''s second has no end: % then %', pg_temp.item(a, one), pg_temp.item(a, three);
  end if;

  -- 5. A is given the belt while A holds it.
  one := (award_trophy('pr-belt-3', a) ->> 'award')::uuid;
  two := (award_trophy('pr-belt-3', a) ->> 'award')::uuid;
  if (pg_temp.item(a, one) ->> 'ended')::timestamptz is distinct from (pg_temp.item(a, two) ->> 'at')::timestamptz or pg_temp.item(a, two) ->> 'ended' is not null then
    raise exception '5: the first award ends as the second begins: % then %', pg_temp.item(a, one), pg_temp.item(a, two);
  end if;

  -- 6. After an admin takes B''s award back.
  one := (award_trophy('pr-belt-4', a) ->> 'award')::uuid;
  two := (award_trophy('pr-belt-4', b) ->> 'award')::uuid;
  perform reverse_award(two);
  x := pg_temp.item(a, one);
  if x ->> 'ended' is not null or x -> 'held' is distinct from 'true'::jsonb then raise exception '6: with no later award A''s reign has no end again: %', x; end if;
  one := (award_trophy('pr-belt-5', a) ->> 'award')::uuid;
  two := (award_trophy('pr-belt-5', b) ->> 'award')::uuid;
  three := (award_trophy('pr-belt-5', c) ->> 'award')::uuid;
  perform reverse_award(two);
  if (pg_temp.item(a, one) ->> 'ended')::timestamptz is distinct from (pg_temp.item(c, three) ->> 'at')::timestamptz then
    raise exception '6: with a later award to C, A''s reign ends at it: %', pg_temp.item(a, one);
  end if;

  -- 7. Two awards of a belt at one instant: the lower id ends at that instant, and the other is held.
  perform tests.unbecome();
  insert into trophy_awards (id, trophy, character, by, at) values (high, 'pr-belt-6', b, 'admin', moment);
  insert into trophy_awards (id, trophy, character, by, at) values (low, 'pr-belt-6', a, 'admin', moment);
  perform tests.become(boss);
  x := pg_temp.item(a, low);
  y := pg_temp.item(b, high);
  if (x ->> 'ended')::timestamptz is distinct from moment or x -> 'held' is distinct from 'false'::jsonb or y ->> 'ended' is not null or y -> 'held' is distinct from 'true'::jsonb then
    raise exception '7: of two awards at one instant the lower id ends at it and the other is held: % and %', x, y;
  end if;

  -- 8. The words: an award''s own stay; the kind''s only while the reign has no end.
  one := (award_trophy('pr-belt-7', a, 'For the longest feud.') ->> 'award')::uuid;
  two := (award_trophy('pr-belt-7', b) ->> 'award')::uuid;
  three := (award_trophy('pr-belt-7', c) ->> 'award')::uuid;
  if pg_temp.item(a, one) ->> 'line' is distinct from 'For the longest feud.' then raise exception '8: a lost award keeps its own words: %', pg_temp.item(a, one); end if;
  if pg_temp.item(b, two) ->> 'line' is not null then raise exception '8: a lost award given with no words has none: %', pg_temp.item(b, two); end if;
  if pg_temp.item(c, three) ->> 'line' is distinct from 'One at a time.' then raise exception '8: a held award given with no words has the kind''s: %', pg_temp.item(c, three); end if;

  -- 9. A held belt in the saved choice, with a pet after it, then lost, then back.
  pet := (award_trophy('pr-pet', d) ->> 'award')::uuid;
  one := (award_trophy('pr-belt-8', d) ->> 'award')::uuid;
  perform tests.become_service();
  perform show_trophies(dee, d, array[one, pet]);
  perform tests.become(boss);
  two := (award_trophy('pr-belt-8', b) ->> 'award')::uuid;
  perform tests.become_service();
  if pg_temp.shelf(d) is distinct from pet::text then raise exception '9: a belt lost is left off the trophies, the pet alone (%): %', pet, profile_projection(d) -> 'trophies'; end if;
  perform tests.become(boss);
  if pg_temp.item(d, one) -> 'shown' is distinct from 'false'::jsonb or pg_temp.item(d, pet) -> 'shown' is distinct from 'true'::jsonb then
    raise exception '9: a lost belt is not shown and the pet is: % and %', pg_temp.item(d, one), pg_temp.item(d, pet);
  end if;
  perform reverse_award(two);
  if pg_temp.item(d, one) -> 'held' is distinct from 'true'::jsonb or pg_temp.item(d, one) -> 'shown' is distinct from 'true'::jsonb then raise exception '9: the belt given back is held and shown: %', pg_temp.item(d, one); end if;
  perform tests.become_service();
  if pg_temp.shelf(d) is distinct from one::text || ',' || pet::text then raise exception '9: the belt given back is on the trophies again: %', profile_projection(d) -> 'trophies'; end if;

  -- 10. A lost belt cannot be chosen, and the saved choice stays as it was.
  perform tests.become(boss);
  perform award_trophy('pr-belt-8', b);
  perform tests.become_service();
  said := pg_temp.refusal(format('select show_trophies(%L, %L, %L)', dee, d, array[one]));
  if said is distinct from 'a belt is shown only while it is held' then raise exception '10: a lost belt is refused in these words: %', coalesce(said, '(it was taken)'); end if;
  if pg_temp.saved(d) is distinct from one::text || ',' || pet::text then raise exception '10: a refusal leaves the saved choice as it was: %', pg_temp.saved(d); end if;

  -- 11. A lineage longer than a page: the oldest award still has its end.
  perform tests.unbecome();
  insert into trophy_awards (trophy, character, by, at)
    select 'pr-belt-9', case when n % 2 = 1 then a else b end, 'admin', moment + n * interval '1 hour' from generate_series(1, 30) n;
  select id into one from trophy_awards where trophy = 'pr-belt-9' order by at limit 1;
  perform tests.become(boss);
  if belt_lineage('pr-belt-9') -> 'more' is distinct from 'true'::jsonb then raise exception 'setup: 30 reigns are more than a page of the lineage'; end if;
  if (pg_temp.item(a, one) ->> 'ended')::timestamptz is distinct from moment + interval '2 hours' then raise exception '11: the oldest of 30 reigns still has its end: %', pg_temp.item(a, one); end if;
  perform tests.unbecome();

  -- 12. No player may execute reign_end.
  if to_regprocedure('public.reign_end(public.trophy_awards)') is null then raise exception '12: there is no reign_end to close to players'; end if;
  if has_function_privilege('anon', to_regprocedure('public.reign_end(public.trophy_awards)'), 'execute')
     or has_function_privilege('authenticated', to_regprocedure('public.reign_end(public.trophy_awards)'), 'execute') then
    raise exception '12: a player may execute reign_end';
  end if;
end $$;
