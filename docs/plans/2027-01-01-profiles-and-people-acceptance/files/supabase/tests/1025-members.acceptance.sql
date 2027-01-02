-- Acceptance for Task 2 of docs/plans/2027-01-01-profiles-and-people-plan.md: cases 1 to 8, the database. profile_page's last_active, members_page and
-- member_count().
-- Not asserted, because the Spec leaves it undecided: the keys of a row beyond those read here, a row's staff and group, whether last_active of a card
-- played under a veil or by a staff character differs, the page number and sort a page past the end answers, and what a null argument does.
-- Names are plain words with no look-alike letters between them, so that "by name" does not turn on how a name's key folds them.

create function pg_temp.profile(reader uuid, of_character uuid) returns jsonb language plpgsql as $$
declare x jsonb;
begin
  perform tests.become(reader);
  x := profile_page(of_character);
  perform tests.unbecome();
  return x;
end $$;

-- profile_page's last_active as a time; raises where the answer has no such key.
create function pg_temp.active(reader uuid, of_character uuid) returns timestamptz language plpgsql as $$
declare x jsonb := pg_temp.profile(reader, of_character);
begin
  if not (x ? 'last_active') then raise exception '1: profile_page has no last_active'; end if;
  return (x ->> 'last_active')::timestamptz;
end $$;

create function pg_temp.page(reader uuid, sort text, page integer) returns jsonb language plpgsql as $$
declare x jsonb;
begin
  perform tests.become(reader);
  x := members_page(sort, page);
  perform tests.unbecome();
  return x;
end $$;

-- Every row of an order, page after page, in order.
create function pg_temp.all_rows(reader uuid, sort text) returns jsonb language plpgsql as $$
declare out jsonb := '[]'; got jsonb; n integer;
begin
  for n in 1..20 loop
    got := pg_temp.page(reader, sort, n) -> 'rows';
    exit when got is null or jsonb_array_length(got) = 0;
    out := out || got;
  end loop;
  return out;
end $$;

-- The names of the rows that begin with `prefix`, in the rows' order.
create function pg_temp.names(rows jsonb, prefix text) returns text language sql as $$
  select coalesce(string_agg(r ->> 'name', ', ' order by n), '') from jsonb_array_elements(rows) with ordinality t(r, n) where r ->> 'name' like prefix || '%'
$$;

create function pg_temp.row_of(rows jsonb, of_character uuid) returns jsonb language sql as $$
  select r from jsonb_array_elements(rows) r where r ->> 'id' = of_character::text
$$;

do $$
declare
  viewer uuid := tests.account('mb-viewer');
  acc uuid; p uuid; s uuid; c uuid; q uuid; veiled uuid; hand uuid; caster uuid; t uuid; t2 uuid; post uuid; other uuid; poll uuid; play uuid; stand uuid;
  base timestamptz := date_trunc('second', now()) - interval '10 days';
  x jsonb; y jsonb; rows jsonb; r jsonb; got timestamptz; total integer; seen uuid[]; i integer;
  retired uuid; banned uuid; pounded uuid; persona uuid; player uuid; waiting uuid; agency uuid; developer uuid; inf uuid;
  a uuid; b uuid; hidden uuid; one uuid;
begin
  select c0.id into stand from characters c0 where c0.staff_kind = 'anonymous';
  if stand is null then
    insert into characters (name, staff, staff_kind, debuted_at) values ('Anonymous', 'anonymous', 'anonymous', now()) returning characters.id into stand;
    insert into character_profiles (character, title, signature) values (stand, 'Could be anyone.', '');
  end if;

  -- 1. Last active: a post, a spun thread and a card play each move it.
  p := tests.character(tests.account('mb-p'), 'La Poster');
  s := tests.character(tests.account('mb-s'), 'La Spinner');
  c := tests.character(tests.account('mb-c'), 'La Carder');
  acc := tests.account('mb-q'); q := tests.character(acc, 'La Quiet');
  t := tests.thread('La thread');
  post := tests.post(p, t, 'First.', base);
  insert into threads (board, title, origin_act_id) select bd.id, 'La spun', post from boards bd where bd.slug = 'general' returning id into t2;
  perform tests.act(s, 'spin', t2, '{"title": "La spun", "body": "Spun."}', post, base + interval '1 hour');
  perform tests.act(c, 'card', t, '{"card": "sweetie", "message": "", "layer": 1}', post, base + interval '2 hours');
  got := pg_temp.active(viewer, p);
  if got is distinct from base then raise exception '1: a post''s time is last_active (%): %', base, got; end if;
  got := pg_temp.active(viewer, s);
  if got is distinct from base + interval '1 hour' then raise exception '1: a spun thread''s time is last_active: %', got; end if;
  got := pg_temp.active(viewer, c);
  if got is distinct from base + interval '2 hours' then raise exception '1: a card play''s time is last_active: %', got; end if;
  -- The newest of the three, on one character.
  perform tests.post(p, t, 'Second.', base + interval '3 hours');
  insert into threads (board, title, origin_act_id) select bd.id, 'La spun 2', post from boards bd where bd.slug = 'general' returning id into t2;
  perform tests.act(p, 'spin', t2, '{"title": "La spun 2", "body": "Spun."}', post, base + interval '5 hours');
  perform tests.act(p, 'card', t, '{"card": "sweetie", "message": "", "layer": 2}', post, base + interval '4 hours');
  got := pg_temp.active(viewer, p);
  if got is distinct from base + interval '5 hours' then raise exception '1: the newest of a character''s posts, spins and cards: %', got; end if;
  -- None of these moves it: an edit, a reaction, a ballot, a card a trap laid.
  other := tests.post(q, t, 'Quiet has posted nothing newer.', base + interval '1 minute');
  poll := tests.act(p, 'poll', t, jsonb_build_object('question', 'La', 'options', '["a", "b"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', to_char(now() + interval '1 day', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')), post, base + interval '30 minutes');
  perform tests.act(q, 'edit', t, '{"body": "Edited."}', other, base + interval '6 hours');
  perform tests.act(q, 'ballot', t, '{"picks": [0]}', poll, base + interval '7 hours');
  perform tests.act(q, 'card', t, jsonb_build_object('card', 'sweetie', 'layer', 3, 'message', '', 'spring', gen_random_uuid()::text), post, base + interval '8 hours');
  perform tests.become(acc);
  perform react(post, q, 'up');
  perform tests.unbecome();
  got := pg_temp.active(viewer, q);
  if got is distinct from base + interval '1 minute' then raise exception '1: an edit, a reaction, a ballot and a sprung card do not move last_active (%): %', base + interval '1 minute', got; end if;
  -- Null for a character that did none of them.
  hand := tests.character(tests.account('mb-n'), 'La Nothing');
  perform tests.act(hand, 'ballot', t, '{"picks": [1]}', poll, base + interval '7 hours');
  if pg_temp.profile(viewer, hand) -> 'last_active' is distinct from 'null'::jsonb then raise exception '1: last_active is null for a character that posted, spun and played nothing: %', pg_temp.profile(viewer, hand) -> 'last_active'; end if;

  -- 2. Veiled: under a live author veil the newest post does not count, and the stand-in's is at least its time.
  veiled := tests.character(tests.account('mb-v'), 'La Veiled');
  caster := tests.character(tests.account('mb-k'), 'La Caster');
  perform tests.post(veiled, t, 'Before.', base + interval '1 day');
  hidden := tests.post(veiled, t, 'Under the veil.', base + interval '2 days');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('mbveil', 'Mb Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  play := tests.act(caster, 'card', t, jsonb_build_object('card', 'mbveil', 'message', '', 'config', '{}'::jsonb, 'layer', 4, 'ends', now() + interval '1 day'), hidden, base + interval '2 days');
  insert into post_veils (play, post, veil, author, ends_at) values (play, hidden, 'author', veiled, now() + interval '1 day');
  got := pg_temp.active(viewer, veiled);
  if got is distinct from base + interval '1 day' then raise exception '2: under the veil it is the time of the post before (%): %', base + interval '1 day', got; end if;
  got := pg_temp.active(viewer, stand);
  if got is null or got < base + interval '2 days' then raise exception '2: the stand-in''s last_active is at least the veiled post''s time: %', got; end if;

  -- 3. Who is a member.
  player := tests.character(tests.account('mb-m1'), 'Who Player');
  retired := tests.character(tests.account('mb-m2'), 'Who Retired');
  banned := tests.character(tests.account('mb-m3'), 'Who Banned');
  acc := tests.account('mb-m4'); pounded := tests.character(acc, 'Who Pounded');
  waiting := tests.waiting(tests.account('mb-m5'), 'Who Waiting');
  update characters set retired_at = now() where id = retired;
  other := tests.post(banned, t, 'A post that earned it.');
  perform set_config('kayfabb.warn_writer', 'on', true);
  inf := tests.act(null, 'infraction', t, jsonb_build_object('character', banned, 'band', 'minor', 'points', 2, 'rule_number', null,
    'board', (select board from threads where id = t), 'about_act', other, 'visit_act', null, 'staff', 'mb-boss', 'expires_at', now() + interval '14 days'));
  perform tests.act(null, 'ban', t, jsonb_build_object('character', banned, 'days', 1, 'until', now() + interval '1 day', 'infraction_act', inf, 'season', 1));
  perform set_config('kayfabb.warn_writer', '', true);
  perform tests.become(acc);
  perform give_up(pounded);
  perform tests.unbecome();
  insert into characters (name, staff, staff_kind, debuted_at) values ('Who Persona', 'who-mod', 'persona', now()) returning id into persona;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Who Developer', 'developer', 'developer', now()) returning id into developer;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Who Agency', 'who-agency', 'agency', now()) returning id into agency;
  rows := pg_temp.all_rows(viewer, 'name');
  if pg_temp.names(rows, 'Who ') is distinct from 'Who Banned, Who Persona, Who Player, Who Pounded, Who Retired' then
    raise exception '3: a player character, retired, banned, in the Pound and a debuted persona are members; not one waiting, the agency or the developer: %', pg_temp.names(rows, 'Who ');
  end if;
  if pg_temp.row_of(rows, stand) is not null then raise exception '3: the stand-in is no member'; end if;
  if pg_temp.row_of(rows, pounded) -> 'in_pound' is distinct from 'true'::jsonb then raise exception '3: the character in the Pound has in_pound true: %', pg_temp.row_of(rows, pounded); end if;
  if pg_temp.row_of(rows, player) -> 'in_pound' is distinct from 'false'::jsonb then raise exception '3: a character not in the Pound has in_pound false: %', pg_temp.row_of(rows, player); end if;
  select count(*) into total from characters k where k.debuted_at is not null and coalesce(k.staff_kind, '') not in ('developer', 'anonymous', 'agency');
  perform tests.become(viewer);
  i := member_count();
  perform tests.unbecome();
  x := pg_temp.page(viewer, 'name', 1);
  if i is distinct from total or (x ->> 'total')::integer is distinct from total or jsonb_array_length(rows) <> total then
    raise exception '3: member_count() (%), members_page''s total (%) and its rows (%) agree on the % members', i, x ->> 'total', jsonb_array_length(rows), total;
  end if;

  -- 4. The orders.
  perform tests.character(tests.account('mb-o1'), 'po delta');
  perform tests.character(tests.account('mb-o2'), 'Po bravo');
  perform tests.character(tests.account('mb-o3'), 'po Charlie');
  perform tests.character(tests.account('mb-o4'), 'Po Able');
  x := pg_temp.page(viewer, 'name', 1);
  if x ->> 'sort' is distinct from 'name' then raise exception '4: the name order answers sort "name": %', x ->> 'sort'; end if;
  rows := pg_temp.all_rows(viewer, 'name');
  if (select string_agg(lower(e ->> 'name'), ', ' order by n) from jsonb_array_elements(rows) with ordinality z(e, n) where e ->> 'name' ilike 'po %')
     is distinct from 'po able, po bravo, po charlie, po delta' then
    raise exception '4: by name whatever the letters'' case: %', (select string_agg(e ->> 'name', ', ' order by n) from jsonb_array_elements(rows) with ordinality z(e, n) where e ->> 'name' ilike 'po %');
  end if;
  -- Newest month first; within a month by name, whichever debuted first (the middle name last of the three, so that neither finer order is by name).
  perform tests.character(tests.account('mb-j1'), 'Jn Mango', at => '2020-03-01T08:00:00Z');
  perform tests.character(tests.account('mb-j2'), 'Jn Apple', at => '2020-03-12T08:00:00Z');
  perform tests.character(tests.account('mb-j3'), 'Jn Fig', at => '2020-03-25T08:00:00Z');
  perform tests.character(tests.account('mb-j4'), 'Jn Zest', at => '2020-05-02T08:00:00Z');
  perform tests.character(tests.account('mb-j5'), 'Jn Berry', at => '2019-11-30T08:00:00Z');
  x := pg_temp.page(viewer, 'joined', 1);
  if x ->> 'sort' is distinct from 'joined' then raise exception '4: the joined order answers sort "joined": %', x ->> 'sort'; end if;
  rows := pg_temp.all_rows(viewer, 'joined');
  if pg_temp.names(rows, 'Jn ') is distinct from 'Jn Zest, Jn Apple, Jn Fig, Jn Mango, Jn Berry' then
    raise exception '4: newest month first, and one month''s by name: %', pg_temp.names(rows, 'Jn ');
  end if;
  -- Most posts first, equal counts by name, none is 0. The later name posts first.
  a := tests.character(tests.account('mb-p1'), 'Ct Walnut'); perform tests.post(a, t, 'One.'); perform tests.post(a, t, 'Two.'); perform tests.post(a, t, 'Three.');
  b := tests.character(tests.account('mb-p2'), 'Ct Plum'); perform tests.post(b, t, 'One.'); perform tests.post(b, t, 'Two.');
  one := tests.character(tests.account('mb-p3'), 'Ct Cherry'); perform tests.post(one, t, 'One.'); perform tests.post(one, t, 'Two.');
  perform tests.character(tests.account('mb-p4'), 'Ct Yam');
  perform tests.character(tests.account('mb-p5'), 'Ct Date');
  x := pg_temp.page(viewer, 'posts', 1);
  if x ->> 'sort' is distinct from 'posts' then raise exception '4: the posts order answers sort "posts": %', x ->> 'sort'; end if;
  rows := pg_temp.all_rows(viewer, 'posts');
  if pg_temp.names(rows, 'Ct ') is distinct from 'Ct Walnut, Ct Cherry, Ct Plum, Ct Date, Ct Yam' then
    raise exception '4: most posts first, equal counts by name: %', pg_temp.names(rows, 'Ct ');
  end if;
  if pg_temp.row_of(rows, a) -> 'posts' is distinct from to_jsonb(3) then raise exception '4: a row''s posts is its count: %', pg_temp.row_of(rows, a); end if;
  r := (select e from jsonb_array_elements(rows) e where e ->> 'name' = 'Ct Yam');
  if r -> 'posts' is distinct from to_jsonb(0) then raise exception '4: a character with no posts has 0: %', r; end if;
  x := pg_temp.page(viewer, 'aura', 1);
  if x ->> 'sort' is distinct from 'name' or x -> 'rows' is distinct from pg_temp.page(viewer, 'name', 1) -> 'rows' then
    raise exception '4: a wrong word orders by name and answers sort "name": %', x ->> 'sort';
  end if;

  -- 5. The number shown: Vp Apple keeps 2 posts and one is veiled; it stands after Vp Banana's 2, and by name with Vp Cocoa's 1.
  a := tests.character(tests.account('mb-w1'), 'Vp Apple'); perform tests.post(a, t, 'Seen.'); hidden := tests.post(a, t, 'Hidden.');
  b := tests.character(tests.account('mb-w2'), 'Vp Banana'); perform tests.post(b, t, 'One.'); perform tests.post(b, t, 'Two.');
  one := tests.character(tests.account('mb-w3'), 'Vp Cocoa'); perform tests.post(one, t, 'One.');
  play := tests.act(caster, 'card', t, jsonb_build_object('card', 'mbveil', 'message', '', 'config', '{}'::jsonb, 'layer', 5, 'ends', now() + interval '1 day'), hidden);
  insert into post_veils (play, post, veil, author, ends_at) values (play, hidden, 'author', a, now() + interval '1 day');
  rows := pg_temp.all_rows(viewer, 'posts');
  if pg_temp.row_of(rows, a) -> 'posts' is distinct from to_jsonb(1) then raise exception '5: under the veil the row says 1 post: %', pg_temp.row_of(rows, a); end if;
  if pg_temp.names(rows, 'Vp ') is distinct from 'Vp Banana, Vp Apple, Vp Cocoa' then raise exception '5: it is ordered by the number shown: %', pg_temp.names(rows, 'Vp '); end if;

  -- 7. No finer date. (Before 6, which adds many.)
  one := tests.character(tests.account('mb-d1'), 'Dt Olive', at => '2018-07-17T13:14:15Z');
  rows := pg_temp.all_rows(viewer, 'joined');
  r := pg_temp.row_of(rows, one);
  if r ->> 'joined' is distinct from '2018-07-01' then raise exception '7: joined is the first of the month: %', r; end if;
  if r::text ~ '2018-07-17|13:14' then raise exception '7: no other key of a row tells when it debuted: %', r; end if;

  -- 6. Pages: with 51 members or more, and no more than 100.
  i := 0;
  while (select count(*) from characters k where k.debuted_at is not null and coalesce(k.staff_kind, '') not in ('developer', 'anonymous', 'agency')) < 57 loop
    i := i + 1;
    perform tests.character(tests.account('mb-many-' || i), 'Many ' || chr(65 + (i - 1) / 26) || chr(65 + (i - 1) % 26));
  end loop;
  select count(*) into total from characters k where k.debuted_at is not null and coalesce(k.staff_kind, '') not in ('developer', 'anonymous', 'agency');
  x := pg_temp.page(viewer, 'name', 1);
  y := pg_temp.page(viewer, 'name', 2);
  if jsonb_array_length(x -> 'rows') <> 50 or jsonb_array_length(y -> 'rows') <> total - 50 then
    raise exception '6: of % members page 1 has 50 and page 2 the rest: % and %', total, jsonb_array_length(x -> 'rows'), jsonb_array_length(y -> 'rows');
  end if;
  select array_agg(distinct (e ->> 'id')::uuid) into seen from jsonb_array_elements((x -> 'rows') || (y -> 'rows')) e;
  if array_length(seen, 1) <> total then raise exception '6: none twice and none missing: % ids of %', array_length(seen, 1), total; end if;
  if (x ->> 'total')::integer <> total or (y ->> 'total')::integer <> total then raise exception '6: each page says the whole total'; end if;
  y := pg_temp.page(viewer, 'name', 9);
  if jsonb_array_length(y -> 'rows') <> 0 or (y ->> 'total')::integer <> total then raise exception '6: a page past the end has no rows and the same total: %', y; end if;
  if pg_temp.page(viewer, 'name', 0) -> 'rows' is distinct from x -> 'rows' then raise exception '6: page 0 is page 1'; end if;

  -- 8. Who may read.
  if not has_function_privilege('authenticated', 'public.members_page(text, integer)', 'execute') or not has_function_privilege('authenticated', 'public.member_count()', 'execute') then
    raise exception '8: authenticated can call members_page and member_count';
  end if;
  if has_function_privilege('anon', 'public.members_page(text, integer)', 'execute') or has_function_privilege('anon', 'public.member_count()', 'execute') then
    raise exception '8: anon can call neither members_page nor member_count';
  end if;
end $$;
