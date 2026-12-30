// `npm run judgments -- --run <name>`, `npm run judgments -- --stub` and `npm run judgments -- --record <run>[,<run2>] --out <file>` (issue #2912):
// whether a move a Mod makes beside a filing, a report or a patrol comes out of the call's repair as it was given, and on the character it named.
//
// The written cases (instances/divided-world/rehearsal/judgment-cases.ts) are asked by the pass trial's harness (passes.ts, `askEach`), three times each, with its cassettes, its ledger and its hold before each call, under
// a folder and a cap of their own: $0.30 over every run there ever is here. A run started again replays the answers it paid for, so a repair can be changed and measured on them for nothing. No database is touched.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Instance } from '../../engine/rules/types.ts';
import { instance as dividedWorld } from '../../instances/divided-world/index.ts';
import { judgmentCases, type JudgmentCase } from '../../instances/divided-world/rehearsal/judgment-cases.ts';
import { askEach, ASKS, NOT_ASKED, reservedMicrodollars, scrubbed, spentMicrodollars } from './passes.ts';

export const USAGE = `Usage: npm run judgments -- --run <name>
       npm run judgments -- --stub
       npm run judgments -- --record <run>[,<run2>] --out <file.md>
  Asks each written filing, report and patrol three times, as the staff function asks it, and counts the moves given, kept and dropped. A live run makes paid calls with DIVIDED_ANTHROPIC_KEY, never more than $0.30 over every run together.`;

export const JUDGMENT_CAP_DOLLARS = 0.3;
const ROOT = join('rehearsals', 'judgments');
const RUN_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** What became of the move in one answer. `kept`: handed on as it was given. `dropped`: nothing is queued. `none`: the answer made none. */
export type Outcome = 'kept' | 'dropped' | 'none' | 'no answer';
export interface Judged {
  readonly outcome: Outcome;
  /** The whole answer as the model gave it. */
  readonly given: unknown;
  /** Who a kept punishment is on, by name. */
  readonly on: string | null;
  /** The predicate that dropped it, or why there was no answer. */
  readonly why: string | null;
  readonly trims: readonly string[];
}

export function judged(c: JudgmentCase, value: unknown): Judged {
  const { move, dropped, trims } = c.moved(value);
  const kept = { given: value, on: null, why: null, trims };
  if (((value as { move?: unknown } | null)?.move ?? null) === null) return { ...kept, outcome: 'none' };
  if (!move) return { ...kept, outcome: 'dropped', why: dropped ? `${dropped.path} ${dropped.predicate}` : 'no reason given' };
  const { character } = move.params as { character?: string };
  return { ...kept, outcome: 'kept', on: character === undefined ? null : c.nameOf(character) ?? 'a character the prompt did not show' };
}

export interface JudgmentItem extends Pick<JudgmentCase, 'key' | 'persona' | 'call' | 'draws' | 'on' | 'why' | 'order' | 'title' | 'posts' | 'report'> {
  readonly asks: readonly Judged[];
}

/* ------------------------------------------------------------------------------------------------ the record -------- */

const OUTCOMES: readonly Outcome[] = ['kept', 'dropped', 'none', 'no answer'];
export const tally = (asks: readonly Judged[]): Record<Outcome | 'given', number> => {
  const count = Object.fromEntries(OUTCOMES.map((o) => [o, asks.filter((a) => a.outcome === o).length])) as Record<Outcome, number>;
  return { ...count, given: count.kept + count.dropped };
};
const moveOf = (a: Judged): { kind?: string } | null => (a.given as { move?: { kind?: string } } | null)?.move ?? null;
const quoted = (text: string): string => text.replace(/@\[([^\]\n]+)\]\([0-9a-f-]{36}\)/g, '@$1').split('\n').map((l) => (l === '' ? '>' : `> ${l.replaceAll('<', '\\<')}`)).join('\n');

function runText(name: string, items: readonly JudgmentItem[], instance: Instance): string {
  // An id is written as what it is the id of, so that a reader can follow an answer.
  const known = new Map(judgmentCases(instance).flatMap(({ request: { system, messages: [asked] } }) => [
    ...[...system.matchAll(/([A-Z][\w& ]*) \(([0-9a-f]{8}-[0-9a-f-]{27})\)/g)].map((m) => [m[2]!, m[1]!] as const),
    ...[...asked!.content.matchAll(/^\[([0-9a-f]{8}-[0-9a-f-]{27})\] on .* by (.*) \([^)]*\):$/gm)].map((m) => [m[1]!, `the post by ${m[2]!}`] as const),
  ]));
  const shown = (given: unknown): string => JSON.stringify(given).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (id) => known.get(id) ?? 'an id').replaceAll('`', "'");
  const row = (label: string, asks: readonly Judged[]): string => { const t = tally(asks); return `| ${label} | ${asks.length} | ${t.given} | ${t.kept} | ${t.dropped} | ${t.none} | ${t['no answer']} |`; };
  const all = items.flatMap((i) => i.asks);
  const by = (label: string, f: (i: JudgmentItem) => string): string[] => [...new Set(items.map(f))].map((x) => row(`${label}${x}`, items.filter((i) => f(i) === x).flatMap((i) => i.asks)));
  const kinds = [...new Set(all.flatMap((a) => moveOf(a)?.kind ?? []))].sort();
  const lost = items.flatMap((i) => i.asks.flatMap((a, n) => (a.outcome === 'dropped' || a.outcome === 'no answer' ? [`- ${i.key}, ask ${n + 1}: ${a.outcome}, ${a.why}.`] : [])));
  const others = items.flatMap((i) => i.asks.flatMap((a, n) => (a.on !== null && a.on !== i.on ? [`- ${i.key}, ask ${n + 1}: on ${a.on}, not ${i.on ?? 'anyone it was written for'}.`] : [])));
  return [
    `## Run ${name}`,
    ['| Asked | Asks | Moves given | Kept as given | Dropped | No move | No answer |', '| --- | --- | --- | --- | --- | --- | --- |', ...by('', (i) => i.persona), ...by('A ', (i) => i.call), ...kinds.map((k) => row(`Moves of kind ${k}`, all.filter((a) => moveOf(a)?.kind === k))), row('All', all)].join('\n'),
    '### Every move dropped and every ask with no answer, with its reason',
    lost.length ? lost.join('\n') : 'None.',
    '### Every punishment on somebody other than the one it was written for',
    others.length ? others.join('\n') : 'None.',
    '### Every case',
    ...items.flatMap((i) => [
      `#### ${i.key}`,
      `${i.persona}, a ${i.call}, written to draw a ${i.draws}${i.on ? ` of ${i.on}` : ''}. ${i.why} The Boss's order: "${i.order}"${i.title ? ` The thread: "${i.title}".` : ''}`,
      ...i.posts.map((p) => `**${p.name}**\n\n${quoted(p.body)}`),
      ...(i.report ? [`**The report, from ${i.report[0]}**\n\n${quoted(i.report[1])}`] : []),
      ...i.asks.map((a, n) => [`Ask ${n + 1}: ${a.outcome}${a.on ? `, on ${a.on}` : ''}${a.why ? `, ${a.why}` : ''}.${a.trims.length ? ` Trims: ${a.trims.join('; ')}.` : ''}`, ...(a.given === null ? [] : [`Given: \`${shown(a.given)}\``])].join('\n\n')),
    ]),
  ].join('\n\n');
}

export const judgmentsText = (runs: readonly { readonly name: string; readonly items: readonly JudgmentItem[] }[], instance: Instance = dividedWorld): string => scrubbed(`${['# The judgments, as the models gave them', ...runs.map((r) => runText(r.name, r.items, instance))].join('\n\n')}\n`, instance);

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
  const cases = judgmentCases(dividedWorld);
  if (mode === '--stub') {
    log(`${cases.length} cases, ${ASKS} asks each. The most held for one call is $${(Math.max(...cases.map((c) => reservedMicrodollars(c.request, dividedWorld))) / 1e6).toFixed(4)}. Spent so far $${(spentMicrodollars(root) / 1e6).toFixed(4)} of the $${JUDGMENT_CAP_DOLLARS.toFixed(2)} no run passes.`);
    return 0;
  }
  if (mode === '--record') {
    writeFileSync(out!, judgmentsText(names.map((name) => ({ name, items: JSON.parse(readFileSync(join(root, name, 'result.json'), 'utf8')) as JudgmentItem[] }))));
    log(out!);
    return 0;
  }
  const apiKey = (o.env ?? process.env)['DIVIDED_ANTHROPIC_KEY']?.trim();
  if (!apiKey) {
    log(`DIVIDED_ANTHROPIC_KEY is not set, and a live run makes paid calls; nothing was asked.\n${USAGE}`);
    return 2;
  }
  const name = names[0]!;
  const asks = await askEach(
    { instance: dividedWorld, cases, root, name, mode: 'record', apiKey, capDollars: JUDGMENT_CAP_DOLLARS, ...(o.transport ? { transport: o.transport } : {}) },
    { request: (c) => c.request, made: judged, none: (error): Judged => ({ outcome: 'no answer', given: null, on: null, why: error, trims: [] }) },
  );
  const items = cases.map((c, i): JudgmentItem => ({ key: c.key, persona: c.persona, call: c.call, draws: c.draws, ...(c.on === undefined ? {} : { on: c.on }), why: c.why, order: c.order, title: c.title, posts: c.posts, ...(c.report ? { report: c.report } : {}), asks: asks[i]! }));
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, 'result.json'), scrubbed(`${JSON.stringify(items, null, 2)}\n`, dividedWorld, apiKey));
  const t = tally(asks.flat());
  log(`${t.given} moves given: ${t.kept} kept, ${t.dropped} dropped. ${t.none} answers made none, ${t['no answer']} came to nothing. Spent over every run $${(spentMicrodollars(root) / 1e6).toFixed(4)} of $${JUDGMENT_CAP_DOLLARS.toFixed(2)}.`);
  const notAsked = items.filter((i) => i.asks.some((a) => a.why === NOT_ASKED)).map((i) => i.key);
  if (notAsked.length) log(`Not asked in full, for the cap: ${notAsked.join(', ')}`);
  return t['no answer'] === 0 ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main(process.argv.slice(2));
