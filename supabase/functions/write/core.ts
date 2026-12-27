/**
 * The writer of a card's text, as a pure module (docs/plans/2026-11-07-you-were-saying-design.md, sections 3, 4, 6, 12 and 15;
 * docs/plans/2026-12-24-old-voice-pieces-design.md, section 3): it takes a `Db`, the `Models`, the instance and its settings, and works the queue
 * claim_card_writes hands out (supabase/migrations/0640_card_write_pieces.sql). supabase/functions/write/index.ts is its one edge: the database
 * starts it when a cast lands, and pg_cron's minute job starts it again for what is left.
 *
 * A job is the frame's inputs and the words so far (`sofar`). The card's own `writes.frame` makes the prompt from the post's visible words, never
 * its markup, the tails already chained on the post and the words so far; `scrubbedComplete` makes the call (a ledger row per call,
 * models.complete). Nothing here reads who owns a post, a play or a character.
 *
 * **Pieces.** A call asks for `writePiecesOf(settings).tokens`, or what is still owed of the play's length where that is less. Its answer is saved
 * (`save_card_piece`), which the thread hears, and the next call goes straight on from it (`onward`, and `lines: 'onward'` keeps how it joins on).
 * A last word the call's cap may have cut in two is dropped before it is saved, and the next call writes it whole. A call that comes back under
 * `cardWriteFullShare` of what it asked for was ended by the voice: the next opens a new paragraph, at most `cardWriteTopUps` times. The tail is
 * done when its count reaches that share of the length, when it ends early with those used up, or when its words leave no room under 4,000
 * characters; then it is finished whole (`finish_card_write`), end and all.
 *
 * **Claims.** A claim is bounded to `AT_ONCE` jobs held on the whole board, since the voice answers one request at a time. It lasts two minutes,
 * and each save renews it; before the scrubber's second call the job asks for that itself (`renew_card_write`, issue #584). A save or a renewal
 * that says the claim is no longer this run's ends this run's work on the job without a finish or a count: the claim that holds it finishes it.
 *
 * **Time.** The platform ends a worker `WORKER_LIFE_MS` after it started, so a call starts only where the longest it may take (`PIECE_MOST_MS`)
 * still ends by `CALLS_END_MS`, counted by the worker's age; the handler's models hold every call to that too. Where none can start, the job is
 * given back with its words, and a run that claimed one asks the database to start a fresh worker (`pass_card_writes`), once, after its last job.
 * A run that claimed nothing passes nothing on, so a worker too old to claim never starts another.
 *
 * **Errors** ("Three unrelated timeouts are not a poison pill"). A transport failure is retried on the request inside models.complete; one that
 * outlived its retries, or an answer that broke off, gives the claim back for 15 seconds, until the words have not grown for
 * `writePiecesOf(settings).quietSeconds`. Any other rejected answer (`scrub:word`, ...) ends the job. Ending finishes with the words so far where
 * there are any, and with the failure's predicate where there are none, which refunds the play. An empty answer straight on from the words is the
 * voice having stopped. A database error, or a ledger row that could not be written (an unrecorded call is not trusted), stops the run and is
 * thrown at once: its other jobs make no further call, and the jobs left claimed are taken again when their claim runs out. Any other error is a bug: it is logged and counted, the job is
 * left claimed (never finished as a failure it was not, which would refund a play for our fault), and the run goes on. `tries` counts the claims
 * since the last piece, so a job that keeps crashing its worker ends past its third, without a call, and the chain behind it moves.
 *
 * Before any call the job is checked again: a play its author has cleared is finished with the words it has, where it has any; an instance whose old voice has been
 * switched off since, and a post an edit has emptied (`emptyPost`), end without one. The request carries the card's sampling, its ban as GPT-2
 * token ids (none for a tokenizer without ids), `ignoreEos` (the length is bought, so the model never ends it by choice) and the frame's
 * `stopPattern`.
 */
import { parse } from '../../../engine/bbcode/parse.ts';
import { visibleText } from '../../../engine/bbcode/visible.ts';
import { writeTokensMost } from '../../../engine/rules/cards.ts';
import { writePiecesOf } from '../../../engine/rules/instance.ts';
import { tokenCounter, tokenId } from '../../../engine/system/tokens.ts';
import type { Instance, Settings } from '../../../engine/rules/types.ts';
import type { Models } from '../../../engine/system/model.ts';
import { ClaimLost, scrubbedComplete } from '../../../engine/system/scrub.ts';
import { AnswerLost, AnswerRejected, LedgerWriteFailed, NotSent } from '../_shared/models/index.ts';
import { TransportFailure } from '../_shared/models/transport.ts';
import { DatabaseError, TransportError, type Db } from '../_shared/rpc.ts';
import { WORKER_LIFE_MS, workerAge } from '../_shared/worker.ts';

/** How many jobs run at once, on the whole board. */
export const AT_ONCE = 3;
/** The worker's age by which every call has ended: the 10 seconds after it are for the ledger row, the save and the hand-on. */
export const CALLS_END_MS = WORKER_LIFE_MS - 10_000;
/** The most one call takes. */
export const PIECE_MOST_MS = 60_000;

/** A job past this many claims since its last piece ends without a call. */
const MOST_TRIES = 3;
/** How long a job whose call never reached the voice waits before it is claimed again. */
const RETRY_SECONDS = 15;
/** A stored text is at most this many characters (card_texts, card_writes.sofar). */
const MOST_CHARS = 4_000;
/** The characters a token is allowed, as models.complete counts them when no bound is given. */
const CHARS_A_TOKEN = 6;
/** The paragraph break a piece opens with after the voice has stopped. */
const BREAK = '\n\n';
/** A last word with no white space or mark after it, which the call's cap may have cut in two, with the white space before it. */
const UNFINISHED = /\s+\S*[^\s.,!?;:)"'…]$/;

export interface WriteJob {
  readonly play: string;
  readonly version: string;
  readonly post: string;
  readonly thread: string;
  /** The claim's number, which tells one claim from the next. */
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
  /** The words saved so far; null before the first piece. */
  readonly sofar: string | null;
  /** How many times the voice has stopped by itself. */
  readonly stops: number;
  /** Whether the next piece opens a new paragraph. */
  readonly opens: boolean;
  /** The claims since the last piece, this one counted. */
  readonly tries: number;
  /** Milliseconds since the words last grew, or since the job was first claimed, at this claim. */
  readonly quietMs: number;
  /** Whether the author has erased this play for this version. */
  readonly cleared: boolean;
}

export interface WriteCounts { readonly claimed: number; readonly written: number; readonly failed: number; readonly errored: number }
export interface WriteOptions {
  readonly now?: () => number;
  /** The worker's age in milliseconds. */
  readonly age?: () => number;
}

const visible = (body: string): string => visibleText(parse(body));
const stopsTheRun = (e: unknown): boolean => e instanceof DatabaseError || e instanceof TransportError || e instanceof LedgerWriteFailed;
/** The answer without its unfinished last word; an answer that is that word alone keeps it. */
const wholeWords = (said: string): string => {
  const cut = said.replace(UNFINISHED, '');
  return cut.trim() === '' ? said : cut;
};

/** Works the queue: the whole of it, or with `onlyPost` the one post's. Answers counts only. */
export async function runWrites(db: Db, models: Models, instance: Instance, settings: Settings, most: number, onlyPost?: string, options: WriteOptions = {}): Promise<WriteCounts> {
  const now = options.now ?? Date.now;
  const age = options.age ?? workerAge;
  const canStart = (): boolean => age() + PIECE_MOST_MS <= CALLS_END_MS;
  const counts = { claimed: 0, written: 0, failed: 0, errored: 0 };
  let stopped = false;
  let firstError: unknown;
  const stop = (e: unknown) => { if (!stopped) { stopped = true; firstError = e; } };
  /* A job was given back because no call could start: the run claims no more. */
  let outOfTime = false;

  const finish = async (job: WriteJob, text: string | null, failed: string | null): Promise<void> => {
    await db.rpc('finish_card_write', { play: job.play, version: job.version, text, failed });
    if (text === null) counts.failed++; else counts.written++;
  };
  const release = async (job: WriteJob, wait: number): Promise<void> => {
    await db.rpc('release_card_write', { play: job.play, version: job.version, attempts: job.attempts, wait });
  };
  const handBack = async (job: WriteJob): Promise<void> => {
    outOfTime = true;
    await release(job, 0);
  };

  const write = async (job: WriteJob, claimedAt: number): Promise<void> => {
    let sofar = job.sofar ?? '';
    let { stops, opens } = job;
    let grewAt: number | null = null;
    /* The words so far are the text where there are any; a play with none failed. */
    const end = (failed: string): Promise<void> => (sofar === '' ? finish(job, null, failed) : finish(job, sofar, null));

    const rules = job.card === null ? undefined : instance.cards.find((c) => c.key === job.card);
    // A card the instance no longer has, or one that no longer writes, an instance that has since switched its old voice off, and a job that has
    // crashed its worker too often, make no call.
    if (!rules?.writes || !settings.oldVoice || job.tries > MOST_TRIES) return end('unreachable');
    const writes = rules.writes;
    const own = visible(job.body);
    // An edit emptied the post: nothing to continue, no call. On a first generation this refunds; on a regeneration the earlier tail stays.
    if (own.trim() === '') return end('emptyPost');
    // The length the play bought, as the play recorded it: never worked out again from the settings of today.
    if (job.tokens === null || !Number.isSafeInteger(job.tokens) || job.tokens < 1) return end('unreachable');
    if (job.cleared && sofar !== '') return finish(job, sofar, null);
    // At most what the window leaves room for (design section 4): a play bought before the window shrank is made shorter, never refused.
    const length = Math.min(job.tokens, writeTokensMost(settings));
    const { tokens: piece, quietSeconds } = writePiecesOf(settings);
    const count = tokenCounter(settings.oldVoiceTokenizer);
    /* The fewest tokens that are the full share of `of`; rounded first, since 0.07 * 100 is 7.000000000000001. */
    const share = (of: number): number => Math.ceil(Math.round(settings.cardWriteFullShare * of * 1e9) / 1e9);
    const { sampling } = writes;
    const ban = (sampling.ban ?? []).map((t) => tokenId(settings.oldVoiceTokenizer, t)).filter((id): id is number => id !== null);
    const earlier = job.earlier.map((e) => e.text);
    const before = job.before.map((b) => ({ name: b.name, text: visible(b.body) }));

    // An error that stops the run stops every job of it at its next piece; its words are saved, and its claim runs out.
    while (!stopped) {
      const gap = opens ? BREAK : '';
      const room = MOST_CHARS - sofar.length - gap.length;
      if (sofar !== '' && (count(sofar) >= share(length) || room < 1)) return finish(job, sofar, null);
      if (!canStart()) return handBack(job);
      const owed = length - count(sofar);
      const asked = Math.min(piece, owed);
      const onward = sofar !== '' && !opens;
      const { prompt, stop: stopAt, stopPattern } = writes.frame({
        post: { name: job.author, text: own }, before, title: job.title, tails: earlier, settings,
        budget: settings.oldVoiceWindow - owed, count, sofar, onward,
      });
      const request = {
        duty: 'cardText' as const, play: job.play, lines: onward ? 'onward' as const : 'many' as const, maxTokens: asked, maxChars: Math.min(asked * CHARS_A_TOKEN, room),
        mostMs: PIECE_MOST_MS, temperature: sampling.temperature, topP: sampling.topP,
        ...(sampling.topK === undefined ? {} : { topK: sampling.topK }),
        ...(sampling.minP === undefined ? {} : { minP: sampling.minP }),
        ...(sampling.repeatPenalty === undefined ? {} : { repeatPenalty: sampling.repeatPenalty }),
        ...(sampling.repeatLastN === undefined ? {} : { repeatLastN: sampling.repeatLastN }),
        ...(ban.length === 0 ? {} : { ban }),
        ignoreEos: true, prompt, stop: stopAt,
        ...(stopPattern === undefined ? {} : { stopPattern }),
      };
      /* What an answer makes of the tail: whether the voice stopped, whether the tail is done, and the words as they would be saved or finished.
         Judged on the answer whole first, so an answer that finishes the tail keeps its end. The scrubber reads these same words. */
      const shaped = (value: string): { early: boolean; done: boolean; text: string } => {
        const said = gap === '' ? value : value.trimStart();
        const whole = sofar + gap + said;
        const early = count(value) < share(asked);
        const done = count(whole) >= share(length) || (early && stops >= settings.cardWriteTopUps) || MOST_CHARS - whole.length - (early ? BREAK.length : 0) < 1;
        return { early, done, text: done || early ? whole : sofar + gap + wholeWords(said) };
      };
      /* The scrubber's second call: it starts only where a call can, on a claim that is still this run's. */
      const again = async (): Promise<boolean> => {
        if (!canStart()) throw new NotSent();
        return (await db.rpc<boolean>('renew_card_write', { play: job.play, version: job.version, attempts: job.attempts })) === true;
      };

      let text = sofar;
      try {
        const { value } = await scrubbedComplete(models, request, instance.system.scrubWords, again, (v) => shaped(v).text);
        // A cap of a character or two can keep the white space an answer opens with and nothing else: no words, so no piece.
        if (value.trim() === '') throw new AnswerRejected('the completion is empty', 'nonEmpty');
        const next = shaped(value);
        if (next.done) return finish(job, next.text, null);
        text = next.text;
        opens = next.early;
        if (next.early) stops++;
      } catch (e) {
        if (e instanceof ClaimLost) return;
        if (e instanceof NotSent) return handBack(job);
        if (e instanceof TransportFailure || e instanceof AnswerLost) {
          const quiet = grewAt === null ? job.quietMs + (now() - claimedAt) : now() - grewAt;
          return quiet < quietSeconds * 1000 ? release(job, RETRY_SECONDS) : end('unreachable');
        }
        if (!(e instanceof AnswerRejected)) throw e;
        if (e.predicate !== 'nonEmpty' || !onward || stops >= settings.cardWriteTopUps) return end(e.predicate);
        // The voice had stopped where the words end: a new paragraph next, if there is room for one.
        if (MOST_CHARS - sofar.length - BREAK.length < 1) return finish(job, sofar, null);
        opens = true;
        stops++;
      }
      const saved = await db.rpc<'on' | 'over' | 'lost'>('save_card_piece', { play: job.play, version: job.version, attempts: job.attempts, sofar: text, stops, opens });
      if (saved === 'lost') return;
      if (text !== sofar) grewAt = now();
      sofar = text;
      if (saved === 'over') return finish(job, sofar, null);
    }
  };

  const work = async (job: WriteJob, claimedAt: number): Promise<void> => {
    try {
      await write(job, claimedAt);
    } catch (e) {
      if (stopsTheRun(e)) return stop(e);
      // A bug, a card's rules throwing on one post among them: said in the log by the play and the error's name alone (a message could carry a
      // post's words), the job left claimed for its next turn.
      console.error('a card text could not be written', job.play, e instanceof Error ? e.name : 'unknown');
      counts.errored++;
    }
  };

  let drained = false;
  while (!stopped && !outOfTime && canStart()) {
    const jobs = await db.rpc<WriteJob[]>('claim_card_writes', { most: Math.min(most, AT_ONCE), only_post: onlyPost ?? null, at_once: AT_ONCE });
    if (!jobs.length) { drained = true; break; }
    counts.claimed += jobs.length;
    const claimedAt = now();
    await Promise.all(jobs.map((job) => work(job, claimedAt)));
  }
  if (stopped) throw firstError;
  if (!drained && counts.claimed > 0) await db.rpc('pass_card_writes', {});
  return counts;
}
