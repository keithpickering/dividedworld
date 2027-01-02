/**
 * The summons run, as a pure module (the summoned staff design; its plan, Task 2): it takes what `runChatter` takes and answers the replies waiting on the personas online whose pace has come due.
 * supabase/functions/summons/index.ts is the thin Edge Function around it; pg_cron's `kayfabb-summons` calls it by the minute, and only where `summons_tick()` says a summons waits. What a turn and a pick both do
 * (the persona's reads, the repair, the quotes, the publishing) is supabase/functions/chatter/core.ts's and is imported from it.
 *
 * A run does, in this order:
 *
 *   1. Nothing at all unless `systemEnabled`.
 *   2. The personas in a session now (`sessions_awake`); with none, the run is done and reads nothing else. Then the season and offices (`pool_context`); with no season, nothing.
 *   3. The characters spent in the last 24 hours (`turn_chars_since`: turns and paid attempts, never a pick) against `pool.charsPerDay`; with none left, nothing.
 *   4. The replies waiting on those personas (`pool_waiting`), of which `dueThreads` keeps the threads due at the run's time (each persona's own pace, else `DEFAULT_PACE`; a failed call waits five minutes), and `planTurns`
 *      those the visit's and the thread's limits allow.
 *   5. `pacer`: one turn after another while anything is left, each charged the size of the prompt it sent (a chat call's system and message, an old voice's frame; each ask a scrub repeats counts again); a turn may overdraw, after which no more starts.
 *      A turn whose visit (its overtime included, as `sessions_awake` ends it) has ended, or has less than a call's room left, is skipped: nothing is asked, recorded or charged, and its replies wait.
 *
 * **The last word.** A chat-voice persona is told when a turn is its last, of the visit or in the thread (`lastWord`, engine/system/last-word.ts), counting the turns this run has already taken in the visit. Only the last turn the run has
 *   planned for a visit is told it is the visit's last, so a persona says goodbye once at most (not at all where that turn is skipped or passes). The old voice is told nothing.
 *
 * **A turn** reads its thread whole through `pool_read` and the reader (`readThread`, under `pool.readMost`; it answers the waiting replies the reader took, newest first, and the rest stay waiting), its record, talking points, memory and notes,
 * makes one light-tier call under the duty `conversation` (a chat call, or a raw completion for the old voice), repairs it as a pick's is (no card, no title), writes it whole with `write_staff_turn` and leaves its note.
 *
 * **A staff turn's ruling** (the staff requests design, Task 4). A chat-voice Boss's or Mod's turn is offered a `request` block (`readRuling`: office, allowance and beat or bank, the thread's board, the group catalog) and repaired with the turn's other bounds.
 *   The repaired ruling travels to the database inside `write_staff_turn` (`in_ruling`), which writes it in the post's own transaction with `rule_request`: there is no moment where the post stands and the ruling is lost, and a turn retried, replayed
 *   or rolled back writes the post and the ruling once or not at all. A ruling the database refuses as bad input is returned beside the post (`refused`), never takes the post back, and is on the turn's `staff_call_records` row (duty `ruling`).
 *   That record is written after the turn: if it is lost, the ruling still stands in `staff_requests` and only the record of what the model said is missing. A request the turn did not rule on waits for a later turn or lapses by the tick. A member's turn is offered none.
 *   A ruling that cannot be offered (a season that is not a number, a read the database cannot answer) costs the turn its ruling only, and `rulingUnoffered` says why.
 *
 * **The pass** (the summoned staff design, section 3). A chat-voice persona with an `ignores` line may pass a summons over: its turn asks `owed_answer` of the characters it answers (one passed over last time is owed an answer,
 *   and is told nothing of it) and, where it also offers a ruling, `open_request` of the posts (a request on record is never passed over). Where the pass is offered the model chooses (`turnChoice`, engine/system/pass.ts;
 *   an answer that also rules on a request is a reply). A pass is written by `pass_summons`, which marks each post `seen` and records the paid call; it writes no post or note and is no turn of the visit (`passed`), and it is
 *   charged and refused as a turn is.
 *
 * **A turn that wrote nothing.** A call that failed, was rejected or was refused writes an attempt (`record_turn_attempt`): a refused one stops the reply waiting, two rejected ones do, and a failed one holds its thread back five minutes. A refusal of
 * `write_staff_turn` after a paid answer is recorded as a rejected attempt while the visit is open, so a run each minute does not pay for it each minute. A ledger row that could not be written, or a database lost after the call, stops the run, after a try at recording the call as failed.
 * **A crash between a turn's call and `write_staff_turn` spends nothing and loses nothing** (the call is a ledger row; the replies are still waiting); **an answer from `write_staff_turn` lost on the way back** is a transport error,
 * which stops the run, and the next run finds the replies answered (`pool_answered`) and writes no second turn: the write is never repeated on a guess (handler.ts).
 *
 * **One run at a time** is the handler's claim on the job (`onlyRun`), which also outlives a dead run by the worker's life.
 *
 * **Time.** Every call has ended by `POOL_DEADLINE_MS`, and no turn begins without room for one (#2610). One left that way, or whose call there was no time to send, writes nothing and counts no attempt: the replies wait for the next run.
 *
 * **Cost does not grow with the instance.** A run reads the awake personas' waiting replies, under `pool_waiting`'s own caps, and each turn's reads are bounded by `pool_read`'s constants (and the reader's `readMost`). Nothing here reads a row per player, character or Act.
 *
 * Nothing private reaches the model: the thread is public play, and the memory and career are a staff character's. Nothing here reads who owns a character, a class or who reacted.
 */
import { writeTokensMost } from '../../../engine/rules/cards.ts';
import { ENGINE_DEFAULT_PRONOUNS, pronounsOr } from '../../../engine/rules/pronouns.ts';
import type { Instance, Persona } from '../../../engine/rules/types.ts';
import {
  STAFF_TURN_PREMISE,
  TURN_PREMISE,
  CHATTER_PASS_RULE,
  CHATTER_RULE,
  CHATTER_TOKENS,
  chatterCompletion,
  answeringNumbers,
  chatterPrompt,
  chatterSchema,
  rulingWords,
  type ChatterAnswer,
  type ChatterRequest,
  type OfferedRuling,
  type RulingFacts,
} from '../../../engine/system/chatter.ts';
import { phaseAt } from '../../../engine/system/phases.ts';
import { sendableMove } from '../../../engine/system/judgment.ts';
import { DUTY_SPECS } from '../../../engine/system/duties.ts';
import type { Models } from '../../../engine/system/model.ts';
import { scrubbedComplete } from '../../../engine/system/scrub.ts';
import { tokenCounter } from '../../../engine/system/tokens.ts';
import { READ_WINDOW } from '../../../engine/system/read.ts';
import { DEFAULT_PACE, dueThreads } from '../../../engine/system/summons.ts';
import { lastWord, type LastWord } from '../../../engine/system/last-word.ts';
import { mayPass, turnChoice } from '../../../engine/system/pass.ts';
import { pacer, planTurns, type AwakeSession, type OpenThread, type PlannedTurn } from '../../../engine/system/turns.ts';
import type { PostingOffice } from '../../../engine/system/pool.ts';
import type { Trim } from '../../../engine/system/validate.ts';
import { DatabaseError, type Db } from '../_shared/rpc.ts';
import { act, sprungLive } from '../_shared/live.ts';
import type { QuotablePost } from '../../../engine/system/quotes.ts';
import { poolBodies, readContext, readOf, type PoolRead } from '../_shared/pool-read.ts';
import { picturesOf } from '../_shared/pictures/words.ts';
import { readModGroups, type Standing } from '../_shared/mod-groups.ts';
import { seeOf } from '../_shared/diary-reads.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import { AnswerRejected, NotSent, OUT_OF_TIME, PromptTooLong, requestRefused, roomForACallIn, SchemaRefused } from '../_shared/models/index.ts';
import {
  OLD_VOICE_POST_TOKENS,
  POOL_DEADLINE_MS,
  bossName,
  clip,
  counted,
  isPosting,
  isRefusal,
  limitsOf,
  namesOf,
  personaReads,
  publishing,
  recordReads,
  repairAnswer,
  repairQuoting,
  said,
  stopsTheRun,
  writeQuoting,
  type Context,
  type Publish,
  type Send,
} from '../chatter/core.ts';

export { POOL_DEADLINE_MS };

const DAY = 86_400_000;

/** What a turn came to. `taken` wrote a post and `passed` marked its posts `seen`, and they wait no more; every other status wrote nothing and its replies wait (`skipped`: the database refused it or it could not be set up). */
export type TurnStatus = 'taken' | 'passed' | 'skipped' | 'rejected' | 'failed';

export interface TurnRecord {
  readonly staff: string;
  readonly thread: string;
  readonly session: number;
  readonly status: TurnStatus;
  /** Why a turn that wrote nothing did not: the predicate that rejected the answer, the database's refusal, the error, or the reason it was skipped. */
  readonly why?: string;
  readonly post?: string;
  /** The replies the turn answered. */
  readonly answers: readonly string[];
  readonly trims: readonly Trim[];
  readonly noteWritten?: boolean;
  /** The characters the turn was charged: the size of the prompt it sent (0 for a turn that sent none, or whose call was not paid). */
  readonly chars?: number;
  /** A staff turn's ruling on a request, as the database wrote it, or why it did not (the post stands either way). */
  readonly ruling?: RulingRecord;
  /** Why a Boss's or Mod's turn was offered no ruling, when it could have been (a season that is not a number, a read the database could not answer); the post is written all the same. */
  readonly rulingUnoffered?: string;
}

/** What became of a ruling: the reply and the ruling the repair settled on, what `rule_request` answered (the move it queued, or why a fulfill became a confer), or the refusal that wrote nothing. */
export interface RulingRecord {
  readonly reply: string;
  readonly ruling: ChatterRequest['ruling'];
  /** `rule_request`'s answer, as `write_staff_turn` returned it: set when the database took the ruling. */
  readonly written?: { readonly ruling: string; readonly move: unknown; readonly existing: boolean; readonly asked?: string; readonly reason?: string };
  /** The database's reason (its code and words) for taking no ruling; the post stands. */
  readonly refused?: string;
  /** Whether the turn's call record was kept (it is only lost to a database error; a transport failure stops the run). */
  readonly recorded: boolean;
}

export type SummonsOutcome =
  | { readonly status: 'off' }
  | { readonly status: 'no season' }
  | {
    readonly status: 'ok';
    /** The run's turns, taken, skipped, rejected and failed. */
    readonly turns: readonly TurnRecord[];
  };

/** What a staff turn is offered to rule on: the repair's facts, the words the prompt carries, the schema's option, and (the Boss's) the phase's numbers `rule_request` needs for its bank. */
interface RulingRead {
  readonly facts: RulingFacts;
  readonly words: string;
  readonly schema: OfferedRuling;
  readonly numbers?: { readonly weeklyMoves: number; readonly bankCap: number };
}

/**
 * What a staff persona's turn needs to rule: its office (the run's `pool_context`), and for a Mod its standing (`mod_standing`: allowance and beat) and group catalog (`readModGroups`, as a judgment reads
 * it), for the Boss its bank now (`bank_now` over the phase's numbers), the kinds its arc holds back (`held_back_kinds` in the open season, where its persona holds any) and the open boards the run read (`pool_context`); and the board the thread is on (`thread_place`), for a `moveThread`. A member, and an office that is not the persona's now, are offered
 * nothing. A read the database cannot answer, or a season that is not a number, costs the turn its ruling only (the post stands, and the answer says why); a transport failure stops the run as everywhere.
 */
async function readRuling(r: TurnRun, { answered: answering, posts }: ReturnType<typeof readOf>): Promise<RulingRead | { readonly unoffered: string } | null> {
  const { db, tuned, persona, planned } = r;
  const settings = tuned.settings;
  if (r.office !== 'boss' && r.office !== 'mod') return null;
  // The persona-level reads are kept for the run; only the thread's board and the replies answered vary per turn. A turn that queues a move drops them (`oneTurn`): the allowance and the bank are spent, so the next turn reads them again.
  const kept = r.readings.get(planned.staff) ?? {};
  r.readings.set(planned.staff, kept);
  try {
    const place = await db.rpc<string | null>('thread_place', { in_thread: planned.thread });
    const threadBoards = new Map<string, string>(place ? [[planned.thread.toLowerCase(), place.toLowerCase()]] : []);
    const daysMost = settings.staffRequests.daysMost;
    if (r.office === 'mod') {
      const standing = kept.standing ?? await db.rpc<Standing>('mod_standing', { staff: planned.staff });
      if (standing.office !== 'mod') return { unoffered: 'the persona holds no Mod office now' };
      kept.standing = standing;
      if (kept.groups === undefined) kept.groups = await readModGroups(db, standing);
      const groups = kept.groups;
      const mod = { allowance: standing.allowance, beat: standing.beat.map((b) => b.id.toLowerCase()), ruleDaysMost: settings.modBots.ruleDaysMost, expiryLeastHours: settings.moveExpiryLeastHours, threadBoards, ...(groups ? { groups: groups.facts } : {}) };
      return {
        facts: { answering, posts, boards: standing.beat, office: 'mod', thread: planned.thread, mod },
        words: rulingWords({ office: 'mod', daysMost, structuralHoldHours: settings.structuralHoldHours, allowance: standing.allowance, beat: standing.beat, ...(groups ? { conferred: groups.conferred } : {}), expiryLeastHours: settings.moveExpiryLeastHours, expiryMostHours: settings.modBots.ruleDaysMost * 24, ...(persona.announcing === undefined ? {} : { announcing: persona.announcing }) }),
        schema: { office: 'mod', answering: answeringNumbers({ answering, posts }), ...(groups ? { conferred: groups.conferred } : {}) },
      };
    }
    if (!r.context.season) return { unoffered: 'the run has no season' };
    // A season that is not a number (phaseAt throws a plain Error for it) is a fact about this ruling and not about the run.
    let phase: ReturnType<typeof phaseAt>;
    try { phase = phaseAt(r.context.season, r.slotAt, settings, persona); } catch (e) { return { unoffered: said(e) }; }
    const { weeklyMoves, bankCap } = phase.numbers;
    const bank = kept.bank ?? Math.floor(Number(await db.rpc<number>('bank_now', { staff: planned.staff, weekly_moves: weeklyMoves, bank_cap: bankCap })));
    kept.bank = bank;
    // A kind the Boss's arc holds back is offered to no request, and one that cannot be checked is not offered either. Asked only for a persona that holds a kind back, of the function the queue itself refuses by:
    // never `meeting_context`, which holds the same and, near a season's end, counts the season's posts (#2941).
    if (persona.holdsBack?.length && !r.held.has(planned.staff)) {
      const season = await db.rpc<number | null>('standings_season', {});
      if (season === null) return { unoffered: 'the run has no season' };
      r.held.set(planned.staff, await db.rpc<string[]>('held_back_kinds', { in_staff: planned.staff, in_season: season }));
    }
    const heldBack = r.held.get(planned.staff);
    const moveExpiryMostDays = Math.min(phase.numbers.moveExpiryMostDays, settings.moveExpiryMostDays);
    const boards = Object.entries(r.context.boards).map(([id, slug]) => ({ id, slug }));
    return {
      facts: { answering, posts, boards: boards.map((b) => ({ id: b.id, name: b.slug })), office: 'boss', thread: planned.thread, boss: { bank, threadBoards, expiryLeastHours: settings.moveExpiryLeastHours, moveExpiryMostDays, structuralHoldHours: settings.structuralHoldHours, heldBack } },
      words: rulingWords({ office: 'boss', heldBack, daysMost, structuralHoldHours: settings.structuralHoldHours, bank, boards, expiryLeastHours: settings.moveExpiryLeastHours, expiryMostHours: moveExpiryMostDays * 24, nameStyleBrief: tuned.system.nameStyleBrief, boardNameMaxLength: settings.boardNameMaxLength, ...(persona.announcing === undefined ? {} : { announcing: persona.announcing }) }),
      schema: { office: 'boss', answering: answeringNumbers({ answering, posts }), heldBack },
      numbers: { weeklyMoves, bankCap },
    };
  } catch (e) {
    if (stopsTheRun(e) || !(e instanceof DatabaseError)) throw e;
    return { unoffered: said(e) };
  }
}

/**
 * Whether the turn is offered a pass (`mayPass`, engine/system/pass.ts). Who is owed an answer is asked only of a persona that could pass, and it is told nothing of it. A turn may be offered a ruling and a pass:
 * nothing tells the code which posts ask for something, so the prompt does (`passWords`), and `turnChoice` reads an answer that does both as a reply. Where a request is already on record the pass is withheld.
 * A read the database cannot answer costs the turn its pass only, as it does a ruling.
 */
async function offersPass(r: TurnRun, read: ReturnType<typeof readOf>, answers: readonly string[], ruling: boolean): Promise<boolean> {
  const { db, persona, planned } = r;
  if (persona.voice === 'oldVoice' || !persona.ignores) return false;
  try {
    const owed = await db.rpc<string[]>('owed_answer', { staff_key: planned.staff, authors: [...new Set(read.posts.filter((p) => answers.includes(p.act)).map((p) => p.author))] });
    const may = (requested: boolean) => mayPass({ ignores: persona.ignores, voice: persona.voice, owed, ruling: requested });
    return may(false) && (!ruling || may(await db.rpc<boolean>('open_request', { answers })));
  } catch (e) {
    if (stopsTheRun(e) || !(e instanceof DatabaseError)) throw e;
    console.warn(`summons: ${planned.staff} is offered no pass in ${planned.thread}: ${said(e)}`);
    return false;
  }
}

/** What `write_staff_turn` answered of the ruling it was handed: `rule_request`'s answer, or the refusal (code and words) that left the post alone. */
interface RulingResult {
  readonly ruling?: { readonly ruling: string; readonly move: unknown; readonly existing: boolean; readonly asked?: string; readonly reason?: string };
  readonly refused?: { readonly code: string; readonly message: string };
}

/** The ruling `write_staff_turn` is handed (`in_ruling`): the repaired request block and, for the Boss, the phase's numbers `rule_request` needs for its bank. Null for a turn that rules on nothing. */
function rulingToWrite(answer: ChatterAnswer, read: RulingRead | null): Record<string, unknown> | null {
  const request = answer.request;
  if (!request || !read) return null;
  return { reply: request.reply, ruling: request.ruling, move: request.move ? sendableMove(request.move) : null, ...(read.numbers ? { weekly_moves: read.numbers.weeklyMoves, bank_cap: read.numbers.bankCap } : {}) };
}

/**
 * After the turn: what the database did with the ruling (written in the post's transaction, see `rulingToWrite`), and the turn's call record (duty `ruling`, keyed by the post) naming the ruling, the move queued or why a fulfill
 * became a confer, a refusal of the ruling, and the request's trims and drops. The record is written after the turn and may be lost to a database error without taking the ruling back. A transport failure or an unwritten ledger stops the run.
 */
async function recordTheRuling(r: TurnRun, post: string, quoting: string, raw: unknown, answer: ChatterAnswer, trims: readonly Trim[], result: RulingResult): Promise<RulingRecord | undefined> {
  const { db, planned } = r;
  const given = typeof raw === 'object' && raw !== null && (raw as Record<string, unknown>)['request'] != null;
  const own = trims.filter((t) => t.path === 'request' || t.path.startsWith('request.'));
  const request = answer.request;
  if (!request && !given && own.length === 0) return undefined;
  const out = result.ruling;
  const written: RulingRecord['written'] = out ? { ruling: out.ruling, move: out.move ?? null, existing: out.existing === true, ...(out.asked ? { asked: out.asked } : {}), ...(out.reason ? { reason: out.reason } : {}) } : undefined;
  const refused = result.refused ? clip(`${result.refused.code}: ${result.refused.message}`, 500) : undefined;
  const dropped = request ? undefined : given ? 'the ruling could not be repaired' : undefined;
  const record = { quoting, ...(request ? { reply: request.reply, ruling: request.ruling } : {}), ...(written ? { written } : {}), ...(refused ? { refused } : {}), ...(dropped ? { dropped } : {}), trims: own };
  let recorded = false;
  let lost = '';
  try {
    await db.rpc('record_staff_call', { cause_act: post, duty: 'ruling', staff: planned.staff, record });
    recorded = true;
  } catch (e) {
    if (stopsTheRun(e) || !(e instanceof DatabaseError)) throw e;
    lost = said(e);
  }
  if (!recorded) console.warn(`summons: the ruling's call record for ${planned.staff} on post ${post} was not written${lost ? `: ${lost}` : ''}`);
  return request ? { reply: request.reply, ruling: request.ruling, ...(written ? { written } : {}), ...(refused ? { refused } : {}), recorded } : undefined;
}

interface TurnsRun {
  /** The run's own clock (`runSummons`'s): the time a talking point's age is counted to. */
  readonly clock: () => number;
  /** Whether the run has room for another call. */
  readonly room: () => boolean;
  readonly db: Db;
  readonly models: Models;
  readonly tuned: Instance;
  readonly context: Context;
  readonly slotAt: number;
  readonly publish: Publish;
}

export async function runSummons(db: Db, models: Models, instance: Instance, slot: string, clock: () => number = Date.now, begun: number = clock(), send: Send = async () => {}): Promise<SummonsOutcome> {
  return publishing(send, 'summons', (publish) => takeTurns(db, models, instance, slot, clock, begun, publish));
}

/** Why a turn is not asked where its visit has no room left for a call. */
const VISIT_ENDS = 'the visit ends before a call could finish';

/**
 * The run's turns, one after another. A turn's size is learned only when its prompt is built, so a turn starts while anything of the last 24 hours' characters is left (`pacer`) and is charged its prompt's size:
 * it may overdraw, and no turn starts after that.
 */
async function takeTurns(db: Db, models: Models, instance: Instance, slot: string, clock: () => number, begun: number, publish: Publish): Promise<SummonsOutcome> {
  const room = () => roomForACallIn(POOL_DEADLINE_MS, clock, begun);
  const slotAt = Date.parse(slot);
  if (Number.isNaN(slotAt)) throw new Error(`summons: slot is not a time: ${JSON.stringify(slot)}`);
  const tuned = await withDatabaseSettings(instance, db);
  const settings = tuned.settings;
  if (!settings.systemEnabled) return { status: 'off' };

  const rules = settings.pool.turns;
  const awake = await db.rpc<AwakeSession[]>('sessions_awake', { at: new Date(slotAt).toISOString() });
  if (awake.length === 0) return { status: 'ok', turns: [] };
  const context = await db.rpc<Context>('pool_context', {});
  if (!context.season) return { status: 'no season' };
  const spent = Number(await db.rpc<number>('turn_chars_since', { since: new Date(slotAt - DAY).toISOString() }));
  const left = settings.pool.charsPerDay - spent;
  if (!(left > 0)) return { status: 'ok', turns: [] };
  const pace = pacer(left);
  const keys = [...new Set(awake.map((a) => a.staff))].sort();
  const open = await db.rpc<OpenThread[]>('pool_waiting', { staff_keys: keys, since: new Date(slotAt - rules.waitHours * 3_600_000).toISOString() });
  const roster = tuned.system.roster;
  const due = dueThreads(open, awake, (key) => roster.find((p) => p.key === key)?.pace ?? DEFAULT_PACE, slotAt);
  const records: TurnRecord[] = [];
  const readings = new Map<string, PersonaReading>();
  const held = new Map<string, readonly string[]>();
  const turns = planTurns(due, awake, rules, slotAt);
  for (const [n, planned] of turns.entries()) {
    if (!pace.mayStart()) break;
    const persona = roster.find((p) => p.key === planned.staff);
    const office = context.offices[planned.staff];
    const base = { staff: planned.staff, thread: planned.thread, session: planned.session, answers: planned.answers, trims: [] as Trim[] };
    if (!persona) { records.push({ ...base, status: 'skipped', why: 'the persona is not in the roster' }); continue; }
    if (!isPosting(office)) { records.push({ ...base, status: 'skipped', why: 'the persona holds no posting office' }); continue; }
    if (!room()) { records.push({ ...base, status: 'skipped', why: OUT_OF_TIME }); continue; }
    const session = awake.find((a) => a.session === planned.session)!;
    const endsAt = Date.parse(session.endsAt);
    // The run takes its turns one after another, so a visit may end before the next: nothing could be written after it, and a call made then would be paid for nothing.
    if (!roomForACallIn(endsAt, clock, 0)) { records.push({ ...base, status: 'skipped', why: VISIT_ENDS }); continue; }
    const taken = records.filter((t) => t.status === 'taken' && t.session === planned.session).length;
    // A persona says goodbye once: a turn with another of its visit still to come is asked only whether it is its thread's last, as if the visit could go on.
    const more = turns.slice(n + 1).some((t) => t.session === planned.session);
    const last = lastWord(planned, more ? { ...session, overtimeLeft: 1 } : session, taken, rules, persona.pace ?? DEFAULT_PACE, clock());
    const turn = await oneTurn({ db, models, tuned, context, slotAt, clock, room, publish, persona, office: office as PostingOffice, planned, endsAt, last, readings, held });
    records.push(turn);
    pace.charge(turn.chars ?? 0);
  }
  return { status: 'ok', turns: records };
}

interface TurnRun extends TurnsRun {
  readonly persona: Persona;
  readonly office: PostingOffice;
  readonly planned: PlannedTurn;
  /** When the visit the turn is written in ends (epoch milliseconds, `sessions_awake`'s `endsAt`). */
  readonly endsAt: number;
  /** Whether the turn is the persona's last, of its visit or in this thread (`lastWord`); null for every other. */
  readonly last: LastWord | null;
  /** What a persona's ruling reads of itself, kept for the run (see `readRuling`). */
  readonly readings: Map<string, PersonaReading>;
  /** The kinds a Boss's arc holds back, by the Boss, kept for the whole run: no grant unlocks one. */
  readonly held: Map<string, readonly string[]>;
}

/** The persona-level reads of a ruling (standing and groups for a Mod, the bank for the Boss), read once per persona per run and dropped after a turn that queued a move (which spends the allowance or the bank). */
interface PersonaReading {
  standing?: Standing;
  groups?: Awaited<ReturnType<typeof readModGroups>>;
  bank?: number;
}

/** One turn, from its reads to its note. Never throws except for a run-stopping error. A write that was refused spends nothing and its replies wait; a call that failed, was rejected or was refused writes an attempt (below), which decides whether its replies wait. */
async function oneTurn(r: TurnRun): Promise<TurnRecord> {
  const { db, tuned, persona, planned } = r;
  const now = r.clock();
  const settings = tuned.settings;
  const base = { staff: planned.staff, thread: planned.thread, session: planned.session };
  const skip = (why: string, answers: readonly string[] = planned.answers): TurnRecord => ({ ...base, status: 'skipped', why, answers, trims: [] });
  const sender = counted(r.models);
  // What the turn answers, as far as it is known, and whether its post is written or its attempt was sent: what a run stopped in the middle of it says of it (the last catch).
  let answering = planned.answers;
  let settled = false;
  const attempt = (outcome: 'refused' | 'rejected' | 'failed', paid: boolean, answers: readonly string[], chars: number): Promise<unknown> => {
    settled = true;
    return db.rpc('record_turn_attempt', { staff_key: planned.staff, in_session: planned.session, in_thread: planned.thread, answers, outcome, paid, in_chars: chars });
  };
  // A turn that wrote nothing and was not skipped writes its attempt (record_turn_attempt, 0419), so the next run knows why: a refused reply stops waiting at once, a rejected one after two, a failed one keeps waiting,
  // and a paid call is spent against the day's characters: the size of the prompt it sent. A call that was not paid sent nothing the provider answered, and spends nothing.
  // If the attempt itself cannot be written the record still returns, and says so; only a run-stopping error is thrown.
  const fail = async (outcome: 'refused' | 'rejected' | 'failed', paid: boolean, why: string, answers: readonly string[], trims: readonly Trim[], charged?: number): Promise<TurnRecord> => {
    const status = outcome === 'failed' ? 'failed' : 'rejected';
    // An unpaid failure still charges the asks that were answered before it (a scrub's first ask, then a transport failure on its second); a prompt never sent or never answered charges nothing.
    const chars = charged ?? (paid ? sender.sent() : sender.answered());
    try {
      await attempt(outcome, paid, answers, chars);
      return { ...base, status, why, answers, trims, chars };
    } catch (e) {
      if (stopsTheRun(e)) throw e;
      if (e instanceof DatabaseError) return { ...base, status, why: `${why} (attempt not recorded: ${said(e)})`, answers, trims, chars };
      throw e;
    }
  };
  try {
    const instanceSet = pronounsOr(settings.pronouns, ENGINE_DEFAULT_PRONOUNS);
    // One read of the thread for the persona: the opener, the newest window, the replies it answers (`named`), its own posts and what replies to them, whole (pool_read). The reader chooses from it.
    const [pooled, extra, reads] = await Promise.all([
      db.rpc<PoolRead>('pool_read', { in_thread: planned.thread, staff_key: planned.staff, named: planned.answers, window: READ_WINDOW }),
      recordReads(db, persona, tuned.system.roster, planned.thread, new Date(now).toISOString(), bossName(tuned, r.context.boss)),
      personaReads(db, settings, planned.staff, now),
    ]);
    // A turn answers the replies the reader took, newest first while they fit `readMost` (the newest is always taken); a reply it did not take is not named, and stays waiting. A reply that cannot be read is not answered either
    // (the database would find it no longer waiting).
    const pictures = await picturesOf(db, poolBodies(pooled));
    const read = readOf(pooled, instanceSet, planned.answers, settings.pool.readMost, { ...readContext(tuned, now), pictures });
    const answers = read.answered;
    if (answers.length === 0) return skip('none of the waiting replies can be read');
    answering = answers;
    const quoting = answers.at(-1)!;
    const limits = limitsOf(settings);
    const { career, memory, notes, faces, diary, looseEnds } = reads;
    // A staff persona's turn may rule on a request among the replies it answers (a chat voice: the old voice writes words only); a member's, and a pick's, never.
    const offered = persona.voice === 'oldVoice' ? null : await readRuling(r, read);
    const ruling = offered && !('unoffered' in offered) ? offered : null;
    // Where a Boss's or a Mod's ruling could not be read it is not told what a request is, so it might pass one over: it is offered no pass.
    const passOffered = !(offered && 'unoffered' in offered) && await offersPass(r, read, answers, ruling !== null);

    let raw: unknown;
    try {
      if (persona.voice === 'oldVoice') {
        const maxTokens = Math.min(OLD_VOICE_POST_TOKENS, writeTokensMost(settings));
        const frame = chatterCompletion({ name: persona.name, key: persona.key, boss: r.office === 'boss', ...(extra.record.plot ? { plot: extra.record.plot } : {}), title: pooled.title, read, limits, fit: { budget: settings.oldVoiceWindow - maxTokens, count: tokenCounter(settings.oldVoiceTokenizer) } });
        const out = await scrubbedComplete(sender.models, {
          duty: 'conversation', staff: planned.staff, prompt: frame.prompt, temperature: 0.9, topP: 0.95, stop: frame.stop, maxTokens, maxChars: settings.postMaxLength,
        }, tuned.system.scrubWords);
        raw = { words: out.value };
      } else {
        const frame = chatterPrompt({
          premise: ruling ? STAFF_TURN_PREMISE : TURN_PREMISE, persona, callerKey: persona.key, office: r.office, offices: tuned.system.offices, realWorld: tuned.system.realWorld, pronouns: pronounsOr(persona.pronouns, instanceSet), career, memory, notes, diary, looseEnds, takesACard: persona.takesACard, see: { ...seeOf(tuned, now), pictures: reads.pictures }, title: pooled.title, read,
          trigger: 'answered', record: extra.record, points: extra.points, now,
          // A turn offers no card: the ceiling counts characters and nothing else.
          offeredCards: [], startThread: false, limits, names: namesOf(faces, instanceSet), ...(persona.length ? { length: persona.length } : {}), ...(ruling ? { ruling: ruling.words } : {}), ...(r.last ? { last: r.last } : {}), ...(passOffered ? { ignores: persona.ignores } : {}),
        });
        const out = await sender.models.chat({
          duty: 'conversation', tier: DUTY_SPECS.conversation.tier, staff: planned.staff, system: frame.system, messages: [{ role: 'user', content: frame.message }],
          schema: chatterSchema({ askedTitle: false, offered: [], mayPass: passOffered, ...(ruling ? { ruling: ruling.schema } : {}) }), rules: passOffered ? CHATTER_PASS_RULE : CHATTER_RULE, maxTokens: CHATTER_TOKENS,
        });
        raw = out.value;
      }
    } catch (e) {
      if (stopsTheRun(e)) throw e;
      // Nothing was asked: no attempt to count. (A scrub's second ask not sent follows a paid first, which the failure below charges.)
      if (e instanceof NotSent && sender.answered() === 0) return skip(OUT_OF_TIME);
      // A refusal is the provider's answer and is paid; a schema it would refuse or a prompt too long was never sent, and a request the provider turned away (`refused:<status>`) was never answered; any
      // other AnswerRejected (not JSON, cut off) got an answer and is paid; a transport failure that outlived its retries got none. There is no fallback to the old voice for a refusal.
      if (e instanceof AnswerRejected) {
        const unanswered = e instanceof SchemaRefused || e instanceof PromptTooLong || requestRefused(e);
        return fail(e.predicate === 'refusal' ? 'refused' : 'rejected', !unanswered || sender.answered() > 0, said(e), answers, [], unanswered ? sender.answered() : undefined);
      }
      // A transport failure sent an ask nobody answered: the attempt is paid if an earlier ask was, and charged only those.
      return fail('failed', sender.answered() > 0, said(e), answers, [], sender.answered());
    }

    // A write the database did not take, a turn's or a pass's. The call was paid though nothing was written. It is recorded as a rejected attempt, so a second ends the replies' wait and a run each minute does not pay for them each minute.
    // A visit that has closed takes no more turns, so nothing is recorded; where the replies no longer wait, the database takes no attempt, and the turn is skipped with the write's reason.
    const notWritten = async (e: unknown, trims: readonly Trim[]): Promise<TurnRecord> => {
      if (stopsTheRun(e)) throw e;
      if (isRefusal(e) && e.hint === 'kayfabb.refusal') {
        const refused: TurnRecord = { ...base, status: 'skipped', why: e.reason, answers, trims, chars: sender.sent() };
        if (r.clock() >= r.endsAt) return refused;
        try {
          await attempt('rejected', true, answers, sender.sent());
        } catch (lost) {
          if (stopsTheRun(lost) || !(lost instanceof DatabaseError)) throw lost;
          if (!isRefusal(lost)) return { ...refused, why: `${e.reason} (attempt not recorded: ${said(lost)})` };
        }
        return refused;
      }
      return fail('failed', true, said(e), answers, trims);
    };

    // A pass is read before the words are repaired: it has none to repair.
    if (turnChoice(raw, passOffered) === 'pass') {
      try {
        const seen = await db.rpc<Record<string, unknown>[]>('pass_summons', { staff_key: planned.staff, in_session: planned.session, in_thread: planned.thread, answers, in_chars: sender.sent() });
        settled = true;
        r.publish(seen.flatMap(act));
        return { ...base, status: 'passed', answers, trims: [], chars: sender.sent() };
      } catch (e) {
        return await notWritten(e, []);
      }
    }

    const repair = (quotable?: readonly QuotablePost[]) => repairAnswer(raw, settings, false, [], ruling?.facts, persona.length?.most, quotable);
    // The old voice is shown no number to quote by.
    const repaired = persona.voice === 'oldVoice' ? repair() : await repairQuoting({ db, tuned, thread: planned.thread, staff: planned.staff, instanceSet, shown: read.posts, pictures, clock: r.clock, repair });
    if (!repaired.ok) return fail('rejected', true, repaired.why, answers, repaired.trims);
    const { answer, trims } = repaired;

    // The turn, whole: the post, the turn's row and each reply's answered row, in one transaction. A refusal writes nothing; the replies wait.
    let post: string;
    let result: RulingResult = {};
    try {
      const inRuling = rulingToWrite(answer, ruling);
      const written = await writeQuoting(repaired, (body) => db.rpc<{ turn: number; post: { id: string } & Record<string, unknown> } & RulingResult>('write_staff_turn', {
        staff_key: planned.staff, in_session: planned.session, in_thread: planned.thread, quoting, answers, body, in_chars: sender.sent(), ...(inRuling ? { in_ruling: inRuling } : {}),
      }));
      post = written.post.id;
      settled = true;
      r.publish(sprungLive(written.post));
      result = { ...(written.ruling ? { ruling: written.ruling } : {}), ...(written.refused ? { refused: written.refused } : {}) };
    } catch (e) {
      return await notWritten(e, trims);
    }

    // From here the turn is written: a failed note loses nothing and writes nothing twice.
    let noteWritten = false;
    if (answer.note) {
      try {
        await db.rpc('write_staff_note', { staff_key: planned.staff, post, body: answer.note });
        noteWritten = true;
      } catch (e) {
        if (stopsTheRun(e)) throw e;
      }
    }
    // The ruling was written with the post; what remains is its call record, and the post stands whatever becomes of that.
    // A ruling that queued a move spent the allowance or the bank: what was kept of them is read again by the next turn.
    if ((result.ruling?.move as { queued?: boolean } | null | undefined)?.queued) r.readings.delete(planned.staff);
    const ruled = ruling ? await recordTheRuling(r, post, quoting, raw, answer, trims, result) : undefined;
    return { ...base, status: 'taken', post, answers, trims, noteWritten, chars: sender.sent(), ...(ruled ? { ruling: ruled } : {}), ...(offered && 'unoffered' in offered ? { rulingUnoffered: offered.unoffered } : {}) };
  } catch (e) {
    if (stopsTheRun(e)) {
      // A call was made, and its ledger row or its post could not be written: the run stops, having first tried to say the call failed, so the next minute waits its five minutes instead of paying again.
      // Where the post was written after all and only its answer was lost, the replies no longer wait and the database takes no attempt.
      if (sender.sent() > 0 && !settled) {
        await attempt('failed', true, answering, sender.sent())
          .catch((lost: unknown) => console.warn(`summons: the failed attempt of ${planned.staff} in ${planned.thread} was not recorded: ${said(lost)}`));
      }
      throw e;
    }
    if (e instanceof DatabaseError) return fail('failed', sender.answered() > 0, said(e), planned.answers, []);
    throw e;
  }
}
