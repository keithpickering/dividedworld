/**
 * Acceptance tests for Task 6 of the old voice in pieces: how many dots stand at a time (docs/plans/2026-12-24-old-voice-pieces-plan.md).
 * Written from the Spec before the code; laid in unchanged by the build.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dotsAt } from './dots.ts';

const CYCLE = [0, 1, 2, 3, 4, 5, 4, 3, 2, 1];

test('the dots count up to five and back down, each count for 450 ms', () => {
  CYCLE.forEach((dots, i) => {
    assert.equal(dotsAt(i * 450), dots, `at the start of step ${i}`);
    assert.equal(dotsAt(i * 450 + 225), dots, `in the middle of step ${i}`);
    assert.equal(dotsAt(i * 450 + 449), dots, `at the end of step ${i}`);
  });
});

test('after the tenth count it goes on from the start, however long it runs', () => {
  for (const round of [1, 2, 700]) CYCLE.forEach((dots, i) => assert.equal(dotsAt((round * 10 + i) * 450 + 10), dots, `round ${round}, step ${i}`));
});
