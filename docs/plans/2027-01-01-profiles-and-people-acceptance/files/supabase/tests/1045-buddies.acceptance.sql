-- Acceptance for Task 7 of docs/plans/2027-01-01-profiles-and-people-plan.md, cases 1 to 6: a character's buddy list in the database.
-- Read as a player reads it (profile_page's `buddies` and `buddy_of`); the Alerts are read from their table. The refusals' words are the
-- plan's, asserted whole in case 3; case 2 asserts only that the call is refused and changes nothing.
-- Not asserted, as the Spec leaves it: that the Alert carries no Act; an Alert for the other direction of a pair.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- A call that must be let through, made as `who`.
create function pg_temp.run(label text, who uuid, stmt text) returns void language plpgsql as $$
begin
  perform tests.become(who);
  begin
    execute stmt;
  exception when others then
    raise exception '%: % was refused: %', label, stmt, sqlerrm;
  end;
  perform tests.unbecome();
end $$;

-- What a call was refused with, made as `who` (null: a visitor with no session); null where it was let through.
create function pg_temp.refusal(who uuid, stmt text) returns text language plpgsql as $$
declare said text;
begin
  if who is null then perform tests.become_anon(); else perform tests.become(who); end if;
  begin
    execute stmt;
  exception when others then
    said := sqlerrm;
  end;
  perform tests.unbecome();
  return said;
end $$;

create function pg_temp.page(who uuid, of_character uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(who);
  got := profile_page(of_character);
  perform tests.unbecome();
  return got;
end $$;

create function pg_temp.entry(c uuid) returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'name', name) from characters where id = c
$$;
create function pg_temp.alerts_of(who uuid) returns bigint language sql as $$
  select count(*) from alerts where account = who and kind = 'buddy'
$$;

do $$
declare
  ann uuid := tests.account('bd-ann');
  bob uuid := tests.account('bd-bob');
  carl uuid := tests.account('bd-carl');
  herd uuid := tests.account('bd-herd');
  a uuid := tests.character(ann, 'Bd Anvil');
  a2 uuid := tests.character(ann, 'Bd Second');
  a3 uuid := tests.character(ann, 'Bd Third');
  full_ uuid := tests.character(ann, 'Bd Full');
  b uuid := tests.character(bob, 'Bd Zed');
  c uuid := tests.character(carl, 'Bd Amy');
  waiting uuid := tests.waiting(carl, 'Bd Waiting');
  retired uuid := tests.character(carl, 'Bd Retired');
  pounded uuid := tests.character(carl, 'Bd Pounded');
  persona uuid;
  anon_ uuid;
  dev uuid;
  agency uuid;
  many uuid[] := '{}';
  spare uuid;
  had bigint;
  said text;
  i integer;
begin
  -- ---- 1. Added and removed ----
  perform pg_temp.expect((pg_temp.page(ann, a) -> 'buddies') = '[]'::jsonb, '1. profile_page lists no empty `buddies` for a character with none: ' || coalesce((pg_temp.page(ann, a) -> 'buddies')::text, 'no such key'));
  perform pg_temp.run('1', ann, format('select add_buddy(%L, %L)', a, b));
  perform pg_temp.expect((pg_temp.page(ann, a) -> 'buddies') = jsonb_build_array(pg_temp.entry(b)), '1. after one add, the list is the buddy''s id and name: ' || coalesce((pg_temp.page(ann, a) -> 'buddies')::text, 'none'));
  perform pg_temp.expect((pg_temp.page(bob, b) -> 'buddies') = '[]'::jsonb, '1. the buddy''s own list is not empty');

  -- 4, read here while b has been added once and no more.
  perform pg_temp.expect(pg_temp.alerts_of(bob) = 1, '4. the added character''s player has ' || pg_temp.alerts_of(bob) || ' buddy Alerts, not one');
  perform pg_temp.expect(exists (select 1 from alerts x where x.account = bob and x.kind = 'buddy' and x."character" = b and x.sub = a::text), '4. the Alert is about the character added, its sub the adder''s id');
  perform pg_temp.expect(pg_temp.alerts_of(ann) = 0, '4. the adder''s player has a buddy Alert');

  perform pg_temp.run('1', ann, format('select add_buddy(%L, %L)', a, b));
  perform pg_temp.expect((pg_temp.page(ann, a) -> 'buddies') = jsonb_build_array(pg_temp.entry(b)), '1. a second add changes the list');
  perform pg_temp.expect(pg_temp.alerts_of(bob) = 1, '4. a second add made another Alert');
  perform pg_temp.run('1', ann, format('select add_buddy(%L, %L)', a, c));
  perform pg_temp.expect((pg_temp.page(ann, a) -> 'buddies') = jsonb_build_array(pg_temp.entry(c), pg_temp.entry(b)), '1. two buddies are listed by name: ' || (pg_temp.page(ann, a) -> 'buddies')::text);

  -- ---- 2. Whose ----
  perform pg_temp.expect(pg_temp.refusal(bob, format('select add_buddy(%L, %L)', a, a2)) is not null, '2. a player added a buddy to a character they do not play');
  perform pg_temp.expect(pg_temp.refusal(bob, format('select remove_buddy(%L, %L)', a, b)) is not null, '2. a player removed a buddy of a character they do not play');
  perform pg_temp.expect(pg_temp.refusal(null, format('select add_buddy(%L, %L)', a, a2)) is not null, '2. a visitor with no session added a buddy');
  perform pg_temp.expect(pg_temp.refusal(null, format('select remove_buddy(%L, %L)', a, b)) is not null, '2. a visitor with no session removed a buddy');
  perform pg_temp.expect((pg_temp.page(ann, a) -> 'buddies') = jsonb_build_array(pg_temp.entry(c), pg_temp.entry(b)), '2. a refused call changed the list');
  perform pg_temp.expect((pg_temp.page(ann, a2) -> 'buddies') = '[]'::jsonb, '2. one of the caller''s characters has another''s list');

  -- ---- 5. Mine alone ----
  perform pg_temp.expect((pg_temp.page(ann, b) -> 'buddy_of') = jsonb_build_array(a), '5. `buddy_of` on the buddy''s profile, for the adder''s player: ' || coalesce((pg_temp.page(ann, b) -> 'buddy_of')::text, 'no such key'));
  perform pg_temp.expect((pg_temp.page(bob, b) -> 'buddy_of') = '[]'::jsonb, '5. `buddy_of` tells the buddy''s own player');
  perform pg_temp.expect((pg_temp.page(carl, b) -> 'buddy_of') = '[]'::jsonb, '5. `buddy_of` tells another player');
  perform pg_temp.expect((pg_temp.page(herd, b) -> 'buddy_of') = '[]'::jsonb, '5. `buddy_of` tells a player with no character');

  -- ---- 1, removed ----
  perform pg_temp.run('1', ann, format('select remove_buddy(%L, %L)', a, b));
  perform pg_temp.run('1', ann, format('select remove_buddy(%L, %L)', a, b));
  perform pg_temp.expect((pg_temp.page(ann, a) -> 'buddies') = jsonb_build_array(pg_temp.entry(c)), '1. removed twice over, the one buddy is gone and the other stays: ' || (pg_temp.page(ann, a) -> 'buddies')::text);
  perform pg_temp.expect((pg_temp.page(ann, b) -> 'buddy_of') = '[]'::jsonb, '5. `buddy_of` still names a character that removed this one');
  perform pg_temp.run('1', ann, format('select remove_buddy(%L, %L)', a, c));
  perform pg_temp.expect((pg_temp.page(ann, a) -> 'buddies') = '[]'::jsonb, '1. after every removal the list is empty');
  perform pg_temp.run('1', ann, format('select remove_buddy(%L, %L)', a, a3));
  perform pg_temp.expect((pg_temp.page(ann, a) -> 'buddies') = '[]'::jsonb, '1. removing one that was never there changes nothing');

  -- ---- 4. The Alert ----
  perform pg_temp.expect(pg_temp.alerts_of(bob) = 1, '4. a removal made an Alert, or took one');
  perform pg_temp.run('4', ann, format('select add_buddy(%L, %L)', a, b));
  perform pg_temp.expect((pg_temp.page(ann, a) -> 'buddies') = jsonb_build_array(pg_temp.entry(b)), '4. a removed buddy does not come back');
  perform pg_temp.expect(pg_temp.alerts_of(bob) = 1, '4. adding again after a removal made another Alert');
  had := (select count(*) from alerts where kind = 'buddy');
  perform pg_temp.run('4', ann, format('select add_buddy(%L, %L)', a, a2));
  perform pg_temp.expect((pg_temp.page(ann, a) -> 'buddies') = jsonb_build_array(pg_temp.entry(a2), pg_temp.entry(b)), '4. adding one''s own other character is not answered as any add is');
  perform pg_temp.expect((select count(*) from alerts where kind = 'buddy') = had, '4. adding one''s own other character made an Alert');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Bd Persona', 'bd-persona', 'persona', now() - interval '1 day') returning id into persona;
  perform pg_temp.run('3', ann, format('select add_buddy(%L, %L)', a3, persona));
  perform pg_temp.expect((select count(*) from alerts where kind = 'buddy') = had, '4. adding a persona made an Alert');

  -- ---- 3. Refused, and what can be added ----
  anon_ := stand_in();
  if anon_ is null then
    insert into characters (name, staff, staff_kind, debuted_at) values ('Bd Anon', 'bd-anon', 'anonymous', now()) returning id into anon_;
  end if;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Bd Dev', 'bd-dev', 'developer', now()) returning id into dev;
  select id into agency from characters where staff_kind = 'agency';
  if agency is null then
    insert into characters (name, staff, staff_kind, debuted_at) values ('Bd Agency', 'bd-agency', 'agency', now()) returning id into agency;
  end if;

  said := pg_temp.refusal(ann, format('select add_buddy(%L, %L)', a, a));
  perform pg_temp.expect(said = 'a character cannot be its own buddy', '3. itself: ' || coalesce(said, 'let through'));
  said := pg_temp.refusal(ann, format('select add_buddy(%L, %L)', a, gen_random_uuid()));
  perform pg_temp.expect(said = 'there is no such character', '3. an unknown id: ' || coalesce(said, 'let through'));
  said := pg_temp.refusal(ann, format('select add_buddy(%L, %L)', a, waiting));
  perform pg_temp.expect(said = 'there is no such character', '3. one waiting to debut: ' || coalesce(said, 'let through'));
  said := pg_temp.refusal(ann, format('select add_buddy(%L, %L)', a, anon_));
  perform pg_temp.expect(said = 'there is no such character', '3. the stand-in: ' || coalesce(said, 'let through'));
  said := pg_temp.refusal(ann, format('select add_buddy(%L, %L)', a, dev));
  perform pg_temp.expect(said = 'there is no such character', '3. the developer: ' || coalesce(said, 'let through'));
  said := pg_temp.refusal(ann, format('select add_buddy(%L, %L)', a, agency));
  perform pg_temp.expect(said = 'there is no such character', '3. the agency: ' || coalesce(said, 'let through'));

  update characters set retired_at = now() where id = retired;
  insert into pound_stays ("character", owner, class_key, act) values (pounded, carl, 'alpha', tests.post(pounded, tests.thread('Bd pound')));
  perform pg_temp.run('3, a retired character', ann, format('select add_buddy(%L, %L)', a3, retired));
  perform pg_temp.run('3, a character in the Pound', ann, format('select add_buddy(%L, %L)', a3, pounded));
  perform pg_temp.expect(jsonb_array_length(pg_temp.page(ann, a3) -> 'buddies') = 3, '3. a persona, a retired character and one in the Pound are all added: ' || (pg_temp.page(ann, a3) -> 'buddies')::text);

  for i in 1..50 loop
    many := many || tests.character(tests.account('bd-herd-' || i), 'Bd Herd ' || lpad(i::text, 2, '0'));
  end loop;
  spare := tests.character(tests.account('bd-spare'), 'Bd Spare');
  for i in 1..50 loop
    perform pg_temp.run('3, buddy ' || i, ann, format('select add_buddy(%L, %L)', full_, many[i]));
  end loop;
  said := pg_temp.refusal(ann, format('select add_buddy(%L, %L)', full_, spare));
  perform pg_temp.expect(said = 'Bd Full has 50 buddies, the most a character can have. Remove one first.', '3. a 51st: ' || coalesce(said, 'let through'));
  perform pg_temp.expect(jsonb_array_length(pg_temp.page(ann, full_) -> 'buddies') = 50, '3. a full list holds 50');
  perform pg_temp.run('3', ann, format('select remove_buddy(%L, %L)', full_, many[7]));
  perform pg_temp.run('3, the 51st after one is removed', ann, format('select add_buddy(%L, %L)', full_, spare));
  perform pg_temp.expect((pg_temp.page(ann, full_) -> 'buddies') @> jsonb_build_array(pg_temp.entry(spare)) and jsonb_array_length(pg_temp.page(ann, full_) -> 'buddies') = 50, '3. after one is removed the 51st is taken');

  -- ---- 6. With the mask ----
  said := (pg_temp.page(carl, a) -> 'buddies')::text;
  update characters set owner = carl where id = a;
  perform pg_temp.expect((pg_temp.page(carl, a) -> 'buddies')::text = said and (pg_temp.page(ann, a) -> 'buddies')::text = said, '6. the list changed with the character''s owner');
end $$;
