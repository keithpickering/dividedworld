/**
 * Acceptance: the deal's offset on a turned and scaled card (docs/plans/2026-12-31-hand-swipe-plan.md, Task 3): `dealOffset`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as arc from './arc.ts';

type Point = { readonly x: number; readonly y: number };

/* Read off the module, so that before it is written a case fails on its assertion and the file still type-checks. */
function dealOffset(v: Point, deg: number, scale: number): Point {
  const made = (arc as { dealOffset?: (v: Point, deg: number, scale: number) => Point }).dealOffset;
  assert.equal(typeof made, 'function', 'arc.ts exports dealOffset');
  return made!(v, deg, scale);
}

const same = (actual: Point, want: Point, what: string) =>
  assert.ok(Math.abs(actual.x - want.x) <= 0.001 && Math.abs(actual.y - want.y) <= 0.001, `${what}: ${actual.x}, ${actual.y}, not ${want.x}, ${want.y}`);

test('on a card neither turned nor scaled an offset is itself', () => {
  same(dealOffset({ x: 100, y: 50 }, 0, 1), { x: 100, y: 50 }, 'at 0 degrees');
});

test('on a card drawn twice its size an offset is halved', () => {
  same(dealOffset({ x: 100, y: 50 }, 0, 2), { x: 50, y: 25 }, 'scaled by 2');
});

test('on a card turned a quarter an offset is turned back a quarter', () => {
  same(dealOffset({ x: 100, y: 50 }, 90, 1), { x: 50, y: -100 }, 'turned 90');
});

test('turned and scaled as the card is, the offset is the one asked for', () => {
  const v = { x: -137, y: 412 };
  for (const [deg, scale] of [[-14, 1], [7.6, 1], [0, 1.18], [33, 0.6], [-120, 1.4]] as const) {
    const out = dealOffset(v, deg, scale);
    const a = (deg * Math.PI) / 180;
    same({ x: scale * (out.x * Math.cos(a) - out.y * Math.sin(a)), y: scale * (out.x * Math.sin(a) + out.y * Math.cos(a)) }, v, `at ${deg} degrees, ${scale}`);
  }
});
