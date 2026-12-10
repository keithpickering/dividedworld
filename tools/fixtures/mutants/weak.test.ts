import test from 'node:test';
import assert from 'node:assert/strict';
import { isAdult } from './age.ts';

test('isAdult: far from the boundary', () => {
  assert.equal(isAdult(30), true);
  assert.equal(isAdult(5), false);
});
