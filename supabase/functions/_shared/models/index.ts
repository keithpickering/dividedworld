/**
 * The one way an Edge Function calls a model: `models(env, record)` builds the `Models` the meeting and
 * the tick take (engine/system/model.ts). Every call goes through it; it picks the adapter, retries
 * a transport failure, parses and repairs the answer, and prices the call from the usage block.
 *
 * "Three unrelated timeouts are not a poison pill": a transport failure (a 5xx, a 429, a fetch
 * that threw or never answered) is retried on the request itself, waiting longer each time, at
 * most three times; a 4xx other than 429 is thrown at once: a completions endpoint's 400, 413
 * and 422 as a rejection, any other as a ProviderRefusal. The number of retries rides on the
 * result.
 *
 * Under a caller's `deadline` (#2602) an attempt is given at most the time left, and neither an
 * attempt nor the wait before one starts that could not fit in it. A call there is no time to
 * make at all is thrown back as `NotSent`. A request's `mostMs` is a deadline of that one call,
 * counted from its start: the nearer of the two holds it, by the same rules.
 *
 * Every call made, whatever its end, writes one ledger row (ledger.ts) in a `finally`: used
 * (`ok`), an answer that could not be used (`rejected`, with the predicate and the trims made
 * before it), or anything else (`failed`, with `noAnswer` where nobody answered). A call whose
 * ledger write fails throws: an unrecorded call is the silent failure the ledger exists to
 * prevent. If the call had failed too, its own error is the thrown one's `cause`.
 *
 * Secrets come through `env`, an accessor passed in, and are never printed or put in an error.
 * A tier's model comes from the caller, which passes the instance's `modelTiers` setting; nothing
 * here names a model id as a default, so the setting is the one place a tier's model is chosen.
 */
import type { CallContext, ChatRequest, CompletionRequest, ModelResult, Models, Tier, Usage } from '../../../../engine/system/model.ts';
import { AnswerRejected, PromptTooLong, SchemaRefused } from '../../../../engine/system/model.ts';
import { schemaProblems } from '../../../../engine/system/schema.ts';
export { AnswerRejected, PromptTooLong, SchemaRefused };
import { cutCompletion, repair } from '../../../../engine/system/validate.ts';
import type { Trim } from '../../../../engine/system/validate.ts';
import { anthropicChat } from './anthropic.ts';
import { complete as completeOverHttp } from './completions.ts';
import { PRICES, price } from './prices.ts';
import type { PriceTable } from './prices.ts';
import type { ModelCallRow, RecordModelCall } from './ledger.ts';
import { BodyLost, NotJson, ProviderRefusal, TransportFailure } from './transport.ts';
import type { Wire } from './transport.ts';

export type Env = (name: string) => string | undefined;

export interface ModelOptions {
  /** The model each tier asks for, as the provider names it: the instance's `modelTiers` setting. */
  readonly tiers: Readonly<Record<Tier, string>>;
  readonly fetch?: typeof globalThis.fetch;
  readonly sleep?: (ms: number) => Promise<void>;
  /** How long one attempt may take before it counts as never answered. */
  readonly timeoutMs?: number;
  readonly now?: () => number;
  /** The time, by `now`, every call must have ended by, retries and waits included; none when unset. A function builds its models with `modelsUntil` (until.ts), which requires it. */
  readonly deadline?: number;
  /** Price tables by provider; the shipped ones when unset. */
  readonly prices?: Readonly<Record<string, PriceTable>>;
  /** The old voice's context window in tokens and the tokenizer that counts a prompt against it (`oldVoiceWindow`, `oldVoiceTokenizer`). */
  readonly oldVoice: { readonly window: number; readonly count: (text: string) => number };
}

/** The least time an attempt is given: with less left before the deadline it is not sent, since it would most likely be cut off and could still be billed. */
export const LEAST_ATTEMPT_MS = 20_000;

/** What a run must have left of its time to begin an item that asks a model: the shortest attempt, and 5 seconds for the item's reads before it. */
export const CALL_ROOM_MS = LEAST_ATTEMPT_MS + 5_000;

/** Whether a run begun at `started` has room to begin another item that asks a model, when its calls must have ended `budget` ms in. */
export const roomForACallIn = (budget: number, clock: () => number, started: number): boolean => clock() - started <= budget - CALL_ROOM_MS;

/** What a run's record says of an item left for want of time. */
export const OUT_OF_TIME = 'the run\'s time was spent';

/** At most this many retries after the first attempt. */
export const MAX_RETRIES = 3;

/**
 * The statuses of a completions endpoint's refusal that are facts about the request: malformed (400), too long (413), unprocessable (422).
 * A 401, a 403 or a 404 is the instance's configuration (a bad key, a wrong address) and must stay a visible `ProviderRefusal`, as the mail
 * function treats a 401 and a 403 (issue #583).
 */
const REQUEST_REFUSALS: readonly number[] = [400, 413, 422];

/** The predicate prefix of an AnswerRejected built for a request the provider turned away (`refused:<status>`): the request was never answered. */
const REQUEST_REFUSED = 'refused:';

/** The predicate of a `failed` row whose call never got an answer: the provider could not be reached, timed out or was overloaded. */
const NO_ANSWER = 'noAnswer';

/** True for an AnswerRejected the provider turned away before answering (a 400, 413 or 422), as opposed to an answer that could not be used. */
export function requestRefused(e: AnswerRejected): boolean { return e.predicate.startsWith(REQUEST_REFUSED); }

/**
 * A 2xx whose body never finished arriving: the connection broke or timed out after the headers. It may be billed, so it is never sent again here; it is an `AnswerRejected` so a caller that handles a call with no
 * usable answer handles this one, and its own type so a caller that would wait out an outage can tell it from an answer that came and could not be used.
 */
export class AnswerLost extends AnswerRejected {
  constructor() { super('the answer broke off before it had arrived', 'answerArrived'); }
}

/** A call that was never made: too little time was left before the caller's deadline, or in its own `mostMs`. Nothing was asked or paid for, so it has no ledger row and is no failure of the item it was for, which waits. */
export class NotSent extends Error {
  constructor() { super('not sent: too little time was left for an answer'); }
}

/** The ledger could not be written; the call it was for is not trusted. */
export class LedgerWriteFailed extends Error {}

/** What a call has learned so far, which is what its row says if it ends there. */
interface Call {
  /** When the call must have ended, by `now`. */
  readonly until: number;
  provider: string;
  model: string;
  usage: Usage;
  retries: number;
  costMicrodollars: number;
  trims: readonly Trim[];
  outcome: ModelCallRow['outcome'];
  predicate: string | null;
}

export function models(env: Env, record: RecordModelCall, options: ModelOptions): Models {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const wire: Wire = { fetch: options.fetch ?? globalThis.fetch, timeoutMs: options.timeoutMs ?? 60_000, now: options.now ?? Date.now };
  const tables = (provider: string): PriceTable | undefined => options.prices?.[provider] ?? (PRICES as Record<string, PriceTable>)[provider];

  /** When a call starting now must have ended: the nearer of the caller's deadline and its own `mostMs`; without end where there is neither. */
  const endOf = (mostMs: number | undefined): number => Math.min(options.deadline ?? Infinity, mostMs === undefined ? Infinity : wire.now() + mostMs);

  /** The time a call has left before it must have ended. */
  const left = (call: { readonly until: number }): number => call.until - wire.now();

  /** One request, retried on a transport failure while the call's time leaves room; the retries spent are on the call even if it fails. */
  async function withRetries<T>(call: Call, attempt: (wire: Wire) => Promise<T>): Promise<T> {
    for (;;) {
      try {
        return await attempt({ ...wire, timeoutMs: Math.min(wire.timeoutMs, left(call)) });
      } catch (e) {
        // A 2xx that broke off or is not JSON was answered (and may be billed): a rejection, never a second attempt.
        if (e instanceof BodyLost) throw new AnswerLost();
        if (e instanceof NotJson) throw new AnswerRejected(e.message, 'validJson');
        if (!(e instanceof TransportFailure) || call.retries >= MAX_RETRIES) throw e;
        const wait = 250 * 2 ** call.retries;
        if (left(call) - wait < LEAST_ATTEMPT_MS) throw e;
        await sleep(wait);
        call.retries++;
      }
    }
  }

  /** Runs one call and writes its row, whatever its end; one there is no time to make is no call, and has none. */
  async function ledgered<T>(request: CallContext & { duty: string; mostMs?: number }, first: { provider: string; model: string }, run: (call: Call) => Promise<T>): Promise<T> {
    const until = endOf(request.mostMs);
    if (left({ until }) < LEAST_ATTEMPT_MS) throw new NotSent();
    const call: Call = { ...first, until, usage: {}, retries: 0, costMicrodollars: 0, trims: [], outcome: 'failed', predicate: null };
    let failure: unknown;
    let threw = false;
    try {
      const result = await run(call);
      call.outcome = 'ok';
      return result;
    } catch (e) {
      threw = true;
      failure = e;
      // A refused schema, or a prompt too long for the window, was never sent: nothing was asked or paid for, so its row is `failed`, with the predicate.
      if (e instanceof SchemaRefused || e instanceof PromptTooLong) { call.outcome = 'failed'; call.predicate = e.predicate; }
      else if (e instanceof AnswerRejected) { call.outcome = 'rejected'; call.predicate = e.predicate; }
      // Nobody answered, retries and all. The Pound's day of calls (adoption_calls_today) reads this word and leaves the row out.
      else if (e instanceof TransportFailure) call.predicate = NO_ANSWER;
      throw e;
    } finally {
      const u = call.usage;
      try {
        await record({
          duty: request.duty, staff: request.staff ?? null, provider: call.provider, model: call.model, serviceTier: u.serviceTier ?? null,
          inputTokens: u.inputTokens ?? null, outputTokens: u.outputTokens ?? null, cacheReadTokens: u.cacheReadTokens ?? null,
          cacheWrite5mTokens: u.cacheWrite5mTokens ?? null, cacheWrite1hTokens: u.cacheWrite1hTokens ?? null, gpuSeconds: u.gpuSeconds ?? null,
          costMicrodollars: call.costMicrodollars, outcome: call.outcome, predicate: call.predicate, trims: call.trims, retries: call.retries, meeting: request.meeting ?? null, play: request.play ?? null,
        });
      } catch (e) {
        throw new LedgerWriteFailed(`the model call could not be recorded in the ledger: ${e instanceof Error ? e.message : String(e)}`, threw ? { cause: failure } : { cause: e });
      }
    }
  }

  /** Prices a call from its usage block, or marks it unpriced and throws naming the model. */
  function priced(call: Call, provider: string): void {
    try {
      call.costMicrodollars = price(provider, call.model, call.usage, tables(provider));
    } catch (e) {
      call.predicate = 'unpriced';
      throw e;
    }
  }

  return {
    chat(request: ChatRequest): Promise<ModelResult<unknown>> {
      const model = options.tiers[request.tier];
      return ledgered(request, { provider: 'anthropic', model }, async (call) => {
        // Before the key is read and before anything is sent: a schema the provider refuses is a fact about the request.
        const problems = schemaProblems(request.schema);
        if (problems.length > 0) throw new SchemaRefused(problems);
        const key = env('ANTHROPIC_API_KEY');
        if (!key) throw new Error('ANTHROPIC_API_KEY is not set');
        const raw = await withRetries(call, (wire) => anthropicChat(request, model, key, wire));
        call.model = raw.model;
        call.usage = raw.usage;
        priced(call, 'anthropic');
        if (raw.stopReason === 'refusal') throw new AnswerRejected('the model refused', 'refusal');
        // The 5.6 models end an answer that never matched its schema with this reason on a 200; it can still parse, so it is read before the text is.
        if (raw.stopReason === 'schema_enforcement_failed') throw new AnswerRejected('the provider stopped the answer: it did not match its schema', 'schemaEnforced');
        let parsed: unknown;
        try { parsed = JSON.parse(raw.text); } catch { throw new AnswerRejected(raw.stopReason === 'max_tokens' ? 'the answer was cut off by its token cap' : 'the answer is not JSON', 'validJson'); }
        if (request.rules) {
          const fixed = repair(parsed, request.rules);
          call.trims = fixed.trims;
          if (!fixed.ok) throw new AnswerRejected(`the answer failed ${fixed.predicate} at ${fixed.path || 'the top'}`, fixed.predicate);
          parsed = fixed.value;
        }
        return { value: parsed, usage: raw.usage, provider: 'anthropic', model: raw.model, trims: call.trims, retries: call.retries, costMicrodollars: call.costMicrodollars };
      });
    },

    complete(request: CompletionRequest): Promise<ModelResult<string>> {
      return ledgered(request, { provider: 'completions', model: 'self-hosted' }, async (call) => {
        const url = env('SYSTEM_COMPLETIONS_URL');
        if (!url) throw new Error('SYSTEM_COMPLETIONS_URL is not set');
        // Before anything is sent: a prompt that leaves the answer no room is a fact about the request.
        const room = options.oldVoice.window - request.maxTokens;
        const length = options.oldVoice.count(request.prompt);
        if (length > room) throw new PromptTooLong(length, room);
        let raw: Awaited<ReturnType<typeof completeOverHttp>>;
        try {
          raw = await withRetries(call, (wire) => completeOverHttp(request, url, env('SYSTEM_COMPLETIONS_KEY') || undefined, env('SYSTEM_COMPLETIONS_MODEL') ?? 'default', wire));
        } catch (e) {
          // A refusal about the request itself (an overflow the count missed, a malformed body) is a rejection, ended at once. Any other (a bad key, a wrong address) is thrown as the ProviderRefusal it is. A 5xx and a 429 never get here.
          if (e instanceof ProviderRefusal && REQUEST_REFUSALS.includes(e.status)) throw new AnswerRejected(e.message, `${REQUEST_REFUSED}${e.status}`);
          throw e;
        }
        call.model = raw.model;
        call.usage = raw.usage;
        priced(call, 'completions');
        const cut = cutCompletion(raw.text, request.stop, request.maxChars ?? request.maxTokens * 6, request.lines, request.stopPattern);
        if (!cut.ok) throw new AnswerRejected('the completion is empty', cut.predicate);
        call.trims = cut.trims;
        return { value: cut.text, usage: raw.usage, provider: 'completions', model: raw.model, trims: cut.trims, retries: call.retries, costMicrodollars: call.costMicrodollars };
      });
    },
  };
}
