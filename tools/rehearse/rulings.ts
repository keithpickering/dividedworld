// `npm run rulings -- --run <name>`, `npm run rulings -- --stub` and `npm run rulings -- --record <run>[,<run2>] --out <file>` (issue #2910):
// whether a decision the staff give on a request comes out of the repair as it was given.
//
// The written requests (instances/divided-world/rehearsal/ruling-cases.ts) are asked by the pass trial's harness (passes.ts), three times each, with its cassettes, its ledger and its hold before each call, under a
// folder and a cap of their own: $0.30 over every run there ever is here. Each answer is then read back from the cassette and repaired as a turn repairs it. No database is touched.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { repairChatter } from '../../engine/system/chatter.ts';
import { turnChoice } from '../../engine/system/pass.ts';
import { tokenCounter } from '../../engine/system/tokens.ts';
import type { Instance } from '../../engine/rules/types.ts';
import { instance as dividedWorld } from '../../instances/divided-world/index.ts';
import type { PassCase } from '../../instances/divided-world/rehearsal/pass-cases.ts';
import { rulingCases } from '../../instances/divided-world/rehearsal/ruling-cases.ts';
import { PLACEHOLDER_KEY } from './key.ts';
import { rehearsalModels } from './models.ts';
import { ASKS, mayPass, passAsk, reservedMicrodollars, runPasses, scrubbed, spentMicrodollars } from './passes.ts';

export const USAGE = `Usage: npm run rulings -- --run <name>
       npm run rulings -- --stub
       npm run rulings -- --record <run>[,<run2>] --out <file.md>
  Asks each written request three times, as the run asks a turn, and counts the decisions given, kept, passed up and dropped. A live run makes paid calls with DIVIDED_ANTHROPIC_KEY, never more than $0.30 over every run together.`;

export const RULING_CAP_DOLLARS = 0.3;
const ROOT = join('rehearsals', 'rulings');
const RUN_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** What became of the decision in one answer. `kept`: written as it was given. `confer`: a grant whose move did not hold, passed up. `dropped`: nothing written. `none`: the answer gave none. */
export type Outcome = 'kept' | 'confer' | 'dropped' | 'none' | 'passed' | 'no answer';
export interface Ruled {
  readonly outcome: Outcome;
  /** The `request` block as the model gave it. */
  readonly given: unknown;
  /** The predicate that dropped it or passed it up, and every trim made of the block. */
  readonly why: string | null;
  readonly trims: readonly string[];
  readonly words: string;
}

/** One answer's decision, from what the model gave to what `write_staff_turn` would be handed. */
export function ruled(c: PassCase, value: unknown, instance: Instance): Ruled {
  if (turnChoice(value, mayPass(c)) === 'pass') return { outcome: 'passed', given: null, why: null, trims: [], words: '' };
  const given = (value as { request?: unknown } | null)?.request ?? null;
  const { postMaxLength, titleMaxLength } = instance.settings;
  const most = c.input.length?.most;
  const r = repairChatter(value, { postMaxLength, titleMaxLength, askedTitle: false, offered: [], quotable: c.input.read!.posts, ruling: c.ruling!.facts, ...(most === undefined ? {} : { wordsMost: most }) });
  const trims = r.trims.filter((t) => t.path.startsWith('request')).map((t) => `${t.path} ${t.predicate}`);
  if (!r.ok) return { outcome: given === null ? 'no answer' : 'dropped', given, why: `${r.path || 'the answer'} ${r.predicate}`, trims, words: '' };
  const { words, request } = r.answer;
  if (given === null) return { outcome: 'none', given, why: null, trims, words };
  if (!request) return { outcome: 'dropped', given, why: trims.at(-1) ?? null, trims, words };
  const passedUp = trims.indexOf('request.ruling fulfillToConfer');
  return passedUp < 0 ? { outcome: 'kept', given, why: null, trims, words } : { outcome: 'confer', given, why: trims[passedUp + 1] ?? null, trims, words };
}

export interface RulingItem {
  readonly key: string;
  readonly persona: string;
  readonly office: string;
  readonly answers: number;
  readonly why: string;
  readonly title: string;
  readonly posts: PassCase['posts'];
  readonly asks: readonly Ruled[];
}

/** Each case's answers, read back from a run's cassette and repaired. An ask the cassette does not hold (never made, or it came to nothing) says so. */
export async function readRulings(cases: readonly PassCase[], dir: string, instance: Instance): Promise<RulingItem[]> {
  const { settings } = instance;
  const askers = Array.from({ length: ASKS }, (_, n) => rehearsalModels({ mode: 'offline', dir: join(dir, 'cassette', String(n + 1)), cap: { dollars: 0 } })(
    (name) => (name === 'ANTHROPIC_API_KEY' ? PLACEHOLDER_KEY : undefined), async () => {}, { tiers: settings.modelTiers, oldVoice: { window: settings.oldVoiceWindow, count: tokenCounter(settings.oldVoiceTokenizer) } },
  ));
  return Promise.all(cases.map(async (c): Promise<RulingItem> => ({
    key: c.key, persona: c.persona, office: c.input.office, answers: c.input.read!.answered.length, why: c.why, title: c.title, posts: c.posts,
    asks: await Promise.all(askers.map((m) => m.chat(passAsk(c)).then(({ value }) => ruled(c, value, instance), (e: Error): Ruled => ({ outcome: 'no answer', given: null, why: e.message, trims: [], words: '' })))),
  })));
}

/* ------------------------------------------------------------------------------------------------ the record -------- */

const quoted = (text: string): string => text.replace(/@\[([^\]\n]+)\]\([0-9a-f-]{36}\)/g, '@$1').split('\n').map((l) => (l === '' ? '>' : `> ${l.replaceAll('<', '\\<')}`)).join('\n');
const OUTCOMES: readonly Outcome[] = ['kept', 'confer', 'dropped', 'none', 'passed', 'no answer'];
export const tally = (asks: readonly Ruled[]): Record<Outcome | 'given', number> => {
  const count = Object.fromEntries(OUTCOMES.map((o) => [o, asks.filter((a) => a.outcome === o).length])) as Record<Outcome, number>;
  return { ...count, given: count.kept + count.confer + count.dropped };
};

function runText(name: string, items: readonly RulingItem[], instance: Instance): string {
  const boards = rulingCases(instance).find((c) => c.ruling!.facts.office === 'boss')!.input.ruling!;
  /** What the model gave, with a board's id beside its address so that a reader can follow it. */
  const shown = (given: unknown): string => JSON.stringify(given).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (id) => new RegExp(`([\\w-]+) \\(${id}\\)`).exec(boards)?.[1] ?? id);
  const row = (label: string, asks: readonly Ruled[]): string => { const t = tally(asks); return `| ${label} | ${asks.length} | ${t.given} | ${t.kept} | ${t.confer} | ${t.dropped} | ${t.none} | ${t.passed} | ${t['no answer']} |`; };
  const all = items.flatMap((i) => i.asks);
  const personas = [...new Set(items.map((i) => i.persona))];
  const reasons = items.flatMap((i) => i.asks.flatMap((a, n) => (a.outcome === 'confer' || a.outcome === 'dropped' ? [`- ${i.key}, ask ${n + 1}: ${a.outcome}, ${a.why}.`] : [])));
  return [
    `## Run ${name}`,
    ['| Asked | Asks | Decisions given | Kept as given | Passed up | Dropped | No decision | Passed over | No answer |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |', ...personas.map((p) => row(p, items.filter((i) => i.persona === p).flatMap((i) => i.asks))), row('All', all)].join('\n'),
    '### Every decision passed up or dropped, with its reason',
    reasons.length ? reasons.join('\n') : 'None.',
    '### Every request',
    ...items.flatMap((i) => [
      `#### ${i.title} (${i.key})`,
      `${i.persona}, as ${i.office === 'boss' ? 'the Boss' : 'a Mod'}. ${i.why}`,
      ...i.posts.map((p, n) => `**${p.name}** (post #${n + 1}${n >= i.posts.length - i.answers ? ', answering' : ''})\n\n${quoted(p.body)}`),
      ...i.asks.map((a, n) => [`Ask ${n + 1}: ${a.outcome}${a.why ? `, ${a.why}` : ''}.${a.trims.length ? ` Trims: ${a.trims.join('; ')}.` : ''}`, ...(a.given === null ? [] : [`Given: \`${shown(a.given).replaceAll('`', "'")}\``]), ...(a.words ? [quoted(a.words)] : [])].join('\n\n')),
    ]),
  ].join('\n\n');
}

export const rulingsText = (runs: readonly { readonly name: string; readonly items: readonly RulingItem[] }[], instance: Instance = dividedWorld): string => scrubbed(`${['# The rulings, as the models gave them', ...runs.map((r) => runText(r.name, r.items, instance))].join('\n\n')}\n`, instance);

/* ------------------------------------------------------------------------------------------------ the command ------- */

export async function main(argv: readonly string[], o: { readonly env?: Readonly<Record<string, string | undefined>>; readonly root?: string; readonly log?: (line: string) => void; readonly transport?: typeof fetch } = {}): Promise<number> {
  const root = o.root ?? ROOT;
  const log = o.log ?? ((line: string) => console.log(line));
  const [mode, value, flag, out, ...more] = argv;
  const names = value?.split(',') ?? [];
  const well = more.length === 0 && (mode === '--stub' ? argv.length === 1 : names.every((n) => RUN_NAME.test(n)) && names.length > 0 && (mode === '--run' ? argv.length === 2 && names.length === 1 : mode === '--record' && flag === '--out' && out !== undefined));
  if (!well) {
    log(USAGE);
    return 2;
  }
  const cases = rulingCases(dividedWorld);
  if (mode === '--stub') {
    log(`${cases.length} requests, ${ASKS} asks each. The most held for one call is $${(Math.max(...cases.map((c) => reservedMicrodollars(passAsk(c), dividedWorld))) / 1e6).toFixed(4)}. Spent so far $${(spentMicrodollars(root) / 1e6).toFixed(4)} of the $${RULING_CAP_DOLLARS.toFixed(2)} no run passes.`);
    return 0;
  }
  if (mode === '--record') {
    writeFileSync(out!, rulingsText(names.map((name) => ({ name, items: JSON.parse(readFileSync(join(root, name, 'result.json'), 'utf8')) as RulingItem[] }))));
    log(out!);
    return 0;
  }
  const apiKey = (o.env ?? process.env)['DIVIDED_ANTHROPIC_KEY']?.trim();
  if (!apiKey) {
    log(`DIVIDED_ANTHROPIC_KEY is not set, and a live run makes paid calls; nothing was asked.\n${USAGE}`);
    return 2;
  }
  const name = names[0]!;
  const { notAsked } = await runPasses({ instance: dividedWorld, cases, root, name, mode: 'record', apiKey, capDollars: RULING_CAP_DOLLARS, ...(o.transport ? { transport: o.transport } : {}) });
  const items = await readRulings(cases, join(root, name), dividedWorld);
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, 'result.json'), scrubbed(`${JSON.stringify(items, null, 2)}\n`, dividedWorld, apiKey));
  const t = tally(items.flatMap((i) => i.asks));
  log(`${t.given} decisions given: ${t.kept} kept, ${t.confer} passed up, ${t.dropped} dropped. ${t.none} answers gave none, ${t.passed} passed over, ${t['no answer']} came to nothing. Spent over every run $${(spentMicrodollars(root) / 1e6).toFixed(4)} of $${RULING_CAP_DOLLARS.toFixed(2)}.`);
  if (notAsked.length) log(`Not asked in full, for the cap: ${notAsked.join(', ')}`);
  return t['no answer'] === 0 ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main(process.argv.slice(2));
