/**
 * Acceptance tests for Task 2 of the first arrival: the `warmConnections` setting, as `instanceProblems` judges it. Written from
 * the Spec before the code. The setting is built through casts, so the file type-checks whether or not the types hold it yet.
 *
 * Not decided by the Spec, so not asserted: a setting written as undefined; a number that is not finite.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from './instance.ts';
import { testInstance } from './test-instance.ts';

type Inst = typeof testInstance;

const withSetting = (warmConnections: unknown): Inst => ({ ...testInstance, settings: { ...testInstance.settings, warmConnections } as unknown as Inst['settings'] });

test('the test instance is whole and has no warmConnections, which may be left out [holds]', () => {
  assert.ok(!('warmConnections' in testInstance.settings), 'the test instance has no warmConnections');
  assert.deepEqual(instanceProblems(testInstance), []);
});

test('a whole number from 0 to 10 is taken [holds]', () => {
  for (let n = 0; n <= 10; n++) assert.deepEqual(instanceProblems(withSetting(n)), [], `warmConnections of ${n} is no problem`);
});

for (const bad of [-1, 11, 1.5, '2', null, true, {}, []] as unknown[]) {
  test(`warmConnections of ${JSON.stringify(bad)} is a problem naming warmConnections`, () => {
    const problems = instanceProblems(withSetting(bad));
    assert.ok(problems.some((p) => /\bwarmConnections\b/.test(p)), `no problem names warmConnections: ${JSON.stringify(problems)}`);
  });
}
