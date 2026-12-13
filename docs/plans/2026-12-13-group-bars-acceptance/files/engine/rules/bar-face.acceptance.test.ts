/**
 * Acceptance (the group bars plan, Task 1): the bar's face. Its glyphs, the width of words in art pixels, and the problems
 * a bar's words can have.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAR, GLYPHS, barProblems, barWidth } from './bar-face.ts';

const ALL = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', ' ', "'", '.', '-', '!', '?'];

test('the bar is 88 by 15 art pixels with 82 of room for lettering', () => {
  assert.deepEqual({ ...BAR }, { width: 88, height: 15, room: 82 });
});

test('the face has exactly 42 characters: A to Z, 0 to 9, the space and \' . - ! ?', () => {
  assert.equal(ALL.length, 42);
  assert.deepEqual(Object.keys(GLYPHS).sort(), [...ALL].sort());
});

test('every glyph has 7 rows of # and ., all of one length', () => {
  for (const ch of ALL) {
    const g = GLYPHS[ch];
    assert.ok(g, `glyph ${JSON.stringify(ch)} exists`);
    assert.equal(g.length, 7, `glyph ${JSON.stringify(ch)} has 7 rows`);
    for (const row of g) assert.match(row, /^[#.]+$/, `glyph ${JSON.stringify(ch)} row ${row}`);
    assert.equal(new Set(g.map((r) => r.length)).size, 1, `glyph ${JSON.stringify(ch)} rows are one length`);
  }
});

test('glyph widths: 4 by default, I 1, T Y 1 - 3, M V W 5, the space 2, \' . ! 1, ? 4', () => {
  const want = (ch: string): number => {
    if (ch === 'I' || ch === "'" || ch === '.' || ch === '!') return 1;
    if (ch === 'T' || ch === 'Y' || ch === '1' || ch === '-') return 3;
    if (ch === 'M' || ch === 'V' || ch === 'W') return 5;
    if (ch === ' ') return 2;
    return 4;
  };
  for (const ch of ALL) assert.equal(GLYPHS[ch]?.[0]?.length, want(ch), `width of ${JSON.stringify(ch)}`);
});

test('barWidth measures words in art pixels, one pixel between neighbors', () => {
  const table: [string, number][] = [
    ['', 0],
    ['I', 1],
    ['A B', 12],
    ['Member', 31],
    ['member', 31],
    ['Regular', 34],
    ['Moderator', 44],
    ['Administrator', 57],
    ["Teacher's Pet", 57],
    ['Personality Core', 72],
    ['W'.repeat(13), 77],
    ['W'.repeat(14), 83],
  ];
  for (const [words, width] of table) assert.equal(barWidth(words), width, JSON.stringify(words));
});

test('barWidth is null when a character has no glyph', () => {
  for (const words of ['Café', 'Teacher’s Pet', 'A_B']) assert.equal(barWidth(words), null, JSON.stringify(words));
});

test('barProblems is empty when the words fit: 82 pixels fits', () => {
  assert.deepEqual(barProblems('Regular'), []);
  assert.deepEqual(barProblems("Teacher's Pet"), []);
  assert.deepEqual(barProblems('Personality Core'), []);
  assert.equal(barWidth('W'.repeat(13) + ' '), 80);
  assert.deepEqual(barProblems('W'.repeat(13)), []);
});

test('barProblems: words that measure 83 pixels do not fit, one problem naming the width and the room', () => {
  const out = barProblems('W'.repeat(14));
  assert.equal(out.length, 1);
  assert.match(out[0]!, /pixels wide/);
  assert.match(out[0]!, /83/);
  assert.match(out[0]!, /82/);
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
  const out = barProblems('W'.repeat(20) + 'é');
  assert.equal(out.length, 1);
  assert.match(out[0]!, /lacks/);
  assert.doesNotMatch(out[0]!, /pixels wide/);
});
