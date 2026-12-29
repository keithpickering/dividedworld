// The Boss owns up (docs/plans/2026-12-29-talk-before-opus-plan.md, Task 1): a meeting is run whole, and what the deciding call is
// told is read. The database and the model are fakes passed in; nothing in the repository is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runMeeting } from './core.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';
import type { ChatRequest } from '../../../engine/system/model.ts';

const NOT_BOUND = 'Nothing the staff agreed binds you. Where you go against it, do it on purpose: your closing post will have to own it.';

const H = 3_600_000;
const DAY = 24 * H;
const NOW = Date.parse('2026-12-29T12:00:00Z');
const SLOT = '2026-12-29T09:23:00.000Z';
const BOARD = '11111111-1111-4111-8111-111111111111';
const HOT = '33333333-3333-4333-8333-333333333333';

// A fifth persona, so that two Mods and two members can hold office beside FanGaME the Boss.
const spare = { ...dividedWorld.system.roster.find((p) => p.key === 'coolguy')!, key: 'backup', name: 'BackupBot', selfPrompt: 'You are BackupBot, the spare staff member of this test.' };
const roster = [...dividedWorld.system.roster, spare];
const world = () => ({ ...dividedWorld, system: { ...dividedWorld.system, roster, feeds: [], calendar: undefined } }) as typeof dividedWorld;
const noFeed = (async () => new Response('<rss><channel></channel></rss>', { status: 200 })) as unknown as typeof fetch;
const OFFICES = { fangame: 'boss', ontopic: 'mod', 'quality-control': 'mod', coolguy: 'member', backup: 'member' };
const MODS = ['ontopic', 'quality-control'];

function fakeDb() {
  const state = { closed: false, applied: 0 };
  const db = {
    async rpc<T>(fn: string, _args: Record<string, unknown>): Promise<T> {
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
            season: { startsAt: NOW - 30 * DAY, endsAt: NOW + 60 * DAY }, boss: 'fangame', lastSlot: '2026-12-28T09:23:00.000Z', boards: [{ id: BOARD, name: 'Video Games' }],
            successors: roster.map((b) => b.key).filter((k) => k !== 'fangame'),
            mods: MODS.map((key) => ({ key, allowance: 0, granted: null, boards: [BOARD], order: null })),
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
          state.applied++;
          state.closed = true;
          return { status: 'applied', queued: 0, beats_played: [] } as T;
        default: throw new Error(`the fake database has no ${fn}`);
      }
    },
  };
  return { db, state };
}

const DECIDED = { moves: [], inherited: [], orders: [], patrols: [], points: [], minutes: 'SELF MINUTES' };
const isClosing = (r: ChatRequest) => 'post' in ((r.schema as { properties?: object }).properties ?? {});
const isTalkPost = (r: ChatRequest) => 'floor' in ((r.schema as { properties?: object }).properties ?? {});

interface Script {
  /** Whether the nth talk call (from 0) fails; no talk is asked for where `talk` is false. */
  readonly talkFails?: (n: number) => boolean;
  readonly talk?: boolean;
}

async function meet(s: Script = {}) {
  const d = fakeDb();
  const calls: ChatRequest[] = [];
  let asked = 0;
  let posted = 0;
  const ok = (value: unknown) => ({ value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 });
  const models = {
    async chat(r: ChatRequest) {
      // A call's messages are copied as they were when it was made.
      calls.push({ ...r, messages: r.messages.map((m) => ({ ...m })) });
      if (isTalkPost(r)) {
        const n = asked++;
        if (s.talkFails?.(n)) throw new Error('upstream 500 in the talk');
        posted++;
        return ok({ body: `TALKPOST-${n}.`, floor: 'settled', with: '' });
      }
      if (isClosing(r)) return ok({ post: 'CLOSING POST WORDS' });
      return ok(DECIDED);
    },
    async complete(): Promise<never> { throw new Error('a meeting never calls the completion model'); },
  };
  const extra = s.talk === false ? [] : [{ talk: { rng: () => 0.5 } }] as const;
  const out: any = await runMeeting(d.db as never, models as never, world(), SLOT, () => NOW, noFeed, {}, models as never, ...extra);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.applied, 1, 'apply_meeting was called once');
  return { calls, meeting: calls.filter((c) => c.duty === 'meeting'), posted, asked };
}

const times = (text: string) => text.split(NOT_BOUND).length - 1;
const messageOf = (r: ChatRequest) => r.messages.map((m) => m.content).join('\n');

/** The meeting's own tier: the one its first call has where no talk is asked for. */
async function ownTier() {
  const { meeting } = await meet({ talk: false });
  assert.ok(meeting.length > 0, 'the meeting makes a call');
  return meeting[0]!.tier;
}

async function firstDecision(s: Script) {
  const tier = await ownTier();
  const held = await meet(s);
  const call = held.meeting.find((c) => c.tier === tier);
  assert.ok(call && !isClosing(call), 'there is a deciding call');
  return { call, ...held };
}

test('where the staff talked, the first call on the meeting\'s own tier says once that nothing they agreed binds the Boss', async () => {
  const { call, posted } = await firstDecision({});
  assert.ok(posted > 0, 'the staff talked');
  assert.equal(times(messageOf(call)), 1, 'in its message');
  assert.equal(times(call.system), 0, 'and not again in its system text');
});

test('it says so too where one talk call failed and the others spoke', async () => {
  const { call, posted } = await firstDecision({ talkFails: (n) => n === 1 });
  assert.ok(posted > 0, 'the staff talked');
  assert.equal(times(messageOf(call)), 1);
  assert.equal(times(call.system), 0);
});

test('[holds] where no talk is asked for, no call of the meeting holds it', async () => {
  const { calls } = await meet({ talk: false });
  assert.ok(calls.length > 0);
  for (const call of calls) assert.equal(times(`${call.system}\n${messageOf(call)}`), 0, call.duty);
});

test('[holds] where a talk is asked for and every post of it fails, so that the staff did not talk, no call holds it', async () => {
  const { calls, asked, posted } = await meet({ talkFails: () => true });
  assert.ok(asked > 0, 'the talk was tried');
  assert.equal(posted, 0);
  for (const call of calls) assert.equal(times(`${call.system}\n${messageOf(call)}`), 0, call.duty);
});
