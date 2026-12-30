/**
 * Acceptance (the summoned staff plan, Task 7): which of the instance's personas pass over anyone.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { instance } from './index.ts';

const ignoresOf = (key: string): unknown => {
  const persona = instance.system.roster.find((p) => p.key === key);
  assert.ok(persona, `there is no persona "${key}"`);
  return (persona as unknown as { ignores?: unknown }).ignores;
};

describe('who is passed over', () => {
  for (const key of ['ontopic', 'quality-control', 'coolguy']) {
    test(`${key} has somebody it passes over`, () => {
      const line = ignoresOf(key);
      assert.ok(typeof line === 'string' && line.trim().length > 0, `ignores is ${JSON.stringify(line)}`);
    });
  }
  test('fangame has nobody it passes over [holds]', () => {
    assert.equal(ignoresOf('fangame'), undefined);
  });
});
