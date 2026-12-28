/** Task 1: Divided World returns an apology nobody ruled on after 48 hours. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './index.ts';
import { instanceProblems } from '../../engine/rules/instance.ts';

test('Divided World has apologyStaleHours of 48, and instanceProblems lists nothing for it', () => {
  const apology = instance.settings.apology as unknown as { apologyStaleHours?: number };
  assert.equal(apology.apologyStaleHours, 48);
  assert.deepEqual(instanceProblems(instance), []);
});
