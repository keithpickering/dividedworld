/**
 * The builder's tests for drips.ts, beside the plan's acceptance tests: how a line's drips are spread along it.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/cards/graffiti/drips.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dripsOf, seedOf } from './drips.ts';

/** A straight line along x of `ems` ems, a point every em. */
const straight = (ems: number, em = 1): [number, number][] => Array.from({ length: ems + 1 }, (_, i): [number, number] => [i * em, 0]);

test('a long line\'s drips are spread along it, one to each equal share of its length', () => {
  for (const em of [1, 3]) {
    const drips = dripsOf(straight(45, em), 'fat', em);
    assert.equal(drips.length, 5);
    for (const [i, d] of drips.entries()) {
      const at = d.x / em / 45;
      assert.ok(at >= i / 5 - 0.03 && at <= (i + 1) / 5 + 0.03, `drip ${i} at ${at.toFixed(3)} of the line`);
    }
  }
});

test('the seed reads the points to a hundredth, the same on every call', () => {
  assert.equal(seedOf([[1.234, 5.678]], 100), seedOf([[1.2341, 5.6779]], 100));
  assert.notEqual(seedOf([[1.23, 5.67]], 100), seedOf([[1.24, 5.67]], 100));
});
