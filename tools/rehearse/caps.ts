// `npm run caps -- [--was] --run <name>`, `npm run caps -- --stub` and `npm run caps -- --record <before>,<after> --out <file>` (issue #2917):
// how many of the Mods' structured answers are cut off at their token cap, and how many of an answer's tokens are the model's thinking.
//
// The cases (instances/divided-world/rehearsal/cap-cases.ts) are asked by the pass trial's harness (passes.ts, `askEach`), three times each, with its cassettes, its ledger and its hold before each call, under a
// folder and a cap of their own: $0.30 over every run there ever is here. `--was` asks them at the caps they had before #2917. The adapter keeps only an answer's text, so the provider's own count of each answer
// is read here from its reply and kept in <run>/meter.jsonl, one line for each reply. No database is touched.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Instance } from '../../engine/rules/types.ts';
import { instance as dividedWorld } from '../../instances/divided-world/index.ts';
import { CAP_CALLS, capCases, type CapCall, type CapCase } from '../../instances/divided-world/rehearsal/cap-cases.ts';
import { price } from '../../supabase/functions/_shared/models/prices.ts';
import { judged, type Judged } from './judgments.ts';
import { askEach, ASKS, NOT_ASKED, reservedMicrodollars, scrubbed, spentMicrodollars } from './passes.ts';

export const USAGE = `Usage: npm run caps -- [--was] --run <name>
       npm run caps -- --stub
       npm run caps -- --record <before>,<after> --out <file.md>
  Asks each written staff call three times and counts the answers cut off at their cap. --was asks at the caps before #2917. A live run makes paid calls with DIVIDED_ANTHROPIC_KEY, never more than $0.30 over every run together.`;

export const CAPS_CAP_DOLLARS = 0.3;
const ROOT = join('rehearsals', 'caps');
const RUN_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** One reply as the provider counted it. `thinking` is its count of the output tokens spent thinking, null where it gave none; `text` is the answer's length in characters. */
export interface Metered {
  readonly key: string;
  readonly call: CapCall;
  readonly most: number;
  readonly cut: boolean;
  readonly input: number;
  readonly output: number;
  readonly thinking: number | null;
  readonly text: number;
  readonly ms: number;
  readonly microdollars: number;
}
export interface CapAsk { readonly value: unknown; readonly error: string | null; readonly judged?: Judged }
export interface CapItem { readonly key: string; readonly call: CapCall; readonly words: string | null; readonly asks: readonly CapAsk[] }

/** `fetch`, with each reply's own count written to `file`. A reply that holds no message is left to the adapter, which refuses it. */
function metered(cases: readonly CapCase[], file: string, instance: Instance, transport: typeof fetch): typeof fetch {
  const known = new Map(cases.map((c) => [c.request.system + c.request.messages[0]!.content, c]));
  return (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const sent = JSON.parse(init!.body as string) as { system: string; max_tokens: number; messages: { content: string }[] };
    const c = known.get(sent.system + sent.messages[0]!.content)!;
    const began = Date.now();
    const reply = await transport(input, init);
    if (!reply.ok) return reply;
    const got = await reply.clone().json().catch(() => null) as { model: string; stop_reason: string; content: { type: string; text?: string }[]; usage: { input_tokens: number; output_tokens: number; service_tier: string; output_tokens_details?: { thinking_tokens?: number } } } | null;
    if (!got?.usage) return reply;
    // The reply is paid for by now. An error thrown in here would read as a failed request, and the adapter would send it, and pay for it, again.
    try {
      const line: Metered = {
        key: c.key, call: c.call, most: sent.max_tokens, cut: got.stop_reason === 'max_tokens', input: got.usage.input_tokens, output: got.usage.output_tokens, thinking: got.usage.output_tokens_details?.thinking_tokens ?? null,
        text: got.content.map((b) => (b.type === 'text' ? b.text ?? '' : '')).join('').length, ms: Date.now() - began,
        microdollars: price('anthropic', instance.settings.modelTiers[c.request.tier], { serviceTier: got.usage.service_tier, inputTokens: got.usage.input_tokens, outputTokens: got.usage.output_tokens }),
      };
      mkdirSync(join(file, '..'), { recursive: true });
      appendFileSync(file, `${JSON.stringify(line)}\n`);
    } catch (e) {
      console.error(`${c.key}: a reply was not counted: ${(e as Error).message}`);
    }
    return reply;
  }) as typeof fetch;
}

/* ------------------------------------------------------------------------------------------------ the record -------- */

/** The least, the median (the lower of the middle two) and the most. */
export const spread = (values: readonly number[]): string => {
  const s = [...values].sort((a, b) => a - b);
  return s.length === 0 ? 'none' : `${s[0]}, ${s[Math.floor((s.length - 1) / 2)]}, ${s.at(-1)}`;
};
const mean = (values: readonly number[]): number => (values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length);
const dollars = (microdollars: number): string => (microdollars / 1e6).toFixed(5);
const table = (head: readonly string[], rows: readonly (readonly (string | number)[])[]): string => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');

export interface CapRun { readonly name: string; readonly items: readonly CapItem[]; readonly meter: readonly Metered[] }

function runText({ name, items, meter }: CapRun): string {
  const groups = [...CAP_CALLS.map((call) => [call, meter.filter((m) => m.call === call)] as const), ['All', meter] as const].filter(([, ms]) => ms.length > 0);
  const rows = groups.map(([label, ms]) => {
    const whole = ms.filter((m) => !m.cut);
    return [label, [...new Set(ms.map((m) => m.most))].join(', '), ms.length, ms.length - whole.length, spread(whole.map((m) => m.output)), spread(ms.flatMap((m) => m.thinking ?? [])), Math.round(mean(ms.map((m) => m.output))), dollars(mean(ms.map((m) => m.microdollars))), spread(ms.map((m) => m.ms))];
  });
  const cut = meter.filter((m) => m.cut);
  const moves = items.flatMap((i) => i.asks.flatMap((a) => a.judged ?? []));
  const count = (o: Judged['outcome']): number => moves.filter((m) => m.outcome === o).length;
  return [
    `## Run ${name}`,
    'The tokens billed are of the answers that were not cut off, and the thinking is of every answer: the least, the median and the most.',
    table(['Call', 'Cap', 'Answers', 'Cut off', 'Tokens billed', 'Thinking tokens', 'Mean tokens, all', 'Dollars an answer', 'Milliseconds'], rows),
    '### Every answer cut off',
    cut.length ? table(['Case', 'Cap', 'Tokens billed', 'Of them thinking', 'Characters of answer'], cut.map((m) => [m.key, m.most, m.output, m.thinking ?? 'not said', m.text])) : 'None.',
    '### The moves of the filings, reports and patrols',
    `${count('kept')} kept, ${count('dropped')} dropped, ${count('none')} answers with no move, ${count('no answer')} with no answer.`,
    '### Every answer',
    ...items.map((i) => [`#### ${i.key}`, ...i.asks.map((a, n) => {
      const words = i.words === null ? undefined : (a.value as Record<string, unknown> | null)?.[i.words];
      const said = typeof words === 'string' ? ` (${i.words}: ${words.length} characters)` : '';
      return a.error !== null ? `${n + 1}. ${a.error}` : `${n + 1}.${said} \`${JSON.stringify(a.value).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'an id').replaceAll('`', "'")}\``;
    })].join('\n')),
  ].join('\n\n');
}

export const capsText = (runs: readonly CapRun[], instance: Instance = dividedWorld): string => scrubbed(`${['# The staff calls, as the models answered them', ...runs.map(runText)].join('\n\n')}\n`, instance);

const readRun = (root: string, name: string): CapRun => ({
  name, items: JSON.parse(readFileSync(join(root, name, 'result.json'), 'utf8')) as CapItem[],
  meter: readFileSync(join(root, name, 'meter.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Metered),
});

/* ------------------------------------------------------------------------------------------------ the command ------- */

export async function main(argv: readonly string[], o: { readonly env?: Readonly<Record<string, string | undefined>>; readonly root?: string; readonly log?: (line: string) => void; readonly transport?: typeof fetch } = {}): Promise<number> {
  const root = o.root ?? ROOT;
  const log = o.log ?? ((line: string) => console.log(line));
  const was = argv[0] === '--was';
  const [mode, value, flag, out, ...more] = was ? argv.slice(1) : argv;
  const names = value?.split(',') ?? [];
  const named = names.length > 0 && names.every((n) => RUN_NAME.test(n)) && more.length === 0;
  const well = mode === '--stub' ? value === undefined : mode === '--run' ? named && names.length === 1 && flag === undefined : mode === '--record' && !was && named && flag === '--out' && out !== undefined;
  if (!well) {
    log(USAGE);
    return 2;
  }
  const cases = capCases(dividedWorld).map((c): CapCase => (was ? { ...c, request: { ...c.request, maxTokens: c.was } } : c));
  if (mode === '--stub') {
    log(`${cases.length} cases, ${ASKS} asks each. The most held for one call is $${(Math.max(...cases.map((c) => reservedMicrodollars(c.request, dividedWorld))) / 1e6).toFixed(4)}. Spent so far $${(spentMicrodollars(root) / 1e6).toFixed(4)} of the $${CAPS_CAP_DOLLARS.toFixed(2)} no run passes.`);
    return 0;
  }
  if (mode === '--record') {
    writeFileSync(out!, capsText(names.map((n) => readRun(root, n))));
    log(out!);
    return 0;
  }
  const apiKey = (o.env ?? process.env)['DIVIDED_ANTHROPIC_KEY']?.trim();
  if (!apiKey) {
    log(`DIVIDED_ANTHROPIC_KEY is not set, and a live run makes paid calls; nothing was asked.\n${USAGE}`);
    return 2;
  }
  const name = names[0]!;
  const transport = metered(cases, join(root, name, 'meter.jsonl'), dividedWorld, o.transport ?? ((input, init) => globalThis.fetch(input, init)));
  const asks = await askEach(
    { instance: dividedWorld, cases, root, name, mode: 'record', apiKey, capDollars: CAPS_CAP_DOLLARS, transport },
    {
      request: (c) => c.request,
      made: (c, answer): CapAsk => ({ value: answer, error: null, ...(c.judgment ? { judged: judged(c.judgment, answer) } : {}) }),
      none: (error): CapAsk => ({ value: null, error }),
    },
  );
  const items = cases.map((c, i): CapItem => ({
    key: c.key, call: c.call, words: c.words,
    asks: asks[i]!.map((a) => (a.error !== null && c.judgment ? { ...a, judged: { outcome: 'no answer', given: null, on: null, why: a.error, trims: [] } } : a)),
  }));
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, 'result.json'), scrubbed(`${JSON.stringify(items, null, 2)}\n`, dividedWorld, apiKey));
  const all = items.flatMap((i) => i.asks);
  const missed = items.filter((i) => i.asks.some((a) => a.error === NOT_ASKED)).map((i) => i.key);
  const lost = all.filter((a) => a.error !== null);
  log(`${all.length - lost.length} of ${all.length} answers came whole. Spent over every run $${(spentMicrodollars(root) / 1e6).toFixed(4)} of $${CAPS_CAP_DOLLARS.toFixed(2)}.`);
  if (missed.length) log(`Not asked in full, for the cap: ${missed.join(', ')}`);
  return lost.length === 0 ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main(process.argv.slice(2));
