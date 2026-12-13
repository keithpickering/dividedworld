/**
 * Acceptance (the Steel Chair solids plan, Task 3): where a body's picture and its shadow fall, as the rectangle of the content area that
 * holds them.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/steel-chair/placing.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHAPES, cornersOf, type BodyView, type Quat, type Vec3 } from './body.ts';
import { INSET, Z_FRONT, drawn, project, protrusionOf } from './chair.ts';
import type { ThrownObject } from './objects.ts';
import { SHADOW, coverOf, shadowOf } from './placing.ts';

const OBJECTS: readonly ThrownObject[] = ['chair', 'can', 'ladder', 'extinguisher'];
const EPS = 1e-6;

const near = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) < 1e-9, `${what}: got ${got}, want ${want}`);

/* ---------- shadowOf ---------- */

test('shadowOf: a point 200 px above the floor leans 0.2 across and 0.3 back for each px, and its strength is gone', () => {
  assert.deepEqual({ ...SHADOW }, { across: 0.2, back: 0.3, fade: 150, soft: 12, ink: 0.4 });
  const s = shadowOf([10, 100, 5], 300);
  near(s.x, 10 + 0.2 * 200, 'x');
  near(s.z, 5 - 0.3 * 200, 'z');
  near(s.strength, 0, 'strength');
});

test('shadowOf: a point 75 px above the floor is half strength', () => {
  const s = shadowOf([-30, 225, 12], 300);
  near(s.x, -30 + 15, 'x');
  near(s.z, 12 - 22.5, 'z');
  near(s.strength, 0.5, 'strength');
});

test('shadowOf: a point 30 px above the floor keeps 0.8 of its strength', () => {
  const s = shadowOf([0, 270, 0], 300);
  near(s.x, 6, 'x');
  near(s.z, -9, 'z');
  near(s.strength, 0.8, 'strength');
});

test('shadowOf: a point exactly 150 px up has no strength and one 400 px up is not negative', () => {
  near(shadowOf([0, 150, 0], 300).strength, 0, 'at the fade height');
  const far = shadowOf([0, -100, 0], 300);
  near(far.strength, 0, 'strength well above the fade height');
  near(far.x, 0.2 * 400, 'x');
  near(far.z, -0.3 * 400, 'z');
});

test('shadowOf: a point on the floor is its own shadow at strength 1', () => {
  const s = shadowOf([77, 300, -13], 300);
  near(s.x, 77, 'x');
  near(s.z, -13, 'z');
  near(s.strength, 1, 'strength');
});

test('shadowOf: a point under the floor is its own shadow at strength 1, not pulled the other way', () => {
  const s = shadowOf([77, 340, -13], 300);
  near(s.x, 77, 'x');
  near(s.z, -13, 'z');
  near(s.strength, 1, 'strength');
});

test('shadowOf: z is held to Z_FRONT where the point is in front of it, on the floor and above it', () => {
  const onFloor = shadowOf([0, 300, Z_FRONT + 100], 300);
  near(onFloor.z, Z_FRONT, 'on the floor');
  const above = shadowOf([0, 200, Z_FRONT + 500], 300);
  near(above.z, Z_FRONT, 'above, still in front after the lean back');
  near(above.x, 20, 'x');
  const behind = shadowOf([0, 200, Z_FRONT + 10], 300);
  near(behind.z, Z_FRONT + 10 - 30, 'above, behind Z_FRONT after the lean back');
});

test('shadowOf: the strength falls by 1/150 for each px of height', () => {
  for (const h of [0, 1, 10, 49, 100, 149]) near(shadowOf([0, 500 - h, 0], 500).strength, 1 - h / 150, `strength at ${h}`);
});

/* ---------- coverOf ---------- */

function quat(axis: Vec3, angle: number): Quat {
  const len = Math.hypot(...axis);
  const s = Math.sin(angle / 2) / len;
  return [Math.cos(angle / 2), axis[0] * s, axis[1] * s, axis[2] * s];
}
function viewOf(position: Vec3, q: Quat, scale: number, phase: BodyView['phase'], fold = 0): BodyView {
  return {
    id: 1, position: { x: position[0], y: position[1], z: position[2] }, quaternion: { w: q[0], x: q[1], y: q[2], z: q[3] },
    fold, scale, phase, asleep: false, speed: 0, omega: 0, omegaPeak: 0, energy: 0, nudges: 0, wedged: false,
  };
}
const POSES: readonly { readonly name: string; readonly position: Vec3; readonly q: Quat }[] = [
  { name: 'upright', position: [300, 200, 0], q: [1, 0, 0, 0] },
  { name: 'turned about a slanted axis', position: [180, 330, -25], q: quat([1, 2, 3], 0.9) },
  { name: 'lying about z', position: [420, 395, 20], q: quat([0, 0, 1], Math.PI / 2) },
  { name: 'upside down and tipped toward the reader', position: [90, 120, 35], q: quat([1, 0, 0], 2.6) },
  { name: 'near the floor, turned about y and x', position: [250, 410, -40], q: quat([0.3, 1, -0.5], 2.0) },
];
const FLOOR = 450;

interface Case { readonly name: string; readonly object: ThrownObject; readonly view: BodyView }
const cases: Case[] = [];
for (const object of OBJECTS) {
  for (const pose of POSES) {
    for (const [phase, scale] of [['tumbling', 1], ['flying', 1], ['flying', 2.2], ['tumbling', 2.2]] as const) {
      cases.push({ name: `${object}, ${pose.name}, ${phase}, scale ${scale}`, object, view: viewOf(pose.position, pose.q, scale, phase, phase === 'flying' ? 1 : 0) });
    }
  }
}

/** The points the spec says the cover holds, each with the room it keeps. */
function pointsOf(view: BodyView, object: ThrownObject, floorY: number): { x: number; y: number; spare: number; what: string }[] {
  const s = view.scale;
  const c = view.position;
  const grow = protrusionOf(object) * s + 2;
  const out: { x: number; y: number; spare: number; what: string }[] = [];
  const corners = cornersOf(view, SHAPES[object]);
  for (const [i, k] of corners.entries()) {
    const at = drawn([c.x + s * (k[0] - c.x) + INSET, c.y + s * (k[1] - c.y), c.z + s * (k[2] - c.z)], { x: c.x + INSET, y: c.y, z: c.z });
    out.push({ ...at, spare: grow, what: `body corner ${i}` });
  }
  if (view.phase === 'tumbling') {
    for (const [i, k] of corners.entries()) {
      const h = Math.max(0, floorY - k[1]);
      const w = { x: k[0] + 0.2 * h, z: Math.min(Z_FRONT, k[2] - 0.3 * h) };
      const at = project({ x: w.x + INSET, y: floorY, z: w.z });
      out.push({ ...at, spare: 12, what: `shadow of corner ${i}` });
    }
  }
  return out;
}

for (const { name, object, view } of cases) {
  test(`coverOf(${name}): whole numbers, left < right and top < bottom`, () => {
    const c = coverOf(view, object, FLOOR);
    for (const side of ['left', 'top', 'right', 'bottom'] as const) assert.ok(Number.isInteger(c[side]), `${side} is ${c[side]}`);
    assert.ok(c.left < c.right, `left ${c.left}, right ${c.right}`);
    assert.ok(c.top < c.bottom, `top ${c.top}, bottom ${c.bottom}`);
  });

  test(`coverOf(${name}): holds every point with its spare to spare`, () => {
    const c = coverOf(view, object, FLOOR);
    for (const p of pointsOf(view, object, FLOOR)) {
      assert.ok(c.left <= p.x - p.spare + EPS, `${p.what}: left ${c.left} is past x ${p.x} less ${p.spare}`);
      assert.ok(c.right >= p.x + p.spare - EPS, `${p.what}: right ${c.right} is short of x ${p.x} plus ${p.spare}`);
      assert.ok(c.top <= p.y - p.spare + EPS, `${p.what}: top ${c.top} is past y ${p.y} less ${p.spare}`);
      assert.ok(c.bottom >= p.y + p.spare - EPS, `${p.what}: bottom ${c.bottom} is short of y ${p.y} plus ${p.spare}`);
    }
  });

  test(`coverOf(${name}): is the smallest such rectangle, each side within 1 px of the extreme point less its spare`, () => {
    const c = coverOf(view, object, FLOOR);
    const pts = pointsOf(view, object, FLOOR);
    const want = {
      left: Math.min(...pts.map((p) => p.x - p.spare)),
      right: Math.max(...pts.map((p) => p.x + p.spare)),
      top: Math.min(...pts.map((p) => p.y - p.spare)),
      bottom: Math.max(...pts.map((p) => p.y + p.spare)),
    };
    for (const side of ['left', 'top', 'right', 'bottom'] as const) {
      assert.ok(Math.abs(c[side] - want[side]) < 1 + EPS, `${side}: got ${c[side]}, extreme ${want[side]}`);
    }
  });

  if (view.phase === 'flying') {
    test(`coverOf(${name}): does not depend on the floor`, () => {
      assert.deepEqual({ ...coverOf(view, object, 300) }, { ...coverOf(view, object, 900) });
      assert.deepEqual({ ...coverOf(view, object, -50) }, { ...coverOf(view, object, FLOOR) });
    });
  }
}

test('coverOf: a tumbling body\'s cover holds its shadow for another floor too, and a deeper floor lengthens it', () => {
  const view = viewOf([200, 100, 0], quat([1, 1, 0], 0.5), 1, 'tumbling');
  const shallow = coverOf(view, 'chair', 200);
  const far = coverOf(view, 'chair', 700);
  for (const [floor, c] of [[200, shallow], [700, far]] as const) {
    for (const p of pointsOf(view, 'chair', floor)) {
      assert.ok(c.left <= p.x - p.spare + EPS && c.right >= p.x + p.spare - EPS && c.top <= p.y - p.spare + EPS && c.bottom >= p.y + p.spare - EPS, `${p.what} at floor ${floor}`);
    }
  }
  assert.ok(far.bottom > shallow.bottom, `a floor 500 px lower draws its shadow lower (${far.bottom} against ${shallow.bottom})`);
});

test('coverOf: scale 2.2 makes the flying cover larger than scale 1 on both axes', () => {
  const small = coverOf(viewOf([300, 200, 0], [1, 0, 0, 0], 1, 'flying', 1), 'extinguisher', FLOOR);
  const big = coverOf(viewOf([300, 200, 0], [1, 0, 0, 0], 2.2, 'flying', 1), 'extinguisher', FLOOR);
  assert.ok(big.right - big.left > small.right - small.left);
  assert.ok(big.bottom - big.top > small.bottom - small.top);
});
