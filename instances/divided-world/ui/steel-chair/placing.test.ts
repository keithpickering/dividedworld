/**
 * The builder's tests for placing.ts (the Steel Chair solids plan, Task 3); the acceptance pack holds the spec's cases.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/steel-chair/placing.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHAPES, cornersOf, type BodyView } from './body.ts';
import { Z_FRONT } from './chair.ts';
import { SHADOW, coverOf, coversOf, groupCovers, shadowOf, type Cover } from './placing.ts';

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

/* ---------- what the renderer draws: a body's picture and its shadow apart, and the rectangles they make together ---------- */

const union = (a: Cover, b: Cover): Cover => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) });
const area = (c: Cover): number => (c.right - c.left) * (c.bottom - c.top);
const meets = (a: Cover, b: Cover): boolean => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
const inside = (a: Cover, g: Cover): boolean => a.left >= g.left && a.top >= g.top && a.right <= g.right && a.bottom <= g.bottom;

test('coversOf: a flying body is its picture alone, the same rectangle coverOf gives it', () => {
  for (const object of ['chair', 'can', 'ladder', 'extinguisher'] as const) {
    const v = view({ phase: 'flying', scale: 1.6 });
    assert.deepEqual(coversOf(v, object, 400), { body: coverOf(v, object, 400), shadow: null });
  }
});

test('coversOf: a tumbling body near the floor has its picture and its shadow apart, which together are coverOf', () => {
  for (const object of ['chair', 'can', 'ladder', 'extinguisher'] as const) {
    const v = view({});
    const { body, shadow } = coversOf(v, object, 230);
    assert.ok(shadow, `${object}: a body this near the floor shows a shadow`);
    assert.deepEqual(union(body, shadow), coverOf(v, object, 230), object);
    assert.deepEqual(body, coverOf({ ...v, phase: 'flying' }, object, 230), `${object}: the picture is the body's own`);
  }
});

test('coversOf: a tumbling body more than the shadow\'s fade above the floor shows none, and its picture alone is far smaller than coverOf', () => {
  const v = view({});
  const floor = 150 + 60 + SHADOW.fade + 200;
  const { body, shadow } = coversOf(v, 'chair', floor);
  assert.equal(shadow, null);
  assert.ok(area(body) * 3 < area(coverOf(v, 'chair', floor)), `${area(body)} against ${area(coverOf(v, 'chair', floor))}`);
});

test('coversOf: a shadow is never dropped while any corner of the body throws one with strength, and is dropped once the body is far enough up', () => {
  for (const object of ['chair', 'can', 'ladder', 'extinguisher'] as const) {
    for (const [scale, quaternion] of [[1, { w: 1, x: 0, y: 0, z: 0 }], [1.4, { w: 0.9, x: 0.3, y: 0.2, z: 0.25 }]] as const) {
      const v = view({ scale, quaternion });
      let dropped = false;
      for (let floor = 100; floor < 800; floor += 3) {
        const strong = cornersOf(v, SHAPES[object]).some((k) => shadowOf(k, floor).strength > 0);
        const shown = coversOf(v, object, floor).shadow !== null;
        if (strong) assert.equal(shown, true, `${object} at ${scale}: a corner throws a shadow onto the floor at ${floor}`);
        if (!shown) dropped = true;
        else assert.equal(dropped, false, `${object} at ${scale}: once dropped as the floor goes down, it does not come back (${floor})`);
      }
      assert.equal(dropped, true, `${object} at ${scale}: a floor far enough below drops it`);
    }
  }
});

test('groupCovers: rectangles apart stay apart; overlapping or touching ones become their union; a union that reaches a third takes it too', () => {
  const a = { left: 0, top: 0, right: 10, bottom: 10 };
  const b = { left: 100, top: 100, right: 120, bottom: 120 };
  assert.deepEqual(groupCovers([a, b]), [a, b]);
  assert.deepEqual(groupCovers([a, { left: 5, top: 5, right: 20, bottom: 20 }]), [{ left: 0, top: 0, right: 20, bottom: 20 }]);
  assert.deepEqual(groupCovers([a, { left: 10, top: 0, right: 15, bottom: 5 }]), [{ left: 0, top: 0, right: 15, bottom: 10 }], 'touching');
  /* c overlaps neither a nor d alone, but the union of a and d reaches it. */
  const c = { left: 30, top: 2, right: 40, bottom: 8 };
  const d = { left: 8, top: 8, right: 50, bottom: 30 };
  assert.deepEqual(groupCovers([c, a, d]), [{ left: 0, top: 0, right: 50, bottom: 30 }]);
  assert.deepEqual(groupCovers([]), []);
});

test('groupCovers: every rectangle given lies inside one of the rectangles made, and no two made meet', () => {
  let seed = 7;
  const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let round = 0; round < 200; round++) {
    const given: Cover[] = Array.from({ length: 1 + Math.floor(next() * 8) }, () => {
      const left = Math.floor(next() * 1000), top = Math.floor(next() * 3000);
      return { left, top, right: left + 1 + Math.floor(next() * 200), bottom: top + 1 + Math.floor(next() * 300) };
    });
    const made = groupCovers(given);
    for (const g of given) assert.equal(made.filter((m) => inside(g, m)).length, 1, `round ${round}`);
    for (let i = 0; i < made.length; i++) for (let j = i + 1; j < made.length; j++) assert.equal(meets(made[i]!, made[j]!), false, `round ${round}`);
  }
});
