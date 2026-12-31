/**
 * Acceptance: a quadrant laid in one row where its width has room (docs/plans/2026-12-30-landscape-phone-plan.md, Task 5).
 * Held: `layQuadrant`'s fourth argument, `across`, is the narrowest a tile may be for all the kinds to stand in one row.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boxes, layQuadrant, step } from './layout.ts';

test('[holds] without across the answer is today\'s', () => {
  assert.deepEqual(layQuadrant(4, 0, 318), { mode: 'columns', house: [2, 2], cards: [] });
  assert.deepEqual(layQuadrant(4, 1, 318), { mode: 'columns', house: [2, 2], cards: [1] });
  assert.deepEqual(layQuadrant(4, 1, 100), { mode: 'rows', house: [2, 2], cards: [1] });
});

test('four house kinds that fit stand in one row', () => {
  assert.deepEqual(layQuadrant(4, 0, 318, 44), { mode: 'columns', house: [4], cards: [] });
});

test('a card kind stands in that row as a run of 1', () => {
  assert.deepEqual(layQuadrant(4, 1, 318, 44), { mode: 'columns', house: [4], cards: [1] });
  assert.deepEqual(layQuadrant(4, 2, 318, 44), { mode: 'columns', house: [4], cards: [1, 1] });
});

test('with no house kinds the card kinds are the house', () => {
  assert.deepEqual(layQuadrant(0, 3, 318, 44), { mode: 'columns', house: [3], cards: [] });
});

test('a row fits down to exactly across a tile, gaps counted', () => {
  assert.deepEqual(layQuadrant(4, 0, 188, 44), { mode: 'columns', house: [4], cards: [] });
  assert.deepEqual(layQuadrant(4, 0, 187, 44), layQuadrant(4, 0, 187));
  assert.deepEqual(layQuadrant(4, 1, 236, 44), { mode: 'columns', house: [4], cards: [1] });
  assert.deepEqual(layQuadrant(4, 1, 235, 44), layQuadrant(4, 1, 235));
});

test('[holds] a row that does not fit is laid as without across', () => {
  assert.deepEqual(layQuadrant(4, 0, 200, 60), layQuadrant(4, 0, 200));
  assert.deepEqual(layQuadrant(4, 1, 200, 44), layQuadrant(4, 1, 200));
});

test('[holds] four one-row quadrants give sixteen boxes a quarter wide and whole tall, none overlapping', () => {
  const row = { mode: 'columns' as const, house: [4], cards: [] };
  const all = boxes([row, row, row, row]).flat();
  assert.equal(all.length, 16);
  for (const b of all) assert.deepEqual([b.w, b.h], [0.25, 1]);
  for (const [i, a] of all.entries()) {
    for (const b of all.slice(i + 1)) {
      const apart = a.x + a.w <= b.x + 1e-9 || b.x + b.w <= a.x + 1e-9 || a.y + a.h <= b.y + 1e-9 || b.y + b.h <= a.y + 1e-9;
      assert.ok(apart, `boxes ${JSON.stringify(a)} and ${JSON.stringify(b)} overlap`);
    }
  }
  assert.equal(step(all, 0, 'ArrowRight'), 1);
});
