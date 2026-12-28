// One press happens once, Task 2 (docs/plans/2026-12-24-one-press-plan.md): which actions a press's id covers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_NAMES, ONCE } from './actions.ts';

const OUTSIDE = ['saveEffect', 'openAccount', 'createInvite', 'reissueInvite', 'settle'];

test('ONCE is every action name but saveEffect, openAccount, createInvite, reissueInvite and settle', () => {
  assert.deepEqual([...ONCE].sort(), ACTION_NAMES.filter((name) => !OUTSIDE.includes(name)).sort());
  for (const name of ['post', 'edit', 'spin', 'startThread', 'playCard', 'buyCard', 'takeOffer', 'donate']) assert.ok(ONCE.has(name), name);
  for (const name of OUTSIDE) assert.equal(ONCE.has(name), false, name);
});
