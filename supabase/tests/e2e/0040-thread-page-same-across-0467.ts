/**
 * thread_page answers the same document before and after it was staged (docs/plans/2026-12-03-cold-reads-plan.md, Task 3; supabase/migrations/0467_thread_page_staged.sql). The migration writes the function
 * again as a few plpgsql steps instead of one statement of 43 CTEs, and "the same arguments, the same JSON" is what it promises, so this file is its proof: on a database of its own, made here beside the scratch
 * one tools/test-sql.mjs made, from the migrations before 0467 and the test instance's fixtures, it writes the cold-read fixtures of docs/plans/2026-12-03-cold-reads-design.md (section 4: the plain thread of 33
 * posts, and the full one: a spun thread with its origin's plays, a poll, an edit, a live rewind, a back that sprang, a visit with its quiz; supabase/tests/e2e/cold-shapes.ts, the file the budget test makes them
 * with) and the shapes the review of the staging named that those two lack, and records thread_page's answer for each as the reader, as another account and as anon.
 *
 * The shapes the fixtures lack, made here: a thread of 45 posts with a reply drawn under its third (a card that replies; `under` and `cut`), a board card, and a thread whose posts a worn-off play of a card that
 * keeps was up over (`kept`); polls on posts (public, secret, closed by its time) with ballots, and three threads spun from a poll, from a ballot and from a secret ballot (the origin is itself a poll); a post that
 * was edited and then rewound; a thread with live author veils (a veiled author) and a play that an admin ended; and a fourth thread that fills the parts the others leave empty: a fall that was spent, with a surface,
 * a saved state and a release on it, a post under an author's veil read by the author's owner, a poll of 51 voters (more than the 50 shown), and an infraction naming a visit, whose appeal was ruled on.
 *
 * The calls, for each thread: the first page, a middle page, the last page, a page past the last, an `in_seq` (and one past the thread's last), a `per_page` of 1, 10 and 100 (and 0 and 101, which are refused), and effect cards named and not. A thread that
 * does not exist answers null. anon cannot call it and its refusal is compared as the text it raises.
 *
 * Everything is read in one transaction: the answers before 0467, the migration, then the answers after, so the clock (`now()`, which several fields read) is the same on both sides and no field is left out. The
 * five lists a page never gave an order for (tallies, mine, faces, states and releases) are compared as sets (sorted), since the old statement left their order to the plan; every other list is compared as it stands.
 * A fault names the case and the keys that differ. The cases must also cover the document: a part of it that no case holds is named, so that the comparison cannot pass over an empty part.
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

/** The ids the extra shapes made. */
interface Extras { readerA: string; readerB: string; t45: string; tkept: string; tpolls: string; tfrompoll: string; tfromballot: string; tfromsecret: string; tedit: string; tveils: string; tfill: string }

/** The shapes the plain and the full fixture lack (see the header), written as the SQL suite's own fixtures write them, with the triggers on. */
function makeExtras(run: (text: string) => string): Extras {
  const tag = `${process.pid}-${Date.now()}`;
  const out = run(`
    do $x$
    declare
      xa uuid := tests.account('sa-${tag}-a'); xb uuid := tests.account('sa-${tag}-b'); xc uuid := tests.account('sa-${tag}-c');
      a1 uuid := tests.character(xa, 'Sa ${tag} One'); a2 uuid := tests.character(xa, 'Sa ${tag} Two'); b1 uuid := tests.character(xb, 'Sa ${tag} Three'); cutter uuid := tests.character(xc, 'Sa ${tag} Cutter');
      t45 uuid := tests.thread('Sa forty-five ${tag}'); tkept uuid := tests.thread('Sa kept ${tag}'); tpolls uuid := tests.thread('Sa polls ${tag}');
      tfp uuid := tests.thread('Sa spun from a poll ${tag}'); tfb uuid := tests.thread('Sa spun from a ballot ${tag}'); tfs uuid := tests.thread('Sa spun from a secret ballot ${tag}'); tedit uuid := tests.thread('Sa edited then rewound ${tag}');
      tveils uuid; tfill uuid := tests.thread('Sa filled parts ${tag}');
      fb uuid; fp1 uuid; fp2 uuid; fp3 uuid; fall uuid; veil uuid; fpoll uuid; inf uuid; apl uuid; vchars uuid[] := '{}'; visit uuid; k integer;
      posts uuid[] := '{}'; played jsonb; i integer; p1 uuid; p2 uuid; p3 uuid; worn uuid; plain uuid; live uuid; pub uuid; sec uuid; tmo uuid; pb uuid; sb uuid; ep uuid; mod uuid;
    begin
      insert into card_kinds (key, name, alignment, rarity, play, stack, reaches, replies, keeps, trap, lasts, gimmick) values
        ('sacut', 'Sa Cut', 'pepperoni', 'rare', 'cast', 1, '{post}', true, false, null, null, null),
        ('sakeep', 'Sa Keep', 'sweet', 'rare', 'cast', 1, '{thread}', false, true, null, interval '7 days', null),
        ('saplain', 'Sa Plain', 'sweet', 'rare', 'cast', 1, '{thread}', false, false, null, interval '7 days', null);
      -- A thread of 45 posts at 20 a page, a reply (number 46) drawn under the third, a card on the reply, a reaction on it, and a board card written in the thread.
      for i in 1 .. 45 loop posts := posts || tests.post(case when i % 2 = 0 then a2 else a1 end, t45, 'Post ' || i, now() - interval '3 hours' + i * interval '1 minute'); end loop;
      insert into card_ledger (account, card, kind, price) values (xc, 'sacut', 'bought', 0);
      insert into wallets (account, balance) values (xc, 100);
      perform tests.become_service();
      played := play_card(xc, 'sacut', cutter, posts[3], '{}', 0, '', reply => 'Cutting in line.');
      perform tests.unbecome();
      perform tests.act(a2, 'card', t45, '{"card": "splat", "config": {"color": "red"}}', (played #>> '{under,act,id}')::uuid);
      perform tests.become(xa); perform react((played #>> '{under,act,id}')::uuid, a1, 'up'); perform tests.unbecome();
      perform tests.act(a1, 'card', t45, '{"card": "sweetie", "reach": "board"}', null, now() - interval '2 hours');
      -- A thread whose posts a worn-off play of a card that keeps was up over, with a worn-off play of a card that does not, and a live one.
      p1 := tests.post(a1, tkept, 'Before the week.', now() - interval '20 days');
      p2 := tests.post(a1, tkept, 'Inside the week.', now() - interval '10 days');
      p3 := tests.post(a1, tkept, 'After the week.', now() - interval '2 days');
      worn := tests.act(a1, 'card', tkept, '{"card": "sakeep", "reach": "thread"}', p1, now() - interval '15 days');
      insert into play_reach (play, reach, thread, ends_at) values (worn, 'thread', tkept, now() - interval '8 days');
      plain := tests.act(a1, 'card', tkept, '{"card": "saplain", "reach": "thread"}', p1, now() - interval '16 days');
      insert into play_reach (play, reach, thread, ends_at) values (plain, 'thread', tkept, now() - interval '8 days');
      live := tests.act(a1, 'card', tkept, '{"card": "sakeep", "reach": "thread"}', p3, now() - interval '1 day');
      insert into play_reach (play, reach, thread, ends_at) values (live, 'thread', tkept, now() + interval '6 days');
      -- Polls on posts: public (changed ballots and a withdrawal), secret, and closed by its time; then three threads spun from a poll, from a ballot and from a secret ballot.
      p1 := tests.post(a1, tpolls, 'Public.', now() - interval '6 hours');
      p2 := tests.post(a1, tpolls, 'Secret.', now() - interval '6 hours' + interval '1 minute');
      p3 := tests.post(a1, tpolls, 'Timed out.', now() - interval '6 hours' + interval '2 minutes');
      pub := tests.act(a1, 'poll', tpolls, jsonb_build_object('question', 'Public?', 'options', '["A", "B", "C"]'::jsonb, 'pick', 2, 'secret', false, 'closes_at', now() + interval '2 days'), p1, now() - interval '5 hours');
      sec := tests.act(a1, 'poll', tpolls, jsonb_build_object('question', 'Secret?', 'options', '["A", "B"]'::jsonb, 'pick', 1, 'secret', true, 'closes_at', now() + interval '2 days'), p2, now() - interval '5 hours');
      tmo := tests.act(a1, 'poll', tpolls, jsonb_build_object('question', 'Over?', 'options', '["A", "B"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', now() - interval '1 hour'), p3, now() - interval '5 hours');
      perform tests.act(a1, 'ballot', tpolls, '{"picks": [0]}', pub, now() - interval '4 hours');
      perform tests.act(a2, 'ballot', tpolls, '{"picks": [1]}', pub, now() - interval '3 hours');
      pb := tests.act(b1, 'ballot', tpolls, '{"picks": [0, 1]}', pub, now() - interval '3 hours');
      perform tests.act(a1, 'ballot', tpolls, '{"picks": [2]}', pub, now() - interval '2 hours');
      perform tests.act(b1, 'ballot', tpolls, '{"picks": []}', pub, now() - interval '1 hour');
      sb := tests.act(a2, 'ballot', tpolls, '{"picks": [0]}', sec, now() - interval '3 hours');
      perform tests.act(b1, 'ballot', tpolls, '{"picks": [1]}', sec, now() - interval '2 hours');
      perform tests.act(a1, 'ballot', tpolls, '{"picks": [0]}', tmo, now() - interval '3 hours');
      perform tests.act(b1, 'ballot', tpolls, '{"picks": [1]}', tmo, now() - interval '30 minutes');
      perform tests.post(b1, tfp, 'Spun from the poll.', now()); perform tests.post(b1, tfb, 'Spun from the ballot.', now()); perform tests.post(b1, tfs, 'Spun from a secret ballot.', now());
      update threads set origin_act_id = pub where id = tfp;
      update threads set origin_act_id = pb where id = tfb;
      update threads set origin_act_id = sb where id = tfs;
      -- A post that was edited and then rewound to its first version.
      ep := tests.post(a1, tedit, 'The first version.', now() - interval '4 hours');
      perform tests.post(b1, tedit, 'A reply.', now() - interval '3 hours');
      perform tests.act(a1, 'edit', tedit, '{"body": "The second version."}', ep, now() - interval '2 hours');
      perform tests.act(b1, 'card', tedit, jsonb_build_object('card', 'coldrewind', 'reach', 'post', 'ends', now() + interval '2 days', 'rewind_at', rewind_point_at(ep, ep)), ep, now() - interval '30 minutes');
      -- Where two of the readers had read to (the reading row of a thread).
      insert into reading (account, thread, furthest_seq) values (xa, t45, 25), (xb, t45, 3), (xa, tpolls, 4);
      -- A fourth thread that fills the parts the others leave empty: a fall card that was spent (spent) with a surface, a saved state and a release on it (surfaces, states, releases), a post under a live author veil
      -- read by its author's owner (veiled), and a poll of 51 characters' ballots (votersMore, more voters than the 50 shown). The infraction that spent the fall also names a visit of the full fixture, and an appeal of it
      -- has been ruled on, so that visit shows a ruling. Written as the suite's scale tests write what only a staff function writes: with the triggers that guard those kinds off for these rows.
      insert into card_kinds (key, name, alignment, rarity, play, reaches, discipline) values ('safall', 'Sa Fall', 'sweet', 'uncommon', 'cast', '{post}', '{"kind": "fall"}');
      insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('saveil', 'Sa Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
      fp1 := tests.post(a1, tfill, 'The fall lands here.', now() - interval '5 hours');
      fp2 := tests.post(a1, tfill, 'Veiled by its author.', now() - interval '5 hours' + interval '1 minute');
      fp3 := tests.post(b1, tfill, 'A crowded poll.', now() - interval '5 hours' + interval '2 minutes');
      fall := tests.act(b1, 'card', tfill, '{"card": "safall"}', fp1, now() - interval '4 hours');
      visit := (select v.id from acts v where v.kind = 'visit' order by v.created_at desc, v.id desc limit 1);
      alter table acts disable trigger user;
      insert into acts (character, kind, thread, target_act_id, payload, created_at) values (null, 'infraction', tfill, fp1,
        jsonb_build_object('character', b1::text, 'about_act', fp1::text, 'band', 'minor', 'points', 1, 'rule_number', null, 'board', (select board::text from threads where id = tfill), 'visit_act', visit::text, 'staff', 'sa', 'expires_at', (now() + interval '1 day')::text,
                           'fall_play', fall::text, 'fall_for', a1::text), now() - interval '3 hours') returning id into inf;
      insert into acts (character, kind, thread, target_act_id, payload, created_at) values (b1, 'appeal', tfill, inf, '{"plea": "Not me."}', now() - interval '2 hours') returning id into apl;
      insert into acts (character, kind, thread, target_act_id, payload, created_at) values (b1, 'appeal_ruling', tfill, apl,
        jsonb_build_object('appeal_act', apl::text, 'verdict', 'upheld', 'points_delta', 0, 'line', 'The System has spoken.', 'infraction_act', inf::text), now() - interval '1 hour');
      alter table acts enable trigger user;
      insert into surfaces (play, post, covered, live) values (fall, fp1, 2500, '{}');
      insert into effect_state (play, state, saved_by) values (fall, '{"scrub": 3}', b1);
      insert into effect_releases (account, play) values (xa, fall), (xb, fall);
      veil := tests.act(b1, 'card', tfill, jsonb_build_object('card', 'saveil', 'ends', now() + interval '1 day'), fp2, now() - interval '3 hours');
      insert into post_veils (play, post, veil, author, ends_at) values (veil, fp2, 'author', a1, now() + interval '1 day');
      fpoll := tests.act(b1, 'poll', tfill, jsonb_build_object('question', 'Crowded?', 'options', '["A", "B"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', now() + interval '2 days'), fp3, now() - interval '4 hours');
      for k in 1 .. 51 loop
        vchars := vchars || tests.character(tests.account('sa-${tag}-v' || k), 'Sa ${tag} Voter ' || k);
        perform tests.act(vchars[k], 'ballot', tfill, jsonb_build_object('picks', jsonb_build_array(k % 2)), fpoll, now() - interval '3 hours' + k * interval '1 second');
      end loop;
      -- Live author veils, and a play an admin ended.
      tveils := tests.plant_live_veils(2, 1);
      perform set_config('cold.extras', jsonb_build_object('readerA', xa, 'readerB', xb, 't45', t45, 'tkept', tkept, 'tpolls', tpolls, 'tfrompoll', tfp, 'tfromballot', tfb, 'tfromsecret', tfs, 'tedit', tedit, 'tveils', tveils, 'tfill', tfill)::text, false);
    end $x$;
    analyze acts, threads, play_post, post_kinds, poll_latest_ballots, play_reach, post_under, post_veils;
    select current_setting('cold.extras');`);
  return JSON.parse(out) as Extras;
}

/** One call to record: a name, the account that makes it (null for anon) and the call. */
interface Case { name: string; as: string | null; call: string; }

/** The keys of a thread_page document, which the cases together must hold something in. */
const PARTS = ['summary', 'page', 'boardCards', 'acts', 'people', 'plays', 'counts', 'above', 'kept', 'under', 'cut', 'visits', 'faces', 'veiled', 'states', 'releases', 'spent', 'surfaces', 'tallies', 'mine', 'polls', 'voters',
  'votersMore', 'voterCast', 'myBallots', 'spun', 'reading', 'board', 'following', 'presence', 'unread', 'rewinds', 'origin'];
/** The parts no shape here can fill, each with its reason. None: the fourth thread (tfill) fills `spent`, `surfaces`, `states`, `releases`, `veiled` and `votersMore`, and the full fixture `above` and `faces`. */
const KNOWN_EMPTY = new Set<string>([]);

test('thread_page answers the same document after 0467 as before it, for the plain and the full thread and the shapes they lack', () => {
  const old = databaseBefore('0467', 'tp');
  assert.equal(old.crossing, '0467_thread_page_staged.sql', 'the migration this crosses is the one that stages thread_page');
  const url = new URL(old.url).toString();
  const run = (text: string) => psqlOn(url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    const { plain, full } = makeShapes(run);
    const x = makeExtras(run);
    const cases: Case[] = [];
    const arr = (c: string[] | null) => (c === null ? 'null::text[]' : `array[${c.map((k) => `'${k}'`).join(', ')}]::text[]`);
    const add = (label: string, who: { name: string; id: string | null }[], thread: string, page: number | null, seq: number | null, per: number | null, cards: string[] | null) => {
      for (const w of who) cases.push({ name: `${label} (page ${page}, seq ${seq}, per ${per}, cards ${cards === null ? 'null' : cards.join('+') || 'none'}) as ${w.name}`, as: w.id,
        call: `public.thread_page('${thread}', ${page === null ? 'null' : page}, ${seq === null ? 'null' : seq}, ${per === null ? 'null' : per}, ${arr(cards)})` });
    };
    const whoPlain = [{ name: 'the reader', id: plain.reader }, { name: 'the other account', id: plain.other }, { name: 'anon', id: null }];
    const whoFull = [{ name: 'the reader', id: full.reader }, { name: 'the other account', id: full.other }, { name: 'anon', id: null }];
    const whoX = [{ name: 'the reader', id: x.readerA }, { name: 'the other account', id: x.readerB }, { name: 'anon', id: null }];
    // The plain thread: 33 posts. First, last and a page past it, an in_seq, 10 a page, and the refusals.
    for (const [page, seq, per] of [[1, null, null], [2, null, null], [99, null, null], [null, 25, null], [2, null, 10], [4, null, 10], [null, null, 10], [1, null, 0], [1, null, 101], [null, 9999, null], [1, null, 1], [2, null, 1], [1, null, 100]] as [number | null, number | null, number | null][]) add('the plain thread', whoPlain, plain.thread, page, seq, per, ['sweetie']);
    // The full thread (a spun thread of 24 posts and what is on them), at 20 and at 10 a page, with the effect cards named and not, and the thread its origin post is in.
    for (const [page, seq, per, cards] of [[1, null, null, ['sweetie']], [2, null, null, ['sweetie']], [1, null, 10, ['sweetie', 'coldrewind', 'coldback']], [2, null, 10, []], [3, null, 10, null], [null, 27, 10, ['sweetie']], [null, 9999, 10, ['sweetie']], [99, null, 10, ['sweetie']], [1, null, 1, ['sweetie']], [5, null, 1, ['sweetie']], [1, null, 100, ['sweetie', 'coldrewind']]] as [number, number | null, number | null, string[] | null][]) add('the full thread', whoFull, full.thread, page, seq, per, cards);
    add('the full thread\'s origin thread', whoFull, full.origin, 1, null, null, ['sweetie']);
    // The shapes the fixtures lack.
    for (const [page, per] of [[1, null], [2, null], [3, null]] as [number, number | null][]) add('a thread of 45 posts with a reply drawn under one', whoX, x.t45, page, null, per, ['sweetie', 'splat']);
    add('a thread of 45 posts with a reply drawn under one', whoX, x.t45, null, 46, null, ['sweetie']);
    add('a thread a card that keeps was up over', whoX, x.tkept, 1, null, null, ['sakeep']);
    for (const [label, t] of [['a thread with polls on its posts', x.tpolls], ['a thread spun from a poll', x.tfrompoll], ['a thread spun from a ballot', x.tfromballot], ['a thread spun from a secret ballot', x.tfromsecret]] as const) add(label, whoX, t, 1, null, null, []);
    add('a thread whose post was edited and then rewound', whoX, x.tedit, 1, null, null, ['coldrewind']);
    for (const page of [1, 2]) add('a thread that fills the parts the others leave empty', whoX, x.tfill, page, null, null, ['safall', 'saveil']);
    add('a thread that fills the parts the others leave empty', whoX, x.tfill, null, 3, 2, []);
    add('a thread with live author veils', whoX, x.tveils, 1, null, null, ['pvveil']);
    add('a thread that is not there', whoX, '00000000-0000-4000-8000-00000000dead', 1, null, null, []);

    // One transaction: every answer before, the migration, every answer after, and what differs.
    const record = (phase: 'b' | 'a') => cases.map((c, i) => `
      do $c$ begin
        perform ${c.as === null ? 'tests.become_anon()' : `tests.become('${c.as}')`};
        begin
          perform set_config('tp.${phase}${i}', coalesce((${c.call})::text, 'NULL'), true);
        exception when others then
          perform set_config('tp.${phase}${i}', 'ERROR ' || sqlstate || ' ' || sqlerrm, true);
        end;
        perform tests.unbecome();
      end $c$;`).join('\n');
    const script = `
      begin;
      -- sprite on each trophy item is 0492's (docs/plans/2026-12-16-sprite-trophies-plan.md, Task 1), and this file runs the migrations after 0467 too; the comparison is of what 0467 promised, so the key 0492 added is left out of both sides, wherever a trophy item sits (an object that has a trophy key), and so is 0900's ended (docs/plans/2026-12-30-lost-belts-plan.md, Task 1).
      -- bar_full_until in each head's character is 0850's (the warn thermometer plan, Task 1): left out for the same reason, wherever a head sits (an object that has banned_until).
      create function pg_temp.no_later_keys(j jsonb) returns jsonb language plpgsql as $s$
      begin
        if jsonb_typeof(j) = 'object' then
          return (select coalesce(jsonb_object_agg(e.key, pg_temp.no_later_keys(e.value)), '{}'::jsonb) from jsonb_each(case when j ? 'trophy' then j - 'sprite' - 'ended' when j ? 'banned_until' then j - 'bar_full_until' else j end) e);
        elsif jsonb_typeof(j) = 'array' then
          return (select coalesce(jsonb_agg(pg_temp.no_later_keys(e.value) order by e.ord), '[]'::jsonb) from jsonb_array_elements(j) with ordinality e(value, ord));
        end if;
        return j;
      end $s$;
      create function tests.tp_norm(v text) returns jsonb language plpgsql as $f$
      declare d jsonb; k text;
      begin
        if v like 'ERROR %' or v = 'NULL' then return to_jsonb(v); end if;
        d := pg_temp.no_later_keys(v::jsonb);
        -- entrance and entered on each of the people are 0491's (the debut band plan, Task 1), and this file runs the migrations after 0467 too; the comparison is of what 0467 promised, so the two keys 0489 added are left out of both sides. placements (0555) and returns and returning (0590) are later parts too.
        if jsonb_typeof(d -> 'people') = 'array' then
          d := jsonb_set(d, array['people'], (select coalesce(jsonb_agg(e - 'entrance' - 'entered' - 'placements' - 'returns' - 'returning'), '[]'::jsonb) from jsonb_array_elements(d -> 'people') e));
        end if;
        -- moves is 0493's (the move band plan, Task 1): moves_now of the page's moves, and of the moves its ends and keeps are of. This file runs the migrations after 0467 too; the comparison is of what 0467 promised, so the key 0493 added is left out of both sides.
        d := d - 'moves';
        -- seen is 0840's (the summoned staff plan, Task 5), on the page and in the origin box: left out of both sides for the same reason.
        d := (d - 'seen') #- '{origin,seen}';
        -- picture and standIn on each rewind are 0510's (the time machine moments plan, Task 1): the comparison is of what 0467 promised, so those two keys are left out of both sides.
        if jsonb_typeof(d -> 'rewinds') = 'array' then
          d := jsonb_set(d, array['rewinds'], (select coalesce(jsonb_agg(e - 'picture' - 'standIn' order by ord), '[]'::jsonb) from jsonb_array_elements(d -> 'rewinds') with ordinality x(e, ord)));
        end if;
        foreach k in array array['tallies', 'mine', 'faces', 'states', 'releases'] loop
          d := jsonb_set(d, array[k], coalesce((select jsonb_agg(e order by e::text) from jsonb_array_elements(d -> k) e), '[]'::jsonb));
        end loop;
        return d;
      end $f$;
      ${record('b')}
      ${insideOne(old.remaining)}
      ${record('a')}
      select 'SAME|' || count(*) filter (where tests.tp_norm(current_setting('tp.b' || g)) = tests.tp_norm(current_setting('tp.a' || g))) || '|' || count(*) from generate_series(0, ${cases.length - 1}) g;
      select 'DIFF|' || g || '|' || coalesce((select string_agg(k, ',' order by k) from (select k from jsonb_object_keys(case when jsonb_typeof(tests.tp_norm(current_setting('tp.b' || g))) = 'object' then tests.tp_norm(current_setting('tp.b' || g)) else '{}' end) k
          union select k from jsonb_object_keys(case when jsonb_typeof(tests.tp_norm(current_setting('tp.a' || g))) = 'object' then tests.tp_norm(current_setting('tp.a' || g)) else '{}' end) k) ks
          where tests.tp_norm(current_setting('tp.b' || g)) -> k is distinct from tests.tp_norm(current_setting('tp.a' || g)) -> k), 'the whole answer (' || left(current_setting('tp.b' || g), 80) || ' / ' || left(current_setting('tp.a' || g), 80) || ')')
        from generate_series(0, ${cases.length - 1}) g where tests.tp_norm(current_setting('tp.b' || g)) is distinct from tests.tp_norm(current_setting('tp.a' || g));
      select 'HOLDS|' || g || '|' || coalesce((select string_agg(e.key, ',') from jsonb_each(tests.tp_norm(current_setting('tp.b' || g))) e where e.value not in ('[]'::jsonb, '{}'::jsonb, 'null'::jsonb)), '')
        from generate_series(0, ${cases.length - 1}) g where current_setting('tp.b' || g) not like 'ERROR %' and current_setting('tp.b' || g) <> 'NULL';
      select 'RULED|' || count(*) from generate_series(0, ${cases.length - 1}) g where current_setting('tp.b' || g) like '%"ruling": "upheld"%';
      select 'ERRS|' || g || '|' || left(current_setting('tp.b' || g), 100) from generate_series(0, ${cases.length - 1}) g where current_setting('tp.b' || g) like 'ERROR %' or current_setting('tp.b' || g) = 'NULL';
      rollback;`;
    const lines = run(script).split(/\r?\n/);
    const diffs = lines.filter((l) => l.startsWith('DIFF|')).map((l) => { const [, i, keys] = l.split('|'); return `${cases[Number(i)]!.name}: differs in ${keys}`; });
    const same = lines.find((l) => l.startsWith('SAME|'))!.split('|');
    assert.deepEqual(diffs, [], `${diffs.length} of ${same[2]} answers differ after 0467:\n${diffs.join('\n')}`);
    assert.equal(same[1], String(cases.length), 'every case compared');
    // The cases hold something in every part but those no fixture can make (named above), so an empty part is never what was compared.
    const held = new Set<string>();
    for (const l of lines.filter((l) => l.startsWith('HOLDS|'))) for (const k of (l.split('|')[2] ?? '').split(',')) if (k) held.add(k);
    const empty = PARTS.filter((k) => !held.has(k) && !KNOWN_EMPTY.has(k));
    assert.deepEqual(empty, [], `no case holds anything in: ${empty.join(', ')}`);
    assert.ok(Number(lines.find((l) => l.startsWith('RULED|'))!.split('|')[1]) > 0, 'a visit shows the ruling on an appeal of an infraction that names it, so the ruling chain is compared');
    // Each refusal and each missing thread is the one the case names, so an error is not what was compared by accident.
    const errs = lines.filter((l) => l.startsWith('ERRS|')).map((l) => cases[Number(l.split('|')[1])]!.name);
    const expected = cases.filter((c) => c.as === null || /per (0|101),/.test(c.name) || /not there/.test(c.name)).map((c) => c.name);
    assert.deepEqual(errs, expected, 'the only answers that are errors or null are anon\'s, the refused per_page and the missing thread');
    console.log(`thread_page: ${same[1]} of ${same[2]} answers equal across 0467; parts no case holds: ${PARTS.filter((k) => !held.has(k)).join(', ') || 'none'}`);
  } finally {
    old.drop();
  }
});
