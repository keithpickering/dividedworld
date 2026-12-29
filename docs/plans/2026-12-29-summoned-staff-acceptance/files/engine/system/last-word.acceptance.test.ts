/**
 * Acceptance (the summoned staff plan, Task 3): when a turn is a persona's last, and what the persona is told then.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { chatterPrompt, type ChatterInput } from './chatter.ts';
import { lastWord } from './last-word.ts';
import type { AwakeSession, PlannedTurn } from './turns.ts';

const MIN = 60_000;
const NOW = Date.parse('2026-12-29T12:00:00.000Z');
const turn: PlannedTurn = { staff: 'ontopic', session: 1, thread: 't', quoting: 'r', answers: ['r'] };
const rules = { waitHours: 48, perThread: 6, perSession: 10 };
const pace = { least: 1, most: 4 };
const session = (o: { spent?: number; spentByThread?: Record<string, number>; endsIn?: number; overtimeLeft?: number } = {}): AwakeSession =>
  ({
    staff: 'ontopic', session: 1, spent: o.spent ?? 0, spentByThread: o.spentByThread ?? {}, overtimeLeft: o.overtimeLeft ?? 30,
    startsAt: new Date(NOW - 20 * MIN).toISOString(), endsAt: new Date(NOW + (o.endsIn ?? 30 * MIN)).toISOString(),
  }) as unknown as AwakeSession;
const said = (s: AwakeSession, taken = 0) => lastWord(turn, s, taken, rules, pace, NOW);

describe('lastWord', () => {
  test('is nothing in the middle of a visit', () => {
    assert.equal(said(session({ spent: 3, spentByThread: { t: 2 } })), null);
  });
  test('is the visit on its last turn', () => {
    assert.equal(said(session({ spent: 9 })), 'visit');
    assert.equal(said(session({ spent: 8 })), null);
  });
  test('counts the turns this run has taken', () => {
    assert.equal(said(session({ spent: 7 }), 2), 'visit');
    assert.equal(said(session({ spent: 0 }), 9), 'visit');
    assert.equal(said(session({ spent: 7 }), 1), null);
  });
  test('is the visit where no overtime is left and the end is within the slowest pace', () => {
    assert.equal(said(session({ overtimeLeft: 0, endsIn: 4 * MIN })), 'visit');
    assert.equal(said(session({ overtimeLeft: 0, endsIn: MIN })), 'visit');
    assert.equal(said(session({ overtimeLeft: 0, endsIn: 4 * MIN + 1000 })), null);
  });
  test('is nothing near the end while overtime is left', () => {
    assert.equal(said(session({ overtimeLeft: 10, endsIn: MIN })), null);
  });
  test('is the thread on the last turn it may have there', () => {
    assert.equal(said(session({ spent: 5, spentByThread: { t: 5 } })), 'thread');
    assert.equal(said(session({ spent: 4, spentByThread: { t: 4 } })), null);
    assert.equal(said(session({ spent: 5, spentByThread: { other: 5 } })), null);
  });
  test('says the visit where it is both', () => {
    assert.equal(said(session({ spent: 9, spentByThread: { t: 5 } })), 'visit');
  });
});

const VISIT = 'You are about to leave the board, and this is your last post before you go. You may say so in your own way, or just stop.';
const THREAD = 'This is your last post in this thread for now. You may say so in your own way, or just stop.';

const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
const frame = { premise: 'OFFICE-PREMISE-MEMBER', answerRules: 'OFFICE-ANSWER-RULES' };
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
  test('tells a persona on its last turn of a visit', () => {
    const { system } = chatterPrompt(input({ last: 'visit' }));
    assert.ok(system.includes(VISIT));
    assert.ok(!system.includes(THREAD));
  });
  test('tells a persona on its last turn in a thread', () => {
    const { system } = chatterPrompt(input({ last: 'thread' }));
    assert.ok(system.includes(THREAD));
    assert.ok(!system.includes(VISIT));
  });
  test('says neither line where no turn is the last [holds]', () => {
    const { system } = chatterPrompt(input({}));
    assert.ok(!system.includes(VISIT));
    assert.ok(!system.includes(THREAD));
  });
});
