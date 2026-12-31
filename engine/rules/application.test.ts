/** The builder's own cases for the application form, beside the acceptance tests: each problem's words, and what `place` reads and ignores. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applicationProblems, place, type ApplicationForm, type Question } from './application.ts';

type Weights = Record<string, number>;
const EMAIL: Question = { kind: 'email', key: 'email', label: 'Email' };
const NAME: Question = { kind: 'name', key: 'name', label: 'Name' };
const choice = (key: string, ...options: Weights[]): Question => ({ kind: 'choice', key, label: key, options: options.map((weights, i) => ({ label: `${key} ${i}`, weights })) });
const CLASSES = ['alpha', 'beta'];

function form(choices: readonly Question[], who: readonly Question[] = [EMAIL, NAME], placement: Partial<ApplicationForm['placement']> = {}): ApplicationForm {
  return {
    title: 'A FORUM', subtitle: 'AN APPLICATION',
    sections: [{ title: 'WHO', questions: who }, { title: 'PLACING', questions: choices }],
    placement: { section: 'PLACING', lines: ['Done.'], ...placement },
  };
}
const sound = [choice('q1', { alpha: 1 }, { beta: 1 })];

test('a sound form has no problems', () => {
  assert.deepEqual(applicationProblems(form(sound), CLASSES), []);
});

test('each problem is said in full', () => {
  const problems = (f: ApplicationForm, classes: readonly string[] = CLASSES) => applicationProblems(f, classes);
  assert.deepEqual(problems(form(sound, [NAME])), ['the form has 0 email questions, and it needs exactly one']);
  assert.deepEqual(problems(form(sound, [EMAIL, NAME, { kind: 'name', key: 'n2', label: 'n' }])), ['the form has 2 name questions, and it needs exactly one']);
  assert.deepEqual(problems(form(sound, [EMAIL, NAME, { kind: 'pronouns', key: 'email', label: 'p' }])), ['the question key "email" is used more than once']);
  assert.deepEqual(problems(form(sound, [EMAIL, NAME], { lines: [] })), ['the placement has no lines']);
  assert.deepEqual(problems(form(sound, [EMAIL, NAME], { section: 'NOWHERE' })), ['the placement names the section "NOWHERE", which the form does not have']);
  assert.deepEqual(problems(form([])), ['the placement section "PLACING" has no choice question']);
  assert.deepEqual(problems(form([...sound, choice('q2')])), ['the placement choice "q2" has no options']);
  assert.deepEqual(problems(form([choice('q1', { alpha: 1 }, { beta: 1, omega: 1 })])), ['the question "q1" option 2 weighs the class "omega", which the instance does not have']);
  assert.deepEqual(problems(form(sound, [EMAIL, NAME, choice('elsewhere', { omega: 1 })])), ['the question "elsewhere" option 1 weighs the class "omega", which the instance does not have'], 'a choice outside the placement section');
  assert.deepEqual(problems(form(sound, [EMAIL, NAME], { splitRoom: { between: ['alpha', 'beta'], goesTo: 'sigma' } })), ['the split room names the class "sigma", which the instance does not have']);
  assert.deepEqual(problems(form(sound), [...CLASSES, 'gamma']), ['no set of answers places the class "gamma"']);
});

test('several defects are all named, and an unknown class once', () => {
  const f = form([choice('q1', { alpha: 1, omega: 3 }, { omega: 1 }), choice('q2', { omega: 1 })], [], { lines: [], splitRoom: { between: ['omega', 'alpha'], goesTo: 'omega' } });
  assert.deepEqual(applicationProblems(f, CLASSES), [
    'the form has 0 email questions, and it needs exactly one',
    'the form has 0 name questions, and it needs exactly one',
    'the placement has no lines',
    'the question "q1" option 1 weighs the class "omega", which the instance does not have',
    'no set of answers places the class "beta"',
  ]);
});

test('two placement questions with one key are not walked: the answers could not tell them apart', () => {
  const f = form([choice('q1', { alpha: 1 }, { beta: 1 }), choice('q1', { alpha: 1 })]);
  assert.deepEqual(applicationProblems(f, CLASSES), ['the question key "q1" is used more than once']);
});

test('a choice outside the placement section is neither required nor counted', () => {
  const f = form(sound, [EMAIL, NAME, choice('other', { beta: 9 })]);
  assert.equal(place(f, CLASSES, { q1: 0 }), 'alpha');
  assert.equal(place(f, CLASSES, { q1: 0, other: 0, stray: 3 }), 'alpha');
});

test('a class the order does not name is never placed, whatever its points', () => {
  assert.equal(place(form([choice('q1', { omega: 5, beta: 1 })]), CLASSES, { q1: 0 }), 'beta');
  assert.equal(place(form(sound), [], { q1: 0 }), null);
});

test('a class an option does not name was given 0, which is more than a penalty', () => {
  /* Level on 0 overall: question 1 takes a point from alpha, so beta, which it does not name, stays. */
  const f = form([choice('q1', { alpha: -1 }), choice('q2', { alpha: 1 })]);
  assert.equal(place(f, CLASSES, { q1: 0, q2: 0 }), 'beta');
});

test('a form whose placement section asks nothing places nobody, rather than the first class', () => {
  assert.equal(place(form([]), CLASSES, {}), null);
});
