import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelsUntil } from './until.ts';
import { fakeDeps, hangingProvider, SLOT } from '../handler-test-kit.ts';
import { instance } from '../instance.ts';
import type { ModelCallRow } from './ledger.ts';

test('the models are built from the settings, the environment and the fetch they are given, write to the ledger, and carry the deadline', async () => {
  const d = fakeDeps(() => null);
  const db = d.deps.db({} as never);
  const settings = { ...instance.settings, oldVoiceWindow: 777, oldVoiceTokenizer: 'bytes' as const };
  modelsUntil(1234, d.deps, db, settings);
  const { read, record, options } = d.built[0]!;
  assert.equal(read, d.deps.env);
  assert.equal(options.fetch, d.deps.fetch);
  assert.equal(options.deadline, 1234);
  assert.equal(options.tiers, settings.modelTiers);
  assert.equal(options.oldVoice.window, 777);
  assert.equal(options.oldVoice.count('hello'), 5, 'the counter of the settings\' tokenizer');
  await (record as (row: ModelCallRow) => Promise<void>)({ duty: 'roster' } as unknown as ModelCallRow);
  assert.deepEqual(d.calls.map((c) => c.fn), ['record_model_call']);
});

test('the kit\'s hanging provider: work that never ends is stopped at 150 seconds and said so, an error is thrown as it was, and an answer is handed back', async (t) => {
  const h = hangingProvider(t);
  await assert.rejects(h.ends(Promise.reject(new Error('its own error'))), /its own error/);
  assert.equal(await h.ends(Promise.resolve(7)), 7);
  assert.equal(h.since(), 0);
  await assert.rejects(h.ends(new Promise(() => {})), /still waiting on the provider when the function was stopped/);
  assert.equal(h.since(), 150_000);
  assert.equal(Date.now(), Date.parse(SLOT) + 150_000);
});
