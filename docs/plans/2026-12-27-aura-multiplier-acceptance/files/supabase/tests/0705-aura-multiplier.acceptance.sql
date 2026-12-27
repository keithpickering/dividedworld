-- Acceptance tests for docs/plans/2026-12-27-aura-multiplier-plan.md, Task 4: how much a window's posts make a Reaction
-- worth (settlement_multiplier), which multiplier is in force (multiplier_in_force), and who may call. Written from the Spec
-- before the code.
--

create function pg_temp.says(got numeric, want numeric, what text) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception '%: expected %, got %', what, coalesce(want::text, 'null'), coalesce(got::text, 'null'); end if;
end $$;

create temp table people (n serial, account uuid, character uuid);

-- A post by `who`, a moment after the last one of the scene.
create function pg_temp.posts(who uuid, t uuid, many integer, at timestamptz) returns uuid[] language plpgsql as $$
declare made uuid[] := '{}';
begin
  for i in 1..many loop made := made || tests.post(who, t, 'Scene ' || i, at + i * interval '1 second'); end loop;
  return made;
end $$;

-- `many` reactions spread over the posts in turn, each from the next of the forty reactors, at most one of each on a post.
create function pg_temp.reacts(acts uuid[], many integer, at timestamptz) returns void language plpgsql as $$
declare k integer := cardinality(acts);
begin
  insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
  select acts[1 + i % k], p.character, p.account, 'up', 1, at
  from generate_series(0, many - 1) i join people p on p.n = 1 + i / k;
end $$;

do $$
declare
  author uuid; boss uuid; other uuid; t uuid := tests.thread('Am');
  old timestamptz := '2001-01-01 00:00:00+00';
  day interval := interval '1 day';
  at timestamptz; a uuid; c uuid; i integer;
  ten uuid[]; more uuid[]; p uuid; play uuid;
begin
  for i in 1..40 loop
    a := tests.account('am-r' || i);
    insert into people (account, character) values (a, tests.character(a, 'Am Reactor ' || i, 'alpha', old));
  end loop;
  author := tests.character(tests.account('am-author'), 'Am Author', 'alpha', old);
  other := tests.character(tests.account('am-other'), 'Am Other', 'alpha', old);
  insert into characters (name, staff, staff_kind, created_at, debuted_at) values ('Am Staff', 'am-staff', 'persona', old, old) returning id into boss;

  -- ---- Null where the setting is missing ----
  delete from settings where key = 'auraMultiplier';
  perform pg_temp.says(settlement_multiplier('2030-01-10'), null, 'with no setting');
  insert into settings (key, value) values ('auraMultiplier', '{"reactionsPerPost": 4, "days": 7, "typicalPosts": 10, "least": 0.25, "most": 3}');

  -- ---- R / ((reactions + R * T) / (posts + T)), with R = 4 and T = 10 ----
  -- No posts: 4 / (40 / 10) = 1.
  perform pg_temp.says(settlement_multiplier('2030-01-10'), 1, 'no posts');

  -- 30 posts, no reactions: 4 / (40 / 40) = 4, held at 3.
  at := '2030-02-10';
  perform pg_temp.posts(author, t, 30, at - 2 * day);
  perform pg_temp.says(settlement_multiplier(at), 3, '30 posts and no reactions');

  -- 10 posts: 4 / (40 / 20) = 2; with 40 reactions 4 / (80 / 20) = 1; with 120, 4 / (160 / 20) = 0.5; with 360, 4 / (400 / 20) = 0.2, held at 0.25.
  at := '2030-03-10';
  ten := pg_temp.posts(author, t, 10, at - 2 * day);
  perform pg_temp.says(settlement_multiplier(at), 2, '10 posts and no reactions');
  perform pg_temp.reacts(ten, 40, at - day);
  perform pg_temp.says(settlement_multiplier(at), 1, '10 posts with 40 reactions');
  at := '2030-04-10';
  ten := pg_temp.posts(author, t, 10, at - 2 * day);
  perform pg_temp.reacts(ten, 120, at - day);
  perform pg_temp.says(settlement_multiplier(at), 0.5, '10 posts with 120 reactions');
  at := '2030-05-10';
  ten := pg_temp.posts(author, t, 10, at - 2 * day);
  perform pg_temp.reacts(ten, 360, at - day);
  perform pg_temp.says(settlement_multiplier(at), 0.25, '10 posts with 360 reactions, held at the least');

  -- To the nearest 0.05, half up: 20 posts with 24: 4 / (64 / 30) = 1.875, so 1.9. 8 posts with 24: 4 / (64 / 18) = 1.125, so 1.15.
  -- 10 posts with 1: 4 / (41 / 20) = 1.951, so 1.95. 10 posts with 3: 4 / (43 / 20) = 1.860, so 1.85.
  at := '2030-06-10';
  more := pg_temp.posts(author, t, 20, at - 2 * day);
  perform pg_temp.reacts(more, 24, at - day);
  perform pg_temp.says(settlement_multiplier(at), 1.9, '20 posts with 24 reactions');
  at := '2030-07-10';
  more := pg_temp.posts(author, t, 8, at - 2 * day);
  perform pg_temp.reacts(more, 24, at - day);
  perform pg_temp.says(settlement_multiplier(at), 1.15, '8 posts with 24 reactions, a half step going up');
  at := '2030-08-10';
  ten := pg_temp.posts(author, t, 10, at - 2 * day);
  perform pg_temp.reacts(ten, 1, at - day);
  perform pg_temp.says(settlement_multiplier(at), 1.95, '10 posts with 1 reaction');
  at := '2030-09-10';
  ten := pg_temp.posts(author, t, 10, at - 2 * day);
  perform pg_temp.reacts(ten, 3, at - day);
  perform pg_temp.says(settlement_multiplier(at), 1.85, '10 posts with 3 reactions');

  -- ---- What counts ----
  -- 10 posts with no reactions give 2. Nothing added below may change that.
  at := '2031-01-10';
  ten := pg_temp.posts(author, t, 10, at - 2 * day);
  -- Staff posts and the reactions on them.
  perform set_config('kayfabb.staff_writer', 'on', true);
  more := pg_temp.posts(boss, t, 10, at - 2 * day);
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.reacts(more, 100, at - day);
  -- Cards, and a card's reactions.
  play := tests.act(other, 'card', t, jsonb_build_object('card', 'sweetie', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', at + day), ten[1], at - day);
  perform pg_temp.reacts(array[play], 30, at - day);
  -- A post older than the days, and a reaction on it, though the reaction is inside them.
  p := tests.post(author, t, 'Too old.', at - 7 * day - interval '1 second');
  perform pg_temp.reacts(array[p], 30, at - day);
  -- A post made at `at`, and one made later, with reactions.
  p := tests.post(author, t, 'At the instant.', at);
  perform pg_temp.reacts(array[p], 30, at);
  p := tests.post(author, t, 'Later.', at + day);
  perform pg_temp.reacts(array[p], 30, at + day);
  -- Reactions on counted posts made at `at` or later.
  perform pg_temp.reacts(ten[1:5], 20, at);
  perform pg_temp.reacts(ten[6:10], 20, at + interval '1 second');
  perform pg_temp.says(settlement_multiplier(at), 2, 'staff posts, cards, posts outside the days and reactions at or after the instant count for nothing');

  -- A post made at exactly `at` less the days counts: 10 posts there, no reactions, give 2 and not 1.
  at := '2031-02-10';
  perform pg_temp.posts(author, t, 9, at - 2 * day);
  perform tests.post(author, t, 'On the edge.', at - 7 * day);
  perform pg_temp.says(settlement_multiplier(at), 2, 'a post made exactly the days before the instant');

  -- A spin is a post: 5 posts and 5 spins with 40 reactions on the spins give 4 / (80 / 20) = 1.
  at := '2031-03-10';
  more := pg_temp.posts(author, t, 5, at - 2 * day);
  ten := '{}';
  for i in 1..5 loop
    ten := ten || tests.act(other, 'spin', tests.thread('Am Spun ' || i), '{"title": "Spun"}', more[i], at - 2 * day + interval '1 minute');
  end loop;
  perform pg_temp.says(settlement_multiplier(at), 2, '5 posts and 5 spins');
  perform pg_temp.reacts(ten, 40, at - day);
  perform pg_temp.says(settlement_multiplier(at), 1, 'the reactions on spins');

  -- A post under a live totals veil counts neither as a post nor with its reactions. Once the veil's time has passed it counts, and an author veil changes nothing.
  at := '2031-04-10';
  perform pg_temp.posts(author, t, 10, at - 2 * day);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack)
  values ('amtotals', 'Am Totals', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'totals', 1);
  more := pg_temp.posts(author, t, 10, at - 2 * day);
  foreach p in array more loop
    play := tests.act(other, 'card', t, jsonb_build_object('card', 'amtotals', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', '2200-01-01T00:00:00Z'), p, at - day);
    insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'totals', author, '2200-01-01');
  end loop;
  perform pg_temp.reacts(more, 100, at - day);
  perform pg_temp.says(settlement_multiplier(at), 2, 'posts under a live totals veil, and their reactions');

  at := '2031-05-10';
  more := pg_temp.posts(author, t, 10, at - 2 * day);
  foreach p in array more loop
    play := tests.act(other, 'card', t, jsonb_build_object('card', 'amtotals', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', '2001-06-01T00:00:00Z'), p, at - day);
    insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'totals', author, '2001-06-01');
  end loop;
  perform pg_temp.reacts(more, 40, at - day);
  perform pg_temp.says(settlement_multiplier(at), 1, 'posts whose totals veil has passed count');

  at := '2031-06-10';
  more := pg_temp.posts(author, t, 10, at - 2 * day);
  foreach p in array more loop
    play := tests.act(other, 'card', t, jsonb_build_object('card', 'amtotals', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', '2200-01-01T00:00:00Z'), p, at - day);
    insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', author, '2200-01-01');
  end loop;
  perform pg_temp.says(settlement_multiplier(at), 2, 'posts under a live author veil count');

  -- Once an admin has ended its card, a totals veil hides its post no longer, though its time has not passed: 10 posts and 10 more
  -- under live veils with 40 reactions give 2 while the veils are live, and 4 / (80 / 30) = 1.5 once the cards are ended.
  at := '2031-09-10';
  perform pg_temp.posts(author, t, 10, at - 2 * day);
  more := pg_temp.posts(author, t, 10, at - 2 * day);
  ten := '{}';
  foreach p in array more loop
    play := tests.act(other, 'card', t, jsonb_build_object('card', 'amtotals', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', '2200-01-01T00:00:00Z'), p, at - day);
    insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'totals', author, '2200-01-01');
    ten := ten || play;
  end loop;
  perform pg_temp.reacts(more, 40, at - day);
  perform pg_temp.says(settlement_multiplier(at), 2, 'before an admin ends the veils');
  perform set_config('kayfabb.card_end_writer', 'on', true);
  foreach p in array ten loop
    insert into acts (character, kind, thread, target_act_id, payload) values (null, 'card_end', t, p, '{"why": "reversed", "by": "admin"}');
  end loop;
  perform set_config('kayfabb.card_end_writer', '', true);
  perform pg_temp.says(settlement_multiplier(at), 1.5, 'posts whose totals veil an admin ended count, with their reactions');

  -- A post under another card counts as it did: 10 posts under a Splat with 120 reactions give 0.5 (hidden, they would give 1).
  at := '2031-10-10';
  more := pg_temp.posts(author, t, 10, at - 2 * day);
  foreach p in array more loop
    perform tests.act(other, 'card', t, jsonb_build_object('card', 'splat', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', '2200-01-01T00:00:00Z'), p, at - day);
  end loop;
  perform pg_temp.reacts(more, 120, at - day);
  perform pg_temp.says(settlement_multiplier(at), 0.5, 'posts under another card count, with their reactions');

  -- It does not differ with who left the reactions: ten by one player and ten by ten players, on ten posts, give 4 / (50 / 20) = 1.6.
  at := '2031-07-10';
  ten := pg_temp.posts(author, t, 10, at - 2 * day);
  insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
  select x, pp.character, pp.account, 'up', 1, at - day from unnest(ten) x, people pp where pp.n = 1;
  perform pg_temp.says(settlement_multiplier(at), 1.6, 'ten reactions by one player');
  at := '2031-08-10';
  ten := pg_temp.posts(author, t, 10, at - 2 * day);
  insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
  select ten[pp.n], pp.character, pp.account, 'up', 1, at - day from people pp where pp.n <= 10;
  perform pg_temp.says(settlement_multiplier(at), 1.6, 'ten reactions by ten players');

  -- ---- Every number is the setting's ----
  -- R = 8, T = 30: 10 posts with 40 reactions give 8 / (280 / 40) = 1.143, so 1.15.
  update settings set value = '{"reactionsPerPost": 8, "days": 7, "typicalPosts": 30, "least": 0.25, "most": 3}' where key = 'auraMultiplier';
  perform pg_temp.says(settlement_multiplier('2030-03-10'), 1.15, 'another reactionsPerPost and typicalPosts');
  -- One day: the posts of 2030-03-10 are two days old, so none counts.
  update settings set value = '{"reactionsPerPost": 4, "days": 1, "typicalPosts": 10, "least": 0.25, "most": 3}' where key = 'auraMultiplier';
  perform pg_temp.says(settlement_multiplier('2030-03-10'), 1, 'days of 1');
  update settings set value = '{"reactionsPerPost": 4, "days": 7, "typicalPosts": 10, "least": 0.8, "most": 1.5}' where key = 'auraMultiplier';
  perform pg_temp.says(settlement_multiplier('2030-02-10'), 1.5, 'another most');
  perform pg_temp.says(settlement_multiplier('2030-04-10'), 0.8, 'another least');

  -- ---- Who may call ----
  if has_function_privilege('anon', 'settlement_multiplier(timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'settlement_multiplier(timestamptz)', 'execute')
     or has_function_privilege('service_role', 'settlement_multiplier(timestamptz)', 'execute') then
    raise exception 'an API role can call settlement_multiplier';
  end if;
  if not has_function_privilege('authenticated', 'multiplier_in_force(timestamptz)', 'execute') then
    raise exception 'authenticated cannot call multiplier_in_force';
  end if;
  if has_function_privilege('anon', 'multiplier_in_force(timestamptz)', 'execute') then
    raise exception 'anon can call multiplier_in_force';
  end if;
end $$;

-- ---- multiplier_in_force ----
do $$
begin
  delete from settings where key = 'auraMultiplier';
  perform pg_temp.says(multiplier_in_force('2001-03-01'), null, 'no settlement and no setting');
  insert into settings (key, value) values ('auraMultiplier', '{"reactionsPerPost": 4, "days": 7, "typicalPosts": 10, "least": 0.25, "most": 3}');
  perform pg_temp.says(multiplier_in_force('2001-03-01'), 1, 'no settlement, with the setting');

  insert into settlements (starts_at, ends_at, season, next_multiplier) values ('2001-03-01', '2001-03-02', 1, 1.5);
  perform pg_temp.says(multiplier_in_force('2001-03-01 23:59:59+00'), 1, 'before the first settlement ends');
  perform pg_temp.says(multiplier_in_force('2001-03-02'), 1.5, 'at the instant it ends');
  perform pg_temp.says(multiplier_in_force('2001-03-20'), 1.5, 'a gap changes nothing');

  insert into settlements (starts_at, ends_at, season, next_multiplier) values ('2001-04-01', '2001-04-02', 1, 0.5);
  perform pg_temp.says(multiplier_in_force('2001-04-01 23:00:00+00'), 1.5, 'until the later one ends');
  perform pg_temp.says(multiplier_in_force('2001-05-01'), 0.5, 'the latest that ended');

  delete from settings where key = 'auraMultiplier';
  perform pg_temp.says(multiplier_in_force('2001-05-01'), 0.5, 'one that set a multiplier, with the setting gone');
  insert into settings (key, value) values ('auraMultiplier', '{"reactionsPerPost": 4, "days": 7, "typicalPosts": 10, "least": 0.25, "most": 3}');

  insert into settlements (starts_at, ends_at, season) values ('2001-05-01', '2001-05-02', 1);
  perform pg_temp.says(multiplier_in_force('2001-06-01'), 1, 'the latest set none: 1, not an earlier one''s');
  delete from settings where key = 'auraMultiplier';
  perform pg_temp.says(multiplier_in_force('2001-06-01'), null, 'the latest set none, and no setting');
end $$;
