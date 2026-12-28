// Acceptance (Task 2): a pool candidate in a thread on The System's board must spin (mustSpin) or is dropped; `pick` keeps a must-spin
// pick only where it can start the day's one thread; `placePick` says where a pick posts. Everything is reached through the namespace,
// so this file loads on main, where the new members are simply absent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as pool from './pool.ts';

// The types are read off the boundary's own signature: a test imports nothing else of the repository.
type Persona = Parameters<typeof pool.candidates>[1][number];
type Memory = NonNullable<Parameters<typeof pool.candidates>[2][string]>;

const DAY = 24 * 60 * 60 * 1000;

/* ----------------------------------------------------------------------------------------------------- fixtures ---- */

const persona = (key: string, voice: 'chat' | 'oldVoice' = 'chat', beats: string[] = []): Persona => ({ key, name: key, beats, voice }) as unknown as Persona;
const PHASES = {
  honeymoon: { days: 14, weeklyMoves: 2, bankCap: 4, moveExpiryMostDays: 7 },
  reign: { weeklyMoves: 5, bankCap: 10, moveExpiryMostDays: 28 },
  meltdown: { days: 21, weeklyMoves: 8, bankCap: 14, moveExpiryMostDays: 42 },
};
const PHASE: pool.PoolPhase = { season: { startsAt: 0, endsAt: 100 * DAY }, since: 40 * DAY, until: 41 * DAY, settings: { phases: PHASES }, boss: 'boss1', predecessor: 'subj' };
const none: pool.PoolSignals = { named: [], quoted: [], legacy: [], reversals: [], handovers: [], hot: [], tallies: [] };
const memory = (m: Partial<Memory>): Memory => ({ hobby: { name: 'x', since: 'a', from: 'b' }, opinions: [], grudges: [], wheelhouse: [], realWorld: [], marks: [], ...m });
const SYS = 'sys-thread';
const TOPS = [{ act: 'p1', character: 'c-x' }, { act: 'p2', character: 'c-y' }];

/** A context for one persona `subj` (and the Boss), with the given thread ids on The System's board (`systemThreads` is not on main's type: it is passed as data). */
const ctxOf = (systemThreads: readonly string[] | undefined, lockouts: pool.PoolContext['lockouts'] = []): pool.PoolContext =>
  ({
    offices: { boss1: 'boss', subj: 'member' }, boards: { b1: 'general' }, characters: { subj: 'c-subj', boss1: 'c-boss1' }, lockouts,
    ...(systemThreads === undefined ? {} : { systemThreads: new Set(systemThreads) }),
  }) as pool.PoolContext;

/** What a trigger needs of the signals so that `subj` has a candidate of it in `thread` (null: the trigger's own no-thread case). */
function scenario(trigger: pool.PoolTrigger, thread: string, voice: 'chat' | 'oldVoice') {
  const hot = (over: object = {}) => ({ thread, board: 'b1', heat: 4, starter: 'c-x', starterStaff: null, staffStarted: false, authors: [], tops: TOPS, boardMaker: null, ...over });
  const roster = [persona('boss1'), persona('subj', voice, trigger === 'hotOnBeat' ? ['general'] : [])];
  let signals: pool.PoolSignals = none;
  let memories: Record<string, Memory> = {};
  switch (trigger) {
    case 'named': signals = { ...none, named: [{ staff: 'subj', act: 'a1', thread, n: 1 }] }; break;
    case 'mentioned': signals = { ...none, mentioned: [{ staff: 'subj', act: 'a1', thread, n: 1 }] }; break;
    case 'quoted': signals = { ...none, quoted: [{ staff: 'subj', act: 'a1', thread, n: 1 }] }; break;
    case 'legacy': signals = { ...none, legacy: [{ staff: 'boss1', maker: 'subj', move: 'm1', act: 'a1', thread, how: 'kept', n: 1 }] }; break;
    case 'successorStumbles': signals = { ...none, reversals: [{ staff: 'boss1', move: 'm1', act: 'a1', thread }] }; break;
    case 'seasonTurn': signals = { ...none, handovers: [{ season: 2, outgoing: 'subj', boss: 'boss1', how: 'term', at: 'x', act: 'a1', thread }] }; break;
    case 'homeTurf': signals = { ...none, hot: [hot({ staffStarted: true, starterStaff: 'subj' })] }; break;
    case 'hotOnBeat': signals = { ...none, hot: [hot()] }; break;
    case 'oldFlame':
      signals = { ...none, hot: [hot({ authors: [{ character: 'c-fav', posts: 3, top: 'p-fav' }] })] };
      memories = { subj: memory({ opinions: [{ character: 'c-fav', score: 4, note: '' }] }) };
      break;
  }
  return { roster, signals, memories };
}
const candsOf = (trigger: pool.PoolTrigger, thread: string, voice: 'chat' | 'oldVoice', ctx: pool.PoolContext) => {
  const s = scenario(trigger, thread, voice);
  return pool.candidates(s.signals, s.roster, s.memories, PHASE, ctx).filter((c) => c.trigger === trigger && c.staff === 'subj');
};
const mustSpinOf = (x: unknown) => (x as { mustSpin?: boolean }).mustSpin;
const strip = <T extends object>(x: T): Omit<T, 'mustSpin'> => { const { mustSpin: _m, ...rest } = x as T & { mustSpin?: boolean }; return rest; };

/* ------------------------------------------------------------------------------------------------- candidates ---- */

for (const trigger of pool.TRIGGERS.filter((t) => t !== 'chain')) {
  test(`candidates: ${trigger} in a thread on The System's board, on the chat voice, must spin`, () => {
    const got = candsOf(trigger, SYS, 'chat', ctxOf([SYS, 'other']));
    assert.equal(got.length, 1, 'kept');
    assert.equal(got[0]!.thread, SYS);
    assert.equal(mustSpinOf(got[0]), true);
  });

  test(`candidates: ${trigger} in a thread not on The System's board is kept and does not must-spin`, () => {
    const got = candsOf(trigger, 't-players', 'chat', ctxOf([SYS]));
    assert.equal(got.length, 1);
    assert.equal(mustSpinOf(got[0]), false);
  });

  test(`candidates: ${trigger} with no systemThreads (absent or empty) does not must-spin`, () => {
    for (const ctx of [ctxOf(undefined), ctxOf([])]) {
      const got = candsOf(trigger, SYS, 'chat', ctx);
      assert.equal(got.length, 1);
      assert.equal(mustSpinOf(got[0]), false);
    }
  });

  test(`candidates: ${trigger} in a System thread is dropped for an old voice`, () => {
    assert.deepEqual(candsOf(trigger, SYS, 'oldVoice', ctxOf([SYS])), []);
  });

  test(`candidates: ${trigger} for an old voice in a players' thread is kept [holds]`, () => {
    const got = candsOf(trigger, 't-players', 'oldVoice', ctxOf([SYS]));
    assert.equal(got.length, 1);
    assert.equal(got[0]!.thread, 't-players');
  });

  test(`candidates: ${trigger} is as on main in every field but mustSpin, with no systemThreads [holds]`, () => {
    const s = scenario(trigger, SYS, 'chat');
    const got = pool.candidates(s.signals, s.roster, s.memories, PHASE, ctxOf(undefined)).filter((c) => c.trigger === trigger && c.staff === 'subj');
    assert.equal(got.length, 1);
    assert.equal(got[0]!.staff, 'subj');
    assert.equal(got[0]!.office, 'member');
    assert.equal(got[0]!.thread, SYS);
    assert.notEqual(got[0]!.act, null);
    assert.equal(got[0]!.quoting, got[0]!.act);
  });

  test(`candidates: a lockout from the System thread still drops ${trigger} [holds]`, () => {
    assert.deepEqual(candsOf(trigger, SYS, 'chat', ctxOf([SYS], [{ staff: 'c-subj', thread: SYS }])), []);
  });
}

test('candidates: a candidate with no act in a System thread is dropped, with an act kept, and in a players\' thread kept without a must-spin', () => {
  const roster = [persona('boss1'), persona('subj')];
  const at = (thread: string, act: string | null, systemThreads: readonly string[]) =>
    pool.candidates({ ...none, handovers: [{ season: 2, outgoing: 'subj', boss: 'boss1', how: 'term', at: 'x', act, thread }] }, roster, {}, PHASE, ctxOf(systemThreads))
      .filter((c) => c.trigger === 'seasonTurn');
  assert.deepEqual(at(SYS, null, [SYS]), [], 'no act, on The System\'s board: dropped');
  const kept = at(SYS, 'a1', [SYS]);
  assert.equal(kept.length, 1);
  assert.equal(mustSpinOf(kept[0]), true);
  const players = at('t-players', null, [SYS]);
  assert.equal(players.length, 1);
  assert.equal(mustSpinOf(players[0]), false);
});

test('candidates: a candidate with no thread is kept with no must-spin, even where systemThreads is set', () => {
  const crossing: pool.PoolPhase = { ...PHASE, since: 78.5 * DAY, until: 79.5 * DAY };
  const roster = [persona('boss1'), persona('subj')];
  const got = pool.candidates(none, roster, {}, crossing, ctxOf([SYS]));
  assert.equal(got.length, 1);
  assert.equal(got[0]!.trigger, 'successorStumbles');
  assert.equal(got[0]!.thread, null);
  assert.equal(mustSpinOf(got[0]), false);
});

test('candidates: a mix keeps the System-thread chat ones as must-spin and the rest as they were', () => {
  const roster = [persona('boss1'), persona('subj'), persona('ov', 'oldVoice'), persona('mod', 'chat')];
  const ctx = { ...ctxOf([SYS]), offices: { boss1: 'boss', subj: 'member', ov: 'member', mod: 'mod' }, characters: { subj: 'c-subj', ov: 'c-ov', mod: 'c-mod' } } as pool.PoolContext;
  const got = pool.candidates({ ...none, named: [
    { staff: 'subj', act: 'a1', thread: SYS, n: 1 }, { staff: 'ov', act: 'a2', thread: SYS, n: 1 },
    { staff: 'mod', act: 'a3', thread: 't-players', n: 1 }, { staff: 'ov', act: 'a4', thread: 't-players', n: 1 },
  ] }, roster, {}, PHASE, ctx);
  assert.deepEqual(got.map((c) => [c.staff, c.act, mustSpinOf(c)]).sort(), [['mod', 'a3', false], ['ov', 'a4', false], ['subj', 'a1', true]]);
});

/* ---------------------------------------------------------------------------------------------------------- pick ---- */

type Cand = Omit<pool.Candidate, 'mustSpin'> & { mustSpin: boolean };
const cand = (staff: string, trigger: pool.PoolTrigger, mustSpin = false, thread: string | null = `t-${staff}`): Cand =>
  ({ staff, office: 'member', trigger, thread, quoting: thread === null ? null : `q-${staff}-${trigger}`, act: thread === null ? null : `q-${staff}-${trigger}`, subject: null, mustSpin });
const prior = (over: Record<string, number> = {}, ...staff: string[]) =>
  Object.fromEntries([...new Set([...staff, ...Object.keys(over)])].map((s) => [s, { value: over[s] ?? 0, isNew: false }]));
const POOL: pool.PoolPickSettings = { strengths: pool.DEFAULT_STRENGTHS, holdback: 0 };
const PRI = prior({}, 'a', 'b', 'c', 'd');
const counting = (inner: () => number) => { const f = Object.assign(() => { f.calls++; return inner(); }, { calls: 0 }); return f; };
const seq = (...values: number[]) => {
  let n = 0;
  return counting(() => { const v = values[n++]; assert.notEqual(v, undefined, 'drew more values than the sequence holds'); return v!; });
};
const shape = (r: pool.Picked) => r.picks.map((p) => [p.staff, p.trigger, p.startThread, mustSpinOf(p) ?? 'absent', p.cardSlot]);

test('pick: a must-spin pick that tops the day starts the thread, with mustSpin, and the other follows', () => {
  const rng = counting(pool.dayRng('d'));
  const got = pool.pick([cand('a', 'named', true), cand('b', 'homeTurf')], PRI, 2, 1, rng, POOL);
  assert.deepEqual(shape(got), [['a', 'named', true, true, false], ['b', 'homeTurf', false, false, false]]);
  assert.equal(got.cardSlots, 0);
  assert.equal(rng.calls, 2, 'one draw for each candidate');
});

test('pick: with no thread left every must-spin candidate is removed, and the rest are picked with the ties drawn for them', () => {
  const rng = counting(pool.dayRng('d'));
  const got = pool.pick([cand('a', 'named', true), cand('b', 'homeTurf')], PRI, 2, 0, rng, POOL);
  assert.deepEqual(shape(got), [['b', 'homeTurf', false, false, true]]);
  assert.equal(got.cardSlots, 1, 'counted from the final picks');
  assert.equal(rng.calls, 2, 'the removed candidate was still drawn for');
});

test('pick: with no thread left a persona whose must-spin candidate is removed posts by its next best', () => {
  const got = pool.pick([cand('a', 'named', true), cand('a', 'hotOnBeat'), cand('b', 'homeTurf')], PRI, 2, 0, pool.dayRng('d'), POOL);
  assert.deepEqual(got.picks.map((p) => [p.staff, p.trigger]).sort(), [['a', 'hotOnBeat'], ['b', 'homeTurf']]);
  assert.ok(got.picks.every((p) => p.startThread === false && mustSpinOf(p) === false));
});

test('pick: a must-spin that scores below the top, with a thread left, is dropped and the top starts the thread', () => {
  const rng = counting(pool.dayRng('d'));
  const got = pool.pick([cand('a', 'hotOnBeat', true), cand('b', 'named')], PRI, 2, 1, rng, POOL);
  assert.deepEqual(shape(got), [['b', 'named', true, false, true]]);
  assert.equal(got.cardSlots, 1);
  assert.equal(rng.calls, 2);
});

test('pick: a dropped must-spin persona with another candidate posts by it, after the top', () => {
  const strengths = { ...pool.DEFAULT_STRENGTHS, named: 6, quoted: 5 };
  const got = pool.pick([cand('a', 'named', true), cand('a', 'quoted'), cand('b', 'quoted')], prior({ b: 2 }, 'a', 'b'), 2, 1, pool.dayRng('d'), { strengths, holdback: 0 });
  assert.deepEqual(shape(got), [['b', 'quoted', true, false, false], ['a', 'quoted', false, false, false]]);
  assert.equal(got.cardSlots, 0);
});

test('pick: a must-spin pick past the first is removed and the next-best candidate takes its slot, with the same ties', () => {
  // Candidates sort a, b, c, d, and draw .5, .9, .1, .7 in that order; a is the must-spin and, at .5, would be third.
  const rng = seq(0.5, 0.9, 0.1, 0.7);
  const got = pool.pick([cand('a', 'named', true), cand('b', 'named'), cand('c', 'named'), cand('d', 'named')], PRI, 3, 1, rng, POOL);
  assert.deepEqual(got.picks.map((p) => p.staff), ['b', 'd', 'c'], 'a is removed, c (.1) takes the slot, and b and d keep their ties');
  assert.deepEqual(got.picks.map((p) => p.startThread), [true, false, false]);
  assert.ok(got.picks.every((p) => mustSpinOf(p) === false));
  assert.equal(got.cardSlots, 0);
  assert.equal(rng.calls, 4);
});

test('pick: with no thread left the ties are the ones drawn for every candidate, the removed one included', () => {
  const rng = seq(0.95, 0.5, 0.9);
  const got = pool.pick([cand('a', 'named', true), cand('b', 'named'), cand('c', 'named')], PRI, 2, 0, rng, POOL);
  assert.deepEqual(got.picks.map((p) => p.staff), ['c', 'b'], 'c drew .9 and b .5; a fresh draw for the two would give b, c');
  assert.equal(rng.calls, 3);
});

test('pick: two must-spin candidates, one thread: the top starts it, the other is removed, and the next candidate fills in', () => {
  const got = pool.pick([cand('a', 'named', true), cand('b', 'named', true), cand('c', 'hotOnBeat')], prior({ a: 3, b: 2 }, 'a', 'b', 'c'), 2, 1, pool.dayRng('d'), POOL);
  assert.deepEqual(shape(got), [['a', 'named', true, true, false], ['c', 'hotOnBeat', false, false, false]]);
});

test('pick: cards are counted from the final picks', () => {
  const got = pool.pick([cand('a', 'named', true), cand('b', 'named'), cand('c', 'hotOnBeat')], PRI, 4, 0, pool.dayRng('d'), POOL);
  assert.deepEqual(got.picks.map((p) => p.staff), ['b', 'c']);
  assert.equal(got.cardSlots, 2);
  assert.deepEqual(got.picks.map((p) => p.cardSlot), [true, true]);
});

test('pick: with no must-spin candidate every pick says mustSpin false', () => {
  const got = pool.pick([cand('a', 'named'), cand('b', 'homeTurf'), cand('c', 'hotOnBeat')], PRI, 3, 1, pool.dayRng('d'), POOL);
  assert.equal(got.picks.length, 3);
  assert.ok(got.picks.every((p) => mustSpinOf(p) === false));
});

test('pick: with no must-spin candidate the result is main\'s, in every field but mustSpin [holds]', () => {
  const cs = [cand('a', 'named'), cand('b', 'homeTurf'), cand('c', 'hotOnBeat'), cand('d', 'quoted')];
  const got = pool.pick(cs, PRI, 3, 1, pool.dayRng('2026-12-17'), POOL);
  assert.deepEqual(got.picks.map((p) => strip(p)), pool.pick(cs.map((c) => strip(c) as Cand), PRI, 3, 1, pool.dayRng('2026-12-17'), POOL).picks.map((p) => strip(p)), 'mustSpin false changes nothing');
  assert.equal(got.picks.length, 3);
  assert.deepEqual(got.picks.map((p) => p.startThread), [true, false, false]);
  assert.equal(got.cardSlots, 0);
  const none_ = pool.pick(cs, PRI, 4, 0, pool.dayRng('2026-12-17'), POOL);
  assert.ok(none_.picks.every((p) => !p.startThread));
  assert.equal(none_.cardSlots, 0);
});

test('pick: the generator is called once for each candidate, in a run with no must-spin candidate [holds]', () => {
  const rng = counting(pool.dayRng('d'));
  pool.pick([cand('a', 'named'), cand('a', 'hotOnBeat'), cand('b', 'homeTurf'), cand('c', 'quoted')], PRI, 2, 1, rng, POOL);
  assert.equal(rng.calls, 4);
});

/* ----------------------------------------------------------------------------------------------------- placePick ---- */

type At = { system: boolean; threadsLeft: number; voice: 'chat' | 'oldVoice'; beatsBoard: string | null };
type PickIn = { startThread: boolean; thread: string | null; act: string | null };
type Place = { kind: 'spin' } | { kind: 'start'; board: string } | { kind: 'reply' } | { kind: 'skip'; why: string };
const place = (p: PickIn, at: Partial<At>): Place => {
  const f = (pool as unknown as Record<string, unknown>).placePick;
  assert.equal(typeof f, 'function', 'pool.ts exports placePick');
  return (f as (p: PickIn, at: At) => Place)(p, { system: false, threadsLeft: 1, voice: 'chat', beatsBoard: null, ...at });
};
const WHY_SYSTEM = "a thread on The System's board takes no reply, and this pick does not spin off it";
const skip = (why: string): Place => ({ kind: 'skip', why });
const threadPick = (startThread: boolean, act: string | null = 'a1'): PickIn => ({ startThread, thread: 't1', act });

test('placePick: a thread start with a thread and an act spins, on The System\'s board or off it', () => {
  assert.deepEqual(place(threadPick(true), { system: true, threadsLeft: 1, voice: 'chat' }), { kind: 'spin' });
  assert.deepEqual(place(threadPick(true), { system: false, threadsLeft: 1, voice: 'chat' }), { kind: 'spin' });
  assert.deepEqual(place(threadPick(true), { system: false, threadsLeft: 1, voice: 'chat', beatsBoard: 'b' }), { kind: 'spin' });
});

test('placePick: a reply in a thread off The System\'s board replies', () => {
  assert.deepEqual(place(threadPick(false), { system: false, threadsLeft: 1, voice: 'chat' }), { kind: 'reply' });
  assert.deepEqual(place(threadPick(false), { system: false, threadsLeft: 0, voice: 'oldVoice', beatsBoard: 'b' }), { kind: 'reply' });
});

test('placePick: a reply in a System thread is skipped, saying why', () => {
  assert.deepEqual(place(threadPick(false), { system: true, threadsLeft: 1, voice: 'chat' }), skip(WHY_SYSTEM));
});

test('placePick: a spin that no thread is left for is skipped in a System thread', () => {
  assert.deepEqual(place(threadPick(true), { system: true, threadsLeft: 0, voice: 'chat' }), skip(WHY_SYSTEM));
});

test('placePick: an old voice cannot spin, so a System thread is skipped', () => {
  assert.deepEqual(place(threadPick(true), { system: true, threadsLeft: 1, voice: 'oldVoice' }), skip(WHY_SYSTEM));
});

test('placePick: a thread start with no act to spin from is skipped in a System thread', () => {
  assert.deepEqual(place(threadPick(true, null), { system: true, threadsLeft: 1, voice: 'chat' }), skip(WHY_SYSTEM));
});

test('placePick: a thread start with no act, off The System\'s board, starts a plain thread on its board', () => {
  assert.deepEqual(place(threadPick(true, null), { system: false, threadsLeft: 1, voice: 'chat', beatsBoard: 'b' }), { kind: 'start', board: 'b' });
});

test('placePick: a thread start with no act and no board on its beats replies', () => {
  assert.deepEqual(place(threadPick(true, null), { system: false, threadsLeft: 1, voice: 'chat', beatsBoard: null }), { kind: 'reply' });
});

test('placePick: a pick with no thread starts one on its board', () => {
  assert.deepEqual(place({ startThread: false, thread: null, act: null }, { threadsLeft: 1, voice: 'chat', beatsBoard: 'b' }), { kind: 'start', board: 'b' });
  assert.deepEqual(place({ startThread: true, thread: null, act: null }, { threadsLeft: 1, voice: 'chat', beatsBoard: 'b' }), { kind: 'start', board: 'b' });
});

test('placePick: a pick with no thread and no board on its beats is skipped with main\'s words', () => {
  assert.deepEqual(place({ startThread: false, thread: null, act: null }, { threadsLeft: 1, voice: 'chat', beatsBoard: null }), skip('no board on its beats to start a thread on'));
});

test('placePick: a pick with no thread and no thread left in the week is skipped with main\'s words', () => {
  assert.deepEqual(place({ startThread: false, thread: null, act: null }, { threadsLeft: 0, voice: 'chat', beatsBoard: 'b' }), skip('no thread to reply in, and the week has no thread left'));
});
