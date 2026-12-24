/**
 * Acceptance tests for Task 1 of the Pound's two waits: the `poundWaits` setting, as `instanceProblems` judges it. Written from
 * the Spec before the code. The setting is built through casts, so the file type-checks whether or not the types hold it yet.
 *
 * Not decided by the Spec, so not asserted: a wait written as null or undefined; a field inside a wait beside unit and count.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from './instance.ts';
import { testInstance } from './test-instance.ts';

type Inst = typeof testInstance;

const withWaits = (poundWaits: unknown): Inst => ({ ...testInstance, settings: { ...testInstance.settings, poundWaits } as unknown as Inst['settings'] });
const naming = (poundWaits: unknown): string[] => instanceProblems(withWaits(poundWaits)).filter((p) => /\bpoundWaits\b/.test(p));
const taken = (v: unknown): void => assert.deepEqual(instanceProblems(withWaits(v)), [], `poundWaits of ${JSON.stringify(v)} is no problem`);
const refused = (v: unknown): void => assert.notDeepEqual(naming(v), [], `poundWaits of ${JSON.stringify(v)} is a problem naming poundWaits`);

const DAYS = { unit: 'day', count: 2 };

test('the test instance is whole and has no poundWaits [holds]', () => {
  assert.deepEqual(instanceProblems(testInstance), []);
  assert.ok(!('poundWaits' in testInstance.settings), 'the test instance has no poundWaits');
});

test('poundWaits may be left out [holds]', () => {
  const { poundWaits: _gone, ...settings } = testInstance.settings as unknown as Record<string, unknown>;
  assert.deepEqual(instanceProblems({ ...testInstance, settings: settings as unknown as Inst['settings'] }), []);
});

test('a wait is held to its unit and its most: 1000 hours, 60 days or 8 weeks', () => {
  for (const [unit, most] of [['hour', 1000], ['day', 60], ['week', 8]] as const) {
    for (const wait of ['takeBack', 'giveUp']) {
      taken({ [wait]: { unit, count: 1 } });
      taken({ [wait]: { unit, count: most } });
      refused({ [wait]: { unit, count: most + 1 } });
      refused({ [wait]: { unit, count: 0 } });
    }
  }
  refused({ takeBack: { unit: 'hour', count: 1440 } });
  taken({});
  taken({ takeBack: DAYS, giveUp: { unit: 'hour', count: 30 } });
});

test('anything else is a problem naming poundWaits', () => {
  for (const group of [null, 5, 'three days', true, [], [DAYS]]) refused(group);
  refused({ other: DAYS });
  refused({ takeBack: DAYS, wait: DAYS });
  for (const wait of ['takeBack', 'giveUp']) {
    for (const value of [3, '3 days', [], {}, { count: 3 }, { unit: 'day' }]) refused({ [wait]: value });
    for (const unit of ['minute', 'month', 'year']) refused({ [wait]: { unit, count: 1 } });
    for (const count of [-1, 1.5, '3']) refused({ [wait]: { unit: 'day', count } });
  }
  refused({ takeBack: DAYS, giveUp: { unit: 'day', count: 61 } });
});
