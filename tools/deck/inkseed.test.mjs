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
