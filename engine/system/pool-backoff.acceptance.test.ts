import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_STRENGTHS, backOff, keepOdds, pick, seededRng, type Candidate, type Chain } from './pool.ts';

// The staff loop, Task 2 (docs/plans/2026-12-21-staff-loop-plan.md): the back-off and the re-aim, in plain code. Chains are `pool_chains`'s objects; a candidate that
// quotes a post whose chain is deep is kept with the odds `keepOdds` gives, re-aimed at the player who spoke up, or left out.
//
// Not decided by the Spec, so not asserted: the order of `backedOff`; which chain's reaim a candidate takes when the chains of two of its quoted posts name different re-aims (no case
// here has two); the depth `backedOff` reports for a persona and thread whose candidates were partly kept; a chain with the same `act` listed twice.

const DAY = '2026-11-04';
const T = 'thread-T';
const P = 'post-P';

const cand = (staff: string, thread: string | null, quoting: string | null, o: Partial<Candidate> = {}): Candidate =>
  ({ staff, office: 'member', trigger: 'named', thread, quoting, act: quoting, subject: null, mustSpin: false, ...o });
const chain = (act: string, depth: number, o: Partial<Chain> = {}): Chain => ({ act, thread: T, depth, authors: ['fangame', 'ontopic'].slice(0, Math.max(depth, 1)), reaim: null, ...o });
const sortedBack = <B extends { staff: string; thread: string }>(b: readonly B[]) => [...b].sort((x, y) => (x.staff + x.thread < y.staff + y.thread ? -1 : 1));
const deepFreeze = <V,>(v: V): V => {
  if (v !== null && typeof v === 'object') { Object.freeze(v); for (const k of Object.values(v)) deepFreeze(k); }
  return v;
};
const days = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10));
const near = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) < 1e-9, `${what}: ${got}, not ${want}`);

// ---- keepOdds ----

test('keepOdds is 1 when the depth is below 1, whatever keep is', () => {
  for (const keep of [0, 0.25, 0.5, 1, 2, -1]) {
    assert.equal(keepOdds(0, keep), 1, `depth 0, keep ${keep}`);
    assert.equal(keepOdds(-3, keep), 1, `depth -3, keep ${keep}`);
  }
});

test('keepOdds is 1 when keep is 1 or more, at any depth', () => {
  for (const depth of [1, 2, 5, 12]) {
    assert.equal(keepOdds(depth, 1), 1, `depth ${depth}, keep 1`);
    assert.equal(keepOdds(depth, 1.5), 1, `depth ${depth}, keep 1.5`);
  }
});

test('keepOdds is 0 when keep is 0 or less and the depth is at least 1', () => {
  for (const depth of [1, 2, 7]) {
    assert.equal(keepOdds(depth, 0), 0, `depth ${depth}, keep 0`);
    assert.equal(keepOdds(depth, -0.5), 0, `depth ${depth}, keep -0.5`);
  }
});

test('keepOdds is keep to the power of the depth otherwise', () => {
  near(keepOdds(1, 0.5), 0.5, 'depth 1, keep 0.5');
  near(keepOdds(2, 0.5), 0.25, 'depth 2, keep 0.5');
  near(keepOdds(3, 0.5), 0.125, 'depth 3, keep 0.5');
  near(keepOdds(2, 0.9), 0.81, 'depth 2, keep 0.9');
  near(keepOdds(12, 0.5), 0.5 ** 12, 'depth 12, keep 0.5');
});

// ---- the table of backOff ----

test('a quoted post whose chain is depth 0 is kept as it is', () => {
  const c = cand('ontopic', T, 'A');
  const out = backOff([c], [chain('A', 0)], 0.5, DAY);
  assert.deepEqual(out.kept, [c]);
  assert.deepEqual(out.backedOff, []);
});

test('a candidate whose quoted post has no chain among the chains is kept as it is', () => {
  const c = cand('ontopic', T, 'A');
  const out = backOff([c], [chain('Z', 4, { reaim: P })], 0.5, DAY);
  assert.deepEqual(out.kept, [c]);
  assert.deepEqual(out.backedOff, []);
  assert.deepEqual(backOff([c], [], 0.5, DAY).kept, [c]);
});

test('a candidate that quotes nothing is kept as it is, whatever the chains say', () => {
  const c = cand('ontopic', null, null);
  const out = backOff([c], [chain('A', 5, { reaim: P })], 0.5, DAY);
  assert.deepEqual(out.kept, [c]);
  assert.deepEqual(out.backedOff, []);
});

test('with keep 1 a candidate on a deep chain is kept as it is', () => {
  const c = cand('ontopic', T, 'A');
  const out = backOff([c], [chain('A', 3, { reaim: P })], 1, DAY);
  assert.deepEqual(out.kept, [c]);
  assert.deepEqual(out.backedOff, []);
});

test('with keep 0 a depth 1 chain with no re-aim leaves the candidate out, and the record says dropped at depth 1', () => {
  const out = backOff([cand('ontopic', T, 'A')], [chain('A', 1)], 0, DAY);
  assert.deepEqual(out.kept, []);
  assert.deepEqual(out.backedOff, [{ staff: 'ontopic', thread: T, depth: 1, outcome: 'dropped' }]);
});

test('with keep 0 a depth 2 chain with a re-aim turns the candidate into a re-aim at that post, and the record says reaimed at depth 2', () => {
  const c = cand('ontopic', T, 'A', { office: 'mod', trigger: 'oldFlame', subject: 'char-flame' });
  const out = backOff([c], [chain('A', 2, { reaim: P })], 0, DAY);
  assert.deepEqual(out.kept, [{ ...c, quoting: P, act: P, subject: null, reaimed: true }]);
  assert.equal(out.kept[0]!.office, 'mod', 'its office is kept');
  assert.equal(out.kept[0]!.trigger, 'oldFlame', 'its trigger is kept');
  assert.equal(out.kept[0]!.thread, T);
  assert.deepEqual(out.backedOff, [{ staff: 'ontopic', thread: T, depth: 2, outcome: 'reaimed' }]);
});

test('two personas re-aiming at the same post: exactly one keeps it, the one with the lowest draw, on every run and in either order', () => {
  const a = cand('ontopic', T, 'A');
  const b = cand('fangame', T, 'B');
  const chains = [chain('A', 2, { reaim: P }), chain('B', 2, { reaim: P })];
  const low = (staff: string) => seededRng(`kayfabb-reaim:${DAY}:${P}:${staff}`)();
  const winner = low('ontopic') < low('fangame') ? 'ontopic' : 'fangame';
  const loser = winner === 'ontopic' ? 'fangame' : 'ontopic';
  for (const order of [[a, b], [b, a]]) {
    for (let run = 0; run < 3; run++) {
      const out = backOff(order, chains, 0, DAY);
      assert.equal(out.kept.length, 1, 'one re-aim');
      assert.equal(out.kept[0]!.staff, winner);
      assert.equal(out.kept[0]!.quoting, P);
      assert.equal(out.kept[0]!.reaimed, true);
      assert.deepEqual(sortedBack(out.backedOff), sortedBack([{ staff: winner, thread: T, depth: 2, outcome: 'reaimed' }, { staff: loser, thread: T, depth: 2, outcome: 'dropped' }]));
    }
  }
});

test('the winner of a contested re-aim is drawn from the day, the post and the persona: some day it is the other persona', () => {
  const chains = [chain('A', 2, { reaim: P }), chain('B', 2, { reaim: P })];
  const winners = new Set(days(40).map((d) => backOff([cand('ontopic', T, 'A'), cand('fangame', T, 'B')], chains, 0, d).kept[0]!.staff));
  assert.deepEqual([...winners].sort(), ['fangame', 'ontopic']);
});

test('one persona with two candidates on deep chains in one thread re-aims once, with the first of them', () => {
  const first = cand('ontopic', T, 'A', { trigger: 'named' });
  const second = cand('ontopic', T, 'B', { trigger: 'quoted' });
  const chains = [chain('A', 1, { reaim: P }), chain('B', 4, { reaim: P })];
  const out = backOff([first, second], chains, 0, DAY);
  assert.equal(out.kept.length, 1, 'one re-aim for ontopic');
  assert.equal(out.kept[0]!.trigger, 'named', 'the first in the order given');
  assert.equal(out.kept[0]!.quoting, P);
  assert.deepEqual(out.backedOff, [{ staff: 'ontopic', thread: T, depth: 4, outcome: 'reaimed' }], 'one entry for the persona and thread, at the deepest depth');
  const swapped = backOff([second, first], chains, 0, DAY);
  assert.equal(swapped.kept.length, 1);
  assert.equal(swapped.kept[0]!.trigger, 'quoted', 'and the first in the order given is the other one when the order is the other');
});

test('a candidate that must spin is kept as it is, at any depth', () => {
  const c = cand('ontopic', T, 'A', { mustSpin: true });
  const out = backOff([c], [chain('A', 5, { reaim: P })], 0, DAY);
  assert.deepEqual(out.kept, [c]);
  assert.deepEqual(out.backedOff, []);
});

test('a candidate whose trigger is chain is kept as it is, at any depth', () => {
  const c = cand('ontopic', T, 'A', { trigger: 'chain' as never });
  const out = backOff([c], [chain('A', 5, { reaim: P })], 0, DAY);
  assert.deepEqual(out.kept, [c]);
  assert.deepEqual(out.backedOff, []);
});

// ---- the draw ----

test('with keep 0.5 at depth 1, each candidate is kept when the seeded draw for its day, persona and thread is below 0.5, and the draw is the Spec\'s', () => {
  const seen = { kept: 0, left: 0 };
  for (const staff of ['ontopic', 'fangame', 'quality-control']) {
    for (let i = 0; i < 30; i++) {
      const thread = `t-${i}`;
      const draw = seededRng(`kayfabb-backoff:${DAY}:${staff}:${thread}`)();
      const out = backOff([cand(staff, thread, 'A')], [chain('A', 1, { thread })], 0.5, DAY);
      assert.equal(out.kept.length, draw < 0.5 ? 1 : 0, `${staff} in ${thread}, draw ${draw}`);
      if (draw < 0.5) seen.kept++; else seen.left++;
    }
  }
  assert.ok(seen.kept > 10 && seen.left > 10, 'both outcomes occur');
});

test('the draw uses the depth of the candidate\'s own quoted post', () => {
  for (let i = 0; i < 30; i++) {
    const thread = `t-${i}`;
    const draw = seededRng(`kayfabb-backoff:${DAY}:ontopic:${thread}`)();
    const out = backOff([cand('ontopic', thread, 'A')], [chain('A', 3, { thread }), chain('B', 1, { thread })], 0.5, DAY);
    assert.equal(out.kept.length, draw < 0.125 ? 1 : 0, `draw ${draw}, depth 3`);
  }
});

test('the same day, persona and thread draw the same number, whatever else is in the lists and in whatever order', () => {
  const target = cand('ontopic', T, 'A');
  const others = [cand('fangame', 'other-1', 'B'), cand('quality-control', T, 'C'), cand('ontopic', 'other-2', 'D', { trigger: 'quoted' }), cand('fangame', null, null)];
  const chains = [chain('A', 1), chain('B', 2, { thread: 'other-1', reaim: P }), chain('C', 1), chain('D', 3, { thread: 'other-2' })];
  for (const day of days(40)) {
    const alone = backOff([target], chains, 0.5, day).kept.some((k) => k.staff === 'ontopic' && k.thread === T);
    assert.equal(alone, seededRng(`kayfabb-backoff:${day}:ontopic:${T}`)() < 0.5, `day ${day}: the draw`);
    const among = backOff([...others.slice(0, 2), target, ...others.slice(2)], [...chains].reverse(), 0.5, day).kept.some((k) => k.staff === 'ontopic' && k.thread === T);
    const reversed = backOff([...others, target].reverse(), chains, 0.5, day).kept.some((k) => k.staff === 'ontopic' && k.thread === T);
    assert.equal(among, alone, `day ${day}`);
    assert.equal(reversed, alone, `day ${day}, reversed`);
  }
});

test('different days draw differently: the same candidate is kept on some days and left out on others', () => {
  const out = new Set(days(40).map((d) => backOff([cand('ontopic', T, 'A')], [chain('A', 1)], 0.5, d).kept.length));
  assert.deepEqual([...out].sort(), [0, 1]);
});

test('over 2,000 days a depth 1 candidate with keep 0.5 is kept 45% to 55% of the time, and a depth 2 candidate 20% to 30%', () => {
  let one = 0;
  let two = 0;
  for (const day of days(2000)) {
    one += backOff([cand('ontopic', T, 'A')], [chain('A', 1)], 0.5, day).kept.length;
    two += backOff([cand('ontopic', T, 'A')], [chain('A', 2)], 0.5, day).kept.length;
  }
  assert.ok(one >= 900 && one <= 1100, `depth 1 kept ${one} of 2000`);
  assert.ok(two >= 400 && two <= 600, `depth 2 kept ${two} of 2000`);
});

// ---- order, purity ----

test('the candidates come back in the order given: those kept, changed into a re-aim or left out', () => {
  const plain = cand('quality-control', null, null);
  const deep = cand('ontopic', T, 'A');
  const spin = cand('fangame', T, 'B', { mustSpin: true });
  const dropped = cand('ontopic', 'other', 'C');
  const out = backOff([plain, deep, spin, dropped], [chain('A', 2, { reaim: P }), chain('B', 5), chain('C', 1, { thread: 'other' })], 0, DAY);
  assert.deepEqual(out.kept, [plain, { ...deep, quoting: P, act: P, subject: null, reaimed: true }, spin]);
});

test('nothing given is changed', () => {
  const cands = deepFreeze([cand('ontopic', T, 'A'), cand('fangame', T, 'B', { subject: 'x' }), cand('quality-control', null, null)]);
  const chains = deepFreeze([chain('A', 2, { reaim: P }), chain('B', 3, { reaim: P })]);
  const before = JSON.stringify([cands, chains]);
  for (const keep of [0, 0.5, 1]) backOff(cands, chains, keep, DAY);
  assert.equal(JSON.stringify([cands, chains]), before);
  assert.equal(backOff(cands, chains, 1, DAY).kept.length, 3, 'and with keep 1 all three are still kept');
});

test('a persona that was not backed off has no entry in backedOff, and one that was has exactly one for each thread', () => {
  const chains = [chain('A', 2, { reaim: P }), chain('B', 1, { thread: 'other' }), chain('C', 0, { thread: 'third' })];
  const out = backOff([cand('ontopic', T, 'A'), cand('ontopic', 'other', 'B'), cand('fangame', 'third', 'C')], chains, 0, DAY);
  assert.deepEqual(sortedBack(out.backedOff), sortedBack([
    { staff: 'ontopic', thread: T, depth: 2, outcome: 'reaimed' },
    { staff: 'ontopic', thread: 'other', depth: 1, outcome: 'dropped' },
  ]));
});

// ---- pick ----

test('pick gives a pick reaimed true when its candidate has it, and false otherwise', () => {
  const settings = { strengths: DEFAULT_STRENGTHS, holdback: 0 };
  const reaimed = pick([cand('ontopic', T, P, { reaimed: true })], {}, 1, 0, seededRng(DAY), settings);
  assert.equal(reaimed.picks.length, 1);
  assert.equal(reaimed.picks[0]!.reaimed, true);
  const plain = pick([cand('ontopic', T, P)], {}, 1, 0, seededRng(DAY), settings);
  assert.equal(plain.picks[0]!.reaimed, false);
  const explicit = pick([cand('ontopic', T, P, { reaimed: false })], {}, 1, 0, seededRng(DAY), settings);
  assert.equal(explicit.picks[0]!.reaimed, false);
});

test('a re-aimed candidate that backOff returns is a pick that says so', () => {
  const { kept } = backOff([cand('ontopic', T, 'A')], [chain('A', 2, { reaim: P })], 0, DAY);
  const picked = pick(kept, {}, 1, 0, seededRng(DAY), { strengths: DEFAULT_STRENGTHS, holdback: 0 });
  assert.equal(picked.picks[0]!.reaimed, true);
  assert.equal(picked.picks[0]!.quoting, P);
  assert.equal(picked.picks[0]!.act, P);
});
