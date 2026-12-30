import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHATTER_TOKENS } from '../../../engine/system/chatter.ts';
import { MOST_RUN_MS, MOST_WINDOWS_PER_RUN, runSettlement } from './core.ts';
import { DatabaseError, type Db } from '../_shared/rpc.ts';
import { instance } from '../_shared/instance.ts';
import { assertNeverAmplify } from '../_shared/test-never-amplify.ts';
import type { SettlementInput } from '../../../engine/rules/types.ts';

const H = 3_600_000;
const FROM = Date.parse('2026-11-01T08:17:00Z');
const TO = FROM + 24 * H;
/** A day on the board: Bob's Heel posts; Cat reacts with heat; Dee, the Lurker, with heat and a polite shrug; Eve and Fay with heat after her. */
const day: SettlementInput = {
  window: { id: '2026-11-01T08:17:00+00:00', from: FROM, to: TO },
  characters: [
    { id: 'he', player: 'bob', classes: [{ class: 'heel', from: 0 }] },
    { id: 'ca', player: 'cat', classes: [{ class: 'face', from: 0 }] },
    { id: 'de', player: 'dee', classes: [{ class: 'lurker', from: 0 }] },
    { id: 'ev', player: 'eve', classes: [{ class: 'face', from: 0 }] },
    { id: 'fa', player: 'fay', classes: [{ class: 'face', from: 0 }] },
  ],
  acts: [{ id: 'p1', character: 'he', kind: 'post', at: FROM + H, thread: 't' }],
  reactions: [
    { act: 'p1', player: 'cat', character: 'ca', kind: 'tomato', at: FROM + 2 * H },
    { act: 'p1', player: 'dee', character: 'de', kind: 'folded-hands', at: FROM + 3 * H },
    { act: 'p1', player: 'dee', character: 'de', kind: 'vomiting', at: FROM + 3 * H + 1 },
    { act: 'p1', player: 'eve', character: 'ev', kind: 'tomato', at: FROM + 4 * H },
    { act: 'p1', player: 'fay', character: 'fa', kind: 'tomato', at: FROM + 5 * H },
  ],
};

/** A database that holds what has been settled, as apply_settlement() does. */
function fakeDb(input: SettlementInput = day, databaseSettings: Record<string, unknown> = { economy: instance.settings.economy }, failInput: { at?: string; claim?: boolean; votes?: boolean } = {}, settledElsewhere: readonly string[] = []) {
  const settled = new Set<string>();
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  let lastEnd: string | null = null;
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      if (fn === 'next_settlement_window') {
        // As the SQL does: from the last settled end, a whole day, once the until has reached its end.
        const start = lastEnd ?? new Date(FROM).toISOString();
        const end = Date.parse(start) + 24 * H;
        return (end <= Date.parse(String(args.until)) ? { start, end: new Date(end).toISOString() } : null) as T;
      }
      if (fn === 'settlement_input') {
        if (failInput.at === String(args.window_start)) throw new DatabaseError('settlement_input: the connection dropped', '08006', 500);
        return { ...input, window: { ...input.window, from: Date.parse(String(args.window_start)), to: Date.parse(String(args.window_end)) } } as T;
      }
      // The run's claim on its window (0074): what a reveal reads until the window is applied.
      if (fn === 'claim_settlement_window') {
        if (failInput.claim) throw new DatabaseError('claim_settlement_window: the connection dropped', '08006', 500);
        return null as T;
      }
      if (fn === 'instance_settings') return databaseSettings as T;
      if (fn === 'apply_settlement') {
        const key = `${args.window_start}/${args.window_end}`;
        // Another run applied this window first.
        if (settledElsewhere.includes(String(args.window_start)) && !settled.has(key)) { settled.add(key); lastEnd = String(args.window_end); return { applied: false, reason: 'already settled' } as T; }
        if (settled.has(key)) return { applied: false, reason: 'already settled' } as T;
        settled.add(key);
        lastEnd = String(args.window_end);
        return { applied: true, settlement: settled.size, entries: (args.entries as unknown[]).length } as T;
      }
      // The vote check (one account, Task 9): the flags it raised.
      if (fn === 'flag_vote_feeding') {
        if (failInput.votes) throw new DatabaseError('flag_vote_feeding: the connection dropped', '08006', 500);
        return 0 as T;
      }
      throw new Error(`unexpected ${fn}`);
    },
  };
  return { db, calls };
}

test('a run claims each window it settles, with both its ends, before it reads the window\'s input (#22, #179)', async () => {
  const { db, calls } = fakeDb();
  await runSettlement(db, instance, new Date(TO + 24 * H).toISOString());
  const seen = calls.filter((c) => c.fn === 'claim_settlement_window' || c.fn === 'settlement_input');
  const iso = (ms: number) => new Date(ms).toISOString();
  assert.deepEqual(seen.map((c) => [c.fn, c.args.window_start, c.args.window_end]), [
    ['claim_settlement_window', iso(FROM), iso(TO)], ['settlement_input', iso(FROM), iso(TO)],
    ['claim_settlement_window', iso(TO), iso(TO + 24 * H)], ['settlement_input', iso(TO), iso(TO + 24 * H)],
  ]);
});

test('a claim that cannot be written fails the run before it reads or applies the window', async () => {
  const { db, calls } = fakeDb(day, { economy: instance.settings.economy }, { claim: true });
  await assert.rejects(runSettlement(db, instance, new Date(TO).toISOString()), /claim_settlement_window/);
  assert.deepEqual(calls.map((c) => c.fn), ['next_settlement_window', 'claim_settlement_window']);
});

test('apply_settlement is sent the input\'s multiplier, and no `multiplier` argument where the input has none or null, so an old database takes the call', async () => {
  for (const [held, sent] of [[{}, false], [{ multiplier: null }, false], [{ multiplier: 2 }, true]] as const) {
    const { db, calls } = fakeDb({ ...day, ...held } as SettlementInput);
    await runSettlement(db, instance, new Date(TO).toISOString());
    const args = calls.find((c) => c.fn === 'apply_settlement')!.args;
    assert.equal('multiplier' in args, sent, JSON.stringify(held));
    if (sent) assert.equal(args.multiplier, 2);
  }
});

test('each entry whose reason states a number is applied with the numbers it was settled under (#57)', async () => {
  const lurking: SettlementInput = { ...day, acts: [...day.acts, ...[1, 2, 3, 4].map((n) => ({ id: `lp${n}`, character: 'de', kind: 'post' as const, at: FROM + (6 + n) * H, thread: 't' }))] };
  const { db, calls } = fakeDb(lurking, { economy: { ...instance.settings.economy, 'lurker.postsAllowed': 2 } });
  await runSettlement(db, instance, new Date(TO).toISOString());
  const entries = calls.find((c) => c.fn === 'apply_settlement')!.args.entries as { reason: string; params?: unknown }[];
  assert.deepEqual(entries.find((e) => e.reason === 'lurker.postedTooMuch')?.params, { 'lurker.postsAllowed': 2 });
  assert.equal(entries.filter((e) => e.reason !== 'lurker.postedTooMuch').some((e) => 'params' in e), false, 'an entry whose reason states no number carries none');
});

test('the shares sent for a boost entry carry its card, and the entry names it in its params (#452)', async () => {
  const boosted: SettlementInput = { ...day, acts: [...day.acts, { id: 'g1', character: 'he', kind: 'card' as const, at: FROM + 30 * 60_000, thread: 't', card: 'heat-magnet', reach: 'character' as const, on: 'he', ends: TO + H }] };
  const { db, calls } = fakeDb(boosted);
  await runSettlement(db, instance, new Date(TO).toISOString());
  const apply = calls.find((c) => c.fn === 'apply_settlement')!.args;
  const boost = (apply.entries as { character: string; reason: string; params?: { card?: string; flat?: number } }[]).find((e) => e.reason === 'card.boost');
  assert.deepEqual(boost?.params, { card: 'heat-magnet', flat: 0.75 }, 'the entry names its card and the flat it paid');
  const shares = (apply.shares as { reason: string; card?: string }[]).filter((s) => s.reason === 'card.boost');
  assert.ok(shares.length > 0, 'the boost is shared');
  assert.ok(shares.every((s) => s.card === 'heat-magnet'), `each boost share carries its card: ${JSON.stringify(shares)}`);
  assert.equal((apply.shares as { reason: string; card?: string }[]).some((s) => s.reason !== 'card.boost' && 'card' in s), false, 'no other share names a card');
});

test('a run settles the next window: reads its input, runs the instance\'s classes, applies their entries', async () => {
  const { db, calls } = fakeDb();
  const out = await runSettlement(db, instance, new Date(TO).toISOString());
  assert.equal(out.status, 'applied');
  assert.deepEqual(calls.map((c) => c.fn), ['next_settlement_window', 'claim_settlement_window', 'instance_settings', 'settlement_input', 'apply_settlement', 'flag_vote_feeding', 'next_settlement_window']);
  const apply = calls[4]!.args;
  assert.deepEqual(apply.entries, [
    // Heat: Cat's, Eve's and Fay's whole votes and half of Dee's, each paying the Heel two votes' worth (heel.heatVotes); a shrug: the other half of Dee's.
    { player: 'bob', character: 'he', reason: 'heel.drewHeat', amount: 70 },
    { player: 'bob', character: 'he', reason: 'heel.shrugged', amount: -5 },
    // Dee was second to react; with Fay, three other players have, and without Dee the post
    // leans excited-negative: her heat was an early call.
    { player: 'dee', character: 'de', reason: 'lurker.calledIt', amount: 5 },
    // The other half of Dee's early vote was the shrug: the post did not end up calm, so that call missed and costs what a hit pays, by its share.
    { player: 'dee', character: 'de', reason: 'lurker.misread', amount: -5 },
  ]);
  assert.deepEqual(apply.class_totals, { heel: 65, lurker: 0 });
  assert.equal(apply.window_start, new Date(FROM).toISOString());
});

test('the call to apply_settlement carries each entry\'s shares, which add up to it', async () => {
  const { db, calls } = fakeDb();
  await runSettlement(db, instance, new Date(TO).toISOString());
  const apply = calls.find((c) => c.fn === 'apply_settlement')!.args;
  const entries = apply.entries as { character: string; reason: string; amount: number }[];
  const shares = apply.shares as { character: string; reason: string; act: string; quadrant?: string; amount: number }[];
  assert.ok(Array.isArray(shares) && shares.length > 0, 'shares are sent');
  for (const s of shares) assert.deepEqual(Object.keys(s).sort(), s.quadrant ? ['act', 'amount', 'character', 'quadrant', 'reason'] : ['act', 'amount', 'character', 'reason'], 'a share names its entry by character and reason, never its player');
  for (const e of entries) {
    const mine = shares.filter((s) => s.character === e.character && s.reason === e.reason);
    assert.ok(mine.length > 0, `${e.reason} is shared`);
    assert.equal(mine.reduce((t, s) => t + s.amount, 0), e.amount, `${e.reason}'s shares add up to it`);
  }
  // The heat is on p1, the post, in the quadrant the estimate valued.
  assert.deepEqual(shares.filter((s) => s.reason === 'heel.drewHeat').map((s) => [s.act, s.quadrant, s.amount]), [['p1', 'excitedNegative', 70]]);
});

test('the call to apply_settlement carries the window\'s tallied sums, a list the engine returned (debates fixes, Task 3)', async () => {
  const { db, calls } = fakeDb();
  await runSettlement(db, instance, new Date(TO).toISOString());
  const apply = calls.find((c) => c.fn === 'apply_settlement')!.args;
  assert.ok(Array.isArray(apply.tallied), `tallied is a list: ${JSON.stringify(apply.tallied)}`);
});

test('the call to apply_settlement carries each player\'s crowd pay as the Acts alone, never an amount (crowd pay, section 5)', async () => {
  const { db, calls } = fakeDb();
  await runSettlement(db, instance, new Date(TO).toISOString());
  const apply = calls.find((c) => c.fn === 'apply_settlement')!.args;
  // Cat, Dee, Eve and Fay each reacted to Bob's one post in the window; Bob reacted to nothing. The amount is the SQL's to price, from the setting.
  assert.deepEqual(apply.crowd, [
    { player: 'cat', acts: ['p1'] }, { player: 'dee', acts: ['p1'] }, { player: 'eve', acts: ['p1'] }, { player: 'fay', acts: ['p1'] },
  ]);
  for (const row of apply.crowd as object[]) assert.deepEqual(Object.keys(row).sort(), ['acts', 'player'], 'a row says who and which Acts, never how much');
});

test('the settings rows reach the settlement: an admin\'s tuning of a vote or a class\'s number is what pays', async () => {
  const { db, calls } = fakeDb(day, { vote: 20, economy: { ...instance.settings.economy, 'lurker.earlyMatch': 40 }, copy: { rosterThreadTitle: 'x' } });
  await runSettlement(db, instance, new Date(TO).toISOString());
  const entries = calls.find((c) => c.fn === 'apply_settlement')!.args.entries as { reason: string; amount: number }[];
  assert.equal(entries.find((e) => e.reason === 'heel.drewHeat')?.amount, 140, 'three and a half votes of heat, two votes\' worth each, at 20 a vote');
  assert.equal(entries.find((e) => e.reason === 'lurker.calledIt')?.amount, 20);
});

test('the settings row\'s economy is the whole economy, as the SQL reads it: a number it lacks is refused, not filled from the code', async () => {
  const { db, calls } = fakeDb(day, { economy: { 'lurker.earlyMatch': 40 } });
  await assert.rejects(runSettlement(db, instance, new Date(TO).toISOString()), /lurker\.earlyPlayers/);
  assert.ok(!calls.some((c) => c.fn === 'apply_settlement'));
});

test('a database with no economy row is refused, never settled on the code\'s numbers', async () => {
  const { db } = fakeDb(day, { vote: 10 });
  await assert.rejects(runSettlement(db, instance, new Date(TO).toISOString()), /economy/);
});

test('a run with nothing to settle reads no settings and calls nothing but the window check', async () => {
  const { db, calls } = fakeDb();
  await runSettlement(db, instance, new Date(FROM).toISOString());
  assert.deepEqual(calls.map((c) => c.fn), ['next_settlement_window']);
});

test('the vote check runs after each window apply_settlement applies, with that window\'s end, and never for a window another run applied (one account, Task 9)', async () => {
  const { db, calls } = fakeDb(day, { economy: instance.settings.economy }, {}, [new Date(FROM).toISOString()]);
  await runSettlement(db, instance, new Date(FROM + 3 * 24 * H).toISOString());
  const seq = calls.filter((c) => c.fn === 'apply_settlement' || c.fn === 'flag_vote_feeding').map((c) => `${c.fn} ${String(c.args.until ?? c.args.window_end)}`);
  const end = (n: number) => new Date(FROM + n * 24 * H).toISOString();
  assert.deepEqual(seq, [
    `apply_settlement ${end(1)}`,
    `apply_settlement ${end(2)}`, `flag_vote_feeding ${end(2)}`,
    `apply_settlement ${end(3)}`, `flag_vote_feeding ${end(3)}`,
  ]);
});

test('a vote check that throws is logged, and the run\'s outcome is what it would have been (one account, Task 9)', async () => {
  const until = new Date(FROM + 2 * 24 * H).toISOString();
  const plain = await runSettlement(fakeDb().db, instance, until);
  const { db, calls } = fakeDb(day, { economy: instance.settings.economy }, { votes: true });
  const errors: unknown[] = [];
  const log = console.error;
  console.error = (...a: unknown[]) => { errors.push(a); };
  let out;
  try { out = await runSettlement(db, instance, until); } finally { console.error = log; }
  assert.deepEqual(out, plain);
  assert.equal(calls.filter((c) => c.fn === 'apply_settlement').length, 2, 'the second window is still settled');
  assert.ok(errors.some((e) => JSON.stringify(e).includes('flag_vote_feeding: the connection dropped')), 'logged for an operator');
});

test('a settlement whose tally or reveal could not be written says so in the log and the outcome', async () => {
  const { db } = fakeDb();
  const apply = db.rpc;
  db.rpc = async <T>(fn: string, args: Record<string, unknown>) => {
    const out = await apply<T>(fn, args);
    return (fn === 'apply_settlement' ? { ...(out as object), masks: 'the instance gives no words for copy.rosterThreadTitle; seed them' } : out) as T;
  };
  const errors: unknown[] = [];
  const log = console.error;
  console.error = (...a: unknown[]) => { errors.push(a); };
  let out;
  try { out = await runSettlement(db, instance, new Date(TO).toISOString()); } finally { console.error = log; }
  assert.equal(out.status === 'applied' && out.windows[0]!.masks, 'the instance gives no words for copy.rosterThreadTitle; seed them');
  assert.ok(errors.some((e) => JSON.stringify(e).includes('copy.rosterThreadTitle')), 'logged for an operator');
});

test('a run that stops behind says so, and still sends no outbox', async () => {
  const { db, calls } = fakeDb();
  const out = await runSettlement(db, instance, new Date(FROM + 40 * 24 * H).toISOString());
  assert.equal(out.status === 'applied' && out.behind, true);
  assert.ok(!calls.some((c) => c.fn === 'due_broadcasts'));
});

test('settings rows that would make the instance not whole are refused before anything is settled', async () => {
  const { db, calls } = fakeDb(day, { economy: { 'lurker.earlyMatch': 'lots' } });
  await assert.rejects(runSettlement(db, instance, new Date(TO).toISOString()), /lurker\.earlyMatch/);
  assert.ok(!calls.some((c) => c.fn === 'apply_settlement'));
});

test('missed days are settled one window at a time, in order, until the run is caught up', async () => {
  const { db, calls } = fakeDb();
  const out = await runSettlement(db, instance, new Date(TO + 24 * H).toISOString());
  const applied = calls.filter((c) => c.fn === 'apply_settlement').map((c) => [c.args.window_start, c.args.window_end]);
  assert.deepEqual(applied, [[new Date(FROM).toISOString(), new Date(TO).toISOString()], [new Date(TO).toISOString(), new Date(TO + 24 * H).toISOString()]]);
  assert.equal(out.status, 'applied');
  assert.equal(out.status === 'applied' && out.windows.length, 2);
});

test('a run that fails between two missed windows keeps the first, and the next run resumes at the second', async () => {
  const failing = { at: new Date(TO).toISOString() as string | undefined };
  const { db, calls } = fakeDb(day, undefined, failing);
  await assert.rejects(runSettlement(db, instance, new Date(TO + 24 * H).toISOString()), DatabaseError);
  assert.deepEqual(calls.filter((c) => c.fn === 'apply_settlement').map((c) => c.args.window_start), [new Date(FROM).toISOString()]);
  failing.at = undefined;
  const resumed = await runSettlement(db, instance, new Date(TO + 24 * H).toISOString());
  assert.equal(resumed.status === 'applied' && resumed.windows.length, 1, 'the next run settles only the window still waiting');
  assert.deepEqual(calls.filter((c) => c.fn === 'apply_settlement').map((c) => c.args.window_start), [new Date(FROM).toISOString(), new Date(TO).toISOString()]);
});

test('a run that applied one window, where another run applied the one before, says it applied', async () => {
  const { db } = fakeDb(day, undefined, {}, [new Date(FROM).toISOString()]);
  const out = await runSettlement(db, instance, new Date(TO + 24 * H).toISOString());
  assert.equal(out.status, 'applied');
  assert.deepEqual(out.status === 'applied' && out.windows.map((w) => w.applied), [false, true]);
});

test('a run stops starting windows once its time is spent, says it is behind, and the next run carries on', async () => {
  const { db, calls } = fakeDb();
  let t = 0;
  // Each window takes a third of the run's time: the third starts at its limit, and waits.
  const clock = () => { const now = t; t += MOST_RUN_MS / 3; return now; };
  const first = await runSettlement(db, instance, new Date(FROM + 5 * 24 * H).toISOString(), { clock });
  assert.equal(first.status === 'applied' && first.behind, true);
  const settledFirst = calls.filter((c) => c.fn === 'apply_settlement').length;
  assert.ok(settledFirst >= 1 && settledFirst < 5, `the run stopped early: ${settledFirst}`);
  const second = await runSettlement(db, instance, new Date(FROM + 5 * 24 * H).toISOString());
  assert.equal(second.status === 'applied' && second.behind, false);
  assert.equal(calls.filter((c) => c.fn === 'apply_settlement').length, 5);
});

test('a run settles at most a month of missed windows, says it is behind, and the next run carries on', async () => {
  const { db, calls } = fakeDb();
  const first = await runSettlement(db, instance, new Date(FROM + 40 * 24 * H).toISOString());
  assert.equal(first.status === 'applied' && first.windows.length, MOST_WINDOWS_PER_RUN);
  assert.equal(first.status === 'applied' && first.behind, true);
  const second = await runSettlement(db, instance, new Date(FROM + 40 * 24 * H).toISOString());
  assert.equal(second.status === 'applied' && second.windows.length, 40 - MOST_WINDOWS_PER_RUN);
  assert.equal(second.status === 'applied' && second.behind, false);
  assert.equal(calls.filter((c) => c.fn === 'apply_settlement').length, 40);
});

test('a second run of the same firing is a no-op', async () => {
  const { db, calls } = fakeDb();
  const until = new Date(TO).toISOString();
  await runSettlement(db, instance, until);
  const again = await runSettlement(db, instance, until);
  assert.equal(again.status, 'nothing to settle');
  assert.equal(calls.filter((c) => c.fn === 'apply_settlement').length, 1);
});

test('a window another run settled first is reported as such, not applied twice', async () => {
  const { db } = fakeDb();
  const until = new Date(TO).toISOString();
  // Two runs that both asked for the window before either applied it.
  const [a, b] = await Promise.all([runSettlement(db, instance, until), runSettlement(db, instance, until)]);
  assert.deepEqual([a.status, b.status].sort(), ['already settled', 'applied']);
});

test('a database error is thrown, not swallowed: the window stays unsettled for the next run', async () => {
  const db: Db = { rpc: async () => { throw new DatabaseError('settlement_input: no', '42501', 403); } };
  await assert.rejects(runSettlement(db, instance, new Date(TO).toISOString()), DatabaseError);
});

test('an until that is not a time is refused before anything is asked', async () => {
  const { db, calls } = fakeDb();
  await assert.rejects(runSettlement(db, instance, 'yesterday'), /until/);
  assert.equal(calls.length, 0);
});

/* ------------------------------------------------------------------------------- the Roster Report (the staff-board threads plan, Task 7) ---- */

import { AnswerRejected, type ChatRequest, type ModelResult, type Models } from '../../../engine/system/model.ts';
import { TransportFailure } from '../_shared/models/transport.ts';
import { LedgerWriteFailed, NotSent } from '../_shared/models/index.ts';
import { DEFAULT_ROSTER_COPY, rosterBodies, type RosterFacts } from '../../../engine/system/roster.ts';
import { repair, type Trim } from '../../../engine/system/validate.ts';

const W_END = new Date(TO).toISOString();
const THREAD = '0a1b2c3d-0000-4000-8000-0000000000aa';
const facts = (more: Partial<RosterFacts> = {}): RosterFacts => ({
  window: { start: new Date(FROM).toISOString(), end: W_END }, season: 1,
  newcomers: [{ character: 'c-new', name: 'Fresh Meat', act: 'a1', thread: THREAD, seq: 3 }],
  announced: [], landed: [], reveals: [], ...more,
});
const BOSS = instance.system.firstBoss;

/** The settlement's database with the roster's functions beside it: a due window, its facts, the Boss, and a writer that records what it is given. */
function withRoster(opts: { facts?: RosterFacts; due?: string[]; boss?: string | null; writeFails?: boolean; settings?: Record<string, unknown> } = {}) {
  const base = fakeDb(undefined, { economy: instance.settings.economy, ...opts.settings });
  const written: Record<string, unknown>[] = [];
  const rosterCalls: string[] = [];
  const due = opts.due ?? [W_END];
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      // One list of every call, the settlement's and the roster's, in the order they were made.
      if (/^(roster_|current_boss|write_roster_entry)/.test(fn)) base.calls.push({ fn, args });
      if (fn === 'roster_due') { rosterCalls.push(fn); return (due.filter((d) => !written.some((w) => w.window_end === d))) as T; }
      if (fn === 'roster_facts') { rosterCalls.push(fn); return (opts.facts ?? facts()) as T; }
      if (fn === 'current_boss') { rosterCalls.push(fn); return (opts.boss === undefined ? BOSS : opts.boss) as T; }
      if (fn === 'write_roster_entry') {
        rosterCalls.push(fn);
        if (opts.writeFails) throw new DatabaseError('write_roster_entry: the connection dropped', '08006', 500);
        written.push(args);
        return { written: true, posts: (args.bodies as string[]).length } as T;
      }
      return base.db.rpc<T>(fn, args);
    },
  };
  return { db, calls: base.calls, written, rosterCalls };
}

function repaired(value: unknown, rules: ChatRequest['rules']): { value: unknown; trims: readonly Trim[] } {
  if (!rules) return { value, trims: [] };
  const fixed = repair(value, rules);
  if (!fixed.ok) throw new AnswerRejected(`the answer failed ${fixed.predicate}`, fixed.predicate);
  return { value: fixed.value, trims: fixed.trims };
}

function fakeModels(answer: (r: ChatRequest) => unknown | Promise<unknown>) {
  const asked: ChatRequest[] = [];
  const models: Models = {
    // As the real model layer does (_shared/models/index.ts): the answer is repaired against the request's rules before the caller sees it.
    async chat(r) { asked.push(r); const { value, trims } = repaired(await answer(r), r.rules); return { value, usage: {}, provider: 'p', model: 'm', trims, retries: 0, costMicrodollars: 0 } as ModelResult<unknown>; },
    async complete() { throw new Error('the roster asks no completion'); },
  };
  return { models, asked };
}
const until = new Date(TO).toISOString();

test('the Roster Report: after the windows, a due window with something to report is read, commented on by one light chat call in the Boss\'s name, and written', async () => {
  const { db, written, calls } = withRoster();
  const { models, asked } = fakeModels(() => ({ commentary: 'Fresh meat, everyone.' }));
  await runSettlement(db, instance, until, { roster: { models: () => models } });
  assert.equal(asked.length, 1);
  assert.equal(asked[0]!.duty, 'roster');
  assert.equal(asked[0]!.tier, 'light');
  assert.equal(asked[0]!.maxTokens, CHATTER_TOKENS);
  assert.equal(asked[0]!.staff, BOSS);
  assert.equal(written.length, 1);
  assert.equal(written[0]!.window_end, W_END);
  assert.deepEqual(written[0]!.newcomers, ['c-new']);
  const bodies = written[0]!.bodies as string[];
  assert.ok(bodies[0]!.startsWith('Fresh meat, everyone.\n'), bodies[0]);
  assert.ok(bodies[0]!.includes(`[url=/t/${THREAD}?page=1#post-3]Fresh Meat[/url]`));
  assert.equal((written[0]!.record as { commentary: string }).commentary, 'Fresh meat, everyone.');
  // After the settlement's own work; the outbox is the outbox function's, never touched here.
  const order = calls.map((c) => c.fn);
  const write = order.indexOf('write_roster_entry');
  assert.ok(write >= 0, `the entry is written: ${order.join(', ')}`);
  assert.ok(write > order.lastIndexOf('apply_settlement'), `after the last settlement: ${order.join(', ')}`);
  assert.ok(!order.includes('due_broadcasts'), `the settlement sends no outbox: ${order.join(', ')}`);
});

test('the commentary call is given the Boss\'s persona and the list, and nothing else: no id, no link, no player', async () => {
  const { db } = withRoster();
  const { models, asked } = fakeModels(() => ({ commentary: 'x' }));
  await runSettlement(db, instance, until, { roster: { models: () => models } });
  const r = asked[0]!;
  assert.match(r.system, /FanGaME|Boss|boss/i);
  const text = [r.system, ...r.messages.map((m) => m.content)].join('\n');
  assert.ok(text.includes('Fresh Meat'));
  assert.ok(!/c-new|a1\b|\/t\/|\[url|0a1b2c3d|bob|cat|dee/.test(r.messages.map((m) => m.content).join('\n')), `the message holds only the list: ${r.messages[0]!.content}`);
});

test('a failed commentary posts the stock heading, and records why; the settlement\'s answer is the same as with no roster', async () => {
  const plain = fakeDb();
  const without = await runSettlement(plain.db, instance, until);
  for (const failure of [new AnswerRejected('no JSON', 'notJson'), new TransportFailure('the provider never answered')]) {
    const { db, written } = withRoster();
    const { models } = fakeModels(() => { throw failure; });
    const out = await runSettlement(db, instance, until, { roster: { models: () => models } });
    assert.deepEqual(out, without, 'the roster adds nothing to the answer');
    assert.equal(written.length, 1, 'the entry is written all the same');
    const bodies = written[0]!.bodies as string[];
    assert.ok(bodies[0]!.startsWith(`${DEFAULT_ROSTER_COPY.stockHeading}\n`), bodies[0]);
    const record = written[0]!.record as { commentary: unknown; commentaryFailed: string };
    assert.equal(record.commentary, null);
    assert.match(record.commentaryFailed, /./);
  }
});

test('an answer with no usable commentary posts the stock heading too', async () => {
  const { db, written } = withRoster();
  const { models } = fakeModels(() => ({ commentary: '   ' }));
  await runSettlement(db, instance, until, { roster: { models: () => models } });
  assert.ok((written[0]!.bodies as string[])[0]!.startsWith(DEFAULT_ROSTER_COPY.stockHeading));
});

test('a window with nothing to report is written with no posts and no call', async () => {
  const { db, written } = withRoster({ facts: facts({ newcomers: [] }) });
  const { models, asked } = fakeModels(() => ({ commentary: 'x' }));
  await runSettlement(db, instance, until, { roster: { models: () => models } });
  assert.equal(asked.length, 0);
  assert.deepEqual(written.map((w) => [w.bodies, w.newcomers]), [[[], []]]);
});

test('a failed write never fails the settlement, and the window is still due at the next run', async () => {
  const failing = withRoster({ writeFails: true });
  const { models } = fakeModels(() => ({ commentary: 'x' }));
  const out = await runSettlement(failing.db, instance, until, { roster: { models: () => models } });
  assert.equal(out.status, 'applied');
  assert.equal(failing.calls.filter((c) => c.fn === 'apply_settlement').length, 1, 'the settlement was applied');
  // The next run: the writer works now, and finds the window due (nothing to settle, the roster runs all the same).
  const { db, written } = withRoster();
  const next = await runSettlement(db, instance, new Date(FROM).toISOString(), { roster: { models: () => models } });
  assert.equal(next.status, 'nothing to settle');
  assert.equal(written.length, 1, 'a run with nothing to settle still writes the entries that are due');
});

test('a limit too small for the report is found before the paid call: no call, and the entry is written skipped with the reason, so no later run repeats anything', async () => {
  const { db, written } = withRoster({ settings: { postMaxLength: 30 } });
  const { models, asked } = fakeModels(() => ({ commentary: 'x' }));
  const out = await runSettlement(db, instance, until, { roster: { models: () => models } });
  assert.equal(out.status, 'applied');
  assert.equal(asked.length, 0, 'no model call is paid for a report that cannot be posted');
  assert.equal(written.length, 1);
  assert.deepEqual(written[0]!.bodies, []);
  assert.match(String((written[0]!.record as { skipped?: string }).skipped), /postMaxLength 30/);
  assert.deepEqual(written[0]!.newcomers, [], 'what was not listed is not written down as seen');
});

test('a long answer passes the model layer uncut and posts whole, past the 280 the prompt asks for', async () => {
  const long = 'Short line here. '.repeat(40).trim();
  const { db, written } = withRoster();
  const { models } = fakeModels(() => ({ commentary: long }));
  await runSettlement(db, instance, until, { roster: { models: () => models } });
  const record = written[0]!.record as { commentary: string; trims?: unknown };
  assert.equal(record.commentary, long);
  assert.equal(record.trims, undefined, 'nothing was cut, so nothing is recorded');
  assert.ok((written[0]!.bodies as string[])[0]!.startsWith(`${long}\n`));
});

test('an answer longer than the post limit is cut at a sentence to fit the first post, and the cut is on the record', async () => {
  // A limit that holds every heading and item, and not the answer.
  const words = { postsPerPage: instance.settings.postsPerPage, className: (key: string) => instance.classes.find((c) => c.key === key)?.name ?? key };
  let limit = 1;
  while (!(() => { try { rosterBodies(facts(), DEFAULT_ROSTER_COPY, limit, { ...words, commentary: null }); return true; } catch { return false; } })()) limit += 1;
  const long = 'Short line here. '.repeat(Math.ceil((limit + 100) / 17)).trim();
  assert.ok(long.length > limit);
  const { db, written } = withRoster({ settings: { postMaxLength: limit } });
  const { models, asked } = fakeModels(() => ({ commentary: long }));
  await runSettlement(db, instance, until, { roster: { models: () => models } });
  assert.equal(asked.length, 1, 'the call is made: any answer can be cut to fit');
  const record = written[0]!.record as { commentary: string; trims: { path: string; predicate: string }[] };
  assert.ok(record.commentary.length <= limit && record.commentary.endsWith('.') && long.startsWith(record.commentary), record.commentary);
  assert.deepEqual(record.trims.map((t) => [t.path, t.predicate]), [['commentary', `postMaxLength(${limit})`]]);
  assert.ok((written[0]!.bodies as string[]).every((b) => b.length <= limit));
});

test('the probe holds the stock heading too: an answer with no commentary opens the post under it, so a limit that cannot hold it is found before the call', async () => {
  // The items fit the limit; the instance's stock heading does not. An answer cut to fit would post, but a blank one would leave the heading to open the post, and nothing could be posted after the call was paid for.
  const words = { postsPerPage: instance.settings.postsPerPage, className: (key: string) => instance.classes.find((c) => c.key === key)?.name ?? key };
  let limit = 1;
  while (!(() => { try { rosterBodies(facts(), DEFAULT_ROSTER_COPY, limit, { ...words, commentary: 'x' }); return true; } catch { return false; } })()) limit += 1;
  const copy = { ...DEFAULT_ROSTER_COPY, stockHeading: 'H'.repeat(limit + 1) };
  const { db, written } = withRoster({ settings: { postMaxLength: limit } });
  const { models, asked } = fakeModels(() => ({ commentary: '' }));
  const out = await runSettlement(db, instance, until, { roster: { models: () => models, copy } });
  assert.equal(out.status, 'applied');
  assert.equal(asked.length, 0, 'no call is paid for a report that could not be posted under its own heading');
  assert.equal(written.length, 1);
  assert.match(String((written[0]!.record as { skipped?: string }).skipped), new RegExp(`postMaxLength ${limit}`));
});

test('a roster that cannot read its due windows never fails the run', async () => {
  const base = fakeDb();
  const db: Db = { rpc: async <T>(fn: string, args: Record<string, unknown>): Promise<T> => { if (fn === 'roster_due') throw new DatabaseError('roster_due: no', '42501', 403); return base.db.rpc<T>(fn, args); } };
  const { models } = fakeModels(() => ({ commentary: 'x' }));
  const out = await runSettlement(db, instance, until, { roster: { models: () => models } });
  assert.equal(out.status, 'applied');
});

test('a ledger that cannot be written stops the roster, leaving the window due, and still never fails the settlement', async () => {
  const { db, written } = withRoster();
  const { models } = fakeModels(() => { throw new LedgerWriteFailed('the ledger is down'); });
  const out = await runSettlement(db, instance, until, { roster: { models: () => models } });
  assert.equal(out.status, 'applied');
  assert.equal(written.length, 0, 'an unrecorded call is not followed by an entry; the window is due again');
});

test('with no Boss, or the System off, no call is made and the entry is written under the stock heading for the database to skip', async () => {
  for (const setup of [{ boss: null }, { boss: BOSS }]) {
    const { db, written } = withRoster(setup);
    const off = setup.boss === BOSS;
    const settings = off ? { economy: instance.settings.economy, systemEnabled: false } : undefined;
    const fake = fakeDb(undefined, settings);
    const wrapped: Db = { rpc: async <T>(fn: string, args: Record<string, unknown>) => (['roster_due', 'roster_facts', 'current_boss', 'write_roster_entry'].includes(fn) ? db.rpc<T>(fn, args) : fake.db.rpc<T>(fn, args)) };
    const { models, asked } = fakeModels(() => ({ commentary: 'x' }));
    await runSettlement(wrapped, instance, until, { roster: { models: () => models } });
    assert.equal(asked.length, 0, off ? 'the System is off' : 'no Boss');
    assert.equal(written.length, 1);
  }
});

test('the windows are written oldest first, and one run writes only as many as a run may', async () => {
  const due = Array.from({ length: 40 }, (_, i) => new Date(TO + (i + 1) * 3_600_000).toISOString());
  const { db, written } = withRoster({ due: [...due].reverse().reverse() });
  const { models } = fakeModels(() => ({ commentary: 'x' }));
  await runSettlement(db, instance, until, { roster: { models: () => models } });
  assert.deepEqual(written.map((w) => w.window_end), due.slice(0, written.length));
  assert.ok(written.length > 0 && written.length <= MOST_WINDOWS_PER_RUN, `${written.length}`);
});

test('without a roster option a run asks nothing of the roster', async () => {
  const { db, calls } = withRoster();
  await runSettlement(db, instance, until);
  assert.ok(!calls.some((c) => /roster/.test(c.fn)));
});

test('a run that stops behind leaves the roster for the run that catches up', async () => {
  const { db, rosterCalls } = withRoster();
  const { models } = fakeModels(() => ({ commentary: 'x' }));
  const out = await runSettlement(db, instance, new Date(FROM + (MOST_WINDOWS_PER_RUN + 2) * 24 * H).toISOString(), { roster: { models: () => models } });
  assert.equal((out as { behind: boolean }).behind, true);
  assert.deepEqual(rosterCalls, []);
});

test('a commentary the model layer would not send writes nothing: the window stays due for the next run (#2610)', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const due = '2026-11-02T08:17:00.000Z';
  const { db, written } = withRoster({ due: [due] });
  await runSettlement(db, instance, until, { roster: { models: () => fakeModels(() => { throw new NotSent(); }).models } });
  assert.deepEqual(written, []);
  assert.ok(errors.mock.calls.some((c) => /stay due/.test(String(c.arguments[0]))));
});

test('never-amplify, the roster commentary: the persona asked is told the never-amplify list', async () => {
  const { db } = withRoster();
  const { models, asked } = fakeModels(() => ({ commentary: 'Fresh meat, everyone.' }));
  await runSettlement(db, instance, until, { roster: { models: () => models } });
  assertNeverAmplify(asked);
});
