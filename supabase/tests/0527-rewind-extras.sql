-- The models read what the board shows (supabase/migrations/0527_rewind_extras.sql; docs/plans/2026-12-22-time-machine-moments-plan.md, Task 7).
-- The acceptance file (0527-rewind-extras.acceptance.sql) holds the Spec's answers. This file holds what it does not: a sprung back beside a picture, a writing play's words for a hidden version, the masks of a veil in force,
-- what a wall's and a drive's items carry, a layer with nothing kept, and the size and reads of a busy wall's answer. The cards are this file's own (rx...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create temp table rx_fix (label text primary key, id uuid not null);
grant all on rx_fix to public;
create function pg_temp.fix(l text) returns uuid language sql as $$ select id from rx_fix where label = l $$;
create function pg_temp.base() returns timestamptz language sql stable as $$ select now() - interval '1 hour' $$;
create function pg_temp.m(n numeric) returns timestamptz language sql stable as $$ select pg_temp.base() + n * interval '1 minute' $$;

do $$
declare
  ann uuid := tests.account('rx-ann'); bob uuid := tests.account('rx-bob'); adm uuid := tests.account('rx-admin');
  a uuid := tests.character(ann, 'Rx Ann'); b uuid := tests.character(bob, 'Rx Bob'); c uuid := tests.character(ann, 'Rx Cal'); t uuid := tests.thread('Rx thread'); stand uuid;
begin
  insert into admins (account) values (adm);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values ('rxcard', 'Rx Card', 'salty', 'common', 'cast', '{post}', null, 8);
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts) values
    ('rxback', 'Rx Back', 'sweet', 'uncommon', 'set', '{"trigger": {"on": "cast"}, "match": {"flavors": ["salty"]}}', '{post}', null);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, surface) values ('rxwall', 'Rx Wall', 'salty', 'rare', 'cast', '{post}', 1, true);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, drive) values ('rxdrive', 'Rx Drive', 'sweet', 'uncommon', 'cast', '{post}', 4, '{"lasts": {"unit": "day", "count": 7}, "gifts": ["rx.g"], "overhead": "rx.over"}');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, rewind) values ('rxrew', 'Rx Rewind', 'salty', 'rare', 'cast', '{post}', interval '3 days', 3, 'rare');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, writes) values ('rxwrite', 'Rx Write', 'salty', 'common', 'cast', '{post}', 8, true);
  insert into characters (name, staff, staff_kind, debuted_at) values ('Rx Nobody', 'rx-nobody', 'anonymous', now()) returning id into stand;
  insert into rx_fix values ('ann', ann), ('bob', bob), ('admin', adm), ('a', a), ('b', b), ('c', c), ('t', t), ('stand', stand);
end $$;

create function pg_temp.post(body text default 'As first posted.', by_character text default 'a') returns uuid language sql as $$ select tests.post(pg_temp.fix(by_character), pg_temp.fix('t'), body, pg_temp.base()) $$;
create function pg_temp.play(post uuid, at timestamptz, card text default 'rxcard', extra jsonb default '{}', by_character text default 'b') returns uuid language sql as $$
  select tests.act(pg_temp.fix(by_character), 'card', pg_temp.fix('t'), jsonb_build_object('card', card, 'reach', 'post', 'message', '', 'config', '{}'::jsonb) || extra, post, at)
$$;
-- A back set face down by the post's own character, sprung into a lockout a second later: that character casts nothing else here.
create function pg_temp.back(post uuid, rnd integer, at timestamptz) returns uuid language plpgsql as $$
declare s uuid;
begin
  s := tests.act(pg_temp.fix('c'), 'set', pg_temp.fix('t'), '{}', post, at);
  insert into face_down (play, account, card, post, thread, round, ends_at) values (s, pg_temp.fix('ann'), 'rxback', post, pg_temp.fix('t'), rnd, now() + interval '1 day');
  perform tests.act(pg_temp.fix('c'), 'spring', pg_temp.fix('t'), jsonb_build_object('set', s::text, 'card', 'rxback', 'trigger', 'cast', 'did', 'lockedOut', 'locks', pg_temp.fix('c')::text, 'until', (now() + interval '1 day')::text), post, at + interval '1 second');
  return s;
end $$;
create function pg_temp.rewind(post uuid, point timestamptz) returns uuid language sql as $$
  select pg_temp.play(post, clock_timestamp(), 'rxrew', jsonb_build_object('ends', now() + interval '2 days', 'rewind_at', point))
$$;
create function pg_temp.coats(first integer, n integer, ch text default 'k') returns text language sql as $$
  select repeat('0', first) || repeat(ch, n) || repeat('0', 10000 - first - n)
$$;
create function pg_temp.draw(wall uuid, coats text) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform tests.become_service();
  made := (draw_on_surface(pg_temp.fix('bob'), pg_temp.fix('b'), wall, '{"box": {"w": 60, "h": 40}, "groups": [{}]}'::jsonb, coats, '[]'::jsonb, 4000) ->> 'id')::uuid;
  perform tests.unbecome();
  return made;
end $$;
create function pg_temp.ex(post uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  got := post_extras(array[post]) -> 0;
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.item(got jsonb, play uuid) returns jsonb language sql as $$ select e from jsonb_array_elements(got -> 'plays') e where e ->> 'play' = play::text $$;
create function pg_temp.ids(got jsonb) returns text language sql as $$ select coalesce(jsonb_agg(e ->> 'play')::text, '[]') from jsonb_array_elements(got -> 'plays') e $$;

-- ---- A sprung back played before the point stays; one played between the point and the rewind does not ----
do $$
declare
  p uuid := pg_temp.post(by_character => 'c'); x uuid; early uuid; between_back uuid; rw uuid; got jsonb; point timestamptz;
begin
  x := pg_temp.play(p, pg_temp.m(5));
  early := pg_temp.back(p, 1, pg_temp.m(6));
  point := clock_timestamp();
  between_back := pg_temp.back(p, 2, clock_timestamp());
  rw := pg_temp.rewind(p, point);
  got := pg_temp.ex(p);
  perform pg_temp.expect(pg_temp.ids(got) = jsonb_build_array(x, early, rw)::text, format('a sprung back set before the point stays in the plays and one set between the point and the rewind does not: wanted %s, got %s', jsonb_build_array(x, early, rw), pg_temp.ids(got)));
  perform pg_temp.expect(pg_temp.item(got, early) -> 'card' = 'null'::jsonb and pg_temp.item(got, early) -> 'state' = 'null'::jsonb, format('the back is told as it is drawn today: %s', pg_temp.item(got, early)));
end $$;

-- ---- A play of the picture whose time ran out since the point stays; one whose time ran out before it is in neither ----
do $$
declare
  p uuid := pg_temp.post(); since uuid; before_point uuid; rw uuid; got jsonb;
begin
  since := pg_temp.play(p, pg_temp.m(5), 'rxcard', jsonb_build_object('ends', now() - interval '1 minute'));
  before_point := pg_temp.play(p, pg_temp.m(6), 'rxcard', jsonb_build_object('ends', pg_temp.m(8)));
  rw := pg_temp.rewind(p, pg_temp.m(10));
  got := pg_temp.ex(p);
  perform pg_temp.expect(pg_temp.ids(got) = jsonb_build_array(since, rw)::text, format('a picture play ended since the point stays and one ended before it does not: %s', got));
end $$;

-- ---- A writing play's words for a version an admin has hidden are told nowhere ----
do $$
declare
  p uuid := pg_temp.post('Zyzzyva the first words.'); wrote uuid; e uuid; rw uuid; got jsonb; point timestamptz;
begin
  wrote := pg_temp.play(p, pg_temp.m(5), 'rxwrite');
  insert into card_texts (play, version, text) values (wrote, p, 'Zyzzyva rewritten.');
  point := clock_timestamp();
  e := tests.act(pg_temp.fix('a'), 'edit', pg_temp.fix('t'), '{"body": "Calmer words."}', p, clock_timestamp());
  insert into card_texts (play, version, text) values (wrote, e, 'Calmer rewrite.');
  rw := pg_temp.rewind(p, point);
  got := pg_temp.ex(p);
  perform pg_temp.expect(pg_temp.item(got, wrote) ->> 'text' = 'Zyzzyva rewritten.' and got ->> 'body' = 'Zyzzyva the first words.', format('before the hiding the picture tells the shown version''s text: %s', got));
  insert into conduct_decisions (version_act, post, admin, outcome, at) values (p, p, pg_temp.fix('admin'), 'hide', clock_timestamp());
  got := pg_temp.ex(p);
  perform pg_temp.expect(pg_temp.item(got, wrote) is not null and pg_temp.item(got, wrote) -> 'text' = 'null'::jsonb, format('the text written for a hidden version should be null: %s', got));
  perform pg_temp.expect(position('Zyzzyva' in got::text) = 0, format('the hidden words appear in the answer: %s', got));
end $$;

-- ---- A veil in force over the caster of the picture's card: the stand-in, and the real character nowhere ----
do $$
declare
  p uuid := pg_temp.post(); mine uuid; rw uuid; got jsonb; a text := pg_temp.fix('a')::text;
begin
  mine := pg_temp.play(p, pg_temp.m(5), by_character => 'a');
  rw := pg_temp.rewind(p, clock_timestamp());
  got := pg_temp.ex(p);
  perform pg_temp.expect(pg_temp.item(got, mine) ->> 'by' = 'Rx Ann', format('before any veil the picture names its caster (the probe can see a name): %s', got));
  insert into post_veils (play, post, veil, author, ends_at) values (pg_temp.play(p, clock_timestamp()), p, 'author', pg_temp.fix('a'), now() + interval '1 day');
  got := pg_temp.ex(p);
  perform pg_temp.expect(pg_temp.item(got, mine) ->> 'by' = 'Rx Nobody', format('a veil over the caster gives the stand-in in the picture: %s', got));
  perform pg_temp.expect(position('Rx Ann' in got::text) = 0 and position(a in got::text) = 0, format('the veiled author is named in the answer: %s', got));
end $$;

-- ---- A wall and a drive tell their counts and never their Acts; a layer with nothing kept has no share ----
do $$
declare
  p uuid := pg_temp.post(); w uuid; dr uuid := gen_random_uuid(); d uuid; gift uuid; rw uuid; old_rw uuid := gen_random_uuid(); got jsonb; k uuid; point timestamptz;
  keys constant text[] := array['at', 'by', 'card', 'config', 'covered', 'play', 'state', 'text'];
begin
  w := pg_temp.play(p, pg_temp.m(5), 'rxwall');
  perform open_surface(w);
  insert into acts (id, character, kind, thread, payload, target_act_id, created_at)
  values (dr, pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'rxdrive', 'reach', 'post', 'drive', dr, 'config', '{}'::jsonb), p, pg_temp.m(6));
  d := pg_temp.draw(w, pg_temp.coats(0, 300));
  gift := tests.act(pg_temp.fix('b'), 'donation', pg_temp.fix('t'), '{"amount": 5, "overhead": 0, "arrives": 5}', dr, clock_timestamp());
  point := clock_timestamp();
  perform pg_temp.draw(w, pg_temp.coats(1000, 500));
  rw := pg_temp.rewind(p, point);
  got := pg_temp.ex(p);
  for k in select unnest(array[w, dr]) loop
    perform pg_temp.expect((select array_agg(x order by x) from jsonb_object_keys(pg_temp.item(got, k)) x) = keys, format('a picture play''s keys: %s', pg_temp.item(got, k)));
  end loop;
  perform pg_temp.expect((pg_temp.item(got, w) ->> 'covered')::double precision = 300::double precision / 10000, format('a wall''s covered is the point''s: %s', pg_temp.item(got, w)));
  perform pg_temp.expect(pg_temp.item(got, dr) -> 'covered' = 'null'::jsonb, format('a drive has no covered: %s', pg_temp.item(got, dr)));
  perform pg_temp.expect(position(d::text in got::text) = 0 and position(gift::text in got::text) = 0 and position('"gifts"' in got::text) = 0, format('a drawing, a gift or what the picture keeps is in the answer: %s', got));
  -- A picture taken before the column: the rewind written with the triggers stood down, its picture and its wall layer with no past.
  p := pg_temp.post();
  w := pg_temp.play(p, pg_temp.m(5), 'rxwall');
  perform open_surface(w);
  perform pg_temp.draw(w, pg_temp.coats(0, 300));
  set local session_replication_role = replica;
  insert into acts (id, character, kind, thread, payload, target_act_id, created_at)
  values (old_rw, pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'rxrew', 'reach', 'post', 'message', '', 'config', '{}'::jsonb, 'ends', now() + interval '2 days', 'rewind_at', clock_timestamp()), p, clock_timestamp());
  insert into rewind_pictures (play) values (old_rw);
  insert into rewind_layers (play, layer) values (old_rw, w);
  set local session_replication_role = origin;
  perform refresh_play_post(old_rw);
  got := pg_temp.ex(p);
  perform pg_temp.expect(pg_temp.ids(got) = jsonb_build_array(w, old_rw)::text and pg_temp.item(got, w) -> 'covered' = 'null'::jsonb, format('a wall layer with nothing kept has no covered: %s', got));
end $$;

-- ---- A busy wall: 48 live draws of about 4 KB with places and 300 washes ----
create temp table rx_busy (p uuid, w uuid);
do $$
declare
  p uuid := pg_temp.post(); w uuid; d uuid; draws uuid[] := '{}'; i integer;
begin
  w := pg_temp.play(p, pg_temp.m(5), 'rxwall');
  perform open_surface(w);
  perform set_config('kayfabb.surface_writer', 'on', true);
  for i in 0..47 loop
    insert into acts (character, kind, thread, target_act_id, payload, created_at)
    values (pg_temp.fix('b'), 'draw', pg_temp.fix('t'), w, jsonb_build_object('box', '{"w": 60, "h": 40}'::jsonb, 'groups', jsonb_build_array(jsonb_build_object('pad', repeat('x', 4000))), 'coats', pg_temp.coats(i * 200, 100)), pg_temp.m(6 + i * 0.01))
    returning id into d;
    insert into surface_places (draw, version, grp, place) values (d, p, 0, '{"kind": "image", "version": "x", "n": 0, "src": "a.png", "nth": 0, "x": 0.5, "y": 0.5}');
    draws := draws || d;
  end loop;
  for i in 0..299 loop
    insert into acts (character, kind, thread, target_act_id, payload, created_at)
    values (pg_temp.fix('a'), 'wash', pg_temp.fix('t'), w, jsonb_build_object('cuts', '[]'::jsonb, 'takes', jsonb_build_array(jsonb_build_object('draw', draws[1 + i % 48], 'takes', pg_temp.coats((i % 48) * 200 + i / 48, 1, 'E'))),
      'uncovered', 1, 'cut', jsonb_build_array(jsonb_build_object('draw', draws[1 + i % 48], 'took', 1))), pg_temp.m(7 + i * 0.01));
  end loop;
  perform set_config('kayfabb.surface_writer', '', true);
  insert into rx_busy values (p, w);
end $$;
analyze acts, play_post, surfaces, effect_state, card_kinds, card_texts;
-- The rows read of the tables the extras come from: the tables' own scans and every index entry returned. extras_ids turns sequential scans off, so an unkeyed read walks a whole index and only this count sees it.
create function pg_temp.rows_read() returns bigint language sql as $$
  with t as (select unnest(array['acts', 'play_post', 'rewind_pictures', 'rewind_layers', 'effect_state', 'surfaces', 'card_texts']::regclass[]) as rel)
  select (select sum(pg_stat_get_xact_tuples_returned(t.rel)) from t)::bigint
       + (select sum(pg_stat_get_xact_tuples_returned(i.indexrelid)) from pg_index i join t on t.rel = i.indrelid)::bigint
$$;
do $$
declare
  p uuid := (select b.p from rx_busy b); w uuid := (select b.w from rx_busy b); seen bigint; rw uuid; got jsonb; kept jsonb;
begin
  rw := pg_temp.rewind(p, clock_timestamp());
  select l.past into kept from rewind_layers l where l.play = rw and l.layer = w;
  perform pg_temp.expect(jsonb_array_length(kept -> 'acts') = 348, format('the fixture''s picture holds 48 draws and 300 washes: %s', jsonb_array_length(kept -> 'acts')));
  seen := pg_temp.rows_read();
  perform count(*) from extras_ids(array[p]);
  seen := pg_temp.rows_read() - seen;
  perform pg_temp.expect(seen between 1 and 60, format('extras_ids should read a rewound post by key: %s rows and index entries read', seen));
  got := pg_temp.ex(p);
  perform pg_temp.expect((pg_temp.item(got, w) ->> 'covered')::double precision = 4500::double precision / 10000, format('the busy wall''s covered: %s', pg_temp.item(got, w)));
  perform pg_temp.expect(length(got::text) < 5000, format('a busy wall''s answer holds its count and no strokes: %s characters', length(got::text)));
end $$;
