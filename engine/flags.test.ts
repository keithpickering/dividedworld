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

test('the engine\'s registry holds the flags its plans name, each dark where deployed, and knows no other name', () => {
  assert.deepEqual([...engineFlags.names], ['connected-accounts', 'glass-loading', 'landscape-phone', 'picture-descriptions']);
  assert.equal(engineFlags.planOf('connected-accounts'), 'docs/plans/2027-01-01-connected-accounts-plan.md');
  assert.equal(engineFlags.lit('connected-accounts', 'deployed'), false);
  assert.equal(engineFlags.lit('connected-accounts', 'dev'), true);
  assert.equal(engineFlags.planOf('glass-loading'), 'docs/plans/2026-12-30-glass-loading-plan.md');
  assert.equal(engineFlags.lit('glass-loading', 'deployed'), false);
  assert.equal(engineFlags.lit('glass-loading', 'dev'), true);
  assert.equal(engineFlags.planOf('landscape-phone'), 'docs/plans/2026-12-30-landscape-phone-plan.md');
  assert.equal(engineFlags.lit('landscape-phone', 'deployed'), false);
  assert.equal(engineFlags.lit('landscape-phone', 'dev'), true);
  assert.equal(engineFlags.planOf('picture-descriptions'), 'docs/plans/2027-01-01-picture-descriptions-plan.md');
  assert.equal(engineFlags.lit('picture-descriptions', 'deployed'), false);
  assert.equal(engineFlags.lit('picture-descriptions', 'dev'), true);
  for (const name of ['application-form', 'the-pound', 'moment-plate', 'window-toy', 'moving-avatars']) {
    assert.throws(() => engineFlags.planOf(name as never), /not in this registry/);
    assert.throws(() => engineFlags.lit(name as never, 'dev'), /not in this registry/);
  }
});
