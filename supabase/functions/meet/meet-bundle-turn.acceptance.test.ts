// The meeting skips the bundle turn it cannot pay for (docs/plans/2026-12-20-bundle-turn-plan.md, Task 2): after the moves call the meeting reads how many moves were answered and what the bank leaves,
// and runs the bundle turn, a turn for the successor alone, or neither, saying so on its record. The database and the model are fakes passed in; nothing in the repository is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runMeeting } from './core.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';
import { SUCCESSOR_RULE, bundleLeft, partAsk, partRule, partSchema, successorSchema } from '../../../engine/system/meeting.ts';

const H = 3_600_000;
const DAY = 24 * H;
const NOW = Date.parse('2026-12-20T12:00:00Z');
const SLOT = '2026-12-20T09:23:00.000Z';
const BOSS = dividedWorld.system.firstBoss;
const OTHER_BOSS = dividedWorld.system.roster.find((b) => b.key !== BOSS)!.key;
const BOARD = '11111111-1111-4111-8111-111111111111';
const HOT = '33333333-3333-4333-8333-333333333333';
const QUIET = 'abcdefab-cdef-4bcd-8fab-cdefabcdefab';
const ANN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TURN_WORDS = 'A bundle is at least two moves. Its turn comes only if your moves leave at least two in your bank: each move you make now is one fewer for a bundle, and if your moves leave fewer than two, there is no bundle this meeting.';

const world = () => ({ ...dividedWorld, system: { ...dividedWorld.system, feeds: [], calendar: undefined } }) as typeof dividedWorld;
const noFeed = (async () => new Response('<rss><channel></channel></rss>', { status: 200 })) as unknown as typeof fetch;
const memory = (hobby: string) => ({ hobby: { name: hobby, since: '2026-12-01', from: 'Ann' }, opinions: [], grudges: [], wheelhouse: [], realWorld: [], marks: [] });

function fakeDb(o: { bank: number; endsIn: number }) {
  const state = { closed: false, applied: [] as Record<string, any>[], failed: [] as Record<string, any>[] };
  const db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      if (fn.startsWith('digest_') && fn !== 'digest_characters') {
        return {
          list: fn === 'digest_standouts_list' ? { days: 7, cards: [], received: [], polls: [], ballots: [], spun: [], exchanges: [] }
            : fn === 'digest_threads' ? [{ thread: HOT, title: 'Pineapple', board: 'General', posts: 4, heat: 1, controversy: 0.5, length: 9 }, { thread: QUIET, title: 'Quiet', board: 'General', posts: 2, heat: 0, controversy: 0, length: 3 }]
            : [],
          named: [], ...(fn === 'digest_boards' ? { boardDays: 21 } : {}),
        } as T;
      }
      switch (fn) {
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true } as T;
        case 'begin_meeting': return { status: 'begun', meeting: 7 } as T;
        case 'fail_meeting': state.closed = true; state.failed.push(args); return { status: 'closed' } as T;
        case 'staff_day_done': return false as T;
        case 'staff_day_last': return null as T;
        case 'staff_day_record': return { acts: [], threads: [], crowd: { counts: { excitedPositive: 0, excitedNegative: 0, calmPositive: 0, boredNegative: 0 }, top: [] }, wrote: 0, notes: 0, answered: 0 } as T;
        case 'boss_dealings': return null as T;
        case 'staff_word_answers': return {} as T;
        case 'meeting_cause_facts': return { lastOk: null, waiting: 0, defied: [] } as T;
        case 'close_unheld': state.closed = true; return { status: 'closed', meeting: 7 } as T;
        case 'site_activity': return { posts: 10, medianDay: 10 } as T;
        case 'staff_days_recent': return [] as T;
        case 'staff_diary': return [] as T;
        case 'staff_loose_ends': return [] as T;
        case 'staff_mood_latest': return null as T;
        case 'apply_recap': return true as T;
        case 'meeting_context':
          return { season: { startsAt: NOW - 30 * DAY, endsAt: NOW + o.endsIn }, boss: BOSS, lastSlot: '2026-12-19T09:23:00.000Z', boards: [{ id: BOARD, name: 'Video Games' }], successors: dividedWorld.system.roster.map((b) => b.key).filter((k) => k !== BOSS) } as T;
        case 'pool_context': return { season: null, boss: BOSS, predecessor: null, offices: { fangame: 'boss', ontopic: 'mod', 'quality-control': 'member' }, characters: {}, boards: {}, lockouts: [] } as T;
        case 'digest_characters': return [{ id: ANN, name: 'Ann the Great', staff: false, pronouns: null }] as T;
        case 'character_groups': return (args['ids'] as string[]).map((id) => ({ id, group: 'Members' })) as T;
        case 'staff_notes_recent': return [] as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'character_faces': return {} as T;
        case 'staff_memory_latest': return (String(args['staff']) === 'fangame' ? memory('pro wrestling') : null) as T;
        case 'bank_now': return o.bank as T;
        case 'boss_trophies': return [] as T;
        case 'trophy_award_facts': return { barred: [], given: [] } as T;
        case 'public_characters': return (args['ids'] as string[]).filter((id) => id === ANN) as T;
        case 'pitches_left': return 0 as T;
        case 'pitch_boards': return [] as T;
        case 'apply_meeting':
          if (state.closed) return { status: 'already applied' } as T;
          state.applied.push(args);
          state.closed = true;
          return { status: 'applied', queued: 0, beats_played: [] } as T;
        default: throw new Error(`the fake database has no ${fn}`);
      }
    },
  };
  return { db, state };
}

const NAMES = ['Pirate Puns Palace', 'Plain Pun Parlor', 'Pickled Pun Pantry'];
const renameMove = (i: number) => ({
  kind: 'renameBoard',
  params: { board: BOARD, name: NAMES[i]!, premise: 'Everything about puns.', description: '' },
  demand: { kind: 'postsOnBoard', params: { board: BOARD, count: 5 } },
  go_live_at: new Date(NOW + 30 * H).toISOString(),
  expires_in_hours: 72,
  why: 'Because.',
  line: '',
});
const bundlePart = (name: string, role: string) => ({ role, kind: 'createBoard', params: { name, premise: 'Puns.', description: 'Arr.' }, why: 'Because.' });
const BUNDLE = { name: 'One story', parts: [bundlePart('Pirate Puns Palace', 'a'), bundlePart('Plain Pun Parlor', 'b')] };
const SUCCESSOR = { boss: OTHER_BOSS, why: 'Time for a change.' };

interface ChatRequest { duty: string; system: string; messages: { role: string; content: string }[]; schema: any; rules: any; maxTokens: number }

/** Which part a request asks for, by the properties its schema holds. */
const partOfRequest = (r: ChatRequest): string => {
  const keys = Object.keys(r.schema.properties);
  if (keys.length === 1 && keys[0] === 'successor') return 'successor';
  return keys.includes('moves') ? 'moves' : keys.includes('bundle') ? 'bundle' : keys.includes('orders') ? 'staff' : 'self';
};

/** A model that records each request and answers every part with the whole answer, each part keeping only its own fields; the moves call may fail. */
function fakeModels(o: { moves: number; failMoves?: boolean; failSuccessor?: boolean; withBundle?: boolean }) {
  const chats: ChatRequest[] = [];
  const answer = { moves: Array.from({ length: o.moves }, (_, i) => renameMove(i)), inherited: [], orders: [], patrols: [], points: [], successor: SUCCESSOR, ...(o.withBundle ? { bundle: BUNDLE } : {}) };
  const models = {
    async chat(r: ChatRequest) {
      chats.push(r);
      if (o.failMoves && partOfRequest(r) === 'moves') throw new Error('upstream 500');
      if (o.failSuccessor && partOfRequest(r) === 'successor') throw new Error('upstream 503');
      return { value: answer, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete() { throw new Error('a meeting never calls the completion model'); },
  };
  return { models, chats };
}

interface Case { bank: number; moves: number; successor: boolean; failMoves?: boolean; failSuccessor?: boolean; withBundle?: boolean }
async function meet(c: Case) {
  const d = fakeDb({ bank: c.bank, endsIn: c.successor ? 3 * DAY : 60 * DAY });
  const m = fakeModels({ moves: c.moves, ...(c.failMoves ? { failMoves: true } : {}), ...(c.failSuccessor ? { failSuccessor: true } : {}), ...(c.withBundle ? { withBundle: true } : {}) });
  const out: any = await runMeeting(d.db as never, m.models as never, world(), SLOT, () => NOW, noFeed);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.applied.length, 1, 'apply_meeting was called once');
  const record = d.state.applied[0]!['payload'].record;
  return { out, chats: m.chats, record, parts: record.parts as { part: string; outcome: string; left?: number; error?: string }[], payload: d.state.applied[0]!['payload'] };
}

const TODAYS_BUNDLE_ASK = (successor: boolean) => partAsk('bundle', { successor });

/* ------------------------------------------------------------------------------ 'bundle' ---- */

test('[holds] a bank of 5.9 with one move answered: the bundle turn runs as today, four calls', async () => {
  const { chats, parts, out } = await meet({ bank: 5.9, moves: 1, successor: false });
  assert.equal(chats.length, 4);
  assert.deepEqual(chats.map(partOfRequest), ['moves', 'bundle', 'staff', 'self']);
  assert.deepEqual(parts.map((p) => p.part), ['moves', 'bundle', 'staff', 'self']);
  assert.deepEqual(parts[1], { part: 'bundle', outcome: 'ok' });
  const bundle = chats[1]!;
  assert.deepEqual(bundle.schema, partSchema('bundle'));
  assert.deepEqual(bundle.rules, partRule('bundle'));
  assert.equal(bundle.maxTokens, 4000);
  assert.equal(bundle.messages.length, 3);
  assert.equal(bundle.messages.at(-1)!.content, TODAYS_BUNDLE_ASK(false));
  assert.equal(out.successor, null);
});

test('[holds] the bundle turn\'s staff and self calls are asked as today, with every earlier turn between', async () => {
  const { chats } = await meet({ bank: 5.9, moves: 1, successor: false });
  assert.deepEqual(chats[2]!.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant', 'user']);
  assert.equal(chats[2]!.messages.at(-1)!.content, partAsk('staff', { successor: false, bundle: true }));
  assert.equal(chats[3]!.messages.at(-1)!.content, partAsk('self', { successor: false, bundle: true }));
  assert.deepEqual(chats[2]!.messages.slice(0, 3), chats[1]!.messages);
});

test('[holds] a moves call that failed answered no moves: a bank of 5.9 still runs the bundle turn, and the part is recorded failed', async () => {
  const { chats, parts } = await meet({ bank: 5.9, moves: 0, failMoves: true, successor: false });
  assert.equal(chats.length, 4);
  assert.deepEqual(chats.map(partOfRequest), ['moves', 'bundle', 'staff', 'self']);
  assert.equal(parts[0]!.part, 'moves');
  assert.equal(parts[0]!.outcome, 'failed');
  assert.deepEqual(parts[1], { part: 'bundle', outcome: 'ok' });
});

test('the bundle turn runs where the bank leaves exactly two, and the prompt offers the bundle', async () => {
  const { chats, parts } = await meet({ bank: 4, moves: 2, successor: false });
  assert.equal(chats.length, 4);
  assert.deepEqual(parts[1], { part: 'bundle', outcome: 'ok' });
  assert.ok(chats[0]!.system.includes(TURN_WORDS), 'a bundle is offered at a bank of four');
});

/* ------------------------------------------------------------------------------ 'none' ---- */

test('a bank of 3.86 with two moves answered leaves one: no bundle turn, three calls, and the skip is recorded with what was left', async () => {
  const { chats, parts, out } = await meet({ bank: 3.86, moves: 2, successor: false });
  assert.equal(chats.length, 3);
  assert.deepEqual(chats.map(partOfRequest), ['moves', 'staff', 'self']);
  assert.deepEqual(parts.map((p) => p.part), ['moves', 'bundle', 'staff', 'self']);
  assert.deepEqual(parts[1], { part: 'bundle', outcome: 'skipped', left: 1 });
  assert.equal(parts[1]!.left, bundleLeft({ bank: 3.86, movesAnswered: 2 }));
  assert.equal(out.successor, null);
});

test('no message, user or assistant, stands for the skipped bundle turn between the moves answer and the staff ask', async () => {
  const { chats } = await meet({ bank: 3.86, moves: 2, successor: false });
  const staff = chats[1]!;
  assert.deepEqual(staff.messages.map((m) => m.role), ['user', 'assistant', 'user']);
  assert.equal(staff.messages[0]!.content, chats[0]!.messages[0]!.content, 'the first message is the same');
  assert.equal(JSON.parse(staff.messages[1]!.content).moves.length, 2, 'the moves answer, as the meeting shows it');
  assert.equal(staff.messages.at(-1)!.content, partAsk('staff', { successor: false, bundle: false }));
  assert.equal(chats[2]!.messages.at(-1)!.content, partAsk('self', { successor: false, bundle: false }));
  assert.deepEqual(chats[2]!.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant', 'user']);
});

test('a bank of 1.5 and no move answered is not offered a bundle at all: three calls, the skip says one move was left, and the prompt says nothing of a bundle', async () => {
  const { chats, parts } = await meet({ bank: 1.5, moves: 0, successor: false });
  assert.equal(chats.length, 3);
  assert.deepEqual(parts[1], { part: 'bundle', outcome: 'skipped', left: 1 });
  assert.equal(parts[1]!.left, bundleLeft({ bank: 1.5, movesAnswered: 0 }));
  for (const c of chats) {
    for (const gone of ['bundle_place', '"bundle"', TURN_WORDS]) assert.ok(!c.system.includes(gone), gone);
  }
  assert.equal(chats[1]!.messages.at(-1)!.content, partAsk('staff', { successor: false, bundle: false }));
  assert.equal(chats[2]!.messages.at(-1)!.content, partAsk('self', { successor: false, bundle: false }));
});

test('a skipped turn makes no call and is neither kept nor failed: the meeting closes ok on the other parts', async () => {
  const { out, parts } = await meet({ bank: 3.86, moves: 2, successor: false });
  assert.equal(out.status, 'ok');
  assert.ok(parts.some((p) => p.outcome === 'ok'));
  assert.deepEqual(parts.filter((p) => p.outcome === 'failed' || p.outcome === 'rejected'), []);
  assert.equal(parts.filter((p) => p.outcome === 'skipped').length, 1);
});

/* --------------------------------------------------------------------------- 'successor' ---- */

test('a bank of 1.5 in the last week: the second call asks for the successor alone, and four calls are made', async () => {
  const { chats, parts, out, payload } = await meet({ bank: 1.5, moves: 0, successor: true });
  assert.equal(chats.length, 4);
  assert.deepEqual(chats.map(partOfRequest), ['moves', 'successor', 'staff', 'self']);
  const turn = chats[1]!;
  assert.deepEqual(turn.schema, successorSchema());
  assert.deepEqual(turn.rules, SUCCESSOR_RULE);
  assert.equal(turn.maxTokens, 1000);
  assert.equal(turn.messages.at(-1)!.content, partAsk('bundle', { successor: true, bundle: false }));
  assert.deepEqual(parts.map((p) => p.part), ['moves', 'successor', 'staff', 'self']);
  assert.deepEqual(parts[1], { part: 'successor', outcome: 'ok' });
  assert.deepEqual(out.successor, SUCCESSOR, 'the successor is kept as the bundle turn keeps it');
  assert.deepEqual(payload.successor, SUCCESSOR);
});

test('a successor-only turn is shown to the staff and self calls, which are asked as a meeting with no bundle', async () => {
  const { chats } = await meet({ bank: 1.5, moves: 0, successor: true });
  assert.deepEqual(chats[2]!.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant', 'user']);
  assert.equal(chats[2]!.messages.at(-1)!.content, partAsk('staff', { successor: true, bundle: false }));
  assert.equal(chats[3]!.messages.at(-1)!.content, partAsk('self', { successor: true, bundle: false }));
  assert.ok(!chats[0]!.system.includes('bundle_place'), 'a bank of 1.5 is offered no bundle');
});

test('[holds] in the last week a bundle the bank can still pay for runs as it always did, successor and all', async () => {
  const { chats, parts } = await meet({ bank: 5.9, moves: 1, successor: true });
  assert.equal(chats.length, 4);
  assert.deepEqual(chats.map(partOfRequest), ['moves', 'bundle', 'staff', 'self']);
  assert.deepEqual(parts[1], { part: 'bundle', outcome: 'ok' });
  assert.equal(chats[1]!.messages.at(-1)!.content, TODAYS_BUNDLE_ASK(true));
});

test('in the last week a bank the moves spent skips the bundle but still asks for the successor', async () => {
  const { chats, parts } = await meet({ bank: 3.86, moves: 2, successor: true });
  assert.equal(chats.length, 4);
  assert.deepEqual(chats.map(partOfRequest), ['moves', 'successor', 'staff', 'self']);
  assert.deepEqual(parts[1], { part: 'successor', outcome: 'ok' });
  assert.equal(chats[1]!.messages.at(-1)!.content, partAsk('bundle', { successor: true, bundle: false }));
});

test('the successor-only turn keeps only the successor: a bundle in its answer is dropped and never reaches the payload', async () => {
  const { chats, payload, out } = await meet({ bank: 1.5, moves: 0, successor: true, withBundle: true });
  assert.equal(chats.length, 4);
  assert.deepEqual(payload.bundles, [], JSON.stringify(payload.bundles));
  assert.deepEqual(out.successor, SUCCESSOR);
});

test('[holds] a bundle the bundle turn answers where the bank can pay for it reaches the payload', async () => {
  const { payload } = await meet({ bank: 5.9, moves: 0, successor: false, withBundle: true });
  assert.equal(payload.bundles.length, 1);
  assert.equal(payload.bundles[0].parts.length, 2);
});

test('a successor-only turn that fails is recorded failed with its error, and the staff and self calls still run, shown that it was not kept', async () => {
  const { chats, parts, out } = await meet({ bank: 1.5, moves: 0, successor: true, failSuccessor: true });
  assert.equal(chats.length, 4);
  assert.deepEqual(chats.map(partOfRequest), ['moves', 'successor', 'staff', 'self']);
  assert.equal(parts[1]!.part, 'successor');
  assert.equal(parts[1]!.outcome, 'failed');
  assert.match(parts[1]!.error ?? '', /upstream 503/);
  const staff = chats[2]!;
  assert.deepEqual(staff.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant', 'user']);
  assert.ok(staff.messages[3]!.content.startsWith('(this part was not kept: '), staff.messages[3]!.content);
  assert.match(staff.messages[3]!.content, /upstream 503/);
  assert.equal(staff.messages.at(-1)!.content, partAsk('staff', { successor: true, bundle: false }));
  assert.equal(out.successor, null);
});
