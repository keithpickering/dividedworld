/**
 * Acceptance tests for Task 3 of the old voice in pieces: a completion held to `mostMs`, its retries with it
 * (docs/plans/2026-12-24-old-voice-pieces-plan.md). `mostMs` gives one call a deadline of its own beside the run's (`ModelOptions.deadline`), and the nearer of
 * the two holds it by the same rules: an attempt has at most the time left, none starts with under `LEAST_ATTEMPT_MS`, and a call with no room for one is `NotSent`.
 */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { CompletionRequest } from '../../../../engine/system/model.ts';
import { LEAST_ATTEMPT_MS, NotSent, models, type ModelOptions } from './index.ts';
import { TransportFailure } from './transport.ts';

const START = 1_000_000;
const ask: CompletionRequest = { duty: 'cardText', prompt: 'p', temperature: 1, topP: 1, stop: [], maxTokens: 10, lines: 'many' };
const env = (name: string) => (name === 'SYSTEM_COMPLETIONS_URL' ? 'https://old.example' : undefined);
const built = (over: Partial<ModelOptions>, rows: unknown[] = []) =>
  models(env, async (row) => { rows.push(row); }, { tiers: { strong: 's', steady: 'm', light: 'l' }, oldVoice: { window: 1000, count: (text) => text.length }, ...over });

/** A server that refuses each attempt 15 seconds after it was asked, on a clock that only the attempts and the waits between them move. */
function down() {
  let now = START;
  let attempts = 0;
  const api = built({
    fetch: async () => { attempts++; now += 15_000; throw new Error('connection refused'); },
    sleep: async (ms) => { now += ms; },
    now: () => now,
  });
  return { api, attempts: () => attempts, passed: () => now - START };
}

/** A server that never answers until it is aborted, on a fake clock: how long the call took to end, up to `most`, and what it ended with. */
async function hangs(t: TestContext, request: CompletionRequest, most: number, over: Partial<ModelOptions> = {}): Promise<{ readonly at: number; readonly end: unknown; readonly rows: readonly unknown[] }> {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
  const rows: unknown[] = [];
  const api = built({ fetch: (_url, init) => new Promise<Response>((_, reject) => { init!.signal!.addEventListener('abort', () => reject(new Error('aborted'))); }), ...over }, rows);
  let end: unknown = 'still waiting';
  void api.complete(request).then(() => { end = 'answered'; }, (e: unknown) => { end = e; });
  while (end === 'still waiting' && Date.now() - START < most) {
    await new Promise((r) => { setImmediate(r); });
    if (end === 'still waiting') t.mock.timers.tick(250);
  }
  await new Promise((r) => { setImmediate(r); });
  return { at: Date.now() - START, end, rows };
}

test('with mostMs the call gives up inside it, after at least one retry', async () => {
  const s = down();
  await assert.rejects(s.api.complete({ ...ask, mostMs: 60_000 }), TransportFailure);
  assert.ok(s.passed() <= 60_000, `gave up ${s.passed()} ms on`);
  assert.ok(s.attempts() >= 2, `${s.attempts()} attempts`);
});

test('with mostMs a server that never answers is given up on in that time, not the attempt\'s own', async (t) => {
  const r = await hangs(t, { ...ask, mostMs: 30_000 }, 45_000);
  assert.ok(r.end instanceof TransportFailure, String(r.end));
  assert.ok(r.at <= 30_250, `given up on ${r.at} ms on`);
  assert.equal(r.rows.length, 1, 'the call was made, so it has its ledger row');
});

test('the nearer of mostMs and the run\'s deadline holds the call', async (t) => {
  const r = await hangs(t, { ...ask, mostMs: 30_000 }, 45_000, { deadline: START + 140_000 });
  assert.ok(r.end instanceof TransportFailure, String(r.end));
  assert.ok(r.at <= 30_250, `given up on ${r.at} ms on`);
});

test('[holds] a run\'s deadline nearer than mostMs holds the call', async (t) => {
  const r = await hangs(t, { ...ask, mostMs: 60_000 }, 45_000, { deadline: START + 25_000 });
  assert.ok(r.end instanceof TransportFailure, String(r.end));
  assert.ok(r.at <= 25_250, `given up on ${r.at} ms on`);
});

test('a mostMs with no room for the shortest attempt sends nothing, as a deadline that near does', async () => {
  const s = down();
  await assert.rejects(s.api.complete({ ...ask, mostMs: LEAST_ATTEMPT_MS - 1 }), NotSent);
  assert.equal(s.attempts(), 0);
});

test('[holds] with mostMs unset there are three retries', async () => {
  const s = down();
  await assert.rejects(s.api.complete(ask), TransportFailure);
  assert.equal(s.attempts(), 4);
});
