/** Divided World's form as the owner settled it: its keys, options, weights and the email's hint, and how often each class comes up. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { place } from '../../../engine/rules/application.ts';
import { application } from './application.ts';

const questions = application.sections.flatMap((s) => [...s.questions]);
const choices = questions.flatMap((q) => (q.kind === 'choice' ? [q] : []));

test('the keys, labels and the email\'s hint', () => {
  assert.deepEqual(questions.map((q) => [q.key, q.kind === 'choice' || q.kind === 'waiver' ? '' : q.label, q.kind === 'choice' ? undefined : q.hint]), [
    ['email', 'Desired Login Email', 'Your code is sent here.'], ['name', 'Main Character Name', undefined], ['pronouns', 'Main Character Pronouns', undefined],
    ['disagree', '', undefined], ['debate', '', undefined], ['spriteSheet', '', undefined], ['mods', '', undefined], ['waiver', '', undefined],
  ]);
  assert.match(questions.at(-1)!.label, /^I hereby certify .* whether or not my application is accepted\.$/u);
  assert.equal(application.placement.section, 'CLASS PLACEMENT ANALYSIS');
  assert.deepEqual(application.placement.splitRoom, { between: ['face', 'heel'], goesTo: 'tweener' });
});

test('each option and its weights', () => {
  const said = choices.map((q) => [q.label, ...q.options.map((o) => `${o.label} ${Object.entries(o.weights).map(([c, n]) => `${c}${n}`).join(' ')}`)]);
  assert.deepEqual(said, [
    ['Somebody posts an opinion you disagree with. How do you engage?', 'Argue respectfully for what you believe in. technician2 face1', 'Full throttle. heel2 tweener1', 'Agree to disagree. lurker1 technician1', 'Try to change the topic. jabroni2 lurker1'],
    ['There\'s a big debate going on. You are:', 'Trying to calm everyone down. face2 technician1', 'Taking heat for your unpopular opinion. heel2 jabroni1', 'Staying out of it, but watching carefully. lurker2 tweener1', 'The one who started it. tweener2 heel1'],
    ['A new user shares a sprite sheet they\'ve made, and it is very poor. Your response?', 'Words of encouragement to set a good example. face2 technician1', 'Bitter honesty. heel2 technician1', 'A joke! Never a bad time for a joke, right? jabroni2 face1', 'Talk about it behind their back. lurker2 heel1'],
    ['The Mods have made a grave error in judgment. What do you do?', 'Lay low so they don\'t get you too. lurker2 jabroni1', 'Make a formal appeal. technician2', 'Use your social leverage to attempt a coup. face2 tweener1', 'Report others in hopes the error might be repeatable. jabroni2 tweener1'],
  ]);
});

test('over the 256 answer sets, how many place each class', () => {
  let sets: Record<string, number>[] = [{}];
  for (const q of choices) sets = sets.flatMap((a) => q.options.map((_, i) => ({ ...a, [q.key]: i })));
  const count: Record<string, number> = {};
  for (const answers of sets) {
    const got = place(application, ['face', 'heel', 'jabroni', 'technician', 'tweener', 'lurker'], answers)!;
    count[got] = (count[got] ?? 0) + 1;
  }
  assert.deepEqual(count, { face: 42, heel: 46, jabroni: 49, technician: 45, tweener: 16, lurker: 58 });
});
