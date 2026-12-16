import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './handler.ts';
import { fakeDeps, post } from '../_shared/handler-test-kit.ts';

test('a call without the jobs key is refused and the database is not asked', async () => {
  const kit = fakeDeps(() => []);
  const res = await handle(post({}, null), kit.deps);
  assert.equal(res.status, 401);
  assert.equal(kit.calls.length, 0);
});

test('a drain that works answers { ok: true }', async () => {
  const kit = fakeDeps(() => [], { broadcaster: (() => ({ deliver: async () => 'sent' })) as never });
  const res = await handle(post({}), kit.deps);
  assert.deepEqual([res.status, await res.json()], [200, { ok: true }]);
});

test('a drain that throws answers 500 with the plain sentence, and the cause stays in the log', async () => {
  const kit = fakeDeps((fn) => { if (fn === 'due_broadcasts') throw new Error('secret detail'); return null; });
  const logged: unknown[][] = [];
  const original = console.error;
  console.error = (...a: unknown[]) => { logged.push(a); };
  try {
    const res = await handle(post({}), kit.deps);
    const body = await res.json();
    assert.equal(res.status, 500);
    assert.deepEqual(body, { error: 'the outbox drain failed; what waits stays for the next' });
  } finally { console.error = original; }
  assert.ok(logged.length > 0);
});
