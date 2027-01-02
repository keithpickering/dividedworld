-- A player's own reads keep to the stretch they held a mask for (0517; docs/plans/2026-12-21-the-pound-plan.md, Task 3). Every read the migration replaces is read here
-- with rows on each side of a move and at its very moment, by the old player, the new one and a third. The laid test (0516-reads-by-stretch.acceptance.sql) covers a few.
--
-- The rows are planted as a replica, so that each can be dated and shaped as its read wants without the game's writers. All are written after the moves, many dated before them.
--   Bs M  A's until T (a day ago), B's from T.        Bs N  A's, never moved.        Bs W  A's, B's from U (two days before T), A's again from T.
--   Bs K  B's, never moved.                           Bs H  C's.
-- Where a read's moment is one row of several, the others are dated to when somebody else held the mask.

create temp table bs_want (read text, who text, key text);
create temp table bs_read (read text, n integer, sql text);
create temp table bs_who (name text, account uuid);
create temp table bs_mask (name text, id uuid);
create temp sequence bs_seq start 1000;

create function pg_temp.thread(title text, next_seq integer default 3) returns uuid language sql as $$
  insert into threads (board, origin_board, title, next_seq, last_at) select b.id, b.id, title, next_seq, now() from boards b where b.slug = 'general' returning id $$;
create function pg_temp.act(by_character uuid, kind text, at timestamptz, payload jsonb default '{}', target uuid default null, in_thread uuid default null, seq integer default null) returns uuid language sql as $$
  insert into acts (character, kind, thread, payload, target_act_id, created_at, seq)
  values (by_character, kind, coalesce(in_thread, (select t.id from threads t where t.title = 'Bs')), payload, target, at, case when kind is distinct from 'edit' then coalesce(seq, nextval('pg_temp.bs_seq')::integer) end) returning id $$;
create function pg_temp.ended(play uuid, moment timestamptz default now()) returns uuid language sql as $$ select pg_temp.act(null, 'card_end', moment, '{"by": "admin", "why": "reversed"}', play) $$;
create function pg_temp.want(read text, who text, key text) returns void language sql as $$ insert into bs_want values (read, who, key) $$;
-- A lockedOut spring, as a play writes one, of a card its setter set face down at `set_at`.
create function pg_temp.spring(by_character uuid, locks uuid, at timestamptz, target uuid, set_at timestamptz) returns uuid language sql as $$
  select pg_temp.act(by_character, 'spring', at, jsonb_build_object('card', 'sweetie', 'trigger', 'cast', 'did', 'lockedOut', 'set', pg_temp.act(by_character, 'set', set_at, '{}', target), 'locks', locks, 'until', at), target) $$;
create function pg_temp.infraction(mask uuid, about uuid, at timestamptz, fall_for uuid default null) returns uuid language sql as $$
  select pg_temp.act(null, 'infraction', at, jsonb_build_object('character', mask, 'band', 'minor', 'points', 2, 'rule_number', null, 'board', gen_random_uuid(), 'about_act', about,
    'visit_act', null, 'staff', 'st-mod', 'expires_at', at + interval '14 days') || case when fall_for is null then '{}'::jsonb else jsonb_build_object('fall_for', fall_for, 'fall_play', gen_random_uuid()) end) $$;
create function pg_temp.settlement(applied timestamptz) returns bigint language sql as $$
  insert into settlements (id, starts_at, ends_at, season, applied_at) overriding system value
  select n, timestamptz '2001-01-01' + n * interval '1 day', timestamptz '2001-01-01' + (n + 1) * interval '1 day', (select min(id) from seasons), applied
  from (select nextval('pg_temp.bs_seq') as n) x returning id $$;

do $$
declare
  a uuid := tests.account('bs-a'); b uuid := tests.account('bs-b'); c uuid := tests.account('bs-c');
  cut timestamptz := now() - interval '1 day';
  u timestamptz := now() - interval '3 days';
  base timestamptz := now() - interval '10 days';
  day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  step interval;
  m uuid; n uuid; w uuid; k uuid; h uuid; r uuid; r2 uuid; cause uuid;
  row record;
  at timestamptz; off timestamptz; who text; mask uuid; t uuid; p uuid; q uuid; x uuid; y uuid; s bigint; board uuid; belt text; v_reader text;
begin
  step := (now() - day_start) / 8;
  perform pg_temp.thread('Bs');
  board := (select id from boards where slug = 'general');
  m := tests.character(a, 'Bs M', 'alpha', base);
  n := tests.character(a, 'Bs N', 'alpha', base);
  w := tests.character(a, 'Bs W', 'alpha', base);
  r := tests.character(a, 'Bs R', 'alpha', base);
  r2 := tests.character(a, 'Bs R Back', 'alpha', base);
  k := tests.character(b, 'Bs K', 'alpha', base);
  h := tests.character(c, 'Bs H', 'alpha', base);
  insert into bs_who values ('a', a), ('b', b), ('c', c);
  insert into bs_mask values ('m', m), ('n', n), ('w', w), ('k', k), ('h', h), ('r', r), ('r2', r2);
  insert into trophy_kinds (key, name, belt) values ('bs-pet', 'Bs Pet', false);

  cause := pg_temp.act(h, 'post', base, '{"body": "cause"}');
  perform move_mask(m, b, cause, cut);
  perform move_mask(w, b, cause, u);
  perform move_mask(w, a, cause, cut);
  perform move_mask(r, b, cause, day_start + 4 * step);
  perform move_mask(r2, b, cause, day_start + 2 * step);
  perform move_mask(r2, a, cause, day_start + 4 * step);

  perform set_config('session_replication_role', 'replica', true);

  -- ---- One row of every read for each (mask, moment), and who it is for. ----
  for row in select * from (values
      (m, cut - interval '2 hours', 'a'), (m, cut, 'b'), (m, cut + interval '2 hours', 'b'),
      (n, cut, 'a'),
      (w, u - interval '1 hour', 'a'), (w, u, 'b'), (w, cut - interval '1 hour', 'b'), (w, cut, 'a')) v(mask, at, who)
  loop
    mask := row.mask; at := row.at; who := row.who;
    -- A moment at which the other player held the mask.
    off := case when mask = w then case when who = 'a' then cut - interval '1 day' else cut + interval '3 hours' end
                when at < cut then cut + interval '3 hours' else cut - interval '3 hours' end;

    insert into class_history (character, class_key, started_at) values (mask, 'beta', at);
    perform pg_temp.want('class_history', who, concat_ws(' ', mask, at));

    p := pg_temp.act(h, 'poll', off, '{"question": "?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', cause);
    perform pg_temp.want('my_ballots', who, pg_temp.act(mask, 'ballot', at, '{"picks": [0]}', p)::text);
    x := pg_temp.act(mask, 'ballot', off, '{"picks": [0]}', p);
    insert into poll_latest_ballots (poll, "character", act, picks, created_at) values (p, mask, x, '[0]', at);
    perform pg_temp.want('my_latest_ballots', who, x::text);

    p := pg_temp.act(mask, 'poll', off, '{"question": "?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', cause);
    perform pg_temp.want('my_poll_closes', who, pg_temp.act(null, 'poll_close', at, '{"by": "admin"}', p)::text);

    p := pg_temp.act(mask, 'post', at, '{"body": "veiled"}');
    x := pg_temp.act(h, 'card', off, '{"card": "sweetie"}', p);
    insert into post_veils (play, post, veil, author, ends_at, post_kind, post_opens) values (x, p, 'author', mask, now() + interval '1 day', 'post', false);
    perform pg_temp.want('my_veiled_posts', who, p::text);

    p := pg_temp.act(mask, 'post', off, '{"body": "played on"}');
    x := pg_temp.act(h, 'card', at, '{"card": "sweetie"}', p);
    perform pg_temp.want('my_posts_played_on', who, x::text);

    p := pg_temp.act(mask, 'post', off, '{"body": "written on"}');
    x := pg_temp.act(h, 'card', off, '{"card": "sweetie"}', p);
    insert into card_texts (id, play, version, text, created_at) overriding system value values (nextval('pg_temp.bs_seq'), x, p, 'Words.', at);
    perform pg_temp.want('my_posts_written_on', who, x::text);

    x := gen_random_uuid();
    insert into surface_marks (act, play, post, author, character, kind, cells, at) values (x, gen_random_uuid(), cause, h, mask, 'draw', 1, at);
    perform pg_temp.want('my_draws', who, x::text);
    x := gen_random_uuid();
    insert into surface_cuts (wash, draw, took, play, post, washer, drawer, at) values (x, gen_random_uuid(), 1, gen_random_uuid(), cause, h, mask, at);
    perform pg_temp.want('my_draws (cuts)', who, x::text);
    x := gen_random_uuid();
    insert into surface_marks (act, play, post, author, character, kind, cells, at) values (x, gen_random_uuid(), cause, mask, h, 'draw', 1, at);
    perform pg_temp.want('my_walls_drawn_on', who, x::text);

    -- my_cards_ended, a row of each branch. A 'cast' row is the play's moment (its end dated now, after every move); an 'onMine' row is the end's (0545_adoption_files.sql), so those ends are dated at the moment.
    p := pg_temp.act(h, 'post', off, '{"body": "cast on"}');
    x := pg_temp.act(mask, 'card', at, '{"card": "sweetie"}', p);
    perform pg_temp.ended(x);
    perform pg_temp.want('my_cards_ended (cast)', who, x::text);
    p := pg_temp.act(mask, 'post', off, '{"body": "on my post"}');
    x := pg_temp.act(h, 'card', at, '{"card": "sweetie"}', p);
    perform pg_temp.ended(x, at);
    perform pg_temp.want('my_cards_ended (my post)', who, x::text);
    x := pg_temp.act(h, 'card', at, '{"card": "sweetie", "reach": "character"}', cause);
    insert into play_reach (play, reach, character, ends_at, started_at) values (x, 'character', mask, now(), at);
    perform pg_temp.ended(x, at);
    perform pg_temp.want('my_cards_ended (my character)', who, x::text);
    t := pg_temp.thread('Bs reach', 2);
    perform pg_temp.act(mask, 'post', off, '{"body": "opener"}', null, t, 1);
    x := pg_temp.act(h, 'card', at, '{"card": "sweetie", "reach": "thread"}', cause);
    insert into play_reach (play, reach, thread, ends_at, started_at) values (x, 'thread', t, now(), at);
    perform pg_temp.ended(x, at);
    perform pg_temp.want('my_cards_ended (my thread)', who, x::text);
    -- A lockout is the setter's by when the trap was set, whoever holds the mask when it springs, and the locked mask's by when it sprang.
    x := pg_temp.spring(mask, h, off, cause, at);
    perform pg_temp.ended(x);
    perform pg_temp.want('my_cards_ended (my lockout)', who, x::text);
    x := pg_temp.spring(h, mask, at, cause, off);
    perform pg_temp.ended(x, at);
    perform pg_temp.want('my_cards_ended (locked out)', who, x::text);

    t := pg_temp.thread('Bs moved', 2);
    perform pg_temp.act(mask, 'post', off, '{"body": "opener"}', null, t, 1);
    x := pg_temp.act(h, 'move', at, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('board', board)), null, t, 2);
    insert into thread_departures (act, thread, from_board, left_at) values (x, t, board, off);
    perform pg_temp.want('my_threads_moved', who, x::text);

    x := pg_temp.act(h, 'move', at, jsonb_build_object('kind', 'conferGroup', 'params', jsonb_build_object('character', mask, 'group', 'bs')));
    perform pg_temp.want('my_group_moves', who, x::text);

    p := pg_temp.infraction(h, cause, off);
    perform pg_temp.want('my_appeals', who, pg_temp.act(mask, 'appeal', at, '{"plea": "No."}', p)::text);
    p := pg_temp.act(h, 'post', off, '{"body": "reported"}');
    perform pg_temp.want('my_reports', who, pg_temp.act(mask, 'report', at, '{"reason": "r"}', p)::text);

    x := pg_temp.infraction(mask, cause, at);
    perform pg_temp.want('my_infractions', who, x::text);
    p := pg_temp.act(h, 'post', off, '{"body": "fall"}');
    x := pg_temp.infraction(h, p, at, mask);
    perform pg_temp.want('my_falls_taken', who, x::text);

    x := pg_temp.act(null, 'ban', at, jsonb_build_object('character', mask, 'days', 1, 'until', at + interval '1 day', 'season', 1, 'infraction_act', cause));
    perform pg_temp.want('my_bans', who, x::text);
    -- A duel's ban: its settlement's applied_at is the moment, the ban and the play are dated to the other side.
    y := pg_temp.act(h, 'card', off, '{"card": "sweetie"}', cause);
    s := pg_temp.settlement(at);
    x := pg_temp.act(null, 'ban', off, jsonb_build_object('character', mask, 'days', 1, 'until', at + interval '1 day', 'season', 1, 'play_act', y,
           'duel', jsonb_build_object('card', 'sweetie', 'caster', mask, 'target', h, 'caster_amount', 1, 'target_amount', 2)));
    insert into duel_sides (play, "character", opens, closes) values (y, mask, base, at + interval '1 day'), (y, h, base, at + interval '1 day');
    insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban) values (s, y, mask, h, 1, 2, x);
    perform pg_temp.want('my_bans (duel)', who, x::text);
    perform pg_temp.want('my_duels', who, y::text);

    x := pg_temp.act(h, 'card', at, '{"card": "sweetie"}', cause);
    insert into scored_as (settlement, "character", class_key, play) values (pg_temp.settlement(off), mask, 'alpha', x);
    perform pg_temp.want('my_scored_as', who, x::text);

    -- A thread the mask opened, with a post by C's after it.
    t := pg_temp.thread('Bs followed');
    perform pg_temp.act(mask, 'post', at, '{"body": "opener"}', null, t, 1);
    perform pg_temp.act(h, 'post', now(), '{"body": "reply"}', null, t, 2);
    perform pg_temp.want('my_followed_threads', who, t || ' 1');
    perform pg_temp.want('following_thread', who, t::text);

    p := pg_temp.act(h, 'move', off, '{"kind": "bsSorry", "params": {}}');
    insert into apologies (id, move_act, apology_act, "character", state, created_at) overriding system value values (nextval('pg_temp.bs_seq'), p, gen_random_uuid(), mask, 'pending', at);
    perform pg_temp.want('my_apologies', who, p::text);

    -- The hidden version is an edit; its post is dated to the other side, and so is the decision.
    p := pg_temp.act(mask, 'post', off, '{"body": "first"}');
    x := pg_temp.act(mask, 'edit', at, '{"body": "second"}', p);
    insert into conduct_decisions (id, version_act, post, admin, outcome, at) overriding system value values (nextval('pg_temp.bs_seq'), x, p, a, 'hideUntilEdited', off);
    perform pg_temp.want('my_hidden_version', who, p::text);
    perform pg_temp.want('my_conduct_log', who, x::text);

    -- Cosmetics: an award, a reversal, a belt lost to C's and a belt that came back when C's was reversed.
    insert into trophy_awards (trophy, character, by, at) values ('bs-pet', mask, 'admin', at) returning id into x;
    perform pg_temp.want('cosmetic_log_rows (awarded)', who, x::text);
    insert into trophy_awards (trophy, character, by, at) values ('bs-pet', mask, 'admin', off) returning id into x;
    insert into trophy_reversals (award, at, by) values (x, at, a);
    perform pg_temp.want('cosmetic_log_rows (reversed)', who, x::text);
    insert into trophy_kinds (key, name, belt) values ('bs-lost-' || nextval('pg_temp.bs_seq'), 'Bs Belt', true) returning key into belt;
    insert into trophy_awards (trophy, character, by, at) values (belt, mask, 'admin', base);
    insert into trophy_awards (trophy, character, by, at) values (belt, h, 'admin', at) returning id into x;
    perform pg_temp.want('cosmetic_log_rows (lost)', who, x::text);
    insert into trophy_kinds (key, name, belt) values ('bs-back-' || nextval('pg_temp.bs_seq'), 'Bs Belt Back', true) returning key into belt;
    insert into trophy_awards (trophy, character, by, at) values (belt, mask, 'admin', base);
    insert into trophy_awards (trophy, character, by, at) values (belt, h, 'admin', base + interval '1 hour') returning id into x;
    insert into trophy_reversals (award, at, by) values (x, at, a);
    perform pg_temp.want('cosmetic_log_rows (beltBack)', who, x::text);
  end loop;

  -- ---- "Not mine" is asked at the row's moment. Bs M acts before T, at T and after, on things of Bs N (A's) and of Bs K (B's): what M did while the reader held it stays the
  -- reader's own though M has moved (A, before T), and what M did while somebody else held it is somebody else's though the reader holds M now (B, before T). ----
  for row in select * from (values (cut - interval '2 hours', 'a'), (cut, 'b'), (cut + interval '2 hours', 'b')) v(at, held) loop
    for mask, v_reader in select v.mask, v.who from (values (n, 'a'), (k, 'b')) v(mask, who) loop
      at := row.at;
      -- Nobody is shown it as another's where the reader held M then.
      who := case when row.held = v_reader then null else v_reader end;

      p := pg_temp.act(mask, 'post', base, '{"body": "mine"}');
      x := pg_temp.act(m, 'card', at, '{"card": "sweetie"}', p);
      perform pg_temp.ended(x);
      perform pg_temp.want('my_posts_played_on, not mine', who, x::text);
      perform pg_temp.want('my_cards_ended (my post), not mine', who, x::text);
      x := pg_temp.act(m, 'card', at, '{"card": "sweetie", "reach": "character"}', cause);
      insert into play_reach (play, reach, character, ends_at, started_at) values (x, 'character', mask, now(), at);
      perform pg_temp.ended(x);
      perform pg_temp.want('my_cards_ended (my character), not mine', who, x::text);
      t := pg_temp.thread('Bs reach mine', 2);
      perform pg_temp.act(mask, 'post', base, '{"body": "opener"}', null, t, 1);
      x := pg_temp.act(m, 'card', at, '{"card": "sweetie", "reach": "thread"}', cause);
      insert into play_reach (play, reach, thread, ends_at, started_at) values (x, 'thread', t, now(), at);
      perform pg_temp.ended(x);
      perform pg_temp.want('my_cards_ended (my thread), not mine', who, x::text);
      x := pg_temp.spring(m, mask, now(), cause, at);
      perform pg_temp.ended(x);
      perform pg_temp.want('my_cards_ended (locked out), not mine', who, x::text);
      -- A trap that locks the very mask that set it: B's log says so where A set it, and once, as the setter's own, where B did.
      if mask = k then
        x := pg_temp.spring(m, m, now(), cause, at);
        perform pg_temp.ended(x);
        perform pg_temp.want('my_cards_ended (own trap)', row.held, 'cast ' || x);
        if row.held = 'a' then perform pg_temp.want('my_cards_ended (own trap)', 'b', 'onMine ' || x); end if;
      end if;

      x := gen_random_uuid();
      insert into surface_cuts (wash, draw, took, play, post, washer, drawer, at) values (x, gen_random_uuid(), 1, gen_random_uuid(), cause, m, mask, at);
      perform pg_temp.want('my_draws (cuts), not mine', who, x::text);
      x := gen_random_uuid();
      insert into surface_marks (act, play, post, author, character, kind, cells, at) values (x, gen_random_uuid(), cause, mask, m, 'draw', 1, at);
      perform pg_temp.want('my_walls_drawn_on, not mine', who, x::text);

      t := pg_temp.thread('Bs followed mine');
      perform pg_temp.act(mask, 'post', base, '{"body": "opener"}', null, t, 1);
      perform pg_temp.act(m, 'post', at, '{"body": "reply"}', null, t, 2);
      perform pg_temp.want('my_followed_threads, not mine', who, t || ' 1');

      -- With C's reply before M's, the thread is followed either way, and the count of new posts leaves M's out where it was the reader's own.
      t := pg_temp.thread('Bs followed counted', 4);
      perform pg_temp.act(mask, 'post', base, '{"body": "opener"}', null, t, 1);
      perform pg_temp.act(h, 'post', base, '{"body": "reply"}', null, t, 2);
      perform pg_temp.act(m, 'post', at, '{"body": "reply"}', null, t, 3);
      perform pg_temp.want('my_followed_threads, counted', v_reader, t || case when row.held = v_reader then ' 1' else ' 2' end);
    end loop;
  end loop;
  perform set_config('session_replication_role', 'origin', true);
  -- The triggers that keep `landed` (0685) did not run for rows planted as a replica, so it is filled from its definition; the views read it from 0690.
  insert into landed select l.* from landed_refs() r cross join lateral landed_rows(r.what, r.ref) l on conflict do nothing;
end $$;

-- ---- Each read: $1 is the masks asked about, $2 every row planted for that read. Read in this order, the views before log_page, which reads them. ----
insert into bs_read (n, read, sql) values
  (1, 'class_history', 'select concat_ws('' '', "character", started_at) from class_history where "character" = any($1) and class_key = ''beta'''),
  (2, 'my_ballots', 'select act::text from my_ballots where "character" = any($1) and act::text = any($2)'),
  (3, 'my_latest_ballots', 'select act::text from my_latest_ballots where "character" = any($1)'),
  (4, 'my_poll_closes', 'select act::text from my_poll_closes where "character" = any($1)'),
  (5, 'my_veiled_posts', 'select post::text from my_veiled_posts where "character" = any($1)'),
  (6, 'my_posts_played_on', 'select play::text from my_posts_played_on where target_character = any($1) and play::text = any($2)'),
  (7, 'my_posts_written_on', 'select play::text from my_posts_written_on where play::text = any($2)'),
  (8, 'my_draws', 'select act::text from my_draws where mine = any($1) and kind = ''draw'' and act::text = any($2)'),
  (9, 'my_draws (cuts)', 'select act::text from my_draws where mine = any($1) and kind = ''cut'' and act::text = any($2)'),
  (10, 'my_walls_drawn_on', 'select act::text from my_walls_drawn_on where mine = any($1) and act::text = any($2)'),
  (11, 'my_cards_ended (cast)', 'select play::text from my_cards_ended where "character" = any($1) and side = ''cast'' and play::text = any($2)'),
  (12, 'my_cards_ended (my post)', 'select play::text from my_cards_ended where "character" = any($1) and side = ''onMine'' and play::text = any($2)'),
  (13, 'my_cards_ended (my character)', 'select play::text from my_cards_ended where "character" = any($1) and side = ''onMine'' and play::text = any($2)'),
  (14, 'my_cards_ended (my thread)', 'select play::text from my_cards_ended where "character" = any($1) and side = ''onMine'' and play::text = any($2)'),
  (15, 'my_cards_ended (my lockout)', 'select play::text from my_cards_ended where "character" = any($1) and side = ''cast'' and play::text = any($2)'),
  (16, 'my_cards_ended (locked out)', 'select play::text from my_cards_ended where "character" = any($1) and side = ''onMine'' and play::text = any($2)'),
  (17, 'my_threads_moved', 'select move::text from my_threads_moved where "character" = any($1)'),
  (18, 'my_group_moves', 'select move::text from my_group_moves where "character" = any($1)'),
  (19, 'my_appeals', 'select appeal::text from my_appeals where "character" = any($1)'),
  (20, 'my_reports', 'select report::text from my_reports where "character" = any($1)'),
  (21, 'my_infractions', 'select infraction::text from my_infractions where "character" = any($1)'),
  (22, 'my_falls_taken', 'select infraction::text from my_falls_taken where "character" = any($1)'),
  (23, 'my_bans', 'select ban::text from my_bans where "character" = any($1) and ban::text = any($2)'),
  (24, 'my_bans (duel)', 'select ban::text from my_bans where "character" = any($1) and ban::text = any($2)'),
  (25, 'my_duels', 'select play::text from my_duels where "character" = any($1)'),
  (26, 'my_scored_as', 'select play::text from my_scored_as where "character" = any($1)'),
  (27, 'my_followed_threads', 'select concat_ws('' '', thread, new_posts) from my_followed_threads where thread::text in (select split_part(k, '' '', 1) from unnest($2) k)'),
  (28, 'following_thread', 'select t from unnest($2) t where following_thread(t::uuid)'),
  (29, 'my_apologies', 'select x.move_act::text from unnest($1) m, my_apologies(m) x'),
  (30, 'my_hidden_version', 'select p from unnest($2) p where my_hidden_version(p::uuid) is not null'),
  (31, 'my_conduct_log', 'select version_act::text from my_conduct_log(500) where version_act::text = any($2)'),
  (32, 'cosmetic_log_rows (awarded)', 'select id from cosmetic_log_rows(null, 1000) where kind = ''awarded'' and "character" = any($1) and id = any($2)'),
  (33, 'cosmetic_log_rows (reversed)', 'select id from cosmetic_log_rows(null, 1000) where kind = ''reversed'' and "character" = any($1)'),
  (34, 'cosmetic_log_rows (lost)', 'select id from cosmetic_log_rows(null, 1000) where kind = ''lost'' and "character" = any($1) and id = any($2)'),
  (35, 'cosmetic_log_rows (beltBack)', 'select id from cosmetic_log_rows(null, 1000) where kind = ''beltBack'' and "character" = any($1)'),
  (36, 'my_posts_played_on, not mine', 'select play::text from my_posts_played_on where target_character = any($1) and play::text = any($2)'),
  (37, 'my_cards_ended (my post), not mine', 'select play::text from my_cards_ended where side = ''onMine'' and play::text = any($2)'),
  (38, 'my_cards_ended (my character), not mine', 'select play::text from my_cards_ended where side = ''onMine'' and play::text = any($2)'),
  (39, 'my_cards_ended (my thread), not mine', 'select play::text from my_cards_ended where side = ''onMine'' and play::text = any($2)'),
  (40, 'my_cards_ended (locked out), not mine', 'select play::text from my_cards_ended where side = ''onMine'' and play::text = any($2)'),
  (41, 'my_draws (cuts), not mine', 'select act::text from my_draws where kind = ''cut'' and act::text = any($2)'),
  (42, 'my_walls_drawn_on, not mine', 'select act::text from my_walls_drawn_on where act::text = any($2)'),
  (43, 'my_followed_threads, not mine', 'select concat_ws('' '', thread, new_posts) from my_followed_threads where thread::text in (select split_part(k, '' '', 1) from unnest($2) k)'),
  (44, 'my_followed_threads, counted', 'select concat_ws('' '', thread, new_posts) from my_followed_threads where thread::text in (select split_part(k, '' '', 1) from unnest($2) k)'),
  (45, 'my_cards_ended (own trap)', 'select concat_ws('' '', side, play) from my_cards_ended where concat_ws('' '', side, play) = any($2)');

do $$
declare row record; person record; masks uuid[]; keys text[]; want text; got text; said text;
begin
  select array_agg(id) into masks from bs_mask where name in ('m', 'n', 'w', 'k');
  for row in select * from bs_read order by n loop
    select array_agg(key) into keys from bs_want where read = row.read;
    if keys is null then raise exception '%: no rows were planted', row.read; end if;
    for person in select * from bs_who order by name loop
      select coalesce(string_agg(key, ',' order by key), '') into want from bs_want where read = row.read and who = person.name;
      perform tests.become(person.account);
      execute format('select coalesce(string_agg(x, '','' order by x), '''') from (%s) q(x)', row.sql) into got using masks, keys;
      perform tests.unbecome();
      if got is distinct from want then
        raise exception '% as %: read [%], wanted [%]; planted %', row.read, upper(person.name), got, want,
          (select string_agg(coalesce(who, '-') || '=' || key, ' ' order by ctid) from bs_want where read = row.read);
      end if;
    end loop;
  end loop;
end $$;

-- ---- my_reports_left: today's reports, by the stretch. Bs R moves once today, Bs R Back away and back; Bs N never. Each instance's limit is three a day. ----
do $$
declare
  day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  step interval; r uuid; r2 uuid; n uuid; post uuid; got text; at timestamptz; mask uuid; person record;
begin
  step := (now() - day_start) / 8;
  select id into r from bs_mask where name = 'r';
  select id into r2 from bs_mask where name = 'r2';
  select id into n from bs_mask where name = 'n';
  perform set_config('session_replication_role', 'replica', true);
  post := (select id from acts where payload ->> 'body' = 'cause');
  for mask, at in values
    -- Bs R: one while A held it, one at the move and one after, both B's.
    (r, day_start + 3 * step), (r, day_start + 4 * step), (r, day_start + 5 * step),
    -- Bs R Back: A's, then one at the move to B, then one at the move back to A.
    (r2, day_start + step), (r2, day_start + 2 * step), (r2, day_start + 4 * step),
    (n, day_start + step)
  loop
    perform pg_temp.act(mask, 'report', at, '{"reason": "today"}', post);
  end loop;
  perform set_config('session_replication_role', 'origin', true);
  for person in select * from bs_who order by name loop
    perform tests.become(person.account);
    select coalesce(string_agg(x.name || '=' || l."left", ' ' order by x.name), '') into got
      from my_reports_left l join characters_public x on x.id = l."character" where l."character" in (r, r2, n);
    perform tests.unbecome();
    if got is distinct from (case person.name when 'a' then 'Bs N=2 Bs R Back=1' when 'b' then 'Bs R=1' else '' end) then
      raise exception 'my_reports_left as %: %', upper(person.name), got;
    end if;
  end loop;
end $$;

-- ---- my_alerts_unread counts the threads its caller follows, by the opening post's stretch, with a newer post by a mask that was not the caller's then. Its own players, so that nothing else counts. ----
do $$
declare
  a uuid := tests.account('bsu-a'); b uuid := tests.account('bsu-b'); c uuid := tests.account('bsu-c');
  cut timestamptz := now() - interval '1 day';
  base timestamptz := now() - interval '10 days';
  m uuid; k uuid; n uuid; h uuid; t uuid; got integer; want integer; person uuid; who text; at timestamptz;
begin
  m := tests.character(a, 'Bsu M', 'alpha', base);
  n := tests.character(a, 'Bsu N', 'alpha', base);
  k := tests.character(b, 'Bsu K', 'alpha', base);
  h := tests.character(c, 'Bsu H', 'alpha', base);
  perform move_mask(m, b, (select id from acts where payload ->> 'body' = 'cause'), cut);
  perform set_config('session_replication_role', 'replica', true);
  -- M opened one before T (A's) and two from T on (B's), each replied to by C's.
  foreach at in array array[cut - interval '2 hours', cut, cut + interval '2 hours'] loop
    t := pg_temp.thread('Bsu followed');
    perform pg_temp.act(m, 'post', at, '{"body": "opener"}', null, t, 1);
    perform pg_temp.act(h, 'post', now(), '{"body": "reply"}', null, t, 2);
  end loop;
  perform set_config('session_replication_role', 'origin', true);
  foreach person in array array[a, b, c] loop
    want := case person when a then 1 when b then 2 else 0 end;
    perform tests.become(person);
    got := my_alerts_unread();
    perform tests.unbecome();
    if got is distinct from want then raise exception 'my_alerts_unread as %: % followed threads, wanted %', case person when a then 'A' when b then 'B' else 'C' end, got, want; end if;
  end loop;

  -- Threads of N (A's) and K (B's) whose only reply is M's: unread where somebody else held M when it replied. M replies before T, at T and after it, in one thread of each.
  perform set_config('session_replication_role', 'replica', true);
  foreach at in array array[cut - interval '2 hours', cut, cut + interval '2 hours'] loop
    for person, who in values (n, 'n'), (k, 'k') loop
      t := pg_temp.thread('Bsu not mine');
      perform pg_temp.act(person, 'post', base, '{"body": "opener"}', null, t, 1);
      perform pg_temp.act(m, 'post', at, '{"body": "reply"}', null, t, 2);
      -- Newer than the account's mark whatever the reply's date.
      update threads set last_at = now() where id = t;
    end loop;
  end loop;
  perform set_config('session_replication_role', 'origin', true);
  -- A: the one above, and N's threads M replied in at T and after. B: the two above, and K's thread M replied in before T.
  perform tests.become(a);
  got := my_alerts_unread();
  perform tests.unbecome();
  if got is distinct from 3 then raise exception 'my_alerts_unread as A, not mine: %, wanted 3', got; end if;
  perform tests.become(b);
  got := my_alerts_unread();
  perform tests.unbecome();
  if got is distinct from 3 then raise exception 'my_alerts_unread as B, not mine: %, wanted 3', got; end if;
end $$;

-- ---- log_page names in `people` the masks its caller once held, once each, beside those held now. ----
do $$
declare person record; named text; got integer; doc jsonb; quiet uuid;
begin
  -- Bs Q: A's, then B's, with nothing but an infraction from A's time, whose row names no Act's character.
  quiet := tests.character((select account from bs_who where name = 'a'), 'Bs Q', 'alpha', now() - interval '10 days');
  perform move_mask(quiet, (select account from bs_who where name = 'b'), (select id from acts where payload ->> 'body' = 'cause'), now() - interval '1 day');
  perform set_config('session_replication_role', 'replica', true);
  perform pg_temp.infraction(quiet, (select id from acts where payload ->> 'body' = 'cause'), now() - interval '2 days');
  perform set_config('session_replication_role', 'origin', true);
  insert into bs_mask values ('q', quiet);
  for person in select * from bs_who where name in ('a', 'b') order by name loop
    perform tests.become(person.account);
    doc := log_page(null);
    perform tests.unbecome();
    for named in select unnest(array['q', 'm', 'n', 'w']) loop
      select count(*) into got from jsonb_array_elements(doc -> 'people') x where x ->> 'id' = (select id::text from bs_mask where name = named);
      -- A mask held once and not now is named there, once (A: Bs Q and Bs M; B: Bs W). One held now is my_characters' to name, and is never listed twice.
      if (person.name, named) in (('a', 'q'), ('a', 'm'), ('b', 'w')) then
        if got is distinct from 1 then raise exception 'log_page as %: people names Bs % % times, wanted once', upper(person.name), upper(named), got; end if;
      elsif got > 1 then
        raise exception 'log_page as %: people names Bs % % times', upper(person.name), upper(named), got;
      end if;
    end loop;
  end loop;
end $$;

-- ---- my_stretches answers its caller alone, and nobody signed out. ----
do $$
declare person record; got text; want text; said text;
begin
  for person in select * from bs_who order by name loop
    select coalesce(string_agg(concat_ws('/', s."character", s.from_at, s.until), ',' order by s."character", s.from_at), '') into want from stretches_of(person.account) s;
    perform tests.become(person.account);
    select coalesce(string_agg(concat_ws('/', s."character", s.from_at, s.until), ',' order by s."character", s.from_at), '') into got from my_stretches() s;
    perform tests.unbecome();
    if got is distinct from want then raise exception 'my_stretches as %: %, wanted %', upper(person.name), got, want; end if;
  end loop;
  perform set_config('role', 'authenticated', true);
  select count(*)::text into got from my_stretches();
  perform tests.unbecome();
  if got is distinct from '0' then raise exception 'my_stretches signed out: % rows', got; end if;

  if has_function_privilege('anon', 'my_stretches()', 'execute') then raise exception 'anon may execute my_stretches'; end if;
  if not has_function_privilege('authenticated', 'my_stretches()', 'execute') then raise exception 'authenticated may not execute my_stretches'; end if;
  if has_function_privilege('authenticated', 'stretches_of(uuid)', 'execute') then raise exception 'authenticated may execute stretches_of'; end if;
  if has_function_privilege('authenticated', 'held_by(uuid, uuid, timestamptz)', 'execute') then raise exception 'authenticated may execute held_by'; end if;
  perform tests.become_anon();
  begin
    perform * from my_stretches();
    said := 'it answered';
  exception when insufficient_privilege then
    said := null;
  end;
  perform tests.unbecome();
  if said is not null then raise exception 'my_stretches as anon: %', said; end if;
end $$;

-- ---- At some thousands of rows, a player's read begins at their own mask: the plays, ballots and posts of the rest of the instance are not read. ----
-- This holds the reads to the mask's index. It does not see 0517's `is true` removed: at this size the planner still comes in by the mask.
do $$
declare
  p uuid := tests.account('bsp-p'); mine uuid; t uuid; post uuid; x uuid; rows0 bigint; rows1 bigint; seen integer; read text;
begin
  mine := tests.character(p, 'Bsp Mine', 'alpha', now() - interval '40 days');
  perform set_config('session_replication_role', 'replica', true);
  t := pg_temp.thread('Bsp');
  -- 4,000 other masks, each with a post, a ballot, and a play of its own on it that has ended.
  create temp table bsp on commit drop as select gen_random_uuid() as mask, gen_random_uuid() as said, gen_random_uuid() as play, g from generate_series(1, 4000) g;
  insert into character_owners ("character", owner, from_at) select mask, gen_random_uuid(), '-infinity' from bsp;
  insert into acts (id, character, kind, thread, payload, created_at, seq) select said, mask, 'post', t, '{"body": "x"}', now() - g * interval '1 minute', 100000 + g from bsp;
  insert into acts (id, character, kind, thread, payload, target_act_id, created_at, seq) select play, mask, 'card', t, '{"card": "sweetie"}', said, now() - g * interval '1 minute', 200000 + g from bsp;
  insert into acts (character, kind, thread, payload, target_act_id, created_at, seq) select null, 'card_end', t, '{"by": "admin", "why": "reversed"}', play, now(), 300000 + g from bsp;
  insert into acts (character, kind, thread, payload, target_act_id, created_at, seq) select mask, 'ballot', t, '{"picks": [0]}', said, now() - g * interval '1 minute', 400000 + g from bsp;
  insert into acts (character, kind, thread, payload, target_act_id, created_at, seq) select mask, 'appeal', t, '{"plea": "No."}', play, now() - g * interval '1 minute', 500000 + g from bsp;
  post := pg_temp.act(mine, 'post', now() - interval '2 days', '{"body": "mine"}', null, t);
  x := pg_temp.act(mine, 'card', now() - interval '2 days', '{"card": "sweetie"}', post, t);
  perform pg_temp.ended(x);
  perform pg_temp.act(mine, 'ballot', now() - interval '2 days', '{"picks": [0]}', post, t);
  perform pg_temp.act(mine, 'appeal', now() - interval '2 days', '{"plea": "No."}', x, t);
  perform set_config('session_replication_role', 'origin', true);
  insert into landed select l.* from landed_refs() r cross join lateral landed_rows(r.what, r.ref) l on conflict do nothing;
  analyze acts; analyze character_owners; analyze play_reach; analyze landed;

  foreach read in array array['my_cards_ended', 'my_ballots', 'my_appeals'] loop
    select coalesce(sum(entries + fetched), 0) into rows0 from tests.xstats() where rel = 'acts';
    perform tests.become(p);
    execute format('select count(*) from %I', read) into seen;
    perform tests.unbecome();
    select coalesce(sum(entries + fetched), 0) into rows1 from tests.xstats() where rel = 'acts';
    if seen is distinct from 1 then raise exception '% at scale as P: % rows', read, seen; end if;
    if rows1 - rows0 > 200 then raise exception '% at scale as P read % rows of acts for one row of its own', read, rows1 - rows0; end if;
  end loop;
end $$;
