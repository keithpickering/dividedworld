import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WHERES, engineFlags, flags } from './flags.ts';

test('WHERES names the two places a build runs, deployed first, and cannot be changed', () => {
  assert.deepEqual([...WHERES], ['deployed', 'dev']);
  assert.ok(Object.isFrozen(WHERES));
});

test('a registry is frozen, so no caller can add a flag or light one past the factory', () => {
  const r = flags({ a: { plan: 'docs/plans/2026-12-18-x-plan.md' } });
  assert.ok(Object.isFrozen(r));
  assert.ok(Object.isFrozen(r.names));
  assert.equal(r.lit('a', 'deployed'), false);
});

test('the engine\'s registry is empty until a plan names a flag', () => {
  assert.deepEqual([...engineFlags.names], []);
});
