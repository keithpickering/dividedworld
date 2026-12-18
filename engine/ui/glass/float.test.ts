import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { FLOAT_AT_REST, floatNudge, floatResting, floatStep, type FloatTuning } from './float.ts';
import { DEFAULT_FEELS, feelTokens } from './motion-tokens.ts';

describe('float model', () => {
  test('the reach clamp holds under random tunings and states', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    for (let i = 0; i < 300; i++) {
      const t: FloatTuning = { stiffness: rnd() * 600, damping: rnd() * 2, reach: 1 + rnd() * 60 };
      const s = { offset: (rnd() * 2 - 1) * t.reach, velocity: (rnd() * 2 - 1) * 2000 };
      const r = floatStep(s, rnd() * 200, t);
      assert.ok(Math.abs(r.offset) <= t.reach, `${r.offset} past ${t.reach}`);
      const n = floatNudge(s, (rnd() * 2 - 1) * 500, t, 900);
      assert.ok(Math.abs(n.offset) <= t.reach);
      assert.equal(n.velocity, s.velocity);
    }
  });
  test('resting thresholds', () => {
    assert.equal(floatResting({ offset: 0.04, velocity: 0.9 }), true);
    assert.equal(floatResting({ offset: -0.04, velocity: -0.9 }), true);
    assert.equal(floatResting({ offset: 0.05, velocity: 0 }), false);
    assert.equal(floatResting({ offset: 0, velocity: 1 }), false);
  });
  test('a feel override replaces float whole, and only for its feel', () => {
    const float = { stiffness: 90, damping: 0.6, reach: 20 };
    assert.deepEqual(feelTokens('smooth', { smooth: { float } }).float, float);
    assert.deepEqual(feelTokens('snappy', { smooth: { float } }).float, DEFAULT_FEELS.snappy.float);
    assert.deepEqual(DEFAULT_FEELS.smooth.float, { stiffness: 40, damping: 0.52, reach: 12 });
    assert.deepEqual(DEFAULT_FEELS.snappy.float, { stiffness: 160, damping: 0.52, reach: 12 });
  });
  test('a NaN scroll or tuning leaves the spring usable', () => {
    const t = { stiffness: 180, damping: 0.72, reach: 40 };
    assert.deepEqual(floatNudge({ offset: 3, velocity: 5 }, Number.NaN, t, 900), { offset: 3, velocity: 5 });
    assert.deepEqual(floatStep({ offset: 3, velocity: 5 }, 16, { ...t, stiffness: Number.NaN }), FLOAT_AT_REST);
  });
  test('a step pulls the piece home', () => {
    const t = { stiffness: 180, damping: 0.72, reach: 40 };
    const s = floatStep({ offset: 20, velocity: 0 }, 16, t);
    assert.ok(s.offset > 0 && s.offset < 20 && s.velocity < 0);
    assert.deepEqual(floatStep({ offset: -20, velocity: 0 }, 16, t), { offset: -s.offset, velocity: -s.velocity });
  });
});
