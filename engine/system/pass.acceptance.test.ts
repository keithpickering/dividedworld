/**
 * Acceptance (the summoned staff plan, Task 7): when a persona may pass a summons, what counts as passing, and what it is told and asked then.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { chatterPrompt, chatterSchema, type ChatterInput } from './chatter.ts';
import { mayPass, summonsChoice } from './pass.ts';

describe('mayPass', () => {
  const yes = { ignores: 'IGNORES-LINE', voice: 'chat', owed: [] as string[], ruling: false } as const;
  test('lets a persona that ignores people pass', () => {
    assert.equal(mayPass(yes), true);
  });
  test('refuses a persona that ignores nobody', () => {
    assert.equal(mayPass({ voice: 'chat', owed: [], ruling: false }), false);
    assert.equal(mayPass({ ...yes, ignores: '' }), false);
    assert.equal(mayPass({ ...yes, ignores: '   ' }), false);
  });
  test('refuses the old voice', () => {
    assert.equal(mayPass({ ...yes, voice: 'oldVoice' }), false);
  });
  test('refuses while somebody is owed an answer', () => {
    assert.equal(mayPass({ ...yes, owed: ['char-1'] }), false);
  });
  test('refuses where a ruling is offered', () => {
    assert.equal(mayPass({ ...yes, ruling: true }), false);
  });
});

describe('summonsChoice', () => {
  test('is a pass where one was offered and chosen', () => {
    assert.equal(summonsChoice({ choice: 'pass', words: 'x' }, true), 'pass');
  });
  test('is a pass with empty or missing words', () => {
    assert.equal(summonsChoice({ choice: 'pass', words: '' }, true), 'pass');
    assert.equal(summonsChoice({ choice: 'pass' }, true), 'pass');
  });
  test('is a reply where no pass was offered', () => {
    assert.equal(summonsChoice({ choice: 'pass' }, false), 'reply');
  });
  test('is a reply for a missing choice or another word', () => {
    for (const raw of [{}, { words: 'x' }, { choice: 'reply' }, { choice: 'Pass' }, { choice: 'pass ' }, { choice: true }, null, 'pass']) {
      assert.equal(summonsChoice(raw, true), 'reply', JSON.stringify(raw));
    }
  });
});

interface Schema { readonly properties: Record<string, { readonly enum?: readonly string[] }>; readonly required: readonly string[] }
const schema = (more: Record<string, unknown>): Schema => chatterSchema({ askedTitle: false, offered: [], ...more } as unknown as Parameters<typeof chatterSchema>[0]) as unknown as Schema;

describe('chatterSchema', () => {
  test('asks for a choice where a pass is offered', () => {
    const s = schema({ mayPass: true });
    assert.ok(s.required.includes('choice'), 'choice is not required');
    assert.deepEqual(s.properties['choice']?.enum, ['reply', 'pass']);
    assert.ok(s.properties['words']);
  });
  test('is as it was where no pass is offered [holds]', () => {
    const s = schema({ mayPass: false });
    assert.deepEqual(s, schema({}));
    assert.equal(s.properties['choice'], undefined);
    assert.ok(!s.required.includes('choice'));
  });
});

const IGNORES = 'IGNORES-LINE whoever brings up the weather.';
const SEEN = 'everyone can see that you did';

const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
const frame = { premise: 'OFFICE-PREMISE-MEMBER', answerRules: 'OFFICE-ANSWER-RULES' };
const NOW = Date.parse('2026-12-29T12:00:00.000Z');
const READ = {
  posts: [{ act: 'p1', seq: 1, at: '2026-12-29T09:00:00Z', author: 'char-1', name: 'Poster1', pronouns: null, body: 'Hello.', replyTo: null, quotes: [], poll: null, plays: [], reactions: {}, rewoundTo: null,
    marks: { you: false, answering: true, repliesToYou: false, quotesYou: false }, thirdPerson: 'Hello.', tier: 1 }],
  omitted: 0, answered: ['p1'], through: 1,
} as unknown as ChatterInput['read'];
const input = (o: Record<string, unknown>): ChatterInput => ({
  premise: 'POOL-PREMISE-LINE', persona: { selfPrompt: 'SELF-PROMPT-LINE', officeLines: {} }, office: 'member', offices: { boss: frame, mod: frame, member: frame }, pronouns: she,
  career: { led: [], offices: [] }, memory: null, notes: [], title: null, read: READ, trigger: 'answered', now: NOW,
  see: { now: NOW, seen: () => null }, diary: [], looseEnds: [], takesACard: 'TAKES-A-CARD-LINE', points: null, offeredCards: [], startThread: false, spinning: false,
  limits: { readMost: 40_000, postMaxLength: 1500, titleMaxLength: 40 }, ...o,
}) as unknown as ChatterInput;

describe('chatterPrompt', () => {
  test('tells a persona whom it passes over, and that a pass can be seen', () => {
    const { system } = chatterPrompt(input({ ignores: IGNORES }));
    assert.ok(system.includes(IGNORES), 'the line is not there');
    assert.ok(system.includes(SEEN), 'nothing says a pass can be seen');
  });
  test('says nothing of passing without one [holds]', () => {
    const { system } = chatterPrompt(input({}));
    assert.ok(!system.includes(SEEN));
    assert.ok(!system.includes('or pass'));
  });
});
