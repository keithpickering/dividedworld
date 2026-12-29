// The second trial (docs/plans/2026-12-29-talk-before-opus-plan.md, Task 1): which runs are held, which are set side by side
// unnamed and how the picks are scored; and that the first trial is as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SECOND_CAP_DOLLARS, SECOND_SETUPS, secondPairs, secondRuns, secondScore } from './second-trial.ts';
import { SETUPS, score, type PairKey, type Pick, type Run } from './trial.ts';

const SITUATIONS = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i'];
const ROSTER = ['ann', 'bob', 'cat', 'dan'];

const bossOf = (s: number, r: number) => ROSTER[(s + r) % 4]!;
/** The 24 runs the Spec names. */
const RUNS: readonly Run[] = SITUATIONS.flatMap((situation, s) => [
  { setup: 'opus', situation, repeat: 0, boss: bossOf(s, 0) },
  { setup: 'opus-talk', situation, repeat: 0, boss: bossOf(s, 0) },
  { setup: 'opus-talk', situation, repeat: 1, boss: bossOf(s, 1) },
]);
const line = (r: Run) => `${r.setup}/${r.situation}/${r.repeat}/${r.boss}`;
const held = (runs: readonly Run[] = RUNS) => runs.map((r) => ({ ...r, shown: { moves: [`move of ${line(r)}`], closing: `post of ${line(r)}` } }));

test('the second trial has two setups, in order: opus, and opus with the talk, both on the new prompts and the strong tier', () => {
  assert.deepEqual(SECOND_SETUPS.map((s) => [s.key, s.prompts, s.talk, s.decides]), [['opus', 'new', false, 'strong'], ['opus-talk', 'new', true, 'strong']]);
});

test('the second trial\'s cap is 15 dollars', () => {
  assert.equal(SECOND_CAP_DOLLARS, 15);
});

test('24 runs: the talk twice and opus once in each situation, each with the Boss of its situation and repeat', () => {
  const runs = secondRuns({ situations: SITUATIONS, roster: ROSTER });
  assert.equal(runs.length, 24);
  assert.deepEqual(runs.map(line).sort(), RUNS.map(line).sort());
});

test('the 16 paired meetings are held before any second talk, so a trial its cap stops has its pairs first', () => {
  const runs = secondRuns({ situations: SITUATIONS, roster: ROSTER });
  assert.deepEqual(runs.map((r) => r.repeat), [...Array(16).fill(0), ...Array(8).fill(1)]);
});

/** Holds the pairs of `all` to the Spec, for the situations named. */
function checkPairs(all: ReturnType<typeof held>, seed: number, situations: readonly string[] = SITUATIONS) {
  const { pairs, key } = secondPairs(all, seed);
  assert.equal(pairs.length, situations.length, `seed ${seed}`);
  assert.deepEqual(pairs.map((p) => p.situation).sort(), [...situations].sort());
  assert.equal(new Set(pairs.map((p) => p.id)).size, pairs.length);
  assert.deepEqual(Object.keys(key).sort(), pairs.map((p) => p.id).sort());
  for (const p of pairs) {
    const s = SITUATIONS.indexOf(p.situation);
    const sides = key[p.id]!;
    assert.deepEqual([sides.left, sides.right].sort(), ['opus', 'opus-talk']);
    assert.equal(p.boss, bossOf(s, 0));
    for (const side of ['left', 'right'] as const) {
      const source = all.find((h) => h.setup === sides[side] && h.situation === p.situation && h.repeat === 0)!;
      assert.deepEqual(p[side], source.shown, `${side} of ${p.situation}`);
    }
  }
  return { pairs, key };
}

test('8 pairs, one for each situation: the two setups\' first meetings, with the same Boss, and never a second talk', () => {
  checkPairs(held(), 1);
  checkPairs(held([...RUNS].reverse()), 1);
});

test('opus is on the left in exactly four pairs, for seeds 1 to 20', () => {
  const all = held();
  for (let seed = 1; seed <= 20; seed++) {
    const { key } = checkPairs(all, seed);
    assert.equal(Object.values(key).filter((s) => s.left === 'opus').length, 4, `seed ${seed}`);
  }
});

test('the same seed gives the same pairs', () => {
  const one = secondPairs(held(), 7);
  assert.equal(one.pairs.length, 8);
  assert.deepEqual(secondPairs(held(), 7), one);
});

test('a pair\'s id holds no setup\'s key', () => {
  const all = held();
  for (let seed = 1; seed <= 20; seed++) {
    const { pairs } = secondPairs(all, seed);
    assert.equal(pairs.length, 8);
    for (const p of pairs) assert.ok(!p.id.toLowerCase().includes('opus'), p.id);
  }
});

test('a situation whose opus meeting was not held has no pair', () => {
  const all = held().filter((h) => !(h.setup === 'opus' && h.situation === 'q'));
  checkPairs(all, 1, SITUATIONS.slice(1));
});

test('a situation whose first talk meeting was not held has no pair, though its second was', () => {
  const all = held().filter((h) => !(h.setup === 'opus-talk' && h.repeat === 0 && h.situation === 'w'));
  checkPairs(all, 1, SITUATIONS.filter((s) => s !== 'w'));
});

/** A key with a pair for each letter of `how`, the sides alternating, and the picks it spells: w the talk won, l it lost, t tie, anything else unpicked. */
function judged(how: string) {
  const key: Record<string, { left: string; right: string }> = {};
  const picks: Record<string, Pick> = {};
  [...how].forEach((c, i) => {
    const id = `p${i}`;
    const onLeft = i % 2 === 0;
    key[id] = onLeft ? { left: 'opus-talk', right: 'opus' } : { left: 'opus', right: 'opus-talk' };
    if (c === 'w') picks[id] = onLeft ? 'left' : 'right';
    if (c === 'l') picks[id] = onLeft ? 'right' : 'left';
    if (c === 't') picks[id] = 'tie';
  });
  return { key: key as PairKey, picks };
}
const rowOf = (how: string) => {
  const { key, picks } = judged(how);
  return secondScore(picks, key);
};
const row = (wins: number, ties: number, losses: number, replaces: boolean) => ({ setup: 'opus-talk', wins, ties, losses, replaces });

test('the score is the talk\'s row: its wins, its ties and the rest of the pairs as losses', () => {
  assert.deepEqual(rowOf('wwwllttt'), row(3, 3, 2, true));
  assert.deepEqual(rowOf('wlllllll'), row(1, 0, 7, false));
});

test('the talk replaces opus where its wins and ties are at least half of the pairs', () => {
  assert.deepEqual(rowOf('wwwwllll'), row(4, 0, 4, true));
  assert.deepEqual(rowOf('wwttllll'), row(2, 2, 4, true));
  assert.deepEqual(rowOf('ttttllll'), row(0, 4, 4, true));
  assert.deepEqual(rowOf('wwwlllll'), row(3, 0, 5, false));
});

test('half is of the pairs in the key, however many there are', () => {
  assert.deepEqual(rowOf('wwwlll'), row(3, 0, 3, true));
  assert.deepEqual(rowOf('wwwllll'), row(3, 0, 4, false));
  assert.deepEqual(rowOf('wwwwlll'), row(4, 0, 3, true));
});

test('a pair left unpicked counts for opus, and among the losses', () => {
  assert.deepEqual(rowOf('www-----'), row(3, 0, 5, false));
  assert.deepEqual(rowOf('wwww----'), row(4, 0, 4, true));
  assert.deepEqual(rowOf('--------'), row(0, 0, 8, false));
});

test('with an empty key the talk\'s row is zeros and replaces nothing', () => {
  assert.deepEqual(secondScore({}, {}), row(0, 0, 0, false));
});

test('[holds] the first trial has its six setups and no talk on opus, and its score has its five rows', () => {
  assert.deepEqual(SETUPS.map((s) => s.key), ['opus-old', 'opus', 'sonnet', 'haiku-talk-old', 'haiku-talk', 'haiku-talk-sonnet']);
  const key: PairKey = { p0: { left: 'sonnet', right: 'opus' }, p1: { left: 'opus', right: 'haiku-talk' } };
  const rows = score({ p0: 'left', p1: 'left' }, key);
  assert.deepEqual(rows.map((r) => [r.setup, r.wins, r.ties, r.losses, r.replaces]), [
    ['opus-old', 0, 0, 0, false], ['sonnet', 1, 0, 0, true], ['haiku-talk-old', 0, 0, 0, false], ['haiku-talk', 0, 0, 1, false], ['haiku-talk-sonnet', 0, 0, 0, false],
  ]);
});
