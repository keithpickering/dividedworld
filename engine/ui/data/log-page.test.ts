import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CardEvent, WalletEvent } from './api.ts';
import { assembleLog, justBefore, mergeLogs, newestLines, micros, type LedgerRow, type LogRead, type ShareRow } from './log-page.ts';

const none: LogRead = { ledger: [], shares: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], groupMoves: [], reports: [], appeals: [], cosmetics: [] };
const line = (settlement: number, endsAt: string, character: string, reason: string, amount: number): LedgerRow =>
  ({ settlement, startsAt: '2026-10-28T08:17:00Z', endsAt, sharesKept: true, character, reason, amount });
const bought = (at: string): CardEvent => ({ card: 'whoops', kind: 'bought', act: null, price: 100, at });
const spent = (at: string): WalletEvent => ({ settlement: null, kind: 'purchase', change: -100, overflow: 0, floored: 0, balanceAfter: 0, ref: null, at });

test('micros reads the microseconds Postgres writes, where a millisecond would lose them', () => {
  assert.equal(micros('2026-10-30T08:17:00.000123+00:00') - micros('2026-10-30T08:17:00+00:00'), 123);
  assert.equal(micros('2026-10-30T08:17:00.5Z') - micros('2026-10-30T08:17:00Z'), 500_000);
  assert.equal(micros('2026-10-30T09:17:00+01:00'), micros('2026-10-30T08:17:00Z'));
});

test('a read that came back short is the whole log: nothing is cut, and nothing is older', () => {
  const log = newestLines({ ...none, ledger: [line(2, '2026-10-30T08:17:00Z', 'p', 'heel.drewHeat', 20)], cards: [bought('2026-10-29T20:10:00Z')] }, 3);
  assert.equal(log.before, null);
  assert.deepEqual(log.settlements.map((s) => s.id), [2]);
  assert.equal(log.cards.length, 1);
});

test('the cursor is the source\'s own time, to the microsecond, so a row a millisecond would round onto is not skipped', () => {
  const cards = [bought('2026-10-30T09:00:00.000900+00:00'), bought('2026-10-30T09:00:00.000400+00:00')];
  const log = newestLines({ ...none, cards, wallet: [spent('2026-10-30T09:00:00.000600+00:00')] }, 2);
  assert.equal(log.before, '2026-10-30T09:00:00.000400+00:00');
  assert.deepEqual(log.cards.map((c) => c.at), ['2026-10-30T09:00:00.000900+00:00']);
  assert.deepEqual(log.wallet.map((e) => e.at), ['2026-10-30T09:00:00.000600+00:00']);
});

test('each line carries its shares, largest first, and a line the estimate valued nothing for carries none', () => {
  const ledger = [line(7, '2026-10-30T08:17:00Z', 'p', 'heel.drewHeat', 20), line(7, '2026-10-30T08:17:00Z', 'p', 'heel.shrugged', -5)];
  const shares: ShareRow[] = [
    { settlement: 7, character: 'p', reason: 'heel.drewHeat', card: null, act: 'a1', quadrant: 'excitedNegative', amount: 8 },
    { settlement: 7, character: 'p', reason: 'heel.drewHeat', card: null, act: 'a2', quadrant: 'excitedNegative', amount: 12 },
  ];
  const [s] = assembleLog({ ...none, ledger, shares }, null).settlements;
  assert.deepEqual(s!.lines, [
    { character: 'p', reason: 'heel.drewHeat', amount: 20, shares: [{ act: 'a2', quadrant: 'excitedNegative', amount: 12 }, { act: 'a1', quadrant: 'excitedNegative', amount: 8 }] },
    { character: 'p', reason: 'heel.shrugged', amount: -5, shares: [] },
  ]);
});

test('shares of one size are ordered by their Act, and lines by character and then reason, so both backends hand the same order', () => {
  const ledger = [line(7, '2026-10-30T08:17:00Z', 'q', 'heel.shrugged', -5), line(7, '2026-10-30T08:17:00Z', 'p', 'heel.stoleThunder', 4), line(7, '2026-10-30T08:17:00Z', 'p', 'heel.drewHeat', 4)];
  const shares: ShareRow[] = [
    { settlement: 7, character: 'p', reason: 'heel.drewHeat', card: null, act: 'b', quadrant: 'excitedNegative', amount: 2 },
    { settlement: 7, character: 'p', reason: 'heel.drewHeat', card: null, act: 'a', quadrant: 'excitedNegative', amount: 2 },
  ];
  const [s] = assembleLog({ ...none, ledger, shares }, null).settlements;
  assert.deepEqual(s!.lines.map((l) => [l.character, l.reason]), [['p', 'heel.drewHeat'], ['p', 'heel.stoleThunder'], ['q', 'heel.shrugged']]);
  assert.deepEqual(s!.lines[0]!.shares.map((sh) => sh.act), ['a', 'b']);
});

test('settlements read newest first, whatever order the rows came in', () => {
  const ledger = [line(1, '2026-10-29T08:17:00Z', 'p', 'heel.drewHeat', 1), line(2, '2026-10-30T08:17:00Z', 'p', 'heel.drewHeat', 2)];
  assert.deepEqual(assembleLog({ ...none, ledger }, null).settlements.map((s) => s.id), [2, 1]);
});

test('a source a payload does not name stays absent, and one it names stays, empty or not', () => {
  const optional = ['draws', 'wallsDrawn', 'ballots', 'pollCloses', 'moved', 'scoredAs', 'duels', 'trades', 'letters', 'pound'] as const;
  for (const key of optional) {
    assert.ok(!(key in assembleLog(none, null)), `${key} is named by a read that has none`);
    assert.deepEqual(assembleLog({ ...none, [key]: [] }, null)[key], [], key);
  }
});

test('the microsecond before an instant is written in UTC to the microsecond, whatever offset and fraction the instant was written with', () => {
  assert.equal(justBefore('2026-10-30T10:17:00.5+02:00'), '2026-10-30T08:17:00.499999+00:00');
  assert.equal(justBefore('2026-10-30T08:17:00.123456-05:30'), '2026-10-30T13:47:00.123455+00:00');
  assert.equal(justBefore('2026-10-30T08:17:00Z'), '2026-10-30T08:16:59.999999+00:00');
  assert.equal(justBefore('2026-01-01T00:00:00+00:00'), '2025-12-31T23:59:59.999999+00:00');
  for (const iso of ['2026-10-30T10:17:00.5+02:00', '2026-10-30T08:17:00.123456-05:30', '2026-10-30T08:17:00Z']) assert.equal(micros(iso) - micros(justBefore(iso)), 1);
});

test('a share finds the line of its own card: two card lines of one character and reason each hold only their own share', () => {
  const ride = (card: string, amount: number): LedgerRow => ({ ...line(5, '2026-10-30T08:17:00Z', 'p', 'card.ride', amount), params: { card } });
  const share = (card: string | null, amount: number): ShareRow => ({ settlement: 5, character: 'p', reason: 'card.ride', card, act: 'a1', quadrant: 'excitedPositive', amount });
  const log = assembleLog({ ...none, ledger: [ride('y', 7), ride('x', 3)], shares: [share('x', 3), share('y', 7)] }, null);
  assert.deepEqual(log.settlements[0]!.lines.map((l) => [l.params?.card, l.shares.map((s) => s.amount)]), [['x', [3]], ['y', [7]]]);
});

test('lines of one character and reason are ordered by card, no card first, and a share with no card never files under a card', () => {
  const ride = (card: string | null, amount: number): LedgerRow => ({ ...line(5, '2026-10-30T08:17:00Z', 'p', 'card.ride', amount), ...(card === null ? {} : { params: { card } }) });
  const share = (card: string | null, amount: number): ShareRow => ({ settlement: 5, character: 'p', reason: 'card.ride', card, act: 'a1', quadrant: 'excitedPositive', amount });
  const log = assembleLog({ ...none, ledger: [ride('y', 7), ride('x', 3), ride(null, 1)], shares: [share('y', 7), share(null, 1), share('x', 3)] }, null);
  assert.deepEqual(log.settlements[0]!.lines.map((l) => [l.params?.card ?? null, l.shares.map((s) => s.amount)]), [[null, [1]], ['x', [3]], ['y', [7]]]);
});

test('newestLines pairs each lapsed back with one card row: a taken back card, and a back with no card returned, are lines of their own', () => {
  const at = '2026-10-30T10:00:00+00:00';
  const older = '2026-10-29T10:00:00+00:00';
  const back = (kind: 'returned' | 'bought') => ({ card: 'whoops', kind, act: null, price: 0, at });
  const end = (endedBy: 'time' | 'taken back') => ({ play: endedBy, card: 'whoops', post: 'p', spring: null, endedAt: at, endedBy });
  const lines = (read: LogRead) => {
    /* With one older line, the page at a limit of n keeps everything exactly when there are fewer than n + 1 lines. */
    const all = { ...read, packs: [{ pack: 'x', kind: 'starter', price: 0, repriced: false, contents: [], at: older, source: 'bought' as const, openedAt: null }] };
    for (let n = 1; ; n++) if (newestLines(all, n).before === null) return n - 1;
  };
  assert.equal(lines({ ...none, cards: [back('returned'), back('returned')], setEnds: [end('time'), end('time'), end('time')] }), 3);
  assert.equal(lines({ ...none, cards: [back('returned')], setEnds: [end('taken back')] }), 2);
  assert.equal(lines({ ...none, cards: [back('bought')], setEnds: [end('time')] }), 2);
});

const passed = (at: string, act: string) => ({ act, post: 'p1', character: 'p', by: 'm', byName: 'Mod Bot', at, place: { thread: 't', title: 'Hello', seq: 1 } });

test('a seen mark is a line: the page rule counts it, cuts at it and loses none of them between two pages', () => {
  const seen = [passed('2026-10-30T09:00:03+00:00', 'a3'), passed('2026-10-30T09:00:02+00:00', 'a2'), passed('2026-10-30T09:00:01+00:00', 'a1')];
  const first = newestLines({ ...none, seen }, 2);
  assert.deepEqual(first.seen!.map((r) => r.act), ['a3', 'a2']);
  assert.equal(first.before, '2026-10-30T09:00:01+00:00');
  const older = newestLines({ ...none, seen: seen.slice(2) }, 2);
  assert.deepEqual(mergeLogs(first, older).seen!.map((r) => r.act), ['a3', 'a2', 'a1']);
  assert.equal('seen' in assembleLog(none, null), false);
});
