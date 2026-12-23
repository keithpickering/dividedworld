// The settlement job runs the vote check (docs/plans/2026-12-18-one-account-plan.md, Task 9; boundary supabase/functions/settle/core.ts): after each window
// apply_settlement applies, `flag_vote_feeding` is asked for with that window's end, and a throw from it never changes the run's outcome. The tests hand runSettlement a
// database that holds some windows to settle and writes down every call.
//
// Not decided by the Spec, so not asserted: what a window that was already settled (apply_settlement answered `applied: false`) does, whether the call is awaited
// before the next window's claim, the log line a throw makes, and what the call's answer (the number of flags) does (nothing is done with it). The instance is the
// instance the other settle tests use (supabase/functions/_shared/instance.ts), which is not in this task's Boundary line in the plan; see the pack's report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSettlement } from './core.ts';
import { chooseInstance } from '../_shared/instance.ts';

const H = 3_600_000;
const FROM = Date.parse('2026-11-01T08:17:00Z');
const instance = chooseInstance(undefined);
const iso = (ms: number) => new Date(ms).toISOString();

/** A database holding `windows` whole days to settle from FROM, one after another, that writes down every call. `flags` is what flag_vote_feeding does. */
function database(windows: number, flags: 'ok' | 'throws' = 'ok') {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  let done = 0;
  const end = (n: number) => FROM + n * 24 * H;
  const db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      if (fn === 'next_settlement_window') return (done < windows ? { start: iso(end(done)), end: iso(end(done + 1)) } : null) as T;
      if (fn === 'claim_settlement_window') return null as T;
      if (fn === 'instance_settings') return { economy: instance.settings.economy } as T;
      if (fn === 'settlement_input') return { window: { id: String(args.window_start), from: Date.parse(String(args.window_start)), to: Date.parse(String(args.window_end)) }, characters: [], acts: [], reactions: [] } as T;
      if (fn === 'apply_settlement') { done += 1; return { applied: true, settlement: done, entries: 0 } as T; }
      if (fn === 'flag_vote_feeding') { if (flags === 'throws') throw new Error('flag_vote_feeding: the connection dropped'); return 0 as T; }
      if (fn === 'roster_due') return [] as T;
      throw new Error(`unexpected ${fn}`);
    },
  };
  return { db, calls, end };
}
const UNTIL = iso(FROM + 10 * 24 * H);

test('a run that applies two windows asks for the vote check twice, once with each window\'s end, each after that window\'s apply_settlement', async () => {
  const { db, calls, end } = database(2);
  const out = await runSettlement(db, instance, UNTIL);
  assert.equal(out.status, 'applied');
  const seen = calls.filter((c) => c.fn === 'apply_settlement' || c.fn === 'flag_vote_feeding');
  assert.deepEqual(seen.map((c) => c.fn), ['apply_settlement', 'flag_vote_feeding', 'apply_settlement', 'flag_vote_feeding']);
  assert.deepEqual(calls.filter((c) => c.fn === 'flag_vote_feeding').map((c) => c.args), [{ until: iso(end(1)) }, { until: iso(end(2)) }]);
  assert.deepEqual(calls.filter((c) => c.fn === 'apply_settlement').map((c) => c.args.window_end), [iso(end(1)), iso(end(2))]);
});

test('a run that applies one window asks for the check once', async () => {
  const { db, calls, end } = database(1);
  await runSettlement(db, instance, UNTIL);
  assert.deepEqual(calls.filter((c) => c.fn === 'flag_vote_feeding').map((c) => c.args), [{ until: iso(end(1)) }]);
});

test('[holds] a run with nothing to settle does not ask for it', async () => {
  const { db, calls } = database(0);
  const out = await runSettlement(db, instance, UNTIL);
  assert.equal(out.status, 'nothing to settle');
  assert.deepEqual(calls.filter((c) => c.fn === 'flag_vote_feeding'), []);
});

test('a vote check that throws leaves the run\'s outcome what it would have been, and every window is still settled', async () => {
  const fine = database(2);
  const wanted = await runSettlement(fine.db, instance, UNTIL);
  const thrown = database(2, 'throws');
  const got = await runSettlement(thrown.db, instance, UNTIL);
  assert.deepEqual(got, wanted);
  assert.equal(thrown.calls.filter((c) => c.fn === 'apply_settlement').length, 2);
  assert.equal(thrown.calls.filter((c) => c.fn === 'flag_vote_feeding').length, 2, 'the check was dropped after its first throw');
});
