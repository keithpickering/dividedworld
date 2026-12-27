/**
 * Acceptance tests for Task 1 of the Aura multiplier: the `auraMultiplier` setting, as `instanceProblems` judges it. Written
 * from the Spec before the code. The setting is built through casts, so the file type-checks whether or not the types hold it yet.
 *
 * Not decided by the Spec, so not asserted: a setting written as undefined; a number that is not finite; how near to a
 * multiple of 0.05 a floating-point number must be, beyond the decimal values written here.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from './instance.ts';
import { testInstance } from './test-instance.ts';

type Inst = typeof testInstance;

const good = { reactionsPerPost: 4, days: 7, typicalPosts: 10, least: 0.25, most: 3 };
const withSetting = (auraMultiplier: unknown): Inst => ({ ...testInstance, settings: { ...testInstance.settings, auraMultiplier } as unknown as Inst['settings'] });
const naming = (v: unknown): string[] => instanceProblems(withSetting(v)).filter((p) => /\bauraMultiplier\b/.test(p));
const taken = (v: unknown): void => assert.deepEqual(instanceProblems(withSetting(v)), [], `auraMultiplier of ${JSON.stringify(v)} is no problem`);
const refused = (v: unknown): void => assert.notDeepEqual(naming(v), [], `auraMultiplier of ${JSON.stringify(v)} is a problem naming auraMultiplier`);
const but = (over: Record<string, unknown>) => ({ ...good, ...over });

test('the test instance is whole and has no auraMultiplier [holds]', () => {
  assert.deepEqual(instanceProblems(testInstance), []);
  assert.ok(!('auraMultiplier' in testInstance.settings), 'the test instance has no auraMultiplier');
});

test('auraMultiplier may be left out [holds]', () => {
  const { auraMultiplier: _gone, ...settings } = testInstance.settings as unknown as Record<string, unknown>;
  assert.deepEqual(instanceProblems({ ...testInstance, settings: settings as unknown as Inst['settings'] }), []);
});

test('a setting with all five fields in bounds is taken [holds]', () => {
  taken(good);
  taken(but({ reactionsPerPost: 0.5, days: 1, typicalPosts: 1, least: 0.05, most: 10 }));
  taken(but({ reactionsPerPost: 100, days: 90, typicalPosts: 1000, least: 1, most: 1 }));
  taken(but({ reactionsPerPost: 2.75, least: 0.35, most: 1.05 }));
});

test('anything but an object of exactly the five fields is a problem naming auraMultiplier', () => {
  for (const v of [null, 4, 'four', true, [], [good], {}]) refused(v);
  for (const field of Object.keys(good)) {
    const { [field]: _gone, ...rest } = good as Record<string, number>;
    refused(rest);
  }
  refused(but({ extra: 1 }));
});

test('a field that is not a number is a problem naming auraMultiplier', () => {
  for (const [field, value] of Object.entries(good)) {
    refused(but({ [field]: String(value) }));
    refused(but({ [field]: null }));
    refused(but({ [field]: 0 }));
    refused(but({ [field]: -value }));
  }
});

test('reactionsPerPost is above 0 and at most 100, and a fraction is taken', () => {
  taken(but({ reactionsPerPost: 0.001 }));
  taken(but({ reactionsPerPost: 100 }));
  refused(but({ reactionsPerPost: 100.5 }));
  refused(but({ reactionsPerPost: 101 }));
});

test('days is a whole number from 1 to 90', () => {
  taken(but({ days: 1 }));
  taken(but({ days: 90 }));
  for (const days of [91, 1.5, 7.5]) refused(but({ days }));
});

test('typicalPosts is a whole number from 1 to 1000', () => {
  taken(but({ typicalPosts: 1 }));
  taken(but({ typicalPosts: 1000 }));
  for (const typicalPosts of [1001, 1.5, 10.5]) refused(but({ typicalPosts }));
});

test('least is a multiple of 0.05 from 0.05 to 1', () => {
  for (const least of [0.05, 0.15, 0.35, 0.7, 0.95, 1]) taken(but({ least }));
  for (const least of [0.04, 0.33, 0.07, 1.05, 2]) refused(but({ least }));
});

test('most is a multiple of 0.05 from 1 to 10', () => {
  for (const most of [1, 1.05, 1.15, 2.35, 9.95, 10]) taken(but({ most }));
  for (const most of [0.95, 0.5, 3.33, 1.01, 10.05, 11]) refused(but({ most }));
});
