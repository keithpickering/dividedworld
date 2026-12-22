/**
 * Acceptance tests for Task 10 of The Pound: the agency's prompt and the repair of its answer. Written from the Spec
 * before the code.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADOPTION_LINE_MOST, ADOPTION_LINES, adoptionPrompt, repairAdoption } from './adoption.ts';

const LETTERS = [
  { letter: '7f3a9c1e-aaaa-4bbb-8ccc-000000000001', body: 'I will water the tomatoes every single morning.' },
  { letter: '7f3a9c1e-aaaa-4bbb-8ccc-000000000002', body: 'Give this one to me and Grubba gets a brass band.' },
  { letter: '7f3a9c1e-aaaa-4bbb-8ccc-000000000003', body: 'My 3 cats eat 2 fish. Mister Fix agrees with me.' },
];
const INPUT = {
  selfPrompt: 'You run an adoption desk with a rubber stamp.',
  character: {
    name: 'Old Biscuit',
    pronouns: { subject: 'they', object: 'them', determiner: 'their', possessive: 'theirs', reflexive: 'themself', plural: true },
    tagline: 'Crumbs everywhere.',
    signature: 'Dunk me.',
    standing: 0,
    revealed: [],
    posts: ['The kettle is mine now.', 'Nobody dunks like I do.'],
  },
  letters: LETTERS,
};
const [FIRST, SECOND, THIRD] = LETTERS.map((l) => l.letter) as [string, string, string];
const STOCK = { placed: 'Stamped and placed.', nobody: 'Returned to the shelf.' };

const repair = (raw: unknown, names: readonly string[] = [], lines: { placed: string; nobody: string } | undefined = STOCK) => repairAdoption(raw, INPUT, names, lines);
const said = (line: string, names: readonly string[] = [], placement: unknown = '1') => repair({ placement, line }, names);
const words = (s: string) => s.trim().split(/\s+/);

/** The line was left as written. */
function kept(line: string, names: readonly string[] = [], why = 'left'): void {
  const r = said(line, names);
  assert.equal(r.line, line, `${why}: ${line}`);
  assert.deepEqual([...r.trims], [], `${why}: no trim for ${line}`);
  assert.equal(r.verdict, 'placed');
}
/** The line became the stock line for a placement, with a trim on record; the verdict stands. */
function stocked(line: string, names: readonly string[] = [], why = 'replaced'): void {
  const r = said(line, names);
  assert.equal(r.line, STOCK.placed, `${why}: ${line}`);
  assert.ok(r.trims.length > 0, `${why}: a trim is recorded for ${line}`);
  assert.equal(r.verdict, 'placed');
  assert.equal(r.letter, FIRST);
  assert.equal(r.dropped, null);
}

/** Each value the schema lets `placement` take, however it says so. */
function allowed(node: unknown): unknown[] {
  const s = (node ?? {}) as { enum?: unknown[]; const?: unknown; anyOf?: unknown[] };
  if (s.enum) return s.enum;
  if (s.const !== undefined) return [s.const];
  return (s.anyOf ?? []).flatMap(allowed);
}

test('the prompt numbers the letters from 1 and carries the character', () => {
  const p = adoptionPrompt(INPUT);
  assert.ok(p.message.includes(INPUT.character.name), 'the name');
  for (const post of INPUT.character.posts) assert.ok(p.message.includes(post), `the post: ${post}`);
  const at = LETTERS.map((l) => p.message.indexOf(l.body));
  for (const [i, l] of LETTERS.entries()) assert.ok(at[i]! >= 0, `the body of letter ${i + 1}: ${l.body}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'the letters are in the order given');
  /* A letter's number stands next to it: the nearest number before each body, or the nearest after each. The third body holds digits of its own, taken out first. */
  const plain = LETTERS.reduce((text, l, i) => text.replace(l.body, `\u0001${i}\u0001`), p.message);
  const parts = plain.split(/\u0001\d\u0001/);
  const numbers = (text: string) => text.match(/\b\d+\b/g) ?? [];
  const before = LETTERS.every((_, i) => numbers(parts[i]!).at(-1) === String(i + 1));
  const after = LETTERS.every((_, i) => numbers(parts[i + 1]!)[0] === String(i + 1));
  assert.ok(before || after, `each letter has its number beside it:\n${p.message}`);
});

test('the prompt holds no letter\'s id and never says mask', () => {
  const p = adoptionPrompt(INPUT);
  assert.ok(p.message.includes(LETTERS[0]!.body), 'there is a message to judge');
  assert.ok(p.system.trim() !== '', 'there is a system prompt');
  const whole = `${p.system}\n${p.message}\n${JSON.stringify(p.schema)}`;
  for (const { letter } of LETTERS) assert.ok(!whole.includes(letter), `no id ${letter}`);
  assert.doesNotMatch(p.system, /\bmasks?\b/i);
  assert.doesNotMatch(p.message, /\bmasks?\b/i);
});

test('the schema takes nobody or a letter\'s number, and requires both fields', () => {
  for (const n of [1, 3]) {
    const schema = adoptionPrompt({ ...INPUT, letters: LETTERS.slice(0, n) }).schema as { properties?: Record<string, unknown>; required?: string[] };
    const want = ['nobody', ...Array.from({ length: n }, (_, i) => String(i + 1))].sort();
    assert.deepEqual([...allowed(schema.properties?.['placement'])].sort(), want, `${n} letters`);
    assert.ok(schema.required?.includes('placement') && schema.required.includes('line'), 'placement and line are required');
  }
});

test('a number places its letter and nobody places no one', () => {
  for (const [placement, letter] of [['1', FIRST], ['2', SECOND], [2, SECOND], [' 3 ', THIRD]] as const) {
    const r = said('Stamped.', [], placement);
    assert.deepEqual({ verdict: r.verdict, letter: r.letter, line: r.line, dropped: r.dropped, trims: r.trims.length }, { verdict: 'placed', letter, line: 'Stamped.', dropped: null, trims: 0 }, JSON.stringify(placement));
  }
  for (const placement of ['nobody', ' nobody ']) {
    const r = said('Not today.', [], placement);
    assert.deepEqual({ verdict: r.verdict, letter: r.letter, line: r.line, dropped: r.dropped }, { verdict: 'nobody', letter: null, line: 'Not today.', dropped: null }, JSON.stringify(placement));
  }
});

test('any other placement is dropped, never turned into a choice', () => {
  const answers: unknown[] = [
    { placement: '0', line: 'x' }, { placement: '9', line: 'x' }, { placement: '4', line: 'x' }, { placement: 'both', line: 'x' }, { line: 'x' }, { placement: null, line: 'x' },
    null, 'placed', '2', 42, [],
  ];
  for (const raw of answers) {
    const r = repair(raw);
    const what = JSON.stringify(raw);
    assert.equal(r.verdict, null, what);
    assert.equal(r.letter, null, what);
    assert.equal(r.line, '', what);
    assert.equal(r.dropped?.path, 'placement', what);
  }
});

test('the line is one line of trimmed text', () => {
  const r = said('  Stamped.\n\nOff you go.  ');
  assert.doesNotMatch(r.line, /[\r\n]/);
  assert.equal(r.line, r.line.trim());
  assert.deepEqual(words(r.line), ['Stamped.', 'Off', 'you', 'go.']);
});

test('a long line is cut to 280, at a sentence where one ends, and the answer is kept', () => {
  assert.equal(ADOPTION_LINE_MOST, 280);
  const a = `${'Stamp '.repeat(20).trim()}.`; // 120 characters
  const b = `${'Seal '.repeat(20).trim()}.`; // 100
  const c = `${'Wax '.repeat(40).trim()}.`;
  const r = said(`${a} ${b} ${c}`);
  assert.ok([a, `${a} ${b}`].includes(r.line), `cut at a sentence: ${r.line}`);
  assert.ok(r.trims.length > 0, 'the trim is recorded');
  assert.equal(r.verdict, 'placed');
  assert.equal(r.dropped, null);

  const unbroken = 'Stamp '.repeat(80).trim();
  const u = said(unbroken);
  assert.ok(u.line.length > 0 && u.line.length <= 280, `at most 280, got ${u.line.length}`);
  assert.ok(unbroken.startsWith(u.line.replace(/(…|\.\.\.)$/, '')), 'the start of what was written');
  assert.ok(u.trims.length > 0);
  assert.equal(u.verdict, 'placed');

  kept(`${'ab '.repeat(93)}a`, [], 'exactly 280');
});

test('a missing or empty line is the stock line for the verdict', () => {
  for (const raw of [{ placement: '1' }, { placement: '1', line: '' }, { placement: '1', line: ' \n ' }]) {
    const r = repair(raw);
    assert.equal(r.line, STOCK.placed, JSON.stringify(raw));
    assert.ok(r.trims.length > 0, 'a trim is recorded');
    assert.equal(r.verdict, 'placed');
    assert.equal(r.letter, FIRST);
  }
  assert.equal(repair({ placement: 'nobody', line: '' }).line, STOCK.nobody);
  for (const which of ['placed', 'nobody'] as const) {
    const line = ADOPTION_LINES[which];
    assert.ok(line.trim() !== '' && line.length <= 280 && !/[\r\n]/.test(line), `a stock ${which} line of the engine's own`);
  }
  assert.equal(repairAdoption({ placement: '1', line: '' }, INPUT, []).line, ADOPTION_LINES.placed);
  assert.equal(repairAdoption({ placement: 'nobody', line: '' }, INPUT, []).line, ADOPTION_LINES.nobody);
});

test('a line that shares five words in a row with any letter is replaced; four are left', () => {
  kept('They swore to water the tomatoes every day.', [], 'four words in a row');
  stocked('They swore to water the tomatoes every single day.', [], 'five words in a row');
  stocked('WATER, THE TOMATOES; every. Single!', [], 'case and punctuation do not count');
  stocked('Something about how Grubba gets a brass band, apparently.', [], 'another letter than the one chosen');
  stocked('Apparently 3 cats eat 2 fish.', [], 'digits are words');
  const r = said('To water the tomatoes every single day.', [], 'nobody');
  assert.equal(r.line, STOCK.nobody);
});

test('a line that names someone a letter names is replaced', () => {
  const names = ['Grubba', 'Mister Fix', 'Zed'];
  stocked('Grubba will be thrilled.', names);
  stocked('Tell GRUBBA the news.', names, 'any case');
  stocked('Take it up with Mister Fix.', names, 'a name of two words');
  kept('The grubbaesque choice.', names, 'not a whole word');
  kept('Zed would disapprove.', names, 'a name no letter holds');
  kept('Grubba will be thrilled.', ['Zed'], 'a name the caller did not give');
  const longer = { letters: [{ letter: FIRST, body: 'I once dug up a whole Grubbasaurus.' }] };
  const r = repairAdoption({ placement: '1', line: 'Grubba will be thrilled.' }, longer, names, STOCK);
  assert.equal(r.line, 'Grubba will be thrilled.', 'the letter holds the name only inside a longer word');
  assert.deepEqual([...r.trims], []);
});
