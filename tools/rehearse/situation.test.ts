// The stand-in database (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2), held to its one risk: a field a saved meeting holds that never reaches the prompt. Every saved
// field is planted in an invented meeting and looked for in what the model is asked. The meeting itself is the real `runMeeting`; only the model is a fake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playMeeting, standIn } from './situation.ts';
import type { BoardFacts, Situation } from '../../engine/rehearsal/situation.ts';
import { boardFacts, situations } from '../../instances/divided-world/rehearsal/situations.ts';
import { instance as dividedWorld } from '../../instances/divided-world/index.ts';
import type { ChatRequest, Models } from '../../engine/system/model.ts';
import { LedgerWriteFailed } from '../../supabase/functions/_shared/models/index.ts';

const ANN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const THREAD = '33333333-3333-4333-8333-333333333333';
const BOARD = '11111111-1111-4111-8111-111111111111';
const BEAT = '22222222-2222-4222-8222-222222222222';
const SLOT_BOARD = '99999999-9999-4999-8999-999999999999';
const ACT = '44444444-4444-4444-8444-444444444444';

const part = (list: unknown, extra: Record<string, unknown> = {}) => ({ list, named: [ANN], ...extra });
const memory = (who: string) => ({ hobby: { name: `${who} collects corks`, since: '2026-12-01', from: 'Ann' }, opinions: [{ character: ANN, score: 2, note: `${who} likes her hat` }], grudges: [], realWorld: [], marks: [] });
const diary = (who: string, slot = '2026-12-19T09:23:00.000Z') => ({ day: [{ slot, stance: 'back', about: null, reason: `${who} reason`, feeling: `${who} giddy`, items: [{ line: `${who} counted the stairs`, act: null }] }], looseEnds: [] });
const persona = (key: string) => dividedWorld.system.roster.find((p) => p.key === key)!;

const invented: Situation = {
  key: 'invented', source: 'written', slot: '2026-12-20T09:23:00.000Z',
  // Two days back: a meeting with no last one reads a single day, so a one-day window would look the same with the last meeting's time lost.
  since: '2026-12-18T09:23:00.000Z',
  season: { startsAt: Date.parse('2026-11-20T00:00:00Z'), endsAt: Date.parse('2027-02-20T00:00:00Z') },
  bank: 3, boss: 'fangame', offices: { fangame: 'boss', ontopic: 'mod', 'quality-control': 'member' },
  digest: {
    threads: part([{ thread: THREAD, title: 'Pineapple on a warp pipe', board: 'General', posts: 4, heat: 1, controversy: 0.5, length: 9 }]),
    boards: part([{ id: BOARD, name: 'Sprite Shed', premise: 'Show your sheds.', posts: 7 }, { id: BEAT, name: 'Beat Cellar', premise: '', posts: 1 }], { boardDays: 21 }),
    standings: part([]), moves: part([]), quotes: part([]), bossReactions: part([]),
    excerpts: part([{ act: ACT, character: ANN, thread: THREAD, text: 'The pipe ate my pineapple whole.', cut: false, origin: null, extras: null, reactions: 3 }]),
    polls: part([]), spins: part([]), plays: part([]),
    standouts: part({ days: 7, cards: [], received: [], polls: [], ballots: [], spun: [], exchanges: [] }),
    conversations: part([]), requests: part([], { requestsWaiting: 0 }), pitches: part([]),
  },
  characters: [{ id: ANN, name: 'Ann the Great', staff: false, pronouns: null }, { id: BOB, name: 'Bob the Belted', staff: false, pronouns: null }],
  memory: { fangame: memory('Boss'), ontopic: memory('Mod') },
  orders: { ontopic: { boards: [BEAT], allowance: 1, order: 'Keep the cellar tidy.' } },
  days: { fangame: { ...diary('Boss'), looseEnds: [{ act: ACT, line: 'Boss owes a ladder', raisedAt: '2026-12-18T00:00:00.000Z', carried: 2, newest: null, lastDay: false }] }, ontopic: diary('Mod'), 'quality-control': diary('Member') },
  trophies: [{ key: 'hardcore-belt', name: 'The Hardcore Belt', belt: true, holder: { id: BOB, name: 'Bob the Belted' } }, { key: 'bosss-pet', name: "Boss's Pet", belt: false, holder: null }],
  given: [],
};
const facts: BoardFacts = {
  machine: [{ id: SLOT_BOARD, position: 1, card: null, pack: 'booster', availability: 'onSale', price: 137, pullable: false, move: null }],
  conferred: [{ key: 'trialMembers', name: 'Probationary Ducks', tone: 'punishment' }],
  careers: {
    fangame: { led: [{ how: 'rotation', since: '2026-11-22T00:00:00.000000Z', until: null, season: 1 }], offices: [] },
    ontopic: { led: [], offices: [{ office: 'mod', cause: 'seed', since: '2026-11-23T00:00:00.000000Z', until: null }] },
  },
  pitchBoards: [{ slug: 'sprite-shed', name: 'Sprite Shed Pitches' }],
};

const ANSWER = { moves: [], inherited: [], orders: [], patrols: [], points: [], minutes: 'Words.' };
function fake(fail?: () => Error) {
  const calls: ChatRequest[] = [];
  const models: Models = {
    async chat(request) {
      calls.push(request);
      if (fail) throw fail();
      return { value: ANSWER, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete() { throw new Error('a meeting never asks for a completion'); },
  };
  return { models, calls };
}
async function play(situation: Situation = invented, o: { boss?: string; fail?: () => Error; f?: BoardFacts } = {}) {
  const m = fake(o.fail);
  const held = await playMeeting({ situation, facts: o.f ?? facts, instance: dividedWorld, models: m.models, ...(o.boss ? { boss: o.boss } : {}) });
  const first = m.calls[0];
  return { held, calls: m.calls, prompt: first ? [first.system, ...first.messages.map((x) => x.content)].join('\n') : '' };
}

const PLANTED: readonly [string, string][] = [
  ['the digest: a thread', 'Pineapple on a warp pipe'],
  ['the digest: an excerpt', 'The pipe ate my pineapple whole.'],
  ['a board', 'Sprite Shed'],
  ['a board premise', 'Show your sheds.'],
  ['a character', 'Ann the Great'],
  ['the Boss\'s memory: hobby', 'Boss collects corks'],
  ['the Boss\'s memory: opinion', 'Boss likes her hat'],
  ['the Boss\'s diary', 'Boss counted the stairs'],
  ['the Boss\'s loose end', 'Boss owes a ladder'],
  ['the Boss\'s career', 'Boss in Season 1'],
  ['the Mod\'s order', 'Keep the cellar tidy.'],
  ['the Mod\'s beat', `Beat Cellar (${BEAT})`],
  ['the Mod\'s memory', 'Mod collects corks'],
  ['the Mod\'s diary', 'Mod counted the stairs'],
  ['a member\'s diary', 'Member reason'],
  ['a belt\'s holder', 'Bob the Belted'],
  ['a trophy', "Boss's Pet"],
  ['the machine', SLOT_BOARD],
  ['the machine\'s price', 'booster (pack), 1.37'],
  ['a conferred group', 'Probationary Ducks'],
  ['a pitch board', 'Sprite Shed Pitches'],
  ['the bank', 'Your bank is 4.00'],
  ['the last meeting\'s time', 'The board from 2026-12-18T09:23:00.000Z'],
];

test('every field a saved meeting holds reaches the first call', async () => {
  const { prompt, held } = await play();
  assert.equal(held.status, 'ok', JSON.stringify(held));
  assert.deepEqual(PLANTED.filter(([, text]) => !prompt.includes(text)).map(([what]) => what), []);
});

test('a memory, diary and career after the meeting\'s slot are not shown', async () => {
  const later: BoardFacts = { ...facts, careers: { ...facts.careers, fangame: { led: [{ how: 'rotation', since: '2026-12-25T00:00:00.000000Z', until: null, season: 9 }], offices: [] } } };
  const { prompt } = await play({ ...invented, days: { fangame: diary('Tomorrow', '2026-12-21T09:23:00.000Z') } }, { f: later });
  assert.ok(prompt.includes('Pineapple'), 'the meeting was held');
  assert.ok(!prompt.includes('Season 9'), 'a season led after the slot');
  assert.ok(!prompt.includes('Tomorrow counted the stairs'), 'a diary day after the slot');
});

test('a swapped Boss: the two offices swap, the Mod\'s order goes with the office, and each keeps its own memory', async () => {
  const { prompt, held, calls } = await play(invented, { boss: 'ontopic' });
  assert.equal(held.boss, 'ontopic');
  assert.equal(held.payload?.['boss'], 'ontopic');
  assert.ok(calls[0]!.system.includes(persona('ontopic').selfPrompt));
  assert.ok(prompt.includes('Mod collects corks'), 'the new Boss keeps its memory');
  const mods = calls[0]!.system.slice(calls[0]!.system.indexOf('Your Mod Bots.'));
  assert.ok(mods.includes('key fangame'), 'the former Boss is the Mod');
  assert.ok(mods.includes('Keep the cellar tidy.'), 'and holds that office\'s order');
  assert.ok(mods.includes('Boss collects corks'), 'with its own memory');
});

test('a Boss with no office takes the chair, and the situation\'s Boss becomes a member', async () => {
  const held = standIn({ situation: invented, facts, instance: dividedWorld, boss: 'coolguy' });
  const pool = await held.db.rpc<{ offices: Record<string, string> }>('pool_context', {});
  assert.deepEqual(pool?.offices, { fangame: 'member', ontopic: 'mod', 'quality-control': 'member', coolguy: 'boss' });
});

test('the stand-in throws on a function it does not know, naming it, and answers only the characters asked', async () => {
  const { db } = standIn({ situation: invented, facts, instance: dividedWorld });
  await assert.rejects(db.rpc('give_everyone_aura', {}), /give_everyone_aura/);
  assert.deepEqual((await db.rpc<{ id: string }[]>('digest_characters', { ids: [BOB] })).map((c) => c.id), [BOB]);
  assert.deepEqual(await db.rpc('public_characters', { ids: [BOB, THREAD] }), [BOB]);
});

test('what the stand-in hands out is a copy: a caller that writes on it changes nothing in the meeting', async () => {
  const before = JSON.stringify([invented, facts]);
  const { db } = standIn({ situation: invented, facts, instance: dividedWorld });
  const boards = await db.rpc<{ list: { name: string }[] }>('digest_boards', {});
  assert.ok(boards, 'the boards part is answered');
  boards.list[0]!.name = 'Changed';
  (await db.rpc<{ marks: string[] }>('staff_memory_latest', { staff: 'fangame' })).marks.push('Changed');
  assert.equal(JSON.stringify([invented, facts]), before);
});

test('a ledger that cannot be written closes the meeting failed with its error and nothing applied', async () => {
  const { held } = await play(invented, { fail: () => new LedgerWriteFailed('no ledger') });
  assert.equal(held.status, 'failed');
  assert.equal(held.payload, null);
  assert.match(held.error ?? '', /no ledger/);
});

/** What each saved meeting holds that a reader could miss: hobbies, standing orders, the belt's holder. */
test('each real meeting shows its hobbies, its Mods\' orders, its belt holder and the machine', async () => {
  assert.ok(situations.length >= 4);
  for (const s of situations) {
    const { prompt, held } = await play(s, { f: boardFacts });
    assert.equal(held.status, 'ok', `${s.key}: ${JSON.stringify(held)}`);
    const boss = (s.memory[s.boss] as { hobby: { name: string } }).hobby.name;
    assert.ok(prompt.includes(boss.slice(0, 40)), `${s.key}: the Boss's hobby`);
    for (const [key, office] of Object.entries(s.offices)) {
      const order = (s.orders[key] as { order?: string } | undefined)?.order;
      if (office === 'mod' && order) assert.ok(prompt.includes(order.slice(0, 40)), `${s.key}: ${key}'s order`);
    }
    for (const t of s.trophies as { holder: { name: string } | null }[]) if (t.holder) assert.ok(prompt.includes(t.holder.name), `${s.key}: the belt's holder`);
    assert.ok(prompt.includes((boardFacts.machine[1] as { id: string }).id), `${s.key}: the machine`);
  }
});

test('the reactions saved for the Boss are its own: a swapped Boss is shown none', async () => {
  const saved = { ...invented, digest: { ...invented.digest, bossReactions: part([{ act: BEAT, thread: THREAD, total: 9, tally: { agree: 9 }, text: 'The old chair spoke of anchovies.', cut: false }]) } };
  assert.ok((await play(saved)).prompt.includes('The old chair spoke of anchovies.'), 'as saved');
  const swapped = await play(saved, { boss: 'ontopic' });
  assert.equal(swapped.held.status, 'ok', JSON.stringify(swapped.held));
  assert.ok(!swapped.prompt.includes('anchovies'), 'the new Boss did not write it');
});

test('a trophy the files list as given names nobody, so it bars nobody', async () => {
  const situation: Situation = {
    ...invented,
    trophies: [{ key: 'bosss-pet', name: "Boss's Pet", belt: false, holder: null }],
    given: ['bosss-pet'],
    digest: { ...invented.digest, excerpts: part([{ act: ACT, character: BOB, thread: THREAD, text: 'Hello.', cut: false, origin: null, extras: null, reactions: 1 }]), standings: part([], { named: [ANN, BOB] }) },
  };
  const award = (character: string) => ({ kind: 'awardTrophy', params: { trophy: 'bosss-pet', character }, demand: { kind: '', params: {} }, go_live_at: '2026-12-21T00:00:00Z', expires_in_hours: 24, why: 'Good.', line: '' });
  const awarded = async (character: string) => {
    const models: Models = { async chat() { return { value: { ...ANSWER, moves: [award(character)] }, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 }; }, async complete() { throw new Error('none'); } };
    const held = await playMeeting({ situation, facts, instance: dividedWorld, models });
    assert.equal(held.status, 'ok', JSON.stringify(held));
    return (held.payload!['moves'] as { kind: string }[]).map((m) => m.kind);
  };
  assert.deepEqual(await awarded(BOB), ['awardTrophy']);
  assert.deepEqual(await awarded(ANN), ['awardTrophy']);
});

test('a persona not yet on staff at the slot is not offered as a successor; one with no saved career is', async () => {
  const late: BoardFacts = { ...facts, careers: { ...facts.careers, coolguy: { led: [], offices: [{ office: 'member', cause: 'seed', since: '2026-12-22T00:00:00.000000Z', until: null }] } } };
  const { db } = standIn({ situation: invented, facts: late, instance: dividedWorld });
  const successors = (await db.rpc<{ successors: string[] }>('meeting_context', {})).successors;
  assert.ok(!successors.includes('coolguy'), 'seated two days after the slot');
  assert.ok(successors.includes('quality-control'), 'no saved career');
});
