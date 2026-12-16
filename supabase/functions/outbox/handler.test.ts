import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './handler.ts';
import { KEY, fakeDeps, post } from '../_shared/handler-test-kit.ts';

test('a call without the jobs key, or with a wrong one, is refused and the database is not asked', async () => {
  for (const key of [null, 'not-the-key']) {
    const kit = fakeDeps(() => []);
    const res = await handle(post({}, key), kit.deps);
    assert.equal(res.status, 401, String(key));
    assert.equal(kit.calls.length + kit.dbs.length, 0, String(key));
  }
});

test('a drain that works sends what waited, marks it sent, and records the run last', async () => {
  const rows = [{ id: 4, topic: 'account:a', event: 'alert', payload: { n: 4 } }];
  let due = 0;
  const delivered: unknown[][] = [];
  const made: Record<string, unknown>[] = [];
  const kit = fakeDeps((fn) => (fn === 'due_broadcasts' ? (++due === 1 ? rows : []) : 1), {
    broadcaster: ((o: Record<string, unknown>) => { made.push(o); return { deliver: async (m: unknown[]) => { delivered.push(m); return 'sent'; } }; }) as never,
  });
  const res = await handle(post({}), kit.deps);
  assert.deepEqual([res.status, await res.json()], [200, { ok: true }]);
  assert.deepEqual(kit.calls.map((c) => c.fn), ['due_broadcasts', 'broadcasts_sent', 'record_job_run']);
  assert.deepEqual(kit.calls.at(-1)!.args, { job: 'kayfabb-outbox' });
  assert.deepEqual(delivered, [[{ topic: 'account:a', event: 'alert', payload: { n: 4 } }]]);
  assert.equal(made.length, 1);
  assert.deepEqual(made, [{ url: 'http://db.test', key: KEY, fetch: kit.deps.fetch }], 'the broadcaster is made with the instance URL, its key and the deps fetch');
});

test('a drain that throws answers 500 with the plain sentence, records nothing, and logs the cause', async () => {
  const kit = fakeDeps((fn) => { if (fn === 'due_broadcasts') throw new Error('secret detail'); return null; }, {
    broadcaster: (() => ({ deliver: async () => 'sent' })) as never,
  });
  const logged: unknown[][] = [];
  const original = console.error;
  console.error = (...a: unknown[]) => { logged.push(a); };
  try {
    const res = await handle(post({}), kit.deps);
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'the outbox drain failed; what waits stays for the next' });
  } finally { console.error = original; }
  assert.equal(kit.calls.some((c) => c.fn === 'record_job_run'), false);
  assert.ok(logged[0]!.some((x) => x instanceof Error && x.message === 'secret detail'));
  assert.equal(logged[0]![0], 'outbox drain failed', 'the log names what failed');
  assert.equal(kit.calls.filter((c) => c.fn === 'due_broadcasts').length, 1, 'the drain was tried');
});
