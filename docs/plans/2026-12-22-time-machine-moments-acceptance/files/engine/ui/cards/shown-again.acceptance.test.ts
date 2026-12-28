/**
 * Acceptance, Task 3: the Lens's line for a play that has ended and that a rewind shows again
 * (docs/plans/2026-12-22-time-machine-moments-plan.md).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shownAgainWords } from './lens-words.ts';

test('the line gives the end’s date and time and says the rewind is showing the card as it was', () => {
  assert.equal(shownAgainWords('Oct 29, 5:10 AM'), 'Ended Oct 29, 5:10 AM. The rewind is showing it as it was.');
});
