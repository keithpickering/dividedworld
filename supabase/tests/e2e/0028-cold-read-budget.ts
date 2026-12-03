/**
 * The budget on a cold read (warm reads, Task 7; docs/plans/2026-11-15-warm-reads-design.md, section 6). A screen function is plpgsql with a fixed generic plan
 * (0368), so its first call on a connection plans every statement it holds and keeps the plans; that is what a pool connection holds from then on, and the figure the
 * pool's arithmetic needs (section 3). Reading `acts_public` thirty times in one function did this to thread_page (0357): nothing failed, a cold read took seconds
 * and a nano instance lived in swap. This file measures, for each screen function, the memory a fresh connection's contexts hold after that function's first call
 * (`pg_backend_memory_contexts`, summed before and after, as the harness's superuser) and holds it to a budget recorded for that function.
 *
 * What is measured is what a connection keeps, not the peak of the planning: the peak has no reading Postgres gives from inside a function. The kept figure moves with the
 * planning (the kept plan is what the planner built) and repeats from one fresh connection to the next to within a few hundredths of a megabyte.
 *
 * The catalog cache is counted by the bytes it uses, every other context by the blocks it holds (`keptBytes`; issue #968, the owner's choice, 2026-11-24).
 * CacheMemoryContext holds the relcache and syscache entries and the planner statistics that planning reads. Like any AllocSet it grows by blocks that double, up to
 * Postgres's 8 MB cap, so its next block is about as large as everything it holds already: 2 MB once it holds 2 MB. The call that first needs a byte past the
 * last block gets the whole new block. Counted by blocks, board_page's figure moved by 2 MB when about 150 kB more was used (0403, at BUDGETS). It also moved by 2 MB
 * with no SQL changed, when an analyze moved the statistics. That is a fact about the files' order and the statistics, not about a plan. The pool's arithmetic (README,
 * step 5; docs/plans/2026-11-15-warm-reads-design.md, section 3) reads what a connection allocates, and the used figure is still right for the cache, for three reasons:
 *   - There is one cache per connection, not one per page type. The bytes its last block leaves free are allocated once per connection, by whichever call first
 *     needed that block, and a connection that has served every page type holds them whatever order it served them in.
 *   - Those free bytes are mostly the unused tail of the last block, which is at most about as large as all the blocks before it and never more than 8 MB. The
 *     rest are freelist chunks, left over from earlier blocks or freed by the cache, which it takes again for requests of their size.
 *   - Charged to one function's budget, they make that function's figure depend on the order of the files and on the last analyze, not on its plan.
 * So they are a cost of the connection, about one block at most, and not a cost of any screen function. The kept plans are still counted by the blocks they hold:
 * every other context, including the CachedPlan and CachedPlanSource contexts that hang under CacheMemoryContext. The budget exists to catch them, and a plan that
 * grows by a block grows the connection by that block.
 *   1. Every screen function has a budget and every budget names a screen function. The names are the rule screen-functions.ts holds (`screenNames`), which the screen
 *      functions' guard (0016-screen-reads.ts) reads too, not a copy.
 *   2. A function over its budget fails, naming the figures. A budget far above what is measured guards nothing, so a measurement under its budget by more than the larger
 *      of a tenth of the budget and 0.6 MB fails too and asks for the budget to be lowered.
 *   3. Postgres 17 only: the figures differ by major version, so `requireRecorded` stops the file before the fixture and before every measurement on another, and every
 *      test that measures fails on that one message.
 * A megabyte is 1,048,576 bytes. A budget is its measurement in the workflow (the sql job, on its Postgres 17, on the template and this file's own fixture), rounded up to one decimal,
 * plus 0.3 MB of room, so ordinary run-to-run movement never fails
 * a build and the far-under gap (twice the room) never asks a freshly set budget to be lowered.
 *
 * Seeing the figures: a passing end-to-end file's output is discarded by tools/test-sql.mjs, so a green suite hides the table. To print it for this file, on a scratch database
 * the suite made or any local one with the migrations and fixtures replayed (the table is also in a failure's message):
 *   KAYFABB_SCRATCH_URL=postgres://postgres:pg@localhost:5432/<scratch> node --experimental-strip-types --no-warnings --test supabase/tests/e2e/0028-cold-read-budget.ts
 * The budgets are the workflow's: its Postgres 17 is the one they must hold on. If a developer's 17 differs from the workflow's and a line fails, read its measured figure and
 * compare it with the budget; a difference inside the room is the minor version, not a regression, and a budget is changed only to what the workflow's own run measured.
 * A Postgres 17.11 on Windows, on a database holding only the migrations and fixtures, measured up to 0.75 MB under the workflow (boot 5.28 against 6.02, both counted by blocks, before #968), so there the
 * far-under line can fire on a healthy build: that is the machine, and no budget is lowered for it.
 *
 * `budgetFaults` is that judgment, pure, and each poison below is the defect it exists to catch: a function that reads `acts_public` thirty times over (thirty branches, each
 * joining it to itself three times, since a bare thirty reads of its id alone keep only about half of thread_page's figure, and twice kept 14.144 MB once 0434 made the view's plan smaller, under thread_page's budget), committed in the scratch database (each measurement is
 * a connection of its own, so a rolled-back transaction would not be seen) and dropped in a `finally`, is measured against thread_page's budget and must be named as over; a
 * screen function with no budget, a budget with no function and a measurement far under its budget are each named, with cases that tell the larger of the tenth and the floor
 * from the smaller.
 *
 * The fixture (two accounts, three characters, a staff persona, a board of its own with a thread of twenty posts with five card plays and one post by the persona, an admin) is committed once so
 * each call answers a document and not a refusal. A call reads the fixture's own rows (its board, thread, characters and accounts), or something no file changes (season 1 and
 * the open season, which fixtures.sql makes, and ids or terms that match nothing), or the instance as the template holds it (index_page's boards, the queue,
 * a season's rankings, a search, the updates): the same rows in every run of the suite, since every end-to-end file runs on a clone of its own (tools/test-sql.mjs), which is why a
 * budget is the workflow's figure on that state: the template and this file's own fixture, and nothing an earlier file left. A run of this file alone on a clone measures the same state.
 * None names 'general', which an earlier file merged away when the files shared one database; no file does now.
 * It is committed to this file's own clone, which is dropped after it: no later file sees it. It would otherwise find every mask a file left online a day stale (below).
 * `drive_gifts_page` and `results_page` answer empty documents (no drive, no finished season in the fixture), so a helper those
 * pages call only for each row is not planned by these calls and its plan is not in their figures.
 *
 * Who is online is pinned, because it is what decides, by the clock, whether a helper is planned. The online box (`presence_box`, which index_page, board_page and
 * thread_page each call) names every mask seen inside the presence window (five minutes) and calls `banned_until` and `group_now` once for each name. A first call plans
 * only what it runs, so for index_page and board_page neither helper is planned with nobody online and both are with one mask online (thread_page plans them for its
 * posters whoever is online), and `ban_ends` and what it calls are planned only where that mask has a ban. When the files shared one database, an earlier file's
 * presence rows decided it by the clock: index_page measured 5.2 MB in one run and 5.960 MB in another of the same commit, by how long the files between took (the sql job,
 * 2026-11-15). Each file now runs on a clone of its own, which holds only the template's rows, but the pin stays: it is what makes the figure the plan's and not the
 * clock's. A board's and a thread's box also read every staff persona's posts inside the window, anywhere on the instance, to name those on that board or in that
 * thread, and reading them runs `conceal_layer` on each: 0.06 MB of board_page's figure.
 *
 * So the fixture makes one of its own masks the one mask online, browsing its own thread, and has its own persona post in that thread, as an instance with anyone on
 * it stands; and it sets every other presence row's `seen_at` a day back, so a presence row the template ever comes to hold cannot move the figure. The fixture's
 * persona is always there, so `conceal_layer` is always planned. The fixture's mask has no ban (one is
 * written only through `infract`, which needs an instance's settings a database holding only the fixtures does not have), so `ban_ends` is outside index_page's and
 * board_page's figures as a row's helper is outside drive_gifts_page's. `onlineFaults` holds the pin before the first measurement and after the last: a mask online
 * that is not the fixture's, or the fixture's mask or persona gone from the window (a machine that took five minutes over this file), fails by that name and not as a
 * budget.
 *
 * Plain and full cases (cold reads, Task 1; docs/plans/2026-12-03-cold-reads-design.md, sections 4 and 5). A screen function that has optional parts (a spun thread's origin, a
 * poll, a rewind, a visit, a follow, an alert, a log) plans them only when its data has them, so seven pages (thread_page, board_page, log_page, boot, profile_page, alerts_page
 * and index_page) are measured on two more fixtures beside the base one, and a function holds one case or more (`BUDGETS`, a case's key is `thread_page (plain)`; the base case keeps
 * the bare name). The plain budget is the tight one, since it is what shows that the optional parts were not planned when nothing is there: two accounts with a character each,
 * a board of its own with one thread of 33 posts between them, and nothing else (no play, poll, spin, visit or rewind). The full one is the other end: a spun thread whose origin
 * holds plays (in force, ended by time and ended by an admin), a poll with a ballot from each of four characters, an edited post, a live rewind, a back that sprang, a quote, and a visit
 * with its written quiz; the two accounts follow both threads and hold alerts, and the reader has log rows. Both are committed with the triggers on, as the SQL suite's
 * fixtures write them, and the tables they wrote are analyzed (`SHAPE_TABLES`), so the planner's statistics are settled before the first measurement. None of their characters is online.
 * They are made after every base case is measured, so the base figures stay what they were recorded as (the new tables' statistics reach the catalog cache of the cases after them, and
 * moved the base figures by up to 0.28 MB when the shapes were made first). The figures of the new cases were measured on a local Postgres 17.11 (the Ubuntu PGDG build), by the rule
 * above, with their budgets at 0 (the red run) before they were set; they are to be confirmed against the workflow's sql job, and a figure that run measures differently is the one
 * its budget is changed to. Three pages measure the same on plain and full (index_page, board_page and profile_page), their plans not depending on what the data holds.
 *
 * The helpers a read reaches (cold reads, Task 2; the design's section 6). A `language sql` function that Postgres does not inline is planned again on every call, so a screen read
 * that calls one pays for it on every request however well its own plans are kept. `calledSqlFunctions` makes each case's call once on a fresh connection, in one transaction, and
 * answers the name of every `language sql` function in `public` whose `pg_stat_get_xact_function_calls` is above zero afterward (tools/test-sql.mjs sets track_functions = all on
 * every clone). Postgres counts only a call it did not inline, so the list is exactly the `language sql` functions the read ran as functions. Over every case in BUDGETS, those names
 * less `SQL_EXEMPT` must be empty (`sqlFunctionFaults`); an exemption is a `(name, reason)` whose reason says what needs the function to stay `language sql` (a policy or an index
 * reads it, or it must stay inlinable where a screen read does not reach it) and holds at least `MIN_REASON` characters. The check sees what the fixtures reach, so the full cases are
 * what keep a helper only a rare branch calls from being missed.
 * Reads only the scratch database tools/test-sql.mjs made (scratchUrl refuses any other); run by tools/test-sql.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from './psql-db.ts';
import { screenNames } from './screen-functions.ts';

const MB = 1024 * 1024;
/** The major version the budgets were recorded on. */
const RECORDED_ON = 17;

/**
 * Refuses a Postgres whose major version is not the one the budgets were recorded on. Called before the fixture is made and before every measurement, so on another
 * major nothing is measured and every test that measures fails on this one message. `major` is the server's own unless a test names one.
 */
export function requireRecorded(major: number = Math.floor(Number(sql('show server_version_num')) / 10000)): void {
  assert.equal(major, RECORDED_ON, `the budgets in this file were recorded on Postgres ${RECORDED_ON} and this is ${major}; the figures differ by major version`);
}

/** The ids the fixture made. */
interface Fixture { board: string; player: string; other: string; admin: string; mine: string; mate: string; theirs: string; persona: string; thread: string; post: string; }

/** Makes the fixture once, committed (every measurement is a fresh connection, so it reads only what is committed), and answers its ids. */
function makeFixture(): Fixture {
  requireRecorded();
  const tag = `${process.pid}-${Date.now()}`;
  const out = sql(`
    do $fx$
    declare
      pl uuid := tests.account('cold-${tag}-player');
      ot uuid := tests.account('cold-${tag}-other');
      ad uuid := tests.account('cold-${tag}-admin');
      c1 uuid := tests.character(pl, 'Cold ${tag} One', 'alpha', now() - interval '60 days');
      c2 uuid := tests.character(pl, 'Cold ${tag} Two', 'beta', now() - interval '60 days');
      c3 uuid := tests.character(ot, 'Cold ${tag} Three', 'alpha', now() - interval '60 days');
      mod uuid;
      bd uuid;
      t uuid;
      p uuid;
      first_post uuid;
      i integer;
    begin
      insert into admins (account) values (ad);
      -- Its own board and thread, written directly: an earlier file merges 'general' away (0021), and tests.thread writes into that board.
      insert into boards (slug, name) values ('cold-${tag}', 'Cold ${tag}') returning id into bd;
      insert into threads (board, title) values (bd, 'Cold ${tag} thread') returning id into t;
      for i in 1 .. 20 loop
        p := tests.post((array[c1, c2, c3])[1 + i % 3], t, 'Cold post ' || i, now() - interval '1 hour' + i * interval '1 minute');
        if i = 1 then first_post := p; end if;
        if i <= 5 then perform tests.act((array[c2, c3, c1])[1 + i % 3], 'card', t, jsonb_build_object('card', 'sweetie'), p); end if;
      end loop;
      -- Who is online, pinned (the header): every presence row an earlier file left is set a day back, one of the fixture's masks browses the fixture's thread, and the
      -- fixture's own persona has just posted in it (a staff character acts only through write_staff_act).
      update presence set seen_at = now() - interval '1 day' where true;
      insert into presence (character, place_kind, place, board, place_since, online_since, seen_at) values (c3, 'thread', t, bd, now(), now(), now());
      insert into characters (name, staff, staff_kind, debuted_at) values ('Cold ${tag} Mod', 'cold-${tag}', 'persona', now() - interval '60 days') returning id into mod;
      perform write_staff_act('cold-${tag}', 'post', t, null, '{"body": "Cold post by the persona."}');
      perform set_config('cold.ids', jsonb_build_object('board', 'cold-${tag}', 'player', pl, 'other', ot, 'admin', ad, 'mine', c1, 'mate', c2, 'theirs', c3, 'persona', mod, 'thread', t, 'post', first_post)::text, false);
    end $fx$;
    select current_setting('cold.ids');`);
  return JSON.parse(out) as Fixture;
}
let made: Fixture | undefined;
const fixture = (): Fixture => (made ??= makeFixture());

/** What the plain fixture made: two accounts with a character each, a board of its own with one thread of 33 posts between them, and `newcomer`, an account with no character. */
interface Plain { board: string; reader: string; other: string; newcomer: string; mine: string; theirs: string; thread: string; }
/** What the full fixture made: `thread` is the spun thread, `origin` the thread its origin post is in, `mine` a character of the reader's (who spun it) and `theirs` one of the other account's. */
interface Full { board: string; reader: string; other: string; mine: string; theirs: string; thread: string; origin: string; }

/** The tables the two shapes wrote, analyzed in the same call that commits them, so the planner's statistics are settled before the first measurement. */
const SHAPE_TABLES = ['accounts', 'characters', 'class_history', 'boards', 'threads', 'acts', 'play_post', 'post_kinds', 'poll_latest_ballots', 'face_down', 'visit_quizzes', 'thread_follows',
  'alerts', 'wallet_events', 'card_ledger', 'settlements', 'ledger', 'ledger_shares'];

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
function makeShapes(): { plain: Plain; full: Full } {
  requireRecorded();
  const tag = `${process.pid}-${Date.now()}`;
  const out = sql(`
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
      fbd uuid; t0 uuid; t1 uuid; p0 uuid; spun jsonb; ps uuid[] := '{}'; p uuid; poll uuid; s uuid; v uuid; mod uuid; ended uuid; played uuid; cend uuid; quote uuid; edit uuid; ac uuid; ledger_id bigint; sett bigint;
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

      perform set_config('cold.ids', jsonb_build_object(
        'plain', jsonb_build_object('board', 'cold-plain-${tag}', 'reader', pa, 'other', pb, 'newcomer', nw, 'mine', ca, 'theirs', cb, 'thread', pt),
        'full', jsonb_build_object('board', 'cold-full-${tag}', 'reader', fr, 'other', fo, 'mine', r1, 'theirs', o1, 'thread', t1, 'origin', t0))::text, false);
    end $fx$;
    analyze ${SHAPE_TABLES.join(', ')};
    select current_setting('cold.ids');`);
  return JSON.parse(out) as { plain: Plain; full: Full };
}
let shaped: { plain: Plain; full: Full } | undefined;
const shapes = (): { plain: Plain; full: Full } => (shaped ??= makeShapes());

/** What `online` answers: ids, in order. */
export interface Online { masks: string[]; staff: string[]; }
/** Who the online boxes would name now: every character with a presence row inside the presence window (hidden ones too, so none is waved through), and every staff persona listed for a post inside it. */
export function online(): Online {
  const list = (q: string): string[] => { const out = sql(q); return out === '' ? [] : out.split(/\r?\n/); };
  return {
    masks: list(`select p.character from presence p where p.seen_at >= now() - span_interval(setting('presenceWindow')) order by 1`),
    staff: list(`select distinct l.id from presence_listed l where l.staff and l.seen_at >= now() - span_interval(setting('presenceWindow')) order by 1`),
  };
}

/**
 * One line for each way who is online is not what the fixture pinned: a mask online that is not the fixture's `mask`, `mask` not online, and the fixture's `persona`
 * not listed. Each moves which helpers a first call plans, so a figure measured then is not the one its budget was recorded for. Another persona listed beside the
 * fixture's is no fault: its post cannot be dated back, and the fixture's has the boxes read a staff post either way. (A post that quotes a hidden version would have `conceal_layer` plan more than the
 * fixture's does, for as long as it is in the window; no earlier file's Mod posts one.)
 */
export function onlineFaults(seen: Online, own: { mask: string; persona: string }): string[] {
  const out = seen.masks.filter((c) => c !== own.mask).map((c) => `${c}: it is online and is not the fixture's mask; the online boxes would call their helpers for it`);
  if (!seen.masks.includes(own.mask)) out.push(`${own.mask}: the fixture's mask is not online; the online boxes would name nobody and plan no helper`);
  if (!seen.staff.includes(own.persona)) out.push(`${own.persona}: the fixture's persona is not listed for a post inside the window; a board's box would read no staff post`);
  return out;
}

/**
 * What a connection's memory contexts hold at one moment: `cacheTotal` and `cacheFree` are CacheMemoryContext's own bytes (its blocks, and what they leave free),
 * `others` every other context's blocks (CacheMemoryContext's children too: a kept plan's CachedPlan and CachedPlanSource contexts are among them), and `caches`
 * how many contexts were named CacheMemoryContext, which is one on every Postgres this reads.
 */
export interface Held { others: number; cacheTotal: number; cacheFree: number; caches: number; }
/** The SQL that answers a `Held` as one line of JSON. `pg_backend_memory_contexts` gives each context's own bytes, never its children's. */
const HELD = `select json_build_object(
    'others', coalesce(sum(total_bytes) filter (where name <> 'CacheMemoryContext'), 0),
    'cacheTotal', coalesce(sum(total_bytes) filter (where name = 'CacheMemoryContext'), 0),
    'cacheFree', coalesce(sum(free_bytes) filter (where name = 'CacheMemoryContext'), 0),
    'caches', count(*) filter (where name = 'CacheMemoryContext'))
  from pg_backend_memory_contexts;`;

/** The SQL that makes the call's caller: the account. */
const becomes = (as: string): string => `tests.become('${as}')`;

/**
 * The document one call answers as its caller, on a connection of its own that nothing measures: the call's last line of output, parsed. A refusal makes psql fail, so a call
 * that answers a refusal throws here with its message.
 */
export function answer(call: string, as: string): Record<string, unknown> {
  requireRecorded();
  const lines = sql(`begin; select ${becomes(as)}; select ${call}; commit;`).split(/\r?\n/).filter(Boolean);
  const doc = JSON.parse(lines.at(-1) ?? '') as unknown;
  assert.ok(typeof doc === 'object' && doc !== null && !Array.isArray(doc), `${call} did not answer a document: ${lines.at(-1)}`);
  return doc as Record<string, unknown>;
}

/**
 * What a call kept, in bytes, from what the connection held before it and after it: every context but the catalog cache by the blocks it holds, the catalog cache by
 * the bytes it uses (the header says why). A reading with no CacheMemoryContext, or more than one, throws: the cache would be counted as nothing, or twice.
 */
export function keptBytes(before: Held, after: Held): number {
  for (const [when, h] of [['before', before], ['after', after]] as const) {
    assert.equal(h.caches, 1, `${when} the call the connection had ${h.caches} contexts named CacheMemoryContext, not one; the catalog cache would not be counted once`);
  }
  return (after.others - before.others) + ((after.cacheTotal - after.cacheFree) - (before.cacheTotal - before.cacheFree));
}

/**
 * The two `Held` readings in a cold read's output: its first line and its last, each a line of JSON with every field a number. Anything else throws, naming the output,
 * so a reading psql did not print is never measured as nothing.
 */
export function heldPair(out: string): [Held, Held] {
  const lines = out.split(/\r?\n/);
  const read = (line: string | undefined): Held => {
    let h: Partial<Record<keyof Held, unknown>> | undefined;
    try { h = JSON.parse(line ?? '') as typeof h; } catch { h = undefined; }
    const ok = typeof h === 'object' && h !== null && (['others', 'cacheTotal', 'cacheFree', 'caches'] as const).every((k) => typeof h![k] === 'number');
    assert.ok(ok && lines.length >= 2, `no reading of the memory contexts in: ${out}`);
    return h as Held;
  };
  return [read(lines[0]), read(lines.at(-1))];
}

/**
 * One cold read: one `sql()` call, so one fresh connection. It reads what the connection's contexts hold as the harness's superuser (the view needs it), then in one
 * transaction becomes the fixture's account, makes the call once and unbecomes, then reads again. Answers what the call kept (`keptBytes`). `call` is a SQL expression
 * and `as` the account that makes it.
 */
export function kept(call: string, as: string): number {
  requireRecorded();
  const out = sql(`
    ${HELD}
    begin;
    do $cold$ begin perform ${becomes(as)}; perform ${call}; perform tests.unbecome(); end $cold$;
    commit;
    ${HELD}`);
  return keptBytes(...heldPair(out));
}

/**
 * What a cold read keeps, by memory context: the same call as `kept`, then the connection's largest contexts, one line each (its name, the start of its ident, which
 * for a cached plan is its query, and its kilobytes, with CacheMemoryContext's used kilobytes beside its blocks), then the tables with the largest column statistics. A
 * function over its budget names these in the failure, so the message says whether a plan grew or the catalog cache did: planning reads each planned table's
 * statistics into CacheMemoryContext, so the rows the files before this one committed move the figure with no change to any plan.
 */
export function contexts(call: string, as: string, most = 12): string {
  requireRecorded();
  return sql(`
    begin;
    do $cold$ begin perform ${becomes(as)}; perform ${call}; perform tests.unbecome(); end $cold$;
    commit;
    select name || coalesce(': ' || left(regexp_replace(ident, '\\s+', ' ', 'g'), 140), '') || ' (' || round(total_bytes / 1024.0) || ' kB'
      || case when name = 'CacheMemoryContext' then ', ' || round(used_bytes / 1024.0) || ' kB used, the figure counted' else '' end || ')'
    from pg_backend_memory_contexts order by total_bytes desc limit ${most};
    select 'statistics of ' || starelid::regclass || ': ' || round(sum(pg_column_size(s.*)) / 1024.0) || ' kB, ' || c.reltuples::bigint || ' rows'
    from pg_statistic s join pg_class c on c.oid = s.starelid where c.relnamespace = 'public'::regnamespace group by starelid, c.reltuples order by sum(pg_column_size(s.*)) desc limit ${most};`);
}

/**
 * The names of the `language sql` functions in `public` that one call ran as functions: on one fresh connection, in one transaction, becomes the account, makes the call once and
 * unbecomes, then reads `pg_stat_get_xact_function_calls` for every such function (a function Postgres inlined is never called as one, so it has no count). Sorted. Each line is
 * tagged so that psql's own lines (`BEGIN`) are never read as a name.
 */
export function calledSqlFunctions(call: string, as: string): string[] {
  requireRecorded();
  const out = sql(`
    begin;
    do $cold$ begin perform ${becomes(as)}; perform ${call}; perform tests.unbecome(); end $cold$;
    select 'sqlfn:' || p.proname from pg_proc p join pg_language l on l.oid = p.prolang
    where p.pronamespace = 'public'::regnamespace and l.lanname = 'sql' and pg_stat_get_xact_function_calls(p.oid) > 0 order by p.proname;
    commit;`);
  return [...new Set(out.split(/\r?\n/).filter((l) => l.startsWith('sqlfn:')).map((l) => l.slice('sqlfn:'.length)))].sort();
}

/** The fewest characters a reason on `SQL_EXEMPT` may have. */
export const MIN_REASON = 20;
/**
 * Functions a screen read reaches that stay `language sql`, each with its reason: `(name, reason)`. A function belongs here only when something needs it as `language sql`
 * (a policy or an index reads it, or it must stay inlinable where a screen read does not reach it); the others become `plpgsql` with a kept plan, or inline (0466).
 */
export const SQL_EXEMPT: ReadonlyArray<readonly [string, string]> = [];

/** One line for each exemption whose reason is shorter than MIN_REASON characters (trimmed), and for each name listed twice. */
export function exemptionFaults(exempt: ReadonlyArray<readonly [string, string]>): string[] {
  const out = exempt.filter(([, why]) => why.trim().length < MIN_REASON).map(([n, why]) => `${n}: its exemption reason is ${why.trim().length} characters, under ${MIN_REASON}`);
  const seen = new Set<string>();
  for (const [n] of exempt) { if (seen.has(n)) out.push(`${n}: it is on the exemption list twice`); seen.add(n); }
  return out;
}

/**
 * One line for each `language sql` function a case reached that is not exempt, naming one case that reached it. `reached` is the names each case's call ran, by the case's key
 * (the first case in the order given is the one named).
 */
export function sqlFunctionFaults(reached: Record<string, string[]>, exempt: ReadonlyArray<readonly [string, string]>): string[] {
  const free = new Set(exempt.map(([n]) => n));
  const first = new Map<string, string>();
  for (const [key, names] of Object.entries(reached)) for (const n of names) if (!free.has(n) && !first.has(n)) first.set(n, key);
  return [...first].sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, key]) => `${n}: it is a language sql function that ${key} ran as a function (not inlined); make it plpgsql with a kept plan, or inline it, or list it in SQL_EXEMPT with its reason`);
}

/**
 * One line for each exemption no case reached as a `language sql` function: the function was converted, inlined, renamed or dropped, or the fixtures stopped reaching it, and the list says
 * something that is no longer so. `reached` is as for `sqlFunctionFaults`.
 */
export function staleExemptions(reached: Record<string, string[]>, exempt: ReadonlyArray<readonly [string, string]>): string[] {
  const seen = new Set(Object.values(reached).flat());
  return exempt.filter(([n]) => !seen.has(n)).map(([n]) => `${n}: it is on the exemption list and no case ran it as a language sql function; take it off the list`);
}

/** The fixtures a case is measured on: `base` (the first, with a persona and plays on a thread of twenty posts), `plain` and `full` (`makeShapes`). */
type FixtureName = 'base' | 'plain' | 'full';
/** Every fixture's ids, which a case's call and caller read. */
interface Ids { base: Fixture; plain: Plain; full: Full; }
/** One call of a screen function: the fixture it reads, the call, the account that makes it and its budget in megabytes to one decimal. */
interface Case { fixture: FixtureName; call: (i: Ids) => string; as: (i: Ids) => string; mb: number; }
const player = (f: Fixture) => f.player;
const admin = (f: Fixture) => f.admin;
const reader = (f: Plain | Full) => f.reader;
/** A case on the base fixture, the one every screen function has. Its key in the faults is the function's bare name. */
const budget = (call: (f: Fixture) => string, as: (f: Fixture) => string, mb: number): Case => ({ fixture: 'base', call: (i) => call(i.base), as: (i) => as(i.base), mb });
/** A case on the plain fixture. */
const onPlain = (call: (f: Plain) => string, as: (f: Plain) => string, mb: number): Case => ({ fixture: 'plain', call: (i) => call(i.plain), as: (i) => as(i.plain), mb });
/** A case on the full fixture. */
const onFull = (call: (f: Full) => string, as: (f: Full) => string, mb: number): Case => ({ fixture: 'full', call: (i) => call(i.full), as: (i) => as(i.full), mb });
/** A case's key in the faults and the table: the function's name, and for a case not on the base fixture the fixture beside it, as `thread_page (plain)`. */
export const caseKey = (name: string, c: { fixture: FixtureName }): string => (c.fixture === 'base' ? name : `${name} (${c.fixture})`);
/** The function a case's key names. */
export const caseName = (key: string): string => key.replace(/ \((?:plain|full)\)$/u, '');

/**
 * Each screen function, one real call or more that answers a document; a search read is called with a term and no filter, since the plan it keeps does not depend on the term.
 * Every function has a case on the base fixture; the seven the cold-reads design stages (thread_page, board_page, log_page, boot, profile_page, alerts_page and index_page,
 * docs/plans/2026-12-03-cold-reads-design.md, sections 4 and 5) have one on the plain fixture and one on the full, whose figures are the two ends of what a read plans: the plain
 * budget is the tight one, since it is what shows that a part that is optional was not planned when nothing is there.
 * The budgets were re-recorded for #587, when every file began to run on a clone of its own: the figures are the template's and this file's fixture's, and no longer
 * what the files before this one left. They come from the workflow's sql job on Postgres 17, run 45678827582 on e8bf5dc, the first run on clones, and each is rounded
 * up to one decimal plus 0.3 MB. Seven fell by more than the far-under gap: board_page from a budget of 10.4 to a measured 9.167 MB, boot 7.3 to 6.053, index_page
 * 7.4 to 5.984, my_characters_page 4.3 to 3.235, profile_page 6.5 to 5.452, queue_page 4.9 to 3.785 and record_page 6.4 to 5.385, the state measured being the
 * template's and not what other files committed. The others moved by less, and every budget follows the rule from this one run.
 * Lowered for 0434_reads_bounded_on_any_plan.sql, whose acts_public no longer hashes the live veils once for each statement: index_page from 6.3 to 5.9 (5.590 MB) and thread_page
 * from 19.2 to 15.1 (14.717 MB), by the rule, from the workflow's sql job on Postgres 17 on 930fd9e.
 * Before, for #968 (run 45475266814 on c1d072b), the catalog cache began to be counted by what it uses: a function whose call took the cache past a block fell by
 * 1.5 to 2 MB. Counted by blocks, board_page had moved by 2 MB twice, once for a change (0403_departed_personas.sql's two indexes) and once for no change at all,
 * by whether an analyze had run; both were one new block of CacheMemoryContext, which this count no longer reads.
 * Raised for 0466_screen_helpers_keep_plans.sql (docs/plans/2026-12-03-cold-reads-plan.md, Task 2), which makes the helpers the reads call `plpgsql` with kept plans, so a connection keeps their plans too (measured on a
 * local Postgres 17.11 by the rule above, as the other figures of 2026-12-03 are; to be confirmed against the workflow's sql job). Before it, locally: alerts_page 5.360, board_page 9.070, boot 6.160, index_page 5.682, log_page
 * 13.560, my_characters_page 3.465, profile_page 5.759, record_page 5.617, search_posts 5.347, search_threads 5.833, thread_page 14.897 MB, and the plain and full cases as the table of each run says. A budget moved only where its
 * measurement was over it: alerts_page (5.4 to 6.0; full 6.0 to 6.4), board_page (9.5 to 10.0; plain and full 9.3 to 10.0), boot (6.4 to 6.8; plain 6.6 to 7.0; full 6.8 to 7.4), index_page (5.9 to 6.3; plain and full 6.3 to 6.7),
 * log_page (13.7 to 14.8; plain 13.5 to 14.2; full 13.9 to 14.9), my_characters_page (3.6 to 4.0), profile_page (5.8 to 6.6; plain and full 6.2 to 6.8), record_page (5.7 to 6.4), search_posts (5.6 to 6.4), search_threads (6.1 to 6.7)
 * and thread_page (15.1 to 16.2; plain 15.4 to 16.6; full 17.2 to 18.9). The others were inside theirs and stay.
 * The plain and full cases (2026-12-03): the header says where their figures come from. As who: the reader (an account of that fixture) for every page but `boot` on the plain fixture, which a new account with no
 * character reads, so that no part of a signed-in player's page is there to plan, and `profile_page`, which on the plain fixture is a plain character read by the other account.
 */
export const BUDGETS: Record<string, Case[]> = {
  alerts_page: [budget(() => 'public.alerts_page(null)', player, 6.0), onPlain(() => 'public.alerts_page(null)', reader, 5.6), onFull(() => 'public.alerts_page(null)', reader, 6.4)],
  board_page: [budget((f) => `public.board_page('${f.board}', 1, array[]::text[])`, player, 10.0), onPlain((f) => `public.board_page('${f.board}', 1, array[]::text[])`, reader, 10.0), onFull((f) => `public.board_page('${f.board}', 1, array[]::text[])`, reader, 10.0)],
  boot: [budget(() => 'public.boot()', player, 6.8), onPlain(() => 'public.boot()', (f) => f.newcomer, 7.0), onFull(() => 'public.boot()', reader, 7.4)],
  drive_gifts_page: [budget(() => `public.drive_gifts_page(gen_random_uuid(), now(), 'ffffffff-ffff-ffff-ffff-ffffffffffff')`, player, 2.3)],
  index_page: [budget(() => 'public.index_page()', player, 6.3), onPlain(() => 'public.index_page()', reader, 6.7), onFull(() => 'public.index_page()', reader, 6.7)],
  log_page: [budget(() => 'public.log_page(null)', player, 14.8), onPlain(() => 'public.log_page(null)', reader, 14.2), onFull(() => 'public.log_page(null)', reader, 14.9)],
  my_characters_page: [budget(() => 'public.my_characters_page()', player, 4.0)],
  profile_page: [budget((f) => `public.profile_page('${f.theirs}')`, player, 6.6), onPlain((f) => `public.profile_page('${f.theirs}')`, reader, 6.8), onFull((f) => `public.profile_page('${f.theirs}')`, reader, 6.8)],
  queue_page: [budget(() => 'public.queue_page()', admin, 4.1)],
  record_page: [budget((f) => `public.record_page('${f.mine}', 'post', 1)`, player, 6.4)],
  results_page: [budget(() => 'public.results_page(1, 1)', player, 0.7)],
  search_posts: [budget(() => `public.search_posts('post', null, null, null, null, false, null, null, 5)`, player, 6.4)],
  search_suggest: [budget(() => `public.search_suggest('co', null, null, false, 5)`, player, 3.0)],
  search_threads: [budget(() => `public.search_threads('cold', null, null, null, null, false, null, null, 5)`, player, 6.7), onFull((f) => `public.search_threads('cold', '${f.mine}', null, null, null, false, null, null, 5)`, reader, 6.8)],
  season_page: [budget(() => `public.season_page('rankings', null, null, 1)`, player, 2.7)],
  thread_page: [budget((f) => `public.thread_page('${f.thread}', 1, null, 20, array['sweetie'])`, player, 16.2), onPlain((f) => `public.thread_page('${f.thread}', 1, null, 20, array['sweetie'])`, reader, 16.6), onFull((f) => `public.thread_page('${f.thread}', 1, null, 20, array['sweetie'])`, reader, 18.9)],
  updates_page: [budget(() => 'public.updates_page(null, null, null)', player, 2.1)],
};
/** The cases with every one on the base fixture before any other, each group in the order it came: the plain and full fixtures are made when the first case on one is reached. */
export function orderBaseFirst<T extends { c: { fixture: FixtureName } }>(cases: T[]): T[] {
  return [...cases.filter(({ c }) => c.fixture === 'base'), ...cases.filter(({ c }) => c.fixture !== 'base')];
}
/** Every case's key and budget in megabytes, in the order of BUDGETS. */
export const budgetList = (): Record<string, number> => Object.fromEntries(Object.entries(BUDGETS).flatMap(([n, cs]) => cs.map((c) => [caseKey(n, c), c.mb] as const)));

/** A budget is its measurement rounded up to one decimal, plus this much room (megabytes). */
const ROOM_MB = 0.3;
/** The least gap that asks for a budget to be lowered: twice the room, so a budget set by the rule is never asked to be lowered at once. */
const FLOOR_MB = 2 * ROOM_MB;

/**
 * One line for each fault: a screen function with no case (of any fixture); a case for a name that is no screen function; a measurement over its budget; a measurement under its
 * budget by more than the larger of a tenth of the budget and FLOOR_MB, so the budget is to be lowered. `budgets` and `measured` are in megabytes, by the case's key (`caseKey`:
 * the function's name, and the fixture in parentheses for a case that is not on the base fixture), and a fault names the case by that key; a figure prints with
 * three decimals so a small excess is visible.
 */
export function budgetFaults(names: string[], budgets: Record<string, number>, measured: Record<string, number>): string[] {
  const out: string[] = [];
  const named = new Set(Object.keys(budgets).map(caseName));
  for (const n of [...names].sort()) {
    if (!named.has(n)) out.push(`${n}: it is a screen function with no budget`);
  }
  for (const k of Object.keys(budgets).sort()) {
    if (!names.includes(caseName(k))) out.push(`${k}: it has a budget and is no screen function`);
    const m = measured[k];
    if (m === undefined) continue;
    const b = budgets[k]!;
    if (m > b) out.push(`${k}: it kept ${m.toFixed(3)} MB, over its budget of ${b.toFixed(3)} MB`);
    else if (b - m > Math.max(b / 10, FLOOR_MB)) out.push(`${k}: it kept ${m.toFixed(3)} MB, far under its budget of ${b.toFixed(3)} MB; lower the budget`);
  }
  return out;
}

const mb = (bytes: number) => bytes / MB;

test('requireRecorded refuses a Postgres that is not the one the budgets were recorded on, and passes this one', () => {
  assert.throws(() => requireRecorded(16), /recorded on Postgres 17 and this is 16/);
  assert.throws(() => requireRecorded(18), /recorded on Postgres 17 and this is 18/);
  requireRecorded(17);
  requireRecorded();
});

test('every screen function keeps within its budget on a cold read, and no budget is far above it', () => {
  const f = fixture();
  // The plain and the full fixture are made only when the first case on one is reached, after every case on the base fixture: their rows and the statistics analyzed for them are
  // in the catalog cache of the cases that follow, and the base figures are the template's and the base fixture's, as they were recorded.
  const ids: Ids = { base: f, get plain() { return shapes().plain; }, get full() { return shapes().full; } };
  const names = screenNames(sql);
  const measured: Record<string, number> = {};
  const own = { mask: f.theirs, persona: f.persona };
  assert.deepEqual(onlineFaults(online(), own), [], 'who is online is not what the fixture pinned, before the first measurement');
  const cases = names.flatMap((n) => (BUDGETS[n] ?? []).map((c) => ({ key: caseKey(n, c), c })));
  for (const { key, c } of orderBaseFirst(cases)) measured[key] = mb(kept(c.call(ids), c.as(ids)));
  assert.deepEqual(onlineFaults(online(), own), [], 'who is online is not what the fixture pinned, after the last measurement');
  const table = [...names.filter((n) => !(n in BUDGETS)).map((n) => `${n}: not measured`), ...cases.map(({ key }) => `${key}: ${measured[key]!.toFixed(3)} MB`)].sort().join('\n');
  const budgets = budgetList();
  const faults = budgetFaults(names, budgets, measured);
  const over = cases.filter(({ key }) => measured[key]! > budgets[key]!);
  const where = over.map(({ key, c }) => `\n${key}, its largest contexts on a cold read:\n${contexts(c.call(ids), c.as(ids))}`).join('');
  assert.deepEqual(faults, [], `${faults.join('\n')}\nmeasured:\n${table}${where}`);
  console.log(`measured (MB kept by a fresh connection after the first call):\n${table}`);
});

test('no screen read runs a language sql function as a function, but the ones listed with a reason', () => {
  const f = fixture();
  const ids: Ids = { base: f, get plain() { return shapes().plain; }, get full() { return shapes().full; } };
  const names = screenNames(sql);
  const cases = names.flatMap((n) => (BUDGETS[n] ?? []).map((c) => ({ key: caseKey(n, c), c })));
  assert.deepEqual(exemptionFaults(SQL_EXEMPT), []);
  const reached: Record<string, string[]> = {};
  for (const { key, c } of orderBaseFirst(cases)) reached[key] = calledSqlFunctions(c.call(ids), c.as(ids));
  const faults = sqlFunctionFaults(reached, SQL_EXEMPT);
  assert.deepEqual(faults, [], faults.join('\n'));
  const stale = staleExemptions(reached, SQL_EXEMPT);
  assert.deepEqual(stale, [], stale.join('\n'));
});

test('staleExemptions names an exemption no case reached, and none that one did', () => {
  const reached = { 'p (full)': ['h1'], q: [] as string[] };
  const why = 'x'.repeat(20);
  assert.deepEqual(staleExemptions(reached, [['h1', why]]), []);
  assert.deepEqual(staleExemptions(reached, [['h1', why], ['gone', why]]), ['gone: it is on the exemption list and no case ran it as a language sql function; take it off the list']);
  assert.equal(staleExemptions({}, [['h1', why]]).length, 1, 'with no case at all every exemption is stale');
  assert.deepEqual(staleExemptions(reached, []), []);
});

test('exemptionFaults holds the reason to 20 characters and names a name listed twice', () => {
  assert.deepEqual(exemptionFaults([['a', 'x'.repeat(20)], ['b', 'x'.repeat(19)], ['c', `  ${'x'.repeat(19)}  `], ['d', '']]), [
    `b: its exemption reason is 19 characters, under 20`, `c: its exemption reason is 19 characters, under 20`, `d: its exemption reason is 0 characters, under 20`]);
  assert.deepEqual(exemptionFaults([['a', 'x'.repeat(20)], ['a', 'y'.repeat(20)]]), ['a: it is on the exemption list twice']);
  assert.deepEqual(exemptionFaults([]), []);
});

test('sqlFunctionFaults names each function not exempt with the first case that reached it', () => {
  const reached = { 'p (plain)': ['h1', 'h2'], 'p (full)': ['h2', 'h3'], q: [] as string[] };
  const named = sqlFunctionFaults(reached, []);
  assert.equal(named.length, 3);
  assert.match(named[0]!, /^h1: .* that p \(plain\) ran as a function/u);
  assert.match(named[1]!, /^h2: .* that p \(plain\) ran as a function/u, 'the first case in order is the one named');
  assert.match(named[2]!, /^h3: .* that p \(full\) ran as a function/u);
  assert.deepEqual(sqlFunctionFaults(reached, [['h1', 'x'.repeat(20)], ['h2', 'x'.repeat(20)], ['h3', 'x'.repeat(20)]]), []);
  assert.equal(sqlFunctionFaults(reached, [['h2', 'x'.repeat(20)]]).length, 2);
});

test('the helper check names a planted language sql function a read calls, and not once it is exempt or plpgsql', () => {
  const f = fixture();
  const read = 'public.cold_poison_read()';
  const plant = (lang: 'sql' | 'plpgsql') => sql(`
    create or replace function public.cold_poison_helper(x integer) returns integer language ${lang} stable set search_path = public, pg_temp
      as $p$ ${lang === 'sql' ? 'select x + 1' : 'begin return x + 1; end'} $p$;
    create or replace function public.cold_poison_read() returns integer language plpgsql stable set plan_cache_mode = force_generic_plan
      as $p$ begin return public.cold_poison_helper(1); end $p$;
    grant execute on function public.cold_poison_read() to authenticated; revoke execute on function public.cold_poison_read() from public, anon;`);
  const faults = (exempt: ReadonlyArray<readonly [string, string]>) => sqlFunctionFaults({ cold_poison_read: calledSqlFunctions(read, f.player) }, exempt);
  try {
    plant('sql');
    const named = faults([]);
    assert.equal(named.length, 1, JSON.stringify(named));
    assert.match(named[0]!, /^cold_poison_helper: .* that cold_poison_read ran as a function/u);
    assert.deepEqual(faults([['cold_poison_helper', 'planted by the helper check poison']]), [], 'with its name on the exemption list it is not named');
    plant('plpgsql');
    assert.deepEqual(calledSqlFunctions(read, f.player), [], 'a plpgsql function is not a language sql function');
    assert.deepEqual(faults([]), [], 'replaced by plpgsql it is not named');
  } finally {
    sql('drop function if exists public.cold_poison_read(); drop function if exists public.cold_poison_helper(integer)');
  }
});

/** Whether a document part holds anything: a non-empty array or object, or any other value but null. */
const holds = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && (typeof v !== 'object' || Object.keys(v).length > 0));

test('every plain and full case answers a document, and the full ones hold what they were made to and the plain ones none of it', () => {
  const ids: Ids = { base: fixture(), ...shapes() };
  const doc = (name: string, fx: FixtureName) => { const c = BUDGETS[name]!.find((x) => x.fixture === fx)!; return answer(c.call(ids), c.as(ids)); };
  const thread = (fx: FixtureName) => { const d = doc('thread_page', fx); return { polls: d.polls, origin: d.origin, rewinds: d.rewinds }; };
  const full = thread('full'), plain = thread('plain');
  for (const k of ['polls', 'origin', 'rewinds'] as const) {
    assert.ok(holds(full[k]), `thread_page (full) holds no ${k}: ${JSON.stringify(full[k])}`);
    assert.ok(!holds(plain[k]), `thread_page (plain) holds ${k}: ${JSON.stringify(plain[k])}`);
  }
  assert.ok((doc('alerts_page', 'full').alerts as unknown[]).length >= 3, 'alerts_page (full) holds the 3 alerts the fixture wrote, and the ones the writers made');
  assert.equal((doc('alerts_page', 'plain').alerts as unknown[]).length, 0, 'alerts_page (plain) holds no alert');
  const logRows = (fx: FixtureName) => Object.entries((doc('log_page', fx).sources ?? {}) as Record<string, unknown>).filter(([, v]) => holds(v)).map(([k]) => k);
  assert.ok(logRows('full').length > 0, 'log_page (full) holds no row');
  assert.deepEqual(logRows('plain'), [], 'log_page (plain) holds rows');
  for (const n of ['boot', 'profile_page', 'board_page', 'index_page']) {
    for (const fx of ['plain', 'full'] as const) assert.ok(Object.keys(doc(n, fx)).length > 0, `${n} (${fx}) answered an empty document`);
  }
});

test('orderBaseFirst puts every case on the base fixture before any other, and keeps each group\'s order', () => {
  const mk = (key: string, fixture: FixtureName) => ({ key, c: { fixture } });
  const got = orderBaseFirst([mk('a (plain)', 'plain'), mk('a', 'base'), mk('b (full)', 'full'), mk('b', 'base'), mk('c', 'base')]).map((x) => x.key);
  assert.deepEqual(got, ['a', 'b', 'c', 'a (plain)', 'b (full)']);
});

test('the guard names a function that reads acts_public thirty times as over thread_page\'s budget', () => {
  const f = fixture();
  const reads = Array.from({ length: 30 }, () => 'select a.id from public.acts_public a join public.acts_public b on b.id = a.id join public.acts_public c on c.id = a.id join public.acts_public d on d.id = a.id').join(' union all ');
  const create = `create function public.cold_poison_page() returns bigint language plpgsql stable set plan_cache_mode = force_generic_plan as $p$
      begin return (select count(*) from (${reads}) x); end $p$;
    grant execute on function public.cold_poison_page() to authenticated; revoke execute on function public.cold_poison_page() from public, anon;`;
  try {
    sql(create);
    const m = mb(kept('public.cold_poison_page()', f.player));
    const budget = BUDGETS.thread_page?.find((c) => c.fixture === 'base')?.mb ?? 0;
    const faults = budgetFaults(['cold_poison_page'], { cold_poison_page: budget }, { cold_poison_page: m });
    assert.ok(faults.some((x) => /^cold_poison_page: it kept [\d.]+ MB, over its budget of/.test(x)), `kept ${m.toFixed(3)} MB against thread_page's ${budget.toFixed(3)} MB: ${JSON.stringify(faults)}`);
  } finally {
    sql('drop function if exists public.cold_poison_page()');
  }
});

test('onlineFaults names another mask online, the fixture\'s mask gone and its persona gone, and sees each in the database', () => {
  const own = { mask: 'a', persona: 'm' };
  const other = `b: it is online and is not the fixture's mask; the online boxes would call their helpers for it`;
  const gone = `a: the fixture's mask is not online; the online boxes would name nobody and plan no helper`;
  const unlisted = `m: the fixture's persona is not listed for a post inside the window; a board's box would read no staff post`;
  assert.deepEqual(onlineFaults({ masks: ['a'], staff: ['m'] }, own), []);
  assert.deepEqual(onlineFaults({ masks: ['a'], staff: ['m', 'n'] }, own), [], 'another persona listed beside the fixture\'s is no fault');
  assert.deepEqual(onlineFaults({ masks: ['a', 'b'], staff: ['m'] }, own), [other]);
  assert.deepEqual(onlineFaults({ masks: [], staff: ['m'] }, own), [gone]);
  assert.deepEqual(onlineFaults({ masks: ['a'], staff: ['n'] }, own), [unlisted]);
  assert.deepEqual(onlineFaults({ masks: ['b'], staff: [] }, own), [other, gone, unlisted]);
  /* The poisons, each committed as an earlier file or a slow machine would leave it and taken back in its `finally`. */
  const f = fixture(), mine = { mask: f.theirs, persona: f.persona };
  const named = (what: string) => onlineFaults(online(), mine).map((x) => x.replace(/:.*$/u, `: ${what}`));
  assert.deepEqual(onlineFaults(online(), mine), []);
  /* An earlier file's mask, reached inside the window. */
  try {
    sql(`insert into presence (character, place_kind, place_since, online_since, seen_at) values ('${f.mate}', 'index', now(), now(), now())`);
    assert.deepEqual(onlineFaults(online(), mine), [`${f.mate}: it is online and is not the fixture's mask; the online boxes would call their helpers for it`]);
  } finally {
    sql(`delete from presence where character = '${f.mate}'`);
  }
  /* The fixture's mask, out of the window. */
  try {
    sql(`update presence set seen_at = now() - interval '1 day' where character = '${f.theirs}'`);
    assert.deepEqual(named('gone'), [`${f.theirs}: gone`]);
    assert.match(onlineFaults(online(), mine)[0]!, /the fixture's mask is not online/u);
  } finally {
    sql(`update presence set seen_at = now() where character = '${f.theirs}'`);
  }
  /* The fixture's persona, no longer listed: a retired persona is in no box, as one whose post has left the window is in none. */
  try {
    sql(`update characters set retired_at = now() where id = '${f.persona}'`);
    assert.deepEqual(named('unlisted'), [`${f.persona}: unlisted`]);
    assert.match(onlineFaults(online(), mine)[0]!, /the fixture's persona is not listed/u);
  } finally {
    sql(`update characters set retired_at = null where id = '${f.persona}'`);
  }
  assert.deepEqual(onlineFaults(online(), mine), []);
});

test('budgetFaults names a function with no budget, a budget with no function and a measurement far under its budget', () => {
  const faults = budgetFaults(['a_page', 'b_page', 'c_page'], { a_page: 10, c_page: 12, gone_page: 5 }, { a_page: 10, c_page: 4, gone_page: 5 });
  assert.deepEqual(faults, [
    'b_page: it is a screen function with no budget',
    'c_page: it kept 4.000 MB, far under its budget of 12.000 MB; lower the budget',
    'gone_page: it has a budget and is no screen function',
  ]);
  assert.deepEqual(budgetFaults(['a_page'], { a_page: 10 }, { a_page: 10 }), [], 'at the budget is allowed');
  assert.equal(budgetFaults(['a_page'], { a_page: 10 }, { a_page: 10.1 }).length, 1, 'over by a tenth of a megabyte is a fault');
  assert.match(budgetFaults(['a_page'], { a_page: 10 }, { a_page: 10.1234 })[0]!, /kept 10.123 MB, over its budget of 10.000 MB/, 'a fault prints three decimals');
});

test('budgetFaults names a case with its fixture, takes a function with one case of any fixture as budgeted, and every screen function has a base case', () => {
  const budgets = { 'a_page': 10, 'a_page (plain)': 4, 'a_page (full)': 12, 'b_page (plain)': 3, 'gone_page (full)': 5 };
  const measured = { 'a_page': 10, 'a_page (plain)': 4.5, 'a_page (full)': 7, 'b_page (plain)': 3, 'gone_page (full)': 5 };
  assert.deepEqual(budgetFaults(['a_page', 'b_page', 'c_page'], budgets, measured), [
    'c_page: it is a screen function with no budget',
    'a_page (full): it kept 7.000 MB, far under its budget of 12.000 MB; lower the budget',
    'a_page (plain): it kept 4.500 MB, over its budget of 4.000 MB',
    'gone_page (full): it has a budget and is no screen function',
  ]);
  assert.equal(caseKey('a_page', { fixture: 'base' }), 'a_page');
  assert.equal(caseKey('a_page', { fixture: 'full' }), 'a_page (full)');
  assert.equal(caseName('a_page (plain)'), 'a_page');
  assert.equal(caseName('a_page'), 'a_page');
  // The seven pages the design stages have the plain and the full case, beside the base one; each is on its own fixture, and no function is without a base case.
  for (const n of ['thread_page', 'board_page', 'log_page', 'boot', 'profile_page', 'alerts_page', 'index_page']) {
    assert.deepEqual(BUDGETS[n]!.map((c) => c.fixture), ['base', 'plain', 'full'], `${n} has a base, a plain and a full case`);
  }
  for (const [n, cs] of Object.entries(BUDGETS)) assert.ok(cs.some((c) => c.fixture === 'base'), `${n} has no case on the base fixture`);
});

test('the far-under gap is the larger of a tenth of the budget and 0.6 MB', () => {
  const far = (b: number, m: number) => budgetFaults(['a_page'], { a_page: b }, { a_page: m }).length === 1;
  // A large budget: the tenth decides (1.0 MB), not the floor.
  assert.equal(far(10, 9.2), false, 'budget 10, measured 9.2: allowed');
  assert.equal(far(10, 8.9), true, 'budget 10, measured 8.9: a fault');
  // A small budget: the floor decides (0.6 MB), not the tenth (0.25 MB).
  assert.equal(far(2.5, 2.0), false, 'budget 2.5, measured 2.0: allowed');
  assert.equal(far(2.5, 1.8), true, 'budget 2.5, measured 1.8: a fault');
  assert.equal(far(2.5, 1.95), false, 'budget 2.5, measured 1.95: inside the floor, allowed');
});

test('keptBytes counts the catalog cache by what it uses, so a new cache block alone moves a figure only by what the block holds', () => {
  const kB = 1024;
  // The figures #968 measured for board_page: a fresh database's cache holds 2227 kB with 2188 kB used; after the files before this one it holds 4284 kB with 2340
  // kB used. The new 2 MB block is the whole difference in blocks, and 152 kB is the difference in use. The plans (`others`) are the same.
  const before: Held = { others: 7 * MB, cacheTotal: 2227 * kB, cacheFree: (2227 - 2188) * kB, caches: 1 };
  const step: Held = { others: 7 * MB, cacheTotal: 4284 * kB, cacheFree: (4284 - 2340) * kB, caches: 1 };
  assert.equal(keptBytes(before, step), (2340 - 2188) * kB, 'a cache block step counts only the bytes the cache now uses');
  assert.deepEqual(budgetFaults(['a_page'], { a_page: 7.5 }, { a_page: mb(7 * MB + keptBytes(before, step)) }), [], 'a step alone does not take a function over its budget');
});

test('keptBytes counts every other context by its blocks, so a plan that grows is over its budget', () => {
  const kB = 1024;
  const before: Held = { others: 7 * MB, cacheTotal: 2227 * kB, cacheFree: 92 * kB, caches: 1 };
  // A plan 1 MB larger: one more megabyte of CachedPlan blocks (they hang under CacheMemoryContext but are contexts of their own), and the cache unchanged.
  const grown: Held = { ...before, others: 8 * MB };
  assert.equal(keptBytes(before, grown), MB);
  assert.equal(budgetFaults(['a_page'], { a_page: 7.5 }, { a_page: mb(7 * MB + keptBytes(before, grown)) }).length, 1, 'a plan 1 MB larger is over');
});

test('keptBytes refuses a reading with no catalog cache, or more than one', () => {
  const h: Held = { others: MB, cacheTotal: MB, cacheFree: 0, caches: 1 };
  assert.throws(() => keptBytes({ ...h, caches: 0 }, h), /before the call the connection had 0 contexts named CacheMemoryContext/);
  assert.throws(() => keptBytes(h, { ...h, caches: 2 }), /after the call the connection had 2 contexts named CacheMemoryContext/);
});

test('heldPair reads the first and last lines of a cold read, and refuses an output that is not two readings', () => {
  const h = { others: 1, cacheTotal: 2, cacheFree: 1, caches: 1 };
  const line = JSON.stringify(h);
  assert.deepEqual(heldPair(`${line}\n${JSON.stringify({ ...h, others: 5 })}`), [h, { ...h, others: 5 }]);
  assert.throws(() => heldPair(line), /no reading of the memory contexts/, 'one reading is not two');
  assert.throws(() => heldPair(`${line}\nnull`), /no reading of the memory contexts/, 'a last line of JSON that is no object');
  assert.throws(() => heldPair(`${line}\nCOMMIT`), /no reading of the memory contexts/, 'a last line that is not a reading');
  assert.throws(() => heldPair(`${line}\n${JSON.stringify({ ...h, others: '5' })}`), /no reading of the memory contexts/, 'a field that is not a number');
});
