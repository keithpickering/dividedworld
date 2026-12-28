/** Task 1: the `apologyStaleHours` setting, as `instanceProblems` takes and refuses it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from './instance.ts';
import { testInstance } from './test-instance.ts';

type World = Parameters<typeof instanceProblems>[0];

const base = (): Record<string, unknown> => {
  const apology: Record<string, unknown> = { ...testInstance.settings.apology };
  delete apology.apologyStaleHours;
  return apology;
};
const problems = (apology: Record<string, unknown>): string[] =>
  instanceProblems({ ...testInstance, settings: { ...testInstance.settings, apology } } as unknown as World);
const aboutApology = (apology: Record<string, unknown>): string[] => problems(apology).filter((p) => /apology/.test(p));

test('[holds] apologyStaleHours may be left out of the apology setting', () => {
  assert.deepEqual(aboutApology(base()), []);
});

test('apologyStaleHours of 1, 2, 48 or 720 is taken', () => {
  for (const v of [1, 2, 48, 720]) {
    assert.deepEqual(aboutApology({ ...base(), apologyStaleHours: v }), [], `${v} is a whole number from 1 to 720`);
  }
});

test('apologyStaleHours of 0, 721, 1.5, "48" or null is a problem naming apology and the field, and 720 is not', () => {
  assert.deepEqual(aboutApology({ ...base(), apologyStaleHours: 720 }), [], '720 is taken');
  for (const v of [0, 721, 1.5, '48', null]) {
    const found = problems({ ...base(), apologyStaleHours: v });
    assert.ok(found.some((p) => /apology/.test(p) && /apologyStaleHours/.test(p)), `${JSON.stringify(v)}: ${JSON.stringify(found)}`);
  }
});
