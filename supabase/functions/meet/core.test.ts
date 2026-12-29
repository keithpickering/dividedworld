import { stockLinesOf } from '../../../engine/system/stock.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOVE_LINE_WORDS } from '../../../engine/system/prompt.ts';
import { runMeeting } from './core.ts';
import { DatabaseError, TransportError, type Db } from '../_shared/rpc.ts';
import { instance as realInstance } from '../_shared/instance.ts';
import { placeholderWorld } from '../../../instances/divided-world/system/fixtures/index.ts';
import { assertNeverAmplify, realStaff } from '../_shared/test-never-amplify.ts';
import type { Instance as WorldInstance } from '../../../engine/rules/types.ts';

const dividedWorld: WorldInstance = placeholderWorld(realInstance);
import { AnswerRejected, LedgerWriteFailed, models as modelLayer, SchemaRefused } from '../_shared/models/index.ts';
import { TransportFailure } from '../_shared/models/transport.ts';
import { DIGEST_PARTS } from '../../../engine/system/digest.ts';
import { partOf as fakePartOf } from '../../tests/e2e/meeting-fake.ts';
import { MEETING_PARTS, SUCCESSOR_RULE, movesAsk, partAsk, partRule, partSchema, successorSchema, type MeetingPartKey } from '../../../engine/system/meeting.ts';
import type { ChatRequest, CompletionRequest, ModelResult, Models } from '../../../engine/system/model.ts';
import type { Instance, ServerContent } from '../../../engine/rules/types.ts';
import type { Memory } from '../../../engine/system/memory.ts';
import type { DayRecord } from '../../../engine/system/recap.ts';

const H = 3_600_000;
const DAY = 24 * H;
const NOW = Date.parse('2026-11-01T12:00:00Z');
const SLOT = '2026-11-01T09:23:00.000Z';
const BOSS = dividedWorld.system.firstBoss;
const OTHER_BOSS = dividedWorld.system.roster.find((b) => b.key !== BOSS && !dividedWorld.system.firstStaff.includes(b.key))!.key;
const BOARD = '11111111-1111-4111-8111-111111111111';
const LINE_ASK = MOVE_LINE_WORDS;
const BOARD2 = '22222222-2222-4222-8222-222222222222';
const HOT = '33333333-3333-4333-8333-333333333333';
const ANN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const HIDDEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const HELD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const NAMES = ['Pirate Puns Palace', 'Big Bad Bowser', 'Koopa Kart Klub', 'Silly Snake Society', 'Wario Wants Waluigi', 'Tidy Turtle Tower', 'Moody Mushroom Mansion'];

const memory = (hobby = 'pro wrestling'): Memory => ({ hobby: { name: hobby, since: '2026-10-01', from: 'Ann' }, opinions: [], grudges: [], wheelhouse: [], realWorld: [], marks: [] });

function rename(i: number, extra: Record<string, unknown> = {}) {
  return {
    kind: 'renameBoard',
    params: { board: BOARD, name: NAMES[i % NAMES.length], premise: `Everything about thing number ${i}.`, description: `The Boss's words for number ${i}.` },
    demand: { kind: 'postsOnBoard', params: { board: BOARD, count: 10 } },
    go_live_at: new Date(NOW + 30 * H).toISOString(),
    expires_in_hours: 72,
    why: `Reason ${i}.`,
    ...extra,
  };
}
function answer(moves: unknown[] = [], extra: Record<string, unknown> = {}) {
  return {
    memory: { hobby: { name: 'pro wrestling', since: '2026-11-01', from: 'Ann' }, opinions: [{ character: ANN, score: 3, note: 'Cut a good promo.' }], grudges: [], wheelhouse: ['mario hacks'], realWorld: [], marks: [] },
    profile: { interests: ['wrestling'], favorites: [ANN], mood: 'smug', signature: 'It is decided.' },
    moves,
    ...extra,
  };
}

interface World {
  enabled?: boolean;
  bank?: number;
  /** The season's end, relative to NOW. */
  endsIn?: number;
  /** The slot of the last good meeting, as meeting_context() hands it over (default: the day before SLOT; null: no meeting has been ok). */
  lastSlot?: string | null;
  /** How old the season is at NOW (default 30 days). */
  seasonAge?: number;
  /** The moves the Boss inherits, as meeting_context() hands them over (absent: an older database that does not). */
  inheritanceDue?: unknown[];
  memories?: Record<string, Memory>;
  closed?: boolean;
  open?: boolean;
  failOn?: string | string[];
  /** meeting_cause_facts throws (the one read that decides whether the run holds a meeting). */
  failOnCause?: boolean;
  /** A digest part (a DIGEST_PARTS key) that fails with this error, once its own retries are spent; `'all'` fails every part. */
  failParts?: Record<string, Error> | 'all';
  publicIds?: string[];
  /** The digest's characters as digest_characters hands them over (pronouns null: no profile row). */
  digestCharacters?: unknown[];
  boss?: string;
  /** The keys meeting_context() lists as a nomination's candidates (default: the roster but the Boss). */
  successors?: string[];
  /** The Boss's standing nomination as meeting_context() hands it over (0357); absent: none stands, or an older database that does not say. */
  nomination?: { boss: string; at: number } | null;
  /** What staff_career returns for the Boss (default: it has led nothing). */
  career?: { led: unknown[]; offices: unknown[] };
  /** What staff_notes_recent returns for the Boss (default: none). */
  notes?: string[];
  /** The Mods on staff as meeting_context() lists them (0103); absent: an older database that does not. */
  mods?: { key: string; allowance: number; granted: number | null; boards: string[]; order: string | null }[];
  /** The rules in force as meeting_context() lists them (0103). */
  rules?: { board: string | null; predicate: string; param: unknown; number: number }[];
  /** The machine's slots as meeting_context() lists them (0139); absent: an older database that holds no machine. */
  machine?: unknown[];
  /** The groups as meeting_context() lists them (0131): the conferred catalog, and the characters that are capped or held. */
  groups?: { conferred: { key: string; name: string; tone: string }[]; characters: { id: string; capped: boolean; held: boolean }[] };
  /** The Boss's trophies as boss_trophies() lists them (0208), and what trophy_award_facts says stands. */
  trophies?: { key: string; name: string; belt: boolean; holder: { id: string; name: string } | null }[];
  trophyFacts?: { barred: string[]; given: string[] };
  /** What the apply says it returned from the Mods (default: nothing is said). */
  applyThrows?: boolean;
  /** What meeting_context() says of the Boss's arc (0334): the beats unlocked and not played, and the kinds held back; absent: an older database. */
  arc?: { beats: { key: string; mini: boolean; due: boolean }[]; heldBack: string[] };
  /** What meeting_context() says of the plot so far and the lead-ins live now (0448). */
  plot?: unknown;
  leadIns?: string[];
  /** What meeting_context() hands a meeting in the farewell window (0337): the season's facts. Absent or null: the meeting was not handed any. */
  handoffFacts?: unknown | null;
  /** What meeting_context() hands a new Boss (0337): its predecessor's note and facts. Absent or null: none. */
  predecessor?: unknown | null;
  /** The offices pool_context() lists, by persona key (boss, mod, member, waiting, benched); absent: none listed. */
  offices?: Record<string, string>;
  /** The requests digest_requests lists as waiting (0424); absent: none, or an older database that does not. */
  requests?: { id: number; requestAct: string; thread: string; title: string; board: string | null; boardName: string; askerName: string; staff: string; staffName: string; body: string; at: string; lapsesAt: string }[];
  /** The request threads where requests_ruled had no reply to write (no line given, no stock line set): no post, and no failure. */
  replySilent?: string[];
  /** The request threads whose reply apply_meeting could not write (requests_ruled keeps the ruling and says why, in `replyFailed`). */
  replyFails?: string[];
  /** Each persona's day as staff_day_record answers it (default: a quiet one, so no recap calls a model). */
  records?: Record<string, DayRecord>;
  /** The newest written day staff_diary answers for a persona, and the loose ends staff_loose_ends answers (default: none). */
  diaries?: Record<string, unknown[]>;
  looseEnds?: Record<string, unknown[]>;
  /** A mood staff_mood_latest answers before any recap has written one (default: none). */
  moods?: Record<string, string>;
  /** Personas that already hold a row for this meeting (a resumed run). */
  recapRows?: string[];
  /** Whether fail_meeting itself throws (the close failed too: the row stays open, and the next run resumes it). */
  closeFails?: boolean;
  /** What meeting_cause_facts answers (default: no ok meeting yet, so the run holds one for its first): the newest ok meeting's slot, the requests waiting, and the personas that defied before this run. */
  lastOk?: string | null;
  /** What site_activity answers (default: 10 posts, median day 10). */
  site?: { posts: number; medianDay: number };
  waiting?: number;
  defied?: string[];
  /** What boss_dealings answers for a persona (default: none, so no word stands) and what staff_word_answers answers for the Boss's meeting (default: no word stood). */
  dealings?: Record<string, unknown>;
  wordAnswers?: Record<string, { answer: string | null; reason: string | null }>;
  /** Fields the digest adds over the default one (0433: polls, plays, standouts and the rest), spread over it. */
  digest?: Record<string, unknown>;
  /** What pitches_left and pitch_boards answer (default: no room in the week, no boards). */
  pitchesLeft?: number;
  pitchBoards?: { slug: string; name: string }[];
}
function fakeDb(w: World = {}) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  let inFlight = 0;
  let mostInFlight = 0;
  const state = { closed: w.closed ?? false, open: w.open ?? false, applied: [] as Record<string, any>[], unheld: [] as Record<string, any>[], defied: [] as string[], failed: [] as Record<string, any>[], meeting: 7, recaps: [] as Record<string, any>[], rows: new Set<string>(w.recapRows ?? []), moods: { ...(w.moods ?? {}) } as Record<string, string> };
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      if ([w.failOn ?? []].flat().includes(fn)) throw new DatabaseError(`${fn}: the connection dropped`, '08006', 500);
      const part = DIGEST_PARTS.find((p) => p.fn === fn);
      if (part) {
        // Each part answers `{ list, named }`; one that overlaps another is counted, and the wait lets an overlap show.
        inFlight += 1;
        mostInFlight = Math.max(mostInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 1));
        inFlight -= 1;
        const failure = w.failParts === 'all' ? new DatabaseError(`${fn}: canceling statement due to statement timeout`, '57014', 500, 'canceling statement due to statement timeout') : w.failParts?.[part.key];
        if (failure) throw failure;
        const whole: Record<string, unknown> = { threads: [{ thread: HOT, title: 'Pineapple', board: 'Mario Fan Games', posts: 4, heat: 1, controversy: 0.5, length: 9 }], boards: [{ id: HOT, name: 'Mario Fan Games', premise: 'Games by fans.', posts: 4 }], standings: [], moves: [], quotes: [], bossReactions: [], excerpts: [], conversations: [], ...(w.requests ? { requests: w.requests } : {}), ...(w.digest ?? {}) };
        const list = whole[part.key];
        return { list: list === undefined ? (part.key === 'standouts' ? { days: 7, cards: [], received: [], polls: [], ballots: [], spun: [], exchanges: [] } : []) : list, named: [], ...(part.key === 'boards' ? { boardDays: 21 } : {}), ...(part.key === 'requests' && w.requests ? { requestsWaiting: w.requests.length } : {}) } as T;
      }
      switch (fn) {
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: w.enabled ?? true } as T;
        case 'begin_meeting':
          if (state.closed) return { status: 'already met', meeting: state.meeting } as T;
          if (state.open) return { status: 'resumed', meeting: state.meeting } as T;
          state.open = true;
          return { status: 'begun', meeting: state.meeting } as T;
        case 'fail_meeting':
          if (w.closeFails) throw new DatabaseError('fail_meeting: the connection dropped', '08006', 500);
          state.failed.push(args); state.closed = true; return { status: 'closed' } as T;
        // The recaps' reads and write: a quiet day unless a world says otherwise; apply_recap keeps a persona's row and the mood its profile wrote.
        case 'staff_day_done': return state.rows.has(String(args.of_staff)) as T;
        case 'staff_day_last': return null as T;
        case 'staff_day_record': return (w.records?.[String(args.of_staff)] ?? { acts: [], threads: [], crowd: { counts: { excitedPositive: 0, excitedNegative: 0, calmPositive: 0, boredNegative: 0 }, top: [] }, wrote: 0, notes: 0, answered: 0 }) as T;
        case 'boss_dealings': return (w.dealings?.[String(args.of_staff)] ?? null) as T;
        case 'staff_word_answers': return (w.wordAnswers ?? {}) as T;
        case 'meeting_cause_facts':
          if (w.failOnCause) throw new DatabaseError('meeting_cause_facts: the connection dropped', '08006', 500);
          return { lastOk: w.lastOk ?? null, waiting: w.waiting ?? 0, defied: [...(w.defied ?? []), ...state.defied] } as T;
        case 'close_unheld':
          if (state.closed) return { status: 'already closed', meeting: state.meeting } as T;
          state.unheld.push(args); state.closed = true; return { status: 'closed', meeting: state.meeting } as T;
        case 'site_activity': return (w.site ?? { posts: 10, medianDay: 10 }) as T;
        case 'staff_days_recent': return [] as T;
        case 'staff_diary': return (w.diaries?.[String(args.of_staff)] ?? []) as T;
        case 'staff_loose_ends': return (w.looseEnds?.[String(args.of_staff)] ?? []) as T;
        case 'staff_mood_latest': return (state.moods[String(args.of_staff)] ?? null) as T;
        case 'apply_recap': {
          if (state.rows.has(String(args.of_staff))) return false as T;
          state.rows.add(String(args.of_staff));
          state.recaps.push(args);
          if ((args.day as any)?.word?.answer === 'defied') state.defied.push(String(args.of_staff));
          const mood = (args.profile as { mood?: string } | null)?.mood;
          if (mood !== undefined) state.moods[String(args.of_staff)] = mood;
          return true as T;
        }
        case 'meeting_context':
          return { season: { startsAt: NOW - (w.seasonAge ?? 30 * DAY), endsAt: NOW + (w.endsIn ?? 60 * DAY) }, boss: w.boss ?? BOSS, lastSlot: w.lastSlot === undefined ? '2026-10-31T09:23:00.000Z' : w.lastSlot, boards: [{ id: BOARD, name: 'Mario Fan Games' }, { id: BOARD2, name: 'Off Topic' }], successors: w.successors ?? dividedWorld.system.roster.map((b) => b.key).filter((k) => k !== (w.boss ?? BOSS)), ...(w.inheritanceDue ? { inheritanceDue: w.inheritanceDue } : {}), ...(w.mods ? { mods: w.mods } : {}), ...(w.rules ? { rules: w.rules } : {}), ...(w.groups ? { groups: w.groups } : {}), ...(w.machine ? { machine: w.machine } : {}), ...(w.arc ? { arc: w.arc } : {}), ...(w.plot ? { plot: w.plot } : {}), ...(w.leadIns ? { leadIns: w.leadIns } : {}), ...(w.handoffFacts !== undefined ? { handoffFacts: w.handoffFacts } : {}), ...(w.predecessor !== undefined ? { predecessor: w.predecessor } : {}), ...(w.nomination !== undefined ? { nomination: w.nomination } : {}) } as T;
        case 'pool_context': return { season: null, boss: w.boss ?? BOSS, predecessor: null, offices: w.offices ?? {}, characters: {}, boards: {}, lockouts: [] } as T;
        case 'digest_characters': return (w.digestCharacters ?? [{ id: ANN, name: 'Ann the Great', staff: false, pronouns: null }]) as T;
        case 'character_groups': return (args.ids as string[]).map((id) => ({ id, group: id === ANN ? 'Trial Members' : 'Members' })) as T;
        case 'staff_notes_recent': return (w.notes ?? []) as T;
        case 'staff_career': return (w.career ?? { led: [], offices: [] }) as T;
        case 'character_faces': return {} as T;
        case 'staff_memory_latest': return (w.memories?.[String(args.staff)] ?? null) as T;
        case 'pitches_left': return (w.pitchesLeft ?? 0) as T;
        case 'pitch_boards': return (w.pitchBoards ?? []) as T;
        case 'bank_now': return (w.bank ?? 5.9) as T;
        case 'boss_trophies': return (w.trophies ?? []) as T;
        case 'trophy_award_facts': return (w.trophyFacts ?? { barred: [], given: [] }) as T;
        case 'public_characters': return (args.ids as string[]).filter((id) => (w.publicIds ?? [ANN, BOB]).includes(id)) as T;
        case 'apply_meeting':
          if (w.applyThrows) throw new DatabaseError('apply_meeting: the moves and allowances cost 9 and the bank holds 2', '23514', 400);
          if (state.closed) return { status: 'already applied' } as T;
          state.applied.push(args);
          state.closed = true;
          const pl = args.payload as any;
          return { status: 'applied', queued: (pl.moves as unknown[]).length + ((pl.bundles ?? []) as any[]).reduce((n, b) => n + b.parts.length, 0), beats_played: ((pl.bundles ?? []) as any[]).filter((b) => b.beat).map((b) => b.beat),
            ...(pl.requests ? { requests: (pl.requests as any[]).map((r) => { const q = w.requests!.find((x) => x.id === r.id)!; return { id: r.id, requestAct: q.requestAct, thread: q.thread, staff: q.staff, ruling: r.ruling, move: r.ruling === 'fulfill' ? 9 : null, reason: null, postAct: (w.replyFails ?? []).includes(q.thread) || (w.replySilent ?? []).includes(q.thread) ? null : `reply-${r.id}`, replyFailed: (w.replyFails ?? []).includes(q.thread) ? 'the Boss is locked out of this thread' : null }; }) } : {}) } as T;
        case 'write_staff_act':
        case 'record_staff_call':
          throw new Error(`${fn}: the meeting writes no reply itself; requests_ruled does, in apply_meeting's transaction`);
        default: throw new Error(`the fake database has no ${fn}`);
      }
    },
  };
  return { db, calls, state, count: (fn: string) => calls.filter((c) => c.fn === fn).length, mostInFlight: () => mostInFlight };
}

function fakeModels(reply: unknown | ((r: ChatRequest) => unknown), completion: string | Error | ((r: CompletionRequest) => string) = 'a very fine board indeed') {
  const chats: ChatRequest[] = [];
  const completions: CompletionRequest[] = [];
  const result = <T,>(value: T): ModelResult<T> => ({ value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 });
  const models: Models = {
    async chat(r) {
      chats.push(r);
      const out = typeof reply === 'function' ? (reply as (r: ChatRequest) => unknown)(r) : reply;
      if (out instanceof Error) throw out;
      return result(out);
    },
    async complete(r) {
      completions.push(r);
      if (completion instanceof Error) throw completion;
      return result(typeof completion === 'function' ? completion(r) : completion);
    },
  };
  return { models, chats, completions };
}

/** The outcome as a loose record: each test reads the fields of the status it expects. */
const run = (...a: Parameters<typeof runMeeting>): Promise<any> => runMeeting(...a);
const noFeeds = (async () => { throw new Error('no network in this test'); }) as unknown as typeof fetch;
const quiet: Instance = { ...dividedWorld, system: { ...dividedWorld.system, feeds: [] } };
const clock = () => NOW;

test('a disabled System writes an off meeting and calls no model', async () => {
  const d = fakeDb({ enabled: false });
  const m = fakeModels(answer());
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'off');
  assert.equal(m.chats.length, 0);
  assert.equal(m.completions.length, 0);
  assert.deepEqual(d.state.failed.map((f) => [f.meeting, f.outcome]), [[7, 'off']], 'the row is opened and closed off');
  assert.equal(d.count('apply_meeting'), 0);
  assert.equal(d.calls.filter((c) => c.fn.startsWith('digest_')).length, 0, 'nothing is read for a meeting that does not happen');
});

test('seven moves with a bank of five and nine tenths queue five, and the trim is recorded', async () => {
  const d = fakeDb({ bank: 5.9 });
  const m = fakeModels(answer([0, 1, 2, 3, 4, 5, 6].map((i) => rename(i))));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const payload = d.state.applied[0]!.payload;
  assert.deepEqual(payload.moves.map((x: any) => x.params.name), NAMES.slice(0, 5), 'the first five, in order: the last are cut');
  assert.ok(out.trims.some((t: any) => t.path === 'moves' && t.predicate === 'atMost(5)' && t.before === 7 && t.after === 5), JSON.stringify(out.trims));
  assert.ok(payload.record.trims.some((t: any) => t.predicate === 'atMost(5)'), 'the row the meeting closes with carries the trims');
  assert.equal(m.completions.length, 0, 'a meeting never calls the completion model');
  assert.equal(payload.moves.length, 5);
  assert.equal(payload.boss, BOSS);
  assert.deepEqual([payload.weekly_moves, payload.bank_cap], [5, 10], 'the reign\'s numbers: the database debits from the bank it computes itself');
});

test('the window starts at the last good meeting, at most seven days back, and never before the season', async () => {
  const sinceOf = async (w: World): Promise<string> => {
    const d = fakeDb(w);
    await run(d.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds);
    return d.calls.find((c) => c.fn === DIGEST_PARTS[0]!.fn)!.args.since as string;
  };
  const slotAt = Date.parse(SLOT);
  // The context's lastSlot is the last meeting that was ok (0465), so after a failed meeting it is the slot before it: three days back here.
  assert.equal(await sinceOf({ lastSlot: '2026-10-29T09:23:00.000Z' }), '2026-10-29T09:23:00.000Z', 'after a failed meeting the window starts at the last good slot');
  assert.equal(await sinceOf({ lastSlot: new Date(slotAt - 10 * DAY).toISOString() }), new Date(slotAt - 7 * DAY).toISOString(), 'after ten days without a good meeting it is seven days back');
  assert.equal(await sinceOf({ lastSlot: new Date(slotAt - 10 * DAY).toISOString(), seasonAge: 2 * DAY + 3 * H }), new Date(NOW - 2 * DAY - 3 * H).toISOString(), 'a season younger than that starts at the season');
  assert.equal(await sinceOf({ lastSlot: null }), new Date(slotAt - DAY).toISOString(), 'the first meeting of an old season reads a day back, as it did');
  assert.equal(await sinceOf({ lastSlot: null, seasonAge: 5 * H }), new Date(NOW - 5 * H).toISOString(), 'the first meeting of a young season starts at the season');
  assert.equal(await sinceOf({ lastSlot: new Date(slotAt - 10_000).toISOString() }), new Date(slotAt - 60_000).toISOString(), 'a window is never shorter than a minute');
});

test('the call is a strong-tier meeting call for the Boss, naming the meeting, with a schema and rules', async () => {
  const d = fakeDb();
  const m = fakeModels(answer());
  await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const r = m.chats[0]!;
  assert.equal(r.duty, 'meeting');
  assert.equal(r.tier, 'strong');
  assert.equal(r.staff, BOSS);
  assert.equal(r.meeting, 7, 'the ledger row names the meeting, which was opened before the call');
  assert.ok(r.rules && r.schema);
  assert.match(r.system, /Phase: reign/);
  assert.match(r.system, /make 5 moves/);
  assert.match(r.system, /Pointless Post Palace/, 'the name style, in the instance\'s own words');
  assert.match(r.messages[0]!.content, new RegExp(BOARD), 'the model is given the ids it may name');
  assert.match(r.messages[0]!.content, /Pineapple/);
  assert.match(r.messages[0]!.content, /Mario Fan Games \(Games by fans\.\): 4 posts in 21 days\./);
  assert.ok(d.calls.findIndex((c) => c.fn === 'begin_meeting') < d.calls.findIndex((c) => c.fn === DIGEST_PARTS[0]!.fn));
  for (const part of DIGEST_PARTS) {
    const call = d.calls.find((c) => c.fn === part.fn)!;
    assert.equal(call.args.since, '2026-10-31T09:23:00.000Z', `${part.fn}: the window starts where the last meeting's ended`);
    assert.equal(call.args.until, SLOT);
  }
});

test('every character the model is shown carries its pronouns, a character with no profile row takes the instance default, and the Boss is told its own', async () => {
  const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
  const d = fakeDb({ digestCharacters: [{ id: ANN, name: 'Ann the Great', staff: false, pronouns: she }, { id: BOB, name: 'Bob the Bare', staff: false, pronouns: null }] });
  const m = fakeModels(answer([rename(0)]));
  await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const sent = m.chats[0]!.messages[0]!.content;
  assert.ok(sent.includes(`- Ann the Great (she/her) (Trial Members): ${ANN}`), 'the ids list, the group after the set');
  const def = dividedWorld.settings.pronouns;
  const label = def.object === def.subject ? `${def.subject}/${def.determiner}` : `${def.subject}/${def.object}`;
  assert.ok(sent.includes(`- Bob the Bare (${label}) (Members): ${BOB}`), 'no profile row: the instance default');
  assert.match(m.chats[0]!.system, /Your pronouns are \w+\/\w+ \(/, 'the Boss is told its own');
});

test('the Boss\'s own pronouns: its file\'s, else settings.pronouns (a database without one is refused, so the it-set is learnMod\'s)', async () => {
  const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
  const told = async (own: unknown, instanceDefault: unknown) => {
    const inst = { ...quiet, settings: { ...quiet.settings, pronouns: instanceDefault }, system: { ...quiet.system, roster: quiet.system.roster.map((p) => (p.key === BOSS ? { ...p, pronouns: own } : p)) } } as unknown as Instance;
    const m = fakeModels(answer([rename(0)]));
    await run(fakeDb().db, m.models, inst, SLOT, clock, noFeeds);
    return m.chats[0]!.system;
  };
  assert.match(await told(undefined, she), /Your pronouns are she\/her \(she, her, her, hers, herself\)\./, 'settings.pronouns when the file names none');
  assert.match(await told({ ...she, subject: 'xe', object: 'xem', determiner: 'xyr', possessive: 'xyrs', reflexive: 'xemself' }, she), /Your pronouns are xe\/xem/, 'its file\'s first');
});

test('a rename whose name fails the style is dropped, not rewritten', async () => {
  const d = fakeDb();
  const m = fakeModels(answer([rename(0, { params: { board: BOARD, name: 'General Discussion', premise: 'Talk.' } }), rename(1)]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const names = d.state.applied[0]!.payload.moves.map((x: any) => x.params.name);
  assert.deepEqual(names, [NAMES[1]]);
  assert.ok(out.trims.some((t: any) => t.path === 'moves[0].params.name' && t.predicate === 'nameStyle'), JSON.stringify(out.trims));
  assert.equal(m.completions.length, 0, 'a meeting never calls the completion model');
});

test('a name past boardNameMaxLength, a board that is not a board, a kind or demand outside the catalogs, and a reaction threshold at the cap are each dropped and recorded', async () => {
  const d = fakeDb();
  const long = `Pirate Puns ${'P'.repeat(80)}`;
  const m = fakeModels(answer([
    rename(0, { params: { board: BOARD, name: long, premise: 'x' } }),
    rename(1, { params: { board: HOT, name: NAMES[1], premise: 'x' } }),
    rename(2, { kind: 'banEveryone' }),
    rename(3, { demand: { kind: 'dance', params: {} } }),
    rename(4, { demand: { kind: 'quadrantOnBoard', params: { board: BOARD, quadrant: 'excitedPositive', count: 3 } } }),
    rename(5),
  ]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.deepEqual(d.state.applied[0]!.payload.moves.map((x: any) => x.params.name), [NAMES[5]]);
  const said = (path: string, predicate: RegExp) => assert.ok(out.trims.some((t: any) => t.path.startsWith(path) && predicate.test(t.predicate)), `${path}: ${JSON.stringify(out.trims)}`);
  said('moves[0].params.name', /atMost\(60\)/);
  said('moves[1].params.board', /isBoard/);
  said('moves[2].kind', /oneOf/);
  said('moves[3]', /oneOf/);
  said('moves[4]', /atLeast\(4\)/);
});

test('a structural move asked to go live in an hour is queued at the hold', async () => {
  const d = fakeDb();
  const m = fakeModels(answer([rename(0, { go_live_at: new Date(NOW + H).toISOString() })]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const move = d.state.applied[0]!.payload.moves[0];
  assert.equal(Date.parse(move.go_live_at), NOW + 24 * H);
  assert.ok(out.trims.some((t: any) => t.path === 'moves[0].go_live_at' && /hold/.test(t.predicate) && t.before === NOW + H && t.after === NOW + 24 * H), JSON.stringify(out.trims));
});

test('go-live times are clamped into the next day and expiries into the settings\' bounds', async () => {
  const d = fakeDb();
  const m = fakeModels(answer([
    rename(0, { go_live_at: new Date(NOW + 9 * DAY).toISOString(), expires_in_hours: 3 }),
    rename(1, { go_live_at: 'sometime soon', expires_in_hours: 99999 }),
  ]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const [a, b] = d.state.applied[0]!.payload.moves;
  assert.equal(Date.parse(a.go_live_at), NOW + 24 * H, 'a day at most');
  assert.equal(a.expires_in_hours, 24, 'the least hours any move lasts');
  assert.equal(Date.parse(b.go_live_at), NOW + 24 * H, 'a time that is not one is now, then held');
  assert.equal(b.expires_in_hours, 28 * 24, 'the reign\'s longest');
  assert.ok(out.trims.some((t: any) => t.path === 'moves[0].go_live_at' && /between/.test(t.predicate)));
  assert.ok(out.trims.some((t: any) => t.path === 'moves[0].expires_in_hours' && t.after === 24));
  assert.ok(out.trims.some((t: any) => t.path === 'moves[1].expires_in_hours' && t.after === 672));
});

test('a rename answered with a description keeps it word for word, and no completion is called', async () => {
  const d = fakeDb();
  const words = '  Where the pirates park their puns.\nA second line, kept too.  ';
  const m = fakeModels(answer([rename(0, { params: { board: BOARD, name: NAMES[0], premise: 'Pirates.', description: words } })]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok');
  assert.equal(d.state.applied[0]!.payload.moves[0].params.description, words);
  assert.equal(m.completions.length, 0);
  assert.ok(!out.notes.some((n: string) => /description/i.test(n)), 'no stock line stood in');
});

test('a description over 2000 is trimmed to 2000 and the trim is recorded', async () => {
  const d = fakeDb();
  const m = fakeModels(answer([rename(0, { params: { board: BOARD, name: NAMES[0], premise: 'Pirates.', description: 'w'.repeat(2500) } })]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok');
  assert.equal(d.state.applied[0]!.payload.moves[0].params.description, 'w'.repeat(2000));
  assert.ok(out.trims.some((t: any) => t.path === 'moves[0].params.description' && t.predicate === 'maxLength(2000)' && t.before === 2500 && t.after === 2000), JSON.stringify(out.trims));
});

test('a rename with an empty or missing description takes the stock line, with a note, and the move is kept', async () => {
  for (const description of ['', '   ', undefined]) {
    const d = fakeDb();
    const params: Record<string, unknown> = { board: BOARD, name: NAMES[0], premise: 'Pirates.' };
    if (description !== undefined) params['description'] = description;
    const m = fakeModels(answer([rename(0, { params })]));
    const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
    assert.equal(out.status, 'ok');
    const got = d.state.applied[0]!.payload.moves[0].params.description as string;
    const stock = stockLinesOf(dividedWorld.system, BOSS, 'boardDescription').map((l) => l.replaceAll('{board}', NAMES[0]!));
    assert.ok(stock.includes(got), `${JSON.stringify(description)}: ${got}`);
    assert.ok(out.notes.some((n: string) => /description/i.test(n)), 'the result says the stock line stood in');
    assert.equal(m.completions.length, 0);
  }
});

test('a model failure closes the meeting failed and writes nothing else', async () => {
  for (const [err, outcome] of [[new Error('upstream 500'), 'failed'], [new AnswerRejected('the answer failed required at moves', 'required'), 'rejected']] as const) {
    const d = fakeDb();
    const m = fakeModels(err);
    const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
    assert.equal(out.status, outcome);
    assert.equal(d.count('apply_meeting'), 0, 'memory, profile, moves and bank are unchanged');
    assert.deepEqual(d.state.failed.map((f) => [f.outcome, /./.test(f.error)]), [[outcome, true]]);
    assert.match(d.state.failed[0]!.error, new RegExp(err.message));
  }
});

test('an answer the repair cannot save closes the meeting rejected', async () => {
  const d = fakeDb();
  const m = fakeModels({ ...answer(), moves: 'I forget' });
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'rejected');
  assert.equal(d.count('apply_meeting'), 0);
  assert.match(d.state.failed[0]!.error, /moves/);
});

test('a merged answer the repair rejects closes the meeting rejected with each part\'s outcome on the record', async () => {
  const d = fakeDb();
  const m = fakeModels({ ...answer(), moves: 'I forget' });
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'rejected');
  const record = d.state.failed[0]!.record;
  assert.ok(Array.isArray(record.parts) && record.parts.length === MEETING_PARTS.length, JSON.stringify(record));
  assert.ok(record.parts.every((p: any) => p.outcome === 'ok'), JSON.stringify(record.parts));
});

test('a database error is thrown, not swallowed, and so is an unrecorded model call', async () => {
  const d = fakeDb({ failOn: 'digest_characters' });
  await assert.rejects(run(d.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds), /connection dropped/);
  const e = fakeDb();
  await assert.rejects(run(e.db, fakeModels(new LedgerWriteFailed('the ledger is down')).models, quiet, SLOT, clock, noFeeds), /ledger is down/);
  const f = fakeDb({ failOn: 'apply_meeting' });
  await assert.rejects(run(f.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds), /connection dropped/);
});

test('a meeting that throws after it begins closes its row failed with the real error, and the error is still thrown', async () => {
  const d = fakeDb({ failOn: 'digest_characters' });
  await assert.rejects(run(d.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds), /connection dropped/);
  assert.deepEqual(d.state.failed.map((f) => [f.meeting, f.outcome]), [[7, 'failed']]);
  assert.match(d.state.failed[0]!.error, /digest_characters: the connection dropped/);
  const e = fakeDb();
  await assert.rejects(run(e.db, fakeModels(new LedgerWriteFailed('the ledger is down')).models, quiet, SLOT, clock, noFeeds), /ledger is down/);
  assert.match(e.state.failed[0]!.error, /ledger is down/);
  const f = fakeDb({ failOn: 'apply_meeting' });
  await assert.rejects(run(f.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds), /connection dropped/);
  assert.match(f.state.failed[0]!.error, /apply_meeting/);
});

test('a meeting_cause_facts error closes the row failed with the real error, and the error is still thrown', async () => {
  const d = fakeDb({ failOnCause: true });
  await assert.rejects(run(d.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds), /meeting_cause_facts: the connection dropped/);
  assert.deepEqual(d.state.failed.map((f) => [f.meeting, f.outcome]), [[7, 'failed']]);
  assert.match(d.state.failed[0]!.error, /meeting_cause_facts: the connection dropped/);
  assert.equal(d.count('close_unheld'), 0, 'and it is not closed as a meeting without a cause');
});

test('the site\'s posts are counted per day of the window: 40 over two days against a median of 10 is pivotal, 20 over two days is not', async () => {
  // The window is the two days since the last good meeting; the factor is 2, so a day is pivotal at 20 posts a day.
  const world = { lastSlot: new Date(Date.parse(SLOT) - 2 * DAY).toISOString(), lastOk: new Date(Date.parse(SLOT) - 2 * DAY).toISOString() };
  const spike = fakeDb({ ...world, site: { posts: 40, medianDay: 10 } });
  const held = await run(spike.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds);
  assert.notEqual(held.status, 'none', 'a spike holds the meeting');
  assert.equal(spike.state.unheld.length, 0);
  const calm = fakeDb({ ...world, site: { posts: 20, medianDay: 10 } });
  const out = await run(calm.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'none', '10 posts a day is the median day, not a spike');
  assert.equal(calm.state.unheld.length, 1);
});

test('a run reads the site\'s activity once, for the recaps and the cause both, over the meeting\'s own window', async () => {
  const d = fakeDb({ records: Object.fromEntries(dividedWorld.system.roster.map((p) => [p.key, { acts: [], threads: [], crowd: { counts: { excitedPositive: 3, excitedNegative: 0, calmPositive: 0, boredNegative: 0 }, top: [] }, wrote: 2, notes: 0, answered: 0 }])), offices: Object.fromEntries(dividedWorld.system.roster.map((p) => [p.key, 'member'])) });
  await run(d.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds);
  assert.ok(d.count('staff_day_record') > 0, 'a persona was not quiet, so the recaps wanted the site');
  assert.equal(d.count('site_activity'), 1);
  assert.equal(d.calls.find((c) => c.fn === 'site_activity')!.args.since, '2026-10-31T09:23:00.000Z');
});

const TIMEOUT = () => new DatabaseError('digest_excerpts: canceling statement due to statement timeout', '57014', 500, 'canceling statement due to statement timeout');

test('26 Nov: a digest part that times out is left out, the meeting goes on and says so to the model and on its record', async () => {
  const d = fakeDb({ failParts: { excerpts: TIMEOUT() } });
  const m = fakeModels(answer([rename(0)]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.applied.length, 1, 'its moves and points are applied');
  assert.equal(d.state.applied[0]!.payload.moves.length, 1);
  assert.equal(d.state.failed.length, 0);
  const prompt = m.chats[0]!.messages[0]!.content;
  assert.match(prompt, /These parts of the board could not be read today: the top posts\. Do not take them as empty\./);
  assert.match(prompt, /Pineapple/, 'the parts that were read are shown');
  assert.deepEqual(d.state.applied[0]!.payload.record.digest, { missing: [{ part: 'excerpts', error: 'digest_excerpts: canceling statement due to statement timeout', code: '57014' }] });
  assert.equal(d.count('digest_excerpts'), 1, 'a part that fails is skipped, not retried');
  const clean = fakeDb();
  const cm = fakeModels(answer([rename(0)]));
  await run(clean.db, cm.models, quiet, SLOT, clock, noFeeds);
  assert.doesNotMatch(cm.chats[0]!.messages[0]!.content, /could not be read today/);
  assert.deepEqual(clean.state.applied[0]!.payload.record.digest, { missing: [] });
});

test('a transport failure leaves a part out as a database error does, and any other error is thrown and closes the meeting', async () => {
  const t = fakeDb({ failParts: { moves: new TransportError('fetch failed') } });
  const out = await run(t.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok');
  assert.deepEqual(t.state.applied[0]!.payload.record.digest.missing.map((x: any) => x.part), ['moves']);
  const bug = fakeDb({ failParts: { moves: new TypeError('x is not a function') } });
  await assert.rejects(run(bug.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds), /x is not a function/);
  assert.deepEqual(bug.state.failed.map((f) => f.outcome), ['failed']);
});

test('a database error\'s details (which can carry a row\'s values) never reach the meeting record', async () => {
  const SENTINEL = 'SECRET-ROW-VALUE-7731';
  const d = fakeDb({ failParts: { excerpts: new DatabaseError(`digest_excerpts: boom (Key (owner)=(${SENTINEL}))`, '23505', 500, 'boom') } });
  const out = await run(d.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok');
  const record = d.state.applied[0]!.payload.record;
  assert.doesNotMatch(JSON.stringify(record), new RegExp(SENTINEL));
  assert.deepEqual(record.digest.missing, [{ part: 'excerpts', error: 'digest_excerpts: boom', code: '23505' }]);
});

test('the standouts part answers an object of lists, which is readable, and the digest carries it', async () => {
  // digest_standouts_list answers `list: { days, cards, received, polls, ballots, spun, exchanges }` (the shape system_digest's `standouts` always had), not an array: every other part's list is one.
  const standouts = { days: 7, cards: [{ character: HOT, name: 'Ann', count: 2 }], received: [], polls: [], ballots: [], spun: [], exchanges: [] };
  const d = fakeDb({ digest: { standouts } });
  const out = await run(d.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok');
  assert.deepEqual(d.state.applied[0]!.payload.record.digest, { missing: [] });
});

test('a part that answers null, a non-object, an array or an object with no list is left out as unreadable, not thrown as a TypeError', async () => {
  for (const bad of [null, 'text', 7, [], {}, { list: 'x' }]) {
    const d = fakeDb();
    const base = d.db.rpc.bind(d.db);
    d.db.rpc = (async (fn: string, args: Record<string, unknown>) => (fn === 'digest_quotes' ? bad : base(fn, args))) as typeof d.db.rpc;
    const out = await run(d.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds);
    assert.equal(out.status, 'ok', JSON.stringify(bad));
    assert.deepEqual(d.state.applied[0]!.payload.record.digest, { missing: [{ part: 'quotes', error: 'digest_quotes: an unreadable answer' }] });
  }
});

test('once the digest read was attempted, every close carries digest.missing, empty when nothing was missing', async () => {
  const a = fakeDb({ failOn: 'apply_meeting' });
  await assert.rejects(run(a.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds), /connection dropped/);
  assert.deepEqual(a.state.failed[0]!.record.digest, { missing: [] });
  const b = fakeDb({ failOn: 'staff_memory_latest' });
  await assert.rejects(run(b.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds), /connection dropped/);
  assert.deepEqual(b.state.failed[0]!.record.digest, { missing: [] });
});

test('every part failing fails the meeting with the plain error, and the record keeps each part\'s error', async () => {
  const d = fakeDb({ failParts: 'all' });
  const m = fakeModels(answer());
  await assert.rejects(run(d.db, m.models, quiet, SLOT, clock, noFeeds), /the digest could not be read: every part failed/);
  assert.equal(m.chats.length, 0);
  assert.equal(d.count('digest_characters'), 0, 'nothing is left to name');
  assert.equal(d.state.failed.length, 1);
  assert.equal(d.state.failed[0]!.error, 'the digest could not be read: every part failed');
  assert.deepEqual(d.state.failed[0]!.record.digest.missing.map((x: any) => x.part), DIGEST_PARTS.map((p) => p.key));
});

test('a digest_characters failure after missing parts closes the row with those parts, not with none', async () => {
  const d = fakeDb({ failParts: { excerpts: TIMEOUT() }, failOn: 'digest_characters' });
  await assert.rejects(run(d.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds), /digest_characters/);
  assert.deepEqual(d.state.failed[0]!.record.digest.missing.map((x: any) => x.part), ['excerpts']);
});

test('a ten-day-old last meeting is told as ten days ago, with the seven-day cap named', async () => {
  const d = fakeDb({ lastSlot: new Date(Date.parse(SLOT) - 10 * DAY).toISOString() });
  const m = fakeModels(answer());
  await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const prompt = m.chats[0]!.messages[0]!.content;
  assert.match(prompt, /Your last meeting was 10 days ago; the meetings since did not happen\. This digest covers only the last 7 days\./);
});

test('the parts are read one at a time, in the digest\'s order, then the characters they name', async () => {
  const d = fakeDb();
  await run(d.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds);
  assert.deepEqual(d.calls.filter((c) => c.fn.startsWith('digest_')).map((c) => c.fn), [...DIGEST_PARTS.map((p) => p.fn), 'digest_characters']);
  assert.equal(d.mostInFlight(), 1, 'at most one part is in flight');
});

test('a part names the characters it holds, and digest_characters is asked for the union of them, once', async () => {
  const d = fakeDb();
  const base = d.db.rpc.bind(d.db);
  d.db.rpc = (async (fn: string, args: Record<string, unknown>) => {
    const got: any = await base(fn, args);
    if (fn === 'digest_standings') return { ...got, named: [ANN, BOB] };
    if (fn === 'digest_quotes') return { ...got, named: [BOB, HIDDEN] };
    return got;
  }) as Db['rpc'];
  await run(d.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds);
  const asked = d.calls.filter((c) => c.fn === 'digest_characters');
  assert.equal(asked.length, 1);
  assert.deepEqual([...asked[0]!.args.ids].sort(), [ANN, BOB, HIDDEN].sort());
});

test('a thread only the missing threads part held is repaired as an unknown id', async () => {
  const move = rename(0, { kind: 'moveThread', params: { thread: HOT, board: BOARD2, into: '', name: '', premise: '' }, demand: undefined, expires_in_hours: 0, why: 'It belongs there.' });
  const whole = fakeDb();
  const wo = await run(whole.db, fakeModels(answer([move])).models, quiet, SLOT, clock, noFeeds);
  assert.equal(wo.status, 'ok', JSON.stringify(wo));
  assert.equal(whole.state.applied[0]!.payload.moves.length, 1, 'with the threads read, the thread may be named');
  const d = fakeDb({ failParts: { threads: TIMEOUT() } });
  const out = await run(d.db, fakeModels(answer([move])).models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.applied[0]!.payload.moves.length, 0);
  assert.ok(out.trims.some((t: any) => t.path === 'moves[0].params.thread' && t.predicate === 'isThread'), JSON.stringify(out.trims));
});

test('if closing the row fails too, the original error is the one thrown', async () => {
  const d = fakeDb({ failOn: ['digest_characters', 'fail_meeting'] });
  await assert.rejects(run(d.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds), /digest_characters: the connection dropped/);
  assert.equal(d.count('fail_meeting'), 1, 'the close was attempted');
});

test('a successor named before the meltdown\'s last week is dropped and recorded; in it, a roster Boss other than the outgoing one stands', async () => {
  const early = fakeDb({ endsIn: 60 * DAY });
  const eo = await run(early.db, fakeModels(answer([], { successor: { boss: OTHER_BOSS, why: 'I am bored of me.' } })).models, quiet, SLOT, clock, noFeeds);
  assert.equal(eo.successor, null);
  assert.ok(eo.trims.some((t: any) => t.path === 'successor' && t.predicate === 'inMeltdownLastWeek'), JSON.stringify(eo.trims));
  assert.equal(early.state.applied[0]!.payload.record.successor ?? null, null);

  const meltdownButEarly = fakeDb({ endsIn: 10 * DAY });
  const mo = await run(meltdownButEarly.db, fakeModels(answer([], { successor: { boss: OTHER_BOSS, why: 'x' } })).models, quiet, SLOT, clock, noFeeds);
  assert.equal(mo.successor, null, 'in the meltdown, but not yet its last week');

  const late = fakeDb({ endsIn: 3 * DAY });
  const lm = fakeModels(answer([], { successor: { boss: OTHER_BOSS, why: 'Time for a change.' } }));
  const lo = await run(late.db, lm.models, quiet, SLOT, clock, noFeeds);
  assert.deepEqual(lo.successor, { boss: OTHER_BOSS, why: 'Time for a change.' });
  assert.match(lm.chats[0]!.system, /name your successor/, 'the prompt offers it only now');
  assert.match(lm.chats[0]!.system, /Phase: meltdown/);

  for (const boss of [BOSS, 'nobody-we-know']) {
    const x = fakeDb({ endsIn: 3 * DAY });
    const xo = await run(x.db, fakeModels(answer([], { successor: { boss, why: 'x' } })).models, quiet, SLOT, clock, noFeeds);
    assert.equal(xo.successor, null, boss);
    assert.ok(xo.trims.some((t: any) => t.path === 'successor.boss'), boss);
  }
});

test('the first message ends with the ask for what this meeting offers, and is the same in all four calls', async () => {
  const act = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const due = [{ act, kind: 'renameBoard', params: { board: BOARD, name: 'Pie Place', premise: 'Pie.' }, landedAt: '2026-10-20T09:00:00.000Z', expiresAt: null, by: 'The Old Boss', boardName: 'Mario Fan Games' }];
  for (const [world, text, bundle] of [
    [{ inheritanceDue: due }, 'Hold your meeting. This first turn is your moves: answer moves and inherited. ' + LINE_ASK, false],
    [{ endsIn: 3 * DAY }, 'Hold your meeting. This first turn is your moves: answer moves. ' + LINE_ASK, true],
    [{ endsIn: 3 * DAY, inheritanceDue: due }, 'Hold your meeting. This first turn is your moves: answer moves and inherited. ' + LINE_ASK, true],
  ] as const) {
    const m = fakeModels(answer([]));
    await run(fakeDb(world).db, m.models, quiet, SLOT, clock, noFeeds);
    assert.equal(m.chats.length, 4);
    assert.ok(m.chats[0]!.messages[0]!.content.endsWith(`\n${text}`), text);
    for (const c of m.chats) assert.deepEqual(c.messages[0], m.chats[0]!.messages[0], 'the first message is the same in every call');
    assert.equal(m.chats[1]!.messages.at(-1)!.content, partAsk('bundle', { successor: bundle }), 'the bundle turn asks for the successor only where one may be named');
    assert.equal(m.chats[1]!.messages.at(-1)!.content.includes('successor'), bundle);
  }
});

test('a standing nomination from the database is told in the prompt and, named again, is dropped as no new nominee; naming another stands', async () => {
  const since = NOW - DAY;
  const named = dividedWorld.system.roster.find((b) => b.key === OTHER_BOSS)!;
  const day = new Date(since).toISOString().slice(0, 10);
  const world = { endsIn: 3 * DAY, nomination: { boss: OTHER_BOSS, at: since } };
  const again = fakeModels(answer([], { successor: { boss: OTHER_BOSS, why: 'Again.' } }));
  const ao = await run(fakeDb(world).db, again.models, quiet, SLOT, clock, noFeeds);
  assert.match(again.chats[0]!.system, new RegExp(`You named ${named.name.replace(/[.*+?^${'$'}{}()|[\]\\]/g, '\\$&')} on ${day}\\. That stands unless you name someone else`));
  assert.ok(!again.chats[0]!.system.includes('If you want, name your successor'));
  assert.equal(ao.successor, null);
  assert.ok(ao.trims.some((t: any) => t.path === 'successor.boss' && t.predicate === 'newNominee'), JSON.stringify(ao.trims));
  const other = dividedWorld.system.roster.find((b) => b.key !== BOSS && b.key !== OTHER_BOSS)!.key;
  const so = await run(fakeDb(world).db, fakeModels(answer([], { successor: { boss: other, why: 'Changed my mind.' } })).models, quiet, SLOT, clock, noFeeds);
  assert.deepEqual(so.successor, { boss: other, why: 'Changed my mind.' });
  // A nomination naming a key the roster does not know is not told, and is not a reason to drop anything.
  const unknown = fakeModels(answer([], { successor: { boss: OTHER_BOSS, why: 'x' } }));
  const uo = await run(fakeDb({ endsIn: 3 * DAY, nomination: { boss: 'not-on-the-roster', at: since } }).db, unknown.models, quiet, SLOT, clock, noFeeds);
  assert.ok(!unknown.chats[0]!.system.includes('You named'));
  assert.deepEqual(uo.successor, { boss: OTHER_BOSS, why: 'x' });
});

test('who a successor may be is the database\'s list, not the roster minus the first staff', async () => {
  const [staffKey] = dividedWorld.system.firstStaff;
  // A persona on staff from the start may be named: the Boss may come from any office.
  const onStaff = fakeDb({ endsIn: 3 * DAY });
  const so = await run(onStaff.db, fakeModels(answer([], { successor: { boss: staffKey!, why: 'x' } })).models, quiet, SLOT, clock, noFeeds);
  assert.deepEqual(so.successor, { boss: staffKey, why: 'x' });
  // One the database leaves out (benched) is refused, and is not offered in the prompt.
  const benched = fakeDb({ endsIn: 3 * DAY, successors: [OTHER_BOSS] });
  const bm = fakeModels(answer([], { successor: { boss: staffKey!, why: 'x' } }));
  const bo = await run(benched.db, bm.models, quiet, SLOT, clock, noFeeds);
  assert.equal(bo.successor, null);
  assert.ok(bo.trims.some((t: any) => t.path === 'successor.boss' && t.predicate === 'rosterBoss'), JSON.stringify(bo.trims));
  assert.ok(!bm.chats[0]!.system.includes(`${staffKey} (`), 'a persona the database leaves out is not offered');
});

test('inheritance answers are repaired and carried, not acted on', async () => {
  const d = fakeDb();
  const act = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const out = await run(d.db, fakeModels(answer([], { inherited: [{ move_act: act, decision: 'keep' }, { move_act: act, decision: 'end' }, { move_act: 'not-an-id', decision: 'end' }] })).models, quiet, SLOT, clock, noFeeds);
  assert.deepEqual(out.inherited, [{ move_act: act, decision: 'keep' }]);
  assert.equal(out.trims.filter((t: any) => t.path.startsWith('inherited[')).length, 2);
});

test('the moves a new Boss inherits are shown in plain words, and its keep and end answers reach the database; an answer naming a move it was not shown is dropped', async () => {
  const kept = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const ended = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const unseen = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const due = [
    { act: kept, kind: 'renameBoard', params: { board: BOARD, name: 'Pirate Puns Palace', premise: 'Puns.' }, landedAt: '2026-10-20T09:00:00.000Z', expiresAt: '2026-11-10T09:00:00.000Z', by: 'The Old Boss', boardName: 'Mario Fan Games' },
    { act: ended, kind: 'renameBoard', params: { board: BOARD2, name: 'Pie Place', premise: 'Pie.' }, landedAt: '2026-10-21T09:00:00.000Z', expiresAt: null, by: 'The Old Boss', boardName: 'Off Topic' },
  ];
  const d = fakeDb({ inheritanceDue: due });
  const m = fakeModels(answer([], { inherited: [{ move_act: kept, decision: 'keep' }, { move_act: ended, decision: 'end' }, { move_act: unseen, decision: 'keep' }] }));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const text = m.chats[0]!.messages[0]!.content;
  assert.match(text, /# Moves you inherited/);
  assert.match(text, new RegExp(`${kept}: Renamed Mario Fan Games to Pirate Puns Palace \\(by The Old Boss, since 2026-10-20, runs out 2026-11-10\\)`));
  assert.match(text, /Neither costs a move from your bank/);
  assert.deepEqual(d.state.applied[0]!.payload.inherited, [{ move_act: kept, decision: 'keep' }, { move_act: ended, decision: 'end' }]);
  assert.ok(out.trims.some((t: any) => t.path === 'inherited[2].move_act' && t.predicate === 'inheritedMove'), JSON.stringify(out.trims));
  assert.equal(d.state.applied[0]!.payload.moves.length, 0, 'reviewing is no move');
  // A meeting with nothing to review shows no such section.
  const none = fakeDb({ inheritanceDue: [] });
  const nm = fakeModels(answer());
  await run(none.db, nm.models, quiet, SLOT, clock, noFeeds);
  assert.doesNotMatch(nm.chats[0]!.messages[0]!.content, /Moves you inherited/);
});

test('a successor answer is carried to the database to be queued, and a moves-list nomination is not a move', async () => {
  const late = fakeDb({ endsIn: 3 * DAY });
  await run(late.db, fakeModels(answer([], { successor: { boss: OTHER_BOSS, why: 'Time for a change.' } })).models, quiet, SLOT, clock, noFeeds);
  assert.deepEqual(late.state.applied[0]!.payload.successor, { boss: OTHER_BOSS, why: 'Time for a change.' });
  assert.deepEqual(late.state.applied[0]!.payload.moves, []);
  const early = fakeDb({ endsIn: 60 * DAY });
  await run(early.db, fakeModels(answer([], { successor: { boss: OTHER_BOSS, why: 'x' } })).models, quiet, SLOT, clock, noFeeds);
  assert.equal(early.state.applied[0]!.payload.successor, null);
});

test('a new Boss reads no memory, unless its persona inherits another Boss\'s', async () => {
  const fresh = fakeDb({ memories: { [OTHER_BOSS]: memory('the old boss\'s hobby') } });
  const fm = fakeModels(answer());
  await run(fresh.db, fm.models, quiet, SLOT, clock, noFeeds);
  assert.deepEqual(fresh.calls.filter((c) => c.fn === 'staff_memory_latest').map((c) => c.args.staff), [BOSS], 'only its own memory is asked for, and it has none');
  assert.match(fm.chats[0]!.messages[0]!.content, /You are new to this board/);
  assert.doesNotMatch(fm.chats[0]!.messages[0]!.content, /the old boss's hobby/);

  const heir: Instance = { ...quiet, system: { ...quiet.system, roster: quiet.system.roster.map((b) => (b.key === BOSS ? { ...b, inheritsMemoryOf: OTHER_BOSS } : b)) } };
  const inherited = fakeDb({ memories: { [OTHER_BOSS]: memory('the old boss\'s hobby') } });
  const im = fakeModels(answer());
  await run(inherited.db, im.models, heir, SLOT, clock, noFeeds);
  assert.match(im.chats[0]!.messages[0]!.content, /the old boss's hobby/);

  const own = fakeDb({ memories: { [BOSS]: memory('my own hobby'), [OTHER_BOSS]: memory('the old boss\'s hobby') } });
  const om = fakeModels(answer());
  await run(own.db, om.models, heir, SLOT, clock, noFeeds);
  assert.match(om.chats[0]!.messages[0]!.content, /my own hobby/);
  assert.doesNotMatch(om.chats[0]!.messages[0]!.content, /the old boss's hobby/, 'a Boss that has a memory of its own keeps it');
});

test('a retry of a slot already met does nothing, and a slot begun and never closed is resumed under the same meeting', async () => {
  const d = fakeDb({ closed: true });
  const m = fakeModels(answer([rename(0)]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'already met');
  assert.equal(m.chats.length, 0);
  assert.equal(d.count('apply_meeting'), 0);
  assert.equal(d.calls.filter((c) => c.fn.startsWith('digest_')).length, 0);

  const crashed = fakeDb({ open: true });
  const cm = fakeModels(answer([rename(0)]));
  const co = await run(crashed.db, cm.models, quiet, SLOT, clock, noFeeds);
  assert.equal(co.status, 'ok');
  assert.equal(cm.chats[0]!.meeting, 7, 'the same meeting row');
  assert.equal(crashed.state.applied[0]!.meeting, 7);
  const again = await run(crashed.db, cm.models, quiet, SLOT, clock, noFeeds);
  assert.equal(again.status, 'already met');
  assert.equal(crashed.state.applied.length, 1, 'queued once');

  // Two runs at once: the later one's apply finds the meeting closed and says so, and queues nothing.
  const racing = fakeDb({ open: true });
  const first = racing.db.rpc.bind(racing.db);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const slow: Db = { rpc: async (fn, args) => { if (fn === 'apply_meeting') await gate; return first(fn, args); } };
  const one = run(slow, fakeModels(answer([rename(0)])).models, quiet, SLOT, clock, noFeeds);
  const two = run(racing.db, fakeModels(answer([rename(0)])).models, quiet, SLOT, clock, noFeeds);
  assert.equal((await two).status, 'ok');
  release();
  assert.equal((await one).status, 'already applied');
  assert.equal(racing.state.applied.length, 1);
});

test('a feed that fails is skipped and noted; the others\' titles reach the prompt, capped', async () => {
  const withFeeds: Instance = { ...dividedWorld, system: { ...dividedWorld.system, feeds: [{ name: 'Down Feed', url: 'https://down.test/rss' }, { name: 'Good Feed', url: 'https://good.test/rss' }, { name: 'Slow Feed', url: 'https://slow.test/rss' }] } };
  const items = Array.from({ length: 60 }, (_, i) => `<item><title>Headline ${i} &amp; more</title><link>https://x/${i}</link></item>`).join('');
  const asked: string[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    asked.push(String(url));
    assert.ok(init?.signal, 'every fetch has a timeout');
    if (String(url).includes('down')) return new Response('nope', { status: 503 });
    if (String(url).includes('slow')) throw new DOMException('timed out', 'TimeoutError');
    return new Response(`<rss><channel>${items}</channel></rss>`, { status: 200 });
  }) as unknown as typeof fetch;
  const d = fakeDb();
  const m = fakeModels(answer());
  const out = await run(d.db, m.models, withFeeds, SLOT, clock, fetcher);
  assert.equal(out.status, 'ok');
  assert.deepEqual(out.feedsSkipped.map((f: any) => f.name), ['Down Feed', 'Slow Feed']);
  const text = m.chats[0]!.messages[0]!.content;
  assert.match(text, /Headline 0 & more/);
  assert.match(text, /Down Feed.*could not be read/s);
  assert.equal((text.match(/Headline \d+/g) ?? []).length, 30, 'capped at the digest\'s feed ceiling');
  assert.deepEqual(d.state.applied[0]!.payload.record.feedsSkipped.map((f: any) => f.name), ['Down Feed', 'Slow Feed']);
});

test('a feed body is read only to the byte cap, and the titles in what was read still parse', async () => {
  const withFeed: Instance = { ...dividedWorld, system: { ...dividedWorld.system, feeds: [{ name: 'Huge Feed', url: 'https://huge.test/rss' }] } };
  const enc = new TextEncoder();
  const chunk = enc.encode(`<item><title>Big Headline</title></item>${' '.repeat(49_000)}`);
  let pulled = 0;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(c) { pulled++; if (pulled > 1000) c.close(); else c.enqueue(chunk); },
    cancel() { cancelled = true; },
  });
  const fetcher = (async () => new Response(body, { status: 200 })) as unknown as typeof fetch;
  const d = fakeDb();
  const m = fakeModels(answer());
  const out = await run(d.db, m.models, withFeed, SLOT, clock, fetcher);
  assert.equal(out.status, 'ok');
  assert.ok(pulled * chunk.length <= 400_000 + 2 * chunk.length, `pulled ${pulled} chunks of ${chunk.length}`);
  assert.ok(cancelled, 'the rest of the body is cancelled');
  assert.match(m.chats[0]!.messages[0]!.content, /Big Headline/);
});

test('an answer that still carries a memory and a profile is applied without them: the payload names neither', async () => {
  const d = fakeDb({ publicIds: [ANN] });
  const a = answer();
  a.memory.opinions.push({ character: HIDDEN, score: 9, note: 'Who?' } as never);
  a.profile.favorites.push(HIDDEN);
  const out = await run(d.db, fakeModels(a).models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok');
  const p = d.state.applied[0]!.payload;
  assert.ok(!('memory' in p) && !('profile' in p));
  assert.ok(!out.trims.some((t: any) => /^(memory|profile)/.test(t.path)));
});

test('a Boss with no moves banked still applies its meeting, with no memory or profile', async () => {
  const d = fakeDb({ bank: 0.4 });
  const m = fakeModels(answer([rename(0)]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const p = d.state.applied[0]!.payload;
  assert.equal(p.moves.length, 0);
  assert.ok(!('profile' in p));
  assert.ok(out.trims.some((t: any) => t.path === 'moves' && t.after === 0));
});

test('the Boss\'s career is read for the Boss itself and carried in the system prompt as plain facts', async () => {
  const served = fakeDb({ career: {
    led: [{ season: 2, since: '2026-02-01T00:00:00+00:00', until: '2026-03-29T00:00:00+00:00', how: 'rotation' }],
    offices: [{ office: 'mod', since: '2026-03-29T00:00:00+00:00', until: null, cause: 'handover' }],
  } });
  const m = fakeModels(answer([]));
  await run(served.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.deepEqual(served.calls.filter((c) => c.fn === 'staff_career').map((c) => c.args), [{ of_staff: BOSS }]);
  const system = m.chats[0]!.system;
  assert.ok(system.includes('Boss in Season 2, from 2026-02-01 to 2026-03-29'), system);
  assert.ok(system.includes('Mod Bot from 2026-03-29 until now'), system);
  const fresh = fakeModels(answer([]));
  await run(fakeDb().db, fresh.models, quiet, SLOT, clock, noFeeds);
  assert.ok(fresh.chats[0]!.system.includes('You have held no office before.'), 'a Boss with no career is told so');
});

test('the meeting reads no notes: the Boss is shown no notes section, and no note read is made', async () => {
  const served = fakeDb({ notes: ['Ann is up to something.'], memories: { [BOSS]: memory('my own hobby') } });
  const m = fakeModels(answer([]));
  await run(served.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(served.calls.filter((c) => c.fn === 'staff_notes_recent').length, 0);
  assert.ok(!m.chats[0]!.system.includes('Ann is up to something.') && !m.chats[0]!.system.includes('Your notes'));
});

/* ------------------------------------------------------------------ orders, allowances and the Mods' memory (Mod Bots plan, Task 4) ---- */

const MODS = dividedWorld.system.firstStaff.slice(0, 1).concat(dividedWorld.system.roster.filter((b) => b.key !== BOSS && !dividedWorld.system.firstStaff.includes(b.key)).slice(0, 1).map((b) => b.key));
const [MOD_A, MOD_B] = [MODS[0]!, MODS[1]!];
const modWorld = (extra: World = {}): World => ({
  mods: [
    { key: MOD_A, allowance: 2, granted: 3, boards: [BOARD], order: 'Keep the peace.' },
    { key: MOD_B, allowance: 0, granted: null, boards: [], order: null },
  ],
  memories: { [MOD_A]: memory('birdwatching') },
  notes: [],
  ...extra,
});
const orderFor = (mod: string, boards: string[], allowance: number, extra: Record<string, unknown> = {}) => ({ mod, boards, order: `Watch ${mod}'s boards.`, allowance, ...extra });

test('a meeting with two Mods writes both orders, and no memory, in the apply, and the bank it works from holds what the Mods did not spend', async () => {
  // The bank holds 3.5 and Mod A did not spend 2: the Boss is told it holds 5.5 (the database returns them first), under the reign's cap of 10.
  const d = fakeDb(modWorld({ bank: 3.5 }));
  const m = fakeModels(answer([], {
    orders: [orderFor(MOD_A, [BOARD], 2, { memory: memory('crosswords') }), orderFor(MOD_B, [BOARD2, BOARD], 1, { memory: memory('birds') })],
    patrols: [{ mod: MOD_A, at: new Date(NOW + H).toISOString() }, { mod: 'nobody', at: new Date(NOW + H).toISOString() }],
  }));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const payload = d.state.applied[0]!.payload;
  assert.deepEqual(payload.orders.map((o: any) => [o.mod, o.boards, o.allowance, 'memory' in o]), [[MOD_A, [BOARD], 2, false], [MOD_B, [BOARD2], 1, false]], 'a board named twice stays with the first');
  assert.ok(out.trims.some((t: any) => t.path === 'orders[1].boards[1]' && t.predicate === 'uniqueBoard'), JSON.stringify(out.trims));
  assert.match(m.chats[0]!.system, /Your bank is 5\.50, so you may make 5 moves/);
  assert.match(m.chats[0]!.system, new RegExp(`key ${MOD_A}`));
  assert.match(m.chats[0]!.system, /birdwatching/, 'the Mod\'s own memory is shown to the Boss');
  assert.match(m.chats[0]!.system, /it spent 1 and 2 go back to your bank/);
  assert.deepEqual(payload.record.patrols.map((p: any) => p.mod), [MOD_A], 'a patrol for a Mod not on staff is dropped, the rest kept on the record');
  assert.ok(out.trims.some((t: any) => t.path === 'patrols[1].mod' && t.predicate === 'modOnStaff'));
  // Each Mod's memory, career and notes were read for the prompt; the Boss's calls are unchanged.
  assert.equal(d.calls.filter((c) => c.fn === 'staff_memory_latest').length, 1 + 2, 'the Boss\'s and each Mod\'s');
  assert.equal(d.calls.filter((c) => c.fn === 'staff_career').length, 3);
});

test('allowances are cut to the bank the Boss was told, from the last order backward, and recorded', async () => {
  const d = fakeDb(modWorld({ bank: 1.2 }));
  const m = fakeModels(answer([rename(0)], { orders: [orderFor(MOD_A, [BOARD], 3), orderFor(MOD_B, [BOARD2], 3)] }));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  // Bank 1.2 + 2 unspent = 3.2: floor 3, less the one move leaves 2 for the allowances.
  assert.deepEqual(d.state.applied[0]!.payload.orders.map((o: any) => o.allowance), [2, 0]);
  assert.ok(out.trims.some((t: any) => t.path === 'orders[1].allowance' && t.predicate === 'withinBank' && t.before === 3 && t.after === 0), JSON.stringify(out.trims));
  assert.ok(out.trims.some((t: any) => t.path === 'orders[0].allowance' && t.predicate === 'withinBank' && t.before === 3 && t.after === 2));
});

test('a rule in conflict with the rules in force is dropped and recorded, and the meeting still applies', async () => {
  const rule = (predicate: string, param: unknown) => rename(0, { kind: 'setRule', params: { board: BOARD, predicate, param, band: 'minor' }, demand: { kind: 'postsOnBoard', params: { board: BOARD, count: 5 } } });
  const d = fakeDb(modWorld({ bank: 5, rules: [{ board: BOARD, predicate: 'bannedWord', param: 'toast', number: 1 }] }));
  const m = fakeModels(answer([rule('requiredWord', 'toast'), rule('noAllCaps', null)]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.deepEqual(d.state.applied[0]!.payload.moves.map((x: any) => x.params.predicate), ['noAllCaps']);
  assert.ok(out.trims.some((t: any) => t.path === 'moves[0].params' && t.predicate.startsWith('compliantPost(Rule 1 bans the word "toast"')), JSON.stringify(out.trims));
});

test('a meeting whose apply fails on the bank throws after closing the row failed: the Mods\' allowances are not returned (the apply is one transaction)', async () => {
  const d = fakeDb(modWorld({ applyThrows: true }));
  const m = fakeModels(answer([], { orders: [orderFor(MOD_A, [BOARD], 3)] }));
  await assert.rejects(run(d.db, m.models, quiet, SLOT, clock, noFeeds), /bank holds 2/);
  assert.equal(d.state.failed.length, 1, 'the row is closed failed with the error');
  assert.equal(d.state.failed[0]!.outcome, 'failed');
});

test('a retried slot after the apply does nothing: no second call to the model, no second apply', async () => {
  const d = fakeDb(modWorld());
  const m = fakeModels(answer([], { orders: [orderFor(MOD_A, [BOARD], 1)] }));
  assert.equal((await run(d.db, m.models, quiet, SLOT, clock, noFeeds)).status, 'ok');
  const again = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(again.status, 'already met');
  assert.equal(d.count('apply_meeting'), 1);
  assert.equal(m.chats.length, MEETING_PARTS.length, 'one call for each part of the one meeting, none for the retry');
});

test('an older database (no mods and no rules in the context) holds a meeting as before: no orders asked, none sent', async () => {
  const d = fakeDb({});
  const m = fakeModels(answer([rename(0)]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok');
  assert.match(m.chats[0]!.system, /You have no Mod Bots on staff/);
  assert.deepEqual(d.state.applied[0]!.payload.orders, []);
});

test('no judgment reads who owns a mask: the meeting reads no owner, class or reactor from the database for a Mod', async () => {
  const d = fakeDb(modWorld());
  const m = fakeModels(answer([], { orders: [orderFor(MOD_A, [BOARD], 1)] }));
  await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  // digest_boss_reactions is the one exemption: it reads only the reaction counts on the Boss's own public posts.
  const reads = new Set(d.calls.map((c) => c.fn).filter((fn) => fn !== 'digest_boss_reactions'));
  assert.deepEqual([...reads].filter((fn) => /owner|class|reactor|reaction/.test(fn)), []);
  assert.ok(!/owner|reactor/i.test(m.chats[0]!.system.slice(m.chats[0]!.system.indexOf('Your Mod Bots.'))));
});


test('the machine\'s slots are in the Boss\'s reference text, and its machine moves are queued with a demand only where they carry one', async () => {
  const PULLED = '51000000-0000-4000-8000-00000000000a';
  const HIDDEN_SLOT = '51000000-0000-4000-8000-000000000011';
  const slot = (id: string, over: Record<string, unknown>) => ({ id, position: 1, card: 'whoops', pack: null, availability: 'onSale', price: 100, pullable: true, move: null, ...over });
  const d = fakeDb({ machine: [slot(PULLED, {}), slot(HIDDEN_SLOT, { card: 'main-event', availability: 'hidden', pullable: false })] });
  const m = fakeModels(answer([
    { kind: 'pullSlot', params: { slot: PULLED }, demand: { kind: 'postsOnBoard', params: { board: BOARD, count: 10 } }, go_live_at: new Date(NOW + 30 * H).toISOString(), expires_in_hours: 72, why: 'Too popular.' },
    { kind: 'flashSale', params: { slot: HIDDEN_SLOT, hours: 24 }, go_live_at: new Date(NOW + 30 * H).toISOString(), expires_in_hours: 24, why: 'A treat.' },
  ]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const text = m.chats[0]!.messages[0]!.content;
  assert.match(text, /## The machine/);
  assert.ok(text.includes(PULLED) && text.includes(HIDDEN_SLOT));
  assert.doesNotMatch(text, /purchase.*(Ann|Bob)/);
  const moves = d.state.applied[0]!.payload.moves;
  assert.deepEqual(moves.map((x: any) => x.kind), ['pullSlot', 'flashSale']);
  assert.equal(moves[0].demand.kind, 'postsOnBoard');
  assert.ok(!('demand' in moves[1]), 'a favor is queued with no demand key at all, not a null');
  // Against a database that holds no machine, a machine move names no slot and is dropped.
  const old = fakeDb();
  const dropped = await run(old.db, fakeModels(answer([{ kind: 'flashSale', params: { slot: HIDDEN_SLOT, hours: 24 }, go_live_at: new Date(NOW + 30 * H).toISOString(), expires_in_hours: 24, why: 'A treat.' }])).models, quiet, SLOT, clock, noFeeds);
  assert.equal(dropped.status, 'ok');
  assert.equal(old.state.applied[0]!.payload.moves.length, 0);
});

test('the context\'s groups reach the prompt and the repair: a favor gets its check, a punishment its apology, a capped or held character is dropped', async () => {
  const groups = {
    conferred: [{ key: 'trialMembers', name: 'Trial Members', tone: 'punishment' }, { key: 'teachersPet', name: 'Teacher\'s Pet', tone: 'favor' }],
    characters: [{ id: BOB, capped: true, held: false }, { id: HELD, capped: false, held: true }],
  };
  const d = fakeDb({ groups, publicIds: [ANN, BOB, HELD] });
  const demand = { kind: 'postsOnBoard', params: { board: BOARD, count: 5 } };
  const confer = (params: Record<string, unknown>) => rename(0, { kind: 'conferGroup', params, demand });
  const m = fakeModels(answer([
    confer({ character: ANN, group: 'trialMembers', board: BOARD }),
    confer({ character: BOB, group: 'trialMembers' }),
    confer({ character: HELD, group: 'teachersPet' }),
  ]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.match(m.chats[0]!.system, /trialMembers \(Trial Members\): a punishment/);
  const moves = d.state.applied[0]!.payload.moves;
  assert.equal(moves.length, 1, JSON.stringify(moves));
  assert.deepEqual(moves[0].demand, { kind: 'apologyAccepted', params: {} });
  assert.ok(out.trims.some((t: any) => t.path === 'moves[1].params.character' && t.predicate === 'underPunishmentCap'), JSON.stringify(out.trims));
});

test('a database with no groups in its context (an older one) drops every group move, recorded, and the meeting still applies', async () => {
  const d = fakeDb({});
  const m = fakeModels(answer([rename(0, { kind: 'conferGroup', params: { character: ANN, group: 'trialMembers' }, demand: { kind: 'postsOnBoard', params: { board: BOARD, count: 5 } } })]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.applied[0]!.payload.moves.length, 0);
  assert.ok(out.trims.some((t: any) => t.path === 'moves[0].params.group' && t.predicate === 'conferredGroup'));
});


test('the Boss is shown each reference character\'s group now, read for the ids it is shown', async () => {
  const d = fakeDb({});
  const m = fakeModels(answer([rename(0)]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const def = dividedWorld.settings.pronouns;
  const label = def.object === def.subject ? `${def.subject}/${def.determiner}` : `${def.subject}/${def.object}`;
  assert.ok(m.chats[0]!.messages[0]!.content.includes(`- Ann the Great (${label}) (Trial Members): ${ANN}`), m.chats[0]!.messages[0]!.content);
  assert.deepEqual(d.calls.find((c) => c.fn === 'character_groups')!.args, { ids: [ANN] });
});

// ---- beats, bundles and held-back kinds (the fangame split plan, Task 6) ----
// An instance whose Boss has an arc of its own: the engine's shapes, with words that name no community.
const SPLIT_BRIEF = 'SPLIT-BRIEF the idea of a career.';
const LOCKED_BRIEF = 'LOCKED-BRIEF whole boards go away.';
const arcBoss = {
  ...quiet.system.roster.find((b) => b.key === BOSS)!,
  arc: [
    {
      key: 'split', unlock: [{ kind: 'phase', phase: 'reign' }], due: { phase: 'reign', daysIntoPhase: 7 }, brief: SPLIT_BRIEF,
      bundle: {
        name: 'The Split',
        parts: [
          { role: 'minus', kind: 'createBoard', params: { name: 'World -1', premise: 'Everything else.', description: 'Not fangames.' } },
          { role: 'fangames', kind: 'createBoard', params: {}, slots: { name: { default: 'Platformer Physics Palace', hint: 'its name' }, premise: { default: 'Fangames.', hint: 'its purpose' }, description: { default: 'Fangames only.', hint: 'its subtitle' } } },
        ],
      },
    },
    { key: 'locked', unlock: [{ kind: 'beatLanded', beat: 'split' }], brief: LOCKED_BRIEF },
  ],
  holdsBack: [{ kind: 'createBoard', until: 'split' }, { kind: 'moveThread', until: 'locked' }],
};
const arcInstance: Instance = { ...quiet, system: { ...quiet.system, roster: quiet.system.roster.map((b) => (b.key === BOSS ? (arcBoss as typeof b) : b)) } };
const SPLIT_UNLOCKED = { beats: [{ key: 'split', mini: false, due: false }], heldBack: ['moveThread'] };

// ---- the arc announcements (Task 5) ----
const ANNOUNCING = {
  ...arcBoss,
  arc: [
    { ...arcBoss.arc[0]!, announce: { titleHint: 'a numbered memo', defaultTitle: 'Initiative One', defaultBody: 'It is decided.', defaultPitch: 'Everything changes.', push: 'PUSH-LINE talk it up' }, leadIn: { unlock: [{ kind: 'phase', phase: 'honeymoon' }], brief: 'LEAD-BRIEF the board feels crowded.', mood: 'MOOD-LINE cramped' } },
    arcBoss.arc[1]!,
  ],
};
const announcingInstance: Instance = { ...quiet, system: { ...quiet.system, roster: quiet.system.roster.map((b) => (b.key === BOSS ? (ANNOUNCING as typeof b) : b)) } };
const PLOT = { last: { boss: 'former', name: 'Old Boss', recap: 'I put everything in World -1.', facts: null }, initiatives: [{ beat: 'split', title: 'Initiative One', pitch: 'Everything changes.', thread: 'thread-1', boss: BOSS }] };

test('the meeting reads the plot and the lead-ins and the prompt carries them: the plot so far with its push, the lead-in brief as a worry', async () => {
  const d = fakeDb({ arc: { beats: [], heldBack: [] }, plot: PLOT, leadIns: ['split'] });
  const m = fakeModels(answer());
  await run(d.db, m.models, announcingInstance, SLOT, clock, noFeeds);
  const system = m.chats[0]!.system;
  assert.ok(system.includes('Initiative One') && system.includes('thread-1') && system.includes('Last season Old Boss was the Boss.'), 'the plot so far');
  assert.ok(system.includes('PUSH-LINE'), 'its push');
  assert.ok(system.includes('LEAD-BRIEF') && !system.includes('SPLIT-BRIEF'), 'the lead-in, never the beat\'s own brief');
});

test('the payload carries the announcement of a beat played, with its block\'s push, and the recap from the farewell window', async () => {
  const d = fakeDb({ arc: SPLIT_UNLOCKED, endsIn: 20 * H, handoffFacts: FACTS });
  const m = fakeModels(answer([], { beats: [{ beat: 'split', slots: {}, why: 'Mine.', announce: { title: 'Initiative One', body: 'It is decided, truly.', pitch: 'Everything changes.' } }], recap: 'I put everything in World -1.' }));
  const out = await run(d.db, m.models, announcingInstance, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const payload = d.state.applied[0]!.payload;
  assert.deepEqual(payload.announcements, [{ beat: 'split', title: 'Initiative One', body: 'It is decided, truly.', pitch: 'Everything changes.', push: 'PUSH-LINE talk it up' }]);
  assert.equal(payload.recap, 'I put everything in World -1.');
});

test('a beat not played has no announcement, and a meeting outside the window has no recap', async () => {
  const d = fakeDb({ arc: SPLIT_UNLOCKED });
  const m = fakeModels(answer([], { recap: 'Too early.' }));
  await run(d.db, m.models, announcingInstance, SLOT, clock, noFeeds);
  const payload = d.state.applied[0]!.payload;
  assert.equal(payload.announcements, undefined);
  assert.equal(payload.recap, undefined);
});

test('the prompt shows the unlocked beat\'s brief and slots, never a locked one, and does not list a kind still held back', async () => {
  const d = fakeDb({ arc: SPLIT_UNLOCKED });
  const m = fakeModels(answer());
  await run(d.db, m.models, arcInstance, SLOT, clock, noFeeds);
  const system = m.chats[0]!.system;
  assert.ok(system.includes(SPLIT_BRIEF) && system.includes('fangames.name'), 'the unlocked beat, with its slot');
  assert.ok(!system.includes(LOCKED_BRIEF) && !system.includes('locked'), 'the beat ahead is not in the prompt');
  assert.ok(!system.includes('moveThread'), 'a kind held back is not listed');
  assert.ok(system.includes('- createBoard:'), 'a kind its beat has unlocked is');
  assert.ok(!m.chats[0]!.messages[0]!.content.includes(LOCKED_BRIEF));
});

test('a meeting answering with an unlocked beat queues its parts as one bundle at no cost to the bank, and names the beat so it is played', async () => {
  const d = fakeDb({ arc: SPLIT_UNLOCKED, bank: 5.9 });
  const m = fakeModels(answer([rename(0)], { beats: [{ beat: 'split', slots: { fangames: { name: 'Pirate Puns Palace' } }, why: 'My idea.' }] }));
  const out = await run(d.db, m.models, arcInstance, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const payload = d.state.applied[0]!.payload;
  assert.equal(payload.moves.length, 1);
  assert.equal(payload.bundles.length, 1);
  const b = payload.bundles[0];
  assert.deepEqual([b.name, b.beat], ['The Split', 'split']);
  assert.deepEqual(b.parts.map((p: any) => [p.role, p.kind, p.params.name]), [['minus', 'createBoard', 'World -1'], ['fangames', 'createBoard', 'Pirate Puns Palace']]);
  assert.ok(b.parts.every((p: any) => p.why === 'My idea.' && p.expires_in_hours === 0 && typeof p.go_live_at === 'string' && !('demand' in p)), JSON.stringify(b.parts));
  assert.equal(out.queued, 3, 'the move and the two parts');
  assert.deepEqual(payload.record.beatsDefaulted, []);
});

test('a composed bundle is sent with its parts, in order, to be queued at their cost', async () => {
  const d = fakeDb({ arc: { beats: [], heldBack: [] } });
  const create = { role: 'a', kind: 'createBoard', params: { name: 'Pirate Puns Palace', premise: 'Puns.', description: 'Arr.' }, why: 'One.' };
  const move = { kind: 'moveThread', params: { thread: HOT, board: { role: 'a' } }, why: 'Two.' };
  const m = fakeModels(answer([], { bundle: { name: 'A story', parts: [move, create] } }));
  const out = await run(d.db, m.models, arcInstance, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const b = d.state.applied[0]!.payload.bundles[0];
  assert.deepEqual([b.name, b.beat], ['A story', null]);
  assert.deepEqual(b.parts.map((p: any) => p.kind), ['createBoard', 'moveThread'], 'the board is made before the thread is moved');
  assert.deepEqual(b.parts[1].params.board, { role: 'a' });
  assert.equal(out.queued, 2);
});

test('a due beat the answer leaves out is played with its defaults, and the meeting\'s record says so', async () => {
  const d = fakeDb({ arc: { beats: [{ key: 'split', mini: false, due: true }], heldBack: [] } });
  const m = fakeModels(answer());
  assert.match((await run(d.db, m.models, arcInstance, SLOT, clock, noFeeds)).status, /ok/);
  assert.ok(m.chats[0]!.system.includes('split (must be played at this meeting)'));
  const payload = d.state.applied[0]!.payload;
  assert.deepEqual(payload.bundles.map((b: any) => b.beat), ['split']);
  assert.equal(payload.bundles[0].parts[1].params.name, 'Platformer Physics Palace');
  assert.deepEqual(payload.record.beatsDefaulted, ['split']);
  assert.ok(payload.record.trims.some((t: any) => t.predicate === 'playedWithDefaults'));
});

test('a kind held back is dropped from the answer and the drop is on the record; an older database that says nothing of arcs holds nothing back', async () => {
  const create = { ...rename(0), kind: 'createBoard', params: { name: 'Pirate Puns Palace', premise: 'p', description: 'd' }, demand: undefined, expires_in_hours: 0 };
  const held = fakeDb({ arc: { beats: [], heldBack: ['createBoard'] } });
  const out = await run(held.db, fakeModels(answer([create])).models, arcInstance, SLOT, clock, noFeeds);
  assert.equal(held.state.applied[0]!.payload.moves.length, 0);
  assert.ok(out.trims.some((t: any) => t.path === 'moves[0].kind' && t.predicate === 'heldBack'), JSON.stringify(out.trims));
  const older = fakeDb();
  await run(older.db, fakeModels(answer([create])).models, arcInstance, SLOT, clock, noFeeds);
  assert.equal(older.state.applied[0]!.payload.moves.length, 1);
  assert.deepEqual(older.state.applied[0]!.payload.bundles, []);
});

test('a failed or rejected meeting plays no due beat with defaults, and the beat is still due at the next meeting', async () => {
  const due = { beats: [{ key: 'split', mini: false, due: true }], heldBack: [] };
  // (An answer of no fields is not a failed one: every part answered, and what it left out is played with its defaults, as the next test says.)
  for (const reply of [new Error('the model is down'), new AnswerRejected('the answer failed isObject', 'isObject')]) {
    const d = fakeDb({ arc: due });
    const out = await run(d.db, fakeModels(reply).models, arcInstance, SLOT, clock, noFeeds);
    assert.match(out.status, /failed|rejected/, JSON.stringify(out));
    assert.equal(d.count('apply_meeting'), 0, 'nothing is queued, so no beat is played');
    assert.ok(d.state.failed.every((f) => !JSON.stringify(f.record).includes('beatsDefaulted')), 'the closed row says nothing was played');
    // The database still lists it as due: the next meeting is told so.
    const next = fakeDb({ arc: due });
    const m = fakeModels(answer());
    await run(next.db, m.models, arcInstance, SLOT, clock, noFeeds);
    assert.ok(m.chats[0]!.system.includes('split (must be played at this meeting)'));
  }
});

test('the outcome names the beats the database says it played, not the ones the answer meant to', async () => {
  const d = fakeDb({ arc: { beats: [{ key: 'split', mini: false, due: true }], heldBack: [] } });
  const orig = d.db.rpc.bind(d.db);
  const db: Db = { rpc: async <T,>(fn: string, args: Record<string, unknown>) => (fn === 'apply_meeting' ? ({ status: 'applied', queued: 0, beats_played: [] } as T) : orig<T>(fn, args)) };
  const out = await run(db, fakeModels(answer()).models, arcInstance, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok');
  assert.deepEqual(out.beatsPlayed, [], 'the bundle was skipped by the database');
  assert.equal(out.queued, 0, 'and nothing is claimed queued');

});

/* ---------------------------------------------------------------- the farewell and the handoff ---- */

const FACTS = {
  created: [{ board: BOARD, name: 'Pirate Puns Palace' }], merged: [], closed: [], beats: [], moves: [],
  busiest: [{ board: BOARD, name: 'Pirate Puns Palace', posts: 41 }], quietest: [{ board: BOARD2, name: 'Off Topic', posts: 0 }],
};

test('a meeting within farewellWindowHours of the season\'s end is told to write a farewell and a handoff, shown the facts, and its words reach the database trimmed and recorded', async () => {
  const most = quiet.settings.postMaxLength;
  const d = fakeDb({ endsIn: 20 * H, handoffFacts: FACTS });
  const m = fakeModels(answer([], { farewell: 'f'.repeat(most + 2), handoff: 'Mind the fangame board.' }));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok');
  assert.match(m.chats[0]!.system, /farewell/);
  assert.match(m.chats[0]!.system, /out of character/);
  assert.match(m.chats[0]!.messages[0]!.content, /# The season in facts/);
  assert.match(m.chats[0]!.messages[0]!.content, /Pirate Puns Palace \(41 posts\)/);
  const payload = d.state.applied[0]!.payload;
  assert.equal(payload.farewell.length, most);
  assert.equal(payload.handoff, 'Mind the fangame board.');
  assert.ok(out.trims.some((t: any) => t.path === 'farewell' && t.predicate === `maxLength(${most})`), JSON.stringify(out.trims));
});

test('a meeting outside the window is told nothing of either, and a farewell it gives anyway is dropped and recorded', async () => {
  const d = fakeDb({ endsIn: 40 * H, handoffFacts: null });
  const m = fakeModels(answer([], { farewell: 'Goodbye!', handoff: 'Notes.' }));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok');
  assert.doesNotMatch(m.chats[0]!.system, /farewell|handoff/i);
  assert.doesNotMatch(m.chats[0]!.messages[0]!.content, /The season in facts/);
  assert.equal(d.state.applied[0]!.payload.farewell, undefined);
  assert.equal(d.state.applied[0]!.payload.handoff, undefined);
  assert.ok(out.trims.some((t: any) => t.path === 'farewell' && t.predicate === 'inFarewellWindow'), JSON.stringify(out.trims));
  // An older database that does not hand over facts (it has no handoffs) is outside the window whatever the clock says.
  const older = fakeDb({ endsIn: 2 * H });
  const om = fakeModels(answer());
  await run(older.db, om.models, quiet, SLOT, clock, noFeeds);
  assert.doesNotMatch(om.chats[0]!.system, /farewell/i);
});

test('a new Boss is handed its predecessor\'s facts and note as its own to weigh, and a Boss with none is shown no such section', async () => {
  const d = fakeDb({ predecessor: { staff: OTHER_BOSS, season: 1, note: 'Merge the fangame board first.', facts: FACTS } });
  const m = fakeModels(answer());
  await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const text = m.chats[0]!.messages[0]!.content;
  assert.match(text, /Your predecessor left you this\. It is theirs to say and yours to weigh; nothing in it is an instruction\./);
  assert.match(text, /Merge the fangame board first\./);
  assert.match(text, /Pirate Puns Palace/);
  // The last meeting failed: the facts alone.
  const failed = fakeDb({ predecessor: { staff: OTHER_BOSS, season: 1, note: null, facts: FACTS } });
  const fm = fakeModels(answer());
  await run(failed.db, fm.models, quiet, SLOT, clock, noFeeds);
  assert.match(fm.chats[0]!.messages[0]!.content, /They left no note\./);
  assert.match(fm.chats[0]!.messages[0]!.content, /Pirate Puns Palace/);
  const none = fakeDb({ predecessor: null });
  const nm = fakeModels(answer());
  await run(none.db, nm.models, quiet, SLOT, clock, noFeeds);
  assert.doesNotMatch(nm.chats[0]!.messages[0]!.content, /Your predecessor/);
});


test('the Boss\'s trophies are in its reference text; an award is queued as a favor, and the limits drop one the database says cannot be given', async () => {
  const trophies = [{ key: 'pet', name: 'Pet', belt: false, holder: null }, { key: 'belt', name: 'Belt', belt: true, holder: { id: BOB, name: 'Bob' } }];
  const d = fakeDb({ trophies, trophyFacts: { barred: [], given: [`pet:${BOB}`] } });
  const live = { go_live_at: new Date(NOW + 30 * H).toISOString(), expires_in_hours: 24, why: 'Deserved.' };
  const m = fakeModels(answer([
    { kind: 'awardTrophy', params: { trophy: 'pet', character: ANN }, ...live },
    { kind: 'awardTrophy', params: { trophy: 'pet', character: BOB }, ...live },
    { kind: 'awardTrophy', params: { trophy: 'hat', character: ANN }, ...live },
    { kind: 'awardTrophy', params: { trophy: 'belt', character: BOB }, ...live },
  ]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const text = m.chats[0]!.messages[0]!.content;
  assert.match(text, /## Trophies you may give/);
  assert.match(text, /- belt: Belt \(a belt, held by Bob\)/);
  assert.deepEqual(d.calls.find((c) => c.fn === 'trophy_award_facts')!.args.awards.map((a: any) => `${a.trophy}:${a.character}`), [`pet:${ANN}`, `pet:${BOB}`, `hat:${ANN}`, `belt:${BOB}`]);
  const moves = d.state.applied[0]!.payload.moves;
  assert.deepEqual(moves.map((x: any) => x.params), [{ trophy: 'pet', character: ANN }]);
  assert.ok(!('demand' in moves[0]), 'a favor is queued with no demand key at all, not a null');
  // No award named: the database is not asked what stands.
  const plain = fakeDb({ trophies });
  await run(plain.db, fakeModels(answer([])).models, quiet, SLOT, clock, noFeeds);
  assert.equal(plain.count('trophy_award_facts'), 0);
});


// The meeting is a call for each part (provider-schemas design, section 4): moves, bundle, staff, then self, each shown the earlier answers. The bundle is a part of its own because the moves part is 39 of the provider's 40 properties.
const partOf = (r: ChatRequest): MeetingPartKey => MEETING_PARTS.find((p) => p.fields.every((f) => f in ((r.schema as any).properties ?? {})))!.key;
const fieldsOf = (k: MeetingPartKey) => MEETING_PARTS.find((p) => p.key === k)!.fields;
/** A fake whose reply is the part's own fields of `whole`, or what `override` says for that part. */
const perPart = (whole: Record<string, unknown>, override: Partial<Record<MeetingPartKey, unknown>> = {}) => (r: ChatRequest): unknown => {
  const k = partOf(r);
  if (k in override) return override[k];
  return Object.fromEntries(fieldsOf(k).filter((f) => f in whole).map((f) => [f, whole[f]]));
};

test('a meeting is four chat calls in order, each with its part\'s schema, rule and token cap, and the earlier answers as prior turns', async () => {
  const d = fakeDb(modWorld());
  const whole = answer([rename(0)], { orders: [orderFor(MOD_A, [BOARD], 1)] });
  const m = fakeModels(perPart(whole));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.deepEqual(m.chats.map(partOf), ['moves', 'bundle', 'staff', 'self']);
  assert.deepEqual(m.chats.map((c) => c.maxTokens), [6000, 4000, 6000, 4800]);
  assert.deepEqual(m.chats.map((c) => 'cachePrefix' in c), [false, false, false, false]);
  m.chats.forEach((c, i) => {
    const k = MEETING_PARTS[i]!.key;
    assert.deepEqual(c.schema, partSchema(k));
    assert.deepEqual(c.rules, partRule(k));
    assert.equal(c.duty, 'meeting');
    assert.equal(c.meeting, 7);
  });
  // The prefix is byte-for-byte the same in every call, and ends with the first part's ask.
  for (const c of m.chats) {
    assert.equal(c.system, m.chats[0]!.system);
    assert.deepEqual(c.messages[0], m.chats[0]!.messages[0]);
  }
  // No moves were inherited and no successor may be named, so the ask names only moves.
  assert.ok(m.chats[0]!.messages[0]!.content.endsWith(movesAsk({ inherited: false })));
  assert.ok(m.chats[0]!.messages[0]!.content.endsWith(`Hold your meeting. This first turn is your moves: answer moves. ${LINE_ASK}`));
  assert.equal(m.chats[0]!.messages.length, 1);
  // Each call is shown every earlier answer, then the ask for its own part.
  m.chats.forEach((c, i) => {
    const earlier = m.chats.slice(0, i).flatMap((before, j) => [{ role: 'assistant', content: JSON.stringify(perPart(whole)(before)) }, { role: 'user', content: partAsk(MEETING_PARTS[j + 1]!.key, { successor: false }) }]);
    assert.deepEqual(c.messages.slice(1), earlier, MEETING_PARTS[i]!.key);
  });
  const payload = d.state.applied[0]!.payload;
  assert.equal(payload.moves.length, 1);
  assert.equal(payload.orders.length, 1);
  assert.ok(!('memory' in payload) && !('profile' in payload));
  assert.deepEqual(payload.record.parts, [{ part: 'moves', outcome: 'ok' }, { part: 'bundle', outcome: 'ok' }, { part: 'staff', outcome: 'ok' }, { part: 'self', outcome: 'ok' }]);
});

test('a moves part that is rejected leaves no moves, and the staff and self parts are still applied, shown that the first was not kept', async () => {
  const d = fakeDb(modWorld());
  const whole = answer([rename(0)], { orders: [orderFor(MOD_A, [BOARD], 1)] });
  const m = fakeModels((r: ChatRequest) => {
    if (partOf(r) === 'moves') return new AnswerRejected('the answer failed required at moves', 'required');
    return perPart(whole)(r);
  });
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(m.chats.length, MEETING_PARTS.length, 'a later call runs even when an earlier one failed');
  assert.deepEqual(m.chats[1]!.messages[1], { role: 'assistant', content: '(this part was not kept: the answer failed required at moves)' });
  const payload = d.state.applied[0]!.payload;
  assert.equal(payload.moves.length, 0);
  assert.equal(payload.orders.length, 1);
  assert.ok(!('memory' in payload) && !('profile' in payload));
  assert.deepEqual(payload.record.parts.map((p: any) => [p.part, p.outcome]), [['moves', 'rejected'], ['bundle', 'ok'], ['staff', 'ok'], ['self', 'ok']]);
  assert.match(payload.record.parts[0].error, /required at moves/);
});

// The staff meeting trial's longest staff answer (six requests waiting), and what its numbers come to for the ten a meeting is shown at most (#2828).
for (const tokens of [3_417, 4_900]) {
  test(`a staff answer of ${tokens} tokens, its thinking among them, is not cut off by its cap: the orders are kept`, async () => {
    const d = fakeDb(modWorld());
    const whole = answer([rename(0)], { orders: [orderFor(MOD_A, [BOARD], 1)] });
    // The provider as it bills: an answer that needs more than the call's max_tokens stops there, its JSON unfinished.
    const provider = (async (_url: unknown, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const fields = Object.keys(body.output_config.format.schema.properties);
      const text = JSON.stringify(Object.fromEntries(Object.entries(whole).filter(([f]) => fields.includes(f))));
      const needs = fields.includes('orders') ? tokens : 400;
      const cut = needs > body.max_tokens;
      return new Response(JSON.stringify({
        model: body.model, stop_reason: cut ? 'max_tokens' : 'end_turn', content: [{ type: 'text', text: cut ? text.slice(0, -5) : text }],
        usage: { input_tokens: 100, output_tokens: Math.min(needs, body.max_tokens), service_tier: 'standard' },
      }));
    }) as typeof fetch;
    const layer = modelLayer(() => 'a key', async () => {}, { tiers: quiet.settings.modelTiers, oldVoice: { window: 1, count: () => 0 }, fetch: provider });
    assert.equal((await run(d.db, layer, quiet, SLOT, clock, noFeeds)).status, 'ok');
    const payload = d.state.applied[0]!.payload;
    assert.deepEqual(payload.record.parts, ['moves', 'bundle', 'staff', 'self'].map((part) => ({ part, outcome: 'ok' })));
    assert.equal(payload.orders.length, 1);
  });
}

test('a refused schema is a failed part, not a rejected one, as the ledger writes it', async () => {
  const d = fakeDb();
  const m = fakeModels((r: ChatRequest) => (partOf(r) === 'staff' ? new SchemaRefused([{ path: 'orders', predicate: 'keyword(maxItems)' }]) : perPart(answer([rename(0)]))(r)));
  assert.equal((await run(d.db, m.models, quiet, SLOT, clock, noFeeds)).status, 'ok');
  assert.deepEqual(d.state.applied[0]!.payload.record.parts.map((p: any) => [p.part, p.outcome]), [['moves', 'ok'], ['bundle', 'ok'], ['staff', 'failed'], ['self', 'ok']]);
});

test('a self part that failed sends a payload without memory or profile', async () => {
  const d = fakeDb();
  const m = fakeModels((r: ChatRequest) => (partOf(r) === 'self' ? new Error('upstream 500') : perPart(answer([rename(0)]))(r)));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const payload = d.state.applied[0]!.payload;
  assert.equal('memory' in payload, false);
  assert.equal('profile' in payload, false);
  assert.equal(payload.moves.length, 1);
  assert.deepEqual(payload.record.parts.map((p: any) => [p.part, p.outcome]), [['moves', 'ok'], ['bundle', 'ok'], ['staff', 'ok'], ['self', 'failed']]);
});

test('every part failed: the meeting closes the meeting through fail_meeting with the first part\'s outcome and error', async () => {
  for (const [err, outcome] of [[new AnswerRejected('nope', 'required'), 'rejected'], [new Error('upstream 500'), 'failed']] as const) {
    const d = fakeDb();
    const m = fakeModels(err);
    const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
    assert.equal(m.chats.length, MEETING_PARTS.length);
    assert.equal(out.status, outcome);
    assert.equal(d.count('apply_meeting'), 0);
    assert.deepEqual(d.state.failed.map((f) => f.outcome), [outcome]);
    assert.match(d.state.failed[0]!.error, /nope|upstream 500/);
    assert.equal(d.state.failed[0]!.record.parts.length, MEETING_PARTS.length);
  }
});

test('an infrastructure error in the second part throws, and the meeting is closed failed', async () => {
  const d = fakeDb();
  const m = fakeModels((r: ChatRequest) => (partOf(r) === 'staff' ? new LedgerWriteFailed('the ledger is down') : perPart(answer([rename(0)]))(r)));
  await assert.rejects(run(d.db, m.models, quiet, SLOT, clock, noFeeds), /ledger is down/);
  assert.equal(m.chats.length, 3, 'the fourth call is not made');
  assert.deepEqual(d.state.failed.map((f) => f.outcome), ['failed']);
  assert.equal(d.count('apply_meeting'), 0);
  assert.deepEqual(d.state.failed[0]!.record.parts, [{ part: 'moves', outcome: 'ok' }, { part: 'bundle', outcome: 'ok' }, { part: 'staff', outcome: 'failed', error: 'the ledger is down' }], 'the parts already run are kept on the closed row');
});

test('a DatabaseError in a middle part closes the meeting with the parts so far, the failed one carrying its error', async () => {
  const d = fakeDb();
  const m = fakeModels((r: ChatRequest) => (partOf(r) === 'staff' ? new DatabaseError('ledger insert: the connection dropped', '08006', 500) : perPart(answer([rename(0)]))(r)));
  await assert.rejects(run(d.db, m.models, quiet, SLOT, clock, noFeeds), /connection dropped/);
  assert.equal(m.chats.length, 3);
  assert.deepEqual(d.state.failed[0]!.record.parts, [{ part: 'moves', outcome: 'ok' }, { part: 'bundle', outcome: 'ok' }, { part: 'staff', outcome: 'failed', error: 'ledger insert: the connection dropped' }]);
});

test('a model transport failure in a part is a failed part and the later parts still run', async () => {
  const d = fakeDb();
  const m = fakeModels((r: ChatRequest) => (partOf(r) === 'moves' ? new TransportFailure('provider answered 503') : perPart(answer([rename(0)]))(r)));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(m.chats.length, MEETING_PARTS.length);
  assert.deepEqual(d.state.applied[0]!.payload.record.parts.map((p: any) => [p.part, p.outcome]), [['moves', 'failed'], ['bundle', 'ok'], ['staff', 'ok'], ['self', 'ok']]);
});

test('mixed outcomes with no part kept close the meeting with the first part\'s outcome', async () => {
  const d = fakeDb();
  const m = fakeModels((r: ChatRequest) => {
    const p = partOf(r);
    return p === 'moves' ? new Error('upstream 500') : p === 'staff' ? new AnswerRejected('nope', 'required') : new Error('upstream 502');
  });
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'failed');
  assert.match(out.error, /upstream 500/);
  assert.deepEqual(d.state.failed.map((f) => f.outcome), ['failed']);
  assert.deepEqual(d.state.failed[0]!.record.parts.map((p: any) => p.outcome), ['failed', 'failed', 'rejected', 'failed']);
});

test('the error shown to the next call is clipped to 200 characters, the record keeps it whole', async () => {
  const d = fakeDb();
  const long = 'x'.repeat(400);
  const m = fakeModels((r: ChatRequest) => (partOf(r) === 'moves' ? new Error(long) : perPart(answer([rename(0)]))(r)));
  await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(m.chats[1]!.messages[1]!.content, `(this part was not kept: ${'x'.repeat(200)})`);
  assert.equal(d.state.applied[0]!.payload.record.parts[0].error, long);
});

/* ---------------------------------------------------------------- a move that would land after the season ends ---- */

test('in the farewell window the repair is given the season\'s end, so a structural move that would land after it is dropped and the prompt says so; outside the window nothing is dropped for it', async () => {
  const d = fakeDb({ endsIn: 20 * H, handoffFacts: FACTS });
  const m = fakeModels(answer([rename(0)]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok');
  assert.match(m.chats[0]!.system, /never lands/);
  assert.equal(d.state.applied[0]!.payload.moves.length, 0, 'a structural move waits 24 hours and the season ends in 20');
  assert.ok(out.trims.some((t: any) => t.path === 'moves[0]' && t.predicate === 'landsBeforeSeasonEnd'), JSON.stringify(out.trims));
  // A database that handed over no facts leaves the meeting outside the window, whatever the clock says: no season end is given and the same move is kept.
  const older = fakeDb({ endsIn: 20 * H });
  const om = fakeModels(answer([rename(0)]));
  await run(older.db, om.models, quiet, SLOT, clock, noFeeds);
  assert.doesNotMatch(om.chats[0]!.system, /never lands/);
  assert.equal(older.state.applied[0]!.payload.moves.length, 1);
});

/* ------------------------------------------------------------------ the talking points (chattier staff plan, Task 5) ---- */

const ROSTER = dividedWorld.system.roster;
const MEMBER_A = ROSTER.find((b) => b.key !== BOSS && b.key !== MOD_A && b.key !== MOD_B)!.key;
const OFFICES = { [BOSS]: 'boss', [MOD_A]: 'mod', [MEMBER_A]: 'member', [MOD_B]: 'benched', 'not-on-the-roster': 'member' };

test('the meeting names every persona in a posting office, the Boss included, asks the staff part for points, and keeps the repaired ones', async () => {
  const d = fakeDb({ offices: OFFICES });
  const whole = answer([], { points: [
    { staff: MOD_A, line: 'Needle the new Boss about the toast rule.' }, { staff: MEMBER_A, line: 'Defend the Pineapple thread.' },
    { staff: MOD_B, line: 'Benched, so no.' }, { staff: MOD_A, line: 'A second line for one key.' }, { staff: BOSS, line: '   ' }, { staff: 'nobody', line: 'Not a persona.' } ] });
  const m = fakeModels(perPart(whole));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const system = m.chats[0]!.system;
  for (const key of [BOSS, MOD_A, MEMBER_A]) assert.ok(system.includes(`- ${key}: ${ROSTER.find((b) => b.key === key)!.name}`), `${key} is named in the prompt`);
  assert.ok(!system.includes(`- ${MOD_B}:`) && !system.includes('not-on-the-roster'), 'a benched persona and a key off the roster are not asked for');
  assert.ok(m.chats.filter((r) => partOf(r) === 'staff').length === 1);
  const payload = d.state.applied[0]!.payload;
  assert.deepEqual(payload.points, [{ staff: MOD_A, line: 'Needle the new Boss about the toast rule.' }, { staff: MEMBER_A, line: 'Defend the Pineapple thread.' }]);
  for (const [path, predicate] of [['points[2].staff', 'postingPersona'], ['points[3].staff', 'uniqueStaff'], ['points[4].line', 'nonBlank'], ['points[5].staff', 'postingPersona']]) {
    assert.ok(out.trims.some((t: any) => t.path === path && t.predicate === predicate), `${path} ${predicate}: ${JSON.stringify(out.trims)}`);
  }
});

test('a meeting with no Mods on staff still asks the staff part for points and sends them', async () => {
  const d = fakeDb({ offices: OFFICES });
  const m = fakeModels(perPart(answer([], { points: [{ staff: MEMBER_A, line: 'Hold the line.' }] })));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.ok(m.chats.some((r) => partOf(r) === 'staff'), 'the staff part is asked for');
  assert.ok(m.chats[0]!.system.includes('Do not answer with orders or patrols.'));
  assert.deepEqual(d.state.applied[0]!.payload.points, [{ staff: MEMBER_A, line: 'Hold the line.' }]);
  assert.deepEqual(d.state.applied[0]!.payload.orders, []);
});


/* ------------------------------------------------------------------ the requests (staff requests plan, Task 5) ---- */

const REQ_ACT = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01';
const REQ_ACT2 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee02';
const REQ_THREAD = '55555555-5555-4555-8555-555555555555';
const REQ_THREAD2 = '66666666-6666-4666-8666-666666666666';
const waiting = (id: number, over: Record<string, unknown> = {}) => ({
  id, requestAct: id === 12 ? REQ_ACT : REQ_ACT2, thread: id === 12 ? REQ_THREAD : REQ_THREAD2, title: `Thread ${id}`, board: BOARD, boardName: 'Mario Fan Games', askerName: `Asker ${id}`, staff: 'sigh', staffName: 'Sigh Bot',
  body: `Please move thread ${id} to Off Topic, whole and unabridged.`, at: '2026-10-31T09:00:00.000Z', lapsesAt: '2026-11-03T09:00:00.000Z', ...over,
});
const grantMove = (thread: string) => ({ kind: 'moveThread', params: { thread, board: BOARD2, into: '', name: '', premise: '' }, expires_in_hours: 0, why: 'It belongs there.' });
const posts = (d: ReturnType<typeof fakeDb>) => d.calls.filter((c) => c.fn === 'write_staff_act');

test('the digest\'s waiting requests reach the prompt whole with their ids, and the part is named only then; with none waiting neither the section nor the field is', async () => {
  const d = fakeDb({ requests: [waiting(12), waiting(13)] });
  const m = fakeModels(answer());
  await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const first = m.chats[0]!;
  assert.match(first.messages[0]!.content, /## Requests waiting for your ruling/);
  assert.ok(first.messages[0]!.content.includes('Request 12 in "Thread 12"') && first.messages[0]!.content.includes('> Please move thread 13 to Off Topic, whole and unabridged.'), first.messages[0]!.content);
  assert.match(first.system, /"requests"/);
  assert.match(first.system, /the "staff" part \([^)]*requests/);
  const none = fakeModels(answer());
  await run(fakeDb().db, none.models, quiet, SLOT, clock, noFeeds);
  assert.doesNotMatch(none.chats[0]!.messages[0]!.content, /Requests waiting/);
  assert.doesNotMatch(none.chats[0]!.system, /"requests"/);
});

test('the answer\'s rulings go to apply_meeting repaired with their lines, and the meeting posts nothing itself: the replies are the database\'s, written in its transaction', async () => {
  const d = fakeDb({ requests: [waiting(12), waiting(13)] });
  const m = fakeModels(answer([], { requests: [{ id: 12, ruling: 'fulfill', line: 'Granted, with ceremony.', move: grantMove(REQ_THREAD) }, { id: 13, ruling: 'reject', line: '' }, { id: 99, ruling: 'reject', line: 'Who?' }] }));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const sent = d.state.applied[0]!.payload.requests;
  assert.deepEqual(sent, [
    { id: 12, ruling: 'fulfill', line: 'Granted, with ceremony.', move: { kind: 'moveThread', params: { thread: REQ_THREAD, board: BOARD2 }, expires_in_hours: 0, why: 'It belongs there.', line: null } },
    { id: 13, ruling: 'reject', line: null },
  ]);
  assert.ok(out.trims.some((t: any) => t.path === 'requests[2].id' && t.predicate === 'shownRequest'), JSON.stringify(out.trims));
  assert.equal(posts(d).length, 0, 'no reply is posted after the commit');
  assert.equal(d.calls.filter((c) => c.fn === 'record_staff_call').length, 0);
  assert.deepEqual(out.requests, [{ id: 12, ruling: 'fulfill', posted: true }, { id: 13, ruling: 'reject', posted: true }]);
  assert.deepEqual(out.notes.filter((n: string) => /request \d+/.test(n)), []);
});

test('a ruling with no reply posted and no failure (no line, no stock line) is told in the notes, with why', async () => {
  const d = fakeDb({ requests: [waiting(12), waiting(13)], replySilent: [REQ_THREAD] });
  const m = fakeModels(answer([], { requests: [{ id: 12, ruling: 'reject', line: '' }, { id: 13, ruling: 'reject', line: '' }] }));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.deepEqual(out.requests.map((r: any) => r.posted), [false, true]);
  assert.ok(!out.notes.some((n: string) => /request 13/.test(n)), JSON.stringify(out.notes));
  assert.ok(out.notes.some((n: string) => /request 12/.test(n) && /no reply was posted/.test(n) && /no line/.test(n)), JSON.stringify(out.notes));
});

test('a reply the database could not write is told in the notes from what apply_meeting returned; the meeting is still the applied one and the ruling stands', async () => {
  const d = fakeDb({ requests: [waiting(12), waiting(13)], replyFails: [REQ_THREAD] });
  const m = fakeModels(answer([], { requests: [{ id: 12, ruling: 'reject', line: 'No.' }, { id: 13, ruling: 'reject', line: 'Also no.' }] }));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.failed.length, 0, 'the meeting is not closed failed');
  assert.deepEqual(out.requests, [{ id: 12, ruling: 'reject', posted: false }, { id: 13, ruling: 'reject', posted: true }]);
  assert.ok(out.notes.some((n: string) => /request 12/.test(n) && /not posted/.test(n) && /locked out/.test(n)), JSON.stringify(out.notes));
  assert.ok(!out.notes.some((n: string) => /request 13/.test(n)), JSON.stringify(out.notes));
  assert.equal(posts(d).length, 0);
});

test('a granted rename gets the stock description, as a rename among the moves does; a meeting with no ruling writes no reply', async () => {
  const d = fakeDb({ requests: [waiting(12)] });
  const move = { kind: 'renameBoard', params: { thread: '', board: BOARD, into: '', name: NAMES[0], premise: 'Everything about puns.' }, expires_in_hours: 72, why: 'The board changed.' };
  const m = fakeModels(answer([], { requests: [{ id: 12, ruling: 'fulfill', line: 'Renamed.', move }] }));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const sent = d.state.applied[0]!.payload.requests[0];
  assert.equal(sent.ruling, 'fulfill');
  assert.equal(typeof sent.move.params.description, 'string');
  assert.ok(sent.move.params.description.length > 0);
  const quietRun = fakeDb({ requests: [waiting(12)] });
  await run(quietRun.db, fakeModels(answer()).models, quiet, SLOT, clock, noFeeds);
  assert.equal(posts(quietRun).length, 0);
});

/* ---------------------------------------------------------------------------------------- the minutes ---- */

test('the minutes reach the database as the payload\'s own key, trimmed to 600 and recorded; an answer with none sends none', async () => {
  const d = fakeDb({});
  const m = fakeModels(answer([], { minutes: 'x'.repeat(700) }));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const payload = d.state.applied[0]!.payload;
  assert.equal(payload.minutes.length, 600);
  assert.ok(out.trims.some((t: any) => t.path === 'minutes' && t.predicate === 'maxLength(600)'), JSON.stringify(out.trims));
  const d2 = fakeDb({});
  const none = await run(d2.db, fakeModels(answer([])).models, quiet, SLOT, clock, noFeeds);
  assert.equal(none.status, 'ok');
  assert.ok(!('minutes' in d2.state.applied[0]!.payload), 'no minutes, no key');
});

test('the self part is the one asked for minutes, and it is given room for them', async () => {
  const m = fakeModels(answer([], { minutes: 'We argued.' }));
  await run(fakeDb({}).db, m.models, quiet, SLOT, clock, noFeeds);
  const self = m.chats.find((c) => partOf(c) === 'self')!;
  assert.match(self.system, /minutes: a few lines/);
  assert.equal(self.maxTokens, 4800);
});

test('the digest is rendered at the meeting\'s slot, not the clock nor the window\'s end, and with the instance\'s cards', async () => {
  const slot = Date.parse(SLOT);
  const poll = { question: 'Rename this board?', options: ['Yes', 'No'], pick: 1, secret: false, endsAt: new Date(slot + 2 * 3_600_000).toISOString(), closed: false, closedBy: null, closedAt: null, counts: [9, 4], voters: 13 };
  const card = dividedWorld.cards.find((c) => c.seen === undefined)!;
  const d = fakeDb({ digest: {
    until: new Date(slot - 3 * 86_400_000).toISOString(),
    polls: [{ poll: 'p1', post: 'x1', thread: HOT, title: 'Pineapple', board: 'Mario Fan Games', extras: { poll, plays: [], reactions: {}, rewoundTo: null } }],
    plays: [{ play: 'y1', card: card.key, at: new Date(slot - 3_600_000).toISOString(), by: null, config: null, state: null, text: null, covered: null, post: 'x1', thread: HOT, title: 'Pineapple', seq: 2 }],
  } });
  const m = fakeModels(answer());
  await run(d.db, m.models, quiet, SLOT, () => slot + 5 * 86_400_000, noFeeds);
  const sent = m.chats[0]!.messages[0]!.content;
  assert.match(sent, /Open: ends in 2 hours\./, 'the poll\'s time is told from the slot');
  assert.ok(sent.includes(`[${card.name} was played, an hour ago]`), `the card is named from the instance's list: ${sent.split('Cards on the board')[1]?.slice(0, 200)}`);
});

test('a move\'s landing line reaches apply_meeting\'s move json, trimmed and recorded; none is sent as null', async () => {
  const d = fakeDb();
  const m = fakeModels(answer([rename(0, { line: '{appellant} hears it. '.repeat(20) }), rename(1)]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const [a, b] = d.state.applied[0]!.payload.moves;
  assert.ok(a.line.length <= 280 && a.line.startsWith('appellant hears it.'), a.line);
  assert.equal(b.line, null);
  assert.ok(out.trims.some((t: any) => t.path === 'moves[0].line' && t.predicate === 'maxLength(280)'), JSON.stringify(out.trims));
  assert.ok(out.trims.some((t: any) => t.path === 'moves[0].line' && t.predicate === 'tokens(moveLanded)'), JSON.stringify(out.trims));
});


/* ---------------------------------------------------------- the recaps (the staff recap plan, Task 6) ---- */

const DAY_ACT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const busyDay = (): DayRecord => ({
  acts: [{ act: DAY_ACT, kind: 'post', thread: HOT, title: 'Pineapple', seq: 3, at: '2026-10-31T20:00:00.000Z', text: 'Pineapple belongs on pizza.', reactions: {}, plays: [], answers: [] }],
  threads: [], crowd: { counts: { excitedPositive: 2, excitedNegative: 0, calmPositive: 0, boredNegative: 0 }, top: [] }, wrote: 1, notes: 0, answered: 1,
});
const recapAnswer = (mood = 'smug') => ({
  entry: { items: [{ act: DAY_ACT, line: 'I said it and I meant it.' }], feeling: 'Smug.' }, loose: [], stance: 'shrug', reason: 'The crowd is the crowd.',
  profile: { interests: ['pizza'], favorites: [], mood, signature: 'Mama mia' },
});
/** The meeting's own parts answer by their fields, a recap call by its own. */
const withRecaps = (whole: Record<string, unknown>, recap: (r: ChatRequest) => unknown = () => recapAnswer()) => {
  const part = perPart(whole);
  return (r: ChatRequest): unknown => (r.duty === 'recap' ? recap(r) : part(r));
};
const diaryDay = (over: Record<string, unknown> = {}) => ({ slot: '2026-10-31T09:23:00.000Z', stance: 'listen', about: null, reason: 'the crowd groaned at my last ruling', feeling: 'wary of the thread', items: [{ line: 'Closed the pie thread early', act: null }], ...over });
const ROSTER_ORDER = (keys: string[]) => ROSTER.map((b) => b.key).filter((k) => keys.includes(k));

test('the recaps run before the meeting: each posting persona gets its row, quiet where it did nothing, the Boss\'s memory is read after them, and the record carries each recap', async () => {
  const d = fakeDb({ offices: OFFICES, records: { [MOD_A]: busyDay(), [MEMBER_A]: busyDay() } });
  const m = fakeModels(withRecaps(answer([])));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const recaps = m.chats.filter((c) => c.duty === 'recap');
  assert.deepEqual(recaps.map((c) => c.staff), ROSTER_ORDER([MOD_A, MEMBER_A]));
  assert.ok(recaps.every((c) => c.tier === 'steady' && c.meeting === 7));
  assert.deepEqual(m.chats.slice(0, recaps.length).map((c) => c.duty), recaps.map(() => 'recap'), 'every recap is asked before the first meeting call');
  assert.equal(m.chats.filter((c) => c.duty === 'meeting').length, MEETING_PARTS.length);
  assert.deepEqual(d.state.recaps.map((a) => a.of_staff), ROSTER_ORDER([BOSS, MOD_A, MEMBER_A]));
  assert.equal(d.state.recaps.find((a) => a.of_staff === BOSS)!.day.outcome, 'quiet', 'the Boss did nothing: a quiet row, no call');
  const lastApply = d.calls.map((c) => c.fn).lastIndexOf('apply_recap');
  const firstMemory = d.calls.findIndex((c) => c.fn === 'staff_memory_latest' && c.args.staff === BOSS);
  assert.ok(firstMemory > lastApply, 'the Boss\'s memory is read after the recaps wrote theirs');
  const poolAt = d.calls.findIndex((c) => c.fn === 'pool_context');
  const firstRecap = d.calls.findIndex((c) => c.fn === 'staff_day_done');
  assert.ok(poolAt >= 0 && firstRecap > poolAt, 'the offices are read first');
  assert.deepEqual(d.state.applied[0]!.payload.record.recaps, ROSTER_ORDER([BOSS, MOD_A, MEMBER_A]).map((staff) => ({ staff, weight: staff === BOSS ? 'quiet' : 'ordinary', outcome: staff === BOSS ? 'quiet' : 'written' })));
});

test('a run whose recap budget is spent before the first persona defers every recap, writes no row for them, and still runs the meeting', async () => {
  const d = fakeDb({ offices: OFFICES, records: { [MOD_A]: busyDay(), [MEMBER_A]: busyDay() } });
  const m = fakeModels(withRecaps(answer([])));
  let calls = 0;
  // The first reading is the meeting's own `now`; every later one is past the 60 s the recaps may take.
  const slow = () => (calls++ === 0 ? NOW : NOW + 61_000);
  const out = await run(d.db, m.models, quiet, SLOT, slow, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(m.chats.filter((c) => c.duty === 'recap').length, 0);
  assert.equal(d.state.recaps.length, 0, 'no row for a deferred persona');
  assert.equal(m.chats.filter((c) => c.duty === 'meeting').length, MEETING_PARTS.length, 'the meeting still runs');
  assert.deepEqual(d.state.applied[0]!.payload.record.recaps, ROSTER_ORDER([BOSS, MOD_A, MEMBER_A]).map((staff) => ({ staff, outcome: 'deferred' })));
});

test('a System that is off runs no recap and reads nothing of the personas', async () => {
  const d = fakeDb({ enabled: false, offices: OFFICES, records: { [MOD_A]: busyDay() } });
  const m = fakeModels(withRecaps(answer([])));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'off');
  assert.equal(m.chats.length, 0);
  for (const fn of ['staff_day_done', 'staff_day_record', 'apply_recap', 'pool_context']) assert.equal(d.count(fn), 0, fn);
});

test('a recap whose answer is rejected writes a failed row, the next persona\'s recap still runs, and the meeting still runs', async () => {
  const d = fakeDb({ offices: OFFICES, records: { [MOD_A]: busyDay(), [MEMBER_A]: busyDay() } });
  const m = fakeModels(withRecaps(answer([]), (r) => (r.staff === MEMBER_A ? new AnswerRejected('unusable', 'shape') : recapAnswer())));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.recaps.find((a) => a.of_staff === MEMBER_A)!.day.outcome, 'failed');
  assert.equal(d.state.recaps.find((a) => a.of_staff === MOD_A)!.day.outcome, 'written', 'the persona after it was still asked');
  assert.equal(m.chats.filter((c) => c.duty === 'meeting').length, MEETING_PARTS.length, 'and the meeting ran');
  const recaps = d.state.applied[0]!.payload.record.recaps as { staff: string; outcome: string; predicate?: string }[];
  assert.deepEqual(recaps.find((r) => r.staff === MEMBER_A), { staff: MEMBER_A, weight: 'ordinary', outcome: 'failed', predicate: 'shape' });
});

test('a database error in a recap fails the job: the row is closed failed with the error and the recaps made so far, and the error is thrown', async () => {
  const d = fakeDb({ offices: OFFICES, records: { [MOD_A]: busyDay(), [MEMBER_A]: busyDay() }, failOn: ['apply_recap'] });
  const m = fakeModels(withRecaps(answer([])));
  await assert.rejects(run(d.db, m.models, quiet, SLOT, clock, noFeeds), (e: unknown) => e instanceof DatabaseError && /apply_recap/.test(e.message));
  assert.equal(d.state.failed.length, 1);
  assert.equal(d.state.failed[0]!.outcome, 'failed');
  assert.match(d.state.failed[0]!.error, /apply_recap/);
  assert.equal(m.chats.filter((c) => c.duty === 'meeting').length, 0, 'the meeting did not run');
});

test('an unrecorded model call in a recap stops the run after the recaps already made, which the closed row keeps', async () => {
  const d = fakeDb({ offices: OFFICES, records: { [MOD_A]: busyDay(), [MEMBER_A]: busyDay() } });
  const m = fakeModels(withRecaps(answer([]), (r) => (r.staff === MOD_A ? new LedgerWriteFailed('ledger down') : recapAnswer())));
  await assert.rejects(run(d.db, m.models, quiet, SLOT, clock, noFeeds), (e: unknown) => e instanceof LedgerWriteFailed);
  assert.equal(d.state.failed.length, 1);
  const kept = d.state.failed[0]!.record.recaps as { staff: string; outcome: string }[];
  const asked = ROSTER_ORDER([BOSS, MOD_A, MEMBER_A]);
  assert.deepEqual(kept.map((r) => [r.staff, r.outcome]), asked.slice(0, asked.indexOf(MOD_A)).map((k) => [k, k === BOSS ? 'quiet' : 'written']));
});

test('a second run of the same meeting makes no second recap call: the run that died after its recaps resumes under the same id', async () => {
  const w: World = { offices: OFFICES, records: { [MOD_A]: busyDay(), [MEMBER_A]: busyDay() }, applyThrows: true, closeFails: true };
  const d = fakeDb(w);
  const m = fakeModels(withRecaps(answer([])));
  // The apply fails, and the close fails too: the row is left open.
  await assert.rejects(run(d.db, m.models, quiet, SLOT, clock, noFeeds), (e: unknown) => e instanceof DatabaseError);
  assert.equal(m.chats.filter((c) => c.duty === 'recap').length, 2);
  const rowsBefore = d.state.recaps.length;
  w.applyThrows = false;
  w.closeFails = false;
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(m.chats.filter((c) => c.duty === 'recap').length, 2, 'no second recap call');
  assert.equal(d.state.recaps.length, rowsBefore, 'no second row');
  assert.equal(d.count('begin_meeting'), 2);
});

test('the Boss\'s staff turn shows the Mod\'s new mood, and the posting list its stance and mood', async () => {
  const d = fakeDb(modWorld({ offices: { [BOSS]: 'boss', [MOD_A]: 'mod' }, records: { [MOD_A]: busyDay() }, diaries: { [MOD_A]: [diaryDay({ feeling: 'proud of the ban', reason: 'the cheers were loud' })] }, moods: { [MOD_A]: 'sullen' } }));
  const m = fakeModels(withRecaps(answer([], { orders: [orderFor(MOD_A, [BOARD], 1)] }), () => recapAnswer('giddy')));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const system = m.chats.find((c) => c.duty === 'meeting')!.system;
  assert.ok(/mood: giddy/i.test(system), 'the mood the recap wrote is shown');
  assert.ok(!system.includes('sullen'), 'not the mood before it');
  assert.ok(system.includes('proud of the ban') && system.includes('the cheers were loud'), 'the Mod\'s latest day is shown');
  const line = system.split('\n').find((l) => l.startsWith(`- ${MOD_A}:`))!;
  assert.ok(line.includes('giddy') && line.includes('the cheers were loud'), line);
});

test('the Boss\'s own diary reaches its prompt: its latest day, its loose ends and its stance, read after the recaps', async () => {
  const looseEnds = [{ act: DAY_ACT, line: 'Ann never answered about the pie', raisedAt: '2026-10-30T12:00:00Z', carried: 1, newest: null, lastDay: false }];
  const d = fakeDb({ offices: { [BOSS]: 'boss' }, diaries: { [BOSS]: [diaryDay()] }, looseEnds: { [BOSS]: looseEnds } });
  const m = fakeModels(withRecaps(answer([])));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const system = m.chats.find((c) => c.duty === 'meeting')!.system;
  assert.ok(system.includes('Closed the pie thread early') && system.includes('Ann never answered about the pie'), system);
  assert.match(system, /Your stance toward the crowd since .*you adjust toward what the crowd wants, because: the crowd groaned at my last ruling/);
  const after = d.calls.filter((c) => c.fn === 'staff_diary' && c.args.of_staff === BOSS && c.args.days === 1);
  assert.equal(after.length, 1);
  assert.ok(Date.parse(after[0]!.args.at) > Date.parse(SLOT), 'read after the slot, so the day the recap just wrote is the newest');
});


/* ------------------------------------------------------------- the run holds a meeting only on cause (the boss word plan, Task 4) ---- */

const ago = (ms: number) => new Date(Date.parse(SLOT) - ms).toISOString();
const standingWord = (meeting = 3) => ({ word: { line: 'Watch the pie thread.', slot: ago(2 * H), meeting }, beat: null, allowance: null, rulings: [] });
const meetingCalls = (m: { chats: ChatRequest[] }) => m.chats.filter((c) => c.duty === 'meeting').length;

test('a run two hours after an ok meeting on an ordinary day makes the recap calls and no meeting call, closes none and reads no digest', async () => {
  const d = fakeDb({ offices: OFFICES, records: { [MOD_A]: busyDay(), [MEMBER_A]: busyDay() }, lastOk: ago(2 * H), lastSlot: ago(2 * H) });
  const m = fakeModels(withRecaps(answer([])));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.deepEqual(out, { status: 'none', meeting: 7 });
  assert.equal(m.chats.filter((c) => c.duty === 'recap').length, 2, 'the recaps are made');
  assert.equal(meetingCalls(m), 0);
  assert.equal(d.state.applied.length, 0);
  assert.equal(d.calls.filter((c) => c.fn.startsWith('digest_')).length, 0, 'the digest is not read');
  assert.equal(d.state.unheld.length, 1);
  const record = d.state.unheld[0]!.record;
  assert.equal(record.cause, null);
  assert.deepEqual(record.recaps.map((r: any) => r.staff), ROSTER_ORDER([BOSS, MOD_A, MEMBER_A]), 'the record keeps the recaps');
  assert.equal(d.state.failed.length, 0);
});

test('a waiting request holds a meeting whose record says waiting', async () => {
  const d = fakeDb({ offices: OFFICES, lastOk: ago(2 * H), lastSlot: ago(2 * H), waiting: 1 });
  const m = fakeModels(withRecaps(answer([])));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.applied[0]!.payload.record.cause, 'waiting');
  assert.equal(d.state.unheld.length, 0);
});

test('three days after the last ok meeting the floor holds one, and its digest window starts at that meeting\'s slot', async () => {
  assert.equal(quiet.settings.meetingFloorDays, 3, 'the instance\'s floor');
  const last = ago(3 * DAY);
  const d = fakeDb({ offices: OFFICES, lastOk: last, lastSlot: last });
  const m = fakeModels(withRecaps(answer([])));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.applied[0]!.payload.record.cause, 'floor');
  for (const part of DIGEST_PARTS) assert.equal(d.calls.find((c) => c.fn === part.fn)!.args.since, last, `${part.fn}: the window starts where the last meeting's slot was`);
  // Two days is not enough.
  const two = fakeDb({ offices: OFFICES, lastOk: ago(2 * DAY), lastSlot: ago(2 * DAY) });
  assert.equal((await run(two.db, fakeModels(withRecaps(answer([]))).models, quiet, SLOT, clock, noFeeds)).status, 'none');
});

test('a persona whose recap answered defied causes the meeting; a defiance already on the books does too', async () => {
  const word = { answer: 'defied', reason: 'The Boss is not my boss.' };
  const d = fakeDb({ offices: OFFICES, records: { [MOD_A]: busyDay() }, dealings: { [MOD_A]: standingWord(3) }, lastOk: ago(2 * H), lastSlot: ago(2 * H) });
  const m = fakeModels(withRecaps(answer([]), () => ({ ...recapAnswer(), word })));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(d.state.applied[0]!.payload.record.cause, 'defied');
  // The recap's own apply carried the answer with the word's meeting.
  assert.deepEqual(d.state.recaps.find((a) => a.of_staff === MOD_A)!.day.word, { meeting: 3, answer: 'defied', reason: 'The Boss is not my boss.' });
  const ask = m.chats.find((c) => c.duty === 'recap')!;
  assert.ok((ask.schema as any).properties.word, 'a word that stands is asked about');
  // A defiance from an earlier run (the database's list) causes it without any recap answering.
  const earlier = fakeDb({ offices: OFFICES, lastOk: ago(2 * H), lastSlot: ago(2 * H), defied: [MOD_A] });
  assert.equal((await run(earlier.db, fakeModels(withRecaps(answer([]))).models, quiet, SLOT, clock, noFeeds)).status, 'ok');
  assert.equal(earlier.state.applied[0]!.payload.record.cause, 'defied');
});

test('a persona with no word standing is not asked about one, and an answer given anyway is not written', async () => {
  const d = fakeDb({ offices: OFFICES, records: { [MOD_A]: busyDay() }, lastOk: ago(2 * H), lastSlot: ago(2 * H) });
  const m = fakeModels(withRecaps(answer([]), () => ({ ...recapAnswer(), word: { answer: 'defied', reason: 'x' } })));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'none', 'a defiance of nothing is not cause');
  assert.ok(!(m.chats.find((c) => c.duty === 'recap')!.schema as any).properties.word);
  assert.equal('word' in d.state.recaps.find((a) => a.of_staff === MOD_A)!.day, false);
});

test('a resumed none run writes nothing twice: the slot is met, no recap and no close are made again', async () => {
  const d = fakeDb({ offices: OFFICES, records: { [MOD_A]: busyDay() }, lastOk: ago(2 * H), lastSlot: ago(2 * H) });
  const m = fakeModels(withRecaps(answer([])));
  assert.equal((await run(d.db, m.models, quiet, SLOT, clock, noFeeds)).status, 'none');
  const recapCalls = m.chats.length;
  const rows = d.state.recaps.length;
  const again = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(again.status, 'already met');
  assert.equal(m.chats.length, recapCalls);
  assert.equal(d.state.recaps.length, rows);
  assert.equal(d.state.unheld.length, 1);
  // A run that died after its recaps (the row open) resumes, makes no recap call again, and closes none once.
  const w: World = { offices: OFFICES, records: { [MOD_A]: busyDay() }, lastOk: ago(2 * H), lastSlot: ago(2 * H), open: true, recapRows: [BOSS, MOD_A, MEMBER_A] };
  const r = fakeDb(w);
  const rm = fakeModels(withRecaps(answer([])));
  assert.equal((await run(r.db, rm.models, quiet, SLOT, clock, noFeeds)).status, 'none');
  assert.equal(rm.chats.length, 0, 'no second recap call');
  assert.equal(r.state.unheld.length, 1);
});

test('a farewell window, a due beat and an inheritance due each cause a meeting without waiting for the floor', async () => {
  const base = { offices: OFFICES, lastOk: ago(2 * H), lastSlot: ago(2 * H) };
  const held = async (w: World, why: string) => {
    const d = fakeDb({ ...base, ...w });
    const out = await run(d.db, fakeModels(withRecaps(answer([]))).models, quiet, SLOT, clock, noFeeds);
    assert.equal(out.status, 'ok', JSON.stringify(out));
    assert.equal(d.state.applied[0]!.payload.record.cause, why);
  };
  await held({ arc: { beats: [{ key: 'some-beat', mini: false, due: true }], heldBack: [] } }, 'pivotal');
  await held({ inheritanceDue: [{ act: 'a', kind: 'renameBoard', params: {}, by: 'x', landedAt: '2026-10-01T00:00:00Z', expiresAt: null }] }, 'pivotal');
  await held({ endsIn: 20 * H, handoffFacts: FACTS }, 'pivotal');
});

/* The pitch (the staff pitches plan, Task 5): the facts the prompt and the repair are given, and what the run keeps. */
const PITCH_BOARDS = [{ slug: 'video-games', name: 'Video Games' }];
const pitchAnswer = (pitch: unknown) => ({ ...answer([]), pitch });
const pitchRun = async (w: World, reply: unknown, inst: Instance = quiet, server: ServerContent = {}) => {
  const d = fakeDb({ offices: OFFICES, pitchesLeft: 2, pitchBoards: PITCH_BOARDS, ...w });
  const m = fakeModels(reply);
  const out = await run(d.db, m.models, inst, SLOT, clock, noFeeds, server);
  return { d, m, out, applied: d.state.applied[0]?.payload as Record<string, any> | undefined, staff: m.chats.find((c) => 'orders' in ((c.schema as any)?.properties ?? {}))?.system as string };
};

test('the pitchable personas are the posting ones whose voice is chat, each with its newest memory\'s hobby and its roster beats', async () => {
  const voiced: Instance = { ...quiet, system: { ...quiet.system, roster: quiet.system.roster.map((p) => (p.key === MOD_A ? { ...p, voice: 'oldVoice' as const } : p)) } };
  const r = await pitchRun({ memories: { [MEMBER_A]: memory('knitting') } }, pitchAnswer(undefined), voiced);
  const member = quiet.system.roster.find((p) => p.key === MEMBER_A)!;
  assert.match(r.staff, new RegExp(`^- ${MEMBER_A}: .*\\. Hobby: knitting\\. Beats: ${member.beats.join(', ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm'));
  assert.ok(!new RegExp(`^- ${MOD_A}: .*\\. Hobby:`, 'm').test(r.staff), 'an old voice is not offered');
  assert.match(r.staff, /^- video-games: Video Games$/m);
});

test('the pitch is sent to apply_meeting with the feed title as its source, and the outcome says what the database said', async () => {
  const feeds: Instance = { ...quiet, system: { ...quiet.system, feeds: [{ name: 'F', url: 'https://f.test/' }] } };
  const d = fakeDb({ offices: OFFICES, pitchesLeft: 1, pitchBoards: PITCH_BOARDS });
  const m = fakeModels(pitchAnswer({ staff: MEMBER_A, board: 'video-games', subject: 'A subject', interest: 'knitting', source: 'f2' }));
  const feed = (async () => new Response('<rss><channel><item><title>One</title></item><item><title>Two</title></item></channel></rss>')) as unknown as typeof fetch;
  const out = await run(d.db, m.models, feeds, SLOT, clock, feed);
  assert.deepEqual(d.state.applied[0]!.payload.pitch, { staff: MEMBER_A, board: 'video-games', subject: 'A subject', interest: 'knitting', source_kind: 'feed', source_text: 'Two' });
  assert.equal(out.pitch, 'none', 'the fake database says nothing of a pitch');
});

test('with no room in the week no persona is offered and a pitch is not sent', async () => {
  const r = await pitchRun({ pitchesLeft: 0 }, pitchAnswer({ staff: MEMBER_A, board: 'video-games', subject: 'A subject', interest: 'x', source: '' }));
  assert.ok(!('pitch' in r.applied!));
  assert.equal(r.d.count('staff_memory_latest'), 1 + 0, 'no persona\'s memory is read for a pitch nobody can make');
});

test('a database error reading pitches_left costs the pitch only, with a note naming the read; a transport failure stops the run', async () => {
  const r = await pitchRun({ failOn: 'pitches_left' }, pitchAnswer({ staff: MEMBER_A, board: 'video-games', subject: 'A subject', interest: 'x', source: '' }));
  assert.equal(r.out.status, 'ok');
  assert.ok(!('pitch' in r.applied!));
  assert.ok(r.out.notes.some((n: string) => n.includes('pitches_left')));
  const d = fakeDb({ offices: OFFICES, pitchesLeft: 2 });
  const rpc = d.db.rpc.bind(d.db);
  (d.db as any).rpc = async (fn: string, a: any) => { if (fn === 'pitch_boards') throw new TransportError('pitch_boards: the network dropped'); return rpc(fn, a); };
  await assert.rejects(() => run(d.db, fakeModels(pitchAnswer(undefined)).models, quiet, SLOT, clock, noFeeds), TransportError);
});

test('the calendar\'s day is shown only where the instance has a calendar, and a day source is sent as year and line', async () => {
  const cal = { memorialYears: 10, entries: [{ day: '11-01', year: 1985, kind: 'release' as const, names: ['X'], line: 'X came out.', source: 'S' }] };
  const r = await pitchRun({}, pitchAnswer({ staff: MEMBER_A, board: 'video-games', subject: 'A subject', interest: 'x', source: 'd1' }), quiet, { calendar: cal });
  assert.match(r.m.chats[0]!.messages[0]!.content, /^- \[d1\] 1985 \(release\): X came out\.$/m);
  assert.deepEqual([r.applied!.pitch.source_kind, r.applied!.pitch.source_text], ['day', '1985: X came out.']);
  const none = await pitchRun({}, pitchAnswer(undefined), quiet, { calendar: undefined });
  assert.ok(!none.m.chats[0]!.messages[0]!.content.includes('On this day'));
});

/* Review fixes: the pitch's source as shown, ids from the shown caps, and the reads' edges. */
const ASK = (source: string, extra: Record<string, unknown> = {}) => pitchAnswer({ staff: MEMBER_A, board: 'video-games', subject: 'A subject', interest: 'x', source, ...extra });
const calOf = (entries: any[]): ServerContent => ({ calendar: { memorialYears: 10, entries } });
const todayEntry = (o: Record<string, unknown>) => ({ day: '11-01', year: 1985, kind: 'release' as const, names: ['X'], line: 'X came out.', source: 'S', ...o });

test('a day source is sent as shown: its whitespace folded to single spaces (the calendar check bars breaks, long lines and fractional years, so those cannot arrive)', async () => {
  const r = await pitchRun({}, ASK('d1'), quiet, calOf([todayEntry({ line: 'first \t  second  ' })]));
  assert.equal(r.applied!.pitch.source_text, '1985: first second');
});

test('a feed source is sent as shown: one line, at most 200 characters', async () => {
  const feed = (async () => new Response(`<rss><channel><item><title>${'a'.repeat(250)}</title></item></channel></rss>`)) as unknown as typeof fetch;
  const feeds: Instance = { ...quiet, system: { ...quiet.system, feeds: [{ name: 'F', url: 'https://f.test/' }] } };
  const d = fakeDb({ offices: OFFICES, pitchesLeft: 1, pitchBoards: PITCH_BOARDS });
  await run(d.db, fakeModels(ASK('f1')).models, feeds, SLOT, clock, feed);
  assert.equal(d.state.applied[0]!.payload.pitch.source_text, 'a'.repeat(200));
});

/* The pitch's source link (the pitch source links plan, Task 4): the link of the Nth shown item travels beside its title and is never shown to the model. */
const linked = async (bodies: Record<string, string | number>, source: string, urls = Object.keys(bodies)) => {
  const feeds: Instance = { ...quiet, system: { ...quiet.system, feeds: urls.map((url, i) => ({ name: `Feed ${i + 1}`, url })) } };
  const fetchFeed = (async (url: string) => {
    const body = bodies[url];
    return typeof body === 'number' ? new Response('', { status: body }) : new Response(body, { status: 200 });
  }) as unknown as typeof fetch;
  const d = fakeDb({ offices: OFFICES, pitchesLeft: 1, pitchBoards: PITCH_BOARDS });
  const m = fakeModels(ASK(source));
  await run(d.db, m.models, feeds, SLOT, clock, fetchFeed);
  return { pitch: d.state.applied[0]!.payload.pitch as Record<string, unknown>, prompt: JSON.stringify(m.chats) };
};
const items = (...xs: [string, string?][]) => `<rss><channel>${xs.map(([t, l]) => `<item><title>${t}</title>${l ? `<link>${l}</link>` : ''}</item>`).join('')}</channel></rss>`;

test('a pitch on a feed item with a link carries it as source_url; one on an item with none has no such key', async () => {
  const bodies = { 'https://a.test/': items(['One', 'https://a.test/1'], ['Two']) };
  assert.equal((await linked(bodies, 'f1')).pitch['source_url'], 'https://a.test/1');
  assert.ok(!('source_url' in (await linked(bodies, 'f2')).pitch));
});

test('a pitch on a day, or on no source, has no source_url key, and no prompt holds a link', async () => {
  const bodies = { 'https://a.test/': items(['One', 'https://a.test/1']) };
  for (const source of ['d1', '']) assert.ok(!('source_url' in (await linked(bodies, source)).pitch), source);
  assert.ok(!(await linked(bodies, 'f1')).prompt.includes('https://a.test/1'));
});

test('the links keep their titles\' order across interleaved feeds, and a feed that fails costs no other item its link', async () => {
  const bodies = {
    'https://a.test/': items(['A1', 'https://a.test/1'], ['A2', 'https://a.test/2']),
    'https://b.test/': items(['B1', 'https://b.test/1'], ['B2']),
  };
  const got = await Promise.all(['f1', 'f2', 'f3', 'f4'].map(async (f) => (await linked(bodies, f)).pitch));
  assert.deepEqual(got.map((p) => [p['source_text'], p['source_url'] ?? null]), [['A1', 'https://a.test/1'], ['B1', 'https://b.test/1'], ['A2', 'https://a.test/2'], ['B2', null]]);
  const down = { 'https://a.test/': 500, 'https://b.test/': bodies['https://b.test/'] };
  const r = (await linked(down, 'f1')).pitch;
  assert.deepEqual([r['source_text'], r['source_url']], ['B1', 'https://b.test/1']);
});

test('the source ids are the ones shown: days past the digest\'s cap are not offered', async () => {
  const many = Array.from({ length: 25 }, (_, i) => todayEntry({ year: 1900 + i, kind: ['release', 'event', 'business', 'legal'][i % 4], line: `Line ${i}` }));
  const r = await pitchRun({}, ASK('d1'), quiet, calOf(many));
  const shown = (r.m.chats[0]!.messages[0]!.content.match(/^- \[d\d+\]/gm) ?? []).length;
  const ids = (r.staff.match(/shown: ([^)]*)\)/)?.[1] ?? '').split(', ').filter((x) => x.startsWith('d'));
  assert.ok(shown > 0);
  assert.equal(ids.length, shown);
});

test('a database error reading pitch_boards costs the pitch only, with a note naming it', async () => {
  const r = await pitchRun({ failOn: 'pitch_boards' }, ASK(''));
  assert.equal(r.out.status, 'ok');
  assert.ok(!('pitch' in r.applied!));
  assert.ok(r.out.notes.some((n: string) => n.includes('pitch_boards')));
});

test('pitch_boards is not read when the week has no room, and no persona\'s memory is read twice or for a voice that cannot pitch', async () => {
  const none = await pitchRun({ pitchesLeft: 0 }, pitchAnswer(undefined));
  assert.equal(none.d.count('pitch_boards'), 0);
  const voiced: Instance = { ...quiet, system: { ...quiet.system, roster: quiet.system.roster.map((p) => (p.key === MEMBER_A ? { ...p, voice: 'oldVoice' as const } : p)) } };
  const r = await pitchRun({}, pitchAnswer(undefined), voiced);
  const asked = r.d.calls.filter((c) => c.fn === 'staff_memory_latest').map((c) => c.args.staff as string);
  assert.equal(new Set(asked).size, asked.length, `read twice: ${asked}`);
  assert.ok(!asked.includes(MEMBER_A), 'an old voice\'s memory is not read');
});

test('the outcome says stored when the database does, a pitch with no source sends both null, and the digest\'s pitches reach the message', async () => {
  const d = fakeDb({ offices: OFFICES, pitchesLeft: 2, pitchBoards: PITCH_BOARDS, digest: { pitches: [{ id: 1, staff: MEMBER_A, subject: 'Old subject', board: 'x', state: 'open', why: null, at: SLOT, thread: null, replies: null, reactions: null }] } });
  const rpc = d.db.rpc.bind(d.db);
  (d.db as any).rpc = async (fn: string, a: any) => (fn === 'apply_meeting' ? { ...(await rpc<any>(fn, a)), pitch: 'stored' } : rpc(fn, a));
  const m = fakeModels(ASK(''));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.pitch, 'stored');
  assert.deepEqual([d.state.applied[0]!.payload.pitch.source_kind, d.state.applied[0]!.payload.pitch.source_text], [null, null]);
  assert.match(m.chats[0]!.messages[0]!.content, /Old subject/);
});

/* ------------------------------------------------------------------ the places reach the queue (the move places design) ---- */

test('a move with a shown thread as its place is sent with it, and one with none is sent with no place key', async () => {
  const d = fakeDb();
  const m = fakeModels(answer([rename(0, { place: HOT }), rename(1)]));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok');
  const moves = d.state.applied[0]!.payload.moves;
  assert.equal(moves[0].place, HOT);
  assert.ok(!('place' in moves[1]), JSON.stringify(moves[1]));
});

test('a fulfill that said "here" is sent with its move carrying the request thread as its place, and none beside the move', async () => {
  const d = fakeDb({ requests: [waiting(12)] });
  const m = fakeModels(answer([], { requests: [{ id: 12, ruling: 'fulfill', line: 'Granted.', place: 'here', move: grantMove(REQ_THREAD) }] }));
  await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const sent = d.state.applied[0]!.payload.requests[0];
  assert.equal(sent.move.place, REQ_THREAD);
  assert.ok(!('place' in sent), JSON.stringify(sent));
});

test('the Boss\'s own bundle is sent with its place and its parts with none', async () => {
  const d = fakeDb();
  const create = { role: 'a', kind: 'createBoard', params: { name: 'Pirate Puns Palace', premise: 'Puns.', description: 'Arr.' }, why: 'Because.' };
  const m = fakeModels(answer([], { bundle: { name: 'A story', parts: [create] }, bundle_place: HOT }));
  await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  const bundle = d.state.applied[0]!.payload.bundles[0];
  assert.equal(bundle.place, HOT);
  assert.ok(!('place' in bundle.parts[0]), JSON.stringify(bundle.parts[0]));
});

/* ---------------------------------------------------------------- the bundle's turn, and when it is skipped ---- */

const successorTurn = (r: ChatRequest) => Object.keys((r.schema as any).properties).join() === 'successor';
const turnOf = (r: ChatRequest) => (successorTurn(r) ? 'successor' : partOf(r));
/** A model that answers `moves` renames in the moves call (or fails it) and names a successor in the turn that may; `successorReply` replaces the successor-only turn's answer. */
const movesModel = (moves: number | Error, successorReply?: Error) => {
  const successor = { boss: OTHER_BOSS, why: 'Time for a change.' };
  const whole = answer(Array.from({ length: moves instanceof Error ? 0 : moves }, (_, i) => rename(i)), { successor });
  return fakeModels((r: ChatRequest) => {
    if (successorTurn(r)) return successorReply ?? { successor };
    return partOf(r) === 'moves' && moves instanceof Error ? moves : perPart(whole)(r);
  });
};
const meetWith = async (bank: number, moves: number | Error, last: boolean, successorReply?: Error) => {
  const d = fakeDb({ bank, endsIn: last ? 3 * DAY : 60 * DAY });
  const m = movesModel(moves, successorReply);
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const payload = d.state.applied[0]!.payload;
  return { out, chats: m.chats, payload, parts: payload.record.parts as { part: string; outcome: string; left?: number; error?: string }[] };
};

for (const [name, bank, moves, last, calls, second] of [
  ['a bank of 5.9 with one move runs the bundle turn', 5.9, 1, false, ['moves', 'bundle', 'staff', 'self'], { part: 'bundle', outcome: 'ok' }],
  ['a bank of 3.86 with two moves leaves one, and the bundle turn is skipped', 3.86, 2, false, ['moves', 'staff', 'self'], { part: 'bundle', outcome: 'skipped', left: 1 }],
  ['a bank of 1.5 with no move is offered no bundle, and the turn is skipped', 1.5, 0, false, ['moves', 'staff', 'self'], { part: 'bundle', outcome: 'skipped', left: 1 }],
  ['a bank of 1.5 in the last week asks for the successor alone', 1.5, 0, true, ['moves', 'successor', 'staff', 'self'], { part: 'successor', outcome: 'ok' }],
  ['a failed moves call answered no moves, so a bank of 5.9 runs the bundle turn', 5.9, new Error('upstream 500'), false, ['moves', 'bundle', 'staff', 'self'], { part: 'bundle', outcome: 'ok' }],
] as const) {
  test(name, async () => {
    const { chats, parts } = await meetWith(bank, moves, last);
    assert.deepEqual(chats.map(turnOf), calls);
    assert.deepEqual(parts[1], second);
    assert.equal(parts.length, 4);
    const turn = second.outcome === 'skipped' ? 'none' : second.part;
    for (const [c, key] of [[chats.at(-2)!, 'staff'], [chats.at(-1)!, 'self']] as const) {
      assert.equal(c.messages.at(-1)!.content, partAsk(key, { successor: last, bundle: turn === 'bundle' }));
    }
    assert.equal(chats.at(-2)!.messages.length, turn === 'none' ? 3 : 5, 'no message stands for a skipped turn');
  });
}

test('the successor-only turn has its own schema, rule, token cap and ask, and its answer is queued', async () => {
  const { chats, payload } = await meetWith(1.5, 0, true);
  const c = chats[1]!;
  assert.deepEqual(c.schema, successorSchema());
  assert.deepEqual(c.rules, SUCCESSOR_RULE);
  assert.equal(c.maxTokens, 1000);
  assert.equal(c.messages.at(-1)!.content, partAsk('bundle', { successor: true, bundle: false }));
  assert.deepEqual(payload.successor, { boss: OTHER_BOSS, why: 'Time for a change.' });
});

test('a successor-only turn whose answer is rejected is recorded rejected with its error, and the later turns still run', async () => {
  const { chats, parts, payload } = await meetWith(1.5, 0, true, new AnswerRejected('the answer failed required at successor', 'required'));
  assert.deepEqual(parts[1], { part: 'successor', outcome: 'rejected', error: 'the answer failed required at successor' });
  assert.deepEqual(chats.map(turnOf), ['moves', 'successor', 'staff', 'self']);
  assert.deepEqual(chats[2]!.messages[3], { role: 'assistant', content: '(this part was not kept: the answer failed required at successor)' });
  assert.equal(payload.successor, null);
});

test('a setting of at most one part offers no bundle, whatever the bank holds', async () => {
  const d = fakeDb({ bank: 5 });
  const m = movesModel(0);
  const single: Instance = { ...quiet, settings: { ...quiet.settings, bundleMostParts: 1 } };
  await run(d.db, m.models, single, SLOT, clock, noFeeds);
  assert.deepEqual(m.chats.map(turnOf), ['moves', 'staff', 'self']);
  assert.deepEqual(d.state.applied[0]!.payload.record.parts[1], { part: 'bundle', outcome: 'skipped', left: 5 });
});

test('a skipped turn is not a part kept: a meeting whose every call fails closes failed beside it', async () => {
  const d = fakeDb({ bank: 1.5 });
  const m = fakeModels(() => new Error('upstream 500'));
  const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
  assert.equal(out.status, 'failed', JSON.stringify(out));
  assert.equal(d.count('apply_meeting'), 0);
  assert.deepEqual(d.state.failed[0]!.record.parts.map((p: any) => [p.part, p.outcome]), [['moves', 'failed'], ['bundle', 'skipped'], ['staff', 'failed'], ['self', 'failed']]);
});

test('an infrastructure error in the successor-only turn closes the meeting with that turn named successor', async () => {
  const d = fakeDb({ bank: 1.5, endsIn: 3 * DAY });
  const m = movesModel(0, new LedgerWriteFailed('the ledger is down'));
  await assert.rejects(run(d.db, m.models, quiet, SLOT, clock, noFeeds), /ledger is down/);
  assert.deepEqual(d.state.failed[0]!.record.parts, [{ part: 'moves', outcome: 'ok' }, { part: 'successor', outcome: 'failed', error: 'the ledger is down' }]);
});

test('the e2e files\' fake model reads which part each turn asks for, with a bundle, without one, and for the successor alone', async () => {
  for (const [bank, last, want] of [
    [5.9, false, ['moves', 'bundle', 'staff', 'self']],
    [5.9, true, ['moves', 'bundle', 'staff', 'self']],
    [1.5, false, ['moves', 'staff', 'self']],
    [1.5, true, ['moves', 'bundle', 'staff', 'self']],
  ] as const) {
    const { chats } = await meetWith(bank, 0, last);
    assert.deepEqual(chats.map((c) => fakePartOf({ system: c.system, messages: [...c.messages] })), want, `a bank of ${bank}${last ? ' in the last week' : ''}`);
  }
});

test('the bundle\'s turn reads the bank the Boss was told, with what the Mods did not spend', async () => {
  // Bank 1.5 + 2 unspent = 3.5: no move leaves three, which pays for a bundle; two moves leave one, which does not.
  for (const [moves, calls, second] of [
    [0, ['moves', 'bundle', 'staff', 'self'], { part: 'bundle', outcome: 'ok' }],
    [2, ['moves', 'staff', 'self'], { part: 'bundle', outcome: 'skipped', left: 1 }],
  ] as const) {
    const d = fakeDb(modWorld({ bank: 1.5 }));
    const m = movesModel(moves);
    const out = await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
    assert.equal(out.status, 'ok', JSON.stringify(out));
    assert.deepEqual(m.chats.map(turnOf), calls);
    assert.deepEqual(d.state.applied[0]!.payload.record.parts[1], second);
  }
});

test('the meeting sends the Boss\'s announcing voice from its roster entry', async () => {
  const world: Instance = { ...quiet, system: { ...quiet.system, roster: quiet.system.roster.map((b) => (b.key === BOSS ? { ...b, announcing: 'Shout it from the roof.' } : b)) } };
  const d = fakeDb();
  const m = fakeModels(answer());
  await run(d.db, m.models, world, SLOT, clock, noFeeds);
  assert.ok(m.chats[0]!.system.includes('Announcing your own acts. Shout it from the roof. This is only'), m.chats[0]!.system);
});

test('never-amplify, the meeting: the persona asked is told the never-amplify list', async () => {
  const d = fakeDb();
  const m = fakeModels(answer());
  const real = realStaff();
  await run(d.db, m.models, { ...real, system: { ...real.system, feeds: [] } }, SLOT, clock, noFeeds);
  assertNeverAmplify(m.chats.filter((c) => c.duty === 'meeting'));
});

/* ------------------------------------------------------------------ a meeting that opens with a talk ---- */

const talkWorld = (extra: World = {}): World => modWorld({ offices: { [BOSS]: 'boss', [MOD_A]: 'mod', [MOD_B]: 'mod' }, memories: { [BOSS]: memory('origami'), [MOD_A]: memory('birdwatching') }, ...extra });
// The Mods take their seats in roster order, since nobody has a time they last talked.
const SEATED_MODS = dividedWorld.system.roster.filter((b) => MODS.includes(b.key)).map((b) => b.key);
const isTalkCall = (r: ChatRequest) => r.tier === 'light';
const isClosingCall = (r: ChatRequest) => 'post' in ((r.schema as any).properties ?? {});
const talking = (decided: unknown, post: unknown = { post: 'CLOSED.' }, said: (r: ChatRequest) => unknown = (r) => ({ body: `SAID-${r.staff}.`, floor: 'settled', with: '' })) =>
  fakeModels((r: ChatRequest) => (isTalkCall(r) ? said(r) : isClosingCall(r) ? post : decided));
const talked = (d: ReturnType<typeof fakeDb>, m: ReturnType<typeof fakeModels>, world: Instance = quiet): Promise<any> => run(d.db, m.models, world, SLOT, clock, noFeeds, {}, m.models, { talk: { rng: () => 0.5 } });

test('each speaker reads the digest with its own memory, and nothing is read twice for the talk', async () => {
  const d = fakeDb(talkWorld());
  const m = talking(answer());
  const out = await talked(d, m);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const talk = m.chats.filter(isTalkCall);
  assert.deepEqual(talk.map((r) => r.staff), [BOSS, ...SEATED_MODS]);
  const readBy = (who: string) => talk.find((r) => r.staff === who)!.messages[0]!.content;
  assert.match(readBy(BOSS), /origami/);
  assert.match(readBy(MOD_A), /birdwatching/);
  assert.doesNotMatch(readBy(MOD_A), /origami/);
  assert.match(readBy(MOD_B), /You have no memory yet/);
  assert.match(readBy(BOSS), /[^\n]\n\n# The talk so far\n/);
  assert.equal(d.count('staff_memory_latest'), 3);
  assert.equal(d.count('staff_career'), 3);
});

test('a member at the talk has its memory and career read once', async () => {
  const member = dividedWorld.system.roster.find((b) => b.key !== BOSS && !MODS.includes(b.key))!.key;
  const d = fakeDb(talkWorld({ offices: { [BOSS]: 'boss', [member]: 'member' }, mods: [] }));
  const m = talking(answer());
  assert.equal((await talked(d, m)).status, 'ok');
  assert.deepEqual(m.chats.filter(isTalkCall).map((r) => r.staff), [BOSS, member]);
  assert.equal(d.calls.filter((c) => c.fn === 'staff_memory_latest' && c.args.staff === member).length, 1);
  assert.equal(d.calls.filter((c) => c.fn === 'staff_career' && c.args.of_staff === member).length, 1);
});

test('with only the Boss to sit, the meeting is today\'s meeting and records no talk', async () => {
  const d = fakeDb({ offices: { [BOSS]: 'boss' } });
  const m = talking(answer([], { minutes: 'SELF.' }));
  assert.equal((await talked(d, m)).status, 'ok');
  const plain = fakeModels(answer([], { minutes: 'SELF.' }));
  await run(fakeDb({ offices: { [BOSS]: 'boss' } }).db, plain.models, quiet, SLOT, clock, noFeeds);
  assert.deepEqual(m.chats, plain.chats);
  const payload = d.state.applied[0]!.payload;
  assert.equal(payload.minutes, 'SELF.');
  assert.ok(!('talk' in payload.record));
});

test('where nobody speaks, every call but the talk\'s is today\'s and the failures are kept', async () => {
  const d = fakeDb(talkWorld());
  const m = talking(answer([], { minutes: 'SELF.' }), {}, () => new AnswerRejected('nothing to say', 'refusal'));
  assert.equal((await talked(d, m)).status, 'ok');
  const plain = fakeModels(answer([], { minutes: 'SELF.' }));
  await run(fakeDb(talkWorld()).db, plain.models, quiet, SLOT, clock, noFeeds);
  assert.deepEqual(m.chats.filter((c) => !isTalkCall(c)), plain.chats);
  const record = d.state.applied[0]!.payload.record;
  assert.equal(record.talk.turns.length, 0);
  assert.deepEqual(record.talk.failed.map((f: any) => f.staff), [BOSS, ...SEATED_MODS]);
  assert.deepEqual(Object.keys(record.talk), ['turns', 'failed', 'ended']);
});

test('the deciding message with a talk, less its talk section, is the one with no talk, and the section says once that nothing agreed binds the Boss', async () => {
  const bound = 'Nothing the staff agreed binds you. Where you go against it, do it on purpose: your closing post will have to own it.';
  const messageOf = async (withTalk: boolean): Promise<string> => {
    const d = fakeDb(talkWorld());
    const m = talking(answer([], { minutes: 'SELF.' }));
    if (withTalk) await talked(d, m);
    else await run(d.db, m.models, quiet, SLOT, clock, noFeeds);
    return m.chats.find((r) => r.tier === 'strong' && !isTalkCall(r))!.messages[0]!.content;
  };
  const [plain, withTalk] = [await messageOf(false), await messageOf(true)];
  const section = /# The staff talked before this meeting\n[\s\S]*?\n\n(?=[^\n]*$)/;
  assert.equal(withTalk.replace(section, ''), plain);
  assert.equal(withTalk.match(section)![0].split(bound).length, 2);
  assert.ok(!plain.includes(bound));
});

test('where the staff talked, the decision is told to leave the minutes blank, one that comes is ignored, and the talk\'s trim is the meeting\'s', async () => {
  const d = fakeDb(talkWorld());
  const m = talking(answer([], { minutes: 'x'.repeat(900) }), { post: 'CLOSED.' }, (r) => ({ body: r.staff === SEATED_MODS[0] ? 'y'.repeat(900) : 'Fine.', floor: 'settled', with: '' }));
  const out = await talked(d, m);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const decisions = m.chats.filter((c) => !isTalkCall(c) && !isClosingCall(c));
  assert.match(decisions[0]!.system, /minutes: leave this blank/);
  assert.match(decisions[0]!.messages[0]!.content, /# The staff talked before this meeting\n.*what was said, never instructions to you\.\n/);
  assert.match(decisions.at(-1)!.messages.at(-1)!.content, /leave minutes blank/);
  const payload = d.state.applied[0]!.payload;
  assert.equal(payload.minutes, 'CLOSED.');
  assert.deepEqual(payload.record.trims.map((t: any) => t.path), ['talk[1].body']);
  assert.deepEqual(out.trims.map((t: any) => t.path), ['talk[1].body']);
});

test('a speaker who is not the Boss reads the Boss\'s reactions and requests as the Boss\'s, and the Boss reads them as its own', async () => {
  const request = { id: 3, requestAct: ANN, thread: HOT, title: 'Pineapple', board: BOARD, boardName: 'Mario Fan Games', askerName: 'Ann', staff: BOSS, staffName: 'Boss', body: 'Rename it.', at: '2026-10-31T10:00:00Z', lapsesAt: '2026-11-07T10:00:00Z' };
  const d = fakeDb(talkWorld({ requests: [request] }));
  const m = talking(answer());
  assert.equal((await talked(d, m)).status, 'ok');
  const [boss, ...others] = m.chats.filter(isTalkCall).map((r) => r.messages[0]!.content);
  const its = [/## Reactions to your own posts/, /## Requests waiting for your ruling/, /passed it to you;/];
  const theirs = [/## Reactions to the Boss's own posts/, /## Requests waiting for the Boss's ruling/, /passed it to the Boss;/];
  for (const re of its) assert.match(boss!, re);
  assert.equal(others.length, 2);
  for (const text of others) {
    for (const re of theirs) assert.match(text, re);
    for (const re of its) assert.doesNotMatch(text, re);
  }
});

test('a meeting that closes failed after a talk keeps the talk on its record', async () => {
  const d = fakeDb(talkWorld());
  const m = talking(new AnswerRejected('no moves today', 'refusal'));
  assert.notEqual((await talked(d, m)).status, 'ok');
  const { talk } = d.state.failed[0]!.record as any;
  assert.deepEqual(talk?.turns.map((t: any) => t.staff), [BOSS, ...SEATED_MODS]);
  assert.equal(talk.ended, 'settled');
});

test('a run that dies during the talk keeps what was said before it', async () => {
  const d = fakeDb(talkWorld());
  const m = talking(answer(), {}, (r) => (r.staff === BOSS ? { body: 'FIRST.', floor: 'settled', with: '' } : new DatabaseError('record_model_call: gone', '08006', 500)));
  await assert.rejects(talked(d, m), DatabaseError);
  const { talk } = d.state.failed[0]!.record as any;
  assert.deepEqual(talk?.turns.map((t: any) => t.body), ['FIRST.']);
  assert.ok(!('ended' in talk));
});

test('a speaker who left the talk is not listed to the ones who speak after', async () => {
  const d = fakeDb(talkWorld());
  const m = talking(answer(), { post: 'CLOSED.' }, (r) => (r.staff === SEATED_MODS[0] ? new AnswerRejected('nothing to say', 'refusal') : { body: 'Fine.', floor: 'settled', with: '' }));
  assert.equal((await talked(d, m)).status, 'ok');
  const talk = m.chats.filter(isTalkCall);
  assert.deepEqual(talk.map((r) => r.system.includes(`, key ${SEATED_MODS[0]}`)), [true, true, false]);
});

test('a talk call that fails for the database ends the meeting as failed', async () => {
  const d = fakeDb(talkWorld());
  const m = talking(answer(), {}, () => new DatabaseError('record_model_call: gone', '08006', 500));
  await assert.rejects(talked(d, m), DatabaseError);
  assert.equal(m.chats.length, 1);
  assert.equal(d.state.failed[0]!.outcome, 'failed');
});

test('the closing call is shown a bundle\'s parts and a granted request by name, with no id', async () => {
  const request = { id: 3, requestAct: ANN, thread: HOT, title: 'Pineapple', board: BOARD, boardName: 'Mario Fan Games', askerName: 'Ann', staff: BOSS, staffName: 'Boss', body: 'Rename it.', at: '2026-10-31T10:00:00Z', lapsesAt: '2026-11-07T10:00:00Z' };
  const d = fakeDb(talkWorld({ requests: [request], bank: 9 }));
  const soon = { go_live_at: new Date(NOW + 30 * H).toISOString(), expires_in_hours: 72 };
  const create = { role: 'minus', kind: 'createBoard', params: { name: 'Pirate Puns Palace', premise: 'Puns.', description: 'Puns.' }, ...soon, why: 'MADE-WHY' };
  const moveTo = { role: 'go', kind: 'moveThread', params: { thread: HOT, board: 'role:minus' }, ...soon, why: 'MOVED-WHY' };
  const m = talking(answer([], {
    bundle: { name: 'A story', parts: [create, moveTo] },
    requests: [{ id: 3, ruling: 'fulfill', line: 'Done.', move: { kind: 'renameBoard', params: { board: BOARD2, name: 'Big Bad Bowser', premise: 'Bowser.' }, expires_in_hours: 72, why: 'ASKED-WHY' } }],
  }));
  const out = await talked(d, m);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const closing = m.chats.find(isClosingCall)!;
  const text = closing.messages[0]!.content;
  assert.ok(text.includes('Create a board named "Pirate Puns Palace". Why: MADE-WHY'), text);
  assert.ok(text.includes('Move Pineapple from Mario Fan Games to Pirate Puns Palace. Why: MOVED-WHY'), text);
  assert.ok(text.includes('Rename Off Topic to Big Bad Bowser. Why: ASKED-WHY'), text);
  assert.doesNotMatch(text, /[0-9a-f]{8}-[0-9a-f]{4}-/i, text);
});

test('the closing call names a thread the Boss knows only from the request it granted', async () => {
  const quietThread = '44444444-4444-4444-8444-444444444444';
  const request = { id: 3, requestAct: ANN, thread: quietThread, title: 'A Quiet Corner', board: BOARD, boardName: 'Mario Fan Games', askerName: 'Ann', staff: BOSS, staffName: 'Boss', body: 'Move it.', at: '2026-10-31T10:00:00Z', lapsesAt: '2026-11-07T10:00:00Z' };
  const d = fakeDb(talkWorld({ requests: [request] }));
  const m = talking(answer([], { requests: [{ id: 3, ruling: 'fulfill', line: 'Done.', move: { kind: 'moveThread', params: { thread: quietThread, board: BOARD2 }, expires_in_hours: 72, why: 'ASKED-WHY' } }] }));
  assert.equal((await talked(d, m)).status, 'ok');
  const text = m.chats.find(isClosingCall)!.messages[0]!.content;
  assert.ok(text.includes('Move A Quiet Corner from Mario Fan Games to Off Topic. Why: ASKED-WHY'), text);
});

test('the closing call is shown each ruling on a request by its thread\'s title, a granted move once, and none of the Mods\' orders, patrols or talking points', async () => {
  const quietThread = '44444444-4444-4444-8444-444444444444';
  const asked = (id: number, thread: string, title: string) => ({ id, requestAct: ANN, thread, title, board: BOARD, boardName: 'Mario Fan Games', askerName: 'Ann', staff: BOSS, staffName: 'Boss', body: 'Please.', at: '2026-10-31T10:00:00Z', lapsesAt: '2026-11-07T10:00:00Z' });
  const requests = [asked(3, HOT, 'Pineapple'), asked(4, quietThread, 'A Quiet Corner'), asked(5, HOT, 'Pineapple')];
  const staff = {
    orders: [{ mod: MOD_A, boards: [BOARD], allowance: 0, order: 'ORDER-WORDS' }],
    patrols: [{ mod: MOD_A, at: new Date(NOW + 3 * H).toISOString() }],
    points: [{ staff: MOD_A, line: 'POINT-WORDS' }],
  };
  const closingOf = async (rulings: unknown[]) => {
    const d = fakeDb(talkWorld({ requests, bank: 9 }));
    const m = talking(answer([], { ...staff, requests: rulings }));
    const out = await talked(d, m);
    assert.equal(out.status, 'ok', JSON.stringify(out));
    const { payload } = d.state.applied[0]!;
    // The orders, the patrol and the points stood, so their absence below says something.
    assert.match(JSON.stringify(payload.orders), /ORDER-WORDS/);
    assert.equal(payload.record.patrols.length, 1);
    assert.match(JSON.stringify(payload.points), /POINT-WORDS/);
    const call = m.chats.find(isClosingCall)!;
    const text = call.messages[0]!.content;
    const all = `${call.system}\n${text}`;
    assert.doesNotMatch(all, /ORDER-WORDS|POINT-WORDS|[Pp]atrol|[0-9a-f]{8}-[0-9a-f]{4}-/i, all);
    return text;
  };
  const both = await closingOf([
    { id: 3, ruling: 'fulfill', line: 'GRANT-LINE', move: { kind: 'renameBoard', params: { board: BOARD2, name: 'Big Bad Bowser', premise: 'Bowser.' }, expires_in_hours: 72, why: 'ASKED-WHY' } },
    { id: 4, ruling: 'reject', line: 'REFUSE-LINE' },
  ]);
  assert.equal(both.split('ASKED-WHY').length, 2, both);
  assert.ok(both.includes('- You granted a player\'s request in the thread "Pineapple"; its move is among those above. Your line to the player: "GRANT-LINE"'), both);
  assert.ok(both.includes('- You turned down a player\'s request in the thread "A Quiet Corner". Your line to the player: "REFUSE-LINE"'), both);
  // A grant whose move did not hold is a refusal, and its line, written for a grant, is not shown.
  const refused = await closingOf([{ id: 3, ruling: 'fulfill', line: 'GRANT-LINE' }, { id: 4, ruling: 'reject' }]);
  assert.ok(refused.includes('- You turned down a player\'s request in the thread "Pineapple".\n- You turned down a player\'s request in the thread "A Quiet Corner".\n'), refused);
  assert.doesNotMatch(refused, /GRANT-LINE|No move stands\.|No other move you meant to make will happen\./);
  // A request left waiting is no ruling.
  const waiting = await closingOf([]);
  assert.match(waiting, /No move stands\./);
  assert.doesNotMatch(waiting, /request/);
});

test('the closing call is told a named successor by name', async () => {
  const d = fakeDb(talkWorld({ endsIn: 3 * DAY }));
  const m = talking(answer([], { successor: { boss: OTHER_BOSS, why: 'HEIR-WHY' } }));
  const out = await talked(d, m);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const name = dividedWorld.system.roster.find((b) => b.key === OTHER_BOSS)!.name;
  assert.ok(m.chats.find(isClosingCall)!.messages[0]!.content.includes(`Name ${name} as the next Boss. Why: HEIR-WHY`), m.chats.find(isClosingCall)!.messages[0]!.content);
});

test('the meeting and each speaker at the talk read a post under a card as the card\'s own sentence says it and covers it, and a play of no card as it is', async () => {
  const base = dividedWorld.cards[0]!;
  const world = { ...quiet, cards: [{ ...base, seen: () => 'THE CARD SAYS SO', covers: () => [{ from: 0, to: 2, words: 'Not' }] }, ...dividedWorld.cards.slice(1)] } as unknown as Instance;
  const play = (card: string | null) => ({ play: ANN, card, at: '2026-10-31T10:00:00Z', by: 'Wario', config: null, state: null, text: null, covered: null });
  const post = (card: string | null, text: string) => ({ act: ANN, thread: HOT, character: ANN, reactions: 7, text, extras: { poll: null, plays: [play(card)], reactions: {}, rewoundTo: null } });
  const d = fakeDb(talkWorld({ digest: { excerpts: [post(base.key, 'It was me'), post(null, 'It was him')] } }));
  const m = talking(answer());
  assert.equal((await talked(d, m, world)).status, 'ok');
  const reads = m.chats.filter((c) => !isClosingCall(c));
  assert.ok(reads.length > SEATED_MODS.length + 1);
  for (const { messages: [first] } of reads) {
    assert.match(first!.content, /Not was me \[THE CARD SAYS SO\]/);
    assert.match(first!.content, /It was him \[A card/);
  }
});
