// Divided World's staff react.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './index.ts';

test('Divided World\'s `pool.reactions` is true', () => {
  assert.equal((instance.settings.pool as { reactions?: boolean }).reactions, true);
});
