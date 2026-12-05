import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../../bbcode/parse.ts';
import { afterChoosing, mentionQueryAt, mentionText } from './mention.ts';

const ID = '123e4567-e89b-12d3-a456-426614174000';

test('mentionQueryAt: where the caret sits in a run an @ may start', () => {
  const table: ReadonlyArray<readonly [string, string, number, { start: number; query: string } | null]> = [
    ['a bare @ at the start', '@', 1, { start: 0, query: '' }],
    ['@ after a space', 'x @pi', 5, { start: 2, query: 'pi' }],
    ['@ at the start, with a query', '@pi', 3, { start: 0, query: 'pi' }],
    ['the caret in the middle of the query', 'x @pipe', 5, { start: 2, query: 'pi' }],
    ['after punctuation', '(@pi', 4, { start: 1, query: 'pi' }],
    ['after a line break', 'a\n@pi', 5, { start: 2, query: 'pi' }],
    ['after a non-ASCII letter', 'é@pi', 4, { start: 1, query: 'pi' }],
    ['a name with a space', 'hi @Pipewrench I', 16, { start: 3, query: 'Pipewrench I' }],
    ['the nearest @ wins', '@a @b', 5, { start: 3, query: 'b' }],
    ['an address, not a mention', 'me@pi', 5, null],
    ['after a digit', '7@pi', 4, null],
    ['a line break inside the run', '@pi\n', 4, null],
    ['a line break between the @ and the caret', '@pi\nxy', 6, null],
    ['a query of 41 characters', `@${'a'.repeat(41)}`, 42, null],
    ['a query of 40 characters', `@${'a'.repeat(40)}`, 41, { start: 0, query: 'a'.repeat(40) }],
    ['the caret before the @', 'hi @pi', 2, null],
    ['the caret right before the @', 'hi @pi', 3, null],
    ['no @ at all', 'hello', 5, null],
    ['an @ closed by a finished mention', `@[Pipewrench](${ID}) hi`, 56, null],
  ];
  for (const [what, text, caret, want] of table) assert.deepEqual(mentionQueryAt(text, caret), want, what);
});

test('mentionText: the name with every ] removed, the id, and a space', () => {
  assert.equal(mentionText('Pipewrench II', ID), `@[Pipewrench II](${ID}) `);
  assert.equal(mentionText('a]b]]c', ID), `@[abc](${ID}) `);
});

test('afterChoosing: replaces @query with the mention and leaves the caret after its space', () => {
  const done = afterChoosing('hi @pi there', 3, 6, 'Pipewrench II', ID);
  assert.equal(done.next, `hi @[Pipewrench II](${ID})  there`);
  assert.equal(done.at, 3 + `@[Pipewrench II](${ID}) `.length);
  const end = afterChoosing('hi @pi', 3, 6, 'Pipewrench II', ID);
  assert.equal(end.next, `hi @[Pipewrench II](${ID}) `);
  assert.equal(end.at, end.next.length);
});

test('the rule for the character before an @ is the parser\'s: a list opens exactly where a written mention would be read', () => {
  for (const before of ['', ' ', '(', '\n', 'é', '.', 'a', 'Z', '7', '_']) {
    const text = `${before}@[a](${ID})`;
    const read = parse(text).some((n) => n.type === 'mention');
    const opens = mentionQueryAt(`${before}@`, before.length + 1) !== null;
    assert.equal(opens, read, JSON.stringify(before));
  }
});
