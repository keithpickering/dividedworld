/** Acceptance for Task 3 of docs/plans/2027-01-01-picture-descriptions-plan.md: the setting `pictures`. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from './instance.ts';
import { testInstance } from './test-instance.ts';

/** What the test instance's problems say of `pictures` when this is its value. */
function problems(pictures: unknown): string[] {
  const settings = { ...testInstance.settings, pictures } as typeof testInstance.settings;
  return instanceProblems({ ...testInstance, settings }).filter((p) => p.includes('pictures'));
}

test('6. dollarsPerDay from 0 to 100 with two decimals, perCharacterPerDay a whole number from 1 to 1,000, and nothing else', () => {
  for (const good of [{ dollarsPerDay: 0, perCharacterPerDay: 1 }, { dollarsPerDay: 100, perCharacterPerDay: 1000 }, { dollarsPerDay: 0.25, perCharacterPerDay: 20 }, { dollarsPerDay: 0.07, perCharacterPerDay: 20 }]) {
    assert.deepEqual(problems(good), [], JSON.stringify(good));
  }
  const bad: unknown[] = [
    { dollarsPerDay: -0.01, perCharacterPerDay: 20 }, { dollarsPerDay: 100.01, perCharacterPerDay: 20 }, { dollarsPerDay: 1.005, perCharacterPerDay: 20 }, { dollarsPerDay: '1', perCharacterPerDay: 20 },
    { dollarsPerDay: 1, perCharacterPerDay: 0 }, { dollarsPerDay: 1, perCharacterPerDay: 1001 }, { dollarsPerDay: 1, perCharacterPerDay: 1.5 }, { dollarsPerDay: 1, perCharacterPerDay: '2' },
    { dollarsPerDay: 1 }, { perCharacterPerDay: 20 }, {}, { dollarsPerDay: 1, perCharacterPerDay: 20, extra: 1 }, null, 5, 'on',
  ];
  for (const value of bad) assert.notDeepEqual(problems(value), [], JSON.stringify(value));
});
