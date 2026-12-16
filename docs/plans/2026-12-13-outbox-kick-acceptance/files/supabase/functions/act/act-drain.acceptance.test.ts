// The act function stops draining the outbox (docs/plans/2026-12-13-outbox-kick-plan.md, Task 3): the outbox's drain is the `outbox`
// function's, kicked by the database when a broadcast is queued. What an action still does after its answer is send its own
// broadcasts. The tests hand `handleAction` the drain the old shape took, and a database that would answer a drain, so a drain that
// ran anyway would be seen in the calls on either connection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAction } from './core.ts';

const id = '11111111-1111-4111-8111-111111111111';
const target = '22222222-2222-4222-8222-222222222222';
const DRAIN_CALLS = ['due_broadcasts', 'broadcasts_sent', 'broadcasts_release'];

/** The two connections, each writing down what it was asked, and a Db answering a post and an empty outbox. */
function connections(answers: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const make = (who: string) => ({
    rpc: async <T>(fn: string, _args: Record<string, unknown>): Promise<T> => {
      calls.push(`${who}:${fn}`);
      if (fn === 'due_broadcasts') return [{ id: 1, topic: 'reach', event: 'effect', payload: { n: 1 } }] as T;
      if (fn === 'broadcasts_sent' || fn === 'broadcasts_release') return 1 as T;
      if (fn in answers) return answers[fn] as T;
      return { id, kind: 'post', thread: id } as T;
    },
  });
  return { dbs: { player: make('player'), service: make('service') }, calls };
}
// The instance is read by the actions that name a card, a gear or a reaction; a post names none.
const instance = { cards: [], gear: [], reactions: [], settings: { economy: {} } } as never;

/** `handleAction` as it is called from the edge: without a drain. A drain is also handed in, as an older caller would, and must never be run. */
async function run(body: unknown, answers: Record<string, unknown> = {}) {
  const w = connections(answers);
  const sent: unknown[][] = [];
  let drains = 0;
  let later: (() => Promise<void>) | undefined;
  const args = {
    dbs: w.dbs, instance, body,
    send: async (messages: unknown[]) => { sent.push(messages); },
    after: (work: () => Promise<void>) => { later = work; },
    drain: async () => { drains++; await w.dbs.service.rpc('due_broadcasts', { most: 500 }); },
  };
  const answer = await handleAction(args as unknown as Parameters<typeof handleAction>[0]);
  assert.ok(later, 'the live updates are handed on to run after the answer');
  await later();
  return { answer, calls: w.calls, sent, drains };
}

const quoting = { action: 'post', thread: id, character: id, body: 'Hello.', quote: target };

test('the work after a post makes no due_broadcasts, broadcasts_sent or broadcasts_release call on either connection', async () => {
  const r = await run(quoting);
  assert.equal(r.answer.status, 200);
  const drained = r.calls.filter((c) => DRAIN_CALLS.includes(c.split(':')[1]!));
  assert.deepEqual(drained, [], `the act function does not drain: ${r.calls.join(', ')}`);
  assert.equal(r.drains, 0, 'a drain handed in is never run');
});

test('[holds] the work after a post still sends the answer\'s broadcasts', async () => {
  const r = await run(quoting);
  assert.equal(r.sent.length, 1, 'one send');
  assert.ok(r.sent[0]!.length > 0, 'of the answer\'s broadcasts');
  assert.equal((r.answer.broadcasts ?? []).length, r.sent[0]!.length);
  assert.deepEqual(r.sent[0], r.answer.broadcasts);
});

test('[holds] an answer with no broadcasts sends nothing', async () => {
  const r = await run({ action: 'buyCard', slot: id, price: 100 }, { buy_card: { id: 'k' } });
  assert.equal((r.answer.broadcasts ?? []).length, 0, 'a purchase sends nothing live');
  assert.equal(r.sent.length, 0);
});
