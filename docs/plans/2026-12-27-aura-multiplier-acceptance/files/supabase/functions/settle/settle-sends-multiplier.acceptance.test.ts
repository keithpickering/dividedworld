/**
 * Acceptance tests for Task 4 of the Aura multiplier: what `runSettlement` sends `apply_settlement`. Written from the Spec
 * before the code, against a hand-made database. The input is built without the engine's types, so the file type-checks
 * whether or not they hold the multiplier yet.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSettlement } from './core.ts';
import type { Db } from '../_shared/rpc.ts';
import { instance } from '../../../instances/divided-world/index.ts';

const H = 3_600_000;
const FROM = Date.parse('2026-11-01T08:17:00Z');
const day = {
  characters: [
    { id: 'he', player: 'bob', classes: [{ class: 'heel', from: 0 }] },
    { id: 'ca', player: 'cat', classes: [{ class: 'face', from: 0 }] },
    { id: 'ev', player: 'eve', classes: [{ class: 'face', from: 0 }] },
    { id: 'fa', player: 'fay', classes: [{ class: 'face', from: 0 }] },
  ],
  acts: [{ id: 'p1', character: 'he', kind: 'post', at: FROM + H, thread: 't' }],
  reactions: [
    { act: 'p1', player: 'cat', character: 'ca', kind: 'tomato', at: FROM + 2 * H },
    { act: 'p1', player: 'eve', character: 'ev', kind: 'tomato', at: FROM + 4 * H },
    { act: 'p1', player: 'fay', character: 'fa', kind: 'tomato', at: FROM + 5 * H },
  ],
};

type Entry = { character: string; reason: string; amount: number };

/** Settles one window for each value of `multipliers`; `undefined` is an input with no multiplier at all. */
async function run(multipliers: readonly (number | null | undefined)[]): Promise<Record<string, unknown>[]> {
  const applied: Record<string, unknown>[] = [];
  let next = 0;
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      if (fn === 'next_settlement_window') {
        if (next >= multipliers.length) return null as T;
        return { start: new Date(FROM + next * 24 * H).toISOString(), end: new Date(FROM + (next + 1) * 24 * H).toISOString() } as T;
      }
      if (fn === 'settlement_input') {
        const from = Date.parse(String(args.window_start));
        const shift = from - FROM;
        const m = multipliers[next];
        return {
          ...day,
          acts: day.acts.map((a) => ({ ...a, id: `p${next}`, at: a.at + shift })),
          reactions: day.reactions.map((r) => ({ ...r, act: `p${next}`, at: r.at + shift })),
          window: { id: String(args.window_start), from, to: Date.parse(String(args.window_end)) },
          ...(m === undefined ? {} : { multiplier: m }),
        } as T;
      }
      if (fn === 'claim_settlement_window') return null as T;
      if (fn === 'instance_settings') return { economy: instance.settings.economy } as T;
      if (fn === 'apply_settlement') {
        applied.push(args);
        next += 1;
        return { applied: true } as T;
      }
      if (fn === 'flag_vote_feeding') return 0 as T;
      throw new Error(`unexpected ${fn}`);
    },
  };
  await runSettlement(db, instance, new Date(FROM + (multipliers.length + 1) * 24 * H).toISOString());
  assert.equal(applied.length, multipliers.length, 'each window was applied');
  return applied;
}

test("each window's apply_settlement is sent its own input's multiplier", async () => {
  const sent = await run([0.5, 2, 1]);
  assert.deepEqual(sent.map((a) => a.multiplier), [0.5, 2, 1]);
});

test('the entries sent are at the multiplier sent with them', async () => {
  const [plain] = await run([undefined]);
  const [doubled] = await run([2]);
  const amounts = (a: Record<string, unknown>) => new Map((a.entries as Entry[]).map((e) => [`${e.character} ${e.reason}`, e.amount]));
  const one = amounts(plain!);
  const two = amounts(doubled!);
  assert.equal(doubled!.multiplier, 2);
  assert.ok(one.size > 0, 'the day earns something');
  assert.deepEqual([...two.keys()].sort(), [...one.keys()].sort());
  // Each amount is the unrounded one times 2, rounded once, so it is within 1 of twice the rounded one.
  for (const [line, amount] of one) assert.ok(Math.abs(two.get(line)! - 2 * amount) <= 1 && two.get(line) !== amount, `${line}: ${amount} at 1, ${two.get(line)} at 2`);
});

test('with no multiplier in the input, none is sent [holds]', async () => {
  const [left, nulled] = await run([undefined, null]);
  assert.equal(left!.multiplier ?? null, null);
  assert.equal(nulled!.multiplier ?? null, null);
});
