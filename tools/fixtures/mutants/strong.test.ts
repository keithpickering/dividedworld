import test from 'node:test';
import assert from 'node:assert/strict';
import { isAdult } from './age.ts';

test('isAdult: the boundary is 18, inclusive', () => {
  assert.equal(isAdult(17), false);
  assert.equal(isAdult(18), true);
  assert.equal(isAdult(30), true);
});
