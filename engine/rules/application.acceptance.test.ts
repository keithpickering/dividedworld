/**
 * Acceptance for Task 2 of docs/plans/2026-12-30-short-application-plan.md: the form's scoring and its problems (cases 1 to 4 and 8).
 *
 * Not decided by the Spec, so not asserted: the words of a problem beyond the part each case quotes, how many problems one defect
 * gives, a form with two name questions, with no pronouns question or with two waivers, and answers for keys the form lacks.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applicationProblems, place, type ApplicationForm, type Question } from './application.ts';

type Weights = Record<string, number>;
type SplitRoom = ApplicationForm['placement']['splitRoom'];

const EMAIL: Question = { kind: 'email', key: 'email', label: 'Email' };
const NAME: Question = { kind: 'name', key: 'name', label: 'Name' };
const PRONOUNS: Question = { kind: 'pronouns', key: 'pronouns', label: 'Pronouns' };
const WAIVER: Question = { kind: 'waiver', key: 'waiver', label: 'I certify.' };

/** A choice question with one option for each set of weights given. */
const choice = (key: string, ...options: Weights[]): Question => ({ kind: 'choice', key, label: key, options: options.map((weights, i) => ({ label: `${key} ${i}`, weights })) });

interface Parts {
  who?: readonly Question[];
  choices: readonly Question[];
  splitRoom?: SplitRoom;
  section?: string;
  lines?: readonly string[];
  waiver?: boolean;
}

function form(p: Parts): ApplicationForm {
  return {
    title: 'A FORUM',
    subtitle: 'AN APPLICATION',
    sections: [
      { title: 'WHO YOU ARE', questions: p.who ?? [EMAIL, NAME, PRONOUNS] },
      { title: 'THE PLACING', questions: p.choices },
      { title: 'THE SMALL PRINT', questions: p.waiver === false ? [] : [WAIVER] },
    ],
    placement: { section: p.section ?? 'THE PLACING', lines: p.lines ?? ['Reading…', 'Done.'], ...(p.splitRoom ? { splitRoom: p.splitRoom } : {}) },
  };
}

/** One question for each set of weights, each with that one option, and the answers that choose them all. */
function chosen(weights: readonly Weights[], splitRoom?: SplitRoom): { f: ApplicationForm; answers: Record<string, number> } {
  const choices = weights.map((w, i) => choice(`q${i + 1}`, w));
  // Built last question first, so that nothing can lean on the order of the answers' keys.
  const answers = Object.fromEntries(choices.map((q) => [q.key, 0]).reverse()) as Record<string, number>;
  return { f: form({ choices, ...(splitRoom ? { splitRoom } : {}) }), answers };
}
const placed = (order: readonly string[], weights: readonly Weights[], splitRoom?: SplitRoom) => {
  const { f, answers } = chosen(weights, splitRoom);
  return place(f, order, answers);
};

test('1. An unfinished form places nobody', () => {
  const f = form({ choices: ['q1', 'q2', 'q3'].map((k) => choice(k, { a: 1 }, { b: 1 })) });
  const done: Record<string, number> = { q1: 0, q2: 0, q3: 1 };
  assert.equal(place(f, ['a', 'b'], done), 'a');
  assert.equal(place(f, ['a', 'b'], {}), null, 'no answers');
  for (const key of Object.keys(done)) {
    const without = { ...done };
    delete without[key];
    assert.equal(place(f, ['a', 'b'], without), null, `${key} unanswered`);
    for (const index of [2, -1, 0.5]) assert.equal(place(f, ['a', 'b'], { ...done, [key]: index }), null, `${key} answered ${index}`);
  }
});

test('2. Most points win: the weights add up over the chosen options', () => {
  // b has 3 from three questions; a has 2 from the first, and comes first in the class order.
  assert.equal(placed(['a', 'b', 'c'], [{ a: 2 }, { b: 1 }, { b: 1 }, { b: 1 }]), 'b');
  // An option may name several classes: c has 1 + 1 + 1, more than either class that leads one question.
  assert.equal(placed(['a', 'b', 'c'], [{ a: 2, c: 1 }, { b: 2, c: 1 }, { c: 1 }]), 'c');
  // Only the chosen options count.
  const f = form({ choices: [choice('q1', { a: 2 }, { b: 2 }), choice('q2', { a: 1 }, { b: 1 })] });
  assert.equal(place(f, ['a', 'b'], { q1: 0, q2: 0 }), 'a');
  assert.equal(place(f, ['a', 'b'], { q1: 1, q2: 1 }), 'b');
  assert.equal(place(f, ['a', 'b'], { q1: 1, q2: 0 }), 'b');
});

test('3. A split room: where the tied classes hold both of splitRoom.between, the answer is splitRoom.goesTo', () => {
  const order = ['face', 'heel', 'tweener', 'lurker'];
  const room: SplitRoom = { between: ['face', 'heel'], goesTo: 'tweener' };
  assert.equal(placed(order, [{ face: 2 }, { heel: 2 }], room), 'tweener');
  assert.equal(placed(order, [{ heel: 2 }, { face: 2 }], { between: ['face', 'heel'], goesTo: 'lurker' }), 'lurker');
  assert.equal(placed(order, [{ lurker: 2 }, { heel: 2 }, { face: 2 }], room), 'tweener', 'goesTo is not among a three-way tie that holds both');
  assert.equal(placed(order, [{ lurker: 3 }, { face: 2 }, { heel: 2 }], room), 'lurker', 'the two are level, but not tied for the most');
  assert.equal(placed(order, [{ lurker: 2 }, { face: 2 }], room), 'lurker', 'only one of the two is tied: the next rule');
  assert.equal(placed(order, [{ heel: 2 }, { face: 1 }], room), 'heel', 'no tie');
  // With no splitRoom the next rule decides: the first question favors heel, the class order face.
  assert.equal(placed(order, [{ heel: 2 }, { face: 2 }]), 'heel');
});

test('4. The earliest question breaks a tie, and then the class order', () => {
  const abc = ['a', 'b', 'c'];
  assert.equal(placed(abc, [{ b: 1 }, { a: 1 }]), 'b', 'question 1');
  assert.equal(placed(abc, [{ a: 1, b: 2 }, { a: 1 }]), 'b', 'the class given the most by question 1, not any class it names');
  assert.equal(placed(abc, [{ c: 1 }, { b: 2 }, { a: 2 }]), 'b', 'question 1 gives both tied classes 0, so question 2');
  // a, b and c each total 2. Question 1 keeps a and b; question 2 favors c, which is out; question 3 keeps b.
  const three: Weights[] = [{ a: 1, b: 1 }, { c: 2 }, { b: 1 }, { a: 1 }];
  assert.equal(placed(abc, three), 'b');
  assert.equal(placed(['c', 'a', 'b'], three), 'b');
  // A tie that outlasts the questions goes to the first of the tied in classOrder.
  assert.equal(placed(['a', 'b', 'c'], [{ a: 1, b: 1 }]), 'a');
  assert.equal(placed(['b', 'a', 'c'], [{ a: 1, b: 1 }]), 'b');
  assert.equal(placed(['c', 'b', 'a'], [{ a: 1, b: 1 }]), 'b', 'a class that is not tied is not chosen for being first');
});

test('8. A bad form is named', () => {
  const classes = ['alpha', 'beta', 'gamma'];
  // gamma is reached by the split room alone.
  const choices = [choice('q1', { alpha: 2 }, { beta: 2 }), choice('q2', { alpha: 2 }, { beta: 2 })];
  const splitRoom: SplitRoom = { between: ['alpha', 'beta'], goesTo: 'gamma' };
  const good: Parts = { choices, splitRoom };
  assert.deepEqual(applicationProblems(form(good), classes), [], 'a sound form');
  assert.deepEqual(applicationProblems(form({ ...good, waiver: false }), classes), [], 'no waiver is allowed');

  const named = (what: string, part: string, f: ApplicationForm, of: readonly string[] = classes) => {
    const problems = applicationProblems(f, of);
    assert.ok(problems.some((p) => p.includes(part)), `${what}: no problem holds "${part}": ${JSON.stringify(problems)}`);
  };
  named('no email question', 'email', form({ ...good, who: [NAME, PRONOUNS] }));
  named('two email questions', 'email', form({ ...good, who: [EMAIL, { kind: 'email', key: 'again', label: 'Again' }, NAME, PRONOUNS] }));
  named('no name question', 'name', form({ ...good, who: [EMAIL, PRONOUNS] }));
  named('a key used twice in one section', 'qzz7', form({ ...good, choices: [choice('qzz7', { alpha: 2 }, { beta: 2 }), choice('qzz7', { alpha: 2 }, { beta: 2 })] }));
  named('a key used twice across sections', 'qzz8', form({ ...good, who: [EMAIL, NAME, { kind: 'pronouns', key: 'qzz8', label: 'Pronouns' }], choices: [choice('qzz8', { alpha: 2 }, { beta: 2 }), choices[1]!] }));
  named('a placement section the form lacks', 'NOWHERE AT ALL', form({ ...good, section: 'NOWHERE AT ALL' }));
  named('a placement section with no choice', 'THE SMALL PRINT', form({ ...good, section: 'THE SMALL PRINT' }));
  named('a weight for an unknown class', 'omega', form({ ...good, choices: [choice('q1', { alpha: 2 }, { beta: 2, omega: 1 }), choices[1]!] }));
  named('an unknown class in splitRoom.between', 'sigma', form({ ...good, splitRoom: { between: ['alpha', 'sigma'], goesTo: 'gamma' } }));
  named('an unknown splitRoom.goesTo', 'sigma', form({ ...good, splitRoom: { between: ['alpha', 'beta'], goesTo: 'sigma' } }));
  named('a class with no weight anywhere', 'delta', form(good), [...classes, 'delta']);
  named('a class with a weight that no answers reach', 'delta', form({ ...good, choices: [choice('q1', { alpha: 2, delta: 1 }, { beta: 2 }), choices[1]!] }), [...classes, 'delta']);
  named('no lines', 'lines', form({ ...good, lines: [] }));
});
