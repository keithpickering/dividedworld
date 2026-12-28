// A meeting that opens with a talk (docs/plans/2026-12-28-staff-meeting-plan.md, Task 6): the meeting is run whole, and what the model is
// asked is read. The database and the model are fakes passed in; nothing in the repository is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runMeeting } from './core.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';
import type { Floor, TalkTurn } from '../../../engine/system/talk.ts';
import type { ChatRequest } from '../../../engine/system/model.ts';

const H = 3_600_000;
const DAY = 24 * H;
const NOW = Date.parse('2026-12-28T12:00:00Z');
const SLOT = '2026-12-28T09:23:00.000Z';
const BOARD = '11111111-1111-4111-8111-111111111111';
const HOT = '33333333-3333-4333-8333-333333333333';

// A fifth persona, so that two Mods and two members can hold office beside FanGaME the Boss.
const spare = { ...dividedWorld.system.roster.find((p) => p.key === 'coolguy')!, key: 'backup', name: 'BackupBot', selfPrompt: 'You are BackupBot, the spare staff member of this test.' };
const roster = [...dividedWorld.system.roster, spare];
const world = () => ({ ...dividedWorld, system: { ...dividedWorld.system, roster, feeds: [], calendar: undefined } }) as typeof dividedWorld;
const noFeed = (async () => new Response('<rss><channel></channel></rss>', { status: 200 })) as unknown as typeof fetch;
const OFFICES = { fangame: 'boss', ontopic: 'mod', 'quality-control': 'mod', coolguy: 'member', backup: 'member' };
const MODS = ['ontopic', 'quality-control'];
const MEMBERS = ['coolguy', 'backup'];
const STANDING = ['STANDING-ORDER-FOR-ONTOPIC', 'STANDING-ORDER-FOR-QC'];

function fakeDb() {
  const state = { closed: false, applied: [] as Record<string, any>[], unknown: [] as string[] };
  const db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      if (fn.startsWith('digest_') && fn !== 'digest_characters') {
        return {
          list: fn === 'digest_standouts_list' ? { days: 7, cards: [], received: [], polls: [], ballots: [], spun: [], exchanges: [] }
            : fn === 'digest_threads' ? [{ thread: HOT, title: 'Pineapple', board: 'General', posts: 4, heat: 1, controversy: 0.5, length: 9 }]
            : [],
          named: [], ...(fn === 'digest_boards' ? { boardDays: 21 } : {}),
        } as T;
      }
      switch (fn) {
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true } as T;
        case 'begin_meeting': return { status: 'begun', meeting: 7 } as T;
        case 'fail_meeting': state.closed = true; return { status: 'closed' } as T;
        case 'close_unheld': state.closed = true; return { status: 'closed', meeting: 7 } as T;
        case 'staff_day_done': return true as T;
        case 'staff_day_last': return null as T;
        case 'staff_day_record': return { acts: [], threads: [], crowd: { counts: { excitedPositive: 0, excitedNegative: 0, calmPositive: 0, boredNegative: 0 }, top: [] }, wrote: 0, notes: 0, answered: 0 } as T;
        case 'apply_recap': return true as T;
        case 'boss_dealings': return null as T;
        case 'staff_word_answers': return {} as T;
        case 'meeting_cause_facts': return { lastOk: null, waiting: 0, defied: [] } as T;
        case 'site_activity': return { posts: 10, medianDay: 10 } as T;
        case 'staff_days_recent': return [] as T;
        case 'staff_diary': return [] as T;
        case 'staff_loose_ends': return [] as T;
        case 'staff_mood_latest': return null as T;
        case 'meeting_context':
          return {
            season: { startsAt: NOW - 30 * DAY, endsAt: NOW + 60 * DAY }, boss: 'fangame', lastSlot: '2026-12-27T09:23:00.000Z', boards: [{ id: BOARD, name: 'Video Games' }],
            successors: roster.map((b) => b.key).filter((k) => k !== 'fangame'),
            mods: MODS.map((key, i) => ({ key, allowance: 0, granted: null, boards: [BOARD], order: STANDING[i] })),
          } as T;
        case 'pool_context': return { season: null, boss: 'fangame', predecessor: null, offices: OFFICES, characters: {}, boards: {}, lockouts: [] } as T;
        case 'digest_characters': return [] as T;
        case 'character_groups': return [] as T;
        case 'staff_notes_recent': return [] as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'character_faces': return {} as T;
        case 'staff_memory_latest': return null as T;
        case 'bank_now': return 7.37 as T;
        case 'boss_trophies': return [] as T;
        case 'trophy_award_facts': return { barred: [], given: [] } as T;
        case 'public_characters': return [] as T;
        case 'pitches_left': return 0 as T;
        case 'pitch_boards': return [] as T;
        case 'apply_meeting':
          if (state.closed) return { status: 'already applied' } as T;
          state.applied.push(args);
          state.closed = true;
          return { status: 'applied', queued: 0, beats_played: [] } as T;
        // The talk reads nothing new: a function this meeting does not already call is refused, and noted in case the refusal is caught.
        default:
          state.unknown.push(fn);
          throw new Error(`the fake database has no ${fn}`);
      }
    },
  };
  return { db, state };
}

const move = (kind: string, why: string, params: Record<string, unknown>) => ({
  kind,
  params,
  demand: { kind: 'postsOnBoard', params: { board: BOARD, count: 5 } },
  go_live_at: new Date(NOW + 30 * H).toISOString(),
  expires_in_hours: 72,
  why,
});
const STANDS = move('renameBoard', 'BECAUSE-THE-PUNS-DEMAND-IT', { board: BOARD, name: 'Pirate Puns Palace', premise: 'Everything about puns.', description: 'Arr.' });
const FALLS = move('summonDragon', 'BECAUSE-A-DRAGON-WOULD-BE-NICE', {});
const DECIDED = { moves: [STANDS, FALLS], inherited: [], orders: [], patrols: [], points: [], minutes: 'SELF MINUTES' };

const ONLY_THE_BOSS = 'Only the Boss can make a move. You can ask for one, argue for one or argue against one.';
/** Whose call this is: the one persona whose own words it holds, else the staff member its ledger row names. */
const speakerOf = (r: ChatRequest): string => {
  const held = roster.filter((p) => r.system.includes(p.selfPrompt));
  return held.length === 1 ? held[0]!.key : String(r.staff);
};
const all = (r: ChatRequest) => [r.system, ...r.messages.map((m) => m.content)].join('\n');
const isTalk = (r: ChatRequest) => r.duty === 'meeting' && r.tier === 'light';
const isClosing = (r: ChatRequest) => r.duty === 'meeting' && r.tier === 'strong' && 'post' in ((r.schema as { properties?: object }).properties ?? {});

interface Script {
  /** What the nth talk post (from 0) says of the floor. */
  readonly floor?: (n: number, speaker: string, spoken: readonly TalkTurn[]) => { floor: Floor; with: string | null };
  readonly talkFails?: (speaker: string) => boolean;
  readonly closingFails?: boolean;
  /** Left out: no ninth argument. */
  readonly rng?: (() => number) | null;
}

async function meet(s: Script = {}) {
  const d = fakeDb();
  const calls: ChatRequest[] = [];
  const spoken: TalkTurn[] = [];
  const ok = (value: unknown) => ({ value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 });
  const models = {
    async chat(r: ChatRequest) {
      calls.push(r);
      if (isTalk(r)) {
        const speaker = speakerOf(r);
        if (s.talkFails?.(speaker)) throw new Error('upstream 500 in the talk');
        const n = spoken.length;
        const floor = s.floor?.(n, speaker, spoken) ?? { floor: 'settled' as const, with: null };
        const turn: TalkTurn = { staff: speaker, body: `TALKPOST-${n}-by-${speaker}.`, ...floor };
        spoken.push(turn);
        return ok({ body: turn.body, floor: turn.floor, with: turn.with });
      }
      if (isClosing(r)) {
        if (s.closingFails) throw new Error('upstream 500 at the close');
        return ok({ post: 'CLOSING POST WORDS' });
      }
      return ok(DECIDED);
    },
    async complete(): Promise<never> { throw new Error('a meeting never calls the completion model'); },
  };
  const rng = s.rng === undefined ? () => 0.5 : s.rng;
  const extra = rng === null ? [] : [{ talk: { rng } }] as const;
  const out: any = await runMeeting(d.db as never, models as never, world(), SLOT, () => NOW, noFeed, {}, models as never, ...extra);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.applied.length, 1, 'apply_meeting was called once');
  assert.deepEqual(d.state.unknown, [], 'no new database function is called');
  const payload = d.state.applied[0]!['payload'];
  const meeting = calls.filter((c) => c.duty === 'meeting');
  return { calls: meeting, talk: meeting.filter(isTalk), decisions: meeting.filter((c) => c.tier === 'strong'), closing: meeting.filter(isClosing), payload, record: payload.record, spoken };
}

test('with everybody settled, four talk calls: the Boss, both Mods and the first member, then the decisions, then the closing call', async () => {
  const { calls, talk, decisions, closing } = await meet();
  assert.equal(talk.length, 4);
  assert.deepEqual(calls.slice(0, 4), talk, 'the talk comes first');
  // Nobody has a time they last talked, so each group goes in roster order.
  assert.deepEqual(talk.map(speakerOf), ['fangame', ...MODS, MEMBERS[0]]);
  assert.equal(closing.length, 1);
  assert.equal(decisions.at(-1), closing[0]);
  assert.equal(calls.at(-1), closing[0]);
  assert.ok(decisions.length > 1, 'the decision calls come before the closing one');
});

test('the minutes are the closing call\'s post, and the record holds the four posts in order with their choices', async () => {
  const { payload, record, spoken } = await meet();
  assert.equal(payload.minutes, 'CLOSING POST WORDS');
  assert.equal(spoken.length, 4);
  const turns = record.talk?.turns as TalkTurn[];
  assert.ok(turns, 'record.talk.turns');
  assert.deepEqual(turns.map((t) => [t.staff, t.body, t.floor, t.with]), spoken.map((t) => [t.staff, t.body, t.floor, t.with]));
});

test('the Boss\'s talk call says what is in its bank', async () => {
  const { talk } = await meet();
  assert.ok(talk.length > 0, 'there is a talk');
  assert.match(all(talk[0]!), /bank\b.{0,80}?\b7(\.37)?\b|\b7(\.37)?\b.{0,80}?\bbank/is);
});

test('no other talk call holds the words of the Boss\'s move list', async () => {
  const { talk, decisions } = await meet();
  assert.equal(talk.length, 4);
  const marks = ['The moves you may make', 'renameBoard', 'createBoard', 'mergeBoard'];
  for (const mark of marks) assert.ok(all(decisions[0]!).includes(mark), `the decision call lists ${mark}`);
  for (const call of talk.slice(1)) {
    for (const mark of marks) assert.ok(!all(call).includes(mark), `${speakerOf(call)}: ${mark}`);
  }
});

test('every talk call but the Boss\'s says that only the Boss can make a move', async () => {
  const { talk } = await meet({ floor: (n) => (n === 3 ? { floor: 'disagree', with: 'fangame' } : { floor: 'settled', with: null }) });
  assert.equal(talk.length, 5);
  for (const call of talk) assert.equal(all(call).includes(ONLY_THE_BOSS), speakerOf(call) !== 'fangame', speakerOf(call));
});

test('each talk call after the first holds the bodies of all the posts before it', async () => {
  const { talk, spoken } = await meet();
  assert.equal(talk.length, 4);
  talk.forEach((call, i) => {
    for (const before of spoken.slice(0, i)) assert.ok(all(call).includes(before.body), `call ${i}: ${before.body}`);
  });
});

test('no talk call and no closing call holds the words of a standing order', async () => {
  const { talk, decisions, closing } = await meet();
  assert.equal(talk.length, 4);
  assert.equal(closing.length, 1);
  for (const order of STANDING) assert.ok(all(decisions[0]!).includes(order), 'the decision call holds the orders');
  for (const call of [...talk, ...closing]) {
    for (const order of STANDING) assert.ok(!all(call).includes(order), `${speakerOf(call)}: ${order}`);
  }
});

test('the first decision call holds every body of the talk, in order', async () => {
  const { decisions, spoken } = await meet();
  assert.equal(spoken.length, 4);
  const text = all(decisions[0]!);
  const at = spoken.map((t) => text.indexOf(t.body));
  assert.ok(at.every((i) => i >= 0), at.join(', '));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test('a disagreement is answered by the one it is with, and no choice is shown beside a post in any later call', async () => {
  // The fourth post disagrees with the Boss; every other is settled.
  const { talk, decisions, record, calls, spoken } = await meet({ floor: (n) => (n === 3 ? { floor: 'disagree', with: 'fangame' } : { floor: 'settled', with: null }) });
  assert.equal(talk.length, 5);
  assert.equal(speakerOf(talk[4]!), 'fangame');
  assert.deepEqual([record.talk?.turns?.[3]?.floor, record.talk?.turns?.[3]?.with], ['disagree', 'fangame']);
  assert.ok(all(decisions[0]!).includes(spoken[3]!.body));
  spoken.forEach((post, i) => {
    for (const call of calls.slice(calls.indexOf(talk[i]!) + 1)) {
      for (const line of all(call).split('\n').filter((l) => l.includes(post.body))) {
        assert.doesNotMatch(line.replaceAll(/TALKPOST-\d-by-[\w-]+\./g, ''), /\b(disagree|more|settled)\b/i, line);
      }
    }
  });
});

test('where everybody wants more, the dice the meeting is given decide how long the talk runs', async () => {
  const wants = () => ({ floor: 'more' as const, with: null });
  const faded = await meet({ floor: wants, rng: () => 0.999999 });
  assert.equal(faded.talk.length, 5);
  assert.equal(faded.record.talk?.turns?.length, 5);
  const long = await meet({ floor: wants, rng: () => 0 });
  assert.equal(long.talk.length, 12);
  assert.equal(long.record.talk?.turns?.length, 12);
});

test('one persona\'s talk call failing: the others still speak, it is on the record with its error and the meeting closes ok', async () => {
  const { record, payload } = await meet({ talkFails: (who) => who === 'ontopic' });
  const speakers = ((record.talk?.turns ?? []) as TalkTurn[]).map((t) => t.staff);
  assert.deepEqual(speakers, ['fangame', 'quality-control', MEMBERS[0]]);
  const failed = record.talk?.failed as { staff: string; error: string }[];
  assert.ok(Array.isArray(failed) && failed.length > 0, JSON.stringify(record.talk));
  for (const f of failed) {
    assert.deepEqual(Object.keys(f).sort(), ['error', 'staff']);
    assert.equal(f.staff, 'ontopic');
    assert.ok(f.error.includes('upstream 500 in the talk'), f.error);
  }
  assert.equal(payload.minutes, 'CLOSING POST WORDS');
});

test('every talk call failing: the meeting closes ok and its minutes are the self part\'s', async () => {
  const { talk, payload } = await meet({ talkFails: () => true });
  assert.ok(talk.length > 0, 'the talk was tried');
  assert.equal(speakerOf(talk[0]!), 'fangame');
  assert.equal(payload.minutes, 'SELF MINUTES');
});

test('a move the repair dropped is not in the closing call, and one that stands is, by its kind\'s label and its why', async () => {
  const { closing } = await meet();
  assert.equal(closing.length, 1);
  const text = all(closing[0]!);
  assert.match(text, /renamed this board/i);
  assert.ok(text.includes('BECAUSE-THE-PUNS-DEMAND-IT'));
  assert.ok(!text.includes('BECAUSE-A-DRAGON-WOULD-BE-NICE'));
  assert.ok(!text.includes('summonDragon'));
});

test('the closing call failing: the meeting closes ok with no minutes and a note about the closing post', async () => {
  const { closing, payload, record } = await meet({ closingFails: true });
  assert.ok(closing.length >= 1, 'the closing call was made');
  assert.ok(!('minutes' in payload), String(payload.minutes));
  assert.ok((record.notes as string[]).some((n) => /closing|post/i.test(n)), JSON.stringify(record.notes));
});

test('[holds] with no ninth parameter there is no talk call, the minutes are the self part\'s and the record has no talk', async () => {
  const { talk, closing, payload, record } = await meet({ rng: null });
  assert.equal(talk.length, 0);
  assert.equal(closing.length, 0);
  assert.equal(payload.minutes, 'SELF MINUTES');
  assert.ok(!('talk' in record));
});
