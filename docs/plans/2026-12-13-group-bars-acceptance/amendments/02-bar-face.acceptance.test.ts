/**
 * Acceptance (the group bars plan, Task 1): the bar's face. Its glyphs, the width of words in art pixels, and the problems
 * a bar's words can have.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAR, GLYPHS, barProblems, barWidth } from './bar-face.ts';

const ALL = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', ' ', "'", '.', '-', '!', '?'];

test('the bar is 72 by 11 art pixels with 66 of room for lettering', () => {
  assert.deepEqual({ ...BAR }, { width: 72, height: 11, room: 66 });
});

test('the face has exactly 42 characters: A to Z, 0 to 9, the space and \' . - ! ?', () => {
  assert.equal(ALL.length, 42);
  assert.deepEqual(Object.keys(GLYPHS).sort(), [...ALL].sort());
});

test('every glyph has 5 rows of # and ., all of one length', () => {
  for (const ch of ALL) {
    const g = GLYPHS[ch];
    assert.ok(g, `glyph ${JSON.stringify(ch)} exists`);
    assert.equal(g.length, 5, `glyph ${JSON.stringify(ch)} has 5 rows`);
    for (const row of g) assert.match(row, /^[#.]+$/, `glyph ${JSON.stringify(ch)} row ${row}`);
    assert.equal(new Set(g.map((r) => r.length)).size, 1, `glyph ${JSON.stringify(ch)} rows are one length`);
  }
});

test('glyph widths: 3 by default, I 1, N 4, M W 5, the space 2, \' . ! 1', () => {
  const want = (ch: string): number => {
    if (ch === 'I' || ch === "'" || ch === '.' || ch === '!') return 1;
    if (ch === 'N') return 4;
    if (ch === 'M' || ch === 'W') return 5;
    if (ch === ' ') return 2;
    return 3;
  };
  for (const ch of ALL) assert.equal(GLYPHS[ch]?.[0]?.length, want(ch), `width of ${JSON.stringify(ch)}`);
});

test('barWidth measures words in art pixels, one pixel between neighbors', () => {
  const table: [string, number][] = [
    ['', 0],
    ['I', 1],
    ['A B', 10],
    ['Member', 27],
    ['member', 27],
    ['Regular', 27],
    ['Moderator', 37],
    ["Teacher's Pet", 48],
    ['Administrator', 50],
    ['Personality Core', 61],
    ['W'.repeat(10) + 'NI', 66],
    ['A'.repeat(17), 67],
  ];
  for (const [words, width] of table) assert.equal(barWidth(words), width, JSON.stringify(words));
});

test('barWidth is null when a character has no glyph', () => {
  for (const words of ['Café', 'Teacher’s Pet', 'A_B']) assert.equal(barWidth(words), null, JSON.stringify(words));
});

test('barProblems is empty when the words fit: 66 pixels fits', () => {
  assert.deepEqual(barProblems('Regular'), []);
  assert.deepEqual(barProblems("Teacher's Pet"), []);
  assert.deepEqual(barProblems('Personality Core'), []);
  assert.deepEqual(barProblems('W'.repeat(10) + 'NI'), []);
});

test('barProblems: words that measure 67 pixels do not fit, one problem naming the width and the room', () => {
  const out = barProblems('A'.repeat(17));
  assert.equal(out.length, 1);
  assert.match(out[0]!, /pixels wide/);
  assert.match(out[0]!, /67/);
  assert.match(out[0]!, /66/);
});

test('barProblems: a lacking character is one problem that quotes it once, and the words are not also measured', () => {
  for (const words of ['Café', 'Caféé', 'Teacher’s Pet', 'A_B']) {
    const out = barProblems(words);
    assert.equal(out.length, 1, JSON.stringify(words));
    assert.match(out[0]!, /lacks/);
    assert.doesNotMatch(out[0]!, /pixels wide/);
  }
  const one = barProblems('Caféé')[0]!;
  assert.equal(one.split('é').length - 1, 1, 'é is quoted once');
  assert.ok(barProblems('Teacher’s Pet')[0]!.includes('’'));
  assert.ok(barProblems('A_B')[0]!.includes('_'));
  const two = barProblems('Aé_')[0]!;
  assert.ok(two.includes('é') && two.includes('_'));
});

test('barProblems: wide words with a lacking character are only reported lacking', () => {
  const out = barProblems('A'.repeat(30) + 'é');
  assert.equal(out.length, 1);
  assert.match(out[0]!, /lacks/);
  assert.doesNotMatch(out[0]!, /pixels wide/);
});
