-- log_page(in_before, in_most), the new read (supabase/migrations/0690_log_page_newest.sql): what its acceptance files do not hold. Times of '-infinity', the caught play with a gift card, the masks (a play and a wash by a veiled author,
-- a secret ballot, log_keys and log_reached called straight), who may call the three, the ballots' `changed` beside a poll of thousands (#2720), and costs in shared buffers (never time). The views under the read are 0690's too.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- ---- 1. nobody may call the three before Task 3 grants them ----
do $$
declare f text; r text;
begin
  foreach f in array array['log_page(timestamptz, integer)', 'log_keys(timestamptz, integer)', 'log_reached(uuid[])'] loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      perform pg_temp.expect(not has_function_privilege(r, f::regprocedure, 'execute'), format('%s can call %s before it is granted', r, f));
    end loop;
  end loop;
end $$;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('log_page', 'log_keys', 'log_reached') loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

create temp table lr (name text primary key, id uuid not null);
create function pg_temp.f(name text) returns uuid language sql as $$ select id from pg_temp.lr where lr.name = f.name $$;
create function pg_temp.at(n numeric) returns timestamptz language sql immutable as $$ select timestamptz '2026-03-01 00:00:00+00' + n * interval '1 minute' $$;
create function pg_temp.page(who text, in_before timestamptz, in_most integer) returns jsonb language plpgsql as $$
declare d jsonb;
begin
  perform tests.become(pg_temp.f(who));
  d := public.log_page(in_before, in_most);
  perform tests.unbecome();
  return d;
end $$;
-- The shared buffers one call of the page touches, its plans already made (the first call of a connection also reads the catalogs to plan).
create function pg_temp.buffers(who text, in_before timestamptz) returns bigint language plpgsql as $$
declare j json; a uuid := pg_temp.f(who);
begin
  perform tests.become(a);
  perform public.log_page(in_before, 200);
  execute format('explain (analyze, buffers, format json) select public.log_page(%L::timestamptz, 200)', in_before) into j;
  perform tests.unbecome();
  return (j -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (j -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
end $$;
create temp sequence lr_seq start 700000;

-- ---- 2. '-infinity' (trophy_awards has rows of it): the walk ends, and nothing is older. ----
do $$
declare
  me uuid := tests.account('lr-inf'); c uuid := tests.character(me, 'Lr Inf', 'alpha', '2025-01-01Z'); d jsonb; cur timestamptz; pages integer := 0; seen integer := 0; i integer;
begin
  insert into pg_temp.lr values ('inf', me);
  insert into trophy_kinds (key, name) values ('lr-kind', 'Kind');
  for i in 1 .. 4 loop insert into trophy_awards (trophy, "character", by, at) values ('lr-kind', c, 'admin', '-infinity'); end loop;
  for i in 1 .. 2 loop insert into trophy_awards (trophy, "character", by, at) values ('lr-kind', c, 'admin', pg_temp.at(i)); end loop;
  loop
    d := pg_temp.page('inf', cur, 1);
    seen := seen + jsonb_array_length(d -> 'sources' -> 'cosmetics');
    pages := pages + 1;
    perform pg_temp.expect(pages < 10, 'the walk down to -infinity does not end');
    exit when d ->> 'before' is null;
    cur := (d ->> 'before')::timestamptz;
  end loop;
  perform pg_temp.expect(seen = 6 and pages = 3, format('six awards, four at -infinity, walked one at a time: %s rows on %s pages, not 6 on 3', seen, pages));
  -- A page exactly of the instant -infinity has nothing older.
  d := pg_temp.page('inf', '-infinity', 2);
  perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> 'cosmetics') = 4 and d -> 'before' = 'null'::jsonb, 'the page at -infinity is every row of it, with no cursor: ' || (d -> 'before')::text);
  -- The newest page's edge at -infinity: the next starts there.
  d := pg_temp.page('inf', null, 2);
  perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> 'cosmetics') = 2 and d ->> 'before' = '-infinity', 'two newest above -infinity, and the cursor at it: ' || coalesce(d ->> 'before', 'null'));
end $$;

-- ---- 3. A caught play with a gift card has two `played` rows: two lines of `caught`. ----
do $$
declare
  me uuid := tests.account('lr-gift'); c uuid := tests.character(me, 'Lr Gift', 'alpha', '2025-01-01Z'); o uuid := tests.character(tests.account('lr-gift-o'), 'Lr Gift O', 'alpha', '2025-01-01Z');
  th uuid := tests.thread('Lr gift'); p uuid; s uuid; k uuid; d jsonb;
begin
  insert into pg_temp.lr values ('gift', me);
  p := tests.post(o, th, 'Post.', pg_temp.at(1));
  s := tests.act(o, 'set', th, '{}', p, pg_temp.at(2));
  perform tests.act(o, 'spring', th, jsonb_build_object('card', 'blot', 'trigger', 'reply', 'outcome', '{}'::jsonb, 'set', s), p, pg_temp.at(3));
  k := tests.act(c, 'card', th, jsonb_build_object('card', 'splat', 'caught', s), p, pg_temp.at(4));
  insert into card_ledger (account, card, kind, act, price, at) values (me, 'splat', 'played', k, 7, pg_temp.at(5)), (me, 'sweetie', 'played', k, 0, pg_temp.at(5));
  d := pg_temp.page('gift', null, 200);
  perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> 'caught') = 2, 'a gift card''s catch is two rows of caught: ' || (d -> 'sources' -> 'caught')::text);
  -- Each row is a line: with an older wallet row, in_most 3 meets four lines of one instant, so the page is that instant and the cursor the microsecond before it.
  insert into wallet_events (account, kind, change, balance_after, at) values (me, 'grant', 1, 1, pg_temp.at(0.5));
  d := pg_temp.page('gift', null, 3);
  perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> 'caught') = 2 and jsonb_array_length(d -> 'sources' -> 'cards') = 2 and jsonb_array_length(d -> 'sources' -> 'wallet') = 0
    and (d ->> 'before')::timestamptz = pg_temp.at(5) - interval '1 microsecond', 'four lines of one instant are one page: ' || d::text);
end $$;

-- ---- 3b. A wash of the caller's own drawing, by any mask of theirs, is no line: newest among the rest, it takes no place on a page and does not move the cursor. ----
do $$
declare
  me uuid := tests.account('lr-self'); a uuid := tests.character(me, 'Lr Self', 'alpha', '2025-01-01Z'); b uuid := tests.character(me, 'Lr Self Two', 'alpha', '2025-01-01Z');
  th uuid := tests.thread('Lr self'); p uuid; wall uuid; d jsonb;
begin
  insert into pg_temp.lr values ('self', me);
  p := tests.post(a, th, 'Mine.', pg_temp.at(0));
  wall := tests.act(a, 'card', th, '{"card": "splat"}', p, pg_temp.at(0));
  insert into wallet_events (account, kind, change, balance_after, at) select me, 'grant', 1, n, pg_temp.at(n) from generate_series(1, 5) n;
  perform set_config('session_replication_role', 'replica', true);
  insert into surface_cuts (wash, draw, took, play, post, washer, drawer, at)
    select gen_random_uuid(), gen_random_uuid(), 1, wall, p, case when n % 2 = 0 then a else b end, a, pg_temp.at(20 + n) from generate_series(1, 4) n;
  perform set_config('session_replication_role', 'origin', true);
  d := pg_temp.page('self', null, 3);
  perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> 'wallet') = 3 and jsonb_array_length(d -> 'sources' -> 'draws') = 0 and (d ->> 'before')::timestamptz = pg_temp.at(2),
    'a wash of one''s own drawing took a place on the page: before ' || coalesce(d ->> 'before', 'null') || ', sources wallet ' || (d -> 'sources' -> 'wallet')::text);
end $$;

-- ---- 4. Masks. A veiled author's thread card lands on the caller, and their wash cuts the caller's drawing: no page names them. A secret ballot is the caller's own alone. ----
do $$
declare
  me uuid := tests.account('lr-ann'); ann uuid := tests.character(me, 'Lr Ann', 'alpha', '2025-01-01Z');
  bob uuid := tests.account('lr-bob'); b uuid := tests.character(bob, 'Lr Bob', 'alpha', '2025-01-01Z');
  cat uuid := tests.account('lr-cat'); c uuid := tests.character(cat, 'Lr Cat', 'alpha', '2025-01-01Z');
  adm uuid := tests.account('lr-admin'); th uuid := tests.thread('Lr mask'); ap uuid; bp uuid; veil uuid; k uuid; poll uuid; mine uuid; theirs uuid; d jsonb; doc text;
begin
  insert into pg_temp.lr values ('ann', me), ('bob', bob), ('cat', cat), ('bob-char', b), ('cat-char', c);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('lrveil', 'Lr Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  insert into characters (name, staff, staff_kind, debuted_at, created_at) select 'Lr Anonymous', 'lr-anon', 'anonymous', '2025-01-01Z', '2025-01-01Z' where not exists (select 1 from characters where staff_kind = 'anonymous');
  insert into pg_temp.lr values ('anon', (select id from characters where staff_kind = 'anonymous'));
  ap := tests.post(ann, th, 'Ann opens.', pg_temp.at(10));
  bp := tests.post(b, th, 'Bob, veiled.', pg_temp.at(11));
  veil := tests.act(c, 'card', th, jsonb_build_object('card', 'lrveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1), bp, pg_temp.at(12));
  insert into post_veils (play, post, veil, author, ends_at) values (veil, bp, 'author', b, now() + interval '1 day');
  -- Bob plays a thread card from Bob's own veiled post: it lands on Ann, who started the thread.
  k := tests.act(b, 'card', th, jsonb_build_object('card', 'sweetie', 'reach', 'thread', 'thread', th), bp, pg_temp.at(13));
  insert into play_reach (play, reach, thread, ends_at, started_at) values (k, 'thread', th, '2099-01-01Z', pg_temp.at(13));
  -- and washes Ann's drawing on the post.
  perform set_config('session_replication_role', 'replica', true);
  insert into surface_cuts (wash, draw, took, play, post, washer, drawer, at) values (gen_random_uuid(), gen_random_uuid(), 1, veil, bp, b, ann, pg_temp.at(14));
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.expect(exists (select 1 from post_veil_cover v where v.act = k), 'the fixture''s play is not under the veil');
  d := pg_temp.page('ann', null, 200);
  doc := d::text;
  perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> 'playsOnMine') = 1 and jsonb_array_length(d -> 'sources' -> 'draws') = 1, 'the veiled play or the wash is no line: ' || doc);
  perform pg_temp.expect((select x ->> 'character' from jsonb_array_elements(d -> 'acts') x where x ->> 'id' = k::text) = pg_temp.f('anon')::text
    and d -> 'sources' -> 'draws' -> 0 ->> 'character' = pg_temp.f('anon')::text, 'the veiled play and the wash name the Anonymous character: ' || doc);
  perform pg_temp.expect(position(b::text in doc) = 0, 'the page holds the veiled author''s id: ' || doc);

  -- A secret ballot: the caller's own picks are theirs to see; another's is no line, no Act and no name.
  poll := tests.act(ann, 'poll', th, '{"question": "Q?", "options": ["a", "b"], "pick": 1, "secret": true, "closes_at": "2099-01-01T00:00:00Z"}', ap, pg_temp.at(15));
  mine := tests.act(ann, 'ballot', th, '{"picks": [0]}', poll, pg_temp.at(16));
  theirs := tests.act(c, 'ballot', th, '{"picks": [1]}', poll, pg_temp.at(17));
  d := pg_temp.page('ann', null, 200);
  perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> 'ballots') = 1 and d -> 'sources' -> 'ballots' -> 0 ->> 'act' = mine::text and (d -> 'sources' -> 'ballots' -> 0 ->> 'secret')::boolean,
    'the caller''s secret ballot alone: ' || (d -> 'sources' -> 'ballots')::text);
  perform pg_temp.expect(position(theirs::text in d::text) = 0, 'the page holds another''s secret ballot');

  -- log_keys answers for the caller alone: their own lines, as (what, ref, at), and no character.
  perform tests.become(cat);
  perform pg_temp.expect(not exists (select 1 from log_keys(null, 200) x where x.ref in (mine::text, k::text, ap::text)), 'log_keys gave Cat a line of Ann''s');
  perform pg_temp.expect(exists (select 1 from log_keys(null, 200) x where x.what = 'ballots' and x.ref = theirs::text), 'and lacks Cat''s own ballot');
  perform tests.unbecome();
  perform tests.become(me);
  perform pg_temp.expect(not exists (select 1 from log_keys(null, 200) x where x.ref in (b::text, c::text, theirs::text)), 'log_keys gave a character or another''s Act');
  -- log_reached follows pointers acts_public shows, from any ids, to ids alone: from a veiled play its post; from a secret ballot nothing.
  perform pg_temp.expect((select array_agg(x order by x) from unnest(log_reached(array[k])) x) = (select array_agg(x order by x) from unnest(array[k, bp]) x), 'log_reached from the veiled play: ' || log_reached(array[k])::text);
  perform pg_temp.expect(log_reached(array[theirs]) = array[theirs], 'log_reached followed something from a secret ballot: ' || log_reached(array[theirs])::text);
  perform tests.unbecome();
  -- With no auth.uid() (as a visitor would be) both answer nothing.
  perform set_config('request.jwt.claims', '{"role": "authenticated"}', true);
  perform set_config('role', 'authenticated', true);
  perform pg_temp.expect(not exists (select 1 from log_keys(null, 200)), 'log_keys answered with no caller');
  perform pg_temp.expect(log_reached(array[k, theirs]) = '{}', 'log_reached answered with no caller');
  perform tests.unbecome();
end $$;

-- ---- 5. `changed` on polls of thousands (#2720): the caller's own ballots are looked up, never the other voters'. ----
-- A bound on what a page of ballots reads. The old `order by … limit 1` text read the others only under some plans (it did with no statistics on a big table), so the bound is a guard on the reading, whatever the text.
create temp table voters (n integer primary key, id uuid not null);
do $$
declare
  me uuid := tests.account('lr-voter'); v uuid := tests.character(me, 'Lr Voter', 'alpha', '2025-01-01Z'); th uuid := tests.thread('Lr poll'); got bigint; d jsonb;
begin
  insert into pg_temp.lr values ('voter', me);
  insert into voters select n, tests.character(tests.account('lr-voters-' || n), 'Lr Voters ' || n, 'alpha', '2025-01-01Z') from generate_series(1, 1000) n;
  create temp table polls as select gen_random_uuid() as id, gen_random_uuid() as post, g from generate_series(1, 30) g;
  -- planted with the triggers off; 1,000 voters on each of 30 polls, then the caller, who votes twice on the first
  perform set_config('session_replication_role', 'replica', true);
  insert into acts (id, "character", kind, thread, payload, seq, created_at) select post, (select id from voters where n = 1), 'post', th, '{"body": "x"}', nextval('pg_temp.lr_seq')::integer, pg_temp.at(20) from polls;
  insert into acts (id, "character", kind, thread, payload, target_act_id, seq, created_at)
  select id, (select id from voters where n = 1), 'poll', th, '{"question": "Big?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', post, nextval('pg_temp.lr_seq')::integer, pg_temp.at(21) from polls;
  insert into acts ("character", kind, thread, payload, target_act_id, seq, created_at)
  select x.id, 'ballot', th, '{"picks": [0]}', p.id, nextval('pg_temp.lr_seq')::integer, pg_temp.at(100 + x.n) from voters x cross join polls p;
  insert into acts ("character", kind, thread, payload, target_act_id, seq, created_at) select v, 'ballot', th, '{"picks": [0]}', id, nextval('pg_temp.lr_seq')::integer, pg_temp.at(50000 + g) from polls;
  insert into acts ("character", kind, thread, payload, target_act_id, seq, created_at) select v, 'ballot', th, '{"picks": [1]}', id, nextval('pg_temp.lr_seq')::integer, pg_temp.at(60000) from polls where g = 1;
  perform set_config('session_replication_role', 'origin', true);
  analyze acts, characters, character_owners, threads;
  discard plans;
  got := pg_temp.buffers('voter', null);
  d := pg_temp.page('voter', null, 200);
  perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> 'ballots') = 31 and (d -> 'sources' -> 'ballots' -> 0 ->> 'changed')::boolean
    and (select count(*) from jsonb_array_elements(d -> 'sources' -> 'ballots') x where (x ->> 'changed')::boolean) = 1, 'the second ballot alone is `changed`: ' || (d -> 'sources' -> 'ballots')::text);
  raise notice '31 ballots on polls of 1,000 voters: % buffers', got;
  perform pg_temp.expect(got <= 3000, format('31 ballots on polls of 1,000 voters read %s buffers: `changed` reads the other voters'' ballots', got));
  analyze acts, characters;
  discard plans;
end $$;

-- ---- 6. Costs. 20,000 plays, saves and ballots of others add nothing to a newcomer's page; 20,000 lines of the caller's own leave a page, the first and a deep one, under a stated number. ----
do $$
declare
  nc uuid := tests.account('lr-new'); me uuid := tests.account('lr-heavy'); h uuid := tests.character(me, 'Lr Heavy', 'alpha', '2025-01-01Z'); before bigint; after bigint; first bigint; deep bigint; d jsonb;
begin
  insert into pg_temp.lr values ('new', nc), ('heavy', me), ('heavy-char', h);
  perform tests.character(nc, 'Lr New', 'alpha', '2025-01-01Z');
  analyze acts, characters, threads, character_owners, landed;
  before := pg_temp.buffers('new', null);
  perform set_config('session_replication_role', 'replica', true);
  -- others: 20,000 posts, a play on each, a save of every fourth and a ballot each
  create temp table lr_o as select gen_random_uuid() as post, gen_random_uuid() as play, v.id as ch, w.id as caster, g as n
    from generate_series(1, 20000) g join voters v on v.n = 1 + g % 100 join voters w on w.n = 1 + (g + 1) % 100;
  insert into acts (id, "character", kind, thread, payload, seq, created_at) select post, ch, 'post', (select id from threads limit 1), '{"body": "x"}', nextval('pg_temp.lr_seq')::integer, pg_temp.at(n) from lr_o;
  insert into acts (id, "character", kind, thread, payload, target_act_id, seq, created_at) select play, caster, 'card', (select id from threads limit 1), '{"card": "sweetie"}', post, nextval('pg_temp.lr_seq')::integer, pg_temp.at(n + 0.5) from lr_o;
  insert into effect_state (play, state, saved_by, saved_at) select play, '{}', ch, pg_temp.at(n + 0.6) from lr_o where n % 4 = 0;
  insert into acts ("character", kind, thread, payload, target_act_id, seq, created_at) select ch, 'ballot', (select id from threads limit 1), '{"picks": [0]}', (select id from polls where g = 1), nextval('pg_temp.lr_seq')::integer, pg_temp.at(n + 0.7) from lr_o;
  -- analyzed first: landed_rows keeps one generic plan, and on the statistics of the empty tables it reads them whole, once a row
  analyze acts, effect_state;
  insert into landed select w.* from lr_o o cross join lateral (values ('play'), ('save')) k(what) cross join lateral landed_rows(k.what, o.play::text) w;
  perform set_config('session_replication_role', 'origin', true);
  analyze acts, effect_state, landed;
  after := pg_temp.buffers('new', null);
  raise notice 'a newcomer''s page: % buffers, % with 20,000 plays, saves and ballots of others', before, after;
  perform pg_temp.expect(after <= before + 100, format('others'' Acts took a newcomer''s page from %s buffers to %s', before, after));

  -- the caller's own: 8,000 plays on their posts, 2,000 saves, 5,000 ballots and 5,000 wallet rows
  perform set_config('session_replication_role', 'replica', true);
  create temp table lr_h as select gen_random_uuid() as post, gen_random_uuid() as play, v.id as caster, g as n from generate_series(1, 8000) g join voters v on v.n = 1 + g % 100;
  insert into acts (id, "character", kind, thread, payload, seq, created_at) select post, h, 'post', (select id from threads limit 1), '{"body": "x"}', nextval('pg_temp.lr_seq')::integer, pg_temp.at(n * 2.5) from lr_h;
  insert into acts (id, "character", kind, thread, payload, target_act_id, seq, created_at) select play, caster, 'card', (select id from threads limit 1), '{"card": "sweetie"}', post, nextval('pg_temp.lr_seq')::integer, pg_temp.at(n * 2.5 + 0.5) from lr_h;
  insert into effect_state (play, state, saved_by, saved_at) select play, '{}', h, pg_temp.at(n * 2.5 + 1) from lr_h where n % 4 = 0;
  -- the ballots on 1,000 polls, five a poll: `changed` reads the caller's own ballots on the page's polls
  create temp table lr_p as select gen_random_uuid() as poll, o.post, o.n from lr_h o where o.n <= 1000;
  insert into acts (id, "character", kind, thread, payload, target_act_id, seq, created_at)
  select poll, h, 'poll', (select id from threads limit 1), '{"question": "Mine?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', post, nextval('pg_temp.lr_seq')::integer, pg_temp.at(0.5) from lr_p;
  insert into acts ("character", kind, thread, payload, target_act_id, seq, created_at) select h, 'ballot', (select id from threads limit 1), '{"picks": [0]}', p.poll, nextval('pg_temp.lr_seq')::integer, pg_temp.at(g * 4) from generate_series(1, 5000) g join lr_p p on p.n = 1 + g % 1000;
  insert into wallet_events (account, kind, change, balance_after, at) select me, 'grant', 1, 1, pg_temp.at(g * 4 + 2) from generate_series(1, 5000) g;
  -- analyzed first: landed_rows keeps one generic plan, and on the statistics of the empty tables it reads them whole, once a row
  analyze acts, effect_state;
  insert into landed select w.* from lr_h o cross join lateral (values ('play'), ('save')) k(what) cross join lateral landed_rows(k.what, o.play::text) w;
  perform set_config('session_replication_role', 'origin', true);
  analyze acts, effect_state, landed, wallet_events;
  first := pg_temp.buffers('heavy', null);
  deep := pg_temp.buffers('heavy', pg_temp.at(3000));
  foreach d in array array[pg_temp.page('heavy', null, 200), pg_temp.page('heavy', pg_temp.at(3000), 200)] loop
    perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> 'playsOnMine') > 30 and jsonb_array_length(d -> 'sources' -> 'ballots') > 30 and jsonb_array_length(d -> 'sources' -> 'wallet') > 30, 'a page of each kind holds its lines');
  end loop;
  raise notice 'a page of a player with 20,000 lines: % buffers first, % at a deep cursor', first, deep;
  perform pg_temp.expect(first <= 20000 and deep <= 20000, format('a page of a player with 20,000 lines read %s buffers first and %s deep, over 20,000', first, deep));
end $$;
