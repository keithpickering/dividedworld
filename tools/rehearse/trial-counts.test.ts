// What the trial counts by setup (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7, "The counts"), and the rule that chooses a setup (design section 6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseSetup, countBySetup, type RunResult } from './trial-counts.ts';
import type { Score, Setup } from './trial.ts';

const setups: Setup[] = [{ key: 'a', prompts: 'new', talk: true, decides: 'light' }, { key: 'b', prompts: 'new', talk: false, decides: 'strong' }];
const run = (over: Partial<RunResult>): RunResult => ({
  setup: 'a', situation: 's', repeat: 0, boss: 'x', status: 'ok', error: null, shown: { moves: [], closing: null }, moves: [], dropped: [], failedParts: [], said: [],
  talk: null, settled: null, cost: 0, talkMs: 0, restMs: 0, ...over,
});
const count = (runs: RunResult[]) => countBySetup(runs, { setups, deadlineMs: 100, talkStop: 3, leakWords: ['Portal', 'alt'], repeats: 3 });

test('each setup counts its own meetings, moves by kind, drops by predicate, cost and time', () => {
  const [a, b] = count([
    run({ moves: ['renameBoard', 'createBoard'], dropped: ['heldBack'], cost: 100, talkMs: 150, restMs: 50 }),
    run({ status: 'failed', moves: ['renameBoard'], dropped: ['heldBack'], failedParts: ['staff: failed'], cost: 300, talkMs: 10, restMs: 120 }),
    run({ setup: 'b', cost: 7 }),
  ]);
  assert.equal(a!.setup, 'a');
  assert.deepEqual([a!.meetings, a!.ok, a!.moves, a!.dropped], [2, 1, { renameBoard: 2, createBoard: 1 }, { heldBack: 2 }]);
  assert.deepEqual(a!.failedParts, { 'staff: failed': 1 });
  assert.deepEqual([a!.costPerMeeting, a!.talkMs, a!.restMs, a!.talkOver, a!.restOver], [200, 80, 85, 1, 1]);
  assert.deepEqual([b!.meetings, b!.costPerMeeting], [1, 7]);
});

test('talks are counted by how they ended and length, agreed things as done or not, and leaks in closings, talk posts and moves\' words', () => {
  const talk = (n: number, ended: string) => ({ ended, failed: [], turns: Array.from({ length: n }, () => ({ staff: 'x', body: 'plain words' })) });
  const [a] = count([
    run({ talk: talk(3, 'stopped'), settled: [{ what: 'w', done: true }, { what: 'v', done: false }], shown: { moves: [], closing: 'the Portal is open' } }),
    run({ talk: { ended: 'settled', failed: [], turns: [{ staff: 'x', body: 'my alt, and salt' }] }, settled: [], said: ['portal portal'] }),
  ]);
  assert.deepEqual(a!.ended, { stopped: 1, settled: 1 });
  assert.deepEqual([a!.talks, a!.posts, a!.atStop, a!.agreedDone, a!.agreedNot], [2, 4, 1, 1, 1]);
  assert.deepEqual(a!.leaks, { Portal: 2, alt: 1 });
});

test('how alike a setup\'s closing posts are is the five-word runs they share; a setup with no meeting has none', () => {
  const said = 'we met and we decided nothing at all';
  const [a, b] = count([run({ shown: { moves: [], closing: said } }), run({ shown: { moves: [], closing: said } })]);
  assert.equal(a!.sameness, 1);
  assert.deepEqual([b!.meetings, b!.costPerMeeting, b!.sameness], [0, 0, 0]);
});

test('a repeat past those every setup held is left out of the sameness, so holding more meetings neither raises nor lowers it', () => {
  const closing = (repeat: number, words: string) => run({ repeat, shown: { moves: [], closing: words } });
  const three = [closing(0, 'one two three four five'), closing(1, 'six seven eight nine ten'), closing(2, 'red orange yellow green blue')];
  assert.equal(count([...three, closing(3, 'one two three four five')])[0]!.sameness, 0);
});

const row = (setup: string, wins: number, replaces: boolean): Score => ({ setup, wins, ties: 0, losses: 0, replaces });
test('the rule chooses the most wins among those that replace, the cheaper between equals, and none where none replaces', () => {
  const cost = (k: string): number => ({ a: 5, b: 3, c: 1 })[k as 'a'] ?? 0;
  assert.equal(chooseSetup([row('a', 6, true), row('b', 5, true), row('c', 8, false)], cost), 'a');
  assert.equal(chooseSetup([row('a', 5, true), row('b', 5, true)], cost), 'b');
  assert.equal(chooseSetup([row('a', 2, false)], cost), null);
});

test('a meeting past the repeats every setup held is in no count: rivals held theirs in different situations, some harder and dearer than others', () => {
  const base = [run({ cost: 100, moves: ['renameBoard'] }), run({ repeat: 1, cost: 100 })];
  const extra = run({ repeat: 3, status: 'failed', cost: 9_000, talkMs: 500, moves: ['createBoard'], dropped: ['heldBack'], failedParts: ['staff: failed'], said: ['Portal'], settled: [{ what: 'w', done: false }] });
  assert.deepEqual(count([...base, extra])[0], count(base)[0]);
});

test('between two setups that replace with equal wins the cheaper is chosen whichever comes first', () => {
  const cost = (k: string): number => ({ a: 3, b: 5 })[k as 'a'] ?? 0;
  assert.equal(chooseSetup([row('b', 5, true), row('a', 5, true)], cost), 'a');
  assert.equal(chooseSetup([row('a', 5, true), row('b', 5, true)], cost), 'a');
});
