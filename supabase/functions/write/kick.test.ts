import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WRITE_DEADLINE_MS } from './core.ts';
import { kickWrites } from './kick.ts';
import { fakeDeps, SLOT } from '../_shared/handler-test-kit.ts';
import { instance } from '../_shared/instance.ts';
import type { Db } from '../_shared/rpc.ts';

test('the kick claims the one post\'s jobs, with models that end inside the run, counted from before its first read (#2610)', async (t) => {
  let now = Date.parse(SLOT);
  t.mock.method(Date, 'now', () => now);
  const d = fakeDeps((fn) => (fn === 'claim_card_writes' ? [] : null));
  const inner = d.deps.db({} as never);
  const db: Db = { rpc: <T>(fn: string, args: Record<string, unknown>) => { if (fn === 'instance_settings') now += 5_000; return inner.rpc<T>(fn, args); } };
  const counts = await kickWrites(instance, db, d.deps, 'the-post');
  assert.deepEqual(counts, { claimed: 0, written: 0, failed: 0, errored: 0 });
  assert.deepEqual(d.built.map((b) => b.options.deadline), [Date.parse(SLOT) + WRITE_DEADLINE_MS]);
  const claim = d.calls.find((c) => c.fn === 'claim_card_writes')!;
  assert.deepEqual([claim.args.only_post, claim.args.most], ['the-post', 4]);
});
