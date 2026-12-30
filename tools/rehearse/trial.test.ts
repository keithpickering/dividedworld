// The builder's own cases for the trial (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7): what the acceptance tests leave open, mostly that whoever picks cannot work out
// which side is which, and that a line of picks survives a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETUPS, blindPairs, leaks, readPicks, sameness, score, trialRuns, writePicks, type Pick, type Run, type Setup, type Shown } from './trial.ts';

/** More rivals than the trial has now, and more than its repeats, which is the harder case for the pairs. */
const RIVALS = ['r1', 'r2', 'r3', 'r4'];
const FIVE: readonly Setup[] = ['opus', ...RIVALS].map((key) => ({ key, prompts: 'new', decides: 'steady' }));
const SITUATIONS = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'];
const runs = (setups = FIVE, repeats = 3) => trialRuns({ setups, situations: SITUATIONS, roster: ['a', 'b', 'c', 'd'], repeats });
const shownFor = (r: Run): Shown => ({ moves: [], closing: `${r.setup}/${r.situation}/${r.repeat}` });
const shown = (of: readonly Run[]) => of.map((r) => ({ ...r, shown: shownFor(r) }));
const held = (keep: (r: Run) => boolean = () => true) => shown(runs().filter(keep));

/** Each pair of a page, as which rival it sets against the yardstick, on which side, and which repeat. */
function read(seed: number, all = held(), against = RIVALS) {
  const { pairs, key } = blindPairs(all, seed, against);
  return pairs.map((p, at) => {
    const yardLeft = key[p.id]!.left === 'opus';
    const rival = key[p.id]![yardLeft ? 'right' : 'left'];
    const repeat = Number(p.left.closing!.split('/')[2]);
    return { at, id: p.id, situation: p.situation, rival, yardLeft, repeat };
  });
}

test('every setup is equally far whenever the runs stop: by repeat, then situation, then setup', () => {
  const all = runs(SETUPS);
  assert.deepEqual(all.slice(0, 5).map((r) => [r.repeat, r.situation, r.setup]), [
    ...SETUPS.map((s) => [0, 's1', s.key]),
    [0, 's2', 'opus-old'], [0, 's2', 'opus'],
  ]);
  assert.equal(all[24]!.repeat, 1);
  assert.equal(all.find((r) => r.situation === 's4' && r.repeat === 2)!.boss, 'b');
});

test('the trial as it is, one cheaper setup and three repeats: a pair in each situation, no meeting in two, and the yardstick on the left in half, seeds 1 to 20', () => {
  const all = shown(runs(SETUPS));
  for (let seed = 1; seed <= 20; seed++) {
    const { pairs, key } = blindPairs(all, seed);
    assert.deepEqual(pairs.map((p) => p.situation).sort(), SITUATIONS);
    assert.equal(new Set(pairs.flatMap((p) => [p.left.closing, p.right.closing])).size, 16, `seed ${seed}`);
    assert.ok(Object.values(key).every((k) => [k.left, k.right].sort().join(' ') === 'opus sonnet'));
    assert.equal(Object.values(key).filter((k) => k.left === 'opus').length, 4, `seed ${seed}`);
  }
});

test('with as many repeats as rivals no meeting is in two pairs, and each rival still meets the yardstick once in each situation, seeds 1 to 20', () => {
  const all = shown(runs(FIVE, 4));
  for (let seed = 1; seed <= 20; seed++) {
    const { pairs } = blindPairs(all, seed, RIVALS);
    assert.equal(pairs.length, 32);
    assert.equal(new Set(pairs.flatMap((p) => [p.left.closing, p.right.closing])).size, 64, `seed ${seed}`);
    assert.equal(new Set(read(seed, all).map((p) => `${p.rival}/${p.situation}`)).size, 32);
    assert.ok(pairs.every((p) => all.filter((r) => r.shown === p.left || r.shown === p.right).every((r) => r.boss === p.boss)));
  }
});

test('with three repeats alone a situation shows all three, the doubled one far apart and spread evenly over the rivals', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const all = read(seed);
    const second = new Map<string, number>();
    for (const s of SITUATIONS) {
      const mine = all.filter((p) => p.situation === s);
      assert.equal(new Set(mine.map((p) => p.repeat)).size, 3, `seed ${seed} ${s}`);
      const twice = mine.filter((p) => mine.some((q) => q !== p && q.repeat === p.repeat));
      assert.equal(twice.length, 2);
      assert.ok(twice[1]!.at - twice[0]!.at >= 17, `seed ${seed} ${s}: ${twice[0]!.at} and ${twice[1]!.at}`);
      second.set(twice[1]!.rival, (second.get(twice[1]!.rival) ?? 0) + 1);
    }
    assert.deepEqual(RIVALS.map((r) => second.get(r)), [2, 2, 2, 2], `seed ${seed}`);
  }
});

test('the page runs in four rounds of the eight situations, and each rival has the yardstick on the left in half its pairs', () => {
  const all = read(5);
  for (let round = 0; round < 4; round++) assert.equal(new Set(all.slice(round * 8, round * 8 + 8).map((p) => p.situation)).size, 8);
  for (const rival of RIVALS) assert.equal(all.filter((p) => p.rival === rival && p.yardLeft).length, 4, rival);
  assert.notDeepEqual(read(6).map((p) => [p.situation, p.rival]), all.map((p) => [p.situation, p.rival]));
});

test('a repeat is one where both sides are held, and still a different one where it can be', () => {
  const all = read(2, held((r) => !(r.situation === 's1' && ((r.setup === 'r1' && r.repeat !== 1) || (r.setup === 'opus' && r.repeat === 0)))));
  const mine = all.filter((p) => p.situation === 's1');
  assert.equal(mine.length, 4);
  assert.equal(mine.find((p) => p.rival === 'r1')!.repeat, 1);
  assert.deepEqual([...new Set(mine.map((p) => p.repeat))].sort(), [1, 2]);
});

test('an id is a short code with no vowel, and another seed or other words give other ids', () => {
  const ids = (seed: number, all = held()) => blindPairs(all, seed, RIVALS).pairs.map((p) => p.id);
  for (const id of ids(1)) assert.match(id, /^[bcdfghjkmnpqrstvwxz][bcdfghjkmnpqrstvwxz2-9]{4}$/);
  const other = held().map((r) => ({ ...r, shown: { moves: [], closing: `again ${r.shown.closing}` } }));
  for (const changed of [ids(2), ids(1, other)]) assert.equal(changed.filter((id) => ids(1).includes(id)).length, 0);
  assert.equal(new Set(ids(1, held().map((r) => ({ ...r, shown: { moves: [], closing: null } })))).size, 32);
});

test('a line of picks is read through what a phone and a chat put around it', () => {
  const want = { k3f9x: 'left', b7dq2: 'tie', m2m2m: 'right' };
  for (const line of [
    'k3f9x=left b7dq2=tie m2m2m=right',
    '  k3f9x=left \n\t b7dq2=tie\r\n m2m2m=right  ',
    'Here are mine: “k3f9x=left b7dq2=tie m2m2m=right” — done…',
    "'K3f9x=Left b7dq2 = Tie, m2m2m=RIGHT.'",
    'k3f9x＝left\u00a0b7dq2=\ntie\u200b m2m2m: right',
    '`k3f9x=left` `b7dq2=tie` `m2m2m=right`',
  ]) assert.deepEqual(readPicks(line), want, line);
  assert.deepEqual(readPicks('k3f9x=leftover b7dq2=ties nothing here'), {});
});

test('a key like __proto__ is a key like any other', () => {
  const picks = readPicks('__proto__=left constructor=tie');
  assert.deepEqual(Object.keys(picks), ['__proto__', 'constructor']);
  assert.equal(Object.getPrototypeOf(picks), Object.prototype);
  assert.equal(writePicks(picks), '__proto__=left constructor=tie');
  const rows = score({}, { constructor: { left: 'sonnet', right: 'opus' } });
  assert.deepEqual(rows.find((r) => r.setup === 'sonnet'), { setup: 'sonnet', wins: 0, ties: 0, losses: 1, replaces: false });
});

test('a leaked word is found beside punctuation, and not beside an accented letter', () => {
  assert.deepEqual(leaks("the alt's (Portal) éalt", ['Portal', 'alt', 'éal']), ['Portal', 'alt']);
  assert.deepEqual(leaks('saltéd altée', ['alt']), []);
});

test('an apostrophe, straight or curly, does not split a word', () => {
  assert.equal(sameness(["we don't like it much", 'we don’t like it much']), 1);
  assert.equal(sameness(["we don't like it", "we don't like it"]), 0);
});

