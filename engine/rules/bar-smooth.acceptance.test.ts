/**
 * Acceptance (the bar styles plan, Task 1): the smooth bar's measure. The gel and flat bars letter their words in a fixed
 * advance table, and `smoothWidth` and `smoothProblems` say how wide the words are and whether they fit the bar's room.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADVANCES, SMOOTH, smoothProblems, smoothWidth } from './bar-smooth.ts';

const FROZEN = {"0":696,"1":696,"2":696,"3":696,"4":696,"5":696,"6":696,"7":696,"8":696,"9":696,"A":774,"B":763,"C":734,"D":831,"E":684,"F":684,"G":821,"H":837,"I":373,"J":373,"K":775,"L":638,"M":996,"N":837,"O":851,"P":733,"Q":851,"R":771,"S":721,"T":683,"U":813,"V":774,"W":1104,"X":771,"Y":725,"Z":726," ":349,"'":307,".":380,"-":416,"!":457,"?":581};

test('the bar is 144 by 19 with 140 of room for its lettering', () => {
  assert.deepEqual({ ...SMOOTH }, { width: 144, height: 19, room: 140 });
});

test('ADVANCES has exactly the 42 characters the pixel face has, with the frozen values', () => {
  assert.equal(Object.keys(ADVANCES).length, 42);
  assert.deepEqual({ ...ADVANCES }, FROZEN);
});

const widths: readonly (readonly [string, number])[] = [
  ['', 0],
  ['I', 5],
  ['A B', 22],
  ['a b', 22],
  ['Member', 55],
  ['Regular', 60],
  ['Old Guard', 75],
  ['Moderator', 81],
  ['Trial Member', 96],
  ['Hall Monitor', 97],
  ["Teacher's Pet", 99],
  ['Administrator', 107],
  ['Personality Core', 127],
  ['WWWWWWWWWWNI', 134],
  ['O'.repeat(14) + 'E', 140],
  ['O'.repeat(14) + 'A', 141],
  ['O'.repeat(15), 142],
  ['W'.repeat(14), 168],
];
for (const [words, width] of widths) {
  test(`smoothWidth of ${JSON.stringify(words)} is ${width}`, () => {
    assert.equal(smoothWidth(words), width);
  });
}

for (const words of ['Café', 'Teacher’s Pet', 'A_B']) {
  test(`smoothWidth of ${JSON.stringify(words)} is null: a character has no advance`, () => {
    assert.equal(smoothWidth(words), null);
  });
}

test('a character with no advance makes the whole measure null, wherever it stands', () => {
  assert.equal(smoothWidth('_Regular'), null);
  assert.equal(smoothWidth('Regular_'), null);
});

test('140 fits and has no problem', () => {
  assert.deepEqual(smoothProblems('O'.repeat(14) + 'E'), []);
});

test('141 does not fit: one problem that starts "the text", names both bars, and holds the width and 140', () => {
  const out = smoothProblems('O'.repeat(14) + 'A');
  assert.equal(out.length, 1, out.join('\n'));
  assert.ok(out[0]!.startsWith('the text'), out[0]);
  assert.match(out[0]!, /gel and flat/);
  assert.match(out[0]!, /\b141\b/);
  assert.match(out[0]!, /\b140\b/);
});

test('wider words give one problem with their own width', () => {
  const out = smoothProblems('W'.repeat(14));
  assert.equal(out.length, 1, out.join('\n'));
  assert.match(out[0]!, /gel and flat/);
  assert.match(out[0]!, /\b168\b/);
  assert.match(out[0]!, /\b140\b/);
});

test('the problem starts with the name the caller gives the words', () => {
  const out = smoothProblems('O'.repeat(15), 'its badge');
  assert.equal(out.length, 1, out.join('\n'));
  assert.ok(out[0]!.startsWith('its badge'), out[0]);
  assert.match(out[0]!, /gel and flat/);
});

test('words with a character the bars lack are no problem here: the pixel face reports them', () => {
  assert.deepEqual(smoothProblems('Café'), []);
  assert.deepEqual(smoothProblems('Teacher’s Pet'), []);
  assert.deepEqual(smoothProblems('A_B'), []);
});

test('words that fit have no problem', () => {
  assert.deepEqual(smoothProblems('Regular'), []);
  assert.deepEqual(smoothProblems('Personality Core', 'its badge'), []);
  assert.deepEqual(smoothProblems(''), []);
});
