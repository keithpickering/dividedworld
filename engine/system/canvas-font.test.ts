import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLYPHS } from './canvas-font.ts';

const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
const art = (c: string) => GLYPHS[c] ?? [];
const inked = (row: string | undefined) => row !== undefined && row.includes('#');

test('every printable ASCII character has 9 rows of 5, ink or none, and there is nothing else', () => {
  assert.deepEqual(Object.keys(GLYPHS).sort(), [...ASCII].sort());
  for (const c of ASCII) {
    assert.equal(art(c).length, 9, c);
    for (const row of art(c)) assert.match(row, /^[#.]{5}$/, c);
  }
});

test('no two characters are drawn alike', () => {
  assert.equal(new Set(ASCII.map((c) => art(c).join('/'))).size, 95);
});

test('the blank has no ink and every other character has some', () => {
  for (const c of ASCII) assert.equal(art(c).some(inked), c !== ' ', c);
});

test('only letters with tails use the last two rows', () => {
  assert.deepEqual(ASCII.filter((c) => inked(art(c)[7]) || inked(art(c)[8])).sort(), [...',;_gjpqy'].sort());
});

test('capitals and digits are 7 tall', () => {
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') assert.ok(inked(art(c)[0]) && inked(art(c)[6]), c);
});

test('small letters without a riser are 5 tall', () => {
  for (const c of 'acemnorsuvwxzgpqy') assert.ok(!inked(art(c)[0]) && !inked(art(c)[1]) && inked(art(c)[2]), c);
  for (const c of 'acemnorsuvwxz') assert.ok(inked(art(c)[6]), c);
});

test('narrow characters stand in the middle', () => {
  for (const c of "!'.|:") for (const row of art(c)) assert.match(row, /^\.\..\.\.$/, c);
});
