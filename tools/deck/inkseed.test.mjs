/** The id a take's Whoops! needs: its splat, rolled from the id, lies over the words. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inkSkip } from './inkseed.mjs';

/* A content area and the words of a one-line post in its top left corner, as segment 1's page measures them: [left, top, width, height]. */
const box = { w: 987, h: 353 };
const words = [[10, 8, 10, 18], [86, 8, 29, 18], [152, 8, 45, 18], [235, 8, 15, 18]];
const head = '00000000-0000-4000-8000-';
const id = (n) => head + n.toString(16).padStart(12, '0');

test('inkSkip passes over the ids whose splat leaves a word bare, and gives the first that covers them all', () => {
  const skip = inkSkip({ head, next: 0x1c, box, words });
  assert.ok(skip > 0, `the next id does not cover the words, so some are skipped (${skip})`);
  assert.equal(inkSkip({ head, next: 0x1c + skip, box, words }), 0, 'the id it gives covers them');
  assert.throws(() => inkSkip({ head, next: 0x1c, box, words, most: skip }), new RegExp(`no id within ${skip} of ${id(0x1c)}`));
});

/* A long post: three lines across the whole of the area's top, which no splat in reach covers word for word. */
const long = [8, 30, 52].flatMap((y) => Array.from({ length: 21 }, (_, i) => [10 + i * 45, y, 36, 18]));

test('inkSkip with closest gives, where no id covers every word, the first of those that leave the fewest words bare', () => {
  const next = 0x1e, most = 1000;
  assert.throws(() => inkSkip({ head, next, box, words: long, most }), /no id within 1000/);
  const skip = inkSkip({ head, next, box, words: long, most, closest: true });
  assert.ok(skip > 0 && skip < most, `an id ahead covers more of them than the next one (${skip})`);
  assert.equal(inkSkip({ head, next: next + skip, box, words: long, most: most - skip, closest: true }), 0, 'no id after it in reach does better');
});

test('inkSkip with closest counts the words covered before the points under ink', () => {
  /* One word as wide as twenty, and eight short ones down the right side: the splat over the most points (8 ids on) lies on the wide one and leaves more of the short ones bare. */
  const uneven = [[10, 8, 900, 18], ...Array.from({ length: 8 }, (_, i) => [900, 40 + i * 36, 60, 18])];
  assert.equal(inkSkip({ head, next: 0x1e, box, words: uneven, most: 60, closest: true }), 3);
});

test('inkSkip with closest gives the same id as without it where one covers them all', () => {
  assert.equal(inkSkip({ head, next: 0x1c, box, words, closest: true }), inkSkip({ head, next: 0x1c, box, words }));
});
