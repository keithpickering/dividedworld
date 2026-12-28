import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Persona } from '../rules/types.ts';
import type { Memory } from './memory.ts';
import {
  CHAIN_STRENGTH, DEFAULT_STRENGTHS, MENTIONED_STRENGTH, NEW_POSTS_BELOW, TRIGGERS, strengthOf, allowance, backOff, candidates, dayRng, joinOdds, joiners, keepOdds, pick, placePick, priorities, priority, seededRng,
  type Candidate, type Chain, type PoolContext, type PoolPhase, type PoolSignals, type PoolPickSettings,
} from './pool.ts';

const DAY = 24 * 60 * 60 * 1000;
const persona = (key: string, beats: string[] = []): Persona => ({ key, name: key, beats, voice: 'chat' }) as unknown as Persona;
const ROSTER = [persona('boss1'), persona('old'), persona('mod1', ['general']), persona('mem1', ['arcade']), persona('wait'), persona('bench'), persona('fresh', ['general'])];
const OFFICES = { boss1: 'boss', old: 'member', mod1: 'mod', mem1: 'member', wait: 'waiting', bench: 'benched', fresh: 'member' };
const CTX: PoolContext = { offices: OFFICES, boards: { b1: 'general', b2: 'arcade' }, characters: { mod1: 'c-mod1', old: 'c-old' }, lockouts: [] };
const none: PoolSignals = { named: [], quoted: [], legacy: [], reversals: [], handovers: [], hot: [], tallies: [] };
const PHASES = {
  honeymoon: { days: 14, weeklyMoves: 2, bankCap: 4, moveExpiryMostDays: 7 },
  reign: { weeklyMoves: 5, bankCap: 10, moveExpiryMostDays: 28 },
  meltdown: { days: 21, weeklyMoves: 8, bankCap: 14, moveExpiryMostDays: 42 },
};
// A 100-day season: the meltdown begins on day 79.
const PHASE: PoolPhase = { season: { startsAt: 0, endsAt: 100 * DAY }, since: 40 * DAY, until: 41 * DAY, settings: { phases: PHASES }, boss: 'boss1', predecessor: 'old' };
const memory = (m: Partial<Memory>): Memory => ({ hobby: { name: 'x', since: 'a', from: 'b' }, opinions: [], grudges: [], wheelhouse: [], realWorld: [], marks: [], ...m });
const hot = (over: object = {}) => ({ thread: 't1', board: 'b1', heat: 4, starter: 'c-x', starterStaff: null, staffStarted: false, authors: [], tops: [], boardMaker: null, ...over });
const TOPS = [{ act: 'p1', character: 'c-x' }, { act: 'p2', character: 'c-y' }];
const run = (signals: Partial<PoolSignals>, phase: PoolPhase = PHASE, memories: Record<string, Memory> = {}) =>
  candidates({ ...none, ...signals }, ROSTER, memories, phase, CTX);
const only = (cs: Candidate[], trigger: string) => cs.filter((c) => c.trigger === trigger);

const POOL: PoolPickSettings = { strengths: DEFAULT_STRENGTHS, holdback: 0.2 };

/* -------------------------------------------------------------------------------------------------- the triggers ---- */

test('the triggers are `mentioned`, the design\'s eight and the chain, and the defaults put the first five above the last three; `mentioned` and the chain have no default in the settings', () => {
  assert.deepEqual([...TRIGGERS], ['mentioned', 'named', 'quoted', 'legacy', 'successorStumbles', 'oldFlame', 'homeTurf', 'seasonTurn', 'hotOnBeat', 'chain']);
  assert.equal('chain' in DEFAULT_STRENGTHS, false);
  assert.equal('mentioned' in DEFAULT_STRENGTHS, false);
  for (const t of ['named', 'quoted', 'legacy', 'successorStumbles', 'oldFlame'] as const) assert.equal(DEFAULT_STRENGTHS[t], 5, t);
  for (const t of ['homeTurf', 'seasonTurn', 'hotOnBeat'] as const) assert.equal(DEFAULT_STRENGTHS[t], 2, t);
});

test('named: a post that names a persona is a candidate, in that thread, quoting that post', () => {
  const c = run({ named: [{ staff: 'mod1', act: 'a1', thread: 't1', n: 1 }] });
  assert.deepEqual(c, [{ staff: 'mod1', office: 'mod', trigger: 'named', thread: 't1', quoting: 'a1', act: 'a1', subject: null, mustSpin: false }]);
});

test('mentioned: a post that tags a persona is a candidate, in that thread, quoting that post, ahead of the named ones; signals with no `mentioned` key are read as none', () => {
  assert.equal('mentioned' in none, false);
  assert.deepEqual(run({}), []);
  assert.deepEqual(run({ mentioned: [{ staff: 'mod1', act: 'a1', thread: 't1', n: 1 }] }), [{ staff: 'mod1', office: 'mod', trigger: 'mentioned', thread: 't1', quoting: 'a1', act: 'a1', subject: null, mustSpin: false }]);
  const both = run({ named: [{ staff: 'mem1', act: 'a2', thread: 't2', n: 1 }], mentioned: [{ staff: 'mod1', act: 'a1', thread: 't1', n: 1 }] });
  assert.deepEqual(both.map((c) => [c.staff, c.trigger]), [['mod1', 'mentioned'], ['mem1', 'named']]);
  assert.deepEqual(run({ mentioned: [{ staff: 'wait', act: 'a', thread: 't', n: 1 }, { staff: 'bench', act: 'b', thread: 't', n: 1 }] }), [], 'a waiting or benched persona is never a candidate');
});

test('strengthOf: the settings\' own, else 8 for `mentioned` and the engine\'s default for `chain`', () => {
  assert.equal(MENTIONED_STRENGTH, 8);
  const given = { strengths: DEFAULT_STRENGTHS };
  assert.deepEqual(TRIGGERS.map((t) => [t, strengthOf(given, t)]), [['mentioned', 8], ['named', 5], ['quoted', 5], ['legacy', 5], ['successorStumbles', 5], ['oldFlame', 5], ['homeTurf', 2], ['seasonTurn', 2], ['hotOnBeat', 2], ['chain', 5]]);
  const own = { strengths: { ...DEFAULT_STRENGTHS, mentioned: 1, chain: 9, named: 3 } };
  assert.deepEqual([strengthOf(own, 'mentioned'), strengthOf(own, 'chain'), strengthOf(own, 'named')], [1, 9, 3]);
});

test('pick: with one slot a `mentioned` reason takes it over a `quoted` one, unless the settings make it weaker', () => {
  const cands = run({ quoted: [{ staff: 'mem1', act: 'a2', thread: 't2', n: 1 }], mentioned: [{ staff: 'mod1', act: 'a1', thread: 't1', n: 1 }] });
  for (const day of ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8']) {
    assert.deepEqual(pick(cands, {}, 1, 0, dayRng(day), POOL).picks.map((p) => [p.staff, p.trigger]), [['mod1', 'mentioned']], day);
    const weak = pick(cands, {}, 1, 0, dayRng(day), { strengths: { ...DEFAULT_STRENGTHS, mentioned: 1 }, holdback: 0.2 });
    assert.deepEqual(weak.picks.map((p) => [p.staff, p.trigger]), [['mem1', 'quoted']], day);
  }
});

test('quoted: a post that quotes or replies to a persona\'s post is a candidate in that thread', () => {
  const c = run({ quoted: [{ staff: 'mem1', act: 'a2', thread: 't2', n: 1 }] });
  assert.deepEqual(c, [{ staff: 'mem1', office: 'member', trigger: 'quoted', thread: 't2', quoting: 'a2', act: 'a2', subject: null, mustSpin: false }]);
});

test('legacy: a move ended, kept or reversed fires for its maker, not for its owner at the Act', () => {
  const c = run({ legacy: [{ staff: 'mem1', maker: 'old', move: 'm1', act: 'e1', thread: 'tm1', how: 'reversed', n: 1 }, { staff: 'mod1', maker: 'mod1', move: 'm2', act: 'k1', thread: 'tm2', how: 'kept', n: 1 }] });
  assert.deepEqual(only(c, 'legacy').map((x) => [x.staff, x.act, x.thread, x.quoting]).sort(), [['mod1', 'k1', 'tm2', 'k1'], ['old', 'e1', 'tm1', 'e1']], 'in the move\'s thread, quoting the end or the keep');
});

test('successorStumbles: the Boss entering its meltdown inside the window fires for the Boss before it, and only then', () => {
  const crossing: PoolPhase = { ...PHASE, since: 78.5 * DAY, until: 79.5 * DAY };
  assert.deepEqual(run({}, crossing), [{ staff: 'old', office: 'member', trigger: 'successorStumbles', thread: null, quoting: null, act: null, subject: null, mustSpin: false }]);
  assert.deepEqual(run({}, PHASE), [], 'mid-reign, nothing');
  assert.deepEqual(run({}, { ...PHASE, since: 85 * DAY, until: 86 * DAY }), [], 'already in the meltdown before the window: it entered it earlier');
  assert.deepEqual(run({}, { ...crossing, predecessor: null }), [], 'a Boss with no predecessor stumbles in front of no one');
});

test('successorStumbles: an admin reversal of the Boss\'s move fires for the Boss before it, with the reversal as its act', () => {
  const c = run({ reversals: [{ staff: 'boss1', move: 'm9', act: 'r1', thread: 'tm9' }] });
  assert.deepEqual(c, [{ staff: 'old', office: 'member', trigger: 'successorStumbles', thread: 'tm9', quoting: 'r1', act: 'r1', subject: null, mustSpin: false }]);
});

test('oldFlame: a favorite or a grudge in its memory writing one of the hottest posts fires, in that thread', () => {
  const memories = {
    mod1: memory({ opinions: [{ character: 'c-fav', score: 4, note: '' }, { character: 'c-meh', score: 1, note: '' }] }),
    mem1: memory({ grudges: [{ character: 'c-foe', note: '' }] }),
    fresh: memory({ opinions: [{ character: 'c-meh', score: 1, note: '' }] }),
  };
  const c = only(run({ hot: [hot({ authors: [{ character: 'c-fav', posts: 3, top: 'p-fav' }, { character: 'c-foe', posts: 1, top: 'p-foe' }, { character: 'c-meh', posts: 2, top: 'p-x' }] })] }, PHASE, memories), 'oldFlame');
  assert.deepEqual(c.map((x) => [x.staff, x.thread]).sort(), [['mem1', 't1'], ['mod1', 't1']], 'a score of 1 is not a favorite');
});

test('oldFlame: a persona is never lit by its own character\'s post', () => {
  const memories = { mod1: memory({ opinions: [{ character: 'c-mod1', score: 5, note: '' }] }) };
  assert.deepEqual(only(run({ hot: [hot({ authors: [{ character: 'c-mod1', posts: 3, top: 'pm' }] })] }, PHASE, memories), 'oldFlame'), []);
});

test("oldFlame: quotes the flame's top post, names the flame as its subject, one candidate per flame", () => {
  const memories = { mod1: memory({ opinions: [{ character: 'c-fav', score: 4, note: '' }], grudges: [{ character: 'c-foe', note: '' }] }) };
  const authors = [{ character: 'c-fav', posts: 3, top: 'pf' }, { character: 'c-foe', posts: 1, top: 'pg' }, { character: 'c-nobody', posts: 1, top: 'pn' }];
  const c = only(run({ hot: [hot({ authors })] }, PHASE, memories), 'oldFlame').map((x) => [x.staff, x.thread, x.quoting, x.act, x.subject]).sort();
  assert.deepEqual(c, [['mod1', 't1', 'pf', 'pf', 'c-fav'], ['mod1', 't1', 'pg', 'pg', 'c-foe']]);
});

test('oldFlame: a flame whose author has no top post adds nothing', () => {
  const memories = { mod1: memory({ opinions: [{ character: 'c-fav', score: 4, note: '' }] }) };
  assert.deepEqual(only(run({ hot: [hot({ authors: [{ character: 'c-fav', posts: 3, top: null }] })] }, PHASE, memories), 'oldFlame'), []);
});

test("homeTurf and hotOnBeat quote the thread's top post, with no subject", () => {
  const h = hot({ staffStarted: true, starterStaff: 'mem1', boardMaker: 'old', board: 'b1', tops: TOPS });
  const c = run({ hot: [h] });
  for (const x of [...only(c, 'homeTurf'), ...only(c, 'hotOnBeat')]) assert.deepEqual([x.quoting, x.act, x.subject], ['p1', 'p1', null], x.trigger + ' ' + x.staff);
  assert.ok(only(c, 'homeTurf').length === 2 && only(c, 'hotOnBeat').length === 2);
});

test("homeTurf and hotOnBeat take the runner-up when the top is the persona's own, and drop the candidate when only it posted", () => {
  const own = [{ act: 'pm', character: 'c-mod1' }, { act: 'p2', character: 'c-y' }];
  const c = run({ hot: [hot({ board: 'b1', boardMaker: 'mod1', tops: own })] });
  assert.deepEqual(only(c, 'hotOnBeat').filter((x) => x.staff === 'mod1').map((x) => x.quoting), ['p2']);
  assert.deepEqual(only(c, 'hotOnBeat').filter((x) => x.staff === 'fresh').map((x) => x.quoting), ['pm'], 'to someone else the top is the top');
  assert.deepEqual(only(c, 'homeTurf').map((x) => x.quoting), ['p2']);
  const alone = run({ hot: [hot({ board: 'b1', boardMaker: 'mod1', tops: [{ act: 'pm', character: 'c-mod1' }] })] });
  assert.deepEqual(only(alone, 'hotOnBeat').map((x) => x.staff), ['fresh']);
  assert.deepEqual(only(alone, 'homeTurf'), []);
});

test('pick passes the subject through', () => {
  const c: Candidate = { staff: 'mod1', office: 'mod', trigger: 'oldFlame', thread: 't1', quoting: 'pf', act: 'pf', subject: 'c-fav', mustSpin: false };
  const { picks } = pick([c], {}, 1, 0, dayRng('d'), POOL);
  assert.equal(picks[0]?.subject, 'c-fav');
});

test('hotOnBeat: a hot thread on a board of a persona\'s beats fires for it, and for no one whose beats are elsewhere', () => {
  const c = only(run({ hot: [hot({ board: 'b1', tops: TOPS })] }), 'hotOnBeat');
  assert.deepEqual(c.map((x) => x.staff).sort(), ['fresh', 'mod1']);
  assert.ok(c.every((x) => x.thread === 't1'));
  assert.deepEqual(only(run({ hot: [hot({ board: 'unknown', tops: TOPS })] }), 'hotOnBeat'), [], 'a board with no slug is no one\'s beat');
});

test('homeTurf: a hot thread a persona started fires for it; so does a board it made, once an Act records one', () => {
  const started = only(run({ hot: [hot({ staffStarted: true, starterStaff: 'mem1', board: 'unknown', tops: TOPS })] }), 'homeTurf');
  assert.deepEqual(started, [{ staff: 'mem1', office: 'member', trigger: 'homeTurf', thread: 't1', quoting: 'p1', act: 'p1', subject: null, mustSpin: false }]);
  const made = only(run({ hot: [hot({ boardMaker: 'old', board: 'unknown', tops: TOPS })] }), 'homeTurf');
  assert.deepEqual(made.map((x) => x.staff), ['old']);
  assert.deepEqual(only(run({ hot: [hot({ board: 'unknown', tops: TOPS })] }), 'homeTurf'), [], 'a thread a player started is no persona\'s turf');
});

test('seasonTurn: a handover in the window fires for the Boss that left', () => {
  const c = run({ handovers: [{ season: 4, outgoing: 'old', boss: 'boss1', how: 'rotation', at: 'x', act: 'arr', thread: 'ta' }, { season: 5, outgoing: null, boss: 'mod1', how: 'none', at: 'y', act: null, thread: null }] });
  assert.deepEqual(c, [{ staff: 'old', office: 'member', trigger: 'seasonTurn', thread: 'ta', quoting: 'arr', act: 'arr', subject: null, mustSpin: false }], 'a reply to the arrival');
  const unsaid = run({ handovers: [{ season: 4, outgoing: 'old', boss: 'boss1', how: 'rotation', at: 'x', act: null, thread: null }] });
  assert.deepEqual(unsaid, [{ staff: 'old', office: 'member', trigger: 'seasonTurn', thread: null, quoting: null, act: null, subject: null, mustSpin: false }], 'an arrival not said: thread-null');
});

test('a waiting or benched persona is never a candidate, whatever the signal says', () => {
  const c = run({
    named: [{ staff: 'wait', act: 'a', thread: 't', n: 1 }, { staff: 'bench', act: 'b', thread: 't', n: 1 }],
    legacy: [{ staff: 'x', maker: 'bench', move: 'm', act: 'e', thread: 't', how: 'met', n: 1 }],
    handovers: [{ season: 1, outgoing: 'wait', boss: 'bench', how: 'rotation', at: 'z', act: null, thread: null }],
    hot: [hot({ staffStarted: true, starterStaff: 'bench', board: 'unknown', tops: TOPS })],
  });
  assert.deepEqual(c, []);
  assert.deepEqual(candidates({ ...none, named: [{ staff: 'ghost', act: 'a', thread: 't', n: 1 }] }, ROSTER, {}, PHASE, CTX), [], 'nor a key the roster does not hold');
});

/* ---------------------------------------------------------------------------------------------- priority, allowance ---- */

test('priority is reactions per post, and fewer than three posts counts as new', () => {
  assert.deepEqual(priority({ posts: 4, reactions: 10 }), { value: 2.5, isNew: false });
  assert.deepEqual(priority({ posts: NEW_POSTS_BELOW - 1, reactions: 100 }), { value: 50, isNew: true });
  assert.deepEqual(priority({ posts: 0, reactions: 0 }), { value: 0, isNew: true });
  assert.deepEqual(priorities([{ staff: 'a', posts: 3, reactions: 3 }]), { a: { value: 1, isNew: false } });
});

test('the allowance is the week\'s remainder over the days left, rounded down, and a spent week gives 0', () => {
  const monday = Date.UTC(2026, 10, 2); // 2026-11-02 is a Monday
  assert.equal(allowance(0, 20, monday), 2, '20 over 7 days');
  assert.equal(allowance(6, 20, monday + 3 * DAY), 3, 'Thursday: 14 over 4');
  assert.equal(allowance(14, 20, monday + 6 * DAY), 6, 'Sunday: all that is left');
  assert.equal(allowance(20, 20, monday + 2 * DAY), 0, 'a spent week');
  assert.equal(allowance(25, 20, monday), 0, 'an overspent week is never negative');
  assert.equal(allowance(0, 3, monday), 0, 'a floor can leave a day empty');
});

/* ------------------------------------------------------------------------------------------------------------ pick ---- */

const cand = (staff: string, trigger: Candidate['trigger'] = 'named', thread = 't-' + staff): Candidate => ({ staff, office: 'member', trigger, thread, quoting: null, act: null, subject: null, mustSpin: false });
const veteran = { value: 2, isNew: false };
const rookie = { value: 0, isNew: true };
const PRIOR = (...staff: string[]) => Object.fromEntries(staff.map((s) => [s, veteran]));

type PickFn = typeof pick;
/** The one-per-persona check, over any pick: it throws when a persona is picked twice. */
function onePerPersona(pickFn: PickFn): void {
  const cs = [cand('a'), cand('a', 'quoted'), cand('a', 'hotOnBeat'), cand('b'), cand('b', 'oldFlame')];
  const { picks } = pickFn(cs, PRIOR('a', 'b'), 10, 0, dayRng('d'), POOL);
  assert.deepEqual(picks.map((p) => p.staff).sort(), ['a', 'b'], 'each persona posts once');
}

test('at most one post per persona, whatever it has been triggered by', () => {
  onePerPersona(pick);
});

test('the one-per-persona check goes red against a pick that lets a persona post twice (the poison)', () => {
  // The poison: the real pick, then its first persona posted again, as a forgotten dedupe would leave it.
  const twice: PickFn = (...args) => { const r = pick(...args); return { ...r, picks: [...r.picks, r.picks[0]!] }; };
  assert.throws(() => onePerPersona(twice), /each persona posts once/);
  // And one that skips the per-persona best and keeps every candidate.
  const every: PickFn = (cs, pr, n, t, rng, pool) => ({ picks: cs.slice(0, n).map((c) => ({ ...c, startThread: false, cardSlot: false, mustSpin: false, reaimed: false })), cardSlots: 0 });
  assert.throws(() => onePerPersona(every), /each persona posts once/);
});

test('a persona\'s best candidate is the one that posts: the stronger trigger wins', () => {
  const { picks } = pick([cand('a', 'hotOnBeat'), cand('a', 'named')], PRIOR('a'), 1, 0, dayRng('d'), POOL);
  assert.equal(picks[0]!.trigger, 'named');
});

test('the top scorers post, up to the allowance: strength times priority', () => {
  const cs = [cand('a', 'named'), cand('b', 'hotOnBeat'), cand('c', 'named')];
  const pr = { a: { value: 3, isNew: false }, b: { value: 9, isNew: false }, c: { value: 1, isNew: false } };
  // scores: a 15, b 18, c 5
  assert.deepEqual(pick(cs, pr, 2, 0, dayRng('d'), POOL).picks.map((p) => p.staff), ['b', 'a']);
});

test('a persona the crowd ignores still scores by its trigger: the priority has a floor', () => {
  const { picks } = pick([cand('a', 'hotOnBeat'), cand('b', 'named')], { a: { value: 0, isNew: false }, b: { value: 0, isNew: false } }, 1, 0, dayRng('d'), POOL);
  assert.equal(picks[0]!.staff, 'b');
});

test('the holdback keeps a share of the day\'s posts for new personas, filled from them first', () => {
  // 10 slots at 0.2 hold 2 back. Eight veterans and three rookies, the veterans scoring higher.
  const vets = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8'];
  const rooks = ['r1', 'r2', 'r3'];
  const pr = { ...PRIOR(...vets), ...Object.fromEntries(rooks.map((r) => [r, rookie])) };
  const { picks } = pick([...vets, ...rooks].map((s) => cand(s)), pr, 10, 0, dayRng('d'), POOL);
  assert.equal(picks.length, 10);
  assert.equal(picks.filter((p) => rooks.includes(p.staff)).length, 2, 'two of ten go to rookies though the veterans outscore them');
  assert.equal(picks.filter((p) => vets.includes(p.staff)).length, 8);
});

test('the holdback goes back to the others when there are no new personas, or too few', () => {
  const vets = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6'];
  const none_ = pick(vets.map((s) => cand(s)), PRIOR(...vets), 5, 0, dayRng('d'), POOL);
  assert.equal(none_.picks.length, 5, 'with no rookies all five go to veterans');
  const one = pick([...vets, 'r1'].map((s) => cand(s)), { ...PRIOR(...vets), r1: rookie }, 10, 0, dayRng('d'), { ...POOL, holdback: 0.5 });
  assert.equal(one.picks.length, 7, 'five held for rookies, one rookie: the other four slots return to the rest');
  assert.ok(one.picks.some((p) => p.staff === 'r1'));
});

test('a spent week gives 0 posts, and 0 card slots', () => {
  const got = pick([cand('a'), cand('b')], PRIOR('a', 'b'), 0, 1, dayRng('d'), POOL);
  assert.deepEqual(got, { picks: [], cardSlots: 0 });
});

test('the thread share: the top scorer starts a thread while the week has one left, and no one else does', () => {
  const cs = [cand('a', 'named'), cand('b', 'hotOnBeat'), cand('c', 'quoted')];
  const pr = PRIOR('a', 'b', 'c');
  const withShare = pick(cs, pr, 3, 1, dayRng('d'), POOL).picks;
  assert.deepEqual(withShare.filter((p) => p.startThread).map((p) => p.staff.length), [1]);
  const top = withShare[0]!;
  assert.ok(top.startThread && top.trigger !== 'hotOnBeat', 'the top scorer, not the weakest trigger');
  assert.equal(pick(cs, pr, 3, 0, dayRng('d'), POOL).picks.filter((p) => p.startThread).length, 0, 'none left: none start');
});

test('the allowance left after the posts is the card budget, and the top scorers hold the slots', () => {
  const cs = [cand('a', 'named'), cand('b', 'named'), cand('c', 'hotOnBeat')];
  const got = pick(cs, PRIOR('a', 'b', 'c'), 4, 0, dayRng('d'), POOL);
  assert.equal(got.picks.length, 3);
  assert.equal(got.cardSlots, 1);
  assert.deepEqual(got.picks.map((p) => p.cardSlot), [true, false, false]);
  const full = pick(cs, PRIOR('a', 'b', 'c'), 3, 0, dayRng('d'), POOL);
  assert.equal(full.cardSlots, 0);
  assert.ok(full.picks.every((p) => !p.cardSlot));
});

test('a rerun on the same day picks the same, whatever order the candidates arrive in; another day may break ties otherwise', () => {
  const cs = ['a', 'b', 'c', 'd', 'e', 'f'].map((s) => cand(s));
  const pr = PRIOR('a', 'b', 'c', 'd', 'e', 'f');
  const first = pick(cs, pr, 3, 1, dayRng('2026-11-05'), POOL);
  assert.deepEqual(pick(cs, pr, 3, 1, dayRng('2026-11-05'), POOL), first);
  assert.deepEqual(pick([...cs].reverse(), pr, 3, 1, dayRng('2026-11-05'), POOL), first);
  const others = new Set(Array.from({ length: 30 }, (_, i) => pick(cs, pr, 3, 1, dayRng(`day-${i}`), POOL).picks.map((p) => p.staff).join()));
  assert.ok(others.size > 1, 'ties are broken by the day');
});

test('the seeded generator repeats for a seed and varies across seeds', () => {
  const a = seededRng('x'); const b = seededRng('x'); const c = seededRng('y');
  const take = (r: () => number) => Array.from({ length: 5 }, r);
  assert.deepEqual(take(a), take(b));
  assert.notDeepEqual(take(seededRng('x')), take(c));
  assert.ok(take(seededRng('z')).every((n) => n >= 0 && n < 1));
});

test('a benched or waiting persona is never picked, even when handed to pick as a candidate by the signals', () => {
  const c = run({ named: [{ staff: 'bench', act: 'a', thread: 't', n: 1 }, { staff: 'wait', act: 'b', thread: 't', n: 1 }, { staff: 'mod1', act: 'c', thread: 't', n: 1 }] });
  const { picks } = pick(c, PRIOR('bench', 'wait', 'mod1'), 10, 1, dayRng('d'), POOL);
  assert.deepEqual(picks.map((p) => p.staff), ['mod1']);
});

test('each candidate and each pick carries the office the persona holds now, from ctx.offices', () => {
  const c = run({ named: [{ staff: 'mod1', act: 'a', thread: 't', n: 1 }, { staff: 'boss1', act: 'b', thread: 't', n: 1 }, { staff: 'mem1', act: 'c', thread: 't', n: 1 }] });
  assert.deepEqual(c.map((x) => [x.staff, x.office]).sort(), [['boss1', 'boss'], ['mem1', 'member'], ['mod1', 'mod']]);
  const { picks } = pick(c, PRIOR('boss1', 'mem1', 'mod1'), 10, 0, dayRng('d'), POOL);
  assert.equal(picks.length, 3);
  for (const p of picks) assert.equal(p.office, OFFICES[p.staff as keyof typeof OFFICES], p.staff);
});

test('the tie-breaks do not depend on the order the candidates arrive in, nor on the platform\'s locale', () => {
  // Equal scores, so the day's generator alone breaks the tie, and it is drawn in the sorted order: the order must be total.
  const cs = [cand('a', 'named', 't1'), { ...cand('a', 'named', 't1'), act: 'x2' }, { ...cand('a', 'named', 't1'), act: 'x1' }, cand('b', 'named'), cand('c', 'named'), cand('d', 'quoted'), cand('e', 'named')];
  const want = pick(cs, PRIOR('a', 'b', 'c', 'd', 'e'), 2, 0, dayRng('d'), POOL).picks;
  const perms = (xs: Candidate[]): Candidate[][] => xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
  for (const p of perms(cs.slice(0, 5))) {
    const got = pick([...p, ...cs.slice(5)], PRIOR('a', 'b', 'c', 'd', 'e'), 2, 0, dayRng('d'), POOL).picks;
    assert.deepEqual(got.map((x) => x.staff), want.map((x) => x.staff), 'the same picks for any arrival order');
  }
  // Keys differing only in case order by code unit ('A' < 'B' < 'a'), not by locale ('a' < 'A' < 'B'): the last drawn tie wins.
  let n = 0;
  const rising = () => ++n / 10;
  const got = pick([cand('a'), cand('B'), cand('A')], PRIOR('a', 'B', 'A'), 1, 0, rising, POOL).picks;
  assert.deepEqual(got.map((p) => p.staff), ['a']);
});

test('the holdback is not pushed up by float error: 7 percent of 100 is 7', () => {
  const vets = Array.from({ length: 100 }, (_, i) => 'v' + i);
  const rooks = Array.from({ length: 12 }, (_, i) => 'r' + i);
  const pr = { ...PRIOR(...vets), ...Object.fromEntries(rooks.map((r) => [r, rookie])) };
  const { picks } = pick([...vets, ...rooks].map((s) => cand(s)), pr, 100, 0, dayRng('d'), { ...POOL, holdback: 0.07 });
  assert.equal(picks.length, 100);
  assert.equal(picks.filter((p) => rooks.includes(p.staff)).length, 7, 'exactly seven of a hundred are held for rookies');
});

/* ------------------------------------------------------------------------------------------------------ lockouts ---- */

test('lockouts: a persona locked out of a thread gets no candidate there, keeps its others, and others keep theirs', () => {
  const ctx: PoolContext = { ...CTX, lockouts: [{ staff: 'c-mod1', thread: 't1' }] };
  const signals: PoolSignals = {
    ...none,
    named: [
      { staff: 'mod1', act: 'a1', thread: 't1', n: 1 },
      { staff: 'mod1', act: 'a2', thread: 't2', n: 1 },
      { staff: 'mem1', act: 'a3', thread: 't1', n: 1 },
    ],
    reversals: [],
  };
  const cs = candidates(signals, ROSTER, {}, PHASE, ctx);
  assert.deepEqual(cs.filter((c) => c.staff === 'mod1').map((c) => c.thread), ['t2']);
  assert.deepEqual(cs.filter((c) => c.staff === 'mem1').map((c) => c.thread), ['t1']);
});

test('lockouts: a hot candidate (oldFlame, hotOnBeat, homeTurf) is dropped in the thread, and kept in another', () => {
  const ctx: PoolContext = { ...CTX, lockouts: [{ staff: 'c-mod1', thread: 't1' }] };
  const memories = { mod1: memory({ opinions: [{ character: 'c-fav', score: 4, note: '' }] }) };
  const h = (thread: string) => hot({ thread, board: 'b1', boardMaker: 'mod1', tops: TOPS, authors: [{ character: 'c-fav', posts: 2, top: 'pf' }] });
  const cs = candidates({ ...none, hot: [h('t1'), h('t2')] }, ROSTER, memories, PHASE, ctx).filter((c) => c.staff === 'mod1');
  for (const trigger of ['oldFlame', 'hotOnBeat', 'homeTurf']) {
    assert.deepEqual(cs.filter((c) => c.trigger === trigger).map((c) => c.thread), ['t2'], trigger);
  }
});

test('lockouts: a candidate with no thread (a thread start) is never dropped', () => {
  const ctx: PoolContext = { ...CTX, lockouts: [{ staff: 'c-old', thread: 't1' }] };
  const cs = candidates({ ...none, reversals: [{ staff: 'boss1', act: 'a9', thread: 't1' } as never] }, ROSTER, {}, { ...PHASE, since: 78 * DAY, until: 80 * DAY }, ctx);
  assert.ok(cs.some((c) => c.staff === 'old' && c.thread === null), 'the thread-less stumble stays');
  assert.ok(!cs.some((c) => c.staff === 'old' && c.thread === 't1'), 'the locked thread is dropped');
});

/* ------------------------------------------------------------------------------------------ The System's board ---- */

const SYSCTX: PoolContext = { ...CTX, systemThreads: new Set(['sys']) };
const spinCand = (staff: string, trigger: Candidate['trigger'], mustSpin: boolean): Candidate =>
  ({ ...cand(staff, trigger, mustSpin ? 'sys' : 't-' + staff), quoting: 'q-' + staff, act: 'q-' + staff, mustSpin });
const countedRng = (inner: () => number) => { const f = Object.assign(() => { f.calls++; return inner(); }, { calls: 0 }); return f; };

test('candidates: a chat-voice candidate in a System thread must spin; an old voice or one with no act is dropped; others do not must-spin', () => {
  const sig = (thread: string, act: string | null) => candidates({ ...none, handovers: [{ season: 2, outgoing: 'old', boss: 'boss1', how: 'term', at: 'x', act, thread }] }, ROSTER, {}, PHASE, SYSCTX);
  assert.deepEqual(sig('sys', 'a1').map((c) => c.mustSpin), [true]);
  assert.deepEqual(sig('sys', null), []);
  assert.deepEqual(sig('t1', 'a1').map((c) => c.mustSpin), [false]);
  const voiced = [persona('boss1'), { ...persona('old'), voice: 'oldVoice' } as unknown as Persona];
  const got = candidates({ ...none, named: [{ staff: 'old', act: 'a1', thread: 'sys', n: 1 }] }, voiced, {}, PHASE, SYSCTX);
  assert.deepEqual(got, []);
});

test('pick: the generator is drawn once for each candidate whether or not a must-spin candidate is removed', () => {
  const cs = [spinCand('a', 'named', true), spinCand('b', 'named', false), spinCand('c', 'named', false)];
  for (const left of [0, 1]) {
    const rng = countedRng(dayRng('d'));
    pick(cs, PRIOR('a', 'b', 'c'), 2, left, rng, { strengths: DEFAULT_STRENGTHS, holdback: 0 });
    assert.equal(rng.calls, 3, `threadsLeft ${left}`);
  }
});

test('pick: a must-spin pick that tops the day starts the thread; with no thread left it is removed', () => {
  const cs = [spinCand('a', 'named', true), spinCand('b', 'homeTurf', false)];
  const first = pick(cs, PRIOR('a', 'b'), 2, 1, dayRng('d'), { strengths: DEFAULT_STRENGTHS, holdback: 0 });
  assert.deepEqual(first.picks.map((p) => [p.staff, p.startThread, p.mustSpin]), [['a', true, true], ['b', false, false]]);
  const left0 = pick(cs, PRIOR('a', 'b'), 2, 0, dayRng('d'), { strengths: DEFAULT_STRENGTHS, holdback: 0 });
  assert.deepEqual(left0.picks.map((p) => p.staff), ['b']);
  assert.equal(left0.cardSlots, 1);
});

test('pick: a must-spin pick that does not top the day is removed and its persona posts by its next best', () => {
  const cs = [spinCand('a', 'hotOnBeat', true), spinCand('a', 'quoted', false), spinCand('b', 'named', false)];
  const got = pick(cs, PRIOR('a', 'b'), 2, 1, dayRng('d'), { strengths: DEFAULT_STRENGTHS, holdback: 0 });
  assert.deepEqual(got.picks.map((p) => [p.staff, p.trigger, p.mustSpin]), [['b', 'named', false], ['a', 'quoted', false]]);
});

test('placePick: the table', () => {
  const W = "a thread on The System's board takes no reply, and this pick does not spin off it";
  const at = (o: object) => ({ system: false, threadsLeft: 1, voice: 'chat' as const, beatsBoard: null, ...o });
  const on = (startThread: boolean, act: string | null = 'a1') => ({ startThread, thread: 't1', act });
  assert.deepEqual(placePick(on(true), at({ system: true })), { kind: 'spin' });
  assert.deepEqual(placePick(on(false), at({})), { kind: 'reply' });
  assert.deepEqual(placePick(on(false), at({ system: true })), { kind: 'skip', why: W });
  assert.deepEqual(placePick(on(true), at({ system: true, threadsLeft: 0 })), { kind: 'skip', why: W });
  assert.deepEqual(placePick(on(true), at({ system: true, voice: 'oldVoice' })), { kind: 'skip', why: W });
  assert.deepEqual(placePick(on(true, null), at({ system: true })), { kind: 'skip', why: W });
  assert.deepEqual(placePick(on(true, null), at({ beatsBoard: 'b' })), { kind: 'start', board: 'b' });
  assert.deepEqual(placePick(on(true, null), at({})), { kind: 'reply' });
  const bare = { startThread: false, thread: null, act: null };
  assert.deepEqual(placePick(bare, at({ beatsBoard: 'b' })), { kind: 'start', board: 'b' });
  assert.deepEqual(placePick(bare, at({})), { kind: 'skip', why: 'no board on its beats to start a thread on' });
  assert.deepEqual(placePick(bare, at({ threadsLeft: 0, beatsBoard: 'b' })), { kind: 'skip', why: 'no thread to reply in, and the week has no thread left' });
});

/* ------------------------------------------------------------------------------------- the back-off and the re-aim ---- */

const BDAY = '2026-11-04';
const bcand = (staff: string, thread: string | null, quoting: string | null, o: Partial<Candidate> = {}): Candidate =>
  ({ staff, office: 'member', trigger: 'named', thread, quoting, act: quoting, subject: null, mustSpin: false, ...o });
const bchain = (act: string, depth: number, o: Partial<Chain> = {}): Chain => ({ act, thread: 'T', depth, authors: [], reaim: null, ...o });
const freeze = <V,>(v: V): V => {
  if (v !== null && typeof v === 'object') { Object.freeze(v); for (const k of Object.values(v)) freeze(k); }
  return v;
};

test('keepOdds: 1 below depth 1 or from keep 1, 0 for keep 0 or less at depth 1 or more, else keep to the depth', () => {
  assert.equal(keepOdds(0, 0), 1);
  assert.equal(keepOdds(-1, 0.3), 1);
  assert.equal(keepOdds(4, 1), 1);
  assert.equal(keepOdds(4, 7), 1);
  assert.equal(keepOdds(1, 0), 0);
  assert.equal(keepOdds(3, -2), 0);
  assert.equal(keepOdds(1, 0.5), 0.5);
  assert.equal(keepOdds(3, 0.5), 0.125);
});

test('backOff: a post listed twice in the chains is read from its first entry', () => {
  const c = bcand('a', 'T', 'X');
  const out = backOff([c], [bchain('X', 0), bchain('X', 5)], 0, BDAY);
  assert.deepEqual(out.kept, [c], 'the first says depth 0: left alone');
  const out2 = backOff([c], [bchain('X', 2, { reaim: 'P' }), bchain('X', 0)], 0, BDAY);
  assert.equal(out2.kept[0]!.quoting, 'P');
  assert.equal(out2.backedOff[0]!.depth, 2);
});

test('backOff: the draw does not depend on the order of the lists', () => {
  const cs = [bcand('a', 'T', 'X'), bcand('b', 'T', 'Y'), bcand('c', 'U', 'Z')];
  const ch = [bchain('X', 1), bchain('Y', 1), bchain('Z', 1, { thread: 'U' })];
  for (let d = 0; d < 20; d++) {
    const day = `2026-02-${String(d + 1).padStart(2, '0')}`;
    const fwd = backOff(cs, ch, 0.5, day).kept.map((k) => k.staff).sort();
    const rev = backOff([...cs].reverse(), [...ch].reverse(), 0.5, day).kept.map((k) => k.staff).sort();
    assert.deepEqual(rev, fwd, day);
  }
});

test('backOff: a chain-trigger candidate is left alone at any depth', () => {
  const c = bcand('a', 'T', 'X', { trigger: 'chain' });
  const out = backOff([c], [bchain('X', 6, { reaim: 'P' })], 0, BDAY);
  assert.deepEqual(out.kept, [c]);
  assert.deepEqual(out.backedOff, []);
});

test('backOff: backedOff depth is the deepest of those not kept in the thread, not of the kept', () => {
  // One draw per persona and thread, so both candidates stand or fall together; with keep 0 both are not kept and the deepest counts.
  const cs = [bcand('a', 'T', 'X'), bcand('a', 'T', 'Y', { trigger: 'quoted' })];
  const out = backOff(cs, [bchain('X', 1), bchain('Y', 3)], 0, BDAY);
  assert.deepEqual(out.backedOff, [{ staff: 'a', thread: 'T', depth: 3, outcome: 'dropped' }]);
  // A candidate at depth 0 (left alone) in the same thread does not count.
  const out2 = backOff([bcand('a', 'T', 'X'), bcand('a', 'T', 'Y', { trigger: 'quoted' })], [bchain('X', 1), bchain('Y', 0)], 0, BDAY);
  assert.deepEqual(out2.backedOff, [{ staff: 'a', thread: 'T', depth: 1, outcome: 'dropped' }]);
});

test('backOff: a reason with no thread that quotes a chained post is recorded under the empty thread', () => {
  const c = { ...bcand('a', 'T', 'X'), thread: null };
  assert.deepEqual(backOff([c], [bchain('X', 2)], 0, BDAY).backedOff, [{ staff: 'a', thread: '', depth: 2, outcome: 'dropped' }]);
});

test('backOff: a persona\'s two re-aims at one post collapse to the first, in the order given', () => {
  const x = bcand('a', 'T', 'X', { trigger: 'named' });
  const y = bcand('a', 'T', 'Y', { trigger: 'quoted' });
  const ch = [bchain('X', 1, { reaim: 'P' }), bchain('Y', 1, { reaim: 'P' })];
  assert.deepEqual(backOff([x, y], ch, 0, BDAY).kept.map((k) => k.trigger), ['named']);
  assert.deepEqual(backOff([y, x], ch, 0, BDAY).kept.map((k) => k.trigger), ['quoted']);
});

test('backOff: the loser of a contested re-aim is left out and the record says dropped', () => {
  const ch = [bchain('X', 2, { reaim: 'P' }), bchain('Y', 2, { reaim: 'P' })];
  const out = backOff([bcand('a', 'T', 'X'), bcand('b', 'T', 'Y')], ch, 0, BDAY);
  assert.equal(out.kept.length, 1);
  const win = out.kept[0]!.staff;
  assert.equal(out.backedOff.find((b) => b.staff === win)!.outcome, 'reaimed');
  assert.equal(out.backedOff.find((b) => b.staff !== win)!.outcome, 'dropped');
});

test('backOff: a re-aim keeps trigger, office and thread, sets quoting and act to the reaim, subject null and reaimed true', () => {
  const c = bcand('a', 'T', 'X', { trigger: 'oldFlame', office: 'boss', subject: 'char-1' });
  const [r] = backOff([c], [bchain('X', 1, { reaim: 'P' })], 0, BDAY).kept;
  assert.deepEqual(r, { ...c, quoting: 'P', act: 'P', subject: null, reaimed: true });
});

test('backOff: nothing given is changed, and a kept candidate is the same object', () => {
  const c = bcand('a', 'T', 'X');
  const cs = freeze([c, bcand('b', null, null)]);
  const ch = freeze([bchain('X', 2, { reaim: 'P' })]);
  const before = JSON.stringify([cs, ch]);
  backOff(cs, ch, 0, BDAY);
  assert.equal(JSON.stringify([cs, ch]), before);
  assert.equal(backOff(cs, ch, 1, BDAY).kept[0], c);
});

test('pick: reaimed is copied from the candidate, true or false', () => {
  const s: PoolPickSettings = { strengths: DEFAULT_STRENGTHS, holdback: 0 };
  assert.equal(pick([bcand('a', 'T', 'P', { reaimed: true })], {}, 1, 0, seededRng('d'), s).picks[0]!.reaimed, true);
  assert.equal(pick([bcand('a', 'T', 'P')], {}, 1, 0, seededRng('d'), s).picks[0]!.reaimed, false);
});

test('pick: a re-aimed pick always replies: the thread start goes to the next pick that can take it, or stays unspent', () => {
  const s: PoolPickSettings = { strengths: DEFAULT_STRENGTHS, holdback: 0 };
  // a outscores b, and b outscores c, so a is the day's top scorer.
  const pr = { a: { value: 3, isNew: false }, b: { value: 2, isNew: false }, c: { value: 1, isNew: false } };
  const starts = (cs: Candidate[], slots: number) => pick(cs, pr, slots, 1, seededRng('d'), s).picks.map((p) => [p.staff, p.startThread]);
  const top = bcand('a', 'T', 'P', { reaimed: true });
  assert.deepEqual(starts([top, bcand('b', 'U', 'Q'), bcand('c', 'V', 'R')], 3), [['a', false], ['b', true], ['c', false]]);
  assert.deepEqual(starts([top, bcand('b', 'U', 'Q', { reaimed: true })], 2), [['a', false], ['b', false]]);
  assert.deepEqual(starts([top], 1), [['a', false]]);
  // A must-spin pick posts only as the day's thread start, so it takes the one a re-aim above it cannot.
  assert.deepEqual(starts([top, bcand('b', 'U', 'Q', { mustSpin: true })], 2), [['a', false], ['b', true]]);
  // And it is still dropped where a pick above it takes the start.
  assert.deepEqual(starts([top, bcand('b', 'U', 'Q'), bcand('c', 'V', 'R', { mustSpin: true })], 3), [['a', false], ['b', true]]);
});

test('pick: a chain pick always replies: the thread start goes to the next pick that can take it, or stays unspent', () => {
  const s: PoolPickSettings = { strengths: DEFAULT_STRENGTHS, holdback: 0 };
  // a outscores b, and b outscores c, so a is the day's top scorer.
  const pr = { a: { value: 3, isNew: false }, b: { value: 2, isNew: false }, c: { value: 1, isNew: false } };
  const starts = (cs: Candidate[], slots: number) => pick(cs, pr, slots, 1, seededRng('d'), s).picks.map((p) => [p.staff, p.startThread]);
  const top = bcand('a', 'T', 'P', { trigger: 'chain' });
  assert.deepEqual(starts([top, bcand('b', 'U', 'Q'), bcand('c', 'V', 'R')], 3), [['a', false], ['b', true], ['c', false]]);
  assert.deepEqual(starts([top, bcand('b', 'U', 'Q', { reaimed: true }), bcand('c', 'V', 'R')], 3), [['a', false], ['b', false], ['c', true]]);
  assert.deepEqual(starts([top, bcand('b', 'U', 'Q', { trigger: 'chain' })], 2), [['a', false], ['b', false]]);
  assert.deepEqual(starts([top], 1), [['a', false]]);
  // A must-spin pick posts only as the day's thread start, so it takes the one a chain pick above it cannot.
  assert.deepEqual(starts([top, bcand('b', 'U', 'Q', { mustSpin: true })], 2), [['a', false], ['b', true]]);
});

// The pull on a core outside a chain (the staff loop's design, section 3).

const jchain = (act: string, depth: number, o: Partial<Chain> = {}): Chain => ({ act, thread: 'T', depth, authors: ['mem1'], reaim: null, ...o });
const JKEEP = 1e-9;

test('joinOdds: 0 below depth 2 and with keep 1, else one less the odds of the depth below', () => {
  assert.equal(joinOdds(1, 0), 0);
  assert.equal(joinOdds(5, 1), 0);
  assert.equal(joinOdds(2, 0.5), 0.5);
  assert.equal(joinOdds(3, 0.5), 0.75);
});

test('joiners: a deep chain pulls the posting personas outside it, not its authors, the locked out, the benched or waiting', () => {
  const out = joiners([jchain('A', 3)], ROSTER, { ...CTX, lockouts: [{ staff: 'c-old', thread: 'T' }] }, JKEEP, '2026-11-04');
  assert.deepEqual(out.map((c) => c.staff).sort(), ['boss1', 'fresh', 'mod1']);
  assert.deepEqual(out.find((c) => c.staff === 'mod1'), { staff: 'mod1', office: 'mod', trigger: 'chain', thread: 'T', quoting: 'A', act: 'A', subject: null, mustSpin: false });
});

test('joiners: none on The System\'s board', () => {
  assert.deepEqual(joiners([jchain('A', 3)], ROSTER, { ...CTX, systemThreads: new Set(['T']) }, JKEEP, '2026-11-04'), []);
  assert.equal(joiners([jchain('A', 3)], ROSTER, CTX, JKEEP, '2026-11-04').length > 0, true);
});

test('joiners: a shallower chain with the lower act never displaces the deepest', () => {
  for (const chains of [[jchain('b', 3), jchain('a', 2)], [jchain('a', 2), jchain('b', 3)]]) {
    const out = joiners(chains, ROSTER, CTX, JKEEP, '2026-11-04');
    assert.equal(out.length > 0, true);
    assert.deepEqual([...new Set(out.map((c) => c.quoting))], ['b']);
  }
});

test('joiners: one candidate a persona a thread, on the deepest chain, whatever order the chains arrive in', () => {
  const chains = [jchain('b', 3), jchain('a', 3), jchain('c', 2), jchain('z', 4, { thread: 'U' })];
  const out = joiners(chains, ROSTER, CTX, JKEEP, '2026-11-04');
  assert.equal(new Set(out.map((c) => `${c.staff}|${c.thread}`)).size, out.length);
  assert.deepEqual([...new Set(out.map((c) => `${c.thread}:${c.quoting}`))].sort(), ['T:a', 'U:z']);
  assert.deepEqual(joiners([...chains].reverse(), ROSTER, CTX, JKEEP, '2026-11-04'), out);
});

test('joiners: a persona backed off in a thread that day, dropped or re-aimed, is not pulled into it; one backed off elsewhere is', () => {
  const pulled = (backedOff: Parameters<typeof joiners>[5]) => joiners([jchain('A', 3)], ROSTER, CTX, JKEEP, '2026-11-04', backedOff).map((c) => c.staff).sort();
  assert.deepEqual(pulled([]), ['boss1', 'fresh', 'mod1', 'old']);
  assert.deepEqual(pulled([{ staff: 'mod1', thread: 'T', depth: 3, outcome: 'dropped' }, { staff: 'old', thread: 'T', depth: 3, outcome: 'reaimed' }]), ['boss1', 'fresh']);
  assert.deepEqual(pulled([{ staff: 'mod1', thread: 'U', depth: 3, outcome: 'dropped' }, { staff: 'old', thread: '', depth: 3, outcome: 'reaimed' }]), ['boss1', 'fresh', 'mod1', 'old']);
});

test('pick scores a chain candidate by the settings\' strength, and by CHAIN_STRENGTH without one', () => {
  assert.equal(CHAIN_STRENGTH, 5);
  const day = (chain: number | undefined) => pick([bcand('a', 'T', 'X', { trigger: 'chain' }), bcand('b', 'U', 'Y', { trigger: 'homeTurf' })], {}, 1, 0, dayRng('2026-11-04'),
    { strengths: { ...DEFAULT_STRENGTHS, homeTurf: 4, ...(chain === undefined ? {} : { chain }) }, holdback: 0 }).picks.map((p) => p.staff);
  assert.deepEqual(day(undefined), ['a']);
  assert.deepEqual(day(3), ['b']);
});
