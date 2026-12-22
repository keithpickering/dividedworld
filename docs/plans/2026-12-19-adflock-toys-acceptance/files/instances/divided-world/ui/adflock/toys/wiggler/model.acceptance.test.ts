/**
 * Acceptance tests for the Wiggler (Task 7): his states by `wiggler`, `press`, `release` and `look`, and his path by `fold` and `bodyAt`.
 * Boundary: instances/divided-world/ui/adflock/toys/wiggler/model.ts.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bodyAt, fold, look, press, release, wiggler } from './model.ts';

type W = ReturnType<typeof wiggler>;
const Y = 'yellow';
/** Toggles all four segments on, one press and release each, from `start`; returns the Wiggler and `m`, the last release. */
function allOn(start = 1000): { w: W; m: number } {
  let w = wiggler();
  let m = start;
  for (let i = 0; i < 4; i++) {
    w = press(w, i, start + i * 300);
    m = start + i * 300 + 100;
    w = release(w, i, m);
  }
  return { w, m };
}

test('a fresh Wiggler, at any time, is calm, all yellow, calm phase, nothing pulsing', () => {
  const w = wiggler();
  for (const t of [0, 1000, 123456]) assert.deepEqual(look(w, t), { head: 'calm', segments: [Y, Y, Y, Y], phase: 'calm', pulsing: [] });
});

test('press(w, 1, 1000): annoyed head, segment 1 red, the others yellow', () => {
  const w = press(wiggler(), 1, 1000);
  const l = look(w, 1000);
  assert.equal(l.head, 'annoyed');
  assert.deepEqual(l.segments, [Y, 'red', Y, Y]);
});

test('release(w, 1, 1100): pink, the head annoyed until 1249 and calm at 1250', () => {
  const w = release(press(wiggler(), 1, 1000), 1, 1100);
  assert.deepEqual([look(w, 1100).head, look(w, 1100).segments], ['annoyed', [Y, 'pink', Y, Y]]);
  assert.equal(look(w, 1249).head, 'annoyed');
  assert.equal(look(w, 1250).head, 'calm');
  assert.deepEqual(look(w, 1250).segments, [Y, 'pink', Y, Y]);
});

test('pressing a pink segment is red again, and releasing it is yellow: a toggle', () => {
  let w = release(press(wiggler(), 1, 1000), 1, 1100);
  w = press(w, 1, 2000);
  assert.deepEqual(look(w, 2000).segments, [Y, 'red', Y, Y]);
  w = release(w, 1, 2050);
  assert.deepEqual(look(w, 2050).segments, [Y, Y, Y, Y]);
});

test('a press while another segment is pressed is ignored', () => {
  const w = press(press(wiggler(), 1, 1000), 2, 1010);
  assert.deepEqual(look(w, 1010).segments, [Y, 'red', Y, Y]);
  const done = release(w, 1, 1100);
  assert.deepEqual(look(done, 1100).segments, [Y, 'pink', Y, Y]);
});

test('releasing another segment cancels the press: the segment is as it was, the head annoyed until 150 ms later', () => {
  const t = 5000;
  const w = release(press(wiggler(), 2, t), 3, t + 10);
  assert.deepEqual(look(w, t + 10).segments, [Y, Y, Y, Y]);
  assert.equal(look(w, t + 10 + 149).head, 'annoyed');
  assert.equal(look(w, t + 10 + 150).head, 'calm');
  const pink = release(press(wiggler(), 2, t), 2, t + 10);
  const cancelled = release(press(pink, 2, t + 500), 3, t + 510);
  assert.deepEqual(look(cancelled, t + 510).segments, [Y, Y, 'pink', Y]);
});

test('with all four on, at m he is mad: every segment pink, turning, the head pulsing', () => {
  const { w, m } = allOn();
  const l = look(w, m);
  assert.equal(l.head, 'mad');
  assert.deepEqual(l.segments, ['pink', 'pink', 'pink', 'pink']);
  assert.equal(l.phase, 'turning');
  assert.ok(l.pulsing.includes(0));
});

test('segment k turns red at m + (k + 1) * 120, and is pink before', () => {
  const { w, m } = allOn();
  for (let k = 0; k < 4; k++) {
    const at = m + (k + 1) * 120;
    assert.equal(look(w, at - 1).segments[k], 'pink', `segment ${k} before`);
    assert.equal(look(w, at).segments[k], 'red', `segment ${k} at`);
    assert.equal(look(w, at + 1000).segments[k], 'red', `segment ${k} later`);
  }
});

test('part p pulses from m + p * 120 for 160 ms, and pulsing is in increasing order', () => {
  const { w, m } = allOn();
  for (let p = 0; p <= 4; p++) {
    const from = m + p * 120;
    assert.ok(look(w, from).pulsing.includes(p), `part ${p} at its start`);
    assert.ok(look(w, from + 159).pulsing.includes(p), `part ${p} just before its end`);
    assert.ok(!look(w, from + 160).pulsing.includes(p), `part ${p} at its end`);
    if (p > 0) assert.ok(!look(w, from - 1).pulsing.includes(p), `part ${p} before its start`);
  }
  for (let t = m; t < m + 1000; t += 10) {
    const pulsing = look(w, t).pulsing;
    assert.deepEqual([...pulsing], [...pulsing].sort((a, b) => a - b), `at ${t - m}`);
  }
});

test('the phase is turning until m + 640, charging until m + 3640, then launched', () => {
  const { w, m } = allOn();
  assert.equal(look(w, m + 639).phase, 'turning');
  assert.equal(look(w, m + 640).phase, 'charging');
  assert.equal(look(w, m + 3639).phase, 'charging');
  assert.equal(look(w, m + 3640).phase, 'launched');
  assert.equal(look(w, m + 3639).head, 'mad');
});

test('once he is mad, presses and releases change nothing', () => {
  const { w, m } = allOn();
  const later = [press(w, 0, m + 1000), release(press(w, 2, m + 1000), 2, m + 1050), release(w, 1, m + 1100), press(release(w, 3, m + 50), 1, m + 60)];
  for (const x of later) for (const t of [m, m + 100, m + 640, m + 1500, m + 3640, m + 5000]) assert.deepEqual(look(x, t), look(w, t), `at ${t - m}`);
});

test('press and release leave the Wiggler they are given as it was', () => {
  const w = wiggler();
  const before = structuredClone(w);
  const pressed = press(w, 1, 1000);
  assert.deepEqual(w, before);
  assert.deepEqual(look(w, 1000), { head: 'calm', segments: [Y, Y, Y, Y], phase: 'calm', pulsing: [] });
  const pressedBefore = structuredClone(pressed);
  release(pressed, 1, 1100);
  assert.deepEqual(pressed, pressedBefore);
  assert.deepEqual(look(pressed, 1100).segments, [Y, 'red', Y, Y]);
});

test('fold(s, 100) walks out and back: 0, 50, 100, 150, 200, 250 and -30', () => {
  const rows: Array<[number, number, number]> = [[0, 0, 1], [50, 50, 1], [100, 100, -1], [150, 50, -1], [200, 0, 1], [250, 50, 1], [-30, 30, -1]];
  for (const [s, x, facing] of rows) {
    const f = fold(s, 100);
    assert.deepEqual({ x: f.x, facing: f.facing }, { x, facing }, `s ${s}`);
  }
});

test('fold keeps x in [0, length] for every s', () => {
  for (let s = -450; s <= 450; s += 7.5) {
    const { x } = fold(s, 100);
    assert.ok(x >= 0 && x <= 100, `s ${s} gave ${x}`);
  }
});

test('bodyAt(104, 100): five points, the head turning back at x 96 and the four segments bunched at 88, 72, 56, 40', () => {
  const body = bodyAt(104, 100);
  assert.ok(Array.isArray(body));
  assert.deepEqual(body.map((p) => ({ x: p.x, facing: p.facing })), [
    { x: 96, facing: -1 },
    { x: 88, facing: 1 },
    { x: 72, facing: 1 },
    { x: 56, facing: 1 },
    { x: 40, facing: 1 },
  ]);
});
