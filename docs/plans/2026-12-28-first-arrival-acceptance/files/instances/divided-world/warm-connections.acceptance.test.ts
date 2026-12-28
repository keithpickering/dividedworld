/**
 * Acceptance tests for Task 2 of the first arrival, as Divided World answers it. Written from the Spec before the code; the
 * field is read loosely, so the file type-checks whether or not the types hold it yet.
 *
 * Not decided by the Spec, so not asserted: the setting of the playtest instance.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './index.ts';
import dataApi from './data-api.json' with { type: 'json' };
import { instanceProblems } from '../../engine/rules/instance.ts';

test("Divided World keeps 2 connections warm, the Data API's pool, and is whole", () => {
  const settings = instance.settings as unknown as { warmConnections?: unknown };
  assert.equal(settings.warmConnections, 2);
  assert.equal(settings.warmConnections, (dataApi as { pool: number }).pool);
  assert.deepEqual(instanceProblems(instance), []);
});
