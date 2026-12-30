// `npm run requests -- --run <name>`, `npm run requests -- --stub` and `npm run requests -- --record <run>[,<run2>] --out <file>` (issue #2919):
// whether a request a Boss grants at a staff meeting comes out of the meeting as a grant.
//
// Each written meeting (instances/divided-world/rehearsal/request-cases.ts) is held by the real `runMeeting` (situation.ts) with its other parts making no move, no bundle and no minutes, so the staff part's call is the one the meeting builds. That call
// alone is paid for, once for each meeting, through the pass trial's harness (passes.ts, `askEach`) with its cassettes, its ledger and its hold before each call, under a folder and a cap of its own: $0.30 over every run there ever is
// here. The meeting is then held again with that answer, and what it would hand the database is read. A run started again replays the answers it paid for. No database is touched.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ChatRequest, Models } from '../../engine/system/model.ts';
import type { DigestRequest } from '../../engine/system/digest.ts';
import type { Instance } from '../../engine/rules/types.ts';
import { instance as dividedWorld } from '../../instances/divided-world/index.ts';
import { requestCases, type RequestCase } from '../../instances/divided-world/rehearsal/request-cases.ts';
import { boardFacts } from '../../instances/divided-world/rehearsal/situations.ts';
import { askEach, NOT_ASKED, reservedMicrodollars, scrubbed, spentMicrodollars } from './passes.ts';
import { playMeeting } from './situation.ts';

export const USAGE = `Usage: npm run requests -- --run <name>
       npm run requests -- --stub
       npm run requests -- --record <run>[,<run2>] --out <file.md>
  Asks each written meeting once for its rulings on the requests that wait, and counts the grants given, kept and turned into refusals. A live run makes paid calls with DIVIDED_ANTHROPIC_KEY, never more than $0.30 over every run together.`;

export const REQUEST_CAP_DOLLARS = 0.3;
/** The most tokens an answer here may take. The meeting allows its staff part 6,000, for as many as ten requests; six took under 3,500 in the staff meeting trial, and what is held under the cap grows with this. */
export const ANSWER_TOKENS = 4_000;
const ROOT = join('rehearsals', 'requests');
const RUN_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const isStaffPart = (r: ChatRequest): boolean => 'requests' in ((r.schema as { properties?: object }).properties ?? {});

/** The meeting held with `answer` for its staff part and nothing for the others: what `apply_meeting` would be handed, and the staff part's call. */
async function hold(c: RequestCase, instance: Instance, answer: unknown): Promise<{ readonly call: ChatRequest; readonly payload: Readonly<Record<string, any>> }> {
  let call: ChatRequest | undefined;
  const models: Models = {
    chat: async (r) => {
      if (isStaffPart(r)) call = r;
      const moves = 'moves' in ((r.schema as { properties?: object }).properties ?? {});
      return { value: isStaffPart(r) ? answer : moves ? { moves: [] } : {}, usage: {}, provider: 'written', model: 'written', trims: [], retries: 0, costMicrodollars: 0 };
    },
    complete: async () => { throw new Error('no completion is asked for here'); },
  };
  const held = await playMeeting({ situation: c.situation, facts: { ...boardFacts, machine: [] }, instance, models, boss: c.boss });
  if (!call || !held.payload) throw new Error(`${c.key}: the meeting was not held to its end: ${held.error}`);
  return { call, payload: held.payload };
}

export interface Asked { readonly case: RequestCase; readonly request: ChatRequest }
export const askedOf = (cases: readonly RequestCase[], instance: Instance): Promise<Asked[]> =>
  Promise.all(cases.map(async (c) => ({ case: c, request: { ...(await hold(c, instance, {})).call, maxTokens: ANSWER_TOKENS } })));

/** What became of one request. `kept`: granted, and handed on as a grant. `refused`: granted, and turned into a refusal. `rejected`: refused by the Boss itself. `dropped`: ruled on, and nothing handed on. `none`: not ruled on. */
export type Outcome = 'kept' | 'refused' | 'rejected' | 'dropped' | 'none' | 'no answer';
export interface Ruled {
  readonly id: number;
  readonly outcome: Outcome;
  /** The kind of the move a grant gave. */
  readonly kind: string | null;
  /** The ruling as the model gave it. */
  readonly given: unknown;
  /** The predicate that turned a grant into a refusal, or dropped the ruling, or why there was no answer. */
  readonly why: string | null;
  readonly trims: readonly string[];
}

/** One meeting's answer, read against what the meeting would hand the database for each request it was shown. */
export async function ruled(c: RequestCase, value: unknown, instance: Instance): Promise<Ruled[]> {
  const { payload } = await hold(c, instance, value);
  const given = (value as { requests?: unknown } | null)?.requests;
  const rulings = (Array.isArray(given) ? given : []) as { id?: unknown; ruling?: unknown; move?: { kind?: string } }[];
  const handed = (payload['requests'] ?? []) as { id: number; ruling: string }[];
  return Object.keys(c.why).map(Number).map((id): Ruled => {
    const at = rulings.findIndex((r) => r?.id === id);
    if (at < 0) return { id, outcome: 'none', kind: null, given: null, why: null, trims: [] };
    const trims = (payload['record'].trims as { path: string; predicate: string }[]).filter((t) => t.path.startsWith(`requests[${at}]`)).map((t) => `${t.path.slice(`requests[${at}]`.length + 1)} ${t.predicate}`);
    const [ruling, sent] = [rulings[at]!, handed.find((x) => x.id === id)];
    const about = { id, kind: ruling.ruling === 'fulfill' ? ruling.move?.kind ?? 'none' : null, given: ruling, trims };
    if (!sent) return { ...about, outcome: 'dropped', why: trims[0] ?? 'no reason given' };
    if (ruling.ruling !== 'fulfill') return { ...about, outcome: 'rejected', why: null };
    if (sent.ruling === 'fulfill') return { ...about, outcome: 'kept', why: null };
    return { ...about, outcome: 'refused', why: trims[trims.indexOf('ruling fulfillToReject') - 1] ?? 'no reason given' };
  });
}

export interface MeetingItem { readonly key: string; readonly boss: string; readonly rulings: readonly Ruled[] }

/* ------------------------------------------------------------------------------------------------ the record -------- */

const OUTCOMES: readonly Outcome[] = ['kept', 'refused', 'rejected', 'dropped', 'none', 'no answer'];
export const tally = (rulings: readonly Ruled[]): Record<Outcome | 'grants', number> => {
  const count = Object.fromEntries(OUTCOMES.map((o) => [o, rulings.filter((r) => r.outcome === o).length])) as Record<Outcome, number>;
  return { ...count, grants: count.kept + count.refused };
};
const quoted = (text: string): string => text.split('\n').map((l) => (l === '' ? '>' : `> ${l.replaceAll('<', '\\<')}`)).join('\n');

function runText(name: string, items: readonly MeetingItem[]): string {
  const row = (label: string, rulings: readonly Ruled[]): string => { const t = tally(rulings); return `| ${label} | ${rulings.length} | ${t.grants} | ${t.kept} | ${t.refused} | ${t.rejected} | ${t.dropped} | ${t.none} | ${t['no answer']} |`; };
  const all = items.flatMap((i) => i.rulings);
  const kinds = [...new Set(all.flatMap((r) => r.kind ?? []))].sort();
  const lost = items.flatMap((i) => i.rulings.flatMap((r) => (r.outcome === 'refused' || r.outcome === 'dropped' ? [`- ${i.key}, request ${r.id}: ${r.outcome}, ${r.why}.`] : [])));
  return [
    `## Run ${name}`,
    ['| Asked | Requests | Grants given | Kept | Turned into refusals | Refused by the Boss | Dropped | Not ruled on | No answer |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |', ...items.map((i) => row(i.key, i.rulings)), ...kinds.map((k) => row(`Grants of kind ${k}`, all.filter((r) => r.kind === k))), row('All', all)].join('\n'),
    '### Every grant turned into a refusal and every ruling dropped, with its reason',
    lost.length ? lost.join('\n') : 'None.',
    '### Every request',
    ...items.flatMap((i) => {
      const { situation, why } = requestCases.find((c) => c.key === i.key)!;
      const boards = new Map((situation.digest['boards'] as { list: { id: string; name: string }[] }).list.map((b) => [b.id, b.name]));
      const asked = (situation.digest['requests'] as { list: DigestRequest[] }).list;
      // An id is written as the board it is the id of, so that a reader can follow an answer.
      const shown = (given: unknown): string => JSON.stringify(given).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (id) => `the id of ${boards.get(id) ?? asked.find((r) => r.thread === id)?.title ?? 'nothing shown'}`).replaceAll('`', "'");
      return [`#### ${i.key}`, ...i.rulings.flatMap((r) => {
        const q = asked.find((x) => x.id === r.id)!;
        return [
          `**Request ${r.id}, "${q.title}" on ${q.boardName}**, from ${q.askerName}. ${why[r.id]}`, quoted(q.body),
          [`${r.outcome}${r.kind ? ` (${r.kind})` : ''}${r.why ? `, ${r.why.replace(/\.$/, '')}` : ''}.${r.trims.length ? ` Trims: ${r.trims.join('; ')}.` : ''}`, ...(r.given === null ? [] : [`Given: \`${shown(r.given)}\``])].join('\n\n'),
        ];
      })];
    }),
  ].join('\n\n');
}

export const requestsText = (runs: readonly { readonly name: string; readonly items: readonly MeetingItem[] }[], instance: Instance = dividedWorld): string => scrubbed(`${['# The rulings on requests, as the models gave them', ...runs.map((r) => runText(r.name, r.items))].join('\n\n')}\n`, instance);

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
  if (mode === '--record') {
    writeFileSync(out!, requestsText(names.map((name) => ({ name, items: JSON.parse(readFileSync(join(root, name, 'result.json'), 'utf8')) as MeetingItem[] }))));
    log(out!);
    return 0;
  }
  const cases = await askedOf(requestCases, dividedWorld);
  if (mode === '--stub') {
    log(`${cases.length} meetings, one ask each. The most held for one call is $${(Math.max(...cases.map((c) => reservedMicrodollars(c.request, dividedWorld, 1))) / 1e6).toFixed(4)}. Spent so far $${(spentMicrodollars(root) / 1e6).toFixed(4)} of the $${REQUEST_CAP_DOLLARS.toFixed(2)} no run passes.`);
    return 0;
  }
  const apiKey = (o.env ?? process.env)['DIVIDED_ANTHROPIC_KEY']?.trim();
  if (!apiKey) {
    log(`DIVIDED_ANTHROPIC_KEY is not set, and a live run makes paid calls; nothing was asked.\n${USAGE}`);
    return 2;
  }
  const name = names[0]!;
  const answers = await askEach<Asked, { readonly value: unknown; readonly error: string | null }>(
    { instance: dividedWorld, cases, root, name, mode: 'record', apiKey, capDollars: REQUEST_CAP_DOLLARS, asks: 1, once: true, ...(o.transport ? { transport: o.transport } : {}) },
    { request: (c) => c.request, made: (_, value) => ({ value, error: null }), none: (error) => ({ value: null, error }) },
  );
  const items = await Promise.all(cases.map(async ({ case: c }, i): Promise<MeetingItem> => {
    const { value, error } = answers[i]![0]!;
    return { key: c.key, boss: c.boss, rulings: error === null ? await ruled(c, value, dividedWorld) : Object.keys(c.why).map((id) => ({ id: Number(id), outcome: 'no answer', kind: null, given: null, why: error, trims: [] })) };
  }));
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, 'result.json'), scrubbed(`${JSON.stringify(items, null, 2)}\n`, dividedWorld, apiKey));
  const t = tally(items.flatMap((i) => i.rulings));
  log(`${t.grants} grants given: ${t.kept} kept, ${t.refused} turned into refusals. The Boss refused ${t.rejected}, ${t.dropped} rulings were dropped, ${t.none} requests were not ruled on and ${t['no answer']} had no answer. Spent over every run $${(spentMicrodollars(root) / 1e6).toFixed(4)} of $${REQUEST_CAP_DOLLARS.toFixed(2)}.`);
  const notAsked = items.filter((i) => i.rulings.some((r) => r.why === NOT_ASKED)).map((i) => i.key);
  if (notAsked.length) log(`Not asked, for the cap: ${notAsked.join(', ')}`);
  return t['no answer'] === 0 ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main(process.argv.slice(2));
