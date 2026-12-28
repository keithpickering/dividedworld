// The builder's tests of the talk's rules, for what talk.acceptance.test.ts leaves open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextSpeaker, repairTurn, talkSeats, type Floor, type TalkTurn } from './talk.ts';

const S = Object.freeze(['a', 'b', 'c', 'd']);
const t = (staff: string, floor: Floor = 'settled', to: string | null = null): TalkTurn => Object.freeze({ staff, body: `${staff} speaks.`, floor, with: to });
const never = () => { throw new Error('the dice were rolled where none should be'); };
const body = (text: string) => repairTurn({ body: text, floor: 'settled', with: null }, { speaker: 'a', seats: S })?.body;

test('with no seats at all the talk is settled, unless the stop came first', () => {
  assert.deepEqual(nextSpeaker([], [], never), { staff: null, because: 'settled' });
  assert.deepEqual(nextSpeaker([t('a', 'disagree', 'b')], [], never), { staff: null, because: 'settled' });
  assert.deepEqual(nextSpeaker([t('a'), t('b')], [], never, { stop: 2 }), { staff: null, because: 'stopped' });
});

test('an answer that is not an object gives no turn', () => {
  for (const raw of [null, undefined, [], ['Words.'], 'Words.', 7, true]) assert.equal(repairTurn(raw, { speaker: 'a', seats: S }), null, JSON.stringify(raw));
});

test('a body that is only half a surrogate pair holds no words, and one that ends in half loses the half', () => {
  assert.equal(repairTurn({ body: '\uD83D', floor: 'more', with: 'b' }, { speaker: 'a', seats: S }), null);
  assert.equal(body('Words \uD83D'), 'Words');
});

test('a whole emoji is kept, and a cut at the bound leaves no space behind', () => {
  assert.equal(body('Fine \u{1F600} words.'), 'Fine \u{1F600} words.');
  assert.equal(body(`${'x'.repeat(799)} ${'y'.repeat(50)}`), 'x'.repeat(799));
});

test('a short first sentence before a very long one is what is kept', () => {
  assert.equal(body(`No. ${'x'.repeat(900)}.`), 'No.');
});

test('a decimal point ends no sentence', () => {
  assert.equal(body(`Yes. It costs 3.5 ${'x'.repeat(900)}`), 'Yes.');
  // The point falls just inside the bound, with its digit past it.
  assert.equal(body(`${'x'.repeat(798)}3.5`), `${'x'.repeat(798)}3.`);
});

test('a closing quote or bracket belongs to its sentence', () => {
  for (const close of ['"', "'", ')', ']', '”', '’', '.")']) {
    const first = `He said so.${close}`;
    assert.equal(body(`${first} ${'x'.repeat(900)}`), first, close);
  }
});

test('a sentence that ends at 800 with more after a space is kept whole, and one that ends at 801 is not', () => {
  const fits = `${'x'.repeat(799)}.`;
  assert.equal(body(`${fits} More.`), fits);
  assert.equal(body(`Short. ${'x'.repeat(793)}. More.`), 'Short.');
});

test('the space around a body is trimmed before the bound is measured', () => {
  assert.equal(body(`  ${'x'.repeat(799)}.   `), `${'x'.repeat(799)}.`);
});

test('no argument is changed', () => {
  const offices = Object.freeze({ boss: 'boss', m: 'mod', n: 'member' });
  const roster = Object.freeze(['n', 'boss', 'm']);
  const lastTalked = Object.freeze({ m: 2, n: 1 });
  assert.deepEqual(talkSeats(Object.freeze({ boss: 'boss', roster, offices, lastTalked })), ['boss', 'm', 'n']);
  const turns = Object.freeze([t('a'), t('b', 'more', 'a'), t('c', 'disagree', 'a'), t('d')]);
  assert.equal(nextSpeaker(turns, S, never).because, 'disagree');
  const raw = Object.freeze({ body: ' Words. ', floor: 'more', with: 'b' });
  assert.equal(repairTurn(raw, Object.freeze({ speaker: 'a', seats: S }))?.body, 'Words.');
});

test('a disagreement is taken before a wish for more, even where the dice would refuse it', () => {
  const turns = [t('a'), t('b', 'more', 'a'), t('c', 'disagree', 'a'), t('d')];
  assert.deepEqual(nextSpeaker(turns, S, () => 1), { staff: 'a', because: 'disagree', from: 'c' });
});

test('a claim is answered only by a later post of the one it is of', () => {
  // `a` has spoken before the claim, which is not an answer; its later post is.
  const turns = [t('a'), t('b'), t('c', 'disagree', 'a'), t('d'), t('b')];
  assert.deepEqual(nextSpeaker(turns, S, never), { staff: 'a', because: 'disagree', from: 'c' });
  assert.deepEqual(nextSpeaker([...turns, t('a')], S, never), { staff: null, because: 'settled' });
});

test('a seat dropped mid-talk makes no claim, and the round asks only the seats still there', () => {
  // `b` is gone: its claim is not made, and a claim on it is of the first other seat.
  assert.deepEqual(nextSpeaker([t('a'), t('b', 'disagree', 'a'), t('c'), t('d')], ['a', 'c', 'd'], never), { staff: null, because: 'settled' });
  assert.deepEqual(nextSpeaker([t('a'), t('b'), t('c', 'disagree', 'b'), t('d')], ['a', 'c', 'd'], never), { staff: 'a', because: 'disagree', from: 'c' });
  // Turns by nobody still here: every seat is yet to speak.
  assert.deepEqual(nextSpeaker([t('x'), t('y')], S, never), { staff: 'a', because: 'round', from: null });
});

test('the talk goes on at eleven posts and stops at twelve', () => {
  const long = Array.from({ length: 12 }, (_, i) => t(['a', 'b'][i % 2]!, 'disagree', ['b', 'a'][i % 2]!));
  assert.deepEqual(nextSpeaker(long.slice(0, 11), ['a', 'b'], never), { staff: 'b', because: 'disagree', from: 'a' });
  assert.deepEqual(nextSpeaker(long, ['a', 'b'], never), { staff: null, because: 'stopped' });
});
