/**
 * Acceptance: the circle's arithmetic (docs/plans/2026-12-31-hand-swipe-plan.md, Task 2): `rowGeometry` and `rowPose`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowGeometry, rowPose, type RowGeometry } from './arc.ts';

const rad = (deg: number) => (deg * Math.PI) / 180;
const SIN14 = Math.sin(rad(14));
const near = (actual: number, want: number, what: string, within = 1e-6) =>
  assert.ok(Math.abs(actual - want) <= within, `${what}: ${actual}, not ${want}`);

/** Window sizes and the card's width at each. */
const SIZES: readonly (readonly [number, number, number])[] = [
  [320, 640, 104], [390, 844, 104], [430, 932, 104], [600, 900, 127], [768, 1024, 150], [768, 800, 127], [1000, 1366, 150], [724, 390, 104],
];

test('a card\'s width is the smaller of the width\'s and the height\'s, rounded', () => {
  assert.deepEqual(SIZES.map(([w, h]) => [w, h, rowGeometry(w, h).card]), SIZES);
});

test('a row width of 0 is taken as 390', () => {
  const row = rowGeometry(0, 844);
  assert.equal(row.card, 104);
  assert.equal(row.half, 195);
});

test('the step, the lift, the spread, the half and the reach follow the card and the row', () => {
  for (const [width, height, card] of SIZES) {
    const row = rowGeometry(width, height);
    const k = card / 104;
    const at = `${width} by ${height}`;
    near(row.step, 66 * k, `step at ${at}`);
    near(row.lift, 14 * k, `lift at ${at}`);
    near(row.spread, 40 * k, `spread at ${at}`);
    near(row.half, width / 2, `half at ${at}`);
    near(row.reach, (width / 2 - 40 * k) / (66 * k), `reach at ${at}`);
  }
});

test('the foot is the whole number that holds a card turned 14 degrees at the edge', () => {
  for (const [width, height, card] of SIZES) {
    const row = rowGeometry(width, height);
    /* The circle's drop at the edge, and how far the turned card's corner stands below the card at rest (a card is 1.5 times as tall as wide). */
    const drop = (width / 2 / SIN14) * (1 - Math.cos(rad(14)));
    const hangs = drop + 0.75 * card * Math.cos(rad(14)) + 0.5 * card * SIN14 - 0.75 * card;
    assert.ok(Number.isInteger(row.foot), `foot at ${width} by ${height}: ${row.foot}`);
    assert.ok(row.foot >= hangs && row.foot < hangs + 1, `foot at ${width} by ${height}: ${row.foot} for ${hangs}`);
  }
});

const ROW: RowGeometry = { card: 104, step: 66, half: 195, lift: 14, spread: 40, reach: (195 - 40) / 66, foot: 35 };
const DISTANCES = [-6, -3, -2, -1, -0.7, -0.5, -0.2, 0, 0.2, 0.5, 0.7, 1, 2, 3, 6];

test('a card is pushed out by the spread\'s sine within 0.7 steps of the middle, and by the whole spread beyond', () => {
  for (const d of DISTANCES) {
    const want = Math.abs(d) < 0.7 ? 40 * Math.sin((Math.PI / 2) * (d / 0.7)) : 40 * Math.sign(d);
    near(rowPose(d, ROW).x, want, `x at ${d}`);
  }
});

test('a card turns as its place on the circle does, up to 14 degrees', () => {
  for (const d of DISTANCES) {
    const across = Math.min(1, Math.max(-1, (ROW.step * d + rowPose(d, ROW).x) / ROW.half));
    near(rowPose(d, ROW).deg, (Math.asin(SIN14 * across) * 180) / Math.PI, `deg at ${d}`);
  }
  near(rowPose(6, ROW).deg, 14, 'deg past the reach');
  near(rowPose(-6, ROW).deg, -14, 'deg past the reach, on the left');
});

test('the card at the middle stands larger, and the others at their own size and dropped along the circle', () => {
  for (const d of DISTANCES) {
    const pose = rowPose(d, ROW);
    const w = Math.abs(d) < 1 ? (1 + Math.cos(Math.PI * d)) / 2 : 0;
    near(pose.scale, 1 + 0.18 * w, `scale at ${d}`);
    near(pose.y, (1 - w) * (ROW.half / SIN14) * (1 - Math.cos(rad(pose.deg))) - ROW.lift * w, `y at ${d}`);
  }
});

test('the middle card is lifted, upright and 1.18 times its size', () => {
  const pose = rowPose(0, ROW);
  near(pose.x, 0, 'x');
  near(pose.y, -14, 'y');
  near(pose.deg, 0, 'deg');
  near(pose.scale, 1.18, 'scale');
});

test('the two sides of the middle mirror each other', () => {
  for (const d of [0.2, 0.7, 1, 2.5, 6]) {
    const left = rowPose(-d, ROW);
    const right = rowPose(d, ROW);
    near(left.y, right.y, `y at ${d}`);
    near(left.scale, right.scale, `scale at ${d}`);
    near(left.x, -right.x, `x at ${d}`);
    near(left.deg, -right.deg, `deg at ${d}`);
  }
});

test('a phone upright stands the first and third cards where the plan says', () => {
  const row = rowGeometry(390, 844);
  for (const [d, x, y, deg] of [[1, 40, 7.0, 7.6], [3, 40, 23.9, 14]] as const) {
    const pose = rowPose(d, row);
    near(pose.x, x, `x at ${d}`, 0.1);
    near(pose.y, y, `y at ${d}`, 0.1);
    near(pose.deg, deg, `deg at ${d}`, 0.1);
    near(pose.scale, 1, `scale at ${d}`, 0.1);
  }
});
