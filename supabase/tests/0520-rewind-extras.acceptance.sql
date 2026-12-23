-- Acceptance, the time machine moments plan, Task 7: the models read what the board shows (post_extras of a post under a live rewind). The cards are this file's own (me...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create temp table me_fix (label text primary key, id uuid not null);
grant all on me_fix to public;
create function pg_temp.fix(l text) returns uuid language sql as $$ select id from me_fix where label = l $$;
create function pg_temp.base() returns timestamptz language sql stable as $$ select now() - interval '1 hour' $$;
create function pg_temp.m(n numeric) returns timestamptz language sql stable as $$ select pg_temp.base() + n * interval '1 minute' $$;

do $$
declare
  ann uuid := tests.account('me-ann'); bob uuid := tests.account('me-bob'); adm uuid := tests.account('me-admin');
  a uuid := tests.character(ann, 'Me Ann'); b uuid := tests.character(bob, 'Me Bob'); t uuid := tests.thread('Me thread');
begin
  insert into admins (account) values (adm);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values
    ('mecard', 'Me Card', 'salty', 'common', 'cast', '{post}', null, 8),
    ('melegend', 'Me Legend', 'salty', 'legendary', 'cast', '{post}', null, 8);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, surface) values ('mewall', 'Me Wall', 'salty', 'rare', 'cast', '{post}', 1, true);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, rewind) values ('merew', 'Me Rewind', 'salty', 'rare', 'cast', '{post}', interval '3 days', 3, 'rare');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, writes) values ('mewrite', 'Me Write', 'salty', 'common', 'cast', '{post}', 8, true);
  insert into me_fix values ('ann', ann), ('bob', bob), ('admin', adm), ('a', a), ('b', b), ('t', t);
end $$;

create function pg_temp.post() returns uuid language sql as $$ select tests.post(pg_temp.fix('a'), pg_temp.fix('t'), 'As first posted.', pg_temp.base()) $$;
create function pg_temp.play(post uuid, at timestamptz, card text default 'mecard', extra jsonb default '{}') returns uuid language sql as $$
  select tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', card, 'reach', 'post', 'message', '', 'config', jsonb_build_object('tag', card)) || extra, post, at)
$$;
create function pg_temp.save(on_play uuid, mark text, at timestamptz) returns void language sql as $$
  insert into effect_state (play, state, saved_by, saved_at) values (on_play, jsonb_build_object('mark', mark), pg_temp.fix('a'), at)
  on conflict (play) do update set state = excluded.state, saved_at = excluded.saved_at
$$;
create function pg_temp.coats(first integer, n integer) returns text language sql as $$
  select repeat('0', first) || repeat('k', n) || repeat('0', 10000 - first - n)
$$;
create function pg_temp.draw(wall uuid, coats text) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform draw_on_surface(pg_temp.fix('bob'), pg_temp.fix('b'), wall, '{"box": {"w": 60, "h": 40}, "groups": [{}]}'::jsonb, coats, '[]'::jsonb, 4000);
  perform tests.unbecome();
end $$;
create function pg_temp.rewind(post uuid, point timestamptz, at timestamptz default clock_timestamp()) returns uuid language sql as $$
  select pg_temp.play(post, at, 'merew', jsonb_build_object('ends', now() + interval '2 days', 'rewind_at', point))
$$;
-- post_extras as the server reads it.
create function pg_temp.ex(post uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  got := post_extras(array[post]) -> 0;
  perform tests.unbecome();
  return got;
end $$;
-- A play as `plays` holds it.
create function pg_temp.item(play uuid, mark text default null, covered double precision default null, said text default null) returns jsonb language sql as $$
  select jsonb_build_object('play', a.id, 'card', a.payload ->> 'card', 'at', a.created_at, 'by', c.name, 'config', a.payload -> 'config',
                            'state', case when mark is not null then jsonb_build_object('mark', mark) end, 'text', said, 'covered', covered)
  from acts a join characters_public c on c.id = a."character" where a.id = play
$$;

-- ---- A post under a live rewind with a picture ----
do $$
declare
  p uuid := pg_temp.post(); wrote uuid; unwritten uuid; edited uuid; saved uuid; bare uuid; over uuid; gone uuid; wall uuid; between_point uuid; between_over uuid; rw uuid; after uuid; after_over uuid;
  point timestamptz; got jsonb; want jsonb;
begin
  saved := pg_temp.play(p, pg_temp.m(5));
  perform pg_temp.save(saved, 'as it stood', pg_temp.m(6));
  -- Up at the point, its end ahead. (One ended by its time since is the next block's: the point here is after now().)
  over := pg_temp.play(p, pg_temp.m(7), 'mecard', jsonb_build_object('ends', now() + interval '1 hour'));
  bare := pg_temp.play(p, pg_temp.m(8));
  gone := pg_temp.play(p, pg_temp.m(9));
  wall := pg_temp.play(p, pg_temp.m(10), 'mewall');
  perform open_surface(wall);
  perform pg_temp.draw(wall, pg_temp.coats(0, 300));
  wrote := pg_temp.play(p, pg_temp.m(11), 'mewrite');
  unwritten := pg_temp.play(p, pg_temp.m(12), 'mewrite');
  insert into card_texts (play, version, text) values (wrote, p, 'For what was shown.');
  point := clock_timestamp();
  perform pg_temp.draw(wall, pg_temp.coats(1000, 500));
  perform pg_temp.save(saved, 'since', clock_timestamp());
  perform pg_temp.save(bare, 'since', clock_timestamp());
  edited := tests.act(pg_temp.fix('a'), 'edit', pg_temp.fix('t'), '{"body": "Edited since."}', p, clock_timestamp());
  insert into card_texts (play, version, text) values (wrote, edited, 'For the new words.'), (unwritten, edited, 'Only for the new words.');
  between_point := pg_temp.play(p, clock_timestamp());
  between_over := pg_temp.play(p, clock_timestamp(), 'mecard', jsonb_build_object('ends', now() - interval '1 second'));
  rw := pg_temp.rewind(p, point);
  after := pg_temp.play(p, clock_timestamp(), 'melegend');
  after_over := pg_temp.play(p, clock_timestamp(), 'melegend', jsonb_build_object('ends', now() - interval '1 second'));
  insert into reaction_tallies (act, kind, count) values (p, 'up', 2);

  got := pg_temp.ex(p);
  want := jsonb_build_array(pg_temp.item(saved, 'as it stood'), pg_temp.item(over), pg_temp.item(bare), pg_temp.item(gone), pg_temp.item(wall, null, 300::double precision / 10000),
                            pg_temp.item(wrote, null, null, 'For what was shown.'), pg_temp.item(unwritten),
                            pg_temp.item(rw), pg_temp.item(after));
  perform pg_temp.expect(got -> 'plays' = want, format('plays should be the picture''s, in its states, then the rewind and what is in force after it: wanted %s, got %s', want, got -> 'plays'));
  perform pg_temp.expect(not got -> 'plays' @> jsonb_build_array(jsonb_build_object('play', between_point)), 'a play from between the point and the rewind should not be held');
  perform pg_temp.expect((got ->> 'rewoundTo')::timestamptz = point and got ->> 'body' = 'As first posted.' and got -> 'poll' = 'null'::jsonb and got -> 'reactions' = '{"up": 2}'::jsonb,
    format('rewoundTo, body, poll and reactions should be as before: %s', got - 'plays'));
  -- A play an admin ends after the rewind landed leaves.
  perform tests.become(pg_temp.fix('admin')); perform reverse_card(gone); perform tests.unbecome();
  got := pg_temp.ex(p);
  perform pg_temp.expect(got -> 'plays' = want - 3, format('a picture play an admin ended should leave: %s', got -> 'plays'));
  -- With the rewind ended, the post answers as with none: what is in force now, in its state now.
  perform tests.become(pg_temp.fix('admin')); perform reverse_card(rw); perform tests.unbecome();
  got := pg_temp.ex(p);
  perform pg_temp.expect((select jsonb_agg(e ->> 'play') from jsonb_array_elements(got -> 'plays') e) = jsonb_build_array(saved, over, bare, wall, wrote, unwritten, between_point, after)
    and got -> 'rewoundTo' = 'null'::jsonb and not got ? 'body' and got -> 'plays' -> 0 -> 'state' = '{"mark": "since"}'::jsonb and (got -> 'plays' -> 3 ->> 'covered')::double precision = 800::double precision / 10000,
    format('with no live rewind, post_extras should answer as before: %s', got));
end $$;

-- ---- A play up at the point that its time has ended since is held ----
do $$
declare
  p uuid := pg_temp.post(); over uuid; rw uuid; got jsonb;
begin
  over := pg_temp.play(p, pg_temp.m(7), 'mecard', jsonb_build_object('ends', pg_temp.m(30)));
  rw := pg_temp.rewind(p, pg_temp.m(10));
  got := pg_temp.ex(p);
  perform pg_temp.expect(got -> 'plays' = jsonb_build_array(pg_temp.item(over), pg_temp.item(rw)), format('a picture play that has ended since should be held: %s', got -> 'plays'));
end $$;

-- ---- A rewind with no picture answers as before ----
do $$
declare
  p uuid := pg_temp.post(); x uuid; y uuid; rw uuid := gen_random_uuid(); got jsonb; want jsonb;
begin
  x := pg_temp.play(p, pg_temp.m(5));
  y := pg_temp.play(p, pg_temp.m(20));
  perform pg_temp.save(x, 'now', pg_temp.m(30));
  -- Played before the picture was kept: written with the triggers stood down, then given its play_post row.
  set local session_replication_role = replica;
  insert into acts (id, character, kind, thread, payload, target_act_id, created_at)
  values (rw, pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'merew', 'reach', 'post', 'message', '', 'config', jsonb_build_object('tag', 'merew'), 'ends', now() + interval '2 days', 'rewind_at', pg_temp.m(10)), p, pg_temp.m(40));
  set local session_replication_role = origin;
  perform refresh_play_post(rw);
  got := pg_temp.ex(p);
  want := jsonb_build_object('post', p, 'poll', null, 'plays', jsonb_build_array(pg_temp.item(x, 'now'), pg_temp.item(y), pg_temp.item(rw)), 'reactions', '{}'::jsonb,
                             'rewoundTo', pg_temp.m(10), 'body', 'As first posted.');
  perform pg_temp.expect(got = want, format('a rewind with no picture should answer as before: wanted %s, got %s', want, got));
end $$;

-- ---- Two live rewinds: the latest played decides ----
do $$
declare
  p uuid := pg_temp.post(); q uuid := pg_temp.post(); x uuid; y uuid; older uuid; newer uuid := gen_random_uuid(); got jsonb; want jsonb; z uuid; w uuid; bare_rw uuid := gen_random_uuid(); kept uuid;
begin
  -- The latest has no picture, the older one has: the post answers as before.
  x := pg_temp.play(p, pg_temp.m(5));
  y := pg_temp.play(p, pg_temp.m(20));
  older := pg_temp.rewind(p, pg_temp.m(10), pg_temp.m(35));
  set local session_replication_role = replica;
  insert into acts (id, character, kind, thread, payload, target_act_id, created_at)
  values (newer, pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'merew', 'reach', 'post', 'message', '', 'config', jsonb_build_object('tag', 'merew'), 'ends', now() + interval '2 days', 'rewind_at', pg_temp.m(12)), p, pg_temp.m(40));
  set local session_replication_role = origin;
  perform refresh_play_post(newer);
  got := pg_temp.ex(p);
  want := jsonb_build_object('post', p, 'poll', null, 'plays', jsonb_build_array(pg_temp.item(x), pg_temp.item(y), pg_temp.item(older), pg_temp.item(newer)), 'reactions', '{}'::jsonb,
                             'rewoundTo', pg_temp.m(12), 'body', 'As first posted.');
  perform pg_temp.expect(got = want, format('where the latest played rewind has no picture, the post should answer as before: wanted %s, got %s', want, got));
  -- The latest has a picture, the older one none: the latest's picture decides.
  z := pg_temp.play(q, pg_temp.m(5));
  w := pg_temp.play(q, pg_temp.m(20));
  set local session_replication_role = replica;
  insert into acts (id, character, kind, thread, payload, target_act_id, created_at)
  values (bare_rw, pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'merew', 'reach', 'post', 'message', '', 'config', jsonb_build_object('tag', 'merew'), 'ends', now() + interval '2 days', 'rewind_at', pg_temp.m(12)), q, pg_temp.m(35));
  set local session_replication_role = origin;
  perform refresh_play_post(bare_rw);
  kept := pg_temp.rewind(q, pg_temp.m(10), pg_temp.m(40));
  got := pg_temp.ex(q);
  perform pg_temp.expect(got -> 'plays' = jsonb_build_array(pg_temp.item(z), pg_temp.item(kept)), format('where the latest played rewind has a picture, it decides: %s', got -> 'plays'));
end $$;
