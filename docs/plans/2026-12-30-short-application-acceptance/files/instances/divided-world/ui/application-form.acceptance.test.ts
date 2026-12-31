/**
 * Acceptance for Task 2 of docs/plans/2026-12-30-short-application-plan.md: Divided World's form (cases 5 to 7).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applicationProblems, place, type Question } from '../../../engine/rules/application.ts';
import { application } from './application.ts';

const CLASSES = ['face', 'heel', 'jabroni', 'technician', 'tweener', 'lurker'];
const questions = (): Question[] => application.sections.flatMap((s) => [...s.questions]);

test('5. Divided World\'s form places a class for every one of its 256 answer sets, each class by 5% to 30% of them', () => {
  let sets: Record<string, number>[] = [{}];
  for (const q of questions()) {
    if (q.kind !== 'choice') continue;
    sets = sets.flatMap((a) => q.options.map((_, i) => ({ ...a, [q.key]: i })));
  }
  assert.equal(sets.length, 256);
  const count = new Map(CLASSES.map((c) => [c, 0]));
  for (const answers of sets) {
    const got = place(application, CLASSES, answers);
    assert.ok(got !== null && count.has(got), `${JSON.stringify(answers)} placed ${String(got)}`);
    count.set(got, count.get(got)! + 1);
  }
  for (const [cls, n] of count) assert.ok(n >= 0.05 * 256 && n <= 0.3 * 256, `${cls} is placed by ${n} of 256`);
});

test('6. Divided World\'s words: the title, subtitle, sections, the kinds of question in order and the lines', () => {
  assert.equal(application.title, 'DIVIDED WORLD');
  assert.equal(application.subtitle, 'SEASON 1 · FIGHTER APPLICATION FORM');
  assert.deepEqual(application.sections.map((s) => s.title), ['GENERAL INFORMATION', 'CLASS PLACEMENT ANALYSIS', 'PERSONAL AUTONOMY WAIVER']);
  assert.deepEqual(questions().map((q) => q.kind), ['email', 'name', 'pronouns', 'choice', 'choice', 'choice', 'choice', 'waiver']);
  for (const q of questions()) if (q.kind === 'choice') assert.equal(q.options.length, 4, q.key);
  assert.deepEqual(application.placement.lines, ['Reviewing your answers…', 'Comparing them with each class…', 'Determining your placement…', 'Placement complete.']);
});

test('7. A sound form has no problems', () => {
  assert.deepEqual(applicationProblems(application, CLASSES), []);
});
