/**
 * The Wiggler's model (docs/plans/2026-12-19-adflock-toys-plan.md, Task 7), beyond the acceptance test's cases: the constants, what is frozen, the
 * presses and releases that are ignored, and the edges of his path.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANNOYED_MS, CHARGE, CHARGE_MS, PULSE_MS, SEGMENTS, SPACING, TURN_STEP_MS, WALK, WALK_STEP, bodyAt, fold, look, press, release, wallBetween, walkOf, wiggler } from './model.ts';

const Y = 'yellow';
function allOn(start = 0): { w: ReturnType<typeof wiggler>; m: number } {
  let w = wiggler();
  let m = start;
  for (let i = 0; i < 4; i++) { w = press(w, i, start + i * 300); m = start + i * 300 + 100; w = release(w, i, m); }
  return { w, m };
}

test('the constants are the plan\'s', () => {
  assert.deepEqual([ANNOYED_MS, TURN_STEP_MS, PULSE_MS, CHARGE_MS, SEGMENTS, SPACING, WALK, CHARGE], [150, 120, 160, 3000, 4, 16, 40, 120]);
});

test('a Wiggler and what it looks like are frozen, and a look is a fresh object each time', () => {
  const w = press(wiggler(), 0, 0);
  assert.ok(Object.isFrozen(wiggler()) && Object.isFrozen(w));
  const a = look(w, 0), b = look(w, 0);
  assert.notEqual(a, b);
  assert.notEqual(a.segments, b.segments);
});

test('a fresh Wiggler is a new one each time', () => {
  assert.notEqual(wiggler(), wiggler());
});

test('releasing with nothing pressed changes nothing, and neither does a segment that does not exist', () => {
  const w = wiggler();
  assert.deepEqual(look(release(w, 1, 100), 100), look(w, 100));
  assert.deepEqual(look(press(w, 4, 100), 100), look(w, 100));
  assert.deepEqual(look(press(w, -1, 100), 100), look(w, 100));
});

test('a cancelled press that began on a pink segment leaves it pink', () => {
  let w = release(press(wiggler(), 0, 0), 0, 50);
  w = release(press(w, 0, 1000), 2, 1020);
  assert.deepEqual(look(w, 1020).segments, ['pink', Y, Y, Y]);
  assert.equal(look(w, 1169).head, 'annoyed');
  assert.equal(look(w, 1170).head, 'calm');
});

test('the head stays annoyed for as long as a segment is held, however long', () => {
  const w = press(wiggler(), 3, 0);
  assert.equal(look(w, 60000).head, 'annoyed');
  assert.deepEqual(look(w, 60000).segments, [Y, Y, Y, 'red']);
});

test('three pink segments are not mad, and the fourth press and its release make it', () => {
  let w = wiggler();
  for (let i = 0; i < 3; i++) w = release(press(w, i, i * 300), i, i * 300 + 100);
  assert.equal(look(w, 5000).phase, 'calm');
  w = press(w, 3, 5000);
  assert.equal(look(w, 5050).phase, 'calm');
  assert.equal(look(release(w, 3, 5100), 5100).phase, 'turning');
});

test('four toggled on in turn make him mad', () => {
  let w = wiggler();
  for (let i = 0; i < 4; i++) w = release(press(w, i, i * 300), i, i * 300 + 100);
  assert.equal(look(w, 1000).head, 'mad');
});

test('pulsing is empty before a part\'s beat and after the last, and the head is lit on its beat only', () => {
  const { w, m } = allOn();
  assert.deepEqual(look(w, m + 4 * 120 + 160).pulsing, []);
  assert.deepEqual(look(w, m + 4 * 120).pulsing, [3, 4]);
  assert.deepEqual(look(w, m + 4 * 120 + 40).pulsing, [4]);
  assert.deepEqual(look(w, m + 130).pulsing, [0, 1]);
});

test('before it was mad, a Wiggler\'s earlier look is not mad', () => {
  const { w, m } = allOn(1000);
  assert.notEqual(look(w, m - 1).head, 'mad');
  assert.equal(look(w, m - 1).phase, 'calm');
});

test('fold with a floor of no length stands at 0', () => {
  assert.deepEqual({ ...fold(37, 0) }, { x: 0, facing: 1 });
  assert.equal(bodyAt(37, 0).length, 5);
});

test('fold turns at the far wall facing back and at the near wall facing on', () => {
  assert.equal(fold(99.5, 100).facing, 1);
  assert.equal(fold(100.5, 100).facing, -1);
  assert.equal(fold(199.5, 100).facing, -1);
  assert.equal(fold(-0.5, 100).facing, -1);
});

test('bodyAt at rest has the segments SPACING behind the head, and the ones behind the start stand on the path walked back', () => {
  const b = bodyAt(50, 100);
  assert.deepEqual(b.map((p) => p.x), [50, 50 - SPACING, 50 - 2 * SPACING, 50 - 3 * SPACING, 14]);
  assert.deepEqual(b.map((p) => p.facing), [1, 1, 1, 1, -1]);
  const start = bodyAt(0, 100);
  assert.deepEqual(start.map((p) => [p.x, p.facing]), [[0, 1], [16, -1], [32, -1], [48, -1], [64, -1]]);
});

test('release of -1 (the toy\'s cancel: a pointer that left, a blur) cancels the held press like any other segment', () => {
  const w = release(press(wiggler(), 1, 0), -1, 40);
  assert.deepEqual(look(w, 40).segments, [Y, Y, Y, Y]);
  assert.equal(look(w, 189).head, 'annoyed');
  assert.equal(look(w, 190).head, 'calm');
});

/* #2122: his walk follows his mood, a step faster for each segment pink now, and back again. */
const toggle = (w: ReturnType<typeof wiggler>, i: number, at: number) => release(press(w, i, at), i, at + 50);

test('his walk is WALK calm, a step faster for each pink segment, and WALK again once they are yellow again (#2122)', () => {
  assert.equal(WALK_STEP, 20);
  let w = wiggler();
  assert.equal(walkOf(w), WALK);
  w = toggle(w, 2, 0);
  assert.equal(walkOf(w), 60);
  w = toggle(w, 0, 200);
  assert.equal(walkOf(w), 80);
  w = toggle(w, 3, 300);
  assert.equal(walkOf(w), 100);
  w = toggle(w, 3, 350);
  w = toggle(w, 2, 400);
  assert.equal(walkOf(w), 60);
  w = toggle(w, 0, 600);
  assert.equal(walkOf(w), WALK);
  assert.equal(walkOf(allOn().w), CHARGE);
});

test('a segment held down is not yet pink: the walk changes on the release, not the press (#2122)', () => {
  const w = press(wiggler(), 1, 0);
  assert.equal(walkOf(w), WALK);
  assert.equal(walkOf(release(w, 1, 50)), 60);
  assert.equal(walkOf(release(w, -1, 50)), WALK);
});

/* The owner on #2125: "with 3/4 segments pink he is already near his charging speed". */
test('three pink is near his charge, and all four pink is his charge, so the red turn runs straight into it (#2122)', () => {
  let w = wiggler();
  for (const i of [0, 1, 2]) w = toggle(w, i, i * 100);
  assert.ok(walkOf(w) >= 0.8 * CHARGE && walkOf(w) < CHARGE);
  assert.equal(walkOf(allOn().w), WALK + SEGMENTS * WALK_STEP);
  assert.equal(walkOf(allOn().w), CHARGE);
});

/* #2122: he breaks out only at a wall, the one the toy picks. Walls stand at every whole floor's length along his walk: the right wall (1) at odd ones, met walking right, the left (-1) at even ones, met walking left. */
test('wallBetween: no wall in open floor, none at a wall he is leaving, and none on a step that goes nowhere (#2122)', () => {
  for (const side of [1, -1] as const) {
    assert.equal(wallBetween(10, 90, 100, side), null);
    assert.equal(wallBetween(100, 150, 100, side), null);
    assert.equal(wallBetween(200, 299, 100, side), null);
    assert.equal(wallBetween(50, 50, 100, side), null);
    assert.equal(wallBetween(60, 40, 100, side), null);
  }
});

test('wallBetween: the right wall is met walking right and the left walking left, at the walk where he meets it, and the other wall is passed by (#2122)', () => {
  assert.equal(wallBetween(90, 110, 100, 1), 100);
  assert.equal(wallBetween(90, 100, 100, 1), 100);
  assert.equal(wallBetween(90, 110, 100, -1), null);
  assert.equal(wallBetween(190, 210, 100, -1), 200);
  assert.equal(wallBetween(190, 210, 100, 1), null);
  assert.equal(wallBetween(290, 305, 100, 1), 300);
  /* A step past both walls meets the nearer one of the side asked for. */
  assert.equal(wallBetween(150, Infinity, 100, -1), 200);
  assert.equal(wallBetween(150, Infinity, 100, 1), 300);
  assert.equal(wallBetween(1, Infinity, 100, 1), 100);
  assert.equal(wallBetween(1, Infinity, 100, -1), 200);
  assert.equal(wallBetween(0, 250, 100, -1), 200);
  assert.equal(wallBetween(99, 199, 100, -1), null);
});

test('wallBetween: on no floor at all there is no wall to meet (#2122)', () => {
  assert.equal(wallBetween(0, 10, 0, 1), null);
  assert.equal(wallBetween(0, 10, Number.NaN, -1), null);
});
