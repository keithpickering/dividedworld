/** Deplatformer's view of the tower, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { camera, follow } from './camera.ts';
import type { Body } from './tower.ts';

const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-3, `${got} is not ${want}`);
const body = (vx: number) => ({ x: 0, y: 0, z: 4, vx, vy: 0, vz: 0 }) as Body;

test('a drag turns the view so far and no farther, and once let go a run brings it round behind again', () => {
  const view = follow(camera());
  const behind = view.angle;
  view.turn(50);
  near(view.angle - behind, 0.3);
  view.turn(5000);
  near(view.angle - behind, 1.2);
  view.turn(-50_000);
  near(view.angle - behind, -1.2);
  /* Still held: a run does not take the view from under the finger. */
  for (let i = 0; i < 300; i++) view.update(body(3), 1 / 60);
  near(view.angle - behind, -1.2);
  view.let();
  for (let i = 0; i < 300; i++) view.update(body(0), 1 / 60);
  near(view.angle - behind, -1.2);
  for (let i = 0; i < 600; i++) view.update(body(3), 1 / 60);
  near(view.angle, behind);
});
