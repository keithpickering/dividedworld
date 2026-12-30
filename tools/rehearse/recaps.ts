// `npm run recaps -- --run <name>`, `npm run recaps -- --stub` and `npm run recaps -- --record <run>[,<run2>] --out <file>` (issue #2920):
// whether an opinion, a grudge or a favorite a persona gives in its recap comes out of the recaps' own run as it was given, and on the character it named, above all one it never met.
//
// The written days (instances/divided-world/rehearsal/recap-cases.ts) go through `runRecaps` (supabase/functions/meet/recaps.ts) over a stand-in for the database that holds the one day, so the prompt, the reads of who
// was shown and the repair are the board's. They are asked by the pass trial's harness (passes.ts, `askEach`), twice each, with its cassettes, its ledger and its hold before each call, under a folder and a cap of their
// own: $0.30 over every run there ever is here. Each call is sent once and never again, so what is held for it is one attempt at its most. A run started again replays the answers it paid for. No database is touched.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Instance } from '../../engine/rules/types.ts';
import type { Memory, MemoryChanges } from '../../engine/system/memory.ts';
import { AnswerRejected } from '../../supabase/functions/_shared/models/index.ts';
import type { ChatRequest, Models } from '../../engine/system/model.ts';
import { phaseAt } from '../../engine/system/phases.ts';
import type { DayRecord } from '../../engine/system/recap.ts';
import type { Trim } from '../../engine/system/validate.ts';
import { instance as dividedWorld } from '../../instances/divided-world/index.ts';
import { RECAP_CASES, type RecapCase } from '../../instances/divided-world/rehearsal/recap-cases.ts';
import { runRecaps, type RecapArgs, type RecapRun } from '../../supabase/functions/meet/recaps.ts';
import type { Db } from '../../supabase/functions/_shared/rpc.ts';
import { askEach, attemptMicrodollars, NOT_ASKED, scrubbed, spentMicrodollars } from './passes.ts';

export const USAGE = `Usage: npm run recaps -- --run <name>
       npm run recaps -- --stub
       npm run recaps -- --record <run>[,<run2>] --out <file.md>
  Asks each written day's recap twice, as the meeting function asks it, and counts the opinions, grudges and favorites given, kept and dropped. A live run makes paid calls with DIVIDED_ANTHROPIC_KEY, never more than $0.30 over every run together.`;

export const RECAP_CAP_DOLLARS = 0.3;
export const RECAP_ASKS = 2;
const ROOT = join('rehearsals', 'recaps');
const RUN_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/* -------------------------------------------------------------------------------------------- a written day -------- */

const HOUR = 3_600_000;
const SLOT_AT = Date.parse('2026-12-30T09:00:00.000Z');
const ago = (hours: number): string => new Date(SLOT_AT - hours * HOUR).toISOString();
const id = (n: number): string => `0c4a8000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export interface WrittenDay {
  readonly case: RecapCase;
  readonly persona: string;
  /** A character's name by its id, and an id by its name. */
  readonly nameOf: (id: string) => string | null;
  readonly idOf: (name: string) => string;
  readonly memory: Memory;
  /** The recap's call, as the run makes it. */
  readonly request: ChatRequest;
  /** The run with this answer in the model's place: what it says of itself, and what it would have stored. */
  readonly applied: (value: unknown) => Promise<{ readonly run: RecapRun; readonly memory: Memory | null; readonly favorites: readonly string[] }>;
}

/** The recap's run over the one written day, with `reply` in the model's place. Every read answers as the SQL does for such a day: no diary, loose end, note, career or word. */
async function runDay(instance: Instance, c: RecapCase, record: DayRecord, memory: Memory, names: ReadonlyMap<string, string>, casters: readonly { id: string; character: string }[], reply: (r: ChatRequest) => unknown) {
  let stored: { memory: Memory | null; profile: { favorites: string[] } | null } = { memory: null, profile: null };
  const answers: Readonly<Record<string, (args: Record<string, unknown>) => unknown>> = {
    staff_day_last: () => null, staff_day_done: () => false, staff_day_record: () => record, boss_dealings: () => null, staff_days_recent: () => [], site_activity: () => ({ posts: 10, medianDay: 10 }),
    staff_memory_latest: () => memory, staff_diary: () => [], staff_loose_ends: () => [], staff_notes_recent: () => [], staff_career: () => ({ led: [], offices: [] }), post_plays: () => ({ plays: casters, counts: [] }),
    character_faces: (a) => Object.fromEntries((a['ids'] as string[]).map((x) => [x, { name: names.get(x)!, pronouns: null }])),
    public_characters: (a) => (a['ids'] as string[]).filter((x) => names.has(x)),
    apply_recap: (a) => { stored = a as unknown as typeof stored; return true; },
  };
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      const read = answers[fn];
      if (!read) throw new Error(`the written day has no ${fn}`);
      return read(args) as T;
    },
  };
  const models = { chat: async (r: ChatRequest) => ({ value: reply(r) }), complete: async () => { throw new Error('a recap asks no completion'); } } as unknown as Models;
  const season = { startsAt: SLOT_AT - 30 * 24 * HOUR, endsAt: SLOT_AT + 60 * 24 * HOUR };
  const args: RecapArgs = { meeting: 1, slotAt: SLOT_AT, sinceAt: SLOT_AT - 24 * HOUR, context: { season, boss: null }, offices: { [c.staff]: 'member' }, phase: phaseAt(season, SLOT_AT, instance.settings, undefined), farewell: false };
  const [run] = await runRecaps(db, models, instance, args, []);
  return { run: run!, memory: stored.memory, favorites: stored.profile?.favorites ?? [] };
}

export async function writtenDays(instance: Instance = dividedWorld): Promise<WrittenDay[]> {
  return Promise.all(RECAP_CASES.map(async (c, n): Promise<WrittenDay> => {
    const ids = new Map<string, string>();
    const idOf = (name: string): string => {
      if (!ids.has(name)) ids.set(name, id(100 + n * 20 + ids.size));
      return ids.get(name)!;
    };
    const tagged = (body: string): string => body.replace(/\{([^}|]+)(?:\|([^}]+))?\}/g, (_, says: string, on: string | undefined) => `@[${says}](${idOf(on ?? says)})`);
    const act = (k: number): string => id(2000 + n * 40 + k);
    const posts = [...(c.beside ?? []).map((p) => [...p, false] as const), ...c.answers.map((p) => [...p, true] as const)]
      .map(([name, body, answers], k) => ({ act: act(k + 1), character: idOf(name), name, seq: k + 2, at: ago(10 - k), text: tagged(body), answers }));
    const casters = (c.cards ?? []).map(([by], k) => ({ id: act(30 + k), character: idOf(by) }));
    const record: DayRecord = {
      acts: [{
        act: act(0), kind: 'post', thread: id(9000 + n), title: c.title, seq: 1, at: ago(12), text: c.own, reactions: {},
        plays: (c.cards ?? []).map(([by, card], k) => ({ play: act(30 + k), card, at: ago(6), by, config: {}, state: {}, text: null, covered: null })),
        answers: posts.filter((p) => p.answers).reverse().map(({ act: a, character, name, at, text }) => ({ act: a, character, name, at, text, quotes: false })),
      }],
      threads: [{ thread: id(9000 + n), title: c.title, board: 'General', posts: posts.length + 1, shown: posts.map(({ answers: _, ...p }) => ({ ...p, plays: [], reactions: {} })) }],
      crowd: { counts: { excitedPositive: 2, excitedNegative: 1, calmPositive: 1, boredNegative: 0 }, top: [] }, wrote: 1, notes: 0, answered: c.answers.length,
    };
    const memory: Memory = {
      hobby: { name: 'keeping a tidy desk', since: '2026-12-01', from: 'nobody in particular' }, realWorld: [], marks: [],
      opinions: c.opinions.map(([of, score, note]) => ({ character: idOf(of), score, note, at: '2026-12-20' })), grudges: (c.grudges ?? []).map(([against, note]) => ({ character: idOf(against), note, at: '2026-12-20' })),
    };
    const names = new Map([...ids].map(([name, x]) => [x, name]));
    const go = (reply: (r: ChatRequest) => unknown) => runDay(instance, c, record, memory, names, casters, reply);
    let request: ChatRequest | undefined;
    await go((r) => { request = r; throw new AnswerRejected('only the request is wanted', 'unasked'); });
    return { case: c, persona: instance.system.roster.find((p) => p.key === c.staff)!.name, nameOf: (x) => names.get(x) ?? null, idOf, memory, request: request!, applied: (value) => go(() => value) };
  }));
}

/* ------------------------------------------------------------------------------------------- what was kept -------- */

export type Kind = 'opinion' | 'grudge' | 'favorite' | 'let go';
/** One character one answer named, and what became of it. */
export interface Named {
  readonly kind: Kind;
  /** The name as the persona gave it. */
  readonly given: string;
  readonly kept: boolean;
  /** Who a kept one is on, by name, and whether the persona held nothing of them before. */
  readonly on: string | null;
  readonly isNew: boolean;
  /** The predicate that dropped it. */
  readonly why: string | null;
}
export interface Judged {
  /** `written`, `failed` with its predicate, or `no answer` with the reason. */
  readonly outcome: string;
  readonly given: unknown;
  readonly named: readonly Named[];
  /** Every bound the run cut or dropped, a name's among them. */
  readonly trims: readonly string[];
}

/** What the run kept of an answer. An entry is kept where the stored memory (or profile) holds it as this answer wrote it; one the run says nothing of and did not keep was past the changes a recap may make. */
export async function judged(d: WrittenDay, value: unknown): Promise<Judged> {
  const { run, memory, favorites } = await d.applied(value);
  const trims: readonly Trim[] = run.trims ?? [];
  const { changes = {}, profile } = value as { changes?: MemoryChanges; profile?: { favorites?: readonly string[] } };
  const held = new Set([...d.memory.opinions, ...d.memory.grudges].map((e) => e.character));
  const named = (kind: Kind, given: string, path: string, on: string | undefined): Named => ({
    kind, given, kept: on !== undefined, on: on === undefined ? null : d.nameOf(on), isNew: on !== undefined && !held.has(on), why: on !== undefined ? null : trims.find((t) => t.path === path)?.predicate ?? (kind === 'let go' ? 'not held, or past the most changes' : 'past the most changes'),
  });
  const gone = (before: readonly { character: string }[], after: readonly { character: string }[] | undefined): string[] => (after === undefined ? [] : before.map((e) => e.character).filter((x) => !after.some((e) => e.character === x)));
  /** The one let go that this name is of; the prompt's name for a character begins with the name itself. */
  const letGo = (list: readonly string[], given: string): string | undefined => list.find((x) => given.includes(x) || given.trim().toLowerCase().startsWith(d.nameOf(x)!.toLowerCase()));
  const [opinionsGone, grudgesGone] = [gone(d.memory.opinions, memory?.opinions), gone(d.memory.grudges, memory?.grudges)];
  /** Who one name is on: the run is asked again with that name alone, so a repeat or a like note beside it cannot be taken for it. */
  const whose = async (name: string): Promise<string | undefined> => (await d.applied({ ...(value as object), changes: undefined, profile: { interests: [], favorites: [name], mood: '', signature: '' } })).favorites[0];
  const on = async (name: string, path: string, list: readonly string[] | undefined): Promise<string | undefined> => {
    const who = trims.some((t) => t.path === path) ? undefined : await whose(name);
    return who !== undefined && list?.includes(who) ? who : undefined;
  };
  const withNote = (list: readonly { character: string; note: string }[] | undefined, note: string): string[] => (list ?? []).filter((e) => e.note === note).map((e) => e.character);
  return {
    outcome: run.outcome === 'written' ? 'written' : `${run.outcome}${run.predicate ? `, ${run.predicate}` : ''}`, given: value, trims: trims.map((t) => `${t.path} ${t.predicate}`),
    named: [
      ...(await Promise.all((changes.opinions ?? []).map(async (o, i) => named('opinion', o.character, `changes.opinions[${i}]`, await on(o.character, `changes.opinions[${i}]`, withNote(memory?.opinions, o.note)))))),
      ...(await Promise.all((changes.grudges ?? []).map(async (g, i) => named('grudge', g.character, `changes.grudges[${i}]`, await on(g.character, `changes.grudges[${i}]`, withNote(memory?.grudges, g.note)))))),
      ...(changes.dropOpinions ?? []).map((g) => named('let go', g, '', letGo(opinionsGone, g))),
      ...(changes.dropGrudges ?? []).map((g) => named('let go', g, '', letGo(grudgesGone, g))),
      ...(await Promise.all((profile?.favorites ?? []).map(async (g, i) => named('favorite', g, `profile.favorites[${i}]`, await on(g, `profile.favorites[${i}]`, favorites))))),
    ],
  };
}

export interface RecapItem {
  readonly key: string;
  readonly asks: readonly Judged[];
}

/* ------------------------------------------------------------------------------------------------ the record -------- */

export interface Tally { readonly given: number; readonly kept: number; readonly dropped: number; readonly keptNew: number }
export const tally = (named: readonly Named[]): Tally => ({ given: named.length, kept: named.filter((n) => n.kept).length, dropped: named.filter((n) => !n.kept).length, keptNew: named.filter((n) => n.kept && n.isNew).length });
const quoted = (text: string): string => text.split('\n').map((l) => (l === '' ? '>' : `> ${l.replaceAll('<', '\\<')}`)).join('\n');
const says = (body: string): string => body.replace(/\{([^}|]+)(?:\|([^}]+))?\}/g, (_, name: string, on: string | undefined) => `@${name}${on ? ` (a tag on ${on})` : ''}`);

export function recapsText(runs: readonly { readonly name: string; readonly items: readonly RecapItem[] }[], days: readonly WrittenDay[], instance: Instance = dividedWorld): string {
  const shown = (given: unknown): string => JSON.stringify(given).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (x) => { const who = days.map((d) => d.nameOf(x)).find((n) => n !== null); return who ? `the id of ${who}` : 'an Act\'s id'; }).replaceAll('`', "'");
  const row = (label: string, named: readonly Named[]): string => { const t = tally(named); return `| ${label} | ${t.given} | ${t.kept} | ${t.keptNew} | ${t.dropped} |`; };
  const runText = ({ name, items }: (typeof runs)[number]): string[] => {
    const asks = items.flatMap((i) => i.asks);
    const all = asks.flatMap((a) => a.named);
    const lost = items.flatMap((i) => i.asks.flatMap((a, n) => [
      ...(a.outcome === 'written' ? [] : [`- ${i.key}, ask ${n + 1}: ${a.outcome}.`]),
      ...a.named.filter((x) => !x.kept).map((x) => `- ${i.key}, ask ${n + 1}: ${x.kind} of "${x.given}", ${x.why}.`),
    ]));
    return [
      `## Run ${name}`,
      `${asks.length} recaps asked for, ${asks.filter((a) => a.outcome === 'written').length} written.`,
      ['| Given | Given | Kept | Kept, of somebody new | Dropped |', '| --- | --- | --- | --- | --- |', ...(['opinion', 'grudge', 'favorite', 'let go'] as const).map((k) => row(k, all.filter((x) => x.kind === k))), row('All', all)].join('\n'),
      '### Everything lost, with its reason', lost.length ? lost.join('\n') : 'Nothing.',
      '### Every name', ...items.flatMap((i) => i.asks.map((a, n) => [
        `**${i.key}, ask ${n + 1}: ${a.outcome}**`, ...(a.named.length ? [a.named.map((x) => `- ${x.kind}: "${shown(x.given).slice(1, -1)}" ${x.kept ? `kept, on ${x.on}${x.isNew ? ' (new)' : ''}` : `dropped, ${x.why}`}`).join('\n')] : []),
        ...(a.trims.length ? [`Cut or dropped: ${a.trims.join('; ')}.`] : []), ...(a.given === null ? [] : [`Given: \`${shown(a.given)}\``]),
      ].join('\n\n'))),
    ];
  };
  const dayText = ({ case: c, persona }: WrittenDay): string[] => [
    `### ${c.key}: ${persona}`, c.why, `It holds: ${[...c.opinions.map(([of, score, note]) => `${of} at ${score} (${note})`), ...(c.grudges ?? []).map(([of, note]) => `a grudge against ${of} (${note})`)].join('; ')}.`,
    `**Its own post, in "${c.title}"**\n\n${quoted(c.own)}`, ...(c.cards ?? []).map(([by, card]) => `**${by}** played ${instance.cards.find((x) => x.key === card)!.name} on it.`),
    ...[...(c.beside ?? []), ...c.answers].map(([by, body]) => `**${by}**\n\n${quoted(says(body))}`),
  ];
  return scrubbed(`${['# The recaps, as the models gave them', ...runs.flatMap(runText), '## The written days', ...days.flatMap(dayText)].join('\n\n')}\n`, instance);
}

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
  const days = await writtenDays();
  if (mode === '--stub') {
    log(`${days.length} days, ${RECAP_ASKS} asks each. The most held for one call is $${(Math.max(...days.map((d) => attemptMicrodollars(d.request, dividedWorld))) / 1e6).toFixed(4)}. Spent so far $${(spentMicrodollars(root) / 1e6).toFixed(4)} of the $${RECAP_CAP_DOLLARS.toFixed(2)} no run passes.`);
    return 0;
  }
  if (mode === '--record') {
    writeFileSync(out!, recapsText(names.map((name) => ({ name, items: JSON.parse(readFileSync(join(root, name, 'result.json'), 'utf8')) as RecapItem[] })), days));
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
    { instance: dividedWorld, cases: days, root, name, mode: 'record', apiKey, capDollars: RECAP_CAP_DOLLARS, asks: RECAP_ASKS, once: true, ...(o.transport ? { transport: o.transport } : {}) },
    { request: (d) => d.request, made: judged, none: (error): Judged => ({ outcome: `no answer: ${error}`, given: null, named: [], trims: [] }) },
  );
  const items = days.map((d, i): RecapItem => ({ key: d.case.key, asks: asks[i]! }));
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, 'result.json'), scrubbed(`${JSON.stringify(items, null, 2)}\n`, dividedWorld, apiKey));
  const all = asks.flat();
  const t = tally(all.flatMap((a) => a.named));
  const written = all.filter((a) => a.outcome === 'written').length;
  log(`${t.given} given: ${t.kept} kept (${t.keptNew} of somebody new), ${t.dropped} dropped. ${written} of ${all.length} recaps written. Spent over every run $${(spentMicrodollars(root) / 1e6).toFixed(4)} of $${RECAP_CAP_DOLLARS.toFixed(2)}.`);
  const notAsked = items.filter((i) => i.asks.some((a) => a.outcome.includes(NOT_ASKED))).map((i) => i.key);
  if (notAsked.length) log(`Not asked in full, for the cap: ${notAsked.join(', ')}`);
  return written === all.length ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main(process.argv.slice(2));
