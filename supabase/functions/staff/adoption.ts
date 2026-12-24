/**
 * The agency's rulings, as a job of the staff run (the Pound design; its plan, Task 11). A file is a character given up and the letters asking for it; once its day is over it is due, and it is ruled on once. The
 * engine's side (the prompt, the answer's shape and its repair) is engine/system/adoption.ts; the database's is `files_due()`, the reads about a file and `close_file()`. This file moves data between them and the
 * model, and holds no rule of its own. The handler runs it after the ban entries and before the patrols, on its own terms: its failure costs the filings nothing. While the Pound is dark it reads nothing.
 *
 * First, whether The System is on or off, stale files are refunded (`refund_stale_files`): a file nothing has ruled on hands its letters' prices back. With The System off each due file is then closed `off`. With it
 * on, each is ruled on while the day's calls are under `pound.rulingsPerDay`: the letters are read, then the character's public record and the names a line may not repeat (both before the call, so a read that fails
 * costs nothing), one light-tier call is made in the judge's voice and ledgered with `staff` set, it is recorded against the file's Act (duty `adoption`), and `close_file` takes the choice and the line. A file with
 * no letter to read, a dropped or rejected answer, and a call the provider refused or that failed for any reason but an outage each close it `failed`. The judge is the agency in its own prompt, or the season's Boss in its persona's words with the office's premise around them.
 *
 * An outage is the model layer's `TransportFailure` (the provider could not be reached, timed out or was overloaded: a 5xx or a 429, once the layer's own retries are spent) or its `AnswerLost` (an answer that broke off
 * partway, which may be billed and so is not retried there), and nothing else (issue #2592). It closes nothing:
 * the file waits, and so does every later file of the run that has letters, unasked, so one run spends one call's retries on an outage. Its call is a ledger row. One nobody answered does not count
 * toward the day's calls (`adoption_calls_today`, 0560); one whose answer broke off does, since it may be billed.
 *
 * Ways out: a file left `waits` (an outage, the run's time, the allowance, a judge with no prompt, a database error, a close the database turned down) is due again at the next run, and one nothing can rule on ends with the stale refund.
 *
 * Retries: a transport failure is retried inside models.chat; here one call is made. A failure of the ledger or of the transport to the database stops the run (stopsTheRun); a database error on one file is recorded and the run goes on. A billed
 * call whose record or close fails leaves the file due, and the next run may bill it again, bounded by the day's count. `close_file` sent again answers `ruled`, so a lost answer to it is safe to ask again.
 *
 * Masks: the judge reads the character's public record and the letters' words, never who wrote one or who gave the character up. A `why`, and the call's record, hold no letter's words or id, and not how many
 * letters there were.
 *
 * Cost does not grow with the instance: one call per file, at most `FILES_PER_RUN` files a run and `pound.rulingsPerDay` calls a day, besides at most one a run that nobody answers.
 */
import { engineFlags, type Where } from '../../../engine/flags.ts';
import type { Instance } from '../../../engine/rules/types.ts';
import { adoptionPrompt, repairAdoption, type AdoptionInput } from '../../../engine/system/adoption.ts';
import { DUTY_SPECS } from '../../../engine/system/duties.ts';
import type { Models } from '../../../engine/system/model.ts';
import { personaPrompt } from '../../../engine/system/prompt.ts';
import type { Trim } from '../../../engine/system/validate.ts';
import { AnswerLost, AnswerRejected, NotSent } from '../_shared/models/index.ts';
import { ProviderRefusal, TransportFailure } from '../_shared/models/transport.ts';
import { DatabaseError, type Db } from '../_shared/rpc.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import { WHERE } from '../_shared/where.ts';
import { OUT_OF_TIME, notTheCalls, roomForACall, said, stopsTheRun } from './core.ts';

/** The most files one run takes, so that a backlog is worked off over several runs. No file is ruled on once the run's time, counted from the handler's start, has no room for a call (`roomForACall`). */
export const FILES_PER_RUN = 10;

/** The most stale files one run refunds, a call each: no model is asked, so more than it rules on. */
export const STALE_PER_RUN = 50;

/** The cap on the answer: a choice and a line of at most 280 characters, in JSON, with room to spare. */
const ADOPTION_TOKENS = 600;

/** A file whose day is over, as `files_due` lists it. */
interface DueFile {
  readonly file: string;
  readonly character: string;
  readonly act: string;
}

export interface AdoptionFile {
  readonly file: string;
  readonly verdict: 'placed' | 'nobody' | 'failed' | 'off' | 'waits';
  readonly calls: number;
  readonly why?: string;
}
export type AdoptionOutcome =
  | { readonly status: 'dark' }
  | { readonly status: 'off' | 'ok'; readonly refunded: number; readonly files: readonly AdoptionFile[] };

/** The run after the filings, as the Edge Function calls it: a failure that stops the run is rethrown so the invocation answers 500 as the filings do; any other failure costs the run nothing else. */
export async function runAdoptionsAfterFilings(db: Db, models: Models, instance: Instance, slot: string, where: Where = WHERE, clock: () => number = Date.now, started: number = clock()): Promise<AdoptionOutcome | { readonly status: 'failed' }> {
  try {
    return await runAdoptions(db, models, instance, slot, where, clock, started);
  } catch (e) {
    console.error('adoptions failed', slot, e instanceof Error ? e.message : 'unknown');
    if (stopsTheRun(e)) throw e;
    return { status: 'failed' };
  }
}

/**
 * The stale files' letters refunded, and how many files that was. One file a call, so each is a transaction of its own and no transaction holds two files' wallets, which the settlement takes in another order.
 * A database error ends the refunds and costs the rulings nothing: the next run asks again.
 */
async function refundStale(db: Db): Promise<number> {
  let refunded = 0;
  try {
    while (refunded < STALE_PER_RUN && await db.rpc<number>('refund_stale_files', { most: 1 }) > 0) refunded++;
  } catch (e) {
    if (stopsTheRun(e) || !(e instanceof DatabaseError)) throw e;
    console.warn('the stale files were not all refunded this run', said(e));
  }
  return refunded;
}

/** The judge's self-prompt: the agency's alone, since it holds no office, or a roster persona's with the Boss's premise. Null for a key that is neither. */
function judgeSelfPrompt(system: Instance['system'], judge: string | null): string | null {
  if (system.agency && system.agency.key === judge) return system.agency.selfPrompt;
  const persona = system.roster.find((p) => p.key === judge);
  return persona ? personaPrompt(system, persona, 'boss') : null;
}

/** Why a call left no answer. A rejection is told by its predicate and a refusal by its status, never by their messages, which can hold the provider's own words about a request full of letters. */
const whyFailed = (e: unknown): string =>
  e instanceof AnswerLost ? 'the call failed: the answer broke off' : e instanceof AnswerRejected ? `the answer was rejected: ${e.predicate}` : `the call failed: ${e instanceof ProviderRefusal ? `the provider refused it (${e.status})` : said(e)}`;

/** The provider could not be reached, timed out (before its answer or partway through it) or was overloaded, by the model layer's own types. */
const isOutage = (e: unknown): boolean => e instanceof TransportFailure || e instanceof AnswerLost;

export async function runAdoptions(db: Db, models: Models, instance: Instance, slot: string, where: Where = WHERE, clock: () => number = Date.now, started: number = clock()): Promise<AdoptionOutcome> {
  if (!engineFlags.lit('the-pound', where)) return { status: 'dark' };
  if (Number.isNaN(Date.parse(slot))) throw new Error(`staff: slot is not a time: ${JSON.stringify(slot)}`);
  const tuned = await withDatabaseSettings(instance, db);
  const { systemEnabled, pound } = tuned.settings;
  const status = systemEnabled ? 'ok' : 'off';
  const refunded = await refundStale(db);
  const due = await db.rpc<DueFile[]>('files_due', { most: FILES_PER_RUN });
  const files: AdoptionFile[] = [];
  if (due.length === 0) return { status, refunded, files };
  let used = systemEnabled ? await db.rpc<number>('adoption_calls_today', {}) : 0;
  let judge = systemEnabled ? await db.rpc<string | null>('adoption_judge', {}) : null;
  let selfPrompt = judgeSelfPrompt(tuned.system, judge);
  // The database keeps an agency the instance no longer supplies, and nobody has words for it here: the Boss judges, as where there never was one.
  if (judge !== null && selfPrompt === null) {
    judge = await db.rpc<string | null>('current_boss', {});
    selfPrompt = judgeSelfPrompt(tuned.system, judge);
  }

  /** The model calls made for the file in hand, so a failure after the call is billed still says so. */
  let callsMade = 0;
  /** Set by the first outage: the run asks the provider nothing more. */
  let providerDown = false;
  for (const f of due) {
    callsMade = 0;
    try {
      files.push(systemEnabled ? await rule(f) : await close(f, 'off'));
    } catch (e) {
      if (e instanceof NotSent) { files.push({ file: f.file, verdict: 'waits', calls: 0, why: OUT_OF_TIME }); continue; }
      if (stopsTheRun(e) || !(e instanceof DatabaseError)) throw e;
      files.push({ file: f.file, verdict: 'waits', calls: callsMade, why: said(e) });
    }
  }
  return { status, refunded, files };

  /** `close_file`, and what the run says of the file: a close the database turns down (`seat`, `ruled`) leaves it waiting. */
  async function close(f: DueFile, verdict: 'placed' | 'nobody' | 'failed' | 'off', choice: { readonly chosen: string | null; readonly line: string } | null = null, why?: string): Promise<AdoptionFile> {
    const out = await db.rpc<{ closed: boolean; why?: string }>('close_file', {
      of_file: f.file, verdict, chosen: choice?.chosen ?? null, line: choice?.line ?? null, by_staff: choice ? judge : null,
    });
    if (!out.closed) return { file: f.file, verdict: 'waits', calls: callsMade, why: out.why };
    return { file: f.file, verdict, calls: callsMade, ...(why ? { why } : {}) };
  }

  /** One file, from its letters to its close. Throws only a run-stopping error, or a database error or a call there was no time to send, which the caller records. */
  async function rule(f: DueFile): Promise<AdoptionFile> {
    const waits = (why: string): AdoptionFile => ({ file: f.file, verdict: 'waits', calls: 0, why });
    if (!roomForACall(clock, started)) throw new NotSent();
    if (used >= pound.rulingsPerDay) return waits('the day has reached pound.rulingsPerDay');
    const letters = await db.rpc<AdoptionInput['letters']>('file_letters', { of_file: f.file });
    if (letters.length === 0) return close(f, 'failed', null, 'there is no letter to read');
    if (providerDown) return waits('the provider was down earlier in this run');
    if (judge === null || selfPrompt === null) return waits('the judge has no prompt');
    const character = await db.rpc<AdoptionInput['character']>('adoption_character', { of_character: f.character });
    const names = await db.rpc<string[]>('adoption_names', { of_file: f.file });
    const frame = adoptionPrompt({ selfPrompt, character, letters });

    let repaired: ReturnType<typeof repairAdoption> | undefined;
    let failed: string | undefined;
    let trims: readonly Trim[] = [];
    let dropped: { readonly path: string; readonly predicate: string }[] = [];
    try {
      used++;
      callsMade = 1;
      const out = await models.chat({
        duty: 'adoption', tier: DUTY_SPECS.adoption.tier, staff: judge, system: frame.system, messages: [{ role: 'user', content: frame.message }], schema: frame.schema, maxTokens: ADOPTION_TOKENS,
      });
      repaired = repairAdoption(out.value, { letters }, names, tuned.system.adoptionLines);
      trims = repaired.trims;
      if (repaired.dropped) {
        // The repair's predicate lists the numbers it would have taken, which says how many letters came.
        const lost = { path: repaired.dropped.path, predicate: 'oneOf(nobody, a letter\'s number)' };
        dropped = [lost];
        failed = `the answer was dropped: ${lost.path} ${lost.predicate}`;
      }
    } catch (e) {
      if (notTheCalls(e)) throw e;
      failed = whyFailed(e);
      providerDown = isOutage(e);
      // As `adoption_calls_today` counts it: a call nobody answered is not one of the day's.
      if (e instanceof TransportFailure) used--;
    }
    const verdict = repaired?.verdict ?? null;
    // The billed call has its record before anything that could fail after it.
    await db.rpc('record_staff_call', {
      cause_act: f.act, duty: 'adoption', staff: judge, record: { ...(failed ? { why: failed } : {}), ...(verdict ? { verdict } : {}), trims, dropped, calls: 1 },
    });
    if (providerDown) return { file: f.file, verdict: 'waits', calls: callsMade, why: failed };
    if (!repaired || verdict === null) return close(f, 'failed', null, failed);
    return close(f, verdict, { chosen: repaired.letter, line: repaired.line });
  }
}
