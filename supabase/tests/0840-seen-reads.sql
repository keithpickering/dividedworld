-- The page and the log read `seen` (supabase/migrations/0840_seen_reads.sql; docs/plans/2026-12-29-summoned-staff-plan.md, Task 5), beside its acceptance file: a spin and a reply drawn under a post, the origin box and its
-- cast, what a veil suppresses and what it does not, the log's own line across pages and owners, the nightly check, who may call, and what both reads cost a busy instance.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create function pg_temp.persona(k text) returns uuid language sql as $$
  insert into characters (name, staff, staff_kind, debuted_at) values (initcap(replace(k, '-', ' ')), k, 'persona', now() - interval '10 days') returning id
$$;
-- A persona's `seen` on a post, as pass_summons writes one, at `ago` before now.
create function pg_temp.seen(mod uuid, post uuid, ago interval default '1 hour') returns uuid language plpgsql as $$
declare t uuid := (select thread from acts where id = post); made uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  made := tests.act(mod, 'seen', t, '{}', post, now() - ago);
  perform set_config('kayfabb.staff_writer', '', true);
  return made;
end $$;
create function pg_temp.veil(by_ uuid, post uuid, author uuid, kind text) returns uuid language plpgsql as $$
declare t uuid := (select thread from acts where id = post); play uuid;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('sv' || kind, 'Sv ' || kind, 'salty', 'rare', 'cast', '{post}', interval '3 days', kind, 1) on conflict (key) do nothing;
  play := tests.act(by_, 'card', t, jsonb_build_object('card', 'sv' || kind, 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), post);
  insert into post_veils (play, post, veil, author, ends_at) values (play, post, kind, author, now() + interval '1 day');
  return play;
end $$;
create function pg_temp.page(viewer uuid, t uuid, n integer default 1) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(viewer);
  got := thread_page(t, n, null, 2, null);
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.log(viewer uuid, before timestamptz default null, most integer default 200) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(viewer);
  got := log_page(before, most);
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.acts_of(rows_ jsonb) returns text language sql as $$
  select coalesce(string_agg(e ->> 'act', ',' order by n), '') from jsonb_array_elements(rows_) with ordinality x(e, n)
$$;
create function pg_temp.spun(who uuid, through uuid, origin uuid, title text) returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform tests.become(who);
  r := spin(origin => origin, through => through, title => title, body => 'Discuss.', at_post => null);
  perform tests.unbecome();
  return (r -> 'act' ->> 'id')::uuid;
end $$;
create function pg_temp.named(doc jsonb) returns text language sql as $$
  select coalesce(string_agg(p -> 'character' ->> 'name', ',' order by p -> 'character' ->> 'name'), '') from jsonb_array_elements(doc) p where p -> 'character' ->> 'name' like 'Sv %'
$$;
create function pg_temp.cast_names(doc jsonb) returns text language sql as $$
  select coalesce(string_agg(p -> 'character' ->> 'name', ',' order by p -> 'character' ->> 'name'), '') from jsonb_array_elements(doc) p where p -> 'character' ->> 'name' like 'Sv %'
$$;

-- ---- 1. spins, the origin box, a reply under a post, veils ----
do $$
declare
  ann uuid := tests.account('sv-ann'); bob uuid := tests.account('sv-bob'); cat uuid := tests.account('sv-cat');
  a uuid := tests.character(ann, 'Sv Annie'); b uuid := tests.character(bob, 'Sv Bo'); c uuid := tests.character(cat, 'Sv Cy');
  t uuid := tests.thread('Sv'); t_veil uuid := tests.thread('Sv veiled'); t_totals uuid := tests.thread('Sv totals');
  one uuid; two_ uuid; origin uuid; spin_ uuid; spun_t uuid; o_seen uuid; s_seen uuid; p uuid; reply uuid; play uuid; u_seen uuid; v uuid; v_seen uuid; tv uuid; tv_seen uuid; page jsonb; log_ jsonb; e jsonb; vplay uuid;
  s2 uuid; spun2 uuid;
begin
  one := pg_temp.persona('sv-one'); two_ := pg_temp.persona('sv-two');

  -- The origin box's post and the spin's opening post, each read.
  origin := tests.post(a, t, 'Origin words.', now() - interval '3 hours');
  spin_ := pg_temp.spun(bob, b, origin, 'Sv spun');
  spun_t := (select thread from acts where id = spin_);
  page := pg_temp.page(cat, spun_t);
  perform pg_temp.expect(page -> 'origin' ? 'seen' and page -> 'origin' -> 'seen' = '[]'::jsonb, 'origin.seen is not [] where none: ' || coalesce((page -> 'origin')::text, 'null'));
  perform pg_temp.expect(page -> 'seen' = '[]'::jsonb, 'seen is not [] where none');
  o_seen := pg_temp.seen(one, origin, '2 hours');
  s_seen := pg_temp.seen(two_, spin_, '1 hour');
  page := pg_temp.page(cat, spun_t);
  perform pg_temp.expect(pg_temp.acts_of(page -> 'seen') = s_seen::text and page -> 'seen' -> 0 ->> 'post' = spin_::text and page -> 'seen' -> 0 ->> 'by' = two_::text, 'the spin''s opening post: ' || (page ->> 'seen'));
  perform pg_temp.expect(pg_temp.acts_of(page -> 'origin' -> 'seen') = o_seen::text and page -> 'origin' -> 'seen' -> 0 ->> 'post' = origin::text and page -> 'origin' -> 'seen' -> 0 ->> 'by' = one::text,
    'origin.seen: ' || coalesce(page -> 'origin' ->> 'seen', 'null'));
  perform pg_temp.expect(pg_temp.cast_names(page -> 'origin' -> 'cast') = 'Sv Annie,Sv One', 'origin.cast does not hold the reader: ' || pg_temp.cast_names(page -> 'origin' -> 'cast'));
  perform pg_temp.expect(pg_temp.named(page -> 'people') = 'Sv Bo,Sv Two', 'people holds the page''s readers and not the origin''s: ' || pg_temp.named(page -> 'people'));
  perform pg_temp.expect((page -> 'origin' -> 'seen' -> 0 ->> 'at')::timestamptz = (select created_at from acts where id = o_seen), 'origin.seen''s time');
  log_ := pg_temp.log(bob) -> 'seen';
  perform pg_temp.expect(pg_temp.acts_of(log_) = s_seen::text and log_ -> 0 -> 'place' ->> 'thread' = spun_t::text and (log_ -> 0 -> 'place' ->> 'seq')::integer = 1 and log_ -> 0 -> 'place' ->> 'title' = 'Sv spun', 'the spin in the log: ' || log_::text);

  -- A reply drawn under a post by a card (post_under), which the page does not list on its own.
  p := tests.post(a, t, 'Parent.', now() - interval '2 hours');
  reply := tests.post(b, t, 'Under.', now() - interval '2 hours' + interval '1 minute');
  play := tests.act(c, 'card', t, '{"card": "x", "message": "", "config": {}, "layer": 1}', p);
  insert into post_under (play, parent, reply, thread) values (play, p, reply, t);
  u_seen := pg_temp.seen(one, reply);
  page := pg_temp.page(ann, t, 1);
  perform pg_temp.expect(page -> 'under' @> jsonb_build_array(jsonb_build_object('parent', p)), 'the reply is not nested: ' || (page ->> 'under'));
  perform pg_temp.expect(pg_temp.acts_of(page -> 'seen') like '%' || u_seen::text || '%', 'a nested reply''s reader is missing: ' || (page ->> 'seen'));
  perform pg_temp.expect(pg_temp.named(page -> 'people') like '%Sv One%', 'people lacks the nested reply''s reader');
  log_ := pg_temp.log(bob) -> 'seen';
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(log_) x where x ->> 'act' = u_seen::text and (x -> 'place' ->> 'seq')::integer = (select seq from acts where id = reply)), 'a nested reply in the log: ' || log_::text);

  -- A live author veil: none on the page, for anyone, its author included, and no head for a reader of it alone.
  v := tests.post(c, t_veil, 'Veiled words.');
  v_seen := pg_temp.seen(two_, v);
  page := pg_temp.page(bob, t_veil);
  perform pg_temp.expect(pg_temp.acts_of(page -> 'seen') = v_seen::text and pg_temp.named(page -> 'people') like '%Sv Two%', 'before the veil');
  vplay := pg_temp.veil(b, v, c, 'author');
  foreach e in array array[pg_temp.page(bob, t_veil), pg_temp.page(cat, t_veil), pg_temp.page(ann, t_veil)] loop
    perform pg_temp.expect(e -> 'seen' = '[]'::jsonb, 'a veiled post lists its readers: ' || (e ->> 'seen'));
    perform pg_temp.expect(pg_temp.named(e -> 'people') not like '%Sv Two%', 'people names a reader of a veiled post alone: ' || pg_temp.named(e -> 'people'));
  end loop;
  -- The veiled author's log still lists it, with their own character; nobody else's does.
  log_ := pg_temp.log(cat) -> 'seen';
  perform pg_temp.expect(pg_temp.acts_of(log_) = v_seen::text and log_ -> 0 ->> 'character' = c::text and log_ -> 0 ->> 'byName' = 'Sv Two', 'the veiled author''s log: ' || coalesce(log_::text, 'null'));
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(pg_temp.log(bob) -> 'seen' || (pg_temp.log(ann) -> 'seen')) x where x ->> 'act' = v_seen::text), 'another player''s log names a veiled author''s line');

  -- The origin of a spun thread under a veil: no readers and no head for them.
  s2 := tests.post(a, t, 'Second origin.', now() - interval '5 hours');
  spin_ := pg_temp.spun(bob, b, s2, 'Sv spun two');
  spun2 := (select thread from acts where id = spin_);
  perform pg_temp.seen(two_, s2);
  page := pg_temp.page(cat, spun2);
  perform pg_temp.expect(jsonb_array_length(page -> 'origin' -> 'seen') = 1 and pg_temp.cast_names(page -> 'origin' -> 'cast') like '%Sv Two%', 'before the origin''s veil: ' || coalesce((page -> 'origin')::text, 'null'));
  perform pg_temp.veil(b, s2, a, 'author');
  page := pg_temp.page(cat, spun2);
  perform pg_temp.expect(page -> 'origin' -> 'seen' = '[]'::jsonb, 'a veiled origin lists its readers: ' || (page -> 'origin' ->> 'seen'));
  perform pg_temp.expect(pg_temp.cast_names(page -> 'origin' -> 'cast') not like '%Sv Two%', 'the cast names a veiled origin''s reader: ' || pg_temp.cast_names(page -> 'origin' -> 'cast'));

  -- A totals veil hides no author, so it changes nothing.
  tv := tests.post(c, t_totals, 'Totals.');
  tv_seen := pg_temp.seen(one, tv);
  perform pg_temp.veil(b, tv, c, 'totals');
  page := pg_temp.page(bob, t_totals);
  perform pg_temp.expect(pg_temp.acts_of(page -> 'seen') = tv_seen::text and pg_temp.named(page -> 'people') like '%Sv One%', 'a totals veil hid a reader: ' || (page ->> 'seen'));

  -- A page without the post lists none of its readers.
  perform pg_temp.expect(pg_temp.page(ann, t, 2) -> 'seen' = '[]'::jsonb, 'a later page lists a reader: ' || (pg_temp.page(ann, t, 2) ->> 'seen'));
end $$;

-- ---- 2. the log: newest first across pages, equal times, a change of hands, and the nightly check ----
do $$
declare
  ann uuid := tests.account('sp-ann'); bob uuid := tests.account('sp-bob');
  a uuid := tests.character(ann, 'Sp Annie'); t uuid := tests.thread('Sp');
  one uuid; two_ uuid; three uuid; posts uuid[] := '{}'; want text; got text := ''; doc jsonb; before timestamptz; i integer; s uuid; old uuid; late uuid; at_ timestamptz := now() - interval '2 hours';
  n integer := 0;
begin
  one := pg_temp.persona('sp-one'); two_ := pg_temp.persona('sp-two'); three := pg_temp.persona('sp-three');
  for i in 1..5 loop posts := posts || tests.post(a, t, 'Post ' || i, now() - interval '1 day' + i * interval '1 second'); end loop;
  -- Seven lines: two at one instant in the middle, three at one instant at the end.
  perform pg_temp.seen(one, posts[1], '1 hour');
  perform pg_temp.seen(one, posts[2], '90 minutes');
  s := pg_temp.seen(one, posts[3], '2 hours'); s := pg_temp.seen(two_, posts[3], '2 hours');
  perform pg_temp.seen(one, posts[4], '3 hours'); perform pg_temp.seen(two_, posts[4], '3 hours'); perform pg_temp.seen(three, posts[4], '3 hours');
  select string_agg(x.id::text, ',' order by x.created_at desc, x.id) into want from acts x where x.kind = 'seen' and x.thread = t;
  perform pg_temp.expect(pg_temp.acts_of(pg_temp.log(ann) -> 'seen') = want, 'not newest first, ties by act: ' || pg_temp.acts_of(pg_temp.log(ann) -> 'seen') || ' want ' || want);
  -- Pages of two: every line once, in the same order.
  loop
    doc := pg_temp.log(ann, before, 2);
    if doc -> 'seen' <> '[]'::jsonb then got := got || case when got = '' then '' else ',' end || pg_temp.acts_of(doc -> 'seen'); end if;
    n := n + 1;
    exit when doc ->> 'before' is null or n > 20;
    before := (doc ->> 'before')::timestamptz;
  end loop;
  perform pg_temp.expect(got = want, 'paged: ' || got || ' want ' || want);

  -- The character changes hands: the lines before stay the old holder's, the ones after are the new one's.
  insert into character_owners ("character", owner, from_at) values (a, bob, now() - interval '30 minutes');
  late := pg_temp.seen(two_, posts[5], '10 minutes');
  perform pg_temp.expect(pg_temp.acts_of(pg_temp.log(ann) -> 'seen') = want, 'the old holder''s lines: ' || pg_temp.acts_of(pg_temp.log(ann) -> 'seen'));
  perform pg_temp.expect(pg_temp.acts_of(pg_temp.log(bob) -> 'seen') = late::text, 'the new holder''s lines: ' || pg_temp.acts_of(pg_temp.log(bob) -> 'seen'));

  -- The view itself holds each to their own time with the character, whatever the log's keys ask of it.
  perform tests.become(bob);
  select string_agg(m.act::text, ',') into got from my_seen m;
  perform tests.unbecome();
  perform pg_temp.expect(got = late::text, 'my_seen gives the new holder: ' || coalesce(got, 'nothing'));

  -- The kept list holds them, and the nightly check mends one taken away.
  perform pg_temp.expect(not exists (select 1 from landed_drift()), 'drift after passes: ' || (select string_agg(what || ' ' || ref || ' ' || why, '; ') from landed_drift()));
  delete from landed where what = 'seen' and ref = late::text;
  perform pg_temp.expect(exists (select 1 from landed_drift() where what = 'seen' and ref = late::text), 'a missing row is not named');
  perform pg_temp.expect(exists (select 1 from landed_refs_between(now() - interval '1 day', now()) where what = 'seen' and ref = late::text), 'the new part does not look at a seen');
  perform start_landed_check();
  while check_landed_part() loop null; end loop;
  perform pg_temp.expect(exists (select 1 from landed where what = 'seen' and ref = late::text) and not exists (select 1 from landed_drift()), 'the nightly check did not mend it');

  -- Who may read it.
  perform tests.become_anon();
  perform pg_temp.expect(pg_temp.refused(format('select thread_page(%L, 1, null, 2, null)', t)) and pg_temp.refused('select log_page(null, 10)') and pg_temp.refused('select * from my_seen'), 'anon reads');
  perform tests.unbecome();
  perform pg_temp.expect(not has_table_privilege('anon', 'my_seen', 'select') and has_table_privilege('authenticated', 'my_seen', 'select'), 'my_seen''s grants');
  -- A player sees their own lines in the view and no one else's.
  perform tests.become(tests.account('sp-nobody'));
  perform pg_temp.expect((select count(*) from my_seen) = 0 and (log_page(null, 200) -> 'seen') = '[]'::jsonb, 'a stranger reads lines');
  perform tests.unbecome();
end $$;

-- ---- 3. a busy instance ----
create function pg_temp.cost(stmt text) returns bigint language plpgsql as $$
declare plan json;
begin
  execute 'explain (analyze, buffers, format json) ' || stmt into plan;
  return (plan -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (plan -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
end $$;
create function pg_temp.rows_read(stmt text) returns bigint language plpgsql as $$
declare had bigint := (select seq_tup_read + idx_tup_fetch from pg_stat_xact_user_tables where relid = 'acts'::regclass);
begin
  execute stmt;
  return (select seq_tup_read + idx_tup_fetch from pg_stat_xact_user_tables where relid = 'acts'::regclass) - had;
end $$;
-- Read twice: a connection's first call reads the catalog to plan.
create function pg_temp.page_cost(who uuid, t uuid) returns bigint[] language plpgsql as $$
declare got bigint[]; stmt text := format('select thread_page(%L, 1, null, 20, null)', t);
begin
  perform tests.become(who);
  discard plans;
  perform pg_temp.cost(stmt);
  got := array[pg_temp.cost(stmt), pg_temp.rows_read(stmt)];
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.log_cost(who uuid) returns bigint[] language plpgsql as $$
declare got bigint[]; stmt text := 'select log_page(null, 200)';
begin
  perform tests.become(who);
  discard plans;
  perform pg_temp.cost(stmt);
  got := array[pg_temp.cost(stmt), pg_temp.rows_read(stmt)];
  perform tests.unbecome();
  return got;
end $$;

do $$
declare
  me uuid := tests.account('sb-me'); other uuid := tests.account('sb-other');
  a uuid := tests.character(me, 'Sb Me'); o uuid := tests.character(other, 'Sb Other');
  t uuid := tests.thread('Sb page'); elsewhere uuid := tests.thread('Sb elsewhere');
  one uuid; mine uuid[] := '{}'; none bigint[]; had bigint[]; had_log bigint[]; stale bigint[]; fresh bigint[]; log_now bigint[]; i integer;
begin
  one := pg_temp.persona('sb-one');
  for i in 1..20 loop mine := mine || tests.post(a, t, 'Mine ' || i, now() - interval '2 days' + i * interval '1 second'); end loop;
  -- The same thread's later pages, and a thread elsewhere: the posts that will be read.
  alter table acts disable trigger user;
  insert into acts (character, kind, thread, payload, seq, created_at) select o, 'post', t, '{"body": "Later."}', 20 + g, now() - interval '1 day' + g * interval '1 second' from generate_series(1, 2000) g;
  insert into acts (character, kind, thread, payload, seq, created_at) select o, 'post', elsewhere, '{"body": "Away."}', g, now() - interval '1 day' + g * interval '1 second' from generate_series(1, 2000) g;
  alter table acts enable trigger user;
  update threads set next_seq = 2021 where id = t;

  -- Thousands of visits and then of `seen` Acts, on the other player's posts alone, in the page's thread past the page and in another. (The visits come first: with any on the instance the page asks its visit
  -- questions, which are not this file's.) The triggers are off for the bulk inserts, and the kept list is filled from its definition, as its triggers would have.
  alter table acts disable trigger user;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select one, 'visit', x.thread, x.id, '{"ends_at": "2030-01-01T00:00:00Z", "charges": [{}], "line": "", "challenge": {"kind": "quiz", "price": 1}}', x.created_at + interval '1 minute'
  from acts x where x.kind = 'post' and x.character = o and x.thread in (t, elsewhere) and x.seq > 20;
  alter table acts enable trigger user;
  analyze acts;
  none := pg_temp.page_cost(other, t);
  -- Twenty of the page's posts are read, so both reads have their `seen` to fetch.
  for i in 1..20 loop perform pg_temp.seen(one, mine[i], '30 minutes'); end loop;
  had := pg_temp.page_cost(other, t);
  had_log := pg_temp.log_cost(me);
  perform pg_temp.expect(had[1] < none[1] + 500 and had[2] < none[2] + 200, format('twenty read posts cost %s, from %s', had, none));

  -- Then thousands of `seen` Acts elsewhere, with statistics that say there are hardly any: what a planner has until the table is next analyzed.
  alter table acts disable trigger user;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select one, 'seen', x.thread, x.id, '{}', x.created_at + interval '2 minutes' from acts x where x.kind = 'post' and x.character = o and x.thread in (t, elsewhere) and x.seq > 20;
  alter table acts enable trigger user;
  insert into landed select w.* from acts x cross join lateral landed_rows('seen', x.id::text) w where x.kind = 'seen' on conflict do nothing;
  stale := pg_temp.page_cost(other, t);
  log_now := pg_temp.log_cost(me);
  perform pg_temp.expect(stale[1] < had[1] + 100 and stale[2] < had[2] + 100, format('the page reads seen elsewhere (no analyze): %s blocks and rows, from %s', stale, had));
  perform pg_temp.expect(log_now[1] < had_log[1] + 400 and log_now[2] < had_log[2] + 100, format('the log reads others'' seen (no analyze): %s, from %s', log_now, had_log));
  analyze;
  fresh := pg_temp.page_cost(other, t);
  perform pg_temp.expect(fresh[1] < had[1] + 100 and fresh[2] < had[2] + 100, format('the page reads seen elsewhere: %s, from %s', fresh, had));
  log_now := pg_temp.log_cost(me);
  perform pg_temp.expect(log_now[1] < had_log[1] + 400 and log_now[2] < had_log[2] + 100, format('the log reads others'' seen: %s, from %s', log_now, had_log));
  raise notice 'page [blocks, rows]: none read %, twenty read %, more elsewhere unanalyzed %, analyzed %; log: %, then %', none, had, stale, fresh, had_log, log_now;
end $$;
