/**
 * Acceptance for Task 3 of docs/plans/2027-01-01-moving-avatars-plan.md: planMotion decides what moves and which frames
 * are kept (cases 6 to 8), and flashes judges by section 5 of the design (case 9).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flashes, planMotion } from './motion.ts';
import type { Split } from './split.ts';

const UNREADABLE = 'This picture\'s frames could not be read, so your avatar will stay still.';
const TOO_BIG = 'This picture is too big to move here, so your avatar will stay still. A moving one is at most 20 MB, 4 million pixels and 60 seconds long.';

type Moves = Extract<Split, { kind: 'moves' }>;
const split = (times: number[], width = 100, height = 100): Moves => ({
  kind: 'moves', width, height,
  frames: times.map((ms) => ({ x: 0, y: 0, width, height, ms, after: 'keep', over: true, file: new Uint8Array(1), type: 'image/gif' })),
});
const all = (times: number[]) => times.map((ms, index) => ({ index, ms }));
const planned = (bytes: number, s: Moves, keep = all(s.frames.map((f) => f.ms))) => ({ kind: 'moves', width: s.width, height: s.height, frames: s.frames, keep });

test('6. a still stays still, and frames that could not be read are held with their reason', () => {
  assert.deepEqual(planMotion(1000, { kind: 'broken' }), { kind: 'held', why: UNREADABLE });
  assert.deepEqual(planMotion(1000, { kind: 'still' }), { kind: 'still' });
});

test('7. over 20,000,000 bytes, 4,000,000 pixels or 60,000 ms is held as too big; at each bound it moves', () => {
  const held = { kind: 'held', why: TOO_BIG };
  const plain = split([100, 100]);
  assert.deepEqual(planMotion(20_000_000, plain), planned(20_000_000, plain));
  assert.deepEqual(planMotion(20_000_001, plain), held, 'bytes');
  const wide = split([100, 100], 2000, 2000);
  assert.deepEqual(planMotion(1000, wide), planned(1000, wide));
  assert.deepEqual(planMotion(1000, split([100, 100], 2001, 2000)), held, 'pixels');
  const long = split([30_000, 30_000]);
  assert.deepEqual(planMotion(1000, long), planned(1000, long));
  assert.deepEqual(planMotion(1000, split([30_000, 30_001])), held, 'time');
});

test('8. 120 frames or fewer are all kept, with their own time', () => {
  for (const n of [2, 57, 120]) {
    const s = split(Array.from({ length: n }, (_, i) => 20 + i));
    assert.deepEqual(planMotion(1000, s), planned(1000, s), `${n} frames`);
  }
});

test('8. more than 120 are thinned evenly to 120, each lasting until the next, so the time is unchanged', () => {
  for (const n of [121, 150, 240, 599]) {
    const times = Array.from({ length: n }, (_, i) => 20 + (i % 7) * 3);
    const motion = planMotion(1000, split(times));
    assert.equal(motion.kind, 'moves', `${n} frames`);
    const { keep } = motion as Extract<typeof motion, { kind: 'moves' }>;
    assert.equal(keep.length, 120, `${n} frames`);
    assert.equal(keep[0]!.index, 0);
    keep.forEach(({ index, ms }, i) => {
      const next = keep[i + 1]?.index ?? n;
      const gap = next - index;
      assert.ok(gap === Math.floor(n / 120) || gap === Math.ceil(n / 120), `${n} frames: evenly spaced, not ${gap} from ${index}`);
      assert.equal(ms, times.slice(index, next).reduce((a, b) => a + b, 0), `${n} frames: kept frame ${index}`);
    });
  }
});

/* ------------------------------------------------------------ flashing ---- */

type Rgb = readonly [number, number, number];
const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];
/** Relative luminance 0.83. */
const OFF_WHITE: Rgb = [235, 235, 235];
/** Saturated red of relative luminance 0.065. */
const RED: Rgb = [150, 0, 0];
const CELLS = 24 * 24;
/** Opaque cells: `color` of each by its index. */
const cells = (color: (i: number) => Rgb) => {
  const out = new Uint8ClampedArray(CELLS * 4);
  for (let i = 0; i < CELLS; i++) out.set([...color(i), 255], i * 4);
  return out;
};
const solid = (c: Rgb) => cells(() => c);
const frames = (ms: number, pictures: Uint8ClampedArray[]) => pictures.map((p) => ({ ms, cells: p }));
/** `on` and `off` in turn over `n` frames, in the first `share` of the cells; the rest stay `off`. */
const strobe = (ms: number, { n = 20, on = WHITE, off = BLACK, share = CELLS } = {}) =>
  frames(ms, Array.from({ length: n }, (_, f) => cells((i) => (f % 2 && i < share ? on : off))));

test('9. what flashes more than three times in a second', () => {
  for (const [what, pictures] of [
    ['black and white every 50 ms', strobe(50)],
    ['seven turns within a second', strobe(160)],
    ['two frames of 50 ms, black then white, which loop', strobe(50, { n: 2 })],
    ['the strobe in half of the cells', strobe(50, { share: CELLS / 2 })],
    ['the strobe in a quarter of the cells', strobe(50, { share: CELLS / 4 })],
    ['saturated red and black, close in luminance, every 50 ms', strobe(50, { on: RED })],
  ] as const) assert.equal(flashes(pictures), true, what);
});

test('9. what does not', () => {
  assert.equal(flashes(strobe(50)), true, 'the strobe, for comparison');
  const grays = [0, 97, 134, 161, 184, 203, 221, 236].map((v) => solid([v, v, v]));
  for (const [what, pictures] of [
    ['black and white every 300 ms', strobe(300)],
    ['six turns within a second', strobe(170)],
    ['a fade from black to white over 20 frames', frames(50, Array.from({ length: 20 }, (_, f) => { const v = Math.round((255 * f) / 19); return solid([v, v, v]); }))],
    ['steps that all go brighter, then back once, are not each opposite to the last', frames(100, grays)],
    ['the strobe in a fifth of the cells', strobe(50, { share: Math.floor(CELLS / 5) })],
    ['two whites, both above 0.8 luminance', strobe(50, { off: OFF_WHITE })],
    ['a different tenth of the cells flashing in each frame', frames(50, Array.from({ length: 10 }, (_, f) => cells((i) => (Math.floor((i * 10) / CELLS) === f ? WHITE : BLACK))))],
  ] as const) assert.equal(flashes(pictures), false, what);
});
