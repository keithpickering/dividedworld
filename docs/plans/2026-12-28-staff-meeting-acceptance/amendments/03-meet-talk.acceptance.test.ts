// The Boss decides alone (docs/plans/2026-12-28-staff-meeting-plan.md, Task 6): the meeting is run whole, and what the model is asked is
// read. The database and the model are fakes passed in; nothing in the repository is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runMeeting } from './core.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';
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
        // A function this meeting does not already call is refused, and noted in case the refusal is caught.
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

test('[holds] every call of the meeting is the Boss deciding: none is a talk post or a closing post, the minutes are the self part\'s and the record has no talk', async () => {
  const d = fakeDb();
  const calls: ChatRequest[] = [];
  const models = {
    async chat(r: ChatRequest) {
      calls.push(r);
      return { value: DECIDED, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete(): Promise<never> { throw new Error('a meeting never calls the completion model'); },
  };
  const out: any = await runMeeting(d.db as never, models as never, world(), SLOT, () => NOW, noFeed, {}, models as never);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.applied.length, 1, 'apply_meeting was called once');
  assert.deepEqual(d.state.unknown, [], 'no new database function is called');
  const meeting = calls.filter((c) => c.duty === 'meeting');
  assert.ok(meeting.length > 1, 'the parts were asked');
  assert.deepEqual([...new Set(meeting.map((c) => c.tier))], ['strong'], 'no talk post');
  assert.ok(meeting.every((c) => !('post' in ((c.schema as { properties?: object }).properties ?? {}))), 'no closing post of its own');
  const payload = d.state.applied[0]!['payload'];
  assert.equal(payload.minutes, 'SELF MINUTES');
  assert.ok(!('talk' in payload.record));
});
