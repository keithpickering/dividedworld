import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WHERE } from './where.ts';

test('WHERE read where there is no Deno is deployed, so a function that sets nothing is dark', () => {
  assert.equal((globalThis as { Deno?: unknown }).Deno, undefined);
  assert.equal(WHERE, 'deployed');
});
