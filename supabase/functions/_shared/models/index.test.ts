import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { AnswerLost, AnswerRejected, LEAST_ATTEMPT_MS, LedgerWriteFailed, NotSent, PromptTooLong, SchemaRefused, models as modelsFor } from './index.ts';
import type { ModelOptions } from './index.ts';
import { PRICES } from './prices.ts';
import { ProviderRefusal, TransportFailure } from './transport.ts';

type Reply = Response | Error | 'hang';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const message = (text: string, usage: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => json({
  id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text }],
  usage: { input_tokens: 1000, output_tokens: 500, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 }, service_tier: 'standard', ...usage },
  ...extra,
});
/** A fake fetch that plays its replies in order; 'hang' never answers until the request's signal aborts it. */
function fake(replies: Reply[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = replies[Math.min(calls.length - 1, replies.length - 1)]!;
    if (next === 'hang') return await new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    if (next instanceof Error) throw next;
    return next.clone();
  }) as unknown as typeof globalThis.fetch;
  return { calls, fetch };
}
const secrets: Record<string, string> = { ANTHROPIC_API_KEY: 'sk-test', SYSTEM_COMPLETIONS_URL: 'https://old.example', SYSTEM_COMPLETIONS_KEY: 'ck-test' };
const env = (name: string) => secrets[name];
const noRecord = async () => {};
/** The tiers the instance's `modelTiers` setting would hand over. */
const tiers = { strong: 'claude-opus-5-5', steady: 'claude-sonnet-5-5', light: 'claude-haiku-5-5' };
const models = (e: typeof env, record: Parameters<typeof modelsFor>[1], options: Partial<ModelOptions> = {}) => modelsFor(e, record, { tiers, oldVoice: { window: 100_000, count: (text: string) => text.length }, ...options });
const chat = { duty: 'microEvent', tier: 'light', system: 'You are the Director.', messages: [{ role: 'user', content: 'Go.' }], schema: { type: 'object', additionalProperties: false }, maxTokens: 300 } as const;

test('a steady request goes to the steady model', async () => {
  const f = fake([message('{"line":"hi"}')]);
  await models(env, noRecord, { fetch: f.fetch, sleep: async () => {} }).chat({ ...chat, tier: 'steady' });
  assert.equal(JSON.parse(String(f.calls[0]?.init.body)).model, 'claude-sonnet-5-5');
});

test('chat asks the Messages API for structured output, with the key in a header and no sampling parameters', async () => {
  const f = fake([message('{"line":"hi"}')]);
  const r = await models(env, noRecord, { fetch: f.fetch, sleep: async () => {} }).chat(chat);
  assert.equal(f.calls[0]?.url, 'https://api.anthropic.com/v1/messages');
  const headers = new Headers(f.calls[0]?.init.headers);
  assert.equal(headers.get('x-api-key'), 'sk-test');
  assert.equal(headers.get('anthropic-version'), '2023-06-01');
  const body = JSON.parse(String(f.calls[0]?.init.body));
  assert.equal(body.model, 'claude-haiku-5-5');
  assert.equal(body.max_tokens, 300);
  assert.equal(body.system, 'You are the Director.');
  assert.deepEqual(body.messages, [{ role: 'user', content: 'Go.' }]);
  assert.deepEqual(body.output_config, { format: { type: 'json_schema', schema: { type: 'object', additionalProperties: false } } });
  for (const k of ['temperature', 'top_p', 'top_k', 'thinking']) assert.equal(k in body, false, k);
  assert.deepEqual(r.value, { line: 'hi' });
  assert.equal(r.provider, 'anthropic');
  assert.equal(r.model, 'claude-haiku-5-5');
  assert.equal(r.costMicrodollars, 350);
  assert.equal(r.retries, 0);
  assert.deepEqual(r.usage, { inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, serviceTier: 'standard' });
});

test('a chat request sends its system prompt and each message as plain strings, with no cache mark', async () => {
  const f = fake([message('{}')]);
  const messages = [{ role: 'user', content: 'First.' }, { role: 'assistant', content: '{}' }, { role: 'user', content: 'Next.' }] as const;
  await models(env, noRecord, { fetch: f.fetch, sleep: async () => {} }).chat({ ...chat, messages });
  const raw = String(f.calls[0]?.init.body);
  const body = JSON.parse(raw);
  assert.equal(body.system, 'You are the Director.');
  assert.deepEqual(body.messages, messages.map((m) => ({ role: m.role, content: m.content })));
  assert.equal(raw.includes('cache_control'), false);
});

test('the strong tier asks for the strong model; a tier\'s model is what the settings\' tiers say', async () => {
  const f = fake([message('{}', {}, { model: 'claude-opus-5-5' })]);
  await models(env, noRecord, { fetch: f.fetch, sleep: async () => {} }).chat({ ...chat, tier: 'strong' });
  assert.equal(JSON.parse(String(f.calls[0]?.init.body)).model, 'claude-opus-5-5');
  const g = fake([message('{}', {}, { model: 'claude-sonnet-5-5' })]);
  await models(env, noRecord, { fetch: g.fetch, sleep: async () => {}, tiers: { ...tiers, light: 'claude-sonnet-5-5' } }).chat(chat);
  assert.equal(JSON.parse(String(g.calls[0]?.init.body)).model, 'claude-sonnet-5-5');
});

test('a usage block that reports priority is priced from the priority row even though the request asked for standard', async () => {
  const table = { ...PRICES.anthropic, models: { 'claude-haiku-5-5': { tiers: {
    standard: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite5m: 0.125, cacheWrite1h: 0.2 },
    priority: { input: 0.2, output: 1, cacheRead: 0.02, cacheWrite5m: 0.25, cacheWrite1h: 0.4 },
  } } } };
  const f = fake([message('{}', { service_tier: 'priority' })]);
  const r = await models(env, noRecord, { fetch: f.fetch, sleep: async () => {}, prices: { anthropic: table } as never }).chat(chat);
  assert.equal(r.usage.serviceTier, 'priority');
  assert.equal(r.costMicrodollars, 200 + 500);
});

test('a model missing from the shipped table throws naming it, as does a priority usage block', async () => {
  await assert.rejects(models(env, noRecord, { fetch: fake([message('{}', {}, { model: 'claude-mystery-9' })]).fetch, sleep: async () => {} }).chat(chat), /claude-mystery-9/);
  await assert.rejects(models(env, noRecord, { fetch: fake([message('{}', { service_tier: 'priority' })]).fetch, sleep: async () => {} }).chat(chat), /priority/);
});

test('an answer the provider stopped for not matching its schema is rejected by name, even where it parses, and its cost is recorded', async () => {
  for (const text of ['{"line":"hi"}', '{"line":"h']) {
    const rows: { outcome: string; predicate: string | null; costMicrodollars: number }[] = [];
    const f = fake([message(text, {}, { stop_reason: 'schema_enforcement_failed' })]);
    await assert.rejects(models(env, async (row) => { rows.push(row); }, { fetch: f.fetch, sleep: async () => {} }).chat(chat),
      (e: unknown) => e instanceof AnswerRejected && e.predicate === 'schemaEnforced');
    assert.equal(f.calls.length, 1, 'an answered call is never sent twice');
    assert.deepEqual(rows.map((r) => [r.outcome, r.predicate, r.costMicrodollars]), [['rejected', 'schemaEnforced', 350]]);
  }
});

test('a completion asked for many lines comes back with its lines; one asked for nothing is cut at the first', async () => {
  const body = { choices: [{ text: ' and then\nit kept going\nPosted: later' }], usage: { prompt_tokens: 12, completion_tokens: 7 } };
  const ask = { duty: 'standingOrderLine', prompt: 'Line:', temperature: 0.9, topP: 0.95, stop: ['\nPosted:'], maxTokens: 40 } as const;
  const many = await models(env, noRecord, { fetch: fake([json(body)]).fetch, sleep: async () => {}, now: () => 0 }).complete({ ...ask, lines: 'many' });
  assert.equal(many.value, ' and then\nit kept going');
  const one = await models(env, noRecord, { fetch: fake([json(body)]).fetch, sleep: async () => {}, now: () => 0 }).complete(ask);
  assert.equal(one.value, 'and then');
});

test('a completion goes to the instance\'s /v1/completions, cut at its stop, priced at zero', async () => {
  const f = fake([json({ choices: [{ text: ' The Director sighs.\nAnd more' }], usage: { prompt_tokens: 12, completion_tokens: 7 } })]);
  const r = await models(env, noRecord, { fetch: f.fetch, sleep: async () => {}, now: () => 0 }).complete({ duty: 'standingOrderLine', prompt: 'Line:', temperature: 0.9, topP: 0.95, stop: ['\n\n'], maxTokens: 40 });
  assert.equal(f.calls[0]?.url, 'https://old.example/v1/completions');
  assert.equal(new Headers(f.calls[0]?.init.headers).get('authorization'), 'Bearer ck-test');
  assert.deepEqual(JSON.parse(String(f.calls[0]?.init.body)), { model: 'default', prompt: 'Line:', temperature: 0.9, top_p: 0.95, stop: ['\n\n'], max_tokens: 40 });
  assert.equal(r.value, 'The Director sighs.');
  assert.equal(r.provider, 'completions');
  assert.equal(r.costMicrodollars, 0);
  assert.equal(r.usage.inputTokens, 12);
  assert.equal(r.usage.outputTokens, 7);
});

test('a completions server that reports no usage gets GPU seconds from wall time; with no key set, no bearer is sent', async () => {
  const f = fake([json({ choices: [{ text: 'Four words right here' }] })]);
  let clock = 1000;
  const only = (n: string) => (n === 'SYSTEM_COMPLETIONS_URL' ? 'https://old.example/' : undefined);
  const slowFetch = (async (u: string, i: RequestInit) => { clock += 2500; return f.fetch(u, i); }) as unknown as typeof globalThis.fetch;
  const r = await models(only, noRecord, { fetch: slowFetch, sleep: async () => {}, now: () => clock }).complete({ duty: 'standingOrderLine', prompt: 'a b c', temperature: 1, topP: 1, stop: [], maxTokens: 40 });
  assert.equal(new Headers(f.calls[0]?.init.headers).has('authorization'), false);
  assert.equal(f.calls[0]?.url, 'https://old.example/v1/completions');
  assert.equal(r.usage.gpuSeconds, 2.5);
  assert.equal(r.usage.outputTokens, undefined);
  assert.equal(r.usage.inputTokens, undefined);
  assert.equal(r.costMicrodollars, 0);
  await assert.rejects(models(() => undefined, noRecord, { fetch: f.fetch }).complete({ duty: 'standingOrderLine', prompt: 'x', temperature: 1, topP: 1, stop: [], maxTokens: 4 }), /SYSTEM_COMPLETIONS_URL/);
});

test('a 503 then a 200 is one call with one retry recorded, after a wait', async () => {
  const f = fake([json({ error: 'overloaded' }, 503), message('{"ok":true}')]);
  const waits: number[] = [];
  const r = await models(env, noRecord, { fetch: f.fetch, sleep: async (ms) => { waits.push(ms); } }).chat(chat);
  assert.equal(f.calls.length, 2);
  assert.equal(r.retries, 1);
  assert.deepEqual(waits, [250]);
});

test('a 429 and a fetch that throws are retried; at most three times, then the failure is thrown', async () => {
  const f = fake([json({}, 429), new TypeError('connection reset'), json({}, 500), json({}, 502)]);
  const waits: number[] = [];
  await assert.rejects(models(env, noRecord, { fetch: f.fetch, sleep: async (ms) => { waits.push(ms); } }).chat(chat), TransportFailure);
  assert.equal(f.calls.length, 4);
  assert.deepEqual(waits, [250, 500, 1000]);
});

test('a 400 is thrown without a retry, and so is a 401', async () => {
  for (const status of [400, 401]) {
    const f = fake([json({ error: { message: 'bad' } }, status)]);
    await assert.rejects(models(env, noRecord, { fetch: f.fetch, sleep: async () => {} }).chat(chat), ProviderRefusal);
    assert.equal(f.calls.length, 1, String(status));
  }
});

test('a fetch that hangs past its timeout is retried', async () => {
  const f = fake(['hang', message('{}')]);
  const r = await models(env, noRecord, { fetch: f.fetch, sleep: async () => {}, timeoutMs: 20 }).chat(chat);
  assert.equal(f.calls.length, 2);
  assert.equal(r.retries, 1);
});

/* ------------------------------------------------------------------ the ledger ---- */

import { ledgerWriter } from './ledger.ts';
import { DatabaseError } from '../rpc.ts';
import type { ModelCallRow } from './ledger.ts';

function ledger() {
  const rows: ModelCallRow[] = [];
  return { rows, record: async (row: ModelCallRow) => { rows.push(row); } };
}
const rules = { type: 'object', fields: { moves: { type: 'list', max: 6, of: { type: 'string' } } } } as const;
const asked = { ...chat, staff: 'director', meeting: 7, rules } as const;

test('a call that is used writes one ok row, with its tokens, cost, retries and who asked', async () => {
  const f = fake([json({}, 503), message('{"moves":["a"]}')]);
  const l = ledger();
  await models(env, l.record, { fetch: f.fetch, sleep: async () => {} }).chat(asked);
  assert.equal(l.rows.length, 1);
  assert.deepEqual(l.rows[0], {
    duty: 'microEvent', staff: 'director', provider: 'anthropic', model: 'claude-haiku-5-5', serviceTier: 'standard',
    inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, gpuSeconds: null,
    costMicrodollars: 350, outcome: 'ok', predicate: null, trims: [], retries: 1, meeting: 7, play: null,
  });
});

test('a call that throws in the adapter still writes a failed row, with the retries it spent', async () => {
  const l = ledger();
  await assert.rejects(models(env, l.record, { fetch: fake([json({}, 400)]).fetch, sleep: async () => {} }).chat(asked), ProviderRefusal);
  assert.equal(l.rows.length, 1);
  assert.equal(l.rows[0]?.outcome, 'failed');
  assert.equal(l.rows[0]?.provider, 'anthropic');
  assert.equal(l.rows[0]?.model, 'claude-haiku-5-5');
  assert.equal(l.rows[0]?.costMicrodollars, 0);
  assert.equal(l.rows[0]?.retries, 0);
  const m = ledger();
  await assert.rejects(models(env, m.record, { fetch: fake([json({}, 503)]).fetch, sleep: async () => {} }).chat(asked), TransportFailure);
  assert.equal(m.rows[0]?.outcome, 'failed');
  assert.equal(m.rows[0]?.retries, 3);
});

test('a call nobody answered writes a failed row naming noAnswer, in both modes; a refused call names nothing (#2592)', async () => {
  for (const run of [(m: ReturnType<typeof models>) => m.chat(asked), (m: ReturnType<typeof models>) => m.complete({ duty: 'standingOrderLine', prompt: 'x', temperature: 1, topP: 1, stop: [], maxTokens: 10 })]) {
    for (const [reply, predicate] of [[new TypeError('connection refused'), 'noAnswer'], ['hang', 'noAnswer'], [json({}, 429), 'noAnswer'], [json({}, 503), 'noAnswer'], [json({}, 401), null]] as const) {
      const l = ledger();
      await assert.rejects(run(models(env, l.record, { fetch: fake([reply]).fetch, sleep: async () => {}, timeoutMs: 20 })));
      assert.deepEqual(l.rows.map((r) => [r.outcome, r.predicate, r.costMicrodollars]), [['failed', predicate, 0]], String(reply));
    }
  }
});

test('a rejected structured output writes a rejected row with its predicate, its trims and its cost (the answer was paid for)', async () => {
  const l = ledger();
  const twelve = JSON.stringify({ moves: Array.from({ length: 12 }, (_, i) => String(i)) });
  await assert.rejects(models(env, l.record, { fetch: fake([message(twelve)]).fetch, sleep: async () => {} }).chat(asked), (e: Error) => e instanceof AnswerRejected && e.predicate === 'atMost(6)');
  assert.equal(l.rows.length, 1);
  assert.equal(l.rows[0]?.outcome, 'rejected');
  assert.equal(l.rows[0]?.predicate, 'atMost(6)');
  assert.equal(l.rows[0]?.costMicrodollars, 350);
  const notJson = ledger();
  await assert.rejects(models(env, notJson.record, { fetch: fake([message('not json')]).fetch, sleep: async () => {} }).chat(asked), AnswerRejected);
  assert.equal(notJson.rows[0]?.predicate, 'validJson');
  const refused = ledger();
  await assert.rejects(models(env, refused.record, { fetch: fake([message('', {}, { stop_reason: 'refusal' })]).fetch, sleep: async () => {} }).chat(asked), AnswerRejected);
  assert.equal(refused.rows[0]?.predicate, 'refusal');
});

test('a trimmed answer is used, and its trims are on the ok row', async () => {
  const l = ledger();
  const seven = JSON.stringify({ moves: Array.from({ length: 7 }, (_, i) => String(i)) });
  const r = await models(env, l.record, { fetch: fake([message(seven)]).fetch, sleep: async () => {} }).chat(asked);
  assert.equal((r.value as { moves: string[] }).moves.length, 6);
  assert.deepEqual(l.rows[0]?.trims, [{ path: 'moves', predicate: 'atMost(6)', before: 7, after: 6 }]);
  assert.equal(l.rows[0]?.outcome, 'ok');
});

test('a rejection that follows a trim keeps the trim on its row', async () => {
  const l = ledger();
  const body = JSON.stringify({ moves: Array.from({ length: 7 }, (_, i) => String(i)), extra: 1 });
  const strict = { ...asked, rules: { type: 'object', fields: { moves: { type: 'list', max: 6, of: { type: 'string' } }, verdict: { type: 'string' } } } } as const;
  await assert.rejects(models(env, l.record, { fetch: fake([message(body)]).fetch, sleep: async () => {} }).chat(strict), AnswerRejected);
  assert.equal(l.rows[0]?.predicate, 'required');
  assert.equal(l.rows[0]?.trims.length, 1);
});

test('a model missing from the price table is a failed row at cost zero naming why, and the call throws naming the model', async () => {
  const l = ledger();
  await assert.rejects(models(env, l.record, { fetch: fake([message('{}', {}, { model: 'claude-mystery-9' })]).fetch, sleep: async () => {} }).chat(asked), /claude-mystery-9/);
  assert.equal(l.rows[0]?.outcome, 'failed');
  assert.equal(l.rows[0]?.predicate, 'unpriced');
  assert.equal(l.rows[0]?.model, 'claude-mystery-9');
  assert.equal(l.rows[0]?.inputTokens, 1000);
});

test('a completion writes its row at zero with GPU seconds; an empty one is a rejected row', async () => {
  const l = ledger();
  await models(env, l.record, { fetch: fake([json({ choices: [{ text: 'Fine.' }], usage: { prompt_tokens: 3, completion_tokens: 2 } })]).fetch, sleep: async () => {} })
    .complete({ duty: 'standingOrderLine', staff: 'director', prompt: 'x', temperature: 1, topP: 1, stop: [], maxTokens: 10 });
  assert.equal(l.rows[0]?.provider, 'completions');
  assert.equal(l.rows[0]?.costMicrodollars, 0);
  assert.equal(l.rows[0]?.outcome, 'ok');
  assert.equal(typeof l.rows[0]?.gpuSeconds, 'number');
  const e = ledger();
  await assert.rejects(models(env, e.record, { fetch: fake([json({ choices: [{ text: '\n' }] })]).fetch, sleep: async () => {} })
    .complete({ duty: 'standingOrderLine', prompt: 'x', temperature: 1, topP: 1, stop: [], maxTokens: 10 }), AnswerRejected);
  assert.equal(e.rows[0]?.outcome, 'rejected');
  assert.equal(e.rows[0]?.predicate, 'nonEmpty');
});

test('a call that fails before an adapter is chosen (no key set) still writes its row', async () => {
  const l = ledger();
  await assert.rejects(models(() => undefined, l.record, { fetch: fake([message('{}')]).fetch }).chat(asked), /ANTHROPIC_API_KEY/);
  assert.equal(l.rows[0]?.outcome, 'failed');
});

test('a ledger write that fails makes the call throw, even when the call itself went well', async () => {
  const broken = async () => { throw new Error('the database is gone'); };
  await assert.rejects(models(env, broken, { fetch: fake([message('{"moves":[]}')]).fetch, sleep: async () => {} }).chat(asked), /ledger.*database is gone|database is gone/);
  // And when the call also failed, the ledger's failure is what is thrown, with the call's own on its cause.
  await assert.rejects(models(env, broken, { fetch: fake([json({}, 400)]).fetch, sleep: async () => {} }).chat(asked), (e: Error) => /ledger/.test(e.message) && e.cause instanceof ProviderRefusal);
});

test('the real writer calls record_model_call with the row in snake case', async () => {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const write = ledgerWriter({ rpc: async <T>(fn: string, args: Record<string, unknown>) => { calls.push({ fn, args }); return 1 as T; } });
  await write({ duty: 'meeting', staff: null, provider: 'anthropic', model: 'm', serviceTier: 'standard', inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWrite5mTokens: 4, cacheWrite1hTokens: 5,
    gpuSeconds: null, costMicrodollars: 9, outcome: 'ok', predicate: null, trims: [], retries: 0, meeting: null, play: 'a-play' });
  assert.equal(calls[0]?.fn, 'record_model_call');
  assert.deepEqual(calls[0]?.args, { payload: { duty: 'meeting', staff: null, provider: 'anthropic', model: 'm', service_tier: 'standard', input_tokens: 1, output_tokens: 2, cache_read_tokens: 3,
    cache_write_5m_tokens: 4, cache_write_1h_tokens: 5, gpu_seconds: null, cost_microdollars: 9, outcome: 'ok', predicate: null, trims: [], retries: 0, meeting: null, play: 'a-play' } });
});

test('a 200 whose body never finishes, cut off or past its timeout, is one attempt and an AnswerLost, with one rejected row naming answerArrived (#2592)', async () => {
  const broken = async () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"id":')); c.error(new TypeError('connection reset')); } }), { status: 200 });
  const stalled = async (_: unknown, init?: RequestInit) => new Response(new ReadableStream({ start(c) { init?.signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError'))); } }), { status: 200 });
  for (const answer of [broken, stalled]) {
    const l = ledger();
    let fetches = 0;
    const fetch = (async (url: unknown, init?: RequestInit) => { fetches++; return answer(url, init); }) as typeof globalThis.fetch;
    await assert.rejects(models(env, l.record, { fetch, sleep: async () => {}, timeoutMs: 20 }).chat(chat), (e: Error) => e instanceof AnswerLost && e instanceof AnswerRejected && e.message === 'the answer broke off before it had arrived');
    assert.equal(fetches, 1, 'it may be billed, so it is not sent again');
    assert.deepEqual(l.rows.map((r) => [r.outcome, r.predicate, r.retries]), [['rejected', 'answerArrived', 0]]);
  }
});

test('a refusal or a 5xx whose body breaks off is still told by its status (#2592)', async () => {
  for (const [status, kind, fetches] of [[503, TransportFailure, 4], [401, ProviderRefusal, 1]] as const) {
    let made = 0;
    const fetch = (async () => { made++; return new Response(new ReadableStream({ start(c) { c.error(new TypeError('connection reset')); } }), { status }); }) as typeof globalThis.fetch;
    await assert.rejects(models(env, noRecord, { fetch, sleep: async () => {} }).chat(chat), kind, String(status));
    assert.equal(made, fetches, String(status));
  }
});

test('a 200 whose body is not JSON is one attempt: not retried, and one rejected row naming validJson', async () => {
  for (const run of [(m: ReturnType<typeof models>) => m.chat(chat), (m: ReturnType<typeof models>) => m.complete({ duty: 'standingOrderLine', prompt: 'x', temperature: 1, topP: 1, stop: [], maxTokens: 10 })]) {
    const f = fake([new Response('<html>gateway</html>', { status: 200 })]);
    const l = ledger();
    await assert.rejects(run(models(env, l.record, { fetch: f.fetch, sleep: async () => {} })), (e: Error) => e instanceof AnswerRejected && !(e instanceof AnswerLost) && e.predicate === 'validJson');
    assert.equal(f.calls.length, 1);
    assert.equal(l.rows.length, 1);
    assert.equal(l.rows[0]?.retries, 0);
    assert.equal(l.rows[0]?.outcome, 'rejected');
    assert.equal(l.rows[0]?.predicate, 'validJson');
  }
});

test('a completions server that reports no usage block records no tokens, never an estimate; other names for the counts are read', async () => {
  const none = ledger();
  await models(env, none.record, { fetch: fake([json({ choices: [{ text: 'Four words right here' }] })]).fetch, sleep: async () => {} })
    .complete({ duty: 'standingOrderLine', prompt: 'a b c', temperature: 1, topP: 1, stop: [], maxTokens: 40 });
  assert.equal(none.rows[0]?.inputTokens, null);
  assert.equal(none.rows[0]?.outputTokens, null);
  const llama = ledger();
  await models(env, llama.record, { fetch: fake([json({ choices: [{ text: 'Fine.' }], tokens_evaluated: 21, tokens_predicted: 9 })]).fetch, sleep: async () => {} })
    .complete({ duty: 'standingOrderLine', prompt: 'x', temperature: 1, topP: 1, stop: [], maxTokens: 40 });
  assert.equal(llama.rows[0]?.inputTokens, 21);
  assert.equal(llama.rows[0]?.outputTokens, 9);
  const tgi = ledger();
  await models(env, tgi.record, { fetch: fake([json({ choices: [{ text: 'Fine.' }], details: { generated_tokens: 5 } })]).fetch, sleep: async () => {} })
    .complete({ duty: 'standingOrderLine', prompt: 'x', temperature: 1, topP: 1, stop: [], maxTokens: 40 });
  assert.equal(tgi.rows[0]?.outputTokens, 5);
  assert.equal(tgi.rows[0]?.inputTokens, null);
});

test('the card play a call was made for reaches its ledger row, and a call for none records null', async () => {
  const l = ledger();
  await models(env, l.record, { fetch: fake([json({ choices: [{ text: 'a line' }] })]).fetch, sleep: async () => {} })
    .complete({ duty: 'cardText', play: 'the-play', prompt: 'x', temperature: 1, topP: 1, stop: [], maxTokens: 10 });
  assert.equal(l.rows[0]?.play, 'the-play');
  const n = ledger();
  await models(env, n.record, { fetch: fake([json({ choices: [{ text: 'a line' }] })]).fetch, sleep: async () => {} })
    .complete({ duty: 'cardText', prompt: 'x', temperature: 1, topP: 1, stop: [], maxTokens: 10 });
  assert.equal(n.rows[0]?.play, null);
});

test('a schema the provider would refuse is never sent: SchemaRefused, one failed row naming the predicate, no usage and no cost', async () => {
  const f = fake([message('{}')]);
  const l = ledger();
  const m = models(env, l.record, { fetch: f.fetch, sleep: async () => {} });
  await assert.rejects(m.chat({ ...asked, schema: { type: 'object', properties: { x: {} }, required: ['x'], additionalProperties: false } }), (e: unknown) => e instanceof SchemaRefused && e instanceof AnswerRejected && e.predicate === 'emptySchema' && /the schema is refused: emptySchema at properties\.x/.test(e.message) && e.problems.length === 1);
  assert.equal(f.calls.length, 0, 'nothing was sent');
  assert.equal(l.rows.length, 1);
  assert.equal(l.rows[0]?.outcome, 'failed');
  assert.equal(l.rows[0]?.predicate, 'emptySchema');
  assert.equal(l.rows[0]?.costMicrodollars, 0);
  for (const k of ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWrite5mTokens', 'cacheWrite1hTokens', 'gpuSeconds'] as const) assert.equal(l.rows[0]?.[k], null, `${k}: no usage`);
  assert.equal(l.rows[0]?.retries, 0);
  const g = fake([message('{}')]);
  const n = ledger();
  await assert.rejects(models({ ...env } as typeof env, n.record, { fetch: g.fetch }).chat({ ...asked, schema: { type: 'object', properties: { xs: { type: 'array', items: { type: 'string' }, maxItems: 2 } }, required: ['xs'], additionalProperties: false } }), (e: unknown) => e instanceof SchemaRefused && e.predicate === 'keyword(maxItems)' && /maxItems at properties\.xs/.test(e.message));
  assert.equal(g.calls.length, 0);
  assert.equal(n.rows[0]?.predicate, 'keyword(maxItems)');
  // The check comes before the key is read: a refused schema is refused with no key set, too.
  const o = ledger();
  await assert.rejects(models(() => undefined, o.record, { fetch: g.fetch }).chat({ ...asked, schema: {} }), SchemaRefused);
  assert.equal(o.rows[0]?.predicate, 'emptySchema');
  // A clean one is sent as before.
  const ok = fake([message('{"moves":["a"]}')]);
  const k = ledger();
  await models(env, k.record, { fetch: ok.fetch, sleep: async () => {} }).chat(asked);
  assert.equal(ok.calls.length, 1);
  assert.equal(k.rows[0]?.outcome, 'ok');
});

const completion = { duty: 'cardText', temperature: 1, topP: 1, stop: [], maxTokens: 40 } as const;
const answered = () => json({ choices: [{ text: ' ok' }], usage: { prompt_tokens: 1, completion_tokens: 1 } });

test('a prompt one token over the budget is refused before sending, as a failed row naming promptTooLong; one exactly at it is sent', async () => {
  const oldVoice = { window: 100, count: (text: string) => text.length };
  const f = fake([answered()]);
  const l = ledger();
  const m = models(env, l.record, { fetch: f.fetch, sleep: async () => {}, oldVoice });
  await assert.rejects(m.complete({ ...completion, prompt: 'x'.repeat(61) }), (e: unknown) => e instanceof PromptTooLong && e instanceof AnswerRejected && e.predicate === 'promptTooLong');
  assert.equal(f.calls.length, 0, 'nothing was sent');
  assert.equal(l.rows.length, 1);
  assert.equal(l.rows[0]?.outcome, 'failed');
  assert.equal(l.rows[0]?.predicate, 'promptTooLong');
  assert.equal(l.rows[0]?.costMicrodollars, 0);
  for (const k of ['inputTokens', 'outputTokens', 'gpuSeconds'] as const) assert.equal(l.rows[0]?.[k], null, `${k}: no usage`);
  const g = fake([answered()]);
  const k = ledger();
  const r = await models(env, k.record, { fetch: g.fetch, sleep: async () => {}, oldVoice, now: () => 0 }).complete({ ...completion, prompt: 'x'.repeat(60) });
  assert.equal(g.calls.length, 1);
  assert.equal(r.value, 'ok');
  assert.equal(k.rows[0]?.outcome, 'ok');
});

test('a completion endpoint\'s 400 is a rejection refused:400 after one fetch, not retried; a 503 is still retried', async () => {
  const f = fake([json({ error: 'too long' }, 400)]);
  const l = ledger();
  await assert.rejects(models(env, l.record, { fetch: f.fetch, sleep: async () => {} }).complete({ ...completion, prompt: 'x' }), (e: unknown) => e instanceof AnswerRejected && e.predicate === 'refused:400');
  assert.equal(f.calls.length, 1);
  assert.equal(l.rows[0]?.outcome, 'rejected');
  assert.equal(l.rows[0]?.predicate, 'refused:400');
  const g = fake([json({}, 503), answered()]);
  const r = await models(env, noRecord, { fetch: g.fetch, sleep: async () => {}, now: () => 0 }).complete({ ...completion, prompt: 'x' });
  assert.equal(g.calls.length, 2);
  assert.equal(r.retries, 1);
});

test('a completion endpoint\'s 413 and 422 are rejections refused:<status> with rejected rows, after one fetch each', async () => {
  for (const status of [413, 422]) {
    const f = fake([json({ error: 'no' }, status)]);
    const l = ledger();
    await assert.rejects(models(env, l.record, { fetch: f.fetch, sleep: async () => {} }).complete({ ...completion, prompt: 'x' }), (e: unknown) => e instanceof AnswerRejected && e.predicate === `refused:${status}`);
    assert.equal(f.calls.length, 1);
    assert.equal(l.rows[0]?.outcome, 'rejected');
    assert.equal(l.rows[0]?.predicate, `refused:${status}`);
  }
});

test('a completion endpoint\'s 401, 403 and 404 stay a ProviderRefusal (a bad key or a wrong address is the instance\'s configuration), one fetch, a failed row (#583)', async () => {
  for (const status of [401, 403, 404]) {
    const f = fake([json({ error: 'no' }, status)]);
    const l = ledger();
    await assert.rejects(models(env, l.record, { fetch: f.fetch, sleep: async () => {} }).complete({ ...completion, prompt: 'x' }), (e: unknown) => e instanceof ProviderRefusal && !(e instanceof AnswerRejected) && e.status === status);
    assert.equal(f.calls.length, 1);
    assert.equal(l.rows[0]?.outcome, 'failed');
    assert.equal(l.rows[0]?.predicate, null);
  }
});

test('a completion sends the sampling fields it sets, a ban as llama.cpp\'s logit_bias, and cuts at its stop pattern; one that sets none sends today\'s keys', async () => {
  const sampled = fake([json({ choices: [{ text: 'fine -- Posted by Z: no' }], usage: { prompt_tokens: 1, completion_tokens: 1 } })]);
  const r = await models(env, noRecord, { fetch: sampled.fetch, sleep: async () => {}, now: () => 0 }).complete({
    duty: 'cardText', prompt: 'x', temperature: 1, topP: 1, stop: [], maxTokens: 40, lines: 'many',
    topK: 40, minP: 0.05, repeatPenalty: 1.1, repeatLastN: 256, ignoreEos: true, ban: [6329, 11420], stopPattern: /-{2,}\s*Posted by /,
  });
  const body = JSON.parse(String(sampled.calls[0]?.init.body));
  assert.equal(body.top_k, 40);
  assert.equal(body.min_p, 0.05);
  assert.equal(body.repeat_penalty, 1.1);
  assert.equal(body.repeat_last_n, 256);
  assert.equal(body.ignore_eos, true);
  assert.deepEqual(body.logit_bias, [[6329, false], [11420, false]]);
  assert.equal('stopPattern' in body || 'stop_pattern' in body, false);
  assert.equal(r.value, 'fine');
  const plain = fake([json({ choices: [{ text: 'ok' }] })]);
  await models(env, noRecord, { fetch: plain.fetch, sleep: async () => {}, now: () => 0 }).complete({ duty: 'standingOrderLine', prompt: 'x', temperature: 1, topP: 1, stop: [], maxTokens: 4, ban: [] });
  assert.deepEqual(Object.keys(JSON.parse(String(plain.calls[0]?.init.body))), ['model', 'prompt', 'temperature', 'top_p', 'stop', 'max_tokens']);
});

/* ------------------------------------------------------------------ the deadline (#2602) ---- */

/** A clock the waits and the attempts move: each attempt takes what `takes` says, or the time it was given where that is less, and fails; `given` is the time each was given. */
function timed(t: TestContext, takes: number, status: number | null = null) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  const given: number[] = [];
  const slept: number[] = [];
  const fetch = (async (_url: unknown, init: RequestInit) => {
    const from = Date.now();
    return await new Promise<Response>((resolve, reject) => {
      init.signal!.addEventListener('abort', () => { given.push(Date.now() - from); reject(new DOMException('aborted', 'AbortError')); });
      if (status !== null) setTimeout(() => { given.push(-1); resolve(json({}, status)); }, takes);
    });
  }) as typeof globalThis.fetch;
  const sleep = async (ms: number) => { slept.push(ms); await new Promise<void>((resolve) => setTimeout(resolve, ms)); };
  /** Moves the clock on in steps until the call settles, and says when that was and how it failed. */
  const ends = async (call: Promise<unknown>): Promise<{ at: number; error: unknown }> => {
    let done: { at: number; error: unknown } | undefined;
    call.then(() => { done = { at: Date.now(), error: null }; }, (error: unknown) => { done = { at: Date.now(), error }; });
    for (let n = 0; !done && n < 5_000; n++) { await new Promise((r) => setImmediate(r)); if (!done) t.mock.timers.tick(50); }
    assert.ok(done, 'the call never settled');
    return done;
  };
  return { given, slept, fetch, sleep, ends };
}

const bothModes = [
  ['chat', (m: ReturnType<typeof models>) => m.chat(chat)],
  ['complete', (m: ReturnType<typeof models>) => m.complete({ duty: 'filing', prompt: 'Hi', temperature: 1, topP: 1, stop: [], maxTokens: 10 })],
] as const;

for (const [mode, call] of bothModes) {
  test(`${mode}: a provider that never answers is cut off at the deadline, retries and all, and the row is written then (#2602)`, async (t) => {
    const c = timed(t, 0);
    const l = ledger();
    const out = await c.ends(call(models(env, l.record, { fetch: c.fetch, sleep: c.sleep, deadline: 100_000 })));
    assert.equal(out.at, 100_000);
    assert.deepEqual(c.given, [60_000, 39_750], 'the last attempt is given what is left');
    assert.ok(out.error instanceof TransportFailure);
    assert.deepEqual(l.rows.map((r) => [r.outcome, r.predicate, r.retries]), [['failed', 'noAnswer', 1]]);
  });
}

test('with no deadline a call that never answers keeps its four attempts of a minute', async (t) => {
  const c = timed(t, 0);
  await c.ends(models(env, noRecord, { fetch: c.fetch, sleep: c.sleep }).chat(chat));
  assert.deepEqual(c.given, [60_000, 60_000, 60_000, 60_000]);
});

for (const [mode, call] of bothModes) {
  test(`${mode}: a call with less than the shortest attempt left is not sent, is no failed call, and has no row`, async (t) => {
    const c = timed(t, 0);
    const l = ledger();
    const out = await c.ends(call(models(env, l.record, { fetch: c.fetch, sleep: c.sleep, deadline: LEAST_ATTEMPT_MS - 1 })));
    assert.equal(out.at, 0);
    assert.deepEqual([c.given, c.slept, l.rows], [[], [], []]);
    assert.ok(out.error instanceof NotSent && !(out.error instanceof TransportFailure));
    assert.match(out.error.message, /^not sent: /);
  });
}

test('a call with exactly the shortest attempt left is sent, and given that', async (t) => {
  const c = timed(t, 0);
  await c.ends(models(env, noRecord, { fetch: c.fetch, sleep: c.sleep, deadline: LEAST_ATTEMPT_MS }).chat(chat));
  assert.deepEqual(c.given, [LEAST_ATTEMPT_MS]);
});

test('no wait starts whose attempt could not fit after it; the call ends at once with the failure it had', async (t) => {
  // A 503 after 1 s, then a wait of 250 ms: the second attempt has exactly the shortest attempt left, or a millisecond less.
  for (const [over, attempts] of [[0, 2], [-1, 1]] as const) {
    const c = timed(t, 1_000, 503);
    const l = ledger();
    const out = await c.ends(models(env, l.record, { fetch: c.fetch, sleep: c.sleep, deadline: 1_250 + LEAST_ATTEMPT_MS + over }).chat(chat));
    assert.equal(c.given.length, attempts);
    assert.deepEqual(c.slept, attempts === 2 ? [250] : []);
    assert.ok(out.error instanceof TransportFailure);
    assert.equal(out.error.message, 'HTTP 503');
    assert.equal(l.rows[0]!.retries, attempts - 1);
    t.mock.timers.reset();
  }
});

/* ------------------------------------------------------------------ one call's own `mostMs` ---- */

const carried = { duty: 'cardText', prompt: 'Hi', temperature: 1, topP: 1, stop: [], maxTokens: 10, mostMs: 30_000 } as const;

test('mostMs counts from the call\'s own start, not the models\' building', async (t) => {
  const c = timed(t, 0);
  const api = models(env, noRecord, { fetch: c.fetch, sleep: c.sleep, deadline: 500_000 });
  t.mock.timers.tick(100_000);
  const out = await c.ends(api.complete(carried));
  assert.equal(out.at, 130_000);
  assert.deepEqual(c.given, [30_000]);
});

test('one call\'s mostMs does not hold the next one', async (t) => {
  const c = timed(t, 0);
  const api = models(env, noRecord, { fetch: c.fetch, sleep: c.sleep });
  await c.ends(api.complete(carried));
  c.given.length = 0;
  await c.ends(api.complete({ ...carried, mostMs: undefined }));
  assert.deepEqual(c.given, [60_000, 60_000, 60_000, 60_000]);
});

test('mostMs stays here: the server is not sent it', async () => {
  const f = fake([json({ model: 'm', choices: [{ text: 'ok' }] })]);
  await models(env, noRecord, { fetch: f.fetch }).complete(carried);
  assert.equal('mostMs' in JSON.parse(String(f.calls[0]?.init.body)), false);
});

test('a ledger row the database refuses is thrown without the database\'s details, which can carry a row\'s values', async () => {
  const SENTINEL = 'SECRET-ROW-VALUE-7731';
  const refused = async () => { throw new DatabaseError(`record_model_call: boom (Failing row contains (${SENTINEL}))`, '23514', 400, 'boom'); };
  await assert.rejects(models(env, refused, { fetch: fake([message('{"moves":["a"]}')]).fetch, sleep: async () => {} }).chat(asked),
    (e: unknown) => e instanceof LedgerWriteFailed && e.message === 'the model call could not be recorded in the ledger: record_model_call: boom');
});
