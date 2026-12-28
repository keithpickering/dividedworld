/** Task 2: the judge's run goes on past an apology that was settled while it was being judged. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runApologies } from './apology.ts';
import { DatabaseError, type Db } from '../_shared/rpc.ts';
import { instance } from '../_shared/instance.ts';
import { placeholderWorld } from '../../../instances/divided-world/system/fixtures/index.ts';

const world = placeholderWorld(instance);
const JUDGE = world.system.firstStaff[0]!;
type Models = Parameters<typeof runApologies>[1];

const row = (apology: number) => ({
  apology, move_act: 'm-' + apology, apology_act: 'a-' + apology, character: 'c-' + apology, character_name: 'Ann', staff: JUDGE, kind: 'conferGroup', params: {},
  line: 'Ann was made Pariah on Games.', title: null, body: 'I am sorry I bumped.', created_at: '2026-11-07T09:00:00Z',
});

/** `answer` is what rule_apology says to one apology's ruling, or an Error it throws. */
function fakeDb(rows: ReturnType<typeof row>[], answer: (args: Record<string, unknown>) => unknown) {
  const ruled: Record<string, unknown>[] = [];
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      switch (fn) {
        case 'instance_settings': return { economy: world.settings.economy, systemEnabled: true } as T;
        case 'pending_apologies': return rows as T;
        case 'mod_standing': return { office: 'mod', allowance: 0, order: null, beat: [] } as T;
        case 'record_staff_call': return { recorded: true } as T;
        case 'rule_apology': {
          ruled.push(args);
          const out = answer(args);
          if (out instanceof Error) throw out;
          return out as T;
        }
        default: throw new Error(`unexpected ${fn}`);
      }
    },
  };
  return { db, ruled };
}

function fakeModels(verdicts: ('accepted' | 'rejected')[]) {
  let calls = 0;
  const models = {
    async chat() {
      const verdict = verdicts[calls++];
      return { value: { verdict, ruling: 'So be it.' }, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete() { throw new Error('structure only'); },
  } as unknown as Models;
  return { models, calls: () => calls };
}

const plain = (args: Record<string, unknown>) => ({ apology: args.in_apology, state: args.verdict, ruling_act: 'r-' + String(args.in_apology) });

test('an apology already returned is recorded returned with a why, and the next one is judged and ruled', async () => {
  const d = fakeDb([row(1), row(2)], (args) => (args.in_apology === 1 ? { apology: 1, state: 'returned', ruling_act: null, already: true } : plain(args)));
  const m = fakeModels(['accepted', 'rejected']);
  const out = await runApologies(d.db, m.models, world);
  assert.equal(m.calls(), 2, 'both are judged');
  assert.deepEqual(d.ruled.map((r) => [r.in_apology, r.verdict]), [[1, 'accepted'], [2, 'rejected']]);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.apologies.map((a) => [a.apology, a.status]), [[1, 'returned'], [2, 'rejected']]);
  assert.ok(typeof out.apologies[0]!.why === 'string' && out.apologies[0]!.why !== '', 'the returned record says why');
  assert.equal(out.apologies[1]!.why, undefined);
});

test('[holds] where nothing was already settled, each record is its verdict with no why', async () => {
  const d = fakeDb([row(1), row(2)], plain);
  const out = await runApologies(d.db, fakeModels(['accepted', 'rejected']).models, world);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.apologies.map((a) => [a.apology, a.status, a.why]), [[1, 'accepted', undefined], [2, 'rejected', undefined]]);
});

test('[holds] a database error from rule_apology is thrown', async () => {
  for (const code of ['08006', '55000', 'P0002']) {
    const d = fakeDb([row(1), row(2)], () => new DatabaseError('rule_apology failed', code, 500));
    await assert.rejects(runApologies(d.db, fakeModels(['accepted', 'rejected']).models, world), DatabaseError, code);
    assert.equal(d.ruled.length, 1, 'the run stops at the error');
  }
});
