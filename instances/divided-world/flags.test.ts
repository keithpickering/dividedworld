import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dividedWorldFlags } from './flags.ts';
import { engineFlags } from '../../engine/flags.ts';

test('Divided World keeps a registry of its own, empty until a plan names a flag, and apart from the engine\'s', () => {
  assert.deepEqual([...dividedWorldFlags.names], []);
  assert.notEqual(dividedWorldFlags, engineFlags);
});
