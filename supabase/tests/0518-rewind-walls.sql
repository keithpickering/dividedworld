-- A wall and a drive as they stood (supabase/migrations/0518_rewind_walls.sql; docs/plans/2026-12-22-time-machine-moments-plan.md, Task 4).
-- The acceptance file (0518-rewind-walls.acceptance.sql) holds the Spec's answers. This file holds what it does not: parity of surface_standing with surface_replay at every Act, the masks as they read now (a veil raised and a name changed after the rewind landed), what the column keeps, the edges of the
-- fifth test, a layer with nothing kept, the lock on the walls, the grants, and the cost of the picture on a wall with 48 live draws and 300 Acts: no sequential scan of `acts`. The cards are this file's own (rw5...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create temp table wx_fix (label text primary key, id uuid not null);
grant all on wx_fix to public;
create function pg_temp.fix(l text) returns uuid language sql as $$ select id from wx_fix where label = l $$;
create function pg_temp.base() returns timestamptz language sql stable as $$ select now() - interval '1 hour' $$;
create function pg_temp.m(n numeric) returns timestamptz language sql stable as $$ select pg_temp.base() + n * interval '1 minute' $$;

do $$
declare
  ann uuid := tests.account('rw5-ann'); bob uuid := tests.account('rw5-bob');
  a uuid := tests.character(ann, 'Rw5 Ann'); b uuid := tests.character(bob, 'Rw5 Bob'); t uuid := tests.thread('Rw5 thread'); stand uuid;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values ('rw5card', 'Rw5 Card', 'salty', 'common', 'cast', '{post}', null, 8);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, surface) values ('rw5wall', 'Rw5 Wall', 'salty', 'rare', 'cast', '{post}', 1, true);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, drive) values ('rw5drive', 'Rw5 Drive', 'sweet', 'uncommon', 'cast', '{post}', 4, '{"lasts": {"unit": "day", "count": 7}, "gifts": ["rw5.g"], "overhead": "rw5.over"}');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, rewind) values ('rw5rew', 'Rw5 Rewind', 'salty', 'rare', 'cast', '{post}', interval '3 days', 3, 'rare');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Rw5 Nobody', 'rw5-nobody', 'anonymous', now()) returning id into stand;
  insert into wx_fix values ('ann', ann), ('bob', bob), ('a', a), ('b', b), ('t', t), ('stand', stand);
end $$;

create function pg_temp.post() returns uuid language sql as $$ select tests.post(pg_temp.fix('a'), pg_temp.fix('t'), 'A wall of words.', pg_temp.base()) $$;
create function pg_temp.play(post uuid, at timestamptz, card text default 'rw5card', extra jsonb default '{}') returns uuid language sql as $$
  select tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', card, 'reach', 'post', 'message', '', 'config', '{}'::jsonb) || extra, post, at)
$$;
create function pg_temp.wall(post uuid, at timestamptz) returns uuid language plpgsql as $$
declare w uuid := pg_temp.play(post, at, 'rw5wall');
begin
  perform open_surface(w);
  return w;
end $$;
create function pg_temp.drive(post uuid, at timestamptz, extra jsonb default '{}') returns uuid language plpgsql as $$
declare made uuid := gen_random_uuid();
begin
  insert into acts (id, character, kind, thread, payload, target_act_id, created_at)
  values (made, pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'rw5drive', 'reach', 'post', 'drive', made) || extra, post, at);
  return made;
end $$;
create function pg_temp.gift(on_drive uuid, amount integer, at timestamptz) returns uuid language sql as $$
  select tests.act(pg_temp.fix('b'), 'donation', pg_temp.fix('t'), jsonb_build_object('amount', amount, 'overhead', 0, 'arrives', amount), on_drive, at)
$$;
create function pg_temp.coats(first integer, n integer, ch text default 'k') returns text language sql as $$
  select repeat('0', first) || repeat(ch, n) || repeat('0', 10000 - first - n)
$$;
create function pg_temp.draw(wall uuid, coats text, owner text default 'bob', through text default 'b', places jsonb default '[]') returns uuid language plpgsql as $$
declare made uuid;
begin
  perform tests.become_service();
  made := (draw_on_surface(pg_temp.fix(owner), pg_temp.fix(through), wall, '{"box": {"w": 60, "h": 40}, "groups": [{}]}'::jsonb, coats, places, 4000) ->> 'id')::uuid;
  perform tests.unbecome();
  return made;
end $$;
create function pg_temp.wash(wall uuid, draw uuid, takes text) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform wash_surface(pg_temp.fix('ann'), pg_temp.fix('a'), wall, '{"cuts": []}'::jsonb, jsonb_build_array(jsonb_build_object('draw', draw, 'takes', takes)));
  perform tests.unbecome();
end $$;
create function pg_temp.lens(wall uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(pg_temp.fix('bob'));
  got := surface_acts(wall);
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.rewind(post uuid, point timestamptz) returns uuid language sql as $$
  select tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'rw5rew', 'reach', 'post', 'ends', now() + interval '2 days', 'rewind_at', point), post, clock_timestamp())
$$;
create function pg_temp.layer(view jsonb, play uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(view -> 'picture' -> 'layers') e where e -> 'act' ->> 'id' = play::text
$$;
create function pg_temp.past(rw uuid, play uuid) returns jsonb language sql as $$ select pg_temp.layer(rewind_view(rw), play) -> 'past' $$;
create function pg_temp.moments(post uuid) returns uuid[] language sql as $$
  select coalesce(array_agg(r.act order by r.n), '{}') from rewind_points(post) with ordinality r(act, at, kind, card, n)
$$;

-- ---- Masks: the column keeps ids and counts, and the view reads every Act and name as they are now ----
do $$
declare
  p uuid := pg_temp.post(); w uuid; mine uuid; theirs uuid; dr uuid; rw uuid; got jsonb; want jsonb; kept jsonb; point timestamptz;
begin
  w := pg_temp.wall(p, pg_temp.m(10));
  dr := pg_temp.drive(p, pg_temp.m(11));
  perform pg_temp.gift(dr, 5, pg_temp.m(12));
  mine := pg_temp.draw(w, pg_temp.coats(0, 100), 'ann', 'a');
  theirs := pg_temp.draw(w, pg_temp.coats(200, 100));
  perform pg_temp.wash(w, theirs, pg_temp.coats(200, 50, 'E'));
  point := clock_timestamp();
  rw := pg_temp.rewind(p, point);
  select l.past into kept from rewind_layers l where l.play = rw and l.layer = w;
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(kept) k) = array['acts', 'covered', 'older']
    and not exists (select 1 from jsonb_array_elements(kept -> 'acts') x, jsonb_object_keys(x) k where k not in ('id', 'share', 'places')),
    format('a wall''s column keeps the counts, the ids and each draw''s share and places, no Act: %s', kept));
  select l.past into kept from rewind_layers l where l.play = rw and l.layer = dr;
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(kept) k) = array['count', 'drive', 'gifts', 'total']
    and not exists (select 1 from jsonb_array_elements(kept -> 'gifts') x where jsonb_typeof(x) <> 'string'), format('a drive''s column keeps gift ids alone: %s', kept));
  perform pg_temp.expect(pg_temp.past(rw, w) = pg_temp.lens(w), 'before any veil the picture is surface_acts'' answer');
  -- A name changed since reads as it does now, on the donors.
  update characters set name = 'Rw5 Robert' where id = pg_temp.fix('b');
  perform pg_temp.expect(pg_temp.past(rw, dr) = drive_gifts(array[dr]) -> 0 and pg_temp.past(rw, dr) -> 'gifts' -> 0 ->> 'name' = 'Rw5 Robert', format('a donor''s name as it reads now: %s', pg_temp.past(rw, dr)));
  -- An author veil raised since the cast: the author's drawing and wash are the stand-in's, live and in the picture alike.
  insert into post_veils (play, post, veil, author, ends_at) values (pg_temp.play(p, clock_timestamp()), p, 'author', pg_temp.fix('a'), now() + interval '1 day');
  want := pg_temp.lens(w);
  got := pg_temp.past(rw, w);
  perform pg_temp.expect((select x ->> 'character' from jsonb_array_elements(want -> 'acts') x where x ->> 'id' = mine::text) = pg_temp.fix('stand')::text, 'the veil covers the author''s drawing live');
  perform pg_temp.expect(got = want, format('the picture should be masked as surface_acts masks it: %s against %s', got, want));
  perform pg_temp.expect(position(pg_temp.fix('a')::text in got::text) = 0, 'the veiled author''s id is in the picture');
end $$;

-- How often a function has run in this transaction (track_functions is all on the runner's clones).
create function pg_temp.calls(f text) returns bigint language sql as $$ select coalesce(sum(calls), 0)::bigint from pg_stat_xact_user_functions where funcname = f $$;

-- ---- A point that is an edit's own time shows that edit's version, its words and a wall's places for it ----
do $$
declare
  p uuid := pg_temp.post(); w uuid; d uuid; e uuid; rw uuid; v jsonb;
  old_place constant jsonb := '{"kind": "image", "version": "x", "n": 0, "src": "a.png", "nth": 0, "x": 0.5, "y": 0.5}';
  new_place constant jsonb := '{"kind": "image", "version": "x", "n": 0, "src": "b.png", "nth": 0, "x": 0.1, "y": 0.9}';
begin
  w := pg_temp.wall(p, pg_temp.m(10));
  d := pg_temp.draw(w, pg_temp.coats(0, 100), places => jsonb_build_array(jsonb_build_object('grp', 0, 'version', p, 'place', old_place)));
  e := tests.act(pg_temp.fix('a'), 'edit', pg_temp.fix('t'), '{"body": "Moved words."}', p, clock_timestamp());
  -- Where the edit put the drawing's group, as edit_post writes it.
  insert into surface_places (draw, grp, version, place) values (d, 0, e, new_place);
  rw := pg_temp.rewind(p, (select a.created_at from acts a where a.id = e));
  v := rewind_view(rw);
  perform pg_temp.expect(v -> 'version' -> 'current_payload' ->> 'body' = 'Moved words.', format('a point at an edit''s own time shows its words: %s', v -> 'version' -> 'current_payload'));
  perform pg_temp.expect(pg_temp.layer(v, w) -> 'past' -> 'acts' -> 0 -> 'places' = jsonb_build_array(jsonb_build_object('grp', 0, 'place', new_place)),
    format('a point at an edit''s own time places the drawing for that edit: %s', pg_temp.layer(v, w) -> 'past' -> 'acts' -> 0 -> 'places'));
end $$;

-- ---- Parity: the wall without grids (surface_standing) is surface_replay's, at the time of every Act ----
create function pg_temp.parity(wall uuid, what text) returns void language plpgsql as $$
declare r record; a surface_replayed; b surface_replayed; sa jsonb; sb jsonb;
begin
  for r in select id, created_at from acts where target_act_id = wall and kind in ('draw', 'wash') order by created_at, id loop
    a := surface_standing(wall, r.created_at);
    b := surface_replay(wall, r.created_at);
    select coalesce(jsonb_object_agg(x.draw, x.painted), '{}') into sa from unnest(a.rows) x;
    select coalesce(jsonb_object_agg(x.draw, x.painted), '{}') into sb from unnest(b.rows) x;
    perform pg_temp.expect(a.live is not distinct from b.live and a.covered is not distinct from b.covered and sa = sb,
      format('%s, at %s: the live list, cover and shares should be surface_replay''s: live %s against %s, covered %s against %s, shares %s against %s', what, r.created_at, a.live, b.live, a.covered, b.covered, sa, sb));
  end loop;
end $$;
do $$
declare
  p uuid := pg_temp.post(); w uuid; d1 uuid; d2 uuid; d3 uuid; d4 uuid; d5 uuid; blank uuid; last jsonb;
begin
  w := pg_temp.wall(p, pg_temp.m(10));
  d1 := pg_temp.draw(w, pg_temp.coats(0, 100));
  d2 := pg_temp.draw(w, pg_temp.coats(200, 100));
  d3 := pg_temp.draw(w, pg_temp.coats(400, 100));
  blank := pg_temp.draw(w, pg_temp.coats(600, 100, '1'));
  perform pg_temp.wash(w, d1, pg_temp.coats(0, 50, 'E'));
  -- Coats taken and no cell uncovered (20 tenths less 10).
  perform pg_temp.wash(w, d3, pg_temp.coats(400, 30, 'a'));
  -- One wash over several draws.
  perform tests.become_service();
  perform wash_surface(pg_temp.fix('ann'), pg_temp.fix('a'), w, '{"cuts": []}'::jsonb, jsonb_build_array(jsonb_build_object('draw', d2, 'takes', pg_temp.coats(200, 40, 'E')), jsonb_build_object('draw', d3, 'takes', pg_temp.coats(430, 40, 'E'))));
  perform tests.unbecome();
  -- A wash that changes nothing, then deaths: d2 goes and takes no wash with it that changed a live draw; then d1.
  perform pg_temp.wash(w, d1, pg_temp.coats(9000, 10, 'E'));
  perform pg_temp.wash(w, d2, pg_temp.coats(240, 30, 'E'));
  perform pg_temp.wash(w, d2, pg_temp.coats(270, 30, 'E'));
  d4 := pg_temp.draw(w, pg_temp.coats(800, 100));
  perform pg_temp.wash(w, d1, pg_temp.coats(50, 50, 'E'));
  d5 := pg_temp.draw(w, pg_temp.coats(1000, 100));
  perform pg_temp.parity(w, 'a wall of the new shape');
  perform pg_temp.expect((select count(*) from acts where target_act_id = w and kind = 'wash' and payload -> 'cut' = '[]'::jsonb and jsonb_array_length(payload -> 'takes') > 0) > 0, 'a wash that took coats and uncovered nothing is in the fixture');
  declare replays bigint := pg_temp.calls('surface_replay'); stands bigint := pg_temp.calls('surface_standing');
  begin
    perform pg_temp.rewind((select s.post from surfaces s where s.play = w), clock_timestamp());
    perform pg_temp.expect(pg_temp.calls('surface_standing') = stands + 1 and pg_temp.calls('surface_replay') = replays,
      format('a cast on a wall of the new shape replays nothing: %s replays', pg_temp.calls('surface_replay') - replays));
  end;
  perform pg_temp.expect(not (surface_standing(w, null)).live && array[d1, d2, blank] and (surface_standing(w, null)).live @> array[d3, d4, d5], format('the dead and the empty are gone: %s', (surface_standing(w, null)).live));

  -- A wall that begins in the old shape, then takes the new: two old draws and an old wash; new washes that cut and kill the old draws; a back set before 0343 springing late (surface_apply's old shape, as lay_sprung calls it); and washes after it.
  w := pg_temp.wall(pg_temp.post(), pg_temp.m(10));
  d1 := gen_random_uuid(); d3 := gen_random_uuid();
  perform set_config('kayfabb.surface_writer', 'on', true);
  insert into acts (id, character, kind, thread, target_act_id, payload, created_at)
  values (d1, pg_temp.fix('b'), 'draw', pg_temp.fix('t'), w, jsonb_build_object('strokes', '[]'::jsonb, 'cells', repeat('1', 100) || repeat('0', 9900)), pg_temp.m(11)),
         (d3, pg_temp.fix('b'), 'draw', pg_temp.fix('t'), w, jsonb_build_object('strokes', '[]'::jsonb, 'cells', repeat('0', 50) || repeat('1', 100) || repeat('0', 9850)), pg_temp.m(12)),
         (gen_random_uuid(), pg_temp.fix('a'), 'wash', pg_temp.fix('t'), w, jsonb_build_object('strokes', '[]'::jsonb, 'cells', repeat('1', 20) || repeat('0', 9980), 'uncovered', 20, 'cut', '[]'::jsonb), pg_temp.m(13));
  perform set_config('kayfabb.surface_writer', '', true);
  perform surface_store(w);
  d2 := pg_temp.draw(w, pg_temp.coats(400, 100));
  perform pg_temp.wash(w, d1, pg_temp.coats(20, 30, 'E'));
  perform pg_temp.wash(w, d3, pg_temp.coats(50, 100, 'E'));
  d4 := (surface_apply(w, pg_temp.fix('b'), 'draw', '{"strokes": []}'::jsonb, pg_temp.coats(600, 100), null, null, 4000) ->> 'id')::uuid;
  perform pg_temp.wash(w, d4, pg_temp.coats(600, 40, 'E'));
  perform pg_temp.wash(w, d1, pg_temp.coats(0, 100, 'E'));
  d5 := pg_temp.draw(w, pg_temp.coats(800, 100));
  perform pg_temp.parity(w, 'a wall that began in the old shape');
  perform pg_temp.expect((select a.payload ? 'cells' from acts a where a.id = d4), 'the late back''s drawing is of the old shape');
  perform pg_temp.expect((surface_standing(w, null)).live @> array[d2, d4, d5] and not (surface_standing(w, null)).live && array[d1, d3], format('the old draws are washed off: %s', (surface_standing(w, null)).live));
  -- Only the Acts before the first of the new shape are replayed cell by cell: coat_cells runs once for each of those three, and for none after.
  declare cells bigint := pg_temp.calls('coat_cells');
  begin
    perform surface_standing(w, null);
    perform pg_temp.expect(pg_temp.calls('coat_cells') = cells + 3, format('only the old prefix is replayed: %s coat_cells calls for 3 old Acts', pg_temp.calls('coat_cells') - cells));
  end;
end $$;

-- ---- A layer with nothing kept has no past key: a picture from before this migration, and a wall card with no surfaces row ----
do $$
declare
  p uuid := pg_temp.post(); w uuid; bare uuid; rw uuid; old uuid;
begin
  w := pg_temp.wall(p, pg_temp.m(10));
  bare := pg_temp.play(p, pg_temp.m(11), 'rw5wall');
  rw := pg_temp.rewind(p, clock_timestamp());
  perform pg_temp.expect(pg_temp.layer(rewind_view(rw), bare) is not null and not pg_temp.layer(rewind_view(rw), bare) ? 'past', 'a wall with no surfaces row has no past key');
  -- A picture taken before this migration holds its layers with no past: written here as it was then, with the trigger that takes a picture off for the cast.
  alter table acts disable trigger take_rewind_picture_on_act;
  old := pg_temp.rewind(p, clock_timestamp());
  alter table acts enable trigger take_rewind_picture_on_act;
  insert into rewind_pictures (play) values (old);
  insert into rewind_layers (play, layer) values (old, w);
  perform pg_temp.expect(pg_temp.layer(rewind_view(old), w) is not null and not pg_temp.layer(rewind_view(old), w) ? 'past', format('a null past is no key: %s', pg_temp.layer(rewind_view(old), w)));
end $$;

-- ---- The fifth test's edges: strictly after T, a change before T, a play that had ended ----
do $$
declare
  p uuid; dr uuid; later uuid; w uuid;
begin
  p := pg_temp.post(); dr := pg_temp.drive(p, pg_temp.m(10));
  perform pg_temp.gift(dr, 5, pg_temp.m(10));
  perform pg_temp.expect(pg_temp.moments(p) = array[p], format('a gift at T itself is not after T: %s', pg_temp.moments(p)));
  -- A drive that ended before T is up nowhere there, whatever is given after.
  p := pg_temp.post(); dr := pg_temp.drive(p, pg_temp.m(10), jsonb_build_object('ends', pg_temp.m(15))); later := pg_temp.play(p, pg_temp.m(20));
  perform pg_temp.gift(dr, 5, pg_temp.m(25));
  perform pg_temp.expect(not pg_temp.moments(p) @> array[later], format('a drive ended before T is not up at T: %s', pg_temp.moments(p)));
  -- A draw before T alone does not offer T.
  p := pg_temp.post(); w := pg_temp.wall(p, pg_temp.m(10));
  perform pg_temp.draw(w, pg_temp.coats(0, 100));
  later := pg_temp.play(p, clock_timestamp());
  perform pg_temp.expect(pg_temp.moments(p) = array[p, w], format('a draw before a later card''s time does not offer it: %s', pg_temp.moments(p)));
end $$;

-- ---- The walls of the post are locked before the cast's Act is inserted, so a draw or a wash in flight lands before the picture or waits for the cast ----
do $$
declare
  p uuid := pg_temp.post(); w uuid; before_lock text;
begin
  w := pg_temp.wall(p, pg_temp.m(10));
  select s.xmax::text into before_lock from surfaces s where s.play = w;
  perform pg_temp.rewind(p, clock_timestamp());
  perform pg_temp.expect(before_lock = '0' and (select s.xmax::text from surfaces s where s.play = w) is distinct from '0', format('the wall''s row should be locked by the cast: xmax was %s, is %s', before_lock, (select s.xmax from surfaces s where s.play = w)));
  -- Before the insert: the Act's after-insert triggers take the veil-cover lock of the post for its author, which a wash takes after the wall's row, so a later lock would cycle with it.
  perform pg_temp.expect(exists (select 1 from pg_trigger t where t.tgrelid = 'acts'::regclass and t.tgname = 'lock_rewind_walls_on_act' and t.tgtype::integer & 2 = 2), 'the walls'' lock should be taken by a before-insert trigger');
end $$;

-- ---- The new functions are no API role's to call ----
do $$
declare f text;
begin
  foreach f in array array['surface_replay(uuid,timestamptz)', 'surface_places_for(uuid,uuid)', 'surface_standing(uuid,timestamptz)', 'post_version_at(uuid,timestamptz)', 'rewind_past(uuid,text,timestamptz,uuid)', 'rewind_past_shown(jsonb,boolean)', 'lock_rewind_walls_on_act()'] loop
    perform pg_temp.expect(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute') and not has_function_privilege('service_role', f, 'execute'),
      format('%s is granted to an API role', f));
  end loop;
end $$;

-- ---- A busy wall: 48 live draws and 300 Acts, plays elsewhere, and no sequential scan of acts in the list, the cast or the view ----
create temp table wx_busy (p uuid, w uuid);
do $$
declare
  p uuid := pg_temp.post(); w uuid; q uuid; i integer; d uuid;
begin
  for i in 1..400 loop
    q := tests.post(pg_temp.fix('a'), pg_temp.fix('t'), 'Elsewhere.', pg_temp.m(i * 0.01));
    perform pg_temp.play(q, pg_temp.m(i * 0.01 + 0.001));
  end loop;
  w := pg_temp.wall(p, pg_temp.m(5));
  perform set_config('kayfabb.surface_writer', 'on', true);
  for i in 0..299 loop
    if i < 48 or i % 2 = 0 then
      insert into acts (id, character, kind, thread, target_act_id, payload, created_at)
      values (gen_random_uuid(), pg_temp.fix('b'), 'draw', pg_temp.fix('t'), w, jsonb_build_object('box', '{"w": 60, "h": 40}'::jsonb, 'groups', '[{}]'::jsonb, 'coats', pg_temp.coats((i % 48) * 200, 100)), pg_temp.m(6 + i * 0.1))
      returning id into d;
    else
      -- A wash that takes the draw just laid, so the live draws stay at most 48 while the Acts run to 300.
      insert into acts (character, kind, thread, target_act_id, payload, created_at)
      values (pg_temp.fix('a'), 'wash', pg_temp.fix('t'), w, jsonb_build_object('cuts', '[]'::jsonb, 'takes', jsonb_build_array(jsonb_build_object('draw', d, 'takes', pg_temp.coats(((i - 1) % 48) * 200, 100, 'E'))), 'uncovered', 100, 'cut', jsonb_build_array(jsonb_build_object('draw', d, 'took', 100))), pg_temp.m(6 + i * 0.1));
    end if;
  end loop;
  perform set_config('kayfabb.surface_writer', '', true);
  insert into wx_busy values (p, w);
end $$;
analyze acts, play_post, surfaces, effect_state, play_moment_layers, edit_states, card_kinds;
do $$
declare
  p uuid := (select b.p from wx_busy b); w uuid := (select b.w from wx_busy b); seen bigint; rw uuid; v jsonb;
  scans text := 'select coalesce(seq_scan, 0) from pg_stat_xact_user_tables where relname = ''acts''';
begin
  execute scans into seen;
  perform pg_temp.expect(pg_temp.moments(p) = array[p, w], format('a busy wall''s post offers its wall: %s', pg_temp.moments(p)));
  perform pg_temp.expect((select coalesce(seq_scan, 0) from pg_stat_xact_user_tables where relname = 'acts') = seen, 'rewind_points scanned acts sequentially');
  execute scans into seen;
  rw := pg_temp.rewind(p, pg_temp.m(40));
  perform pg_temp.expect((select coalesce(seq_scan, 0) from pg_stat_xact_user_tables where relname = 'acts') = seen, 'the cast''s picture scanned acts sequentially');
  execute scans into seen;
  v := rewind_view(rw);
  perform pg_temp.expect(jsonb_array_length(pg_temp.layer(v, w) -> 'past' -> 'acts') > 0, 'the busy view holds the wall''s Acts');
  perform pg_temp.expect((select coalesce(seq_scan, 0) from pg_stat_xact_user_tables where relname = 'acts') = seen, 'rewind_view scanned acts sequentially');
end $$;

-- ---- A thread's page says what the rewound wall counts and never its strokes: a reader's browser reads those, by rewind_view, as the post comes near ----
do $$
declare
  p uuid := pg_temp.post(); w uuid; dr uuid; d uuid; rw uuid; page jsonb; got jsonb; whole jsonb;
begin
  w := pg_temp.wall(p, pg_temp.m(10));
  dr := pg_temp.drive(p, pg_temp.m(11));
  perform pg_temp.gift(dr, 5, pg_temp.m(12));
  d := pg_temp.draw(w, pg_temp.coats(0, 100));
  perform pg_temp.wash(w, d, pg_temp.coats(0, 50, 'E'));
  rw := pg_temp.rewind(p, clock_timestamp());
  whole := rewind_view(rw);
  perform tests.become(pg_temp.fix('ann'));
  page := thread_page(pg_temp.fix('t'), null, (select a.seq from acts_public a where a.id = p), 25, '{}');
  perform tests.unbecome();
  select e into got from jsonb_array_elements(page -> 'rewinds') e where e ->> 'play' = rw::text;
  perform pg_temp.expect(jsonb_array_length(pg_temp.layer(whole, w) -> 'past' -> 'acts') = 2, 'rewind_view holds the wall''s drawing and wash');
  perform pg_temp.expect(pg_temp.layer(got, w) -> 'past' = (pg_temp.layer(whole, w) -> 'past') - 'acts', format('the page''s wall should be its counts alone: %s', pg_temp.layer(got, w) -> 'past'));
  -- Everything else on the page is what rewind_view answers, the drive's gifts too.
  perform pg_temp.expect(pg_temp.layer(got, dr) = pg_temp.layer(whole, dr) and got - 'picture' = whole - 'picture', format('the rest of the page''s view should be rewind_view''s: %s', got));
end $$;
