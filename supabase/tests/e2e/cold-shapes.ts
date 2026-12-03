/**
 * The plain and the full fixture of the cold-read tests (docs/plans/2026-12-03-cold-reads-design.md, section 4), written once and shared: the budget test (0028-cold-read-budget.ts) makes them on its own
 * clone, and the same-answer test of a staged page (0040-thread-page-same-across-0467.ts) on a database as the migrations before the staging left it, so both read the same shapes. `run` is the SQL
 * runner of the database to write to: it takes SQL text and answers psql's unaligned output. The rows are written as the SQL suite's own fixtures write them (supabase/tests/setup/fixtures.sql, tests.*).
 */

/** What the plain fixture made: two accounts with a character each, a board of its own with one thread of 33 posts between them, and `newcomer`, an account with no character. */
export interface Plain { board: string; reader: string; other: string; newcomer: string; mine: string; theirs: string; thread: string; }
/** What the full fixture made: `thread` is the spun thread, `origin` the thread its origin post is in, `mine` a character of the reader's (who spun it) and `theirs` one of the other account's. */
export interface Full { board: string; reader: string; other: string; mine: string; theirs: string; thread: string; origin: string; }

/** The tables the two shapes wrote, analyzed in the same call that commits them, so the planner's statistics are settled before the first measurement. */
export const SHAPE_TABLES = ['accounts', 'characters', 'class_history', 'boards', 'threads', 'acts', 'play_post', 'post_kinds', 'poll_latest_ballots', 'face_down', 'visit_quizzes', 'thread_follows',
  'alerts', 'character_profiles', 'gear_worn', 'trophy_awards', 'trophies_shown', 'wallet_events', 'card_ledger', 'settlements', 'ledger', 'ledger_shares'];

/**
 * Makes the plain and the full fixture once, committed, and answers their ids (design docs/plans/2026-12-03-cold-reads-design.md, section 4: a page with optional parts is
 * measured on a plain fixture and a full one, and the plain budget is the tight one, since it is what shows the optional parts were not planned).
 *   - plain: nothing on the board but the thread: no play, poll, spin, visit or rewind, no follow, alert or log row.
 *   - full: a thread spun from a post that holds plays (three in force, one ended by time and one ended by an admin, whose card_end rides) holds a poll with a ballot from each of four
 *     characters (the reader's own two among them), an edited post, a live rewind, a back that sprang (its spring rides), cards in force and ended, a quote of the reader's post, and
 *     a visit by a persona with its written quiz. The two accounts follow both threads and hold alerts, and the reader has log rows (wallet, cards, a settlement's Aura).
 * None of the new characters is in `presence`, so who is online is still what the base fixture pinned. Everything is written as the SQL suite's own fixtures write it (tests.*), with
 * the triggers on, so the kept tables (play_post, post_kinds, poll_latest_ballots) are the ones the migrations' triggers keep. A visit's Act is the persona's, dated outside the presence window.
 */
export function makeShapes(run: (text: string) => string): { plain: Plain; full: Full } {
  const tag = `${process.pid}-${Date.now()}`;
  const out = run(`
    do $fx$
    declare
      pa uuid := tests.account('cold-${tag}-plain-a');
      pb uuid := tests.account('cold-${tag}-plain-b');
      nw uuid := tests.account('cold-${tag}-plain-new');
      ca uuid := tests.character(pa, 'Cold ${tag} Plain A', 'alpha', now() - interval '60 days');
      cb uuid := tests.character(pb, 'Cold ${tag} Plain B', 'beta', now() - interval '60 days');
      pbd uuid; pt uuid; i integer;
      fr uuid := tests.account('cold-${tag}-full-reader');
      fo uuid := tests.account('cold-${tag}-full-other');
      r1 uuid := tests.character(fr, 'Cold ${tag} Full R1', 'alpha', now() - interval '60 days');
      r2 uuid := tests.character(fr, 'Cold ${tag} Full R2', 'beta', now() - interval '60 days');
      o1 uuid := tests.character(fo, 'Cold ${tag} Full O1', 'alpha', now() - interval '60 days');
      o2 uuid := tests.character(fo, 'Cold ${tag} Full O2', 'beta', now() - interval '60 days');
      chars uuid[] := array[r1, r2, o1, o2];
      fbd uuid; t0 uuid; t1 uuid; p0 uuid; spun jsonb; ps uuid[] := '{}'; p uuid; poll uuid; s uuid; v uuid; mod uuid; ended uuid; played uuid; cend uuid; quote uuid; edit uuid; ac uuid; ledger_id bigint; sett bigint; wall uuid; draw uuid; gift uuid; warn uuid; fall uuid; award uuid; belt uuid; sea bigint; vp uuid; fallplay uuid; rp uuid;
      origin_at constant timestamptz := now() - interval '30 days';
      base constant timestamptz := now() - interval '3 hours';
    begin
      -- Plain: a board of its own and one thread of 33 posts between the two characters, and nothing else.
      insert into boards (slug, name) values ('cold-plain-${tag}', 'Cold Plain ${tag}') returning id into pbd;
      insert into threads (board, title) values (pbd, 'Cold ${tag} plain thread') returning id into pt;
      for i in 1 .. 33 loop
        perform tests.post((array[ca, cb])[1 + i % 2], pt, 'Plain post ' || i, now() - interval '2 hours' + i * interval '1 minute');
      end loop;

      -- Full: the cards it plays (a rewind and a back; the fixtures' sweetie is the plain one).
      insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, rewind) values ('coldrewind', 'Cold Rewind', 'salty', 'rare', 'cast', '{post}', interval '3 days', 3, 'rare');
      insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, stack) values ('coldback', 'Cold Back', 'salty', 'common', 'set', '{"trigger": {"on": "cast"}}', '{post}', null, 1);
      insert into boards (slug, name) values ('cold-full-${tag}', 'Cold Full ${tag}') returning id into fbd;
      insert into threads (board, title) values (fbd, 'Cold ${tag} origin thread') returning id into t0;
      p0 := tests.post(o1, t0, 'The origin post.', origin_at);
      perform tests.post(r1, t0, 'A reply under the origin.', origin_at + interval '1 hour');
      -- The reader's second character spins the origin into a thread of its own.
      perform tests.become(fr);
      spun := spin(origin => p0, through => r2, title => 'Cold ${tag} spun thread', body => 'Discuss.', at_post => null);
      perform tests.unbecome();
      t1 := (select a.thread from acts a where a.id = (spun -> 'act' ->> 'id')::uuid);
      -- Plays on the origin: two in force, one ended by its time, one ended by an admin (the card_end is a rider of the play).
      perform tests.act(r1, 'card', t0, '{"card": "sweetie"}', p0, now() - interval '2 days');
      perform tests.act(o2, 'card', t0, '{"card": "sweetie"}', p0, now() - interval '1 day');
      perform tests.act(o2, 'card', t0, '{"card": "sweetie"}', p0, now() - interval '12 hours');
      perform tests.act(o2, 'card', t0, jsonb_build_object('card', 'sweetie', 'ends', now() - interval '5 days'), p0, now() - interval '6 days');
      ended := tests.act(r1, 'card', t0, '{"card": "sweetie"}', p0, now() - interval '4 days');
      perform set_config('kayfabb.card_end_writer', 'on', true);
      perform tests.act(null::uuid, 'card_end', t0, '{"why": "reversed", "by": "admin"}', ended, now() - interval '3 days');
      perform set_config('kayfabb.card_end_writer', 'off', true);

      -- The spun thread: twenty-four posts from the four characters.
      for i in 1 .. 24 loop
        ps := ps || tests.post(chars[1 + i % 4], t1, 'Cold full post ' || i, base + i * interval '1 minute');
      end loop;
      -- A public poll of three options on the third post, and a ballot from each of the four characters.
      poll := tests.act((select a.character from acts a where a.id = ps[3]), 'poll', t1,
        jsonb_build_object('question', 'Best kart?', 'options', '["Pipe Frame", "Badwagon", "Mach Bike"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', now() + interval '2 days'), ps[3], base + interval '30 minutes');
      for i in 1 .. 4 loop
        perform tests.act(chars[i], 'ballot', t1, jsonb_build_object('picks', jsonb_build_array(i % 3)), poll, base + interval '31 minutes' + i * interval '1 minute');
      end loop;
      -- An edited post (past the edit grace), and a live rewind of another post to its first version.
      edit := tests.act((select a.character from acts a where a.id = ps[4]), 'edit', t1, '{"body": "Cold full post 4, edited."}', ps[4], now() - interval '1 hour');
      perform tests.act(r1, 'card', t1, jsonb_build_object('card', 'coldrewind', 'reach', 'post', 'ends', now() + interval '2 days', 'rewind_at', rewind_point_at(ps[5], ps[5])), ps[5], now() - interval '30 minutes');
      -- A back set on a post by the post's own author, and sprung: the spring rides (the sixth post is the first other account's character's).
      s := tests.act(o1, 'set', t1, '{}', ps[6], base + interval '40 minutes');
      insert into face_down (play, account, card, post, thread, round, ends_at) values (s, fo, 'coldback', ps[6], t1, 1, now() + interval '2 days');
      perform tests.act(o1, 'spring', t1, jsonb_build_object('set', s::text, 'card', 'coldback', 'trigger', 'cast', 'did', 'returned'), ps[6], base + interval '41 minutes');
      -- Plays on posts: in force on two, ended by their time on one, ended by an admin on one.
      played := tests.act(o1, 'card', t1, '{"card": "sweetie"}', ps[1], base + interval '42 minutes');
      perform tests.act(o2, 'card', t1, '{"card": "sweetie"}', ps[7], base + interval '43 minutes');
      perform tests.act(r1, 'card', t1, jsonb_build_object('card', 'sweetie', 'ends', now() - interval '1 hour'), ps[8], base + interval '44 minutes');
      ac := tests.act(r1, 'card', t1, '{"card": "sweetie"}', ps[9], base + interval '45 minutes');
      perform set_config('kayfabb.card_end_writer', 'on', true);
      cend := tests.act(null::uuid, 'card_end', t1, '{"why": "reversed", "by": "admin"}', ac, base + interval '46 minutes');
      perform set_config('kayfabb.card_end_writer', 'off', true);
      -- A quote of the reader's first post, by the other account's character.
      quote := tests.act(o1, 'post', t1, '{"body": "Quoting."}', ps[1], base + interval '47 minutes');
      -- A visit by a persona on a post, with its written quiz. The persona acts only through the staff writer, and an hour or more before the presence window.
      insert into characters (name, staff, staff_kind, debuted_at) values ('Cold ${tag} Full Mod', 'cold-full-${tag}', 'persona', now() - interval '60 days') returning id into mod;
      perform set_config('kayfabb.staff_writer', 'on', true);
      v := tests.act(mod, 'visit', t1, jsonb_build_object(
        'charges', jsonb_build_array(jsonb_build_object('rule_number', 1, 'board', fbd::text, 'band', 'minor', 'cause', 'patrol', 'about_act', ps[11]::text)),
        'ends_at', now() + interval '1 hour', 'challenge', jsonb_build_object('kind', 'quiz'), 'line', 'Looking.'), ps[11], now() - interval '2 hours');
      perform set_config('kayfabb.staff_writer', 'off', true);
      perform write_visit_quiz(v, 'bank', 'Which is the heaviest?', '["Stone", "Drum"]'::jsonb, 'Stone');

      -- Both accounts follow both threads; the reader's alerts name a quote, a card on the reader's post and an ended play.
      insert into thread_follows (account, thread, follow) values (fr, t0, true), (fr, t1, true), (fo, t0, true), (fo, t1, true);
      insert into alerts (account, kind, act, character, at) values (fr, 'quote', quote, r2, base + interval '48 minutes'), (fr, 'cardOnYours', played, r2, base + interval '49 minutes'), (fr, 'cardEnded', cend, r1, base + interval '50 minutes'),
        (fo, 'quote', quote, o1, base + interval '51 minutes');
      -- The reader's log: a wallet, cards bought and played, a settlement's Aura with its shares.
      insert into wallet_events (account, settlement, kind, change, balance_after, ref, at) values (fr, null, 'refund', 5, 105, null, base + interval '1 hour'), (fr, null, 'refund', 5, 110, null, base + interval '2 hours');
      insert into card_ledger (account, card, kind, act, price, at) values (fr, 'sweetie', 'bought', null, 5, base + interval '52 minutes'), (fr, 'sweetie', 'played', ac, 5, base + interval '45 minutes');
      insert into settlements (starts_at, ends_at, season, applied_at) values (now() - interval '2 days', now() - interval '1 day', (select min(id) from seasons), now() - interval '1 day') returning id into sett;
      insert into ledger (settlement, account, character, reason, amount) values (sett, fr, r2, 'post.reacted', 120) returning id into ledger_id;
      insert into ledger_shares (ledger, act, quadrant, amount) values (ledger_id, ps[1], 'excitedPositive', 100), (ledger_id, ps[2], 'calmPositive', 20);

      -- Branches a helper takes only for a row of the right shape, so that the helper check (the end of the header) sees the helpers those branches call. None of it puts a character online.
      -- A back whose time has passed, held by the reader (card_held calls back_closed for it); a lock on the reader's first character in the spun thread (locked_out_until calls lockout_ends);
      -- a conferGroup move naming the reader's second character and the board (bars_of calls move_expires_at); and a bar of the other account's first character that filled and banned once and holds one
      -- infraction after the ban (banned_until calls ban_ends, warn_points calls live_infractions). The search by the reader's first character (search_thread_matches calls author_veiled) needs no row of its own.
      s := tests.act(r1, 'set', t1, '{}', ps[12], base + interval '52 minutes');
      insert into face_down (play, account, card, post, thread, round, ends_at) values (s, fr, 'sweetie', ps[12], t1, 2, now() - interval '1 hour');
      s := tests.act(r2, 'set', t1, '{}', ps[13], base + interval '53 minutes');
      perform tests.act(r2, 'spring', t1, jsonb_build_object('card', 'coldback', 'trigger', 'cast', 'did', 'lockedOut', 'set', s::text, 'locks', r1::text, 'until', (now() + interval '1 day')::text), ps[13], base + interval '54 minutes');
      insert into move_kinds (key, structural) values ('conferGroup', false) on conflict do nothing;
      perform set_config('kayfabb.staff_writer', 'on', true);
      perform tests.act(mod, 'move', t1, jsonb_build_object('kind', 'conferGroup', 'params', jsonb_build_object('character', r2::text, 'group', 'trialMembers', 'board', fbd::text), 'demand', null, 'expires_at', (now() + interval '2 days')::text));
      perform set_config('kayfabb.staff_writer', 'off', true);
      insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 7}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}') on conflict (key) do nothing;
      perform infract(o1, 'severe', ps[10], 'cold-full-' || '${tag}');
      perform infract(o1, 'moderate', ps[10], 'cold-full-' || '${tag}');
      perform infract(o1, 'minor', ps[10], 'cold-full-' || '${tag}');

      -- Branches only a character with a profile, gear and trophies takes (profile_cosmetics, which every face on a page runs, calls trophy_shelf and trophy_item for a character with a profile row): the four
      -- characters have profile rows, the reader's first and the other account's first wear gear, and the reader's first has a shown award and a held belt, and the other account's first a season place.
      insert into character_profiles (character, title, signature, portrait_tallness) select c, 'The ' || n, 'Sig ' || n, 1.2 from unnest(chars) with ordinality x (c, n);
      insert into gear_kinds (key, rarity) values ('cold-hat', 'common'), ('cold-scarf', 'common') on conflict do nothing;
      insert into gear_worn (character, layer, gear, x, y, w, turn, view) values (r1, 0, 'cold-hat', 0.5, 0.1, 0.4, 0, 'front'), (r1, 1, 'cold-scarf', 0.5, 0.7, 0.4, 10, null), (o1, 0, 'cold-hat', 0.5, 0.1, 0.4, 0, null);
      insert into trophy_kinds (key, name, belt) values ('cold-pet', 'Cold Pet', false), ('cold-belt', 'Cold Belt', true) on conflict do nothing;
      insert into trophy_awards (trophy, character, by) values ('cold-pet', r1, 'admin') returning id into award;
      insert into trophy_awards (trophy, character, by) values ('cold-belt', r1, 'admin') returning id into belt;
      insert into trophies_shown (character, award, position) values (r1, award, 0);
      sea := (select min(id) from seasons);
      insert into trophy_kinds (key, name, season_place) values ('cold-place', 'Cold Place', 3) on conflict do nothing;
      insert into trophy_awards (trophy, character, by, season) values ('cold-place', o1, 'season', sea);
      -- The reader's ruling, gift and drew alerts (alerts_page runs alert_line_refs only for those kinds): a warning and a fall taken, as an infraction Act each, and a draw and a gift, which the game's own machinery writes
      -- and which are written here as the Acts it leaves, with the triggers off (as 0044 writes them).
      wall := tests.act(o2, 'card', t1, '{"card": "sweetie"}', ps[14], base + interval '55 minutes');
      perform set_config('session_replication_role', 'replica', true);
      draw := tests.act(o2, 'draw', t1, jsonb_build_object('groups', '[]'::jsonb, 'coats', repeat('0', 10000)), wall, base + interval '56 minutes');
      gift := tests.act(o2, 'donation', t1, '{"amount": 5, "overhead": 1, "arrives": 4}', wall, base + interval '57 minutes');
      perform set_config('session_replication_role', 'origin', true);
      perform set_config('kayfabb.warn_writer', 'on', true);
      insert into card_kinds (key, name, alignment, rarity, play, reaches, discipline) values ('coldfall', 'Cold Fall', 'sweet', 'uncommon', 'cast', '{post}', '{"kind": "fall"}') on conflict (key) do nothing;
      fallplay := tests.act(o1, 'card', t1, '{"card": "coldfall"}', ps[16], base + interval '57 minutes 30 seconds');
      warn := tests.act(null::uuid, 'infraction', t1, jsonb_build_object('character', r1, 'band', 'minor', 'points', 1, 'rule_number', null, 'board', fbd, 'about_act', ps[4], 'visit_act', null, 'staff', 'cold-full-${tag}', 'expires_at', (now() + interval '30 days')::text), null, base + interval '58 minutes');
      fall := tests.act(null::uuid, 'infraction', t1, jsonb_build_object('character', o1, 'band', 'minor', 'points', 1, 'rule_number', 1, 'board', fbd, 'about_act', ps[16], 'visit_act', v, 'staff', 'cold-full-${tag}', 'expires_at', (now() + interval '30 days')::text, 'fall_play', fallplay, 'fall_for', r1), null, base + interval '59 minutes');
      perform set_config('kayfabb.warn_writer', 'off', true);
      insert into alerts (account, kind, sub, act, character, at) values (fr, 'cardOnYours', 'drew', draw, o2, base + interval '60 minutes'), (fr, 'gift', null, gift, o2, base + interval '61 minutes'),
        (fr, 'ruling', 'warning', warn, r1, base + interval '62 minutes'), (fr, 'ruling', 'fallTaken', fall, r1, base + interval '63 minutes');

      -- Plays that reach a character, a thread and a board and are in force (effects_above reads them, and runs card_ended for each; card_cut_at is the last of its tests).
      insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values ('coldreach', 'Cold Reach', 'salty', 'common', 'cast', '{character,thread,board}', interval '3 days', 3) on conflict do nothing;
      rp := tests.act(o2, 'card', t1, jsonb_build_object('card', 'coldreach', 'message', '', 'config', '{}'::jsonb, 'reach', 'board', 'board', fbd, 'ends', now() + interval '2 days', 'targetName', 'Cold Full'), null, base + interval '64 minutes');
      insert into play_reach (play, reach, board, ends_at) values (rp, 'board', fbd, now() + interval '2 days');
      rp := tests.act(o2, 'card', t1, jsonb_build_object('card', 'coldreach', 'message', '', 'config', '{}'::jsonb, 'reach', 'thread', 'thread', t1, 'ends', now() + interval '2 days', 'targetName', 'Cold thread'), ps[17], base + interval '65 minutes');
      insert into play_reach (play, reach, thread, ends_at) values (rp, 'thread', t1, now() + interval '2 days');
      rp := tests.act(o2, 'card', t1, jsonb_build_object('card', 'coldreach', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', r1, 'ends', now() + interval '2 days', 'targetName', 'Cold R1'), ps[18], base + interval '66 minutes');
      insert into play_reach (play, reach, character, ends_at) values (rp, 'character', r1, now() + interval '2 days');
      -- A live author veil on a post (author_veil_live calls card_end_written for it).
      if not exists (select 1 from characters where staff_kind = 'anonymous') then
        insert into characters (name, staff, staff_kind, debuted_at) values ('Anonymous', 'anonymous', 'anonymous', now());
      end if;
      insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values ('coldveil', 'Cold Veil', 'salty', 'common', 'cast', '{post}', null, 1) on conflict do nothing;
      vp := tests.act(o2, 'card', t1, jsonb_build_object('card', 'coldveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1), ps[15], base + interval '67 minutes');
      insert into post_veils (play, post, veil, author, ends_at) values (vp, ps[15], 'author', (select a.character from acts a where a.id = ps[15]), now() + interval '1 day');
      -- A post with markup that a search's excerpt reads (a link, a video with a query, a quote).
      perform tests.post(r1, t1, 'Cold markup: [url=https://example.com/a?b=c]a link[/url], [video]https://www.youtube.com/watch?v=abcdefghijk[/video] and [quote=Someone]Cold quoted words...[/quote]', base + interval '68 minutes');

      perform set_config('cold.ids', jsonb_build_object(
        'plain', jsonb_build_object('board', 'cold-plain-${tag}', 'reader', pa, 'other', pb, 'newcomer', nw, 'mine', ca, 'theirs', cb, 'thread', pt),
        'full', jsonb_build_object('board', 'cold-full-${tag}', 'reader', fr, 'other', fo, 'mine', r1, 'theirs', o1, 'thread', t1, 'origin', t0))::text, false);
    end $fx$;
    analyze ${SHAPE_TABLES.join(', ')};
    select current_setting('cold.ids');`);
  return JSON.parse(out) as { plain: Plain; full: Full };
}
