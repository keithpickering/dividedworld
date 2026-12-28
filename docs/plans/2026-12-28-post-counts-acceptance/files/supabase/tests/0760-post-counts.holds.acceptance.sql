-- [holds] Acceptance: what site_activity, digest_boards and handoff_facts count, what they refuse, and who may call them (docs/plans/2026-12-28-post-counts-plan.md, Task 1).
--
-- Four stretches of time, 100 days apart, each with its own posts: M (hidden, veiled and moved posts, read by all three), S (a season's edges), D (the digest's edges)
-- and A (the site's days). The open season begins after all four.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate;
end $$;

do $$
declare
  seed jsonb;
begin
  seed := jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24,
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.'), 'moveSuperseded', jsonb_build_array('Superseded: {move}.'), 'moveReversed', jsonb_build_array('Reversed: {move}.')),
      'systemMoveWords', jsonb_build_object('mergeBoard', 'the merging of a board into another')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'pc-boss',
      'staff', jsonb_build_array(jsonb_build_object('key', 'pc-boss', 'name', 'Pc Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', '[]'::jsonb,
      'moves', jsonb_build_array(jsonb_build_object('key', 'mergeBoard', 'structural', true, 'shapesBoard', true, 'lasting', true, 'offices', jsonb_build_array('boss'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard'))));
  perform seed_instance(seed);
end $$;

create function pg_temp.board(of_slug text) returns uuid language sql as $$ select id from boards where slug = of_slug $$;
create function pg_temp.thread(on_slug text) returns uuid language sql as $$
  insert into threads (board, title) values (pg_temp.board(on_slug), 'Thread on ' || on_slug || ' ' || gen_random_uuid()) returning id
$$;
create function pg_temp.posts(by_c uuid, in_thread uuid, n integer, at timestamptz) returns void language plpgsql as $$
begin
  for i in 1..n loop perform tests.post(by_c, in_thread, 'Post ' || i, at); end loop;
end $$;
create function pg_temp.decide(version uuid, outcome text, at timestamptz) returns void language sql as $$
  insert into conduct_decisions (version_act, admin, outcome, note, at)
  values (version, (select id from auth.users where email = 'pc-admin@test.invalid'), outcome, 'test', at)
$$;
create function pg_temp.edit(by_c uuid, in_thread uuid, post uuid, at timestamptz) returns uuid language sql as $$
  select tests.act(by_c, 'edit', in_thread, jsonb_build_object('body', 'Edited.'), post, at)
$$;
-- The count a board has in one of the lists of an answer, or null where it is not listed.
create function pg_temp.counted(answer jsonb, list text, of_slug text) returns integer language sql as $$
  select (e ->> 'posts')::integer from jsonb_array_elements(answer -> list) e where (e ->> 'board')::uuid = pg_temp.board(of_slug) or (e ->> 'id')::uuid = pg_temp.board(of_slug)
$$;
create function pg_temp.site(since timestamptz, until timestamptz, season_start timestamptz, posts integer, median numeric, what text) returns void language plpgsql as $$
declare r jsonb := site_activity(since, until, season_start);
begin
  if (r ->> 'posts')::integer is distinct from posts or (r ->> 'medianDay')::numeric is distinct from median
     or (select array_agg(k order by k) from jsonb_object_keys(r) k) is distinct from array['medianDay', 'posts'] then
    raise exception '%: expected posts % and medianDay %, got %', what, posts, median, r;
  end if;
end $$;

do $$
declare
  today timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  m timestamptz;
  s timestamptz;
  d timestamptz;
  a timestamptz;
  u timestamptz;
  us constant interval := interval '1 microsecond';
  day constant interval := interval '24 hours';
  season_m bigint;
  season_s bigint;
  season_open bigint;
  acct uuid;
  author uuid;
  other uuid;
  t uuid;
  third_t uuid;
  p uuid;
  e uuid;
  play uuid;
  at_post timestamptz;
  meeting bigint;
  move bigint;
  landed uuid;
  r jsonb;
begin
  m := today - interval '400 days';
  s := today - interval '300 days';
  d := today - interval '200 days';
  a := today - interval '100 days';
  insert into admins (account) values (tests.account('pc-admin'));
  acct := tests.account('pc-author');
  author := tests.character(acct, 'Pc Author');
  other := tests.character(tests.account('pc-other'), 'Pc Other');
  update seasons set starts_at = m, ends_at = m + 10 * day where ends_at is null returning id into season_m;
  insert into seasons (number, starts_at, ends_at) values (2, s, s + 10 * day) returning id into season_s;
  insert into seasons (number, starts_at, boss) values (3, today - interval '30 days', 'pc-boss') returning id into season_open;
  insert into boards (slug, name, description) values
    ('pc-hid', 'Pc Hidden', 'h'), ('pc-third', 'Pc Third', 't'), ('pc-fourth', 'Pc Fourth', 'f'), ('pc-sedge', 'Pc Season Edge', 's'),
    ('pc-dedge', 'Pc Digest Edge', 'd'), ('pc-open', 'Pc Open', 'o');

  -- ---- Stretch M: hidden, veiled and moved posts. ----
  at_post := m + 2 * day;
  t := pg_temp.thread('pc-hid');
  -- 1: plain.
  perform tests.post(author, t, 'Plain.', at_post);
  -- 2: hidden, days later.
  p := tests.post(author, t, 'Hidden.', at_post);
  perform pg_temp.decide(p, 'hide', at_post + 3 * day);
  -- 3: hidden and shown again.
  p := tests.post(author, t, 'Shown again.', at_post);
  perform pg_temp.decide(p, 'hide', at_post + interval '1 hour');
  perform pg_temp.decide(p, 'unhide', at_post + interval '2 hours');
  -- 4: hidden until edited, never edited.
  p := tests.post(author, t, 'Waiting for an edit.', at_post);
  perform pg_temp.decide(p, 'hideUntilEdited', at_post + interval '1 hour');
  -- 5: hidden until edited, then edited.
  p := tests.post(author, t, 'Edited after.', at_post);
  perform pg_temp.decide(p, 'hideUntilEdited', at_post + interval '1 hour');
  perform pg_temp.edit(author, t, p, at_post + interval '2 hours');
  -- 6: edited, then the edit hidden until edited.
  p := tests.post(author, t, 'Edited before.', at_post);
  e := pg_temp.edit(author, t, p, at_post + interval '1 hour');
  perform pg_temp.decide(e, 'hideUntilEdited', at_post + interval '2 hours');
  -- 7: hidden outright, which an edit does not lift.
  p := tests.post(author, t, 'Hidden then edited.', at_post);
  perform pg_temp.decide(p, 'hide', at_post + interval '1 hour');
  perform pg_temp.edit(author, t, p, at_post + interval '2 hours');
  -- 8: under a live author veil, which an instance shows under its anonymous persona.
  insert into characters (name, staff, staff_kind, debuted_at) values ('Pc Nobody', 'pc-nobody', 'anonymous', now());
  p := tests.post(author, t, 'Veiled.', at_post);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('pc-veil', 'Pc Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  play := tests.act(other, 'card', t, jsonb_build_object('card', 'pc-veil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), p, at_post + interval '1 hour');
  insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', author, now() + interval '1 day');
  -- A post on The System's board is a post of the site.
  insert into threads (board, title) values ((select id from boards where is_system), 'Pc system thread') returning id into t;
  perform tests.post(author, t, 'On the system board.', at_post);
  -- Two posts on Third and two on Fourth, then Third is merged into Fourth.
  third_t := pg_temp.thread('pc-third');
  perform pg_temp.posts(author, third_t, 2, at_post);
  perform pg_temp.posts(author, pg_temp.thread('pc-fourth'), 2, at_post);
  insert into meetings (started_at, slot, finished_at, outcome) values (now(), clock_timestamp(), now(), 'ok') returning id into meeting;
  insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural)
  values (meeting, 'pc-boss', 'mergeBoard', jsonb_build_object('board', pg_temp.board('pc-third'), 'into', pg_temp.board('pc-fourth')), null, 'because',
    now() - interval '1 minute', now() - interval '1 minute', true) returning id into move;
  perform system_tick();
  select q.landed_act into landed from queued_moves q where q.id = move;
  perform pg_temp.expect(landed is not null and (select board from threads where id = third_t) = pg_temp.board('pc-fourth'), 'setup: Third was not merged into Fourth');

  -- ---- Stretch S: a season's start and end are both included. ----
  t := pg_temp.thread('pc-sedge');
  perform pg_temp.posts(author, t, 1, s - us);
  perform pg_temp.posts(author, t, 1, s);
  perform pg_temp.posts(author, t, 1, s + 5 * day);
  perform pg_temp.posts(author, t, 1, s + 10 * day);
  perform pg_temp.posts(author, t, 1, s + 10 * day + us);
  -- The open season has no end, and begins where it begins.
  t := pg_temp.thread('pc-open');
  perform pg_temp.posts(author, t, 3, today - interval '30 days' - us);
  perform pg_temp.posts(author, t, 1, today - interval '30 days');
  perform pg_temp.posts(author, t, 1, now() + 2 * day);

  -- ---- Stretch D: the digest's window is [until - 21 days, until). ----
  u := d + 30 * day + interval '12 hours';
  t := pg_temp.thread('pc-dedge');
  perform pg_temp.posts(author, t, 1, u - 21 * day - us);
  perform pg_temp.posts(author, t, 1, u - 21 * day);
  perform pg_temp.posts(author, t, 1, u - 3 * day - us);
  perform pg_temp.posts(author, t, 1, u - 3 * day);
  perform pg_temp.posts(author, t, 1, u - us);
  perform pg_temp.posts(author, t, 1, u);

  -- ---- Stretch A: the site's window and its whole UTC days. ----
  t := pg_temp.thread('general');
  perform pg_temp.posts(author, t, 9, a + interval '2 hours');          -- before the first whole day
  perform pg_temp.posts(author, t, 1, a + 1 * day);                      -- day 1: 2, one at its midnight
  perform pg_temp.posts(author, t, 1, a + 1 * day + interval '5 hours');
  perform pg_temp.posts(author, t, 1, a + 3 * day - us);                 -- day 2: 1, in its last instant
  perform pg_temp.posts(author, t, 1, a + 3 * day);                      -- day 3: 5
  perform pg_temp.posts(author, t, 4, a + 3 * day + interval '12 hours');
  perform pg_temp.posts(author, t, 3, a + 4 * day + interval '12 hours'); -- day 4: 3
  perform pg_temp.posts(author, t, 4, a + 6 * day - us);                  -- day 5: 4
  perform pg_temp.posts(author, t, 2, a + 7 * day + interval '1 hour');   -- day 6 is empty; day 7: 2, and 5 hidden
  for i in 1..5 loop
    p := tests.post(author, t, 'Hidden ' || i, a + 7 * day + interval '2 hours');
    perform pg_temp.decide(p, 'hide', a + 7 * day + interval '3 hours');
  end loop;
  perform pg_temp.posts(author, t, 4, a + 8 * day + interval '1 hour');   -- the day of `until`
  perform pg_temp.posts(author, t, 1, a + 8 * day + interval '12 hours'); -- at `until`: not counted

  perform tests.become_service();

  -- ---- The site. ----
  perform pg_temp.site(m, m + 10 * day, m, 9, 0, 'hidden posts are left out, a veiled one and one on the system board are counted');
  perform pg_temp.site(a + 3 * day, a + 8 * day + interval '12 hours', a + interval '1 hour', 18, 2, 'the window starts at `since` and the days at the first midnight at or after the season''s start');
  perform pg_temp.site(a, a + 8 * day + interval '12 hours', a + interval '1 hour', 30, 2, 'a window that begins before the first whole day');
  perform pg_temp.site(a + 3 * day, a + 7 * day + interval '12 hours', a + 3 * day, 14, 3.5, 'a season that starts at a midnight counts that day, and four days have a middle of two');
  perform pg_temp.site(a + 3 * day, a + 4 * day + interval '13 hours', a + 3 * day + interval '1 hour', 8, 0, 'no whole day');
  perform pg_temp.expect(pg_temp.refusal(format('select site_activity(%L, %L, %L)', a, a, a)) = '22023', 'site_activity takes a window that ends where it starts');
  perform pg_temp.expect(pg_temp.refusal(format('select site_activity(null, %L, %L)', a, a)) = '22023', 'site_activity takes no start');
  perform pg_temp.expect(pg_temp.refusal(format('select site_activity(%L, null, %L)', a, a)) = '22023', 'site_activity takes no end');
  perform pg_temp.expect(pg_temp.refusal(format('select site_activity(%L, %L, null)', a, a + day)) = '22023', 'site_activity takes no season start');

  -- ---- The digest: hidden or not, on the board each thread is on now. ----
  r := digest_boards(m, m + 10 * day);
  perform pg_temp.expect(pg_temp.counted(r, 'list', 'pc-hid') = 8, 'the digest does not count all 8 posts, hidden or not: ' || r::text);
  perform pg_temp.expect(pg_temp.counted(r, 'list', 'pc-fourth') = 4, 'the digest does not count a moved thread on its board now: ' || r::text);
  perform pg_temp.expect(pg_temp.counted(r, 'list', 'pc-third') is null and not exists (select 1 from jsonb_array_elements(r -> 'list') x where (x ->> 'id')::uuid = (select id from boards where is_system)),
    'the digest lists a closed or system board: ' || r::text);
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(r) k) = array['boardDays', 'list', 'named'] and r ->> 'boardDays' = '21', 'the digest''s answer changed its shape: ' || r::text);
  perform pg_temp.expect((select bool_and((select array_agg(k order by k) from jsonb_object_keys(x) k) = array['id', 'name', 'posts', 'premise']) from jsonb_array_elements(r -> 'list') x), 'a board line changed its shape: ' || r::text);
  r := digest_boards(u - day, u);
  perform pg_temp.expect(pg_temp.counted(r, 'list', 'pc-dedge') = 4, 'the digest''s 21 days are not [until - 21 days, until): ' || r::text);
  perform tests.unbecome();
  insert into settings (key, value) values ('digestBoardDays', '3') on conflict (key) do update set value = excluded.value;
  perform tests.become_service();
  r := digest_boards(u - day, u);
  perform pg_temp.expect(pg_temp.counted(r, 'list', 'pc-dedge') = 2, 'the digest does not count over digestBoardDays: ' || r::text);
  perform pg_temp.expect(pg_temp.refusal(format('select digest_boards(%L, %L)', u, u)) = '22023', 'digest_boards takes a window that ends where it starts');
  perform pg_temp.expect(pg_temp.refusal(format('select digest_boards(null, %L)', u)) = '22023', 'digest_boards takes no start');
  perform pg_temp.expect(pg_temp.refusal(format('select digest_boards(%L, null)', u)) = '22023', 'digest_boards takes no end');

  -- ---- The handover's facts: hidden or not, from the season's start to its end, both included. ----
  r := handoff_facts(season_m);
  perform pg_temp.expect(pg_temp.counted(r, 'busiest', 'pc-hid') = 8, 'handoff_facts does not count all 8 posts, hidden or not: ' || (r -> 'busiest')::text);
  perform pg_temp.expect(pg_temp.counted(r, 'busiest', 'pc-fourth') = 4, 'handoff_facts does not count a moved thread on its board now: ' || (r -> 'busiest')::text);
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(r) k) = array['beats', 'busiest', 'closed', 'created', 'merged', 'moves', 'quietest'], 'the facts changed their shape: ' || r::text);
  r := handoff_facts(season_s);
  perform pg_temp.expect(pg_temp.counted(r, 'busiest', 'pc-sedge') = 3, 'a season''s start and end are not both included: ' || r::text);
  r := handoff_facts(season_open);
  perform pg_temp.expect(pg_temp.counted(r, 'busiest', 'pc-open') = 2, 'an open season does not count from its start with no end: ' || r::text);

  -- ---- Who may call them. ----
  perform tests.unbecome();
  perform tests.become_anon();
  perform pg_temp.expect(pg_temp.refusal(format('select site_activity(%L, %L, %L)', a, a + day, a)) = '42501', 'a visitor may call site_activity');
  perform pg_temp.expect(pg_temp.refusal(format('select digest_boards(%L, %L)', u - day, u)) = '42501', 'a visitor may call digest_boards');
  perform pg_temp.expect(pg_temp.refusal(format('select handoff_facts(%s)', season_s)) = '42501', 'a visitor may call handoff_facts');
  perform tests.unbecome();
  perform tests.become(acct);
  perform pg_temp.expect(pg_temp.refusal(format('select site_activity(%L, %L, %L)', a, a + day, a)) = '42501', 'a player may call site_activity');
  perform pg_temp.expect(pg_temp.refusal(format('select digest_boards(%L, %L)', u - day, u)) = '42501', 'a player may call digest_boards');
  perform pg_temp.expect(pg_temp.refusal(format('select handoff_facts(%s)', season_s)) = '42501', 'a player may call handoff_facts');
  perform tests.unbecome();
end $$;
