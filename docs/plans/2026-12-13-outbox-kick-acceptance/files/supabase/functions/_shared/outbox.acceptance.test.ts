// How long a broadcast waited travels in its payload (docs/plans/2026-12-13-outbox-kick-plan.md, Task 2): a claimed row's `queued_ms`
// is delivered as `payload.queuedMs`, for a payload that is an object and a `queued_ms` that is a finite number, and in every other
// case the payload goes as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendWaiting } from './outbox.ts';

type Sent = { topic: string; event: string; payload: unknown }[];

/** A database that hands out `rows` once and says yes to the rest; and a sender that writes down each call and answers by script. */
function world(rows: unknown[], answers: ('sent' | 'refused' | 'unreachable')[] = ['sent']) {
  let handedOut = false;
  const db = {
    rpc: async <T>(fn: string): Promise<T> => {
      if (fn === 'due_broadcasts') { if (handedOut) return [] as T; handedOut = true; return rows as T; }
      return 1 as T;
    },
  };
  const calls: Sent[] = [];
  const deliver = async (messages: Sent) => { calls.push(messages); return answers[Math.min(calls.length - 1, answers.length - 1)]!; };
  return { db, calls, deliver };
}
const claimed = (payload: unknown, queued: unknown, id = 1) => ({ id, topic: 'account:acc', event: 'alert', payload, ...(queued === undefined ? {} : { queued_ms: queued }) });
const run = (w: ReturnType<typeof world>) => sendWaiting(w.db as never, w.deliver as never);

test('a claimed row with a queued_ms is delivered with queuedMs in its payload', async () => {
  const w = world([claimed({ a: 1 }, 1234)]);
  await run(w);
  assert.deepEqual(w.calls, [[{ topic: 'account:acc', event: 'alert', payload: { a: 1, queuedMs: 1234 } }]]);
});

test('a queued_ms of 0 is a number like any other', async () => {
  const w = world([claimed({ a: 1 }, 0)]);
  await run(w);
  assert.deepEqual(w.calls[0], [{ topic: 'account:acc', event: 'alert', payload: { a: 1, queuedMs: 0 } }]);
});

test('[holds] a payload that is an array, a string or null is delivered unchanged', async () => {
  for (const payload of [[1, 2], 'words', null]) {
    const w = world([claimed(payload, 1234)]);
    await run(w);
    assert.deepEqual(w.calls[0]![0]!.payload, payload, JSON.stringify(payload));
  }
});

test('[holds] a queued_ms that is missing or not a finite number leaves the payload unchanged', async () => {
  for (const queued of [undefined, null, '1234', Number.NaN, Number.POSITIVE_INFINITY, {}]) {
    const w = world([claimed({ a: 1 }, queued)]);
    await run(w);
    assert.deepEqual(w.calls[0]![0]!.payload, { a: 1 }, String(queued));
  }
});

test('on the one-at-a-time pass (a batch that fails refused) each row is delivered with its own queuedMs', async () => {
  const w = world([claimed({ a: 1 }, 1111, 1), claimed({ b: 2 }, 2222, 2)], ['refused', 'sent', 'sent']);
  await run(w);
  assert.equal(w.calls.length, 3, 'the batch, then each row alone');
  assert.deepEqual(w.calls[1], [{ topic: 'account:acc', event: 'alert', payload: { a: 1, queuedMs: 1111 } }]);
  assert.deepEqual(w.calls[2], [{ topic: 'account:acc', event: 'alert', payload: { b: 2, queuedMs: 2222 } }]);
});

test('[holds] on the one-at-a-time pass a payload that is not an object, or a queued_ms that is not a finite number, goes unchanged', async () => {
  const w = world([claimed([1], 5, 1), claimed({ b: 2 }, undefined, 2), claimed('s', 7, 3), claimed({ c: 3 }, Number.NaN, 4)], ['refused', 'sent', 'sent', 'sent', 'sent']);
  await run(w);
  assert.deepEqual(w.calls.slice(1).map((c) => c[0]!.payload), [[1], { b: 2 }, 's', { c: 3 }]);
});
