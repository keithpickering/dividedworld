/**
 * The builder's tests for the float's spring (float.ts): a scroll pushes the offset the way the page moved, never past the
 * reach, and the spring brings it home and comes to rest. Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { FLOAT_AT_REST, FLOAT_TUNING, floatNudge, floatStep, floatResting, type FloatTuning } from './float.ts';

const TUNING: FloatTuning = { stiffness: 180, damping: 0.72, reach: 40 };

describe('floatNudge', () => {
  test('a scroll down holds the element back by the distance scrolled', () => {
    assert.equal(floatNudge(FLOAT_AT_REST, 12, TUNING).offset, 12);
    assert.equal(floatNudge(FLOAT_AT_REST, -7, TUNING).offset, -7);
  });

  test('the offset never passes the reach, either way', () => {
    assert.equal(floatNudge({ offset: 35, velocity: 0 }, 30, TUNING).offset, 40);
    assert.equal(floatNudge({ offset: -35, velocity: 0 }, -30, TUNING).offset, -40);
  });

  test('the nudge leaves the velocity as it was', () => {
    assert.equal(floatNudge({ offset: 0, velocity: 5 }, 10, TUNING).velocity, 5);
  });
});

describe('floatStep', () => {
  test('a held-back element moves toward home on the next step', () => {
    const next = floatStep({ offset: 20, velocity: 0 }, 16, TUNING);
    assert.ok(next.offset < 20 && next.offset > 0, `offset ${next.offset}`);
    assert.ok(next.velocity < 0);
  });

  test('it comes to rest at home within a second, overshooting a little on the way', () => {
    let s = { offset: 40, velocity: 0 };
    let lowest = 40;
    let t = 0;
    while (!floatResting(s) && t < 2000) { s = floatStep(s, 16, TUNING); lowest = Math.min(lowest, s.offset); t += 16; }
    assert.ok(t < 1000, `rested after ${t}ms`);
    assert.ok(lowest < 0 && lowest > -8, `overshoot ${lowest}`);
  });

  test('a long frame (a tab that was hidden) does not fling it past the reach', () => {
    const next = floatStep({ offset: 40, velocity: 0 }, 500, TUNING);
    assert.ok(Math.abs(next.offset) <= 40, `offset ${next.offset}`);
  });

  test('a stiffness of 0 is no float: it is home at once', () => {
    assert.deepEqual(floatStep({ offset: 30, velocity: 3 }, 16, { ...TUNING, stiffness: 0 }), FLOAT_AT_REST);
  });
});

describe('FLOAT_TUNING', () => {
  test('the defaults move little and settle floaty: never past 12px, swinging back and forth before they rest within two seconds', () => {
    let s = floatNudge(FLOAT_AT_REST, 100, FLOAT_TUNING);
    assert.equal(s.offset, 12);
    let crossings = 0;
    let t = 0;
    while (!floatResting(s) && t < 3000) {
      const next = floatStep(s, 16, FLOAT_TUNING);
      if (Math.sign(next.offset) !== Math.sign(s.offset) && next.offset !== 0) crossings += 1;
      s = next;
      t += 16;
    }
    assert.ok(crossings >= 2, `crossed home ${crossings} times`);
    assert.ok(t < 2000, `rested after ${t}ms`);
  });
});
