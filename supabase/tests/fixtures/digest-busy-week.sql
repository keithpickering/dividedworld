-- The busy week of a busy instance, shared: supabase/tests/0433-digest-sees-the-board-scale.sql includes it (psql's \i, run from the repository root) and
-- tools/measure-digest.mjs loads it, so the test and the measurement read one fixture and cannot drift. It needs what supabase/tests/setup/fixtures.sql
-- gives (tests.thread, tests.account), runs with the triggers off for its own statements, and leaves the temp table `sc` of the counts it made.
-- With `select set_config('kayfabb.digest_day_rows', 'on', false)` before it, the last day (the window of the day) also holds 600 replies that quote earlier ones and 12 more turns of the persona: the parts of
-- supabase/tests/0464-digest-parts-scale.sql and tools/measure-digest.mjs read them. Without it the last day holds no post and no turn, as 0433's test (supabase/tests/0433-digest-sees-the-board-scale.sql) has measured it,
-- whose system_digest is the one statement that reads a window that holds posts and turns whole (it is dropped with the release after the parts').
create temp table sc (k text primary key, v bigint);
grant all on sc to public;
do $$
declare
  until_at timestamptz := '2050-01-08T12:00:00Z'; since_at timestamptz := '2050-01-07T12:00:00Z'; span_at timestamptz := '2050-01-01T12:00:00Z';
  day_rows boolean := coalesce(current_setting('kayfabb.digest_day_rows', true), '') = 'on';
  owners uuid[]; chars uuid[]; t uuid := tests.thread('Dsc busy'); told uuid := tests.thread('Dsc old'); posts uuid[]; po uuid; th uuid; i integer;
begin
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, stack)
  select 'dsk' || g, 'Dsc Kind ' || g, 'sweet', 'common', 'cast', null, '{post}', null, 8 from generate_series(1, 4) g;
  alter table acts disable trigger user; alter table threads disable trigger user;
  owners := array(select tests.account('dsc-owner-' || g) from generate_series(1, 40) g);
  insert into characters (owner, name, created_at, debuted_at) select owners[g % 40 + 1], 'Dsc ' || lpad(g::text, 3, '0'), '2000-01-02', '2000-01-02' from generate_series(1, 200) g;
  chars := array(select id from characters where name like 'Dsc %' order by name);
  -- the week: 60 posts (the first 30 carry a poll) and 6,000 replies in it
  insert into acts (character, kind, thread, payload, seq, created_at)
  select chars[g % 200 + 1], 'post', t, jsonb_build_object('body', 'Post ' || g), 1000 + g, span_at + g * interval '2 hours' from generate_series(1, 60) g;
  posts := array(select id from acts where thread = t and kind = 'post' and seq between 1001 and 1060 order by seq);
  insert into acts (character, kind, thread, payload, seq, created_at)
  select chars[g % 200 + 1], 'post', t, jsonb_build_object('body', 'Reply ' || g), 2000 + g, span_at + (g % 10080) * interval '1 minute' from generate_series(1, 6000) g;
  -- 2,400 plays on the 60 posts (40 each), spread over the week, so about a third are in the window and the rest in the span
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select chars[(g * 7 + n) % 200 + 1], 'card', t, posts[n], jsonb_build_object('card', 'dsk' || (g % 4 + 1), 'message', '', 'config', '{}'::jsonb, 'layer', g), span_at + ((g * 311 + n * 97) % 10080) * interval '1 minute'
  from generate_series(1, 60) n cross join generate_series(1, 40) g;
  -- 30 polls open in the window with 120 voters each; every third is secret
  for i in 1..30 loop
    insert into acts (character, kind, thread, target_act_id, payload, created_at)
    values (chars[i], 'poll', t, posts[i], jsonb_build_object('question', 'Q' || i, 'options', '["a", "b"]'::jsonb, 'pick', 1, 'secret', i % 3 = 0, 'closes_at', until_at + interval '1 day'), since_at - interval '2 hours' + i * interval '1 minute')
    returning id into po;
    insert into acts (character, kind, thread, target_act_id, payload, created_at)
    select chars[v + 1], 'ballot', t, po, '{"picks": [0]}', since_at + v * interval '1 minute' from generate_series(1, 120) v;
    insert into poll_latest_ballots (poll, "character", act, picks, created_at)
    select po, b."character", b.id, b.payload -> 'picks', b.created_at from acts b where b.kind = 'ballot' and b.target_act_id = po;
  end loop;
  -- 20 spun threads in the window and the span
  for i in 1..20 loop
    insert into threads (board, title, origin_act_id, origin_board, created_at, replies) select b.id, 'Dsc spin ' || i, posts[i], b.id, since_at + i * interval '10 minutes', i % 4 from boards b where b.slug = 'general' returning id into th;
    insert into acts (character, kind, thread, target_act_id, payload, seq, created_at) values (chars[i], 'spin', th, posts[i], '{"title": "x", "body": "y"}', 1, since_at + i * interval '10 minutes');
  end loop;
  -- what is older than the span: 8,000 posts, 3,000 plays and 3,000 ballots on an old poll, 300 threads
  insert into acts (character, kind, thread, payload, seq, created_at)
  select chars[g % 200 + 1], 'post', told, jsonb_build_object('body', 'Old ' || g), 100000 + g, until_at - interval '100 days' + g * interval '1 minute' from generate_series(1, 8000) g;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select chars[g % 200 + 1], 'card', told, (select id from acts where thread = told and seq = 100001), jsonb_build_object('card', 'dsk1', 'message', '', 'config', '{}'::jsonb, 'layer', g), until_at - interval '90 days' + g * interval '1 minute' from generate_series(1, 3000) g;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  values (chars[1], 'poll', told, (select id from acts where thread = told and seq = 100002), jsonb_build_object('question', 'Old', 'options', '["a", "b"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', until_at - interval '80 days'), until_at - interval '81 days')
  returning id into po;
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select chars[g % 200 + 1], 'ballot', told, po, '{"picks": [0]}', until_at - interval '81 days' + g * interval '1 second' from generate_series(1, 3000) g;
  -- and 3,000 older polls (a busy instance's history), which a read of every poll would find
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select chars[g % 200 + 1], 'poll', told, (select id from acts where thread = told and seq = 100003 + g % 100), jsonb_build_object('question', 'Older', 'options', '["a", "b"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', until_at - interval '80 days'), until_at - interval '85 days' + g * interval '1 minute' from generate_series(1, 3000) g;
  insert into threads (board, title, origin_act_id, origin_board, created_at) select b.id, 'Dsc old spin ' || g, posts[1 + g % 60], b.id, until_at - interval '60 days' + g * interval '1 minute' from boards b cross join generate_series(1, 300) g where b.slug = 'general';
  -- (with digest_day_rows) 600 replies in the last day, each quoting one of the week's first 600 replies (a post's target_act_id is the post it quotes): the window of the day holds posts to rank, to quote and to excerpt, as the week does
  insert into acts (character, kind, thread, target_act_id, payload, seq, created_at)
  select chars[g % 200 + 1], 'post', t, (select q.id from acts q where q.thread = t and q.seq = 2000 + g), jsonb_build_object('body', 'Day reply ' || g), 30000 + g, since_at + g * interval '2 minutes' from generate_series(1, 600) g where day_rows;
  -- 70 turns of a persona, or 82 with digest_day_rows (one every two hours from the start of the week, each answering three of the week's first replies, the first quoted): 71 in the days before the last day and 11 in it with digest_day_rows, none in it without. The exchanges' standouts and the conversations read them
  insert into characters (name, staff, staff_kind, debuted_at) values ('Dsc Mod', 'dsc-mod', 'persona', '2000-01-02');
  insert into staff_sessions (day, staff, starts_at, ends_at) select (span_at + g * interval '1 day')::date, 'dsc-mod', (span_at + g * interval '1 day')::date, (span_at + g * interval '1 day')::date + 1 from generate_series(-1, 7) g;
  insert into acts (character, kind, thread, payload, seq, created_at)
  select (select id from characters where staff = 'dsc-mod'), 'post', t, jsonb_build_object('body', 'Turn ' || g), 20000 + g, span_at + g * interval '2 hours' from generate_series(1, case when day_rows then 82 else 70 end) g;
  insert into pool_turns (day, staff, session, thread, post_act, quoting, at)
  select (p.created_at at time zone 'UTC')::date, 'dsc-mod', (select s.id from staff_sessions s where s.day = (p.created_at at time zone 'UTC')::date and s.staff = 'dsc-mod'), t, p.id,
         (select r.id from acts r where r.thread = t and r.seq = 2000 + 3 * (p.seq - 20000)), p.created_at
  from acts p where p.thread = t and p.seq between 20001 and 20082;
  insert into pool_answered (reply, turn)
  select r.id, pt.id from pool_turns pt join acts p on p.id = pt.post_act cross join generate_series(0, 2) k join acts r on r.thread = t and r.seq = 2000 + 3 * (p.seq - 20000) + k;
  alter table acts enable trigger user; alter table threads enable trigger user;
  update threads x set next_seq = coalesce((select max(a.seq) from acts a where a.thread = x.id), 0) + 1 where x.id in (t, told);
  insert into play_post select r.* from acts x cross join lateral play_row(x.id) r where x.kind in ('card', 'set') and x.target_act_id is not null and x.thread in (t, told);
  update play_post set drawn = (extract(epoch from played_at)::bigint % 29)::integer where post = any (posts);
  analyze acts; analyze play_post; analyze threads; analyze poll_latest_ballots; analyze pool_turns; analyze pool_answered; analyze characters;
  insert into settings (key, value) values ('digestExcerptChars', '30'), ('digestExcerpts', '8'), ('digestThreads', '5'), ('digestConversations', '6'),
    ('digestPolls', '5'), ('digestSpins', '5'), ('digestPlays', '5'), ('digestStandoutDays', '7') on conflict (key) do update set value = excluded.value;
  insert into sc values ('cards', (select count(*) from acts where kind = 'card' and created_at >= span_at and created_at < until_at)),
                        ('ballots', (select count(*) from acts where kind = 'ballot' and created_at >= span_at and created_at < until_at)),
                        ('polls_all', (select count(*) from acts where kind = 'poll' and created_at >= until_at - interval '16 days')),
                        ('plays_window', (select count(*) from play_post where played_at >= since_at and played_at < until_at)),
                        ('play_post', (select count(*) from play_post)), ('threads', (select count(*) from threads)),
                        ('threads_window', (select count(*) from threads where created_at >= since_at and created_at < until_at)),
                        ('posts_board', (select count(*) from acts where kind = 'post' and created_at >= until_at - interval '21 days' and created_at < until_at)),
                        ('posts_window', (select count(*) from acts where kind = 'post' and created_at >= since_at and created_at < until_at)),
                        ('turns', (select count(*) from pool_turns where at >= span_at and at < until_at)),
                        ('answered', (select count(*) from pool_answered where turn in (select id from pool_turns where at >= span_at and at < until_at)));
  if (select v from sc where k = 'cards') < 2400 or (select v from sc where k = 'ballots') < 3600 then raise exception 'the fixture is not a busy week'; end if;
end $$;
