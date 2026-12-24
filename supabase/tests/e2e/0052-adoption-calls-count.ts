/**
 * End to end: which of the agency's calls count toward `pound.rulingsPerDay` (issue #2592). The model layer writes each call's ledger row and `adoption_calls_today` reads it, so the word that marks a call nobody
 * answered is written in one and read in the other; this runs both. A call that never got through does not count. One that was answered does, whether or not the answer could be used or had finished arriving.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { psqlDb, sql } from './psql-db.ts';
import { models } from '../../functions/_shared/models/index.ts';
import { ledgerWriter } from '../../functions/_shared/models/ledger.ts';

const tiers = { strong: 'claude-opus-5-5', steady: 'claude-sonnet-5-5', light: 'claude-haiku-5-5' };
const answered = (text: string) => new Response(JSON.stringify({ model: tiers.light, stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 100, output_tokens: 10, service_tier: 'standard' } }));
const brokenOff = () => new Response(new ReadableStream({ start(c) { c.error(new TypeError('connection reset')); } }), { status: 200 });

test('a call that never got through is on the ledger and not in the day\'s count; an answered one is in both', async () => {
  const db = psqlDb();
  const cases: [string, (signal: AbortSignal) => Response | Promise<Response>, number][] = [
    ['not reached', () => { throw new TypeError('connection refused'); }, 0],
    ['timed out', (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))), 0],
    ['overloaded', () => new Response('{}', { status: 529 }), 0],
    ['rate limited', () => new Response('{}', { status: 429 }), 0],
    ['refused', () => new Response('{}', { status: 401 }), 1],
    ['broken off partway', brokenOff, 1],
    ['not JSON', () => answered('sorry'), 1],
    ['answered', () => answered('{}'), 1],
  ];
  for (const [name, reply, counts] of cases) {
    const read = () => [Number(sql('select count(*) from model_calls')), Number(sql('select adoption_calls_today()'))] as const;
    const [rows, count] = read();
    const layer = models(() => 'test-key', ledgerWriter(db), { tiers, oldVoice: { window: 1024, count: (t) => t.length }, sleep: async () => {}, timeoutMs: 20, fetch: (async (_url: unknown, init?: RequestInit) => reply(init!.signal!)) as typeof fetch });
    await layer.chat({ duty: 'adoption', tier: 'light', system: 's', messages: [{ role: 'user', content: 'm' }], schema: { type: 'object', additionalProperties: false }, maxTokens: 10 }).catch(() => {});
    assert.deepEqual(read(), [rows + 1, count + counts], name);
  }
});
