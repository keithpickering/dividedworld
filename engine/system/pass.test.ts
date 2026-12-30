/** The builder's tests for the pass (the summoned staff plan, Task 7): beside the laid pass.acceptance.test.ts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHATTER_PASS_RULE, CHATTER_RULE, chatterSchema, passWords } from './chatter.ts';
import { mayPass, summonsChoice, turnChoice } from './pass.ts';
import { repair } from './validate.ts';

test('a pass is offered only with a line, the chat voice, nobody owed and no ruling', () => {
  assert.equal(mayPass({ ignores: 'x', voice: 'chat', owed: [], ruling: false }), true);
  assert.equal(mayPass({ ignores: ' ', voice: 'chat', owed: [], ruling: false }), false);
  assert.equal(mayPass({ ignores: 'x', voice: 'chat', owed: ['a'], ruling: false }), false);
  assert.equal(summonsChoice({ choice: 'pass' }, true), 'pass');
  assert.equal(summonsChoice({ choice: 'pass' }, false), 'reply');
});

test('the choice is asked before the words', () => {
  const s = chatterSchema({ askedTitle: false, offered: [], mayPass: true }) as { properties: Record<string, unknown>; required: string[] };
  assert.deepEqual(Object.keys(s.properties).slice(0, 2), ['choice', 'words']);
  assert.deepEqual(s.required.slice(0, 2), ['choice', 'words']);
});

test('the pass rule keeps the choice and takes a pass with no words, and the plain rule still asks for words', () => {
  for (const raw of [{ choice: 'pass', words: '' }, { choice: 'pass' }]) {
    const r = repair(raw, CHATTER_PASS_RULE);
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal((r.value as { choice: string }).choice, 'pass');
  }
  assert.equal(repair({ words: '' }, CHATTER_RULE).ok, false);
});

test('the pass is worded once, and a staff turn is told a request is never passed over', () => {
  const plain = passWords('IGNORES.', false);
  assert.ok(plain.startsWith('You may answer, or pass. To pass is to read it and say nothing, and everyone can see that you did. Most of the time you answer. Whom you pass over: IGNORES.'), plain);
  assert.ok(!plain.includes('request'));
  assert.ok(passWords('IGNORES.', true).includes('a request is always answered, never passed over'));
});

test('an answer that passes and rules on a request is a reply', () => {
  assert.equal(turnChoice({ choice: 'pass' }, true), 'pass');
  assert.equal(turnChoice({ choice: 'pass', request: null }, true), 'pass');
  assert.equal(turnChoice({ choice: 'pass', request: { reply: 'x', ruling: 'reject' } }, true), 'reply');
  assert.equal(turnChoice({ choice: 'pass', request: {} }, true), 'reply');
  assert.equal(turnChoice({ choice: 'pass' }, false), 'reply');
});
