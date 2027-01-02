/** What the climber's head wears, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { headOf } from './faces.ts';

test('the character\'s square still, and nothing else', () => {
  assert.equal(headOf({ avatarSquare: 'a.webp', avatarPortrait: 'p.webp' }), 'a.webp');
  assert.equal(headOf({ avatarPortrait: 'p.webp' }), null);
  assert.equal(headOf(null), null);
});
