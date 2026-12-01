/**
 * The sponge's voice (docs/plans/2026-11-30-sponge-friction-design.md, Task 3). Where a test has a defect that drives it
 * red, a "Poison:" comment under it names the defect.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Voice } from './voice.ts';

const FRAME_MS = 16;
type Pt = readonly [number, number];

/** A hand moved a frame at a time: a move, then the frame, as the hook does. */
class Rig {
  readonly voice = new Voice();
  t = 1000;
  /** One frame with a move of (dx, dy) in it; over ink unless told. */
  move(dx: number, dy: number, overInk = true): void {
    this.voice.wash(dx, dy, this.t, overInk);
    this.voice.frame(FRAME_MS);
    this.t += FRAME_MS;
  }
  /** Frames with no move. */
  rest(frames: number): void { for (let i = 0; i < frames; i++) { this.voice.frame(FRAME_MS); this.t += FRAME_MS; } }
  /** Plays a path of moves, one a frame. */
  play(moves: Iterable<Pt>, overInk = true): void { for (const [dx, dy] of moves) this.move(dx, dy, overInk); }
}

const perFrame = (pxPerSec: number): number => pxPerSec * (FRAME_MS / 1000);

/** A straight line at a speed, `frames` long, heading `dir` (1 right, -1 left). */
function* line(pxPerSec: number, frames: number, dir = 1): Generator<Pt> {
  for (let i = 0; i < frames; i++) yield [dir * perFrame(pxPerSec), 0];
}
/** A circle of `radius` px, `frames` long. */
function* circle(pxPerSec: number, radius: number, frames: number): Generator<Pt> {
  const step = perFrame(pxPerSec) / radius;
  let a = 0;
  for (let i = 0; i < frames; i++) {
    yield [radius * (Math.cos(a + step) - Math.cos(a)), radius * (Math.sin(a + step) - Math.sin(a))];
    a += step;
  }
}

/** Runs a back and forth of 8-frame strokes, each the other way from the last, and calls `each` after every frame. */
function scrub(rig: Rig, pxPerSec: number, strokes: number, each: (stroke: number, frame: number) => void): void {
  for (let s = 0; s < strokes; s++) {
    let f = 0;
    for (const [dx, dy] of line(pxPerSec, 8, s % 2 === 0 ? 1 : -1)) { rig.move(dx, dy); each(s, f++); }
  }
}

test('A straight line at 900 px/s brings the drag to 1, the tone to 9000 Hz and the rate to 1.3', () => {
  const rig = new Rig();
  rig.play(line(900, 63));
  assert.ok(rig.voice.drag > 0.99, `drag ${rig.voice.drag}`);
  assert.ok(Math.abs(rig.voice.tone - 9000) <= 90, `tone ${rig.voice.tone}`);
  assert.ok(Math.abs(rig.voice.rate - 1.3) <= 0.01, `rate ${rig.voice.rate}`);
});

// Poison: average the speed instead of the velocity vector.
test('A back and forth dips the drag at every turn and lifts it above 0.6 between turns', () => {
  const rig = new Rig();
  const lows: number[] = [];
  const highs: number[] = [];
  let low = 1;
  let high = 0;
  scrub(rig, 600, 14, (s, f) => {
    if (s < 4) return; // settled
    if (f === 0 && s > 4) { lows.push(low); highs.push(high); low = 1; high = 0; }
    if (f < 5) low = Math.min(low, rig.voice.drag);
    high = Math.max(high, rig.voice.drag);
  });
  assert.ok(lows.length >= 8);
  // The level dips at each turn rather than reaching 0: the 60 ms release the owner chose by ear holds it near 0.59 at
  // 16 ms frames. A clear dip below each stroke's own peak is what a scalar speed never makes.
  // Poison: average the scalar speed instead of the velocity vector.
  const dips = lows.map((l, i) => highs[i]! - l);
  assert.ok(Math.min(...dips) > 0.1, `a turn only dipped ${Math.min(...dips)}`);
  assert.ok(Math.min(...highs) > 0.6, `a stroke only reached ${Math.min(...highs)}`);
});

// Poison: take the drag's level from the scalar speed of the moves.
test('A circle at a steady 600 px/s holds the drag at (600/900) ** 0.6 and never dips', () => {
  const rig = new Rig();
  const want = (600 / 900) ** 0.6;
  const seen: number[] = [];
  let n = 0;
  for (const [dx, dy] of circle(600, 90, 150)) {
    rig.move(dx, dy);
    if (++n > 60) seen.push(rig.voice.drag);
  }
  assert.ok(Math.min(...seen) > want - 0.05, `dipped to ${Math.min(...seen)}`);
  assert.ok(Math.max(...seen) < want + 0.05, `rose to ${Math.max(...seen)}`);
});

// Poison: set RATE_TAU_MS equal to VEL_TAU_MS, so the pitch follows the 30 ms speed and swoops at each turn.
test('During a back and forth the rate holds near its mean: the pitch does not swoop at each turn', () => {
  const rig = new Rig();
  const rates: number[] = [];
  scrub(rig, 600, 30, (s) => { if (s >= 10) rates.push(rig.voice.rate); });
  const mean = rates.reduce((a, b) => a + b, 0) / rates.length;
  const off = Math.max(...rates.map((r) => Math.abs(r - mean)));
  assert.ok(off <= 0.05, `the rate strayed ${off} from ${mean}`);
});

test('At rest the drag is 0, the tone is at its floor and the rate is the lowest', () => {
  const rig = new Rig();
  assert.equal(rig.voice.drag, 0);
  assert.equal(rig.voice.rate, 0.8);
  rig.play(line(900, 63));
  rig.rest(Math.ceil(3000 / FRAME_MS));
  assert.equal(rig.voice.drag, 0);
  assert.equal(rig.voice.rate, 0.8);
  assert.ok(Math.abs(rig.voice.tone - 700) <= 7, `tone ${rig.voice.tone}`);
});

// Poison: count every move as ink.
test('The goop follows the sponge over ink and is 0 over bare post; the pen moves the goop alone; the suds fill over bare post', () => {
  const ink = new Rig();
  ink.play(line(600, 30), true);
  assert.ok(ink.voice.goop > 0.9, `goop ${ink.voice.goop}`);

  const bare = new Rig();
  bare.play(line(600, 30), false);
  assert.equal(bare.voice.goop, 0);
  assert.ok(bare.voice.pops > 0, 'suds fill over bare post');

  const pen = new Rig();
  for (let i = 0; i < 30; i++) { pen.voice.pen(perFrame(600)); pen.voice.frame(FRAME_MS); }
  assert.ok(pen.voice.goop > 0.9, `pen goop ${pen.voice.goop}`);
  assert.equal(pen.voice.drag, 0);
  assert.equal(pen.voice.pops, 0);
});

// Poison: drips that ignore the drag.
test('Hovering with the hand still brings the drips up; a fast drag brings them down to 1 - drag; they return at rest; hover(false) ends them', () => {
  const rig = new Rig();
  rig.voice.hover(true);
  rig.rest(62);
  assert.ok(rig.voice.drips > 0.9, `still: ${rig.voice.drips}`);
  rig.play(line(900, 60));
  assert.ok(rig.voice.drag > 0.99);
  assert.ok(rig.voice.drips < 0.05, `fast drag: ${rig.voice.drips}`);
  rig.rest(120);
  assert.ok(rig.voice.drips > 0.9, `rested: ${rig.voice.drips}`);
  rig.voice.hover(false);
  rig.rest(80);
  assert.equal(rig.voice.drips, 0);
});

test('When the hand stops the loops end within 900 ms, the suds a little after, and frame says when to stop', () => {
  const rig = new Rig();
  rig.play(line(600, 60));
  assert.ok(rig.voice.pops > 0);
  rig.rest(Math.ceil(900 / FRAME_MS));
  assert.equal(rig.voice.drag, 0);
  assert.equal(rig.voice.goop, 0);
  assert.ok(rig.voice.pops > 0, 'the suds go on');
  rig.rest(Math.ceil(2000 / FRAME_MS));
  assert.equal(rig.voice.pops, 0);
  assert.equal(rig.voice.frame(FRAME_MS), false);
  rig.voice.hover(true);
  assert.equal(rig.voice.frame(FRAME_MS), true);
});

// Poison: delete the `!(len > 0)` guard in wash.
// Poison: guard the move only on `len > 0`, which lets an infinite length through.
test('A zero-length, infinite or NaN move changes nothing', () => {
  const zeros = new Rig();
  const plain = new Rig();
  for (let s = 0; s < 6; s++) {
    zeros.voice.wash(0, 0, zeros.t, true);
    zeros.voice.wash(Infinity, 3, zeros.t, true);
    zeros.voice.wash(NaN, 3, zeros.t, true);
    const stroke = [...line(600, 8, s % 2 === 0 ? 1 : -1)];
    zeros.play(stroke);
    plain.play(stroke);
  }
  assert.equal(zeros.voice.pops, plain.voice.pops);
  assert.equal(zeros.voice.drag, plain.voice.drag);
  assert.equal(zeros.voice.rate, plain.voice.rate);
  assert.equal(zeros.voice.tone, plain.voice.tone);
});

// Poison: delete the guard at the top of frame.
test('A frame of 0, a negative or a non-finite length changes nothing', () => {
  const plain = new Rig();
  const odd = new Rig();
  const levels = (r: Rig): number[] => [r.voice.drag, r.voice.rate, r.voice.tone, r.voice.pops, r.voice.goop, r.voice.drips];
  odd.voice.hover(true);
  plain.voice.hover(true);
  for (let s = 0; s < 6; s++) {
    for (const move of line(700, 6, s % 2 === 0 ? 1 : -1)) {
      // The odd frames fall between a move and its real frame, so the move must wait for that frame, not be lost.
      odd.voice.wash(move[0], move[1], odd.t, true);
      odd.voice.frame(0);
      odd.voice.frame(-5);
      odd.voice.frame(Number.NaN);
      odd.voice.frame(Number.POSITIVE_INFINITY);
      odd.voice.frame(FRAME_MS);
      odd.t += FRAME_MS;
      plain.move(move[0], move[1]);
      assert.ok(levels(odd).every(Number.isFinite), `finite: ${levels(odd)}`);
      assert.deepEqual(levels(odd), levels(plain));
    }
  }
  assert.equal(odd.voice.frame(0), true, 'it answers whether any loop is up, or the sponge shows');
});
