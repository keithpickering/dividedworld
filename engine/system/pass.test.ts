/** The builder's tests for the pass (the summoned staff plan, Task 7): beside the laid pass.acceptance.test.ts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHATTER_PASS_RULE, CHATTER_RULE, chatterPrompt, chatterSchema, passWords, TURN_PREMISE, type ChatterInput } from './chatter.ts';
import { readThread } from './read.ts';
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
  const plain = passWords('IGNORES.', false, false);
  assert.ok(plain.startsWith('You may answer, or pass. To pass is to read it and say nothing, and everyone can see that you did. Whom you pass over: IGNORES. When that fits'), plain);
  assert.ok(!plain.includes('request'));
  assert.ok(passWords('IGNORES.', true, false).includes('a request is always answered, never passed over'));
});

/** The prompt of a turn that may pass, answering the last `answers` of three posts, each by a character of its own. */
function turnPrompt(answers: number): { readonly system: string; readonly message: string } {
  const now = Date.parse('2026-12-30T12:00:00.000Z');
  const act = (n: number): string => `0c4a7000-0000-4000-8000-00000000000${n}`;
  const candidates = ['One.', 'Two.', 'Three.'].map((body, n) => ({
    act: act(n), seq: n + 1, at: '2026-12-30T12:00:00.000Z', author: act(5 + n), name: `Character ${n}`, pronouns: null, body, replyTo: null, quotes: [], poll: null, plays: [], reactions: {}, rewoundTo: null,
  }));
  const frame = { premise: 'OFFICE.', answerRules: 'RULES.' };
  return chatterPrompt({
    premise: TURN_PREMISE, persona: { selfPrompt: 'You are Pat.', officeLines: {} }, office: 'member', offices: { boss: frame, mod: frame, member: frame },
    pronouns: { subject: 'they', object: 'them', determiner: 'their', possessive: 'theirs', reflexive: 'themself', plural: true },
    career: { led: [], offices: [] }, memory: null, notes: [], diary: [], looseEnds: [], takesACard: 'CARDS.', see: { now, seen: () => null }, title: 'A thread',
    read: readThread(candidates, { self: act(9), must: [2, 1, 0].slice(0, answers).map(act) }, { readMost: 9000, now, seen: () => null, origin: null }),
    record: null, points: null, now, trigger: 'answered', offeredCards: [], startThread: false, limits: { readMost: 9000, postMaxLength: 5000, titleMaxLength: 100 }, ignores: 'IGNORES.',
  } as unknown as ChatterInput);
}
/** The owner approved these words for a turn that answers one post (docs/research/2026-12-30-pass-trial/README.md). */
const APPROVED = [
  'You may answer, or pass. To pass is to read it and say nothing, and everyone can see that you did. Whom you pass over: IGNORES. When that fits whoever called for you, or what they said, pass. When it does not, or you are not sure, answer: most of the time you do.',
  'Put "reply" or "pass" in "choice". On a pass, leave "words" empty.',
].join('\n');
const FOR_ALL = ' You are answering more than one post here: every post marked (answering). Your choice is for all of them, so pass only when that fits every one.';

test('a turn that answers one post is told of the pass in the approved words, to the letter', () => {
  assert.equal(passWords('IGNORES.', false, false), APPROVED);
  assert.equal(passWords('IGNORES.', true, false), `${APPROVED} A post that asks staff for something is a request, and a request is always answered, never passed over.`);
  const { system, message } = turnPrompt(1);
  assert.ok(system.includes(`\n\n${APPROVED}\n\n`), system);
  assert.equal(message.split(' (answering)').length - 1, 1);
});

test('a turn that answers more than one post is told its choice is for every post marked so', () => {
  for (const answers of [2, 3]) {
    const { system, message } = turnPrompt(answers);
    assert.ok(system.includes(`\n\n${APPROVED.replace('\n', `${FOR_ALL}\n`)}\n\n`), system);
    assert.equal(message.split(' (answering)').length - 1, answers, 'the mark the sentence names is on every post answered');
  }
});

test('an answer that passes and rules on a request is a reply', () => {
  assert.equal(turnChoice({ choice: 'pass' }, true), 'pass');
  assert.equal(turnChoice({ choice: 'pass', request: null }, true), 'pass');
  assert.equal(turnChoice({ choice: 'pass', request: { reply: 'x', ruling: 'reject' } }, true), 'reply');
  assert.equal(turnChoice({ choice: 'pass', request: {} }, true), 'reply');
  assert.equal(turnChoice({ choice: 'pass' }, false), 'reply');
});
