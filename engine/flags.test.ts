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
  assert.deepEqual([...engineFlags.names], ['moment-plate', 'window-toy']);
  assert.equal(engineFlags.planOf('moment-plate'), 'docs/plans/2026-12-19-moment-plate-plan.md');
  assert.equal(engineFlags.lit('moment-plate', 'deployed'), false);
  assert.equal(engineFlags.lit('moment-plate', 'dev'), true);
  assert.equal(engineFlags.planOf('window-toy'), 'docs/plans/2026-12-19-window-toy-plan.md');
  assert.equal(engineFlags.lit('window-toy', 'deployed'), false);
  assert.equal(engineFlags.lit('window-toy', 'dev'), true);
});
