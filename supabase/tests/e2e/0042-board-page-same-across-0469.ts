/**
 * board_page answers the same document after 0469 as before it (docs/plans/2026-12-03-cold-reads-plan.md, Task 5; supabase/migrations/0469_board_page_staged.sql). The migration writes the function again as a few plpgsql
 * steps instead of one statement of 14 CTEs and a select of fifteen parts, and "the same argument, the same JSON" is what it promises, so this file is its proof: on a database of its own, made here beside the scratch one
 * tools/test-sql.mjs made, from the migrations before 0469 and the test instance's fixtures, it writes the cold-read fixtures (docs/plans/2026-12-03-cold-reads-design.md, section 4; supabase/tests/e2e/cold-shapes.ts, the
 * file the budget test makes them with) and the boards of its own that those leave plain, and records board_page's answer for each.
 *
 * The boards: the plain and the full fixture's (one thread of 33 posts; a spun thread); `many`, 45 plain threads on three pages with some read and some viewed; `rich`, an open board with two live pins, a pin ended by an admin,
 * two live board plays (the banner), a thread moved away (a stub), a saved state, a release, a tally, the reader's own reactions, reading, views, an online character and profiles; `ended`, whose only pin was ended by an admin and
 * whose only board play was ended by an admin too (the page probes true and the helpers answer nothing) and from which a thread moved longer ago than the stubs are kept; `empty`, with no thread; the system board with a staff thread pinned (a sticky); a board merged into `rich`; a board made
 * by a move that has ended (it falls back); and `other`, the board a thread moved to. Each is read as the reader, as the other account, as a third account and as anon (which the function is not granted to, so its refusal is
 * compared as the text it raises), for the first page, a middle page, the last page, a page past the end, page 0 and no page; a board by its id; a slug no board has; and `effect_cards` naming the cards of the marked Acts, naming
 * one of them, naming none and null.
 *
 * Everything is read in one transaction: the answers before 0469, the migration, then the answers after, so the clock (`now()`, which the presence window and the plays' ends read) is the same on both sides and no field is left out.
 * A fault names the case and the keys that differ. The cases must also hold something in every part of the document, so that the comparison cannot pass over an empty part.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore, insideOne } from './psql-db.ts';
import { makeShapes } from './cold-shapes.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();

/** What the extra boards made: three accounts and the slugs of the boards. */
interface Extras { reader: string; other: string; third: string; many: string; rich: string; ended: string; empty: string; sys: string; merged: string; fall: string; otherBoard: string; paged: string; timed: string }

/** The boards of this file's own, written as the SQL suite's own fixtures write them (tests.*), with the triggers on, so the kept tables are the ones the migrations' triggers keep. */
function makeExtras(run: (text: string) => string): Extras {
  const tag = `${process.pid}-${Date.now()}`;
  const out = run(`
    do $x$
    declare
      xa uuid := tests.account('bp-${tag}-a'); xb uuid := tests.account('bp-${tag}-b'); xc uuid := tests.account('bp-${tag}-c');
      a1 uuid := tests.character(xa, 'Bp ${tag} One', 'alpha', now() - interval '60 days');
      a2 uuid := tests.character(xa, 'Bp ${tag} Two', 'beta', now() - interval '60 days');
      b1 uuid := tests.character(xb, 'Bp ${tag} Three', 'beta', now() - interval '60 days');
      c1 uuid := tests.character(xc, 'Bp ${tag} Four', 'alpha', now() - interval '60 days');
      boss uuid;
      many uuid; rich uuid; other uuid; sysb uuid; ended uuid; empty uuid; merged uuid; fall uuid; target uuid;
      t uuid; tp1 uuid; tp2 uuid; tp3 uuid; tmoved uuid; tsys uuid; i integer;
      paged uuid; pgt uuid; tm uuid; tm2 uuid; pgp uuid; pgb uuid; pgm uuid; timed uuid; tt uuid; p1 uuid; pin1 uuid; pin2 uuid; pin3 uuid; ban1 uuid; ban2 uuid; endpin uuid; cb uuid; me uuid; ce uuid; mv uuid;
    begin
      -- The cards the plays below name.
      insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, pins) values
        ('bpbanner', 'Bp Banner', 'sweet', 'rare', 'cast', '{thread}', interval '3 days', true),
        ('bpquake', 'Bp Quake', 'salty', 'legendary', 'cast', '{board}', interval '3 days', false),
        ('bpglow', 'Bp Glow', 'salty', 'legendary', 'cast', '{board}', interval '3 days', false)
      on conflict (key) do nothing;
      insert into move_kinds (key, structural, shapes_board, lasting) values ('moveThread', false, false, true), ('mergeBoard', true, true, true), ('createBoard', true, true, true) on conflict do nothing;
      insert into characters (name, name_key, name_look, staff, staff_kind, debuted_at) values ('Bp ${tag} Boss', 'bptagboss', 'bptagboss', 'bp-${tag}-boss', 'persona', now() - interval '90 days') returning id into boss;
      insert into character_profiles (character, title, signature) values (a1, 'The First', 'Sig one'), (b1, 'The Third', 'Sig three');

      -- many: 45 plain threads (three pages), the page a signed-in reader reads: some read, some viewed.
      insert into boards (slug, name) values ('bp-many-${tag}', 'Bp Many ${tag}') returning id into many;
      for i in 1 .. 45 loop
        insert into threads (board, title) values (many, 'Many ' || i) returning id into t;
        perform tests.post((array[a1, b1, c1])[1 + i % 3], t, 'Many post ' || i, now() - interval '5 days' + i * interval '10 minutes');
        if i % 4 = 0 then insert into reading (account, thread, furthest_seq) values (xa, t, 1); end if;
        if i % 5 = 0 then insert into thread_view_counts (thread, views, counted_at) values (t, i, now()); end if;
      end loop;

      -- other: a board a thread was moved to, and the board it was moved from (rich).
      insert into boards (slug, name) values ('bp-other-${tag}', 'Bp Other ${tag}') returning id into other;
      insert into boards (slug, name) values ('bp-rich-${tag}', 'Bp Rich ${tag}') returning id into rich;
      insert into threads (board, title) values (rich, 'Rich pinned one') returning id into tp1;
      insert into threads (board, title) values (rich, 'Rich pinned two') returning id into tp2;
      insert into threads (board, title) values (rich, 'Rich plain') returning id into tp3;
      insert into threads (board, title) values (rich, 'Rich moved away') returning id into tmoved;
      perform tests.post(a1, tp1, 'One.', now() - interval '3 hours');
      p1 := tests.post(b1, tp1, 'One, again.', now() - interval '2 hours 50 minutes');
      perform tests.post(b1, tp2, 'Two.', now() - interval '2 hours');
      perform tests.post(c1, tp3, 'Three.', now() - interval '1 hour');
      perform tests.post(a1, tmoved, 'Moving.', now() - interval '5 hours');
      perform set_config('kayfabb.staff_writer', 'on', true);
      mv := tests.act(boss, 'move', tmoved, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('thread', tmoved, 'board', other)), null, now() - interval '4 hours');
      perform rebuild_thread_places(array[tmoved]);
      -- pins: two live thread plays that pin, one ended by an admin (card_end) and one over by time; a board play for the banner (two, one ended).
      pin1 := tests.act(a1, 'card', tp1, jsonb_build_object('card', 'bpbanner', 'reach', 'thread', 'thread', tp1, 'message', 'Look here.'), p1, now() - interval '2 hours');
      insert into play_reach (play, reach, thread, pins_board, ends_at) values (pin1, 'thread', tp1, rich, now() + interval '2 days');
      pin2 := tests.act(b1, 'card', tp2, jsonb_build_object('card', 'bpbanner', 'reach', 'thread', 'thread', tp2, 'message', 'And here.'), (select id from acts where thread = tp2 and seq = 1), now() - interval '1 hour 30 minutes');
      insert into play_reach (play, reach, thread, pins_board, ends_at) values (pin2, 'thread', tp2, rich, now() + interval '2 days');
      endpin := tests.act(a1, 'card', tp3, jsonb_build_object('card', 'bpbanner', 'reach', 'thread', 'thread', tp3), (select id from acts where thread = tp3 and seq = 1), now() - interval '1 hour 20 minutes');
      insert into play_reach (play, reach, thread, pins_board, ends_at) values (endpin, 'thread', tp3, rich, now() + interval '2 days');
      perform set_config('kayfabb.card_end_writer', 'on', true);
      ce := tests.act(null, 'card_end', tp3, '{"by": "admin", "why": "reversed"}', endpin, now() - interval '1 hour');
      ban1 := tests.act(a1, 'card', tp1, jsonb_build_object('card', 'bpquake', 'reach', 'board', 'board', rich, 'message', 'Shaking.'), null, now() - interval '1 hour 10 minutes');
      insert into play_reach (play, reach, board, ends_at) values (ban1, 'board', rich, now() + interval '2 days');
      ban2 := tests.act(b1, 'card', tp1, jsonb_build_object('card', 'bpglow', 'reach', 'board', 'board', rich), null, now() - interval '1 hour 5 minutes');
      insert into play_reach (play, reach, board, ends_at) values (ban2, 'board', rich, now() + interval '2 days');
      -- what hangs on the marked Acts: a saved state, a release, a tally and the reader's own reaction.
      insert into effect_state (play, state, saved_by, saved_at) values (pin1, '{"x": 1}', a1, now() - interval '30 minutes'), (ban1, '{"y": 2}', a1, now() - interval '20 minutes');
      insert into effect_releases (account, play) values (xa, pin1);
      insert into reaction_tallies (act, kind, count) values (pin1, 'up', 2), (ban1, 'up', 1);
      insert into reactions (act, reactor_character, reactor_account, kind, slot) values (pin1, a2, xa, 'up', 1), (pin1, c1, xc, 'up', 1), (ban1, a2, xa, 'up', 1);
      insert into reading (account, thread, furthest_seq) values (xa, tp1, 1), (xb, tp2, 1);
      insert into thread_view_counts (thread, views, counted_at) values (tp1, 7, now()), (tp3, 3, now());
      insert into presence (character, place_kind, place, board, place_since, online_since, seen_at) values (c1, 'board', rich, rich, now(), now(), now());

      -- ended: a board whose only pin and only board play are ended by an admin (card_end), so the probes say yes and the helpers say nothing;
      insert into boards (slug, name) values ('bp-ended-${tag}', 'Bp Ended ${tag}') returning id into ended;
      insert into threads (board, title) values (ended, 'Ended pin thread') returning id into t;
      perform tests.post(a1, t, 'Ended.', now() - interval '3 hours');
      pin3 := tests.act(a1, 'card', t, jsonb_build_object('card', 'bpbanner', 'reach', 'thread', 'thread', t), (select id from acts where thread = t and seq = 1), now() - interval '2 hours');
      insert into play_reach (play, reach, thread, pins_board, ends_at) values (pin3, 'thread', t, ended, now() + interval '2 days');
      perform tests.act(null, 'card_end', t, '{"by": "admin", "why": "reversed"}', pin3, now() - interval '1 hour');
      ban1 := tests.act(a1, 'card', t, jsonb_build_object('card', 'bpquake', 'reach', 'board', 'board', ended), null, now() - interval '3 days');
      insert into play_reach (play, reach, board, ends_at) values (ban1, 'board', ended, now() + interval '2 days');
      perform tests.act(null, 'card_end', t, '{"by": "admin", "why": "reversed"}', ban1, now() - interval '2 days');

      -- a thread that moved off this board longer ago than the stubs are kept: the board once had a departure, and shows none.
      insert into threads (board, title) values (ended, 'Moved long ago') returning id into target;
      perform tests.post(a1, target, 'Old.', now() - interval '12 days');
      mv := tests.act(boss, 'move', target, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('thread', target, 'board', other)), null, now() - interval '10 days');
      perform rebuild_thread_places(array[target]);

      -- paged: three pages, with a live pin, a live board play and, inside the stub window, a thread moved away and one moved away and back (a reversed move: the probe says yes and the stubs are empty).
      insert into boards (slug, name) values ('bp-paged-${tag}', 'Bp Paged ${tag}') returning id into paged;
      for i in 1 .. 45 loop
        insert into threads (board, title) values (paged, 'Paged ' || i) returning id into pgt;
        perform tests.post((array[a1, b1, c1])[1 + i % 3], pgt, 'Paged post ' || i, now() - interval '4 days' + i * interval '10 minutes');
        if i = 7 then tm := pgt; elsif i = 8 then tm2 := pgt; elsif i = 9 then tt := pgt; end if;
      end loop;
      pgp := tests.act(a1, 'card', tt, jsonb_build_object('card', 'bpbanner', 'reach', 'thread', 'thread', tt), (select id from acts where thread = tt and seq = 1), now() - interval '1 hour');
      insert into play_reach (play, reach, thread, pins_board, ends_at) values (pgp, 'thread', tt, paged, now() + interval '2 days');
      pgb := tests.act(b1, 'card', tt, jsonb_build_object('card', 'bpquake', 'reach', 'board', 'board', paged), null, now() - interval '50 minutes');
      insert into play_reach (play, reach, board, ends_at) values (pgb, 'board', paged, now() + interval '2 days');
      perform tests.act(boss, 'move', tm, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('thread', tm, 'board', other)), null, now() - interval '2 days');
      pgm := tests.act(boss, 'move', tm2, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('thread', tm2, 'board', other)), null, now() - interval '2 days');
      perform set_config('kayfabb.move_end_writer', 'on', true);
      perform tests.act(null, 'move_end', tm2, '{"why": "reversed", "by": "bp"}', pgm, now() - interval '1 day');
      perform rebuild_thread_places(array[tm, tm2]);
      insert into reading (account, thread, furthest_seq) values (xa, tt, 1);

      -- timed: plays whose reach ended a second ago and at the moment this block began (both over when read), and none live.
      insert into boards (slug, name) values ('bp-timed-${tag}', 'Bp Timed ${tag}') returning id into timed;
      insert into threads (board, title) values (timed, 'Timed thread') returning id into t;
      perform tests.post(a1, t, 'Timed.', now() - interval '3 hours');
      pin3 := tests.act(a1, 'card', t, jsonb_build_object('card', 'bpbanner', 'reach', 'thread', 'thread', t), (select id from acts where thread = t and seq = 1), now() - interval '2 hours');
      insert into play_reach (play, reach, thread, pins_board, ends_at) values (pin3, 'thread', t, timed, now() - interval '1 second');
      ban1 := tests.act(a1, 'card', t, jsonb_build_object('card', 'bpquake', 'reach', 'board', 'board', timed), null, now() - interval '3 hours');
      insert into play_reach (play, reach, board, ends_at) values (ban1, 'board', timed, now());

      -- empty: a board with no thread at all.
      insert into boards (slug, name) values ('bp-empty-${tag}', 'Bp Empty ${tag}') returning id into empty;

      -- sys: a system board with a staff thread pinned (a sticky) and one plain thread.
      select id into sysb from boards where is_system;
      insert into threads (board, title) values (sysb, 'Sticky thread') returning id into tsys;
      perform tests.post(boss, tsys, 'Staff words.', now() - interval '6 hours');
      insert into threads (board, title) values (sysb, 'Plain on the system board') returning id into t;
      perform tests.post(a1, t, 'Plain.', now() - interval '1 hour');
      insert into staff_pin_events (thread, season, event) values (tsys, (select s.id from seasons s where s.ends_at is null), 'pinned');

      -- closed: one merged into rich, one made by a move that has ended (it falls back).
      insert into boards (slug, name) values ('bp-merged-${tag}', 'Bp Merged ${tag}') returning id into merged;
      insert into threads (board, title) values (merged, 'On a merged board') returning id into t;
      perform tests.post(a1, t, 'Merged.', now() - interval '1 day');
      perform tests.act(boss, 'move', t, jsonb_build_object('kind', 'mergeBoard', 'params', jsonb_build_object('board', merged, 'into', rich)), null, now() - interval '12 hours');
      cb := tests.act(boss, 'move', t, jsonb_build_object('kind', 'createBoard', 'params', jsonb_build_object('name', 'Bp Fall ${tag}', 'fallback', other)), null, now() - interval '2 days');
      insert into boards (slug, name, created_by_act) values ('bp-fall-${tag}', 'Bp Fall ${tag}', cb) returning id into fall;
      perform set_config('kayfabb.move_end_writer', 'on', true);
      perform tests.act(null, 'move_end', t, '{"why": "expired", "by": "bp"}', cb, now() - interval '1 day');
      perform set_config('bp.ids', jsonb_build_object('reader', xa, 'other', xb, 'third', xc, 'many', 'bp-many-${tag}', 'rich', 'bp-rich-${tag}', 'ended', 'bp-ended-${tag}', 'empty', 'bp-empty-${tag}',
        'sys', (select slug from boards where is_system), 'merged', 'bp-merged-${tag}', 'fall', 'bp-fall-${tag}', 'otherBoard', 'bp-other-${tag}', 'paged', 'bp-paged-${tag}', 'timed', 'bp-timed-${tag}')::text, false);
    end $x$;
    analyze acts, threads, boards, play_reach, reactions, reaction_tallies, reading, thread_view_counts, effect_state, staff_pin_events, thread_departures, presence;
    select current_setting('bp.ids');`);
  return JSON.parse(out) as Extras;
}

interface Case { name: string; as: string | null; call: string; }

/** The keys of a board_page document, which the cases together must hold something in. */
const PARTS = ['board', 'closed', 'mergedInto', 'goesTo', 'fallback', 'stubs', 'total', 'page', 'threads', 'pins', 'stickies', 'banner', 'states', 'releases', 'tallies', 'mine', 'reading', 'views', 'characters', 'presence', 'unread'];
/** The lists the old function gave in no order. */
const UNORDERED = ['states', 'releases', 'tallies', 'mine', 'reading', 'views', 'characters'];
/** The parts no shape here fills (none: every part is held by some case). */
const KNOWN_EMPTY = new Set<string>();

test('board_page answers the same document after 0469 as before it, for plain boards, boards with pins, stubs, a sticky and a banner, closed boards and every page', () => {
  const old = databaseBefore('0469', 'bp');
  assert.equal(old.crossing, '0469_board_page_staged.sql', 'the migration this crosses is the one that stages board_page');
  const url = new URL(old.url).toString();
  const run = (text: string) => psqlOn(url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    const { plain, full } = makeShapes(run);
    const x = makeExtras(run);
    const cases: Case[] = [];
    const add = (who: string, as: string | null, slug: string, page: string, cards: string) =>
      cases.push({ name: `${who}, ${slug}, page ${page}, cards [${cards}]`, as, call: `public.board_page('${slug}', ${page === 'null' ? 'null::integer' : page}, ${cards === 'null' ? 'null::text[]' : `array[${cards}]::text[]`})` });
    const eachWho: [string, string | null][] = [['the reader', x.reader], ['the other account', x.other], ['the third account', x.third], ['anon', null]];
    const bothCards = `'bpbanner', 'bpquake'`;
    // The plain and the full fixture's boards: the thread of 33 posts and the spun thread.
    for (const [w, as] of [['the plain reader', plain.reader], ['the plain other account', plain.other], ['anon', null]] as [string, string | null][]) for (const p of ['1', '2']) add(w, as, plain.board, p, '');
    for (const [w, as] of [['the full reader', full.reader], ['the full other account', full.other], ['anon', null]] as [string, string | null][]) add(w, as, full.board, '1', `'sweetie'`);
    // The many board: every page, a page past the end, none and below one.
    for (const [w, as] of eachWho) for (const p of ['1', '2', '3', '4', '99', '0', 'null', '-5']) add(w, as, x.many, p, '');
    // The rich board: pins, banner, stubs, states, tallies, the reader's reactions, reading, views and presence, for each choice of cards.
    for (const [w, as] of eachWho) for (const cards of ['', bothCards, `'bpbanner'`, `'bpquake'`, 'null']) for (const p of ['1', '2']) add(w, as, x.rich, p, cards);
    // The paged board: a live pin, a board play and stubs, over three pages and past them.
    for (const [w, as] of eachWho) for (const p of ['1', '2', '3', '4']) add(w, as, x.paged, p, bothCards);
    // The boards with no live pin, no thread, a sticky, a closed one or a destination of a move.
    for (const [w, as] of eachWho) for (const b of [x.ended, x.timed, x.empty, x.sys, x.merged, x.fall, x.otherBoard]) for (const p of ['1', '2']) add(w, as, b, p, bothCards);
    // A board by its id, and a slug no board has.
    for (const [w, as] of eachWho) {
      cases.push({ name: `${w}, the rich board by its id`, as, call: `public.board_page((select b.id::text from boards b where b.slug = '${x.rich}'), 1, array[${bothCards}]::text[])` });
      cases.push({ name: `${w}, the closed board by its id`, as, call: `public.board_page((select b.id::text from boards b where b.slug = '${x.merged}'), 1, array[]::text[])` });
      add(w, as, 'no-such-board', '1', '');
      cases.push({ name: `${w}, a null slug`, as, call: `public.board_page(null, 1, array[]::text[])` });
    }

    // One transaction: every answer before, the migration, every answer after, and what differs.
    const record = (phase: 'b' | 'a') => cases.map((c, i) => `
      do $c$ begin
        perform ${c.as === null ? 'tests.become_anon()' : `tests.become('${c.as}')`};
        begin
          perform set_config('bp.${phase}${i}', coalesce((${c.call})::text, 'NULL'), true);
        exception when others then
          perform set_config('bp.${phase}${i}', 'ERROR ' || sqlstate || ' ' || sqlerrm, true);
        end;
        perform tests.unbecome();
      end $c$;`).join('\n');
    // The comparison runs as a function over the case's number, since a setting's name is built from it.
    const compare = `
      -- sprite on each trophy item is 0492's (docs/plans/2026-12-16-sprite-trophies-plan.md, Task 1), and this file runs the migrations after 0469 too; the comparison is of what 0469 promised, so the key 0492 added is left out of both sides, wherever a trophy item sits (an object that has a trophy key), and so is 0900's ended (docs/plans/2026-12-30-lost-belts-plan.md, Task 1).
      create function pg_temp.no_sprite(j jsonb) returns jsonb language plpgsql as $s$
      begin
        if jsonb_typeof(j) = 'object' then
          return (select coalesce(jsonb_object_agg(e.key, pg_temp.no_sprite(e.value)), '{}'::jsonb) from jsonb_each(case when j ? 'trophy' then j - 'sprite' - 'ended' else j end) e);
        elsif jsonb_typeof(j) = 'array' then
          return (select coalesce(jsonb_agg(pg_temp.no_sprite(e.value) order by e.ord), '[]'::jsonb) from jsonb_array_elements(j) with ordinality e(value, ord));
        end if;
        return j;
      end $s$;
      create function pg_temp.bp_doc(phase text, g integer) returns jsonb language plpgsql as $f$
      declare v text := current_setting('bp.' || phase || g);
      begin
        if v like 'ERROR %' or v = 'NULL' then return to_jsonb(v); end if;
        -- The lists the old function gave in no order (it had no ORDER BY, so their order was whatever the plan read them in) are compared as sets, each element sorted by its text; the staged function gives them in id order.
        return (select coalesce(jsonb_object_agg(e.key, case when e.key in (${UNORDERED.map((k) => `'${k}'`).join(', ')}) and jsonb_typeof(e.value) = 'array'
                                                          then (select coalesce(jsonb_agg(m order by m::text), '[]'::jsonb) from jsonb_array_elements(e.value) m) else e.value end), '{}'::jsonb) from jsonb_each(pg_temp.no_sprite(v::jsonb)) e);
      end $f$;`;
    const n = cases.length - 1;
    const final = `
      begin;
      ${record('b')}
      ${insideOne(old.remaining)}
      ${record('a')}
      ${compare}
      select 'SAME|' || count(*) filter (where pg_temp.bp_doc('b', g) = pg_temp.bp_doc('a', g)) || '|' || count(*) from generate_series(0, ${n}) g;
      select 'DIFF|' || g || '|' || coalesce((select string_agg(k, ',' order by k) from (select k from jsonb_object_keys(case when jsonb_typeof(pg_temp.bp_doc('b', g)) = 'object' then pg_temp.bp_doc('b', g) else '{}' end) k
          union select k from jsonb_object_keys(case when jsonb_typeof(pg_temp.bp_doc('a', g)) = 'object' then pg_temp.bp_doc('a', g) else '{}' end) k) ks
          where pg_temp.bp_doc('b', g) -> k is distinct from pg_temp.bp_doc('a', g) -> k), 'the whole answer (' || left(current_setting('bp.b' || g), 80) || ' / ' || left(current_setting('bp.a' || g), 80) || ')')
        from generate_series(0, ${n}) g where pg_temp.bp_doc('b', g) is distinct from pg_temp.bp_doc('a', g);
      select 'HOLDS|' || g || '|' || coalesce((select string_agg(e.key, ',') from jsonb_each(pg_temp.bp_doc('b', g)) e where e.value not in ('[]'::jsonb, '{}'::jsonb, 'null'::jsonb)), '')
        from generate_series(0, ${n}) g where current_setting('bp.b' || g) not like 'ERROR %' and current_setting('bp.b' || g) <> 'NULL';
      select 'NAMES|' || g from generate_series(0, ${n}) g where current_setting('bp.b' || g) not like 'ERROR %' and current_setting('bp.b' || g) <> 'NULL' and jsonb_array_length(pg_temp.bp_doc('b', g) #> '{presence,names}') > 0;
      select 'ERRS|' || g || '|' || left(current_setting('bp.b' || g), 100) from generate_series(0, ${n}) g where current_setting('bp.b' || g) like 'ERROR %' or current_setting('bp.b' || g) = 'NULL';
      rollback;`;
    const lines = run(final).split(/\r?\n/);
    const diffs = lines.filter((l) => l.startsWith('DIFF|')).map((l) => { const [, i, keys] = l.split('|'); return `${cases[Number(i)]!.name}: differs in ${keys}`; });
    const tally = lines.find((l) => l.startsWith('SAME|'))!.split('|');
    assert.deepEqual(diffs, [], `${diffs.length} of ${tally[2]} answers differ after 0469:\n${diffs.join('\n')}`);
    assert.equal(tally[1], String(cases.length), 'every case compared');
    // The cases hold something in every part, so an empty part is never what was compared.
    const held = new Set<string>();
    for (const l of lines.filter((l) => l.startsWith('HOLDS|'))) for (const k of (l.split('|')[2] ?? '').split(',')) if (k) held.add(k);
    const empty = PARTS.filter((k) => !held.has(k) && !KNOWN_EMPTY.has(k));
    assert.deepEqual(empty, [], `no case holds anything in: ${empty.join(', ')}`);
    assert.ok(lines.some((l) => l.startsWith('NAMES|')), 'some case has a character online on the board, so the presence box names someone');
    // Each answer that is an error or null is anon's or a board no one has, so it is not what was compared by accident.
    const errs = lines.filter((l) => l.startsWith('ERRS|')).map((l) => cases[Number(l.split('|')[1])]!.name);
    const expected = cases.filter((c) => c.as === null || c.name.includes('no-such-board') || c.name.includes('a null slug')).map((c) => c.name);
    assert.deepEqual(errs, expected, 'the only answers that are errors or null are anon\'s and the slugs no board has');
    console.log(`board_page: ${tally[1]} of ${tally[2]} answers equal across 0469; parts no case holds: ${PARTS.filter((k) => !held.has(k)).join(', ') || 'none'}`);
  } finally {
    old.drop();
  }
});
