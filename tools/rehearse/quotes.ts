// `npm run quotes -- [--stub | --offline | --fresh] [--only <persona or case>]` (docs/plans/2026-12-28-staff-quotes-plan.md, Task 6): how each staff persona quotes.
//
// Sixteen cases are asked as the game asks them, on the tiers it uses, and rehearsals/quotes/<stamp>/result.json keeps each thread, the words as the model wrote
// them and the words as they would be posted, for the owner to judge. Model calls go through the rehearsal's cassette under rehearsals/quotes/cassette, with the
// rehearsal's modes and key, and no new call is made once the cap is reached. No database is touched.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHATTER_RULE, CHATTER_TOKENS, chatterPrompt, chatterSchema, repairChatter } from '../../engine/system/chatter.ts';
import type { Models } from '../../engine/system/model.ts';
import { DUTY_SPECS } from '../../engine/system/duties.ts';
import { tokenCounter } from '../../engine/system/tokens.ts';
import type { Trim } from '../../engine/system/validate.ts';
import type { Instance } from '../../engine/rules/types.ts';
import { instance as dividedWorld } from '../../instances/divided-world/index.ts';
import { quoteCases, type QuoteCase, type QuotePost } from '../../instances/divided-world/rehearsal/quote-cases.ts';
import { price } from '../../supabase/functions/_shared/models/prices.ts';
import { rehearsalApiKey } from './key.ts';
import { rehearsalModels, type Mode } from './models.ts';

export const USAGE = `Usage: npm run quotes -- [--stub | --offline | --fresh] [--only <persona or case>]
  Sixteen cases: three turns for each staff persona and one visit by ONTOPIC, to judge how each quotes. --only takes a persona's key or a case's.
  The default mode records: it replays what the cassette holds and makes live calls, paid and capped, for the rest.
  record and fresh need ANTHROPIC_API_KEY in the environment; where a network proxy holds the key, set it to "placeholder".
  --stub makes no call and prints what a live run would cost at most. It exits 1 when anything failed or was not asked.`;

const CAP_DOLLARS = 2;
const NOT_ASKED = 'Not asked: the cost cap was reached before this was asked.';
/** A rough count, only for the estimate: what a live call is billed comes from the provider's usage block. */
const CHARS_A_TOKEN = 3.5;

export type Parsed = { readonly ok: true; readonly mode: Mode; readonly only: string | null } | { readonly ok: false; readonly error: string };

const MODES: Readonly<Record<string, Mode>> = { '--stub': 'stub', '--offline': 'offline', '--fresh': 'fresh' };
const refuse = (what: string): Parsed => ({ ok: false, error: `${what}\n${USAGE}` });
const picked = (cases: readonly QuoteCase[], only: string | null): QuoteCase[] => cases.filter((c) => only === null || c.key === only || c.staff === only);

export function parseArgs(argv: readonly string[]): Parsed {
  let mode: Mode | undefined;
  let only: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (Object.hasOwn(MODES, arg)) {
      if (mode) return refuse('Give one of --stub, --offline, --fresh, not several.');
      mode = MODES[arg];
    } else if (arg === '--only') {
      if (only !== null) return refuse('Give --only once.');
      const value = argv[++i];
      if (value === undefined || value.startsWith('--')) return refuse('--only needs a persona or a case.');
      if (picked(quoteCases(dividedWorld), value).length === 0) return refuse(`No persona or case "${value}".`);
      only = value;
    } else return refuse(arg.startsWith('--') ? `Unknown flag ${arg}.` : `Unexpected argument "${arg}".`);
  }
  return { ok: true, mode: mode ?? 'record', only };
}

/** What one case came to: the words as the model wrote them and as they would be posted, or why it has none. */
export interface Item {
  readonly key: string;
  readonly staff: string;
  readonly persona: string;
  readonly about: string;
  readonly title: string;
  readonly posts: readonly QuotePost[];
  readonly raw: string | null;
  readonly words: string | null;
  readonly trims: readonly Trim[];
  readonly error: string | null;
}

function ask(c: QuoteCase): Parameters<Models['chat']>[0] {
  const frame = chatterPrompt(c.input);
  return {
    duty: c.duty, tier: DUTY_SPECS[c.duty].tier, staff: c.staff, system: frame.system, messages: [{ role: 'user', content: frame.message }],
    schema: chatterSchema({ askedTitle: false, offered: [] }), rules: CHATTER_RULE, maxTokens: CHATTER_TOKENS,
  };
}

export interface RunInput {
  readonly instance: Instance;
  readonly cases: readonly QuoteCase[];
  readonly models: Models;
  readonly capReached: () => boolean;
}

export async function runQuotes(o: RunInput): Promise<Item[]> {
  const items: Item[] = [];
  for (const c of o.cases) {
    const item = { key: c.key, staff: c.staff, persona: c.persona, about: c.about, title: c.title, posts: c.posts };
    let raw: string | null = null;
    let trims: readonly Trim[] = [];
    try {
      if (o.capReached()) throw new Error(NOT_ASKED);
      const { value } = await o.models.chat(ask(c));
      const words = (value as { words?: unknown } | null)?.words;
      raw = typeof words === 'string' ? words : JSON.stringify(value);
      const most = c.input.length?.most;
      const repaired = repairChatter(value, {
        postMaxLength: o.instance.settings.postMaxLength, titleMaxLength: o.instance.settings.titleMaxLength, askedTitle: false, offered: [],
        quotable: c.input.read!.posts, ...(most === undefined ? {} : { wordsMost: most }),
      });
      trims = repaired.trims;
      if (!repaired.ok) throw new Error(`the answer was rejected: ${repaired.path || 'the answer'} ${repaired.predicate}`);
      items.push({ ...item, raw, words: repaired.answer.words, trims, error: null });
    } catch (e) {
      items.push({ ...item, raw, words: null, trims, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return items;
}

/** The most a live run of these cases costs, in dollars: every prompt at a rough token count, every answer as long as it may be, at the standard rate. */
export function estimateDollars(cases: readonly QuoteCase[], instance: Instance): number {
  return cases.reduce((sum, c) => {
    const r = ask(c);
    const inputTokens = Math.ceil((r.system.length + r.messages[0]!.content.length + JSON.stringify(r.schema).length) / CHARS_A_TOKEN);
    return sum + price('anthropic', instance.settings.modelTiers[r.tier], { serviceTier: 'standard', inputTokens, outputTokens: r.maxTokens });
  }, 0) / 1e6;
}

export function resultText(items: readonly Item[], instance: Instance): string {
  // The file names tiers only: a provider's error may carry a model's id.
  return Object.entries(instance.settings.modelTiers)
    .reduce((text, [tier, model]) => text.replaceAll(model, `the ${tier} tier`), `${JSON.stringify({ cases: items }, null, 2)}\n`)
    .replace(/\bclaude-[a-z0-9.-]*[a-z0-9]/g, 'a model');
}

export const exitCode = (items: readonly Item[]): number => (items.every((i) => i.error === null) ? 0 : 1);

export interface Ran { readonly items: readonly Item[]; readonly liveMicrodollars: number }

/** Asks the cases of the real models, through the cassette. */
async function live(mode: Mode, env: NodeJS.ProcessEnv, cases: readonly QuoteCase[]): Promise<Ran> {
  const { settings } = dividedWorld;
  const factory = rehearsalModels({ mode, dir: join('rehearsals', 'quotes', 'cassette'), cap: { dollars: CAP_DOLLARS } });
  const models = factory((name) => ({ ANTHROPIC_API_KEY: rehearsalApiKey(mode, env) } as Record<string, string>)[name], async () => {}, {
    tiers: settings.modelTiers, oldVoice: { window: settings.oldVoiceWindow, count: tokenCounter(settings.oldVoiceTokenizer) },
  });
  const items = await runQuotes({ instance: dividedWorld, cases, models, capReached: () => factory.cap.reached() });
  return { items, liveMicrodollars: factory.cap.liveMicrodollars() };
}

export async function main(argv: readonly string[], o: { readonly env?: NodeJS.ProcessEnv; readonly out?: string; readonly log?: (line: string) => void; readonly run?: typeof live } = {}): Promise<number> {
  const env = o.env ?? process.env;
  const log = o.log ?? ((line: string) => console.log(line));
  const complain = o.log ?? ((line: string) => console.error(line));
  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    complain(parsed.error);
    return 2;
  }
  const { mode } = parsed;
  if ((mode === 'record' || mode === 'fresh') && !env['ANTHROPIC_API_KEY']?.trim()) {
    complain(`ANTHROPIC_API_KEY is not set, and ${mode} mode makes paid calls; nothing was asked. Where a network proxy holds the key, set it to "placeholder".\n${USAGE}`);
    return 2;
  }
  const cases = picked(quoteCases(dividedWorld), parsed.only);
  if (mode === 'stub') log(`estimate of a live run of ${cases.length} cases: at most $${estimateDollars(cases, dividedWorld).toFixed(4)}`);
  const { items, liveMicrodollars } = await (o.run ?? live)(mode, env, cases);
  const dir = join(o.out ?? join('rehearsals', 'quotes'), new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'result.json'), resultText(items, dividedWorld));
  log(join(dir, 'result.json'));
  log(`${items.filter((i) => i.error === null).length} of ${items.length} answered; live spend $${(liveMicrodollars / 1e6).toFixed(4)}`);
  return exitCode(items);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main(process.argv.slice(2));
