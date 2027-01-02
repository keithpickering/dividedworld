/** The builder's own cases for what makes a sprite sound (`sprites.ts`). Its acceptance tests come through the canvas. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clean, colorOf, isKey, nameOf, quoted, spriteProblems, type Sprite } from './sprites.ts';

const fine: Sprite = { name: 'ok', colors: { a: '#000', '💥': '#fff' }, rows: ['a💥.', ' a\t'] };

test('problems are counted by code point and at their exact edges', () => {
  assert.deepEqual(spriteProblems(fine, 3), []);
  assert.equal(spriteProblems(fine, 2).length, 1, 'a row one too long');
  assert.deepEqual(spriteProblems({ ...fine, rows: ['a', 'a', 'a'] }, 3), []);
  assert.equal(spriteProblems({ ...fine, rows: ['a', 'a', 'a', 'a'] }, 3).length, 1);
  assert.deepEqual(spriteProblems({ ...fine, name: 'Big' }, 3), []);
});

test('each problem is said once, in its own words', () => {
  const one = (sprite: unknown) => spriteProblems(sprite as Sprite, 3);
  assert.deepEqual(one({ ...fine, name: 'a b' }), ['the name must be 1 to 24 of a to z, 0 to 9 and -']);
  assert.deepEqual(one({ ...fine, rows: [] }), ['it has no rows']);
  assert.deepEqual(one({ ...fine, rows: ['aaaa', 'aaaa'] }), ['a row is longer than 3']);
  assert.deepEqual(one({ ...fine, rows: ['a', 'a', 'a', 'a'] }), ['it is taller than 3 rows']);
  assert.deepEqual(one({ ...fine, rows: ['aa', 'a'] }), ['its rows are of different lengths']);
  assert.deepEqual(one({ ...fine, rows: ['', ''] }), ['its rows are empty']);
  assert.deepEqual(one({ ...fine, rows: ['a', 'a', 'a', 'z'] }), ['it is taller than 3 rows', 'the letter "z" has no color']);
  assert.deepEqual(one({ ...fine, rows: ['aaaaz', 'aaaaaa'] }),
    ['a row is longer than 3', 'the letter "z" has no color', 'its rows are of different lengths']);
  assert.deepEqual(one({ ...fine, rows: ['zz'] }), ['the letter "z" has no color']);
  assert.deepEqual(one({ ...fine, colors: { a: '#000', b: 'x', c: 'x' }, rows: ['a'] }), ['"x" is not a color, which is #rrggbb']);
  for (const key of ['cd', '.', ' ', '', '\u0001', '\ud800']) {
    assert.deepEqual(one({ ...fine, colors: { a: '#000', [key]: '#000' }, rows: ['a'] }).length, 1, JSON.stringify(key));
  }
  for (const broken of [null, {}, { name: 'a', rows: 'a', colors: null }, { name: 'a', rows: [1], colors: {} },
    { name: 'a', rows: ['a'], colors: { a: { toString: 1, valueOf: 1 } } }]) {
    assert.ok(one(broken).length > 0, JSON.stringify(broken));
  }
});

test('a name is kept in small letters, and a color is read as its number', () => {
  assert.equal(nameOf('Big-1'), 'big-1');
  assert.equal(nameOf('a'.repeat(24)), 'a'.repeat(24));
  for (const bad of ['', 'a'.repeat(25), 'a b', 'a_b', 5, null]) assert.equal(nameOf(bad), null, JSON.stringify(bad));
  assert.equal(colorOf('#1a2B3c'), 0x1a2b3c);
  assert.equal(colorOf('#f0a'), 0xff00aa);
  for (const bad of ['1a2b3c', '#12', '#1234', '#12345', '#1234567', '#ggg', ' #fff', 5, null]) assert.equal(colorOf(bad), null, JSON.stringify(bad));
});

test('a key is one character that can be seen and stored', () => {
  for (const key of ['a', '!', '~', '\u00a0', '\ud7ff', '\ue000', '💥']) assert.equal(isKey(key), true, JSON.stringify(key));
  for (const key of ['', 'ab', '.', ' ', '\u001f', '\u007f', '\u009f', '\ud800', '\udfff']) assert.equal(isKey(key), false, JSON.stringify(key));
});

test('words are made safe to keep, and cut between characters', () => {
  assert.equal(clean('a\u0000b\tc\u001f \u007f~\u009f\u00a0\ud800\ud7ff\udfff\ue000', 99), 'a?b c? ?~?\u00a0\ufffd\ud7ff\ufffd\ue000');
  assert.equal(clean('abc', 3), 'abc');
  assert.equal(clean('abcd', 3), 'abc');
  assert.equal(clean('ab💥', 3), 'ab');
  assert.equal(clean('ab💥', 4), 'ab💥');
  assert.equal(quoted('x'.repeat(30)), `"${'x'.repeat(24)}"`);
});

test('the instance\'s rules, which the browser loads, reach these and never the canvas\'s letters', () => {
  const seen = new Set<string>();
  const walk = (file: URL): void => {
    if (seen.has(file.href)) return;
    seen.add(file.href);
    for (const [, path] of readFileSync(file, 'utf8').matchAll(/^(?:import|export) (?!type )[^;]*?from '(\.[^']+\.ts)'/gm)) walk(new URL(path!, file));
  };
  walk(new URL('../rules/instance.ts', import.meta.url));
  const reached = (name: string) => [...seen].some((href) => href.endsWith(`/engine/system/${name}`));
  assert.ok(reached('sprites.ts'), 'the walk works');
  assert.ok(!reached('canvas-font.ts'));
});
