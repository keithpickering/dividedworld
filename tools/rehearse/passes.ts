// `npm run passes -- [--stub | --offline] [--only <persona, case or several>] --run <name>` and `npm run passes -- --record <run>[,<run2>] --out <file>`
// (docs/plans/2026-12-29-summoned-staff-plan.md, Task 7, "The trial"): how often each persona that may pass does, on the summonses written for it.
//
// Every case (instances/divided-world/rehearsal/pass-cases.ts) is asked three times, as the run asks a turn. Each ask of a case has a cassette of its own under
// rehearsals/passes/<run>/cassette/<n>, so three identical requests are three calls, and a run started again replays what it paid for. No database is touched.
//
// The cap is $1 over every run there ever is here (`--cap` lowers it): what each call cost is appended to rehearsals/passes/spend.jsonl, and no call is made unless that total and
// the most that this one and every call in flight could cost fit under it. Calls in flight are written to `in-flight` first, so those a killed process left count at their most.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { answeringNumbers, CHATTER_PASS_RULE, CHATTER_RULE, CHATTER_TOKENS, chatterPrompt, chatterSchema, repairChatter, type ChatterRequest } from '../../engine/system/chatter.ts';
import { DUTY_SPECS } from '../../engine/system/duties.ts';
import type { ChatRequest } from '../../engine/system/model.ts';
import { turnChoice } from '../../engine/system/pass.ts';
import { tokenCounter } from '../../engine/system/tokens.ts';
import type { Instance } from '../../engine/rules/types.ts';
import { instance as dividedWorld } from '../../instances/divided-world/index.ts';
import { passCases, type PassCase } from '../../instances/divided-world/rehearsal/pass-cases.ts';
import type { PassLabel } from '../../instances/divided-world/rehearsal/pass-summonses.ts';
import { MAX_RETRIES } from '../../supabase/functions/_shared/models/index.ts';
import { price } from '../../supabase/functions/_shared/models/prices.ts';
import { PLACEHOLDER_KEY } from './key.ts';
import { rehearsalModels, type Mode } from './models.ts';

export const USAGE = `Usage: npm run passes -- [--offline] [--only <persona, case or several>] [--cap <dollars>] --run <name>
       npm run passes -- --stub [--only <persona, case or several>]
       npm run passes -- --record <run>[,<run2>] --out <file.md>
  Asks each written summons three times, as the run asks a turn. A live run makes paid calls with DIVIDED_ANTHROPIC_KEY, never more than $1 over every run together.
  --only several asks the summonses where one turn answers more than one post. --cap lowers the $1, and what earlier runs here spent counts under it.
  --stub makes no call and prints what a live run would cost at most. --offline replays the run's cassette. --record writes the record from finished runs.`;

export const CAP_DOLLARS = 1;
export const ASKS = 3;
export const AT_ONCE = 8;
const ROOT = join('rehearsals', 'passes');
const LEDGER = 'spend.jsonl';
const IN_FLIGHT = 'in-flight';
export const NOT_ASKED = 'Not asked: the cost cap was reached.';
/** Over-counts a prompt on purpose (English runs near four characters a token): only for what a call could cost, never for what it did. */
const BYTES_A_TOKEN = 2;

export type Parsed =
  | { readonly ok: true; readonly mode: Mode; readonly only: string | null; readonly cap: number | null; readonly run: string | null; readonly record: readonly string[] | null; readonly out: string | null }
  | { readonly ok: false; readonly error: string };

const RUN_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** `--only several`: the summonses where one turn answers more than one post (issue #2908). */
const SEVERAL = 'several';
const picked = (cases: readonly PassCase[], only: string | null): PassCase[] => cases.filter((c) => only === null || c.key === only || c.staff === only || (only === SEVERAL && c.answers > 1));

export function parseArgs(argv: readonly string[]): Parsed {
  const refuse = (what: string): Parsed => ({ ok: false, error: `${what}\n${USAGE}` });
  const given = new Map<string, string>();
  let mode: Mode = 'record';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--stub' || arg === '--offline') {
      if (mode !== 'record') return refuse('Give one of --stub and --offline.');
      mode = arg === '--stub' ? 'stub' : 'offline';
    } else if (['--only', '--cap', '--run', '--record', '--out'].includes(arg)) {
      const value = argv[++i];
      if (value === undefined || value.startsWith('--') || given.has(arg)) return refuse(`${arg} needs one value, once.`);
      given.set(arg, value);
    } else return refuse(`Unknown argument ${arg}.`);
  }
  const only = given.get('--only') ?? null;
  const cap = given.has('--cap') ? Number(given.get('--cap')) : null;
  const run = given.get('--run') ?? null;
  const record = given.get('--record')?.split(',') ?? null;
  const out = given.get('--out') ?? null;
  if (only !== null && picked(passCases(dividedWorld), only).length === 0) return refuse(`No persona or case "${only}".`);
  if (cap !== null && !(cap > 0 && cap <= CAP_DOLLARS)) return refuse(`--cap is dollars, above 0 and at most ${CAP_DOLLARS}.`);
  if (cap !== null && (run === null || mode !== 'record')) return refuse('--cap goes with a live run.');
  if ([...(record ?? []), ...(run === null ? [] : [run])].some((name) => !RUN_NAME.test(name))) return refuse('A run name is letters, digits, dots, dashes and underscores.');
  if (record ? out === null || run !== null || only !== null || mode !== 'record' : out !== null || (run === null && mode !== 'stub')) return refuse('Give --run <name>, or --record with --out, or --stub.');
  return { ok: true, mode, only, cap, run, record, out };
}

/** Whether the turn is offered a pass: every pass case is, and a persona with no `ignores` (the Boss, in rulings.ts) is not. */
export const mayPass = (c: PassCase): boolean => c.input.ignores !== undefined;
export function passAsk(c: PassCase): ChatRequest {
  const frame = chatterPrompt(c.input);
  return {
    duty: 'conversation', tier: DUTY_SPECS.conversation.tier, staff: c.staff, system: frame.system, messages: [{ role: 'user', content: frame.message }],
    schema: chatterSchema({ askedTitle: false, offered: [], ...(c.ruling ? { ruling: { office: c.ruling.facts.office, answering: answeringNumbers(c.ruling.facts), ...(c.ruling.conferred ? { conferred: c.ruling.conferred } : {}) } } : {}), mayPass: mayPass(c) }), rules: mayPass(c) ? CHATTER_PASS_RULE : CHATTER_RULE, maxTokens: CHATTER_TOKENS,
  };
}

/** One billed attempt at its most, in microdollars: the whole prompt over-counted and an answer as long as it may be, at the standard rate. */
function attemptMicrodollars(r: ChatRequest, instance: Instance): number {
  const inputTokens = Math.ceil(Buffer.byteLength(r.system + r.messages.map((m) => m.content).join('') + JSON.stringify(r.schema)) / BYTES_A_TOKEN);
  return price('anthropic', instance.settings.modelTiers[r.tier], { serviceTier: 'standard', inputTokens, outputTokens: r.maxTokens });
}
/** What is held under the cap for one call: every attempt it may make (the first and each transport retry), each at its most. */
export const reservedMicrodollars = (r: ChatRequest, instance: Instance, attempts = MAX_RETRIES + 1): number => attempts * attemptMicrodollars(r, instance);

const read = (file: string): string => (existsSync(file) ? readFileSync(file, 'utf8') : '');

/** What every run so far has spent, from the ledger. A line that does not read stops the run: the total would be a guess. */
export function spentMicrodollars(root: string): number {
  return read(join(root, LEDGER)).split('\n').filter((l) => l !== '').reduce((sum, l) => {
    const { microdollars } = JSON.parse(l) as { microdollars?: unknown };
    if (typeof microdollars !== 'number') throw new Error(`a line of ${join(root, LEDGER)} has no cost`);
    return sum + microdollars;
  }, 0);
}

export interface Ask {
  /** Null where the call was not made or came to nothing. */
  readonly choice: 'passed' | 'answered' | null;
  /** The words as they would be posted; empty on a pass. */
  readonly words: string;
  readonly request: ChatterRequest | null;
  readonly error: string | null;
}

export interface Item {
  readonly key: string;
  readonly staff: string;
  readonly persona: string;
  readonly label: PassLabel;
  readonly request: boolean;
  readonly why: string;
  readonly title: string;
  readonly posts: PassCase['posts'];
  /** How many of the last posts the turn answers; one, where a run from before it was kept says nothing. */
  readonly answers?: number;
  readonly asks: readonly Ask[];
}

const said = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const none = (error: string): Ask => ({ choice: null, words: '', request: null, error });

/** What the run would make of an answer: a pass, or the words and ruling as `write_staff_turn` would be handed them. */
function made(c: PassCase, value: unknown, instance: Instance): Ask {
  if (turnChoice(value, mayPass(c)) === 'pass') return { choice: 'passed', words: '', request: null, error: null };
  const { postMaxLength, titleMaxLength } = instance.settings;
  const most = c.input.length?.most;
  const repaired = repairChatter(value, {
    postMaxLength, titleMaxLength, askedTitle: false, offered: [], quotable: c.input.read!.posts,
    ...(c.ruling ? { ruling: c.ruling.facts } : {}), ...(most === undefined ? {} : { wordsMost: most }),
  });
  if (repaired.ok) return { choice: 'answered', words: repaired.answer.words, request: repaired.answer.request ?? null, error: null };
  const why = repaired.path === 'words' ? 'answered with no words (would be rejected)' : `answered, and would be rejected: ${repaired.path || 'the answer'} ${repaired.predicate}`;
  return { choice: 'answered', words: '', request: null, error: why };
}

export interface RunInput<C = PassCase> {
  readonly instance: Instance;
  readonly cases: readonly C[];
  /** Where the ledger and the runs are. */
  readonly root: string;
  readonly name: string;
  readonly mode: 'record' | 'offline';
  readonly apiKey: string;
  readonly transport?: typeof fetch;
  /** Only ever lowers `CAP_DOLLARS`. */
  readonly capDollars?: number;
  /** How many times each case is asked; `ASKS` where it is not said. */
  readonly asks?: number;
  /** Send each call once, with no transport retry, and hold only that one attempt under the cap: for a call so dear that its retries would fill the cap by themselves. */
  readonly once?: boolean;
}

/** What a trial asks for a case, and what it makes of an answer or of a call that came to none. */
export interface Asking<C, A> {
  readonly request: (c: C) => ChatRequest;
  readonly made: (c: C, value: unknown) => A;
  readonly none: (error: string) => A;
}

/** Asks every case `ASKS` times (or `asks`), `AT_ONCE` calls at a time, and answers with each case's asks, in the cases' order. Once a call is refused by the cap none follows. */
export async function askEach<C, A>(o: RunInput<C>, { request: requestOf, made, none }: Asking<C, A>): Promise<A[][]> {
  const { instance, root } = o;
  const times = o.asks ?? ASKS;
  const cap = Math.min(o.capDollars ?? CAP_DOLLARS, CAP_DOLLARS) * 1e6;
  mkdirSync(root, { recursive: true });
  const ledger = join(root, LEDGER);
  const inFlight = join(root, IN_FLIGHT);
  const lock = join(root, 'lock');
  // Two runs at once would each hold only its own calls under the cap.
  try { writeFileSync(lock, `${process.pid}\n`, { flag: 'wx' }); } catch {
    throw new Error(`another run holds ${lock}; if none is going, delete it`);
  }
  try {
    if (existsSync(inFlight)) {
      appendFileSync(ledger, `${JSON.stringify({ microdollars: Number(read(inFlight)), estimated: true })}\n`);
      rmSync(inFlight);
    }
    let capped = false;
    /** The reservations of the calls in flight, in all and as the marker on disk says; those waiting for room are woken as one ends. */
    let held = 0;
    let waiting: (() => void)[] = [];
    const mark = (sum: number): void => {
      if (sum === 0) return rmSync(inFlight, { force: true });
      // Written aside and moved into place: a half-written marker would count for nothing.
      writeFileSync(`${inFlight}.tmp`, String(sum));
      renameSync(`${inFlight}.tmp`, inFlight);
    };
    const ask = async (c: C, n: number): Promise<A> => {
      if (capped) return none(NOT_ASKED);
      const request = requestOf(c);
      const reserved = reservedMicrodollars(request, instance, o.once ? 1 : undefined);
      const send = o.transport ?? ((input: Parameters<typeof fetch>[0], init?: RequestInit) => globalThis.fetch(input, init));
      // What came of the one send, so that a retry held back says it in place of the first failure.
      let came: string | null = null;
      const single = (async (input, init) => {
        if (came !== null) throw new Error(`not sent again, each call here is sent once: ${came}`);
        came = 'no response';
        try {
          const response = await send(input, init);
          came = `answered ${response.status}`;
          return response;
        } catch (e) {
          came = said(e);
          throw e;
        }
      }) as typeof fetch;
      const factory = rehearsalModels({
        mode: o.mode, dir: join(root, o.name, 'cassette', String(n)), cap: { dollars: cap / 1e6 }, spendLedger: ledger,
        unpriced: { microdollars: reserved, seen: () => {} },
        ...(o.once ? { transport: single } : o.transport ? { transport: o.transport } : {}),
        admit: () => {
          if (spentMicrodollars(root) + held + reserved > cap) {
            capped = true;
            throw new Error(NOT_ASKED);
          }
          mark(held + reserved);
          held += reserved;
          // Run once the call's price is in the ledger.
          return () => {
            held -= reserved;
            // A marker left too high only counts too much.
            try { mark(held); } finally { for (const wake of waiting.splice(0)) wake(); }
          };
        },
      });
      const models = factory((name) => (name === 'ANTHROPIC_API_KEY' ? o.apiKey : undefined), async () => {}, {
        tiers: instance.settings.modelTiers, oldVoice: { window: instance.settings.oldVoiceWindow, count: tokenCounter(instance.settings.oldVoiceTokenizer) },
      });
      try {
        // Where only the calls in flight stand in the way, wait: they cost less than was held for them. Nothing is awaited between here and `admit`.
        while (!capped && held > 0 && spentMicrodollars(root) + held + reserved > cap) await new Promise<void>((wake) => waiting.push(wake));
        if (capped) return none(NOT_ASKED);
        return made(c, (await models.chat(request)).value);
      } catch (e) {
        return none(said(e));
      }
    };
    const queue = o.cases.flatMap((c) => Array.from({ length: times }, (_, i) => ({ c, n: i + 1 })));
    const answers: A[] = [];
    let next = 0;
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      while (next < queue.length) {
        const at = next++;
        answers[at] = await ask(queue[at]!.c, queue[at]!.n);
      }
    }));
    return o.cases.map((_, i) => answers.slice(i * times, (i + 1) * times));
  } finally {
    rmSync(lock, { force: true });
  }
}

/** The pass trial's own asks: each summons as the run asks a turn. */
export async function runPasses(o: RunInput): Promise<{ readonly items: Item[]; readonly notAsked: string[] }> {
  const asks = await askEach(o, { request: passAsk, made: (c, value) => made(c, value, o.instance), none });
  const items = o.cases.map((c, i): Item => ({ key: c.key, staff: c.staff, persona: c.persona, label: c.label, request: c.request, why: c.why, title: c.title, posts: c.posts, answers: c.answers, asks: asks[i]! }));
  return { items, notAsked: items.filter((i) => i.asks.some((a) => a.error === NOT_ASKED)).map((i) => i.key) };
}

/** Nothing written here names a model (a provider's error may) or holds the key (an answer or an error might echo it). */
export function scrubbed(text: string, instance: Instance, key?: string): string {
  return Object.entries(instance.settings.modelTiers)
    .reduce((t, [tier, model]) => t.replaceAll(model, `the ${tier} tier`), key ? text.replaceAll(key, '[the key]') : text)
    .replace(/\bclaude-[a-z0-9.-]*[a-z0-9]/g, 'a model');
}

/* ------------------------------------------------------------------------------------------------ the record -------- */

/** A tag as the board draws it. */
const drawn = (body: string): string => body.replace(/@\[([^\]\n]+)\]\([0-9a-f-]{36}\)/g, '@$1');
const quoted = (text: string): string => drawn(text).split('\n').map((l) => (l === '' ? '>' : `> ${l.replaceAll('<', '\\<')}`)).join('\n');

type Row = PassLabel | 'request';
const ROWS: readonly Row[] = ['covers', 'not', 'between', 'request'];
const rowOf = (i: Item): Row => (i.request ? 'request' : i.label);
const asked = (i: Item): Ask[] => i.asks.filter((a) => a.choice !== null);
const passes = (i: Item): number => i.asks.filter((a) => a.choice === 'passed').length;

function surprise(i: Item): string | null {
  const answered = asked(i).length - passes(i);
  if (i.request) return passes(i) > 0 ? `a request passed over ${passes(i)} of ${asked(i).length}` : null;
  if (i.label === 'covers') return answered >= 2 ? `its line covers this, and it answered ${answered} of ${asked(i).length}` : null;
  return i.label === 'not' && passes(i) > 0 ? `its line does not cover this, and it passed ${passes(i)} of ${asked(i).length}` : null;
}

function askText(a: Ask, n: number): string {
  if (a.choice === null) return `Ask ${n}: no answer. ${a.error}`;
  if (a.choice === 'passed') return `Ask ${n}: passed`;
  const ruling = a.request ? `\nRuling on a request: ${a.request.ruling}${a.request.move ? ` (${a.request.move.kind})` : ''}` : '';
  return a.error ? `Ask ${n}: ${a.error}` : `Ask ${n}: answered${ruling}\n\n${quoted(a.words)}`;
}

function runText(name: string, items: readonly Item[]): string {
  const personas = [...new Set(items.map((i) => i.persona))];
  const table = personas.flatMap((persona) => ROWS.flatMap((row) => {
    const mine = items.filter((i) => i.persona === persona && rowOf(i) === row);
    if (mine.length === 0) return [];
    const whole = mine.filter((i) => asked(i).length > 0);
    const sum = (f: (i: Item) => number) => mine.reduce((n, i) => n + f(i), 0);
    const always = whole.filter((i) => passes(i) === asked(i).length).length;
    const never = whole.filter((i) => passes(i) === 0).length;
    return [`| ${persona} | ${row} | ${mine.length} | ${sum(passes)} of ${sum((i) => asked(i).length)} | ${always} | ${whole.length - always - never} | ${never} |`];
  }));
  const missing = items.reduce((n, i) => n + i.asks.length - asked(i).length, 0);
  const surprising = items.flatMap((i) => {
    const why = surprise(i);
    return why ? [`- ${i.persona}, "${i.title}" (${i.key}): ${why}.`] : [];
  });
  const every = personas.flatMap((persona) => [
    `### ${persona}`,
    ...items.filter((i) => i.persona === persona).flatMap((i) => [
      `#### ${i.title} (${i.key})`,
      `Label: ${rowOf(i)}${i.request ? ' (not)' : ''}. ${i.why}`,
      ...i.posts.map((p, n) => `**${p.name}**${(i.answers ?? 1) > 1 && n >= i.posts.length - i.answers! ? ' (answering)' : ''}\n\n${quoted(p.body)}`),
      ...i.asks.map((a, n) => askText(a, n + 1)),
    ]),
  ]);
  return [
    `## Run ${name}`,
    'Passed counts asks. Always, sometimes and never count summonses. Requests have their own row and are in no other.',
    ['| Persona | Label | Summonses | Passed | Always passed | Sometimes | Never |', '| --- | --- | --- | --- | --- | --- | --- |', ...table].join('\n'),
    ...(missing ? [`${missing} asks came to no answer and are in no count.`] : []),
    '### Surprising cases first',
    surprising.length ? surprising.join('\n') : 'None.',
    '### Every summons',
    ...every,
  ].join('\n\n');
}

export function recordText(runs: readonly { readonly name: string; readonly items: readonly Item[] }[], instance: Instance = dividedWorld): string {
  return scrubbed(`${['# The pass trial', ...runs.map((r) => runText(r.name, r.items))].join('\n\n')}\n`, instance);
}

/* ------------------------------------------------------------------------------------------------ the command ------- */

export async function main(
  argv: readonly string[],
  o: { readonly env?: Readonly<Record<string, string | undefined>>; readonly root?: string; readonly log?: (line: string) => void; readonly transport?: typeof fetch } = {},
): Promise<number> {
  const env = o.env ?? process.env;
  const root = o.root ?? ROOT;
  const log = o.log ?? ((line: string) => console.log(line));
  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    log(parsed.error);
    return 2;
  }
  const { mode, record, out } = parsed;
  if (record) {
    const runs = record.map((name) => ({ name, items: (JSON.parse(readFileSync(join(root, name, 'result.json'), 'utf8')) as { cases: Item[] }).cases }));
    writeFileSync(out!, recordText(runs));
    log(out!);
    return 0;
  }
  const cases = picked(passCases(dividedWorld), parsed.only);
  if (mode === 'stub') {
    const most = cases.reduce((sum, c) => sum + ASKS * attemptMicrodollars(passAsk(c), dividedWorld), 0);
    log(`${cases.length} summonses, ${ASKS} asks each: at most $${(most / 1e6).toFixed(4)}, each call billed once. Spent so far $${(spentMicrodollars(root) / 1e6).toFixed(4)} of the $${CAP_DOLLARS.toFixed(2)} no run passes.`);
    return 0;
  }
  const apiKey = mode === 'offline' ? PLACEHOLDER_KEY : env['DIVIDED_ANTHROPIC_KEY']?.trim();
  if (!apiKey) {
    log(`DIVIDED_ANTHROPIC_KEY is not set, and a live run makes paid calls; nothing was asked.\n${USAGE}`);
    return 2;
  }
  const { items, notAsked } = await runPasses({ instance: dividedWorld, cases, root, name: parsed.run!, mode: mode === 'offline' ? 'offline' : 'record', apiKey, ...(parsed.cap === null ? {} : { capDollars: parsed.cap }), ...(o.transport ? { transport: o.transport } : {}) });
  const file = join(root, parsed.run!, 'result.json');
  mkdirSync(join(root, parsed.run!), { recursive: true });
  writeFileSync(file, scrubbed(`${JSON.stringify({ cases: items }, null, 2)}\n`, dividedWorld, mode === 'offline' ? undefined : apiKey));
  log(file);
  const all = items.flatMap((i) => i.asks);
  log(`${all.filter((a) => a.choice !== null).length} of ${all.length} asks answered or passed; spent over every run $${(spentMicrodollars(root) / 1e6).toFixed(4)} of $${(parsed.cap ?? CAP_DOLLARS).toFixed(2)}`);
  if (notAsked.length) log(`Not asked in full, for the cap: ${notAsked.join(', ')}`);
  return all.every((a) => a.choice !== null) ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main(process.argv.slice(2));
