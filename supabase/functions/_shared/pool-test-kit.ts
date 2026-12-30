/** What the round's tests (chatter/core.test.ts) and the summons run's (summons/core.test.ts) both stand on: a fake database, fake models and the world they play in. */
import { DatabaseError, TransportError, type Db } from './rpc.ts';
import { instance as realInstance } from './instance.ts';
import { placeholderWorld } from '../../../instances/divided-world/system/fixtures/index.ts';
import type { ChatRequest, CompletionRequest, ModelResult, Models } from '../../../engine/system/model.ts';
import type { Instance } from '../../../engine/rules/types.ts';

export const dividedWorld: Instance = placeholderWorld(realInstance);
// A Wednesday: the week's 20 posts over its five days left give an allowance of 4, so three posts and one card slot.
export const SLOT = '2026-11-04T17:37:00.000Z';
export const DAY = '2026-11-04';
export const CLERK = 'placeholder-clerk';
export const HYPE = 'placeholder-hype-man';
/** The Boss's name as the roster holds it: the word a persona is shown is signed with it. */
export const BOSS_NAME = dividedWorld.system.roster.find((p) => p.key === HYPE)!.name;
export const SIGH = 'placeholder-sighbot';
export const MON = 'placeholder-monitor';
export const GENERAL = '11111111-1111-4111-8111-111111111111';
export const T1 = '33333333-3333-4333-8333-333333333331';
export const T2 = '33333333-3333-4333-8333-333333333332';
export const T3 = '33333333-3333-4333-8333-333333333333';
export const Q1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
export const Q2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
export const Q3 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
export interface World {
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
  /** The groups `mod_group_context` says a Mod may confer; none by default. */
  conferred?: { key: string; name: string; tone: 'punishment' | 'favor' }[];
  /** `pool_context`'s lockouts (staff character id, thread id); omitted from the context when unset. */
  lockouts?: { staff: string; thread: string }[];
  /** The day's sessions, already drawn (minutes from 00:00 UTC): the day's first round has passed. Without any, the pool draws none (perDay 0) and every round is a first round. */
  sessions?: { staff: string; start: number; end: number }[];
  /** The minutes of overtime `sessions_awake` says each open visit may still gain; 30 where none is given. */
  overtimeLeft?: number;
  /** Picks already kept for the day. */
  kept?: { staff: string; pick: Record<string, unknown>; day?: string }[];
  /** `kept_picks` lists the picks already written too (the case the database never produces: it lists only the unwritten). */
  keptListsWritten?: boolean;
  /** The replies waiting on each persona, by thread: `staff: true` for a reply by a staff character (the database never reports one). */
  waiting?: { staff: string; thread: string; heat?: number; replies: { act: string; author: string; at: string; staff?: true; old?: true }[] }[];
  /** Turns already spent: (staff, session index in `sessions`, thread). */
  spentTurns?: { staff: string; session: number; thread: string }[];
  /** The characters spent in the last 24 hours before this run, instance-wide (`turn_chars_since`). */
  charsToday?: number;
  /** Characters spent at a time, counted by `turn_chars_since` where it is not before what is asked. */
  spentAt?: { at: string; chars: number }[];
  /** `record_turn_attempt` refuses, as the database does where the replies no longer wait. */
  attemptRefused?: boolean;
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
  /** The kinds `held_back_kinds` reports for HYPE in the open season; left out, the read fails with a database error, and null, there is no season for `standings_season` to give. */
  heldBack?: string[] | null;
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
  /** The characters `owed_answer` names among those it is asked about; none by default. */
  owed?: string[];
  /** The posts `open_request` finds a waiting request on; none by default. */
  openRequests?: string[];
  /** `pass_summons` refuses with this reason (the kayfabb.refusal hint). */
  passRefusal?: string;
  /** `pass_summons` commits, then its answer is lost (a transport error). */
  lostPassAnswer?: boolean;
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
export type Spend = { day: string; staff: string; trigger: string; post_act: string; card_act: string | null; started_thread: boolean; record: any; chars?: number };
/** The id of the open season, as `standings_season` gives it. */
const OPEN_SEASON = 7;

export function fakeDb(w: World = {}) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const sessionRows = (w.sessions ?? []).map((x, i) => ({ id: i + 1, staff: x.staff, day: '2026-11-04', startsAt: Date.parse('2026-11-04T00:00:00Z') + x.start * 60_000, endsAt: Date.parse('2026-11-04T00:00:00Z') + x.end * 60_000 }));
  const state = { sessions: sessionRows as { id: number; staff: string; day: string; startsAt: number; endsAt: number }[], kept: (w.kept ?? []).map((k) => ({ day: DAY, ...k })) as { staff: string; pick: any; day: string }[],
    turns: (w.spentTurns ?? []).map((t) => ({ staff: t.staff, session: sessionRows[t.session]!.id, thread: t.thread, post: 'earlier', answers: [] as string[], quoting: '', body: '', chars: 0 })),
    // A day with sessions or picks given is a day whose first round has passed.
    days: new Set<string>(sessionRows.length || w.kept?.length ? ['2026-11-04'] : []),
    attempts: [] as { staff: string; session: number; thread: string; answers: string[]; outcome: string; paid: boolean; chars?: number }[],
    /** When each attempt was written (the run's time, where a test sets it). */
    attemptAt: new Map<object, number>(),
    now: undefined as number | undefined,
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
            return { staff: x.staff, session: x.id, spent: mine.length, spentByThread: byThread, startsAt: new Date(x.startsAt).toISOString(), endsAt: new Date(x.endsAt).toISOString(), overtimeLeft: w.overtimeLeft ?? 30 };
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
            .filter((x) => x.replies.length > 0).map((x) => {
              // The persona's latest attempt in the thread, where it failed (`pool_waiting`'s `failedAt`).
              const last = state.attempts.filter((a) => a.staff === x.staff && a.thread === x.thread).at(-1);
              return { staff: x.staff, thread: x.thread, heat: x.heat ?? 0, replies: x.replies, failedAt: last?.outcome === 'failed' && state.attemptAt.has(last) ? new Date(state.attemptAt.get(last)!).toISOString() : null };
            }) as T;
        }
        case 'turn_chars_since': return ((w.charsToday ?? 0) + (w.spentAt ?? []).filter((x) => Date.parse(x.at) >= Date.parse(String(args.since))).reduce((n, x) => n + x.chars, 0)
          + state.turns.reduce((n, t) => n + t.chars, 0) + state.attempts.filter((a) => a.paid).reduce((n, a) => n + (a.chars ?? 0), 0)) as T;
        case 'record_turn_attempt': {
          if (w.attemptRefused) throw new DatabaseError('record_turn_attempt: refused', '22023', 400, 'an attempt names the replies waiting on its own posts in its thread', 'kayfabb.refusal');
          state.attempts.push({ staff: String(args.staff_key), session: Number(args.in_session), thread: String(args.in_thread), answers: [...new Set(args.answers as string[])], outcome: String(args.outcome), paid: Boolean(args.paid), chars: Number(args.in_chars) });
          if (state.now !== undefined) state.attemptAt.set(state.attempts.at(-1)!, state.now);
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
        case 'owed_answer': return (args.authors as string[]).filter((a) => (w.owed ?? []).includes(a)) as T;
        case 'open_request': return (args.answers as string[]).some((a) => (w.openRequests ?? []).includes(a)) as T;
        // As the database: the attempt (no turn), a `seen` for each post in the order given, and the posts wait no more.
        case 'pass_summons': {
          if (w.passRefusal) throw new DatabaseError(`pass_summons: ${w.passRefusal}`, '55000', 400, w.passRefusal, 'kayfabb.refusal');
          const answers = args.answers as string[];
          state.attempts.push({ staff: String(args.staff_key), session: Number(args.in_session), thread: String(args.in_thread), answers, outcome: 'passed', paid: true, chars: Number(args.in_chars) });
          for (const a of answers) state.answered.add(a);
          if (w.lostPassAnswer) throw new TransportError('the answer was lost');
          return answers.map((a) => ({ id: nextId('seen'), kind: 'seen', thread: args.in_thread, target: a })) as T;
        }
        case 'thread_place': return GENERAL as T;
        // A queued move spends one of the allowance (and of the bank), as the database counts it.
        case 'mod_standing': return { office: 'mod', allowance: Math.max(0, (w.standing?.allowance ?? 0) - state.requests.filter((x) => x.staff === args.staff && (x.move as any)?.queued).length), order: null, beat: w.standing?.beat ?? [] } as T;
        case 'mod_group_context': return { conferred: w.conferred ?? [], characters: [] } as T;
        case 'bank_now': return Math.max(0, (w.bank ?? 3) - state.requests.filter((x) => x.staff === args.staff && (x.move as any)?.queued).length) as T;
        case 'standings_season': return (w.heldBack === null ? null : OPEN_SEASON) as T;
        case 'held_back_kinds':
          if (!w.heldBack || args.in_staff !== HYPE || args.in_season !== OPEN_SEASON) throw new DatabaseError('held_back_kinds: no', '55000', 400, 'no');
          return w.heldBack as T;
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
export const result = <T,>(value: T): ModelResult<T> => ({ value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 });
/** A fake model: `reply` is the answer for a chat request (a function of it), or an Error to throw. */
export function fakeModels(reply: (r: ChatRequest) => unknown, completion: string | Error = 'hello from the old voice') {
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
export const normal = (r: ChatRequest) => {
  const asksTitle = (r.schema as any).required.includes('title');
  return asksTitle
    ? { words: `Opening words from ${r.staff}.`, title: `A thread by ${r.staff}`, card: { key: 'card-collector', on: 'own', config: { 'card-collector': { card: 'whoops' } } }, note: `Started one, ${r.staff}.` }
    : { words: `A reply from ${r.staff}.`, note: `Replied, ${r.staff}.` };
};
/* ------------------------------------------------------------------------------- a persona chooses its card's options ---- */
export const asks = (card: Record<string, unknown>) => (r: ChatRequest) => ({ words: `A reply from ${r.staff}.`, card: { on: 'reply', ...card } });
/* ------------------------------------------------------------------------------------ the round (chattier staff, Task 7) ---- */
export const min = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
export const at = (hhmm: string) => `2026-11-04T${hhmm}:00.000Z`;
export const R1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
export const reply = (act: string, when = '16:00', author = `char-${act.slice(-1)}`) => ({ act, author, at: at(when) });
export const turnModels = () => fakeModels((r) => ({ words: `A turn from ${r.staff}.`, note: `Answered, ${r.staff}.` }));
export const SIGH_NOW = { staff: SIGH, start: min('17:30'), end: min('18:15') };
export const SIGH_LATER = { staff: SIGH, start: min('19:00'), end: min('20:00') };
// ---- Whole posts: a turn reads whole posts and is charged the size of its prompt (docs/plans/2026-11-23-whole-posts-plan.md, Task 7) ----
export const sizeOf = (c: ChatRequest): number => c.system.length + c.messages.reduce((n, m) => n + m.content.length, 0);
// ---- Reads see the board (docs/plans/2026-11-25-reads-see-the-board-plan.md, Task 5): the extras and the origin reach the prompt, and are charged ----
export const POLL = { question: 'Best kart?', options: ['Standard', 'Bike'], pick: 1, secret: false, endsAt: '2099-01-01T00:00:00.000Z', closed: false, closedBy: null, closedAt: null, counts: [3, 1], voters: 4 };
export const PLAY = (play: string) => ({ play, card: null, at: '2026-11-04T09:30:00.000Z', by: null, config: null, state: null, text: null, covered: null });
export const ORIGIN = { kind: 'post', place: { kind: 'post', seq: 4, title: 'Best kart?' }, at: '2026-05-01T00:00:00.000Z', spunAt: '2026-11-03T00:00:00.000Z', moment: false,
  post: { act: 'origin-act', seq: 4, at: '2026-05-01T00:00:00.000Z', author: 'wario', name: 'Wario', pronouns: null, body: 'The origin words.', title: 'Best kart?', poll: null, plays: [], reactions: {} } };
export const CLERK_NOW = { staff: CLERK, start: min('17:30'), end: min('18:15') };
export const ruling = (request: unknown) => fakeModels((r) => ({ words: `Decided, said ${r.staff}.`, request }));
// ---- Task 2 of the staff voices plan: the pool's calls carry the persona's size ----
export const SIZE = { usual: 'a line or two', most: 300 };
/** The instance with the placeholder Clerk given a `length` (or left without one). */
export const clerkSized = (length: { usual: string; most: number } | undefined): Instance => ({
  ...dividedWorld,
  system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === CLERK ? ({ ...p, ...(length ? { length } : {}) } as typeof p) : p)) },
});
export const LONG = 'Aaaa bbbb cccc. '.repeat(57).slice(0, 900).trim();
export const U_REPLY = 'You usually write a line or two, and a reply of yours is never more than 300 characters.';
export const U_OPENING = 'You usually write a line or two; an opening post may run longer';
export const longWords = () => fakeModels((r) => ((r.schema as any).required.includes('decision') ? { decision: 'write', title: 'A title', words: LONG, reason: '' } : (r.schema as any).required.includes('title') ? { words: LONG, title: 'A title' } : { words: LONG }));
export const mineOf = (m: { chats: ChatRequest[] }) => m.chats.filter((c) => c.staff === CLERK);
export const WROTE = ['write_staff_act', 'write_staff_thread', 'write_staff_spin', 'write_staff_turn', 'write_pitch_thread', 'pass_pitch', 'drop_pitch', 'record_turn_attempt', 'record_pool_spend'];
export const quoting = (words: string) => fakeModels(() => ({ words }));
/** A card that covers the first nine letters of the post it is on. */
export const covering: Instance = { ...dividedWorld, cards: [...dividedWorld.cards, { ...dividedWorld.cards[0]!, key: 'test-cover', covers: () => [{ from: 0, to: 9, words: '#########' }] }] };
export const coveredBy = { plays: [{ play: 'k', card: 'test-cover', at: at('17:00'), by: null, config: {}, state: null, text: null, covered: null }] };
export const PICK_QUOTE = '[quote #1]hello there[/quote] It is not.';
/** What the call's record says of a quote dropped after the second read. */
export const dropped = (trims: readonly { predicate: string }[] | undefined) => (trims ?? []).map((t) => t.predicate).filter((x) => x === 'quoteRead' || x === 'quoteStale' || x === 'quoteFound');
export const GONE: [string, World, World, Instance?][] = [
  ['edited so the words are gone', { reread: { [R1]: { body: 'I take it all back.' } } }, { reread: { [Q1]: { body: 'Goodbye.' } } }],
  ['hidden since', { reread: { [R1]: null } }, { reread: { [Q1]: null } }],
  ['covered by a card since', { reread: { [R1]: coveredBy } }, { reread: { [Q1]: coveredBy } }, covering],
  ['that cannot be read again (the database)', { rereadFails: 'database' }, { rereadFails: 'database' }],
  ['that cannot be read again (the transport)', { rereadFails: 'transport' }, { rereadFails: 'transport' }],
];
/** The run's database, whose writes that hold a quote (or, with `every`, all of them) are refused with `error`. */
export const refusing = (d: ReturnType<typeof fakeDb>, write: string, error: () => DatabaseError, every = false) => {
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
export const deadlock = () => new DatabaseError('deadlock detected', '40P01', 500);
export const SPRING = { id: 'spring-1', kind: 'spring', thread: T2, payload: { card: 'test-snare' } };
export const CARD = { id: 'card-1', kind: 'card', thread: T2 };
export const MORE = { id: 'spring-2', kind: 'spring', thread: T1 };
export const SPRINGS = { sprung: { ...SPRING, struck: CARD }, sprungMore: [MORE] };
export const heard = (id: string) => [
  { topic: `thread:${T1}`, event: 'act', payload: { id, kind: 'post', thread: T1 } },
  { topic: `thread:${T2}`, event: 'act', payload: SPRING }, { topic: `thread:${T2}`, event: 'act', payload: CARD }, { topic: `thread:${T1}`, event: 'act', payload: MORE },
];
