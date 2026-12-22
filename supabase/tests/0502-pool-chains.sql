-- Pool chains, the builder's own tests (docs/plans/2026-12-21-staff-loop-plan.md, Task 1; supabase/migrations/0502_pool_chains.sql). They stand beside the acceptance file and hold what it leaves open:
-- the walk's stops (a staff post met in another thread, a persona twice, a spin's first Act), the ids asked (repeats inside the first 200), that a veiled post is read from the post alone (the same answer
-- whoever wrote it), the doors tried by running them, the re-aim and the walk read by key on a thread of 30,000 posts, and setting_pool's and pool_spends' words. One file, one case: it raises when a check fails.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

create temp sequence pb_ticks;

-- The character a name or a staff key names.
create function pg_temp.char(k text) returns uuid language sql as $$ select id from characters where staff = k or name = k $$;

-- A post, by a player (by name) or a persona (by key), in a thread, replying to `target` (null: to nothing), written a second after the one before it. A staff character
-- acts only through the game's own moves, so the writer flag the staff functions set is set for the insert alone.
create function pg_temp.post(who text, th uuid, target uuid default null) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  made := tests.act(pg_temp.char(who), 'post', th, jsonb_build_object('body', 'A post by ' || who || '.'), target, now() - interval '3 hours' + nextval('pb_ticks') * interval '1 second');
  perform set_config('kayfabb.staff_writer', '', true);
  return made;
end $$;

-- A live author veil on a post.
create function pg_temp.veil(p uuid) returns uuid language plpgsql as $$
declare play uuid;
begin
  play := tests.act(pg_temp.char('Pb Bob'), 'card', (select thread from acts where id = p),
    jsonb_build_object('card', 'pbveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), p, now() - interval '3 hours' + nextval('pb_ticks') * interval '1 second');
  insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', (select character from acts where id = p), now() + interval '1 day');
  return play;
end $$;

-- An author veil that has run out: the post is as if never veiled.
create function pg_temp.veil_ended(p uuid) returns uuid language plpgsql as $$
declare play uuid;
begin
  play := tests.act(pg_temp.char('Pb Bob'), 'card', (select thread from acts where id = p),
    jsonb_build_object('card', 'pbveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() - interval '1 hour'), p, now() - interval '3 hours' + nextval('pb_ticks') * interval '1 second');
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
  ann uuid := tests.account('pb-ann');
  bob uuid := tests.account('pb-bob');
begin
  perform tests.character(ann, 'Pb Ann');
  perform tests.character(bob, 'Pb Bob');
  insert into characters (name, staff, staff_kind, debuted_at) values
    ('Pb Fangame', 'pb-fangame', 'persona', now()), ('Pb Ontopic', 'pb-ontopic', 'persona', now()), ('Pb Quality', 'pb-quality', 'persona', now());
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('pbveil', 'Pb Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1) on conflict (key) do nothing;
end $$;

-- ---- The walk's stops, and what it counts ----
do $$
declare
  t uuid; t2 uuid; p1 uuid; s1 uuid; s2 uuid; s3 uuid; s4 uuid; spin uuid; th_spun uuid; got jsonb;
begin
  -- A staff post answering a staff post of another thread stops there, though the other post is itself deep in a chain.
  t := tests.thread('Pb far'); p1 := pg_temp.post('Pb Ann', t); s1 := pg_temp.post('pb-ontopic', t, p1); s2 := pg_temp.post('pb-fangame', t, s1);
  t2 := tests.thread('Pb near'); s3 := pg_temp.post('pb-quality', t2, s2);
  perform pg_temp.says('a target in another thread is not followed', s3, 1, '["pb-quality"]', null);
  perform pg_temp.says('and the far chain is as it was', s2, 2, '["pb-fangame", "pb-ontopic"]', null);
  -- Asked from the middle of a chain the walk goes down, never up: the post answered is not counted by the answer.
  perform pg_temp.says('the middle of a chain', s1, 1, '["pb-ontopic"]', null);

  -- Three personas, then the first again: each once, in the order met, and the depth counts the posts.
  t := tests.thread('Pb repeat'); s1 := pg_temp.post('pb-ontopic', t); s2 := pg_temp.post('pb-fangame', t, s1); s3 := pg_temp.post('pb-quality', t, s2); s4 := pg_temp.post('pb-ontopic', t, s3);
  perform pg_temp.says('four posts by three personas', s4, 4, '["pb-ontopic", "pb-quality", "pb-fangame"]', null);

  -- A spin's first Act, by a staff persona, is a post for the walk: depth 1, and its target (the origin, in another thread) is not followed.
  t := tests.thread('Pb origin'); p1 := pg_temp.post('Pb Ann', t);
  th_spun := tests.thread('Pb spun');
  perform set_config('kayfabb.staff_writer', 'on', true);
  spin := tests.act(pg_temp.char('pb-fangame'), 'spin', th_spun, '{}'::jsonb, p1, now() - interval '3 hours' + nextval('pb_ticks') * interval '1 second');
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.expect((select seq from acts where id = spin) = 1, 'the spin is not the first Act of its thread');
  perform pg_temp.says('a staff spin that opens a thread', spin, 1, '["pb-fangame"]', null);
  -- A player's post that answers the spin is not a post of the walk's chain, and is the re-aim of a staff post after the spin.
  s2 := pg_temp.post('pb-ontopic', th_spun, spin);
  p1 := pg_temp.post('Pb Bob', th_spun);
  perform pg_temp.says('a staff post answering a spin', s2, 2, '["pb-ontopic", "pb-fangame"]', p1);

  -- A card Act and an edit Act are no posts: asked for, they are left out.
  t := tests.thread('Pb kinds'); p1 := pg_temp.post('Pb Ann', t);
  s1 := pg_temp.veil_ended(p1);
  perform pg_temp.expect(pool_chains(array[s1]) = '[]'::jsonb, 'a card Act that is not a thread''s first was read as a post');
end $$;

-- ---- Repeats inside the first 200 ----
do $$
declare
  t uuid := tests.thread('Pb repeats');
  p1 uuid := pg_temp.post('Pb Ann', t);
  s2 uuid := pg_temp.post('pb-ontopic', t, p1);
  got jsonb;
begin
  -- 200 copies of s2, then p1 at the 201st place: the slice is taken before the repeats are dropped, so p1 is not read.
  got := pool_chains(array_fill(s2, array[200]) || p1);
  perform pg_temp.expect(jsonb_array_length(got) = 1 and got -> 0 ->> 'act' = s2::text, 'the slice of 200 was taken after the repeats were dropped: ' || got::text);
  got := pool_chains(array_fill(s2, array[199]) || p1);
  perform pg_temp.expect(jsonb_array_length(got) = 2, 'the 200th place was not read: ' || got::text);
  -- Nulls among the ids are no post.
  got := pool_chains(array[null, s2, null]::uuid[]);
  perform pg_temp.expect(jsonb_array_length(got) = 1, 'null ids were read as posts: ' || got::text);
end $$;

-- ---- A veiled post is read from the post alone: the same answer whoever wrote it ----
do $$
declare
  t_a uuid; t_b uuid; pa uuid; pb uuid; sa uuid; sb uuid; qa uuid; qb uuid;
begin
  t_a := tests.thread('Pb veil by Ann'); t_b := tests.thread('Pb veil by Bob');
  pa := pg_temp.post('Pb Ann', t_a); pb := pg_temp.post('Pb Bob', t_b);
  sa := pg_temp.post('pb-ontopic', t_a, pa); sb := pg_temp.post('pb-ontopic', t_b, pb);
  qa := pg_temp.post('Pb Ann', t_a); qb := pg_temp.post('Pb Bob', t_b);
  perform pg_temp.veil(pa); perform pg_temp.veil(pb); perform pg_temp.veil(qa); perform pg_temp.veil(qb);
  perform pg_temp.says('a veiled player post by Ann', sa, 1, '["pb-ontopic"]', null);
  perform pg_temp.says('a veiled player post by Bob', sb, 1, '["pb-ontopic"]', null);
  -- A veiled player's post is not answered by a staff post that counts, so the post before it is the re-aim, whoever wrote either.
  t_a := tests.thread('Pb veil newest'); pa := pg_temp.post('Pb Ann', t_a); sa := pg_temp.post('pb-ontopic', t_a, pa); qa := pg_temp.post('Pb Ann', t_a); qb := pg_temp.post('Pb Bob', t_a);
  perform pg_temp.veil(qb);
  perform pg_temp.says('the newest is veiled, the one before it is the re-aim', sa, 1, '["pb-ontopic"]', qa);
  -- The cast of the veil does not matter either: a veil on a staff post written by one persona or another ends the chain alike.
  t_a := tests.thread('Pb veil staff'); pa := pg_temp.post('Pb Ann', t_a); sa := pg_temp.post('pb-ontopic', t_a, pa); sb := pg_temp.post('pb-quality', t_a, sa);
  qa := pg_temp.post('pb-fangame', t_a, sb);
  perform pg_temp.veil(sb);
  perform pg_temp.says('a veiled staff post in the middle', qa, 1, '["pb-fangame"]', null);
end $$;

-- ---- A staff post that answers a player is what answers it; a veiled one answers nothing ----
do $$
declare
  t uuid := tests.thread('Pb answered'); p1 uuid; s2 uuid; p3 uuid; s4 uuid;
begin
  p1 := pg_temp.post('Pb Ann', t); s2 := pg_temp.post('pb-ontopic', t, p1); p3 := pg_temp.post('Pb Bob', t); s4 := pg_temp.post('pb-fangame', t, p3);
  perform pg_temp.says('every later player post is answered', s2, 1, '["pb-ontopic"]', null);
  -- A staff post under a live author veil is no staff post: it does not answer p3 for the re-aim.
  perform pg_temp.veil(s4);
  perform pg_temp.says('the answer is veiled, so the player post is waiting again', s2, 1, '["pb-ontopic"]', p3);
end $$;

-- ---- A staff persona's spin answers the post it spins ----
do $$
declare
  t uuid; t2 uuid; p1 uuid; s2 uuid; p3 uuid;
begin
  t := tests.thread('Pb spin answers'); p1 := pg_temp.post('Pb Ann', t); s2 := pg_temp.post('pb-ontopic', t, p1); p3 := pg_temp.post('Pb Bob', t);
  perform pg_temp.says('before the spin', s2, 1, '["pb-ontopic"]', p3);
  t2 := tests.thread('Pb spin of it');
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.act(pg_temp.char('pb-fangame'), 'spin', t2, '{}'::jsonb, p3, now() - interval '3 hours' + nextval('pb_ticks') * interval '1 second');
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.says('a staff spin of the player''s post answers it', s2, 1, '["pb-ontopic"]', null);
end $$;

-- ---- The doors, tried by running them ----
do $$
declare
  p1 uuid; t uuid := tests.thread('Pb doors'); said text; got jsonb;
begin
  p1 := pg_temp.post('Pb Ann', t);
  said := pg_temp.coded('set local role anon; select pool_chains(array[' || quote_literal(p1) || '::uuid])');
  reset role;
  perform pg_temp.expect(said like '42501%', 'anon ran pool_chains: ' || coalesce(said, 'null'));
  said := pg_temp.coded('set local role authenticated; select pool_chains(array[' || quote_literal(p1) || '::uuid])');
  reset role;
  perform pg_temp.expect(said like '42501%', 'authenticated ran pool_chains: ' || coalesce(said, 'null'));
  set local role service_role;
  got := pool_chains(array[p1]);
  reset role;
  perform pg_temp.expect(jsonb_array_length(got) = 1, 'the service role did not get its answer: ' || got::text);
end $$;

-- The developer's persona (the one staff character that is no persona; the instance has one at most), and a post of it, written with triggers off for the insert, as session_replication_role = replica does (the game's own writers never let it post).
create function pg_temp.devid() returns uuid language sql as $$ select id from characters where staff_kind = 'developer' limit 1 $$;
create function pg_temp.rawpost(th uuid, target uuid) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into acts (character, kind, thread, payload, target_act_id, seq, created_at)
  values (pg_temp.devid(), 'post', th, '{"body": "Dev."}', target, (select next_seq from threads where id = th), now() - interval '3 hours' + nextval('pb_ticks') * interval '1 second') returning id into made;
  update threads set next_seq = next_seq + 1 where id = th;
  perform set_config('session_replication_role', 'origin', true);
  return made;
end $$;

do $$
declare t uuid; p1 uuid; s3 uuid; p4 uuid; d uuid;
begin
  if not exists (select 1 from characters where staff_kind = 'developer') then
    insert into characters (name, staff, staff_kind, debuted_at) values ('Pb Dev', 'pb-dev', 'developer', now());
  end if;
  -- A developer's post answering a player's post is no answer: the player's post after the persona's post is still the re-aim.
  t := tests.thread('Pb developer answers'); p1 := pg_temp.post('Pb Ann', t); s3 := pg_temp.post('pb-ontopic', t, p1); p4 := pg_temp.post('Pb Bob', t); d := pg_temp.rawpost(t, p4);
  perform pg_temp.says('a developer answering a player is no answer', s3, 1, '["pb-ontopic"]', p4);
end $$;

-- `work` is the rows of acts fetched plus the entries its indexes returned; `seqs` the sequential scans of acts.
create function pg_temp.work(asked uuid, out fetched bigint, out work bigint, out seqs bigint, out got jsonb) language plpgsql as $$
begin
  if to_regclass('pg_temp.work_before') is null then create temp table work_before (rel text, scans bigint, entries bigint, fetched bigint) on commit drop; end if;
  delete from work_before where true;
  insert into work_before select * from tests.xstats();
  got := pool_chains(array[asked]);
  select coalesce(sum(x.fetched - b.fetched) filter (where x.rel = 'acts'), 0),
         coalesce(sum(x.fetched - b.fetched) filter (where x.rel = 'acts'), 0) + coalesce(sum(x.entries - b.entries) filter (where x.rel like 'acts\_%'), 0),
         coalesce(sum(x.scans - b.scans) filter (where x.rel = 'acts'), 0)
    into fetched, work, seqs from tests.xstats() x join work_before b using (rel);
end $$;

-- ---- A few characters and one long thread: no sequential scan ----
-- Five characters write 40,000 posts in one thread; the persona answered the first. Run before the file's other bulk fixtures, so the instance has the few characters it has here.
do $$
declare t uuid; p1 uuid; s2 uuid; r record;
begin
  t := tests.thread('Pb one long'); p1 := pg_temp.post('Pb Ann', t); s2 := pg_temp.post('pb-ontopic', t, p1);
  perform set_config('session_replication_role', 'replica', true);
  insert into acts (character, kind, thread, payload, seq, created_at)
  select (array[pg_temp.char('Pb Ann'), pg_temp.char('Pb Bob')])[1 + g % 2], 'post', t, '{"body": "L"}', 2 + g, now() + g * interval '1 millisecond' from generate_series(1, 40000) g;
  perform set_config('session_replication_role', 'origin', true);
  analyze acts; analyze characters;
  select * into r from pg_temp.work(s2);
  perform pg_temp.expect(r.seqs = 0 and r.fetched <= 60, 'one long thread: fetched ' || r.fetched || ' rows of acts in ' || r.seqs || ' sequential scans');
end $$;

-- ---- A thread of 30,000 posts: the walk and the re-aim are reads by key ----
-- The staff post answers a player's 10th post and is the 11th post; 29,989 players' posts follow it, so the re-aim must find the newest of them, and the walk reads one row.
do $$
declare
  t uuid := tests.thread('Pb big'); ann uuid := pg_temp.char('Pb Ann'); tenth uuid; i integer;
begin
  insert into acts (character, kind, thread, payload, created_at)
  select ann, 'post', t, jsonb_build_object('body', 'Post ' || g), now() - interval '2 days' + g * interval '1 second' from generate_series(1, 10) g;
  select id into tenth from acts where thread = t and seq = 10;
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.act(pg_temp.char('pb-ontopic'), 'post', t, '{"body": "Staff."}'::jsonb, tenth, now() - interval '2 days' + interval '11 seconds');
  perform set_config('kayfabb.staff_writer', '', true);
  -- The bulk of the thread is written with the Acts' triggers off for this transaction (the runner rolls it back), each with its own seq as the seq trigger would give it.
  alter table acts disable trigger user;
  insert into acts (character, kind, thread, payload, seq, created_at)
  select ann, 'post', t, jsonb_build_object('body', 'Post ' || g), g, now() - interval '2 days' + g * interval '1 second' from generate_series(12, 30000) g;
  alter table acts enable trigger user;
  update threads set next_seq = 30001 where id = t;
  analyze acts;
end $$;

create function pg_temp.reads(asked uuid, out acts_fetched bigint, out acts_scans bigint, out got jsonb) language plpgsql as $$
declare f0 bigint; s0 bigint; a bigint;
begin
  if to_regclass('pg_temp.big_before') is null then create temp table big_before (rel text, scans bigint, entries bigint, fetched bigint) on commit drop; end if;
  delete from big_before where true;
  insert into big_before select * from tests.xstats();
  got := pool_chains(array[asked]);
  select coalesce(sum(x.fetched - b.fetched) filter (where x.rel = 'acts'), 0) into acts_fetched from tests.xstats() x join big_before b using (rel);
  -- a sequential scan counts on the table's own entry; the index entries are not added to it
  select coalesce(sum(x.scans - b.scans) filter (where x.rel = 'acts'), 0) into acts_scans from tests.xstats() x join big_before b using (rel);
end $$;

do $$
declare
  t uuid := (select id from threads where title = 'Pb big');
  s uuid := (select id from acts where thread = t and kind = 'post' and character = pg_temp.char('pb-ontopic'));
  ann_last uuid;
  r record;
  state text;
begin
  -- the staff post is seq 11; the newest player post is seq 30000
  ann_last := (select id from acts where thread = t and seq = 30000);
  foreach state in array array['default', 'dear random reads', 'generic plans', 'empty statistics'] loop
    if state = 'dear random reads' then set local random_page_cost = 100; end if;
    if state = 'generic plans' then set local plan_cache_mode = force_generic_plan; end if;
    if state = 'empty statistics' then update pg_class set reltuples = 0, relpages = 0 where oid = 'acts'::regclass; end if;
    select * into r from pg_temp.reads(s);
    perform pg_temp.expect((r.got -> 0 ->> 'reaim') = ann_last::text and (r.got -> 0 ->> 'depth') = '1',
      state || ': the re-aim on a 30,000-post thread is ' || coalesce(r.got -> 0 ->> 'reaim', 'null') || ', not ' || ann_last::text);
    raise notice '% : % rows of acts fetched, % scans', state, r.acts_fetched, r.acts_scans;
    perform pg_temp.expect(r.acts_scans = 0, state || ': the answer scanned acts in sequence');
    perform pg_temp.expect(r.acts_fetched <= 60, state || ': the answer fetched ' || r.acts_fetched || ' rows of acts');
  end loop;
  reset random_page_cost; reset plan_cache_mode;
  -- the forged statistics are put right, so that what follows in this transaction is planned on the true ones
  analyze acts;
end $$;

-- ---- Tens of thousands of Acts that are no posts after the staff post: the re-aim reads posts only ----
-- Cards (a kind that takes a seq and is no post), 30,000 of them after the staff post, each at a later created_at. (a) No player post follows: the re-aim is null. (b) A player's post follows the staff post at once and the
-- cards come after it: the re-aim is that post. Either way the read fetches a small constant of acts, not the cards.
do $$
declare
  t uuid; p1 uuid; s2 uuid; q uuid; ann uuid := pg_temp.char('Pb Ann'); n integer;
begin
  for n in 1..2 loop
    t := tests.thread('Pb cards ' || n); p1 := pg_temp.post('Pb Ann', t); s2 := pg_temp.post('pb-ontopic', t, p1);
    if n = 2 then q := pg_temp.post('Pb Bob', t); end if;
    alter table acts disable trigger user;
    insert into acts (character, kind, thread, target_act_id, payload, seq, created_at)
    select ann, 'card', t, s2, '{}'::jsonb, (select next_seq from threads where id = t) + g - 1, now() + g * interval '1 millisecond' from generate_series(1, 30000) g;
    alter table acts enable trigger user;
    update threads set next_seq = next_seq + 30000 where id = t;
  end loop;
  analyze acts;
end $$;

do $$
declare
  s_null uuid := (select a.id from acts a join threads t on t.id = a.thread where t.title = 'Pb cards 1' and a.character = pg_temp.char('pb-ontopic'));
  s_hit uuid := (select a.id from acts a join threads t on t.id = a.thread where t.title = 'Pb cards 2' and a.character = pg_temp.char('pb-ontopic'));
  q uuid := (select a.id from acts a join threads t on t.id = a.thread where t.title = 'Pb cards 2' and a.character = pg_temp.char('Pb Bob'));
  r record; state text;
begin
  foreach state in array array['default', 'dear random reads', 'generic plans', 'empty statistics'] loop
    if state = 'dear random reads' then set local random_page_cost = 100; end if;
    if state = 'generic plans' then set local plan_cache_mode = force_generic_plan; end if;
    if state = 'empty statistics' then update pg_class set reltuples = 0, relpages = 0 where oid = 'acts'::regclass; end if;
    select * into r from pg_temp.reads(s_null);
    raise notice 'cards, no qualifying post, %: % rows of acts fetched, % scans', state, r.acts_fetched, r.acts_scans;
    perform pg_temp.expect((r.got -> 0 ->> 'depth') = '1' and jsonb_typeof(r.got -> 0 -> 'reaim') = 'null', state || ': a re-aim was found where only cards follow');
    perform pg_temp.expect(r.acts_scans = 0 and r.acts_fetched <= 60, state || ': no qualifying post, the answer fetched ' || r.acts_fetched || ' rows of acts in ' || r.acts_scans || ' scans');
    select * into r from pg_temp.reads(s_hit);
    raise notice 'cards, a post right after, %: % rows of acts fetched, % scans', state, r.acts_fetched, r.acts_scans;
    perform pg_temp.expect((r.got -> 0 ->> 'reaim') = q::text, state || ': the post right after the staff post is not the re-aim: ' || coalesce(r.got -> 0 ->> 'reaim', 'null'));
    perform pg_temp.expect(r.acts_scans = 0 and r.acts_fetched <= 60, state || ': a post under the cards, the answer fetched ' || r.acts_fetched || ' rows of acts in ' || r.acts_scans || ' scans');
  end loop;
  reset random_page_cost; reset plan_cache_mode;
  -- the forged statistics are put right, so that what follows in this transaction is planned on the true ones
  analyze acts;
end $$;

-- ---- Staff that are no persona (the developer), depth 0 on a player's post, the tie of (created_at, id), the cap ----
do $$
declare
  t uuid; p1 uuid; b2 uuid; s3 uuid; p4 uuid; q uuid; s uuid; at_ timestamptz; prev uuid; cur uuid; i integer;
begin
  -- The developer's post is no staff post for the walk: asked, depth 0.
  t := tests.thread('Pb developer asked'); p1 := pg_temp.post('Pb Ann', t); b2 := pg_temp.rawpost(t, p1);
  perform pg_temp.says('a developer post asked', b2, 0, '[]', null);
  -- It ends a chain: a persona answering the developer's post is a chain of one.
  s3 := pg_temp.post('pb-ontopic', t, b2);
  perform pg_temp.says('a persona answering the developer', s3, 1, '["pb-ontopic"]', null);
  -- A player's post is depth 0 with no re-aim, though a later player post is unanswered.
  t := tests.thread('Pb depth zero'); p1 := pg_temp.post('Pb Ann', t); p4 := pg_temp.post('Pb Bob', t);
  perform pg_temp.says('a player post with a later unanswered one', p1, 0, '[]', null);

  -- Two posts written at the same moment are ordered by id: the player's post with the larger id is after the staff post, the one with the smaller id before it.
  for i in 1..2 loop
    t := tests.thread('Pb tie ' || i); p1 := pg_temp.post('Pb Ann', t); at_ := now() - interval '1 hour' + i * interval '1 second';
    perform set_config('kayfabb.staff_writer', 'on', true);
    s := case when i = 1 then '00000000-0000-4000-8000-000000000001' else 'ffffffff-ffff-4fff-8fff-ffffffffffff' end;
    q := case when i = 1 then 'ffffffff-ffff-4fff-8fff-fffffffffffe' else '00000000-0000-4000-8000-000000000002' end;
    insert into acts (id, character, kind, thread, payload, target_act_id, created_at) values (s, pg_temp.char('pb-ontopic'), 'post', t, '{"body": "S"}', p1, at_);
    perform set_config('kayfabb.staff_writer', '', true);
    insert into acts (id, character, kind, thread, payload, created_at) values (q, pg_temp.char('Pb Bob'), 'post', t, '{"body": "Q"}', at_);
    perform pg_temp.says('a tie at ' || i, s, 1, '["pb-ontopic"]', case when i = 1 then q else null end);
  end loop;

  -- The cap: a chain of 20 reports 12.
  t := tests.thread('Pb cap');
  for i in 1..20 loop
    cur := pg_temp.post('pb-ontopic', t, prev); prev := cur;
  end loop;
  perform pg_temp.expect((pg_temp.chain_of(prev) ->> 'depth')::integer = 12, 'a chain of 20 reports ' || (pg_temp.chain_of(prev) ->> 'depth'));
end $$;

-- ---- The cost follows the rows passed, not the instance's history ----
-- `posts` posts of 300 players over 1,000 threads and `staffed` posts of personas each answering one of them, written with triggers off.
create function pg_temp.history(tag text, posts integer, staffed integer) returns void language plpgsql as $$
declare chars uuid[]; threads_ uuid[]; staff uuid[] := array[pg_temp.char('pb-ontopic'), pg_temp.char('pb-fangame'), pg_temp.char('pb-quality')];
begin
  perform tests.character(tests.account('pb-history-' || tag || g), 'Pb ' || tag || ' ' || g) from generate_series(1, 300) g;
  select array_agg(id) into chars from characters where name like 'Pb ' || tag || ' %';
  insert into threads (board, title) select (select board from threads limit 1), 'Pb ' || tag || ' thread ' || g from generate_series(1, 1000) g;
  perform set_config('session_replication_role', 'replica', true);
  select array_agg(id) into threads_ from threads where title like 'Pb ' || tag || ' thread %';
  insert into acts (character, kind, thread, payload, seq, created_at)
  select chars[1 + g % 300], 'post', threads_[1 + g % 1000], '{"body": "H"}', 1 + g / 1000, now() - interval '5 days' + g * interval '1 millisecond' from generate_series(0, posts - 1) g;
  insert into acts (character, kind, thread, payload, target_act_id, seq, created_at)
  select staff[1 + a.n % 3], 'post', a.thread, '{"body": "S"}', a.id, 1000000 + a.n, a.created_at + interval '1 day'
  from (select id, thread, created_at, row_number() over (order by created_at)::integer as n from acts where thread = any (threads_) limit staffed) a;
  perform set_config('session_replication_role', 'origin', true);
end $$;

do $$
declare
  t uuid; p1 uuid; s2 uuid; q uuid; s2b uuid; qb uuid; p uuid; i integer; small record; big record; r record; state text; many uuid;
begin
  -- The asked post with one unanswered player post after it, and (b) a thread where 40 later posts the re-aim must pass come before (under) the qualifying one.
  t := tests.thread('Pb one later'); p1 := pg_temp.post('Pb Ann', t); s2 := pg_temp.post('pb-ontopic', t, p1); q := pg_temp.post('Pb Bob', t);
  t := tests.thread('Pb forty passed'); p1 := pg_temp.post('Pb Ann', t); s2b := pg_temp.post('pb-ontopic', t, p1); qb := pg_temp.post('Pb Bob', t);
  for i in 1..20 loop
    p := pg_temp.post('Pb Ann', t);
    perform pg_temp.post('pb-fangame', t, p);
  end loop;
  perform pg_temp.history('small', 5000, 250);
  analyze acts; analyze characters;
  select * into small from pg_temp.work(s2b);
  perform pg_temp.expect((small.got -> 0 ->> 'reaim') = qb::text, 'forty passed: the re-aim is ' || coalesce(small.got -> 0 ->> 'reaim', 'null'));
  perform pg_temp.history('large', 20000, 2000);
  analyze acts; analyze characters;
  foreach state in array array['default', 'dear random reads', 'generic plans', 'empty statistics'] loop
    if state = 'dear random reads' then set local random_page_cost = 100; end if;
    if state = 'generic plans' then set local plan_cache_mode = force_generic_plan; end if;
    if state = 'empty statistics' then update pg_class set reltuples = 0, relpages = 0 where oid = 'acts'::regclass; end if;
    select * into r from pg_temp.work(s2);
    raise notice 'history, one later, %: fetched %, work %, seqs %', state, r.fetched, r.work, r.seqs;
    perform pg_temp.expect((r.got -> 0 ->> 'reaim') = q::text, state || ': the one later post is not the re-aim');
    perform pg_temp.expect(r.seqs = 0 and r.fetched <= 60, state || ': with a long staff history the answer fetched ' || r.fetched || ' rows of acts in ' || r.seqs || ' sequential scans');
    select * into big from pg_temp.work(s2b);
    raise notice 'history, forty passed, %: fetched %, work % (small history %), seqs %', state, big.fetched, big.work, small.work, big.seqs;
    perform pg_temp.expect((big.got -> 0 ->> 'reaim') = qb::text, state || ': forty passed: the re-aim is wrong');
    perform pg_temp.expect(big.seqs = 0 and big.work <= small.work + 10, state || ': forty passed cost ' || big.work || ' at 25,000 posts and ' || small.work || ' at 5,000, ' || big.seqs || ' sequential scans');
  end loop;
  reset random_page_cost; reset plan_cache_mode;
  analyze acts;
end $$;

-- ---- setting_pool and the spend: the words ----
do $$
declare
  good jsonb := '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "pitchesWeekly": 2, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8,
    "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2},
    "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}},
    "turns": {"waitHours": 48, "perThread": 2, "perSession": 4}, "charsPerDay": 780000, "readMost": 40000, "chatterCron": "37 17 * * *"}';
  said text;
begin
  perform pg_temp.expect(setting_pool(good || '{"backoff": {"keep": 0.5}}') is null, 'backoff 0.5 is accepted, a failure means a valid keep is refused');
  perform pg_temp.expect(setting_pool(good || '{"backoff": {"keep": 1}}') is null, 'a keep of 1 (the whole of the odds) is refused');
  perform pg_temp.expect(setting_pool(good || '{"backoff": {"keep": 1.0001}}') ~ 'backoff', 'a keep just above 1 is accepted, or the refusal does not name backoff');
  said := setting_pool(good || '{"backoff": {"keep": 0}}');
  perform pg_temp.expect(said ~ 'backoff', 'the refusal does not name backoff: ' || said);
  said := setting_pool(jsonb_set(good, '{strengths,chain}', '0'));
  perform pg_temp.expect(said ~ 'chain', 'the refusal of strengths.chain does not name it: ' || said);
  -- the old fields are still held
  said := setting_pool(jsonb_set(good, '{pitchesWeekly}', '9'));
  perform pg_temp.expect(said ~ 'pitchesWeekly', 'pitchesWeekly is no longer held: ' || coalesce(said, 'null'));
  said := setting_pool(jsonb_set(good, '{strengths,hotOnBeat}', '0'));
  perform pg_temp.expect(said ~ 'hotOnBeat', 'a strength below 1 is no longer refused: ' || coalesce(said, 'null'));
  perform pg_temp.expect(setting_pool('[]') is not null and setting_pool('{}') is not null, 'a row that is no pool is accepted');
  -- the shape's words name the new fields
  perform pg_temp.expect(setting_pool('[]') ~ 'backoff' and setting_pool('[]') ~ 'chain', 'the shape does not say what backoff and chain are: ' || setting_pool('[]'));
  perform pg_temp.expect(pg_temp.coded(format('insert into pool_spends (day, staff, trigger, post_act) values (%L, %L, %L, %L)', date '2031-07-02', 'pb-ontopic', 'chain', (select id from acts where kind = 'post' limit 1))) is null, 'the chain trigger is refused by pool_spends');
  perform pg_temp.expect(pg_temp.coded(format('insert into pool_spends (day, staff, trigger, post_act) values (%L, %L, %L, %L)', date '2031-07-03', 'pb-ontopic', 'nonsense', (select id from acts where kind = 'post' limit 1))) like '23514%', 'a trigger that is none was not refused by the check');
  -- the check on the spend still refuses a null trigger
  perform pg_temp.expect(pg_temp.coded($q$ insert into pool_spends (day, staff, trigger, post_act) values (date '2031-07-01', 'pb-ontopic', null, null) $q$) like '23%', 'a spend with no trigger was written');
end $$;
