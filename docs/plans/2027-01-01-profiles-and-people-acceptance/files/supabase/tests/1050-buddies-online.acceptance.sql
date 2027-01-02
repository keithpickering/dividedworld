-- Acceptance for Task 8 of docs/plans/2027-01-01-profiles-and-people-plan.md, cases 1 to 5: buddies_online.
-- Each answer about who is listed is also held against the index's own box (presence_box('index')) in the same state. Buddies are added
-- with Task 7's add_buddy. Not asserted, as the Spec leaves it: the refusal's words (only that another's character and an unknown id are
-- refused in the same ones); a caller's own character that is retired or waiting.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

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

create function pg_temp.online(label text, who uuid, through uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(who);
  begin
    got := buddies_online(through);
  exception when others then
    raise exception '%: buddies_online was refused: %', label, sqlerrm;
  end;
  perform tests.unbecome();
  return got;
end $$;

-- The ids of an answer, in its order; and the ids the index's box names.
create function pg_temp.ids(answer jsonb) returns uuid[] language sql as $$
  select coalesce(array_agg((e ->> 'id')::uuid order by i), '{}') from jsonb_array_elements(coalesce(nullif(answer, 'null'::jsonb), '[]'::jsonb)) with ordinality x(e, i)
$$;
create function pg_temp.box(who uuid) returns uuid[] language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(who);
  got := presence_box('index', null);
  perform tests.unbecome();
  return pg_temp.ids(got -> 'names');
end $$;

-- A character's own heartbeat on the index, then its last poll moved `ago` into the past.
create function pg_temp.seen(c uuid, ago interval) returns void language plpgsql as $$
declare who uuid := (select owner from characters where id = c);
begin
  perform tests.become(who);
  perform here('index', null, c);
  perform tests.unbecome();
  update presence set seen_at = now() - ago, online_since = now() - ago, place_since = now() - ago where "character" = c;
end $$;

create function pg_temp.entry(c uuid, is_staff boolean default false) returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'name', name, 'staff', is_staff) from characters where id = c
$$;
create function pg_temp.persona(k text, name text) returns uuid language sql as $$
  insert into characters (name, staff, staff_kind, debuted_at) values (name, k, 'persona', now() - interval '10 days') returning id
$$;
create function pg_temp.session(k text) returns void language sql as $$
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, k, now() - interval '10 minutes', now() + interval '1 hour')
$$;

do $$
declare
  ann uuid := tests.account('bo-ann');
  bob uuid := tests.account('bo-bob');
  others uuid := tests.account('bo-others');
  gone uuid := tests.account('bo-gone');
  a uuid := tests.character(ann, 'Bo Anvil');
  lone uuid := tests.character(ann, 'Bo Lone');
  mixed uuid := tests.character(ann, 'Bo Mixed');
  staffed uuid := tests.character(ann, 'Bo Staffed');
  b uuid := tests.character(bob, 'Bo Bob');
  near_ uuid := tests.character(others, 'Bo Near');
  late uuid := tests.character(others, 'Bo Late');
  hid uuid := tests.character(others, 'Bo Hidden');
  never uuid := tests.character(others, 'Bo Never');
  stranger uuid := tests.character(others, 'Bo Stranger');
  retired uuid := tests.character(gone, 'Bo Retired');
  pounded uuid := tests.character(gone, 'Bo Pounded');
  on_duty uuid := pg_temp.persona('bo-on', 'Bo Zulu');
  off_duty uuid := pg_temp.persona('bo-off', 'Bo Off');
  benched uuid := pg_temp.persona('bo-bench', 'Bo Bench');
  posted uuid := pg_temp.persona('bo-posted', 'Bo Posted');
  away jsonb;
  hidden_ jsonb;
  got jsonb;
  said text;
  unknown_said text;
  x uuid;
begin
  -- ---- 1. Who ----
  foreach x in array array[near_, late, hid, never] loop
    perform pg_temp.run('1', ann, format('select add_buddy(%L, %L)', a, x));
  end loop;
  perform pg_temp.seen(near_, interval '1 minute');
  perform pg_temp.seen(late, interval '6 minutes');
  perform pg_temp.seen(hid, interval '1 minute');
  insert into presence_hidden ("character") values (hid);
  perform pg_temp.seen(stranger, interval '1 minute');
  got := pg_temp.online('1', ann, a);
  perform pg_temp.expect(got = jsonb_build_array(pg_temp.entry(near_)), '1. of four buddies only the one seen a minute ago, and no one who is no buddy: ' || coalesce(got::text, 'null'));

  -- ---- 5. Nothing told ----
  hidden_ := got;
  delete from presence_hidden where "character" = hid;
  update presence set seen_at = now() - interval '6 minutes' where "character" = hid;
  away := pg_temp.online('5', ann, a);
  perform pg_temp.expect(away = hidden_, '5. the answer for a hidden buddy differs from the answer for one that is away: ' || hidden_::text || ' against ' || away::text);
  perform pg_temp.expect((select bool_and((select array_agg(k order by k) from jsonb_object_keys(e) k) = array['id', 'name', 'staff']) from jsonb_array_elements(got) e), '5. a key other than id, name and staff: ' || got::text);

  -- ---- 2. As the box ----
  foreach x in array array[near_, retired, pounded] loop
    perform pg_temp.run('2', ann, format('select add_buddy(%L, %L)', mixed, x));
  end loop;
  perform pg_temp.seen(retired, interval '1 minute');
  perform pg_temp.seen(pounded, interval '1 minute');
  update characters set retired_at = now() where id = retired;
  insert into pound_stays ("character", owner, class_key, act) values (pounded, gone, 'alpha', tests.post(pounded, tests.thread('Bo pound')));
  got := pg_temp.online('2', ann, mixed);
  perform pg_temp.expect(pg_temp.ids(got) = array[near_], '2. a retired buddy, or one in the Pound, is listed: ' || coalesce(got::text, 'null'));

  foreach x in array array[on_duty, off_duty, benched, posted] loop
    perform pg_temp.run('2', ann, format('select add_buddy(%L, %L)', staffed, x));
  end loop;
  perform pg_temp.run('2', ann, format('select add_buddy(%L, %L)', staffed, near_));
  perform pg_temp.session('bo-on');
  perform pg_temp.session('bo-bench');
  insert into staff_offices (staff, office, cause) values ('bo-bench', 'benched', 'admin');
  -- A persona that posted a minute ago and is in no session: a thread's box would list it, the index's does not.
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(posted, tests.thread('Bo posted'), 'A word.', now() - interval '1 minute');
  perform set_config('kayfabb.staff_writer', '', true);
  got := pg_temp.online('2', ann, staffed);
  perform pg_temp.expect(pg_temp.box(ann) @> array[on_duty] and not pg_temp.box(ann) && array[off_duty, benched, posted], '2. the index''s box is not as this case sets it up: ' || pg_temp.box(ann)::text);
  -- By name: 'Bo Near' before 'Bo Zulu'.
  perform pg_temp.expect(got = jsonb_build_array(pg_temp.entry(near_), pg_temp.entry(on_duty, true)), '2. personas are listed as the index''s box lists them, marked staff, and all by name: ' || coalesce(got::text, 'null'));

  update settings set value = '1' where key = 'presenceNames';
  perform pg_temp.seen(b, interval '3 minutes');
  perform pg_temp.run('2', ann, format('select add_buddy(%L, %L)', lone, near_));
  perform pg_temp.expect(not pg_temp.box(ann) @> array[near_], '2. the box of one name still shows the later player');
  got := pg_temp.online('2', ann, lone);
  perform pg_temp.expect(pg_temp.ids(got) = array[near_], '2. a buddy past the box''s presenceNames is not listed: ' || coalesce(got::text, 'null'));

  -- ---- 3. None ----
  update presence set seen_at = now() - interval '6 minutes' where "character" = near_;
  got := pg_temp.online('3', ann, lone);
  perform pg_temp.expect(got = '[]'::jsonb, '3. with buddies and none online the answer is not []: ' || coalesce(got::text, 'null'));
  got := pg_temp.online('3', bob, b);
  perform pg_temp.expect(coalesce(got, 'null'::jsonb) = 'null'::jsonb, '3. with no buddies the answer is not null: ' || got::text);
  perform pg_temp.run('3', ann, format('select remove_buddy(%L, %L)', lone, near_));
  got := pg_temp.online('3', ann, lone);
  perform pg_temp.expect(coalesce(got, 'null'::jsonb) = 'null'::jsonb, '3. with every buddy removed the answer is not null: ' || got::text);

  -- ---- 4. Whose ----
  said := pg_temp.refusal(bob, format('select buddies_online(%L)', a));
  unknown_said := pg_temp.refusal(bob, format('select buddies_online(%L)', gen_random_uuid()));
  perform pg_temp.expect(said is not null, '4. another player''s character is not refused');
  perform pg_temp.expect(said is not distinct from unknown_said, '4. another''s character and an unknown id are refused in different words: ' || coalesce(said, 'none') || ' / ' || coalesce(unknown_said, 'let through'));
  perform pg_temp.expect(pg_temp.refusal(null, format('select buddies_online(%L)', a)) is not null, '4. a visitor with no session is answered');
end $$;
