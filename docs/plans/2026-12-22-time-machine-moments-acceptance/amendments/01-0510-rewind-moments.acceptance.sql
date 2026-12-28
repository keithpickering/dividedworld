-- Acceptance, the time machine moments plan, Task 1: the server keeps the picture and answers it (rewind_points, rewind_point_at, rewind_point_problem, rewind_view,
-- edit_states, rewind_layers, rewind_pictures). The cards are this file's own (mm...). The edit grace is the fixtures' (two minutes).
-- "base" is an hour ago in every block; a post's first point is base + 2 minutes.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

create temp table mm_fix (label text primary key, id uuid not null);
grant all on mm_fix to public;
create function pg_temp.fix(l text) returns uuid language sql as $$ select id from mm_fix where label = l $$;
create function pg_temp.base() returns timestamptz language sql stable as $$ select now() - interval '1 hour' $$;
create function pg_temp.m(n numeric) returns timestamptz language sql stable as $$ select pg_temp.base() + n * interval '1 minute' $$;

do $$
declare
  ann uuid := tests.account('mm-ann'); bob uuid := tests.account('mm-bob'); adm uuid := tests.account('mm-admin');
  a uuid := tests.character(ann, 'Mm Ann'); b uuid := tests.character(bob, 'Mm Bob'); t uuid := tests.thread('Mm thread');
begin
  insert into admins (account) values (adm);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values
    ('mmcard', 'Mm Card', 'salty', 'common', 'cast', '{post}', null, 8),
    ('mmmulti', 'Mm Multi', 'salty', 'common', 'cast', '{post,character,thread}', interval '1 day', 8);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('mmveil', 'Mm Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, rewind) values ('mmrew', 'Mm Rewind', 'salty', 'rare', 'cast', '{post}', interval '3 days', 3, 'rare');
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, stack) values ('mmback', 'Mm Back', 'salty', 'common', 'set', '{"trigger": {"on": "visit"}}', '{post}', 1);
  insert into mm_fix values ('ann', ann), ('bob', bob), ('admin', adm), ('a', a), ('b', b), ('t', t);
end $$;

-- A post at base, a card played on it, an edit, a saved state.
create function pg_temp.post(body text default 'Words.', at timestamptz default null) returns uuid language sql as $$
  select tests.post(pg_temp.fix('a'), pg_temp.fix('t'), body, coalesce(at, pg_temp.base()))
$$;
create function pg_temp.play(post uuid, at timestamptz, extra jsonb default '{}', card text default 'mmcard') returns uuid language sql as $$
  select tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', card, 'reach', 'post') || extra, post, at)
$$;
create function pg_temp.edit(post uuid, at timestamptz, body text default 'Edited.') returns uuid language sql as $$
  select tests.act(pg_temp.fix('a'), 'edit', pg_temp.fix('t'), jsonb_build_object('body', body), post, at)
$$;
create function pg_temp.save(on_play uuid, mark text, at timestamptz) returns void language sql as $$
  insert into effect_state (play, state, saved_by, saved_at) values (on_play, jsonb_build_object('mark', mark), pg_temp.fix('a'), at)
  on conflict (play) do update set state = excluded.state, saved_at = excluded.saved_at
$$;
create function pg_temp.back(post uuid, at timestamptz) returns uuid language plpgsql as $$
declare s uuid;
begin
  -- A card is set face down by the post's own author.
  s := tests.act(pg_temp.fix('a'), 'set', pg_temp.fix('t'), '{}', post, at);
  insert into face_down (play, account, card, post, thread, round, ends_at) values (s, pg_temp.fix('ann'), 'mmback', post, pg_temp.fix('t'), 1, now() + interval '1 day');
  return s;
end $$;
create function pg_temp.rewind(post uuid, point timestamptz, at timestamptz default null) returns uuid language sql as $$
  select tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'mmrew', 'reach', 'post', 'ends', now() + interval '2 days', 'rewind_at', point), post,
                   coalesce(at, now() - interval '1 minute'))
$$;
create function pg_temp.moments(post uuid) returns uuid[] language sql as $$
  select coalesce(array_agg(r.act order by r.n), '{}') from rewind_points(post) with ordinality r(act, at, kind, card, n)
$$;
create function pg_temp.listed(post uuid) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_array(r.act, r.at, r.kind, r.card) order by r.n), '[]') from rewind_points(post) with ordinality r(act, at, kind, card, n)
$$;
create function pg_temp.row_of(act uuid, at timestamptz, kind text, card text default null) returns jsonb language sql as $$
  select jsonb_build_array(act, at, kind, card)
$$;
create function pg_temp.same_words() returns text language sql as $$ select 'this post shows the same at that point as it does now'::text $$;
create function pg_temp.pick_words() returns text language sql as $$ select 'pick a point from this post''s History'::text $$;

-- ---- The list: first, edit and play, oldest first, with their times, kinds and cards; the same for every caller ----
do $$
declare
  p uuid := pg_temp.post(); p1 uuid; e1 uuid; e2 uuid; got jsonb; want jsonb; who uuid;
begin
  p1 := pg_temp.play(p, pg_temp.m(5));
  e1 := pg_temp.edit(p, pg_temp.m(10), 'One.');
  e2 := pg_temp.edit(p, pg_temp.m(20), 'Two.');
  got := pg_temp.listed(p);
  want := jsonb_build_array(pg_temp.row_of(p, pg_temp.m(2), 'first'), pg_temp.row_of(p1, pg_temp.m(5), 'play', 'mmcard'), pg_temp.row_of(e1, pg_temp.m(10), 'edit'));
  perform pg_temp.expect(got = want, format('rewind_points should list the post (its time plus the grace), then the play, then the first edit, oldest first, and not the latest edit: wanted %s, got %s', want, got));
  foreach who in array array[pg_temp.fix('ann'), pg_temp.fix('bob'), pg_temp.fix('admin')] loop
    perform tests.become(who); got := pg_temp.listed(p); perform tests.unbecome();
    perform pg_temp.expect(got = want, format('rewind_points should be the same for every caller: %s', got));
  end loop;
  perform tests.become_service(); got := pg_temp.listed(p); perform tests.unbecome();
  perform pg_temp.expect(got = want, format('rewind_points should be the same for the service role: %s', got));
  perform pg_temp.expect(has_function_privilege('authenticated', 'rewind_points(uuid)', 'execute') and has_function_privilege('service_role', 'rewind_points(uuid)', 'execute')
    and not has_function_privilege('anon', 'rewind_points(uuid)', 'execute'), 'rewind_points should be granted to authenticated and service_role, and not to anon');
  -- rewind_point_at: as before for the post and its edits, and an eligible play's own time.
  perform pg_temp.expect(rewind_point_at(p, p) = pg_temp.m(2) and rewind_point_at(p, e1) = pg_temp.m(10) and rewind_point_at(p, e2) = pg_temp.m(20), 'rewind_point_at should answer the post and its edits as before');
  perform pg_temp.expect(rewind_point_at(p, p1) = pg_temp.m(5), format('rewind_point_at should give an eligible play''s own time: %s', rewind_point_at(p, p1)));
  -- rewind_point_problem: null for every offered moment; the same-words for an edit not offered.
  perform pg_temp.expect(rewind_point_problem(p, p) is null and rewind_point_problem(p, p1) is null and rewind_point_problem(p, e1) is null,
    format('rewind_point_problem should be null for every offered moment: %s / %s / %s', rewind_point_problem(p, p), rewind_point_problem(p, p1), rewind_point_problem(p, e1)));
  perform pg_temp.expect(rewind_point_problem(p, e2) is not distinct from pg_temp.same_words(), format('the latest edit with nothing after it: %s', rewind_point_problem(p, e2)));
end $$;

-- ---- Each reason a moment is offered, alone ----
do $$
declare
  p uuid; x uuid; y uuid; e uuid;
begin
  -- Nothing at all.
  p := pg_temp.post();
  perform pg_temp.expect(pg_temp.moments(p) = '{}', format('a post never edited and never played on should offer nothing: %s', pg_temp.listed(p)));
  perform pg_temp.expect(rewind_point_problem(p, p) is not distinct from pg_temp.same_words(), format('the post with nothing after it: %s', rewind_point_problem(p, p)));
  -- 2: a play after T that still shows. The play's own time is not offered: it shows as it does now.
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(10));
  perform pg_temp.expect(pg_temp.moments(p) = array[p], format('a live play offers the point before it and not its own: %s', pg_temp.listed(p)));
  perform pg_temp.expect(rewind_point_problem(p, x) is not distinct from pg_temp.same_words(), format('an eligible play that is not offered: %s', rewind_point_problem(p, x)));
  perform pg_temp.expect(rewind_point_at(p, x) = pg_temp.m(10), 'an eligible play that is not offered still names its own time');
  -- 1: an edit saved after a play's time.
  e := pg_temp.edit(p, pg_temp.m(20));
  perform pg_temp.expect(pg_temp.moments(p) = array[p, x], format('an edit after a play offers the play''s time: %s', pg_temp.listed(p)));
  -- 3: a play up at T that has ended by now, by time.
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(10), jsonb_build_object('ends', now() - interval '5 minutes'));
  perform pg_temp.expect(pg_temp.moments(p) = array[x], format('a play whose time is up is a moment, and the point before it is not: %s', pg_temp.listed(p)));
  perform pg_temp.expect(rewind_point_problem(p, x) is null, format('an ended play''s moment: %s', rewind_point_problem(p, x)));
  -- A later play's time is offered for an earlier play up then and ended since; not for one that ended before it.
  p := pg_temp.post();
  x := pg_temp.play(p, pg_temp.m(10), jsonb_build_object('ends', now() - interval '5 minutes'));
  y := pg_temp.play(p, pg_temp.m(20));
  perform pg_temp.expect(pg_temp.moments(p) @> array[y], format('a moment with an earlier play up then and ended since should be offered: %s', pg_temp.listed(p)));
  p := pg_temp.post();
  x := pg_temp.play(p, pg_temp.m(10), jsonb_build_object('ends', pg_temp.m(15)));
  y := pg_temp.play(p, pg_temp.m(20));
  perform pg_temp.expect(pg_temp.moments(p) = array[p, x], format('a play that ended before T is not up at T: %s', pg_temp.listed(p)));
  -- 3, ended by an event: cut by a later card (play_post.over_at). The cutting card is instant, so it is no moment.
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(10));
  y := pg_temp.play(p, pg_temp.m(20), jsonb_build_object('instant', true, 'cut', jsonb_build_object('play', x)));
  perform pg_temp.expect(pg_temp.moments(p) = array[x], format('a cut play is a moment: %s', pg_temp.listed(p)));
  -- 4: an eligible play up at T whose saved state is later than T.
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(10));
  perform pg_temp.save(x, 'saved', pg_temp.m(30));
  perform pg_temp.expect(pg_temp.moments(p) = array[p, x], format('a play whose state was saved after T is a moment at T: %s', pg_temp.listed(p)));
  perform pg_temp.expect(rewind_point_problem(p, x) is null, format('a play saved since: %s', rewind_point_problem(p, x)));
  -- The first point is offered for a play up then (played inside the grace) and saved, or ended, since.
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(1));
  perform pg_temp.expect(not pg_temp.moments(p) @> array[p], format('a play from before the first point, unchanged since, does not offer it: %s', pg_temp.listed(p)));
  perform pg_temp.save(x, 'saved', pg_temp.m(30));
  perform pg_temp.expect(pg_temp.moments(p) @> array[p], format('the first point is offered for a play up then and saved since: %s', pg_temp.listed(p)));
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(1), jsonb_build_object('ends', now() - interval '5 minutes'));
  perform pg_temp.expect(pg_temp.moments(p) @> array[p], format('the first point is offered for a play up then and ended since: %s', pg_temp.listed(p)));
  -- A point still to come is never offered.
  p := pg_temp.post('Just posted.', now() - interval '1 minute'); x := pg_temp.play(p, now() + interval '90 seconds');
  perform pg_temp.expect(not pg_temp.moments(p) @> array[p], format('a point after now was offered: %s', pg_temp.listed(p)));
  perform pg_temp.expect(rewind_point_problem(p, p) is not distinct from pg_temp.same_words(), format('a point still to come: %s', rewind_point_problem(p, p)));
end $$;

-- ---- Inside the edit grace: a play there is its own moment, and an edit there counts as an edit after T ----
do $$
declare
  p uuid; x uuid;
begin
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(1)); perform pg_temp.edit(p, pg_temp.m(20));
  perform pg_temp.expect(pg_temp.listed(p) = jsonb_build_array(pg_temp.row_of(x, pg_temp.m(1), 'play', 'mmcard'), pg_temp.row_of(p, pg_temp.m(2), 'first')),
    format('a play that landed inside the grace is a moment like any other, before the first point: %s', pg_temp.listed(p)));
  perform pg_temp.expect(rewind_point_problem(p, x) is null and rewind_point_at(p, x) = pg_temp.m(1), format('a play inside the grace: %s / %s', rewind_point_problem(p, x), rewind_point_at(p, x)));
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(0.5)); perform pg_temp.edit(p, pg_temp.m(1), 'Inside.');
  perform pg_temp.expect(pg_temp.moments(p) = array[x] and rewind_point_problem(p, x) is null, format('an edit inside the grace, saved after T, offers T: %s', pg_temp.listed(p)));
end $$;

-- ---- An id that is no post has no moments ----
do $$
declare
  p uuid := pg_temp.post(); x uuid; e uuid;
begin
  x := pg_temp.play(p, pg_temp.m(10)); e := pg_temp.edit(p, pg_temp.m(20));
  perform pg_temp.expect((select count(*) from rewind_points(e)) = 0 and (select count(*) from rewind_points(x)) = 0 and (select count(*) from rewind_points(gen_random_uuid())) = 0
    and (select count(*) from rewind_points(null)) = 0, 'an id that is no post should give no rows');
end $$;

-- ---- What is never a moment, and the three sentences ----
do $$
declare
  p uuid; other uuid; caught uuid; instant uuid; ended uuid; refunded uuid; beyond uuid; rew uuid; back uuid; x uuid; e_in uuid; e_edge uuid; other_e uuid; other_x uuid; u uuid; n integer := 0;
  past jsonb; before jsonb; before_words text[]; after_words text[];
begin
  past := jsonb_build_object('ends', now() - interval '5 minutes');
  p := pg_temp.post();
  caught := pg_temp.play(p, pg_temp.m(10), past || '{"caught": "x"}');
  instant := pg_temp.play(p, pg_temp.m(11), past || '{"instant": true}');
  -- No time up: only the admin's end ends it, and a state saved since would offer it if it were eligible.
  ended := pg_temp.play(p, pg_temp.m(12));
  perform pg_temp.save(ended, 'ended', pg_temp.m(30));
  perform tests.become(pg_temp.fix('admin')); perform reverse_card(ended); perform tests.unbecome();
  refunded := pg_temp.play(p, pg_temp.m(13), past);
  insert into card_write_refunds (play, amount) values (refunded, null);
  beyond := tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), past || jsonb_build_object('card', 'mmmulti', 'reach', 'thread', 'thread', pg_temp.fix('t')), p, pg_temp.m(14));
  rew := pg_temp.play(p, pg_temp.m(15), past || jsonb_build_object('rewind_at', pg_temp.m(2)), 'mmrew');
  back := pg_temp.back(p, pg_temp.m(16));
  perform pg_temp.save(back, 'back', pg_temp.m(30));
  perform pg_temp.expect(pg_temp.moments(p) = '{}', format('a caught, instant, admin-ended, refunded, thread-reach or rewind play, or a back, was offered or offered a point: %s', pg_temp.listed(p)));
  foreach u in array array[caught, instant, ended, refunded, beyond, rew, back, gen_random_uuid()] loop
    n := n + 1;
    perform pg_temp.expect(rewind_point_problem(p, u) is not distinct from pg_temp.pick_words(), format('case %s, no version and no eligible play: %s', n, rewind_point_problem(p, u)));
    perform pg_temp.expect(rewind_point_at(p, u) is null, format('case %s, no version and no eligible play, named a time: %s', n, rewind_point_at(p, u)));
  end loop;
  other := pg_temp.post(); other_e := pg_temp.edit(other, pg_temp.m(10)); other_x := pg_temp.play(other, pg_temp.m(11), past);
  perform pg_temp.expect(rewind_point_problem(p, other_e) is not distinct from pg_temp.pick_words() and rewind_point_problem(p, other_x) is not distinct from pg_temp.pick_words()
    and rewind_point_problem(p, null) is not distinct from pg_temp.pick_words() and rewind_point_at(p, other_x) is null, 'another post''s edit or play, or no act, should not be a point of this one');
  -- An edit inside the grace, and exactly at its end.
  e_in := pg_temp.edit(p, pg_temp.m(1), 'Inside.'); e_edge := pg_temp.edit(p, pg_temp.m(2), 'At the edge.');
  perform pg_temp.expect(rewind_point_problem(p, e_in) is not distinct from 'that version was saved in the edit grace window, so it is part of the post as first posted'
    and rewind_point_problem(p, e_edge) is not distinct from 'that version was saved in the edit grace window, so it is part of the post as first posted',
    format('an edit inside the grace: %s / %s', rewind_point_problem(p, e_in), rewind_point_problem(p, e_edge)));
  perform pg_temp.expect(not pg_temp.moments(p) && array[e_in, e_edge], format('an edit inside the grace was listed: %s', pg_temp.listed(p)));

  -- A back is never a moment, sprung or not, and setting one changes no answer.
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(10)); u := pg_temp.edit(p, pg_temp.m(20)); ended := pg_temp.edit(p, pg_temp.m(30));
  before := pg_temp.listed(p);
  before_words := array[rewind_point_problem(p, p), rewind_point_problem(p, x), rewind_point_problem(p, u), rewind_point_problem(p, ended)];
  back := pg_temp.back(p, pg_temp.m(40));
  after_words := array[rewind_point_problem(p, p), rewind_point_problem(p, x), rewind_point_problem(p, u), rewind_point_problem(p, ended)];
  perform pg_temp.expect(pg_temp.listed(p) = before and after_words is not distinct from before_words, format('setting a back changed an answer: %s then %s', before, pg_temp.listed(p)));
  perform tests.act(pg_temp.fix('a'), 'spring', pg_temp.fix('t'), jsonb_build_object('set', back::text, 'card', 'mmback', 'trigger', 'cast', 'did', 'lockedOut', 'locks', pg_temp.fix('a')::text, 'until', (now() + interval '1 day')::text), p, pg_temp.m(41));
  perform pg_temp.expect(not pg_temp.moments(p) @> array[back] and rewind_point_problem(p, back) is not distinct from pg_temp.pick_words(), format('a sprung back was a moment: %s', pg_temp.listed(p)));
end $$;

-- ---- At one instant the order is by act ----
do $$
declare
  p uuid := pg_temp.post(); x uuid; y uuid;
begin
  x := pg_temp.play(p, pg_temp.m(10), jsonb_build_object('ends', now() - interval '5 minutes'));
  y := pg_temp.play(p, pg_temp.m(10), jsonb_build_object('ends', now() - interval '5 minutes'));
  perform pg_temp.expect(pg_temp.moments(p) = array[least(x, y), greatest(x, y)], format('two moments at one instant should be ordered by act: %s', pg_temp.listed(p)));
end $$;

-- ---- At most 101 rows: the first moment if it is offered, and the newest 100 others ----
do $$
declare
  p uuid := pg_temp.post(); ids uuid[] := '{}'; i integer; got uuid[]; e uuid;
begin
  for i in 1..105 loop
    ids := ids || pg_temp.play(p, pg_temp.m(5 + i * 0.25), jsonb_build_object('ends', now() - interval '1 minute'));
  end loop;
  got := pg_temp.moments(p);
  perform pg_temp.expect(got = ids[6:105], format('with 105 offered moments and no first, the newest 100: got %s rows', cardinality(got)));
  e := pg_temp.edit(p, pg_temp.m(50));
  got := pg_temp.moments(p);
  perform pg_temp.expect(got = array[p] || ids[7:105] || e, format('with the first offered too, it and the newest 100 others: got %s rows, first %s', cardinality(got), got[1] = p));
  perform pg_temp.expect(rewind_point_problem(p, ids[1]) is null, format('a moment left out only by the cap is no problem: %s', rewind_point_problem(p, ids[1])));
end $$;

-- ---- edit_states: what an edit copies ----
do $$
declare
  p uuid := pg_temp.post(); other uuid := pg_temp.post(); x uuid; y uuid; bare uuid; beyond uuid; back uuid; spring uuid; ox uuid; e1 uuid; e2 uuid; e3 uuid; got jsonb; want jsonb;
begin
  x := pg_temp.play(p, pg_temp.m(5)); perform pg_temp.save(x, 'x1', pg_temp.m(6));
  -- y lands after x saved: y's moment holds x1 already, so no edit copies it again.
  y := pg_temp.play(p, pg_temp.m(7)); perform pg_temp.save(y, 'y1', pg_temp.m(8));
  bare := pg_temp.play(p, pg_temp.m(9));
  perform pg_temp.save(x, 'x2', pg_temp.m(10));
  beyond := tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'mmmulti', 'reach', 'thread', 'thread', pg_temp.fix('t')), p, pg_temp.m(11));
  perform pg_temp.save(beyond, 'beyond', pg_temp.m(12));
  ox := pg_temp.play(other, pg_temp.m(5)); perform pg_temp.save(ox, 'other', pg_temp.m(6));
  back := pg_temp.back(p, pg_temp.m(13));
  spring := tests.act(pg_temp.fix('a'), 'spring', pg_temp.fix('t'), jsonb_build_object('set', back::text, 'card', 'mmback', 'trigger', 'cast', 'did', 'returned'), p, pg_temp.m(14));
  -- The back and its spring are layers: they land after every save above, so their moments hold them; save again.
  perform pg_temp.save(x, 'x3', pg_temp.m(15)); perform pg_temp.save(back, 'back1', pg_temp.m(16)); perform pg_temp.save(spring, 'spring1', pg_temp.m(17));
  e1 := pg_temp.edit(p, pg_temp.m(20));
  select coalesce(jsonb_object_agg(s.layer, jsonb_build_array(s.state, s.saved_at)), '{}') into got from edit_states s where s.edit = e1;
  -- y1 was copied by the later layers' moments, so it is not later than every copy.
  want := jsonb_build_object(x, jsonb_build_array('{"mark": "x3"}'::jsonb, pg_temp.m(15)), back, jsonb_build_array('{"mark": "back1"}'::jsonb, pg_temp.m(16)),
                             spring, jsonb_build_array('{"mark": "spring1"}'::jsonb, pg_temp.m(17)));
  perform pg_temp.expect(got = want, format('an edit should copy each card, set and spring state saved since every copy of it, on the post''s own reach: wanted %s, got %s', want, got));
  e2 := pg_temp.edit(p, pg_temp.m(21));
  perform pg_temp.expect((select count(*) from edit_states s where s.edit = e2) = 0, 'an edit with no save since the last copy should copy nothing');
  perform pg_temp.save(x, 'x4', pg_temp.m(22));
  e3 := pg_temp.edit(p, pg_temp.m(23));
  select coalesce(jsonb_object_agg(s.layer, s.state), '{}') into got from edit_states s where s.edit = e3;
  perform pg_temp.expect(got = jsonb_build_object(x, '{"mark": "x4"}'::jsonb), format('a save since the last copy should be copied at the next edit: %s', got));
end $$;

-- ---- The picture: which plays it holds, in what state, fixed as the rewind lands ----
do $$
declare
  p uuid := pg_temp.post('Pictured.'); point timestamptz := pg_temp.m(30);
  edit_copy uuid; bare uuid; moment_copy uuid; row_only uuid; at_edge uuid; late_state uuid; three uuid; landed_at uuid; after_point uuid; ends_at_point uuid; ends_after uuid; ends_before uuid;
  cut_before uuid; cut_after uuid; caught uuid; instant uuid; refunded uuid; beyond uuid; old_rew uuid; back uuid; gone_before uuid; gone_after uuid; tie1 uuid; tie2 uuid; unsaved uuid;
  only_edit uuid; refunded_later uuid; cut_later uuid; spent_later uuid; out_later uuid; rw uuid; v jsonb; got uuid[]; want uuid[]; l jsonb; states_before jsonb; states_after jsonb; before jsonb; who uuid; other_view jsonb;
begin
  moment_copy := pg_temp.play(p, pg_temp.m(3)); perform pg_temp.save(moment_copy, 'moment', pg_temp.m(3.5));
  bare := pg_temp.play(p, pg_temp.m(4));
  -- moment_copy's only state at or before the point is the copy bare's landing took.
  perform pg_temp.save(moment_copy, 'late', pg_temp.m(45));
  edit_copy := pg_temp.play(p, pg_temp.m(5)); perform pg_temp.save(edit_copy, 'first save', pg_temp.m(6));
  only_edit := pg_temp.play(p, pg_temp.m(6.5)); perform pg_temp.save(only_edit, 'older', pg_temp.m(6.6));
  three := pg_temp.play(p, pg_temp.m(7)); perform pg_temp.save(edit_copy, 'second save', pg_temp.m(8));
  perform pg_temp.save(three, 'by moment', pg_temp.m(8));
  tie1 := pg_temp.play(p, pg_temp.m(9)); tie2 := pg_temp.play(p, pg_temp.m(9));
  perform pg_temp.save(three, 'by edit', pg_temp.m(10));
  perform pg_temp.edit(p, pg_temp.m(11), 'Pictured, edited.');
  -- edit_copy's "second save" was copied by the landings above; three's "by edit" by this edit. Both are replaced after the point.
  perform pg_temp.save(edit_copy, 'late', pg_temp.m(46));
  perform pg_temp.save(three, 'by row', pg_temp.m(12));
  row_only := pg_temp.play(p, pg_temp.m(13));
  perform pg_temp.save(row_only, 'row', pg_temp.m(14));
  unsaved := pg_temp.play(p, pg_temp.m(15));
  at_edge := pg_temp.play(p, pg_temp.m(16)); perform pg_temp.save(at_edge, 'at the point', point);
  late_state := pg_temp.play(p, pg_temp.m(17)); perform pg_temp.save(late_state, 'late', pg_temp.m(31));
  ends_at_point := pg_temp.play(p, pg_temp.m(18), jsonb_build_object('ends', point));
  ends_after := pg_temp.play(p, pg_temp.m(19), jsonb_build_object('ends', pg_temp.m(50)));
  ends_before := pg_temp.play(p, pg_temp.m(19.5), jsonb_build_object('ends', pg_temp.m(20)));
  cut_before := pg_temp.play(p, pg_temp.m(20));
  perform pg_temp.play(p, pg_temp.m(21), jsonb_build_object('instant', true, 'cut', jsonb_build_object('play', cut_before)));
  cut_after := pg_temp.play(p, pg_temp.m(22));
  caught := pg_temp.play(p, pg_temp.m(23), '{"caught": "x"}');
  instant := pg_temp.play(p, pg_temp.m(23.5), '{"instant": true}');
  refunded := pg_temp.play(p, pg_temp.m(24)); insert into card_write_refunds (play, amount) values (refunded, null);
  beyond := tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'mmmulti', 'reach', 'thread', 'thread', pg_temp.fix('t'), 'ends', now() + interval '1 day'), p, pg_temp.m(25));
  old_rew := pg_temp.play(p, pg_temp.m(26), jsonb_build_object('rewind_at', pg_temp.m(2), 'ends', now() + interval '1 day'), 'mmrew');
  back := pg_temp.back(p, pg_temp.m(27));
  gone_before := pg_temp.play(p, pg_temp.m(28));
  perform tests.become(pg_temp.fix('admin')); perform reverse_card(gone_before); perform tests.unbecome();
  -- Ended some way after the rewind lands (below), or run out since it landed (the rewind is played a minute ago).
  refunded_later := pg_temp.play(p, pg_temp.m(28.2));
  cut_later := pg_temp.play(p, pg_temp.m(28.4));
  spent_later := pg_temp.play(p, pg_temp.m(28.6));
  out_later := pg_temp.play(p, pg_temp.m(28.8), jsonb_build_object('ends', now() - interval '30 seconds'));
  gone_after := pg_temp.play(p, pg_temp.m(29));
  landed_at := pg_temp.play(p, point);
  after_point := pg_temp.play(p, pg_temp.m(31));
  perform pg_temp.play(p, pg_temp.m(40), jsonb_build_object('instant', true, 'cut', jsonb_build_object('play', cut_after)));

  -- only_edit's newest state at or before the point is in an edit's copy alone: saved after the last landing, copied by this edit, then replaced after the point.
  perform pg_temp.save(only_edit, 'by edit', pg_temp.m(28.5));
  perform pg_temp.edit(p, pg_temp.m(29), 'Pictured, edited again.');
  perform pg_temp.save(only_edit, 'late', pg_temp.m(48));

  select coalesce(jsonb_agg(to_jsonb(s) order by s.play), '[]') into states_before from effect_state s;
  rw := pg_temp.rewind(p, point);
  select coalesce(jsonb_agg(to_jsonb(s) order by s.play), '[]') into states_after from effect_state s;
  perform pg_temp.expect(states_after = states_before, 'a rewind wrote effect_state');

  v := rewind_view(rw);
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(v) k) = array['at', 'picture', 'play', 'post', 'standIn', 'version'], format('rewind_view should answer play, post, at, version, picture and standIn: %s', (select array_agg(k) from jsonb_object_keys(v) k)));
  select coalesce(array_agg((x.e -> 'act' ->> 'id')::uuid order by x.n), '{}') into got from jsonb_array_elements(v -> 'picture' -> 'layers') with ordinality x(e, n);
  want := array[moment_copy, bare, edit_copy, only_edit, three, least(tie1, tie2), greatest(tie1, tie2), row_only, unsaved, at_edge, late_state, ends_after, cut_after, refunded_later, cut_later, spent_later, out_later, gone_after, landed_at];
  perform pg_temp.expect(got = want, format('the picture should hold the eligible plays up at the point, by played time then id: wanted %s, got %s', want, got));
  for l in select e from jsonb_array_elements(v -> 'picture' -> 'layers') e loop
    perform pg_temp.expect(l -> 'act' = (select to_jsonb(ap) from acts_public ap where ap.id = (l -> 'act' ->> 'id')::uuid), format('a layer''s act should be the play as acts_public gives it: %s', l -> 'act'));
    perform pg_temp.expect(l ? 'state' and l ? 'savedAt', format('a layer should carry state and savedAt: %s', l));
  end loop;
  -- Each state: the newest saved at or before the point among effect_state, the moments' copies and the edits' copies.
  for l in select jsonb_build_object('layer', x.id, 'mark', x.mark, 'at', x.at) from (values
      (moment_copy, 'moment', pg_temp.m(3.5)), (edit_copy, 'second save', pg_temp.m(8)), (three, 'by row', pg_temp.m(12)), (row_only, 'row', pg_temp.m(14)), (only_edit, 'by edit', pg_temp.m(28.5)),
      (at_edge, 'at the point', point), (bare, null, null), (unsaved, null, null), (late_state, null, null)) x(id, mark, at) loop
    perform pg_temp.expect(exists (select 1 from jsonb_array_elements(v -> 'picture' -> 'layers') e
        where e -> 'act' ->> 'id' = l ->> 'layer'
          and e -> 'state' = case when l ->> 'mark' is null then 'null'::jsonb else jsonb_build_object('mark', l ->> 'mark') end
          and (e ->> 'savedAt')::timestamptz is not distinct from (l ->> 'at')::timestamptz),
      format('layer %s should hold %s saved at %s: %s', l ->> 'layer', l ->> 'mark', l ->> 'at', (select e - 'act' from jsonb_array_elements(v -> 'picture' -> 'layers') e where e -> 'act' ->> 'id' = l ->> 'layer')));
  end loop;
  perform pg_temp.expect(v -> 'standIn' = 'null'::jsonb, format('a picture with no author veil should name no stand-in: %s', v -> 'standIn'));
  perform pg_temp.expect((select count(*) from rewind_pictures r where r.play = rw) = 1, 'a rewind with a picture should have one rewind_pictures row');

  -- Fixed as the rewind lands: saves and edits after it change nothing.
  before := v -> 'picture';
  perform pg_temp.save(row_only, 'after landing', clock_timestamp());
  perform pg_temp.save(unsaved, 'after landing', clock_timestamp());
  perform pg_temp.edit(p, clock_timestamp(), 'After landing.');
  perform pg_temp.expect(rewind_view(rw) -> 'picture' -> 'layers' = before -> 'layers', 'a save after the rewind landed changed its picture');
  -- The same for every caller.
  v := rewind_view(rw);
  foreach who in array array[pg_temp.fix('ann'), pg_temp.fix('bob'), pg_temp.fix('admin')] loop
    perform tests.become(who); other_view := rewind_view(rw); perform tests.unbecome();
    perform pg_temp.expect(other_view = v, 'rewind_view should be the same for every caller');
  end loop;
  -- A play an admin ends after the rewind landed leaves the picture.
  perform tests.become(pg_temp.fix('admin')); perform reverse_card(gone_after); perform tests.unbecome();
  select coalesce(array_agg((x.e -> 'act' ->> 'id')::uuid order by x.n), '{}') into got from jsonb_array_elements(rewind_view(rw) -> 'picture' -> 'layers') with ordinality x(e, n);
  perform pg_temp.expect(got = array_remove(want, gone_after), format('a play an admin ended after the landing should leave the picture: %s', got));
  -- A refunded write leaves it too. A play cut, spent or run out after the landing stays.
  insert into card_write_refunds (play, amount) values (refunded_later, null);
  perform pg_temp.play(p, clock_timestamp(), jsonb_build_object('instant', true, 'cut', jsonb_build_object('play', cut_later)));
  perform pg_temp.play(p, clock_timestamp(), jsonb_build_object('instant', true, 'pierce', jsonb_build_object('by', spent_later)));
  select coalesce(array_agg((x.e -> 'act' ->> 'id')::uuid order by x.n), '{}') into got from jsonb_array_elements(rewind_view(rw) -> 'picture' -> 'layers') with ordinality x(e, n);
  perform pg_temp.expect(got = array_remove(array_remove(want, gone_after), refunded_later), format('a refunded play should leave the picture, and one cut, spent or run out after the landing stay: %s', got));
  insert into mm_fix values ('pictured', rw);
end $$;

-- ---- An empty picture is told from none ----
do $$
declare
  p uuid := pg_temp.post(); q uuid := pg_temp.post(); rw uuid := gen_random_uuid(); empty_rw uuid;
begin
  empty_rw := pg_temp.rewind(p, pg_temp.m(2));
  perform pg_temp.expect(rewind_view(empty_rw) -> 'picture' = '{"layers": []}'::jsonb, format('a rewind with no plays up should have an empty picture: %s', rewind_view(empty_rw) -> 'picture'));
  perform pg_temp.expect((select count(*) from rewind_pictures r where r.play = empty_rw) = 1, 'an empty picture should have a rewind_pictures row');
  -- A rewind played before this migration: written with the triggers stood down, as it stood before any of them.
  perform pg_temp.play(q, pg_temp.m(5));
  set local session_replication_role = replica;
  insert into acts (id, character, kind, thread, payload, target_act_id, created_at)
  values (rw, pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'mmrew', 'reach', 'post', 'ends', now() + interval '2 days', 'rewind_at', pg_temp.m(10)), q, now());
  set local session_replication_role = origin;
  perform pg_temp.expect(rewind_view(rw) -> 'picture' = 'null'::jsonb and rewind_view(rw) -> 'standIn' = 'null'::jsonb, format('a rewind with no picture should answer a null picture: %s', rewind_view(rw)));
end $$;

-- ---- The stand-in is named where the picture holds an author veil ----
do $$
declare
  stand uuid; p uuid := pg_temp.post(); q uuid := pg_temp.post(); rw uuid; late uuid;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Mm Nobody', 'mm-nobody', 'anonymous', now()) returning id into stand;
  perform pg_temp.play(p, pg_temp.m(10), jsonb_build_object('ends', pg_temp.m(40)), 'mmveil');
  rw := pg_temp.rewind(p, pg_temp.m(20));
  perform pg_temp.expect(rewind_view(rw) ->> 'standIn' = stand::text, format('a picture with an author veil should name the stand-in: %s', rewind_view(rw) -> 'standIn'));
  perform pg_temp.play(q, pg_temp.m(10), jsonb_build_object('ends', pg_temp.m(15)), 'mmveil');
  perform pg_temp.play(q, pg_temp.m(12));
  late := pg_temp.rewind(q, pg_temp.m(20));
  perform pg_temp.expect(rewind_view(late) -> 'standIn' = 'null'::jsonb, format('a veil not up at the point should name no stand-in: %s', rewind_view(late) -> 'standIn'));
end $$;

-- ---- A rewind cast through play_card, to a play's moment, takes the picture ----
do $$
declare
  p uuid := pg_temp.post(); x uuid; rw uuid;
begin
  x := pg_temp.play(p, pg_temp.m(10), jsonb_build_object('ends', now() - interval '5 minutes'));
  perform pg_temp.save(x, 'cast', pg_temp.m(9.5));
  insert into card_ledger (account, card, kind, price) values (pg_temp.fix('bob'), 'mmrew', 'bought', 0);
  perform tests.become_service();
  rw := (play_card(pg_temp.fix('bob'), 'mmrew', pg_temp.fix('b'), p, jsonb_build_object('to', x), 0, '') ->> 'id')::uuid;
  perform tests.unbecome();
  perform pg_temp.expect((select (payload ->> 'rewind_at')::timestamptz from acts where id = rw) = pg_temp.m(10), 'a rewind to a play should name the play''s time');
  perform pg_temp.expect(rewind_view(rw) -> 'picture' -> 'layers' -> 0 -> 'act' ->> 'id' = x::text and rewind_view(rw) -> 'picture' -> 'layers' -> 0 -> 'state' = '{"mark": "cast"}'::jsonb,
    format('a rewind cast through play_card should take the picture: %s', rewind_view(rw) -> 'picture'));
end $$;

-- ---- The three tables are kept: read by a signed-in player, written by nobody, never changed ----
do $$
declare
  tbl text; why text; col text; rows_seen bigint;
begin
  foreach tbl in array array['edit_states', 'rewind_layers', 'rewind_pictures'] loop
    col := case tbl when 'edit_states' then 'edit' else 'play' end;
    perform tests.become(pg_temp.fix('bob'));
    execute format('select count(*) from %I', tbl) into rows_seen;
    why := pg_temp.coded(format('insert into %I default values', tbl));
    perform tests.unbecome();
    perform pg_temp.expect(rows_seen > 0, format('a signed-in player should read %s', tbl));
    perform pg_temp.expect(why like '42501%', format('a signed-in player should not write %s: %s', tbl, why));
    perform pg_temp.expect((select c.relrowsecurity from pg_class c where c.oid = tbl::regclass), format('%s should have row security on', tbl));
    why := pg_temp.coded(format('update %I set %I = %I where true', tbl, col, col));
    perform pg_temp.expect(why like '55000%', format('an update of %s should be refused with 55000: %s', tbl, why));
    why := pg_temp.coded(format('delete from %I where true', tbl));
    perform pg_temp.expect(why like '55000%', format('a delete from %s should be refused with 55000: %s', tbl, why));
    why := pg_temp.coded(format('truncate %I cascade', tbl));
    perform pg_temp.expect(why like '55000%', format('a truncate of %s should be refused with 55000: %s', tbl, why));
  end loop;
end $$;
