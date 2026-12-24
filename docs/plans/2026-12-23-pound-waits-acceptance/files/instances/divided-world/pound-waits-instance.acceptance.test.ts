/**
 * Acceptance tests for Task 1 of the Pound's two waits, as Divided World answers it. Written from the Spec before the code; the
 * field is read loosely, so the file type-checks whether or not the types hold it yet.
 *
 * Not decided by the Spec, so not asserted: the waits of the playtest instance.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './index.ts';
import { instanceProblems } from '../../engine/rules/instance.ts';

test('Divided World holds a character for 3 days, and keeps it out for 7', () => {
  const settings = instance.settings as unknown as { poundWaits?: unknown };
  assert.deepEqual(settings.poundWaits, { takeBack: { unit: 'day', count: 3 }, giveUp: { unit: 'day', count: 7 } });
  assert.deepEqual(instanceProblems(instance), []);
});
