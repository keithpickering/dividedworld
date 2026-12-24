/**
 * The Mod Bots' filing run, as a pure module (the Mod Bots design, sections 2 and 6; its plan, Task 7): it takes a `Db`, the `Models`, the instance, the minute the
 * schedule fired for and a clock, and files the visits that are due. supabase/functions/staff/index.ts is the thin Edge Function around it; this file is what Node tests
 * (core.test.ts) and Deno both run. The engine's side of the call (the prompt, the shape of the answer, the repair of a line and of the Mod's one move) is
 * engine/system/judgment.ts; this file moves data between the database, the model and it.
 *
 *   1. Nothing at all unless `systemEnabled`.
 *   2. The visits due and still open (`filings_due`: their end is past, and the tick has not failed to file them), oldest first, at most `FILINGS_PER_RUN`.
 *   3. For each, the beat Mod's call (`mod_standing`, its career, memory and notes, the thread, the rules in force), duty `filing`, with `staff` set, so every call is a
 *      ledger row (models(), "Cost is a column"). A chat persona is asked once, in structure, for its line and its one optional move. A persona on the old voice writes its
 *      line in raw completion, and its move in a second, chat call only when it has an allowance.
 *   4. The answer is repaired (repairFiling): the line cut to 280, the move held to the Mod's office, every trim and every drop named on the filing's record.
 *   5. The Mod's move, if it still stands, is queued as the Mod's (`apply_mod_move`, caused by the visit), then the visit is filed (`file_visit`) with the line.
 *
 * **The stock line is the way out of every failure.** A visit whose call failed, was rejected, was over the day's count (`modBots.filingLinesPerDay`, counted from the
 * ledger's filing calls today, `filing_calls_today`, and up as this run calls), whose Mod has left the staff or is not in the roster, is filed with no line, and the
 * database says its stock line (`visitFiled`). The tick files every visit `filingGraceMinutes` past its end whatever this run does, so nothing waits on a model.
 *
 * **Races.** The run files nothing before the visit's end (the database's list is held to `ends_at <= now()`, and the run checks it again against its own clock), so the
 * tick's grace gives the cron the first chance and the run is the model-voiced one. Both can still file the same visit: `file_visit` is idempotent, and the run says
 * `already` when the tick got there first. A crash between the move and the filing leaves the visit open: the next run asks again, and `apply_mod_move` finds the move by
 * its cause (the visit) and queues nothing a second time, so the allowance is spent once. That is why the move goes first: a crash after the filing could lose the
 * move, and a crash after the move can only repeat a call. Two runs overlapping cost a second model call, never a second effect; the run stops starting visits when
 * `RUN_BUDGET_MS` has no room for another call, well inside the function's time, so a run does not outlive the next one.
 *
 * **Failures** ("Three unrelated timeouts are not a poison pill"). A model's transport failure is retried on the request itself, inside models(); this file never
 * retries a call. A call that failed or was rejected files the stock line. A database error on one visit is recorded and the run goes on to the next (the visit stays
 * open for the next run, or the tick); a ledger row that could not be written, or a transport failure to the database, stops the run: an unrecorded call is not trusted.
 *
 * **Where the trims and the drops go.** The call's ledger row holds the model layer's result; `record_staff_call` keeps the repair's, one record per billed call, in `staff_call_records`. The trims `repairFiling` makes (a line cut, an expiry clamped, a why
 * cut) and what it drops (a move off the beat or with no allowance, a line that was blank) are on the filing's record in the result and in the function's console.warn
 * (index.ts); what the database refused is `move.reason` there. `apply_mod_move` returns its own clamp.
 *
 * Nothing private reaches the model: the visit, the post, the thread and the rules are public play, the board's premise and the Boss's order are the game's, and the
 * memory, career and notes are a staff character's. The run reads no owner, class or reactor.
 *
 * **Cost does not grow with the instance.** One light-tier call per visit (two for an old voice with something to spend), at most `FILINGS_PER_RUN` visits, at most
 * `filingLinesPerDay` calls a day. A Mod's standing, career, memory and notes are read once for all its visits in a run, and a board's rules once.
 */
import { ENGINE_DEFAULT_PRONOUNS, pronounsOr, taggedName, type PronounSet } from '../../../engine/rules/pronouns.ts';
import { writeTokensMost } from '../../../engine/rules/cards.ts';
import type { Instance, Persona } from '../../../engine/rules/types.ts';
import { tokenCounter } from '../../../engine/system/tokens.ts';
import type { Career } from '../../../engine/system/career.ts';
import { DUTY_SPECS } from '../../../engine/system/duties.ts';
import {
  outcomePostMost,
  FILING_RULE,
  MOD_MOVE_RULE,
  filingCompletion,
  filingPrompt,
  repairFiling,
  repairMoveAnswer,
  sendableMove,
  type Dropped,
  type FilingInput,
  type ModMove,
  type ModMoveContext,
  type RuleLine,
} from '../../../engine/system/judgment.ts';
import type { Memory } from '../../../engine/system/memory.ts';
import type { DiaryRead, SeeOptions } from '../../../engine/system/recap.ts';
import { diaryCharacters, readDiary, readNotes, seeOf } from '../_shared/diary-reads.ts';
import type { Models } from '../../../engine/system/model.ts';
import { READ_WINDOW, type ThreadReadResult } from '../../../engine/system/read.ts';
import type { Trim } from '../../../engine/system/validate.ts';
import { DatabaseError, TransportError, type Db } from '../_shared/rpc.ts';
import { readContext, readOf, type PoolRead, type ReadContext } from '../_shared/pool-read.ts';
import { readModGroups, type ModGroups, type Standing } from '../_shared/mod-groups.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import { AnswerRejected, LEAST_ATTEMPT_MS, LedgerWriteFailed, NotSent } from '../_shared/models/index.ts';

/** The most visits one run files. A busy instance's rest is the next run's (every five minutes), or the tick's. */
export const FILINGS_PER_RUN = 20;

/** A report with no verdict this many minutes after it was paid is refunded by the run (the report function refunds its own failures at once; this is for one that died). */
export const STALE_REPORT_MINUTES = 10;
export const STALE_REPORTS_PER_RUN = 100;

/** The most tokens an old voice's one line may take (a ban's entry), before the window's own bound (`writeTokensMost`). */
export const OLD_VOICE_LINE_TOKENS = 160;
/** The most tokens an old voice's post may take (a filing line and a concession are posts), before the window's own bound: the chatter's post bound. */
export const OLD_VOICE_POST_TOKENS = 400;
/** An appeal is paid before it is judged, as a report is: one with no ruling this many minutes after it was paid is refunded by the run. */
export const STALE_APPEAL_MINUTES = 10;
export const STALE_APPEALS_PER_RUN = 100;

/**
 * The run's time for model calls, counted from the handler's start: every call, retries and waits included, has ended by then (`ModelOptions.deadline`, set in handler.ts). The rest of the function's 150 seconds is kept
 * for what must follow a call cut off there: its ledger row and its item's own writes, then the later jobs' database work.
 */
export const RUN_BUDGET_MS = 100_000;

/** What must be left of `RUN_BUDGET_MS` to begin an item that asks a model: the shortest attempt, and 5 seconds for the item's reads before it. */
export const CALL_ROOM_MS = LEAST_ATTEMPT_MS + 5_000;

/** Whether the run has room to begin another item that asks a model. With none the item is left as it is, due again at the next run. */
export const roomForACall = (clock: () => number, started: number): boolean => clock() - started <= RUN_BUDGET_MS - CALL_ROOM_MS;

/** What a record says of an item left for want of time. */
export const OUT_OF_TIME = 'the run\'s time was spent';

interface Charge { readonly rule?: string; readonly rule_number?: number | null; readonly board?: string; readonly band: string; readonly cause: string; readonly about_act?: string }

interface DueVisit {
  readonly visit: string;
  readonly post: string;
  readonly thread: string;
  readonly staff: string;
  readonly ends_at: string;
  readonly board: { readonly id: string; readonly name: string; readonly premise: string };
  readonly charges: readonly Charge[];
}

/** The instance's default set (`Settings.pronouns`), else the engine's it-set: what a character with no profile row is written with. */
export const instanceSet = (settings: { readonly pronouns?: PronounSet }): PronounSet => pronounsOr(settings.pronouns, ENGINE_DEFAULT_PRONOUNS);

/**
 * What a judge reads of a thread: one `pool_read` for the Mod (`staff`) with the judged post named, then the reader with the judged post as its must tier. `judged` says whether the judged post was
 * read: a ruling is never made on a post the model did not see, so a caller that needs it (every filing, report and appeal of a post) stops when it is false. `title` is the thread's.
 */
export async function judgedRead(db: Db, settings: Instance['settings'], thread: string, staff: string, judged: string, ctx: ReadContext): Promise<{ readonly title: string; readonly read: ThreadReadResult; readonly judged: boolean }> {
  const pooled = await db.rpc<PoolRead>('pool_read', { in_thread: thread, staff_key: staff, named: [judged], window: READ_WINDOW });
  const read = readOf(pooled, instanceSet(settings), [judged], settings.pool.readMost, ctx);
  return { title: pooled.title, read, judged: read.answered.length > 0 };
}

/** One character's pronouns, from `character_faces` (a report's reporter, an appeal's appellant), else the fallback. */
export async function pronounsOfCharacter(db: Db, id: string, fallback: PronounSet): Promise<PronounSet> {
  const faces = await db.rpc<Record<string, { name: string; pronouns: PronounSet | null }>>('character_faces', { ids: [id] });
  return pronounsOr(faces[id]?.pronouns, fallback);
}

/** What a filing came to. `filed` and `already` ended the visit (this run, or the tick before it); every other status left it open. */
export type FilingStatus = 'filed' | 'already' | 'failed' | 'early' | 'late';

export interface FilingRecord {
  readonly visit: string;
  readonly staff: string;
  readonly status: FilingStatus;
  /** Whose words the filed line is: the model's, or the database's stock line. */
  readonly line: 'model' | 'stock';
  /** Why the stock line stands, or why a visit was left open. */
  readonly why?: string;
  /** Every bound the answer was trimmed to. */
  readonly trims: readonly Trim[];
  /** Everything the repair dropped, each with the predicate that failed. */
  readonly dropped: readonly Dropped[];
  /** What `apply_mod_move` said: queued, an earlier move of this cause found, or the database's reason it queued none. */
  readonly move?: { readonly move: number | null; readonly queued: boolean; readonly existing?: boolean; readonly reason?: string; readonly trimmed?: unknown };
  /** The model calls this filing made. */
  readonly calls: number;
}

export type StaffOutcome =
  | { readonly status: 'off' }
  | { readonly status: 'ok'; readonly due: number; readonly filings: readonly FilingRecord[] };

export const clip = (s: string, n: number): string => (s.length <= n ? s : s.slice(0, n));
export const said = (e: unknown): string => clip(e instanceof Error ? e.message : String(e), 500);

/** Errors that are facts about the ledger or the transport to the database, not about one visit: thrown, stopping the run. */
export const stopsTheRun = (e: unknown): boolean => e instanceof LedgerWriteFailed || e instanceof TransportError;

/** Errors a call's own catch hands on, since they are no failed call: one that stops the run, and a call never sent for want of time (`NotSent`), whose item is left as it is. */
export const notTheCalls = (e: unknown): boolean => stopsTheRun(e) || e instanceof NotSent;

/** What a Mod is read for once in a run: its standing, career, memory, diary, notes and the names its memory and diary mention. */
export interface Known {
  readonly persona: Persona | undefined;
  readonly standing: Standing | null;
  readonly career: Career | null;
  readonly memory: Memory | null;
  /** The notes it wrote since its last recap. */
  readonly notes: readonly string[];
  /** What its prompts read of its diary: the entries, the loose ends, `takesACard` and how the board's Acts are shown (empty for a persona with no row). */
  readonly read: DiaryRead;
  /** The names its memory and diary mention, each with its pronouns beside it (`Gloomba (she/her)`). */
  readonly names: Readonly<Record<string, string>>;
  /** The Mod's own pronouns: its persona file's, else `Settings.pronouns`, else the engine's it-set. */
  readonly pronouns: PronounSet;
}

/**
 * Everything a Mod's judgment is told about the Mod, read once: its persona from the roster, its standing (`mod_standing`), and, when it is a Mod now, its career,
 * memory, diary, loose ends, the notes since its last recap and the names its memory and diary mention. Public play and the staff character's own record; never an owner. Shared by the filing run, the report and the appeal (which a Boss
 * may hear: it asks for `['mod', 'boss']`). `see` says how the board's Acts are shown, and its `now` is when the diary is read as of.
 */
export async function learnMod(db: Db, roster: readonly Persona[], settings: Pick<Instance['settings'], 'pool' | 'recap'> & { readonly pronouns?: PronounSet }, staff: string, see: SeeOptions, offices: readonly string[] = ['mod']): Promise<Known> {
  const persona = roster.find((p) => p.key === staff);
  const fallback = instanceSet(settings);
  const own = pronounsOr(persona?.pronouns, fallback);
  const bare: DiaryRead = { diary: [], looseEnds: [], takesACard: persona?.takesACard ?? '', see };
  if (!persona) return { persona, standing: null, career: null, memory: null, notes: [], read: bare, names: {}, pronouns: own };
  const standing = await db.rpc<Standing>('mod_standing', { staff });
  if (standing.office === null || !offices.includes(standing.office)) return { persona, standing, career: null, memory: null, notes: [], read: bare, names: {}, pronouns: own };
  const [career, memory, reads] = await Promise.all([
    db.rpc<Career>('staff_career', { of_staff: staff }),
    db.rpc<Memory | null>('staff_memory_latest', { staff }),
    readDiary(db, settings, staff, see.now),
  ]);
  const notes = await readNotes(db, settings, staff, reads.since);
  const mentioned = [...new Set([...(memory ? [...memory.opinions.map((o) => o.character), ...memory.grudges.map((g) => g.character)] : []), ...diaryCharacters(reads.diary)])];
  const faces = mentioned.length ? await db.rpc<Record<string, { name: string; pronouns: PronounSet | null }>>('character_faces', { ids: mentioned }) : {};
  const names = Object.fromEntries(Object.entries(faces).map(([id, f]) => [id, taggedName(f.name.slice(0, 60), pronounsOr(f.pronouns, fallback))]));
  return { persona, standing, career, memory, notes, read: { diary: reads.diary, looseEnds: reads.looseEnds, takesACard: persona.takesACard, see }, names, pronouns: own };
}

/** `started` is when the whole invocation began, so every job counts the same time. */
export async function runFilings(db: Db, models: Models, instance: Instance, slot: string, clock: () => number = Date.now, started: number = clock()): Promise<StaffOutcome> {
  if (Number.isNaN(Date.parse(slot))) throw new Error(`staff: slot is not a time: ${JSON.stringify(slot)}`);
  const tuned = await withDatabaseSettings(instance, db);
  const settings = tuned.settings;
  // A report is paid before it is judged (the Mod Bots design, section 7): one whose judgment never came back (the function died between the two) is refunded, so a
  // player is never out of pocket for it. It is a refund and no model call, so it runs whether The System is on or off, and a failure of it costs the filings nothing.
  try {
    await db.rpc('refund_stale_reports', { minutes: STALE_REPORT_MINUTES, most: STALE_REPORTS_PER_RUN });
  } catch (e) {
    if (stopsTheRun(e) || !(e instanceof DatabaseError)) throw e;
    console.warn('the stale reports were not refunded this run', said(e));
  }
  // The same for an appeal (the Mod Bots design, section 7): paid before it is judged, and refunded when no ruling came.
  try {
    await db.rpc('refund_stale_appeals', { minutes: STALE_APPEAL_MINUTES, most: STALE_APPEALS_PER_RUN });
  } catch (e) {
    if (stopsTheRun(e) || !(e instanceof DatabaseError)) throw e;
    console.warn('the stale appeals were not refunded this run', said(e));
  }
  if (!settings.systemEnabled) return { status: 'off' };

  const visits = await db.rpc<DueVisit[]>('filings_due', { most: FILINGS_PER_RUN });
  const records: FilingRecord[] = [];
  if (visits.length === 0) return { status: 'ok', due: 0, filings: records };

  // The day's count of filing calls, and up as this run calls: every call is a ledger row, so the count is the spend.
  let used = await db.rpc<number>('filing_calls_today', {});
  const most = settings.modBots.filingLinesPerDay;
  const roster = tuned.system.roster;
  const known = new Map<string, Known>();
  const rulesOf = new Map<string, readonly RuleLine[]>();
  // The groups a Mod may confer, read once per Mod per run and read again after any move is queued (a queued move holds its character against every Mod).
  const groupsOf = new Map<string, ModGroups | null>();

  const learn = async (staff: string): Promise<Known> => {
    const have = known.get(staff);
    if (have) return have;
    const full = await learnMod(db, roster, settings, staff, seeOf(tuned, clock()));
    known.set(staff, full);
    return full;
  };

  for (const v of visits) {
    if (!roomForACall(clock, started)) { records.push(late(v)); continue; }
    if (Date.parse(v.ends_at) > clock()) { records.push(left(v, 'early', 'its end has not come')); continue; }
    try {
      records.push(await oneFiling(v));
    } catch (e) {
      if (stopsTheRun(e)) throw e;
      if (e instanceof NotSent) { records.push(late(v)); continue; }
      if (e instanceof DatabaseError) { records.push(left(v, 'failed', said(e))); continue; }
      throw e;
    }
  }
  return { status: 'ok', due: visits.length, filings: records };

  /** One visit, from its inputs to its filing. Throws only a run-stopping error or a database error, which the caller records. */
  async function oneFiling(v: DueVisit): Promise<FilingRecord> {
    const mod = await learn(v.staff);
    const trims: Trim[] = [];
    const dropped: Dropped[] = [];
    let calls = 0;
    let line: string | null = null;
    let why: string | undefined;
    let move: ModMove | null = null;

    // Who may be asked: a persona in the roster that is a Mod now, and only while the day's count has room.
    if (!mod.persona) why = 'the persona is not in the roster';
    else if (mod.standing?.office !== 'mod') why = 'the persona is not a Mod now';
    else if (used >= most) why = 'the day\'s filingLinesPerDay is spent';

    if (!why && mod.persona && mod.standing) {
      const persona = mod.persona;
      const standing = mod.standing;
      const rules = rulesOf.get(v.board.id) ?? await db.rpc<RuleLine[]>('rules_in_force', { board: v.board.id });
      rulesOf.set(v.board.id, rules);
      const heard = await judgedRead(db, settings, v.thread, v.staff, v.post, readContext(tuned, clock()));
      // A post the read does not hold (hidden since the visit, or gone) is not ruled on: the visit is filed with its stock line, as a failed call is.
      if (!heard.judged) why = 'the post inspected cannot be read';
      const charges = v.charges.map((c) => ({ rule: c.rule ?? 'a breach of the rules', band: c.band, cause: c.cause }));
      let groups = groupsOf.get(v.staff);
      if (groups === undefined) {
        groups = await readModGroups(db, standing);
        groupsOf.set(v.staff, groups);
      }
      const moveContext = (): ModMoveContext => ({
        allowance: standing.allowance, beat: standing.beat.map((b) => b.id), ruleDaysMost: settings.modBots.ruleDaysMost, expiryLeastHours: settings.moveExpiryLeastHours,
        threadBoards: new Map([[v.thread.toLowerCase(), v.board.id.toLowerCase()]]), here: v.thread,
        ...(groups ? { groups: groups.facts } : {}),
      });
      const input = (): FilingInput => ({
        persona, office: 'mod', offices: tuned.system.offices, pronouns: mod.pronouns, order: standing.order, career: mod.career!, memory: mod.memory, notes: mod.notes, ...mod.read, rules, allowance: standing.allowance, beat: standing.beat,
        ruleDaysMost: settings.modBots.ruleDaysMost, expiryLeastHours: settings.moveExpiryLeastHours, names: (id) => mod.names[id] ?? 'a character',
        ...(groups ? { conferred: groups.conferred } : {}),
        board: v.board, thread: v.thread, title: heard.title, read: heard.read, charges,
        limits: { titleMaxLength: settings.titleMaxLength, postMaxLength: settings.postMaxLength },
      });

      // The call. A transport failure was retried inside models(); what comes back is an answer, a rejection, or a failure. None is made for a post that was not read.
      if (!why) try {
        if (persona.voice === 'oldVoice') {
          // The window's room for the line, then the prompt fitted to what is left (design section 3); a prompt that still does not fit is refused by `models.complete` as a rejection, and the filing takes its stock line.
          const maxTokens = Math.min(OLD_VOICE_POST_TOKENS, writeTokensMost(settings));
          const frame = filingCompletion({ name: persona.name, board: v.board.name, title: heard.title, read: heard.read, charges, limits: input().limits, fit: { budget: settings.oldVoiceWindow - maxTokens, count: tokenCounter(settings.oldVoiceTokenizer) } });
          used++; calls++;
          const out = await models.complete({ duty: 'filing', staff: v.staff, prompt: frame.prompt, temperature: 0.9, topP: 0.95, stop: frame.stop, maxTokens, maxChars: outcomePostMost(settings.postMaxLength) });
          const repaired = repairFiling({ words: out.value }, moveContext(), settings.postMaxLength);
          line = repaired.line;
          trims.push(...repaired.trims);
          dropped.push(...repaired.dropped);
        } else {
          const frame = filingPrompt(input());
          used++; calls++;
          const out = await models.chat({
            duty: 'filing', tier: DUTY_SPECS.filing.tier, staff: v.staff, system: frame.system, messages: [{ role: 'user', content: frame.message }],
            schema: frame.schema, rules: FILING_RULE, maxTokens: 1_000,
          });
          const repaired = repairFiling(out.value, moveContext(), settings.postMaxLength);
          line = repaired.line;
          move = repaired.move;
          trims.push(...repaired.trims);
          dropped.push(...repaired.dropped);
        }
      } catch (e) {
        if (notTheCalls(e)) throw e;
        why = (e instanceof AnswerRejected ? 'the answer was rejected: ' : 'the call failed: ') + said(e);
      }

      // An old voice's move is its own, chat call, and only when it said a line, has something to spend, and the day has room.
      if (persona.voice === 'oldVoice' && !why && line !== null && standing.allowance >= 1 && standing.beat.length > 0 && used < most) {
        try {
          const frame = filingPrompt({ ...input(), mode: 'move', said: line });
          used++; calls++;
          const out = await models.chat({
            duty: 'filing', tier: DUTY_SPECS.filing.tier, staff: v.staff, system: frame.system, messages: [{ role: 'user', content: frame.message }],
            schema: frame.schema, rules: MOD_MOVE_RULE, maxTokens: 600,
          });
          const repaired = repairMoveAnswer(out.value, moveContext());
          move = repaired.move;
          trims.push(...repaired.trims);
          if (repaired.dropped) dropped.push(repaired.dropped);
        } catch (e) {
          if (stopsTheRun(e)) throw e;
          // With no time left to ask, the visit is filed with its line and no move, as where the day has no room for the second call.
          if (e instanceof NotSent) { used--; calls--; }
          dropped.push({ path: 'move', predicate: e instanceof NotSent ? 'notSent' : `callFailed: ${said(e)}` });
        }
      }
    }

    // The call's record, in the database: the trims and drops, one record per billed call (a retry is the next attempt), before anything that could fail after it.
    if (calls > 0) {
      await db.rpc('record_staff_call', { cause_act: v.visit, duty: 'filing', staff: v.staff, record: { line: line === null ? 'stock' : 'model', ...(why ? { why } : {}), trims, dropped, calls } });
    }

    // The move first (see the header): the database's guard decides it, and a refusal costs the filing nothing.
    let queued: FilingRecord['move'];
    if (move) {
      queued = await db.rpc<NonNullable<FilingRecord['move']>>('apply_mod_move', { staff: v.staff, move: sendableMove(move), cause_act: v.visit });
      if (queued.queued) groupsOf.clear();
      if (queued.queued && mod.standing) mod.standing.allowance = Math.max(0, mod.standing.allowance - 1);
    }
    const filed = await db.rpc<{ filed: boolean }>('file_visit', line === null ? { visit_act: v.visit } : { visit_act: v.visit, line });
    return {
      visit: v.visit, staff: v.staff, status: filed.filed ? 'filed' : 'already', line: line === null ? 'stock' : 'model',
      ...(why ? { why } : {}), trims, dropped, ...(queued ? { move: queued } : {}), calls,
    };
  }
}

/** A visit this run had no time for. */
const late = (v: DueVisit): FilingRecord => left(v, 'late', `${OUT_OF_TIME}; this visit is the next run's, or the tick's`);

/** A visit this run left open. */
function left(v: DueVisit, status: FilingStatus, why: string): FilingRecord {
  return { visit: v.visit, staff: v.staff, status, line: 'stock', why, trims: [], dropped: [], calls: 0 };
}
