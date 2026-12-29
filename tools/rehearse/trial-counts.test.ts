// What the trial counts by setup (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7, "The counts"), and the rule that chooses a setup (design section 6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseSetup, countBySetup, type RunResult } from './trial-counts.ts';
import type { Score, Setup } from './trial.ts';

const setups: Setup[] = [{ key: 'a', prompts: 'new', decides: 'light' }, { key: 'b', prompts: 'new', decides: 'strong' }];
const run = (over: Partial<RunResult>): RunResult => ({
  setup: 'a', situation: 's', repeat: 0, boss: 'x', status: 'ok', error: null, shown: { moves: [], closing: null }, moves: [], dropped: [], failedParts: [], said: [],
  cost: 0, ms: 0, ...over,
});
const count = (runs: RunResult[]) => countBySetup(runs, { setups, deadlineMs: 100, leakWords: ['Portal', 'alt'] });

test('each setup counts its own meetings, moves by kind, drops by predicate, cost and time', () => {
  const [a, b] = count([
    run({ moves: ['renameBoard', 'createBoard'], dropped: ['heldBack'], cost: 100, ms: 150 }),
    run({ status: 'failed', moves: ['renameBoard'], dropped: ['heldBack'], failedParts: ['staff: failed'], cost: 300, ms: 100 }),
    run({ setup: 'b', cost: 7 }),
  ]);
  assert.equal(a!.setup, 'a');
  assert.deepEqual([a!.meetings, a!.ok, a!.moves, a!.dropped], [2, 1, { renameBoard: 2, createBoard: 1 }, { heldBack: 2 }]);
  assert.deepEqual(a!.failedParts, { 'staff: failed': 1 });
  assert.deepEqual([a!.costPerMeeting, a!.ms, a!.over], [200, 125, 1]);
  assert.deepEqual([b!.meetings, b!.costPerMeeting], [1, 7]);
});

test('a leak word is counted once for each text that holds it, in the closing posts and in the moves\' words', () => {
  const [a] = count([run({ shown: { moves: [], closing: 'the Portal is open' } }), run({ said: ['portal portal', 'my alt, and salt'] })]);
  assert.deepEqual(a!.leaks, { Portal: 2, alt: 1 });
});

test('how alike a setup\'s closing posts are is the five-word runs they share; a setup with no meeting has none', () => {
  const said = 'we met and we decided nothing at all';
  const [a, b] = count([run({ shown: { moves: [], closing: said } }), run({ shown: { moves: [], closing: said } })]);
  assert.equal(a!.sameness, 1);
  assert.deepEqual([b!.meetings, b!.costPerMeeting, b!.sameness], [0, 0, 0]);
});

const row = (setup: string, wins: number, replaces: boolean): Score => ({ setup, wins, ties: 0, losses: 0, replaces });
test('the rule chooses the most wins among those that replace, the cheaper between equals, and none where none replaces', () => {
  const cost = (k: string): number => ({ a: 5, b: 3, c: 1 })[k as 'a'] ?? 0;
  assert.equal(chooseSetup([row('a', 6, true), row('b', 5, true), row('c', 8, false)], cost), 'a');
  assert.equal(chooseSetup([row('a', 5, true), row('b', 5, true)], cost), 'b');
  assert.equal(chooseSetup([row('a', 2, false)], cost), null);
});

test('between two setups that replace with equal wins the cheaper is chosen whichever comes first', () => {
  const cost = (k: string): number => ({ a: 3, b: 5 })[k as 'a'] ?? 0;
  assert.equal(chooseSetup([row('b', 5, true), row('a', 5, true)], cost), 'a');
  assert.equal(chooseSetup([row('a', 5, true), row('b', 5, true)], cost), 'a');
});
