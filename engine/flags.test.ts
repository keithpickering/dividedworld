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

test('the engine\'s registry holds the flags its plans name, each dark where deployed', () => {
  assert.deepEqual([...engineFlags.names], ['application-form', 'landscape-phone']);
  assert.equal(engineFlags.planOf('landscape-phone'), 'docs/plans/2026-12-30-landscape-phone-plan.md');
  for (const name of engineFlags.names) {
    assert.equal(engineFlags.lit(name, 'deployed'), false);
    assert.equal(engineFlags.lit(name, 'dev'), true);
  }
  assert.throws(() => engineFlags.planOf('the-pound' as never), /not in this registry/);
  assert.throws(() => engineFlags.planOf('moment-plate' as never), /not in this registry/);
  assert.throws(() => engineFlags.planOf('window-toy' as never), /not in this registry/);
});
