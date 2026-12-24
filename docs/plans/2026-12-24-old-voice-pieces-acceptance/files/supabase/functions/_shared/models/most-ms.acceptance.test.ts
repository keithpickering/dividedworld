/**
 * Acceptance tests for Task 3 of the old voice in pieces: a completion held to `mostMs`, its retries with it
 * (docs/plans/2026-12-24-old-voice-pieces-plan.md). Written from the Spec before the code; laid in unchanged by the build.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CompletionRequest } from '../../../../engine/system/model.ts';
import { models } from './index.ts';
import { TransportFailure } from './transport.ts';

/** A server that is down, on a clock only the waits between attempts move. */
function down() {
  const START = 1_000_000;
  let now = START;
  let attempts = 0;
  const api = models((name) => (name === 'SYSTEM_COMPLETIONS_URL' ? 'https://old.example' : undefined), async () => {}, {
    tiers: { strong: 's', steady: 'm', light: 'l' },
    oldVoice: { window: 1000, count: (text) => text.length },
    fetch: async () => { attempts++; throw new Error('connection refused'); },
    sleep: async (ms) => { now += ms; },
    now: () => now,
  });
  return { api, attempts: () => attempts, passed: () => now - START };
}
const ask: CompletionRequest = { duty: 'cardText', prompt: 'p', temperature: 1, topP: 1, stop: [], maxTokens: 10, lines: 'many' };

test('with mostMs the call gives up inside it, after at least one retry', async () => {
  const s = down();
  await assert.rejects(s.api.complete({ ...ask, mostMs: 1000 }), TransportFailure);
  assert.ok(s.passed() <= 1000, `gave up ${s.passed()} ms on`);
  assert.ok(s.attempts() >= 2, `${s.attempts()} attempts`);
});

test('with mostMs a server that never answers is given up on in that time, not the attempt\'s own', async () => {
  let release = () => {};
  let over = false;
  const api = models((name) => (name === 'SYSTEM_COMPLETIONS_URL' ? 'https://old.example' : undefined), async () => {}, {
    tiers: { strong: 's', steady: 'm', light: 'l' },
    oldVoice: { window: 1000, count: (text) => text.length },
    /* It answers nothing until its signal aborts it, or until this test is done with it. */
    fetch: (_url, init) => new Promise<Response>((_, reject) => {
      const stop = () => reject(new Error('aborted'));
      if (over) { stop(); return; }
      release = stop;
      init?.signal?.addEventListener('abort', stop);
    }),
    sleep: (ms) => new Promise((resolve) => { setTimeout(resolve, over ? 0 : ms); }),
  });
  const call: Promise<unknown> = api.complete({ ...ask, mostMs: 200 }).then(() => 'answered', (e: unknown) => e);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const first = await Promise.race([call, new Promise<string>((resolve) => { timer = setTimeout(() => resolve('still waiting after 2 seconds'), 2000); })]);
  /* Whatever came first, the call is let go of, so no timer of its own outlives the test. */
  clearTimeout(timer);
  over = true;
  release();
  await call;
  assert.ok(first instanceof TransportFailure, String(first));
});

test('[holds] with mostMs unset there are three retries', async () => {
  const s = down();
  await assert.rejects(s.api.complete(ask), TransportFailure);
  assert.equal(s.attempts(), 4);
});
