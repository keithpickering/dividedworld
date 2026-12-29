import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cronMinutes, decideOptions, POOL_DEADLINE_MS, runChatter } from './core.ts';
import { handle as deployed } from './handler.ts';
import { CHATTER_TOKENS, CHATTER_WORDS_MOST } from '../../../engine/system/chatter.ts';
import { DatabaseError, TransportError, type Db } from '../_shared/rpc.ts';
import { instance as realInstance } from '../_shared/instance.ts';
import { placeholderWorld } from '../../../instances/divided-world/system/fixtures/index.ts';
import { AnswerRejected, CALL_ROOM_MS, LedgerWriteFailed, NotSent, OUT_OF_TIME, PromptTooLong, SchemaRefused, models as realModels } from '../_shared/models/index.ts';
import { ProviderRefusal } from '../_shared/models/transport.ts';
import { VARS, fakeDeps, hangingProvider, post, ran } from '../_shared/handler-test-kit.ts';
import { tokenCounter } from '../../../engine/system/tokens.ts';
import { assertNeverAmplify, realStaff } from '../_shared/test-never-amplify.ts';
import type { ModelCallRow } from '../_shared/models/ledger.ts';
import type { ChatRequest, CompletionRequest, ModelResult, Models } from '../../../engine/system/model.ts';
import type { Instance } from '../../../engine/rules/types.ts';
import { parse as bbParse } from '../../../engine/bbcode/parse.ts';
import { autocorrect as autocorrectRules } from '../../../instances/divided-world/cards/autocorrect.ts';
import { staffOffers } from '../../../engine/rules/cards.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';
import { laughTrack as laughTrackRules } from '../../../instances/divided-world/cards/laugh-track.ts';
import { whoops as whoopsRules } from '../../../instances/divided-world/cards/whoops.ts';

/** The handler with the run it leaves for after its answer (answers-first.test.ts holds the answer itself). */
const handle = ran(deployed);

const dividedWorld: Instance = placeholderWorld(realInstance);

// A Wednesday: the week's 20 posts over its five days left give an allowance of 4, so three posts and one card slot.
const SLOT = '2026-11-04T17:37:00.000Z';
const DAY = '2026-11-04';
const CLERK = 'placeholder-clerk';
const HYPE = 'placeholder-hype-man';
/** The Boss's name as the roster holds it: the word a persona is shown is signed with it. */
const BOSS_NAME = dividedWorld.system.roster.find((p) => p.key === HYPE)!.name;
const SIGH = 'placeholder-sighbot';
const MON = 'placeholder-monitor';
const GENERAL = '11111111-1111-4111-8111-111111111111';
const T1 = '33333333-3333-4333-8333-333333333331';
const T2 = '33333333-3333-4333-8333-333333333332';
const T3 = '33333333-3333-4333-8333-333333333333';
const Q1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const Q2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const Q3 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';

interface World {
  enabled?: boolean;
  /** Overrides for Settings.pool. */
  pool?: Record<string, unknown>;
  /** The slots the week spent before today. */
  priorSpent?: number;
  failOn?: Record<string, number | 'always'>;
  /** What the card doors say. */
  cardRefusal?: string;
  /** The personas whose signals fire: three by default. */
  named?: string[];
  boards?: Record<string, string>;
  /** Personas whose signal names no thread (the pick's thread-null stumble). */
  noThread?: string[];
  /** The faces `character_faces` answers, by character id; none by default. */
  faces?: Record<string, { name: string; pronouns: null }>;
  /** A persona's recap row: its diary, loose ends and last recap (`staff_day_last`), and the notes it wrote, each with its time. Absent: no row, one note from always. */
  recap?: { days: unknown[]; looseEnds: unknown[]; last: { until: string; at: string } | null; notes: { at: string; text: string }[] };
  /** The body card_target_reach reports for a post the run did not write. */
  targetBody?: string;
  /** The open walls pool_thread reports on every thread (`{ play, card, about }`); pool_thread is read for nothing else. */
  walls?: { play: string; card: string; about: string }[];
  /** When set, pool_read reports this many long posts (Poster0 oldest, the opener; the newest is the pick's quoted post) instead of the one short one. */
  longThread?: number;
  /** `pool_context`'s lockouts (staff character id, thread id); omitted from the context when unset. */
  lockouts?: { staff: string; thread: string }[];
  /** The day's sessions, already drawn (minutes from 00:00 UTC): the day's first round has passed. Without any, the pool draws none (perDay 0) and every round is a first round. */
  sessions?: { staff: string; start: number; end: number }[];
  /** Picks already kept for the day. */
  kept?: { staff: string; pick: Record<string, unknown>; day?: string }[];
  /** `kept_picks` lists the picks already written too (the case the database never produces: it lists only the unwritten). */
  keptListsWritten?: boolean;
  /** The replies waiting on each persona, by thread: `staff: true` for a reply by a staff character (the database never reports one). */
  waiting?: { staff: string; thread: string; heat?: number; replies: { act: string; author: string; at: string; staff?: true; old?: true }[] }[];
  /** Turns already spent: (staff, session index in `sessions`, thread). */
  spentTurns?: { staff: string; session: number; thread: string }[];
  /** The characters charged today before this run, instance-wide (`pool_chars_today`). */
  charsToday?: number;
  /** The whole body `pool_read` gives a waiting reply, by act; the default is a short line naming the act. */
  bodies?: Record<string, string>;
  points?: Record<string, string>;
  /** How many hours before the call's `at` the meeting that wrote `points` was slotted (default 2). The fake lapses a point as the database does: null past 30 hours. */
  pointsAgeHours?: number;
  record?: Record<string, unknown>;
  /** What `pool_record` gives each persona, in place of `record`: the Boss's has the plot, a push and the lead-ins' keys; a Mod's and a member's only the plot. */
  recordBy?: Record<string, Record<string, unknown>>;
  /** `claim_pool_round` refuses a slot a run already claimed, as the lease does. */
  leases?: boolean;
  /** `write_staff_turn` refuses with this reason (the kayfabb.refusal hint). */
  turnRefusal?: string;
  /** `write_staff_turn` commits, then its answer is lost (a transport error), once. */
  lostTurnAnswer?: boolean;
  /** `write_sessions` refuses (kayfabb.refusal) any list that holds this persona, as the database does for one benched since the context was read. */
  refuseSessionsFor?: string;
  /** The nth call of `write_sessions` (1-based) fails with a database error, once. */
  crashSessionCall?: number;
  /** From this `until` on, `pool_signals` names these personas instead (the signal window has shifted). */
  namedFrom?: { until: string; named: string[] };
  /** The personas `pool_signals` lists as tagged (`mentioned`), by the same posts and threads as `named`; unset, the signals carry no such key. */
  mentioned?: string[];
  /** What post_effects_up reports for the quoted post: the effects it draws in force. Unset reads 0. */
  effectsUp?: number;
  /** `pool_read` does not report the pick's Act among the thread's posts (the Act is a move's end, keep or arrival, not a post). */
  originNotPost?: boolean;
  /** What `pool_read` answers from its second call on: each post named here is changed to what is given, or left out where null (hidden since). */
  reread?: Record<string, Record<string, unknown> | null>;
  /** `pool_read` fails from its second call on. */
  rereadFails?: 'database' | 'transport';
  /** What the staff writers answer with their post: the springs it set off (0698). */
  springs?: Record<string, unknown>;
  /** What `pool_read` adds (0426): the first post's poll, plays and reactions, and the thread's origin. */
  extras?: { post?: Record<string, unknown>; origin?: Record<string, unknown> };
  /** A Mod's `mod_standing` (allowance and beat); none: no move to spend and an empty beat. */
  standing?: { allowance: number; beat: { id: string; name: string }[] };
  /** `record_staff_call` cannot write (a database error). */
  recordRefusal?: boolean;
  /** What `bank_now` reports for the Boss. */
  bank?: number;
  /** `rule_request` refuses with this database error code (a refusal is a 4xx: 22023 or 23514). */
  ruleRefusal?: string;
  /** `rule_request` turns a fulfill into a confer for this reason (the guard refused the move). */
  moveRefused?: string;
  /** The ruling written with the turn (`write_staff_turn`'s `in_ruling`) loses its connection (a transport failure): nothing of the turn is committed. */
  ruleTransport?: boolean;
  /** What `pool_chains` lists for the posts it is asked about; none by default, so nothing is backed off. */
  chains?: { act: string; thread: string; depth: number; authors: string[]; reaim: string | null }[];
  /** `pool_chains` fails with a database error. */
  chainsFail?: boolean;
  /** The threads `on_system_board` lists as on The System's board; none by default. */
  systemThreads?: string[];
  /** `on_system_board` fails when asked about one thread (a pick's own), with a database error or a transport failure. */
  systemThreadsFail?: 'database' | 'transport';
  /** The season `pool_context` reports, in place of the usual one (a malformed one: a number that is not finite). */
  season?: { startsAt: number; endsAt: number } | null;
  /** The staff meeting's open pitches, as `open_pitches` lists them (oldest first). A written, passed or dropped pitch leaves the list. */
  pitches?: { id: number; meeting: number; staff: string; board: string; subject: string; interest: string; source_kind: string | null; source_text: string | null; source_url?: string | null; at: string }[];
  /** `write_pitch_thread`, `pass_pitch` or `drop_pitch` raises this database error code (the pitch is taken: 55000). */
  pitchRaises?: Partial<Record<'write_pitch_thread' | 'pass_pitch' | 'drop_pitch', string>>;
}
type Spend = { day: string; staff: string; trigger: string; post_act: string; card_act: string | null; started_thread: boolean; record: any; chars?: number };

function fakeDb(w: World = {}) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const sessionRows = (w.sessions ?? []).map((x, i) => ({ id: i + 1, staff: x.staff, day: '2026-11-04', startsAt: Date.parse('2026-11-04T00:00:00Z') + x.start * 60_000, endsAt: Date.parse('2026-11-04T00:00:00Z') + x.end * 60_000 }));
  const state = { sessions: sessionRows as { id: number; staff: string; day: string; startsAt: number; endsAt: number }[], kept: (w.kept ?? []).map((k) => ({ day: DAY, ...k })) as { staff: string; pick: any; day: string }[],
    turns: (w.spentTurns ?? []).map((t) => ({ staff: t.staff, session: sessionRows[t.session]!.id, thread: t.thread, post: 'earlier', answers: [] as string[], quoting: '', body: '', chars: 0 })),
    // A day with sessions or picks given is a day whose first round has passed.
    days: new Set<string>(sessionRows.length || w.kept?.length ? ['2026-11-04'] : []),
    attempts: [] as { staff: string; session: number; thread: string; answers: string[]; outcome: string; paid: boolean; chars?: number }[],
    requests: [] as { staff: string; request: string; turn: string; ruling: string; move: unknown }[], callRecords: [] as { cause_act: string; duty: string; staff: string; record: any }[], sessionCalls: 0, answered: new Set<string>(), claimed: new Set<string>(), lost: Boolean(w.lostTurnAnswer), held: false, acts: [] as { id: string; staff: string; kind: string; thread: string | null; target: string | null; payload: any }[], spends: [] as Spend[], notes: [] as { staff: string; post: string; body: string }[], n: 0 };
  const failing = { ...(w.failOn ?? {}) };
  const pitchGone = new Set<number>();
  // rule_request as the database answers it; write_staff_turn calls it for the ruling it is given, in the turn's own transaction (`in_ruling`), and a refusal there is returned, never raised.
  const ruleIt = (args: Record<string, any>) => {
    if (w.ruleRefusal) throw new DatabaseError('rule_request: refused', w.ruleRefusal, 400, 'a request is ruled fulfill, reject or confer');
    const had = state.requests.find((x) => x.staff === args.staff_key && x.request === args.request_act);
    if (had) return { request: state.requests.indexOf(had) + 1, ruling: had.ruling, move: had.move, existing: true };
    const became = args.ruling === 'fulfill' && w.moveRefused ? 'confer' : String(args.ruling);
    const move = became === 'fulfill' ? { queued: true, structural: ['renameBoard', 'createBoard', 'mergeBoard'].includes((args.move as any).kind) } : null;
    state.requests.push({ staff: String(args.staff_key), request: String(args.request_act), turn: String(args.turn_act), ruling: became, move });
    return { request: state.requests.length, ruling: became, move, existing: false, ...(became !== args.ruling ? { asked: 'fulfill', reason: w.moveRefused } : {}) };
  };
  const named = w.named ?? [SIGH, CLERK, MON];
  const threads = [T1, T2, T3];
  const quotes = [Q1, Q2, Q3];
  const nextId = (p: string) => `${p}-${(++state.n).toString().padStart(4, '0')}`;
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      const f = failing[fn];
      if (f === 'always' || (typeof f === 'number' && f > 0)) {
        if (typeof f === 'number') failing[fn] = f - 1;
        throw new DatabaseError(`${fn}: the connection dropped`, '08006', 500);
      }
      switch (fn) {
        // No sessions are drawn unless a test asks (perDay 0): every persona then has none left, so a kept pick posts in its own round, as the pool's picks did.
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: w.enabled ?? true, pool: { ...dividedWorld.settings.pool, sessions: { ...dividedWorld.settings.pool.sessions, perDay: 0 }, ...(w.pool ?? {}) } } as T;
        case 'claim_pool_round': {
          const at = new Date(String(args.slot)).toISOString();
          if (w.leases && state.claimed.has(at)) return null as T;
          state.claimed.add(at);
          return 'round-0001' as T;
        }
        case 'sessions_day': return state.sessions.filter((x) => x.day === args.on_day).map((x) => ({ staff: x.staff, session: x.id, startsAt: new Date(x.startsAt).toISOString(), endsAt: new Date(x.endsAt).toISOString() })) as T;
        case 'pool_day_started': return state.days.has(String(args.on_day)) as T;
        case 'write_sessions': {
          state.sessionCalls += 1;
          if (w.crashSessionCall === state.sessionCalls) throw new DatabaseError('write_sessions: the connection dropped', '08006', 500);
          const given = args.rows as { staff: string; start: number; end: number }[];
          if (w.refuseSessionsFor && given.some((r) => r.staff === w.refuseSessionsFor)) throw new DatabaseError('write_sessions: benched', '55000', 400, 'that persona is benched', 'kayfabb.refusal');
          if (args.mark !== false) state.days.add(String(args.on_day));
          for (const r of args.rows as { staff: string; start: number; end: number }[]) {
            const startsAt = Date.parse(`${args.on_day}T00:00:00Z`) + r.start * 60_000;
            if (!state.sessions.some((x) => x.day === args.on_day && x.staff === r.staff && x.startsAt === startsAt)) {
              state.sessions.push({ id: state.sessions.length + 1, staff: r.staff, day: String(args.on_day), startsAt, endsAt: Date.parse(`${args.on_day}T00:00:00Z`) + r.end * 60_000 });
            }
          }
          return state.sessions.filter((x) => x.day === args.on_day).length as T;
        }
        case 'keep_pick': {
          if (!state.kept.some((k) => k.day === args.on_day && k.staff === args.of_staff)) state.kept.push({ day: String(args.on_day), staff: String(args.of_staff), pick: args.pick });
          return null as T;
        }
        case 'kept_picks': return state.kept.filter((k) => k.day === args.on_day && (w.keptListsWritten || !state.spends.some((s) => s.day === args.on_day && s.staff === k.staff))).map((k) => ({ staff: k.staff, pick: k.pick })) as T;
        case 'sessions_awake': {
          const at = Date.parse(String(args.at));
          return state.sessions.filter((x) => x.startsAt <= at && at < x.endsAt).map((x) => {
            const mine = state.turns.filter((t) => t.session === x.id);
            const byThread: Record<string, number> = {};
            for (const t of mine) byThread[t.thread] = (byThread[t.thread] ?? 0) + 1;
            return { staff: x.staff, session: x.id, spent: mine.length, spentByThread: byThread };
          }) as T;
        }
        case 'pool_waiting': {
          const since = Date.parse(String(args.since));
          const keys = args.staff_keys as string[];
          // A reply a refused attempt covers, or two rejected ones, is given up on (record_turn_attempt); failed attempts leave it waiting.
          const givenUp = (act: string) => {
            const covering = state.attempts.filter((a) => a.answers.includes(act));
            return covering.some((a) => a.outcome === 'refused') || covering.filter((a) => a.outcome === 'rejected').length >= 2;
          };
          return (w.waiting ?? []).filter((x) => keys.includes(x.staff)).map((x) => ({ ...x, replies: x.replies.filter((r) => !r.staff && !state.answered.has(r.act) && !givenUp(r.act) && Date.parse(r.at) >= since).map(({ act, author, at }) => ({ act, author, at })) }))
            .filter((x) => x.replies.length > 0).map((x) => ({ staff: x.staff, thread: x.thread, heat: x.heat ?? 0, replies: x.replies })) as T;
        }
        case 'pool_chars_today': return ((w.charsToday ?? 0) + state.turns.reduce((n, t) => n + t.chars, 0) + state.attempts.filter((a) => a.paid).reduce((n, a) => n + (a.chars ?? 0), 0) + state.spends.reduce((n, x) => n + (x.chars ?? 0), 0)) as T;
        case 'record_turn_attempt': {
          state.attempts.push({ staff: String(args.staff_key), session: Number(args.in_session), thread: String(args.in_thread), answers: [...new Set(args.answers as string[])], outcome: String(args.outcome), paid: Boolean(args.paid), chars: Number(args.in_chars) });
          return state.attempts.length as T;
        }
        case 'pool_record': return (w.recordBy?.[String(args.staff_key)] ?? w.record ?? { moves: [], rules: [], order: null }) as T;
        case 'staff_points_latest': {
          const line = w.points?.[String(args.staff_key)];
          const ageH = w.pointsAgeHours ?? 2;
          if (line === undefined || ageH > 30) return null as T;
          return { line, slot: new Date(Date.parse(String(args.at)) - ageH * 3_600_000).toISOString() } as T;
        }
        case 'write_staff_turn': {
          if (w.turnRefusal) throw new DatabaseError(`write_staff_turn: ${w.turnRefusal}`, '55000', 400, w.turnRefusal, 'kayfabb.refusal');
          const answers = args.answers as string[];
          if (answers.some((a) => state.answered.has(a))) throw new DatabaseError('write_staff_turn: a reply is answered once', '55000', 400, 'a reply is answered once', 'kayfabb.refusal');
          const post = nextId('turn-post');
          state.acts.push({ id: post, staff: String(args.staff_key), kind: 'post', thread: args.in_thread as string, target: args.quoting as string, payload: { body: args.body } });
          state.turns.push({ staff: String(args.staff_key), session: Number(args.in_session), thread: String(args.in_thread), post, answers, quoting: String(args.quoting), body: String(args.body), chars: Number(args.in_chars) });
          for (const a of answers) state.answered.add(a);
          // The ruling is written in the turn's transaction: a transport failure there loses the whole turn (nothing is committed), and a refusal is returned beside the post.
          let ruled: Record<string, unknown> = {};
          const given = args.in_ruling as Record<string, any> | null | undefined;
          if (given) {
            if (w.ruleTransport) { state.turns.pop(); state.acts.pop(); for (const a of answers) state.answered.delete(a); throw new TransportError('the connection dropped'); }
            try { ruled = { ruling: ruleIt({ staff_key: args.staff_key, request_act: given.reply, turn_act: post, ruling: given.ruling, move: given.move ?? null }) }; }
            catch (e) { if (!(e instanceof DatabaseError)) throw e; ruled = { refused: { code: e.code, message: e.reason } }; }
          }
          if (state.lost) { state.lost = false; throw new TransportError('the answer was lost'); }
          return { turn: state.turns.length, post: w.springs ? { id: post, kind: 'post', thread: args.in_thread, ...w.springs } : { id: post }, ...ruled } as T;
        }
        case 'thread_place': return GENERAL as T;
        // A queued move spends one of the allowance (and of the bank), as the database counts it.
        case 'mod_standing': return { office: 'mod', allowance: Math.max(0, (w.standing?.allowance ?? 0) - state.requests.filter((x) => x.staff === args.staff && (x.move as any)?.queued).length), order: null, beat: w.standing?.beat ?? [] } as T;
        case 'mod_group_context': return { conferred: [], characters: [] } as T;
        case 'bank_now': return Math.max(0, (w.bank ?? 3) - state.requests.filter((x) => x.staff === args.staff && (x.move as any)?.queued).length) as T;
        case 'rule_request': return ruleIt(args) as T;
        case 'record_staff_call': { if (w.recordRefusal) throw new DatabaseError('record_staff_call: refused', '55000', 400, 'nope'); state.callRecords.push({ cause_act: String(args.cause_act), duty: String(args.duty), staff: String(args.staff), record: args.record as any }); return { recorded: true, attempt: state.callRecords.length } as T; }
        case 'claim_pool_run': return (state.held ? null : 'run-0001') as T;
        case 'pool_context':
          return { season: w.season === undefined ? { startsAt: Date.parse('2026-10-01T00:00:00Z'), endsAt: Date.parse('2026-12-30T00:00:00Z') } : w.season, boss: HYPE, predecessor: null,
            offices: { [CLERK]: 'member', [HYPE]: 'boss', [SIGH]: 'mod', [MON]: 'mod' }, characters: { [SIGH]: 'char-sigh' }, boards: w.boards ?? { [GENERAL]: 'general' }, ...(w.lockouts ? { lockouts: w.lockouts } : {}) } as T;
        case 'pool_week': {
          const today = state.spends.filter((s) => s.day === args.today);
          const monday = new Date(Date.parse(String(args.today)) - ((new Date(String(args.today)).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
          const before = state.spends.filter((s) => s.day >= monday && s.day < String(args.today));
          return { spent: (w.priorSpent ?? 0) + before.reduce((n, s) => n + 1 + (s.card_act === null ? 0 : 1), 0), threads: before.filter((s) => s.started_thread).length, today: today.map((s) => ({ staff: s.staff, post_act: s.post_act, card_act: s.card_act, started_thread: s.started_thread })) } as T;
        }
        case 'pool_signals': {
          const named = w.namedFrom && Date.parse(String(args.until)) >= Date.parse(w.namedFrom.until) ? w.namedFrom.named : (w.named ?? [SIGH, CLERK, MON]);
          const mentioned = w.mentioned?.map((s, i) => ({ staff: s, act: quotes[i], thread: threads[i], n: 1 }));
          return { ...(mentioned ? { mentioned } : {}), named: named.map((s, i) => ({ staff: s, act: (w.noThread ?? []).includes(s) ? null : quotes[i], thread: (w.noThread ?? []).includes(s) ? null : threads[i], n: 1 })), quoted: [], legacy: [], reversals: [], handovers: [], hot: [], tallies: [] } as T;
        }
        case 'pool_chains':
          if (w.chainsFail) throw new DatabaseError('pool_chains: failed', '22000', 400);
          return (w.chains ?? []).filter((c) => (args.acts as string[]).includes(c.act)) as T;
        case 'on_system_board':
          if (w.systemThreadsFail && (args.ids as unknown[]).length === 1) {
            if (w.systemThreadsFail === 'transport') throw new TransportError('the connection dropped');
            throw new DatabaseError('on_system_board: failed', '22000', 400);
          }
          return ((args.ids as (string | null)[]).filter((id) => id !== null && (w.systemThreads ?? []).includes(id))) as T;
        case 'post_effects_up': return (w.effectsUp ?? 0) as T;
        case 'staff_memory_latest': return null as T;
        case 'staff_diary': return (w.recap?.days ?? []) as T;
        case 'staff_loose_ends': return (w.recap?.looseEnds ?? []) as T;
        case 'staff_day_last': return (w.recap?.last ?? null) as T;
        case 'staff_memory_at': return null as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'staff_notes_recent': return (w.recap ? w.recap.notes.filter((n) => args.since === null || n.at > String(args.since)).map((n) => n.text) : ['An earlier thought.']) as T;
        case 'character_faces': return Object.fromEntries(((args.ids as string[] | undefined) ?? []).filter((id) => w.faces?.[id]).map((id) => [id, w.faces![id]])) as T;
        case 'pool_thread': {
          // Read for the open walls and nothing else (pool_read does not report them).
          return { title: 'Thread', posts: [], ...(w.walls ? { walls: w.walls } : {}) } as T;
        }
        case 'pool_read': {
          const at = threads.indexOf(args.in_thread as string);
          const staff = String(args.staff_key);
          const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
          const posts: { act: string; seq: number; at: string; author: string; name: string; pronouns: unknown; body: string; replyTo: string | null; quotes: string[] }[] = [];
          const push = (p: Omit<(typeof posts)[number], 'seq'>) => posts.push({ ...p, seq: posts.length + 1 });
          if (w.longThread) {
            for (let i = 0; i < w.longThread; i++) push({ act: i === w.longThread - 1 ? (quotes[at] ?? 'none') : `${quotes[at]}-${i}`, at: '2026-11-04T09:00:00.000Z', author: `poster-${i}`, name: `Poster${i}`, pronouns: null, body: `post ${i} ${'the quick brown fox jumps over a lazy dog '.repeat(8)}`, replyTo: null, quotes: [] });
          } else {
            push({ act: w.originNotPost ? 'a-move' : (quotes[at] ?? 'none'), at: '2026-11-04T09:00:00.000Z', author: 'ann', name: 'Ann', pronouns: she, body: 'Hello there.', replyTo: null, quotes: [] });
          }
          const mine = (w.waiting ?? []).find((x) => x.staff === staff && x.thread === args.in_thread);
          if (mine) {
            push({ act: `own-${args.in_thread}`, at: '2026-11-04T10:00:00.000Z', author: `self-${staff}`, name: staff, pronouns: null, body: 'My earlier words.', replyTo: null, quotes: [] });
            for (const r of mine.replies.filter((x) => !x.staff)) {
              push({ act: r.act, at: r.at, author: r.author, name: `Player ${r.author}`, pronouns: null, body: w.bodies?.[r.act] ?? `Reply ${r.act} says hello.`, replyTo: r.old ? null : `own-${args.in_thread}`, quotes: [] });
            }
          }
          const extraPost = w.extras?.post;
          const shown = extraPost ? posts.map((p, i) => (i === 0 ? { ...p, ...extraPost } : p)) : posts;
          const again = calls.filter((c) => c.fn === 'pool_read' && c.args.in_thread === args.in_thread && c.args.staff_key === args.staff_key).length > 1;
          if (again && w.rereadFails === 'transport') throw new TransportError('the connection dropped');
          if (again && w.rereadFails === 'database') throw new DatabaseError('pool_read: failed', '22000', 400);
          const now = again && w.reread ? shown.flatMap((p) => (w.reread![p.act] === null ? [] : [{ ...p, ...w.reread![p.act] }])) : shown;
          return { title: `Thread ${at}`, self: `self-${staff}`, posts: now, ...(w.extras?.origin ? { origin: w.extras.origin } : {}) } as T;
        }
        case 'pool_orphans': {
          // Every marked post of the week up to `through` that no spend names (the earliest for a persona and a day), with the card marked
          // the same day, of the same persona, on the post itself or on the post's quoted target.
          const through = String(args.through);
          // From the earlier of the week's Monday and the day before `through`: a Monday's run still finds Sunday's orphan.
          const monday = new Date(Date.parse(through) - ((new Date(through).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
          const yesterday = new Date(Date.parse(through) - 86_400_000).toISOString().slice(0, 10);
          const from = monday < yesterday ? monday : yesterday;
          const out: unknown[] = [];
          for (const mark of state.acts) {
            const day = mark.payload?.pool as string | undefined;
            if (mark.kind === 'card' || mark.kind === 'set' || !day || day < from || day > through || state.spends.some((s) => s.post_act === mark.id)) continue;
            if (out.some((o: any) => o.staff === mark.staff && o.day === day)) continue;
            const tied = state.acts.find((a) => a.staff === mark.staff && !state.spends.some((s) => s.card_act === a.id)
              && ((a.kind === 'set' && a.target === mark.id) || (a.kind === 'card' && a.payload?.pool === day && mark.target !== null && a.target === mark.target)));
            out.push({ staff: mark.staff, day, act: mark.id, startedThread: mark.kind === 'thread' || mark.kind === 'spin', card: tied?.id ?? null });
          }
          return out as T;
        }
        case 'write_staff_act': {
          const a = { id: nextId('act'), staff: String(args.staff_key), kind: 'post', thread: args.thread as string, target: args.target as string | null, payload: args.payload };
          state.acts.push(a);
          return (w.springs ? { id: a.id, kind: 'post', thread: args.thread, ...w.springs } : { id: a.id }) as T;
        }
        case 'write_staff_thread': {
          const a = { id: nextId('act'), staff: String(args.staff_key), kind: 'thread', thread: nextId('thread'), target: null, payload: { body: args.body, title: args.title, board: args.board, ...(args.marker as object) } };
          state.acts.push(a);
          return { thread: { id: a.thread }, act: { id: a.id } } as T;
        }
        case 'write_staff_spin': {
          const a = { id: nextId('act'), staff: String(args.staff_key), kind: 'spin', thread: nextId('thread'), target: args.origin as string, payload: { body: args.body, title: args.title, ...(args.marker as object) } };
          state.acts.push(a);
          return { thread: { id: a.thread }, act: { id: a.id } } as T;
        }
        case 'staff_play_card':
        case 'staff_set_card': {
          if (w.cardRefusal) throw new DatabaseError(`${fn}: ${w.cardRefusal}`, '55000', 400, w.cardRefusal);
          const a = { id: nextId('card'), staff: String(args.staff_key), kind: fn === 'staff_set_card' ? 'set' : 'card', thread: null, target: args.target as string, payload: fn === 'staff_set_card' ? {} : { card: args.card, ...(args.pool_day ? { pool: args.pool_day } : {}) } };
          state.acts.push(a);
          return { id: a.id } as T;
        }
        case 'staff_play_surface_card': {
          if (w.cardRefusal) throw new DatabaseError(`${fn}: ${w.cardRefusal}`, '55000', 400, w.cardRefusal);
          const a = { id: nextId('card'), staff: String(args.staff_key), kind: 'card', thread: null, target: args.target as string, payload: { card: args.card, ...(args.pool_day ? { pool: args.pool_day } : {}) } };
          state.acts.push(a);
          return { id: a.id, draw: { id: nextId('draw'), covered: 1, live: [] } } as T;
        }
        case 'staff_draw_on_surface': {
          const a = { id: nextId('draw'), staff: String(args.staff_key), kind: 'draw', thread: null, target: args.play as string, payload: args.payload };
          state.acts.push(a);
          return { id: a.id, covered: 1, live: [a.id] } as T;
        }
        case 'card_target_reach': {
          // The post as the act function reads it: a quoted post says Hello there.; a post the run wrote says what it was given.
          const wrote = state.acts.find((a) => a.id === args.target);
          const body = wrote ? String(wrote.payload?.body ?? '') : (w.targetBody ?? 'Hello there. Pineapple is a fine topping.');
          return { act: args.target, kind: 'post', length: body.length, body, version: 'v1', effects: [], above: {} } as T;
        }
        case 'write_staff_note': {
          // As the real function: a note goes with a post or a spin of its own persona (a thread the fake calls 'thread' is a post in the database).
          if (!state.acts.some((x) => x.id === args.post && x.staff === args.staff_key && ['post', 'thread', 'spin'].includes(x.kind))) throw new DatabaseError('write_staff_note: a note goes with a post of its own persona', '22023', 400, 'a note goes with a post of its own persona');
          state.notes.push({ staff: String(args.staff_key), post: String(args.post), body: String(args.body) }); return 1 as T;
        }
        case 'record_pool_spend': {
          if (!state.acts.some((x) => x.id === args.post && x.staff === args.of_staff && ['post', 'thread', 'spin'].includes(x.kind))) throw new DatabaseError(`record_pool_spend: the spend's post is not a post of ${args.of_staff}`, '22023', 400, `the spend's post is not a post of ${args.of_staff}`);
          if (state.spends.some((s) => s.day === args.on_day && s.staff === args.of_staff)) return { status: 'already' } as T;
          state.spends.push({ day: String(args.on_day), staff: String(args.of_staff), trigger: String(args.by_trigger), post_act: String(args.post), card_act: (args.card as string | null) ?? null, started_thread: Boolean(args.started), record: args.note, chars: Number(args.in_chars) });
          return { status: 'spent' } as T;
        }
        case 'pitch_boards': return [{ slug: 'general', name: 'General Discussion' }] as T;
        case 'open_pitches': return (w.pitches ?? []).filter((x) => !pitchGone.has(x.id)).map((x) => ({ ...x })) as T;
        case 'write_pitch_thread': case 'pass_pitch': case 'drop_pitch': {
          const code = w.pitchRaises?.[fn];
          if (code) throw new DatabaseError(`${fn}: refused`, code, code === '55000' ? 400 : 500, 'that pitch is no longer open');
          pitchGone.add(Number(args.pitch));
          if (fn !== 'write_pitch_thread') return { status: fn === 'pass_pitch' ? 'passed' : 'dropped' } as T;
          const a = { id: nextId('pitch'), staff: String(w.pitches!.find((x) => x.id === args.pitch)!.staff), kind: 'thread', thread: null, target: null, payload: { body: args.body } };
          state.acts.push(a);
          return { status: 'written', board: 'general', thread: { id: `thread-of-${a.id}` }, act: { id: a.id } } as T;
        }
        default: throw new Error(`the fake database has no ${fn}`);
      }
    },
  };
  return { db, calls, state, count: (fn: string) => calls.filter((c) => c.fn === fn).length, of: (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args) };
}

const result = <T,>(value: T): ModelResult<T> => ({ value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 });
/** A fake model: `reply` is the answer for a chat request (a function of it), or an Error to throw. */
function fakeModels(reply: (r: ChatRequest) => unknown, completion: string | Error = 'hello from the old voice') {
  const chats: ChatRequest[] = [];
  const completions: CompletionRequest[] = [];
  const models: Models = {
    async chat(r) {
      chats.push(r);
      const out = reply(r);
      if (out instanceof Error) throw out;
      return result(out);
    },
    async complete(r) {
      completions.push(r);
      if (completion instanceof Error) throw completion;
      return result(completion);
    },
  };
  return { models, chats, completions };
}
/** A thread start is the one request that asks for a title; it may set a set card on its own post (a pool that plays uncommons). A reply may leave a note. */
const normal = (r: ChatRequest) => {
  const asksTitle = (r.schema as any).required.includes('title');
  return asksTitle
    ? { words: `Opening words from ${r.staff}.`, title: `A thread by ${r.staff}`, card: { key: 'card-collector', on: 'own', config: { 'card-collector': { card: 'whoops' } } }, note: `Started one, ${r.staff}.` }
    : { words: `A reply from ${r.staff}.`, note: `Replied, ${r.staff}.` };
};
const run = (d: ReturnType<typeof fakeDb>, m: { models: Models }, instance: Instance = dividedWorld, slot = SLOT, clock?: () => number) => runChatter(d.db, m.models, instance, slot, clock);

test('a day with three picks writes three posts, one card, the notes and three spends', async () => {
  const d = fakeDb({ pool: { cardRarityMost: 'uncommon' } });
  // The top scorer's start is a spin (its pick has an Act), which offers no Set: it casts on the post it spins off.
  const m = fakeModels((r) => ((r.schema as any).required.includes('title')
    ? { words: `Opening words from ${r.staff}.`, title: `A thread by ${r.staff}`, card: { key: 'stick-around', on: 'reply' }, note: `Started one, ${r.staff}.` }
    : normal(r)));
  const out = await run(d, m);
  assert.equal(out.status, 'ok');
  assert.ok(out.status === 'ok');
  assert.equal(out.day, DAY);
  assert.equal(out.allowance, 4);
  assert.equal(m.chats.length, 3, 'a call for each pick');
  for (const c of m.chats) { assert.equal(c.duty, 'chatter'); assert.equal(c.tier, 'light'); assert.ok(c.staff); assert.ok(c.rules); }
  assert.deepEqual(out.picks.map((p) => p.status), ['posted', 'posted', 'posted']);
  assert.equal(d.count('write_staff_spin') + d.count('write_staff_act'), 3, 'three posts');
  assert.equal(d.count('write_staff_spin'), 1, 'the top scorer spins the week thread off the post its pick quotes');
  assert.equal(d.count('staff_play_card') + d.count('staff_set_card'), 1, 'one card');
  assert.equal(d.count('staff_set_card'), 0, 'no Set on a spin');
  const cast = d.of('staff_play_card')[0]!;
  assert.equal(cast.card, 'stick-around');
  assert.equal(cast.target, d.of('write_staff_spin')[0]!.origin, 'a Cast on the origin the spin came off');
  assert.equal(d.state.notes.length, 3, 'a note each');
  assert.equal(d.state.spends.length, 3);
  assert.deepEqual(d.state.spends.map((s) => s.day), [DAY, DAY, DAY]);
  assert.equal(d.state.spends.filter((s) => s.card_act !== null).length, 1);
  assert.equal(d.state.spends.filter((s) => s.started_thread).length, 1);
  assert.deepEqual([...new Set(d.state.spends.map((s) => s.trigger))], ['named']);
  assert.equal(new Set(d.state.spends.map((s) => s.staff)).size, 3, 'one post a persona');
  for (const a of d.state.acts.filter((x) => x.kind !== 'card' && x.kind !== 'set')) assert.equal(a.payload.pool, DAY, 'the post carries the day for a crash to find');
  // The reply goes in its trigger's thread, quoting the post that set it off.
  const reply = d.of('write_staff_act')[0]!;
  assert.equal(reply.kind, 'post');
  assert.ok([T1, T2, T3].includes(reply.thread as string));
  assert.ok([Q1, Q2, Q3].includes(reply.target as string));
  // The notes the persona already had are in its prompt, and the order of the writes is post, card, note, spend.
  assert.ok(m.chats.every((c) => c.system.includes('An earlier thought.')));
  assert.ok(m.chats.every((c) => /Your pronouns are \w+\/\w+ \(/.test(c.system)), 'each persona is told its own pronouns');
  assert.ok(m.chats.some((c) => c.messages[0]!.content.includes('Ann (she/her) [post #1] (answering)\nHello there.')), 'the thread\'s author is written with the pronouns pool_read gave, and the post the pick replies to is marked');
  const order = d.calls.map((c) => c.fn).filter((f) => ['write_staff_spin', 'write_staff_act', 'staff_set_card', 'staff_play_card', 'write_staff_note', 'record_pool_spend'].includes(f));
  assert.deepEqual(order.slice(0, 4), ['write_staff_spin', 'staff_play_card', 'write_staff_note', 'record_pool_spend']);
});

// A chain so deep that a keep of 0.000001 backs off every reason to quote it, whatever the draw.
// Every posting persona is among its authors, so the chain pulls no one in (`joiners`) and only the back-off shows.
const EVERYONE = [SIGH, CLERK, MON, HYPE];
const DEEP = [[Q1, T1], [Q2, T2], [Q3, T3]].map(([act, thread]) => ({ act: act!, thread: thread!, depth: 12, authors: EVERYONE, reaim: null }));
const keepLeast = { pool: { threadsWeekly: 0, backoff: { keep: 0.000001 } } };

test('the first round asks pool_chains once for the quoted posts, backs off before the pick, and lists what was backed off', async () => {
  const d = fakeDb({ ...keepLeast, chains: DEEP });
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.equal(d.count('pool_chains'), 1);
  assert.deepEqual([...(d.of('pool_chains')[0]!.acts as string[])].sort(), [Q1, Q2, Q3]);
  assert.equal(d.count('keep_pick'), 0);
  assert.deepEqual(out.backedOff.map((b) => [b.staff, b.outcome]).sort(), [[CLERK, 'dropped'], [MON, 'dropped'], [SIGH, 'dropped']].sort());

  const none = await run(fakeDb(), fakeModels(normal));
  assert.ok(none.status === 'ok');
  assert.deepEqual(none.backedOff, [], 'empty when nothing was');
});

test('a deep chain keeps a chain pick for a persona outside it, and none for an author of it', async () => {
  const d = fakeDb({ ...keepLeast, named: [SIGH], chains: [{ act: Q1, thread: T1, depth: 3, authors: [SIGH, MON], reaim: null }] });
  await run(d, fakeModels(normal));
  const picks = d.of('keep_pick').map((a) => a.pick as { staff: string; trigger: string; thread: string; quoting: string });
  assert.ok(picks.length > 0);
  for (const p of picks) {
    assert.deepEqual([p.trigger, p.thread, p.quoting], ['chain', T1, Q1]);
    assert.ok([CLERK, HYPE].includes(p.staff), p.staff);
  }
});

test('no candidate quoting a post asks no chains', async () => {
  const d = fakeDb({ noThread: [SIGH, CLERK, MON] });
  await run(d, fakeModels(normal));
  assert.equal(d.count('pool_chains'), 0);
});

test('a pool_chains error is thrown and keeps no pick', async () => {
  const d = fakeDb({ chainsFail: true });
  await assert.rejects(run(d, fakeModels(normal)), /pool_chains/);
  assert.equal(d.count('keep_pick'), 0);
});

test('a re-aimed pick is kept, and written with the re-aim\'s reason, quoting the re-aim', async () => {
  const R = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  const d = fakeDb({ ...keepLeast, named: [SIGH], chains: [{ act: Q1, thread: T1, depth: 12, authors: EVERYONE, reaim: R }] });
  const m = fakeModels(normal);
  await run(d, m);
  assert.equal(d.state.kept[0]!.pick.reaimed, true);
  assert.ok(m.chats[0]!.system.includes('someone spoke up in a thread'));
  assert.equal(d.of('write_staff_act')[0]!.target, R);
});

test('with the week\'s thread start left, a re-aimed pick is still written as a reply quoting the player\'s post', async () => {
  const R = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  const d = fakeDb({ pool: { threadsWeekly: 1, backoff: { keep: 0.000001 } }, named: [SIGH], chains: [{ act: Q1, thread: T1, depth: 12, authors: EVERYONE, reaim: R }] });
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_spin'), 0, 'never spun off the player\'s post');
  assert.equal(d.count('write_staff_thread'), 0);
  assert.deepEqual(d.of('write_staff_act').map((a) => [a.thread, a.target]), [[T1, R]]);
  assert.equal(d.state.kept[0]!.pick.startThread, false);
});

test('with the week\'s thread start left, a chain pick is still written as a reply in its thread', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 1, backoff: { keep: 0.000001 } }, named: [SIGH], chains: [{ act: Q1, thread: T1, depth: 3, authors: [SIGH, MON], reaim: null }] });
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.ok(d.state.kept.length > 0);
  assert.deepEqual(d.state.kept.map((k) => [k.pick.trigger, k.pick.startThread]), d.state.kept.map(() => ['chain', false]));
  assert.equal(d.count('write_staff_spin'), 0, 'never spun off the staff post');
  assert.equal(d.count('write_staff_thread'), 0);
  assert.ok(d.count('write_staff_act') > 0);
  for (const a of d.of('write_staff_act')) assert.deepEqual([a.thread, a.target], [T1, Q1]);
});

test('a persona whose reason in a thread was backed off is not pulled back into it by the chain', async () => {
  // SIGH is not among the chain's authors, so only the back-off keeps the chain from pulling it.
  const d = fakeDb({ ...keepLeast, named: [SIGH], chains: [{ act: Q1, thread: T1, depth: 3, authors: [MON], reaim: null }] });
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.backedOff.map((b) => [b.staff, b.thread, b.outcome]), [[SIGH, T1, 'dropped']]);
  assert.deepEqual(d.of('keep_pick').map((a) => (a.pick as { staff: string }).staff).sort(), [CLERK, HYPE].sort());
});

test('with no thread left in the week, the top scorer replies and its Cast lands on the post it replies to', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 } });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.`, card: { key: 'stick-around', on: 'reply' } }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_thread'), 0);
  assert.equal(d.count('write_staff_act'), 3);
  assert.equal(d.count('staff_play_card'), 1, 'the day has one slot for a card');
  const play = d.of('staff_play_card')[0]!;
  assert.equal(play.card, 'stick-around');
  const reply = d.state.acts.find((a) => a.staff === play.staff_key && a.kind === 'post')!;
  assert.equal(play.target, reply.target, 'a Cast lands on the post the reply quotes, never on one chosen by who wrote it');
  assert.ok([Q1, Q2, Q3].includes(play.target as string));
  assert.deepEqual(out.picks.map((p) => p.status), ['posted', 'posted', 'posted']);
});

test('Whoops! is offered, played with an ink chosen by code, and the same ink on a rerun; the ink is on the spend\'s record', async () => {
  const inks = async () => {
    const d = fakeDb({ pool: { threadsWeekly: 0 } });
    const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.`, card: { key: 'whoops', on: 'reply' } }));
    const out = await run(d, m);
    assert.ok(out.status === 'ok');
    assert.ok(m.chats.some((c) => JSON.stringify(c.schema).includes('whoops')), 'Whoops! is on offer');
    const play = d.of('staff_play_card')[0]!;
    assert.equal(play.card, 'whoops');
    const config = play.config as { color: string };
    assert.deepEqual(whoopsRules.validateConfig(config), { ok: true, value: config }, 'a valid ink');
    assert.deepEqual(d.state.spends.find((s) => s.staff === play.staff_key)!.record.cardConfig, config, 'and it is on the record');
    return JSON.stringify(config);
  };
  assert.equal(await inks(), await inks(), 'the same day builds the same ink');
});

test('a card with no default and no configurations of its own is not offered', async () => {
  const bare = { ...dividedWorld, cards: dividedWorld.cards.map((c) => (c.key === 'whoops' ? { ...c, staffConfigs: undefined } : c)) } as Instance;
  const d = fakeDb({ pool: { threadsWeekly: 0 } });
  const m = fakeModels((r) => ({ words: 'x', card: { key: 'whoops', on: 'reply' } }));
  await run(d, m, bare);
  assert.equal(d.count('staff_play_card'), 0);
});

test('a card out of print is not offered, so a Mod Bot never gives out a copy of one', async () => {
  // Out of print, and so in no pack and no slot (instanceProblems refuses an instance that keeps a source of it).
  const retired = {
    ...dividedWorld,
    cards: dividedWorld.cards.map((c) => (c.key === 'whoops' ? { ...c, retired: true as const } : c)),
    packs: dividedWorld.packs.map((p) => ('contents' in p && p.contents ? { ...p, contents: p.contents.filter((k) => k !== 'whoops') } : p)),
    machine: dividedWorld.machine.filter((s) => !('card' in s.item) || s.item.card !== 'whoops'),
  } as Instance;
  assert.deepEqual(instanceProblems(retired), [], 'the fixture is an instance the seed would take');
  const d = fakeDb({ pool: { threadsWeekly: 0 } });
  const m = fakeModels((r) => ({ words: 'x', card: { key: 'whoops', on: 'reply' } }));
  await run(d, m, retired);
  assert.ok(!m.chats.some((c) => JSON.stringify(c.schema).includes('whoops')), 'Whoops! is not on offer');
  assert.equal(d.count('staff_play_card'), 0);
});

test('a persona is asked in the frame of the office it holds now: a member opens with the member premise, a Boss with the Boss premise, a Mod with the Mod premise', async () => {
  const d = fakeDb({ named: [CLERK, HYPE, SIGH], pool: { threadsWeekly: 0 } });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.` }));
  await run(d, m);
  const offices = dividedWorld.system.offices;
  const asked = (staff: string) => m.chats.find((c) => c.staff === staff)!.system;
  assert.ok(asked(CLERK).startsWith(offices.member.premise), 'member');
  assert.ok(asked(HYPE).startsWith(offices.boss.premise), 'boss');
  assert.ok(asked(SIGH).startsWith(offices.mod.premise), 'mod');
  assert.ok(!asked(CLERK).includes(offices.boss.premise), 'a member is never told it is the Boss');
});

const PLOT = {
  last: { boss: 'former-boss', name: 'Old Boss', recap: 'I put everything in World -1.', facts: null },
  initiatives: [{ beat: 'split', title: 'Improvement Initiative #1', pitch: 'World -1 opens soon.', thread: 'thread-9', boss: HYPE }],
};
const plotRecords = {
  [HYPE]: { moves: [], rules: [], order: null, plot: PLOT, push: ['You announced World -1.'], leadIns: ['split', 'after:gone:nothing', 'no-such-key'] },
  [SIGH]: { moves: [], rules: [], order: null, plot: PLOT },
  [CLERK]: { moves: [], rules: [], order: null, plot: PLOT },
};
/** The Boss's file holds a beat with a lead-in, so its mood line can be found; the keys the database lists that the file lacks are dropped. */
const withMood: Instance = {
  ...dividedWorld,
  system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === HYPE ? { ...p, arc: [{ key: 'split', unlock: [{ kind: 'phase' as const, phase: 'reign' }], brief: 'b', leadIn: { unlock: [{ kind: 'phase' as const, phase: 'honeymoon' }], brief: 'lb', mood: 'MOOD-SPLIT cramped' } }] } : p)) },
};

test('the plot so far reaches every staff persona\'s prompt; the push and the mood reach the Boss alone, and a mood key the Boss\'s file lacks is dropped silently', async () => {
  const d = fakeDb({ named: [CLERK, HYPE, SIGH], pool: { threadsWeekly: 0 }, recordBy: plotRecords });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.` }));
  const out = await run(d, m, withMood);
  assert.ok(out.status === 'ok');
  const asked = (staff: string) => m.chats.find((c) => c.staff === staff)!.system;
  for (const who of [CLERK, HYPE, SIGH]) assert.ok(asked(who).includes('Improvement Initiative #1') && asked(who).includes('thread-9'), `${who} reads the initiative`);
  assert.ok(asked(SIGH).includes('Last season Old Boss was the Boss.'), 'a Mod reads last season in the third person');
  assert.ok(asked(HYPE).includes('You announced World -1.') && asked(HYPE).includes('MOOD-SPLIT cramped'), 'the Boss reads its push and its mood');
  assert.ok(!asked(HYPE).includes('no-such-key') && !asked(HYPE).includes('after:gone'), 'a key the file lacks is dropped');
  for (const who of [CLERK, SIGH]) assert.ok(!asked(who).includes('You announced World -1.') && !asked(who).includes('MOOD-SPLIT') && !asked(who).includes('What you are pushing'), `${who} reads neither`);
});

test('an aftermath lead-in key after:<predecessor>:<key> maps to that predecessor\'s aftermath beat\'s mood through the roster', async () => {
  const mood = (k: string) => ({ unlock: [{ kind: 'phase' as const, phase: 'honeymoon' as const }], brief: 'lb', mood: k });
  const inst: Instance = {
    ...dividedWorld,
    system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, aftermath: [{ key: 'tidy', unlock: [{ kind: 'phase' as const, phase: 'reign' as const }], brief: 'b', leadIn: mood('AFTER-MOOD uneasy') }] } : p)) },
  };
  const rec = { [HYPE]: { moves: [], rules: [], order: null, plot: PLOT, leadIns: [`after:${SIGH}:tidy`, `after:${CLERK}:tidy`] } };
  const d = fakeDb({ named: [HYPE], pool: { threadsWeekly: 0 }, recordBy: rec });
  const m = fakeModels((r) => ({ words: 'x' }));
  await run(d, m, inst);
  const system = m.chats.find((c) => c.staff === HYPE)!.system;
  assert.ok(system.includes('AFTER-MOOD uneasy'), 'found in the predecessor\'s file');
});

test('a former Boss in a member\'s office reads last season in the second person', async () => {
  const former = { ...plotRecords, [CLERK]: { ...plotRecords[CLERK], plot: { ...PLOT, last: { ...PLOT.last, boss: CLERK } } } };
  const d = fakeDb({ named: [CLERK], pool: { threadsWeekly: 0 }, recordBy: former });
  const m = fakeModels((r) => ({ words: 'x' }));
  await run(d, m);
  const system = m.chats.find((c) => c.staff === CLERK)!.system;
  assert.ok(system.includes('Last season you were the Boss. This is how you summed it up: I put everything in World -1.'));
});

test('an old voice\'s frame carries the plot so far as one line', async () => {
  const old: Instance = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } };
  const d = fakeDb({ pool: { threadsWeekly: 0 }, named: [SIGH], recordBy: plotRecords });
  const m = fakeModels(() => ({ words: 'chat' }), 'ok');
  await run(d, m, old);
  const prompt = m.completions[0]!.prompt as string;
  assert.equal(prompt.split('\n').filter((l) => l.includes('The plot so far')).length, 1);
  assert.ok(prompt.includes('World -1 opens soon.'));
});

test('a disabled System writes nothing and calls no model', async () => {
  const d = fakeDb({ enabled: false });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.deepEqual(out, { status: 'off' });
  assert.equal(m.chats.length + m.completions.length, 0);
  assert.deepEqual([...new Set(d.calls.map((c) => c.fn))], ['instance_settings']);
  assert.equal(d.state.acts.length + d.state.spends.length + d.state.notes.length, 0);
});

test('a persona locked out of its only candidate thread is skipped cleanly: no model call, no spend, no crash', async () => {
  const d = fakeDb({ named: [SIGH], lockouts: [{ staff: 'char-sigh', thread: T1 }] });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(out.picks.length, 0);
  assert.equal(m.chats.length, 0);
  assert.equal(d.state.spends.length, 0);
  assert.equal(d.count('write_staff_act'), 0);
});

test('a week whose pool is spent calls no model', async () => {
  const d = fakeDb({ priorSpent: 20 });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(out.allowance, 0);
  assert.equal(m.chats.length, 0);
  assert.equal(d.count('pool_signals'), 0, 'nothing is read for a day with no post to give');
  assert.equal(d.state.spends.length, 0);
});

test('a rejected answer is skipped and spends nothing; the others post', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 } });
  const m = fakeModels((r) => (r.staff === CLERK ? { words: '   ' } : { words: `A reply from ${r.staff}.` }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  const bad = out.picks.find((p) => p.staff === CLERK)!;
  assert.equal(bad.status, 'rejected');
  assert.match(bad.why!, /nonEmpty at words/);
  assert.equal(d.state.acts.filter((a) => a.staff === CLERK).length, 0, 'it wrote nothing');
  assert.equal(d.state.spends.filter((s) => s.staff === CLERK).length, 0, 'and spent nothing');
  assert.equal(d.state.spends.length, 2);
  assert.equal(d.state.notes.filter((n) => n.staff === CLERK).length, 0);
});

test('a model that rejects (the model layer\'s own rule) or fails is skipped, not thrown', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 } });
  const m = fakeModels((r) => (r.staff === CLERK ? new AnswerRejected('the answer failed required at words', 'required') : r.staff === MON ? new Error('overloaded') : { words: 'Fine.' }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.picks.map((p) => [p.staff, p.status]).sort(), [[CLERK, 'rejected'], [MON, 'failed'], [SIGH, 'posted']]);
  assert.equal(d.state.spends.length, 1);
});

test('a ledger row that cannot be written stops the run', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 } });
  const m = fakeModels(() => new LedgerWriteFailed('the ledger is down'));
  await assert.rejects(run(d, m), LedgerWriteFailed);
  assert.equal(d.state.spends.length, 0);
});

test('an answer past the length is trimmed, and the trim is on the spend\'s record', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 } });
  const long = `${'A sentence of some length. '.repeat(2_000)}`;
  const m = fakeModels((r) => ({ words: long, note: 'n'.repeat(500) }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  const post = d.of('write_staff_act')[0]!;
  assert.ok((post.payload as any).body.length <= dividedWorld.settings.postMaxLength);
  assert.ok((post.payload as any).body.endsWith('.'), 'cut at a sentence');
  const spend = d.state.spends[0]!;
  assert.deepEqual(spend.record.trims.map((t: any) => t.path).sort(), ['note', 'words']);
  assert.ok(d.state.notes.every((n) => n.body.length === 280 || n.body.length < 280));
});

test('poison: a card outside the offer is dropped and never reaches the card doors', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 } });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.`, card: { key: 'main-event', on: 'reply' } }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('staff_play_card'), 0, 'Main Event is above the rarity the pool plays and was not offered');
  assert.equal(d.count('staff_set_card'), 0);
  assert.deepEqual(out.picks.map((p) => p.status), ['posted', 'posted', 'posted'], 'the words stand');
  assert.ok(d.state.spends.every((s) => s.card_act === null && s.record.trims.some((t: any) => t.path === 'card.key' && t.predicate === 'offered')));
  // A card the pool could play is offered by name, and a rarer one is not in the offer at all.
  assert.equal(m.chats.filter((c) => c.system.includes('stick-around')).length, 1, 'the day\'s one card slot is offered cards, to the top scorer');
  assert.ok(m.chats.every((c) => !c.system.includes('main-event') && !c.system.includes('force-field')));
  // Nor does a Cast on its own post, or a Set on the reply, get through.
  const d2 = fakeDb({ pool: { threadsWeekly: 0 } });
  await run(d2, fakeModels(() => ({ words: 'x', card: { key: 'stick-around', on: 'own' } })));
  assert.equal(d2.count('staff_play_card') + d2.count('staff_set_card'), 0);
});

test('a card the card rules refuse keeps its post, with the refusal on the record', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 }, cardRefusal: 'this post already carries that card' });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.`, card: { key: 'stick-around', on: 'reply' }, note: 'Noted.' }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('staff_play_card'), 1);
  const refused = out.picks.filter((p) => p.cardRefused);
  assert.equal(refused.length, 1);
  assert.equal(refused[0]!.cardRefused, 'this post already carries that card');
  assert.equal(refused[0]!.status, 'posted');
  assert.equal(d.state.acts.filter((a) => a.kind === 'post').length, 3, 'every post stands');
  assert.equal(d.state.spends.length, 3);
  const spend = d.state.spends.find((s) => s.staff === refused[0]!.staff)!;
  assert.equal(spend.card_act, null);
  assert.equal(spend.record.cardRefused, 'this post already carries that card');
  assert.equal(d.state.notes.length, 3, 'the notes are written after the refusal');
});

test('a database error writing a post stops that pick and the run goes on; the error is on its record', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 }, failOn: { write_staff_act: 1 } });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.` }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.picks.map((p) => p.status), ['failed', 'posted', 'posted']);
  assert.match(out.picks[0]!.why!, /connection dropped/);
  assert.equal(d.state.spends.length, 2);
  assert.equal(d.state.notes.length, 0, 'a note goes with a post');
});

test('a rerun the same day posts nothing new, even at another minute', async () => {
  const d = fakeDb();
  const m = fakeModels(normal);
  await run(d, m);
  const writes = () => d.state.acts.length + d.state.spends.length + d.state.notes.length;
  const before = writes();
  const calls = m.chats.length;
  const again = await run(d, m);
  assert.ok(again.status === 'ok');
  assert.deepEqual(again.picks, [], 'the day\'s first round is done: the daily path is not run again');
  assert.equal(d.count('pool_signals'), 1, 'and the signals are read once');
  assert.equal(writes(), before, 'nothing was written');
  assert.equal(m.chats.length, calls, 'and no model was paid');
  const later = await run(d, m, dividedWorld, '2026-11-04T19:02:00.000Z');
  assert.ok(later.status === 'ok');
  assert.equal(writes(), before, 'a different slot of the same day does not post twice either');
  assert.ok(d.state.spends.length <= 3, 'and never past the day\'s allowance');
});

test('a rerun after a crash between a post and its spend adopts the post and writes no second', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 }, failOn: { record_pool_spend: 1 } });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.` }));
  const first = await run(d, m);
  assert.ok(first.status === 'ok');
  assert.equal(first.picks[0]!.status, 'failed');
  assert.match(first.picks[0]!.why!, /the post was written but its spend was not recorded/);
  assert.equal(d.state.acts.filter((a) => a.kind === 'post').length, 3, 'all three posts were written');
  assert.equal(d.state.spends.length, 2, 'one has no row');
  const orphaned = first.picks[0]!.staff;
  const paid = m.chats.length;
  const second = await run(d, m);
  assert.ok(second.status === 'ok');
  assert.equal(second.adopted.find((p) => p.staff === orphaned)!.status, 'adopted');
  assert.deepEqual(second.picks, [], 'the day is done (two spends are there), so the daily path does not pick it again');
  assert.equal(d.state.acts.filter((a) => a.kind === 'post').length, 3, 'no second post');
  assert.equal(d.state.spends.length, 3, 'the orphan now has its row');
  assert.equal(d.state.spends.find((s) => s.staff === orphaned)!.record.adopted, true);
  assert.equal(m.chats.length, paid, 'and no model call was made for it');
});

test('an adopted thread start uses the week\'s thread: no later pick in the rerun starts a second', async () => {
  const d = fakeDb({ failOn: { record_pool_spend: 1 }, noThread: [CLERK, MON] });
  const m = fakeModels(normal);
  const first = await run(d, m);
  assert.ok(first.status === 'ok');
  assert.equal(first.picks[0]!.status, 'failed');
  assert.equal(d.count('write_staff_thread'), 1);
  const second = await run(d, m);
  assert.ok(second.status === 'ok');
  assert.equal(second.adopted[0]!.status, 'adopted');
  assert.equal(second.adopted[0]!.startedThread, true);
  assert.equal(d.count('write_staff_thread'), 1, 'no second thread start in the rerun');
  assert.equal(d.state.spends.filter((s) => s.started_thread).length, 1);
});

test('an adopted post takes its card: the crash between the card and the spend still counts two slots', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 }, failOn: { record_pool_spend: 1 } });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.`, card: { key: 'stick-around', on: 'reply' } }));
  const first = await run(d, m);
  assert.ok(first.status === 'ok');
  assert.equal(first.picks[0]!.status, 'failed');
  const cardAct = d.state.acts.find((a) => a.kind === 'card')!;
  const second = await run(d, m);
  assert.ok(second.status === 'ok');
  const adopted = second.adopted[0]!;
  assert.equal(adopted.card, cardAct.id);
  assert.equal(d.state.spends.find((s) => s.staff === adopted.staff)!.card_act, cardAct.id, 'the spend names the card, so the week counts its slot');
  assert.equal(d.count('staff_play_card'), 1, 'and no second card is played');
});

test('a rerun cannot spend past the day\'s allowance counting the rows already there', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 }, named: [SIGH, CLERK, MON, HYPE] });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.` }));
  // Three personas spent earlier today (a card each: three posts and a card is four slots of the day's four).
  for (const [i, s] of [CLERK, SIGH, MON].entries()) d.state.spends.push({ day: DAY, staff: s, trigger: 'named', post_act: `old-${i}`, card_act: i === 0 ? 'old-card' : null, started_thread: false, record: {} });
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(m.chats.length, 0, 'the day is spent: four slots, three posts and a card');
  assert.ok(out.picks.every((p) => p.status === 'already' || p.status === 'skipped'));
});

test('a persona on the old voice writes its words in raw completion and gives no title, card or note', async () => {
  const old: Instance = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } };
  const d = fakeDb({ pool: { threadsWeekly: 0 }, named: [SIGH] });
  const m = fakeModels(() => ({ words: 'chat' }), 'ur post is soooo cool!!!');
  const out = await run(d, m, old);
  assert.ok(out.status === 'ok');
  assert.equal(m.chats.length, 0);
  assert.equal(m.completions.length, 1);
  assert.equal(m.completions[0]!.duty, 'chatter');
  assert.equal(m.completions[0]!.staff, SIGH);
  assert.equal(d.of('write_staff_act')[0]!.payload.body, 'ur post is soooo cool!!!');
  assert.equal(d.count('write_staff_note') + d.count('staff_play_card') + d.count('staff_set_card'), 0);
});

const oldSigh = (settings: Partial<Instance['settings']> = {}): Instance => ({
  ...dividedWorld, settings: { ...dividedWorld.settings, ...settings },
  system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) },
});

test('an old voice\'s pool post asks for the most the window leaves, and its frame fits what the window leaves for the prompt', async () => {
  const room = async (settings: Partial<Instance['settings']>) => {
    const d = fakeDb({ pool: { threadsWeekly: 0 }, named: [SIGH] });
    const m = fakeModels(() => ({ words: 'chat' }), 'a post');
    const world = oldSigh(settings);
    await run(d, m, world);
    return { req: m.completions[0]!, count: tokenCounter(world.settings.oldVoiceTokenizer), window: world.settings.oldVoiceWindow };
  };
  const roomy = await room({});
  assert.equal(roomy.req.maxTokens, 400, 'Divided World\'s window leaves 768, so the 400 stands');
  const tight = await room({ oldVoiceWindow: 400, oldVoicePromptFloor: 256 });
  assert.equal(tight.req.maxTokens, 144, 'a window of 400 with a floor of 256 leaves 144');
  assert.ok(tight.count(tight.req.prompt) <= tight.window - 144, 'the prompt fits the budget');
  const bare = await room({ oldVoiceWindow: 64, oldVoicePromptFloor: 8 });
  assert.equal(bare.req.maxTokens, 56);
  assert.ok(bare.req.prompt.endsWith(`${dividedWorld.system.roster.find((p) => p.key === SIGH)!.name}:`), 'the persona\'s own line is never removed');
});

test('an old voice\'s pool post drops whole posts, lowest tier first, when the thread overflows the window less its answer', async () => {
  const world = oldSigh({ oldVoiceWindow: 400, oldVoicePromptFloor: 256, digestExcerptChars: 300, pool: { ...dividedWorld.settings.pool, chatterThreadPosts: 8 } });
  const d = fakeDb({ pool: { threadsWeekly: 0 }, named: [SIGH], longThread: 8 });
  const m = fakeModels(() => ({ words: 'chat' }), 'a post');
  await run(d, m, world);
  const req = m.completions[0]!;
  const count = tokenCounter(world.settings.oldVoiceTokenizer);
  const budget = world.settings.oldVoiceWindow - req.maxTokens!;
  assert.equal(req.maxTokens, 144);
  assert.ok(count(req.prompt) <= budget, `${count(req.prompt)} tokens against a budget of ${budget}`);
  assert.ok(!req.prompt.includes('Poster1:') && req.prompt.includes('Poster0:') && req.prompt.includes('Poster7:'), 'a stranger\'s post went before the opener, and the quoted newest stayed');
  assert.ok(req.prompt.endsWith(`${dividedWorld.system.roster.find((p) => p.key === SIGH)!.name}:`));
});

test('an old voice\'s pool post that the window refuses (promptTooLong, or a server\'s own 4xx) is a rejected pick that writes nothing', async () => {
  for (const refusal of [new PromptTooLong(900, 600), new AnswerRejected('the server refused', 'refused:400')]) {
    const d = fakeDb({ pool: { threadsWeekly: 0 }, named: [SIGH] });
    const m = fakeModels(() => ({ words: 'chat' }), refusal);
    const out = await run(d, m, oldSigh());
    assert.ok(out.status === 'ok');
    assert.equal(m.completions.length, 1, 'asked once and not again');
    assert.equal(out.picks[0]!.status, 'rejected');
    assert.equal(d.count('write_staff_act'), 0);
  }
});

test('an old voice\'s pool post whose server answers 401 (a bad key stays a ProviderRefusal, #583) is a failed pick that writes nothing', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 }, named: [SIGH] });
  const m = fakeModels(() => ({ words: 'chat' }), new ProviderRefusal('HTTP 401 bad key', 401));
  const out = await run(d, m, oldSigh());
  assert.ok(out.status === 'ok');
  assert.equal(m.completions.length, 1, 'asked once and not again');
  assert.equal(out.picks[0]!.status, 'failed');
  assert.equal(d.count('write_staff_act'), 0);
});

test('an old-voice answer that hits the scrubber twice files a rejected pick and writes nothing; one hit is retried', async () => {
  const withWords = (scrubWords: string[]): Instance => ({ ...dividedWorld, system: { ...dividedWorld.system, scrubWords, roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } });
  const d = fakeDb({ pool: { threadsWeekly: 0 }, named: [SIGH] });
  const m = fakeModels(() => ({ words: 'chat' }), 'you absolute badword');
  const out = await run(d, m, withWords(['badword']));
  assert.ok(out.status === 'ok');
  assert.equal(m.completions.length, 2, 'asked again once');
  assert.equal(out.picks[0]!.status, 'rejected');
  assert.equal(d.count('write_staff_act'), 0);
  const once = fakeDb({ pool: { threadsWeekly: 0 }, named: [SIGH] });
  const answers = ['you absolute badword', 'a kinder post'];
  const m2 = fakeModels(() => ({ words: 'chat' }));
  m2.models.complete = async (r) => { m2.completions.push(r); return result(answers[m2.completions.length - 1]!); };
  const ok = await run(once, m2, withWords(['badword']));
  assert.ok(ok.status === 'ok');
  assert.equal(m2.completions.length, 2);
  assert.equal(once.of('write_staff_act')[0]!.payload.body, 'a kinder post');
});

test('a spin start needs no beats board, and a plain start with none is skipped', async () => {
  const d = fakeDb({ boards: { [GENERAL]: 'elsewhere' } });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_thread'), 0);
  assert.equal(d.count('write_staff_spin'), 1, 'the database places a spin, on its origin board');
  assert.equal(d.count('write_staff_act'), 2);
  const none = fakeDb({ boards: { [GENERAL]: 'elsewhere' }, noThread: [SIGH, CLERK, MON] });
  const out2 = await run(none, fakeModels(normal));
  assert.ok(out2.status === 'ok');
  assert.ok(out2.picks.every((p) => p.status === 'skipped' && /no board on its beats/.test(p.why!)), 'a stumble with no board and no Act has nowhere to post');
});

test('through the real model layer: a transport failure is retried once on the request and then succeeds, and each call is a ledger row naming the duty and the persona', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 }, named: [SIGH] });
  const rows: ModelCallRow[] = [];
  const reply = (text: string) => new Response(JSON.stringify({
    id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text }],
    usage: { input_tokens: 1000, output_tokens: 500, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 }, service_tier: 'standard' },
  }), { status: 200 });
  let sent = 0;
  const fetch = (async () => {
    sent++;
    if (sent === 1) throw new TypeError('fetch failed');
    return reply(JSON.stringify({ words: 'Back from a bad connection.', note: 'It took two tries.' }));
  }) as unknown as typeof globalThis.fetch;
  const models = realModels((n) => ({ ANTHROPIC_API_KEY: 'sk-test' } as Record<string, string>)[n], async (row) => { rows.push(row); }, {
    tiers: { strong: 'claude-opus-5-5', steady: 'claude-sonnet-5-5', light: 'claude-haiku-5-5' }, oldVoice: { window: 1024, count: (t: string) => t.length }, fetch, sleep: async () => {},
  });
  const out = await runChatter(d.db, models, dividedWorld, SLOT);
  assert.ok(out.status === 'ok');
  assert.equal(sent, 2, 'one retry');
  assert.equal(rows.length, 1, 'one ledger row for the call');
  assert.equal(rows[0]!.duty, 'chatter');
  assert.equal(rows[0]!.staff, SIGH);
  assert.equal(rows[0]!.outcome, 'ok');
  assert.equal(rows[0]!.retries, 1);
  assert.ok(rows[0]!.costMicrodollars > 0, 'priced from the usage block');
  assert.equal(d.count('write_staff_act'), 1, 'and one post, not two');
  assert.equal(d.state.spends.length, 1);
});

test('the database failing before anything is written fails the run loudly, and a bad slot is refused', async () => {
  await assert.rejects(run(fakeDb({ failOn: { pool_context: 'always' } }), fakeModels(normal)), /connection dropped/);
  await assert.rejects(run(fakeDb(), fakeModels(normal), dividedWorld, 'not a time'), /slot is not a time/);
});

test('a staff Cast is told the day, so the card Act is tied to its post exactly', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 } });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.`, card: { key: 'stick-around', on: 'reply' } }));
  await run(d, m);
  const doors = d.of('staff_play_card');
  assert.ok(doors.length > 0);
  assert.ok(doors.every((a) => a.pool_day === DAY), 'every staff Cast carries the pool day');
});

test('an orphan from an earlier day of the week is adopted today, on its own day, and counts in the week and the thread share', async () => {
  const d = fakeDb();
  d.state.acts.push({ id: 'old-start', staff: SIGH, kind: 'thread', thread: 'old-thread', target: null, payload: { pool: '2026-11-03', body: 'x' } });
  d.state.acts.push({ id: 'old-card', staff: SIGH, kind: 'set', thread: null, target: 'old-start', payload: {} });
  d.state.acts.push({ id: 'last-week', staff: CLERK, kind: 'post', thread: T1, target: null, payload: { pool: '2026-11-01', body: 'x' } });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.adopted.map((a) => [a.staff, a.status, a.day, a.post, a.card]), [[SIGH, 'adopted', '2026-11-03', 'old-start', 'old-card']]);
  const spend = d.state.spends.find((s) => s.post_act === 'old-start')!;
  assert.equal(spend.day, '2026-11-03', 'recorded on its own day');
  assert.equal(spend.card_act, 'old-card');
  assert.equal(spend.started_thread, true);
  assert.equal(d.state.spends.some((s) => s.post_act === 'last-week'), false, 'a post of the week before is not this week\'s');
  const calls = d.calls.map((c) => c.fn);
  assert.ok(calls.indexOf('pool_orphans') < calls.indexOf('pool_week'), 'adopted before the week is read, so the week counts it');
  assert.equal(d.count('write_staff_thread'), 0, 'its thread is the week\'s one thread');
  // The week's spend as the next read sees it counts the post and its card.
  const week = await d.db.rpc<{ spent: number; threads: number }>('pool_week', { today: DAY });
  assert.equal(week.spent, 2);
  assert.equal(week.threads, 1);
});

test('a run that loses the claim writes nothing and reads nothing past it', async () => {
  const d = fakeDb();
  d.state.held = true;
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.equal(out.status, 'busy');
  assert.deepEqual(d.calls.map((c) => c.fn).filter((f) => f !== 'instance_settings'), ['claim_pool_round', 'pool_day_started', 'sessions_day', 'claim_pool_run']);
  assert.equal(d.calls.find((c) => c.fn === 'claim_pool_run')!.args.on_day, DAY);
  assert.equal(m.chats.length + m.completions.length, 0, 'and no model was paid');
  assert.equal(d.state.acts.length + d.state.spends.length + d.state.notes.length, 0);
});

test('the claim is taken at the start of the run, before any write, and a disabled System claims nothing', async () => {
  const d = fakeDb();
  await run(d, fakeModels(normal));
  const calls = d.calls.map((c) => c.fn);
  assert.ok(calls.indexOf('claim_pool_run') < calls.indexOf('pool_context'));
  assert.equal(d.count('claim_pool_run'), 1);
  const off = fakeDb({ enabled: false });
  await run(off, fakeModels(normal));
  assert.equal(off.count('claim_pool_run'), 0);
});

/* ------------------------------------------------------------------------------- a persona chooses its card's options ---- */

const asks = (card: Record<string, unknown>) => (r: ChatRequest) => ({ words: `A reply from ${r.staff}.`, card: { on: 'reply', ...card } });
const oneReply = { pool: { threadsWeekly: 0 } };

test('Autocorrect is offered with its options in the prompt and the schema, and Whoops! carries config.whoops', async () => {
  const d = fakeDb(oneReply);
  const m = fakeModels(asks({ key: 'autocorrect', config: { autocorrect: { phrase: 'fine topping', replacement: 'terrible crime' } } }));
  await run(d, m);
  const offered = m.chats.find((c) => (c.schema as any).properties.card)!;
  const schema = offered.schema as any;
  assert.deepEqual(Object.keys(schema.properties.card.properties.config.properties).sort(), ['autocorrect', 'stick-around', 'this', 'whoops']);
  assert.match(offered.system, /card\.config\.autocorrect/);
  assert.deepEqual((offered.rules as any).fields.card.fields.config, { type: 'any', optional: true }, 'and the model layer\'s rule passes the options through for the card\'s own validator');
});

test('a persona\'s valid Autocorrect is played with its phrase, on the whole post, and the config is on the record', async () => {
  const d = fakeDb(oneReply);
  const m = fakeModels(asks({ key: 'autocorrect', config: { autocorrect: { phrase: 'fine topping', replacement: 'terrible crime' } } }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  const play = d.of('staff_play_card')[0]!;
  assert.equal(play.card, 'autocorrect');
  assert.deepEqual(play.config, { phrase: 'fine topping', replacement: 'terrible crime' });
  assert.deepEqual(autocorrectRules.validateConfig(play.config).ok, true);
  const spend = d.state.spends.find((x) => x.staff === play.staff_key)!;
  assert.deepEqual(spend.record.cardConfig, play.config);
  assert.equal(spend.record.cardOptionsFailed, undefined);
  assert.equal(d.count('card_target_reach') >= 1, true, 'the target was read as the act function reads it');
});

test('a phrase not in the post drops the card with the trim, and the post is written', async () => {
  const d = fakeDb(oneReply);
  const m = fakeModels(asks({ key: 'autocorrect', config: { autocorrect: { phrase: 'banana split', replacement: 'terrible crime' } } }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('staff_play_card'), 0, 'Autocorrect has no fallback');
  assert.equal(d.count('write_staff_act'), 3, 'every post is written');
  const pick = out.picks.find((x) => x.cardRefused)!;
  assert.match(pick.cardOptionsFailed!, /autocorrect.*banana split|not in this post/);
  assert.equal(pick.cardRefused, 'no configuration could be built for the card');
  assert.ok(pick.trims.some((t) => t.path === 'card.config.autocorrect'), 'the trim names the card');
  assert.equal(pick.status, 'posted');
});

test('an Autocorrect without options is dropped the same way, with no failure to name', async () => {
  const d = fakeDb(oneReply);
  await run(d, fakeModels(asks({ key: 'autocorrect' })));
  assert.equal(d.count('staff_play_card'), 0);
});

test('an ink that is not a color falls back to a staffConfigs ink, with the trim', async () => {
  const d = fakeDb(oneReply);
  const m = fakeModels(asks({ key: 'whoops', config: { whoops: { color: 'not a color at all' } } }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  const play = d.of('staff_play_card')[0]!;
  const config = play.config as { color: string };
  assert.deepEqual(whoopsRules.validateConfig(config), { ok: true, value: config });
  assert.ok((whoopsRules.staffConfigs ?? []).some((c) => (c as { color: string }).color === config.color), 'one of the five');
  const pick = out.picks.find((x) => x.card)!;
  assert.match(pick.cardOptionsFailed!, /^whoops: /);
  assert.ok(pick.trims.some((t) => t.path === 'card.config.whoops'));
  assert.deepEqual(d.state.spends.find((x) => x.staff === play.staff_key)!.record.cardConfig, config);
});

test('a persona\'s valid ink is played as given', async () => {
  const d = fakeDb(oneReply);
  await run(d, fakeModels(asks({ key: 'whoops', config: { whoops: { color: '#12ab34' } } })));
  assert.deepEqual(d.of('staff_play_card')[0]!.config, { color: '#12ab34' });
});

test('an answer carrying another card\'s options keeps only the chosen card\'s', async () => {
  const d = fakeDb(oneReply);
  const m = fakeModels(asks({ key: 'whoops', config: { whoops: { color: 'teal' }, autocorrect: { phrase: 'fine topping', replacement: 'x y z' } } }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(d.of('staff_play_card')[0]!.config, { color: 'teal' });
  assert.ok(out.picks.some((x) => x.trims.some((t) => t.path === 'card.config.autocorrect' && t.predicate === 'notChosen')));
});

test('a wrongly typed option costs neither the post nor the card: the ink falls back with a trim', async () => {
  const d = fakeDb(oneReply);
  const out = await run(d, fakeModels(asks({ key: 'whoops', config: { whoops: { color: 5 } } })));
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_act'), 3, 'every post is written');
  const play = d.of('staff_play_card')[0]!;
  const config = play.config as { color: string };
  assert.ok((whoopsRules.staffConfigs ?? []).some((c) => (c as { color: string }).color === config.color), 'the fallback ink');
  const pick = out.picks.find((x) => x.card)!;
  assert.equal(pick.status, 'posted');
  assert.ok(pick.trims.some((t) => t.path === 'card.config.whoops'));
  const auto = await run(fakeDb(oneReply), fakeModels(asks({ key: 'autocorrect', config: { autocorrect: 'teal' } })));
  assert.ok(auto.status === 'ok' && auto.picks.every((x) => x.status === 'posted'), 'a non-object option for the chosen card is trimmed and the post stands');
});

const NATO = 'alpha bravo charlie delta echoes foxtrot golfing hotel';
const cues = (...words: string[]) => ({ cues: words.map((phrase) => ({ phrase, sound: 'laugh' })) });

test('a persona\'s seven Laugh Track cues become five with one trim named, and the five-cue play is made rather than the fallback', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0, cardRarityMost: 'uncommon' }, targetBody: NATO });
  const m = fakeModels(asks({ key: 'laugh-track', config: { 'laugh-track': cues('alpha', 'bravo', 'charlie', 'delta', 'echoes', 'foxtrot', 'golfing') } }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  const play = d.of('staff_play_card')[0]!;
  assert.equal(play.card, 'laugh-track');
  assert.deepEqual((play.config as { cues: { phrase: string }[] }).cues.map((c) => c.phrase), ['alpha', 'bravo', 'charlie', 'delta', 'echoes']);
  assert.equal(laughTrackRules.validateConfig(play.config).ok, true);
  const pick = out.picks.find((x) => x.card)!;
  assert.equal(pick.cardOptionsFailed, undefined, 'the repaired options passed');
  assert.deepEqual(pick.trims.filter((t) => t.path === 'card.config.laugh-track.cues'), [{ path: 'card.config.laugh-track.cues', predicate: 'mostFiveCues', before: 7, after: 5 }]);
  const spend = d.state.spends.find((x) => x.staff === play.staff_key)!;
  assert.deepEqual(spend.record.trims.filter((t: { path: string }) => t.path === 'card.config.laugh-track.cues').length, 1, 'and it is on the call\'s record');
});

test('Laugh Track cues none of which are in the post are refused in the card\'s own words, with the original options and no invented cue', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0, cardRarityMost: 'uncommon' }, targetBody: NATO });
  const out = await run(d, fakeModels(asks({ key: 'laugh-track', config: { 'laugh-track': cues('banana split') } })));
  assert.ok(out.status === 'ok');
  const pick = out.picks.find((x) => x.cardOptionsFailed)!;
  assert.match(pick.cardOptionsFailed!, /laugh-track: .*banana split/);
  assert.equal(pick.trims.some((t) => t.path === 'card.config.laugh-track.cues'), false, 'nothing was repaired');
  assert.equal(d.count('staff_play_card'), 0);
});

test('a persona\'s Laugh Track set on its own post keeps its cues though they are not in that post', async () => {
  // The real Laugh Track is a cast card, which a persona lands on a reply only; so this offers its rules (its validation and its repair) as a set (play `set`, a trap that springs on a cast and names a catch, and no set phrase, which only a cast card has).
  const { setPhrase: _waits, ...rules } = laughTrackRules;
  const settable = { ...rules, play: 'set' as const, drawsEffect: undefined, trap: { trigger: { on: 'cast' as const } }, catches: () => 'whoops' };
  const tuned: Instance = { ...dividedWorld, cards: dividedWorld.cards.map((c) => (c.key === 'laugh-track' ? settable : c)) };
  const d = fakeDb({ pool: { threadsWeekly: 0, cardRarityMost: 'uncommon' } });
  const m = fakeModels((r) => ({ words: 'Pizza time, everyone.', card: { key: 'laugh-track', on: 'own', config: { 'laugh-track': { cues: [{ phrase: 'Luigi', sound: 'boo' }, { phrase: 'pizza', sound: 'cheer' }] } } }, note: `Replied, ${r.staff}.` }));
  const out = await run(d, m, tuned);
  assert.ok(out.status === 'ok');
  const set = d.of('staff_set_card')[0]!;
  assert.ok(set, 'the Laugh Track was set: ' + JSON.stringify(out.picks));
  assert.equal(set.card, 'laugh-track');
  assert.deepEqual((set.config as { cues: { phrase: string }[] }).cues.map((c) => c.phrase), ['Luigi', 'pizza'], 'both cues, in order');
  const pick = out.picks.find((x) => x.card)!;
  assert.deepEqual(pick.trims.filter((t) => t.path === 'card.config.laugh-track.cues'), [], 'no trim');
});

test('the card\'s repair trims are on the record even when the decision then refuses', async () => {
  const trim = { path: 'card.config.laugh-track.cues', predicate: 'mostFiveCues', before: 9, after: 0 };
  const repairing = { ...laughTrackRules, repairStaff: () => ({ config: { cues: [] }, trims: [trim] }) };
  const tuned: Instance = { ...dividedWorld, cards: dividedWorld.cards.map((c) => (c.key === 'laugh-track' ? repairing : c)) };
  const d = fakeDb({ pool: { threadsWeekly: 0, cardRarityMost: 'uncommon' }, targetBody: NATO });
  const out = await run(d, fakeModels(asks({ key: 'laugh-track', config: { 'laugh-track': cues('alpha') } })), tuned);
  assert.ok(out.status === 'ok');
  const pick = out.picks.find((x) => x.cardOptionsFailed)!;
  assert.ok(pick, 'the options were refused');
  assert.deepEqual(pick.trims.filter((t) => t.predicate === 'mostFiveCues'), [trim], 'the repair\'s trim is named though the decision refused');
  const spend = d.state.spends.find((x) => x.staff === pick.staff)!;
  assert.ok(spend.record.trims.some((t: { predicate: string }) => t.predicate === 'mostFiveCues'), 'and it is on the call\'s record');
});

test('a repairStaff that throws is no repair: the options are decided as given, the fallback is built and the throw is named', async () => {
  const throwing = { ...whoopsRules, repairStaff: () => { throw new SyntaxError('Invalid regular expression'); } };
  const tuned: Instance = { ...dividedWorld, cards: dividedWorld.cards.map((c) => (c.key === 'whoops' ? throwing : c)) };
  const bad = await run(fakeDb(oneReply), fakeModels(asks({ key: 'whoops', config: { whoops: { color: 5 } } })), tuned);
  assert.ok(bad.status === 'ok');
  const pick = bad.picks.find((x) => x.card)!;
  assert.equal(pick.status, 'posted', 'the post stands');
  assert.ok(pick.trims.some((t) => t.path === 'card.config.whoops' && t.predicate === 'repairThrew'), 'the throw is named');
  assert.ok(pick.trims.some((t) => t.path === 'card.config.whoops' && t.after === 0 && t.predicate !== 'repairThrew'), 'the options failed as they would without the hook');
  const d = fakeDb(oneReply);
  const good = await run(d, fakeModels(asks({ key: 'whoops', config: { whoops: { color: '#12ab34' } } })), tuned);
  assert.ok(good.status === 'ok');
  assert.deepEqual(d.of('staff_play_card')[0]!.config, { color: '#12ab34' }, 'valid options are decided as given');
});

test('a Set with options reads its own new post as the target, after it is written, and sets with the decided config', async () => {
  // The only Divided World set card with options is Card Collector, whose option is the card it names; so the instance here carries a set card on a cast
  // with Whoops!'s options and a catch of its own: the persona's ink is checked by the card's own rules, and the named catch goes to SQL.
  const whoops = dividedWorld.cards.find((c) => c.key === 'whoops')!;
  const snare = { ...whoops, key: 'snare', name: 'Snare', play: 'set' as const, drawsEffect: undefined, trap: { trigger: { on: 'cast' as const } }, catches: () => 'whoops' };
  const tuned: Instance = { ...dividedWorld, cards: [...dividedWorld.cards, snare] };
  const d = fakeDb(oneReply);
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.`, card: { key: 'snare', on: 'own', config: { snare: { color: '#12ab34' } } } }));
  const out = await run(d, m, tuned);
  assert.ok(out.status === 'ok');
  const set = d.of('staff_set_card')[0]!;
  assert.ok(set, 'the Set was made');
  assert.equal(set.card, 'snare');
  assert.deepEqual(set.config, { color: '#12ab34' });
  assert.equal(set.catches, 'whoops', 'the card\'s own named catch goes to staff_set_card');
  const post = d.state.acts.find((a) => a.id === set.target)!;
  assert.equal(post.kind, 'post', 'the target is the persona\'s own new post');
  const reads = d.calls.filter((c) => c.fn === 'card_target_reach' && c.args.target === set.target);
  assert.ok(reads.length >= 1, 'that post was read as the card\'s target');
  const wrote = d.calls.findIndex((c) => c.fn === 'write_staff_act' && c.args.staff_key === set.staff_key);
  const read = d.calls.findIndex((c) => c.fn === 'card_target_reach' && c.args.target === set.target);
  const setAt = d.calls.findIndex((c) => c.fn === 'staff_set_card');
  assert.ok(wrote >= 0 && wrote < read && read < setAt, 'written, then read, then set');
});

test('a persona\'s Card Collector is offered with its options and stores the card it names; Hall Pass is never offered', async () => {
  const hall = dividedWorld.cards.find((c) => c.key === 'hall-pass')!;
  const trap = dividedWorld.cards.find((c) => c.key === 'card-collector')!;
  assert.equal(staffOffers(hall), false, 'a Mod Bot visits only players\' posts');
  assert.equal(staffOffers(trap), true);
  // Divided World's pool plays commons; an instance that lets it play uncommons offers the Card Collector.
  const d = fakeDb({ pool: { threadsWeekly: 0, cardRarityMost: 'uncommon' } });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.`, card: { key: 'card-collector', on: 'own', config: { 'card-collector': { card: 'whoops' } } } }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  const set = d.of('staff_set_card')[0]!;
  assert.ok(set, 'the Card Collector was set: ' + JSON.stringify(out.picks));
  assert.deepEqual({ card: set.card, config: set.config, catches: set.catches }, { card: 'card-collector', config: { card: 'whoops' }, catches: 'whoops' });
  const hallModels = fakeModels((r) => ({ words: `A reply from ${r.staff}.`, card: { key: 'hall-pass', on: 'own' } }));
  const d2 = fakeDb({ pool: { threadsWeekly: 0, cardRarityMost: 'uncommon' } });
  await run(d2, hallModels);
  assert.equal(d2.count('staff_set_card'), 0, 'a Hall Pass the model names is not set');
});

test('a post at its effects limit is offered no drawing cast, and a mark-only cast; a post with room is offered both', async () => {
  const marker = { key: 'marker', name: 'Test Marker', alignment: 'salty' as const, rarity: 'common' as const, playPrice: () => 0, canApply: () => ({ ok: true as const, value: undefined }), validateConfig: (c: unknown) => ({ ok: true as const, value: c }), staffConfigs: [{}] };
  const world: Instance = { ...dividedWorld, cards: [...dividedWorld.cards, marker] };
  assert.notEqual(world.cards.find((c) => c.key === 'whoops')!.drawsEffect, undefined, 'Whoops! draws an effect');
  const offeredWith = async (effectsUp: number) => {
    const d = fakeDb({ pool: { threadsWeekly: 0 }, effectsUp });
    const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.` }));
    await run(d, m, world);
    const asked = m.chats.map((c) => JSON.stringify(c.schema) + c.system + c.messages.map((x) => x.content).join(' '));
    return { whoops: asked.some((a) => a.includes('whoops')), marker: asked.some((a) => a.includes('Test Marker')), reads: d.count('post_effects_up'), args: d.of('post_effects_up') };
  };
  const full = await offeredWith(world.settings.postEffects);
  assert.deepEqual([full.whoops, full.marker], [false, true], 'full: no drawing card, the mark-only card');
  assert.ok(full.reads >= 1 && full.args.every((a) => typeof a.post === 'string'), 'the quoted post was read');
  const room = await offeredWith(world.settings.postEffects - 1);
  assert.deepEqual([room.whoops, room.marker], [true, true], 'with room: both');
});

test('a card that writes is not offered to the pool where the instance runs no old voice, and is where it does', async () => {
  const typewriter = { key: 'typewriter', name: 'Test Typewriter', alignment: 'salty' as const, rarity: 'common' as const, playPrice: () => 0, canApply: () => ({ ok: true as const, value: undefined }), validateConfig: (c: unknown) => ({ ok: true as const, value: c }), staffConfigs: [{}], writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] as string[] }) } };
  const withVoice = (oldVoice: boolean): Instance => ({ ...dividedWorld, cards: [...dividedWorld.cards, typewriter], settings: { ...dividedWorld.settings, oldVoice } });
  const offered = async (oldVoice: boolean) => {
    const d = fakeDb({ pool: { threadsWeekly: 0 } });
    const m = fakeModels(normal);
    await run(d, m, withVoice(oldVoice));
    return m.chats.some((c) => c.system.includes('Test Typewriter') || c.messages.some((x) => x.content.includes('Test Typewriter')));
  };
  assert.equal(await offered(true), true, 'the card is on offer where the endpoint runs');
  assert.equal(await offered(false), false, 'and withheld where there is none');
});

test('a completion made for a card play is a request with the duty cardText and the play it was made for', () => {
  const request: CompletionRequest = { duty: 'cardText', play: 'act-1', prompt: 'p', temperature: 1, topP: 1, stop: [], maxTokens: 40, lines: 'many' };
  assert.equal(request.duty, 'cardText');
  assert.equal(request.play, 'act-1');
});

test('a Mod Bot\'s play of a card that writes hands staff_play_card the tokens the card\'s rules decide, from the settings as the rows hold them', async () => {
  const writing = { ...dividedWorld.cards.find((c) => c.key === 'you-were-saying')!, rarity: 'common' as const };
  const withVoice: Instance = { ...dividedWorld, settings: { ...dividedWorld.settings, oldVoice: true }, cards: dividedWorld.cards.map((c) => (c.key === writing.key ? writing : c)) };
  const d = fakeDb({ pool: { threadsWeekly: 0 } });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.`, card: { key: writing.key, on: 'reply' } }));
  const out = await run(d, m, withVoice);
  assert.ok(out.status === 'ok');
  const play = d.of('staff_play_card')[0];
  assert.ok(play, 'the writing card was played');
  assert.equal(play.tokens, writing.writes!.tokens(play.config as never, withVoice.settings));
  assert.ok(Number.isSafeInteger(play.tokens) && (play.tokens as number) >= 1);
  const plain = fakeDb({ pool: { threadsWeekly: 0 } });
  await run(plain, fakeModels((r) => ({ words: `A reply from ${r.staff}.`, card: { key: 'stick-around', on: 'reply' } })));
  assert.equal('tokens' in plain.of('staff_play_card')[0]!, false, 'a play of any other card carries none');
});

// Graffiti, a surface card: a Mod Bot names a stencil, a can and a spot (staffOptions); the card expands them into strokes (surface.validateDraw) and the play goes through staff_play_surface_card.
const rare = { pool: { threadsWeekly: 0, cardRarityMost: 'rare' } };
const graffitiAsks = (config?: unknown, extra: Record<string, unknown> = {}) => (r: ChatRequest) => ({ words: `A reply from ${r.staff}.`, card: { key: 'graffiti', on: 'reply', ...(config === undefined ? {} : { config: { graffiti: config } }), ...extra } });
const crown = { stencil: 'crown', can: 'red', spot: 4 };

test('a persona\'s Graffiti is offered with its options and played through staff_play_surface_card, with the stencil\'s strokes as its first draw and a configuration of {}', async () => {
  const d = fakeDb(rare);
  const m = fakeModels(graffitiAsks(crown));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.match(m.chats.find((c) => (c.schema as any).properties.card)!.system, /card\.config\.graffiti/);
  assert.equal(d.count('staff_play_card'), 0, 'the plain door is not used');
  const play = d.of('staff_play_surface_card')[0]!;
  assert.equal(play.card, 'graffiti');
  assert.deepEqual(play.config, {});
  assert.equal(play.message, '');
  assert.equal(play.first.stencil, 'crown');
  const strokes = play.first.groups.flatMap((g: any) => g.strokes);
  assert.ok(strokes.length > 0 && strokes.every((s: any) => s.can === 'red'), 'the stencil\'s strokes, in the persona\'s can');
  assert.equal(play.first_coats.length, 10000);
  assert.ok(/[^0]/.test(play.first_coats), 'the strokes lay coats');
  assert.deepEqual(play.first_places, [], 'a stencil is attached to its box, which has no place');
  assert.equal(typeof play.most, 'number');
  assert.equal(typeof play.most_live, 'number');
  assert.deepEqual(d.state.spends.find((x) => x.staff === play.staff_key)!.record.cardConfig, crown, 'the pick is on the record');
});

test('a persona with no valid pick still draws a stencil, one of the card\'s staffConfigs chosen by the seed, and the same on a rerun', async () => {
  const graffiti = dividedWorld.cards.find((c) => c.key === 'graffiti')!;
  const firsts = async (config?: unknown) => {
    const d = fakeDb(rare);
    const out = await run(d, fakeModels(graffitiAsks(config)));
    assert.ok(out.status === 'ok');
    const play = d.of('staff_play_surface_card')[0]!;
    assert.ok(play, 'a Graffiti was played');
    assert.equal(typeof play.first.stencil, 'string', 'a stencil, never an empty wall');
    assert.ok(play.first.groups.flatMap((g: any) => g.strokes).length > 0);
    assert.ok((graffiti.staffConfigs ?? []).some((c) => (c as { stencil: string }).stencil === play.first.stencil));
    return { stencil: play.first.stencil as string, trims: out.picks.flatMap((p) => p.trims.map((t) => t.path)).filter((t) => t.startsWith('card.config')) };
  };
  const none = await firsts();
  const junk = await firsts({ stencil: 'not a stencil', can: 'red', spot: 4 });
  const typed = await firsts({ stencil: 5, can: [], spot: 'middle' });
  assert.deepEqual(none.trims, [], 'no pick, nothing to trim');
  assert.ok(junk.trims.includes('card.config.graffiti') && typed.trims.includes('card.config.graffiti'), 'a pick that fails is a trim');
  assert.deepEqual(await firsts(), none, 'the same day draws the same stencil');
});

test('a wall pick that is offered draws on that wall through staff_draw_on_surface with the persona\'s stencil, and plays no card', async () => {
  const W = '66666666-6666-4666-8666-666666666666';
  const d = fakeDb({ ...rare, walls: [{ play: W, card: 'graffiti', about: 'Ann\'s post' }] });
  const m = fakeModels(graffitiAsks(crown, { wall: W }));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  const offered = m.chats.find((c) => (c.schema as any).properties.card)!;
  assert.deepEqual((offered.schema as any).properties.card.properties.wall.enum, [W]);
  assert.equal(d.count('staff_play_surface_card'), 0);
  const drew = d.of('staff_draw_on_surface')[0]!;
  assert.equal(drew.play, W);
  assert.equal(drew.payload.stencil, 'crown');
  assert.equal(typeof drew.payload.pool, 'string', 'the draw carries its pool day, so a crash before the spend is adopted');
  assert.equal(drew.coats.length, 10000);
  assert.deepEqual(drew.places, []);
  assert.equal(typeof drew.most, 'number');
  assert.ok(d.state.spends.some((x) => x.card_act !== null && x.staff === drew.staff_key), 'the draw spends the card slot');
});

test('a wall pick that is not offered is dropped, and the persona plays its Graffiti anew', async () => {
  const W = '66666666-6666-4666-8666-666666666666';
  const d = fakeDb({ ...rare, walls: [{ play: W, card: 'graffiti', about: 'Ann\'s post' }] });
  const out = await run(d, fakeModels(graffitiAsks(crown, { wall: '77777777-7777-4777-8777-777777777777' })));
  assert.ok(out.status === 'ok');
  assert.equal(d.count('staff_draw_on_surface'), 0, 'no draw on a wall nobody offered');
  assert.equal(d.count('staff_play_surface_card'), 1);
  assert.ok(out.picks.some((p) => p.trims.some((t) => t.path === 'card.wall' && t.predicate === 'offered')));
  // No wall on offer at all: the same pick is dropped the same way.
  const bare = fakeDb(rare);
  await run(bare, fakeModels(graffitiAsks(crown, { wall: W })));
  assert.equal(bare.count('staff_draw_on_surface'), 0);
});

test('at most three walls are offered, and only those of the card offered', async () => {
  const ids = [1, 2, 3, 4].map((n) => `66666666-6666-4666-8666-66666666666${n}`);
  const d = fakeDb({ ...rare, walls: [...ids.map((play) => ({ play, card: 'graffiti', about: 'a post' })), { play: '88888888-8888-4888-8888-888888888888', card: 'whoops', about: 'not a wall of this card' }] });
  const m = fakeModels(graffitiAsks(crown));
  await run(d, m);
  const offered = m.chats.find((c) => (c.schema as any).properties.card)!;
  assert.deepEqual((offered.schema as any).properties.card.properties.wall.enum, ids.slice(0, 3));
});

test('the structured chatter call is capped at CHATTER_TOKENS', async () => {
  const d = fakeDb({ pool: { cardRarityMost: 'uncommon' } });
  const m = fakeModels(normal);
  await run(d, m);
  assert.ok(m.chats.length > 0);
  for (const c of m.chats) assert.equal(c.maxTokens, CHATTER_TOKENS);
});

test('the options a persona\'s card is decided on read a forged quote as the post\'s own words, as card_target_reach reports it', async () => {
  const quoted = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const body = `[quote=${quoted}]cats[/quote] dogs`;
  const decide = async (forged?: string[]) => {
    const db: Db = { rpc: async <T>() => ({ act: 'p', kind: 'post', length: body.length, body, version: 'v1', effects: [], above: {}, ...(forged ? { forged } : {}) }) as T };
    const rules = realInstance.cards.find((c) => c.key === 'autocorrect')!;
    return decideOptions(db, realInstance, rules, 'p', 'reply', { phrase: 'cats', replacement: 'dogs' });
  };
  assert.equal((await decide()).ok, false, 'an honest quote is another post\'s words');
  assert.equal((await decide([quoted])).ok, true, 'a forged one is the poster\'s own');
});

/* ------------------------------------------------------------------------------------ the round (chattier staff, Task 7) ---- */

const min = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const at = (hhmm: string) => `2026-11-04T${hhmm}:00.000Z`;
const R1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const R2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
const R3 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3';
const R4 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4';
const reply = (act: string, when = '16:00', author = `char-${act.slice(-1)}`) => ({ act, author, at: at(when) });
const turnModels = () => fakeModels((r) => ({ words: `A turn from ${r.staff}.`, note: `Answered, ${r.staff}.` }));
const keptPick = (staff: string, thread = T1, quoting = Q1, extra: Record<string, unknown> = {}) => ({ staff, pick: { staff, office: staff === SIGH ? 'mod' : 'member', trigger: 'named', thread, quoting, act: quoting, subject: null, startThread: false, cardSlot: false, ...extra } });
const SIGH_NOW = { staff: SIGH, start: min('17:30'), end: min('18:15') };
const SIGH_LATER = { staff: SIGH, start: min('19:00'), end: min('20:00') };
const SIGH_EARLIER = { staff: SIGH, start: min('10:00'), end: min('10:30') };

test('cronMinutes reads a step in the minute field and takes 15 for anything else', () => {
  assert.equal(cronMinutes('*/15 * * * *'), 15);
  assert.equal(cronMinutes('*/5 * * * *'), 5);
  assert.equal(cronMinutes('*/30 * * * *'), 30);
  for (const other of ['37 17 * * *', '0,30 * * * *', '* * * * *', '*/0 * * * *', '*/x * * * *', '']) assert.equal(cronMinutes(other), 15, other);
});

test('the first round draws each posting persona\'s sessions and keeps the picks without posting them', async () => {
  const d = fakeDb({ pool: { sessions: { perDay: 1, minutes: { least: 20, most: 20 }, waking: { from: 19, to: 20 } } } });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_sessions'), 1);
  const write = d.of('write_sessions')[0]!;
  assert.equal(write.on_day, DAY);
  const rows = write.rows as { staff: string; start: number; end: number }[];
  assert.deepEqual(rows.map((r) => r.staff).sort(), [CLERK, HYPE, MON, SIGH].sort(), 'each posting persona of the roster');
  for (const r of rows) assert.ok(r.start >= min('19:00') && r.start <= min('19:45') && r.end - r.start === 30, `${r.staff} starts in its hour and lasts 20 minutes rounded up to the grid`);
  assert.equal(d.count('keep_pick'), 3, 'the three picks are kept');
  assert.deepEqual(d.state.kept.map((k) => k.staff).sort(), [CLERK, MON, SIGH].sort());
  assert.equal(d.state.kept[0]!.pick.trigger, 'named');
  assert.equal(d.count('write_staff_act') + d.count('write_staff_thread'), 0, 'no post yet: every persona has a session to come');
  assert.equal(m.chats.length, 0, 'and no model is paid');
  assert.equal(d.state.spends.length, 0);
  assert.deepEqual(out.picks, []);
  assert.deepEqual([...out.kept].sort(), [CLERK, MON, SIGH].sort());
});

test('a rerun of the first round writes neither the sessions nor the picks twice, and a crash between them is finished by the next round', async () => {
  const pool = { sessions: { perDay: 1, minutes: { least: 20, most: 20 }, waking: { from: 19, to: 20 } } };
  const d = fakeDb({ pool });
  const m = fakeModels(normal);
  await run(d, m);
  const sessions = d.state.sessions.length;
  const kept = d.state.kept.length;
  assert.ok(sessions > 0 && kept === 3);
  const again = await run(d, m, dividedWorld, '2026-11-04T17:52:00.000Z');
  assert.ok(again.status === 'ok');
  assert.equal(d.count('write_sessions'), 1, 'the day has its sessions; no second draw is written');
  assert.equal(d.count('keep_pick'), 3, 'and the daily path does not run again');
  assert.equal(d.state.sessions.length, sessions);
  assert.equal(d.state.kept.length, kept);
  // A round that dies after the picks are kept and before the sessions are written leaves no sessions, so the next round is a first round again: nothing is doubled.
  const crashed = fakeDb({ pool, failOn: { write_sessions: 1 } });
  await assert.rejects(run(crashed, m), /connection dropped/);
  assert.equal(crashed.state.sessions.length, 0);
  await run(crashed, m, dividedWorld, '2026-11-04T17:52:00.000Z');
  assert.equal(crashed.state.kept.length, 3, 'the picks are kept once');
  assert.equal(crashed.state.sessions.length, sessions, 'and the sessions are the same the draw made');
});

test('a kept pick posts in its persona\'s session and not before', async () => {
  const d = fakeDb({ sessions: [SIGH_LATER, { staff: CLERK, start: min('17:30'), end: min('18:15') }], kept: [keptPick(SIGH, T1, Q1), keptPick(CLERK, T2, Q2)] });
  const m = fakeModels(normal);
  const first = await run(d, m);
  assert.ok(first.status === 'ok');
  assert.deepEqual(first.picks.map((p) => [p.staff, p.status]), [[CLERK, 'posted']], 'only the persona in session posts');
  assert.deepEqual(d.state.spends.map((s) => s.staff), [CLERK]);
  assert.equal(d.count('write_staff_act'), 1);
  const next = await run(d, m, dividedWorld, at('19:07'));
  assert.ok(next.status === 'ok');
  assert.deepEqual(next.picks.map((p) => [p.staff, p.status]), [[SIGH, 'posted']]);
  assert.equal(d.state.spends.length, 2);
  const post = d.state.acts.find((a) => a.staff === SIGH)!;
  assert.equal(post.payload.pool, DAY, 'the pick\'s post carries the day, so a crash is adopted');
  assert.equal(post.target, Q1);
  assert.equal(d.state.notes.length, 2);
});

test('a kept pick written before `subject` existed (no such field) still posts', async () => {
  const k = keptPick(SIGH);
  delete (k.pick as Record<string, unknown>).subject;
  const d = fakeDb({ sessions: [SIGH_EARLIER], kept: [k] });
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.picks.map((p) => [p.staff, p.status]), [[SIGH, 'posted']]);
});

test('an oldFlame pick names its flame in the reason, its face read even where the memory no longer holds it', async () => {
  const d = fakeDb({ sessions: [SIGH_EARLIER], kept: [keptPick(SIGH, T1, Q1, { trigger: 'oldFlame', subject: 'c-flame' })], faces: { 'c-flame': { name: 'Gloomba', pronouns: null } } });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.ok((d.of('character_faces')[0]?.ids as string[] | undefined)?.includes('c-flame'), 'the flame\'s face is read');
  assert.ok(m.chats[0]!.system.includes('Why you are posting: Gloomba (it/its), a character you have strong feelings about, wrote one of today\'s hottest posts: the one you are replying to.'), 'the reason names the flame with its pronouns (the instance\'s, where the face has none)');
});

test('an oldFlame pick whose flame has no face (deleted, hidden) gives the plain reason, never "a character, a character"', async () => {
  const d = fakeDb({ sessions: [SIGH_EARLIER], kept: [keptPick(SIGH, T1, Q1, { trigger: 'oldFlame', subject: 'c-gone' })] });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.ok(m.chats[0]!.system.includes('Why you are posting: a character you have strong feelings about wrote one of today\'s hottest posts.'), 'the plain reason');
});

test('a kept pick whose persona has no session left posts in the next round', async () => {
  const d = fakeDb({ sessions: [SIGH_EARLIER], kept: [keptPick(SIGH)] });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.picks.map((p) => [p.staff, p.status]), [[SIGH, 'posted']], 'its only session ended at 10:30');
  // A persona with no session at all that day is the same: nothing is lost.
  const none = fakeDb({ sessions: [{ staff: CLERK, start: min('10:00'), end: min('10:30') }], kept: [keptPick(SIGH)] });
  const out2 = await run(none, fakeModels(normal));
  assert.ok(out2.status === 'ok');
  assert.deepEqual(out2.picks.map((p) => p.status), ['posted']);
  // A call that failed in the session is tried again in the first round after it ends, and not before it ends.
  const flaky = fakeDb({ sessions: [{ staff: SIGH, start: min('10:00'), end: min('11:00') }], kept: [keptPick(SIGH)] });
  let calls = 0;
  const bad = fakeModels((r) => { calls += 1; return calls === 1 ? new Error('provider down') : { words: `A reply from ${r.staff}.` }; });
  const during = await run(flaky, bad, dividedWorld, at('10:37'));
  assert.ok(during.status === 'ok');
  assert.deepEqual(during.picks.map((p) => p.status), ['failed']);
  assert.equal(flaky.state.spends.length, 0, 'a failed call spends nothing');
  const after = await run(flaky, bad, dividedWorld, at('11:07'));
  assert.ok(after.status === 'ok');
  assert.deepEqual(after.picks.map((p) => p.status), ['posted']);
});

test('a waiting reply is answered in the persona\'s next session and not out of session', async () => {
  const d = fakeDb({ sessions: [SIGH_LATER], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(m.chats.length, 0, 'out of session it does not answer');
  assert.equal(d.count('write_staff_turn'), 0);
  assert.deepEqual(out.turns, []);
  const next = await run(d, m, dividedWorld, at('19:07'));
  assert.ok(next.status === 'ok');
  assert.deepEqual(next.turns.map((t) => [t.staff, t.status]), [[SIGH, 'taken']]);
  const wrote = d.of('write_staff_turn')[0]!;
  assert.equal(wrote.staff_key, SIGH);
  assert.equal(wrote.in_session, 1);
  assert.equal(wrote.in_thread, T1);
  assert.deepEqual(wrote.answers, [R1]);
  assert.equal(wrote.quoting, R1);
  assert.equal(wrote.body, `A turn from ${SIGH}.`);
  const call = m.chats[0]!;
  assert.equal(call.duty, 'conversation', 'a duty of its own, so the ledger prices the turns apart');
  assert.equal(call.tier, 'light');
  assert.equal(call.staff, SIGH);
  assert.ok(call.rules);
  assert.deepEqual(d.state.notes.map((n) => n.staff), [SIGH], 'the note, as a pick\'s');
  assert.equal(d.state.notes[0]!.post, d.state.turns[0]!.post);
  assert.equal(d.state.spends.length, 0, 'a turn is no pick: the pool\'s spends are unchanged');
  // The read asks only for the sessions open now, since the wait.
  assert.deepEqual(d.of('pool_waiting')[0]!.staff_keys, [SIGH]);
  assert.equal(d.of('pool_waiting')[0]!.since, new Date(Date.parse(at('19:07')) - 48 * 3_600_000).toISOString());
});

test('two waiting replies in a thread make one turn that answers both and quotes the newest', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1, '15:00'), reply(R2, '16:30')] }] });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(m.chats.length, 1, 'one call');
  assert.equal(d.count('write_staff_turn'), 1);
  const wrote = d.of('write_staff_turn')[0]!;
  assert.deepEqual(wrote.answers, [R1, R2]);
  assert.equal(wrote.quoting, R2);
  const message = m.chats[0]!.messages[0]!.content;
  assert.ok(message.includes('Reply bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2 says hello.') && message.includes('Reply bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1 says hello.'), 'the persona is shown both');
  assert.equal(message.split('\n').filter((l) => l.includes('(answering)')).length, 2, 'both are marked as the replies it answers');
  assert.ok(!message.includes('…'), 'no post is cut');
  // The next round finds both answered: no second turn.
  const again = await run(d, m, dividedWorld, at('17:52'));
  assert.ok(again.status === 'ok');
  assert.equal(d.count('write_staff_turn'), 1);
});

test('a reply by a staff character makes no turn', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [{ ...reply(R1), staff: true }] }] });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(m.chats.length, 0);
  assert.equal(d.count('write_staff_turn'), 0);
});

test('a turn is capped per thread, per session, per day and by the round\'s share', async () => {
  const threeThreads = [T1, T2, T3].map((thread, i) => ({ staff: SIGH, thread, heat: 3 - i, replies: [reply([R1, R2, R3][i]!)] }));
  // The hottest thread goes first, and each thread has one turn in a round.
  const all = fakeDb({ sessions: [SIGH_NOW], waiting: threeThreads });
  const out = await run(all, turnModels(), dividedWorld, at('17:37'));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.thread), [T1, T2, T3], 'by the crowd\'s reactions');
  // Per session: two turns left of the session's two.
  const session = fakeDb({ sessions: [SIGH_NOW], waiting: threeThreads, pool: { turns: { waitHours: 48, perThread: 2, perSession: 2 } } });
  const s = await run(session, turnModels());
  assert.ok(s.status === 'ok');
  assert.equal(s.turns.length, 2, 'the session\'s own cap');
  // Per thread: the thread already has its one turn in this session.
  const thread = fakeDb({ sessions: [SIGH_NOW], waiting: threeThreads, spentTurns: [{ staff: SIGH, session: 0, thread: T1 }], pool: { turns: { waitHours: 48, perThread: 1, perSession: 4 } } });
  const t = await run(thread, turnModels());
  assert.ok(t.status === 'ok');
  assert.deepEqual(t.turns.map((x) => x.thread), [T2, T3], 'the full thread waits');
  // The day: in the last round the whole day is earned and one character of it is left; a turn starts on it, overdraws, and no second turn starts.
  const perDay = dividedWorld.settings.pool.charsPerDay;
  const day = fakeDb({ sessions: [{ staff: SIGH, start: min('23:30'), end: min('23:59') }], waiting: threeThreads, charsToday: perDay - 1 });
  const dd = await run(day, turnModels(), dividedWorld, at('23:52'));
  assert.ok(dd.status === 'ok');
  assert.equal(dd.turns.length, 1);
  assert.ok(dd.turns[0]!.chars! > 1, 'the turn is charged its prompt\'s size, which overdraws what was left');
  const spent = fakeDb({ sessions: [SIGH_NOW], waiting: threeThreads, charsToday: perDay });
  const none = turnModels();
  await run(spent, none);
  assert.equal(none.chats.length, 0, 'the ceiling is never passed');
  // The share: the day's characters are earned by time, floor(charsPerDay x (k+1) / 96) by round k, less what is spent: round 1 (00:22) has earned 100 of a day of 4,800, which one turn's prompt overdraws.
  const morning = fakeDb({ pool: { charsPerDay: 4800 }, sessions: [{ staff: SIGH, start: 0, end: 60 }], waiting: threeThreads.map((w) => ({ ...w, replies: [reply(w.replies[0]!.act, '00:01')] })).map((w) => ({ ...w, replies: w.replies.map((r) => ({ ...r, at: '2026-11-03T23:50:00.000Z' })) })) });
  const mo = await run(morning, turnModels(), dividedWorld, at('00:22'));
  assert.ok(mo.status === 'ok');
  assert.equal(mo.turns.length, 1, 'floor(4800 x 2 / 96) = 100 characters earned by round 1: one turn starts, overdraws, and the others wait');
});

test('a failed call leaves the replies waiting for a later round, and a rejected answer is the same', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const down = fakeModels(() => new Error('provider down'));
  const first = await run(d, down);
  assert.ok(first.status === 'ok');
  assert.deepEqual(first.turns.map((t) => t.status), ['failed']);
  assert.match(first.turns[0]!.why!, /provider down/);
  assert.equal(d.count('write_staff_turn'), 0);
  assert.equal(d.state.answered.size, 0);
  const rejected = fakeModels(() => ({ words: '   ' }));
  const second = await run(d, rejected, dividedWorld, at('17:52'));
  assert.ok(second.status === 'ok');
  assert.deepEqual(second.turns.map((t) => t.status), ['rejected']);
  assert.match(second.turns[0]!.why!, /nonEmpty/);
  assert.equal(d.state.answered.size, 0, 'still waiting');
  const ok = await run(d, turnModels(), dividedWorld, at('18:07'));
  assert.ok(ok.status === 'ok');
  assert.deepEqual(ok.turns.map((t) => t.status), ['taken']);
  assert.deepEqual(d.state.turns.map((t) => t.answers), [[R1]]);
});

test('a refusal of write_staff_turn skips the turn and says why, and nothing is spent', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], turnRefusal: 'that session is not open now' });
  const out = await run(d, turnModels());
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => [t.status, t.why]), [['skipped', 'that session is not open now']]);
  assert.equal(d.state.notes.length, 0, 'no note without a post');
});

const refusedAnswer = () => new AnswerRejected('the model refused', 'refusal');

test('a refused answer writes a paid attempt, and its reply is never called for again', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const refusing = fakeModels(() => refusedAnswer());
  const first = await run(d, refusing);
  assert.ok(first.status === 'ok');
  assert.deepEqual(first.turns.map((t) => t.status), ['rejected']);
  const sent = refusing.chats[0]!.system.length + refusing.chats[0]!.messages[0]!.content.length;
  assert.deepEqual(d.state.attempts, [{ staff: SIGH, session: 1, thread: T1, answers: [R1], outcome: 'refused', paid: true, chars: sent }], 'a paid attempt is charged the prompt it sent');
  const next = turnModels();
  const second = await run(d, next, dividedWorld, at('17:52'));
  assert.ok(second.status === 'ok');
  assert.equal(next.chats.length, 0, 'the refused reply is not offered again');
  assert.equal(d.count('write_staff_turn'), 0);
});

test('a reply whose answer is rejected twice is called for twice and no more', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const bad = fakeModels(() => ({ words: '   ' }));
  await run(d, bad);
  await run(d, bad, dividedWorld, at('17:52'));
  assert.equal(bad.chats.length, 2);
  assert.deepEqual(d.state.attempts.map((a) => [a.outcome, a.paid]), [['rejected', true], ['rejected', true]]);
  await run(d, bad, dividedWorld, at('18:07'));
  assert.equal(bad.chats.length, 2, 'no third call');
  // A schema the provider refuses, and a prompt too long, are rejected and not paid.
  const e = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  await run(e, fakeModels(() => new SchemaRefused([{ path: '', predicate: 'keyword(maxItems)' }])));
  await run(e, fakeModels(() => new PromptTooLong(9, 3)), dividedWorld, at('17:52'));
  assert.deepEqual(e.state.attempts.map((a) => [a.outcome, a.paid]), [['rejected', false], ['rejected', false]]);
  // A request the provider turned away before answering (a 400 about the request itself) is rejected and was never answered: not paid.
  const f = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  await run(f, fakeModels(() => new AnswerRejected('the request is malformed', 'refused:400')));
  assert.deepEqual(f.state.attempts.map((a) => [a.outcome, a.paid]), [['rejected', false]]);
});

test('a transport failure writes an unpaid failed attempt and the reply is called for again', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const down = fakeModels(() => new Error('provider down'));
  await run(d, down);
  assert.deepEqual(d.state.attempts.map((a) => [a.outcome, a.paid, a.answers]), [['failed', false, [R1]]]);
  const again = turnModels();
  const out = await run(d, again, dividedWorld, at('17:52'));
  assert.ok(out.status === 'ok');
  assert.equal(again.chats.length, 1, 'still waiting');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  // A write_staff_turn that fails with a database error after an answer is failed and paid; the reply still waits.
  const w = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], failOn: { write_staff_turn: 1 } });
  await run(w, turnModels());
  assert.deepEqual(w.state.attempts.map((a) => [a.outcome, a.paid]), [['failed', true]]);
});

test('a kayfabb.refusal from write_staff_turn writes no attempt', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], turnRefusal: 'that session is not open now' });
  const out = await run(d, turnModels());
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['skipped']);
  assert.equal(d.count('record_turn_attempt'), 0);
});

test('a paid attempt is spent against the day\'s characters, so the next round\'s share is smaller', async () => {
  const three = [T1, T2, T3].map((thread, i) => ({ staff: SIGH, thread, heat: 3 - i, replies: [reply([R1, R2, R3][i]!)] }));
  const spendOne = (paid: boolean) => ({ staff: SIGH, session: 1, thread: T1, answers: [R1], outcome: 'failed', paid, chars: 1000 });
  // The last round of the day, 1,000 characters left: a paid attempt of 1,000 takes them; an unpaid one takes none, and its turn starts (and overdraws).
  const lastRound = { sessions: [{ staff: SIGH, start: min('23:30'), end: min('23:59') }], waiting: three, charsToday: dividedWorld.settings.pool.charsPerDay - 1000 };
  const paidDb = fakeDb(lastRound);
  paidDb.state.attempts.push(spendOne(true));
  const unpaidDb = fakeDb(lastRound);
  unpaidDb.state.attempts.push(spendOne(false));
  const calledPaid = turnModels();
  const calledUnpaid = turnModels();
  await run(paidDb, calledPaid, dividedWorld, at('23:52'));
  await run(unpaidDb, calledUnpaid, dividedWorld, at('23:52'));
  assert.equal(calledPaid.chats.length, 0, 'a paid attempt of 1,000 spends the last 1,000');
  assert.equal(calledUnpaid.chats.length, 1, 'an unpaid attempt spends nothing: a turn starts, overdraws, and the round stops');
});

test('a refused answer whose attempt cannot be written still returns the turn\'s record', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], failOn: { record_turn_attempt: 'always' } });
  const out = await run(d, fakeModels(() => refusedAnswer()));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['rejected']);
  assert.match(out.turns[0]!.why!, /attempt not recorded/);
});

test('a crash between the call and write_staff_turn spends nothing and loses nothing; a lost answer finds the replies answered and writes no second turn', async () => {
  // The write is never repeated on a guess: a database error there is the turn's failure, and the replies wait.
  const crash = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], failOn: { write_staff_turn: 1 } });
  const out = await run(crash, turnModels());
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['failed']);
  assert.equal(crash.state.answered.size, 0);
  const later = await run(crash, turnModels(), dividedWorld, at('17:52'));
  assert.ok(later.status === 'ok');
  assert.equal(crash.state.turns.length, 1, 'answered in the next round');
  // The answer is lost after the commit: the round stops (a transport error stops a run), and the next one finds the reply answered.
  const lost = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], lostTurnAnswer: true });
  await assert.rejects(run(lost, turnModels()), /the answer was lost/);
  assert.equal(lost.state.turns.length, 1);
  const models = turnModels();
  const next = await run(lost, models, dividedWorld, at('17:52'));
  assert.ok(next.status === 'ok');
  assert.equal(lost.state.turns.length, 1, 'no second turn');
  assert.equal(models.chats.length, 0, 'and no call is paid for it');
});

test('a turn\'s prompt carries the talking points, the public record and the conversation view, and offers no card', async () => {
  const record = { moves: [{ act: 'm1', kind: 'rename', params: { name: 'Pineapple Court' }, state: 'landed', at: at('09:00'), why: null }], rules: [{ board: GENERAL, number: 1, predicate: 'noCaps', param: null, band: 'minor' }], order: 'Keep the peace.' };
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1, '15:00'), reply(R2, '16:30')] }], points: { [SIGH]: 'Needle the Clerk about the forms.' }, record });
  const m = turnModels();
  await run(d, m);
  const call = m.chats[0]!;
  assert.ok(call.system.includes(`It is ${BOSS_NAME}'s, not yours.`) && /The Boss's word to you, from the staff meeting of \d{1,2} \w{3} \(today\)\./.test(call.system), 'a turn names the Boss over its word');
  assert.ok(call.system.includes('Needle the Clerk about the forms.'));
  assert.ok(call.system.includes('Pineapple Court') && call.system.includes('noCaps') && call.system.includes('Keep the peace.'), 'the public record');
  assert.ok(call.system.includes('You are back in a thread because people have answered you or called for you there.'), 'a tag brings a persona back too');
  assert.ok(call.system.includes('people have answered you or called for you in this thread'));
  assert.ok(/no card is on offer/i.test(call.system));
  assert.ok(!('card' in (call.schema as any).properties), 'a turn offers no card');
  const message = call.messages[0]!.content;
  assert.ok(message.includes('My earlier words.'), 'the conversation view');
  assert.ok(message.includes('Thread: "Thread 0"') && message.includes('(you)'), 'the thread, with the persona\'s own post marked');
  assert.equal(message.split('\n').filter((l) => l.includes('(answering)')).length, 2, 'the two replies it answers are marked');
  assert.deepEqual(d.of('pool_record')[0], { in_thread: T1, staff_key: SIGH });
  assert.equal(d.of('staff_points_latest')[0]!.staff_key, SIGH);
  assert.equal(typeof d.of('staff_points_latest')[0]!.at, 'string', 'and with the run\'s own clock');
  const read = d.of('pool_read')[0]!;
  assert.equal(read.staff_key, SIGH);
  assert.equal(read.in_thread, T1);
  assert.deepEqual(read.named, [R1, R2], 'the replies it answers are named');
  assert.equal(d.count('pool_thread') + d.count('pool_conversation'), 0, 'and nothing else reads the thread');
});

test('a pick\'s prompt carries the points, the record and the conversation view too', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 }, points: { [SIGH]: 'Defend the rules, loudly.' }, waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.` }));
  await run(d, m);
  const sigh = m.chats.find((c) => c.staff === SIGH)!;
  assert.ok(sigh.system.includes('Defend the rules, loudly.'));
  assert.ok(sigh.messages[0]!.content.includes('My earlier words.'));
  assert.equal(sigh.duty, 'chatter');
});

test('the points are asked for with the run\'s own clock, and its answer reaches the prompt with the meeting\'s date and age', async () => {
  const CLOCK = Date.parse('2026-11-04T20:00:00.000Z');
  const d = fakeDb({ pool: { threadsWeekly: 0 }, points: { [SIGH]: 'Defend the rules, loudly.' }, pointsAgeHours: 29, waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.` }));
  await run(d, m, dividedWorld, SLOT, () => CLOCK);
  for (const c of d.of('staff_points_latest')) assert.equal(c.at, new Date(CLOCK).toISOString(), 'every ask carries the clock, never the database\'s now()');
  const sigh = m.chats.find((c) => c.staff === SIGH)!;
  assert.ok(sigh.system.includes('The Boss\'s word to you, from the staff meeting of 3 Nov (29 hours ago). It is ' + BOSS_NAME + '\'s, not yours.'), sigh.system);
  assert.ok(sigh.system.includes('Defend the rules, loudly.'));
});

test('the 25 Nov case: a point from a meeting 50 hours before the call does not reach the prompt', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 }, points: { [SIGH]: 'Stale stance from the 25th.' }, pointsAgeHours: 50, waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = fakeModels((r) => ({ words: `A reply from ${r.staff}.` }));
  await run(d, m, dividedWorld, SLOT, () => Date.parse('2026-11-04T20:00:00.000Z'));
  const sigh = m.chats.find((c) => c.staff === SIGH)!;
  assert.ok(!sigh.system.includes('Stale stance from the 25th.') && !sigh.system.includes('Your stance'), 'no stance line');
});

test('an old-voice persona\'s turn is a raw completion over the conversation view, a ledger row of its own duty', async () => {
  const old = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } } as Instance;
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = fakeModels(normal, 'I disagree entirely');
  const out = await run(d, m, old);
  assert.ok(out.status === 'ok');
  assert.equal(m.chats.length, 0);
  assert.equal(m.completions.length, 1);
  assert.equal(m.completions[0]!.duty, 'conversation');
  assert.ok(m.completions[0]!.prompt.includes('My earlier words.') && m.completions[0]!.prompt.includes('Reply bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'));
  assert.equal(d.of('write_staff_turn')[0]!.body, 'I disagree entirely');
});

test('a second round of the same slot returns busy, having read and written nothing more', async () => {
  const d = fakeDb({ leases: true, sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = turnModels();
  const first = await run(d, m);
  assert.ok(first.status === 'ok');
  const calls = d.calls.length;
  const again = await run(d, m);
  assert.deepEqual(again, { status: 'busy' });
  assert.equal(d.calls.length - calls, 2, 'the settings read and the lost claim');
  assert.equal(d.count('write_staff_turn'), 1);
});

test('a day with no sessions drawn is done once its picks are spent, and a crash while keeping them is redone whole', async () => {
  const d = fakeDb({ failOn: { keep_pick: 1 } });
  const m = fakeModels(normal);
  await assert.rejects(run(d, m), /connection dropped/);
  assert.equal(d.state.spends.length, 0);
  const again = await run(d, m, dividedWorld, '2026-11-04T17:52:00.000Z');
  assert.ok(again.status === 'ok');
  assert.deepEqual(again.picks.map((p) => p.status), ['posted', 'posted', 'posted'], 'no pick is lost');
  await run(d, m, dividedWorld, '2026-11-04T18:07:00.000Z');
  assert.equal(d.count('pool_signals'), 2, 'the round after the day\'s picks were spent does not run the daily path');
  assert.equal(d.count('keep_pick'), 4);
});

test('a turn answers every waiting reply, including one to an older post of its own that the conversation view does not hold, and quotes the newest', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [{ ...reply(R1, '15:00'), old: true }, reply(R2, '16:00'), { ...reply(R3, '16:30'), old: true }] }] });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  const wrote = d.of('write_staff_turn')[0]!;
  assert.deepEqual(wrote.answers, [R1, R2, R3]);
  assert.equal(wrote.quoting, R3, 'the newest, though the view does not hold it');
  const message = m.chats[0]!.messages[0]!.content;
  for (const r of [R1, R2, R3]) assert.ok(message.includes(`Reply ${r} says hello.`), `${r} is shown`);
  assert.equal(message.split('\n').filter((l) => l.includes('(answering)')).length, 3, 'each marked');
  // Nothing is skipped round after round: the next round finds all three answered.
  await run(d, m, dividedWorld, at('17:52'));
  assert.equal(d.count('write_staff_turn'), 1);
});

test('a day with no session drawn and no pick to spend runs the daily path once, then is marked and left alone', async () => {
  const d = fakeDb({ named: [] });
  const m = fakeModels(normal);
  for (const at of ['2026-11-04T17:37:00.000Z', '2026-11-04T17:52:00.000Z', '2026-11-04T18:07:00.000Z']) await run(d, m, dividedWorld, at);
  assert.equal(d.count('pool_signals'), 1, 'the daily path ran once');
  assert.equal(d.count('claim_pool_run'), 1, 'and the day was claimed once');
  assert.equal(d.count('write_sessions'), 1, 'the day is marked by writing its (empty) sessions, last');
  assert.deepEqual(d.of('write_sessions')[0]!.rows, []);
  const calls = d.calls.map((c) => c.fn);
  assert.ok(calls.lastIndexOf('pool_signals') < calls.indexOf('write_sessions'), 'the mark comes after the day\'s work');
});

test('a crash during the per-persona fallback leaves the day unmarked, and the next round gives every persona its sessions and marks the day', async () => {
  const pool = { sessions: { perDay: 1, minutes: { least: 20, most: 20 }, waking: { from: 19, to: 20 } } };
  // The whole list is refused (MON was benched since the context was read); the fallback writes each persona alone, and the third call of all dies.
  const d = fakeDb({ pool, refuseSessionsFor: MON, crashSessionCall: 3 });
  const m = fakeModels(normal);
  await assert.rejects(run(d, m), /connection dropped/);
  const marks = d.of('write_sessions').map((a) => a.mark);
  assert.ok(marks.slice(1).every((x) => x === false), 'a persona\'s own write does not mark the day');
  assert.equal(d.state.days.has(DAY), false, 'the day is not marked: its work is not done');
  assert.ok(d.state.sessions.length > 0 && d.state.sessions.length < 3, 'some personas have sessions, not all');
  const next = await run(d, m, dividedWorld, '2026-11-04T17:52:00.000Z');
  assert.ok(next.status === 'ok');
  assert.deepEqual([...new Set(d.state.sessions.map((x) => x.staff))].sort(), [CLERK, HYPE, SIGH].sort(), 'every persona that can post has its session, and the refused one has none');
  assert.equal(d.state.sessions.length, 3, 'none written twice');
  assert.equal(d.state.days.has(DAY), true, 'the last call marks the day');
  assert.equal(d.state.kept.length, 3, 'and the picks were kept once');
});

test('a first round redone in a later slot with a shifted signal window keeps no pick past the day\'s allowance', async () => {
  // priorSpent 15 leaves an allowance of one for the day.
  const d = fakeDb({ priorSpent: 15, named: [SIGH], namedFrom: { until: '2026-11-04T17:50:00.000Z', named: [CLERK, MON] }, failOn: { write_sessions: 1 } });
  const m = fakeModels(normal);
  await assert.rejects(run(d, m), /connection dropped/);
  assert.deepEqual(d.state.kept.map((k) => k.staff), [SIGH]);
  const again = await run(d, m, dividedWorld, '2026-11-04T17:52:00.000Z');
  assert.ok(again.status === 'ok');
  assert.equal(again.allowance, 1);
  assert.deepEqual(d.state.kept.map((k) => k.staff), [SIGH], 'the redone round keeps no second pick');
  assert.deepEqual(again.picks.filter((p) => p.status === 'posted').map((p) => p.staff), [SIGH]);
  assert.equal(d.state.spends.length, 1, 'and one is spent');
});

const NEXT = '2026-11-05';
const nextAt = (hhmm: string) => `${NEXT}T${hhmm}:00.000Z`;

test('a pick kept on day D whose persona\'s only session starts after the last round of D is written in the first round of D+1, and spent on D', async () => {
  const d = fakeDb({ sessions: [SIGH_LATER], kept: [keptPick(SIGH, T1, Q1)] });
  const m = fakeModels(normal);
  const last = await run(d, m, dividedWorld, at('18:52'));
  assert.ok(last.status === 'ok');
  assert.equal(d.state.spends.length, 0, 'the persona\'s session had not begun');
  const out = await run(d, m, dividedWorld, nextAt('00:07'));
  assert.ok(out.status === 'ok');
  assert.deepEqual(d.state.spends.filter((s) => s.staff === SIGH && s.day === DAY).map((s) => s.post_act), [d.state.acts.find((a) => a.staff === SIGH && a.payload.pool === DAY)!.id], 'spent on its own day, on the post written');
});

test('a once-a-day cron loses no kept pick', async () => {
  // One round a day: day D\'s round keeps the picks, and the persona\'s session is yet to come when it ends.
  const pool = { chatterCron: '37 17 * * *', sessions: { perDay: 1, minutes: { least: 20, most: 20 }, waking: { from: 22, to: 23 } } };
  const d = fakeDb({ pool });
  const m = fakeModels(normal);
  const first = await run(d, m);
  assert.ok(first.status === 'ok');
  assert.equal(first.kept.length, 3);
  assert.equal(d.state.spends.length, 0);
  const next = await run(d, m, dividedWorld, nextAt('17:37'));
  assert.ok(next.status === 'ok');
  for (const staff of first.kept) assert.ok(d.state.spends.some((s) => s.day === DAY && s.staff === staff), `${staff}'s pick of ${DAY} is spent on ${DAY}`);
});

test('a carried-over pick is written once whatever reruns', async () => {
  const d = fakeDb({ sessions: [SIGH_LATER], kept: [keptPick(SIGH, T1, Q1)] });
  const m = fakeModels(normal);
  await run(d, m, dividedWorld, nextAt('00:07'));
  await run(d, m, dividedWorld, nextAt('00:07'));
  await run(d, m, dividedWorld, nextAt('00:22'));
  assert.equal(d.state.acts.filter((a) => a.staff === SIGH && a.payload?.pool === DAY).length, 1, 'one post');
  assert.equal(d.state.spends.filter((s) => s.staff === SIGH && s.day === DAY).length, 1, 'and one spend');
});

test('a kept pick past the day\'s allowance is not written', async () => {
  // Weekly 20 on this Wednesday gives an allowance of 4; four spends today leave no slot. The kept pick waits (and is not lost: the allowance is what the day was given).
  const d = fakeDb({ sessions: [SIGH_EARLIER], kept: [keptPick(SIGH, T1, Q1)], priorSpent: 0 });
  const m = fakeModels(normal);
  d.state.spends.push(...[CLERK, MON, HYPE, 'placeholder-extra'].map((staff, i) => ({ day: DAY, staff, trigger: 'named', post_act: `done-${i}`, card_act: null, started_thread: false, record: {} })));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(out.picks.length, 0);
  assert.equal(d.state.acts.filter((a) => a.staff === SIGH).length, 0, 'nothing is posted past the allowance');
});

test('a turn reads the thread, its own posts and every reply it answers in one pool_read call', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [{ ...reply(R1, '15:00'), old: true }, reply(R2, '16:00'), { ...reply(R3, '16:30'), old: true }, { ...reply(R4, '16:40'), old: true }] }] });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  assert.equal(d.count('pool_read'), 1, 'one call for the whole read');
  assert.deepEqual([...d.of('pool_read')[0]!.named].sort(), [R1, R2, R3, R4].sort());
  assert.equal(d.of('pool_read')[0]!.window, 60);
  assert.deepEqual(d.of('write_staff_turn')[0]!.answers, [R1, R2, R3, R4]);
});

test('keepThePicks counts a persona once: one whose kept pick has posted is not counted again', async () => {
  // The database lists only unwritten picks, so the two sets never meet; the fake lists the written one as well, to show the count holds if a change ever does.
  const d = fakeDb({ kept: [keptPick(SIGH)], keptListsWritten: true });
  d.state.days.delete(DAY);
  d.state.spends.push(...[SIGH, 'placeholder-extra'].map((staff, i) => ({ day: DAY, staff, trigger: 'named', post_act: `done-${i}`, card_act: null, started_thread: false, record: {} })));
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.deepEqual([...out.kept].sort(), [CLERK, MON].sort(), 'the allowance of 4 holds two spends and two new picks');
});

test('a pick carried over from yesterday counts against the week\'s allowance before it is written', async () => {
  // Thursday 2026-11-05, a week of 20: yesterday's unwritten pick is a slot the week has already given, so today's allowance is the one a week with that slot spent gives.
  const carriedRun = async (priorSpent: number, kept: boolean) => {
    const d = fakeDb({ priorSpent, ...(kept ? { sessions: [SIGH_LATER], kept: [keptPick(SIGH, T1, Q1)] } : {}) });
    const out = await run(d, fakeModels(normal), dividedWorld, nextAt('00:07'));
    assert.ok(out.status === 'ok');
    return out.allowance;
  };
  const free = await carriedRun(0, false);
  const spent = await carriedRun(1, false);
  assert.ok(spent < free, 'the fixture shows a slot spent changes the allowance');
  assert.equal(await carriedRun(0, true), spent, 'the carried pick is counted as spent');
});

// Sunday 2026-11-22 and the Monday after it, 2026-11-23: the carried pick of a Sunday is spent in last week.
const SUNDAY = '2026-11-22';
const MONDAY_AT = (hhmm: string) => `2026-11-23T${hhmm}:00.000Z`;
const spendOn = (day: string, staff: string, card: string | null = null, i = 0): Spend => ({ day, staff, trigger: 'named', post_act: `done-${day}-${staff}-${i}`, card_act: card, started_thread: false, record: {} });
const postsOf = (d: ReturnType<typeof fakeDb>, staff: string, day: string) => d.state.acts.filter((a) => a.staff === staff && a.kind !== 'card' && a.kind !== 'set' && a.payload?.pool === day);

test('a Sunday pick whose post landed and whose spend failed is adopted on Monday, before the carried read, and posts once', async () => {
  const d = fakeDb({ kept: [{ ...keptPick(SIGH, T1, Q1), day: SUNDAY }], failOn: { record_pool_spend: 1 } });
  d.state.days.delete(DAY);
  d.state.days.add(SUNDAY);
  const m = fakeModels(normal);
  const sunday = await run(d, m, dividedWorld, `${SUNDAY}T12:07:00.000Z`);
  assert.ok(sunday.status === 'ok');
  assert.equal(postsOf(d, SIGH, SUNDAY).length, 1, 'the post landed');
  assert.equal(d.state.spends.some((s) => s.day === SUNDAY && s.staff === SIGH), false, 'and its spend did not');
  const monday = await run(d, m, dividedWorld, MONDAY_AT('00:07'));
  assert.ok(monday.status === 'ok');
  assert.deepEqual(monday.adopted.map((a) => [a.staff, a.status, a.day]), [[SIGH, 'adopted', SUNDAY]]);
  assert.equal(postsOf(d, SIGH, SUNDAY).length, 1, 'one post, not two');
  assert.equal(d.state.spends.filter((s) => s.day === SUNDAY && s.staff === SIGH).length, 1, 'spent once, on Sunday');
});

test('a carried pick blocked on its own day by a card slot is not written the next day, midweek or on a Monday', async () => {
  // Wednesday 11-04 has an allowance of 4 and a post with a card is two of it: three spends and a card use it all.
  const wed = fakeDb({ kept: [{ ...keptPick(SIGH, T1, Q1), day: DAY }], sessions: [SIGH_LATER] });
  wed.state.spends.push(spendOn(DAY, CLERK, 'card-1'), spendOn(DAY, MON), spendOn(DAY, HYPE));
  const thu = await run(wed, fakeModels(normal), dividedWorld, nextAt('00:07'));
  assert.ok(thu.status === 'ok');
  assert.equal(postsOf(wed, SIGH, DAY).length, 0, 'not written on Thursday');
  assert.ok(thu.picks.some((p) => p.staff === SIGH && p.status === 'skipped' && /own day/.test(p.why ?? '')), 'and skipped on the record');
  // Never owed, it takes no slot from Thursday: the allowance is what the same week gives with no pick carried.
  const none = fakeDb({ sessions: [SIGH_LATER] });
  none.state.spends.push(spendOn(DAY, CLERK, 'card-1'), spendOn(DAY, MON), spendOn(DAY, HYPE));
  const plain = await run(none, fakeModels(normal), dividedWorld, nextAt('00:07'));
  assert.ok(plain.status === 'ok');
  assert.equal(thu.allowance, plain.allowance, 'a carried pick past its own day takes no slot from today');
  // Sunday 11-22 with 18 spent before it has an allowance of 2: two spends use it, and Monday's run does not write the third.
  const sun = fakeDb({ kept: [{ ...keptPick(SIGH, T1, Q1), day: SUNDAY }], priorSpent: 18 });
  sun.state.days.delete(DAY);
  sun.state.days.add(SUNDAY);
  sun.state.spends.push(spendOn(SUNDAY, CLERK), spendOn(SUNDAY, MON));
  const mon = await run(sun, fakeModels(normal), dividedWorld, MONDAY_AT('00:07'));
  assert.ok(mon.status === 'ok');
  assert.equal(postsOf(sun, SIGH, SUNDAY).length, 0, 'not written on Monday');
  assert.ok(mon.picks.some((p) => p.staff === SIGH && p.status === 'skipped' && /own day/.test(p.why ?? '')));
});

test('a carried pick inside its own day\'s allowance is written on Monday as midweek, and Monday does not count it in its own week', async () => {
  // Week spent 6 before Monday: the allowance is floor(14 / 7) = 2 with the carried pick not counted (it is last week's), and floor(13 / 7) = 1 if it were.
  const d = fakeDb({ kept: [{ ...keptPick(SIGH, T1, Q1), day: SUNDAY }], priorSpent: 6 });
  d.state.days.delete(DAY);
  d.state.days.add(SUNDAY);
  const out = await run(d, fakeModels(normal), dividedWorld, MONDAY_AT('00:07'));
  assert.ok(out.status === 'ok');
  assert.equal(out.allowance, 2, 'Monday\'s allowance leaves out the Sunday pick');
  assert.equal(postsOf(d, SIGH, SUNDAY).length, 1, 'and the Sunday pick is written');
});

test('a kept pick of today whose persona has posted already is recorded as such and written no second time', async () => {
  const d = fakeDb({ kept: [keptPick(SIGH, T1, Q1)], keptListsWritten: true });
  d.state.spends.push(spendOn(DAY, SIGH));
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.picks.filter((p) => p.staff === SIGH).map((p) => p.status), ['already']);
  assert.equal(postsOf(d, SIGH, DAY).length, 0);
});

test('a day with no allowance reads no kept picks of its own', async () => {
  const d = fakeDb({ kept: [keptPick(SIGH, T1, Q1)], priorSpent: 20 });
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.equal(out.allowance, 0);
  assert.equal(d.of('kept_picks').filter((a) => a.on_day === DAY).length, 0, 'the day\'s own kept picks are not read');
  assert.equal(postsOf(d, SIGH, DAY).length, 0);
});

test('a carried pick offers no card, though its kept pick had a card slot', async () => {
  const d = fakeDb({ kept: [keptPick(SIGH, T1, Q1, { cardSlot: true })], sessions: [SIGH_LATER], pool: { cardRarityMost: 'uncommon' } });
  const m = fakeModels(normal);
  const out = await run(d, m, dividedWorld, nextAt('00:07'));
  assert.ok(out.status === 'ok');
  assert.equal(postsOf(d, SIGH, DAY).length, 1, 'the carried pick is written');
  const carriedChat = m.chats.filter((c) => c.staff === SIGH)[0]!;
  assert.equal('card' in ((carriedChat.schema as any).properties ?? {}), false, 'no card in its schema');
});

test('a carried thread start leaves no thread for the next carried pick', async () => {
  const d = fakeDb({ kept: [{ ...keptPick(SIGH, T1, Q1, { startThread: true }), day: DAY }, { ...keptPick(CLERK, T2, Q2, { startThread: true }), day: DAY }], sessions: [SIGH_LATER], pool: { threadsWeekly: 2 } });
  d.state.days.add(NEXT);
  const out = await run(d, fakeModels(normal), dividedWorld, nextAt('00:07'));
  assert.ok(out.status === 'ok');
  const threads = d.state.acts.filter((a) => (a.kind === 'thread' || a.kind === 'spin') && a.payload?.pool === DAY);
  assert.equal(threads.length, 1, 'one thread started on the carried day, the other pick replied');
  assert.equal(postsOf(d, CLERK, DAY).length + threads.length, 2, 'both picks were written');
});

test('the day\'s top pick, with a post as its Act, spins a thread off that post and never starts a plain one', async () => {
  const d = fakeDb({ pool: { cardRarityMost: 'uncommon' } });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_spin'), 1, 'the week\'s thread is a spin');
  assert.equal(d.count('write_staff_thread'), 0, 'and no plain start');
  const spin = d.of('write_staff_spin')[0]!;
  assert.ok(d.of('pool_read').some((a) => (a.named as string[]).includes(spin.origin)), 'its origin is the Act the pick read');
  assert.ok([Q1, Q2, Q3].includes(spin.origin), 'a hot post of the day');
  assert.deepEqual(spin.marker, { pool: DAY });
  assert.equal(spin.board, undefined, 'a spin names no board');
  assert.equal(out.picks.find((p) => p.startedThread)?.status, 'posted', 'the record says it started a thread');
  assert.equal(d.state.spends.filter((s) => s.started_thread).length, 1);
  assert.equal(d.state.spends.find((s) => s.started_thread)!.post_act, d.state.acts.find((x) => x.kind === 'spin')!.id, 'the spend names the spin Act');
  const start = m.chats.find((c) => (c.schema as any).required.includes('title'))!;
  assert.match(start.system, /You are spinning a new thread off the post shown below/);
  assert.match(start.messages[0]!.content as string, /Ann \(she\/her\) \[post #1\] \(answering\)\nHello there\.\n\nYou are spinning off the thread shown above\./);
  assert.match(start.messages[0]!.content as string, /Write the title and the opening post\./);
});

test('a spin start reads its origin thread with no post of its own: no you, replies-to-you or quotes-you marks, while a plain reply pick has them', async () => {
  const waiting = dividedWorld.system.roster.flatMap((p) => [T1, T2, T3].map((t) => ({ staff: p.key, thread: t, replies: [reply(R1)] })));
  const d = fakeDb({ pool: { cardRarityMost: 'uncommon' }, waiting });
  const m = fakeModels(normal);
  await run(d, m);
  const start = m.chats.find((c) => (c.schema as any).required.includes('title'))!;
  const spin = start.messages[0]!.content as string;
  assert.match(spin, /Hello there\./, 'the origin is read');
  assert.match(spin, /My earlier words\./, 'the thread is read whole');
  assert.doesNotMatch(spin, /\((you|replies to you|quotes you)\)/, 'a spin shows no mark of the persona\'s own posts');
  const plain = m.chats.filter((c) => !(c.schema as any).required.includes('title'));
  assert.ok(plain.some((c) => /\(you\)/.test(c.messages[0]!.content as string)), 'a plain reply pick marks the persona\'s own post');
  assert.ok(plain.some((c) => /\(replies to you\)/.test(c.messages[0]!.content as string)), 'and the reply to it');
});

test('a spin start offers no Set, and the card it names on its own post is dropped', async () => {
  const d = fakeDb({ pool: { cardRarityMost: 'uncommon' } });
  const m = fakeModels(normal);
  await run(d, m);
  const start = m.chats.find((c) => (c.schema as any).required.includes('title'))!;
  assert.doesNotMatch(start.system, /Set face down on your own post/, 'no Set on offer');
  assert.equal(d.count('staff_set_card'), 0, 'and none played');
});

test('the meltdown stumble, which has no Act, still starts a plain thread on a beats board', async () => {
  const d = fakeDb({ noThread: [SIGH, CLERK, MON] });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_thread'), 1, 'a plain start');
  assert.equal(d.count('write_staff_spin'), 0);
  assert.ok(d.of('write_staff_thread')[0]!.board, 'on a board of its beats');
  assert.equal(d.count('pool_thread'), 0, 'with no thread read');
});

test('a plain start lands on a different board of its persona\'s beats from one day to the next, not always the same one', async () => {
  const A = '22222222-2222-4222-8222-222222222222';
  const B = '33333333-3333-4333-8333-333333333333';
  const wide = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => ({ ...p, beats: ['general', 'board-a', 'board-b'] })) } } as Instance;
  const landed = new Set<unknown>();
  for (let n = 0; n < 12; n++) {
    const slot = new Date(Date.parse(SLOT) + n * 86_400_000).toISOString();
    const d = fakeDb({ noThread: [SIGH, CLERK, MON], boards: { [GENERAL]: 'general', [A]: 'board-a', [B]: 'board-b' } });
    await run(d, fakeModels(normal), wide, slot);
    for (const t of d.of('write_staff_thread')) landed.add(t.board);
  }
  assert.ok(landed.size > 1, `plain starts over twelve days all landed on one board: ${[...landed].join(', ')}`);
});

test('a plain thread start, which reads no thread, still shows the standing word with the Boss\'s name over it', async () => {
  const d = fakeDb({ noThread: [SIGH, CLERK, MON], points: { [CLERK]: 'Open a thread about the forms.' } });
  const m = fakeModels(normal);
  await run(d, m);
  assert.equal(d.count('write_staff_thread') > 0 && d.count('pool_read'), 0, 'a plain start with no thread read');
  const start = m.chats.find((c) => c.staff === CLERK && (c.schema as any).required.includes('title'))!;
  assert.ok(start.system.includes('Open a thread about the forms.'), 'the word stands');
  assert.ok(start.system.includes(`It is ${BOSS_NAME}'s, not yours.`), start.system);
});

test('a spin whose origin is not a post still says what it spins off, and offers no Cast', async () => {
  const d = fakeDb({ pool: { cardRarityMost: 'uncommon' }, originNotPost: true });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_spin'), 1);
  const start = m.chats.find((c) => (c.schema as any).required.includes('title'))!;
  assert.doesNotMatch(start.messages[0]!.content as string, /You are replying to|There is no thread yet/);
  assert.match(start.messages[0]!.content as string, /You are spinning off/);
  assert.doesNotMatch(start.system, /Cast on the post you reply to/, 'no Cast where the origin is not a post');
  assert.equal(d.count('post_effects_up'), 0);
});

test('a start with no Act and a thread but no beats board replies in its thread, writing neither a spin nor a thread', async () => {
  const d = fakeDb({ boards: { [GENERAL]: 'elsewhere' }, kept: [{ ...keptPick(SIGH, T1, null as any, { startThread: true, act: null }), day: DAY }], named: [] });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_spin'), 0);
  assert.equal(d.count('write_staff_thread'), 0);
  assert.equal(d.count('write_staff_act'), 1, 'a reply in its trigger thread');
  assert.equal(d.of('write_staff_act')[0]!.thread, T1);
});

test('a spin start reads no conversation, though it still reads the record', async () => {
  const d = fakeDb();
  await run(d, fakeModels(normal));
  assert.equal(d.count('write_staff_spin'), 1);
  const spinner = d.of('write_staff_spin')[0]!.staff_key;
  assert.ok(!d.of('pool_conversation').some((a) => a.staff_key === spinner), 'no conversation for the spin');
  assert.ok(d.of('pool_record').some((a) => a.staff_key === spinner), 'the record is still read');
});

test('a spin that fails with a database error leaves no post and the week thread for the next carried pick', async () => {
  const d = fakeDb({ failOn: { write_staff_spin: 1 }, kept: [{ ...keptPick(SIGH, T1, Q1, { startThread: true }), day: DAY }, { ...keptPick(CLERK, T2, Q2, { startThread: true }), day: DAY }], sessions: [SIGH_LATER], pool: { threadsWeekly: 2 } });
  d.state.days.add(NEXT);
  const out = await run(d, fakeModels(normal), dividedWorld, nextAt('00:07'));
  assert.ok(out.status === 'ok');
  const failed = out.picks.filter((p) => p.status === 'failed');
  assert.equal(failed.length, 1, 'the spin is recorded failed');
  assert.equal(failed[0]!.post, undefined, 'with no post');
  assert.equal(d.count('write_staff_spin'), 2, 'the next pick still had the thread to spin');
  assert.equal(d.state.acts.filter((a) => a.kind === 'spin').length, 1, 'and it was written');
  assert.equal(d.state.spends.length, 1, 'the failed pick has no spend');
});

// ---- Whole posts: a turn reads whole posts and is charged the size of its prompt (docs/plans/2026-11-23-whole-posts-plan.md, Task 7) ----

const sizeOf = (c: ChatRequest): number => c.system.length + c.messages.reduce((n, m) => n + m.content.length, 0);

test('a turn whose waiting reply is 20,000 characters reads it whole and is charged its prompt\'s size', async () => {
  const long = `${'The pineapple question deserves a long answer. '.repeat(500)}END`.slice(0, 20_000);
  assert.equal(long.length, 20_000);
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], bodies: { [R1]: long } });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  const message = m.chats[0]!.messages[0]!.content;
  assert.ok(message.includes(long), 'the reply is in the prompt, whole');
  assert.ok(!message.includes('…'), 'no post is cut');
  const wrote = d.of('write_staff_turn')[0]!;
  assert.equal(wrote.in_chars, sizeOf(m.chats[0]!), 'the turn is charged the prompt it sent');
  assert.ok((wrote.in_chars as number) > 20_000);
  assert.equal(out.turns[0]!.chars, wrote.in_chars);
  assert.equal(await d.db.rpc('pool_chars_today', { on_day: DAY }), wrote.in_chars, 'and the day carries it');
});

test('two waiting replies over readMost: the turn names only the newest, and the older stays waiting for a later turn', async () => {
  const d = fakeDb({ pool: { readMost: 1_000 }, sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1, '15:00'), reply(R2, '16:30')] }], bodies: { [R1]: 'a'.repeat(700), [R2]: 'b'.repeat(700) } });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(d.of('write_staff_turn')[0]!.answers, [R2], 'only the newest is answered');
  assert.equal(d.of('write_staff_turn')[0]!.quoting, R2);
  const message = m.chats[0]!.messages[0]!.content;
  assert.ok(message.includes('b'.repeat(700)) && !message.includes('a'.repeat(700)), 'the older is not shown, and not cut to fit');
  assert.deepEqual([...d.state.answered], [R2], 'the older reply is not marked answered');
  const next = await run(d, m, dividedWorld, at('17:52'));
  assert.ok(next.status === 'ok');
  assert.deepEqual(d.of('write_staff_turn')[1]!.answers, [R1], 'a later turn answers it');
});

test('a round with 5,000 characters left takes one 12,000-character turn and no more', async () => {
  const three = [T1, T2, T3].map((thread, i) => ({ staff: SIGH, thread, heat: 3 - i, replies: [reply([R1, R2, R3][i]!)] }));
  const bodies = { [R1]: 'x'.repeat(12_000), [R2]: 'y'.repeat(12_000), [R3]: 'z'.repeat(12_000) };
  const d = fakeDb({ sessions: [{ staff: SIGH, start: min('23:30'), end: min('23:59') }], waiting: three, bodies, charsToday: dividedWorld.settings.pool.charsPerDay - 5_000 });
  const m = turnModels();
  const out = await run(d, m, dividedWorld, at('23:52'));
  assert.ok(out.status === 'ok');
  assert.equal(m.chats.length, 1, 'one turn starts on 5,000 characters, though it overdraws them');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  assert.ok(out.turns[0]!.chars! > 12_000, 'the turn is charged the whole 12,000-character reply it read');
  assert.equal(d.count('write_staff_turn'), 1, 'and no second turn starts');
});

test('a pick that quotes a post is told why with its hot reason, which needs the quoted post in the read\'s must tier', async () => {
  const d = fakeDb({ sessions: [SIGH_EARLIER], kept: [keptPick(SIGH, T1, Q1, { trigger: 'homeTurf' })] });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.ok(m.chats[0]!.system.includes('Why you are posting: a thread you made has gotten hot; you are replying to its most reacted post today.'));
  assert.deepEqual(d.of('pool_read')[0]!.named, [Q1], 'the quoted post is named to the read');
});

test('a pick\'s spend carries the size of the prompt it sent, and so does a thread start\'s', async () => {
  const d = fakeDb({ pool: { cardRarityMost: 'uncommon' } });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  const spends = d.of('record_pool_spend');
  assert.equal(spends.length, 3);
  for (const s of spends) {
    const call = m.chats.find((c) => c.staff === s.of_staff)!;
    assert.equal(s.in_chars, sizeOf(call), `${s.of_staff}: the prompt it sent`);
  }
  assert.ok(spends.some((s) => s.started === true), 'one of them is a thread start (a spin)');
});

test('an old voice is charged the prompt actually sent, a scrub\'s second ask counted again', async () => {
  const withWords = (scrubWords: string[]): Instance => ({ ...dividedWorld, system: { ...dividedWorld.system, scrubWords, roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } });
  // A pick: one ask.
  const one = fakeDb({ pool: { threadsWeekly: 0 }, named: [SIGH] });
  const m1 = fakeModels(() => ({ words: 'chat' }), 'a clean post');
  await run(one, m1, withWords([]));
  assert.equal(one.of('record_pool_spend')[0]!.in_chars, m1.completions[0]!.prompt.length, 'the frame\'s prompt, as sent');
  // A pick whose first answer hits the scrubber: asked again, and charged for both.
  const twice = fakeDb({ pool: { threadsWeekly: 0 }, named: [SIGH] });
  const answers = ['you absolute badword', 'a kinder post'];
  const m2 = fakeModels(() => ({ words: 'chat' }));
  m2.models.complete = async (r) => { m2.completions.push(r); return result(answers[m2.completions.length - 1]!); };
  await run(twice, m2, withWords(['badword']));
  assert.equal(m2.completions.length, 2);
  assert.equal(twice.of('record_pool_spend')[0]!.in_chars, m2.completions[0]!.prompt.length + m2.completions[1]!.prompt.length);
  // A turn on the old voice is charged its prompt too.
  const turn = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m3 = fakeModels(normal, 'I disagree entirely');
  await run(turn, m3, withWords([]));
  assert.equal(turn.of('write_staff_turn')[0]!.in_chars, m3.completions[0]!.prompt.length);
});

test('an old-voice turn whose scrub paid one ask and then failed on transport is charged the paid ask, not 0', async () => {
  const old: Instance = { ...dividedWorld, system: { ...dividedWorld.system, scrubWords: ['badword'], roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } };
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = fakeModels(normal);
  m.models.complete = async (r) => { m.completions.push(r); if (m.completions.length === 2) throw new Error('transport down'); return result('you absolute badword'); };
  const out = await run(d, m, old);
  assert.ok(out.status === 'ok');
  assert.equal(m.completions.length, 2);
  assert.deepEqual(out.turns.map((t) => t.status), ['failed']);
  assert.equal(d.state.attempts[0]!.chars, m.completions[0]!.prompt.length, 'the ask that was answered is charged; the one that never was is not');
  assert.equal(d.state.attempts[0]!.paid, true, 'and the attempt is paid');
});

test('an old-voice turn whose scrub paid one ask and then had a second never answered is paid and charged the first ask', async () => {
  const old: Instance = { ...dividedWorld, system: { ...dividedWorld.system, scrubWords: ['badword'], roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } };
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = fakeModels(normal);
  m.models.complete = async (r) => { m.completions.push(r); if (m.completions.length === 2) throw new AnswerRejected('the server refused', 'refused:400'); return result('you absolute badword'); };
  const out = await run(d, m, old);
  assert.ok(out.status === 'ok');
  assert.equal(m.completions.length, 2);
  assert.deepEqual(out.turns.map((t) => t.status), ['rejected']);
  assert.equal(d.state.attempts[0]!.chars, m.completions[0]!.prompt.length);
  assert.equal(d.state.attempts[0]!.paid, true, 'the first ask was answered, so the attempt is paid');
});

test('a write_staff_turn refusal after a paid call charges the pacer its characters, though nothing is written', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], turnRefusal: 'that session is not open now' });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['skipped']);
  assert.equal(out.turns[0]!.chars, m.chats[0]!.system.length + m.chats[0]!.messages[0]!.content.length);
});

test('a call that was not paid is recorded as spending no characters', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  await run(d, fakeModels(() => new Error('provider down')));
  await run(d, fakeModels(() => new PromptTooLong(9, 3)), dividedWorld, at('17:52'));
  assert.deepEqual(d.state.attempts.map((a) => [a.paid, a.chars]), [[false, 0], [false, 0]]);
  assert.equal(await d.db.rpc('pool_chars_today', { on_day: DAY }), 0);
});

// ---- Reads see the board (docs/plans/2026-11-25-reads-see-the-board-plan.md, Task 5): the extras and the origin reach the prompt, and are charged ----

const POLL = { question: 'Best kart?', options: ['Standard', 'Bike'], pick: 1, secret: false, endsAt: '2099-01-01T00:00:00.000Z', closed: false, closedBy: null, closedAt: null, counts: [3, 1], voters: 4 };
const PLAY = (play: string) => ({ play, card: null, at: '2026-11-04T09:30:00.000Z', by: null, config: null, state: null, text: null, covered: null });
const ORIGIN = { kind: 'post', place: { kind: 'post', seq: 4, title: 'Best kart?' }, at: '2026-05-01T00:00:00.000Z', spunAt: '2026-11-03T00:00:00.000Z', moment: false,
  post: { act: 'origin-act', seq: 4, at: '2026-05-01T00:00:00.000Z', author: 'wario', name: 'Wario', pronouns: null, body: 'The origin words.', title: 'Best kart?', poll: null, plays: [], reactions: {} } };

test('a turn reading a post with a poll, two plays, reactions and an origin is sent each rendered line, and is charged their size', async () => {
  const reactions = { [dividedWorld.reactions[0]!.key]: 3 };
  const extras = { post: { poll: POLL, plays: [PLAY('play-1'), PLAY('play-2')], reactions }, origin: ORIGIN };
  const waiting = [{ staff: SIGH, thread: T1, replies: [reply(R1)] }];
  const bare = turnModels();
  const bareOut = await run(fakeDb({ sessions: [SIGH_NOW], waiting }), bare);
  assert.ok(bareOut.status === 'ok');
  const d = fakeDb({ sessions: [SIGH_NOW], waiting, extras });
  const m = turnModels();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  const message = m.chats[0]!.messages[0]!.content;
  assert.ok(message.includes('[poll on this post] "Best kart?" (pick one)'), 'the poll');
  assert.equal(message.split('was played on this post').length - 1, 2, 'both plays');
  assert.ok(message.includes(`[Reactions: ${dividedWorld.reactions[0]!.emoji} 3]`), 'the reactions');
  assert.ok(message.includes('(This thread was spun '), 'the origin line');
  assert.ok(message.includes('The origin words.'), 'the origin block');
  const wrote = d.of('write_staff_turn')[0]!;
  assert.equal(wrote.in_chars, sizeOf(m.chats[0]!), 'charged the prompt it sent');
  assert.ok((wrote.in_chars as number) > sizeOf(bare.chats[0]!) + 200, 'the extras\' rendered size is in the charge');
});

test('a pick reading a post with extras is sent the rendered lines', async () => {
  const d = fakeDb({ sessions: [SIGH_EARLIER], kept: [keptPick(SIGH, T1, Q1)], extras: { post: { poll: POLL, plays: [PLAY('p1')], reactions: { [dividedWorld.reactions[0]!.key]: 2 } }, origin: ORIGIN } });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  const all = m.chats.map((c) => c.messages[0]!.content).join('\n');
  assert.ok(all.includes('[poll on this post]') && all.includes('was played on this post') && all.includes('[Reactions: ') && all.includes('(This thread was spun '));
});

/* ------------------------------------------------------------------------------------ a staff turn's ruling (staff requests, Task 4) ---- */

const OTHER = '22222222-2222-4222-8222-222222222222';
const BEAT = [{ id: GENERAL, name: 'general' }, { id: OTHER, name: 'other' }];
const HYPE_NOW = { staff: HYPE, start: min('17:30'), end: min('18:15') };
const CLERK_NOW = { staff: CLERK, start: min('17:30'), end: min('18:15') };
const moveThread = { kind: 'moveThread', params: { thread: T1, board: OTHER }, expires_in_hours: 0, why: 'They asked, and it fits.' };
const ruling = (request: unknown) => fakeModels((r) => ({ words: `Decided, said ${r.staff}.`, request }));

test('a Mod\'s turn that grants a thread move hands the ruling to write_staff_turn, which writes it with the post', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 2, beat: BEAT } });
  const m = ruling({ reply: R1, ruling: 'fulfill', move: moveThread });
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_turn'), 1);
  assert.equal(d.count('rule_request'), 0, 'no separate write of the ruling: it travels with the post');
  const asked = d.of('write_staff_turn')[0]!.in_ruling;
  assert.deepEqual([asked.reply, asked.ruling], [R1, 'fulfill']);
  assert.equal((asked.move as any).kind, 'moveThread');
  assert.equal('place' in (asked.move as object), false, 'a move that lands on the staff board sends no place key');
  assert.ok(!('weekly_moves' in asked), 'a Mod passes no phase numbers');
  assert.equal(d.state.requests[0]!.turn, d.state.turns[0]!.post, 'the ruling is tied to the turn\'s post');
  assert.deepEqual(d.state.requests.map((x) => [x.ruling, x.move]), [['fulfill', { queued: true, structural: false }]]);
  assert.ok(m.chats[0]!.system.includes('rule on it in "request"') && (m.chats[0]!.schema as any).properties.request, 'the prompt and the schema offer the ruling');
  const t = out.turns[0]!;
  assert.equal(t.status, 'taken');
  assert.deepEqual([t.ruling?.reply, t.ruling?.ruling, t.ruling?.written?.move, t.ruling?.recorded], [R1, 'fulfill', { queued: true, structural: false }, true]);
  assert.equal(d.state.callRecords.length, 1);
  assert.deepEqual([d.state.callRecords[0]!.duty, d.state.callRecords[0]!.cause_act, d.state.callRecords[0]!.record.ruling], ['ruling', t.post, 'fulfill']);
});

test('a Boss\'s turn that grants renameBoard queues it structural, with the phase\'s numbers for its bank', async () => {
  const d = fakeDb({ sessions: [HYPE_NOW], waiting: [{ staff: HYPE, thread: T1, replies: [reply(R1)] }], bank: 2 });
  const rename = { kind: 'renameBoard', params: { board: GENERAL, name: 'The Lounge', premise: 'Where people lounge.', description: 'Sit down.' }, expires_in_hours: 0, why: 'A fair ask.' };
  const m = ruling({ reply: R1, ruling: 'fulfill', move: rename });
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('rule_request'), 0);
  const asked = d.of('write_staff_turn')[0]!.in_ruling;
  assert.equal(typeof asked.weekly_moves, 'number');
  assert.equal(typeof asked.bank_cap, 'number');
  assert.equal((asked.move as any).kind, 'renameBoard');
  assert.deepEqual(d.state.requests.map((x) => x.move), [{ queued: true, structural: true }]);
  assert.ok(m.chats[0]!.system.includes('Your bank holds 2 moves now'), 'the prompt says the bank');
  assert.equal(d.of('bank_now')[0]!.staff, HYPE);
});

test('a member\'s turn given a request block writes none, and the trim says it was not asked', async () => {
  const d = fakeDb({ sessions: [CLERK_NOW], waiting: [{ staff: CLERK, thread: T1, replies: [reply(R1)] }] });
  const m = ruling({ reply: R1, ruling: 'fulfill', move: moveThread });
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_turn'), 1, 'the post is written');
  assert.equal(d.count('rule_request'), 0);
  assert.equal(d.of('write_staff_turn')[0]!.in_ruling, undefined, 'no ruling travels with a member\'s post');
  assert.equal(d.count('record_staff_call'), 0);
  assert.ok(!('request' in (m.chats[0]!.schema as any).properties) && !m.chats[0]!.system.includes('rule on it'), 'a member is offered no ruling');
  assert.ok(out.turns[0]!.trims.some((t) => t.path === 'request' && t.predicate === 'notAsked'));
  assert.equal(out.turns[0]!.ruling, undefined);
});

test('a fulfill the guard refuses is written as a confer, and the record names why', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 1, beat: BEAT }, moveRefused: 'the thread is already there' });
  const out = await run(d, ruling({ reply: R1, ruling: 'fulfill', move: moveThread }));
  assert.ok(out.status === 'ok');
  assert.deepEqual(d.state.requests.map((x) => x.ruling), ['confer']);
  const t = out.turns[0]!;
  assert.equal(t.status, 'taken');
  assert.deepEqual([t.ruling?.written?.asked, t.ruling?.written?.reason], ['fulfill', 'the thread is already there']);
  assert.deepEqual([d.state.callRecords[0]!.record.written.asked, d.state.callRecords[0]!.record.written.reason], ['fulfill', 'the thread is already there']);
});

test('a ruling the repair cannot keep passes up as a confer and names every trim on the record', async () => {
  // No allowance: the fulfill cannot be made, so the request is passed on (fulfillToConfer), and the post is still written.
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 0, beat: BEAT } });
  const out = await run(d, ruling({ reply: R1, ruling: 'fulfill', move: moveThread }));
  assert.ok(out.status === 'ok');
  assert.deepEqual(d.state.requests.map((x) => x.ruling), ['confer']);
  assert.equal(d.of('write_staff_turn')[0]!.in_ruling.move, null);
  const trims = d.state.callRecords[0]!.record.trims as { path: string; predicate: string }[];
  assert.ok(trims.some((t) => t.predicate === 'fulfillToConfer') && trims.some((t) => t.predicate === 'allowance'), JSON.stringify(trims));
});

test('a ruling on a reply the turn did not answer is dropped, writes no request and the record says so', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const out = await run(d, ruling({ reply: R4, ruling: 'reject' }));
  assert.ok(out.status === 'ok');
  assert.equal(d.of('write_staff_turn')[0]!.in_ruling, undefined, 'a dropped ruling travels with nothing');
  assert.equal(out.turns[0]!.status, 'taken');
  assert.equal(d.state.callRecords.length, 1);
  assert.equal(d.state.callRecords[0]!.record.dropped, 'the ruling could not be repaired');
  assert.ok((d.state.callRecords[0]!.record.trims as { predicate: string }[]).some((t) => t.predicate === 'answering'));
});

test('a turn that is retried writes one post and one request', async () => {
  // The first write fails (a database error, nothing written, the ruling with it): the reply waits, the next round writes the turn and its one request.
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 1, beat: BEAT }, failOn: { write_staff_turn: 1 } });
  const m = ruling({ reply: R1, ruling: 'reject' });
  const first = await run(d, m);
  assert.ok(first.status === 'ok');
  assert.equal(first.turns[0]!.status, 'failed');
  assert.equal(d.state.requests.length, 0, 'no post, so no ruling');
  const again = await run(d, m, dividedWorld, at('17:52'));
  assert.ok(again.status === 'ok');
  assert.equal(again.turns[0]!.status, 'taken');
  assert.equal(d.count('rule_request'), 0);
  assert.equal(d.state.requests.length, 1);
  // The same turn written again (the replies are answered) is refused whole, and writes neither a second post nor a second request.
  await assert.rejects(() => d.db.rpc('write_staff_turn', { staff_key: SIGH, in_session: 1, in_thread: T1, quoting: R1, answers: [R1], body: 'Again.', in_chars: 0, in_ruling: { reply: R1, ruling: 'confer', move: null } }), DatabaseError);
  assert.equal(d.state.requests.length, 1);
  assert.equal(d.state.turns.length, 1);
});

test('a turn whose answer is lost after the post and its ruling were written keeps the ruling, and the next round writes neither again (Review focus 3)', async () => {
  // The ruling is in the post's transaction, so there is no window between the two: the run dies on the lost answer with both written, and the next round finds the reply answered.
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 1, beat: BEAT }, lostTurnAnswer: true });
  const m = ruling({ reply: R1, ruling: 'reject' });
  await assert.rejects(() => run(d, m), TransportError);
  assert.equal(d.state.turns.length, 1, 'the post was written');
  assert.deepEqual(d.state.requests.map((x) => [x.request, x.ruling, x.turn]), [[R1, 'reject', d.state.turns[0]!.post]], 'and its ruling with it');
  const again = await run(d, m, dividedWorld, at('17:52'));
  assert.ok(again.status === 'ok');
  assert.equal(d.count('write_staff_turn'), 1, 'the reply is answered, so no second turn is written');
  assert.equal(d.state.requests.length, 1);
});

test('a database refusal of the ruling never takes the post back: the reason is on the turn\'s record and the run goes on', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 1, beat: BEAT }, ruleRefusal: '22023' });
  const out = await run(d, ruling({ reply: R1, ruling: 'fulfill', move: moveThread }));
  assert.ok(out.status === 'ok');
  assert.equal(out.turns[0]!.status, 'taken');
  assert.equal(d.state.turns.length, 1, 'the post stands');
  assert.equal(d.state.requests.length, 0);
  assert.equal(d.count('record_turn_attempt'), 0, 'the turn is not failed');
  assert.equal(d.count('rule_request'), 0);
  assert.ok(out.turns[0]!.ruling?.refused?.startsWith('22023: '), 'the turn says why, with the refusal\'s code');
  assert.ok(String(d.state.callRecords[0]!.record.refused).startsWith('22023: '), 'the call record says why');
  assert.equal(d.state.callRecords[0]!.record.ruling, 'fulfill');
});

test('a transport failure of the turn that carries a ruling stops the run as any other does, and commits nothing', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], ruleTransport: true });
  await assert.rejects(() => run(d, ruling({ reply: R1, ruling: 'reject' })), TransportError);
  assert.equal(d.state.turns.length, 0, 'the post and its ruling are one transaction');
  assert.equal(d.state.requests.length, 0);
});

test('a Boss\'s turn whose season is not a number is offered no ruling, and the post is written; the turn says why', async () => {
  // phaseAt throws a plain Error for a season that is not finite: that costs the turn its ruling only, never the run.
  const d = fakeDb({ sessions: [HYPE_NOW], waiting: [{ staff: HYPE, thread: T1, replies: [reply(R1)] }], bank: 2, season: { startsAt: Number.NaN, endsAt: Date.parse('2026-12-30T00:00:00Z') } });
  const m = ruling({ reply: R1, ruling: 'reject' });
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(out.turns[0]!.status, 'taken');
  assert.equal(d.state.turns.length, 1, 'the post stands');
  assert.ok(!('request' in (m.chats[0]!.schema as any).properties) && !m.chats[0]!.system.includes('rule on it'), 'no ruling is offered');
  assert.equal(d.of('write_staff_turn')[0]!.in_ruling, undefined);
  assert.ok(out.turns[0]!.rulingUnoffered?.includes('finite'), String(out.turns[0]!.rulingUnoffered));
});

test('a persona\'s standing, groups and bank are read once per run; a turn that spent a move makes the next one read again', async () => {
  const waiting = (staff: string) => [{ staff, thread: T1, replies: [reply(R1)] }, { staff, thread: T2, replies: [reply(R2)] }];
  // A ruling that queues nothing leaves what was read standing: two turns, one read of each.
  const quiet = fakeDb({ sessions: [SIGH_NOW], waiting: waiting(SIGH), standing: { allowance: 2, beat: BEAT } });
  await run(quiet, ruling({ reply: R1, ruling: 'reject' }));
  assert.equal(quiet.count('write_staff_turn'), 2, 'two turns of one persona');
  assert.deepEqual([quiet.count('mod_standing'), quiet.count('mod_group_context'), quiet.count('thread_place')], [1, 1, 2], 'the persona is read once, the thread each turn');
  // A turn that queued a move spent allowance: the next turn's offer is read again and says one is left.
  const spent = fakeDb({ sessions: [SIGH_NOW], waiting: waiting(SIGH), standing: { allowance: 2, beat: BEAT } });
  let n = 0;
  const m = fakeModels((r) => ({ words: `Decided, said ${r.staff}.`, request: n++ === 0 ? { reply: R1, ruling: 'fulfill', move: moveThread } : { reply: R2, ruling: 'reject' } }));
  await run(spent, m);
  assert.deepEqual([spent.count('mod_standing'), spent.count('mod_group_context')], [2, 2], 'read again after a spent move');
  const offers = m.chats.map((c) => c.system);
  assert.notEqual(offers[0], offers[1], 'the second offer is not the first');
  // The Boss's bank likewise.
  const boss = fakeDb({ sessions: [HYPE_NOW], waiting: waiting(HYPE), bank: 2 });
  await run(boss, ruling({ reply: R1, ruling: 'reject' }));
  assert.equal(boss.count('bank_now'), 1, 'the bank is read once');
  const bossSpent = fakeDb({ sessions: [HYPE_NOW], waiting: waiting(HYPE), bank: 2 });
  let k = 0;
  await run(bossSpent, fakeModels(() => ({ words: 'Ok.', request: k++ === 0 ? { reply: R1, ruling: 'fulfill', move: moveThread } : { reply: R2, ruling: 'reject' } })));
  assert.equal(bossSpent.count('bank_now'), 2, 'the bank is read again after a spent move');
});

test('a Mod who no longer holds the office is offered no ruling, and the turn says why', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 2, beat: BEAT } });
  const orig = d.db.rpc.bind(d.db);
  (d.db as any).rpc = async (name: string, args: any) => (name === 'mod_standing' ? { office: 'member' } : orig(name, args));
  const out = await run(d, ruling({ reply: R1, ruling: 'reject' }));
  assert.ok(out.status === 'ok');
  assert.equal(out.turns[0]!.status, 'taken');
  assert.ok(out.turns[0]!.rulingUnoffered?.includes('Mod office'), 'the record says why');
});

test('a ruling whose call record could not be written is warned about, and the post and ruling stand', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], standing: { allowance: 2, beat: BEAT }, recordRefusal: true });
  const warned: string[] = [];
  const was = console.warn;
  console.warn = (...a: unknown[]) => { warned.push(a.join(' ')); };
  let out;
  try { out = await run(d, ruling({ reply: R1, ruling: 'reject' })); } finally { console.warn = was; }
  assert.ok(out.status === 'ok');
  assert.equal(out.turns[0]!.ruling?.recorded, false);
  assert.ok(warned.some((w) => w.includes('call record') && w.includes(SIGH)), warned.join('|'));
});

test('a Boss\'s turn in a round with no season is offered no ruling', async () => {
  const d = fakeDb({ sessions: [HYPE_NOW], waiting: [{ staff: HYPE, thread: T1, replies: [reply(R1)] }], bank: 2, season: null });
  const m = ruling({ reply: R1, ruling: 'reject' });
  const out = await run(d, m);
  assert.equal(out.status, 'no season');
  assert.equal(m.chats.length, 0, 'nothing is offered, nothing is asked');
  assert.equal(d.count('write_staff_turn'), 0);
});

test('a pick reads its diary: the entries, loose ends and stance are in the prompt with takesACard, and a note older than the last recap is not while a newer one is', async () => {
  const recap = {
    days: [{ slot: '2026-11-03T22:00:00.000Z', stance: 'doubleDown', about: null, reason: 'They cheered the road.', feeling: 'a little bruised',
      items: [{ line: 'I got teased about the road.', act: { kind: 'post', character: 'c-ann', name: 'Ann', staff: false, thread: 't-1', title: 'Best kart?', seq: 4, at: '2026-11-03T12:00:00.000Z', text: 'Rainbow Road is overrated.' } }] }],
    looseEnds: [{ act: 'a-77', line: 'Why is the road loved?', raisedAt: '2026-11-01T00:00:00.000Z', carried: 3, newest: null, lastDay: false }],
    last: { until: '2026-11-03T22:00:00.000Z', at: '2026-11-03T22:05:00.000Z' },
    notes: [{ at: '2026-11-03T20:00:00.000Z', text: 'An OLD thought.' }, { at: '2026-11-04T08:00:00.000Z', text: 'A NEW thought.' }],
  };
  const d = fakeDb({ sessions: [SIGH_EARLIER], kept: [keptPick(SIGH, T1, Q1, { trigger: 'oldFlame', subject: 'c-flame' })], faces: { 'c-flame': { name: 'Gloomba', pronouns: null } }, recap });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  const system = m.chats[0]!.system;
  for (const w of ['Your diary. Each entry is your own, written at the end of that day; the quoted words are from the board.', 'Rainbow Road is overrated.', 'What you have left hanging:', 'Why is the road loved?', 'Your stance toward the crowd since', 'you lean into what drew the reactions', 'How you take words a card put in a post: ', 'Your notes since your last diary entry.', 'A NEW thought.']) assert.ok(system.includes(w), w);
  assert.ok(!system.includes('An OLD thought.'), 'a note from before the last recap is not read');
  assert.ok(d.of('character_faces').some((c) => (c.ids as string[]).includes('c-ann')), 'the diary\'s characters are asked for');
  assert.equal(d.of('staff_notes_recent')[0]?.since, '2026-11-03T22:05:00.000Z', 'notes since the recap\'s write time');
});

test('a pick with no recap row reads no diary, loose ends or stance, and its notes from the beginning', async () => {
  const d = fakeDb({ sessions: [SIGH_EARLIER], kept: [keptPick(SIGH, T1, Q1, { trigger: 'oldFlame', subject: 'c-flame' })], faces: { 'c-flame': { name: 'Gloomba', pronouns: null } } });
  const m = fakeModels(normal);
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  const system = m.chats[0]!.system;
  for (const w of ['Your diary.', 'What you have left hanging:', 'Your stance toward the crowd']) assert.ok(!system.includes(w), w);
  assert.equal(d.of('staff_notes_recent')[0]?.since, null);
});

// ---- Task 7 of the staff pitches plan: the open pitches are written after the picks and before the turns ----
const PITCH_SESSION = { staff: CLERK, start: 17 * 60, end: 18 * 60 };
const aPitch = (id: number, o: Record<string, unknown> = {}) => ({ id, meeting: id, staff: CLERK, board: 'general', subject: `Subject ${id}`, interest: 'x', source_kind: null, source_text: null, at: `2026-11-0${id}T09:00:00.000Z`, ...o });
const writesPitch = () => fakeModels((r) => ((r.schema as any).required.includes('decision') ? { decision: 'write', title: `T${r.staff}`, words: 'Opening.', reason: '' } : normal(r)));

test('a pitch is written after the day\'s picks and before the turns, and takes no spend row', async () => {
  const d = fakeDb({ pitches: [aPitch(1)], sessions: [PITCH_SESSION] });
  const m = writesPitch();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.pitches!.map((p) => [p.pitch, p.status]), [[1, 'written']]);
  const fns = d.calls.map((c) => c.fn);
  assert.ok(fns.indexOf('write_pitch_thread') > fns.lastIndexOf('record_pool_spend'), 'after every pick\'s spend');
  assert.ok(fns.indexOf('write_pitch_thread') < fns.indexOf('pool_waiting'), 'before the turns read what waits');
  assert.equal(d.state.spends.length, out.picks.filter((p) => p.status === 'posted').length, 'the pitch has no spend row');
  assert.equal(d.count('record_turn_attempt'), 0);
});

test('open_pitches failing with a database error is thrown, as the round\'s other reads are', async () => {
  const d = fakeDb({ pitches: [aPitch(1)], sessions: [PITCH_SESSION], failOn: { open_pitches: 'always' } });
  await assert.rejects(run(d, writesPitch()), DatabaseError);
});

test('pitch_boards failing with a database error is thrown', async () => {
  const d = fakeDb({ pitches: [aPitch(1)], sessions: [PITCH_SESSION], failOn: { pitch_boards: 'always' } });
  await assert.rejects(run(d, writesPitch()), DatabaseError);
});

test('a database error from write_pitch_thread other than 55000 records failed and leaves the pitch open', async () => {
  const d = fakeDb({ pitches: [aPitch(1)], sessions: [PITCH_SESSION], pitchRaises: { write_pitch_thread: '08006' } });
  const out = await run(d, writesPitch());
  assert.ok(out.status === 'ok');
  assert.equal(out.pitches![0]!.status, 'failed');
  assert.ok(out.pitches![0]!.why);
  assert.equal(d.state.notes.filter((n) => n.body.startsWith('Started')).length, 0);
});

test('a transport failure on write_pitch_thread stops the run', async () => {
  const d = fakeDb({ pitches: [aPitch(1)], sessions: [PITCH_SESSION] });
  const inner = d.db.rpc;
  d.db.rpc = async (fn: string, args: Record<string, unknown>) => { if (fn === 'write_pitch_thread') throw new TransportError('the connection dropped'); return inner(fn, args); };
  await assert.rejects(run(d, writesPitch()), TransportError);
});

test('a model ledger failure on a pitch call stops the run', async () => {
  const d = fakeDb({ pitches: [aPitch(1)], sessions: [PITCH_SESSION] });
  const m = fakeModels((r) => ((r.schema as any).required.includes('decision') ? new LedgerWriteFailed('no ledger') : normal(r)));
  await assert.rejects(run(d, m), LedgerWriteFailed);
});

test('drop_pitch refused with 55000 records already', async () => {
  const d = fakeDb({ pitches: [aPitch(1, { staff: 'nobody-here' })], sessions: [PITCH_SESSION], pitchRaises: { drop_pitch: '55000' } });
  const out = await run(d, writesPitch());
  assert.ok(out.status === 'ok');
  assert.equal(out.pitches![0]!.status, 'already');
});

test('a rejected model answer to a pitch call leaves it open and costs the picks nothing', async () => {
  const d = fakeDb({ pitches: [aPitch(1)], sessions: [PITCH_SESSION] });
  const m = fakeModels((r) => ((r.schema as any).required.includes('decision') ? new AnswerRejected('the answer failed required at decision', 'required') : normal(r)));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(out.pitches![0]!.status, 'rejected');
  assert.equal(d.count('pass_pitch') + d.count('write_pitch_thread') + d.count('drop_pitch'), 0);
});

test('the pitches are taken oldest first by their time, whatever order the database lists them', async () => {
  const d = fakeDb({ pitches: [aPitch(2, { at: '2026-11-02T09:00:00.000Z' }), aPitch(1, { at: '2026-11-01T09:00:00+00:00' }), aPitch(3, { at: '2026-11-01T10:00:00.000+02:00' })], sessions: [PITCH_SESSION] });
  const out = await run(d, writesPitch());
  assert.ok(out.status === 'ok');
  assert.deepEqual(d.of('write_pitch_thread').map((a) => a.pitch), [3, 1, 2], 'by instant, not by text');
});

test('a whitespace-only board is blank: with no fallback the pitch is dropped with no call', async () => {
  const d = fakeDb({ pitches: [aPitch(1, { board: '  \t ' })], sessions: [PITCH_SESSION], boards: { [GENERAL]: 'elsewhere' } });
  const m = writesPitch();
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(out.pitches![0]!.status, 'dropped');
  assert.deepEqual(d.of('drop_pitch').map((a) => a.why), ['no board would take the thread']);
  assert.equal(m.chats.filter((c) => (c.schema as any).required.includes('decision')).length, 0);
});

test('a note that fails to write keeps the record written, with why saying so', async () => {
  const d = fakeDb({ pitches: [aPitch(1)], sessions: [PITCH_SESSION], failOn: { write_staff_note: 'always' } });
  const m = fakeModels((r) => ((r.schema as any).required.includes('decision') ? { decision: 'write', title: 'T', words: 'W', reason: '', note: 'A note.' } : normal(r)));
  const out = await run(d, m);
  assert.ok(out.status === 'ok');
  assert.equal(out.pitches![0]!.status, 'written');
  assert.equal(out.pitches![0]!.why, 'the note was not written');
  assert.ok(out.pitches![0]!.post);
});

test('write_pitch_thread answering written with no act records failed, not dropped', async () => {
  const d = fakeDb({ pitches: [aPitch(1)], sessions: [PITCH_SESSION] });
  const inner = d.db.rpc;
  d.db.rpc = (async (fn: string, args: Record<string, unknown>) => (fn === 'write_pitch_thread' ? { status: 'written', board: 'general' } : inner(fn, args))) as typeof inner;
  const out = await run(d, writesPitch());
  assert.ok(out.status === 'ok');
  assert.equal(out.pitches![0]!.status, 'failed');
});

test('the pitch gate is open at the session\'s first instant and closed at its last', async () => {
  const slot = 17 * 60 + 37;
  const opens = fakeDb({ pitches: [aPitch(1)], sessions: [{ staff: CLERK, start: slot, end: slot + 30 }] });
  assert.equal(((await run(opens, writesPitch())) as any).pitches[0].status, 'written');
  const closes = fakeDb({ pitches: [aPitch(1)], sessions: [{ staff: CLERK, start: slot - 30, end: slot }] });
  assert.equal(((await run(closes, writesPitch())) as any).pitches[0].status, 'waiting');
});

test('a pick whose signal is in a thread on The System\'s board is the day\'s start and spins off it, never a reply', async () => {
  const d = fakeDb({ systemThreads: [T1, T2, T3] });
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.equal(d.count('write_staff_spin'), 1, 'the day\'s one start is a spin');
  assert.equal(d.of('write_staff_spin')[0]!.board, undefined, 'naming no board');
  assert.equal(d.count('write_staff_act'), 0, 'and nothing replies in a System thread');
  assert.equal(d.count('write_staff_thread'), 0);
});

test('a tag in a thread on The System\'s board is asked about with the other signals, and spins off it', async () => {
  const d = fakeDb({ systemThreads: [T1], named: [], mentioned: [SIGH, CLERK] });
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.deepEqual([...(d.of('on_system_board')[0]!.ids as string[])].sort(), [T1, T2]);
  assert.equal(d.count('write_staff_spin'), 1);
  assert.equal(d.count('write_staff_thread'), 0);
});

test('a tagged persona\'s pick is written and spent with trigger mentioned', async () => {
  const d = fakeDb({ pool: { threadsWeekly: 0 }, named: [], mentioned: [SIGH] });
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.picks.map((p) => [p.staff, p.trigger, p.status]), [[SIGH, 'mentioned', 'posted']]);
  assert.equal(d.count('write_staff_act'), 1);
  assert.deepEqual(d.state.spends.map((s) => [s.staff, s.trigger]), [[SIGH, 'mentioned']]);
});

test('a pick kept before spins were required, in a thread on The System\'s board and not a start, is skipped with the reason and writes nothing', async () => {
  const d = fakeDb({ systemThreads: [T1], sessions: [SIGH_NOW], kept: [keptPick(SIGH, T1, Q1)] });
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.picks.map((p) => [p.staff, p.status, p.why]), [[SIGH, 'skipped', "a thread on The System's board takes no reply, and this pick does not spin off it"]]);
  assert.equal(d.count('write_staff_act') + d.count('write_staff_spin') + d.count('write_staff_thread'), 0);
  assert.ok(d.of('on_system_board').some((a) => (a.ids as string[]).includes(T1)), 'asked for the kept pick\'s own thread');
});

test('the daily path asks on_system_board once a run, with each signal thread once, and once more for each pick with a thread', async () => {
  const d = fakeDb();
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  const asked = d.of('on_system_board').filter((a) => (a.ids as string[]).length > 1);
  assert.equal(asked.length, 1, 'once for the signals');
  assert.deepEqual([...(asked[0]!.ids as string[])].sort(), [T1, T2, T3]);
  assert.equal(d.count('on_system_board'), 1 + out.picks.length, 'and one for each pick, which all have a thread');
  assert.ok(out.picks.length > 0);
});

test('a run whose signals have no thread asks on_system_board for nothing', async () => {
  const d = fakeDb({ noThread: [SIGH, CLERK, MON] });
  await run(d, fakeModels(normal));
  assert.equal(d.count('on_system_board'), 0, 'no signal thread, and no pick with a thread');
});

test('a database error asking on_system_board about a pick\'s thread fails that pick and writes nothing', async () => {
  const d = fakeDb({ systemThreadsFail: 'database', sessions: [SIGH_NOW], kept: [keptPick(SIGH, T1, Q1)] });
  const out = await run(d, fakeModels(normal));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.picks.map((p) => [p.staff, p.status]), [[SIGH, 'failed']]);
  assert.equal(d.count('write_staff_act') + d.count('write_staff_spin') + d.count('write_staff_thread'), 0);
});

test('a transport failure asking on_system_board about a pick\'s thread stops the run', async () => {
  const d = fakeDb({ systemThreadsFail: 'transport', sessions: [SIGH_NOW], kept: [keptPick(SIGH, T1, Q1)] });
  await assert.rejects(() => run(d, fakeModels(normal)), TransportError);
  assert.equal(d.count('write_staff_act'), 0);
});

// ---- Task 2 of the staff voices plan: the pool's calls carry the persona's size ----
const SIZE = { usual: 'a line or two', most: 300 };
/** The instance with the placeholder Clerk given a `length` (or left without one). */
const clerkSized = (length: { usual: string; most: number } | undefined): Instance => ({
  ...dividedWorld,
  system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === CLERK ? ({ ...p, ...(length ? { length } : {}) } as typeof p) : p)) },
});
const LONG = 'Aaaa bbbb cccc. '.repeat(57).slice(0, 900).trim();
const U_REPLY = 'You usually write a line or two, and a reply of yours is never more than 300 characters.';
const U_OPENING = 'You usually write a line or two; an opening post may run longer';
const longWords = () => fakeModels((r) => ((r.schema as any).required.includes('decision') ? { decision: 'write', title: 'A title', words: LONG, reason: '' } : (r.schema as any).required.includes('title') ? { words: LONG, title: 'A title' } : { words: LONG }));
const mineOf = (m: { chats: ChatRequest[] }) => m.chats.filter((c) => c.staff === CLERK);

const sizedTurn = () => fakeDb({ sessions: [CLERK_NOW], waiting: [{ staff: CLERK, thread: T1, replies: [reply(R1)] }] });
const sizedReplyPick = () => fakeDb({ sessions: [CLERK_NOW], kept: [keptPick(CLERK, T1, Q1)] });

test('a turn\'s prompt carries the persona\'s size and the room\'s line for the reply', async () => {
  const m = longWords();
  await run(sizedTurn(), m, clerkSized(SIZE));
  const system = mineOf(m)[0]!.system;
  assert.ok(system.includes(U_REPLY), system);
  assert.ok(system.includes('A short post gets a short answer.'));
  assert.ok(!system.includes(U_OPENING));
});

test('a turn\'s long answer is cut at a sentence to the persona\'s most', async () => {
  const d = sizedTurn();
  await run(d, longWords(), clerkSized(SIZE));
  const body = String(d.of('write_staff_turn')[0]!.body);
  assert.ok(body.length <= 300 && body.length >= 60, String(body.length));
  assert.ok(body.endsWith('.'));
  assert.ok(LONG.startsWith(body));
});

test('a turn whose answer is within the persona\'s most is written whole', async () => {
  const d = sizedTurn();
  await run(d, longWords(), clerkSized({ usual: 'a line or two', most: 2_000 }));
  assert.equal(d.of('write_staff_turn')[0]!.body, LONG);
});

test('a pick that replies: the prompt carries the persona\'s size and the room\'s line', async () => {
  const m = longWords();
  await run(sizedReplyPick(), m, clerkSized(SIZE));
  const system = mineOf(m)[0]!.system;
  assert.ok(system.includes(U_REPLY), system);
  assert.ok(system.includes('A short post gets a short answer.'));
});

test('a pick that replies: a long answer is cut at a sentence to the persona\'s most', async () => {
  const d = sizedReplyPick();
  await run(d, longWords(), clerkSized(SIZE));
  const body = String((d.of('write_staff_act')[0]!.payload as any).body);
  assert.ok(body.length <= 300 && body.length >= 60, String(body.length));
  assert.ok(body.endsWith('.'));
  assert.ok(LONG.startsWith(body));
});

for (const [what, kept, write] of [
  ['a pick that spins a thread off a post', () => keptPick(CLERK, T1, Q1, { startThread: true }), 'write_staff_spin'],
  ['a pick that starts a thread on a board', () => keptPick(CLERK, null as any, null as any, { startThread: true, act: null }), 'write_staff_thread'],
] as const) {
  test(`${what}: the prompt tells the size as an opening post's and the answer is written whole`, async () => {
    const d = fakeDb({ sessions: [CLERK_NOW], kept: [kept()] });
    const m = longWords();
    await run(d, m, clerkSized(SIZE));
    const system = mineOf(m)[0]!.system;
    assert.ok(system.includes(U_OPENING), system);
    assert.ok(!system.includes('never more than 300 characters'));
    assert.equal(d.of(write)[0]!.body, LONG);
  });
}

test('a pitch: the prompt tells the size as an opening post\'s and the pitch is written whole', async () => {
  const d = fakeDb({ pitches: [aPitch(1)], sessions: [PITCH_SESSION] });
  const m = longWords();
  await run(d, m, clerkSized(SIZE));
  const pitchCall = mineOf(m).find((c) => (c.schema as any).required.includes('decision'))!;
  assert.ok(pitchCall.system.includes(U_OPENING), pitchCall.system);
  assert.ok(!pitchCall.system.includes('never more than 300 characters'));
  assert.equal(d.of('write_pitch_thread')[0]!.body, LONG);
});

test('a persona with no length keeps the engine\'s line and writes a long reply whole, in a turn and in a pick', async () => {
  const t = sizedTurn();
  const mt = longWords();
  await run(t, mt, clerkSized(undefined));
  assert.ok(mineOf(mt)[0]!.system.includes('at most'), 'the engine\'s own line');
  assert.ok(!mineOf(mt)[0]!.system.includes('You usually write'));
  assert.equal(t.of('write_staff_turn')[0]!.body, LONG);
  const p = sizedReplyPick();
  await run(p, longWords(), clerkSized(undefined));
  assert.equal((p.of('write_staff_act')[0]!.payload as any).body, LONG);
});

// ---- Task 5 of the pitch source links plan: the opening post ends with the headline's link ----
const SOURCE_URL = 'https://zz-source-host.test/unique-path-7?q=headline-token';
const SOURCE_LINE = `Source: ${SOURCE_URL}`;
const SOURCE_RESERVE = SOURCE_LINE.length + 2;
const ADDS = 'The board adds the headline\'s link under your post';
const linked = (postMaxLength: number = dividedWorld.settings.postMaxLength, template: string | null = 'Source: {url}'): Instance => {
  const { pitchSourceLine: _was, ...system } = dividedWorld.system;
  return { ...dividedWorld, settings: { ...dividedWorld.settings, postMaxLength }, system: { ...system, ...(template === null ? {} : { pitchSourceLine: template }) } };
};
const feedPitch = (o: Record<string, unknown> = {}) => aPitch(1, { source_kind: 'feed', source_text: 'A studio shuts down', source_url: SOURCE_URL, ...o });
const pitched = async (instance: Instance, words = 'Opening.', pitch = feedPitch()) => {
  const d = fakeDb({ pitches: [pitch], sessions: [PITCH_SESSION] });
  const m = fakeModels((r) => ((r.schema as any).required.includes('decision') ? { decision: 'write', title: 'A title', words, reason: '' } : normal(r)));
  const out = await run(d, m, instance);
  assert.ok(out.status === 'ok');
  const asked = m.chats.filter((c) => (c.schema as any).required.includes('decision'));
  assert.equal(asked.length, 1);
  return { status: out.pitches![0]!.status, body: d.of('write_pitch_thread')[0]?.body as string, system: asked[0]!.system, sent: `${asked[0]!.system}\n${asked[0]!.messages.map((x) => x.content).join('\n')}` };
};
const wordsAtMost = (n: number) => `Your words are a post on the board, in your own voice, at most ${n} characters.`;

test('a feed pitch with a link on an instance with a template ends its post with the source line, and the prompt holds no part of the link', async () => {
  const p = await pitched(linked());
  assert.equal(p.body, `Opening.\n\n${SOURCE_LINE}`);
  assert.ok(p.system.includes(ADDS));
  for (const part of [SOURCE_URL, 'zz-source-host', 'unique-path-7', 'headline-token']) assert.ok(!p.sent.includes(part), part);
});

// #2208 F7: a tag the persona's words leave open would wrap the line, so the link would point elsewhere or sit inside a quote.
test('words that leave a tag open are closed before the source line, which stays the post\'s last top-level link to the pitch\'s own address', async () => {
  for (const [words, closers] of [['[url=https://b.example]x', '[/url]'], ['[quote]hm', '[/quote]'], ['[b]x', '[/b]'], ['[spoiler]x', '[/spoiler]']] as const) {
    const p = await pitched(linked(), words);
    assert.equal(p.status, 'written', words);
    assert.deepEqual(bbParse(p.body).at(-1), { type: 'autolink', href: SOURCE_URL, text: SOURCE_URL }, `${words}: the parsed body ends in a top-level link to the pitch's own address`);
    // A pitch is offered no quote, so a `[quote]` it wrote goes, its words staying (the staff quotes design).
    assert.equal(p.body, `${words === '[quote]hm' ? 'hm' : `${words}${closers}`}\n\n${SOURCE_LINE}`, words);
  }
});

test('the closers are held to the board\'s own limit: a post they would push over it keeps its words whole and has no line', async () => {
  // The words fill their room to the character, so the closer has nowhere to go.
  const most = 400;
  const words = `[b]${'x'.repeat(most - SOURCE_RESERVE - 3)}`;
  const tight = await pitched(linked(most), words);
  assert.equal(tight.body, words);
  const roomy = await pitched(linked(most + 4), words);
  assert.equal(roomy.body, `${words}[/b]\n\n${SOURCE_LINE}`);
  assert.equal(roomy.body.length, most + 4);
});

test('where there is no line to make, the body is the words and the prompt promises no link', async () => {
  const cases: [string, Instance, Record<string, unknown>][] = [
    ['no template, a good link', linked(undefined, null), {}],
    ['a link feedLink refuses', linked(), { source_url: 'javascript:alert(1)' }],
    ['a null link', linked(), { source_url: null }],
    ['no source_url key', linked(), { source_url: undefined }],
    ['a day pitch', linked(), { source_kind: 'day' }],
  ];
  for (const [name, instance, o] of cases) {
    const p = await pitched(instance, 'Opening.', feedPitch(o));
    assert.equal(p.status, 'written', name);
    assert.equal(p.body, 'Opening.', name);
    assert.ok(!p.system.includes(ADDS), name);
  }
});

test('the prompt states the room the line leaves, words that fill it come through whole, and longer ones are cut above a whole line', async () => {
  for (const postMaxLength of [500, 100_000]) {
    const most = Math.min(postMaxLength, CHATTER_WORDS_MOST);
    const room = most - SOURCE_RESERVE;
    const exact = `${'a'.repeat(room - 1)}.`;
    const whole = await pitched(linked(postMaxLength), exact);
    assert.ok(whole.system.includes(wordsAtMost(room)), `states ${room}`);
    assert.equal(whole.body, `${exact}\n\n${SOURCE_LINE}`);
    const cut = await pitched(linked(postMaxLength), 'Short one. '.repeat(400));
    assert.ok(cut.body.length <= most, `${cut.body.length} of ${most}`);
    assert.ok(cut.body.endsWith(`.\n\n${SOURCE_LINE}`));
  }
});

test('a post too short for the line gets the words alone, and the paid answer is never refused for it', async () => {
  for (const postMaxLength of [20, SOURCE_RESERVE]) {
    const p = await pitched(linked(postMaxLength), 'Words. '.repeat(20));
    assert.equal(p.status, 'written', String(postMaxLength));
    assert.ok(p.body.length <= postMaxLength && p.body.startsWith('Words.') && !p.body.includes('Source'), p.body);
    assert.ok(!p.system.includes(ADDS));
    assert.ok(p.system.includes(wordsAtMost(postMaxLength)));
  }
});

test('one character of room is room enough for the line', async () => {
  const p = await pitched(linked(SOURCE_RESERVE + 1), 'Words.');
  assert.equal(p.body, `W\n\n${SOURCE_LINE}`);
  assert.ok(p.system.includes(wordsAtMost(1)));
});

/** The instance with one persona's announcing voice set to a test one, or taken away. */
const announcingWorld = (key: string, announcing?: string): Instance => ({
  ...dividedWorld,
  system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => { const { announcing: _own, ...rest } = p; return p.key !== key ? p : announcing === undefined ? rest : { ...rest, announcing }; }) },
});

for (const [office, staff, session] of [['Mod', SIGH, SIGH_NOW], ['Boss', HYPE, HYPE_NOW]] as const) {
  test(`a ${office}'s turn that may rule sends its persona's announcing voice, and none for a persona with none`, async () => {
    for (const [world, holds] of [[announcingWorld(staff, 'Shout it from the roof.'), true], [announcingWorld(staff), false]] as const) {
      const d = fakeDb({ sessions: [session], waiting: [{ staff, thread: T1, replies: [reply(R1)] }], standing: { allowance: 1, beat: BEAT }, bank: 2 });
      const m = ruling({ reply: R1, ruling: 'reject' });
      const out = await run(d, m, world);
      assert.ok(out.status === 'ok');
      assert.ok(m.chats[0]!.system.includes('rule on it in "request"'), 'the turn may rule');
      assert.equal(m.chats[0]!.system.includes('Announcing your own acts. Shout it from the roof. This is only'), holds);
      assert.equal(m.chats[0]!.system.includes('Announcing your own acts.'), holds);
    }
  });
}

/* ----------------------------------------------------------- the round's time (#2610) ---- */

/** A round with one of each: two kept picks due, a pitch in its session and a reply waiting on a persona in session. */
const oneOfEach = () => fakeDb({ sessions: [SIGH_NOW, PITCH_SESSION], kept: [keptPick(SIGH), keptPick(MON, T3, Q3)], pitches: [aPitch(1)], waiting: [{ staff: SIGH, thread: T2, replies: [reply(R1)] }] });
const statuses = (out: any) => [out.picks.map((p: any) => p.status), out.pitches.map((p: any) => p.status), out.turns.map((x: any) => x.status)];
const WROTE = ['write_staff_act', 'write_staff_thread', 'write_staff_spin', 'write_staff_turn', 'write_pitch_thread', 'pass_pitch', 'drop_pitch', 'record_turn_attempt', 'record_pool_spend'];

test('a provider that never answers is cut off inside the round: its row is written, and the round\'s other work waits for the next round (#2610)', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  const h = hangingProvider(t);
  const w = oneOfEach();
  const rows: [string, string, number][] = [];
  const profiles: (string | undefined)[] = [];
  const d = fakeDeps(() => null, { env: (name) => name === 'KAYFABB_PROFILE' ? 'its-profile' : VARS[name], fetch: h.fetch, models: h.models, db: () => ({ rpc: async (fn: string, args: Record<string, any>) => {
    if (fn === 'record_job_run' || fn === 'release_job_run') return null;
    if (fn === 'claim_job_run') return true;
    if (fn === 'record_model_call') { rows.push([args.payload.duty, args.payload.predicate, h.since()]); return null; }
    return w.db.rpc(fn, args);
  } }) as unknown as Db });
  const res = await h.ends(handle(post({ slot: SLOT }), d.deps, (profile) => { profiles.push(profile); return dividedWorld; }));
  assert.equal(res.status, 200);
  const out = (await res.json()) as any;
  assert.deepEqual(statuses(out), [['failed', 'skipped'], ['waiting'], ['skipped']]);
  assert.deepEqual(profiles, ['its-profile']);
  assert.deepEqual(rows, [['chatter', 'noAnswer', POOL_DEADLINE_MS]]);
  assert.equal(h.asked(), 2, 'the most attempts a round makes while the provider hangs');
  assert.ok(!w.calls.some((c) => WROTE.includes(c.fn)), 'nothing is posted, spent or marked, so all of it is due again');
  const picks = warned.mock.calls.map((c) => c.arguments as string[]).find((a) => a[0] === 'chatter picks that spent nothing')!;
  assert.deepEqual(JSON.parse(picks[2]!).map((p: any) => [p.staff, p.status]), [[SIGH, 'failed'], [MON, 'skipped']], 'the log names the pick left for want of time');
});

test('a round begins no pick, pitch or turn without room for a call, and reads nothing for it (#2610)', async () => {
  const limit = POOL_DEADLINE_MS - CALL_ROOM_MS;
  for (const [spent, begins] of [[limit, true], [limit + 1, false]] as const) {
    const d = oneOfEach();
    const m = writesPitch();
    const out = (await runChatter(d.db, m.models, dividedWorld, SLOT, () => 1_000 + spent, 1_000)) as any;
    if (begins) { assert.equal(m.chats.length, 4); continue; }
    assert.equal(m.chats.length, 0);
    assert.deepEqual(statuses(out), [['skipped', 'skipped'], ['waiting'], ['skipped']]);
    for (const x of [...out.picks, ...out.pitches, ...out.turns]) assert.equal(x.why, OUT_OF_TIME);
    assert.ok(!d.calls.some((c) => [...WROTE, 'pool_read'].includes(c.fn)));
  }
});

test('a call the model layer would not send leaves its pick, pitch and turn as they were, and counts no attempt (#2610)', async () => {
  const d = oneOfEach();
  const out = await run(d, fakeModels(() => { throw new NotSent(); })) as any;
  assert.deepEqual(statuses(out), [['skipped', 'skipped'], ['waiting'], ['skipped']]);
  for (const x of [...out.picks, ...out.pitches, ...out.turns]) assert.equal(x.why, OUT_OF_TIME);
  assert.ok(!d.calls.some((c) => WROTE.includes(c.fn)));
});

test('an old voice\'s turn whose first answer was scrubbed and whose second was not sent is still charged the first (#2610)', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const world: Instance = { ...dividedWorld, system: { ...dividedWorld.system, scrubWords: ['badword'], roster: dividedWorld.system.roster.map((p) => (p.key === SIGH ? { ...p, voice: 'oldVoice' as const } : p)) } };
  let asked = 0;
  let size = 0;
  const models = { chat: async () => { throw new Error('no chat'); }, complete: async (r: CompletionRequest) => { if (++asked > 1) throw new NotSent(); size = r.prompt.length; return { value: 'a badword', usage: {}, provider: 'p', model: 'm', trims: [], retries: 0, costMicrodollars: 0 }; } } as unknown as Models;
  const out = await runChatter(d.db, models, world, SLOT) as any;
  assert.deepEqual(out.turns.map((x: any) => [x.status, x.chars]), [['failed', size]]);
  assert.deepEqual(d.state.attempts.map((a) => [a.outcome, a.paid, a.chars]), [['failed', true, size]]);
});

test('the round\'s time is counted from the request, so a slow first read leaves its work for the next round; the log names a rejected pick (#2610)', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  let now = Date.parse(SLOT);
  t.mock.method(Date, 'now', () => now);
  for (const slow of [true, false]) {
    warned.mock.resetCalls();
    const w = oneOfEach();
    const m = fakeModels(() => { throw new AnswerRejected('the model refused', 'refusal'); });
    const d = fakeDeps(() => null, { models: () => m.models, db: () => ({ rpc: async (fn: string, args: Record<string, any>) => {
      if (fn === 'record_job_run' || fn === 'release_job_run') return null;
      if (fn === 'claim_job_run') return true;
      // The handler's own read of the settings, before the round begins.
      if (fn === 'instance_settings' && slow && now === Date.parse(SLOT)) now += POOL_DEADLINE_MS - CALL_ROOM_MS + 1;
      return w.db.rpc(fn, args);
    } }) as unknown as Db });
    const out = await (await handle(post({ slot: SLOT }), d.deps, () => dividedWorld)).json();
    assert.deepEqual(statuses(out), slow ? [['skipped', 'skipped'], ['waiting'], ['skipped']] : [['rejected', 'rejected'], ['rejected'], ['rejected']]);
    const picks = warned.mock.calls.map((c) => c.arguments as string[]).find((a) => a[0] === 'chatter picks that spent nothing')!;
    assert.equal(JSON.parse(picks[2]!).length, 2);
    now = Date.parse(SLOT);
  }
});

test('the handler\'s log names no pick and no turn of a round in which each did its work', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  t.mock.method(Date, 'now', () => Date.parse(SLOT));
  const w = oneOfEach();
  const d = fakeDeps(() => null, { models: () => writesPitch().models, db: () => ({ rpc: async (fn: string, args: Record<string, any>) => (fn === 'record_job_run' || fn === 'release_job_run' ? null : fn === 'claim_job_run' ? true : w.db.rpc(fn, args)) }) as unknown as Db });
  const out = await (await handle(post({ slot: SLOT }), d.deps, () => dividedWorld)).json();
  assert.deepEqual(statuses(out), [['posted', 'posted'], ['written'], ['taken']]);
  assert.deepEqual(warned.mock.calls.map((c) => c.arguments[0]).filter((m) => String(m).startsWith('chatter ')), []);
});

test('never-amplify, chatter pool post: the persona asked is told the never-amplify list', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], kept: [keptPick(SIGH)] });
  const m = fakeModels(normal);
  await run(d, m, realStaff());
  assertNeverAmplify(m.chats.filter((c) => c.duty === 'chatter'));
});

test('never-amplify, chatter turn: the persona asked is told the never-amplify list', async () => {
  const d = fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }] });
  const m = turnModels();
  await run(d, m, realStaff());
  assertNeverAmplify(m.chats.filter((c) => c.duty === 'conversation'));
});

test('never-amplify, chatter pitch: the persona asked is told the never-amplify list', async () => {
  const d = fakeDb({ pitches: [aPitch(1)], sessions: [PITCH_SESSION] });
  const m = writesPitch();
  await run(d, m, realStaff());
  assertNeverAmplify(m.chats.filter((c) => (c.schema as { required: string[] }).required.includes('decision')));
});

test('a pitch by a persona whose office does not post is asked in the member\'s frame', async () => {
  const d = fakeDb({ pitches: [aPitch(1)], sessions: [PITCH_SESSION] });
  const rpc = d.db.rpc.bind(d.db);
  const benched = { ...d, db: { ...d.db, rpc: async (fn: string, args: Record<string, unknown>) => {
    const out = await rpc(fn, args) as any;
    return fn === 'pool_context' ? { ...out, offices: { ...out.offices, [CLERK]: 'waiting' } } : out;
  } } } as typeof d;
  const m = writesPitch();
  await run(benched, m);
  const asked = m.chats.find((c) => (c.schema as { required: string[] }).required.includes('decision'));
  assert.ok(asked?.system.startsWith(dividedWorld.system.offices.member.premise));
});

/* ---------------------------------------------------------------------------------------- staff quote (the staff quotes plan, Task 6) ---- */

const SAID = 'Pineapple on pizza is correct.';
const quoting = (words: string) => fakeModels(() => ({ words }));
const quoteTurn = (w: World = {}) => fakeDb({ sessions: [SIGH_NOW], waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1)] }], bodies: { [R1]: SAID }, ...w });
const quotePick = (w: World = {}) => fakeDb({ sessions: [SIGH_EARLIER], kept: [keptPick(SIGH)], ...w });
/** A card that covers the first nine letters of the post it is on. */
const covering: Instance = { ...dividedWorld, cards: [...dividedWorld.cards, { ...dividedWorld.cards[0]!, key: 'test-cover', covers: () => [{ from: 0, to: 9, words: '#########' }] }] };
const coveredBy = { plays: [{ play: 'k', card: 'test-cover', at: at('17:00'), by: null, config: {}, state: null, text: null, covered: null }] };

const TURN_QUOTE = '[quote #3]pineapple on pizza is correct[/quote] It is not.';
const PICK_QUOTE = '[quote #1]hello there[/quote] It is not.';

test('a turn\'s marker is written as a real quote, after one more read of the thread that names the quoted post', async () => {
  const d = quoteTurn();
  const out = await run(d, quoting(TURN_QUOTE));
  assert.ok(out.status === 'ok');
  assert.equal(d.state.turns[0]!.body, `[quote=${R1}]Pineapple on pizza is correct[/quote]\nIt is not.`);
  assert.equal(d.count('pool_read'), 2);
  assert.deepEqual(d.of('pool_read')[1], { in_thread: T1, staff_key: SIGH, named: [R1], window: 60 });
  assert.deepEqual(out.turns[0]!.trims, []);
});

test('a pick\'s marker is written as a real quote, after one more read', async () => {
  const d = quotePick();
  await run(d, quoting(PICK_QUOTE));
  assert.equal((d.of('write_staff_act')[0]!.payload as { body: string }).body, `[quote=${Q1}]Hello there[/quote]\nIt is not.`);
  assert.deepEqual(d.of('pool_read')[1]!.named, [Q1]);
});

/** What the call's record says of a quote dropped after the second read. */
const dropped = (trims: readonly { predicate: string }[] | undefined) => (trims ?? []).map((t) => t.predicate).filter((x) => x === 'quoteRead' || x === 'quoteStale' || x === 'quoteFound');
const GONE: [string, World, World, Instance?][] = [
  ['edited so the words are gone', { reread: { [R1]: { body: 'I take it all back.' } } }, { reread: { [Q1]: { body: 'Goodbye.' } } }],
  ['hidden since', { reread: { [R1]: null } }, { reread: { [Q1]: null } }],
  ['covered by a card since', { reread: { [R1]: coveredBy } }, { reread: { [Q1]: coveredBy } }, covering],
  ['that cannot be read again (the database)', { rereadFails: 'database' }, { rereadFails: 'database' }],
  ['that cannot be read again (the transport)', { rereadFails: 'transport' }, { rereadFails: 'transport' }],
];
for (const [what, turn, pick, instance] of GONE) {
  test(`a turn quoting a post ${what} is written with its words and no quote`, async () => {
    const d = quoteTurn(turn);
    const out = await run(d, quoting(TURN_QUOTE), instance);
    assert.ok(out.status === 'ok');
    assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
    assert.equal(d.state.turns[0]!.body, 'It is not.');
    assert.deepEqual(dropped(out.turns[0]!.trims), [turn.rereadFails ? 'quoteRead' : 'quoteFound']);
  });
  test(`a pick quoting a post ${what} is written with its words and no quote`, async () => {
    const d = quotePick(pick);
    const out = await run(d, quoting(PICK_QUOTE), instance);
    assert.ok(out.status === 'ok');
    assert.deepEqual(out.picks.map((p) => p.status), ['posted']);
    assert.equal((d.of('write_staff_act')[0]!.payload as { body: string }).body, 'It is not.');
  });
}

const CLOSER = 'Never type [noparse][/quote][/noparse] in a secret plan.';
test('a dropped quote goes whole where its words show a closer, tags and all', async () => {
  const marker = '[quote #3]Never type quote in a secret plan[/quote] My answer.';
  const kept = quoteTurn({ bodies: { [R1]: CLOSER } });
  await run(kept, quoting(marker));
  assert.match(kept.state.turns[0]!.body, /^\[quote=.*\[noparse\].*\[\/quote\]\nMy answer\.$/, 'the quote holds a closer shown as text');
  for (const w of [{ reread: { [R1]: null } }, { rereadFails: 'database' as const }]) {
    const d = quoteTurn({ bodies: { [R1]: CLOSER }, ...w });
    await run(d, quoting(marker));
    assert.equal(d.state.turns[0]!.body, 'My answer.');
  }
  const r = refusing(quoteTurn({ bodies: { [R1]: CLOSER } }), 'write_staff_turn', deadlock);
  await run(r.d, quoting(marker));
  assert.equal(r.tried[1], 'My answer.');
});

const threeSay = (bodies: [string, string, string], w: World = {}) => quoteTurn({ waiting: [{ staff: SIGH, thread: T1, replies: [reply(R1), reply(R2), reply(R3)] }], bodies: { [R1]: bodies[0], [R2]: bodies[1], [R3]: bodies[2] }, reread: { [R3]: null }, ...w });

test('a passage two posts hold is given to neither when another quote goes stale', async () => {
  const d = threeSay(['I like ham. Cheese is fine.', 'Cheese is fine.', 'Gone soon words.']);
  await run(d, quoting('[quote #3]I like ham[/quote]\nOk.\n[quote #9]Cheese is fine[/quote]\nNo.\n[quote #5]Gone soon words[/quote]\nBye.'));
  assert.equal(d.state.turns[0]!.body, `[quote=${R1}]I like ham[/quote]\nOk.\n\nNo.\n\nBye.`);
});

test('words left inside a marker are kept where the quoted post goes stale', async () => {
  const d = quoteTurn({ reread: { [R1]: { body: 'I take it all back.' } } });
  const out = await run(d, quoting(`Right.\n[quote #3]${SAID}\nMy point.[/quote]`));
  assert.equal(d.state.turns[0]!.body, 'Right.\n\nMy point.');
  assert.ok(out.status === 'ok');
  assert.ok(dropped(out.turns[0]!.trims).includes('quoteStale'));
});

test('the second read has no ceiling: a quoted post edited to be very long keeps its quote', async () => {
  const d = quoteTurn({ reread: { [R1]: { body: `${SAID} ${'And ham. '.repeat(20_000)}` } } });
  await run(d, quoting(TURN_QUOTE));
  assert.equal(d.state.turns[0]!.body, `[quote=${R1}]Pineapple on pizza is correct[/quote]\nIt is not.`);
});

test('a stale quote is never moved to a post that was not read again', async () => {
  const d = threeSay(['Nothing here.', 'Gone soon words, I say too.', 'Gone soon words.']);
  await run(d, quoting('[quote #5]Gone soon words[/quote]\nBye.'));
  assert.equal(d.state.turns[0]!.body, 'Bye.');
});

/** The run's database, whose writes that hold a quote (or, with `every`, all of them) are refused with `error`. */
const refusing = (d: ReturnType<typeof fakeDb>, write: string, error: () => DatabaseError, every = false) => {
  const rpc = d.db.rpc.bind(d.db);
  const tried: string[] = [];
  const db = { ...d.db, rpc: async (fn: string, args: Record<string, unknown>) => {
    if (fn === write) {
      const body = (fn === 'write_staff_turn' ? args.body : (args.payload as { body: string }).body) as string;
      tried.push(body);
      if (every || body.includes('[quote=')) throw error();
    }
    return rpc(fn, args);
  } } as typeof d.db;
  return { d: { ...d, db } as typeof d, tried };
};
const deadlock = () => new DatabaseError('deadlock detected', '40P01', 500);
for (const [what, make, marker, write, act] of [['turn', quoteTurn, TURN_QUOTE, 'write_staff_turn', `[quote=${R1}]Pineapple on pizza is correct[/quote]\nIt is not.`], ['pick', quotePick, PICK_QUOTE, 'write_staff_act', `[quote=${Q1}]Hello there[/quote]\nIt is not.`]] as const) {
  const statusOf = (out: Awaited<ReturnType<typeof run>>) => { assert.ok(out.status === 'ok'); return what === 'turn' ? out.turns[0]! : out.picks[0]!; };
  test(`a ${what} whose quote's locks deadlock is written again with its words and no quote`, async () => {
    const r = refusing(make(), write, deadlock);
    const record = statusOf(await run(r.d, quoting(marker)));
    assert.deepEqual(r.tried, [act, 'It is not.']);
    assert.equal(record.status, what === 'turn' ? 'taken' : 'posted');
    assert.deepEqual(record.trims, [{ path: 'words', predicate: 'quoteDeadlock', before: 1, after: 0 }]);
  });
  test(`a ${what}'s write is not made twice for any other error, for one that holds no quote, or where an earlier try may have been written`, async () => {
    const other = refusing(make(), write, () => new DatabaseError('no such column', '42703', 400));
    assert.equal(statusOf(await run(other.d, quoting(marker))).status, 'failed');
    assert.equal(other.tried.length, 1);
    const bare = refusing(make(), write, deadlock, true);
    assert.equal(statusOf(await run(bare.d, quoting('It is not.'))).status, 'failed');
    assert.equal(bare.tried.length, 1);
    const maybe = refusing(make(), write, () => Object.assign(deadlock(), { mayHaveRunBefore: true }));
    assert.equal(statusOf(await run(maybe.d, quoting(marker))).status, 'failed');
    assert.equal(maybe.tried.length, 1);
  });
}

test('a misquoted passage is written as its words and no quote, with no second read', async () => {
  const d = quoteTurn();
  await run(d, quoting('[quote #3]nobody ever said this[/quote] It is not.'));
  assert.equal(d.state.turns[0]!.body, 'It is not.');
  assert.equal(d.count('pool_read'), 1);
  const e = quotePick();
  await run(e, quoting('[quote #1]nobody ever said this[/quote] It is not.'));
  assert.equal((e.of('write_staff_act')[0]!.payload as { body: string }).body, 'It is not.');
});

test('an answer whose closer stands after it keeps its words when the quoted post is gone', async () => {
  const d = quoteTurn({ reread: { [R1]: null } });
  const out = await run(d, quoting(`[quote #3]${SAID}\nIt is not.[/quote]`));
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  assert.equal(d.state.turns[0]!.body, 'It is not.');
});

test('a quoted post edited with its words still there keeps its quote', async () => {
  const d = quoteTurn({ reread: { [R1]: { body: `${SAID} Edited: and ham.` } } });
  await run(d, quoting(TURN_QUOTE));
  assert.equal(d.state.turns[0]!.body, `[quote=${R1}]Pineapple on pizza is correct[/quote]\nIt is not.`);
});

test('an answer with no marker reads the thread once', async () => {
  const d = quoteTurn();
  await run(d, turnModels());
  assert.equal(d.count('pool_read'), 1);
});

test('no quote is written where none is offered: a thread start, and the old voice', async () => {
  const start = fakeDb({ sessions: [SIGH_EARLIER], kept: [keptPick(SIGH, T1, Q1, { quoting: null, thread: null, act: null, startThread: true })], pool: { threadsWeekly: 1 } });
  await run(start, fakeModels(() => ({ words: '[quote #1]hello there[/quote] Opening.', title: 'A title' })));
  assert.equal(start.of('write_staff_thread')[0]!.body, 'Opening.');
  const old: Instance = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => ({ ...p, voice: 'oldVoice' as const })) } };
  const d = quoteTurn();
  await run(d, fakeModels(normal, PICK_QUOTE.replace('#1', '#3')), old);
  assert.equal(d.state.turns[0]!.body, 'It is not.');
  assert.equal(d.count('pool_read'), 1);
});

const SPRING = { id: 'spring-1', kind: 'spring', thread: T2, payload: { card: 'test-snare' } };
const CARD = { id: 'card-1', kind: 'card', thread: T2 };
const MORE = { id: 'spring-2', kind: 'spring', thread: T1 };
const SPRINGS = { sprung: { ...SPRING, struck: CARD }, sprungMore: [MORE] };
const heard = (id: string) => [
  { topic: `thread:${T1}`, event: 'act', payload: { id, kind: 'post', thread: T1 } },
  { topic: `thread:${T2}`, event: 'act', payload: SPRING }, { topic: `thread:${T2}`, event: 'act', payload: CARD }, { topic: `thread:${T1}`, event: 'act', payload: MORE },
];
const runSending = async (d: ReturnType<typeof fakeDb>, m: { models: Models }, send: (messages: readonly unknown[]) => Promise<unknown>) => runChatter(d.db, m.models, dividedWorld, SLOT, Date.now, Date.now(), send);

test('a turn or a pick that sprang cards is heard live: its post, then each spring and what it struck (#2759)', async () => {
  for (const make of [quoteTurn, quotePick]) {
    const d = make({ springs: SPRINGS });
    const sent: unknown[] = [];
    const out = await runSending(d, turnModels(), async (messages) => { sent.push(messages); });
    assert.ok(out.status === 'ok');
    assert.deepEqual(sent, [heard(d.state.acts[0]!.id)]);
  }
});

test('a turn that sprang nothing sends nothing', async () => {
  const sent: unknown[] = [];
  await runSending(quoteTurn(), turnModels(), async (messages) => { sent.push(messages); });
  assert.deepEqual(sent, []);
});

test('a broadcast that fails loses nothing, and one that hangs holds up no write but is waited for before the run ends', async () => {
  const d = quoteTurn({ springs: SPRINGS });
  const out = await runSending(d, turnModels(), async () => { throw new Error('realtime is down'); });
  assert.ok(out.status === 'ok');
  assert.deepEqual(out.turns.map((t) => t.status), ['taken']);
  assert.equal(d.count('write_staff_turn'), 1);
  const e = quoteTurn({ springs: SPRINGS });
  let release!: () => void;
  let ended = false;
  const running = runSending(e, turnModels(), () => new Promise<void>((resolve) => { release = resolve; })).then(() => { ended = true; });
  for (let i = 0; i < 200 && e.state.notes.length === 0; i++) await new Promise((r) => setImmediate(r));
  assert.equal(e.state.notes.length, 1, 'the note is written while the broadcast still waits');
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  assert.equal(ended, false, 'the run waits for it');
  release();
  await running;
});

test('the handler sends what sprang through the broadcaster, with the secret key', async () => {
  const d = quoteTurn({ springs: SPRINGS });
  const built: unknown[] = [];
  const sent: unknown[] = [];
  const f = fakeDeps((fn, args) => d.db.rpc(fn, args), {
    models: (() => turnModels().models) as never,
    broadcaster: ((o: unknown) => { built.push(o); return { send: async (m: unknown) => { sent.push(m); return true; }, deliver: async () => 'sent' }; }) as never,
  });
  const res = await handle(post({ slot: SLOT }), f.deps, () => dividedWorld);
  assert.equal(res.status, 200);
  assert.equal(sent.length, 1);
  assert.equal((built[0] as { url: string }).url, VARS['SUPABASE_URL']);
  assert.equal((built[0] as { key: string }).key, VARS['SUPABASE_SECRET_KEY']);
});
