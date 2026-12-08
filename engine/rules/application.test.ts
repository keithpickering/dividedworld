import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applicationProblems, formTheme, place, type ApplicationForm, type Question } from './application.ts';

const ORDER = ['face', 'heel', 'tweener', 'technician', 'lurker'] as const;
const CLASSES = [...ORDER];

const w = (weights: Record<string, number>) => weights;
/** Two placement questions of four options each, so every class can be reached, plus a scale trio the tie points read. */
const PLACEMENT: Question[] = [
  { kind: 'choice', key: 'q1', text: 'One?', options: [
    { text: 'a', weights: w({ face: 2, technician: 1 }) },
    { text: 'b', weights: w({ heel: 2, tweener: 1 }) },
    { text: 'c', weights: w({ lurker: 2, tweener: 1 }) },
    { text: 'd', weights: w({ technician: 2, lurker: 1 }) },
  ] },
  { kind: 'choice', key: 'q2', text: 'Two?', options: [
    { text: 'a', weights: w({ face: 2, tweener: 1 }) },
    { text: 'b', weights: w({ heel: 2, technician: 1 }) },
    { text: 'c', weights: w({ lurker: 2, heel: 1 }) },
    { text: 'd', weights: w({ tweener: 2, face: 1 }) },
  ] },
];

function form(over: { questions?: Question[]; tiePoints?: ApplicationForm['placement']['tiePoints']; splitRoom?: ApplicationForm['placement']['splitRoom'] | null; extra?: Question[] } = {}): ApplicationForm {
  return {
    title: 'Application', subtitle: 'Fill it in', lede: 'Hello',
    sections: [
      { title: 'General', questions: [
        { kind: 'email', key: 'email', text: 'Email' },
        { kind: 'name', key: 'name', text: 'Name' },
        { kind: 'scale', key: 'pop', text: 'Popularity', low: 'none', high: 'lots' },
        ...(over.extra ?? []),
      ] },
      { title: 'Placement', questions: over.questions ?? PLACEMENT },
    ],
    placement: {
      section: 'Placement',
      lines: ['Working…', 'Complete.'],
      tiePoints: over.tiePoints ?? ((s) => ({ technician: s['pop'] ?? 0, lurker: 5 - (s['pop'] ?? 0) })),
      ...(over.splitRoom === null ? {} : { splitRoom: over.splitRoom ?? { between: ['face', 'heel'], goesTo: 'tweener' } }),
      dialog: { title: 'Your placement', sentence: (c) => c, keep: (c) => `Keep ${c}`, choose: (c) => `Choose ${c}`, turnLater: 'Turn later' },
    },
  };
}

test('place gives the class with the most points', () => {
  // q1 a: face 2, technician 1; q2 a: face 2, tweener 1 -> face 4.
  assert.equal(place(form(), ORDER, { q1: 0, q2: 0 }, {}), 'face');
});

test('place is null until every choice in the placement section is answered', () => {
  assert.equal(place(form(), ORDER, { q1: 0 }, {}), null);
  assert.equal(place(form(), ORDER, {}, {}), null);
});

test('a Face and Heel tie goes to the split room class', () => {
  // q1 a: face 2, technician 1; q2 b: heel 2, technician 1 -> face 2, heel 2, technician 2. Face and heel are among the tied, so tweener.
  assert.equal(place(form(), ORDER, { q1: 0, q2: 1 }, { pop: 5 }), 'tweener');
});

test('another tie is decided by the tie points from the scales', () => {
  // q1 d: technician 2, lurker 1; q2 c: lurker 2, heel 1 -> lurker 3, technician 2, heel 1. No tie; use q1 c + q2 b: lurker 2, tweener 1, heel 2, technician 1 -> lurker 2, heel 2.
  const f = form();
  assert.equal(place(f, ORDER, { q1: 2, q2: 1 }, { pop: 5 }), 'heel'); // heel not in tiePoints but lurker 5-5=0: lurker 2, heel 2 -> heel by class order
  assert.equal(place(form({ tiePoints: (s) => ({ lurker: s['pop'] ?? 0 }) }), ORDER, { q1: 2, q2: 1 }, { pop: 3 }), 'lurker');
  assert.equal(place(form({ tiePoints: (s) => ({ heel: s['pop'] ?? 0 }) }), ORDER, { q1: 2, q2: 1 }, { pop: 3 }), 'heel');
});

test('a tie left after the tie points falls to the class order', () => {
  // technician and lurker tie at 2 each? q1 d (technician 2, lurker 1) + q2 c (lurker 2, heel 1): lurker 3. Use q1 c (lurker 2, tweener 1) + q2 b (heel 2, technician 1): lurker 2, heel 2.
  const flat = form({ tiePoints: () => ({}) });
  assert.equal(place(flat, ORDER, { q1: 2, q2: 1 }, {}), 'heel');
  assert.equal(place(flat, ['lurker', 'heel', 'face', 'tweener', 'technician'], { q1: 2, q2: 1 }, {}), 'lurker');
});

test('place sums only the placement section, and reads nothing else', () => {
  const f = form({ extra: [{ kind: 'choice', key: 'other', text: 'x', options: [{ text: 'a', weights: { lurker: 9 } }] }] });
  assert.equal(place(f, ORDER, { q1: 0, q2: 0 }, {}), 'face');
});

test('formTheme: none checked is null', () => {
  const f = themed();
  assert.equal(formTheme(f, {}), null);
  assert.equal(formTheme(f, { forums: [] }), null);
  assert.equal(formTheme(f, { forums: [0, 3] }), null); // unthemed options
});

test('formTheme: two themed options checked give the first in option order', () => {
  const f = themed();
  assert.equal(formTheme(f, { forums: [1] }), 'fan-site');
  assert.equal(formTheme(f, { forums: [2, 1] }), 'fan-site');
  assert.equal(formTheme(f, { forums: [2] }), 'night');
});

function themed(): ApplicationForm {
  return form({ extra: [{ kind: 'checks', key: 'forums', text: 'Forums', options: ['Plain', { text: 'Fan', theme: 'fan-site' }, { text: 'Night', theme: 'night' }, { text: 'Also plain' }] }] });
}

test('a well-formed form has no problems', () => {
  assert.deepEqual(applicationProblems(themed(), CLASSES, []), []);
});

test('applicationProblems names a weight on a class the instance lacks', () => {
  const bad = form({ questions: [{ kind: 'choice', key: 'q1', text: 'x', options: [{ text: 'a', weights: { wrestler: 2 } }] }, PLACEMENT[1]!] });
  assert.ok(applicationProblems(bad, CLASSES, []).some((p) => p.includes('wrestler')));
});

test('applicationProblems names a tie point on a class the instance lacks', () => {
  const bad = form({ tiePoints: () => ({ wrestler: 1 }) });
  assert.ok(applicationProblems(bad, CLASSES, []).some((p) => p.includes('wrestler')));
});

test('applicationProblems names a profile field the instance does not declare', () => {
  const bad = form({ extra: [{ kind: 'profileField', key: 'loc', field: 'location', text: 'Where?' }] });
  assert.ok(applicationProblems(bad, CLASSES, ['hometown']).some((p) => p.includes('location')));
  assert.deepEqual(applicationProblems(bad, CLASSES, ['location']), []);
});

test('applicationProblems names two email questions, a missing name and two names', () => {
  const two = form({ extra: [{ kind: 'email', key: 'email2', text: 'Again' }] });
  assert.ok(applicationProblems(two, CLASSES, []).some((p) => /email/.test(p)));
  const twoNames = form({ extra: [{ kind: 'name', key: 'name2', text: 'Again' }] });
  assert.ok(applicationProblems(twoNames, CLASSES, []).some((p) => /name/.test(p)));
  const noEmail: ApplicationForm = { ...form(), sections: [{ title: 'Placement', questions: [...PLACEMENT, { kind: 'name', key: 'n', text: 'n' }] }] };
  assert.ok(applicationProblems(noEmail, CLASSES, []).some((p) => /email/.test(p)));
  const noName: ApplicationForm = { ...form(), sections: [{ title: 'Placement', questions: [...PLACEMENT, { kind: 'email', key: 'e', text: 'e' }] }] };
  assert.ok(applicationProblems(noName, CLASSES, []).some((p) => /name/.test(p)));
});

test('applicationProblems names a placement section with no choice question, and one that is missing', () => {
  const none = form({ questions: [{ kind: 'scale', key: 's', text: 's', low: 'a', high: 'b' }] });
  assert.ok(applicationProblems(none, CLASSES, []).some((p) => /choice/.test(p)));
  const missing: ApplicationForm = { ...form(), placement: { ...form().placement, section: 'Nowhere' } };
  assert.ok(applicationProblems(missing, CLASSES, []).some((p) => p.includes('Nowhere')));
});

test('applicationProblems names a class no answer set reaches', () => {
  // The instance has lurker; no weight, tie point or order position can ever make it win once it is never scored and a class before it always beats it... drop its weights.
  const noLurker = form({ questions: PLACEMENT.map((q) => q.kind === 'choice' ? { ...q, options: q.options.map((o) => ({ ...o, weights: Object.fromEntries(Object.entries(o.weights).filter(([k]) => k !== 'lurker')) })) } : q), tiePoints: () => ({}) });
  const problems = applicationProblems(noLurker, CLASSES, []);
  assert.ok(problems.some((p) => p.includes('lurker')), problems.join('; '));
  assert.ok(!problems.some((p) => p.includes('"face"')), problems.join('; '));
});

test('applicationProblems names a reused scale key, and a reused question key', () => {
  const dup = form({ extra: [{ kind: 'scale', key: 'pop', text: 'Again', low: 'a', high: 'b' }] });
  assert.ok(applicationProblems(dup, CLASSES, []).some((p) => p.includes('pop')));
});

test('applicationProblems names a theme key that is not a theme key', () => {
  for (const bad of ['Fan Site', '1fan', 'fan_site', '', 'a'.repeat(41)]) {
    const f = form({ extra: [{ kind: 'checks', key: 'forums', text: 'F', options: [{ text: 'Fan', theme: bad }] }] });
    assert.ok(applicationProblems(f, CLASSES, []).some((p) => p.includes(`"${bad}"`)), bad);
  }
  const ok = form({ extra: [{ kind: 'checks', key: 'forums', text: 'F', options: [{ text: 'Fan', theme: 'a'.repeat(40) }] }] });
  assert.deepEqual(applicationProblems(ok, CLASSES, []), []);
});
