import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CassetteMiss, rehearsalFetch, rehearsalModels, type Mode } from './models.ts';
import { AnswerLost, AnswerRejected, SchemaRefused } from '../../supabase/functions/_shared/models/index.ts';
import type { ModelCallRow } from '../../supabase/functions/_shared/models/ledger.ts';
import { TransportFailure } from '../../supabase/functions/_shared/models/transport.ts';
import type { ChatRequest, CompletionRequest, Models } from '../../engine/system/model.ts';
import { stubModels } from './trial-stub.ts';

const TIERS = { strong: 'big-model', steady: 'mid-model', light: 'small-model' } as const;
const chat: ChatRequest = { duty: 'meeting', tier: 'strong', system: 's', messages: [{ role: 'user', content: 'go' }], schema: { type: 'object', properties: { words: { type: 'string' } }, required: ['words'], additionalProperties: false }, maxTokens: 100, staff: 'boss', meeting: 1 };
const completion: CompletionRequest = { duty: 'chatter', prompt: 'say', temperature: 0.5, topP: 1, stop: [], maxTokens: 20 };
const dir = (): string => mkdtempSync(join(tmpdir(), 'cassette-'));

/** A fake of the real factory: counts live calls, writes a row through the record it was given, and costs 2 dollars a call. */
function fakeLive(behavior: { reject?: boolean; lose?: boolean } = {}) {
  const calls: string[] = [];
  const factory = ((_env: unknown, record: (row: ModelCallRow) => Promise<void>): Models => {
    const row = (duty: string, outcome: ModelCallRow['outcome'], predicate: string | null): ModelCallRow => ({
      duty, staff: null, provider: 'anthropic', model: 'big-model', serviceTier: 'standard', inputTokens: 10, outputTokens: 5, cacheReadTokens: null,
      cacheWrite5mTokens: null, cacheWrite1hTokens: null, gpuSeconds: null, costMicrodollars: 2_000_000, outcome, predicate, trims: [], retries: 0, meeting: null, play: null,
    });
    return {
      async chat(r) {
        calls.push(r.duty);
        if (behavior.reject) { await record(row(r.duty, 'rejected', 'validJson')); throw new AnswerRejected('the answer is not JSON', 'validJson'); }
        if (behavior.lose) { await record(row(r.duty, 'rejected', 'answerArrived')); throw new AnswerLost(); }
        await record(row(r.duty, 'ok', null));
        return { value: { words: 'live' }, usage: { inputTokens: 10, outputTokens: 5 }, provider: 'anthropic', model: 'big-model', trims: [], retries: 0, costMicrodollars: 2_000_000 };
      },
      async complete(r) {
        calls.push(r.duty);
        await record(row(r.duty, 'ok', null));
        return { value: 'text', usage: {}, provider: 'completions', model: 'default', trims: [], retries: 0, costMicrodollars: 2_000_000 };
      },
    };
  }) as never;
  return { factory, calls };
}

function setup(mode: Mode, d: string, live = fakeLive(), dollars = 5) {
  const rows: ModelCallRow[] = [];
  const made = rehearsalModels({ mode, dir: d, cap: { dollars }, live: live.factory });
  const m = made(() => undefined, async (row) => { rows.push(row); }, { tiers: TIERS, oldVoice: { window: 1024, count: (t: string) => t.length } });
  return { made, m, rows, live };
}

test('a miss in record calls live once, saves it, and a second run replays it with no live call', async () => {
  const d = dir();
  const first = setup('record', d);
  const a = await first.m.chat(chat);
  assert.deepEqual(a.value, { words: 'live' });
  assert.deepEqual(first.live.calls, ['meeting']);
  assert.equal(readdirSync(d).length, 1, 'one JSON file per key');

  const second = setup('record', d);
  const b = await second.m.chat({ ...chat, staff: 'someone-else', meeting: 9 });
  assert.deepEqual(b.value, { words: 'live' });
  assert.deepEqual(second.live.calls, [], 'no live call on a hit');
  assert.equal(second.rows.length, 1, 'the recorded row is written again');
  assert.equal(second.rows[0]!.costMicrodollars, 2_000_000);
  assert.equal(second.rows[0]!.staff, 'someone-else', 'the row carries this run\'s staff and meeting');
  assert.equal(second.rows[0]!.meeting, 9);
  assert.equal(second.made.cap.liveMicrodollars(), 0, 'a replayed row is never counted');
  assert.equal(second.made.calls[0]!.replayed, true);
  assert.equal(first.made.calls[0]!.replayed, false);
});

test('a miss in a second call with the same request inside one record run replays the first', async () => {
  const s = setup('record', dir());
  await s.m.chat(chat);
  await s.m.chat(chat);
  assert.deepEqual(s.live.calls, ['meeting']);
});

test('offline throws CassetteMiss naming the duty and key on a miss, and replays a hit', async () => {
  const d = dir();
  const off = setup('offline', d);
  await assert.rejects(() => off.m.chat(chat), (e: unknown) => e instanceof CassetteMiss && /meeting/.test(e.message) && /[0-9a-f]{64}/.test(e.message));
  assert.deepEqual(off.live.calls, []);
  await setup('record', d).m.chat(chat);
  assert.deepEqual((await setup('offline', d).m.chat(chat)).value, { words: 'live' });
});

test('fresh ignores the cassette and calls live again', async () => {
  const d = dir();
  await setup('record', d).m.chat(chat);
  const fresh = setup('fresh', d);
  await fresh.m.chat(chat);
  assert.deepEqual(fresh.live.calls, ['meeting']);
});

test('the live total counts live rows only, and cap.reached() turns true at the cap', async () => {
  const d = dir();
  await setup('record', d).m.chat(chat); // saved: 2 dollars
  const s = setup('record', d, fakeLive(), 4);
  assert.equal(s.made.cap.reached(), false);
  await s.m.chat(chat); // replay, uncounted
  assert.equal(s.made.cap.liveMicrodollars(), 0);
  await s.m.chat({ ...chat, system: 'other 1' });
  assert.equal(s.made.cap.liveMicrodollars(), 2_000_000);
  assert.equal(s.made.cap.reached(), false);
  await s.m.complete(completion);
  assert.equal(s.made.cap.liveMicrodollars(), 4_000_000);
  assert.equal(s.made.cap.reached(), true);
});

test('a rejection is saved, and a replay rethrows AnswerRejected with its predicate and writes its row', async () => {
  const d = dir();
  const rec = setup('record', d, fakeLive({ reject: true }));
  await assert.rejects(() => rec.m.chat(chat), (e: unknown) => e instanceof AnswerRejected && e.predicate === 'validJson');
  const again = setup('record', d);
  await assert.rejects(() => again.m.chat(chat), (e: unknown) => e instanceof AnswerRejected && e.predicate === 'validJson' && /not JSON/.test(e.message));
  assert.deepEqual(again.live.calls, []);
  assert.equal(again.rows[0]!.outcome, 'rejected');
  assert.equal(again.rows[0]!.predicate, 'validJson');
  assert.ok(again.made.calls[0]!.error);
});

test('an answer that broke off is not saved, so the next run asks live again', async () => {
  const d = dir();
  await assert.rejects(() => setup('record', d, fakeLive({ lose: true })).m.chat(chat), AnswerLost);
  assert.deepEqual(readdirSync(d), []);
  const again = setup('record', d);
  assert.deepEqual((await again.m.chat(chat)).value, { words: 'live' });
});

test('stub never calls live: chat gets the least answer, complete fails as production does with no completions server, both priced at zero under provider stub', async () => {
  const s = setup('stub', dir());
  const r = await s.m.chat(chat);
  assert.deepEqual(r.value, { words: 'stub' });
  assert.equal(r.provider, 'stub');
  assert.equal(r.costMicrodollars, 0);
  await assert.rejects(() => s.m.complete(completion), (e: unknown) => e instanceof Error && !(e instanceof AnswerRejected) && e.message === 'SYSTEM_COMPLETIONS_URL is not set');
  assert.deepEqual(s.live.calls, []);
  assert.deepEqual(s.rows.map((x) => [x.provider, x.costMicrodollars, x.outcome, x.predicate]), [['stub', 0, 'ok', null], ['stub', 0, 'failed', null]]);
  assert.equal(s.made.cap.reached(), false);
});

test('stub repairs a chat answer against its rules: a bound it cannot meet is a rejection naming the predicate', async () => {
  const s = setup('stub', dir());
  const rules = { type: 'object', fields: { words: { type: 'string', minLength: 1 }, mood: { type: 'enum', values: ['x'], optional: true } } } as const;
  const r = await s.m.chat({ ...chat, rules, schema: { type: 'object', properties: { words: { type: 'string' } }, required: ['words'], additionalProperties: false } });
  assert.ok(r.value);
  const rejected = await s.m.chat({ ...chat, rules: { type: 'object', fields: { missing: { type: 'string' } } } }).catch((e) => e);
  assert.ok(rejected instanceof AnswerRejected);
  assert.equal(s.rows.at(-1)!.outcome, 'rejected');
});

test('the calls are kept for the report', async () => {
  const s = setup('record', dir());
  await s.m.chat(chat);
  const [call] = s.made.calls;
  assert.equal(call!.duty, 'meeting');
  assert.equal(call!.staff, 'boss');
  assert.match(call!.key, /^[0-9a-f]{64}$/);
  assert.deepEqual(call!.value, { words: 'live' });
  assert.equal(call!.cost, 2_000_000);
});

test('feeds are recorded and replayed by URL and simulated day; offline misses; stub answers an empty body', async () => {
  const d = dir();
  let hits = 0;
  const live = (async () => { hits++; return new Response('<rss/>', { status: 200 }); }) as unknown as typeof fetch;
  let day = '2026-11-01';
  const f = rehearsalFetch('record', d, { day: () => day, live });
  assert.equal(await (await f('https://news.example/feed')).text(), '<rss/>');
  assert.equal(await (await f('https://news.example/feed')).text(), '<rss/>');
  assert.equal(hits, 1);
  day = '2026-11-02';
  await f('https://news.example/feed');
  assert.equal(hits, 2, 'a new day is a new key');
  await assert.rejects(() => rehearsalFetch('offline', d, { day: () => '2030-01-01', live })('https://news.example/feed'), CassetteMiss);
  assert.equal(await (await rehearsalFetch('offline', d, { day: () => '2026-11-01', live })('https://news.example/feed')).text(), '<rss/>');
  const stub = rehearsalFetch('stub', d, { day: () => day, live });
  assert.equal(await (await stub('https://news.example/other')).text(), '');
  assert.equal(hits, 2);
});

test('record mode: two different live chats on one simulated day each reach the provider; the feed cassette never carries a model call', async () => {
  const d = dir();
  let reached = 0;
  const provider = (async (_u: unknown, init?: RequestInit) => {
    reached++;
    const sys = JSON.parse(String(init?.body)).system;
    return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({ line: sys }) }],
      usage: { input_tokens: 1000, output_tokens: 500, service_tier: 'standard' } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  // What run.ts hands the handlers: deps.fetch is the feeds' cassette, and each handler passes it to deps.models as options.fetch.
  // The models' live calls must go through their own transport, never through the feed cassette, which keys on URL and day only.
  const feeds = rehearsalFetch('record', d, { day: () => '2027-01-31', live: (async () => { throw new Error('a model call reached the feed cassette'); }) as unknown as typeof fetch });
  const m = rehearsalModels({ mode: 'record', dir: d, cap: { dollars: 5 }, transport: provider });
  const env = (k: string) => (k === 'ANTHROPIC_API_KEY' ? 'placeholder' : undefined);
  const models = m(env, async () => {}, { tiers: { strong: 'claude-opus-5-5', steady: 'claude-sonnet-5-5', light: 'claude-haiku-5-5' }, oldVoice: { window: 1024, count: (t: string) => t.length }, fetch: feeds });
  const base = { duty: 'microEvent', tier: 'light', messages: [{ role: 'user', content: 'Go.' }], schema: { type: 'object', additionalProperties: false }, maxTokens: 300 } as const;
  const a = await models.chat({ ...base, system: 'first prompt' } as never);
  const b = await models.chat({ ...base, system: 'second prompt' } as never);
  assert.equal(reached, 2, 'the second call reached the provider');
  assert.deepEqual(a.value, { line: 'first prompt' });
  assert.deepEqual(b.value, { line: 'second prompt' });
  assert.ok(!readdirSync(d).some((f) => f.startsWith('feed-')), 'no model call was saved as a feed');
});

const refused = { ...chat, schema: { type: 'object', properties: { xs: { type: 'array', items: { type: 'string' }, maxItems: 3 } }, required: ['xs'], additionalProperties: false } } as ChatRequest;

/** A refused schema is sent nowhere, so its row carries no usage. */
const noUsage = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWrite5mTokens', 'cacheWrite1hTokens', 'gpuSeconds'] as const;

test('stub holds a schema to the provider\'s rules: SchemaRefused, its failed row written, nothing answered', async () => {
  const s = setup('stub', dir());
  await assert.rejects(() => s.m.chat(refused), (e: unknown) => e instanceof SchemaRefused && e.predicate === 'keyword(maxItems)');
  assert.equal(s.rows.length, 1);
  assert.equal(s.rows[0]!.outcome, 'failed');
  assert.equal(s.rows[0]!.predicate, 'keyword(maxItems)');
  assert.equal(s.rows[0]!.costMicrodollars, 0);
  assert.deepEqual([s.rows[0]!.provider, s.rows[0]!.model], ['stub', 'stub'], 'stub mode names stub');
  for (const k of noUsage) assert.equal(s.rows[0]![k], null, `${k}: no usage`);
  assert.deepEqual(s.live.calls, []);
});

test('a cassette does not hide a refused schema: a held call whose schema is now refused throws in every mode, and goes nowhere live', async () => {
  const d = dir();
  // Hold a call under the refused request's key, as an older run would have.
  const { callKey } = await import('../../engine/rehearsal/cassette.ts');
  const { createHash } = await import('node:crypto');
  const key = callKey('chat', refused, 'big-model', (t: string) => createHash('sha256').update(t).digest('hex'));
  const { writeFileSync } = await import('node:fs');
  const row = { duty: 'meeting', staff: null, provider: 'anthropic', model: 'big-model', serviceTier: null, inputTokens: 1, outputTokens: 1, cacheReadTokens: null, cacheWrite5mTokens: null, cacheWrite1hTokens: null, gpuSeconds: null, costMicrodollars: 5, outcome: 'ok', predicate: null, trims: [], retries: 0, meeting: null, play: null };
  writeFileSync(join(d, `${key}.json`), JSON.stringify({ key, kind: 'chat', request: refused, result: { value: { xs: [] }, usage: {}, provider: 'anthropic', model: 'big-model', trims: [], retries: 0, costMicrodollars: 5 }, row }));
  for (const mode of ['record', 'offline', 'fresh'] as const) {
    const s = setup(mode, d);
    await assert.rejects(() => s.m.chat(refused), (e: unknown) => e instanceof SchemaRefused && e.predicate === 'keyword(maxItems)', mode);
    assert.deepEqual(s.live.calls, [], mode);
    assert.deepEqual(s.rows.map((r) => [r.outcome, r.predicate]), [['failed', 'keyword(maxItems)']], mode);
    assert.equal(s.rows[0]!.costMicrodollars, 0, mode);
    assert.deepEqual([s.rows[0]!.provider, s.rows[0]!.model], ['anthropic', 'big-model'], `${mode}: the row names where the call would have gone`);
    for (const k of noUsage) assert.equal(s.rows[0]![k], null, `${mode}: ${k}: no usage`);
  }
});

test('a refused schema in record mode with an empty cassette never reaches the live adapter and writes one failed row naming the tier\'s provider and model', async () => {
  const d = dir();
  const s = setup('record', d);
  await assert.rejects(() => s.m.chat({ ...refused, tier: 'light' }), (e: unknown) => e instanceof SchemaRefused);
  assert.deepEqual(s.live.calls, []);
  assert.equal(s.rows.length, 1);
  assert.deepEqual([s.rows[0]!.outcome, s.rows[0]!.provider, s.rows[0]!.model, s.rows[0]!.costMicrodollars], ['failed', 'anthropic', 'small-model', 0]);
  assert.equal(readdirSync(d).length, 0, 'nothing is saved');
  assert.equal(s.made.cap.liveMicrodollars(), 0);
});

test('a completion request is never schema-checked: it goes live in record mode and fails as production does in stub', async () => {
  const live = setup('record', dir());
  assert.equal((await live.m.complete({ ...completion, schema: refused.schema } as never)).value, 'text');
  assert.deepEqual(live.live.calls, ['chatter']);
  const stub = setup('stub', dir());
  await assert.rejects(() => stub.m.complete({ ...completion, schema: refused.schema } as never), (e: unknown) => !(e instanceof SchemaRefused) && e instanceof Error && e.message === 'SYSTEM_COMPLETIONS_URL is not set');
});

// The adapter takes whatever is thrown inside its fetch for a transport failure, and a run lost to transport is held again: a failure of our own there must come out as itself.
for (const [what, make] of [
  ['a request dropped while it was being answered', () => { throw new Error('socket hang up'); }],
  ['a request a gateway gave up on', () => new Response('gateway timeout', { status: 504 })],
  ['an answer that broke off', () => new Response(new ReadableStream({ start: (c) => { c.error(new Error('reset')); } }), { status: 200 })],
] as const) {
  test(`a failure to count ${what} comes out as itself, though it happens once`, async () => {
    let clock = 0;
    let failed = false;
    const made = rehearsalModels({
      mode: 'record', dir: dir(), cap: { dollars: 5 }, now: () => clock,
      transport: (async () => { clock += 60_000; return make(); }) as typeof fetch,
      unpriced: { microdollars: 7, seen: () => { if (!failed) { failed = true; throw new Error('our books cannot be written'); } } },
    });
    const m = made(() => 'k', async () => {}, { tiers: TIERS, oldVoice: { window: 100, count: () => 1 }, sleep: async () => {} });
    await assert.rejects(m.chat(chat), (e: Error) => e.message === 'our books cannot be written' && !(e instanceof TransportFailure) && !(e instanceof AnswerLost));
  });
}

test('the stub models refuse pictures, naming themselves, rather than drop them', async () => {
  const pictured = { ...chat, messages: [{ role: 'user' as const, content: 'Look.', images: [{ type: 'image/png', base64: 'AAAA' }] }] };
  const s = setup('stub', dir());
  await assert.rejects(() => s.m.chat(pictured), /stub models cannot take images/);
});

test('the trial\'s stub models refuse pictures too', async () => {
  const m = stubModels(() => undefined, async () => {}, { tiers: TIERS, oldVoice: { window: 1024, count: (t: string) => t.length } });
  await assert.rejects(() => m.chat({ ...chat, messages: [{ role: 'user' as const, content: 'Look.', images: [{ type: 'image/png', base64: 'AAAA' }] }] }), /stub models cannot take images/);
});
