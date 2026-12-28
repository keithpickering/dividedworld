// Hold a saved meeting again (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2). The model is a fake passed in; nothing in the
// repository is mocked. `fetch` is stubbed so that nothing here can reach the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playMeeting } from './situation.ts';
import type { Situation } from '../../engine/rehearsal/situation.ts';
import { boardFacts, situations } from '../../instances/divided-world/rehearsal/situations.ts';
import { withOldPrompts } from '../../instances/divided-world/rehearsal/old-prompts.ts';
import { instance as dividedWorld } from '../../instances/divided-world/index.ts';
import type { ChatRequest, Models } from '../../engine/system/model.ts';

globalThis.fetch = (async () => new Response('<rss><channel></channel></rss>', { status: 200 })) as typeof fetch;

const KEYS = ['silent-board', 'curtained-post', 'belt-and-merge', 'fangames-last-days'];
const ROSTER = ['fangame', 'ontopic', 'quality-control', 'coolguy'];
const ANN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const THREAD = '33333333-3333-4333-8333-333333333333';
const BOARD = '11111111-1111-4111-8111-111111111111';

const part = (list: unknown, extra: Record<string, unknown> = {}) => ({ list, named: [], ...extra });
/** A small saved meeting of our own, so that holding one is tested apart from the instance's data. */
const invented: Situation = {
  key: 'invented',
  source: 'written',
  slot: '2026-12-20T09:23:00.000Z',
  since: '2026-12-19T09:23:00.000Z',
  season: { startsAt: Date.parse('2026-11-20T00:00:00Z'), endsAt: Date.parse('2027-02-20T00:00:00Z') },
  bank: 3,
  boss: 'fangame',
  offices: { fangame: 'boss', ontopic: 'mod', 'quality-control': 'member' },
  digest: {
    threads: part([{ thread: THREAD, title: 'Pineapple on a warp pipe', board: 'General', posts: 4, heat: 1, controversy: 0.5, length: 9 }]),
    boards: part([], { boardDays: 21 }),
    standings: part([]), moves: part([]), quotes: part([]), bossReactions: part([]), excerpts: part([]), polls: part([]), spins: part([]), plays: part([]),
    standouts: part({ days: 7, cards: [], received: [], polls: [], ballots: [], spun: [], exchanges: [] }),
    conversations: part([]),
    requests: part([], { requestsWaiting: 0 }),
    pitches: part([]),
  },
  characters: [{ id: ANN, name: 'Ann the Great', staff: false, pronouns: null }],
  memory: {},
  orders: { ontopic: { boards: [BOARD], allowance: 0, order: 'Keep it tidy.' } },
  days: {},
  trophies: [],
  given: [],
};
const facts = { machine: [], conferred: [], careers: {}, pitchBoards: [] };

const ANSWER = { moves: [], inherited: [], orders: [], patrols: [], points: [], minutes: 'Words.' };
function fake(fail = false) {
  const calls: ChatRequest[] = [];
  const models: Models = {
    async chat(request) {
      calls.push(request);
      if (fail) throw new Error('the model is down');
      return { value: ANSWER, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete() { throw new Error('a meeting never asks for a completion'); },
  };
  return { models, calls };
}

async function play(situation: Situation, o: { boss?: string; fail?: boolean } = {}) {
  const m = fake(o.fail);
  const held = await playMeeting({ situation, facts: situation === invented ? facts : boardFacts, instance: dividedWorld, models: m.models, ...(o.boss ? { boss: o.boss } : {}) });
  return { held, calls: m.calls };
}
const saved = (key: string): Situation => {
  const found = situations.find((s) => s.key === key);
  assert.ok(found, `no saved meeting "${key}"`);
  return found;
};
const firstMessage = (calls: ChatRequest[]) => calls[0]!.messages.map((m) => m.content).join('\n');
const firstThread = (s: Situation): string => (s.digest['threads'] as { list: { title: string }[] }).list[0]!.title;

test('the saved meetings include the four named ones, with no key twice', () => {
  const keys = situations.map((s) => s.key);
  for (const key of KEYS) assert.ok(keys.includes(key), key);
  assert.equal(new Set(keys).size, keys.length, keys.join(', '));
});

test('holding a meeting gives status ok, the situation\'s Boss and the minutes the model wrote', async () => {
  const { held, calls } = await play(invented);
  assert.equal(held.status, 'ok', JSON.stringify(held));
  assert.equal(held.situation, 'invented');
  assert.equal(held.boss, 'fangame');
  assert.equal(held.payload?.['boss'], 'fangame');
  assert.equal(held.payload?.['minutes'], 'Words.');
  assert.equal(held.error, null);
  assert.ok(calls.length > 0);
});

test('every call the model is asked has duty meeting and none is a recap', async () => {
  const { calls } = await play(invented);
  assert.ok(calls.length > 0, 'the model was asked');
  assert.deepEqual([...new Set(calls.map((c) => c.duty))], ['meeting']);
});

test('the first call\'s message holds the title of the first digest thread', async () => {
  const { calls } = await play(invented);
  assert.ok(calls.length > 0, 'the model was asked');
  assert.ok(firstMessage(calls).includes('Pineapple on a warp pipe'));
});

test('a model that throws on every part gives a status that is not ok, no payload and an error', async () => {
  const { held, calls } = await play(invented, { fail: true });
  assert.ok(calls.length > 0, 'the model was asked');
  assert.notEqual(held.status, 'ok');
  assert.notEqual(held.status, '');
  assert.equal(held.payload, null);
  assert.ok(held.error, JSON.stringify(held));
});

test('playing one situation twice asks the same first call, word for word, and changes nothing in it or in the facts', async () => {
  const before = JSON.stringify([invented, facts]);
  const one = await play(invented);
  const two = await play(invented);
  assert.ok(one.calls.length > 0, 'the model was asked');
  assert.equal(two.calls[0]!.system, one.calls[0]!.system);
  assert.deepEqual(two.calls[0]!.messages, one.calls[0]!.messages);
  assert.equal(JSON.stringify([invented, facts]), before);
});

for (const key of KEYS) {
  test(`the saved meeting ${key} is held: status ok, its own Boss, the model's minutes, meeting calls only and its first thread shown`, async () => {
    const situation = saved(key);
    const { held, calls } = await play(situation);
    assert.equal(held.status, 'ok', JSON.stringify(held));
    assert.equal(held.payload?.['boss'], situation.boss);
    assert.equal(held.payload?.['minutes'], 'Words.');
    assert.deepEqual([...new Set(calls.map((c) => c.duty))], ['meeting']);
    assert.ok(firstMessage(calls).includes(firstThread(situation)), firstThread(situation));
  });

  test(`the saved meeting ${key} asks the same first call twice and is left as it was`, async () => {
    const situation = saved(key);
    const before = JSON.stringify([situation, boardFacts]);
    const one = await play(situation);
    const two = await play(situation);
    assert.ok(one.calls.length > 0, 'the model was asked');
    assert.equal(two.calls[0]!.system, one.calls[0]!.system);
    assert.deepEqual(two.calls[0]!.messages, one.calls[0]!.messages);
    assert.equal(JSON.stringify([situation, boardFacts]), before);
  });
}

for (const boss of ROSTER) {
  test(`with ${boss} as the Boss asked for, each saved meeting is held by that Boss, whose own words open the first call`, async () => {
    const persona = dividedWorld.system.roster.find((p) => p.key === boss)!;
    for (const key of KEYS) {
      const { held, calls } = await play(saved(key), { boss });
      assert.equal(held.payload?.['boss'], boss, `${key}: ${JSON.stringify(held)}`);
      assert.ok(calls[0]!.system.includes(persona.selfPrompt), key);
    }
  });
}

const titleOf = (i: typeof dividedWorld, key: string) => i.system.roster.find((p) => p.key === key)!.title;

test('the old prompts come as a new instance with the same roster keys in order, and the instance given is left alone', () => {
  const snapshot = () => JSON.stringify([dividedWorld.system.offices, dividedWorld.system.realWorld, dividedWorld.system.roster.map((p) => [p.key, p.title, p.selfPrompt])]);
  const before = snapshot();
  const old = withOldPrompts(dividedWorld);
  assert.notEqual(old, dividedWorld);
  assert.deepEqual(old.system.roster.map((p) => p.key), dividedWorld.system.roster.map((p) => p.key));
  assert.equal(snapshot(), before);
});

test('the old prompts have the petty Boss premise, no never-amplify list and ONTOPIC 5.0\'s old title', () => {
  const old = withOldPrompts(dividedWorld);
  assert.ok(old.system.offices.boss.premise.includes('You have been petty for years'));
  assert.deepEqual([...old.system.realWorld], []);
  assert.equal(titleOf(old, 'ontopic'), 'Mod Bot: Topicality Reviewer');
});
