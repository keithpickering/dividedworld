// The settlement stops draining the outbox (docs/plans/2026-12-13-outbox-kick-plan.md, Task 3): the outbox's drain is the `outbox`
// function's. The tests hand `runSettlement` the sender an older caller gave it, and a database holding a waiting row, so a drain
// that ran anyway would be seen as a due_broadcasts call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSettlement } from './core.ts';
import { chooseInstance } from '../_shared/instance.ts';

const H = 3_600_000;
const FROM = Date.parse('2026-11-01T08:17:00Z');
const TO = FROM + 24 * H;
const instance = chooseInstance(undefined);
const DRAIN = ['due_broadcasts', 'broadcasts_sent', 'broadcasts_release'];

/** A database with one window to settle (or none) and one broadcast waiting; it writes down every call. */
function database(settles: boolean) {
  const calls: string[] = [];
  let settled = false;
  const db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push(fn);
      if (fn === 'next_settlement_window') return (settles && !settled ? { start: new Date(FROM).toISOString(), end: new Date(TO).toISOString() } : null) as T;
      if (fn === 'claim_settlement_window') return null as T;
      if (fn === 'instance_settings') return { economy: instance.settings.economy } as T;
      if (fn === 'settlement_input') return { window: { id: String(args.window_start), from: FROM, to: TO }, characters: [], acts: [], reactions: [] } as T;
      if (fn === 'apply_settlement') { settled = true; return { applied: true, settlement: 1, entries: 0 } as T; }
      if (fn === 'due_broadcasts') return [{ id: 1, topic: 'reach', event: 'effect', payload: { n: 1 } }] as T;
      if (fn === 'broadcasts_sent' || fn === 'broadcasts_release' || fn === 'broadcasts_renew') return 1 as T;
      throw new Error(`unexpected ${fn}`);
    },
  };
  return { db, calls };
}
const withSender = { deliver: async () => 'sent' } as never;

test('a run that settles a window makes no due_broadcasts, broadcasts_sent or broadcasts_release call, even when given a sender', async () => {
  const { db, calls } = database(true);
  const out = await runSettlement(db, instance, new Date(TO + H).toISOString(), withSender);
  assert.equal(out.status, 'applied', JSON.stringify(out));
  assert.ok(calls.includes('apply_settlement'));
  assert.deepEqual(calls.filter((c) => DRAIN.includes(c)), [], calls.join(', '));
});

test('a run with nothing to settle makes no due_broadcasts, broadcasts_sent or broadcasts_release call, even when given a sender', async () => {
  const { db, calls } = database(false);
  const out = await runSettlement(db, instance, new Date(TO + H).toISOString(), withSender);
  assert.equal(out.status, 'nothing to settle');
  assert.deepEqual(calls.filter((c) => DRAIN.includes(c)), [], calls.join(', '));
});
