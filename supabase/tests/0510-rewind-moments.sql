-- The time machine moments, the server (supabase/migrations/0510_rewind_moments.sql; docs/plans/2026-12-22-time-machine-moments-plan.md, Task 1; design docs/plans/2026-12-22-time-machine-moments-design.md, sections 3, 6, 7 and 8).
-- The acceptance file (0510-rewind-moments.acceptance.sql) holds the Spec's answers. This file holds what it does not: the edges of each rule, the guards as they stand under a restore, and the cost of the two reads and the cast's picture on a post with 300 past
-- plays: rows elsewhere planted and analyzed, and no sequential scan of `acts` by any of them (pg_stat_xact_user_tables counts the scans the functions' own plans make).
-- The cards are this file's own (rm...). The edit grace is the fixtures' (two minutes).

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

create temp table rm_fix (label text primary key, id uuid not null);
grant all on rm_fix to public;
create function pg_temp.fix(l text) returns uuid language sql as $$ select id from rm_fix where label = l $$;
create function pg_temp.base() returns timestamptz language sql stable as $$ select now() - interval '1 hour' $$;
create function pg_temp.m(n numeric) returns timestamptz language sql stable as $$ select pg_temp.base() + n * interval '1 minute' $$;

do $$
declare
  ann uuid := tests.account('rm-ann'); bob uuid := tests.account('rm-bob'); adm uuid := tests.account('rm-admin');
  a uuid := tests.character(ann, 'Rm Ann'); b uuid := tests.character(bob, 'Rm Bob'); t uuid := tests.thread('Rm thread');
begin
  insert into admins (account) values (adm);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values ('rmcard', 'Rm Card', 'salty', 'common', 'cast', '{post}', null, 8);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('rmveil', 'Rm Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, rewind) values ('rmrew', 'Rm Rewind', 'salty', 'rare', 'cast', '{post}', interval '3 days', 3, 'rare');
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, stack) values ('rmback', 'Rm Back', 'salty', 'common', 'set', '{"trigger": {"on": "visit"}}', '{post}', 1);
  insert into rm_fix values ('ann', ann), ('bob', bob), ('admin', adm), ('a', a), ('b', b), ('t', t);
end $$;

create function pg_temp.post(at timestamptz default null) returns uuid language sql as $$
  select tests.post(pg_temp.fix('a'), pg_temp.fix('t'), 'Words.', coalesce(at, pg_temp.base()))
$$;
create function pg_temp.play(post uuid, at timestamptz, extra jsonb default '{}', card text default 'rmcard') returns uuid language sql as $$
  select tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', card, 'reach', 'post') || extra, post, at)
$$;
create function pg_temp.edit(post uuid, at timestamptz) returns uuid language sql as $$
  select tests.act(pg_temp.fix('a'), 'edit', pg_temp.fix('t'), '{"body": "Edited."}', post, at)
$$;
create function pg_temp.save(on_play uuid, mark text, at timestamptz) returns void language sql as $$
  insert into effect_state (play, state, saved_by, saved_at) values (on_play, jsonb_build_object('mark', mark), pg_temp.fix('a'), at)
  on conflict (play) do update set state = excluded.state, saved_at = excluded.saved_at
$$;
create function pg_temp.rewind(post uuid, point timestamptz) returns uuid language sql as $$
  select tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), jsonb_build_object('card', 'rmrew', 'reach', 'post', 'ends', now() + interval '2 days', 'rewind_at', point), post, now() - interval '1 minute')
$$;
create function pg_temp.moments(post uuid) returns uuid[] language sql as $$
  select coalesce(array_agg(r.act order by r.n), '{}') from rewind_points(post) with ordinality r(act, at, kind, card, n)
$$;
create function pg_temp.pictured(rw uuid) returns uuid[] language sql as $$
  select coalesce(array_agg((x.e -> 'act' ->> 'id')::uuid order by x.n), '{}') from jsonb_array_elements(rewind_view(rw) -> 'picture' -> 'layers') with ordinality x(e, n)
$$;

-- ---- A moment's edges: a play at T itself, an end exactly at now or at T, a save exactly at T, a spin ----
do $$
declare
  p uuid; x uuid; y uuid; sp uuid;
begin
  -- A save exactly at the play's time is not after it: nothing later, nothing ended.
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(10)); perform pg_temp.save(x, 'at', pg_temp.m(10));
  perform pg_temp.expect(pg_temp.moments(p) = array[p], format('a save at T is not after T: %s', pg_temp.moments(p)));
  -- A play whose end is exactly now has ended; one that ends at its own time is up nowhere.
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(10), jsonb_build_object('ends', now()));
  perform pg_temp.expect(pg_temp.moments(p) = array[x], format('a play ending now has ended: %s', pg_temp.moments(p)));
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(10), jsonb_build_object('ends', pg_temp.m(10)));
  perform pg_temp.expect(pg_temp.moments(p) = '{}', format('a play over as it lands is up at no point: %s', pg_temp.moments(p)));
  perform pg_temp.expect(rewind_point_problem(p, x) is not distinct from 'this post shows the same at that point as it does now' and rewind_point_at(p, x) = pg_temp.m(10),
    'a play over as it lands is still an eligible play');
  -- A save after a play ended is no reason at a point after its end.
  p := pg_temp.post(); x := pg_temp.play(p, pg_temp.m(10), jsonb_build_object('ends', pg_temp.m(15))); y := pg_temp.play(p, pg_temp.m(20));
  perform pg_temp.save(x, 'late', pg_temp.m(30));
  perform pg_temp.expect(not pg_temp.moments(p) @> array[y], format('a play ended before T and saved after it is not up at T: %s', pg_temp.moments(p)));
  -- A spin is a post (post_kind): it has moments as a post does.
  sp := tests.act(pg_temp.fix('a'), 'spin', pg_temp.fix('t'), '{"body": "Spun."}', pg_temp.post(), pg_temp.base());
  x := pg_temp.play(sp, pg_temp.m(10));
  perform pg_temp.expect(pg_temp.moments(sp) = array[sp], format('a spin has moments: %s', pg_temp.moments(sp)));
  -- A sprung lockout back shows on the post (0412, 0413): a moment before it is offered for it, and the back and its spring are never moments nor in a picture.
  p := pg_temp.post(); x := tests.act(pg_temp.fix('a'), 'set', pg_temp.fix('t'), '{}', p, pg_temp.m(10));
  insert into face_down (play, account, card, post, thread, round, ends_at) values (x, pg_temp.fix('ann'), 'rmback', p, pg_temp.fix('t'), 1, now() + interval '1 day');
  y := tests.act(pg_temp.fix('a'), 'spring', pg_temp.fix('t'), jsonb_build_object('set', x::text, 'card', 'rmback', 'trigger', 'cast', 'did', 'lockedOut', 'locks', pg_temp.fix('a')::text, 'until', (now() + interval '1 day')::text), p, pg_temp.m(11));
  perform pg_temp.expect(not pg_temp.moments(p) && array[x, y], format('a back or its spring was a moment: %s', pg_temp.moments(p)));
  y := pg_temp.rewind(p, pg_temp.m(20));
  perform pg_temp.expect(pg_temp.pictured(y) = '{}', format('a back or its spring stood in a picture: %s', pg_temp.pictured(y)));
end $$;

-- ---- An edit's copies: only a state later than every copy, edits' copies counted too ----
do $$
declare
  p uuid := pg_temp.post(); x uuid; e1 uuid; e2 uuid; e3 uuid; e4 uuid;
begin
  x := pg_temp.play(p, pg_temp.m(5));
  perform pg_temp.save(x, 'one', pg_temp.m(10));
  e1 := pg_temp.edit(p, pg_temp.m(11));
  e2 := pg_temp.edit(p, pg_temp.m(12));
  -- A save at the same instant as the copy is not later than it.
  perform pg_temp.save(x, 'same instant', pg_temp.m(10));
  e3 := pg_temp.edit(p, pg_temp.m(13));
  -- A save older than the copy (an effect_state written by a restore) is not copied either.
  perform pg_temp.save(x, 'older', pg_temp.m(9));
  e4 := pg_temp.edit(p, pg_temp.m(14));
  perform pg_temp.expect((select array_agg(s.edit) from edit_states s where s.layer = x) = array[e1], format('one copy, by the first edit alone: %s', (select jsonb_agg(to_jsonb(s)) from edit_states s where s.layer = x)));
end $$;

-- ---- A picture takes no edit's copy saved after its point ----
do $$
declare
  p uuid := pg_temp.post(); x uuid; rw uuid;
begin
  x := pg_temp.play(p, pg_temp.m(5));
  perform pg_temp.save(x, 'early', pg_temp.m(10)); perform pg_temp.edit(p, pg_temp.m(11));
  perform pg_temp.save(x, 'late', pg_temp.m(30)); perform pg_temp.edit(p, pg_temp.m(31));
  rw := pg_temp.rewind(p, pg_temp.m(20));
  perform pg_temp.expect(rewind_view(rw) -> 'picture' -> 'layers' -> 0 -> 'state' = '{"mark": "early"}'::jsonb, format('a copy saved after the point stood in the picture: %s', rewind_view(rw) -> 'picture'));
end $$;

-- ---- A picture: a veil an admin ended leaves it and names no stand-in ----
do $$
declare
  stand uuid; p uuid := pg_temp.post(); x uuid; rw uuid;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Rm Nobody', 'rm-nobody', 'anonymous', now()) returning id into stand;
  x := pg_temp.play(p, pg_temp.m(10), '{}', 'rmveil');
  rw := pg_temp.rewind(p, pg_temp.m(20));
  perform pg_temp.expect(rewind_view(rw) ->> 'standIn' = stand::text, 'the veil is in the picture');
  perform tests.become(pg_temp.fix('admin')); perform reverse_card(x); perform tests.unbecome();
  perform pg_temp.expect(rewind_view(rw) -> 'picture' -> 'layers' = '[]'::jsonb and rewind_view(rw) -> 'standIn' = 'null'::jsonb, format('an ended veil should leave the picture and name no stand-in: %s', rewind_view(rw)));
end $$;

-- ---- The guards: the helpers are no role's to call, and the truncate guards fire under a restore's replica role ----
do $$
declare f text; tbl text; why text;
begin
  foreach f in array array['rewind_plays(uuid)', 'rewind_offered(uuid)', 'take_rewind_picture(uuid)', 'take_rewind_picture_on_act()', 'take_edit_states()', 'rewind_kept_append_only()', 'rewind_point_at(uuid,uuid)', 'rewind_point_problem(uuid,uuid)'] loop
    perform pg_temp.expect(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'), format('%s is granted to an API role', f));
  end loop;
  foreach tbl in array array['edit_states', 'rewind_layers', 'rewind_pictures'] loop
    perform pg_temp.expect(not has_table_privilege('anon', tbl, 'select') and has_table_privilege('authenticated', tbl, 'select') and not has_table_privilege('authenticated', tbl, 'insert')
      and (select relrowsecurity from pg_class where oid = tbl::regclass), format('%s grants or row security', tbl));
  end loop;
  set local session_replication_role = replica;
  foreach tbl in array array['edit_states', 'rewind_layers', 'rewind_pictures'] loop
    why := pg_temp.coded(format('truncate %I', tbl));
    perform pg_temp.expect(why like '55000 %', format('truncating %s under a replica role: %s', tbl, why));
  end loop;
  set local session_replication_role = origin;
end $$;

-- ---- A busy post: 300 past plays, rows elsewhere, and no sequential scan of acts in either read or in the cast ----
create temp table rm_busy (p uuid, rw uuid, seq_before bigint);
do $$
declare
  p uuid := pg_temp.post(pg_temp.base() - interval '5 hours'); x uuid; i integer; q uuid;
begin
  -- Elsewhere: posts in another thread, each with a play, an edit and a reply, so a sequential scan of acts costs more than a probe. No more than these: every one holds locks to the end of the block, in a table shared with the files running beside this one.
  for i in 1..600 loop
    q := pg_temp.post(pg_temp.m(i * 0.01));
    perform pg_temp.play(q, pg_temp.m(i * 0.01 + 0.001));
    perform pg_temp.edit(q, pg_temp.m(30));
  end loop;
  for i in 1..300 loop
    x := pg_temp.play(p, pg_temp.base() - interval '4 hours' + i * interval '10 seconds', jsonb_build_object('ends', case when i % 2 = 0 then now() - interval '1 minute' end));
    if i % 20 = 0 then perform pg_temp.save(x, 'busy', pg_temp.base() - interval '4 hours' + i * interval '10 seconds' + interval '5 seconds'); end if;
    if i % 50 = 0 then perform pg_temp.edit(p, pg_temp.base() - interval '4 hours' + i * interval '10 seconds' + interval '7 seconds'); end if;
  end loop;
  insert into rm_busy (p) values (p);
end $$;
analyze acts, play_post, play_moment_layers, play_moments, effect_state, edit_states, card_write_refunds, card_kinds;
do $$
declare
  p uuid := (select b.p from rm_busy b); seen bigint; rows_seen integer; rw uuid; v jsonb; got bigint; fetched bigint;
  scans text := 'select coalesce(seq_scan, 0) from pg_stat_xact_user_tables where relname = ''acts''';
  -- Rows of acts an index handed over: a whole index read in place of a probe by post costs no sequential scan, and this counts it.
  handed text := 'select coalesce(sum(idx_tup_fetch), 0) from pg_stat_xact_user_tables where relname = ''acts''';
begin
  execute scans into seen;
  execute handed into fetched;
  select count(*) into rows_seen from rewind_points(p);
  execute handed into got;
  raise notice 'rewind_points fetched % rows of acts', got - fetched;
  perform pg_temp.expect(got - fetched < 900, format('rewind_points reads one post''s Acts, not the plays elsewhere: %s rows of acts', got - fetched));
  perform pg_temp.expect(rows_seen = 101, format('a busy post offers 101 moments: %s', rows_seen));
  perform pg_temp.expect((select n from (select coalesce(seq_scan, 0) n from pg_stat_xact_user_tables where relname = 'acts') s) = seen, 'rewind_points scanned acts sequentially');
  execute scans into seen;
  execute handed into fetched;
  rw := pg_temp.rewind(p, pg_temp.base() - interval '3 hours');
  perform pg_temp.expect((select coalesce(seq_scan, 0) from pg_stat_xact_user_tables where relname = 'acts') = seen, 'the cast''s picture scanned acts sequentially');
  execute handed into got;
  raise notice 'the cast fetched % rows of acts', got - fetched;
  perform pg_temp.expect((select count(*) from rewind_layers l where l.play = rw) = 300, 'the busy picture holds the 300 plays up at the point');
  analyze rewind_layers;
  execute scans into seen;
  execute handed into fetched;
  v := rewind_view(rw);
  execute handed into got;
  raise notice 'rewind_view fetched % rows of acts', got - fetched;
  perform pg_temp.expect(jsonb_array_length(v -> 'picture' -> 'layers') = 300, 'the busy view holds 300 layers');
  perform pg_temp.expect((select coalesce(seq_scan, 0) from pg_stat_xact_user_tables where relname = 'acts') = seen, 'rewind_view scanned acts sequentially');
end $$;

-- ---- The list is planned once, as every stable read a client calls is (0320-client-reads-plan-once.sql names it once a client does) ----
do $$
begin
  perform pg_temp.expect((select l.lanname = 'plpgsql' and coalesce(p.proconfig, '{}') @> array['plan_cache_mode=force_generic_plan', 'jit=off']
                          from pg_proc p join pg_language l on l.oid = p.prolang where p.oid = 'public.rewind_points(uuid)'::regprocedure),
    'rewind_points should be plpgsql with a generic plan and no JIT');
end $$;
