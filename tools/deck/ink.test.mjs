/** The hand that scrubs ink (tools/deck/ink.mjs), against a page of its own: a grid of ink that a pressed pointer washes, and words along its top. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INK_WORDS, scrubInk } from './ink.mjs';

const box = { x: 324, y: 121, w: 987, h: 353 }, words = { x: 334, y: 130, w: 953, h: 40 }, start = { x: 900, y: 280 };
const SIZE = 16, STEP = 8, BRUSH = 26;
const DONE = 'the page says it is done';

/** A page with ink wherever `inked` says, which `done(share of the ink left, points left on the words)` calls finished; it keeps what the pointer did. */
function page({ inked, done }) {
  const cols = Math.ceil(box.w / STEP), rows = Math.ceil(box.h / STEP);
  const ink = Array.from({ length: cols * rows }, (_, i) => inked((i % cols) * STEP, Math.floor(i / cols) * STEP));
  const all = ink.filter(Boolean).length, seen = { frames: 0, moves: [start], presses: 0, releases: 0, down: false, near: [] };
  const points = () => ink.flatMap((on, i) => (on ? [{ x: box.x + (i % cols) * STEP, y: box.y + Math.floor(i / cols) * STEP }] : []));
  const onWords = () => points().filter((p) => p.x >= words.x && p.x <= words.x + words.w && p.y >= words.y && p.y <= words.y + words.h);
  const at = (x, y) => (ink[Math.floor((y - box.y) / STEP) * cols + Math.floor((x - box.x) / STEP)] ? 0 : -1);
  const map = () => {
    const c = Math.ceil(box.w / SIZE), r = Math.ceil(box.h / SIZE), top = new Array(c * r).fill(-1), thick = new Array(c * r).fill(0);
    for (const p of points()) { const i = Math.floor((p.y - box.y) / SIZE) * c + Math.floor((p.x - box.x) / SIZE); top[i] = 0; thick[i] += 0.25; }
    return { cols: c, rows: r, top, thick };
  };
  const cam = {
    async evaluate(expr) {
      if (expr === DONE) return done(points().length / all, onWords().length);
      if (expr === INK_WORDS) return { left: onWords() };
      if (expr.includes('.took')) return true;
      if (expr.includes('.map(')) return map();
      const [, x, y] = /\.at\(([-\d.e]+), ([-\d.e]+),/.exec(expr);
      return at(Number(x), Number(y));
    },
    async move(x, y) {
      seen.moves.push({ x, y });
      if (!onWords().length) seen.near.push(points().some((p) => Math.hypot(p.x - x, p.y - y) < 60));
      if (seen.down) ink.forEach((on, i) => { if (on && Math.hypot(box.x + (i % cols) * STEP - x, box.y + Math.floor(i / cols) * STEP - y) < BRUSH) ink[i] = false; });
    },
    async press() { assert.equal(seen.down, false, 'pressed twice'); seen.down = true; seen.presses++; },
    async release() { assert.equal(seen.down, true, 'released with nothing pressed'); seen.down = false; seen.releases++; },
  };
  return { deck: { cam, async frame() { seen.frames++; } }, seen };
}

const spec = { box, words, start, until: DONE, energy: [[0, 1.2], [1.2, 2], [3, 2.4], [9, 2], [14, 1.6]], allOver: 2.5, most: 60, seed: 31 };
/** The widest splat there is: all of the area but its corners. */
const wide = (x, y) => ((x - box.w / 2) / (box.w / 2)) ** 2 + ((y - box.h / 2) / (box.h / 2)) ** 2 < 1.2;

test('the hand washes the whole of the ink, past the words, and lets go', async () => {
  const { deck, seen } = page({ inked: wide, done: (left) => left < 0.05 });
  const at = await scrubInk(deck, spec);
  assert.ok(at !== null && at < 45, `done at ${at} s of scrubbing`);
  assert.equal(seen.down, false);
  assert.equal(seen.presses, seen.releases);
});

test('once the words are clear the hand works where ink still lies, not over what it has washed', async () => {
  const { deck, seen } = page({ inked: wide, done: (left) => left < 0.05 });
  await scrubInk(deck, spec);
  const share = seen.near.filter(Boolean).length / seen.near.length;
  assert.ok(share > 0.85, `the hand is by the ink ${(share * 100).toFixed(0)}% of the time`);
});

test('the hand never jumps: from sweeping to rubbing at spots and back it goes on from where it is', async () => {
  const { deck, seen } = page({ inked: wide, done: (left) => left === 0 });
  await scrubInk(deck, spec);
  const far = Math.max(...seen.moves.slice(1).map((p, i) => Math.hypot(p.x - seen.moves[i].x, p.y - seen.moves[i].y)));
  assert.ok(far <= 60.001, `the longest move in a quarter frame is ${far.toFixed(0)} px`);
});

test('the hand stops as soon as it is told what it was after is clear, and gives up at `most`', async () => {
  const words0 = page({ inked: wide, done: (left, onWords) => onWords === 0 });
  assert.ok((await scrubInk(words0.deck, spec)) < 30);
  const never = page({ inked: wide, done: () => false });
  assert.equal(await scrubInk(never.deck, { ...spec, most: 2 }), null);
  assert.equal(never.seen.frames, 120);
  assert.equal(never.seen.down, false);
});
