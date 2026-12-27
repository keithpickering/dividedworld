/**
 * Acceptance tests for Task 4 of You Were Saying? in pieces (docs/plans/2026-12-24-old-voice-pieces-plan.md): the act function writes no card's words. The database
 * starts the writer. `handleAction` is handed the `write` its old shape took, as an older caller would, and that `write` claims, so a
 * writer that ran anyway is seen on the connection.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAction } from './core.ts';
import { instance as base } from '../_shared/instance.ts';

const id = '11111111-1111-4111-8111-111111111111';
const target = '22222222-2222-4222-8222-222222222222';
/** Divided World with one of its plain cards made one that writes. */
const instance = {
  ...base, settings: { ...base.settings, oldVoice: true },
  cards: base.cards.map((c) => (c.key === 'whoops' ? { ...c, writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 37, frame: () => ({ prompt: 'p', stop: [] }) } } : c)),
} as typeof base;

async function run(body: unknown, answers: Record<string, unknown>) {
  const calls: string[] = [];
  const all: Record<string, unknown> = {
    whoami: '33333333-3333-4333-8333-333333333333',
    card_target_reach: { reach: 'post', act: target, kind: 'post', length: 10, body: 'x'.repeat(10), effects: [] },
    instance_settings: { economy: base.settings.economy }, claim_card_writes: [], ...answers,
  };
  const make = (who: string) => ({ rpc: async <T>(fn: string, _args: Record<string, unknown>): Promise<T> => { calls.push(`${who}:${fn}`); return all[fn] as T; } });
  const dbs = { player: make('player'), service: make('service') };
  let writes = 0;
  let later: (() => Promise<void>) | undefined;
  const args = {
    dbs, instance, body, send: async () => {}, after: (work: () => Promise<void>) => { later = work; },
    write: async (post: string) => { writes++; await dbs.service.rpc('claim_card_writes', { most: 4, only_post: post }); },
  };
  const answer = await handleAction(args as unknown as Parameters<typeof handleAction>[0]);
  assert.ok(later, 'the work after the answer is handed on');
  await later();
  return { answer, calls, writes };
}

const claims = (calls: string[]): string[] => calls.filter((c) => c.endsWith(':claim_card_writes'));

test('a play of a card that writes makes no claim_card_writes call on either connection', async () => {
  const r = await run({ action: 'playCard', card: 'whoops', character: id, target, config: { color: 'red' } }, { play_card: { id: 'k', kind: 'card' } });
  assert.equal(r.answer.status, 200, JSON.stringify(r.answer.body));
  assert.ok(r.calls.includes('service:play_card'), `the play was made: ${r.calls.join(', ')}`);
  assert.deepEqual(claims(r.calls), []);
  assert.equal(r.writes, 0, 'a writer handed in is never run');
});

test('an edit makes no claim_card_writes call on either connection', async () => {
  const r = await run({ action: 'edit', post: target, character: id, body: 'y' }, { edit_post: { id: 'e', thread: id } });
  assert.equal(r.answer.status, 200, JSON.stringify(r.answer.body));
  assert.ok(r.calls.some((c) => c.endsWith(':edit_post')), `the edit was made: ${r.calls.join(', ')}`);
  assert.deepEqual(claims(r.calls), []);
  assert.equal(r.writes, 0, 'a writer handed in is never run');
});
