/** Acceptance for Task 4 of docs/plans/2027-01-02-staff-drawings-plan.md: the setting `drawings`. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from './instance.ts';
import { testInstance } from './test-instance.ts';

function problems(drawings: unknown): string[] {
  const settings = { ...testInstance.settings, drawings } as typeof testInstance.settings;
  return instanceProblems({ ...testInstance, settings });
}

test('1. weekly and perPersona are whole numbers from 0 to 20, and nothing else', () => {
  for (const good of [{ weekly: 0, perPersona: 0 }, { weekly: 20, perPersona: 20 }, { weekly: 7, perPersona: 2 }]) assert.deepEqual(problems(good), [], JSON.stringify(good));
  const bad: unknown[] = [
    { weekly: -1, perPersona: 2 }, { weekly: 21, perPersona: 2 }, { weekly: 1.5, perPersona: 2 }, { weekly: '3', perPersona: 2 },
    { weekly: 3, perPersona: -1 }, { weekly: 3, perPersona: 21 }, { weekly: 3, perPersona: 0.5 }, { weekly: 3, perPersona: null },
    { weekly: 3 }, { perPersona: 2 }, {}, { weekly: 3, perPersona: 2, extra: 1 }, null, 5, 'on', [3, 2],
  ];
  for (const value of bad) assert.notDeepEqual(problems(value), [], JSON.stringify(value));
});

test('1. [holds] an instance may leave drawings out', () => {
  const { drawings: _none, ...settings } = testInstance.settings as typeof testInstance.settings & { drawings?: unknown };
  assert.deepEqual(instanceProblems({ ...testInstance, settings }), []);
});
