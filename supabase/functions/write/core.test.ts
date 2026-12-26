import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AT_ONCE, CALLS_END_MS, PIECE_MOST_MS, runWrites } from './core.ts';
import { WORKER_LIFE_MS } from '../_shared/worker.ts';
import { modelsUntil } from '../_shared/models/until.ts';
import { hangingProvider } from '../_shared/handler-test-kit.ts';
import { tokenId } from '../../../engine/system/tokens.ts';
import { DatabaseError, type Db } from '../_shared/rpc.ts';
import { ProviderRefusal, TransportFailure } from '../_shared/models/transport.ts';
import { instance as base } from '../_shared/instance.ts';
import { AnswerRejected, type CompletionRequest, type Models } from '../../../engine/system/model.ts';
import type { CardRules } from '../../../engine/rules/cards.ts';
import { writeTokensMost } from '../../../engine/rules/cards.ts';
import { LedgerWriteFailed, NotSent, models as realModels } from '../_shared/models/index.ts';
import type { ModelCallRow } from '../_shared/models/ledger.ts';
import type { Instance } from '../../../engine/rules/types.ts';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const POST = '33333333-3333-4333-8333-333333333333';
const V = '44444444-4444-4444-8444-444444444444';

const frames: unknown[] = [];
const card = {
  key: 'echo', name: 'Echo',
  writes: {
    sampling: { temperature: 0.9, topP: 0.95 },
    tokens: (config: { steps: number }) => 100 + config.steps * 50,
    frame: (input: unknown) => { frames.push(input); return { prompt: 'PROMPT', stop: ['\n\n'] }; },
  },
} as unknown as CardRules;
const instance: Instance = { ...base, cards: [...base.cards, card], system: { ...base.system, scrubWords: ['badword'] } };

const job = (over: Record<string, unknown> = {}) => ({
  play: P1, version: V, post: POST, thread: 't', attempts: 1, card: 'echo', config: { steps: 2 }, tokens: 200, author: 'Mallory',
  body: 'Hello [b]there[/b] [code]hidden[/code] friend', title: 'A title', before: [{ name: 'Ann', body: '[i]first[/i]' }], earlier: [],
  sofar: null, stops: 0, opens: false, tries: 1, quietMs: 0, cleared: false, ...over,
});

function fakeDb(rounds: unknown[][], o: { failOn?: string; renew?: boolean; save?: string } = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const queue = [...rounds];
  const db: Db = { rpc: async <T>(fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    if (o.failOn === fn) throw new DatabaseError('boom', '57014', 500);
    if (fn === 'claim_card_writes') return (queue.shift() ?? []) as T;
    if (fn === 'renew_card_write') return (o.renew ?? true) as T;
    if (fn === 'save_card_piece') return (o.save ?? 'on') as T;
    if (fn === 'release_card_write' || fn === 'pass_card_writes') return true as T;
    return { written: true, refund: null } as T;
  } };
  return { db, calls };
}
const fakeModels = (answer: (r: CompletionRequest, n: number) => string | Error) => {
  const requests: CompletionRequest[] = [];
  const models = { chat: async () => { throw new Error('no chat'); }, complete: async (r: CompletionRequest) => {
    requests.push(r);
    const a = answer(r, requests.length);
    if (a instanceof Error) throw a;
    return { value: a, usage: {}, provider: 'p', model: 'm', trims: [], retries: 0, costMicrodollars: 0 };
  } } as unknown as Models;
  return { models, requests };
};
const finishes = (calls: { fn: string; args: Record<string, unknown> }[]) => calls.filter((c) => c.fn === 'finish_card_write').map((c) => c.args);
const run = (db: Db, models: Models, onlyPost?: string) => runWrites(db, models, instance, instance.settings, 8, onlyPost, { age: () => 0 });
const argsOf = (calls: { fn: string; args: Record<string, unknown> }[], fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args);

test('a job is finished with its text, and the request carries the play, the duty, many lines and the tokens for its config', async () => {
  const { db, calls } = fakeDb([[job({ tokens: 75 })]]);
  /* A job that bought no more than a piece, answered in full, is the whole of it in one call. */
  const said = 'and so it went on '.repeat(40);
  const { models, requests } = fakeModels(() => said);
  const out = await run(db, models);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: said, failed: null }]);
  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.play, P1);
  assert.equal(requests[0]!.duty, 'cardText');
  assert.equal(requests[0]!.lines, 'many');
  assert.equal(requests[0]!.maxTokens, 75);
  assert.equal(requests[0]!.mostMs, PIECE_MOST_MS);
  assert.equal(requests[0]!.prompt, 'PROMPT');
  assert.deepEqual(requests[0]!.stop, ['\n\n']);
  assert.ok((requests[0]!.maxChars ?? 0) <= 4000);
  assert.equal(out.written, 1);
});

test('the length is the one the play recorded, whatever the card\'s rules and the settings say now', async () => {
  frames.length = 0;
  const { db } = fakeDb([[job({ tokens: 321 })]]);
  const { models, requests } = fakeModels(() => 'x');
  /* The card's rules would say 200 for these steps (and a retuned economy something else again); the job's own number is the length. */
  await run(db, models);
  assert.equal(requests[0]!.maxTokens, 75, 'a piece, of the 321 owed');
  assert.equal(requests[0]!.maxChars, 75 * 6);
  assert.equal((frames[0] as { budget: number }).budget, instance.settings.oldVoiceWindow - 321, 'framed with the window less all that is owed');
});

test('a job whose play recorded no length makes no call and is finished unreachable', async () => {
  const { db, calls } = fakeDb([[job({ tokens: null })]]);
  const { models, requests } = fakeModels(() => 'x');
  await run(db, models);
  assert.equal(requests.length, 0);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: null, failed: 'unreachable' }]);
});

test('a recorded length that is no whole number of at least 1 makes no call; one of a single token is asked for', async () => {
  for (const tokens of [0, 1.5]) {
    const { db, calls } = fakeDb([[job({ tokens })]]);
    const { models, requests } = fakeModels(() => 'x');
    await run(db, models);
    assert.equal(requests.length, 0, String(tokens));
    assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: null, failed: 'unreachable' }], String(tokens));
  }
  const { models, requests } = fakeModels(() => 'x');
  await run(fakeDb([[job({ tokens: 1 })]]).db, models);
  assert.deepEqual(requests.map((r) => r.maxTokens), [1]);
});

test('the frame is built from visible text, with the earlier tails in order', async () => {
  frames.length = 0;
  const { db } = fakeDb([[job({ earlier: [{ play: 'a', text: 'one' }, { play: 'b', text: 'two' }] })]]);
  await run(db, fakeModels(() => 'x').models);
  const f = frames[0] as { post: { name: string; text: string }; before: { name: string; text: string }[]; title: string; tails: string[] };
  assert.equal(f.post.name, 'Mallory');
  assert.ok(!f.post.text.includes('[b]') && !f.post.text.includes('hidden'), f.post.text);
  assert.ok(f.post.text.includes('Hello there'));
  assert.deepEqual(f.before, [{ name: 'Ann', text: 'first' }]);
  assert.equal(f.title, 'A title');
  assert.deepEqual(f.tails, ['one', 'two']);
});

test('a scrub hit twice finishes scrub:word', async () => {
  const { db, calls } = fakeDb([[job()]]);
  const { models, requests } = fakeModels(() => 'that is a badword');
  await run(db, models);
  assert.equal(requests.length, 2);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: null, failed: 'scrub:word' }]);
});

test('an empty completion finishes nonEmpty', async () => {
  const { db, calls } = fakeDb([[job()]]);
  await run(db, fakeModels(() => new AnswerRejected('the completion is empty', 'nonEmpty')).models);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: null, failed: 'nonEmpty' }]);
});

test('a transport failure inside the quiet time gives the job back for 15 seconds; past it, the job finishes unreachable', async () => {
  const inside = fakeDb([[job()]]);
  await run(inside.db, fakeModels(() => new TransportFailure('timed out')).models);
  assert.deepEqual(finishes(inside.calls), []);
  assert.deepEqual(argsOf(inside.calls, 'release_card_write'), [{ play: P1, version: V, attempts: 1, wait: 15 }]);
  const past = fakeDb([[job({ quietMs: 300_000 })]]);
  await run(past.db, fakeModels(() => new TransportFailure('timed out')).models);
  assert.deepEqual(finishes(past.calls), [{ play: P1, version: V, text: null, failed: 'unreachable' }]);
});

test('a job past three tries since its last piece is finished unreachable and the model is not called', async () => {
  const { db, calls } = fakeDb([[job({ tries: 4 })]]);
  const { models, requests } = fakeModels(() => 'x');
  await run(db, models);
  assert.equal(requests.length, 0);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: null, failed: 'unreachable' }]);
});

test('a card the instance no longer has is finished unreachable without a call', async () => {
  const { db, calls } = fakeDb([[job({ card: 'gone' })]]);
  const { models, requests } = fakeModels(() => 'x');
  await run(db, models);
  assert.equal(requests.length, 0);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: null, failed: 'unreachable' }]);
});

test('a bug in the call is not finished as unreachable: the job stays claimed, and the run goes on', async () => {
  const { db, calls } = fakeDb([[job(), job({ play: P2, post: V })]]);
  const out = await run(db, fakeModels((_r, n) => (n === 1 ? new TypeError('x is undefined') : 'fine')).models);
  assert.deepEqual(finishes(calls).map((f) => f.play), [P2]);
  assert.equal(out.errored, 1);
});

test('a ProviderRefusal (a bad key, a wrong address: a 401) is a bug-shaped error: counted errored, the job left claimed, and the run goes on (#583)', async () => {
  const { db, calls } = fakeDb([[job(), job({ play: P2, post: V })]]);
  const out = await run(db, fakeModels((_r, n) => (n === 1 ? new ProviderRefusal('HTTP 401 bad key', 401) : 'fine')).models);
  assert.deepEqual(finishes(calls).map((f) => f.play), [P2]);
  assert.equal(out.errored, 1);
});

test('a database error on the claim is thrown', async () => {
  const { db } = fakeDb([], { failOn: 'claim_card_writes' });
  await assert.rejects(run(db, fakeModels(() => 'x').models), DatabaseError);
});

test('a database error on the finish is thrown', async () => {
  const { db } = fakeDb([[job()]], { failOn: 'finish_card_write' });
  await assert.rejects(run(db, fakeModels(() => 'x').models), DatabaseError);
});

test('with onlyPost the claim is made for that post; without, for none', async () => {
  const a = fakeDb([]);
  await run(a.db, fakeModels(() => 'x').models, POST);
  assert.deepEqual(a.calls.map((c) => [c.fn, c.args.only_post]), [['claim_card_writes', POST]]);
  const b = fakeDb([]);
  await run(b.db, fakeModels(() => 'x').models);
  assert.equal(b.calls[0]!.args.only_post ?? null, null);
  assert.equal(b.calls[0]!.args.at_once, AT_ONCE, 'bounded on the whole board');
});

test('after a job, the post is claimed again, so the next play on it follows in order', async () => {
  const { db, calls } = fakeDb([[job()], [job({ play: P2, earlier: [{ play: P1, text: 'x' }] })], []]);
  await run(db, fakeModels(() => 'x').models, POST);
  assert.deepEqual(finishes(calls).map((f) => f.play), [P1, P2]);
  assert.equal(calls.filter((c) => c.fn === 'claim_card_writes').length, 3);
});

test('a run stops claiming once no call could start, and passes on', async () => {
  const { db, calls } = fakeDb([[job({ tokens: 75 })], [job({ play: P2 })], []]);
  let age = 0;
  await runWrites(db, fakeModels(() => { age = CALLS_END_MS - PIECE_MOST_MS + 1; return 'x'; }).models, instance, instance.settings, 8, undefined, { age: () => age });
  assert.equal(argsOf(calls, 'claim_card_writes').length, 1);
  assert.equal(calls.at(-1)!.fn, 'pass_card_writes');
});

test('a card whose frame throws for one job is that job\'s error: the others in the batch are finished, and the log has the play and the error name only', async () => {
  const boom = { ...card, writes: { ...card.writes, frame: (input: unknown) => { frames.push(input); if ((input as { post: { name: string } }).post.name === 'Boom') throw new RangeError('the post said: a secret'); return { prompt: 'PROMPT', stop: [] }; } } } as unknown as CardRules;
  const inst: Instance = { ...instance, cards: [...base.cards, boom] };
  const { db, calls } = fakeDb([[job({ author: 'Boom' }), job({ play: P2, post: V })]]);
  const logged: unknown[][] = [];
  const was = console.error;
  console.error = (...a: unknown[]) => { logged.push(a); };
  let out;
  try { out = await runWrites(db, fakeModels(() => 'fine').models, inst, inst.settings, 8, undefined, { age: () => 0 }); } finally { console.error = was; }
  assert.deepEqual(finishes(calls).map((f) => f.play), [P2]);
  assert.equal(out.errored, 1);
  assert.ok(logged.some((l) => l.includes(P1) && l.includes('RangeError')), JSON.stringify(logged));
  assert.ok(!JSON.stringify(logged).includes('secret'), 'the error\'s message is never logged');
});

test('no more jobs are claimed at a time than run at once', async () => {
  const { db, calls } = fakeDb([[]]);
  await run(db, fakeModels(() => 'x').models);
  assert.equal(calls[0]!.args.most, 3);
  const few = fakeDb([[]]);
  await runWrites(few.db, fakeModels(() => 'x').models, instance, instance.settings, 2, undefined, { age: () => 0 });
  assert.equal(few.calls[0]!.args.most, 2);
});

test('an instance whose old voice is off finishes the job unreachable, with no call', async () => {
  const { db, calls } = fakeDb([[job()]]);
  const { models, requests } = fakeModels(() => 'x');
  await runWrites(db, models, instance, { ...instance.settings, oldVoice: false }, 8, undefined, { age: () => 0 });
  assert.equal(requests.length, 0);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: null, failed: 'unreachable' }]);
});

test('a post an edit has emptied finishes emptyPost, with no call', async () => {
  frames.length = 0;
  const { db, calls } = fakeDb([[job({ body: '[code]only hidden[/code]  ' })]]);
  const { models, requests } = fakeModels(() => 'x');
  await run(db, models);
  assert.equal(requests.length, 0);
  assert.equal(frames.length, 0);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: null, failed: 'emptyPost' }]);
});

test('a frame that ignores its budget ends the job at once: nothing is sent, the job finishes promptTooLong on the first claim, and the ledger row is failed', async () => {
  const long = { ...card, writes: { ...card.writes, frame: () => ({ prompt: 'x'.repeat(200), stop: ['\n\n'] }) } } as unknown as CardRules;
  const inst: Instance = { ...instance, cards: [...base.cards, long] };
  const { db, calls } = fakeDb([[job()]]);
  let fetched = 0;
  const fetch = (async () => { fetched++; return new Response('{}'); }) as unknown as typeof globalThis.fetch;
  const rows: ModelCallRow[] = [];
  const real = realModels((n) => ({ SYSTEM_COMPLETIONS_URL: 'https://old.example' } as Record<string, string>)[n], async (row) => { rows.push(row); }, {
    tiers: { strong: 's', steady: 'm', light: 'l' }, fetch, sleep: async () => {}, oldVoice: { window: 100, count: (t: string) => t.length },
  });
  const out = await runWrites(db, real, inst, inst.settings, 8, undefined, { age: () => 0 });
  assert.equal(fetched, 0);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: null, failed: 'promptTooLong' }]);
  assert.equal(out.failed, 1);
  assert.equal(out.errored, 0);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.outcome, 'failed');
  assert.equal(rows[0]!.predicate, 'promptTooLong');
});

test('a play that bought more than the window leaves room for is owed the most that fits, asks a piece of it, and is framed with the rest as its budget', async () => {
  frames.length = 0;
  const settings = { ...instance.settings, oldVoiceWindow: 656, oldVoicePromptFloor: 256 };
  assert.equal(writeTokensMost(settings), 400);
  const { db } = fakeDb([[job({ tokens: 768 })]]);
  const { models, requests } = fakeModels(() => 'x');
  await runWrites(db, models, instance, settings, 8, undefined, { age: () => 0 });
  assert.equal(requests[0]!.maxTokens, 75);
  const frame = frames[0] as { budget: number; count: (t: string) => number };
  assert.equal(frame.budget, 656 - 400);
  assert.equal(typeof frame.count, 'function');
});

test('a window at or below the floor asks for one token and frames with the rest: the job does not throw (#582)', async () => {
  frames.length = 0;
  const settings = { ...instance.settings, oldVoiceWindow: 64, oldVoicePromptFloor: 256 };
  assert.equal(writeTokensMost(settings), 1);
  const { db, calls } = fakeDb([[job({ tokens: 25 })]]);
  const { models, requests } = fakeModels(() => 'x');
  const out = await runWrites(db, models, instance, settings, 8, undefined, { age: () => 0 });
  assert.equal(requests[0]!.maxTokens, 1);
  assert.equal((frames[0] as { budget: number }).budget, 63);
  assert.equal(out.errored, 0);
  assert.equal(finishes(calls).length, 1);
});

test('the frame is handed the counter of the settings\' tokenizer: bytes counts a byte each, gpt2 counts tokens', async () => {
  for (const [kind, expected] of [['bytes', 5], ['gpt2', 1]] as const) {
    frames.length = 0;
    const settings = { ...instance.settings, oldVoiceTokenizer: kind };
    const { db } = fakeDb([[job()]]);
    await runWrites(db, fakeModels(() => 'x').models, instance, settings, 8, undefined, { age: () => 0 });
    assert.equal((frames[0] as { count: (t: string) => number }).count('hello'), expected, kind);
  }
});

test('a play that bought less than the cap is framed with the window less that', async () => {
  frames.length = 0;
  const settings = { ...instance.settings, oldVoiceWindow: 1024, oldVoicePromptFloor: 256 };
  const { db } = fakeDb([[job({ tokens: 100 })]]);
  const { models, requests } = fakeModels(() => 'x');
  await runWrites(db, models, instance, settings, 8, undefined, { age: () => 0 });
  assert.equal(requests[0]!.maxTokens, 75);
  assert.equal((frames[0] as { budget: number }).budget, 1024 - 100);
});

/* The words in pieces (docs/plans/2026-12-24-old-voice-pieces-plan.md, Task 4). The bytes tokenizer counts a character each, so a text's length is its own. */
const bytes = { ...instance.settings, oldVoiceTokenizer: 'bytes' as const, cardWriteFullShare: 0.9, cardWriteTopUps: 3, cardWritePieceTokens: 100 };
const scripted = (answers: (string | Error)[]) => fakeModels((_r, n) => answers[n - 1] ?? 'z'.repeat(500));
const x = (n: number) => 'x'.repeat(n);
const young = { age: () => 0 };
const piecesRun = (db: Db, models: Models, settings = bytes, i: Instance = instance) => runWrites(db, models, i, settings, 8, undefined, young);
/* A frame that writes the tail so far and the break into the prompt, as the card's own does. */
const writing = { ...card, writes: { ...card.writes, frame: (input: { sofar: string; budget: number; onward?: boolean }) => { frames.push(input); return { prompt: `P|${input.sofar === '' || input.onward ? input.sofar : `${input.sofar}\n\n`}`, stop: ['\n\n'] }; } } } as unknown as CardRules;
const writingInstance: Instance = { ...instance, cards: [...base.cards, writing] };
const saves = (calls: { fn: string; args: Record<string, unknown> }[]) => argsOf(calls, 'save_card_piece').map((a) => [a.sofar, a.stops, a.opens]);

test('pieces go straight on: each is saved, the next is framed and asked from it, and the last is the finish', async () => {
  frames.length = 0;
  const { db, calls } = fakeDb([[job({ tokens: 200 })]]);
  const { models, requests } = scripted([`${x(99)}.`, `${x(99)}.`]);
  await piecesRun(db, models, bytes, writingInstance);
  assert.deepEqual(requests.map((r) => [r.maxTokens, r.lines, r.prompt]), [[100, 'many', 'P|'], [100, 'onward', `P|${x(99)}.`]]);
  assert.deepEqual(saves(calls), [[`${x(99)}.`, 0, false]]);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: `${x(99)}.${x(99)}.`, failed: null }]);
});

test('an unfinished last word is dropped before the save, never from an early answer or the last piece', async () => {
  const { db, calls } = fakeDb([[job({ tokens: 300 })]]);
  await piecesRun(db, scripted([`${x(90)} half`, ` ${x(10)} half`, `${x(99)}.`, `${x(90)} end`]).models);
  const first = x(90);
  const second = `${first} ${x(10)} half`;
  assert.deepEqual(saves(calls).map((s) => s[0]), [first, second, `${second}\n\n${x(99)}.`]);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: `${second}\n\n${x(99)}.${x(90)} end`, failed: null }]);
});

test('short answers: each opens a paragraph, and after cardWriteTopUps of them the tail is done', async () => {
  const { db, calls } = fakeDb([[job({ tokens: 400 })]]);
  const { models, requests } = scripted([x(3), ` ${x(4)}`, x(5), x(6), x(7)]);
  await piecesRun(db, models);
  assert.equal(requests.length, 4);
  assert.deepEqual(requests.map((r) => r.lines), ['many', 'many', 'many', 'many']);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: [x(3), x(4), x(5), x(6)].join('\n\n'), failed: null }]);
});

/* A room under the 4,000 characters so small that the cap keeps white space alone: no words landed, so nothing is saved as a piece of them. */
test('an answer that is white space alone is no words: it counts as an empty one', async () => {
  const sofar = x(3998);
  /* GPT-2 counts about eight of these characters a token, so the words are far short of the 768 tokens bought. */
  const { db, calls } = fakeDb([[job({ tokens: 768, sofar })]]);
  const { models, requests } = scripted(['\n\n']);
  await runWrites(db, models, instance, { ...bytes, oldVoiceTokenizer: 'gpt2', oldVoiceWindow: 20_000 }, 8, undefined, young);
  assert.equal(requests[0]!.maxChars, 2);
  assert.deepEqual(saves(calls), []);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: sofar, failed: null }]);
});

test('words so far that already hold the share, or leave no room, are finished with no call', async () => {
  for (const sofar of [x(180), x(4000)]) {
    const { db, calls } = fakeDb([[job({ tokens: 200, sofar })]]);
    const { models, requests } = scripted([]);
    await piecesRun(db, models);
    assert.equal(requests.length, 0);
    assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: sofar, failed: null }]);
  }
});

test('a save that answers lost ends this run\'s work on the job: no finish, no release, no count', async () => {
  const { db, calls } = fakeDb([[job({ tokens: 200 })]], { save: 'lost' });
  const { models, requests } = scripted([`${x(99)}.`, x(100)]);
  const out = await piecesRun(db, models);
  assert.equal(requests.length, 1);
  assert.deepEqual([finishes(calls), argsOf(calls, 'release_card_write')], [[], []]);
  assert.deepEqual(out, { claimed: 1, written: 0, failed: 0, errored: 0 });
});

test('a piece rejected, by the scrubber or otherwise, ends the tail at the words before it', async () => {
  for (const bad of [new AnswerRejected('too long', 'promptTooLong'), 'a badword']) {
    const { db, calls } = fakeDb([[job({ tokens: 200 })]]);
    await piecesRun(db, scripted([`${x(99)}.`, bad, bad]).models);
    assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: `${x(99)}.`, failed: null }]);
  }
});

test('the request carries the card\'s sampling, the ban as token ids, ignoreEos and the frame\'s stop pattern; a bytes tokenizer has no ids, so no ban', async () => {
  const pattern = /-{2,}[ \t]*Posted by /;
  const sampled = { ...card,
    writes: { ...card.writes, sampling: { temperature: 0.7, topP: 0.8, topK: 40, minP: 0.05, repeatPenalty: 1.6, repeatLastN: 64, ban: ['Posted', ' Quote', 'no such token \u0000'] }, frame: () => ({ prompt: 'PROMPT', stop: ['\n\n'], stopPattern: pattern }) } } as unknown as CardRules;
  const inst: Instance = { ...instance, cards: [...base.cards, sampled] };
  const long = x(2000);
  const gpt2 = fakeDb([[job()]]); const a = scripted([long]);
  await runWrites(gpt2.db, a.models, inst, { ...inst.settings, oldVoiceTokenizer: 'gpt2' }, 8, undefined, { age: () => 0 });
  const r = a.requests[0]!;
  assert.equal(r.temperature, 0.7); assert.equal(r.topP, 0.8); assert.equal(r.topK, 40); assert.equal(r.minP, 0.05);
  assert.equal(r.repeatPenalty, 1.6); assert.equal(r.repeatLastN, 64); assert.equal(r.ignoreEos, true);
  assert.equal(r.stopPattern, pattern);
  assert.deepEqual(r.ban, [tokenId('gpt2', 'Posted'), tokenId('gpt2', ' Quote')]);
  assert.ok(r.ban!.every((id) => Number.isInteger(id)) && r.ban!.length === 2);
  const none = fakeDb([[job()]]); const b = scripted([long]);
  await runWrites(none.db, b.models, inst, { ...inst.settings, oldVoiceTokenizer: 'bytes' }, 8, undefined, { age: () => 0 });
  assert.ok(!('ban' in b.requests[0]!), 'no ids, no ban key');
});

test('a card that gives only temperature and top-p sends no other sampling number, and still ignores end-of-text', async () => {
  const { db } = fakeDb([[job()]]);
  const { models, requests } = scripted([x(2000)]);
  await runWrites(db, models, instance, bytes, 8, undefined, { age: () => 0 });
  const r = requests[0]!;
  for (const k of ['topK', 'minP', 'repeatPenalty', 'repeatLastN', 'ban', 'stopPattern']) assert.ok(!(k in r) || (r as unknown as Record<string, unknown>)[k] === undefined, k);
  assert.equal(r.ignoreEos, true);
  assert.ok(!('stopPattern' in requests[0]!), 'nor a stop pattern the frame did not give');
});

test('a share of 0.07 of a 100-token play is 7 tokens, not 8: a 7-token answer is full, one call', async () => {
  const { db, calls } = fakeDb([[job({ tokens: 100 })]]);
  const { models, requests } = scripted([x(7)]);
  await runWrites(db, models, instance, { ...bytes, cardWriteFullShare: 0.07 }, 8, undefined, { age: () => 0 });
  assert.equal(requests.length, 1);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: x(7), failed: null }]);
});

/* The claim is renewed before the scrubber's second call alone (issue #584; 0354); every other call runs on the claim or the save before it. */
const renewals = (calls: { fn: string; args: Record<string, unknown> }[]) => calls.filter((c) => c.fn === 'renew_card_write');

test('pieces renew nothing: the saves do it', async () => {
  const { db, calls } = fakeDb([[job({ tokens: 200 })]]);
  await piecesRun(db, scripted([`${x(99)}.`, x(100)]).models);
  assert.equal(renewals(calls).length, 0);
});

test('a scrubbed first answer renews the claim once, before the second call', async () => {
  const { db, calls } = fakeDb([[job({ tokens: 75 })]]);
  const order: string[] = [];
  const inner = db.rpc;
  const logged: Db = { rpc: async <T>(fn: string, args: Record<string, unknown>) => { order.push(fn); return inner<T>(fn, args); } };
  const { models } = scripted(['a badword', x(150)]);
  const models2 = { complete: async (r: CompletionRequest) => { order.push('call'); return models.complete(r); } } as unknown as Models;
  await piecesRun(logged, models2);
  assert.deepEqual(renewals(calls).map((c) => c.args), [{ play: P1, version: V, attempts: 1 }]);
  assert.deepEqual(order, ['claim_card_writes', 'call', 'renew_card_write', 'call', 'finish_card_write', 'claim_card_writes']);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: x(150), failed: null }]);
});

test('a renewal that says no before the second call makes no second call and no finish', async () => {
  const { db, calls } = fakeDb([[job()]], { renew: false });
  const { models, requests } = scripted(['a badword', x(150)]);
  const out = await piecesRun(db, models);
  assert.equal(requests.length, 1);
  assert.equal(renewals(calls).length, 1);
  assert.deepEqual(finishes(calls), []);
  assert.deepEqual(out, { claimed: 1, written: 0, failed: 0, errored: 0 });
});

test('a database error from the renewal stops the run', async () => {
  const { db, calls } = fakeDb([[job()]], { failOn: 'renew_card_write' });
  const { models, requests } = scripted(['a badword', x(150)]);
  await assert.rejects(piecesRun(db, models), DatabaseError);
  assert.equal(requests.length, 1);
  assert.deepEqual(finishes(calls), []);
});

test('a database error from a save stops the run', async () => {
  const { db, calls } = fakeDb([[job({ tokens: 200 })]], { failOn: 'save_card_piece' });
  await assert.rejects(piecesRun(db, scripted([`${x(99)}.`]).models), DatabaseError);
  assert.deepEqual(finishes(calls), []);
});

/* ------------------------------------------------------------------ the run's time (#2610) ---- */

test('an error that stops the run stops the other jobs at their next piece, and the first one is thrown', async () => {
  for (const [name, error] of [['the ledger', new LedgerWriteFailed('no row')], ['the database', new DatabaseError('gone', '57014', 500)]] as const) {
    const { db, calls } = fakeDb([[job(), job({ play: P2 })]]);
    /* P1's first call fails after P2's first has been asked; P2's second would be the run going on. */
    const { models, requests } = fakeModels((r) => (r.play === P1 ? error : 'some words. '));
    await assert.rejects(run(db, models), error, name);
    assert.deepEqual(requests.map((r) => r.play), [P1, P2], name);
    assert.deepEqual(finishes(calls), [], name);
    assert.equal(argsOf(calls, 'pass_card_writes').length, 0, name);
  }
  const first = new DatabaseError('first', '57014', 500);
  const { models } = fakeModels((r) => (r.play === P1 ? first : new DatabaseError('second', '57014', 500)));
  await assert.rejects(run(fakeDb([[job(), job({ play: P2 })]]).db, models), first);
});

test('a share of nothing still makes a call: only words are ever finished', async () => {
  const { db, calls } = fakeDb([[job()]]);
  const { models, requests } = fakeModels(() => 'some words');
  await runWrites(db, models, instance, { ...instance.settings, cardWriteFullShare: 0 }, 8, undefined, { age: () => 0 });
  assert.equal(requests.length, 1);
  assert.deepEqual(finishes(calls), [{ play: P1, version: V, text: 'some words', failed: null }]);
});

test('a provider that never answers ends each call at 60 seconds, writes its row and gives its job back', async (t) => {
  const h = hangingProvider(t);
  const { db, calls } = fakeDb([[job(), job({ play: P2 })]]);
  const out = await h.ends(runWrites(db, modelsUntil(Date.now() + CALLS_END_MS, h, db, instance.settings), instance, instance.settings, 8, undefined, { age: () => h.since() }));
  assert.deepEqual(out, { claimed: 2, written: 0, failed: 0, errored: 0 });
  assert.equal(h.since(), PIECE_MOST_MS);
  assert.equal(h.asked(), 2, 'one attempt a job');
  assert.deepEqual(finishes(calls), []);
  assert.deepEqual(argsOf(calls, 'release_card_write').map((a) => a.wait), [15, 15]);
  assert.deepEqual(argsOf(calls, 'record_model_call').map((a) => (a.payload as { predicate: string }).predicate), ['noAnswer', 'noAnswer']);
});

test('no call outlives CALLS_END_MS: one started at the last moment has its whole minute and ends there', async (t) => {
  assert.equal(CALLS_END_MS, WORKER_LIFE_MS - 10_000);
  assert.equal(CALLS_END_MS - PIECE_MOST_MS, 80_000);
  const h = hangingProvider(t);
  const { db, calls } = fakeDb([[job()]]);
  const start = CALLS_END_MS - PIECE_MOST_MS;
  await h.ends(runWrites(db, modelsUntil(Date.now() + CALLS_END_MS - start, h, db, instance.settings), instance, instance.settings, 8, undefined, { age: () => start + h.since() }));
  assert.equal(start + h.since(), CALLS_END_MS);
  assert.deepEqual(argsOf(calls, 'release_card_write').map((a) => a.wait), [15]);
  assert.equal(calls.at(-1)!.fn, 'pass_card_writes');
});

test('a call the model layer would not send gives the job back where it was, with no finish: the first, a later piece\'s, and the scrubber\'s second', async () => {
  for (const [name, answers] of [['first', [new NotSent()]], ['later', [`${x(99)}.`, new NotSent()]], ['second', ['a badword', new NotSent()]]] as const) {
    const { db, calls } = fakeDb([[job({ tokens: 200 })], [job({ play: P2 })]]);
    const out = await piecesRun(db, scripted([...answers]).models);
    assert.deepEqual(finishes(calls), [], name);
    assert.deepEqual(argsOf(calls, 'release_card_write'), [{ play: P1, version: V, attempts: 1, wait: 0 }], name);
    assert.equal(argsOf(calls, 'claim_card_writes').length, 1, name);
    assert.equal(calls.at(-1)!.fn, 'pass_card_writes', name);
    assert.deepEqual(out, { claimed: 1, written: 0, failed: 0, errored: 0 }, name);
  }
});
