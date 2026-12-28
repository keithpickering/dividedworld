import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceSeed } from './seed.ts';
import { conduct, instance } from './instance.ts';

// The payload's `system.firstMembers` (staff loop design, section 4): the instance's list, or [].
const members = (i: typeof instance) => instanceSeed(i, conduct).system.firstMembers;

test('the payload carries the instance\'s firstMembers, or an empty list', () => {
  const key = instance.system.roster[0]!.key;
  assert.deepEqual(members({ ...instance, system: { ...instance.system, firstMembers: [key] } }), [key]);
  const { firstMembers: _seated, ...unseated } = instance.system;
  assert.deepEqual(members({ ...instance, system: unseated }), []);
  assert.deepEqual(members(instance), instance.system.firstMembers);
});
