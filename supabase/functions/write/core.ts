/**
 * The writer of a card's text, as a pure module (docs/plans/2026-11-07-you-were-saying-design.md, sections 3, 4, 6, 12 and 15): it takes a
 * `Db`, the `Models`, the instance and its settings, and works the queue claim_card_writes hands out (supabase/migrations/0149_card_writes.sql).
 * supabase/functions/write/index.ts is the edge for the cron's sweep; the act function's kick (afterTheAnswer) calls it for one post.
 *
 * A job is the frame's inputs. The card's own `writes.frame` makes the prompt from the post's visible words, never its markup, and the tails
 * already chained on the post; `scrubbedComplete` makes the call (a ledger row per call, models.complete); the job is finished with the text
 * or with the predicate that failed, and the database refunds where it is due. Nothing here reads who owns a post, a play or a character.
 *
 * Before any call the job is checked again: an instance whose old voice has been switched off since, and a post an edit has emptied
 * (`emptyPost`), finish without one.
 *
 * **Errors** ("Three unrelated timeouts are not a poison pill"). A transport failure is retried on the request inside models.complete; one
 * that outlived its retries is `unreachable`. An `AnswerRejected` is finished with its own predicate (`nonEmpty`, `scrub:word`, ...). A
 * database error, or a ledger row that could not be written (an unrecorded call is not trusted), stops the run and is thrown at once; the
 * jobs left claimed are taken again when their claim runs out. Any other error is a bug: it is logged and counted, the job is left
 * claimed (never finished as a failure it was not, which would refund a play for our fault), and the run goes on. The claim counts each
 * take in `attempts`, so a job that keeps crashing is finished `unreachable` past its third, without a call, and the chain behind it moves.
 *
 * **Top-ups** (docs/plans/2026-11-13-you-were-saying-voice-design.md, section 3). A tail short of what was paid for is continued from where it ended. The first
 * call asks for the play's `maxTokens` with nothing so far; while the instance's counter on the tail is under `cardWriteFullShare` of `maxTokens`, fewer than
 * `cardWriteTopUps` top-ups have run, and `TOP_UP_DEADLINE_MS` has not passed since the first call, the frame is built again with the tail so far (`sofar`)
 * and the budget less the tokens still owed, and the next call asks for those tokens. The tail becomes the tail so far, a paragraph break and the call's
 * text without its leading space, since it opens a paragraph (the frame writes the same break into the prompt). Each call is its own `scrubbedComplete`, so each writes its own ledger rows and scrub. A
 * rejection or a transport failure on the first call finishes the job as an error; on a top-up it ends the loop and the tail so far is finished as the
 * text. A database error or an unwritten ledger row stops the run on any call. No reader sees a call: the text is stored once.
 * The request carries the card's sampling, its ban as GPT-2 token ids (none for a tokenizer without ids), `ignoreEos` (the length is bought, so the
 * model never ends it by choice) and the frame's `stopPattern`.
 * Before every model call after the job's first (each top-up, and the second call a scrub hit makes inside a call) the job's claim is renewed
 * (`renew_card_write`, 0354; issue #584), so each of those calls starts on a fresh five minutes. A renewal that says the claim is no longer this run's (it ran
 * out and the job was claimed again, or an edit queued it afresh) ends this run's work on the job without a finish or a count: the claim that holds it finishes
 * it, and `finish_card_write` keeps the first finish either way, so nothing is lost and nothing is written twice. A database error from a renewal stops the
 * run, as any does. The longest span between renewals is one `models.complete`, and every call has ended by `WRITE_DEADLINE_MS`, 130 s into
 * the run, inside a 300 s claim, so nothing in a job can outlive its claim. The
 * first call runs on the claim as `claim_card_writes` made it.
 *
 * **Time.** Jobs on different posts run up to `CONCURRENCY` at once, so a slow endpoint lengthens the wait and never stalls the board; a claim
 * takes no more jobs than that and hands back only the first waiting play of each post, so after a round the next is claimed, until a claim
 * is empty or the budget is spent. Every call ends by `WRITE_DEADLINE_MS` (#2610), and one cut off there is a transport failure like any other. A call
 * there is no time to send: a job's first leaves the job claimed, to be taken again when the claim runs out; a top-up's finishes the tail so far.
 */
import { parse } from '../../../engine/bbcode/parse.ts';
import { visibleText } from '../../../engine/bbcode/visible.ts';
import { writeTokensMost } from '../../../engine/rules/cards.ts';
import { tokenCounter, tokenId } from '../../../engine/system/tokens.ts';
import type { Instance, Settings } from '../../../engine/rules/types.ts';
import type { Models } from '../../../engine/system/model.ts';
import { ClaimLost, scrubbedComplete } from '../../../engine/system/scrub.ts';
import { AnswerRejected, LedgerWriteFailed, NotSent, type Env } from '../_shared/models/index.ts';
import type { TimedModels } from '../_shared/handler.ts';
import { ledgerWriter } from '../_shared/models/ledger.ts';
import { TransportFailure } from '../_shared/models/transport.ts';
import { DatabaseError, TransportError, type Db } from '../_shared/rpc.ts';

/** A job past this many claims is finished `unreachable` without a call. */
export const MOST_ATTEMPTS = 3;
/** How many jobs run at once. */
export const CONCURRENCY = 4;
/** No new round is claimed after this long, so a job claimed last still has a whole attempt (60 seconds) before `WRITE_DEADLINE_MS`. */
export const BUDGET_MS = 70_000;
/**
 * No top-up starts this long after the job's first call: how long one play may keep topping up, a bound on the work and not on the claim. Every model call
 * after the first starts on a freshly renewed five-minute claim, and every call has ended by `WRITE_DEADLINE_MS`, so a job does not outlive
 * its claim; were one to, `finish_card_write` keeps the first finish, so the caster is charged once and refunded at most once.
 */
export const TOP_UP_DEADLINE_MS = 120_000;
/**
 * When the run's calls must have ended, counted from its start. The function has 150 seconds, the sweep's schedule and the shorter of the platform's limits alike; the 20 after this are for each job's ledger row and
 * its finish, which refunds the play where it is due.
 */
export const WRITE_DEADLINE_MS = 130_000;

/** The models a run asks, their deadline counted from now: the sweep (handler.ts) and the act function's kick build them here, so neither can leave it out. */
export const cardTextModels = (build: TimedModels, env: Env, db: Db, settings: Settings, fetch?: typeof globalThis.fetch): Models =>
  build(env, ledgerWriter(db), { tiers: settings.modelTiers, oldVoice: { window: settings.oldVoiceWindow, count: tokenCounter(settings.oldVoiceTokenizer) }, ...(fetch ? { fetch } : {}), deadline: Date.now() + WRITE_DEADLINE_MS });

/** A stored text is at most this many characters (card_texts). */
const MOST_CHARS = 4_000;
/** The characters a token is allowed, as models.complete counts them when no bound is given. */
const CHARS_A_TOKEN = 6;

export interface WriteJob {
  readonly play: string;
  readonly version: string;
  readonly post: string;
  readonly thread: string;
  readonly attempts: number;
  readonly card: string | null;
  readonly config: unknown;
  /** What the play bought, recorded with it (the play's own Act); a regeneration is made at this length however the economy has changed since. */
  readonly tokens: number | null;
  readonly author: string;
  readonly body: string;
  readonly title: string;
  readonly before: readonly { readonly name: string; readonly body: string }[];
  readonly earlier: readonly { readonly play: string; readonly text: string }[];
}

export interface WriteCounts { readonly claimed: number; readonly written: number; readonly failed: number; readonly errored: number }
export interface WriteOptions { readonly concurrency?: number; readonly budgetMs?: number; readonly now?: () => number }

const visible = (body: string): string => visibleText(parse(body));
const stops = (e: unknown): boolean => e instanceof DatabaseError || e instanceof TransportError || e instanceof LedgerWriteFailed;

/** Works the queue: the whole of it, or with `onlyPost` the one post's. Answers counts only. */
export async function runWrites(db: Db, models: Models, instance: Instance, settings: Settings, most: number, onlyPost?: string, options: WriteOptions = {}): Promise<WriteCounts> {
  const now = options.now ?? Date.now;
  // No more jobs are claimed than run at once, so none waits its turn inside its lease while a slow model holds the others.
  const concurrency = options.concurrency ?? CONCURRENCY;
  const started = now();
  const counts = { claimed: 0, written: 0, failed: 0, errored: 0 };
  let stopped = false;
  let firstError: unknown;
  const stop = (e: unknown) => { if (!stopped) { stopped = true; firstError = e; } };

  const finish = async (job: WriteJob, text: string | null, failed: string | null): Promise<void> => {
    await db.rpc('finish_card_write', { play: job.play, version: job.version, text, failed });
    if (text === null) counts.failed++; else counts.written++;
  };

  const work = async (job: WriteJob): Promise<void> => {
    const rules = job.card === null ? undefined : instance.cards.find((c) => c.key === job.card);
    // A card the instance no longer has, or one that no longer writes, an instance that has since switched its old voice off, and a job that has
    // crashed its worker too often, make no call.
    if (!rules?.writes || !settings.oldVoice || job.attempts > MOST_ATTEMPTS) return finish(job, null, 'unreachable');
    const writes = rules.writes;
    let text: string;
    try {
      // The frame is built inside the job's own try: a card's rules throwing on one post is that job's error, never the run's.
      const own = visible(job.body);
      // An edit emptied the post: nothing to continue, no call. On a first generation this refunds; on a regeneration the earlier tail stays.
      if (own.trim() === '') return finish(job, null, 'emptyPost');
      // The length the play bought, as the play recorded it: never worked out again from the settings of today.
      if (job.tokens === null || !Number.isSafeInteger(job.tokens) || job.tokens < 1) return finish(job, null, 'unreachable');
      // At most what the window leaves room for (design section 4): a play bought before the window shrank is made shorter, never refused.
      const maxTokens = Math.min(job.tokens, writeTokensMost(settings));
      const count = tokenCounter(settings.oldVoiceTokenizer);
      const { sampling } = writes;
      const ban = (sampling.ban ?? []).map((t) => tokenId(settings.oldVoiceTokenizer, t)).filter((id): id is number => id !== null);
      // The tail so far and the tokens still owed make the frame and the request; the first call has nothing so far and is owed the whole.
      const ask = (sofar: string, owed: number, maxChars: number) => {
        const { prompt, stop: stopAt, stopPattern } = writes.frame({
          post: { name: job.author, text: own },
          before: job.before.map((b) => ({ name: b.name, text: visible(b.body) })),
          title: job.title,
          tails: job.earlier.map((e) => e.text),
          settings,
          budget: settings.oldVoiceWindow - owed,
          count,
          sofar,
        });
        return {
          duty: 'cardText' as const, play: job.play, lines: 'many' as const, maxTokens: owed, maxChars,
          temperature: sampling.temperature, topP: sampling.topP,
          ...(sampling.topK === undefined ? {} : { topK: sampling.topK }),
          ...(sampling.minP === undefined ? {} : { minP: sampling.minP }),
          ...(sampling.repeatPenalty === undefined ? {} : { repeatPenalty: sampling.repeatPenalty }),
          ...(sampling.repeatLastN === undefined ? {} : { repeatLastN: sampling.repeatLastN }),
          ...(ban.length === 0 ? {} : { ban }),
          ignoreEos: true, prompt, stop: stopAt,
          ...(stopPattern === undefined ? {} : { stopPattern }),
        };
      };
      const fullUnder = Math.ceil(Math.round(settings.cardWriteFullShare * maxTokens * 1e9) / 1e9); // rounded first: 0.07 * 100 is 7.000000000000001
      const firstCall = now();
      // Renews this claim; false when it is no longer this run's (it ran out and was taken again, or an edit queued the job afresh). A database error throws.
      const renew = async (): Promise<boolean> => (await db.rpc<boolean>('renew_card_write', { play: job.play, version: job.version, attempts: job.attempts })) === true;
      // The first call: its failure is the job's.
      let tail = (await scrubbedComplete(models, ask('', maxTokens, Math.min(MOST_CHARS, maxTokens * CHARS_A_TOKEN)), instance.system.scrubWords, renew)).value;
      for (let topUps = 0; topUps < settings.cardWriteTopUps && count(tail) < fullUnder && now() - firstCall < TOP_UP_DEADLINE_MS; topUps++) {
        const owed = Math.max(1, maxTokens - count(tail));
        const room = MOST_CHARS - tail.length - 2; // the two characters of the break
        if (room < 1) break;
        // Renewed before every top-up, never before the first call (the claim is fresh); the scrub's second call renews through the same hook.
        // Not this run's claim any more: the claim that holds the job finishes it. Finishing here with a text the other claim may be making would race
        // it; finish_card_write keeps the first finish either way, so nothing is lost and nothing is written twice. The run stops quietly.
        if (!(await renew())) return;
        try {
          tail += '\n\n' + (await scrubbedComplete(models, ask(tail, owed, Math.min(owed * CHARS_A_TOKEN, room)), instance.system.scrubWords, renew)).value.trimStart();
        } catch (e) {
          // The tail so far stands; a database or ledger failure, or a lost claim, is never softened.
          if (e instanceof AnswerRejected || e instanceof TransportFailure || e instanceof NotSent) break;
          throw e;
        }
      }
      text = tail;
    } catch (e) {
      // The scrub's renewal said the claim is no longer this run's: stop quietly, as a false renewal before a top-up does (no finish, no count).
      if (e instanceof ClaimLost) return;
      // Nothing was asked and nothing failed: the claim runs out, and the next run takes the job.
      if (e instanceof NotSent) return;
      if (e instanceof AnswerRejected) return finish(job, null, e.predicate);
      if (e instanceof TransportFailure) return finish(job, null, 'unreachable');
      if (stops(e)) throw e;
      // A bug: said in the log by the play and the error's name alone (a message could carry a post's words), the job left claimed for its next
      // turn (and its third attempt's `unreachable`).
      console.error('a card text could not be written', job.play, e instanceof Error ? e.name : 'unknown');
      counts.errored++;
      return;
    }
    return finish(job, text, null);
  };

  while (!stopped && now() - started < (options.budgetMs ?? BUDGET_MS)) {
    const jobs = await db.rpc<WriteJob[]>('claim_card_writes', { most: Math.min(most, concurrency), only_post: onlyPost ?? null });
    if (!jobs.length) break;
    counts.claimed += jobs.length;
    const queue = [...jobs];
    const worker = async (): Promise<void> => {
      for (let job = queue.shift(); job && !stopped; job = queue.shift()) {
        try { await work(job); } catch (e) { stop(e); }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
  }
  if (stopped) throw firstError;
  return counts;
}
