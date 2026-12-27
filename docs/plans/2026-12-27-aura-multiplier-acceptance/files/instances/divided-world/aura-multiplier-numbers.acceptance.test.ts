/**
 * Acceptance tests for Task 1 of the Aura multiplier, as Divided World answers it. Written from the Spec before the code; the
 * field is read loosely, so the file type-checks whether or not the types hold it yet.
 *
 * Not decided by the Spec, so not asserted: the multiplier of the playtest instance.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './index.ts';
import { instanceProblems } from '../../engine/rules/instance.ts';

test("Divided World's Aura multiplier averages a week around 4 Reactions a post", () => {
  const settings = instance.settings as unknown as { auraMultiplier?: unknown };
  assert.deepEqual(settings.auraMultiplier, { reactionsPerPost: 4, days: 7, typicalPosts: 10, least: 0.25, most: 3 });
  assert.deepEqual(instanceProblems(instance), []);
});
