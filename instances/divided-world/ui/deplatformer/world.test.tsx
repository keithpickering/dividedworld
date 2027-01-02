/** What stands around Deplatformer's platforms, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import { ExtrudeGeometry, Mesh, Scene, Vector3 } from 'three';
import { expect, test } from 'vitest';

import { skinOf } from './skin.ts';
import { COLUMN, tower as towerOf } from './tower.ts';
import { world } from './world.ts';

test('gears turn up the column and hang about the sky at every height of it, neighbors on the column against each other', () => {
  const scene = new Scene(), tower = towerOf(3, 60);
  const made = world(scene, tower, skinOf(() => ''));
  const gears: Mesh[] = [];
  scene.traverse((o) => { if ((o as Mesh).geometry instanceof ExtrudeGeometry) gears.push(o as Mesh); });
  /* Cut flat, back to front, with no edge swelling out behind the wall it turns on. */
  for (const g of gears) {
    g.geometry.computeBoundingBox();
    expect(g.geometry.boundingBox!.min.z).toBe(0);
  }
  const at = gears.map((g) => g.getWorldPosition(new Vector3()));
  const column = at.filter((p) => Math.abs(Math.hypot(p.x, p.z) - COLUMN * 0.98) < 1e-6);
  const sky = at.filter((p) => Math.abs(Math.hypot(p.x, p.z) - 34) < 1e-6);
  expect([column.length + sky.length, sky.length]).toEqual([gears.length, 7]);
  expect(Math.max(...column.map((p) => p.y))).toBeGreaterThan(tower.top - 4);
  expect(Math.min(...sky.map((p) => p.y))).toBeGreaterThanOrEqual(3);
  expect(Math.max(...sky.map((p) => p.y))).toBeLessThan(tower.top + 3);
  expect(Math.max(...sky.map((p) => p.y))).toBeGreaterThan(tower.top / 2);
  made.update(2);
  const turned = gears.slice(0, 2).map((g) => g.rotation.z);
  expect(turned[0]! * turned[1]!).toBeLessThan(0);
  expect(gears.every((g) => g.rotation.z !== 0)).toBe(true);
  made.dispose();
});
