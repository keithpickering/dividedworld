/**
 * The builder's tests for placing.ts (the Steel Chair solids plan, Task 3); the acceptance pack holds the spec's cases.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/steel-chair/placing.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BodyView } from './body.ts';
import { Z_FRONT } from './chair.ts';
import { coverOf, shadowOf } from './placing.ts';

const view = (over: Partial<BodyView>): BodyView => ({
  id: 1, position: { x: 200, y: 150, z: 0 }, quaternion: { w: 1, x: 0, y: 0, z: 0 }, fold: 0, scale: 1, phase: 'tumbling', asleep: false,
  speed: 0, omega: 0, omegaPeak: 0, energy: 0, nudges: 0, wedged: false, ...over,
});

test('a shadow thrown forward of the glass is held at its front', () => {
  assert.equal(shadowOf([0, 300, Z_FRONT + 5], 300).z, Z_FRONT);
});

test('a tumbling body high over the floor covers its shadow below it; a flying one at the same place does not reach the floor', () => {
  const tumbling = coverOf(view({}), 'chair', 400);
  const flying = coverOf(view({ phase: 'flying' }), 'chair', 400);
  assert.ok(tumbling.bottom > flying.bottom + 100, `tumbling ${tumbling.bottom}, flying ${flying.bottom}`);
  assert.deepEqual(coverOf(view({ phase: 'flying' }), 'chair', 900), flying);
});

test('a body drawn twice as large covers a larger rectangle', () => {
  const one = coverOf(view({ phase: 'flying' }), 'can', 400);
  const two = coverOf(view({ phase: 'flying', scale: 2 }), 'can', 400);
  assert.ok(two.right - two.left > one.right - one.left + 20);
});
