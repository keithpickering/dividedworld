/**
 * Acceptance (the summoned staff plan, Task 2): the instance's paces and its turn numbers.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { instance } from './index.ts';

const paceOf = (key: string): unknown => {
  const persona = instance.system.roster.find((p) => p.key === key);
  assert.ok(persona, `there is no persona "${key}"`);
  return (persona as unknown as { pace?: unknown }).pace;
};

describe('the paces', () => {
  const paces = { fangame: [0, 1], coolguy: [1, 2], 'quality-control': [3, 8], ontopic: [1, 10] } as const;
  for (const [key, [least, most]] of Object.entries(paces)) {
    test(`${key} answers in ${least} to ${most} minutes`, () => {
      assert.deepEqual(paceOf(key), { least, most });
    });
  }
});

describe('the pool', () => {
  test('lets a visit take ten turns, six in a thread', () => {
    assert.deepEqual(instance.settings.pool.turns, { waitHours: 48, perThread: 6, perSession: 10 });
  });
  test('may write four million characters a day', () => {
    assert.equal(instance.settings.pool.charsPerDay, 4_000_000);
  });
});
