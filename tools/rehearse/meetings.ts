// `npm run meetings -- check [--stub | --offline | --fresh]` (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2): the check before new staff prompts ship.
// `npm run meetings -- trial [--second] [--stub | --offline] [--cap DOLLARS]` and `-- score <dir> "<picks>"` (Task 7): a trial of the setups, held and scored in trial-run.ts.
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
import { scrubModels } from './reading-page.ts';
import { playMeeting, type HeldMeeting } from './situation.ts';
import { runTrial, scoreTrial } from './trial-run.ts';
import { stubModels } from './trial-stub.ts';
import { TRIALS } from './trials.ts';

export const USAGE = `Usage: npm run meetings -- check [--stub | --offline | --fresh]
       npm run meetings -- trial [--second] [--stub | --offline] [--cap DOLLARS]
       npm run meetings -- score <dir> "<line of picks>"
  check  Four saved meetings, one with each Boss, and six chatter posts, with the old prompts and the new.
  trial  Every saved meeting held by every setup three times (and a fourth for the pairs), at most $${TRIALS.first.capDollars} ever; run it again to resume. --stub is a stand-in with pretend dollars.
         --second holds the second trial instead: Opus with a Haiku talk twice and Opus alone once, at most $${TRIALS.second.capDollars} ever.
  score  Scores the picks copied from a trial's judge.html, and writes reading.html beside it.
  The default mode records: it replays what the cassette holds and makes live calls, paid and capped, for the rest.
  record and fresh need ANTHROPIC_API_KEY in the environment; where a network proxy holds the key, set it to "placeholder".
  It exits 1 when anything failed or was not held.`;

const CAP_DOLLARS = 5;
const NOT_HELD = 'Not held: the cost cap was reached before this was asked.';

export type Parsed =
  | { readonly ok: true; readonly command: 'check'; readonly mode: Mode }
  | { readonly ok: true; readonly command: 'trial'; readonly mode: Mode; readonly cap: number; readonly second?: true }
  | { readonly ok: true; readonly command: 'score'; readonly dir: string; readonly picks: string }
  | { readonly ok: false; readonly error: string };

const MODES: Readonly<Record<string, Mode>> = { '--stub': 'stub', '--offline': 'offline', '--fresh': 'fresh' };
const refuse = (what: string): Parsed => ({ ok: false, error: `${what}\n${USAGE}` });

export function parseArgs(argv: readonly string[]): Parsed {
  const [command, ...rest] = argv;
  if (command === undefined || command.startsWith('--')) return refuse('Name a command.');
  if (command === 'score') {
    const [dir, ...picks] = rest;
    if (dir === undefined || picks.length === 0) return refuse('score takes the trial\'s directory and the line of picks.');
    return { ok: true, command, dir, picks: picks.join(' ') };
  }
  if (command !== 'check' && command !== 'trial') return refuse(`Unknown command "${command}".`);
  const trial = command === 'trial';
  let mode: Mode | undefined;
  // Read first, so that the cap's most is the same whatever the order of the flags.
  const second = trial && rest.includes('--second');
  const most = TRIALS[second ? 'second' : 'first'].capDollars;
  let cap = most;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    if (second && arg === '--second') continue;
    if (trial && arg === '--cap') {
      const given = rest[++i];
      const dollars = Number(given);
      if (given === undefined || !(dollars > 0 && dollars <= most)) return refuse(`--cap takes a number of dollars up to ${most}: it may only lower the cap.`);
      cap = dollars;
    } else if (trial && arg === '--fresh') {
      return refuse('The trial takes no --fresh: it would pay twice for what the cassette holds.');
    } else if (Object.hasOwn(MODES, arg)) {
      if (mode) return refuse(`Give one of ${trial ? '--stub, --offline' : '--stub, --offline, --fresh'}, not several.`);
      mode = MODES[arg];
    } else return refuse(arg.startsWith('--') ? `Unknown flag ${arg}.` : `Unexpected argument "${arg}".`);
  }
  return trial ? { ok: true, command, mode: mode ?? 'record', cap, ...(second ? { second } : {}) } : { ok: true, command, mode: mode ?? 'record' };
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

export interface CheckInput {
  readonly instance: Instance;
  readonly models: Models;
  readonly capReached: () => boolean;
  /** The saved meetings; only the real ones are held. */
  readonly situations?: readonly Situation[];
}

export async function runCheck(o: CheckInput): Promise<CheckResult> {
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
  const real = (o.situations ?? situations).filter((s) => s.source === 'real');
  const chairs = checkBosses(real, o.instance.system.roster.map((p) => p.key));
  const meetings: MeetingItem[] = [];
  for (const { situation: key, boss } of chairs) {
    const situation = real.find((s) => s.key === key)!;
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
  readonly bundles?: readonly { readonly name: string; readonly beat: string | null; readonly parts: readonly Move[] }[];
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
  ['orders', 'Orders to the Mods'], ['patrols', 'Patrols'], ['points', 'Talking points'], ['requests', 'Rulings on requests'],
  ['inherited', 'Inherited moves'], ['successor', 'Successor'], ['pitch', 'Pitch'],
];

function meetingHtml(held: HeldMeeting, instance: Instance, n: Named): string {
  const payload = (held.payload ?? {}) as Payload;
  const inWords = (m: Move): string => {
    const lines = [
      esc(sentence(m, instance, n)),
      `Details: ${esc(plain(m.params, n))}`,
      ...(m.demand ? [`Demand: ${esc(plain(m.demand, n))}`] : []),
      ...(m.why ? [`Why: ${esc(m.why)}`] : []),
      ...(m.line ? [`Posts: ${esc(m.line)}`] : []),
      ...(m.go_live_at ? [`Lands ${esc(m.go_live_at)}${m.expires_in_hours ? `, for ${esc(m.expires_in_hours)} hours` : ''}`] : []),
    ];
    return lines.join('<br>');
  };
  const moves = (payload.moves ?? []).map(inWords);
  const bundles = (payload.bundles ?? []).map((b) => `${esc(b.name || b.beat || 'A bundle')}${list(b.parts.map(inWords))}`);
  const failed = (payload.record?.parts ?? []).filter((p) => p.outcome !== 'ok' && p.outcome !== 'skipped').map((p) => `<li class="bad">${esc(`${p.part}: ${p.outcome}${p.error ? `, ${p.error}` : ''}`)}</li>`);
  const dropped = [
    ...(payload.record?.trims ?? []).map((t) => `${t.path}: ${t.predicate}`),
    ...(payload.record?.notes ?? []),
    ...(payload.record?.parts ?? []).filter((p) => p.outcome === 'skipped').map((p) => `${p.part}: ${p.outcome}`),
  ];
  const given = AS_GIVEN.map(([key, title]) => {
    const value = payload[key];
    const items = Array.isArray(value) ? value : value ? [value] : [];
    return section(title, list(items.map((v) => esc(plain(v, n)))));
  }).join('');
  return section('Parts that failed', failed.length ? `<ul>${failed.join('')}</ul>` : '')
    + section('Moves', moves.length ? list(moves) : '<p>None.</p>') + section('Bundles', list(bundles)) + given
    + section('Dropped, and why', dropped.length ? list(dropped.map((d) => esc(d))) : '<p>Nothing.</p>')
    + section('Minutes', payload.minutes ? `<p class="words">${esc(payload.minutes)}</p>` : '<p>None.</p>');
}

function cell<T>(side: Side<T>, show: (value: T) => string): string {
  if (!side.held) return `<td><p class="bad">${esc(NOT_HELD)}</p></td>`;
  return side.error === null ? `<td>${show(side.value)}</td>` : `<td><p class="bad">Failed: ${esc(side.error)}</p></td>`;
}

/** What a reader must know before comparing: what neither side is given. */
const LEFT_OUT = 'Both sides run on today\'s engine; only the prompts differ. The saved meetings do not hold everything the game would show. The chatter prompts leave out each post\'s reactions and cards, the public record, talking points, cards on offer, notes and any ruling. The meetings leave out the season\'s plot and planned beats, any handoff or standing nomination, the rules in force, the characters\' groups, the staff\'s moods and their answers to the Boss\'s last word, and a swapped Boss keeps its saved career and has no reactions to its posts.';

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
<body><h1>Staff prompts, old and new</h1><p>${esc(LEFT_OUT)}</p><h2>Meetings</h2>${meetings.join('\n')}<h2>Chatter</h2>${posts.join('\n')}</body></html>
`;
  return scrubModels(page, instance);
}

/* ------------------------------------------------------------------------------------------------ the command ------- */

/** 0 when every side of every item was held and none failed, else 1. */
export function exitCode(result: CheckResult): number {
  return [...result.meetings, ...result.posts].flatMap((i): readonly Side<unknown>[] => [i.old, i.new]).every((side) => side.held && side.error === null) ? 0 : 1;
}

export interface Ran extends CheckResult { readonly liveMicrodollars?: number }

/** Asks the check of the real models, through the cassette. */
async function live(mode: Mode, env: NodeJS.ProcessEnv): Promise<Ran> {
  const { settings } = dividedWorld;
  const factory = rehearsalModels({ mode, dir: join('rehearsals', 'meetings', 'cassette'), cap: { dollars: CAP_DOLLARS } });
  const models = factory((name) => ({ ANTHROPIC_API_KEY: rehearsalApiKey(mode, env) } as Record<string, string>)[name], async () => {}, {
    tiers: settings.modelTiers, oldVoice: { window: settings.oldVoiceWindow, count: tokenCounter(settings.oldVoiceTokenizer) },
  });
  const result = await runCheck({ instance: dividedWorld, models, capReached: () => factory.cap.reached() });
  return { ...result, liveMicrodollars: factory.cap.liveMicrodollars() };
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
  if (parsed.command === 'score') return scoreTrial(parsed.dir, parsed.picks, { log });
  const { mode } = parsed;
  if ((mode === 'record' || mode === 'fresh') && !env['ANTHROPIC_API_KEY']?.trim()) {
    complain(`ANTHROPIC_API_KEY is not set, and ${mode} mode makes paid calls; nothing was asked. Where a network proxy holds the key, set it to "placeholder".\n${USAGE}`);
    return 2;
  }
  if (parsed.command === 'trial') {
    const which = parsed.second ? 'second' : 'first';
    const root = join(o.out ?? join('rehearsals', 'meetings'), TRIALS[which].folder);
    const pretend = mode === 'stub';
    // The stand-in runs the ordinary record path, so its cassette, ledger and cap are exercised; only the factory behind them is made up.
    const report = await runTrial({
      which, mode: pretend ? 'record' : mode, capDollars: parsed.cap, out: root, dir: join(root, pretend ? 'stub' : 'cassette'), log,
      ...(pretend ? { pretend, live: stubModels, apiKey: 'no-key' } : { apiKey: rehearsalApiKey(mode, env) }),
    });
    return report.code;
  }
  const result = await (o.run ?? live)(mode, env);
  const dir = join(o.out ?? join('rehearsals', 'meetings'), new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'check.html'), checkPage(result, dividedWorld));
  const sides = [...result.meetings, ...result.posts].flatMap((i): readonly Side<unknown>[] => [i.old, i.new]);
  log(join(dir, 'check.html'));
  log(`held ${sides.filter((s) => s.held).length} of ${sides.length}, ${sides.filter((s) => s.held && s.error !== null).length} failed; live spend $${((result.liveMicrodollars ?? 0) / 1e6).toFixed(2)}`);
  return exitCode(result);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main(process.argv.slice(2));
