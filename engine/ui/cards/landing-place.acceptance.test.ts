// Acceptance (docs/plans/2026-12-17-landing-row-plan.md, Task 1): where a landing's card and flood are drawn in the post's row. Run under node's own runner: `node --experimental-strip-types --test <this file>`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARD_SHARE, CARD_W, CENTER_Y, landingPlace } from './landing-place.ts';
import type { LandingFrame } from './landing-place.ts';

const EPS = 1e-9;
function near(actual: number, expected: number, what: string): void {
  assert.ok(Math.abs(actual - expected) <= EPS, `${what}: expected ${expected}, got ${actual}`);
}

/** A row at the viewport's origin with no border, padding box w by h; the area is placed in it. */
function flat(area: { left: number; top: number; width: number; height: number }, w: number, h: number): LandingFrame {
  return {
    area,
    row: { left: 0, top: 0, width: w, height: h },
    rowBorder: { left: 0, top: 0 },
    rowInner: { width: w, height: h },
  };
}

test('[holds] the constants have their real values', () => {
  assert.equal(CARD_W, 168);
  assert.equal(CARD_SHARE, 0.42);
  assert.equal(CENTER_Y, 0.45);
});

test('the worked case', () => {
  const p = landingPlace({
    area: { left: 200, top: 150, width: 600, height: 200 },
    row: { left: 10, top: 100, width: 800, height: 300 },
    rowBorder: { left: 1, top: 1 },
    rowInner: { width: 798, height: 298 },
  });
  near(p.card.width, 168, 'card.width');
  near(p.origin.x, 489, 'origin.x');
  near(p.origin.y, 139, 'origin.y');
  near(p.card.left, 405, 'card.left');
  near(p.card.top, 13, 'card.top');
  assert.equal(p.radius, 517);
});

test('a narrow area takes its card width from the share', () => {
  // 0.42 * 300 = 126 < 168
  const p = landingPlace(flat({ left: 50, top: 20, width: 300, height: 400 }, 500, 500));
  near(p.card.width, 126, 'card.width');
  near(p.origin.x, 200, 'origin.x');
  near(p.origin.y, 20 + 0.45 * 400, 'origin.y');
  near(p.card.left, 200 - 63, 'card.left');
  near(p.card.top, 200 - 0.75 * 126, 'card.top');
});

test('a wide area caps the card width', () => {
  const p = landingPlace(flat({ left: 0, top: 0, width: 1000, height: 400 }, 1000, 400));
  near(p.card.width, 168, 'card.width');
  near(p.card.left, 500 - 84, 'card.left');
  near(p.card.top, 180 - 126, 'card.top');
});

test('the cap and the share meet at an area width of 400', () => {
  const p = landingPlace(flat({ left: 0, top: 0, width: 400, height: 100 }, 400, 100));
  near(p.card.width, 168, 'card.width');
});

test('the card is centered on the origin and is 1.5 times taller than wide', () => {
  const p = landingPlace(flat({ left: 13, top: 7, width: 250, height: 330 }, 400, 400));
  near(p.card.left + p.card.width / 2, p.origin.x, 'card center x');
  near(p.card.top + 0.75 * p.card.width, p.origin.y, 'card center y');
});

// Each corner in turn is the farthest: the origin sits in the opposite quadrant of a 1000 by 1000 padding box.
test('the top left corner is the farthest', () => {
  // origin (850, 845)
  const p = landingPlace(flat({ left: 800, top: 800, width: 100, height: 100 }, 1000, 1000));
  near(p.origin.x, 850, 'origin.x');
  near(p.origin.y, 845, 'origin.y');
  assert.equal(p.radius, Math.ceil(Math.hypot(850, 845)) + 2);
  assert.equal(p.radius, 1201);
});

test('the top right corner is the farthest', () => {
  // origin (150, 845): to (1000, 0) is hypot(850, 845)
  const p = landingPlace(flat({ left: 100, top: 800, width: 100, height: 100 }, 1000, 1000));
  near(p.origin.x, 150, 'origin.x');
  near(p.origin.y, 845, 'origin.y');
  assert.equal(p.radius, 1201);
});

test('the bottom left corner is the farthest', () => {
  // origin (850, 145): to (0, 1000) is hypot(850, 855)
  const p = landingPlace(flat({ left: 800, top: 100, width: 100, height: 100 }, 1000, 1000));
  near(p.origin.x, 850, 'origin.x');
  near(p.origin.y, 145, 'origin.y');
  assert.equal(p.radius, Math.ceil(Math.hypot(850, 855)) + 2);
  assert.equal(p.radius, 1208);
});

test('the bottom right corner is the farthest', () => {
  // origin (150, 145): to (1000, 1000) is hypot(850, 855)
  const p = landingPlace(flat({ left: 100, top: 100, width: 100, height: 100 }, 1000, 1000));
  near(p.origin.x, 150, 'origin.x');
  near(p.origin.y, 145, 'origin.y');
  assert.equal(p.radius, 1208);
});

test('the radius reaches the row corners, not the area corners', () => {
  // A tiny area in the middle of a big row: area corners are near, row corners are far.
  const p = landingPlace(flat({ left: 490, top: 490, width: 20, height: 20 }, 1000, 600));
  // origin (500, 499); farthest corner is (0, 0) or (1000, 0): hypot(500, 499)
  near(p.origin.y, 490 + 9, 'origin.y');
  assert.equal(p.radius, Math.ceil(Math.hypot(500, 499)) + 2);
});

test('the row border and the row position offset the coordinates', () => {
  const p = landingPlace({
    area: { left: 120, top: 80, width: 200, height: 100 },
    row: { left: 100, top: 50, width: 400, height: 300 },
    rowBorder: { left: 4, top: 6 },
    rowInner: { width: 392, height: 288 },
  });
  // ox = 120 - 100 - 4 = 16, oy = 80 - 50 - 6 = 24
  near(p.origin.x, 16 + 100, 'origin.x');
  near(p.origin.y, 24 + 45, 'origin.y');
  near(p.card.width, 84, 'card.width');
  near(p.card.left, 116 - 42, 'card.left');
  near(p.card.top, 69 - 63, 'card.top');
  // farthest corner: (392, 288) from (116, 69)
  assert.equal(p.radius, Math.ceil(Math.hypot(392 - 116, 288 - 69)) + 2);
});

test('an area the size and place of the padding box centers at half the width and 0.45 of the height', () => {
  const frame: LandingFrame = {
    area: { left: 31, top: 17, width: 640, height: 360 },
    row: { left: 30, top: 16, width: 642, height: 362 },
    rowBorder: { left: 1, top: 1 },
    rowInner: { width: 640, height: 360 },
  };
  const p = landingPlace(frame);
  near(p.origin.x, 320, 'origin.x');
  near(p.origin.y, 0.45 * 360, 'origin.y');
});

test('a zero-size area and row give a radius of 2', () => {
  const p = landingPlace(flat({ left: 0, top: 0, width: 0, height: 0 }, 0, 0));
  assert.equal(p.radius, 2);
  near(p.card.width, 0, 'card.width');
  near(p.origin.x, 0, 'origin.x');
  near(p.origin.y, 0, 'origin.y');
});

test('the radius is always an integer of at least 2', () => {
  for (const f of [
    flat({ left: 0, top: 0, width: 0, height: 0 }, 0, 0),
    flat({ left: 3, top: 5, width: 77, height: 31 }, 200, 100),
    flat({ left: 0.5, top: 0.25, width: 333.3, height: 111.1 }, 400.5, 200.5),
  ]) {
    const r = landingPlace(f).radius;
    assert.ok(Number.isInteger(r), `integer: ${r}`);
    assert.ok(r >= 2, `at least 2: ${r}`);
  }
});

test('the radius clears the farthest corner by at least 2 px', () => {
  const f = flat({ left: 100, top: 60, width: 333, height: 177 }, 700, 500);
  const p = landingPlace(f);
  const d = Math.max(
    Math.hypot(p.origin.x, p.origin.y),
    Math.hypot(700 - p.origin.x, p.origin.y),
    Math.hypot(p.origin.x, 500 - p.origin.y),
    Math.hypot(700 - p.origin.x, 500 - p.origin.y),
  );
  assert.ok(p.radius >= d + 2 - EPS, `radius ${p.radius} vs ${d}`);
  assert.ok(p.radius < d + 3 + EPS, `radius ${p.radius} vs ${d}`);
});

test('the result does not depend on the row border box size, only on rowInner', () => {
  const base = {
    area: { left: 200, top: 150, width: 600, height: 200 },
    rowBorder: { left: 1, top: 1 },
    rowInner: { width: 798, height: 298 },
  };
  const a = landingPlace({ ...base, row: { left: 10, top: 100, width: 800, height: 300 } });
  const b = landingPlace({ ...base, row: { left: 10, top: 100, width: 1500, height: 90 } });
  assert.deepEqual(b, a);
  assert.equal(a.radius, 517);
});

test('the radius follows rowInner when it changes', () => {
  const mk = (w: number, h: number): LandingFrame => ({
    area: { left: 200, top: 150, width: 600, height: 200 },
    row: { left: 10, top: 100, width: 800, height: 300 },
    rowBorder: { left: 1, top: 1 },
    rowInner: { width: w, height: h },
  });
  // origin (489, 139); tall inner: corner (0, 1000) is hypot(489, 861)
  assert.equal(landingPlace(mk(798, 1000)).radius, Math.ceil(Math.hypot(489, 861)) + 2);
});

test('it is pure: the same frame twice gives equal results and the input is not mutated', () => {
  const frame: LandingFrame = {
    area: { left: 200, top: 150, width: 600, height: 200 },
    row: { left: 10, top: 100, width: 800, height: 300 },
    rowBorder: { left: 1, top: 1 },
    rowInner: { width: 798, height: 298 },
  };
  const before = structuredClone(frame);
  const a = landingPlace(frame);
  const b = landingPlace(frame);
  assert.deepEqual(a, b);
  assert.deepEqual(frame, before);
});
