import test from 'node:test';
import assert from 'node:assert/strict';
import { inBand } from './band.ts';

test('inBand: well inside and well outside, never at an edge', () => {
  assert.equal(inBand(5), true);
  assert.equal(inBand(20), false);
  assert.equal(inBand(-5), false);
});
