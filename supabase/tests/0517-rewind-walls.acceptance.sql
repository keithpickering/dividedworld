-- Acceptance, the time machine moments plan, Task 4: a wall and a drive as they stood (rewind_view's `past`, and the fifth test of an offered moment). The cards are this file's own (mw...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create temp table mw_fix (label text primary key, id uuid not null);
grant all on mw_fix to public;
create function pg_temp.fix(l text) returns uuid language sql as $$ select id from mw_fix where label = l $$;
create function pg_temp.base() returns timestamptz language sql stable as $$ select now() - interval '1 hour' $$;
create function pg_temp.m(n numeric) returns timestamptz language sql stable as $$ select pg_temp.base() + n * interval '1 minute' $$;

do $$
declare
  ann uuid := tests.account('mw-ann'); bob uuid := tests.account('mw-bob');
  a uuid := tests.character(ann, 'Mw Ann'); b uuid := tests.character(bob, 'Mw Bob'); t uuid := tests.thread('Mw thread');
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values ('mwcard', 'Mw Card', 'salty', 'common', 'cast', '{post}', null, 8);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, surface) values ('mwwall', 'Mw Wall', 'salty', 'rare', 'cast', '{post}', 1, true);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, drive) values ('mwdrive', 'Mw Drive', 'sweet', 'uncommon', 'cast', '{post}', 4, '{"lasts": {"unit": "day", "count": 7}, "gifts": ["mw.g"], "overhead": "mw.over"}');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, rewind) values ('mwrew', 'Mw Rewind', 'salty', 'rare', 'cast', '{post}', interval '3 days', 3, 'rare');
  insert into mw_fix values ('ann', ann), ('bob', bob), ('a', a), ('b', b), ('t', t);
end $$;

create function pg_temp.post() returns uuid language sql as $$ select tests.post(pg_temp.fix('a'), pg_temp.fix('t'), 'A wall of words.', pg_temp.base()) $$;
create function pg_temp.play(post uuid, at timestamptz, card text default 'mwcard') returns uuid language sql as $$
  select tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', card, 'reach', 'post', 'message', '', 'config', '{}'::jsonb), post, at)
$$;
create function pg_temp.wall(post uuid, at timestamptz) returns uuid language plpgsql as $$
declare w uuid := pg_temp.play(post, at, 'mwwall');
begin
  perform open_surface(w);
  return w;
end $$;
-- A play of the drive card: the drive is named by its opening play, which names itself.
create function pg_temp.drive(post uuid, at timestamptz, of_drive uuid default null) returns uuid language plpgsql as $$
declare made uuid := gen_random_uuid();
begin
  insert into acts (id, character, kind, thread, payload, target_act_id, created_at)
  values (made, pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'mwdrive', 'reach', 'post', 'drive', coalesce(of_drive, made)), post, at);
  return made;
end $$;
create function pg_temp.gift(on_drive uuid, amount integer, at timestamptz) returns uuid language sql as $$
  select tests.act(pg_temp.fix('b'), 'donation', pg_temp.fix('t'), jsonb_build_object('amount', amount, 'overhead', 0, 'arrives', amount), on_drive, at)
$$;
create function pg_temp.coats(first integer, n integer, ch text default 'k') returns text language sql as $$
  select repeat('0', first) || repeat(ch, n) || repeat('0', 10000 - first - n)
$$;
-- A drawing by Bob and a wash by Ann, the post's author, through the functions the server calls.
create function pg_temp.draw(wall uuid, coats text, places jsonb default '[]') returns uuid language plpgsql as $$
declare made uuid;
begin
  perform tests.become_service();
  made := (draw_on_surface(pg_temp.fix('bob'), pg_temp.fix('b'), wall, '{"box": {"w": 60, "h": 40}, "groups": [{}]}'::jsonb, coats, places, 4000) ->> 'id')::uuid;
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
  select tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'mwrew', 'reach', 'post', 'ends', now() + interval '2 days', 'rewind_at', point), post, clock_timestamp())
$$;
create function pg_temp.layer(view jsonb, play uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(view -> 'picture' -> 'layers') e where e -> 'act' ->> 'id' = play::text
$$;
create function pg_temp.moments(post uuid) returns uuid[] language sql as $$
  select coalesce(array_agg(r.act order by r.n), '{}') from rewind_points(post) with ordinality r(act, at, kind, card, n)
$$;

-- ---- A wall as it stood: what surface_acts answered at the point ----
do $$
declare
  p uuid := pg_temp.post(); w uuid; blank uuid; plain uuid; d0 uuid; d1 uuid; d2 uuid; d3 uuid; point timestamptz; want jsonb; rw uuid; v jsonb; got jsonb;
  place constant jsonb := '{"kind": "image", "version": "x", "n": 0, "src": "a.png", "nth": 0, "x": 0.5, "y": 0.5}';
begin
  blank := pg_temp.wall(pg_temp.post(), pg_temp.m(5));
  w := pg_temp.wall(p, pg_temp.m(10));
  plain := pg_temp.play(p, pg_temp.m(11));
  d0 := pg_temp.draw(w, pg_temp.coats(0, 100));
  d1 := pg_temp.draw(w, pg_temp.coats(200, 100), jsonb_build_array(jsonb_build_object('grp', 0, 'version', p, 'place', place)));
  d2 := pg_temp.draw(w, pg_temp.coats(400, 100));
  perform pg_temp.wash(w, d0, pg_temp.coats(0, 100, 'E'));
  want := pg_temp.lens(w);
  point := clock_timestamp();
  -- Since the point: d2 washed away, half of d1 washed, another draw, and an edit (so today's places are for another version).
  perform pg_temp.wash(w, d2, pg_temp.coats(400, 100, 'E'));
  perform pg_temp.wash(w, d1, pg_temp.coats(200, 50, 'E'));
  d3 := pg_temp.draw(w, pg_temp.coats(600, 300));
  perform tests.act(pg_temp.fix('a'), 'edit', pg_temp.fix('t'), '{"body": "A wall of other words."}', p, clock_timestamp());
  rw := pg_temp.rewind(p, point);
  v := rewind_view(rw);
  got := pg_temp.layer(v, w) -> 'past';
  perform pg_temp.expect(got is not distinct from want, format('a wall''s layer should carry what surface_acts answered at the point (covered %s, older %s, draws %s): %s', want -> 'covered', want -> 'older',
    (select jsonb_agg(jsonb_build_array(x ->> 'id', x -> 'share')) from jsonb_array_elements(want -> 'acts') x),
    coalesce((got - 'acts')::text || ' ' || (select jsonb_agg(jsonb_build_array(x ->> 'id', x -> 'share'))::text from jsonb_array_elements(got -> 'acts') x), 'no past')));
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(got -> 'acts') x where x ->> 'id' = d2::text), 'a draw washed away after the point should be in past.acts');
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(got -> 'acts') x where x ->> 'id' in (d3::text, d0::text)), 'a draw added after the point, or washed away before it, should not be in past.acts');
  perform pg_temp.expect((got ->> 'covered')::integer = 200 and (got ->> 'older')::integer = 1, format('past should count the wall as it stood: covered %s, older %s', got -> 'covered', got -> 'older'));
  perform pg_temp.expect((select x -> 'places' from jsonb_array_elements(got -> 'acts') x where x ->> 'id' = d1::text) = jsonb_build_array(jsonb_build_object('grp', 0, 'place', place)), 'a draw''s places should be those for the version shown');
  perform pg_temp.expect(pg_temp.layer(v, plain) is not null and not (pg_temp.layer(v, plain) ? 'past'), 'a layer of a card with no surface and no drive should have no past key');
  declare rb uuid := pg_temp.rewind((select a.target_act_id from acts a where a.id = blank), clock_timestamp()); begin
  perform pg_temp.expect((pg_temp.layer(rewind_view(rb), blank) -> 'past') = '{"covered": 0, "acts": [], "older": 0}'::jsonb,
    'a wall nobody drew on should carry an empty past');
  end;
  -- Fixed as the rewind lands.
  perform pg_temp.draw(w, pg_temp.coats(2000, 100));
  perform pg_temp.expect(pg_temp.layer(rewind_view(rw), w) -> 'past' = want, 'a draw after the rewind landed changed its picture');

  -- A point at an edited version: the places are that version's.
  declare q uuid := pg_temp.post(); wq uuid; e uuid; dq uuid; want_q jsonb; at_q timestamptz; rq uuid;
  begin
    wq := pg_temp.wall(q, pg_temp.m(10));
    e := tests.act(pg_temp.fix('a'), 'edit', pg_temp.fix('t'), '{"body": "Edited before the drawing."}', q, clock_timestamp());
    dq := pg_temp.draw(wq, pg_temp.coats(0, 100), jsonb_build_array(jsonb_build_object('grp', 0, 'version', e, 'place', place)));
    want_q := pg_temp.lens(wq);
    at_q := clock_timestamp();
    perform tests.act(pg_temp.fix('a'), 'edit', pg_temp.fix('t'), '{"body": "Edited after the point."}', q, clock_timestamp());
    rq := pg_temp.rewind(q, at_q);
    perform pg_temp.expect(pg_temp.layer(rewind_view(rq), wq) -> 'past' = want_q, format('a wall on an edited version should carry that version''s places: %s', pg_temp.layer(rewind_view(rq), wq) -> 'past'));
  end;
end $$;

-- ---- A drive as it stood: only the gifts at or before the point ----
do $$
declare
  p uuid := pg_temp.post(); dr uuid; mate uuid; quiet uuid; i integer; want jsonb; rw uuid; v jsonb; got jsonb; point timestamptz := pg_temp.m(40);
begin
  dr := pg_temp.drive(p, pg_temp.m(10));
  mate := pg_temp.drive(p, pg_temp.m(11), dr);
  quiet := pg_temp.drive(pg_temp.post(), pg_temp.m(10));
  for i in 1..21 loop
    perform pg_temp.gift(dr, i, pg_temp.m(12 + i));
  end loop;
  -- Exactly at the point counts.
  perform pg_temp.gift(dr, 100, point);
  want := drive_gifts(array[dr]) -> 0;
  perform pg_temp.gift(dr, 500, pg_temp.m(41));
  perform pg_temp.gift(dr, 700, pg_temp.m(42));
  rw := pg_temp.rewind(p, point);
  v := rewind_view(rw);
  got := pg_temp.layer(v, dr) -> 'past';
  perform pg_temp.expect(got is not distinct from want,
    format('a drive''s layer should carry the drive_gifts element as it stood (drive %s, total %s, count %s): %s', want -> 'drive', want -> 'total', want -> 'count', coalesce((got - 'gifts')::text, 'no past')));
  perform pg_temp.expect((got ->> 'total')::integer = 331 and (got ->> 'count')::integer = 22 and jsonb_array_length(got -> 'gifts') = 20, format('total, count and the latest 20 at the point: %s', got - 'gifts'));
  perform pg_temp.expect(pg_temp.layer(v, mate) -> 'past' = got, format('each play of the drive should carry its drive''s past: %s', pg_temp.layer(v, mate) -> 'past'));
  declare rq uuid := pg_temp.rewind((select a.target_act_id from acts a where a.id = quiet), point); begin
    got := pg_temp.layer(rewind_view(rq), quiet) -> 'past';
  end;
  perform pg_temp.expect(got = jsonb_build_object('drive', quiet, 'total', 0, 'count', 0, 'gifts', '[]'::jsonb), format('a drive nobody gave to should carry an empty past: %s', got));
  perform pg_temp.gift(dr, 900, pg_temp.m(39));
  perform pg_temp.expect(pg_temp.layer(rewind_view(rw), dr) -> 'past' ->> 'total' = '331', 'a gift written after the rewind landed changed its picture');
end $$;

-- ---- The fifth reason a moment is offered: a draw, a wash or a donation after it on a play up then ----
do $$
declare
  p uuid; w uuid; d uuid; dr uuid; mate uuid; later uuid;
begin
  -- A draw.
  p := pg_temp.post(); w := pg_temp.wall(p, pg_temp.m(10));
  perform pg_temp.expect(pg_temp.moments(p) = array[p], format('an untouched wall should not be a moment: %s', pg_temp.moments(p)));
  d := pg_temp.draw(w, pg_temp.coats(0, 100));
  perform pg_temp.expect(pg_temp.moments(p) = array[p, w], format('a draw after a wall''s time should offer it: %s', pg_temp.moments(p)));
  perform pg_temp.expect(rewind_point_problem(p, w) is null, format('a wall drawn on since: %s', rewind_point_problem(p, w)));
  -- A wash alone, written as a stored wash is (the old shape, which takes nothing here).
  p := pg_temp.post(); w := pg_temp.wall(p, pg_temp.m(10));
  perform set_config('kayfabb.surface_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  values (pg_temp.fix('a'), 'wash', pg_temp.fix('t'), w, jsonb_build_object('strokes', '[]'::jsonb, 'cells', repeat('0', 10000), 'uncovered', 0, 'cut', '[]'::jsonb), pg_temp.m(20));
  perform set_config('kayfabb.surface_writer', '', true);
  perform pg_temp.expect(pg_temp.moments(p) = array[p, w], format('a wash after a wall''s time should offer it: %s', pg_temp.moments(p)));
  -- A donation, and one before T offers nothing at T.
  p := pg_temp.post(); dr := pg_temp.drive(p, pg_temp.m(10));
  perform pg_temp.gift(dr, 5, pg_temp.m(15));
  later := pg_temp.play(p, pg_temp.m(20));
  perform pg_temp.expect(not pg_temp.moments(p) @> array[later], format('a gift before T should offer nothing at T: %s', pg_temp.moments(p)));
  perform pg_temp.gift(dr, 5, pg_temp.m(25));
  perform pg_temp.expect(pg_temp.moments(p) @> array[later] and rewind_point_problem(p, later) is null, format('a gift after T on a drive up at T should offer T: %s', pg_temp.moments(p)));
  p := pg_temp.post(); dr := pg_temp.drive(p, pg_temp.m(10));
  perform pg_temp.expect(pg_temp.moments(p) = array[p], format('a drive nobody gave to should not be a moment: %s', pg_temp.moments(p)));
  perform pg_temp.gift(dr, 5, pg_temp.m(15));
  perform pg_temp.expect(pg_temp.moments(p) = array[p, dr] and rewind_point_problem(p, dr) is null, format('a gift after a drive''s time should offer it: %s', pg_temp.moments(p)));
  -- A gift names the drive's opening play, and changes every play of the drive up at T.
  p := pg_temp.post(); dr := pg_temp.drive(p, pg_temp.m(10)); mate := pg_temp.drive(p, pg_temp.m(20), dr);
  perform pg_temp.gift(dr, 5, pg_temp.m(15));
  perform pg_temp.expect(not pg_temp.moments(p) @> array[mate], format('a gift before a later play of the drive should offer nothing at its time: %s', pg_temp.moments(p)));
  perform pg_temp.gift(dr, 5, pg_temp.m(25));
  perform pg_temp.expect(pg_temp.moments(p) = array[p, dr, mate] and rewind_point_problem(p, mate) is null, format('a gift after T offers every play of the drive up at T: %s', pg_temp.moments(p)));
  -- Also where the play the gift names is not itself eligible (an admin ended it).
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'card_end', pg_temp.fix('t'), dr, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.card_end_writer', '', true);
  perform pg_temp.expect(pg_temp.moments(p) @> array[mate] and not pg_temp.moments(p) @> array[dr], format('a gift naming an ended opening play still offers the drive''s other plays: %s', pg_temp.moments(p)));
end $$;
