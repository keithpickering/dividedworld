/**
 * Acceptance (the Tune It Out, rendered plan, Task 2): which picture of the knob's strip shows a knob turned `degrees` clockwise.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/tune-it-out/tuning.knob-frame.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { knobDegrees, knobFrame } from './tuning.ts';

const rows: readonly (readonly [degrees: number, flutes: number, frames: number, frame: number])[] = [
  [0, 12, 15, 0], [0.9, 12, 15, 0], [1, 12, 15, 1], [2, 12, 15, 1], [3.1, 12, 15, 2], [28.9, 12, 15, 14], [29, 12, 15, 0], [30, 12, 15, 0],
  [194.4, 12, 15, 7], [540, 12, 15, 0], [-2, 12, 15, 14], [-30, 12, 15, 0], [10, 18, 12, 6], [20, 18, 12, 0], [123, 1, 1, 0],
];
for (const [degrees, flutes, frames, frame] of rows) {
  test(`knobFrame(${degrees}, ${flutes}, ${frames}) is ${frame}`, () => {
    const got = knobFrame(degrees, flutes, frames);
    assert.ok(Object.is(got, frame), `got ${String(got)}, want ${frame}`);
  });
}

test('knobFrame is a whole number, never negative and never -0, across a wide sweep of degrees', () => {
  for (let d = -1080; d <= 1080; d += 0.37) {
    const got = knobFrame(d, 12, 15);
    assert.ok(Number.isInteger(got) && got >= 0 && got <= 14 && !Object.is(got, -0), `${d} gave ${String(got)}`);
  }
});

test('knobFrame repeats every 360 / flutes degrees', () => {
  for (const d of [0, 0.4, 7.3, 13, 26.2]) {
    for (const n of [-3, -1, 1, 2, 18]) {
      assert.equal(knobFrame(d + 30 * n, 12, 15), knobFrame(d, 12, 15), `${d} plus ${n} spans`);
    }
  }
});

test('knobFrame over one span only ever rises, except from 14 to 0, and gives every frame', () => {
  const seen = new Set<number>();
  let before = knobFrame(0, 12, 15);
  seen.add(before);
  for (let d = 0.25; d <= 30; d += 0.25) {
    const got = knobFrame(d, 12, 15);
    assert.ok(got >= before || (before === 14 && got === 0), `${d}: ${before} then ${got}`);
    seen.add(got);
    before = got;
  }
  for (let f = 0; f <= 14; f++) assert.ok(seen.has(f), `frame ${f} never given`);
});

test('[holds] knobDegrees is a value over the turns, as today', () => {
  assert.equal(knobDegrees(0.5, 1.5), 270);
  assert.equal(knobDegrees(1, 1.5), 540);
});
