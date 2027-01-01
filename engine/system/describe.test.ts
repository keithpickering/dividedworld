import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describedOf } from './describe.ts';

test('what no database can store is taken out, never refused', () => {
  assert.equal(describedOf({ description: 'A\u0000 red\u0001 hat\ud800.' })?.description, 'A red hat.');
});

test('lengths are counted in characters, and a cut never halves one', () => {
  const read = describedOf({ description: 'x', motion: '😀'.repeat(301), words: '😀'.repeat(300) });
  assert.equal(read?.motion, `${'😀'.repeat(300)}…`);
  assert.equal(read?.words, '😀'.repeat(300));
});

test('a control character between two spaces leaves one space', () => {
  assert.equal(describedOf({ description: 'a \u0001 b\nc' })?.description, 'a b c');
});
