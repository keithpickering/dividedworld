/**
 * Acceptance: a reaction kind can be retired (docs/plans/2026-12-15-reaction-grid-plan.md, Task 1): the flag, the offered
 * list, the instance checks and the refusal. Written from the plan's Spec before the code; laid in unchanged by the build.
 *
 * The instance is a plain literal beside the three kinds: an acceptance test reaches the engine only through its task's
 * boundary (instance.ts, actions.ts, types.ts) and the shared helpers, and neither the rules' own test instances nor
 * test-world.tsx (JSX) can be loaded by this runner. So `instanceProblems` reads a bare instance and answers its many
 * other problems too; the cases below look only at the lines about reactions.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from './actions.ts';
import { instanceProblems, offeredReactions } from './instance.ts';
import type { Instance, ReactionKind } from './types.ts';

const A: ReactionKind = { key: 'up', emoji: '⬆️', quadrant: 'excitedPositive' };
const B: ReactionKind = { key: 'boo', emoji: '👻', quadrant: 'excitedNegative' };
const R: ReactionKind = { key: 'old-hat', emoji: '🎩', quadrant: 'boredNegative', retired: true };

const bare = {
  key: 'test', name: 'Test', withdrawn: [], classes: [], cards: [], boards: [], ranks: [], pipStyles: [], settings: {}, copy: {},
  groups: { ladder: [], conferred: [] }, system: { roster: [], stockLines: {}, threadTitles: {} }, packs: [], machine: [], gear: [],
  trophies: { kinds: [], seasonPlaces: [], boss: [] }, events: { lines: [] },
};
const withReactions = (reactions: readonly unknown[]): Instance => ({ ...bare, reactions }) as unknown as Instance;
const I = withReactions([A, B, R]);

const uuid = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const request = (kind: string) => ({ action: 'react', act: uuid(1), character: uuid(2), kind });

test('offeredReactions(I) is [A, B], in that order, the same objects', () => {
  const got = offeredReactions(I);
  assert.equal(got.length, 2);
  assert.equal(got[0], A);
  assert.equal(got[1], B);
});

test('offeredReactions of a list that is all retired is empty', () => {
  assert.deepEqual(offeredReactions({ reactions: [R] }), []);
});

test('offeredReactions of a list with nothing retired is the list [holds]', () => {
  assert.deepEqual(offeredReactions({ reactions: [A, B] }), [A, B]);
});

test('instanceProblems(I) holds no line that mentions old-hat [holds]', () => {
  assert.deepEqual(instanceProblems(I).filter((line) => line.includes('old-hat')), []);
});

test('instanceProblems with R\'s retired as "yes" says retired is true or left out', () => {
  const problems = instanceProblems(withReactions([A, B, { ...R, retired: 'yes' }]));
  assert.ok(problems.includes('reaction "old-hat" has retired "yes"; retired is true or left out'), problems.filter((p) => p.includes('old-hat')).join('\n') || 'no line about old-hat');
});

test('instanceProblems with R\'s retired as false says retired is true or left out', () => {
  const problems = instanceProblems(withReactions([A, B, { ...R, retired: false }]));
  assert.ok(problems.includes('reaction "old-hat" has retired false; retired is true or left out'), problems.filter((p) => p.includes('old-hat')).join('\n') || 'no line about old-hat');
});

test('instanceProblems with R\'s emoji the same as A\'s still says the emoji is used twice [holds]', () => {
  const problems = instanceProblems(withReactions([A, B, { ...R, emoji: A.emoji }]));
  assert.ok(problems.includes('reaction emoji "⬆️" is used twice'));
});

test('decide refuses a react with a retired kind, on the kind', () => {
  assert.deepEqual(decide(request('old-hat'), I), { ok: false, field: 'kind', why: 'the reaction "old-hat" is retired' });
});

test('decide still sends an offered kind to the react function [holds]', () => {
  const d = decide(request('up'), I);
  assert.equal(d.ok, true);
  if (d.ok) {
    assert.equal(d.rpc, 'react');
    assert.equal((d.args as { reaction?: unknown }).reaction, 'up');
  }
});

test('decide leaves a post-local key to the database [holds]', () => {
  assert.equal(decide(request('x-1f600'), I).ok, true);
});
