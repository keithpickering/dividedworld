/** Acceptance for Task 1 of docs/plans/2027-01-01-connected-accounts-plan.md, case 6: Divided World's providers. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './index.ts';

test("6. Divided World's providers are atproto and discord, in that order", () => {
  assert.deepEqual(instance.providers, ['atproto', 'discord']);
});
