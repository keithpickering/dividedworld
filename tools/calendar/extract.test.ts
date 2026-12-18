import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestWithRetry } from './extract.ts';

const res = (status: number) => new Response('', { status });
const run = async (script: (Response | Error)[]) => {
  const waits: number[] = [];
  let calls = 0;
  const send = async () => { const next = script[Math.min(calls++, script.length - 1)]!; if (next instanceof Error) throw next; return next; };
  return { call: requestWithRetry(send, async (ms) => { waits.push(ms); }), waits, calls: () => calls };
};

test('requestWithRetry retries a 429 after 60 seconds, at most 4 times', async () => {
  const r = await run([res(429)]);
  assert.equal((await r.call).status, 429);
  assert.deepEqual(r.waits, [60000, 60000, 60000, 60000]);
  assert.equal(r.calls(), 5);
});

test('requestWithRetry retries a 5xx and a thrown fetch with growing waits, then succeeds', async () => {
  const r = await run([res(503), new Error('reset'), res(200)]);
  assert.equal((await r.call).status, 200);
  assert.equal(r.waits.length, 2);
  assert.ok(r.waits[1]! > r.waits[0]!);
});

test('requestWithRetry gives up a transport failure after 4 retries by rethrowing', async () => {
  const r = await run([new Error('reset')]);
  await assert.rejects(r.call, /reset/);
  assert.equal(r.calls(), 5);
});

test('requestWithRetry returns a 4xx other than 429 at once, without waiting', async () => {
  const r = await run([res(403)]);
  assert.equal((await r.call).status, 403);
  assert.equal(r.calls(), 1);
  assert.deepEqual(r.waits, []);
});
