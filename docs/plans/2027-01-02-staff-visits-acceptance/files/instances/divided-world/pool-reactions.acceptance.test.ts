// `pool.reactions` is a setting the instance's check knows: true or false.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from '../../engine/rules/instance.ts';
import { instance } from './index.ts';

const withReactions = (reactions: unknown) => ({ ...instance, settings: { ...instance.settings, pool: { ...instance.settings.pool, reactions } } }) as typeof instance;

test('Divided World is whole with `pool.reactions` true or false, and has one problem with any other value', () => {
  assert.deepEqual(instanceProblems(withReactions(true)), []);
  assert.deepEqual(instanceProblems(withReactions(false)), []);
  assert.equal(instanceProblems(withReactions('yes')).length, 1);
  assert.equal(instanceProblems(withReactions(1)).length, 1);
});
