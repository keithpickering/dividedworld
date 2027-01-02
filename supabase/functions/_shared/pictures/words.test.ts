import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseError, type Db } from '../rpc.ts';
import { picturesOf } from './words.ts';

test('a refusal is logged with neither an address nor what the database said', async (t) => {
  const said: string[] = [];
  t.mock.method(console, 'warn', (...parts: unknown[]) => { said.push(parts.join(' ')); });
  const db: Db = { rpc: () => Promise.reject(new DatabaseError('picture_words: A caterpillar at https://x.example/a.png', '42501', 403)) };
  const wordsFor = await picturesOf(db, ['[img]https://x.example/a.png[/img]']);
  assert.equal(wordsFor('https://x.example/a.png'), null);
  assert.deepEqual(said, ['picture descriptions were not read DatabaseError']);
});
