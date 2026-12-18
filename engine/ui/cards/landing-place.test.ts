// The builder's own test for where a landing is drawn (docs/plans/2026-12-17-landing-row-plan.md, Task 1). Run under node's own runner: `node --experimental-strip-types --no-warnings=ExperimentalWarning --test <this file>`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { landingPlace, reachOf } from './landing-place.ts';

const EPS = 1e-9;
function near(actual: number, expected: number, what: string): void {
  assert.ok(Math.abs(actual - expected) <= EPS, `${what}: expected ${expected}, got ${actual}`);
}

test('a row with no border: the area is the padding box, so the origin is the half width and 0.45 of the height', () => {
  // row and area both 640 by 360 at (30, 16); the row's padding box is the area.
  const p = landingPlace({
    area: { left: 30, top: 16, width: 640, height: 360 },
    row: { left: 30, top: 16, width: 640, height: 360 },
    rowBorder: { left: 0, top: 0 },
    rowInner: { width: 640, height: 360 },
  });
  near(p.card.width, 168, 'card.width');
  near(p.origin.x, 320, 'origin.x');
  near(p.origin.y, 162, 'origin.y');
  near(p.card.left, 236, 'card.left');
  near(p.card.top, 36, 'card.top');
  // farthest corner (0, 360): hypot(320, 198) is about 376.30, ceil 377, plus 2
  assert.equal(p.radius, 379);
});

test('a row with a 1px border: the area is inset by the border and the padding, and the offset is taken out', () => {
  // row border box (10, 100) 642 by 362, border 1px, padding box 640 by 360.
  // area at (31, 113), 600 by 300: ox = 31 - 10 - 1 = 20, oy = 113 - 100 - 1 = 12.
  const p = landingPlace({
    area: { left: 31, top: 113, width: 600, height: 300 },
    row: { left: 10, top: 100, width: 642, height: 362 },
    rowBorder: { left: 1, top: 1 },
    rowInner: { width: 640, height: 360 },
  });
  near(p.card.width, 168, 'card.width');
  near(p.origin.x, 320, 'origin.x');
  near(p.origin.y, 147, 'origin.y');
  near(p.card.left, 236, 'card.left');
  near(p.card.top, 21, 'card.top');
  // farthest corner (0, 360): hypot(320, 213) is about 384.42, ceil 385, plus 2
  assert.equal(p.radius, 387);
});

test('a content area off center in the row, with a postbit to its left, centers on the area and not the row', () => {
  // row 800 by 300 with no border; the postbit takes the first 120 px, so the area is (120, 0) 680 by 300.
  const p = landingPlace({
    area: { left: 120, top: 0, width: 680, height: 300 },
    row: { left: 0, top: 0, width: 800, height: 300 },
    rowBorder: { left: 0, top: 0 },
    rowInner: { width: 800, height: 300 },
  });
  near(p.card.width, 168, 'card.width');
  near(p.origin.x, 460, 'origin.x');
  near(p.origin.y, 135, 'origin.y');
  near(p.card.left, 376, 'card.left');
  near(p.card.top, 9, 'card.top');
  // farthest corner (0, 300), not the area's: hypot(460, 165) is about 488.7, ceil 489, plus 2
  assert.equal(p.radius, 491);
});

test('the reach from a center is to the farthest corner of the box it is given, rounded up, plus 2, whichever corner that is', () => {
  // From (227, 128) in 794 by 396 the farthest corner is the bottom right: hypot(567, 268) is about 627.15, so 628 + 2.
  assert.equal(reachOf({ x: 227, y: 128 }, { width: 794, height: 396 }), 630);
  // The same center in the box grown to 696 high (issue #1940): hypot(567, 568) is about 802.57, so 803 + 2.
  assert.equal(reachOf({ x: 227, y: 128 }, { width: 794, height: 696 }), 805);
  // A center near the bottom right: the top left is the farthest, hypot(700, 300) is about 761.58, so 762 + 2.
  assert.equal(reachOf({ x: 700, y: 300 }, { width: 794, height: 396 }), 764);
  // A center on a corner of a 300 by 400 box: the opposite corner, 500 away exactly, plus 2.
  assert.equal(reachOf({ x: 0, y: 0 }, { width: 300, height: 400 }), 502);
});
