import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Broadcast, Delivery } from './broadcast.ts';
import { sendWaiting } from './outbox.ts';
import type { Db } from './rpc.ts';

type Row = { id: number; topic: string; event: string; payload: { n: number }; attempts: number; failures: number; dead?: string };

/** The outbox as 0061_account_channel.sql keeps it: claims bump attempts, release and renew and dead and sent act on ids. */
function outbox(n: number) {
  const rows: Row[] = Array.from({ length: n }, (_, i) => ({ id: i + 1, topic: 'reach', event: 'effect', payload: { n: i + 1 }, attempts: 0, failures: 0 }));
  const claimed = new Set<number>();
  let last = n;
  const add = () => { const id = ++last; rows.push({ id, topic: 'reach', event: 'effect', payload: { n: id }, attempts: 0, failures: 0 }); };
  const log: string[] = [];
  const db: Db = {
    rpc: async <T>(fn: string, args: Record<string, unknown>) => {
      const ids = (args.ids ?? []) as number[];
      if (fn === 'due_broadcasts') {
        const take = rows.filter((r) => r.dead === undefined && !claimed.has(r.id)).slice(0, Number(args.most));
        for (const r of take) { r.attempts++; claimed.add(r.id); }
        return take.map((r) => ({ ...r })) as T;
      }
      log.push(`${fn}:${ids.join(',')}${fn === 'broadcasts_dead' ? `:${args.why}` : ''}`);
      if (fn === 'broadcasts_sent') for (const id of ids) rows.splice(rows.findIndex((r) => r.id === id), 1);
      if (fn === 'broadcasts_failed') for (const id of ids) rows.find((r) => r.id === id)!.failures++;
      if (fn === 'broadcasts_release') for (const id of ids) claimed.delete(id);
      if (fn === 'broadcasts_dead') for (const id of ids) { rows.find((r) => r.id === id)!.dead = String(args.why); claimed.delete(id); }
      return ids.length as T;
    },
  };
  return { rows, db, log, add };
}
const poisoned = (bad: number, answer: Delivery) => async (m: readonly Broadcast[]): Promise<Delivery> =>
  (m as readonly { payload: { n: number } }[]).some((x) => x.payload.n === bad) ? answer : 'sent';

test('a batch that cannot be reached is released with a backoff, not held for its lease, and stops the drain', async () => {
  const { db, log, rows } = outbox(3);
  await sendWaiting(db, async () => 'unreachable');
  assert.deepEqual(log, ['broadcasts_release:1,2,3']);
  assert.equal(rows.length, 3);
});

test('a row only one payload makes unreachable never holds back the rest: they go one at a time after a few attempts, and it is given up dead with its record', async () => {
  const { db, log, rows, add } = outbox(4);
  const deliver = poisoned(3, 'unreachable');
  // Traffic goes on: it is the proof Realtime is up, which a row alone cannot give.
  for (let drain = 0; drain < 8; drain++) { await sendWaiting(db, deliver); add(); }
  await sendWaiting(db, deliver);
  assert.deepEqual(rows.map((r) => r.id), [3], 'every other row went');
  assert.equal(rows[0]!.dead, 'unreachable', 'the poisoned row is kept, dead, with its payload');
  assert.deepEqual(rows[0]!.payload, { n: 3 });
  assert.ok(log.some((l) => l.startsWith('broadcasts_dead:3')), log.join('\n'));
});

test('an outage does not kill rows: when nothing at all goes, nothing is given up however many drains fail', async () => {
  const { db, rows } = outbox(3);
  for (let drain = 0; drain < 12; drain++) await sendWaiting(db, async () => 'unreachable');
  assert.deepEqual(rows.map((r) => r.dead), [undefined, undefined, undefined]);
});

test('a row Realtime refuses for good is kept dead, with its payload, and the rows after it are sent', async () => {
  const { db, rows } = outbox(3);
  await sendWaiting(db, poisoned(2, 'refused'));
  assert.deepEqual(rows.map((r) => [r.id, r.dead ?? null]), [[2, 'refused']]);
  assert.deepEqual(rows[0]!.payload, { n: 2 });
});

test('the lease is renewed as a one-at-a-time fallback goes on, and the fallback stops short of the lease', async () => {
  const { db, log } = outbox(5);
  let now = 0;
  const deliver = async (m: readonly Broadcast[]): Promise<Delivery> => {
    if (m.length > 1) return 'refused';
    now += 30_000; // a slow Realtime
    return 'sent';
  };
  await sendWaiting(db, deliver, { clock: () => now });
  assert.ok(log.filter((l) => l.startsWith('broadcasts_renew')).length >= 1, log.join('\n'));
  // 30 seconds each: the fallback gives way before its 90 seconds, releasing what it has not sent.
  const sent = log.filter((l) => l.startsWith('broadcasts_sent')).length;
  assert.ok(sent < 5 && log.some((l) => l.startsWith('broadcasts_release')), log.join('\n'));
});

test('a good row claimed many times in an outage is not killed by one flaky send in a pass where others go through', async () => {
  const { db, rows } = outbox(4);
  for (const r of rows) r.attempts = 10; // ten claims, none of them its own fault
  let flaky = true;
  const deliver = async (m: readonly Broadcast[]): Promise<Delivery> => {
    if (m.length > 1) return 'unreachable';
    return flaky && (m[0] as unknown as { payload: { n: number } }).payload.n === 2 ? (flaky = false, 'unreachable') : 'sent';
  };
  await sendWaiting(db, deliver);
  assert.deepEqual(rows.map((r) => [r.id, r.dead ?? null, r.failures]), [[2, null, 1]], 'it is released and counted one failure, alive');
});

test('a one-at-a-time pass renews the lease every 20 sends, not before each', async () => {
  const { db, log } = outbox(45);
  await sendWaiting(db, async (m) => (m.length > 1 ? 'refused' : 'sent'), { clock: () => 0 });
  const renews = log.filter((l) => l.startsWith('broadcasts_renew'));
  assert.equal(renews.length, 3, log.filter((l) => !l.startsWith('broadcasts_sent')).join('\n'));
  assert.equal(renews[0]!.split(':')[1]!.split(',').length, 45);
  assert.equal(renews[1]!.split(':')[1]!.split(',').length, 25);
});

test('a pass stops after three single failures in a row with nothing sent, releasing the rest', async () => {
  const { db, log, rows } = outbox(10);
  for (const r of rows) r.attempts = 5;
  let calls = 0;
  await sendWaiting(db, async (m) => { if (m.length === 1) calls++; return 'unreachable'; });
  assert.equal(calls, 4, 'three single sends and one probe from the tail, then it gives way');
  assert.ok(log.some((l) => l.startsWith('broadcasts_release:') && l.split(':')[1]!.split(',').length === 10), log.join('\n'));
  assert.deepEqual(rows.map((r) => r.dead ?? null), Array(10).fill(null));
});

test('three poison rows at the head do not block the good rows behind them: a probe from the tail lets the pass go on, and the poison rows die', async () => {
  const { db, rows, add } = outbox(3);
  for (const r of rows) r.attempts = 5;
  const deliver = async (m: readonly Broadcast[]): Promise<Delivery> =>
    (m as readonly { payload: { n: number } }[]).some((x) => x.payload.n <= 3) ? 'unreachable' : 'sent';
  for (let drain = 0; drain < 4; drain++) {
    for (let i = 0; i < 5; i++) add();
    await sendWaiting(db, deliver);
    assert.deepEqual(rows.filter((r) => r.id > 3).map((r) => r.id), [], `drain ${drain}: every good row behind them went`);
  }
  assert.deepEqual(rows.map((r) => [r.id, r.dead ?? null]), [[1, 'unreachable'], [2, 'unreachable'], [3, 'unreachable']], 'the poison rows are dead, with their records');
});

test('with nothing at all going through, the probe fails too and the pass gives way: nothing is counted, nothing dies', async () => {
  const { db, rows } = outbox(8);
  for (const r of rows) r.attempts = 5;
  let singles = 0;
  for (let drain = 0; drain < 6; drain++) await sendWaiting(db, async (m) => { if (m.length === 1) singles++; return 'unreachable'; });
  assert.equal(singles, 6 * 4, 'three singles and one probe a pass');
  assert.deepEqual(rows.map((r) => [r.dead ?? null, r.failures]), Array(8).fill([null, 0]));
});

test('queuedMs is merged into a copy: the claimed row keeps its own payload, and each message in a batch carries its own wait', async () => {
  const seen: { payload: unknown }[][] = [];
  const rows = [{ id: 1, topic: 't', event: 'e', payload: { a: 1 }, queued_ms: 5 }, { id: 2, topic: 't', event: 'e', payload: { b: 2 }, queued_ms: 9 }];
  let given = false;
  const db = { rpc: async <T>(fn: string): Promise<T> => (fn === 'due_broadcasts' ? (given ? [] : (given = true, rows)) : 1) as T } as unknown as Db;
  await sendWaiting(db, async (m) => { seen.push([...m]); return 'sent'; });
  assert.deepEqual(seen[0]!.map((m) => m.payload), [{ a: 1, queuedMs: 5 }, { b: 2, queuedMs: 9 }]);
  assert.deepEqual(rows[0]!.payload, { a: 1 }, 'the row as claimed is not changed');
});

/** One claimed row through a batch ('sent'), or through a refused batch and then alone. */
async function deliveredOf(row: Record<string, unknown>, firstAnswer: Delivery): Promise<unknown[]> {
  let given = false;
  const db = { rpc: async <T>(fn: string): Promise<T> => (fn === 'due_broadcasts' ? (given ? [] : (given = true, [row])) : 1) as T } as unknown as Db;
  const payloads: unknown[] = [];
  let first = true;
  await sendWaiting(db, async (m) => { payloads.push(...m.map((x) => x.payload)); const a = first ? firstAnswer : 'sent'; first = false; return a; });
  return payloads;
}
const base = { id: 1, topic: 't', event: 'e' };

test('a payload that is not an object, or a queued_ms that is not a finite number, goes unchanged, in a batch and alone', async () => {
  const cases: [string, Record<string, unknown>][] = [
    ['array', { ...base, payload: [1], queued_ms: 5 }],
    ['string', { ...base, payload: 's', queued_ms: 5 }],
    ['null', { ...base, payload: null, queued_ms: 5 }],
    ['missing', { ...base, payload: { a: 1 } }],
    ['NaN', { ...base, payload: { a: 1 }, queued_ms: Number.NaN }],
    ['Infinity', { ...base, payload: { a: 1 }, queued_ms: Number.POSITIVE_INFINITY }],
    ['string wait', { ...base, payload: { a: 1 }, queued_ms: '5' }],
  ];
  for (const [name, row] of cases) {
    assert.deepEqual(await deliveredOf(row, 'sent'), [row.payload], `${name}, batch`);
    assert.deepEqual(await deliveredOf(row, 'refused'), [row.payload, row.payload], `${name}, alone`);
  }
});

test('a refused batch goes one at a time, and each single send carries queuedMs', async () => {
  const payloads = await deliveredOf({ ...base, payload: { a: 1 }, queued_ms: 7 }, 'refused');
  assert.deepEqual(payloads, [{ a: 1, queuedMs: 7 }, { a: 1, queuedMs: 7 }]);
});
