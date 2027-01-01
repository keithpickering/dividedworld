/**
 * Acceptance for Task 5 of docs/plans/2027-01-01-profiles-and-people-plan.md, case 7: the `profileFields` setting, as
 * `instanceProblems` judges it. The setting is built through casts, so the file type-checks whether or not the types hold it yet.
 *
 * Not decided by the Spec, so not asserted: the words of a problem beyond its naming `profileFields`; a label over 24 characters, a
 * `max` that is no whole number, a missing property or a further one; an instance with no `profileFields`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from '../../instances/divided-world/index.ts';
import { instanceProblems } from './instance.ts';

type Inst = typeof instance;

const withLines = (profileFields: unknown): Inst => ({ ...instance, settings: { ...instance.settings, profileFields } as unknown as Inst['settings'] });
const about = (problems: readonly string[]) => problems.filter((p) => /\bprofileFields\b/u.test(p));

const FOUR = [
  { key: 'location', label: 'Location', max: 60, lines: 'one' },
  { key: 'interests', label: 'Interests', max: 120, lines: 'one' },
  { key: 'mood', label: 'Current Mood', max: 60, lines: 'one' },
  { key: 'bio', label: 'Bio', max: 500, lines: 'many' },
];
const line = (n: number) => ({ key: `line${n}`, label: `Line ${n}`, max: 10, lines: 'one' });

const BAD: readonly (readonly [string, unknown])[] = [
  ['nine of them', Array.from({ length: 9 }, (_, n) => line(n))],
  ['a key given twice', [line(1), { ...line(2), key: 'line1' }]],
  ['the key "Bad key"', [{ ...line(1), key: 'Bad key' }]],
  ['an empty label', [{ ...line(1), label: '' }]],
  ['a max of 0', [{ ...line(1), max: 0 }]],
  ['a max of 501', [{ ...line(1), max: 501 }]],
  ['lines of "two"', [{ ...line(1), lines: 'two' }]],
];

for (const [what, value] of BAD) {
  test(`7. ${what} is a problem that names profileFields`, () => {
    const problems = instanceProblems(withLines(value));
    assert.ok(about(problems).length > 0, `no problem names profileFields: ${JSON.stringify(problems)}`);
  });
}

test('7. Divided World\'s four are no problem [holds]', () => {
  assert.deepEqual(about(instanceProblems(withLines(FOUR))), []);
  assert.deepEqual(about(instanceProblems(instance)), []);
});
