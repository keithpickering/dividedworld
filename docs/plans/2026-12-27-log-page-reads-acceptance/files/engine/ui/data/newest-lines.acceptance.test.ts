/**
 * Acceptance tests for docs/plans/2026-12-27-log-page-reads-plan.md, Task 3: `newestLines`, which cuts a page to the newest lines, and `assembleLog`, which cuts nothing.
 *
 * A line is one row of a source, except that a settlement's ledger rows are together one line, shares and crowd rows are none, and a lapsed back's card row and set-end
 * row are one (Task 2's page rule).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CardEvent, FaceDownEnd, WalletEvent } from './api.ts';
import { assembleLog, micros, newestLines, type LedgerRow, type LogRead, type ShareRow } from './log-page.ts';

const none: LogRead = { ledger: [], shares: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], groupMoves: [], reports: [], appeals: [], cosmetics: [] };
/** Minute `n` of one day, as Postgres writes it. */
const at = (n: number) => new Date(Date.UTC(2026, 2, 1, 0, n)).toISOString().replace('.000Z', '+00:00');
const spent = (n: number, kind: WalletEvent['kind'] = 'purchase', settlement: number | null = null): WalletEvent => ({ settlement, kind, change: -100, overflow: 0, floored: 0, balanceAfter: 0, ref: null, at: at(n) });
const bought = (n: number): CardEvent => ({ card: 'whoops', kind: 'bought', act: null, price: 100, at: at(n) });
const line = (settlement: number, n: number, reason: string): LedgerRow => ({ settlement, startsAt: at(n - 1), endsAt: at(n), sharesKept: true, character: 'p', reason, amount: 1 });
const minutes = (rows: readonly { readonly at: string }[]) => rows.map((r) => (micros(r.at) - micros(at(0))) / 60_000_000);
const sameInstant = (got: string | null, want: string) => { assert.notEqual(got, null); assert.equal(micros(got!), micros(want)); };

test('150 wallet rows and 150 card rows at 300 different times keep the newest 200 of both together, not 150 and 150', () => {
  const read: LogRead = { ...none, wallet: Array.from({ length: 150 }, (_, i) => spent(1000 - 2 * i)), cards: Array.from({ length: 150 }, (_, i) => bought(999 - 2 * i)) };
  const log = newestLines(read);
  assert.equal(log.wallet.length, 100);
  assert.equal(log.cards.length, 100);
  /* The 201st newest line is minute 800: the page keeps what is newer and starts the next there. */
  sameInstant(log.before, at(800));
});

test('with exactly as many lines as the limit, every row is kept and nothing is older, however full one source is', () => {
  const log = newestLines({ ...none, wallet: [spent(3), spent(2), spent(1)] }, 3);
  assert.deepEqual(minutes(log.wallet), [3, 2, 1]);
  assert.equal(log.before, null);
});

test('with more lines than the limit, the rows newer than the next line\'s time are kept, and before is that time', () => {
  const log = newestLines({ ...none, wallet: [spent(10), spent(8), spent(6)], cards: [bought(9), bought(7), bought(5)] }, 4);
  assert.deepEqual(minutes(log.wallet), [10, 8]);
  assert.deepEqual(minutes(log.cards), [9, 7]);
  sameInstant(log.before, at(6));
});

test('a settlement\'s ledger rows are one line: eight of them and three wallet rows, at a limit of two, keep the whole settlement and one row', () => {
  const ledger = Array.from({ length: 8 }, (_, i) => line(1, 100, `r.${i}`));
  const log = newestLines({ ...none, ledger, wallet: [spent(90), spent(80), spent(70)] }, 2);
  assert.deepEqual(log.settlements.map((s) => [s.id, s.lines.length]), [[1, 8]]);
  assert.deepEqual(minutes(log.wallet), [90]);
  sameInstant(log.before, at(80));
});

test('crowd rows are no line, and each is kept where its settlement\'s crowd wallet row is', () => {
  const crowd = (settlement: number, n: number) => ({ settlement, act: `a${settlement}`, most: 10, startsAt: at(n - 2), endsAt: at(n - 1) });
  const read: LogRead = { ...none, wallet: [spent(30, 'crowd', 2), spent(20, 'crowd', 1)], cards: [bought(25), bought(5)], crowd: [crowd(2, 30), crowd(1, 20)] };
  const all = newestLines(read, 3);
  assert.deepEqual(minutes(all.cards), [25]);
  assert.deepEqual((all.crowd ?? []).map((c) => c.settlement), [2, 1]);
  sameInstant(all.before, at(5));
  const two = newestLines(read, 2);
  assert.deepEqual((two.crowd ?? []).map((c) => c.settlement), [2]);
  sameInstant(two.before, at(20));
});

test('shares are no line', () => {
  const shares: ShareRow[] = ['a', 'b', 'c', 'd'].map((act) => ({ settlement: 1, character: 'p', reason: 'r', card: null, act, quadrant: null, amount: 1 }));
  const log = newestLines({ ...none, ledger: [line(1, 100, 'r')], shares, wallet: [spent(90), spent(80)], cards: [bought(85)] }, 3);
  assert.equal(log.settlements[0]?.lines[0]?.shares.length, 4);
  assert.deepEqual(minutes(log.wallet), [90]);
  assert.deepEqual(minutes(log.cards), [85]);
  sameInstant(log.before, at(80));
});

test('a lapsed back\'s card row and set-end row are one line', () => {
  const back = (n: number): CardEvent => ({ card: 'whoops', kind: 'returned', act: null, price: 0, at: at(n) });
  const end = (n: number): FaceDownEnd => ({ play: `k${n}`, card: 'whoops', post: 'p', spring: null, endedAt: at(n), endedBy: 'time' });
  const log = newestLines({ ...none, cards: [back(10), back(9)], setEnds: [end(10), end(9)], wallet: [spent(8), spent(7)] }, 3);
  assert.equal(log.cards.length, 2);
  assert.equal(log.setEnds.length, 2);
  assert.deepEqual(minutes(log.wallet), [8]);
  sameInstant(log.before, at(7));
});

test('a row of every source is a line: with two more lines than the limit, the two oldest go', () => {
  const field = { cards: 'at', packs: 'at', playsOnMine: 'at', writes: 'at', draws: 'at', wallsDrawn: 'at', saves: 'savedAt', setEnds: 'endedAt', caught: 'at', scoredAs: 'endsAt', ended: 'at', infractions: 'at', bans: 'at', duels: 'endsAt', falls: 'at', groupMoves: 'at', reports: 'at', appeals: 'at', cosmetics: 'at', ballots: 'at', pollCloses: 'at', moved: 'at', trades: 'at', letters: 'at', pound: 'at' } as const;
  const names = Object.keys(field) as (keyof typeof field)[];
  const read = { ...none, ...Object.fromEntries(names.map((name, i) => [name, [{ [field[name]]: at(1000 - i) }]])) } as unknown as LogRead;
  const log = newestLines(read, names.length - 2) as unknown as Record<string, readonly unknown[]>;
  assert.deepEqual(names.filter((name) => (log[name]?.length ?? 0) === 0), names.slice(-2));
  sameInstant(log['before'] as unknown as string, at(1000 - (names.length - 2)));
});

test('where the newest limit and one lines are one instant, all of that instant is kept and before is the microsecond before it', () => {
  const log = newestLines({ ...none, wallet: [spent(5), spent(5), spent(5), spent(5), spent(5), spent(1)] }, 3);
  assert.deepEqual(minutes(log.wallet), [5, 5, 5, 5, 5]);
  assert.notEqual(log.before, null);
  assert.equal(micros(log.before!), micros(at(5)) - 1);
});

test('more lines than the limit at one instant with nothing older are all kept, and before is null', () => {
  const log = newestLines({ ...none, wallet: [spent(5), spent(5), spent(5), spent(5)], cards: [bought(5)] }, 3);
  assert.equal(log.wallet.length + log.cards.length, 5);
  assert.equal(log.before, null);
});

test('assembleLog keeps every row, however many, and gives before back', () => {
  const read: LogRead = { ...none, wallet: Array.from({ length: 250 }, (_, i) => spent(1000 - i)), cards: [bought(3)] };
  const log = assembleLog(read, at(2));
  assert.equal(log.wallet.length, 250);
  assert.equal(log.cards.length, 1);
  assert.equal(log.before, at(2));
  assert.equal(assembleLog(read, null).before, null);
  assert.equal(assembleLog(read, null).wallet.length, 250);
});

test('assembleLog files the shares under their settlements\' lines, in a read longer than a page', () => {
  const ledger = Array.from({ length: 210 }, (_, i) => line(300 - i, 3000 - i, 'r'));
  const shares: ShareRow[] = [{ settlement: 91, character: 'p', reason: 'r', card: null, act: 'a1', quadrant: null, amount: 1 }];
  const log = assembleLog({ ...none, ledger, shares }, null);
  assert.equal(log.settlements.length, 210);
  assert.deepEqual(log.settlements[209]!.lines, [{ character: 'p', reason: 'r', amount: 1, shares: [{ act: 'a1', quadrant: null, amount: 1 }] }]);
});
