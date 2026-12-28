// `npm run meetings -- check [--stub | --offline | --fresh]` (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2): the check before new staff prompts ship.
//
// Four saved meetings are held again, each with a different Boss, and six chatter posts are written, each once with the old prompts and once with the instance as it
// stands, on the tiers the game uses. The page it writes, rehearsals/meetings/<stamp>/check.html, sets old beside new for the owner to read. Model calls go through the
// rehearsal's cassette under rehearsals/meetings/cassette, with the rehearsal's modes and key, and no new call is made once the cap is reached. No database is touched.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc } from '../../engine/rehearsal/report.ts';
import type { BoardFacts, Situation } from '../../engine/rehearsal/situation.ts';
import { CHATTER_RULE, CHATTER_TOKENS, chatterPrompt, chatterSchema, repairChatter } from '../../engine/system/chatter.ts';
import type { Models } from '../../engine/system/model.ts';
import { moveKind, type MoveNames } from '../../engine/system/moves.ts';
import { DUTY_SPECS } from '../../engine/system/duties.ts';
import { tokenCounter } from '../../engine/system/tokens.ts';
import type { Instance } from '../../engine/rules/types.ts';
import { instance as dividedWorld } from '../../instances/divided-world/index.ts';
import { chatterCases, type ChatterCase } from '../../instances/divided-world/rehearsal/chatter-cases.ts';
import { withOldPrompts } from '../../instances/divided-world/rehearsal/old-prompts.ts';
import { boardFacts, situations } from '../../instances/divided-world/rehearsal/situations.ts';
import { rehearsalApiKey } from './key.ts';
import { rehearsalModels, type Mode } from './models.ts';
import { playMeeting, type HeldMeeting } from './situation.ts';

export const USAGE = `Usage: npm run meetings -- check [--stub | --offline | --fresh]
  check  Four saved meetings, one with each Boss, and six chatter posts, with the old prompts and the new.
  The default mode records: it replays what the cassette holds and makes live calls, paid and capped, for the rest.`;

const CAP_DOLLARS = 5;
const NOT_HELD = 'Not held: the cost cap was reached before this was asked.';

export type Parsed = { readonly ok: true; readonly command: 'check'; readonly mode: Mode } | { readonly ok: false; readonly error: string };

const MODES: Readonly<Record<string, Mode>> = { '--stub': 'stub', '--offline': 'offline', '--fresh': 'fresh' };
const refuse = (what: string): Parsed => ({ ok: false, error: `${what}\n${USAGE}` });

export function parseArgs(argv: readonly string[]): Parsed {
  const [command, ...rest] = argv;
  if (command === undefined || command.startsWith('--')) return refuse('Name a command.');
  if (command !== 'check') return refuse(`Unknown command "${command}".`);
  let mode: Mode | undefined;
  for (const arg of rest) {
    if (Object.hasOwn(MODES, arg)) {
      if (mode) return refuse('Give one of --stub, --offline, --fresh, not several.');
      mode = MODES[arg];
    } else return refuse(arg.startsWith('--') ? `Unknown flag ${arg}.` : `Unexpected argument "${arg}".`);
  }
  return { ok: true, command, mode: mode ?? 'record' };
}

/** A Boss for each saved meeting, all different: its own where no earlier meeting has taken that one, else the next in the roster's order that nobody has. */
export function checkBosses(saved: readonly { readonly key: string; readonly boss: string }[], roster: readonly string[]): { situation: string; boss: string }[] {
  const own = new Map<string, string>();
  for (const s of saved) if (![...own.values()].includes(s.boss)) own.set(s.key, s.boss);
  const spare = roster.filter((k) => ![...own.values()].includes(k));
  return saved.map((s) => ({ situation: s.key, boss: own.get(s.key) ?? spare.shift() ?? s.boss }));
}

/** One side of an item: not held (the cap), or held, with what came of it or why it failed. */
export type Side<T> = { readonly held: false } | { readonly held: true; readonly value: T; readonly error: null } | { readonly held: true; readonly value: null; readonly error: string };

export interface Post { readonly words: string; readonly trims: readonly { readonly path: string; readonly predicate: string }[] }
export interface MeetingItem { readonly situation: Situation; readonly facts: BoardFacts; readonly boss: string; readonly old: Side<HeldMeeting>; readonly new: Side<HeldMeeting> }
export interface PostItem { readonly key: string; readonly staff: string; readonly about: string; readonly old: Side<Post>; readonly new: Side<Post> }
export interface CheckResult { readonly meetings: readonly MeetingItem[]; readonly posts: readonly PostItem[] }

class CapReached extends Error {}
const said = (e: unknown): string => (e instanceof Error ? e.message : String(e));

async function writePost(c: ChatterCase, instance: Instance, models: Models): Promise<Post> {
  const frame = chatterPrompt(c.input);
  const out = await models.chat({
    duty: c.duty, tier: DUTY_SPECS[c.duty].tier, staff: c.staff, system: frame.system, messages: [{ role: 'user', content: frame.message }],
    schema: chatterSchema({ askedTitle: false, offered: [] }), rules: CHATTER_RULE, maxTokens: CHATTER_TOKENS,
  });
  const most = c.input.length?.most;
  const repaired = repairChatter(out.value, { postMaxLength: instance.settings.postMaxLength, titleMaxLength: instance.settings.titleMaxLength, askedTitle: false, offered: [], ...(most === undefined ? {} : { wordsMost: most }) });
  if (!repaired.ok) throw new Error(`the answer was rejected: ${repaired.path || 'the answer'} ${repaired.predicate}`);
  return { words: repaired.answer.words, trims: repaired.trims };
}

export async function runCheck(o: { readonly instance: Instance; readonly models: Models; readonly capReached: () => boolean }): Promise<CheckResult> {
  let stopped = false;
  const stop = (): void => { if (o.capReached()) { stopped = true; throw new CapReached(NOT_HELD); } };
  // A meeting may ask more than once, so the cap is looked at before every call, not only before every item.
  const models: Models = { chat: async (r) => { stop(); return o.models.chat(r); }, complete: async (r) => { stop(); return o.models.complete(r); } };
  async function side<T>(ask: () => Promise<T>, errorOf: (value: T) => string | null = () => null): Promise<Side<T>> {
    if (o.capReached()) return { held: false };
    stopped = false;
    try {
      const value = await ask();
      // A meeting closes itself as failed when a call is refused: one the cap refused was not held.
      if (stopped) return { held: false };
      const error = errorOf(value);
      return error === null ? { held: true, value, error } : { held: true, value: null, error };
    } catch (e) {
      return e instanceof CapReached ? { held: false } : { held: true, value: null, error: said(e) };
    }
  }

  const old = withOldPrompts(o.instance);
  const chairs = checkBosses(situations.map((s) => ({ key: s.key, boss: Object.keys(s.offices).find((k) => s.offices[k] === 'boss')! })), o.instance.system.roster.map((p) => p.key));
  const meetings: MeetingItem[] = [];
  for (const { situation: key, boss } of chairs) {
    const situation = situations.find((s) => s.key === key)!;
    const hold = (instance: Instance) => side(() => playMeeting({ situation, facts: boardFacts, instance, models, boss }), (held) => (held.status === 'ok' ? null : held.error));
    meetings.push({ situation, facts: boardFacts, boss, old: await hold(old), new: await hold(o.instance) });
  }

  const before = chatterCases(old);
  const posts: PostItem[] = [];
  for (const [i, now] of chatterCases(o.instance).entries()) {
    posts.push({ key: now.key, staff: now.staff, about: now.about, old: await side(() => writePost(before[i]!, old, models)), new: await side(() => writePost(now, o.instance, models)) });
  }
  return { meetings, posts };
}

/* ------------------------------------------------------------------------------------------------ the page ---------- */

type Named = { readonly names: ReadonlyMap<string, string>; readonly boards: ReadonlyMap<string, string> };

/** Every id the saved meeting can name, by what it is called, and each thread's board. */
function namesIn(s: Situation, facts: BoardFacts, instance: Instance): Named {
  const rows = <T>(part: string): readonly T[] => ((s.digest[part] as { list?: readonly T[] } | undefined)?.list ?? []);
  const names = new Map<string, string>();
  for (const b of rows<{ id: string; name: string }>('boards')) names.set(b.id, b.name);
  for (const c of s.characters) names.set(c.id, c.name);
  const boards = new Map<string, string>();
  for (const t of rows<{ thread: string; title: string; board: string }>('threads')) {
    names.set(t.thread, `"${t.title}"`);
    boards.set(t.thread, t.board);
  }
  // A slot has no name of its own: it is called by the card or the pack it sells.
  for (const slot of facts.machine as readonly { id: string; card?: string | null; pack?: string | null }[]) {
    names.set(slot.id, slot.pack ? `${slot.pack} pack` : instance.cards.find((c) => c.key === slot.card)?.name ?? 'a slot');
  }
  return { names, boards };
}

/** A payload's value in words: ids by their names, and objects and lists written out. */
function plain(value: unknown, n: Named): string {
  if (typeof value === 'string') return n.names.get(value) ?? value;
  if (Array.isArray(value)) return value.map((v) => plain(v, n)).join('; ');
  if (value !== null && typeof value === 'object') return Object.entries(value).filter(([, v]) => v !== null && v !== '' && v !== undefined).map(([k, v]) => `${k}: ${plain(v, n)}`).join(', ');
  return String(value);
}

interface Move { readonly kind: string; readonly params: Readonly<Record<string, unknown>>; readonly demand?: unknown; readonly why?: string; readonly line?: string | null; readonly go_live_at?: string; readonly expires_in_hours?: number }
interface Payload {
  readonly moves?: readonly Move[];
  readonly minutes?: string | null;
  readonly record?: { readonly trims?: readonly { path: string; predicate: string }[]; readonly notes?: readonly string[]; readonly parts?: readonly { part: string; outcome: string; error?: string }[] };
  readonly [key: string]: unknown;
}

function sentence(move: Move, instance: Instance, n: Named): string {
  const kind = moveKind(move.kind);
  if (!kind) return `${move.kind}: ${plain(move.params, n)}`;
  const at = (id: unknown): string | undefined => (typeof id === 'string' ? n.names.get(id) : undefined);
  const p = move.params;
  const merge = move.kind === 'mergeBoard';
  const names: MoveNames = {
    character: at(p['character']),
    board: at(merge ? p['into'] : p['board']),
    // A thread's board, which the saved threads give by name.
    source: merge ? at(p['board']) : typeof p['thread'] === 'string' ? n.boards.get(p['thread']) : undefined,
    thread: at(p['thread']),
    slot: at(p['slot']),
    group: instance.groups.conferred.find((g) => g.key === p['group'])?.name,
    trophy: instance.trophies.kinds.find((t) => t.key === p['trophy'])?.name,
  };
  return kind.template(p, 'The Boss', names);
}

const list = (items: readonly string[]): string => (items.length === 0 ? '' : `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`);
const section = (title: string, body: string): string => (body === '' ? '' : `<h4>${esc(title)}</h4>${body}`);
/** The parts of a payload shown as they stand, under a heading each. */
const AS_GIVEN: readonly (readonly [string, string])[] = [
  ['bundles', 'Bundles'], ['orders', 'Orders to the Mods'], ['patrols', 'Patrols'], ['points', 'Talking points'], ['requests', 'Rulings on requests'],
  ['inherited', 'Inherited moves'], ['successor', 'Successor'], ['pitch', 'Pitch'],
];

function meetingHtml(held: HeldMeeting, instance: Instance, n: Named): string {
  const payload = (held.payload ?? {}) as Payload;
  const moves = (payload.moves ?? []).map((m) => {
    const lines = [
      esc(sentence(m, instance, n)),
      `Details: ${esc(plain(m.params, n))}`,
      ...(m.demand ? [`Demand: ${esc(plain(m.demand, n))}`] : []),
      ...(m.why ? [`Why: ${esc(m.why)}`] : []),
      ...(m.line ? [`Posts: ${esc(m.line)}`] : []),
      ...(m.go_live_at ? [`Lands ${esc(m.go_live_at)}${m.expires_in_hours ? `, for ${esc(m.expires_in_hours)} hours` : ''}`] : []),
    ];
    return lines.join('<br>');
  });
  const dropped = [
    ...(payload.record?.trims ?? []).map((t) => `${t.path}: ${t.predicate}`),
    ...(payload.record?.notes ?? []),
    ...(payload.record?.parts ?? []).filter((p) => p.outcome !== 'ok').map((p) => `${p.part}: ${p.outcome}${p.error ? `, ${p.error}` : ''}`),
  ];
  const given = AS_GIVEN.map(([key, title]) => {
    const value = payload[key];
    const items = Array.isArray(value) ? value : value ? [value] : [];
    return section(title, list(items.map((v) => esc(plain(v, n)))));
  }).join('');
  return section('Moves', moves.length ? list(moves) : '<p>None.</p>') + given
    + section('Dropped, and why', dropped.length ? list(dropped.map((d) => esc(d))) : '<p>Nothing.</p>')
    + section('Minutes', payload.minutes ? `<p class="words">${esc(payload.minutes)}</p>` : '<p>None.</p>');
}

function cell<T>(side: Side<T>, show: (value: T) => string): string {
  if (!side.held) return `<td><p class="bad">${esc(NOT_HELD)}</p></td>`;
  return side.error === null ? `<td>${show(side.value)}</td>` : `<td><p class="bad">Failed: ${esc(side.error)}</p></td>`;
}

const table = (old: string, now: string): string => `<table><tr><th>Old prompts</th><th>New prompts</th></tr><tr>${old}${now}</tr></table>`;

export function checkPage(result: CheckResult, instance: Instance): string {
  const title = (key: string): string => instance.system.roster.find((p) => p.key === key)?.name ?? key;
  const meetings = result.meetings.map((m) => {
    const n = namesIn(m.situation, m.facts, instance);
    const show = (held: HeldMeeting): string => meetingHtml(held, instance, n);
    return `<h3>${esc(m.situation.key)}: ${esc(title(m.boss))} is the Boss</h3>${table(cell(m.old, show), cell(m.new, show))}`;
  });
  const post = (p: Post): string => `<p class="words">${esc(p.words)}</p>${section('Trimmed', list(p.trims.map((t) => esc(`${t.path}: ${t.predicate}`))))}`;
  const posts = result.posts.map((p) => `<h3>${esc(title(p.staff))}: ${esc(p.about)}</h3>${table(cell(p.old, post), cell(p.new, post))}`);
  const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Staff prompts, old and new</title>
<style>body{font:15px/1.45 system-ui,sans-serif;margin:2rem;max-width:90rem}table{width:100%;table-layout:fixed;border-collapse:collapse}th,td{border:1px solid #999;padding:.6rem;vertical-align:top;text-align:left}.words{white-space:pre-wrap}.bad{color:#a00}li{margin-bottom:.5rem}</style></head>
<body><h1>Staff prompts, old and new</h1><h2>Meetings</h2>${meetings.join('\n')}<h2>Chatter</h2>${posts.join('\n')}</body></html>
`;
  // The page names tiers only: a provider's error may carry a model's id.
  return Object.entries(instance.settings.modelTiers)
    .reduce((html, [tier, model]) => html.replaceAll(model, `the ${tier} tier`), page)
    .replace(/\bclaude-[a-z0-9.-]*[a-z0-9]/g, 'a model');
}

/* ------------------------------------------------------------------------------------------------ the command ------- */

async function main(argv: readonly string[]): Promise<number> {
  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    console.error(parsed.error);
    return 2;
  }
  const { mode } = parsed;
  const { settings } = dividedWorld;
  const factory = rehearsalModels({ mode, dir: join('rehearsals', 'meetings', 'cassette'), cap: { dollars: CAP_DOLLARS } });
  const models = factory((name) => ({ ANTHROPIC_API_KEY: rehearsalApiKey(mode, process.env) } as Record<string, string>)[name], async () => {}, {
    tiers: settings.modelTiers, oldVoice: { window: settings.oldVoiceWindow, count: tokenCounter(settings.oldVoiceTokenizer) },
  });
  const result = await runCheck({ instance: dividedWorld, models, capReached: () => factory.cap.reached() });
  const dir = join('rehearsals', 'meetings', new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'check.html'), checkPage(result, dividedWorld));
  const sides = [...result.meetings, ...result.posts].flatMap((i): readonly Side<unknown>[] => [i.old, i.new]);
  console.log(`${join(dir, 'check.html')}`);
  console.log(`held ${sides.filter((s) => s.held).length} of ${sides.length}, ${sides.filter((s) => s.held && s.error !== null).length} failed; live spend $${(factory.cap.liveMicrodollars() / 1e6).toFixed(2)}`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main(process.argv.slice(2));
