/**
 * Acceptance tests for Task 4 of You Were Saying? in pieces (docs/plans/2026-12-24-old-voice-pieces-plan.md): `runWrites` asks for a piece at a time, saves each, and hands on
 * before its worker is ended. Written from the Spec before the code.
 *
 * `Board` is a database of its own: it keeps the queue as Task 1 says the SQL does (claims, saves, releases, renewals, finishes, passes), so a run is judged by what
 * it leaves and by its calls. Its clock is the test's, and is the `now` the run is given. The model is a script. Texts are built of words that are one GPT-2 token each, which the
 * helper checks with the instance's own counter.
 *
 * Not decided by the Spec, so not asserted: whether `renew_card_write` is asked before a second try that no call can start; what becomes of white space that ends an answer.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runWrites as run } from './core.ts';
import { workerAge } from '../_shared/worker.ts';
import { DatabaseError, TransportError, type Db } from '../_shared/rpc.ts';
import { instance as base } from '../_shared/instance.ts';
import { AnswerLost, LedgerWriteFailed, NotSent } from '../_shared/models/index.ts';
import { ProviderRefusal, TransportFailure } from '../_shared/models/transport.ts';
import { AnswerRejected, type CompletionRequest, type Models } from '../../../engine/system/model.ts';
import { tokenCounter, tokenId } from '../../../engine/system/tokens.ts';
import { writeTokensMost, type CardRules } from '../../../engine/rules/cards.ts';
import type { Instance, Settings } from '../../../engine/rules/types.ts';

interface Counts { readonly claimed: number; readonly written: number; readonly failed: number; readonly errored: number }
type Args = Record<string, unknown>;
/* As the Spec writes it: the options are `{ now?, age? }`. */
const runWrites = run as unknown as (db: Db, models: Models, instance: Instance, settings: Settings, most: number, onlyPost?: string, options?: { now?: () => number; age?: () => number }) => Promise<Counts>;

/* ---- The card, the instance and its settings ---- */
interface Frame { readonly sofar: string; readonly budget: number; readonly onward?: boolean; readonly post: { readonly name: string; readonly text: string }; readonly tails: readonly string[] }
const STOP = ['\n\nPosted by'];
const SAMPLING = { temperature: 0.9, topP: 0.95, topK: 40, minP: 0.05, repeatPenalty: 1.1, repeatLastN: 64, ban: [' ---'] };
/** A card that writes, whose frames are kept in `frames`. */
function scribe(frames: Frame[]): CardRules {
  return { key: 'scribe', name: 'Scribe', writes: { sampling: SAMPLING, tokens: () => 100, frame: (input: Frame) => { frames.push(input); return { prompt: `PROMPT ${input.sofar}`, stop: STOP }; } } } as unknown as CardRules;
}
const mute = { key: 'mute', name: 'Mute' } as unknown as CardRules;
const tuned = (over: Record<string, unknown> = {}): Settings =>
  ({ ...base.settings, oldVoice: true, oldVoiceTokenizer: 'gpt2', oldVoiceWindow: 1024, oldVoicePromptFloor: 256, cardWriteFullShare: 0.9, cardWriteTopUps: 3, cardWritePieceTokens: 75, cardWriteQuietSeconds: 300, ...over }) as unknown as Settings;
/** Settings that hold neither of the two, as an instance that never set them. */
function untuned(): Settings {
  const held = { ...tuned() } as unknown as Record<string, unknown>;
  delete held.cardWritePieceTokens;
  delete held.cardWriteQuietSeconds;
  return held as unknown as Settings;
}
const count = tokenCounter('gpt2');

/* ---- Texts of a known number of tokens ---- */
/** `n` tokens that end a word with no mark after it, each word one token; with `lead`, the first word has its space. */
function words(word: string, n: number, lead = true): string {
  const text = (lead ? ' ' : '') + Array.from({ length: n }, () => word).join(' ');
  assert.equal(count(text), n, `the fixture is ${n} tokens`);
  return text;
}
/** `n` tokens whose last is a full stop, so nothing of it is an unfinished word. */
function piece(word: string, n = 75, lead = true): string {
  const text = `${words(word, n - 1, lead)}.`;
  assert.equal(count(text), n, `the fixture is ${n} tokens`);
  return text;
}
const RED = piece('red', 75, false);
const BLUE = piece('blue');
const GREEN = piece('green');
const GOLD = piece('gold');
/** `n` characters of few tokens that end with a full stop. */
function long(n: number): string {
  let text = 'international';
  while (text.length + 14 < n - 3) text += ' international';
  text += ' a'.repeat(Math.floor((n - 1 - text.length) / 2));
  if (text.length < n - 1) text += 'b';
  text += '.';
  assert.equal(text.length, n);
  assert.ok(count(text) < 500, `the tokens are far from the length: ${count(text)}`);
  return text;
}
const even = (text: unknown): string => String(text).replace(/\s+/g, ' ').trim();

/* ---- The database ---- */
const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const LEASE = 120_000;

interface Row {
  play: string; version: string; post: string; card: string | null; tokens: number | null; body: string;
  sofar: string | null; stops: number; opens: boolean; tries: number; attempts: number;
  progressAt: number | null; heldUntil: number | null; notBefore: number; cleared: boolean;
}
class Board implements Db {
  /** The time, which the test and its models move on. */
  t = 1_000_000;
  readonly rows: Row[] = [];
  readonly calls: { readonly fn: string; readonly args: Args }[] = [];
  readonly saves: Args[] = [];
  readonly finishes: { readonly play: unknown; readonly version: unknown; readonly text: unknown; readonly failed: unknown }[] = [];
  readonly releases: { readonly play: unknown; readonly version: unknown; readonly attempts: unknown; readonly wait: unknown }[] = [];
  passes = 0;
  /** Throws in place of answering, for a function's calls from the nth on. */
  breaks: { fn: string; error: Error } | null = null;

  add(over: Partial<Row> = {}): Row {
    const n = this.rows.length + 1;
    const row: Row = {
      play: uuid(n), version: uuid(100 + n), post: uuid(200 + n), card: 'scribe', tokens: 300, body: 'Hello there, friend.', sofar: null, stops: 0, opens: false, tries: 0, attempts: 0,
      progressAt: null, heldUntil: null, notBefore: 0, cleared: false, ...over,
    };
    this.rows.push(row);
    return row;
  }
  of(fn: string): Args[] { return this.calls.filter((c) => c.fn === fn).map((c) => c.args); }
  private held(r: Row): boolean { return r.heldUntil !== null && r.heldUntil >= this.t; }
  private takeable(r: Row): boolean {
    return !this.held(r) && r.notBefore <= this.t && this.rows.find((e) => e.post === r.post) === r;
  }
  private mine(a: Args): Row | undefined { return this.rows.find((r) => r.play === a.play && r.version === a.version && r.attempts === a.attempts && this.held(r)); }

  async rpc<T>(fn: string, args: Args): Promise<T> {
    this.calls.push({ fn, args: { ...args } });
    if (this.breaks?.fn === fn) throw this.breaks.error;
    return this.answer(fn, args) as T;
  }
  private answer(fn: string, a: Args): unknown {
    if (fn === 'claim_card_writes') {
      const free = typeof a.at_once === 'number' ? a.at_once - this.rows.filter((r) => this.held(r)).length : Infinity;
      const taken = this.rows.filter((r) => this.takeable(r) && ((a.only_post ?? null) === null || r.post === a.only_post)).slice(0, Math.max(0, Math.min(a.most as number, free)));
      return taken.map((r) => {
        r.attempts++; r.tries++; r.heldUntil = this.t + LEASE; r.progressAt ??= this.t;
        return {
          play: r.play, version: r.version, post: r.post, thread: uuid(999), attempts: r.attempts, card: r.card, config: {}, tokens: r.tokens, author: 'Mallory', body: r.body, title: 'A title', before: [], earlier: [],
          sofar: r.sofar, stops: r.stops, opens: r.opens, tries: r.tries, quietMs: this.t - r.progressAt, cleared: r.cleared,
        };
      });
    }
    if (fn === 'renew_card_write') {
      const r = this.mine(a);
      if (r) r.heldUntil = this.t + LEASE;
      return r !== undefined;
    }
    if (fn === 'save_card_piece') {
      this.saves.push({ ...a });
      const r = this.mine(a);
      if (!r) return 'lost';
      if (typeof a.sofar !== 'string' || a.sofar === '' || !a.sofar.startsWith(r.sofar ?? '')) throw new DatabaseError('the words so far only grow', '22023', 400);
      const grew = a.sofar !== r.sofar;
      Object.assign(r, { sofar: a.sofar, stops: a.stops, opens: a.opens, tries: 0, progressAt: grew ? this.t : r.progressAt, heldUntil: this.t + LEASE });
      return r.cleared ? 'over' : 'on';
    }
    if (fn === 'release_card_write') {
      const wait = (a.wait ?? 0) as number;
      this.releases.push({ play: a.play, version: a.version, attempts: a.attempts, wait });
      const r = this.mine(a);
      if (!r) return false;
      Object.assign(r, { heldUntil: null, tries: Math.max(0, r.tries - 1), notBefore: this.t + wait * 1000 });
      return true;
    }
    if (fn === 'finish_card_write') {
      this.finishes.push({ play: a.play, version: a.version, text: a.text ?? null, failed: a.failed ?? null });
      const at = this.rows.findIndex((r) => r.play === a.play && r.version === a.version);
      if (at >= 0) this.rows.splice(at, 1);
      return { written: true, refund: null };
    }
    if (fn === 'pass_card_writes') {
      this.passes++;
      return this.rows.some((r) => this.takeable(r));
    }
    throw new Error(`the writer called ${fn}, which these tests do not know`);
  }
}

/* ---- The model and one run ---- */
type Said = string | Error;
type Script = readonly Said[] | ((request: CompletionRequest, n: number) => Said | Promise<Said>);
interface Ran { readonly requests: CompletionRequest[]; readonly frames: Frame[]; readonly counts: Counts | null; readonly thrown: unknown; readonly logged: string }
interface How { readonly age?: () => number; readonly settings?: Settings; readonly most?: number; readonly onlyPost?: string; readonly scrub?: readonly string[] }

/** One run of the writer on `board`. A script that has run out is a failure of the test, never an answer. */
async function work(board: Board, script: Script, how: How = {}): Promise<Ran> {
  const requests: CompletionRequest[] = [];
  const frames: Frame[] = [];
  const instance = { ...base, cards: [...base.cards, scribe(frames), mute], system: { ...base.system, scrubWords: how.scrub ?? [] } } as Instance;
  const models = {
    chat: async () => { throw new Error('no chat'); },
    complete: async (r: CompletionRequest) => {
      requests.push(r);
      const said = typeof script === 'function' ? await script(r, requests.length) : script[requests.length - 1];
      if (said === undefined) throw new LedgerWriteFailed(`the writer made call ${requests.length}, past the ${requests.length - 1} it should make`);
      if (said instanceof Error) throw said;
      return { value: said, usage: {}, provider: 'p', model: 'm', trims: [], retries: 0, costMicrodollars: 0 };
    },
  } as unknown as Models;
  const lines: string[] = [];
  const was = console.error;
  console.error = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
  let counts: Counts | null = null;
  let thrown: unknown = null;
  try {
    counts = await runWrites(board, models, instance, how.settings ?? tuned(), how.most ?? 16, how.onlyPost, { now: () => board.t, age: how.age ?? (() => 0) });
  } catch (e) { thrown = e; } finally { console.error = was; }
  return { requests, frames, counts, thrown, logged: lines.join('\n') };
}
/** A run that must not throw. */
async function good(board: Board, script: Script, how: How = {}): Promise<Ran & { readonly counts: Counts }> {
  const r = await work(board, script, how);
  assert.equal(r.thrown, null, `the run threw ${String(r.thrown)}`);
  return r as Ran & { readonly counts: Counts };
}
const saveOf = (row: Row, attempts: number, sofar: string, stops: number, opens: boolean): Args => ({ play: row.play, version: row.version, attempts, sofar, stops, opens });
const text = (row: Row, words_: string) => ({ play: row.play, version: row.version, text: words_, failed: null });
const failure = (row: Row, failed: string) => ({ play: row.play, version: row.version, text: null, failed });

/* ---------------------------------------------------------------- the whole of it ---- */

test('a 300-token job of 75-token answers is saved piece by piece and finished once with the pieces joined', async () => {
  const board = new Board();
  const row = board.add();
  const r = await good(board, [RED, BLUE, GREEN, GOLD]);
  assert.deepEqual(board.saves, [saveOf(row, 1, RED, 0, false), saveOf(row, 1, RED + BLUE, 0, false), saveOf(row, 1, RED + BLUE + GREEN, 0, false)]);
  assert.deepEqual(board.finishes, [text(row, RED + BLUE + GREEN + GOLD)]);
  assert.equal(r.requests.length, 4);
  assert.deepEqual(board.of('renew_card_write'), [], 'a call that is no second try runs on the claim or the save before it');
  assert.deepEqual(board.releases, []);
  assert.deepEqual(r.counts, { claimed: 1, written: 1, failed: 0, errored: 0 });
});

test('a worker too old to start a call gives the job back with its words, passes on once, and a second run finishes from there', async () => {
  const board = new Board();
  const row = board.add();
  let age = 10_000;
  const first = await good(board, (_r, n) => { if (n === 2) age = 80_001; return [RED, BLUE][n - 1] ?? new LedgerWriteFailed('a call past the age'); }, { age: () => age });
  assert.equal(first.requests.length, 2, 'no call starts past 80 seconds');
  assert.equal(row.sofar, RED + BLUE, 'the words stay');
  assert.deepEqual(board.releases, [{ play: row.play, version: row.version, attempts: 1, wait: 0 }]);
  assert.deepEqual(board.finishes, []);
  assert.equal(board.passes, 1);
  assert.equal(board.calls.at(-1)!.fn, 'pass_card_writes', 'passed on after the job was given back');
  assert.deepEqual([first.counts.written, first.counts.failed, first.counts.errored], [0, 0, 0]);

  const second = await good(board, [GREEN, GOLD]);
  assert.equal(second.frames[0]!.sofar, RED + BLUE, 'the second worker goes on from the words so far');
  assert.equal(second.frames[0]!.onward, true);
  assert.deepEqual(board.finishes, [text(row, RED + BLUE + GREEN + GOLD)]);
});

test('an outage from the start is waited out, and past the limit the play is failed', async () => {
  const board = new Board();
  const row = board.add();
  const start = board.t;
  let runs = 0;
  let calls = 0;
  while (board.finishes.length === 0 && runs < 20) {
    const r = await good(board, () => { calls++; return new TransportFailure('no answer'); });
    runs++;
    assert.equal(r.requests.length, 1, 'each run tries once');
    if (board.finishes.length === 0) { assert.ok(board.t - start < 300_000, 'given up on by five minutes'); board.t += 60_000; }
  }
  assert.equal(board.t - start, 300_000, 'five minutes from the first claim');
  assert.deepEqual(board.finishes, [failure(row, 'unreachable')]);
  assert.equal(calls, 6);
  assert.deepEqual(board.releases.map((x) => x.wait), [15, 15, 15, 15, 15]);
  assert.deepEqual(board.saves, []);
});

/* ---------------------------------------------------------------- claims ---- */

test('every claim is bounded to three on the whole board, up to three jobs run at once, and claiming goes on until there is nothing', async () => {
  const board = new Board();
  for (let i = 0; i < 7; i++) board.add({ tokens: 75 });
  let live = 0;
  let peak = 0;
  const r = await good(board, async () => { live++; peak = Math.max(peak, live); await new Promise((done) => setTimeout(done, 5)); live--; return RED; }, { most: 16 });
  for (const c of board.of('claim_card_writes')) {
    assert.equal(c.at_once, 3);
    assert.equal(c.most, 3, 'the smaller of the run\'s 16 and 3');
    assert.equal(c.only_post ?? null, null);
  }
  assert.equal(peak, 3);
  assert.deepEqual(r.counts, { claimed: 7, written: 7, failed: 0, errored: 0 });
  assert.equal(board.passes, 0, 'a run that stopped at an empty claim passes nothing on');
  assert.equal(board.rows.length, 0);
});

test('a run for one post claims that post alone, and takes the next play on it after the first', async () => {
  const board = new Board();
  const post = uuid(777);
  const other = board.add({ tokens: 75 });
  const one = board.add({ post, tokens: 75 });
  const two = board.add({ post, tokens: 75 });
  const said = piece('blue', 75, false);
  await good(board, [RED, said], { onlyPost: post, most: 1 });
  for (const c of board.of('claim_card_writes')) assert.deepEqual({ only_post: c.only_post, at_once: c.at_once, most: c.most }, { only_post: post, at_once: 3, most: 1 });
  assert.deepEqual(board.finishes, [text(one, RED), text(two, said)]);
  assert.deepEqual(board.rows, [other]);
});

test('a worker 80,001 ms old claims nothing, passes nothing on and answers zeros; one of 80,000 still starts a call', async () => {
  const old = new Board();
  old.add();
  const r = await good(old, [], { age: () => 80_001 });
  assert.deepEqual(old.calls, []);
  assert.deepEqual(r.counts, { claimed: 0, written: 0, failed: 0, errored: 0 });

  const board = new Board();
  const row = board.add({ tokens: 75 });
  await good(board, [RED], { age: () => 80_000 });
  assert.deepEqual(board.finishes, [text(row, RED)]);
});

test('a run that gives back several jobs passes on once, after the last', async () => {
  const board = new Board();
  const rows = [board.add(), board.add(), board.add()];
  let age = 0;
  await good(board, () => { age = 80_001; return RED; }, { age: () => age });
  assert.deepEqual(board.releases.map((x) => x.play).sort(), rows.map((x) => x.play).sort());
  assert.ok(board.releases.every((x) => x.wait === 0));
  assert.ok(rows.every((x) => x.sofar === RED || x.sofar === null));
  assert.equal(board.passes, 1);
  assert.equal(board.calls.at(-1)!.fn, 'pass_card_writes');
});

test('a run whose jobs are all done passes on once where no call could start, and never where it stopped at an empty claim', async () => {
  // The first play's text is done as the worker grows too old; the next play on its post waits.
  const board = new Board();
  const post = uuid(777);
  const one = board.add({ post, tokens: 75 });
  const two = board.add({ post, tokens: 75 });
  let age = 0;
  await good(board, () => { age = 80_001; return RED; }, { age: () => age });
  assert.deepEqual([board.finishes, board.rows, board.releases], [[text(one, RED)], [two], []]);
  assert.equal(board.passes, 1);
  assert.equal(board.calls.at(-1)!.fn, 'pass_card_writes', 'after the finish');

  // The same where the job was given back to wait.
  const waits = new Board();
  waits.add();
  age = 0;
  await good(waits, () => { age = 80_001; return new TransportFailure('no answer'); }, { age: () => age });
  assert.deepEqual([waits.releases.map((x) => x.wait), waits.passes], [[15], 1]);

  // A young worker that gives a job back to wait claims again, finds nothing, and stops there.
  const young = new Board();
  young.add();
  await good(young, () => new TransportFailure('no answer'));
  assert.deepEqual([young.releases.map((x) => x.wait), young.passes], [[15], 0]);
  assert.equal(young.calls.at(-1)!.fn, 'claim_card_writes');
});

/* ---------------------------------------------------------------- a call ---- */

test('a call asks for a piece with a minute to take it, and the frame goes straight on from the words so far', async () => {
  const board = new Board();
  const row = board.add({ tokens: 100 });
  const { requests, frames } = await good(board, [RED, piece('blue', 25)]);
  assert.deepEqual(requests.map((q) => q.maxTokens), [75, 25], 'the smaller of a piece and what is owed');
  assert.deepEqual(requests.map((q) => q.lines as string), ['many', 'onward']);
  for (const q of requests) {
    assert.equal((q as { mostMs?: number }).mostMs, 60_000);
    assert.deepEqual([q.duty, q.play, q.ignoreEos], ['cardText', row.play, true]);
    assert.deepEqual([q.temperature, q.topP, q.topK, q.minP, q.repeatPenalty, q.repeatLastN], [0.9, 0.95, 40, 0.05, 1.1, 64]);
    assert.deepEqual(q.ban, [tokenId('gpt2', ' ---')]);
    assert.deepEqual(q.stop, STOP);
  }
  assert.deepEqual(frames.map((f) => f.sofar), ['', RED]);
  assert.notEqual(frames[0]!.onward, true, 'nothing to go on from');
  assert.equal(frames[1]!.onward, true);
  assert.deepEqual(frames.map((f) => f.budget), [1024 - 100, 1024 - 25], 'the window less what is owed, not less what is asked');
  assert.deepEqual(board.finishes, [text(row, RED + piece('blue', 25))]);
});

test('the length is cut to what the window leaves room for, and the piece is the setting\'s', async () => {
  const board = new Board();
  board.add({ tokens: 768 });
  const settings = tuned({ oldVoiceWindow: 656, cardWritePieceTokens: 100 });
  assert.equal(writeTokensMost(settings), 400);
  const { requests, frames } = await good(board, ['red', 'blue', 'green', 'gold'].map((w) => piece(w, 100)), { settings });
  assert.deepEqual(requests.map((q) => q.maxTokens), [100, 100, 100, 100]);
  assert.deepEqual(frames.map((f) => f.budget), [256, 356, 456, 556]);
  assert.equal(board.finishes.length, 1);
});

test('a run on settings that hold neither of the two asks for 75 tokens and gives up at 300 seconds', async () => {
  const board = new Board();
  const row = board.add({ tokens: 150 });
  const { requests } = await good(board, [RED, BLUE], { settings: untuned() });
  assert.deepEqual(requests.map((q) => q.maxTokens), [75, 75]);
  assert.deepEqual(board.finishes, [text(row, RED + BLUE)]);

  const inside = new Board();
  inside.add({ progressAt: inside.t - 290_000 });
  await good(inside, () => { inside.t += 9_999; return new TransportFailure('no answer'); }, { settings: untuned() });
  assert.deepEqual([inside.releases.map((x) => x.wait), inside.finishes], [[15], []]);
  const at = new Board();
  const row2 = at.add({ progressAt: at.t - 290_000 });
  await good(at, () => { at.t += 10_000; return new TransportFailure('no answer'); }, { settings: untuned() });
  assert.deepEqual(at.finishes, [failure(row2, 'unreachable')]);
});

/* ---------------------------------------------------------------- after an answer ---- */

test('an answer under the share of what was asked ended early: the next call opens a paragraph, and one that did not goes on again', async () => {
  const board = new Board();
  const row = board.add();
  const short = words('red', 67, false); // under 67.5, and no mark after its last word
  const { requests, frames } = await good(board, [short, `\n ${piece('blue').trimStart()}`, GREEN, GOLD]);
  const opened = `${short}\n\n${BLUE.trimStart()}`;
  assert.deepEqual(board.saves[0], saveOf(row, 1, short, 1, true), 'an early answer keeps its last word');
  assert.deepEqual(board.saves[1], saveOf(row, 1, opened, 1, false), 'a paragraph break between, and the value\'s leading white space off');
  assert.deepEqual(board.saves[2], saveOf(row, 1, opened + GREEN, 1, false));
  assert.notEqual(frames[1]!.onward, true, 'a new paragraph is not straight on');
  assert.equal(frames[1]!.sofar, short);
  assert.deepEqual(requests.map((q) => q.lines as string), ['many', 'many', 'onward', 'onward']);
  assert.deepEqual(board.finishes, [text(row, opened + GREEN + GOLD)]);
});

test('a job whose words were left open for a paragraph is taken up with one', async () => {
  const board = new Board();
  const row = board.add({ tokens: 150, sofar: RED, stops: 1, opens: true });
  const { frames } = await good(board, [BLUE]);
  assert.notEqual(frames[0]!.onward, true);
  assert.equal(frames[0]!.sofar, RED);
  assert.deepEqual(board.finishes, [text(row, `${RED}\n\n${BLUE.trimStart()}`)]);
});

test('a piece that stops in the middle of a word loses that word, and is not early for it', async () => {
  const board = new Board();
  const row = board.add({ tokens: 150 });
  const { requests } = await good(board, [words('red', 68, false), BLUE, piece('green', 8)]);
  assert.equal(board.saves[0]?.sofar, words('red', 67, false), 'the last word is dropped with the space before it');
  assert.deepEqual([board.saves[0]?.stops, board.saves[0]?.opens], [0, false], '68 of 75 tokens is not early');
  assert.equal(requests[1]?.lines as string, 'onward');
  assert.deepEqual(board.finishes, [text(row, words('red', 67, false) + BLUE)]);

  // The white space before it may be a paragraph break.
  const broken = new Board();
  broken.add({ tokens: 150 });
  await good(broken, [`${RED}\n\nThe`, BLUE], { settings: tuned({ cardWritePieceTokens: 78 }) });
  assert.equal(broken.saves[0]?.sofar, RED);
});

test('a last word with white space or a mark after it is kept, and so is a word that is all there is', async () => {
  for (const mark of ['.', ',', '!', '?', ';', ':', ')', '"', "'", '…', ' ', '\n']) {
    const board = new Board();
    board.add();
    const said = words('red', 73, false) + mark;
    await good(board, [said, BLUE, GREEN, GOLD]);
    assert.equal(even(board.saves[0]?.sofar), even(said), `after ${JSON.stringify(mark)}`);
  }
  const board = new Board();
  board.add();
  const one = 'zqxj'.repeat(18);
  assert.ok(count(one) >= 68 && count(one) <= 75, `one word of ${count(one)} tokens`);
  await good(board, [one, BLUE, GREEN, GOLD]);
  assert.equal(board.saves[0]?.sofar, one);
  // All there is of the answer, though there are words before it.
  const onward = new Board();
  onward.add();
  await good(onward, [RED, ` ${one}`, GREEN, GOLD]);
  assert.equal(onward.saves[1]?.sofar, `${RED} ${one}`);
});

test('the last piece keeps its end, and is not saved before the finish', async () => {
  const board = new Board();
  const row = board.add({ tokens: 150 });
  await good(board, [RED, words('blue', 75)]);
  assert.deepEqual(board.saves, [saveOf(row, 1, RED, 0, false)]);
  assert.deepEqual(board.finishes, [text(row, RED + words('blue', 75))]);
});

test('an answer that finishes the tail keeps its last word, though less was asked than was owed', async () => {
  // The first piece loses its last word, so 76 are owed when the last call asks for 75.
  const board = new Board();
  const row = board.add();
  const { requests } = await good(board, [words('red', 75, false), BLUE, GREEN, words('gold', 75)]);
  const before = words('red', 74, false) + BLUE + GREEN;
  assert.equal(requests[3]?.maxTokens, 75);
  assert.equal(board.saves.at(-1)?.sofar, before);
  assert.deepEqual(board.finishes, [text(row, before + words('gold', 75))]);

  // The answer is counted whole: its last word is what reaches the share, 144 of 160.
  const reaches = new Board();
  const row2 = reaches.add({ tokens: 160 });
  await good(reaches, [RED, words('blue', 69)]);
  assert.deepEqual(reaches.finishes, [text(row2, RED + words('blue', 69))]);
  // One word fewer does not reach it, and the last word goes.
  const under = new Board();
  const row3 = under.add({ tokens: 160 });
  await good(under, [RED, words('blue', 68), piece('green', 18)]);
  assert.equal(under.saves.at(-1)?.sofar, RED + words('blue', 67));
  assert.deepEqual(under.finishes, [text(row3, RED + words('blue', 67) + piece('green', 18))]);

  // The last word takes the last of the 4,000 characters.
  const full = new Board();
  const row4 = full.add({ tokens: 768, sofar: long(3967) });
  const said = `${' a'.repeat(15)} ab`;
  assert.deepEqual([count(said), said.length], [16, 33]);
  await good(full, [said], { settings: tuned({ cardWritePieceTokens: 16 }) });
  assert.deepEqual([full.finishes, full.saves], [[text(row4, long(3967) + said)], []]);
});

test('a tail is done when its count reaches the share of the length', async () => {
  const board = new Board();
  const row = board.add();
  // 225 and 45 are 270 of 300, though 45 of the 75 asked ended early.
  await good(board, [RED, BLUE, GREEN, piece('gold', 45)]);
  assert.deepEqual(board.finishes, [text(row, RED + BLUE + GREEN + piece('gold', 45))]);

  const short = new Board();
  const row2 = short.add();
  await good(short, [RED, BLUE, GREEN, piece('gold', 44), piece('black', 31)]);
  assert.deepEqual(short.saves.at(-1), saveOf(row2, 1, RED + BLUE + GREEN + piece('gold', 44), 1, true), '269 is not yet the share');
  assert.deepEqual(short.finishes, [text(row2, `${RED + BLUE + GREEN + piece('gold', 44)}\n\n${piece('black', 31).trimStart()}`)]);
});

test('a tail is done when it ends early with its stops used up', async () => {
  const said = ['red', 'blue', 'green', 'gold'].map((w) => piece(w, 10, false));
  const board = new Board();
  const row = board.add();
  await good(board, said);
  assert.deepEqual(board.saves.map((s) => [s.stops, s.opens]), [[1, true], [2, true], [3, true]]);
  assert.deepEqual(board.finishes, [text(row, said.join('\n\n'))]);

  const none = new Board();
  const row2 = none.add();
  await good(none, [said[0]!], { settings: tuned({ cardWriteTopUps: 0 }) });
  assert.deepEqual(none.saves, []);
  assert.deepEqual(none.finishes, [text(row2, said[0]!)]);
});

test('a call asks for no more characters than six a token, or than the room left under 4,000 with the break counted', async () => {
  // Room for all it asks: six for each token.
  const roomy = new Board();
  roomy.add({ tokens: 100 });
  const first = await good(roomy, [RED, piece('blue', 25)]);
  assert.deepEqual(first.requests.map((q) => q.maxChars), [450, 150]);

  // Straight on from 3,996: four are left, and with them the tail is done.
  const near = new Board();
  const row = near.add({ tokens: 768, sofar: long(3996) });
  const r = await good(near, ['!!!!']);
  assert.deepEqual(r.requests.map((q) => q.maxChars), [4]);
  assert.deepEqual([near.finishes, near.saves], [[text(row, `${long(3996)}!!!!`)], []]);

  // A paragraph's break takes two of the ten.
  const opening = new Board();
  const row2 = opening.add({ tokens: 768, sofar: long(3990), stops: 1, opens: true });
  const r2 = await good(opening, ['abcdefg.']);
  assert.deepEqual(r2.requests.map((q) => q.maxChars), [8]);
  assert.deepEqual([opening.finishes, opening.saves], [[text(row2, `${long(3990)}\n\nabcdefg.`)], []]);
});

test('a tail is done when its words leave no room under 4,000 characters', async () => {
  // Ended early at 3,998: the break would take the last two.
  const full = new Board();
  const row = full.add({ tokens: 768, sofar: long(3996) });
  await good(full, ['!!']);
  assert.deepEqual([full.finishes, full.saves], [[text(row, `${long(3996)}!!`)], []]);

  // At 3,997 there is one after the break.
  const last = new Board();
  const row2 = last.add({ tokens: 768, sofar: long(3995) });
  const r = await good(last, ['!!', '!']);
  assert.deepEqual(r.requests.map((q) => q.maxChars), [5, 1]);
  assert.deepEqual(last.saves, [saveOf(row2, 1, `${long(3995)}!!`, 1, true)]);
  assert.deepEqual(last.finishes, [text(row2, `${long(3995)}!!\n\n!`)]);

  // Not early at 3,998: no break is owed, so two are left.
  const onward = new Board();
  const row3 = onward.add({ tokens: 768, sofar: long(3967) });
  const said = `${' a'.repeat(15)}.`;
  assert.equal(count(said), 16);
  const r3 = await good(onward, [said, '!!'], { settings: tuned({ cardWritePieceTokens: 16 }) });
  assert.deepEqual(r3.requests.map((q) => q.maxChars), [33, 2]);
  assert.deepEqual(onward.saves, [saveOf(row3, 1, long(3967) + said, 0, false)]);
  assert.deepEqual(onward.finishes, [text(row3, `${long(3967)}${said}!!`)]);
});

test('a save that answers over finishes with the words as saved', async () => {
  const board = new Board();
  const row = board.add();
  const r = await good(board, (_q, n) => { if (n === 2) row.cleared = true; return n <= 2 ? [RED, BLUE][n - 1]! : new LedgerWriteFailed('a call after the author cleared it'); });
  assert.equal(r.requests.length, 2);
  assert.equal(board.saves.length, 2);
  assert.deepEqual(board.finishes, [text(row, RED + BLUE)]);
});

test('a save that answers lost leaves the job alone', async () => {
  const board = new Board();
  const row = board.add();
  // Another worker takes the job while the second call runs.
  const r = await good(board, (_q, n) => { if (n === 2) row.attempts = 7; return n <= 2 ? [RED, BLUE][n - 1]! : new LedgerWriteFailed('a call after the claim was lost'); });
  assert.equal(board.saves.length, 2);
  assert.equal(row.sofar, RED);
  assert.deepEqual([board.finishes, board.releases], [[], []]);
  assert.deepEqual([r.counts.written, r.counts.failed, r.counts.errored], [0, 0, 0]);
});

/* ---------------------------------------------------------------- the scrubber ---- */

/** The words of every save and finish. */
const shown = (board: Board): string[] => [...board.saves.map((s) => String(s.sofar)), ...board.finishes.map((f) => String(f.text))];

test('a listed word split over two pieces is in no save and no finish', async () => {
  const board = new Board();
  const row = board.add({ tokens: 150 });
  // The first piece stops at "bad", which is dropped; the second writes the word whole, is asked again, and is clean.
  const first = `${words('red', 73, false)} bad`;
  const r = await good(board, [first, ` badword${piece('blue', 72)}`, BLUE, piece('green', 8)], { scrub: ['badword'] });
  assert.equal(r.requests.length, 3);
  assert.equal(board.saves[0]?.sofar, words('red', 73, false));
  for (const t of shown(board)) assert.ok(!t.includes('bad'), t);
  assert.deepEqual(board.finishes, [text(row, words('red', 73, false) + BLUE)]);
});

test('a number split over two pieces, neither of which is one alone, is asked again and then ends the tail at the words before it', async () => {
  const first = `${words('red', 72, false)} 555.`;
  const second = `123.4567${piece('blue', 70)}`;
  const board = new Board();
  const row = board.add();
  const r = await good(board, [first, second, second]);
  assert.equal(r.requests.length, 3, 'one more try, and no more');
  assert.equal(board.of('renew_card_write').length, 1, 'the claim is renewed before the second try');
  assert.deepEqual(board.of('renew_card_write')[0], { play: row.play, version: row.version, attempts: 1 });
  assert.deepEqual(board.saves, [saveOf(row, 1, first, 0, false)]);
  assert.deepEqual(board.finishes, [text(row, first)]);
});

test('listed words on the two sides of a paragraph break are a hit', async () => {
  const first = `${words('red', 20, false)} vile`;
  const board = new Board();
  const row = board.add({ tokens: 100 });
  const r = await good(board, [first, `toad${piece('blue', 73)}`, BLUE], { scrub: ['vile toad'] });
  assert.equal(r.requests.length, 3);
  assert.deepEqual(board.finishes, [text(row, `${first}\n\n${BLUE.trimStart()}`)]);
});

test('a listed word that is dropped as unfinished is no hit; a first piece that hits twice fails with the scrubber\'s predicate', async () => {
  const board = new Board();
  board.add({ tokens: 150 });
  const r = await good(board, [`${words('red', 73, false)} badword`, BLUE, piece('green', 8)], { scrub: ['badword'] });
  assert.equal(board.saves[0]?.sofar, words('red', 73, false), 'the word was dropped, and nothing was asked again');
  assert.equal(r.requests.length, 2);

  // The same word at the end of an answer that finishes the tail would be shown, so it is a hit.
  const last = new Board();
  const row1 = last.add({ tokens: 160 });
  const again = await good(last, [RED, `${words('blue', 72)} badword`, words('green', 75)], { scrub: ['badword'] });
  assert.equal(again.requests.length, 3);
  assert.deepEqual(last.finishes, [text(row1, RED + words('green', 75))]);

  const twice = new Board();
  const row = twice.add();
  const bad = `badword${piece('red', 73)}`;
  await good(twice, [bad, bad], { scrub: ['badword'] });
  assert.deepEqual(twice.finishes, [failure(row, 'scrub:word')]);
  assert.deepEqual(twice.saves, []);
});

test('a claim that is gone at the scrubber\'s second try leaves the job alone', async () => {
  const board = new Board();
  const row = board.add();
  const r = await good(board, (_q, n) => {
    if (n === 2) { row.attempts = 7; return ` badword${piece('blue', 72)}`; }
    return n === 1 ? RED : new LedgerWriteFailed('a call after the claim was lost');
  }, { scrub: ['badword'] });
  assert.equal(board.saves.length, 1);
  assert.equal(board.of('renew_card_write').length, 1);
  assert.equal(r.requests.length, 2);
  assert.deepEqual([board.finishes, board.releases], [[], []]);
  assert.deepEqual([r.counts.written, r.counts.failed, r.counts.errored], [0, 0, 0]);
});

test('a scrubber\'s second try that no call can start gives the job back at once', async () => {
  const bad = ` badword${piece('blue', 72)}`;
  for (const [sofar, script] of [[RED, [RED, bad]], [null, [bad]]] as const) {
    const board = new Board();
    const row = board.add();
    let age = 0;
    const r = await good(board, (_q, n) => { if (n === script.length) age = 80_001; return script[n - 1] ?? new LedgerWriteFailed('a call past the age'); }, { scrub: ['badword'], age: () => age });
    assert.equal(r.requests.length, script.length, 'the second try is not made');
    assert.deepEqual(board.releases, [{ play: row.play, version: row.version, attempts: 1, wait: 0 }]);
    assert.deepEqual([row.sofar, board.finishes], [sofar, []]);
    assert.equal(board.passes, 1);
    assert.equal(board.calls.at(-1)!.fn, 'pass_card_writes');
    assert.deepEqual(r.counts, { claimed: 1, written: 0, failed: 0, errored: 0 });
  }
});

test('a call the model layer had no time to send gives the job back at once, as one that cannot start does', async () => {
  // The first is a call straight on from the words; the second is the scrubber's second try.
  for (const script of [[RED, new NotSent()], [RED, ` badword${piece('blue', 72)}`, new NotSent()]] as const) {
    const board = new Board();
    const row = board.add();
    const r = await good(board, script, { scrub: ['badword'] });
    assert.equal(r.requests.length, script.length, 'nothing is asked after it');
    assert.deepEqual(board.releases, [{ play: row.play, version: row.version, attempts: 1, wait: 0 }]);
    assert.deepEqual([row.sofar, board.finishes], [RED, []]);
    assert.equal(board.of('claim_card_writes').length, 1, 'the run claims no more');
    assert.equal(board.passes, 1);
    assert.equal(board.calls.at(-1)!.fn, 'pass_card_writes');
    assert.deepEqual(r.counts, { claimed: 1, written: 0, failed: 0, errored: 0 });
  }
});

/* ---------------------------------------------------------------- failures ---- */

for (const [name, error] of [['a TransportFailure', () => new TransportFailure('no answer')], ['an AnswerLost', () => new AnswerLost()]] as const) {
  test(`${name} inside the quiet limit gives the claim back for 15 seconds; at the limit it ends the tail`, async () => {
    // Quiet for 290 seconds at the claim, and the call fails after 9.999: inside.
    const board = new Board();
    const row = board.add({ progressAt: board.t - 290_000 });
    const r = await good(board, () => { board.t += 9_999; return error(); });
    assert.deepEqual(board.releases, [{ play: row.play, version: row.version, attempts: 1, wait: 15 }]);
    assert.deepEqual(board.finishes, []);
    assert.equal(r.requests.length, 1);
    assert.deepEqual([r.counts.written, r.counts.failed, r.counts.errored], [0, 0, 0]);

    // After 10: at it. With no words the play fails, and with words they are the text.
    const at = new Board();
    const row2 = at.add({ progressAt: at.t - 290_000 });
    await good(at, () => { at.t += 10_000; return error(); });
    assert.deepEqual([at.finishes, at.releases], [[failure(row2, 'unreachable')], []]);
    const worded = new Board();
    const row3 = worded.add({ progressAt: worded.t - 290_000, sofar: RED });
    await good(worded, () => { worded.t += 10_000; return error(); });
    assert.deepEqual([worded.finishes, worded.releases], [[text(row3, RED)], []]);
  });
}

test('the quiet clock starts again with a piece, and a job claimed past the limit gets its call first', async () => {
  const board = new Board();
  const row = board.add({ progressAt: board.t - 900_000 });
  await good(board, (_q, n) => { board.t += 10_000; return n === 1 ? RED : new TransportFailure('no answer'); });
  assert.equal(row.sofar, RED);
  assert.deepEqual(board.releases, [{ play: row.play, version: row.version, attempts: 1, wait: 15 }]);
  assert.deepEqual(board.finishes, []);

  // The limit is the setting's.
  const tight = new Board();
  const row2 = tight.add();
  await good(tight, () => { tight.t += 60_000; return new TransportFailure('no answer'); }, { settings: tuned({ cardWriteQuietSeconds: 60 }) });
  assert.deepEqual(tight.finishes, [failure(row2, 'unreachable')]);
});

test('any other rejected answer ends the tail: at its words, or with its predicate where it has none', async () => {
  const board = new Board();
  const row = board.add();
  await good(board, [RED, new AnswerRejected('too long', 'promptTooLong')]);
  assert.deepEqual(board.saves, [saveOf(row, 1, RED, 0, false)]);
  assert.deepEqual(board.finishes, [text(row, RED)]);

  const bare = new Board();
  const row2 = bare.add();
  const r = await good(bare, [new AnswerRejected('too long', 'promptTooLong')]);
  assert.deepEqual(bare.finishes, [failure(row2, 'promptTooLong')]);
  assert.deepEqual(r.counts, { claimed: 1, written: 0, failed: 1, errored: 0 });
});

test('an empty answer straight on from the words ends early while stops are left; any other empty answer ends the tail', async () => {
  const empty = () => new AnswerRejected('the completion is empty', 'nonEmpty');
  const board = new Board();
  const row = board.add({ tokens: 150 });
  const { frames } = await good(board, [RED, empty(), BLUE]);
  assert.deepEqual(frames.map((f) => f.onward === true), [false, true, false]);
  assert.deepEqual(board.saves, [saveOf(row, 1, RED, 0, false), saveOf(row, 1, RED, 1, true)], 'saved with the same words');
  assert.deepEqual(board.finishes, [text(row, `${RED}\n\n${BLUE.trimStart()}`)]);

  // It is no piece, so the quiet clock runs on from the one before it.
  const quiet = new Board();
  const row5 = quiet.add();
  await good(quiet, (_q, n) => { quiet.t += n === 1 ? 0 : n === 2 ? 100_000 : 200_000; return n === 1 ? RED : n === 2 ? empty() : new TransportFailure('no answer'); });
  assert.deepEqual([quiet.finishes, quiet.releases], [[text(row5, RED)], []]);

  // Its stops used up.
  const used = new Board();
  const row2 = used.add({ sofar: RED, stops: 3 });
  const r = await good(used, [empty()]);
  assert.equal(r.requests.length, 1);
  assert.deepEqual(used.finishes, [text(row2, RED)]);

  // On a call that opens a paragraph.
  const open = new Board();
  const row3 = open.add({ sofar: RED, stops: 1, opens: true });
  await good(open, [empty()]);
  assert.deepEqual(open.finishes, [text(row3, RED)]);

  // On the first call of all.
  const first = new Board();
  const row4 = first.add();
  await good(first, [empty()]);
  assert.deepEqual(first.finishes, [failure(row4, 'nonEmpty')]);
});

test('a job that cannot be written ends with no call: at its words, or unreachable or emptyPost where it has none', async () => {
  const cases: readonly (readonly [string, Partial<Row>, string, Settings?])[] = [
    ['a fourth try', { tries: 3 }, 'unreachable'],
    ['the old voice off', {}, 'unreachable', tuned({ oldVoice: false })],
    ['a card that is gone', { card: 'gone' }, 'unreachable'],
    ['a play with no card', { card: null }, 'unreachable'],
    ['a card that no longer writes', { card: 'mute' }, 'unreachable'],
    ['no length recorded', { tokens: null }, 'unreachable'],
    ['a post with no visible words', { body: '[code]only hidden[/code]  ' }, 'emptyPost'],
  ];
  for (const [name, over, failed, settings] of cases) {
    const bare = new Board();
    const row = bare.add(over);
    const r = await good(bare, [], { settings });
    assert.deepEqual([r.requests.length, bare.finishes], [0, [failure(row, failed)]], name);
    const worded = new Board();
    const row2 = worded.add({ ...over, sofar: RED });
    const r2 = await good(worded, [], { settings });
    assert.deepEqual([r2.requests.length, worded.finishes], [0, [text(row2, RED)]], `${name}, with words so far`);
  }
});

test('it is the tries that end a job, never how many times it has been claimed', async () => {
  const board = new Board();
  const row = board.add({ tokens: 75, attempts: 40, tries: 2 });
  await good(board, [RED]);
  assert.deepEqual(board.finishes, [text(row, RED)]);
});

test('a play its author cleared is finished with the words it has and no call; with none it is written until its first save', async () => {
  const board = new Board();
  const row = board.add({ cleared: true, sofar: RED });
  const r = await good(board, []);
  assert.equal(r.requests.length, 0);
  assert.deepEqual(board.finishes, [text(row, RED)]);

  const bare = new Board();
  const row2 = bare.add({ cleared: true });
  const r2 = await good(bare, [RED]);
  assert.equal(r2.requests.length, 1);
  assert.deepEqual(bare.saves, [saveOf(row2, 1, RED, 0, false)]);
  assert.deepEqual(bare.finishes, [text(row2, RED)]);
});

test('a database that fails, or a ledger that does, stops the run and is thrown', async () => {
  for (const error of [new DatabaseError('boom', '57014', 500), new TransportError('no answer')]) {
    const board = new Board();
    const row = board.add();
    board.breaks = { fn: 'save_card_piece', error };
    const r = await work(board, [RED]);
    assert.equal(r.requests.length, 1);
    assert.equal(board.of('save_card_piece').length, 1, 'the piece was sent to be saved');
    assert.equal(r.thrown, error);
    assert.deepEqual([board.finishes, board.releases, board.rows], [[], [], [row]]);
    assert.equal(board.of('claim_card_writes').length, 1, 'nothing more is claimed');
  }
  const board = new Board();
  const row = board.add();
  const lost = new LedgerWriteFailed('no row');
  const r = await work(board, [RED, lost]);
  assert.equal(row.sofar, RED);
  assert.equal(r.thrown, lost);
  assert.deepEqual([board.finishes, board.releases], [[], []]);
});

test('any other error is logged by the play and the error\'s name, counted, and leaves the job claimed while the others go on', async () => {
  const board = new Board();
  const row = board.add();
  const other = board.add({ tokens: 75, body: 'Another post.' });
  const gold = piece('gold', 75, false);
  const r = await good(board, (q) => {
    if (q.play === other.play) return gold;
    return q.prompt.includes('red') ? new ProviderRefusal('HTTP 401 a secret', 401) : RED;
  });
  assert.equal(row.sofar, RED);
  assert.ok(row.heldUntil !== null && board.rows.includes(row), 'left claimed');
  assert.deepEqual(board.finishes, [text(other, gold)]);
  assert.deepEqual(board.releases, []);
  assert.deepEqual(r.counts, { claimed: 2, written: 1, failed: 0, errored: 1 });
  assert.ok(r.logged.includes(row.play) && r.logged.includes('Error'), `logged: ${r.logged}`);
  assert.ok(!r.logged.includes('secret'), 'the error\'s own words are not logged');
});

/* ---------------------------------------------------------------- the worker's age ---- */

test('workerAge is a number of at least 0 that does not go down, and grows with time', async () => {
  const first = workerAge();
  assert.ok(Number.isFinite(first) && first >= 0, `an age of ${first}`);
  const second = workerAge();
  assert.ok(second >= first);
  await new Promise((done) => setTimeout(done, 50));
  assert.ok(workerAge() > second);
});
