/** The hand that tunes Tune It Out's set (tools/deck/tuning-hand.mjs): the road through a set, the pauses a channel is watched to, and the check that no clip begins twice. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beginnings, clipOf, clipsBeginOnce, hunt, LEAVE, leaveAt, LONGEST, oursAlone, pausesIn, roadOf, WATCH } from './tuning-hand.mjs';
import { fakeSet } from './tuning-set.mjs';
import { stage as tuneItOut } from './segments/08-tune-it-out.mjs';
import { stage as pileUp } from './segments/pile-up.mjs';

const { fresh, settingsOf } = await import(new URL('../../instances/divided-world/ui/tune-it-out/tuning.ts', import.meta.url).href);
const { seededRng } = await import(new URL('../../engine/ui/chance.ts', import.meta.url).href);
const KEYS = JSON.parse(readFileSync(new URL('../../instances/divided-world/ui/tune-it-out/clips/clips.json', import.meta.url), 'utf8')).map((c) => c.key);

/** The set a page keeps: its dice are thrown `before` times, and then the set is dealt `deals` times and the last is kept. */
const keptOf = (chance, { before = 0, deals = 1 } = {}) => {
  const random = seededRng(chance);
  for (let i = 0; i < before; i++) random();
  return Array.from({ length: deals }, () => fresh(random, 3, settingsOf({}), KEYS)).at(-1);
};
const TUNE_IT_OUT = keptOf(tuneItOut.chance), PILE_UP = keptOf(pileUp.chance, { before: 3, deals: 5 });

/** A set the hunt can be made in: the dials at 0.5, one channel to the right, another and then the post to the left, and the third past the post. */
const SET = { station: { x: 0.18, y: 0.2 }, dials: { x: 0.5, y: 0.5 }, channels: [{ x: 0.02, y: 0.9 }, { x: 0.35, y: 0.4 }, { x: 0.7, y: 0.8 }] };
const with_ = (over) => ({ ...SET, ...over });
const channel = (n, to) => with_({ channels: SET.channels.map((c, i) => (i === n ? { ...c, ...to } : c)) });

test('roadOf: the reader turns away from the post first, and catches the second channel on the way back to it', () => {
  const road = roadOf(SET);
  assert.deepEqual([road.way, road.first.n, road.second.n, road.post], [1, 2, 1, SET.station]);
  const flip = (p) => ({ x: 1 - p.x, y: p.y });
  const other = roadOf({ station: flip(SET.station), dials: SET.dials, channels: SET.channels.map(flip) });
  assert.deepEqual([other.way, other.first.n, other.second.n], [-1, 2, 1]);
});

test('roadOf: a set laid out any other way is refused, saying what is wrong with it', () => {
  assert.throws(() => roadOf(channel(2, { x: 0.52 })), /does not open on static/);
  assert.throws(() => roadOf(with_({ station: { x: 0.45, y: 0.2 } })), /does not open on static/);
  assert.throws(() => roadOf(channel(2, { x: 0.33 })), /no channel on each side/);
  assert.throws(() => roadOf(channel(1, { x: 0.25 })), /not beyond the second channel/);
  assert.throws(() => roadOf(channel(2, { x: 0.9 })), /no room past the first channel/);
  assert.throws(() => roadOf(channel(0, { x: 0.12 })), /third channel is in the way/);
  assert.throws(() => roadOf(channel(0, { x: 0.95 })), /third channel is in the way/);
  assert.throws(() => roadOf(channel(1, { y: 0.75 })), /Vertical hold has nothing to do/);
});

test('roadOf: a second channel to be rolled past must be near level, and its hold need not be another', () => {
  assert.equal(roadOf(channel(1, { y: 0.78 }), 'roll past').second.n, 1);
  assert.throws(() => roadOf(SET, 'roll past'), /too fast to know/);
  assert.throws(() => roadOf(with_({ channels: channel(1, { y: 0.78 }).channels, station: { x: 0.18, y: 0.82 } }), 'roll past'), /Vertical hold has nothing to do/);
});

/** The clip's pauses as measured, near enough: the hunt's own reading of the sound needs ffmpeg, which CI has none of. */
const PAUSES = { 'border-2': [[2.3, 3.2], [4.7, 5.5], [6.9, 7.7], [15.4, 15.7]] };

test("hunt: the pile-up's reader watches the first channel, rolls past the second, and finds the post, wherever the picture's roll stands", async () => {
  for (const roll of [0, 0.25, 0.5, 0.75]) {
    const set = fakeSet(PILE_UP, { roll }), seen = [], at = [];
    const { watched } = await hunt(set.deck, { kept: PILE_UP, second: 'roll past', pauses: (key) => PAUSES[key], on: (key, n) => { seen.push([key, n]); at.push(set.frames.length); } });
    assert.equal(set.phase, 'catch', 'the post is found');
    const [first, second] = set.deck.note.caught;
    assert.deepEqual(seen, [[first, 1], [second, 2]]);
    assert.deepEqual(watched.map((w) => w.key), [first]);
    assert.ok(watched[0].seconds >= WATCH - 0.05 && watched[0].seconds < 4, `watched ${watched[0].seconds} s`);
    const clear = set.frames.filter((f) => f.on === PILE_UP.deal.indexOf(second) && f.snow < 0.12).length / 60;
    assert.ok(clear > 0.5 && clear < 2, `the second is clear for ${clear} s: long enough to know, too short to be watched`);
    const x = PILE_UP.channels[PILE_UP.deal.indexOf(first)].x, between = set.frames.slice(at[0], at[1]);
    assert.ok(between.some((f) => f.x < x - 0.1 && f.on === 'post' && f.snow > 0.9), 'between the two they look the wrong way, where there is only snow');
    assert.deepEqual(beginnings(set.score), { [first]: 1, [second]: 1 });
  }
});

test("the two takes' seeds deal the owner's cartoons alone, laid out for the hunt, and the pile-up's two wrong channels are not segment 08's", () => {
  const caught = [[TUNE_IT_OUT, 'watch'], [PILE_UP, 'roll past']].map(([set, how]) => {
    assert.ok(oursAlone(set.deal), `${set.deal}`);
    const { first, second } = roadOf(set, how);
    return [set.deal[first.n], set.deal[second.n]];
  });
  assert.equal(new Set(caught.flat()).size, 4, caught.join(' | '));
});

test('oursAlone and clipOf: only the owner\'s cartoons count, by the key at the front of the file\'s name', () => {
  assert.equal(oursAlone(['border-1', 'island-2']), true);
  assert.equal(oursAlone(['border-1', 'rapture']), false);
  assert.equal(oursAlone([]), false);
  assert.equal(oursAlone(undefined), false);
  assert.deepEqual(['/assets/border-1-AbC123.webm', 'http://x/island-2.webm', '/assets/rapture-Zz.webm'].map(clipOf), ['border-1', 'island-2', 'rapture-Zz.webm']);
});

test('pausesIn: a stretch far under the loud of a clip is a pause, and a dip too short is not', () => {
  const rate = 1000, tone = (from, to) => (t) => t >= from && t < to;
  const quiet = [tone(1, 1.5), tone(3, 3.1)];
  const samples = Float32Array.from({ length: 5 * rate }, (_, i) => (quiet.some((q) => q(i / rate)) ? 0.001 : 0.5) * Math.sin(i));
  assert.deepEqual(pausesIn(samples, rate), [[1, 1.5]]);
  assert.deepEqual(pausesIn(samples, rate, { least: 0.1 }), [[1, 1.5], [3, 3.1]]);
});

test('leaveAt: a channel is watched for WATCH s and then to a pause with time to turn away in', () => {
  assert.equal(WATCH, 3);
  assert.deepEqual([LEAVE, LONGEST], [0.4, 7]);
  assert.equal(leaveAt(5, [[2, 3], [6, 6.5], [8.7, 9.5], [12, 13]]), 8.7);
  assert.equal(leaveAt(5, [[7, 9]]), 8, 'in a pause already: at once');
  assert.equal(leaveAt(5, [[7.5, 8.35], [10, 11]]), 10, 'a pause all but over is no place to leave');
  assert.equal(leaveAt(5, [[8.5, 8.8], [10, 11]]), 10, 'nor is one too short to turn in');
  assert.throws(() => leaveAt(5, [[12.1, 13]]), /no pause to leave it in/, 'a wait that stalls the hunt');
  assert.throws(() => leaveAt(20, [[7, 9]]), /no pause to leave it in/);
});

const score = (...plays) => ({ media: { 1: { src: '/a/border-1-x.webm' }, 2: { src: '/a/border-2-x.webm' }, 3: { src: '/a/border-1-x.webm' } }, events: plays.map(([node, at, action = 'play']) => ({ t: 0, op: 'media', node, args: [action, at] })) });
const judged = (s, caught) => { const said = []; clipsBeginOnce({ assert: (_, ok) => said.push(ok) }, s, caught); return said; };

test('beginnings and clipsBeginOnce: a clip that starts over on a second set is caught, and one that goes on from where it was is not', () => {
  const once = score([1, 0], [1, 2, 'pause'], [1, 2], [2, 0]);
  assert.deepEqual(beginnings(once), { 'border-1': 1, 'border-2': 1 });
  assert.deepEqual(judged(once, ['border-2', 'border-1']), [true]);
  assert.deepEqual(beginnings(score([1, 0], [1, 0.02], [2, 0])), { 'border-1': 1, 'border-2': 1 }, 'the wiring and the event of one play');
  assert.deepEqual(beginnings(score([1, 0], [1, 5, 'pause'], [1, 0])), { 'border-1': 2 }, 'one element started over');
  const twice = score([1, 0], [2, 0], [3, 0]);
  assert.deepEqual(beginnings(twice), { 'border-1': 2, 'border-2': 1 });
  assert.deepEqual(judged(twice, ['border-1', 'border-2']), [false]);
  assert.deepEqual(judged(once, ['border-1']), [false], 'a clip nobody caught began too');
  assert.deepEqual(judged(score([1, 0]), ['border-1', 'border-2']), [false], 'a clip caught is not in the score');
});
