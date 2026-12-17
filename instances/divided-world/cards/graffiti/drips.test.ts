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

test('the seed reads both coordinates, in order, whole numbers past 16 bits and below zero', () => {
  const seed = (pts: [number, number][]): number => seedOf(pts, 100);
  assert.notEqual(seed([[1.23, 5.67]]), seed([[1.23, 5.68]]), 'y alone');
  assert.notEqual(seed([[1.23, 5.67]]), seed([[5.67, 1.23]]), 'x and y swapped');
  assert.notEqual(seed([[1000, 0]]), seed([[1000 + 655.36, 0]]), 'the high half of a coordinate');
  assert.notEqual(seed([[-1.23, 0]]), seed([[1.23, 0]]), 'a negative coordinate');
  assert.equal(seed([[1, 2], [3, 4]]), seedOf([[1, 2], [3, 4]], 100));
});

test('a line\'s count is rounded at random between floor and ceil: lines of 13 ems have 1 drip or 2', () => {
  const seen = new Set<number>();
  for (let i = 0; i < 40; i++) seen.add(dripsOf([[i, 0], [i + 13, 0]], 'fat').length);
  assert.deepEqual([...seen].sort(), [1, 2]);
});

test('a drip hangs from the point of the line nearest its place along it', () => {
  // Points 7 ems apart along x, so the shares of the line (49 ems over 5 drips) do not line up with them: each root is within half a spacing
  // (plus sway) of its share, which holds only if it hangs from the nearest point, not the last one before its place.
  const sway = 0.4 * 2.67 / 2 + 1e-9;
  let checked = 0;
  for (let shift = 0; shift < 30; shift++) {
    const line = Array.from({ length: 8 }, (_, i): [number, number] => [i * 7 + shift * 0.37, 0]);
    const drips = dripsOf(line, 'fat');
    assert.equal(drips.length, 5);
    for (const [i, d] of drips.entries()) {
      const lo = (i / 5) * 49 - 3.5 - sway;
      const hi = ((i + 1) / 5) * 49 + 3.5 + sway;
      const at = d.x - shift * 0.37;
      assert.ok(at >= lo && at <= hi, `shift ${shift}, drip ${i} at ${at.toFixed(2)}, wanted ${lo.toFixed(2)}..${hi.toFixed(2)}`);
      checked++;
    }
  }
  assert.equal(checked, 150);
});

test('a line with a point at infinity has no drips', () => {
  assert.deepEqual(dripsOf([[0, 0], [Infinity, 0]], 'fat'), []);
  assert.deepEqual(dripsOf([[0, 0], [50, -Infinity]], 'stock'), []);
});
