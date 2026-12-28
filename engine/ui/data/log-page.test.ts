import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CardEvent, LetterRow, PoundRow, WalletEvent } from './api.ts';
import { cutLog, justBefore, newestLines, LOG_ROWS, micros, readLogPage, type LedgerRow, type LogRange, type LogRead, type ShareRow } from './log-page.ts';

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
  const log = cutLog({ ...none, ledger: [line(2, '2026-10-30T08:17:00Z', 'p', 'heel.drewHeat', 20)], cards: [bought('2026-10-29T20:10:00Z')] }, 3);
  assert.equal(log.before, null);
  assert.deepEqual(log.settlements.map((s) => s.id), [2]);
  assert.equal(log.cards.length, 1);
});

test('a full source ends the page at its oldest time; every source keeps only what is newer, and the next page starts there', () => {
  const read: LogRead = {
    ...none,
    cards: [bought('2026-10-30T10:00:00Z'), bought('2026-10-30T09:00:00Z')],
    wallet: [spent('2026-10-30T09:30:00Z'), spent('2026-10-30T09:00:00Z')],
    ledger: [line(3, '2026-10-30T08:17:00Z', 'p', 'heel.drewHeat', 20)],
  };
  const log = cutLog(read, 2);
  /* Both full sources reached 09:00; the page keeps what is after it, and the settlement at 08:17 waits for the next page. */
  assert.equal(log.before, '2026-10-30T09:00:00Z');
  assert.deepEqual(log.cards.map((c) => c.at), ['2026-10-30T10:00:00Z']);
  assert.deepEqual(log.wallet.map((e) => e.at), ['2026-10-30T09:30:00Z']);
  assert.deepEqual(log.settlements, []);
});

test('the texts cards wrote on the player\'s posts are a source of their own: a full one ends the page at its oldest time', () => {
  const w = (at: string, version: string) => ({ play: 'k', post: 'p', version, failed: false, opening: false, over: false, at });
  const log = cutLog({ ...none, writes: [w('2026-10-30T10:00:00Z', 'v3'), w('2026-10-30T09:00:00Z', 'v2')], cards: [bought('2026-10-30T09:30:00Z'), bought('2026-10-30T08:00:00Z')] }, 2);
  assert.equal(log.before, '2026-10-30T09:00:00Z');
  assert.deepEqual(log.writes.map((x) => x.version), ['v3']);
  assert.deepEqual(log.cards.map((c) => c.at), ['2026-10-30T09:30:00Z']);
});

test('the draws and the washes on a surface are two sources of their own: each full one ends the page at its oldest time, and a page that holds none leaves them out', () => {
  const r = (act: string, at: string) => ({ act, kind: 'draw' as const, play: 'k', post: 'p', character: 'c', mine: 'm', at, cells: 600 });
  const log = cutLog({ ...none, draws: [r('d2', '2026-10-30T10:00:00Z'), r('d1', '2026-10-30T09:00:00Z')], wallsDrawn: [r('d4', '2026-10-30T09:30:00Z'), r('d3', '2026-10-30T08:00:00Z')] }, 2);
  assert.equal(log.before, '2026-10-30T09:00:00Z');
  assert.deepEqual(log.draws?.map((x) => x.act), ['d2']);
  assert.deepEqual(log.wallsDrawn?.map((x) => x.act), ['d4']);
  assert.equal('draws' in cutLog(none, 2), false);
  assert.equal('wallsDrawn' in cutLog(none, 2), false);
});

test('a settlement whose lines ran past a full read is left whole for the next page', () => {
  const ledger = [
    line(5, '2026-10-31T08:17:00Z', 'p', 'heel.drewHeat', 20),
    line(4, '2026-10-30T08:17:00Z', 'p', 'heel.drewHeat', 10),
    line(4, '2026-10-30T08:17:00Z', 'h', 'face.cheered', 5),
  ];
  const log = cutLog({ ...none, ledger }, 3);
  assert.deepEqual(log.settlements.map((s) => [s.id, s.lines.length]), [[5, 1]]);
  assert.equal(log.before, '2026-10-30T08:17:00Z');
});

test('the cursor is the source\'s own time, to the microsecond, so a row a millisecond would round onto is not skipped', () => {
  const cards = [bought('2026-10-30T09:00:00.000900+00:00'), bought('2026-10-30T09:00:00.000400+00:00')];
  const log = cutLog({ ...none, cards, wallet: [spent('2026-10-30T09:00:00.000600+00:00')] }, 2);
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
  const [s] = cutLog({ ...none, ledger, shares }).settlements;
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
  const [s] = cutLog({ ...none, ledger, shares }).settlements;
  assert.deepEqual(s!.lines.map((l) => [l.character, l.reason]), [['p', 'heel.drewHeat'], ['p', 'heel.stoleThunder'], ['q', 'heel.shrugged']]);
  assert.deepEqual(s!.lines[0]!.shares.map((sh) => sh.act), ['a', 'b']);
});

test('settlements read newest first, whatever order the rows came in', () => {
  const ledger = [line(1, '2026-10-29T08:17:00Z', 'p', 'heel.drewHeat', 1), line(2, '2026-10-30T08:17:00Z', 'p', 'heel.drewHeat', 2)];
  assert.deepEqual(cutLog({ ...none, ledger }).settlements.map((s) => s.id), [2, 1]);
});

test('where two full sources reach different times, the page ends at the newer, so the other\'s rows past it wait for the next page', () => {
  const read: LogRead = {
    ...none,
    cards: [bought('2026-10-30T10:00:00Z'), bought('2026-10-30T09:00:00Z')],
    wallet: [spent('2026-10-30T09:30:00Z'), spent('2026-10-30T08:00:00Z')],
  };
  const log = cutLog(read, 2);
  /* The card ledger may hold more between 08:00 and 09:00, so the wallet's 08:00 cannot be shown before them. */
  assert.equal(log.before, '2026-10-30T09:00:00Z');
  assert.deepEqual(log.wallet.map((e) => e.at), ['2026-10-30T09:30:00Z']);
});

/*
 * #89 F4: a source that holds `LOG_ROWS` rows at one instant. Cut at that instant, the page keeps nothing of it and hands the same
 * instant back as the cursor, so Show older lines would read the same page forever. The cursors must only ever move back, and every
 * row must be read once.
 */
test('a source full at one instant never hands back the cursor it was read with: every row is read once, and the cursors only move back', async () => {
  const at9 = '2026-10-30T08:17:00.000000+00:00';
  const at8 = '2026-10-29T08:17:00.000000+00:00';
  const ledger: LedgerRow[] = [
    ...Array.from({ length: LOG_ROWS }, (_, k) => line(9, at9, `c${String(k).padStart(3, '0')}`, 'heel.drewHeat', k + 1)),
    line(8, at8, 'c000', 'heel.drewHeat', 7),
  ];
  const wallet = [spent(at9), spent(at8)];
  /* A backend's reads over these rows, as each source reads: newest first, at or before the cursor, a page long; or all at one instant. */
  const read = (range: LogRange): LogRead => {
    const fits = (iso: string) => ('at' in range ? micros(iso) === micros(range.at) : range.before === null || micros(iso) <= micros(range.before));
    const cap = <T,>(rows: T[]) => ('at' in range ? rows : rows.slice(0, range.limit));
    return { ...none, ledger: cap(ledger.filter((l) => fits(l.endsAt))), wallet: cap(wallet.filter((e) => fits(e.at))) };
  };
  const seen: string[] = [];
  const cursors: (string | null)[] = [null];
  for (let page = 0; page < 6; page++) {
    const cursor = cursors[cursors.length - 1]!;
    const log = await readLogPage(read, cursor);
    for (const s of log.settlements) for (const l of s.lines) seen.push(`${s.id} ${l.character}`);
    if (log.before === null) break;
    if (cursor !== null) assert.ok(micros(log.before) < micros(cursor), `the cursor ${log.before} did not move back from ${cursor}`);
    cursors.push(log.before);
  }
  assert.equal(new Set(seen).size, seen.length, 'a line was read twice');
  assert.equal(seen.length, LOG_ROWS + 1, 'a line was never read');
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
  const log = cutLog({ ...none, ledger: [ride('y', 7), ride('x', 3)], shares: [share('x', 3), share('y', 7)] });
  assert.deepEqual(log.settlements[0]!.lines.map((l) => [l.params?.card, l.shares.map((s) => s.amount)]), [['x', [3]], ['y', [7]]]);
});

test('lines of one character and reason are ordered by card, no card first, and a share with no card never files under a card', () => {
  const ride = (card: string | null, amount: number): LedgerRow => ({ ...line(5, '2026-10-30T08:17:00Z', 'p', 'card.ride', amount), ...(card === null ? {} : { params: { card } }) });
  const share = (card: string | null, amount: number): ShareRow => ({ settlement: 5, character: 'p', reason: 'card.ride', card, act: 'a1', quadrant: 'excitedPositive', amount });
  const log = cutLog({ ...none, ledger: [ride('y', 7), ride('x', 3), ride(null, 1)], shares: [share('y', 7), share(null, 1), share('x', 3)] });
  assert.deepEqual(log.settlements[0]!.lines.map((l) => [l.params?.card ?? null, l.shares.map((s) => s.amount)]), [[null, [1]], ['x', [3]], ['y', [7]]]);
});

test('a ballot and an admin\'s close of a poll page by when each landed: a full source ends the page, and an older payload with none leaves them out', () => {
  const place = { thread: 't', title: 'T', seq: 1 };
  const b = (act: string, at: string) => ({ act, poll: 'p', character: 'c', picks: [0], at, question: 'Q', secret: false, options: ['A', 'B'], changed: false, place });
  const k = (act: string, at: string) => ({ act, poll: 'p', character: 'c', at, question: 'Q', place });
  const log = cutLog({ ...none, ballots: [b('b1', '2026-10-30T10:00:00Z'), b('b2', '2026-10-30T09:00:00Z')], pollCloses: [k('k1', '2026-10-30T09:30:00Z')], cards: [bought('2026-10-30T08:00:00Z')] }, 2);
  assert.equal(log.before, '2026-10-30T09:00:00Z');
  assert.deepEqual(log.ballots?.map((x) => x.act), ['b1']);
  assert.deepEqual(log.pollCloses?.map((x) => x.act), ['k1']);
  assert.deepEqual(log.cards, []);
  assert.equal(cutLog(none).ballots, undefined);
});

test('duels are paged by their settlement\'s end: a full source ends the page, a short one limits nothing, and a read with none names none', () => {
  const duel = (settlement: number, endsAt: string) => ({ settlement, startsAt: '2026-10-28T08:17:00Z', endsAt, play: 'k', card: 'face-off', character: 'p', against: 'q', againstName: 'Q', own: 0, theirs: 0, ban: null, until: null, againstUntil: null });
  const cards = [bought('2026-10-30T12:00:00Z'), bought('2026-10-29T12:00:00Z')];
  const full = cutLog({ ...none, duels: [duel(3, '2026-10-30T08:17:00Z'), duel(2, '2026-10-29T08:17:00Z')] }, 2);
  assert.equal(full.before, '2026-10-29T08:17:00Z');
  assert.deepEqual(full.duels!.map((d) => d.settlement), [3]);
  const cut = cutLog({ ...none, cards, duels: [duel(1, '2026-10-28T08:17:00Z')] }, 2);
  assert.deepEqual(cut.duels, []);
  assert.equal(cutLog(none, 2).duels, undefined);
});

test('letters to the Pound and what became of a character given up page by when each happened: a full source ends the page, and a read with none names none', () => {
  const letter = (n: string, at: string): LetterRow => ({ letter: n, character: 'p', name: 'Pip', class: 'face', price: 50, at, closesAt: at, ruledAt: null, outcome: 'waiting', refunded: false });
  const pound = (kind: PoundRow['kind'], at: string): PoundRow => ({ act: null, kind, character: 'p', name: 'Pip', at, why: null });
  const [late, early] = ['2026-12-22T10:00:00Z', '2026-12-21T10:00:00Z'];
  const byLetters = cutLog({ ...none, letters: [letter('b', late), letter('a', early)], pound: [pound('gaveUp', early)] }, 2);
  assert.equal(byLetters.before, early);
  assert.deepEqual([byLetters.letters?.map((l) => l.letter), byLetters.pound], [['b'], []]);
  const byPound = cutLog({ ...none, letters: [letter('a', early)], pound: [pound('tookBack', late), pound('gaveUp', early)] }, 2);
  assert.equal(byPound.before, early);
  assert.deepEqual([byPound.letters, byPound.pound?.map((r) => r.kind)], [[], ['tookBack']]);
  const short = cutLog({ ...none, letters: [letter('a', early)], pound: [pound('gaveUp', early)] }, 2);
  assert.deepEqual([short.before, short.letters?.length, short.pound?.length], [null, 1, 1]);
  assert.ok(!('letters' in cutLog(none)) && !('pound' in cutLog(none)));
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
