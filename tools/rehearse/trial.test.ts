// The builder's own cases for the trial (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7): what the acceptance tests leave open, mostly that whoever picks cannot work out
// which side is which, and that a line of picks survives a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETUPS, blindPairs, extraRuns, leaks, readPicks, sameness, score, trialRuns, writePicks, type Pick, type Run, type Shown } from './trial.ts';

const RIVALS = ['sonnet', 'haiku-talk-old', 'haiku-talk', 'haiku-talk-sonnet'];
const SITUATIONS = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'];
const runs = () => trialRuns({ setups: SETUPS, situations: SITUATIONS, roster: ['a', 'b', 'c', 'd'], repeats: 3 });
const shownFor = (r: Run): Shown => ({ moves: [], closing: `${r.setup}/${r.situation}/${r.repeat}` });
const held = (keep: (r: Run) => boolean = () => true) => runs().filter(keep).map((r) => ({ ...r, shown: shownFor(r) }));

/** Each pair of a page, as which rival it sets against the yardstick, on which side, and which repeat. */
function read(seed: number, all = held()) {
  const { pairs, key } = blindPairs(all, seed);
  return pairs.map((p, at) => {
    const yardLeft = key[p.id]!.left === 'opus';
    const rival = key[p.id]![yardLeft ? 'right' : 'left'];
    const repeat = Number(p.left.closing!.split('/')[2]);
    return { at, id: p.id, situation: p.situation, rival, yardLeft, repeat };
  });
}

test('every setup is equally far whenever the runs stop: by repeat, then situation, then setup', () => {
  assert.deepEqual(runs().slice(0, 8).map((r) => [r.repeat, r.situation, r.setup]), [
    ...SETUPS.map((s) => [0, 's1', s.key]),
    [0, 's2', 'opus-old'], [0, 's2', 'opus'],
  ]);
  assert.equal(runs()[48]!.repeat, 1);
  assert.equal(runs().find((r) => r.situation === 's4' && r.repeat === 2)!.boss, 'b');
});

test('the 16 extra meetings give each situation a fourth of the yardstick and of one rival, each rival in two situations, with the Boss whose turn it is', () => {
  const roster = ['a', 'b', 'c', 'd'];
  const extra = extraRuns({ situations: SITUATIONS, roster, repeats: 3 });
  assert.equal(extra.length, 16);
  SITUATIONS.forEach((s, i) => {
    const mine = extra.filter((r) => r.situation === s);
    assert.deepEqual(mine.map((r) => [r.setup === 'opus', r.repeat, r.boss]), [[true, 3, roster[(i + 3) % 4]], [false, 3, roster[(i + 3) % 4]]]);
  });
  assert.deepEqual(RIVALS.map((r) => extra.filter((x) => x.setup === r).length), [2, 2, 2, 2]);
});

test('with the extra meetings no meeting is in two pairs, and each rival still meets the yardstick once in each situation, seeds 1 to 20', () => {
  const extra = extraRuns({ situations: SITUATIONS, roster: ['a', 'b', 'c', 'd'], repeats: 3 });
  const all = [...held(), ...extra.map((r) => ({ ...r, shown: shownFor(r) }))];
  for (let seed = 1; seed <= 20; seed++) {
    const { pairs } = blindPairs(all, seed);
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
  const all = read(2, held((r) => !(r.situation === 's1' && ((r.setup === 'sonnet' && r.repeat !== 1) || (r.setup === 'opus' && r.repeat === 0)))));
  const mine = all.filter((p) => p.situation === 's1');
  assert.equal(mine.length, 4);
  assert.equal(mine.find((p) => p.rival === 'sonnet')!.repeat, 1);
  assert.deepEqual([...new Set(mine.map((p) => p.repeat))].sort(), [1, 2]);
});

test('an id is a short code with no vowel, and another seed or other words give other ids', () => {
  const ids = (seed: number, all = held()) => blindPairs(all, seed).pairs.map((p) => p.id);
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

// Taken from the code before the second trial shared these functions.
test('the first trial\'s pairs, ids and sides for a seed are what they were', () => {
  const planned = { situations: ['q', 'w', 'e'], roster: ['ann', 'bob', 'cat', 'dan'], repeats: 3 };
  const held = [...trialRuns({ setups: SETUPS, ...planned }), ...extraRuns(planned)].map((r) => ({ ...r, shown: { moves: [`move of ${r.setup}/${r.situation}/${r.repeat}`], closing: `post of ${r.setup}/${r.situation}/${r.repeat}` } }));
  const { pairs, key } = blindPairs(held, 42);
  assert.deepEqual(pairs.map((p) => [p.id, p.situation, p.boss, key[p.id]!.left, key[p.id]!.right, p.left.closing!.split('/')[2], p.right.closing!.split('/')[2]]), [
    ['n8f65', 'q', 'cat', 'haiku-talk-sonnet', 'opus', '2', '2'], ['cs8tz', 'e', 'cat', 'opus', 'haiku-talk-old', '0', '0'], ['p4w5k', 'w', 'bob', 'opus', 'haiku-talk', '0', '0'],
    ['qx27q', 'w', 'ann', 'haiku-talk-old', 'opus', '3', '3'], ['pbvh7', 'q', 'ann', 'haiku-talk', 'opus', '0', '0'], ['ttmzw', 'e', 'ann', 'opus', 'sonnet', '2', '2'],
    ['wt292', 'q', 'bob', 'opus', 'haiku-talk-old', '1', '1'], ['vnddv', 'w', 'dan', 'sonnet', 'opus', '2', '2'], ['ps5zd', 'e', 'dan', 'opus', 'haiku-talk-sonnet', '1', '1'],
    ['xjxg4', 'e', 'bob', 'opus', 'haiku-talk', '3', '3'], ['vd6cv', 'w', 'cat', 'opus', 'haiku-talk-sonnet', '1', '1'], ['fj6rq', 'q', 'dan', 'sonnet', 'opus', '3', '3'],
  ]);
});
