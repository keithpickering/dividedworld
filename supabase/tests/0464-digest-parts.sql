-- The digest as parts (supabase/migrations/0464_digest_parts.sql; docs/plans/2026-11-27-staff-reliability-plan.md, Task 2; design D2).
-- system_digest is one statement and fails whole; the staff meeting reads thirteen parts instead (digest_threads, digest_boards, digest_standings, digest_moves, digest_quotes, digest_boss_reactions, digest_excerpts, digest_conversations,
-- digest_polls_list, digest_spins_list, digest_plays_list, digest_standouts_list, digest_requests), each `{ list, named }` (digest_boards also `boardDays`, digest_requests `requestsWaiting`), and then digest_characters(ids) for the
-- names of the union of `named`.
--
-- 1. The equivalence proof, on the fixtures of 0050-digest.sql, 0183-digest-boards.sql, 0415-chattier-digest.sql and 0433-digest-sees-the-board.sql (their setups, the assertions left out; 0057-digest-meeters.sql's met moves too, since `metBy` names
--    characters), each for several windows: the parts' lists assembled into one object are system_digest's answer key by key, and the union of `named` gives exactly its `characters`. A list that was empty in every comparison would prove
--    nothing, so the file ends by asserting that each list was non-empty in at least one. system_digest stays for one release, so this file compares the two directly; the migration that drops it deletes this comparison with it.
-- 2. The settings fallbacks (an instance seeded before a setting reads its default) and the day scaling's ceilings come out the same in a window longer than the lists' ceilings.
-- 3. Each part refuses a window that does not end after it starts, as system_digest does.
-- 4. digest_characters answers only for characters_public, sorted by id: an id that never debuted and one that was deleted are absent, whatever is asked.
-- 5. The security: each function is security definer, owned by kayfabb_digest, not executable by public, anon or authenticated, executable by service_role, with the search path and jit setting the migration states.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create temp table seen (list text primary key, n integer not null default 0, windows integer not null default 0);
grant all on seen to public;

-- The parts' answers assembled into the one object system_digest returns.
create function pg_temp.assembled(since timestamptz, until timestamptz) returns jsonb language plpgsql as $$
declare
  th jsonb; bo jsonb; st jsonb; mv jsonb; qu jsonb; br jsonb; ex jsonb; cv jsonb; po jsonb; sp jsonb; pl jsonb; so jsonb; rq jsonb;
  ids uuid[];
begin
  perform tests.become_service();
  th := digest_threads(since, until); bo := digest_boards(since, until); st := digest_standings(since, until); mv := digest_moves(since, until); qu := digest_quotes(since, until);
  br := digest_boss_reactions(since, until); ex := digest_excerpts(since, until); cv := digest_conversations(since, until); po := digest_polls_list(since, until);
  sp := digest_spins_list(since, until); pl := digest_plays_list(since, until); so := digest_standouts_list(since, until); rq := digest_requests(since, until);
  select coalesce(array_agg(distinct x::uuid), '{}') into ids
  from (select jsonb_array_elements_text(j -> 'named') x from unnest(array[th, bo, st, mv, qu, br, ex, cv, po, sp, pl, so, rq]) j) z;
  return jsonb_build_object('since', since, 'until', until, 'threads', th -> 'list', 'boards', bo -> 'list', 'boardDays', bo -> 'boardDays', 'standings', st -> 'list', 'moves', mv -> 'list', 'quotes', qu -> 'list',
    'bossReactions', br -> 'list', 'excerpts', ex -> 'list', 'conversations', cv -> 'list', 'polls', po -> 'list', 'spins', sp -> 'list', 'plays', pl -> 'list', 'standouts', so -> 'list',
    'requests', rq -> 'list', 'requestsWaiting', rq -> 'requestsWaiting', 'characters', digest_characters(ids));
end $$;

-- system_digest and the assembled parts, key by key; the first key that differs is named with both values.
create function pg_temp.same(label text, since timestamptz, until timestamptz) returns void language plpgsql as $$
declare d jsonb; a jsonb; k text; v jsonb;
begin
  perform tests.become_service();
  d := system_digest(since, until);
  perform tests.unbecome();
  a := pg_temp.assembled(since, until);
  perform tests.unbecome();
  for k in select x from jsonb_object_keys(d) x union select x from jsonb_object_keys(a) x order by 1 loop
    if d -> k is distinct from a -> k then
      raise exception '[%] % differs between system_digest and its parts. system_digest: % ... parts: %', label, k, left((d -> k)::text, 700), left((a -> k)::text, 700);
    end if;
    v := d -> k;
    insert into seen (list, n, windows) values (k, case when jsonb_typeof(v) = 'array' then jsonb_array_length(v) when jsonb_typeof(v) = 'object' then 1 else 0 end, 1)
    on conflict (list) do update set n = seen.n + excluded.n, windows = seen.windows + 1;
  end loop;
  -- standouts is an object of lists: count the six lists' rows, so an object of empty lists does not count as a full one
  insert into seen (list, n, windows) values ('standouts rows', (select coalesce(sum(jsonb_array_length(e.value)), 0) from jsonb_each(d -> 'standouts') e where jsonb_typeof(e.value) = 'array'), 1)
  on conflict (list) do update set n = seen.n + excluded.n, windows = seen.windows + 1;
end $$;

-- the same, for the windows each fixture states: a day, two, three, a week and an hour back from its end.
create function pg_temp.same_windows(label text, until_at timestamptz) returns void language plpgsql as $$
declare d integer;
begin
  foreach d in array array[1, 2, 3, 7] loop perform pg_temp.same(label || ', ' || d || ' day(s)', until_at - d * interval '1 day', until_at); end loop;
  perform pg_temp.same(label || ', an hour', until_at - interval '1 hour', until_at);
  perform pg_temp.same(label || ', an hour either side', until_at - interval '1 hour', until_at + interval '1 hour');
end $$;

-- ---- 0183's fixture: the board lines (a made board, a merged one, the settings' caps and days) and the moves that made them


do $$
declare
  seed jsonb;
begin
  seed := jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24,
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.'), 'moveSuperseded', jsonb_build_array('Superseded: {move}.'), 'moveReversed', jsonb_build_array('Reversed: {move}.')),
      'systemMoveWords', jsonb_build_object('createBoard', 'the making of a board named "{name}"', 'moveThread', 'the moving of a thread to another board', 'mergeBoard', 'the merging of a board into another')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'db-boss',
      'staff', jsonb_build_array(jsonb_build_object('key', 'db-boss', 'name', 'Digest Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', '[]'::jsonb,
      'moves', jsonb_build_array(
        jsonb_build_object('key', 'createBoard', 'structural', true, 'shapesBoard', true, 'lasting', true, 'offices', jsonb_build_array('boss')),
        jsonb_build_object('key', 'moveThread', 'structural', false, 'shapesBoard', false, 'lasting', true, 'offices', jsonb_build_array('boss')),
        jsonb_build_object('key', 'mergeBoard', 'structural', true, 'shapesBoard', true, 'lasting', true, 'offices', jsonb_build_array('boss'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard'))));
  perform seed_instance(seed);
end $$;

create function pg_temp.board(slug text) returns uuid language sql as $$ select id from boards where slug = board.slug $$;
create function pg_temp.queue(kind text, params jsonb) returns bigint language plpgsql as $$
declare
  m bigint;
  q bigint;
begin
  insert into meetings (started_at, slot, finished_at, outcome) values (now(), clock_timestamp(), now(), 'ok') returning id into m;
  insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural)
  values (m, 'db-boss', kind, params, null, 'because', now() - interval '1 minute', now() - interval '1 minute', kind in ('createBoard', 'mergeBoard')) returning id into q;
  return q;
end $$;
create function pg_temp.land(q bigint) returns uuid language plpgsql as $$
declare
  r queued_moves;
begin
  perform system_tick();
  select * into r from queued_moves where id = q;
  if r.landed_act is null then raise exception 'the move did not land: refused % failure %', r.refused_at, r.failure; end if;
  return r.landed_act;
end $$;
-- n posts by `by_c` in a new thread on the board, the first at `at` and one more a minute after each.
create function pg_temp.posts(by_c uuid, on_slug text, n integer, at timestamptz) returns uuid language plpgsql as $$
declare
  t uuid;
  i integer;
begin
  insert into threads (board, title) values (pg_temp.board(on_slug), 'Thread on ' || on_slug || ' at ' || at::text) returning id into t;
  for i in 1..n loop perform tests.post(by_c, t, 'Post ' || i, at + (i - 1) * interval '1 minute'); end loop;
  return t;
end $$;

do $$
declare
  -- Far from now: other files commit rows (the race tests) that a window around now would count.
  until_at timestamptz := '2040-06-01T12:00:00Z';
  inside timestamptz := '2040-05-25T12:00:00Z';
  acct uuid; acct2 uuid; a uuid; b uuid;
  toast uuid; sys uuid; t uuid; p uuid; q bigint; stray uuid;
  d jsonb; d2 jsonb;
  qq integer;
begin
  acct := tests.account('db-a'); acct2 := tests.account('db-b');
  a := tests.character(acct, 'Db Ann'); b := tests.character(acct2, 'Db Bo');
  sys := (select id from boards where is_system);

  -- The digest lists every open board, and an earlier file's race test (0060-card-reach.sql) commits one ('race-board') through dblink, which this file's
  -- rollback cannot take back and which cannot be deleted (a play_reach row points at it). It holds nothing this file counts, so it is merged into General,
  -- by the game's own move, and the seven below are the whole list.
  for stray in select id from boards_now where not closed and not is_system and slug <> 'general' loop
    perform pg_temp.land(pg_temp.queue('mergeBoard', jsonb_build_object('board', stray, 'into', pg_temp.board('general'))));
  end loop;

  insert into boards (slug, name, description) values
    ('busy', 'Busy Place', 'Where it is loud.'), ('mid', 'Middle Place', 'In between.'), ('low', 'Low Place', 'Hardly a sound.'),
    ('none', 'Empty Place', 'Nobody comes.'), ('third', 'Third Place', 'To be merged.'), ('fourth', 'Fourth Place', 'Gets the merge.');
  update boards set description = 'The general board.' where slug = 'general';
  -- Toast Corner is made by a createBoard, and its premise is the one that move gave.
  q := pg_temp.queue('createBoard', jsonb_build_object('name', 'Toast Corner', 'premise', 'Toast, and only toast.', 'description', 'A new board.'));
  perform pg_temp.land(q);
  toast := pg_temp.board('toast-corner');

  -- In the window (21 days up to until_at): busy 6, general 5, fourth 2 + the 2 that come from third, mid 3, toast 2, low 1, none 0.
  perform pg_temp.posts(a, 'busy', 4, inside);
  perform pg_temp.posts(b, 'busy', 2, inside + interval '1 day');
  perform pg_temp.posts(b, 'general', 5, inside);
  perform pg_temp.posts(a, 'fourth', 2, inside);
  perform pg_temp.posts(a, 'third', 2, inside);
  perform pg_temp.posts(b, 'mid', 3, inside);
  perform pg_temp.posts(a, 'toast-corner', 2, inside);
  perform pg_temp.posts(a, 'low', 1, inside);
  -- Not counted: posts before the 21 days, posts at or after the window's end, and a post on The System's board.
  perform pg_temp.posts(a, 'none', 4, until_at - interval '22 days');
  perform pg_temp.posts(a, 'low', 3, until_at);
  insert into threads (board, title) values (sys, 'On the system board') returning id into t;
  perform tests.post(a, t, 'Hello.', inside);
  -- Third is merged into Fourth: it closes, and its thread's posts are Fourth's now.
  q := pg_temp.queue('mergeBoard', jsonb_build_object('board', pg_temp.board('third'), 'into', pg_temp.board('fourth')));
  perform pg_temp.land(q);
  perform pg_temp.expect((select closed from boards_now where slug = 'third'), 'setup: Third is not closed');

  delete from settings where key in ('digestBoards', 'digestBoardDays');
  insert into settings (key, value) values ('digestThreads', '3'), ('digestExcerpts', '5'), ('digestExcerptChars', '20') on conflict (key) do update set value = excluded.value;
  perform pg_temp.same_windows('0183, the board settings unset', until_at);
  perform pg_temp.same('0183, the board settings unset, a window of 21 days', until_at - interval '21 days', until_at);
  foreach qq in array array[4, 5, 1, 7] loop
    insert into settings (key, value) values ('digestBoards', to_jsonb(qq)) on conflict (key) do update set value = excluded.value;
    perform pg_temp.same('0183, digestBoards ' || qq, until_at - interval '1 day', until_at);
  end loop;
  insert into settings (key, value) values ('digestBoards', '30'), ('digestBoardDays', '3') on conflict (key) do update set value = excluded.value;
  perform pg_temp.same('0183, digestBoardDays 3', until_at - interval '1 day', until_at);
  insert into settings (key, value) values ('digestBoardDays', '30') on conflict (key) do update set value = excluded.value;
  perform pg_temp.same('0183, digestBoardDays 30', until_at - interval '1 day', until_at);
  -- the moves that landed here, listed as in force and, ended, in a window after their end
  perform pg_temp.same('0183, the moves, a window after the landing', now() - interval '1 hour', now() + interval '1 hour');
  perform pg_temp.same('0183, the moves, a week around now', now() - interval '3 days', now() + interval '4 days');
end $$;
-- ---- 0433's fixture: polls, spins, plays, standouts, conversations, the Boss's reactions; the windows, and the settings at their ceilings and unset
create function pg_temp.cards() returns void language plpgsql as $$
begin
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, stack) values
    ('exsplat', 'Ex Splat', 'salty', 'common', 'cast', null, '{post}', null, 8),
    ('exsweet', 'Ex Sweet', 'sweet', 'common', 'cast', null, '{post}', null, 8),
    ('exblot', 'Ex Blot', 'salty', 'common', 'cast', null, '{post}', null, 8),
    ('exwink', 'Ex Wink', 'sweet', 'common', 'cast', null, '{post}', null, 8)
  on conflict (key) do nothing;
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts) values
    ('exback', 'Ex Back', 'sweet', 'uncommon', 'set', '{"trigger": {"on": "cast"}, "match": {"flavors": ["salty"]}}', '{post}', null)
  on conflict (key) do nothing;
end $$;
select pg_temp.cards();

create function pg_temp.mkpoll(in_thread uuid, on_post uuid, by_character uuid, secret boolean, closes timestamptz, at timestamptz) returns uuid language sql as $$
  select tests.act(by_character, 'poll', in_thread, jsonb_build_object('question', 'Best kart?', 'options', '["Pipe Frame", "Badwagon"]'::jsonb, 'pick', 1, 'secret', secret, 'closes_at', closes), on_post, at)
$$;
create function pg_temp.vote(on_poll uuid, by_character uuid, at timestamptz) returns uuid language sql as $$
  select tests.act(by_character, 'ballot', (select p.thread from acts p where p.id = on_poll), '{"picks": [0]}', on_poll, at)
$$;

-- A back and its face_down row; `sprung` writes the spring a cast would, naming the card.
create function pg_temp.back(ch uuid, who uuid, th uuid, post uuid, rnd integer, at timestamptz) returns uuid language plpgsql as $$
declare s uuid;
begin
  s := tests.act(ch, 'set', th, '{}', post, at);
  insert into face_down (play, account, card, post, thread, round, ends_at) values (s, who, 'exback', post, th, rnd, now() + interval '1 day');
  return s;
end $$;
create function pg_temp.spring(ch uuid, s uuid, th uuid, post uuid, at timestamptz) returns uuid language sql as $$
  select tests.act(ch, 'spring', th, jsonb_build_object('set', s::text, 'card', 'exback', 'trigger', 'cast', 'did', 'lockedOut', 'locks', ch::text, 'until', (now() + interval '1 day')::text), post, at)
$$;

-- A thread spun from `origin` by `through`, without spin_written (which stamps now() on the thread): the thread row, its spin Act, and `n` replies.
create function pg_temp.spin(through uuid, origin uuid, title text, at timestamptz, n integer default 0) returns uuid language plpgsql as $$
declare th uuid; i integer;
begin
  insert into threads (board, title, origin_act_id, created_at) select b.id, title, origin, at from boards b where b.slug = 'general' returning id into th;
  perform tests.act(through, 'spin', th, jsonb_build_object('title', title, 'body', 'Discuss.'), origin, at);
  for i in 1..n loop perform tests.post(through, th, 'Reply ' || i, at + i * interval '1 minute'); end loop;
  return th;
end $$;

create function pg_temp.root(k text, th uuid, at timestamptz) returns uuid language plpgsql as $$
declare p uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  p := tests.post((select id from characters where staff = k), th, 'An opening from the persona.', at);
  perform set_config('kayfabb.staff_writer', '', true);
  return p;
end $$;
-- A persona's turn answering `replies` (the first is quoted), written at `at`.
create function pg_temp.turn(k text, th uuid, body text, replies uuid[], at timestamptz) returns uuid language plpgsql as $$
declare sid bigint; p uuid; tid bigint; r uuid;
begin
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((at at time zone 'UTC')::date, k, at - interval '30 minutes', at + interval '30 minutes') returning id into sid;
  perform set_config('kayfabb.staff_writer', 'on', true);
  p := tests.post((select id from characters where staff = k), th, body, at);
  perform set_config('kayfabb.staff_writer', '', true);
  insert into pool_turns (day, staff, session, thread, post_act, quoting, at) values ((at at time zone 'UTC')::date, k, sid, th, p, replies[1], at) returning id into tid;
  foreach r in array replies loop insert into pool_answered (reply, turn) values (r, tid); end loop;
  return p;
end $$;


create temp table fx (k text primary key, v uuid);
grant all on fx to public;
create function pg_temp.f(k text) returns uuid language sql as $$ select v from fx where fx.k = f.k $$;

insert into characters (name, staff, staff_kind, debuted_at) values ('Dx Boss', 'dx-boss', 'persona', now()), ('Dx Mod', 'dx-mod', 'persona', now());
do $$
declare
  base timestamptz := '2047-03-10T12:00:00Z';
  aa uuid := tests.account('dx-ann'); ab uuid := tests.account('dx-bob'); ac uuid := tests.account('dx-cat'); ad uuid := tests.account('dx-dee');
  a uuid := tests.character(aa, 'Dx Ann'); b uuid := tests.character(ab, 'Dx Bob'); c uuid := tests.character(ac, 'Dx Cat'); dd uuid := tests.character(ad, 'Dx Dee');
  boss uuid := (select id from characters where staff = 'dx-boss'); modc uuid := (select id from characters where staff = 'dx-mod');
  t uuid := tests.thread('Dx Main'); tmod uuid := tests.thread('Dx Mod Thread');
  pa uuid; pb uuid; pc uuid; pd uuid; pq uuid; pr uuid; pmod uuid; pbs uuid; pbo uuid; pbp uuid;
  p1 uuid; p1b uuid; p2 uuid; p3 uuid; p4old uuid; p4 uuid; pearly uuid; pold uuid; prm uuid;
  w1 uuid; w2 uuid; w3 uuid; w4 uuid; s1 uuid; s2 uuid; sec_ballots uuid[] := '{}'; bl uuid; i integer; ck text;
  ts1 uuid; ts2 uuid; ts3 uuid; bspin uuid; rboss uuid; root1 uuid; rb1 uuid; ra1 uuid; rb2 uuid; troot uuid; tt uuid; tpost uuid;
  d jsonb; e jsonb; x jsonb; txt text;
begin
  insert into settings (key, value) values ('digestExcerptChars', '12'), ('digestExcerpts', '2'), ('digestThreads', '3'), ('digestConversations', '2'),
    ('digestPolls', '3'), ('digestSpins', '2'), ('digestPlays', '2'), ('digestStandoutDays', '7')
  on conflict (key) do update set value = excluded.value;
  update seasons set boss = 'dx-boss' where ends_at is null;
  insert into fx values ('a', a), ('b', b), ('c', c), ('d', dd), ('t', t), ('boss', boss), ('mod', modc);
  perform set_config('kayfabb.staff_writer', 'on', true);

  -- the posts, with reactions that rank them: the Boss's post and Ann's draw 5, Bob's 4, Cat's 3, Dee's 2
  pa := tests.post(a, t, 'Ann opens the main post with a poll', base - interval '20 hours');
  pb := tests.post(b, t, 'Bob has a secret poll', base - interval '19 hours');
  pc := tests.post(c, t, 'Cat has another secret poll', base - interval '18 hours');
  pd := tests.post(dd, t, 'Dee has a replaced poll', base - interval '17 hours');
  pq := tests.post(a, t, 'Ann again, a second public poll', base - interval '15 hours');
  pr := tests.post(a, t, 'Ann removes a poll', base - interval '14 hours');
  pmod := tests.post(modc, tmod, 'The mod speaks.', base - interval '10 hours');
  pbs := tests.post(boss, tmod, 'The Boss speaks at length about it', base - interval '6 hours');
  pbo := tests.post(boss, tmod, 'The Boss, a day and a half ago', base - interval '30 hours');
  insert into reaction_tallies (act, kind, count) values (pa, 'up', 5), (pb, 'up', 4), (pc, 'up', 3), (pd, 'up', 2), (pbs, 'up', 5), (pbo, 'wow', 2);
  insert into fx values ('pa', pa), ('pb', pb), ('pc', pc), ('pd', pd), ('pq', pq), ('pbs', pbs);

  -- polls: P1 public (Ann, Bob, Cat), P1b public (Bob), P2 secret (Cat, Dee, Ann), P3 secret (Dee, Cat), P4old replaced by P4 secret (Dee), Pearly secret from five days back (Ann, Bob), Pold closed before the window, Pr removed
  p1 := pg_temp.mkpoll(t, pa, a, false, base + interval '2 days', base - interval '20 hours');
  p2 := pg_temp.mkpoll(t, pb, b, true, base + interval '2 days', base - interval '19 hours');
  p3 := pg_temp.mkpoll(t, pc, c, true, base + interval '2 days', base - interval '18 hours');
  p4old := pg_temp.mkpoll(t, pd, dd, true, base + interval '2 days', base - interval '17 hours');
  p4 := pg_temp.mkpoll(t, pd, dd, true, base + interval '2 days', base - interval '16 hours');
  p1b := pg_temp.mkpoll(t, pq, a, false, base + interval '2 days', base - interval '15 hours');
  prm := pg_temp.mkpoll(t, pr, a, false, base + interval '2 days', base - interval '14 hours');
  perform tests.act(a, 'poll', t, '{"removed": true}', pr, base - interval '13 hours');
  -- Pearly and Pold each have a post of their own
  declare pe uuid; po uuid; begin
    pe := tests.post(c, t, 'Cat, five days back', base - interval '5 days');
    pearly := pg_temp.mkpoll(t, pe, c, true, base + interval '1 day', base - interval '5 days' + interval '1 minute');
    po := tests.post(b, t, 'Bob, a poll that closed', base - interval '6 days');
    pold := pg_temp.mkpoll(t, po, b, false, base - interval '2 days', base - interval '6 days' + interval '1 minute');
    perform pg_temp.vote(pearly, a, base - interval '4 days'); perform pg_temp.vote(pearly, b, base - interval '4 days' + interval '1 minute');
    insert into fx values ('pearly', pearly), ('pold', pold);
  end;
  perform pg_temp.vote(p1, a, base - interval '10 hours'); perform pg_temp.vote(p1, b, base - interval '10 hours' + interval '1 minute'); perform pg_temp.vote(p1, c, base - interval '10 hours' + interval '2 minutes');
  perform pg_temp.vote(p1b, b, base - interval '9 hours');
  sec_ballots := sec_ballots || pg_temp.vote(p2, c, base - interval '8 hours') || pg_temp.vote(p2, dd, base - interval '8 hours' + interval '1 minute') || pg_temp.vote(p2, a, base - interval '8 hours' + interval '2 minutes');
  sec_ballots := sec_ballots || pg_temp.vote(p3, dd, base - interval '7 hours') || pg_temp.vote(p3, c, base - interval '7 hours' + interval '1 minute');
  sec_ballots := sec_ballots || pg_temp.vote(p4, dd, base - interval '5 hours');
  insert into fx values ('p1', p1), ('p1b', p1b), ('p2', p2), ('p3', p3), ('p4', p4);

  -- cards: Ann's splat on Bob's post (drawn 5), Bob's sweet on Ann's (drawn 3), Cat's caught wink (never landed), Cat's wink on Dee's, an unsprung back of Ann's on her own post, a back of Bob's on his own that sprang into a lockout
  w1 := tests.act(a, 'card', t, '{"card": "exsplat", "reach": "post"}', pb, base - interval '12 hours');
  w2 := tests.act(b, 'card', t, '{"card": "exsweet", "reach": "post"}', pa, base - interval '11 hours');
  w3 := tests.act(c, 'card', t, '{"card": "exwink", "reach": "post", "caught": "x"}', pa, base - interval '10 hours');
  w4 := tests.act(c, 'card', t, '{"card": "exwink", "reach": "post"}', pd, base - interval '9 hours 30 minutes');
  s1 := pg_temp.back(a, aa, t, pq, 1, base - interval '9 hours');
  s2 := pg_temp.back(b, ab, t, pb, 1, base - interval '8 hours 30 minutes');
  perform pg_temp.spring(b, s2, t, pb, base - interval '8 hours');
  update play_post set drawn = 5 where play = w1; update play_post set drawn = 3 where play = w2;
  -- staff play cards too: the mod on Ann's and Bob's posts, the Boss on the mod's post
  perform tests.act(modc, 'card', t, '{"card": "exsplat", "reach": "post"}', pa, base - interval '7 hours');
  perform tests.act(modc, 'card', t, '{"card": "exsweet", "reach": "post"}', pa, base - interval '7 hours' + interval '1 minute');
  perform tests.act(modc, 'card', t, '{"card": "exblot", "reach": "post"}', pa, base - interval '7 hours' + interval '2 minutes');
  perform tests.act(modc, 'card', t, '{"card": "exwink", "reach": "post"}', pa, base - interval '7 hours' + interval '3 minutes');
  perform tests.act(modc, 'card', t, '{"card": "exsweet", "reach": "post"}', pb, base - interval '7 hours' + interval '4 minutes');
  perform tests.act(modc, 'card', t, '{"card": "exblot", "reach": "post"}', pb, base - interval '7 hours' + interval '5 minutes');
  perform tests.act(modc, 'card', t, '{"card": "exwink", "reach": "post"}', pb, base - interval '7 hours' + interval '6 minutes');
  perform tests.act(modc, 'card', t, '{"card": "exsplat", "reach": "post"}', pb, base - interval '7 hours' + interval '7 minutes');
  for ck in select unnest(array['exsplat', 'exsweet', 'exblot', 'exwink']) loop
    perform tests.act(boss, 'card', tmod, jsonb_build_object('card', ck, 'reach', 'post'), pmod, base - interval '7 hours');
  end loop;
  insert into fx values ('s1', s1), ('s2', s2), ('w1', w1);

  -- spins: Bob spins from Ann's post (3 replies), Cat spins from Ann's splat on Bob's post, the Boss spins from Bob's post (its opener draws reactions)
  ts1 := pg_temp.spin(b, pa, 'Spun from a post', base - interval '8 hours', 3);
  ts2 := pg_temp.spin(c, w1, 'Spun from a card', base - interval '7 hours 30 minutes', 0);
  ts3 := pg_temp.spin(boss, pb, 'The Boss spins', base - interval '7 hours', 0);
  bspin := (select id from acts where thread = ts3 and kind = 'spin');
  insert into reaction_tallies (act, kind, count) values (bspin, 'wow', 3);
  insert into fx values ('ts1', ts1), ('ts2', ts2), ('ts3', ts3), ('bspin', bspin);
  -- the Boss's post carries a poll of its own with no voter
  pbp := pg_temp.mkpoll(tmod, pbs, boss, false, base + interval '1 day', base - interval '6 hours');

  -- conversations: the mod's turn in the window answers Bob's reply (which carries a poll) and Ann's; an earlier turn (three days back) answers Bob's again; a far one (ten days back) Ann's twice
  troot := pg_temp.root('dx-mod', tmod, base - interval '12 days');
  rb1 := tests.act(b, 'post', tmod, '{"body": "Bob replies to the mod"}', troot, base - interval '4 hours');
  ra1 := tests.act(a, 'post', tmod, '{"body": "Ann replies to the mod"}', troot, base - interval '3 hours 50 minutes');
  insert into fx values ('rb1', rb1);
  perform pg_temp.mkpoll(tmod, rb1, b, false, base + interval '1 day', base - interval '3 hours 55 minutes');
  perform pg_temp.turn('dx-mod', tmod, 'The mod answers Bob and Ann at length', array[rb1, ra1], base - interval '3 hours');
  rb2 := tests.act(b, 'post', tmod, '{"body": "Bob, three days back"}', troot, base - interval '3 days 1 hour');
  perform pg_temp.turn('dx-mod', tmod, 'The mod, three days back', array[rb2], base - interval '3 days');
  perform pg_temp.turn('dx-mod', tmod, 'The mod, ten days back', array[tests.act(a, 'post', tmod, '{"body": "Ann, long ago"}', troot, base - interval '10 days 1 hour'), tests.act(a, 'post', tmod, '{"body": "Ann, longer ago"}', troot, base - interval '10 days 2 hours')], base - interval '10 days');
  -- a staff reply the mod answered is no one's exchange
  perform set_config('kayfabb.staff_writer', 'on', true);
  rboss := tests.act(boss, 'post', tmod, '{"body": "The Boss asks"}', troot, base - interval '5 hours 30 minutes');
  perform pg_temp.turn('dx-mod', tmod, 'The mod answers the Boss', array[rboss], base - interval '5 hours');
  -- five more conversations, a day and a half back (inside two days, outside one), each answering Dee
  for i in 1..5 loop
    tt := tests.thread('Dx Conv ' || i);
    troot := pg_temp.root('dx-mod', tt, base - interval '12 days');
    perform pg_temp.turn('dx-mod', tt, 'A turn ' || i, array[tests.act(dd, 'post', tt, '{"body": "Dee asks"}', troot, base - interval '36 hours')], base - interval '35 hours' + i * interval '1 minute');
  end loop;
  -- quote pairs in the window: Bob quotes Ann twice, Cat once, Dee once; Ann quotes Bob once
  perform tests.act(b, 'post', t, '{"body": "q"}', pa, base - interval '1 hour'); perform tests.act(b, 'post', t, '{"body": "q"}', pa, base - interval '1 hour');
  perform tests.act(c, 'post', t, '{"body": "q"}', pa, base - interval '1 hour'); perform tests.act(dd, 'post', t, '{"body": "q"}', pa, base - interval '1 hour');
  perform tests.act(a, 'post', t, '{"body": "q"}', pb, base - interval '1 hour');
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.same('0433, the day', base - interval '1 day', base);
  perform pg_temp.same_windows('0433', base);
  perform pg_temp.same('0433, twelve days', base - interval '12 days', base);
  perform pg_temp.same('0433, a window ending in the middle of the play', base - interval '30 hours', base - interval '6 hours');
  -- every list at the ceiling its per-day setting is held to, over windows long enough to reach them (a week, and the longest a meeting reads)
  insert into settings (key, value) values ('digestThreads', '25'), ('digestExcerpts', '20'), ('digestConversations', '12'), ('digestPolls', '20'), ('digestSpins', '20'), ('digestPlays', '20'), ('digestStandoutDays', '30')
  on conflict (key) do update set value = excluded.value;
  perform pg_temp.same('0433, settings at their ceilings, 3 days', base - interval '3 days', base);
  perform pg_temp.same('0433, settings at their ceilings, 7 days', base - interval '7 days', base);
  perform pg_temp.same('0433, settings at their ceilings, 12 days', base - interval '12 days', base);
  insert into settings (key, value) values ('digestThreads', '1'), ('digestExcerpts', '1'), ('digestConversations', '0'), ('digestPolls', '1'), ('digestSpins', '1'), ('digestPlays', '1'), ('digestStandoutDays', '1')
  on conflict (key) do update set value = excluded.value;
  perform pg_temp.same('0433, settings at their floors', base - interval '1 day', base);
  perform pg_temp.same('0433, settings at their floors, 3 days', base - interval '3 days', base);
  -- an instance seeded before the new settings reads their defaults
  delete from settings where key in ('digestBoards', 'digestBoardDays', 'digestConversations', 'digestPolls', 'digestSpins', 'digestPlays', 'digestStandoutDays');
  perform pg_temp.same('0433, the settings unset', base - interval '1 day', base);
  perform pg_temp.same('0433, the settings unset, 2 days', base - interval '2 days', base);
  insert into settings (key, value) values ('digestExcerptChars', '12'), ('digestExcerpts', '2'), ('digestThreads', '3'), ('digestConversations', '2'),
    ('digestPolls', '3'), ('digestSpins', '2'), ('digestPlays', '2'), ('digestStandoutDays', '7')
  on conflict (key) do update set value = excluded.value;
end $$;
-- ---- 0415's fixture: conversations
create function pg_temp.root415(k text, th uuid, at timestamptz) returns uuid language plpgsql as $$
declare p uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  p := tests.post((select id from characters where staff = k), th, 'An opening from the persona.', at);
  perform set_config('kayfabb.staff_writer', '', true);
  return p;
end $$;

-- A turn answering `replies` (the first is quoted): the persona's post, its pool_turns row at `at`, the answers, and `n` reactions on the post.
create function pg_temp.turn415(k text, th uuid, body text, replies uuid[], at timestamptz, n integer) returns uuid language plpgsql as $$
declare sid bigint; p uuid; tid bigint; r uuid;
begin
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((at at time zone 'UTC')::date, k, at - interval '30 minutes', at + interval '30 minutes') returning id into sid;
  perform set_config('kayfabb.staff_writer', 'on', true);
  p := tests.post((select id from characters where staff = k), th, body, at);
  perform set_config('kayfabb.staff_writer', '', true);
  insert into pool_turns (day, staff, session, thread, post_act, quoting, at) values ((at at time zone 'UTC')::date, k, sid, th, p, replies[1], at) returning id into tid;
  foreach r in array replies loop insert into pool_answered (reply, turn) values (r, tid); end loop;
  if n > 0 then insert into reaction_tallies (act, kind, count) values (p, 'up', n); end if;
  return p;
end $$;
do $$
declare
  base timestamptz := '2041-03-01T12:00:00Z';
  a uuid; b uuid; c uuid; many uuid[] := '{}'; x uuid; i integer;
  tf uuid; rf uuid; sid bigint; plan text; ln record;
  ta uuid; tb uuid; tc uuid; td uuid; te uuid;
  ra uuid; rb uuid; rc uuid; rd uuid; re uuid; ra2 uuid; rr uuid[];
  rootp uuid;
  d jsonb; convs jsonb; denied boolean; leaked text;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values
    ('Dg Mod One', 'dg-mod1', 'persona', now()), ('Dg Mod Two', 'dg-mod2', 'persona', now()), ('Dg Mod Three', 'dg-mod3', 'persona', now());
  a := tests.character(tests.account('dg-a'), 'Dg Ann'); b := tests.character(tests.account('dg-b'), 'Dg Bo'); c := tests.character(tests.account('dg-c'), 'Dg Cy');
  insert into settings (key, value) values ('digestExcerptChars', '12'), ('digestExcerpts', '2'), ('digestThreads', '3'), ('digestConversations', '2')
  on conflict (key) do update set value = excluded.value;
  ta := tests.thread('Pie quarrel'); tb := tests.thread('Hat debate'); tc := tests.thread('Long haul'); td := tests.thread('Too late'); te := tests.thread('Crowded');

  -- A: persona 1, two turns, 3 reactions in all (2 on the hotter turn), answering Ann and Bo.
  rootp := pg_temp.root415('dg-mod1', ta, base - interval '1 day');
  ra := tests.act(a, 'post', ta, '{"body": "Ann says the pie is stale and she is furious"}', rootp, base - interval '50 minutes');
  rb := tests.act(b, 'post', ta, '{"body": "Bo says it was never fresh"}', rootp, base - interval '40 minutes');
  perform pg_temp.turn415('dg-mod1', ta, 'Quiet turn, one reaction.', array[rb], base - interval '30 minutes', 1);
  ra2 := tests.act(a, 'post', ta, '{"body": "Ann again, louder"}', rootp, base - interval '20 minutes');
  perform pg_temp.turn415('dg-mod1', ta, 'The hot turn answers Ann at some length', array[ra, ra2], base - interval '10 minutes', 2);
  -- B: persona 2, one turn, 5 reactions.
  rootp := pg_temp.root415('dg-mod2', tb, base - interval '1 day');
  rc := tests.act(c, 'post', tb, '{"body": "Cy on hats"}', rootp, base - interval '25 minutes');
  perform pg_temp.turn415('dg-mod2', tb, 'Hats are fine.', array[rc], base - interval '5 minutes', 5);
  -- C: persona 3, three turns, 3 reactions: ties A on reactions and wins on turns.
  rootp := pg_temp.root415('dg-mod3', tc, base - interval '1 day');
  for i in 1..3 loop
    rd := tests.act(a, 'post', tc, jsonb_build_object('body', 'Ann long haul ' || i), rootp, base - interval '3 hours' + i * interval '1 minute');
    perform pg_temp.turn415('dg-mod3', tc, 'Haul turn ' || i, array[rd], base + i * interval '1 minute', case i when 1 then 3 else 0 end);
  end loop;
  -- D: a turn after the window, with the most reactions of all.
  rootp := pg_temp.root415('dg-mod1', td, base - interval '1 day');
  re := tests.act(b, 'post', td, '{"body": "Too late"}', rootp, base + interval '2 hours');
  perform pg_temp.turn415('dg-mod1', td, 'After the window.', array[re], base + interval '3 hours', 99);
  -- E: persona 2, one turn answering ten different characters' replies, 1 reaction.
  rootp := pg_temp.root415('dg-mod2', te, base - interval '1 day');
  for i in 1..10 loop
    x := tests.character(tests.account('dg-many-' || i), 'Dg Many ' || i);
    many := many || x;
    rr := rr || tests.act(x, 'post', te, jsonb_build_object('body', 'Crowd ' || i), rootp, base - interval '15 minutes');
  end loop;
  perform pg_temp.turn415('dg-mod2', te, 'A turn for the crowd.', rr, base + interval '10 minutes', 1);
  perform pg_temp.same_windows('0415', base + interval '1 hour');
  perform pg_temp.same('0415, the late turn', base + interval '2 hours', base + interval '4 hours');
  perform pg_temp.same('0415, a window with no turn', base + interval '5 hours', base + interval '6 hours');
end $$;

-- ---- 0050's fixture: threads, quotes, standings, the Boss's reactions, excerpts (the window an hour either side of base)
do $$
declare
  a uuid; b uuid; cc uuid; boss uuid; acct_a uuid; acct_b uuid; acct_c uuid;
  t1 uuid; t2 uuid; t3 uuid; t4 uuid;
  pa uuid; pb uuid; pboss uuid; pquote uuid; pboss_prev uuid; pboss_old uuid; pedit uuid;
  base timestamptz := '2040-07-01T12:00:00Z';
begin
  insert into settings (key, value) values ('digestThreads', '3'), ('digestExcerpts', '2'), ('digestExcerptChars', '10')
  on conflict (key) do update set value = excluded.value;
  acct_a := tests.account('digest-a'); acct_b := tests.account('digest-b'); acct_c := tests.account('digest-c');
  a := tests.character(acct_a, 'Digest A'); b := tests.character(acct_b, 'Digest B'); cc := tests.character(acct_c, 'Digest C');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Digest Boss Fifty', 'digest-boss', 'persona', now()) returning id into boss;
  update seasons set boss = 'digest-boss' where ends_at is null;

  t1 := tests.thread('Most posts'); t2 := tests.thread('Two threads alike'); t3 := tests.thread('Two threads alike'); t4 := tests.thread('Quiet');
  -- t2 and t3 tie on posts, so only controversy can rank them. The split reactions go to the one whose
  -- id sorts last, so that if controversy stopped counting, the id tie-break would put it last and fail.
  if t2 < t3 then t4 := t2; t2 := t3; t3 := t4; t4 := tests.thread('Quiet'); end if;
  perform tests.post(a, t1, 'abcdefghijklmnopqrstuvwxyz', base); perform tests.post(b, t1, 'Hello.', base); perform tests.post(a, t1, 'Hello.', base);
  pa := tests.post(a, t2, 'second thread first post', base); pb := tests.post(b, t2, 'Hello.', base);
  perform tests.post(a, t3, 'Hello.', base); perform tests.post(b, t3, 'Hello.', base);
  perform tests.post(a, t4, 'Hello.', base);
  -- t2 draws up and boo in equal number; t3 draws only up, the same number in all.
  insert into reaction_tallies (act, kind, count) values (pa, 'up', 3), (pa, 'boo', 3);
  insert into reaction_tallies (act, kind, count)
    select x.id, 'up', 6 from acts x where x.thread = t3 and x.kind = 'post' and x.seq = 1;
  -- A post that quotes another's, and the Boss's own Act with a tally.
  pquote := tests.act(b, 'post', t1, '{"body": "quoting"}', pa, base);
  perform set_config('kayfabb.staff_writer', 'on', true);
  pboss := tests.post(boss, t1, 'The Boss speaks.', base);
  -- The Boss's earlier Acts, in the quiet thread so t1's count stays put: one in the window before (it is read), one before that (it is not).
  pboss_prev := tests.post(boss, t4, 'Last window.', base - interval '2 hours');
  pboss_old := tests.post(boss, t4, 'Long ago.', base - interval '4 hours');
  perform set_config('kayfabb.staff_writer', '', true);
  insert into reaction_tallies (act, kind, count) values (pboss_prev, 'wow', 2), (pboss_old, 'wow', 9);
  -- Quotes, in t1: b quotes a three times in all (one above), a quotes the Boss twice, c quotes a and b once each, and a
  -- quotes itself three times, which would top the list if a self-quote counted. Four pairs are listed worth keeping; the cap is two.
  perform tests.act(b, 'post', t1, '{"body": "q"}', pa, base); perform tests.act(b, 'post', t1, '{"body": "q"}', pa, base);
  perform tests.act(a, 'post', t1, '{"body": "q"}', pboss, base); perform tests.act(a, 'post', t1, '{"body": "q"}', pboss, base);
  perform tests.act(cc, 'post', t1, '{"body": "q"}', pa, base); perform tests.act(cc, 'post', t1, '{"body": "q"}', pb, base);
  perform tests.act(a, 'post', t1, '{"body": "q"}', pa, base); perform tests.act(a, 'post', t1, '{"body": "q"}', pa, base); perform tests.act(a, 'post', t1, '{"body": "q"}', pa, base);
  -- A post edited after it was written: the excerpt shows the edit.
  pedit := tests.act(a, 'edit', t2, '{"body": "Edited!"}', pa, base + interval '1 minute');
  insert into reaction_tallies (act, kind, count) values (pboss, 'wow', 4), (pboss, 'meh', 1);
  insert into settlements (starts_at, ends_at, season) select base - interval '30 minutes', base - interval '10 minutes', id from seasons where ends_at is null;
  update standings set amount = 1000000 where character = a;
  update standings set amount = 2000000 where character = b;
  -- c stands at 0: three characters stand, the cap is two.

  perform pg_temp.same_windows('0050', base + interval '1 hour');
end $$;

-- ---- 0057's fixture: moves that ended met, and the characters who met them (metBy, named by the moves part)
create function pg_temp.boss() returns uuid language plpgsql as $$
declare made uuid;
begin
  select id into made from characters where staff = 'dm-boss';
  if made is null then insert into characters (name, staff, staff_kind, debuted_at) values ('Dm Boss', 'dm-boss', 'persona', now()) returning id into made; end if;
  return made;
end $$;
create function pg_temp.announcements() returns uuid language plpgsql as $$
declare made uuid;
begin
  select t.id into made from threads t join boards b on b.id = t.board where b.is_system and t.title = 'Announcements';
  if made is null then insert into threads (board, title) select id, 'Announcements' from boards where is_system returning id into made; end if;
  return made;
end $$;
create function pg_temp.move(on_board uuid, new_name text, demand jsonb, at timestamptz) returns uuid language plpgsql as $$
declare written uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  written := tests.act(pg_temp.boss(), 'move', pg_temp.announcements(),
    jsonb_strip_nulls(jsonb_build_object('kind', 'renameBoard', 'body', 'The System has spoken.',
      'params', jsonb_build_object('board', on_board, 'name', new_name, 'premise', 'The subject of ' || new_name, 'description', 'About ' || new_name),
      'demand', demand, 'expires_at', at + interval '3 days')), null, at);
  perform set_config('kayfabb.staff_writer', '', true);
  return written;
end $$;
create function pg_temp.end_at(move uuid, why text, at timestamptz, by text default 'tick') returns uuid language plpgsql as $$
declare written uuid;
begin
  perform set_config('kayfabb.move_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  values (null, 'move_end', pg_temp.announcements(), move, jsonb_build_object('why', why, 'by', by), at) returning id into written;
  perform set_config('kayfabb.move_end_writer', '', true);
  return written;
end $$;

do $$
declare
  base timestamptz := '2040-09-01T12:00:00Z';
  hall uuid;
  other uuid;
  dboard uuid;
  qboard uuid;
  th_dist uuid;
  th_quad uuid;
  th uuid;
  th_other uuid;
  boss uuid := pg_temp.boss();
  early uuid; late uuid; qa uuid; qb uuid; qc uuid; qd uuid;
  posters uuid[] := '{}';
  p uuid;
  i integer;
  posts uuid;
  d3board uuid; th_d3 uuid; m_d3 uuid;
  p3board uuid; th_p3a uuid; th_p3b uuid; m_p3 uuid;
  m_posts uuid; m_distinct uuid; m_thread uuid; m_cross uuid; m_quad uuid; m_expired uuid; m_reversed uuid;
  d jsonb;
  e jsonb;
begin
  insert into move_kinds (key, structural) values ('renameBoard', true) on conflict (key) do update set structural = excluded.structural;
  insert into demand_kinds (key) values ('postsOnBoard'), ('distinctCharactersOnBoard'), ('quadrantOnBoard'), ('characterPostsInThread'), ('crossQuote') on conflict do nothing;
  insert into settings (key, value) values ('digestThreads', '3'), ('digestExcerpts', '10'), ('digestExcerptChars', '50') on conflict (key) do update set value = excluded.value;
  insert into boards (slug, name, description) values ('dm-hall', 'Dm Hall', 'x') returning id into hall;
  insert into boards (slug, name, description) values ('dm-other', 'Dm Other', 'x') returning id into other;
  insert into threads (board, title) values (hall, 'Dm thread') returning id into th;
  insert into threads (board, title) values (other, 'Dm elsewhere') returning id into th_other;
  insert into boards (slug, name, description) values ('dm-distinct', 'Dm Distinct', 'x') returning id into dboard;
  insert into boards (slug, name, description) values ('dm-quad', 'Dm Quad', 'x') returning id into qboard;
  insert into boards (slug, name, description) values ('dm-d3', 'Dm D3', 'x') returning id into d3board;
  insert into threads (board, title) values (d3board, 'Dm d3 thread') returning id into th_d3;
  insert into boards (slug, name, description) values ('dm-p3', 'Dm P3', 'x') returning id into p3board;
  insert into threads (board, title) values (p3board, 'Dm p3 thread a') returning id into th_p3a;
  insert into threads (board, title) values (p3board, 'Dm p3 thread b') returning id into th_p3b;
  insert into threads (board, title) values (dboard, 'Dm distinct thread') returning id into th_dist;
  insert into threads (board, title) values (qboard, 'Dm quad thread') returning id into th_quad;

  early := tests.character(tests.account('dm-early'), 'Dm Early');
  late := tests.character(tests.account('dm-late'), 'Dm Late');
  for i in 1..10 loop posters := posters || tests.character(tests.account('dm-poster-' || i), 'Dm Poster ' || lpad(i::text, 2, '0')); end loop;

  -- ---- A met postsOnBoard: eight of ten posters are listed, in the order they first posted, with nobody else ----
  m_posts := pg_temp.move(hall, 'Dm Palace', jsonb_build_object('kind', 'postsOnBoard', 'params', jsonb_build_object('board', hall, 'count', 12)), base - interval '5 hours');
  perform tests.post(early, th, 'Before the landing.', base - interval '6 hours');
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(boss, th, 'The Boss posts on the board.', base - interval '4 hours 30 minutes');
  perform set_config('kayfabb.staff_writer', '', true);
  perform tests.post(posters[1], th_other, 'On another board.', base - interval '4 hours 40 minutes');
  for i in 1..10 loop
    perform tests.post(posters[i], th, 'Post ' || i, base - interval '4 hours' + i * interval '1 minute');
  end loop;
  -- The first poster again, later: still one name.
  perform tests.post(posters[1], th, 'Post again', base - interval '3 hours');
  perform tests.post(late, th, 'After the end.', base - interval '30 minutes');
  perform pg_temp.end_at(m_posts, 'met', base - interval '1 hour');

  -- ---- Met distinctCharactersOnBoard on the other board: the same rule, a different board ----
  m_distinct := pg_temp.move(dboard, 'Dm Distinct Palace', jsonb_build_object('kind', 'distinctCharactersOnBoard', 'params', jsonb_build_object('board', dboard, 'count', 2)), base - interval '5 hours');
  perform tests.post(posters[3], th_dist, 'Three.', base - interval '4 hours');
  perform tests.post(posters[2], th_dist, 'Two.', base - interval '3 hours 50 minutes');
  perform pg_temp.end_at(m_distinct, 'met', base - interval '2 hours');

  -- ---- Met distinctCharactersOnBoard of 3 with four posters before the end: the demand counted the first three, and a fourth who
  -- posted after it was met but before the tick noticed is not credited. ----
  m_d3 := pg_temp.move(d3board, 'Dm D3 Palace', jsonb_build_object('kind', 'distinctCharactersOnBoard', 'params', jsonb_build_object('board', d3board, 'count', 3)), base - interval '5 hours');
  perform tests.post(posters[10], th_d3, 'First.', base - interval '4 hours');
  perform tests.post(posters[10], th_d3, 'First again.', base - interval '3 hours 55 minutes');
  perform tests.post(posters[9], th_d3, 'Second.', base - interval '3 hours 50 minutes');
  perform tests.post(posters[8], th_d3, 'Third: the demand is met here.', base - interval '3 hours 40 minutes');
  perform tests.post(posters[7], th_d3, 'Fourth, before the tick noticed.', base - interval '3 hours 30 minutes');
  perform pg_temp.end_at(m_d3, 'met', base - interval '2 hours 50 minutes');

  -- ---- Met postsOnBoard of 3 with four posters, across two threads, before the end: the demand counted the first three posts on the board,
  -- and the fourth, posted before the tick noticed, is not credited. ----
  m_p3 := pg_temp.move(p3board, 'Dm P3 Palace', jsonb_build_object('kind', 'postsOnBoard', 'params', jsonb_build_object('board', p3board, 'count', 3)), base - interval '5 hours');
  perform tests.post(posters[3], th_p3b, 'One.', base - interval '4 hours');
  perform tests.post(posters[1], th_p3a, 'Two.', base - interval '3 hours 55 minutes');
  perform pg_temp.same('0057, the day', base - interval '1 day', base);
  perform pg_temp.same('0057, an hour either side of the first end', base - interval '2 hours', base - interval '30 minutes');
  perform pg_temp.same('0057, only the first met move ended in it', base - interval '90 minutes', base - interval '30 minutes');
  perform pg_temp.same('0057, three days', base - interval '3 days', base + interval '1 hour');
end $$;

-- ---- the staff requests waiting: twelve of them, with staffRequests.meetingMost set (4 of them are listed, 12 wait) and with the setting unset (digest_requests' own fallback, 10 of them listed, as system_digest's)
do $$
declare
  th uuid := tests.thread('Dp requests'); who uuid := tests.character(tests.account('dp-rq'), 'Dp Rq Asker'); staffc uuid; opener uuid; r uuid; tn uuid; i integer;
  base timestamptz := '2041-05-01T12:00:00Z'; kept jsonb := (select value from settings where key = 'staffRequests'); d jsonb;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Dp Rq Staff', 'dp-rq-staff', 'persona', now()) returning id into staffc;
  perform set_config('kayfabb.staff_writer', 'on', true);
  opener := tests.post(staffc, th, 'An opening from the persona.', base);
  for i in 1..12 loop
    r := tests.act(who, 'post', th, jsonb_build_object('body', 'Please move this thread ' || i), opener, base + i * interval '1 minute');
    tn := tests.act(staffc, 'post', th, jsonb_build_object('body', 'A turn for request ' || i), r, base + i * interval '1 minute' + interval '30 seconds');
    insert into staff_requests (request_act, thread, asker, staff, turn_act, ruling, office) values (r, th, who, 'dp-rq-staff', tn, 'confer', 'mod');
  end loop;
  perform set_config('kayfabb.staff_writer', '', true);
  insert into settings (key, value) values ('staffRequests', '{"daysMost": 3, "meetingMost": 4}') on conflict (key) do update set value = excluded.value;
  perform pg_temp.same('requests, meetingMost 4', base - interval '1 day', base + interval '1 day');
  perform tests.become_service(); d := system_digest(base - interval '1 day', base + interval '1 day'); perform tests.unbecome();
  perform pg_temp.expect(jsonb_array_length(d -> 'requests') = 4 and (d ->> 'requestsWaiting')::integer = 12, 'meetingMost 4 did not list 4 of 12 waiting requests: ' || left((d -> 'requests')::text, 300));
  delete from settings where key = 'staffRequests';
  perform pg_temp.same('requests, staffRequests unset', base - interval '1 day', base + interval '1 day');
  perform tests.become_service(); d := system_digest(base - interval '1 day', base + interval '1 day'); perform tests.unbecome();
  perform pg_temp.expect(jsonb_array_length(d -> 'requests') = 10 and (d ->> 'requestsWaiting')::integer = 12, 'the unset staffRequests did not fall back to 10 of 12 waiting requests: ' || left((d -> 'requests')::text, 300));
  if kept is not null then insert into settings (key, value) values ('staffRequests', kept) on conflict (key) do update set value = excluded.value; end if;
end $$;

-- ---- 1. what the fixtures covered: each list held rows in at least one window
do $$
declare k text; bad text := '';
begin
  foreach k in array array['threads', 'boards', 'standings', 'moves', 'quotes', 'bossReactions', 'excerpts', 'conversations', 'polls', 'spins', 'plays', 'requests', 'characters', 'standouts rows'] loop
    if coalesce((select n from seen where seen.list = k), 0) = 0 then bad := bad || ' ' || k; end if;
  end loop;
  perform pg_temp.expect(bad = '', 'these lists were empty in every comparison, so the equivalence proves nothing about them:' || bad);
  raise notice 'equivalence: % comparisons; rows by list: %', (select max(windows) from seen), (select string_agg(list || '=' || n, ', ' order by list) from seen);
end $$;

-- ---- 3. a window that does not end after it starts
do $$
declare f text; why text;
begin
  perform tests.become_service();
  foreach f in array array['digest_threads', 'digest_boards', 'digest_standings', 'digest_moves', 'digest_quotes', 'digest_boss_reactions', 'digest_excerpts', 'digest_conversations',
                           'digest_polls_list', 'digest_spins_list', 'digest_plays_list', 'digest_standouts_list', 'digest_requests'] loop
    why := null;
    begin execute format('select %I(%L, %L)', f, '2041-01-01T12:00:00Z'::timestamptz, '2041-01-01T12:00:00Z'::timestamptz); exception when others then why := sqlstate; end;
    perform pg_temp.expect(why = '22023', f || ' took a window that ends where it starts: ' || coalesce(why, 'no error'));
    why := null;
    begin execute format('select %I(%L, %L)', f, null::timestamptz, '2041-01-01T12:00:00Z'::timestamptz); exception when others then why := sqlstate; end;
    perform pg_temp.expect(why = '22023', f || ' took a null start: ' || coalesce(why, 'no error'));
    why := null;
    begin execute format('select %I(%L, %L)', f, '2041-01-02T12:00:00Z'::timestamptz, '2041-01-01T12:00:00Z'::timestamptz); exception when others then why := sqlstate; end;
    perform pg_temp.expect(why = '22023', f || ' took a window that ends before it starts: ' || coalesce(why, 'no error'));
  end loop;
  perform tests.unbecome();
end $$;

-- ---- 4. digest_characters answers only for characters_public
do $$
declare
  pub uuid; hid uuid; gone uuid; staffp uuid; anon uuid; r jsonb; ids uuid[];
begin
  pub := tests.character(tests.account('dp-pub'), 'Dp Public');
  insert into character_profiles (character, pronouns) values (pub, '{"subject": "they", "object": "them", "determiner": "their", "possessive": "theirs", "reflexive": "themself", "plural": true}') on conflict (character) do update set pronouns = excluded.pronouns;
  insert into characters (owner, name) values (tests.account('dp-hid'), 'Dp Hidden') returning id into hid;  -- never debuted: not in characters_public
  gone := tests.character(tests.account('dp-gone'), 'Dp Gone');
  -- a character's rows are append-only and foreign keys point at it; the row is removed with the foreign keys and triggers off for this one statement, to leave an id characters_public has no row for
  perform set_config('session_replication_role', 'replica', true);
  delete from characters where id = gone;
  perform set_config('session_replication_role', 'origin', true);
  insert into characters (name, staff, staff_kind, debuted_at) values ('Dp Persona', 'dp-persona', 'persona', now()) returning id into staffp;
  select id into anon from characters where staff_kind = 'anonymous';
  ids := array[pub, hid, gone, staffp, gen_random_uuid(), pub];
  perform tests.become_service();
  r := digest_characters(ids);
  perform tests.unbecome();
  perform pg_temp.expect(jsonb_typeof(r) = 'array', 'digest_characters is not a list: ' || r::text);
  perform pg_temp.expect((select array_agg((e ->> 'id')::uuid order by (e ->> 'id')::uuid) from jsonb_array_elements(r) e) = (select array_agg(x order by x) from unnest(array[pub, staffp]) x),
    'digest_characters did not answer for exactly the public ids: ' || r::text);
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(r) e where (e ->> 'id')::uuid in (hid, gone)), 'digest_characters named a character that is not public or is gone');
  perform pg_temp.expect((select (e ->> 'name') = 'Dp Public' and e -> 'pronouns' = '{"subject": "they", "object": "them", "determiner": "their", "possessive": "theirs", "reflexive": "themself", "plural": true}'::jsonb and e -> 'staff' = 'false'::jsonb from jsonb_array_elements(r) e where (e ->> 'id')::uuid = pub), 'the public character is not named with its pronouns: ' || r::text);
  perform pg_temp.expect((select e -> 'staff' = 'true'::jsonb from jsonb_array_elements(r) e where (e ->> 'id')::uuid = staffp), 'a persona is not flagged staff: ' || r::text);
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys((select e from jsonb_array_elements(r) e limit 1)) k) = array['fields', 'id', 'name', 'pronouns', 'staff'], 'the fields are not fields, id, name, pronouns, staff');
  -- sorted by id, and the empty ask answers an empty list
  perform pg_temp.expect((select array_agg((e ->> 'id')::uuid) from jsonb_array_elements(r) e) = (select array_agg((e ->> 'id')::uuid order by (e ->> 'id')::uuid) from jsonb_array_elements(r) e), 'digest_characters is not sorted by id');
  perform tests.become_service();
  perform pg_temp.expect(digest_characters('{}') = '[]'::jsonb and digest_characters(null) = '[]'::jsonb, 'an empty or null ask is not an empty list');
  -- the anonymous stand-in is a public character whose staff flag is false, as system_digest says it
  if anon is not null then
    perform pg_temp.expect((select e -> 'staff' = 'false'::jsonb from jsonb_array_elements(digest_characters(array[anon])) e), 'the anonymous stand-in is flagged staff');
  end if;
  perform tests.unbecome();
end $$;

-- ---- 5. the security
do $$
declare
  f text; sig regprocedure; role text; cfg text[]; bad text;
begin
  foreach f in array array['digest_threads(timestamptz,timestamptz)', 'digest_boards(timestamptz,timestamptz)', 'digest_standings(timestamptz,timestamptz)', 'digest_moves(timestamptz,timestamptz)',
      'digest_quotes(timestamptz,timestamptz)', 'digest_boss_reactions(timestamptz,timestamptz)', 'digest_excerpts(timestamptz,timestamptz)', 'digest_conversations(timestamptz,timestamptz)',
      'digest_polls_list(timestamptz,timestamptz)', 'digest_spins_list(timestamptz,timestamptz)', 'digest_plays_list(timestamptz,timestamptz)', 'digest_standouts_list(timestamptz,timestamptz)',
      'digest_requests(timestamptz,timestamptz)', 'digest_characters(uuid[])'] loop
    sig := f::regprocedure;
    select r.rolname, p.proconfig into role, cfg from pg_proc p join pg_roles r on r.oid = p.proowner where p.oid = sig;
    perform pg_temp.expect(role = 'kayfabb_digest', f || ' is not owned by kayfabb_digest');
    perform pg_temp.expect((select prosecdef and provolatile = 's' from pg_proc where oid = sig), f || ' is not security definer and stable');
    perform pg_temp.expect(cfg @> array['search_path=public, pg_temp'] and cfg @> array['jit=off'], f || ' lacks its search path or jit setting: ' || cfg::text);
    foreach role in array array['public', 'anon', 'authenticated'] loop
      perform pg_temp.expect(not has_function_privilege(role, sig, 'execute'), role || ' can execute ' || f);
    end loop;
    perform pg_temp.expect(has_function_privilege('service_role', sig, 'execute'), 'service_role cannot execute ' || f);
  end loop;
  -- system_digest is still there, and still the digest role's own
  perform pg_temp.expect((select r.rolname from pg_proc p join pg_roles r on r.oid = p.proowner where p.oid = 'system_digest(timestamptz, timestamptz)'::regprocedure) = 'kayfabb_digest', 'system_digest is gone or changed owner');
  -- a function owned by the role that reads a private fact is still refused: the parts read what the role may
  perform pg_temp.expect(not has_table_privilege('kayfabb_digest', 'acts', 'select'), 'the digest role reads acts');
end $$;

-- ---- 6. the shape of every part on an empty window (a window before anything happened): the staff meeting reads `list` as an array (or, for the standouts, system_digest's object of six arrays) and counts any other answer as unreadable
do $$
declare
  f text; r jsonb; k text;
begin
  perform tests.become_service();
  foreach f in array array['digest_threads', 'digest_boards', 'digest_standings', 'digest_moves', 'digest_quotes', 'digest_boss_reactions', 'digest_excerpts', 'digest_conversations',
      'digest_polls_list', 'digest_spins_list', 'digest_plays_list', 'digest_standouts_list', 'digest_requests'] loop
    execute format('select %I(%L::timestamptz, %L::timestamptz)', f, '2000-01-01', '2000-01-02') into r;
    perform pg_temp.expect(jsonb_typeof(r) = 'object', f || ' on an empty window does not answer an object: ' || coalesce(r::text, 'null'));
    perform pg_temp.expect(jsonb_typeof(r -> 'named') = 'array', f || ' on an empty window has no array `named`: ' || r::text);
    if f = 'digest_standouts_list' then
      perform pg_temp.expect(jsonb_typeof(r -> 'list') = 'object' and jsonb_typeof(r -> 'list' -> 'days') = 'number', f || ' on an empty window has no object `list` with its days: ' || r::text);
      foreach k in array array['cards', 'received', 'polls', 'ballots', 'spun', 'exchanges'] loop
        perform pg_temp.expect(jsonb_typeof(r -> 'list' -> k) = 'array', f || ' on an empty window: `list.' || k || '` is not an array: ' || r::text);
      end loop;
    else
      perform pg_temp.expect(jsonb_typeof(r -> 'list') = 'array', f || ' on an empty window: `list` is not an array: ' || r::text);
    end if;
  end loop;
  perform tests.unbecome();
end $$;
