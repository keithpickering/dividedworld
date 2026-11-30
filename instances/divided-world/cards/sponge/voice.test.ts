/**
 * The sponge's voice (docs/plans/2026-11-30-whoops-graffiti-sounds-plan.md, Task 3). Where a test has a defect that
 * drives it red, a "Poison:" comment under it names the defect.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALONG_PX, DRAG_FULL_PX_S, FAST_PX_S, PITCH_CENTS, PITCH_STEP_CENTS, SCRUB_PX_S, SWIPE_FROM_PX_S, SWIPE_FULL_PX_S, Voice, type Take } from './voice.ts';

const FRAME_MS = 16;
type Pt = readonly [number, number];

/** A hand moved a frame at a time: a move, then the frame, as the hook does. */
class Rig {
  readonly voice: Voice;
  readonly takes: Take[] = [];
  t = 1000;
  constructor(random?: () => number) { this.voice = new Voice(random); }
  /** One frame with a move of (dx, dy) in it; over ink unless told. */
  move(dx: number, dy: number, overInk = true): Take | null {
    const take = this.voice.wash(dx, dy, this.t, overInk);
    if (take) this.takes.push(take);
    this.voice.frame(FRAME_MS);
    this.t += FRAME_MS;
    return take;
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
/** A back and forth: strokes of `frames` frames, each the other way from the last. */
function* backAndForth(pxPerSec: number, frames: number, strokes: number): Generator<Pt> {
  for (let s = 0; s < strokes; s++) yield* line(pxPerSec, frames, s % 2 === 0 ? 1 : -1);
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
/** A figure 8 (a lemniscate 400 px across), traced at a speed for `frames` frames: a move is `perFrame` of arc. */
function* figure8(pxPerSec: number, frames: number): Generator<Pt> {
  const A = 200;
  const at = (u: number): Pt => { const d = 1 + Math.sin(u) ** 2; return [(A * Math.cos(u)) / d, (A * Math.sin(u) * Math.cos(u)) / d]; };
  const step = perFrame(pxPerSec);
  let u = 0;
  let prev = at(0);
  let from = prev;
  let arc = 0;
  for (let emitted = 0; emitted < frames;) {
    u += 0.0005;
    const p = at(u);
    arc += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    prev = p;
    if (arc >= step) {
      arc = 0;
      emitted++;
      yield [p[0] - from[0], p[1] - from[1]];
      from = p;
    }
  }
}

const centsOf = (rate: number): number => 1200 * Math.log2(rate);

test('No take before the first turn', () => {
  const rig = new Rig();
  rig.play(line(375, 20));
  assert.equal(rig.takes.length, 0);
});

test('Each turn of a scrub at 375 px a second plays a slow take, the six in turn', () => {
  const rig = new Rig();
  rig.play(backAndForth(375, 8, 14));
  // The first stroke has nothing to turn against; every later one's start is a turn.
  assert.deepEqual(rig.takes.map((x) => x.kind), Array(13).fill('slow'));
  assert.deepEqual(rig.takes.map((x) => x.n), [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6, 1]);
});

test('Quick turns (16 px a frame, 4 frames a stroke) play the four fast takes in turn', () => {
  const rig = new Rig();
  rig.play(backAndForth(1000, 4, 11));
  assert.deepEqual(rig.takes.map((x) => x.kind), Array(10).fill('fast'));
  assert.deepEqual(rig.takes.map((x) => x.n), [1, 2, 3, 4, 1, 2, 3, 4, 1, 2]);
});

test('A back and forth below SCRUB_PX_S plays no take', () => {
  const rig = new Rig();
  rig.play(backAndForth(SCRUB_PX_S * 0.7, 8, 14));
  assert.equal(rig.takes.length, 0);
});

// Poison: gate the take on overInk.
test('A scrub plays the same takes over bare post as over ink', () => {
  const over = new Rig();
  const bare = new Rig();
  over.play(backAndForth(375, 8, 10), true);
  bare.play(backAndForth(375, 8, 10), false);
  assert.ok(bare.takes.length > 0, 'bare post still plays takes');
  assert.deepEqual(bare.takes.map((x) => [x.kind, x.n]), over.takes.map((x) => [x.kind, x.n]));
});

test('A sideways wobble is no turn', () => {
  const rig = new Rig();
  const moves: Pt[] = [];
  for (let i = 0; i < 40; i++) moves.push([perFrame(500), i % 2 === 0 ? perFrame(500) : -perFrame(500)]);
  rig.play(moves);
  assert.equal(rig.takes.length, 0);
});

test('After end(), the first move back is no turn', () => {
  const rig = new Rig();
  rig.play(line(375, 8));
  rig.voice.end();
  rig.play(line(375, 8, -1));
  assert.equal(rig.takes.length, 0);
});

// Poison: drop the step from the last take.
test('Each take is within PITCH_CENTS of 1 and a step from the last', () => {
  for (const random of [undefined, () => 0, () => 0.5, () => 0.999]) {
    const rig = new Rig(random);
    rig.play(backAndForth(375, 8, 40));
    assert.ok(rig.takes.length > 20);
    let last: number | null = null;
    for (const take of rig.takes) {
      const cents = centsOf(take.rate);
      assert.ok(Math.abs(cents) <= PITCH_CENTS + 1e-6, `within range: ${cents}`);
      if (last !== null) assert.ok(Math.abs(cents - last) >= PITCH_STEP_CENTS - 1e-6, `a step from the last: ${cents} after ${last}`);
      last = cents;
    }
  }
});

// Poison: a 100,000 px window and a cosine of -0.2.
test('A quick figure 8, circle and straight line play no take; the swipe takes over from the drag', () => {
  for (const [name, path] of [
    ['figure 8', (): Iterable<Pt> => figure8(SWIPE_FULL_PX_S, 300)],
    ['circle', (): Iterable<Pt> => circle(SWIPE_FULL_PX_S, 80, 300)],
    ['line', (): Iterable<Pt> => line(SWIPE_FULL_PX_S, 300)],
  ] as const) {
    const rig = new Rig();
    rig.play(path());
    assert.equal(rig.takes.length, 0, `${name}: no take`);
    assert.ok(rig.voice.swipe > 0.8, `${name}: swipe ${rig.voice.swipe}`);
    assert.ok(rig.voice.drag < 0.2, `${name}: drag ${rig.voice.drag}`);
  }
});

// Poison: the drag never gives way to the swipe.
test('The drag and the swipe share the hand by its speed', () => {
  const half = new Rig();
  half.play(line(DRAG_FULL_PX_S / 2, 60));
  assert.ok(half.voice.drag > 0.4 && half.voice.drag < 0.6, `drag ${half.voice.drag}`);
  assert.equal(half.voice.swipe, 0);

  const mid = new Rig();
  mid.play(line((SWIPE_FROM_PX_S + SWIPE_FULL_PX_S) / 2, 60));
  assert.ok(mid.voice.drag > 0.35 && mid.voice.drag < 0.65, `mid drag ${mid.voice.drag}`);
  assert.ok(mid.voice.swipe > 0.35 && mid.voice.swipe < 0.65, `mid swipe ${mid.voice.swipe}`);

  const full = new Rig();
  full.play(line(SWIPE_FULL_PX_S, 60));
  assert.ok(full.voice.swipe > 0.9, `swipe ${full.voice.swipe}`);
  assert.ok(full.voice.drag < 0.1, `drag ${full.voice.drag}`);
});

// Poison: the swipe is not held silent.
test('While quick turns play takes, the drag and the swipe stay silent', () => {
  const rig = new Rig();
  rig.play(backAndForth(1000, 4, 10)); // the first strokes run before a take holds them, so let them die away
  let loudest = 0;
  for (const move of backAndForth(1000, 4, 12)) {
    rig.move(move[0], move[1]);
    loudest = Math.max(loudest, rig.voice.drag, rig.voice.swipe);
  }
  assert.ok(rig.takes.length > 5);
  assert.ok(loudest < 0.05, `loudest ${loudest}`);
});

// Poison: no early release of the hold.
test('After a slow take, a forceful move straight on brings the swipe back once it has gone ALONG_PX, while the take still sounds', () => {
  const rig = new Rig(() => 0.999); // the quickest rate: the shortest take
  rig.play(backAndForth(375, 8, 3));
  assert.equal(rig.takes.length, 2);
  const rate = rig.takes[1]!.rate;
  const takeMs = 470 / rate;
  const startT = rig.t;
  const step = perFrame(SWIPE_FULL_PX_S);
  let gone = 0;
  let swipeAt: number | null = null;
  while (rig.t - startT < takeMs - 2 * FRAME_MS) {
    rig.move(step, 0);
    gone += step;
    if (gone >= ALONG_PX + 4 * step && swipeAt === null) swipeAt = rig.voice.swipe;
  }
  assert.ok(swipeAt !== null && swipeAt > 0.5, `swipe ${swipeAt} after ${gone} px, ${rig.t - startT} of ${takeMs} ms`);
});

// Poison: the raw frame speed instead of the smoothed one.
test('Moves arriving every fourth frame hold the swipe steady, not wobbling with them', () => {
  const rig = new Rig();
  const px = perFrame(SWIPE_FULL_PX_S) * 4;
  for (let i = 0; i < 20; i++) { rig.move(px, 0); rig.rest(3); }
  const seen: number[] = [];
  for (let i = 0; i < 20; i++) {
    rig.move(px, 0); seen.push(rig.voice.swipe);
    for (let j = 0; j < 3; j++) { rig.rest(1); seen.push(rig.voice.swipe); }
  }
  assert.ok(Math.min(...seen) > 0.75, `lowest ${Math.min(...seen)}`);
  assert.ok(Math.max(...seen) - Math.min(...seen) < 0.15, `range ${Math.min(...seen)} to ${Math.max(...seen)}`);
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
  assert.equal(pen.voice.swipe, 0);
  assert.equal(pen.voice.pops, 0);
});

// Poison: drips that ignore the drag.
test('Hovering with the hand still brings the drips up; a quick line keeps them down; they return at rest; hover(false) ends them', () => {
  const rig = new Rig();
  rig.voice.hover(true);
  rig.rest(62);
  assert.ok(rig.voice.drips > 0.9, `still: ${rig.voice.drips}`);
  rig.play(line(SWIPE_FULL_PX_S, 60));
  assert.ok(rig.voice.drips < 0.1, `quick line: ${rig.voice.drips}`);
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
  assert.equal(rig.voice.swipe, 0);
  assert.equal(rig.voice.goop, 0);
  assert.ok(rig.voice.pops > 0, 'the suds go on');
  rig.rest(Math.ceil(2000 / FRAME_MS));
  assert.equal(rig.voice.pops, 0);
  assert.equal(rig.voice.frame(FRAME_MS), false);
  rig.voice.hover(true);
  assert.equal(rig.voice.frame(FRAME_MS), true);
});

// Poison: the fast comparison moved from FAST_PX_S to 700.
test('A scrub just below FAST_PX_S plays slow takes and just above plays fast ones', () => {
  const below = new Rig();
  below.play(backAndForth(FAST_PX_S * 0.97, 8, 6));
  assert.ok(below.takes.length > 0);
  assert.deepEqual(below.takes.map((x) => x.kind), Array(below.takes.length).fill('slow'));
  const above = new Rig();
  above.play(backAndForth(FAST_PX_S * 1.03, 8, 6));
  assert.ok(above.takes.length > 0);
  assert.deepEqual(above.takes.map((x) => x.kind), Array(above.takes.length).fill('fast'));
});

// Poison: delete the `!(len > 0)` guard in wash.
test('A zero-length move plays nothing and changes nothing', () => {
  // A sweep's first point sends wash(0, 0); here one opens the stroke and one sits before each reversal. The reference
  // rig rests a frame where the other moves nothing, so the two keep the same time.
  const zeros = new Rig(() => 0.3); // fixed pitches, so the takes compare
  const plain = new Rig(() => 0.3);
  for (let s = 0; s < 6; s++) {
    assert.equal(zeros.move(0, 0), null, 'a zero move is no turn');
    plain.rest(1);
    const stroke = [...line(FAST_PX_S * 1.03, 8, s % 2 === 0 ? 1 : -1)];
    zeros.play(stroke);
    plain.play(stroke);
  }
  assert.ok(plain.takes.length > 0);
  assert.deepEqual(zeros.takes, plain.takes);
  assert.equal(zeros.voice.pops, plain.voice.pops);
});

// Poison: delete the guard at the top of frame.
test('A frame of 0, a negative or a non-finite length changes nothing', () => {
  const plain = new Rig(() => 0.3);
  const odd = new Rig(() => 0.3);
  const levels = (r: Rig): number[] => [r.voice.drag, r.voice.swipe, r.voice.pops, r.voice.goop, r.voice.drips];
  odd.voice.hover(true);
  plain.voice.hover(true);
  for (const move of backAndForth(700, 6, 6)) {
    // The odd frames fall between a move and its real frame, so the move must wait for that frame, not be lost.
    const take = odd.voice.wash(move[0], move[1], odd.t, true);
    if (take) odd.takes.push(take);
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
  assert.deepEqual(odd.takes, plain.takes);
  assert.equal(odd.voice.frame(0), true, 'it answers whether any loop is up, or the sponge shows');
});
