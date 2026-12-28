-- Pool chains (docs/plans/2026-12-21-staff-loop-plan.md, Task 1; boundary supabase/migrations/0502_pool_chains.sql): pool_chains(acts uuid[]), its walk of staff posts, its re-aim,
-- its doors, setting_pool's pool.backoff and strengths.chain, and pool_spends.trigger's 'chain'. One file, one case: it raises an exception when a check fails.
--
-- How the file stands things up. Players are 'Pc Ann' and 'Pc Bob'. Staff personas are pc-fangame, pc-ontopic and pc-quality (staff_kind 'persona'); a staff character writes through the writer flag the
-- staff functions set, which `post` sets for the insert alone. (The developer's persona cannot write a post, so no case has one.) A post is written by `post`, at a time that rises
-- with each call (the file runs in one transaction, where now() never moves), so the thread's order is the order of the calls. A veil is a live 'author' veil (post_veils)
-- on a post, as tests.plant_live_veils makes one; `veil_ended` makes one that has run out. A thread is made fresh for each case.
--
-- Not decided by the Spec, so not asserted: the order of the objects in the array; whether a post that is a thread's first Act and is not of kind post is a post for the walk
-- (the Spec says "an Act of kind post, or a thread's first Act" and no case here makes one); whether "not staff" in the re-aim means a character with no staff key or one whose staff_kind is not 'persona' (no
-- case here has a character in between); whether a staff post under a live author veil that answers a player's post still
-- keeps that player's post from being a re-aim; and the words of a refusal of strengths.chain (backoff's refusal is held to name backoff, as the Spec says).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

create temp sequence pc_ticks;

-- The character a name or a staff key names.
create function pg_temp.char(k text) returns uuid language sql as $$ select id from characters where staff = k or name = k $$;

-- A post, by a player (by name) or a persona (by key), in a thread, replying to `target` (null: to nothing), written a second after the one before it. A staff character
-- acts only through the game's own moves, so the writer flag the staff functions set is set for the insert alone.
create function pg_temp.post(who text, th uuid, target uuid default null) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  made := tests.act(pg_temp.char(who), 'post', th, jsonb_build_object('body', 'A post by ' || who || '.'), target, now() - interval '3 hours' + nextval('pc_ticks') * interval '1 second');
  perform set_config('kayfabb.staff_writer', '', true);
  return made;
end $$;

-- A live author veil on a post.
create function pg_temp.veil(p uuid) returns uuid language plpgsql as $$
declare play uuid;
begin
  play := tests.act(pg_temp.char('Pc Bob'), 'card', (select thread from acts where id = p),
    jsonb_build_object('card', 'pcveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), p, now() - interval '3 hours' + nextval('pc_ticks') * interval '1 second');
  insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', (select character from acts where id = p), now() + interval '1 day');
  return play;
end $$;

-- An author veil that has run out: the post is as if never veiled.
create function pg_temp.veil_ended(p uuid) returns uuid language plpgsql as $$
declare play uuid;
begin
  play := tests.act(pg_temp.char('Pc Bob'), 'card', (select thread from acts where id = p),
    jsonb_build_object('card', 'pcveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() - interval '1 hour'), p, now() - interval '3 hours' + nextval('pc_ticks') * interval '1 second');
  insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', (select character from acts where id = p), now() - interval '1 hour');
  return play;
end $$;

-- pool_chains for one post: the one object for it, or an exception when the array holds none or two.
create function pg_temp.chain_of(asked uuid) returns jsonb language plpgsql as $$
declare
  got jsonb := pool_chains(array[asked]);
  mine jsonb;
begin
  select coalesce(jsonb_agg(e), '[]'::jsonb) into mine from jsonb_array_elements(got) e where e ->> 'act' = asked::text;
  if jsonb_array_length(mine) <> 1 or jsonb_array_length(got) <> 1 then raise exception 'asked for one post and got %', got; end if;
  return mine -> 0;
end $$;

-- What the object for `asked` must say: its thread, depth, authors (an array, in order) and re-aim (null for none).
create function pg_temp.says(what text, asked uuid, want_depth integer, want_authors jsonb, want_reaim uuid) returns void language plpgsql as $$
declare c jsonb := pg_temp.chain_of(asked);
begin
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(c) k) = array['act', 'authors', 'depth', 'reaim', 'thread'], what || ': its keys are ' || (select string_agg(k, ',' order by k) from jsonb_object_keys(c) k));
  perform pg_temp.expect(c ->> 'thread' = (select thread::text from acts where id = asked), what || ': the thread is ' || (c ->> 'thread'));
  perform pg_temp.expect(jsonb_typeof(c -> 'depth') = 'number' and (c ->> 'depth')::integer = want_depth, what || ': the depth is ' || (c ->> 'depth') || ', not ' || want_depth);
  perform pg_temp.expect(jsonb_typeof(c -> 'authors') = 'array' and c -> 'authors' = want_authors, what || ': the authors are ' || (c -> 'authors')::text || ', not ' || want_authors::text);
  perform pg_temp.expect((c ->> 'reaim') is not distinct from want_reaim::text and (want_reaim is not null or jsonb_typeof(c -> 'reaim') = 'null'),
    what || ': the re-aim is ' || coalesce(c ->> 'reaim', 'null') || ', not ' || coalesce(want_reaim::text, 'null'));
end $$;

-- ---- The instance ----
do $$
declare
  ann uuid := tests.account('pc-ann');
  bob uuid := tests.account('pc-bob');
begin
  perform tests.character(ann, 'Pc Ann');
  perform tests.character(bob, 'Pc Bob');
  insert into characters (name, staff, staff_kind, debuted_at) values
    ('Pc Fangame', 'pc-fangame', 'persona', now()), ('Pc Ontopic', 'pc-ontopic', 'persona', now()), ('Pc Quality', 'pc-quality', 'persona', now());
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('pcveil', 'Pc Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1) on conflict (key) do nothing;
end $$;

-- ---- The walk, row by row of the Spec's table ----
do $$
declare
  t uuid; p1 uuid; s2 uuid; s3 uuid; p3 uuid; p4 uuid; s5 uuid; s1 uuid;
begin
  -- P1 by a player: depth 0.
  t := tests.thread('Pc one'); p1 := pg_temp.post('Pc Ann', t);
  perform pg_temp.says('a player''s post', p1, 0, '[]', null);

  -- P1; S2 by ontopic -> P1.
  t := tests.thread('Pc two'); p1 := pg_temp.post('Pc Ann', t); s2 := pg_temp.post('pc-ontopic', t, p1);
  perform pg_temp.says('S2 answers a player', s2, 1, '["pc-ontopic"]', null);
  perform pg_temp.says('the player''s post stays depth 0', p1, 0, '[]', null);

  -- P1; S2 ontopic -> P1; S3 fangame -> S2.
  t := tests.thread('Pc three'); p1 := pg_temp.post('Pc Ann', t); s2 := pg_temp.post('pc-ontopic', t, p1); s3 := pg_temp.post('pc-fangame', t, s2);
  perform pg_temp.says('two staff posts', s3, 2, '["pc-fangame", "pc-ontopic"]', null);
  perform pg_temp.says('the first of the two', s2, 1, '["pc-ontopic"]', null);

  -- The same, then P4 by a player -> nothing.
  p4 := pg_temp.post('Pc Ann', t);
  perform pg_temp.says('a player speaks up after the chain', s3, 2, '["pc-fangame", "pc-ontopic"]', p4);
  perform pg_temp.says('and the chain before it', s2, 1, '["pc-ontopic"]', p4);

  -- The same, then S5 by ontopic -> P4: P4 is answered, so no re-aim.
  s5 := pg_temp.post('pc-ontopic', t, p4);
  perform pg_temp.says('the player who spoke up has been answered', s3, 2, '["pc-fangame", "pc-ontopic"]', null);
  perform pg_temp.says('S5 itself', s5, 1, '["pc-ontopic"]', null);

  -- P1; S2 ontopic -> P1; P3 and P4 by players, both after S2: the newest is the re-aim.
  t := tests.thread('Pc six'); p1 := pg_temp.post('Pc Ann', t); s2 := pg_temp.post('pc-ontopic', t, p1); p3 := pg_temp.post('Pc Bob', t); p4 := pg_temp.post('Pc Ann', t);
  perform pg_temp.says('two players after the post', s2, 1, '["pc-ontopic"]', p4);

  -- S1 by fangame, a thread's first post.
  t := tests.thread('Pc seven'); s1 := pg_temp.post('pc-fangame', t);
  perform pg_temp.says('a staff post that opens a thread', s1, 1, '["pc-fangame"]', null);
end $$;

-- ---- A live author veil ends a chain and is never a re-aim ----
do $$
declare
  t uuid; p1 uuid; s2 uuid; s3 uuid; p3 uuid;
begin
  -- S2 ontopic -> P1, where P1 is a player's post under a live author veil.
  t := tests.thread('Pc eight'); p1 := pg_temp.post('Pc Ann', t); s2 := pg_temp.post('pc-ontopic', t, p1); perform pg_temp.veil(p1);
  perform pg_temp.says('a veiled player post', s2, 1, '["pc-ontopic"]', null);

  -- S3 fangame -> S2, where S2 is a staff post under a live author veil: S2 is no staff post, so the chain is S3 alone.
  t := tests.thread('Pc nine'); p1 := pg_temp.post('Pc Ann', t); s2 := pg_temp.post('pc-ontopic', t, p1); s3 := pg_temp.post('pc-fangame', t, s2); perform pg_temp.veil(s2);
  perform pg_temp.says('a veiled staff post ends the chain', s3, 1, '["pc-fangame"]', null);
  perform pg_temp.says('and is itself no staff post', s2, 0, '[]', null);

  -- S2 ontopic -> P1, P3 by a player after it under a live author veil: no re-aim.
  t := tests.thread('Pc eleven'); p1 := pg_temp.post('Pc Ann', t); s2 := pg_temp.post('pc-ontopic', t, p1); p3 := pg_temp.post('Pc Bob', t); perform pg_temp.veil(p3);
  perform pg_temp.says('a veiled player post is never the re-aim', s2, 1, '["pc-ontopic"]', null);

  -- A veil that has run out is no veil: the staff post counts, and the player's post is a re-aim again.
  t := tests.thread('Pc twelve'); p1 := pg_temp.post('Pc Ann', t); s2 := pg_temp.post('pc-ontopic', t, p1); s3 := pg_temp.post('pc-fangame', t, s2); p3 := pg_temp.post('Pc Bob', t);
  perform pg_temp.veil_ended(s2); perform pg_temp.veil_ended(p3);
  perform pg_temp.says('an ended veil changes nothing', s3, 2, '["pc-fangame", "pc-ontopic"]', p3);
end $$;

-- ---- Fourteen staff posts, each replying to the one before: the walk stops at 12 ----
do $$
declare
  t uuid := tests.thread('Pc fourteen');
  ids uuid[] := '{}';
  prev uuid := null;
  cur uuid;
  i integer;
begin
  for i in 1..14 loop
    cur := pg_temp.post(case when i % 2 = 1 then 'pc-ontopic' else 'pc-fangame' end, t, prev);
    ids := ids || cur;
    prev := cur;
  end loop;
  -- Post i is by ontopic when i is odd and by fangame when it is even; the chain from post i meets posts i, i-1, ... so its authors begin with post i's own.
  perform pg_temp.says('the 14th of fourteen', ids[14], 12, '["pc-fangame", "pc-ontopic"]', null);
  perform pg_temp.says('the 13th', ids[13], 12, '["pc-ontopic", "pc-fangame"]', null);
  perform pg_temp.says('the 12th', ids[12], 12, '["pc-fangame", "pc-ontopic"]', null);
  perform pg_temp.says('the 11th', ids[11], 11, '["pc-ontopic", "pc-fangame"]', null);
  perform pg_temp.says('the 1st', ids[1], 1, '["pc-ontopic"]', null);
end $$;

-- ---- More of the walk and the re-aim, each read off the Spec's words ----
do $$
declare
  t uuid; t2 uuid; p0 uuid; p1 uuid; p3 uuid; p4 uuid; s1 uuid; s2 uuid; s3 uuid; s5 uuid;
begin
  -- Authors are each once, in the order met.
  t := tests.thread('Pc authors'); s1 := pg_temp.post('pc-ontopic', t); s2 := pg_temp.post('pc-fangame', t, s1); s3 := pg_temp.post('pc-ontopic', t, s2);
  perform pg_temp.says('a persona twice in a chain', s3, 3, '["pc-ontopic", "pc-fangame"]', null);

  -- The walk stops at the first post that is not a staff post: a player in the middle.
  t := tests.thread('Pc stops'); s1 := pg_temp.post('pc-fangame', t); p1 := pg_temp.post('Pc Ann', t, s1); s2 := pg_temp.post('pc-ontopic', t, p1);
  perform pg_temp.says('a player post between two staff posts', s2, 1, '["pc-ontopic"]', null);

  -- It stops at a target in another thread.
  t := tests.thread('Pc elsewhere'); s1 := pg_temp.post('pc-fangame', t);
  t2 := tests.thread('Pc here'); s2 := pg_temp.post('pc-ontopic', t2, s1);
  perform pg_temp.says('a staff post answering a staff post of another thread', s2, 1, '["pc-ontopic"]', null);

  -- The re-aim is written after the post: a player's post before it is never the re-aim.
  t := tests.thread('Pc before'); p0 := pg_temp.post('Pc Ann', t); p1 := pg_temp.post('Pc Bob', t); s2 := pg_temp.post('pc-ontopic', t, p1);
  perform pg_temp.says('a player post written before the staff post', s2, 1, '["pc-ontopic"]', null);

  -- The re-aim is the newest post no staff post answers: with the newest answered, the one before it.
  t := tests.thread('Pc newest'); p1 := pg_temp.post('Pc Ann', t); s2 := pg_temp.post('pc-ontopic', t, p1); p3 := pg_temp.post('Pc Bob', t); p4 := pg_temp.post('Pc Ann', t); s5 := pg_temp.post('pc-fangame', t, p4);
  perform pg_temp.says('the newest player post is answered', s2, 1, '["pc-ontopic"]', p3);

  -- A staff post after the chain is never a re-aim.
  t := tests.thread('Pc staff after'); p1 := pg_temp.post('Pc Ann', t); s2 := pg_temp.post('pc-ontopic', t, p1); s3 := pg_temp.post('pc-fangame', t);
  perform pg_temp.says('a staff post written after the chain, answering nothing', s2, 1, '["pc-ontopic"]', null);

  -- The re-aim is in the post's own thread.
  t := tests.thread('Pc own thread'); p1 := pg_temp.post('Pc Ann', t); s2 := pg_temp.post('pc-ontopic', t, p1);
  t2 := tests.thread('Pc other thread'); p3 := pg_temp.post('Pc Bob', t2);
  perform pg_temp.says('a player post in another thread', s2, 1, '["pc-ontopic"]', null);
end $$;

-- ---- The ids asked: those that name no post, repeats, the first 200, and an empty list ----
do $$
declare
  t uuid := tests.thread('Pc ids');
  p1 uuid := pg_temp.post('Pc Ann', t);
  s2 uuid := pg_temp.post('pc-ontopic', t, p1);
  play uuid := pg_temp.veil(p1);
  got jsonb;
  many uuid[];
begin
  perform pg_temp.expect(pool_chains(null) = '[]'::jsonb and jsonb_typeof(pool_chains(null)) = 'array', 'a null list is not []: ' || coalesce(pool_chains(null)::text, 'null'));
  perform pg_temp.expect(pool_chains('{}'::uuid[]) = '[]'::jsonb, 'an empty list is not []: ' || pool_chains('{}'::uuid[])::text);
  -- An id that names no post is left out: one that names nothing, and one that names a card.
  got := pool_chains(array[gen_random_uuid(), play, p1, gen_random_uuid()]);
  perform pg_temp.expect(jsonb_array_length(got) = 1 and got -> 0 ->> 'act' = p1::text, 'only the post is answered for: ' || got::text);
  -- Each distinct id once, whatever the order.
  got := pool_chains(array[s2, p1, s2, p1, s2]);
  perform pg_temp.expect(jsonb_array_length(got) = 2 and (select count(distinct e ->> 'act') from jsonb_array_elements(got) e) = 2
    and exists (select 1 from jsonb_array_elements(got) e where e ->> 'act' = s2::text and (e ->> 'depth')::integer = 1)
    and exists (select 1 from jsonb_array_elements(got) e where e ->> 'act' = p1::text and (e ->> 'depth')::integer = 0), 'two posts asked, repeated, did not give two objects: ' || got::text);
  -- Only the first 200 of the list are read.
  many := array(select gen_random_uuid() from generate_series(1, 200)) || s2;
  perform pg_temp.expect(pool_chains(many) = '[]'::jsonb, 'the 201st id was read: ' || pool_chains(many)::text);
  many := array(select gen_random_uuid() from generate_series(1, 199)) || s2;
  perform pg_temp.expect(jsonb_array_length(pool_chains(many)) = 1, 'the 200th id was not read: ' || pool_chains(many)::text);
  many := s2 || array(select gen_random_uuid() from generate_series(1, 250));
  perform pg_temp.expect(jsonb_array_length(pool_chains(many)) = 1, 'the first id of a long list was not read: ' || pool_chains(many)::text);
end $$;

-- ---- The doors: stable, security definer with the pool's search path, the service role alone ----
do $$
declare
  f regprocedure := 'pool_chains(uuid[])'::regprocedure;
  waiting regprocedure := 'pool_waiting(text[], timestamptz)'::regprocedure;
  r record;
begin
  select p.provolatile, p.prosecdef, p.proconfig, p.prorettype into r from pg_proc p where p.oid = f;
  perform pg_temp.expect(r.provolatile = 's', 'pool_chains is not stable: ' || r.provolatile::text);
  perform pg_temp.expect(r.prosecdef, 'pool_chains is not security definer');
  perform pg_temp.expect(r.proconfig is not distinct from (select proconfig from pg_proc where oid = waiting) and r.proconfig is not null,
    'pool_chains does not set the search path pool_waiting sets: ' || coalesce(r.proconfig::text, 'none'));
  perform pg_temp.expect(r.prorettype = 'jsonb'::regtype, 'pool_chains does not return jsonb');
  perform pg_temp.expect(has_function_privilege('service_role', f, 'execute'), 'the service role cannot run pool_chains');
  perform pg_temp.expect(has_function_privilege('service_role', waiting, 'execute'), 'the fixture is wrong: the service role cannot run pool_waiting');
  perform pg_temp.expect(not has_function_privilege('anon', f, 'execute'), 'anon can run pool_chains');
  perform pg_temp.expect(not has_function_privilege('authenticated', f, 'execute'), 'a signed-in player can run pool_chains');
  perform pg_temp.expect(not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.oid = f and a.grantee = 0), 'public can run pool_chains');
end $$;

-- ---- setting_pool: pool.backoff and strengths.chain ----
do $$
declare
  good jsonb := '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "pitchesWeekly": 2, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8,
    "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2},
    "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}},
    "turns": {"waitHours": 48, "perThread": 2, "perSession": 4}, "charsPerDay": 780000, "readMost": 40000, "chatterCron": "37 17 * * *"}';
  said text;
  v text;
begin
  -- [holds] A row without backoff, and strengths without chain, are still accepted; an unknown strengths key is still refused.
  perform pg_temp.expect(setting_pool(good) is null, 'a pool row without backoff is refused: ' || coalesce(setting_pool(good), ''));
  said := setting_pool(jsonb_set(good, '{strengths,nope}', '5'));
  perform pg_temp.expect(said is not null and said ~ 'nope', 'a strengths key that is no trigger is accepted, or not named: ' || coalesce(said, 'null'));

  -- backoff: exactly keep, a number above 0 and at most 1.
  foreach v in array array['{"keep": 0.5}', '{"keep": 1}', '{"keep": 0.01}', '{"keep": 0.999}'] loop
    said := setting_pool(good || jsonb_build_object('backoff', v::jsonb));
    perform pg_temp.expect(said is null, format('backoff %s is refused: %s', v, coalesce(said, 'null')));
  end loop;
  foreach v in array array['{"keep": 0}', '{"keep": 1.5}', '{"keep": -0.5}', '{"keep": "0.5"}', '{"keep": null}', '{"keep": true}', '{}', '{"keep": 0.5, "more": 1}', '{"more": 1}', '0.5', '"keep"', 'null', '[]', '[0.5]'] loop
    said := setting_pool(good || jsonb_build_object('backoff', v::jsonb));
    perform pg_temp.expect(said is not null and said ~ 'backoff', format('backoff %s is accepted, or the problem does not name backoff: %s', v, coalesce(said, 'null')));
  end loop;
  -- The row's other fields are held as before.
  said := setting_pool(good || '{"backoff": {"keep": 0.5}, "extra": 1}');
  perform pg_temp.expect(said is not null, 'a field the pool does not have is accepted beside backoff');

  -- strengths.chain: a whole number of at least 1.
  foreach v in array array['1', '3', '5', '12'] loop
    said := setting_pool(jsonb_set(good, '{strengths,chain}', v::jsonb));
    perform pg_temp.expect(said is null, format('strengths.chain %s is refused: %s', v, coalesce(said, 'null')));
  end loop;
  foreach v in array array['0', '-1', '1.5', '"2"', 'null', 'true', '{}'] loop
    said := setting_pool(jsonb_set(good, '{strengths,chain}', v::jsonb));
    perform pg_temp.expect(said is not null, format('strengths.chain %s is accepted', v));
  end loop;
  -- Both together, and a settings row written whole carries them in (the check runs on the row).
  said := setting_pool(jsonb_set(good, '{strengths,chain}', '4') || '{"backoff": {"keep": 0.5}}');
  perform pg_temp.expect(said is null, 'backoff and strengths.chain together are refused: ' || coalesce(said, 'null'));
  insert into settings (key, value) values ('pool', jsonb_set(good, '{strengths,chain}', '4') || '{"backoff": {"keep": 0.5}}')
  on conflict (key) do update set value = excluded.value;
  perform pg_temp.expect((select value -> 'backoff' ->> 'keep' from settings where key = 'pool') = '0.5', 'the pool row did not keep its backoff');
  said := pg_temp.coded($q$ update settings set value = value || '{"backoff": {"keep": 0}}' where key = 'pool' $q$);
  perform pg_temp.expect(said is not null, 'a pool row with a keep of 0 was written');
end $$;

-- ---- pool_spends.trigger accepts 'chain' beside what it accepts now ----
do $$
declare
  th uuid := tests.thread('Pc spends');
  t text;
  n integer := 0;
  said text;
  made uuid;
begin
  foreach t in array array['named', 'quoted', 'legacy', 'successorStumbles', 'oldFlame', 'homeTurf', 'seasonTurn', 'hotOnBeat', 'adopted', 'chain'] loop
    n := n + 1;
    made := pg_temp.post('pc-ontopic', th);
    said := pg_temp.coded(format('insert into pool_spends (day, staff, trigger, post_act) values (%L, %L, %L, %L)', date '2031-06-01' + n, 'pc-ontopic', t, made));
    perform pg_temp.expect(said is null, format('a pool spend with the trigger %s is refused: %s', t, coalesce(said, 'null')));
  end loop;
  made := pg_temp.post('pc-ontopic', th);
  said := pg_temp.coded(format('insert into pool_spends (day, staff, trigger, post_act) values (%L, %L, %L, %L)', date '2031-06-30', 'pc-ontopic', 'nonsense', made));
  perform pg_temp.expect(said like '23514%', 'a pool spend with a trigger that is none was not refused by the check: ' || coalesce(said, 'null'));
  said := pg_temp.coded(format('insert into pool_spends (day, staff, trigger, post_act) values (%L, %L, %L, %L)', date '2031-06-30', 'pc-ontopic', 'Chain', made));
  perform pg_temp.expect(said like '23514%', 'a pool spend with the trigger Chain was not refused by the check: ' || coalesce(said, 'null'));
end $$;
