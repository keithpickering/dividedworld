import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dividedWorldFlags } from './flags.ts';
import { engineFlags } from '../../engine/flags.ts';

test('Divided World keeps a registry of its own, holds the flags its plans name, and apart from the engine\'s', () => {
  assert.deepEqual([...dividedWorldFlags.names], ['adflock-toys']);
  assert.equal(dividedWorldFlags.planOf('adflock-toys'), 'docs/plans/2026-12-19-adflock-toys-plan.md');
  assert.equal(dividedWorldFlags.lit('adflock-toys', 'dev'), true);
  assert.equal(dividedWorldFlags.lit('adflock-toys', 'deployed'), false);
  assert.notEqual(dividedWorldFlags, engineFlags);
});
