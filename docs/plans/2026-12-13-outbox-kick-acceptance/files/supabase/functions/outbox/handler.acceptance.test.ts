// The `outbox` function's handler (docs/plans/2026-12-13-outbox-kick-plan.md, Task 2): called by the database's kick and by the minute
// job with the jobs key, it drains the outbox through the broadcaster and records the run as a heartbeat (`kayfabb-outbox`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './handler.ts';
import { fakeDeps, post } from '../_shared/handler-test-kit.ts';

type Row = { id: number; topic: string; event: string; payload: unknown };
const row = (id: number): Row => ({ id, topic: 'account:acc', event: 'alert', payload: { n: id } });

/** The kit's deps, with a database that answers `due_broadcasts` from a script and a broadcaster that writes down what it was asked to send. */
function world(due: (call: number) => Row[], deliveries: 'sent' | 'unreachable' = 'sent') {
  let dueCalls = 0;
  const delivered: unknown[][] = [];
  const kit = fakeDeps((fn) => {
    if (fn === 'due_broadcasts') return due(++dueCalls);
    if (fn === 'broadcasts_sent' || fn === 'broadcasts_release' || fn === 'broadcasts_renew') return 1;
    return null;
  }, {
    broadcaster: (() => ({ deliver: async (messages: unknown[]) => { delivered.push(messages); return deliveries; } })) as never,
  });
  const named = (fn: string) => kit.calls.filter((c) => c.fn === fn);
  return { ...kit, delivered, named };
}

test('a POST without the jobs key answers 401 and makes no due_broadcasts call', async () => {
  for (const key of [null, 'not-the-key']) {
    const w = world(() => [row(1)]);
    const res = await handle(post({}, key), w.deps);
    assert.equal(res.status, 401, `key ${key}`);
    assert.equal(w.named('due_broadcasts').length, 0);
    assert.equal(w.delivered.length, 0);
  }
});

test('a POST with the jobs key and nothing waiting answers 200 and records kayfabb-outbox once', async () => {
  const w = world(() => []);
  const res = await handle(post({}), w.deps);
  assert.equal(res.status, 200);
  assert.deepEqual(w.named('record_job_run'), [{ fn: 'record_job_run', args: { job: 'kayfabb-outbox' } }]);
  assert.equal(w.delivered.length, 0);
});

test('what waits is handed to the broadcaster, and the ids that went are marked sent', async () => {
  const w = world((call) => (call === 1 ? [row(7), row(8)] : []));
  const res = await handle(post({}), w.deps);
  assert.equal(res.status, 200);
  assert.deepEqual(w.delivered, [[
    { topic: 'account:acc', event: 'alert', payload: { n: 7 } },
    { topic: 'account:acc', event: 'alert', payload: { n: 8 } },
  ]]);
  assert.deepEqual(w.named('broadcasts_sent').map((c) => c.args), [{ ids: [7, 8] }]);
  assert.equal(w.named('record_job_run').length, 1);
});

test('a failing due_broadcasts answers 500 and records nothing', async () => {
  const w = world(() => { throw new Error('the database is away'); });
  const original = console.error;
  console.error = () => {};
  try {
    const res = await handle(post({}), w.deps);
    assert.equal(res.status, 500);
  } finally { console.error = original; }
  assert.equal(w.named('due_broadcasts').length, 1, 'the drain was tried');
  assert.equal(w.named('record_job_run').length, 0);
});
