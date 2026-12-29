-- [holds] Acceptance tests for docs/plans/2026-12-28-first-arrival-plan.md, Task 1: what boot(), index_page() and presence_listed
-- answer is what they answered before. Written from the Spec before the code.
--
-- Not decided by the Spec, so not asserted: which of two threads with the same last_at is a board's newest (no two here share
-- one); presence_listed's place_since and online_since.

select tests.unbecome();

-- Each of a payload's boards, against thread_list's newest row for it, by last_at.
create function pg_temp.check_boards(payload jsonb, expected jsonb, what text) returns void language plpgsql as $$
declare e record; got jsonb;
begin
  for e in select * from jsonb_to_recordset(expected) as x(id uuid, slug text, last_thread uuid, last_title text, last_at timestamptz, last_character uuid) loop
    select b into got from jsonb_array_elements(payload) b where b ->> 'id' = e.id::text;
    if got is null then raise exception '%: no board %', what, e.slug; end if;
    if not got ?& array['last_thread', 'last_title', 'last_at', 'last_character'] then raise exception '%: board % lacks a last_ key: %', what, e.slug, got; end if;
    if (got ->> 'last_thread')::uuid is distinct from e.last_thread
       or got ->> 'last_title' is distinct from e.last_title
       or (got ->> 'last_at')::timestamptz is distinct from e.last_at
       or (got ->> 'last_character')::uuid is distinct from e.last_character then
      raise exception '%: board % should give %, gives %', what, e.slug, to_jsonb(e), got;
    end if;
  end loop;
end $$;

do $$
declare
  ann uuid := tests.account('fa-ann'); bob uuid := tests.account('fa-bob');
  a1 uuid; b1 uuid;
  older uuid; newer uuid; updates uuid; unlisted uuid; empty_board uuid;
  expected jsonb; booted jsonb; indexed jsonb;
begin
  a1 := tests.character(ann, 'Fa Ann', 'alpha', '2025-01-01Z');
  b1 := tests.character(bob, 'Fa Bob', 'alpha', '2025-01-01Z');
  insert into boards (slug, name, is_system) values ('fa-empty', 'Fa Empty', false) returning id into empty_board;
  older := tests.thread('Fa older'); newer := tests.thread('Fa newer'); updates := tests.thread('Fa updates'); unlisted := tests.thread('Fa unlisted');
  perform tests.post(a1, older, 'Old.', now() - interval '3 hours');
  perform tests.post(a1, newer, 'First.', now() - interval '2 hours');
  perform tests.post(b1, newer, 'Last.', now() - interval '1 hour');
  -- newer posts in threads a board's newest leaves out
  perform tests.post(a1, updates, 'News.', now() - interval '2 minutes');
  perform tests.post(a1, unlisted, 'Unlisted.', now() - interval '1 minute');
  insert into settings (key, value) values ('updatesThread', to_jsonb(updates::text)) on conflict (key) do update set value = excluded.value;
  insert into unlisted_threads (thread) values (unlisted);

  select jsonb_agg(jsonb_build_object('id', b.id, 'slug', b.slug, 'last_thread', l.id, 'last_title', l.title, 'last_at', l.last_at, 'last_character', l.last_character))
    into expected
    from boards b
    left join lateral (select t.id, t.title, t.last_at, t.last_character from thread_list t where t.board = b.id order by t.last_at desc limit 1) l on true;
  if not exists (select 1 from jsonb_array_elements(expected) x where x ->> 'last_thread' = newer::text and x ->> 'last_character' = b1::text) then
    raise exception 'the fixture: the newest listed thread of general should be the one Bob posted last in: %', expected;
  end if;
  if not exists (select 1 from jsonb_array_elements(expected) x where x ->> 'id' = empty_board::text and x ->> 'last_thread' is null) then
    raise exception 'the fixture: the empty board has no thread: %', expected;
  end if;

  perform tests.become(ann);
  booted := boot() -> 'boards';
  indexed := index_page() -> 'boards';
  perform tests.unbecome();
  perform pg_temp.check_boards(booted, expected, 'boot()');
  perform pg_temp.check_boards(indexed, expected, 'index_page()');
end $$;

-- ---- A staff persona's presence ----
do $$
declare
  inside uuid; outside uuid; one uuid; two uuid;
  newest_one timestamptz := now() - interval '1 minute';
  newest_two timestamptz := now() - interval '3 minutes';
  n bigint;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Fa Mod', 'fa-mod', 'persona', '2025-01-01Z') returning id into inside;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Fa Gone', 'fa-gone', 'persona', '2025-01-01Z') returning id into outside;
  one := tests.thread('Fa presence one'); two := tests.thread('Fa presence two');
  -- a staff character's Acts are written by the game's own moves, which say so (acts_well_formed)
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(inside, one, 'Earlier.', now() - interval '2 minutes');
  perform tests.post(inside, one, 'Newest.', newest_one);
  perform tests.post(inside, two, 'Only.', newest_two);
  -- presenceWindow is 5 minutes (fixtures.sql)
  perform tests.post(outside, one, 'Long ago.', now() - interval '10 minutes');
  perform set_config('kayfabb.staff_writer', '', true);

  select count(*) into n from presence_listed where id = inside;
  if n <> 2 then raise exception 'a staff persona who posted in two threads is listed once for each, listed % times', n; end if;
  if (select count(*) from presence_listed where id = inside and staff and place_kind = 'thread' and place = one and seen_at = newest_one) is distinct from 1 then
    raise exception 'the first thread''s row: %', (select jsonb_agg(to_jsonb(p)) from presence_listed p where p.id = inside);
  end if;
  if (select count(*) from presence_listed where id = inside and staff and place_kind = 'thread' and place = two and seen_at = newest_two) is distinct from 1 then
    raise exception 'the second thread''s row: %', (select jsonb_agg(to_jsonb(p)) from presence_listed p where p.id = inside);
  end if;
  if exists (select 1 from presence_listed where id = outside) then raise exception 'a persona whose only post is older than the window is listed'; end if;
end $$;

-- ---- A staff persona whose only post in the window has its author hidden ----
do $$
declare
  hidden uuid; player uuid; t uuid; p uuid; play uuid;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Fa Veiled', 'fa-veiled', 'persona', '2025-01-01Z') returning id into hidden;
  player := tests.character(tests.account('fa-veiler'), 'Fa Veiler', 'alpha', '2025-01-01Z');
  t := tests.thread('Fa presence veiled');
  perform set_config('kayfabb.staff_writer', 'on', true);
  p := tests.post(hidden, t, 'Who said this?', now() - interval '1 minute');
  perform set_config('kayfabb.staff_writer', '', true);
  -- listed until the veil: so it is the veil that takes the row away
  if (select count(*) from presence_listed where id = hidden) is distinct from 1 then raise exception 'the fixture: before the veil the persona is listed'; end if;

  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('faveil', 'Fa Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  play := tests.act(player, 'card', t, jsonb_build_object('card', 'faveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), p, now());
  insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', hidden, now() + interval '1 day');
  if author_veil_covers(p) is not true then raise exception 'the fixture: the veil on the post is not live'; end if;

  if exists (select 1 from presence_listed where id = hidden) then
    raise exception 'a persona whose only post has its author hidden is listed: %', (select jsonb_agg(to_jsonb(x)) from presence_listed x where x.id = hidden);
  end if;
end $$;
