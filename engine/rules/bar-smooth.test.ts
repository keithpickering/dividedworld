import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADVANCES, SMOOTH, smoothProblems, smoothWidth } from './bar-smooth.ts';

const ADVANCE_TABLE: Record<string, number> = {"0":696,"1":696,"2":696,"3":696,"4":696,"5":696,"6":696,"7":696,"8":696,"9":696,"A":774,"B":763,"C":734,"D":831,"E":684,"F":684,"G":821,"H":837,"I":373,"J":373,"K":775,"L":638,"M":996,"N":837,"O":851,"P":733,"Q":851,"R":771,"S":721,"T":683,"U":813,"V":774,"W":1104,"X":771,"Y":725,"Z":726," ":349,"'":307,".":380,"-":416,"!":457,"?":581};

test('the bar is 144 by 19 with 140 of room', () => assert.deepEqual({ ...SMOOTH }, { width: 144, height: 19, room: 140 }));

test('the advances are the 42 characters of the pixel face, frozen', () => {
  assert.deepEqual({ ...ADVANCES }, ADVANCE_TABLE);
  assert.equal(Object.keys(ADVANCES).length, 42);
  assert.ok(Object.isFrozen(ADVANCES));
  assert.ok(Object.isFrozen(SMOOTH));
});

test('the width of words', () => {
  const table: [string, number | null][] = [
    ['', 0], ['I', 5], ['A B', 22], ['a b', 22], ['Member', 55], ['Regular', 60], ['Old Guard', 75], ['Moderator', 81],
    ['Trial Member', 96], ['Hall Monitor', 97], ["Teacher's Pet", 99], ['Administrator', 107], ['Personality Core', 127],
    ['WWWWWWWWWWNI', 134], ['O'.repeat(14) + 'E', 140], ['O'.repeat(14) + 'A', 141], ['O'.repeat(15), 142], ['W'.repeat(14), 168],
    ['Café', null], ['Teacher’s Pet', null], ['A_B', null],
  ];
  for (const [words, want] of table) assert.equal(smoothWidth(words), want, JSON.stringify(words));
});

test('words that fit have no problem; 140 fits and 141 does not', () => {
  assert.deepEqual(smoothProblems('Regular'), []);
  assert.deepEqual(smoothProblems('O'.repeat(14) + 'E'), []);
  assert.equal(smoothProblems('O'.repeat(14) + 'A').length, 1);
});

test('a character the bars lack is the pixel face\'s problem, not this one\'s', () => {
  assert.deepEqual(smoothProblems('Café'), []);
  assert.deepEqual(smoothProblems('W'.repeat(30) + '_'), []);
});

test('too wide words give one sentence naming the words, the width and the room', () => {
  const [p, ...rest] = smoothProblems('O'.repeat(15));
  assert.deepEqual(rest, []);
  assert.match(p!, /^the text /);
  assert.match(p!, /gel and flat/);
  assert.match(p!, /142/);
  assert.match(p!, /140/);
  const [q] = smoothProblems('W'.repeat(14), 'its badge');
  assert.match(q!, /^its badge /);
  assert.match(q!, /168/);
});
