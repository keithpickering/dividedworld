// The meeting's places reach the queue (docs/plans/2026-12-18-move-places-plan.md, Task 3): the payload `apply_meeting` is sent carries each move's place, each bundle's place and each request's move's place
// as the repair kept them, and no key for none. The database and the models are fakes passed in; nothing in the repository is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runMeeting } from './core.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

const H = 3_600_000;
const DAY = 24 * H;
const NOW = Date.parse('2026-12-18T12:00:00Z');
const SLOT = '2026-12-18T09:23:00.000Z';
const BOSS = dividedWorld.system.firstBoss;
const BOARD = '11111111-1111-4111-8111-111111111111';
const OTHER_BOARD = '22222222-2222-4222-8222-222222222222';
const HOT = '33333333-3333-4333-8333-333333333333';
const QUIET = 'abcdefab-cdef-4bcd-8fab-cdefabcdefab';
const REQUEST_THREAD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const NOT_SHOWN = '55555555-5555-4555-8555-555555555555';
const ANN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const world = () => ({ ...dividedWorld, system: { ...dividedWorld.system, feeds: [], calendar: undefined } }) as typeof dividedWorld;
const noFeed = (async () => new Response('<rss><channel></channel></rss>', { status: 200 })) as unknown as typeof fetch;

const memory = (hobby: string) => ({ hobby: { name: hobby, since: '2026-12-01', from: 'Ann' }, opinions: [], grudges: [], wheelhouse: [], realWorld: [], marks: [] });
const REQUEST = { id: 7, requestAct: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', thread: REQUEST_THREAD, title: 'A thread', board: OTHER_BOARD, boardName: 'Elsewhere', askerName: 'Ann the Great', staff: 'ontopic', staffName: 'Off Topic', body: 'Please move this.', at: '2026-12-17T10:00:00.000Z', lapsesAt: '2026-12-20T10:00:00.000Z' };

function fakeDb() {
  const state = { closed: false, applied: [] as Record<string, any>[] };
  const db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      if (fn.startsWith('digest_') && fn !== 'digest_characters') {
        return {
          list: fn === 'digest_standouts_list' ? { days: 7, cards: [], received: [], polls: [], ballots: [], spun: [], exchanges: [] }
            : fn === 'digest_threads' ? [{ thread: HOT, title: 'Pineapple', board: 'General', posts: 4, heat: 1, controversy: 0.5, length: 9 }, { thread: QUIET, title: 'Quiet', board: 'General', posts: 2, heat: 0, controversy: 0, length: 3 }]
            : fn === 'digest_requests' ? [REQUEST] : [],
          named: [], ...(fn === 'digest_boards' ? { boardDays: 21 } : {}), ...(fn === 'digest_requests' ? { requestsWaiting: 1 } : {}),
        } as T;
      }
      switch (fn) {
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true } as T;
        case 'begin_meeting': return { status: 'begun', meeting: 7 } as T;
        case 'fail_meeting': state.closed = true; return { status: 'closed' } as T;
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
          return { season: { startsAt: NOW - 30 * DAY, endsAt: NOW + 60 * DAY }, boss: BOSS, lastSlot: '2026-12-17T09:23:00.000Z', boards: [{ id: BOARD, name: 'Video Games' }], successors: dividedWorld.system.roster.map((b) => b.key).filter((k) => k !== BOSS) } as T;
        case 'pool_context': return { season: null, boss: BOSS, predecessor: null, offices: { fangame: 'boss', ontopic: 'mod', 'quality-control': 'member' }, characters: {}, boards: {}, lockouts: [] } as T;
        case 'digest_characters': return [{ id: ANN, name: 'Ann the Great', staff: false, pronouns: null }] as T;
        case 'character_groups': return (args['ids'] as string[]).map((id) => ({ id, group: 'Members' })) as T;
        case 'staff_notes_recent': return [] as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'character_faces': return {} as T;
        case 'staff_memory_latest': return (String(args['staff']) === 'fangame' ? memory('pro wrestling') : null) as T;
        case 'bank_now': return 5.9 as T;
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

/** A model that answers every part with `answer`; each part keeps only its own fields. */
function fakeModels(answer: unknown) {
  const models = {
    async chat() {
      return { value: answer, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete() { throw new Error('a meeting never calls the completion model'); },
  };
  return { models };
}

const renameMove = (name: string, extra: Record<string, unknown> = {}) => ({
  kind: 'renameBoard',
  params: { board: BOARD, name, premise: 'Everything about puns.', description: '' },
  demand: { kind: 'postsOnBoard', params: { board: BOARD, count: 5 } },
  go_live_at: new Date(NOW + 30 * H).toISOString(),
  expires_in_hours: 72,
  why: 'Because.',
  line: '',
  ...extra,
});
const part = (name: string, role: string) => ({ role, kind: 'createBoard', params: { name, premise: 'Puns.', description: 'Arr.' }, why: 'Because.' });
const bundle = { name: 'One story', parts: [part('Pirate Puns Palace', 'a'), part('Plain Pun Parlor', 'b')] };
const grant = (extra: Record<string, unknown> = {}) => ({
  id: 7, ruling: 'fulfill', line: 'Fine. Done.',
  move: { kind: 'moveThread', params: { thread: REQUEST_THREAD, board: BOARD, into: '', name: '', premise: '' }, expires_in_hours: 0, why: 'The meeting says yes.' },
  ...extra,
});
const answerOf = (o: { moves?: unknown[]; bundle?: unknown; bundle_place?: unknown; requests?: unknown[] }) => ({ moves: [], inherited: [], orders: [], patrols: [], points: [], ...o });

const clock = () => NOW;
/** The payload the run sent to apply_meeting. */
const sent = async (answer: unknown): Promise<Record<string, any>> => {
  const d = fakeDb();
  const m = fakeModels(answer);
  const out: any = await runMeeting(d.db as never, m.models as never, world(), SLOT, clock, noFeed);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.applied.length, 1, 'apply_meeting was called once');
  return d.state.applied[0]!['payload'];
};
/** A payload without any place, wherever one rides: a move's, a bundle's, and a request's move's. */
const withoutPlaces = (p: Record<string, any>): Record<string, any> => ({
  ...p,
  moves: p['moves'].map(({ place: _a, ...m }: any) => m),
  bundles: p['bundles'].map(({ place: _b, ...b }: any) => b),
  ...(p['requests'] ? { requests: p['requests'].map((r: any) => (r.move ? { ...r, move: (({ place: _c, ...m }) => m)(r.move) } : r)) } : {}),
});

test('a move whose place the repair kept is sent with it, and one that lands on the staff board is sent with no place key', async () => {
  const p = await sent(answerOf({ moves: [renameMove('Pirate Puns Palace', { place: HOT }), renameMove('Plain Pun Parlor', { place: 'staff' }), renameMove('Pickled Pun Pantry', { place: '' })] }));
  assert.equal(p['moves'].length, 3);
  assert.equal(p['moves'][0].place, HOT);
  assert.ok(!('place' in p['moves'][1]), JSON.stringify(p['moves'][1]));
  assert.ok(!('place' in p['moves'][2]), JSON.stringify(p['moves'][2]));
});

test('a place is sent lowercase, as the repair kept it', async () => {
  const p = await sent(answerOf({ moves: [renameMove('Pirate Puns Palace', { place: QUIET.toUpperCase() })] }));
  assert.equal(p['moves'][0].place, QUIET);
});

test('[holds] a place the meeting was not shown is not sent', async () => {
  const p = await sent(answerOf({ moves: [renameMove('Pirate Puns Palace', { place: NOT_SHOWN })] }));
  assert.equal(p['moves'].length, 1);
  assert.ok(!('place' in p['moves'][0]), JSON.stringify(p['moves'][0]));
});

test('the Boss\'s own bundle is sent with its place, where bundle_place named a shown thread, and with no key otherwise', async () => {
  const placed = await sent(answerOf({ bundle, bundle_place: HOT }));
  assert.equal(placed['bundles'].length, 1);
  assert.equal(placed['bundles'][0].place, HOT);
  assert.equal(placed['bundles'][0].parts.length, 2);
  for (const said of [undefined, 'staff', '', NOT_SHOWN]) {
    const p = await sent(answerOf({ bundle, ...(said === undefined ? {} : { bundle_place: said }) }));
    assert.equal(p['bundles'].length, 1, String(said));
    assert.ok(!('place' in p['bundles'][0]), `${String(said)}: ${JSON.stringify(p['bundles'][0])}`);
  }
});

test('the places are on the bundle and the move and in no part of a bundle', async () => {
  const p = await sent(answerOf({ moves: [renameMove('Pirate Puns Palace', { place: HOT })], bundle, bundle_place: QUIET }));
  for (const part of p['bundles'][0].parts) assert.ok(!('place' in part), JSON.stringify(part));
  assert.equal(p['bundles'][0].place, QUIET);
  assert.equal(p['moves'][0].place, HOT);
});

test('a fulfill that said "here" is sent with its move carrying the request\'s thread as its place', async () => {
  const p = await sent(answerOf({ requests: [grant({ place: 'here' })] }));
  assert.equal(p['requests'].length, 1);
  assert.equal(p['requests'][0].ruling, 'fulfill');
  assert.equal(p['requests'][0].move.place, REQUEST_THREAD);
  assert.ok(!('place' in p['requests'][0]), 'the place rides inside the move, not beside it');
});

test('[holds] a fulfill that said "staff", or nothing, is sent with a move that has no place key', async () => {
  for (const extra of [{ place: 'staff' }, {}]) {
    const p = await sent(answerOf({ requests: [grant(extra)] }));
    assert.equal(p['requests'].length, 1, JSON.stringify(extra));
    assert.ok(p['requests'][0].move, JSON.stringify(extra));
    assert.ok(!('place' in p['requests'][0].move), `${JSON.stringify(extra)}: ${JSON.stringify(p['requests'][0].move)}`);
    assert.ok(!('place' in p['requests'][0]), JSON.stringify(extra));
  }
});

test('[holds] a reject is sent with no move and no place', async () => {
  const p = await sent(answerOf({ requests: [{ id: 7, ruling: 'reject', line: 'No.', place: 'here' }] }));
  assert.equal(p['requests'][0].ruling, 'reject');
  assert.ok(!('move' in p['requests'][0]) && !('place' in p['requests'][0]), JSON.stringify(p['requests'][0]));
});

test('nothing else in the payload changes: with places and without, the payload is the same but for them', async () => {
  const moves = [renameMove('Pirate Puns Palace', { place: HOT }), renameMove('Plain Pun Parlor')];
  const requests = [grant({ place: 'here' })];
  const placed = await sent(answerOf({ moves, bundle, bundle_place: QUIET, requests }));
  const plain = await sent(answerOf({ moves: moves.map(({ place: _p, ...m }: any) => m), bundle, requests: [grant()] }));
  assert.equal(placed['moves'][0].place, HOT, 'the placed answer was sent with its place');
  assert.deepEqual(withoutPlaces(placed), withoutPlaces(plain));
});

test('[holds] an answer with no places is sent with none, anywhere', async () => {
  const p = await sent(answerOf({ moves: [renameMove('Pirate Puns Palace')], bundle, requests: [grant()] }));
  assert.ok(!JSON.stringify(p['moves']).includes('"place"'));
  assert.ok(!JSON.stringify(p['bundles']).includes('"place"'));
  assert.ok(!JSON.stringify(p['requests']).includes('"place"'));
});
