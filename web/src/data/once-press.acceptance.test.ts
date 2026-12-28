/**
 * Acceptance (docs/plans/2026-12-24-one-press-plan.md, Task 3): the adapter gives each press an id, posts it again quietly when no answer
 * comes, and settles it. The network is a fake `fetch` and the time is the injected `wait`, so no test waits.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseApi } from './supabase.ts';
import { LOST_ANSWER, type Answer, type KayfaApi, type Refusal, type Unanswered } from '../../../engine/ui/data/api.ts';

const URL_ = 'https://example.supabase.co';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const T = '44444444-4444-4444-8444-444444444444';
const P = '55555555-5555-4555-8555-555555555555';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const ACT_ROW = { id: A, character: B, kind: 'post', thread: T, target_act_id: null, seq: 2, created_at: '2026-10-01T10:00:00+00:00', payload: { body: 'hi' }, current_payload: { body: 'hi' }, edited_at: null, shown_edited_at: null };
const ACT = { id: A, character: B, kind: 'post', thread: T, targetActId: null, seq: 2, createdAt: '2026-10-01T10:00:00+00:00', payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null, shownEditedAt: null };

type Body = Record<string, unknown>;
/** What one POST to the act function meets: a thrown fetch, or a status and a body. */
type Reply = 'lost' | { readonly status: number; readonly body: unknown };
const ok = (body: unknown = ACT_ROW): Reply => ({ status: 200, body });
const status = (code: number, body: unknown = {}): Reply => ({ status: code, body });

/** The adapter over a fake network: `replies` in order, the last one repeating. */
function harness(...script: (Reply | { readonly reply: Reply; readonly onWait: (ms: number) => void })[]) {
  const timed = script.flatMap((r) => (typeof r === 'object' && 'onWait' in r ? [r] : []));
  const replies = script.map((r): Reply => (typeof r === 'object' && 'onWait' in r ? r.reply : r));
  const sent: Body[] = [];
  const waits: number[] = [];
  const fetchFake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname !== '/functions/v1/act') return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    sent.push(JSON.parse(String(init?.body)) as Body);
    const reply = replies[Math.min(sent.length, replies.length) - 1]!;
    if (reply === 'lost') throw new TypeError('fetch failed');
    return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const api: KayfaApi = createSupabaseApi({
    url: URL_, publishableKey: 'sb_publishable_test', settingsFallback: {} as never, fetch: fetchFake,
    wait: async (ms: number) => { waits.push(ms); for (const t of timed) t.onWait(ms); },
  });
  return { api, sent, waits };
}

const post = (api: KayfaApi) => api.post(T, B, 'hi', null);
const refused = (a: Answer<unknown>): Refusal => {
  assert.equal(a.ok, false, 'the press is refused');
  return a as Refusal;
};
const actions: readonly (readonly [string, (api: KayfaApi) => Promise<Answer<unknown>>])[] = [
  ['post', post],
  ['playCard', (api) => api.playCard('whoops', B, A, {}, '')],
  ['buyCard', (api) => api.buyCard({ id: P, price: 100 } as never)],
  ['react', (api) => api.react(A, B, 'fire')],
];

describe('a press carries an id of its own', () => {
  for (const [name, press] of actions) {
    test(`${name} posts a UUID as its request, and two presses never share one`, async () => {
      const h = harness(status(400, { error: 'no' }));
      await press(h.api);
      await press(h.api);
      assert.equal(h.sent.length, 2);
      assert.match(String(h.sent[0]!['request']), UUID);
      assert.match(String(h.sent[1]!['request']), UUID);
      assert.notEqual(h.sent[0]!['request'], h.sent[1]!['request']);
      assert.equal(h.sent[0]!['again'], undefined);
    });
  }

  test('[holds] an action outside the once set carries no request and is posted once', async () => {
    const h = harness('lost');
    const answer = refused(await h.api.saveEffect(A, B, {} as never));
    assert.equal(h.sent.length, 1);
    assert.equal('request' in h.sent[0]!, false);
    assert.equal('again' in h.sent[0]!, false);
    assert.equal(answer.uncertain, true);
    assert.equal(answer.unanswered, undefined);
    assert.deepEqual(h.waits, []);
  });
});

describe('a press with no answer is posted again', () => {
  for (const [what, first] of [['no answer', 'lost'], ['a 500', status(500, {})], ['a 503', status(503, { error: 'busy' })]] as const) {
    test(`after ${what}, with the same body and again: true, one second later`, async () => {
      const h = harness(first, ok());
      const answer = await post(h.api);
      assert.deepEqual(answer, { ok: true, value: ACT });
      assert.equal(h.sent.length, 2);
      assert.deepEqual(h.sent[1], { ...h.sent[0], again: true });
      assert.deepEqual(h.waits, [1000]);
    });
  }

  test('the first answer below 500 ends it and is the answer of the press', async () => {
    const h = harness('lost', 'lost', status(400, { error: 'the thread is locked' }), ok());
    const answer = refused(await post(h.api));
    assert.equal(answer.error, 'the thread is locked');
    assert.equal(answer.uncertain, undefined);
    assert.equal(answer.unanswered, undefined);
    assert.equal(h.sent.length, 3);
    assert.deepEqual(h.waits, [1000, 2000]);
  });

  test('a fifth try that answers is the answer of the press', async () => {
    const h = harness('lost', 'lost', 'lost', 'lost', ok());
    assert.deepEqual(await post(h.api), { ok: true, value: ACT });
    assert.equal(h.sent.length, 5);
    assert.deepEqual(h.waits, [1000, 2000, 3000, 4000]);
  });

  test('after five tries with no answer it is uncertain and unanswered', async () => {
    const h = harness('lost');
    const answer = refused(await post(h.api));
    assert.equal(h.sent.length, 5);
    assert.deepEqual(h.waits, [1000, 2000, 3000, 4000]);
    for (const again of h.sent.slice(1)) assert.deepEqual(again, { ...h.sent[0], again: true });
    assert.equal(answer.uncertain, true);
    assert.equal(answer.notSent, undefined);
    assert.equal(answer.error, LOST_ANSWER);
    assert.equal(answer.unanswered?.request, h.sent[0]!['request']);
    assert.equal(answer.unanswered?.action, 'post');
    assert.equal(typeof answer.unanswered?.at, 'number');
  });

  test('its at is the time of the press, not of giving up', async () => {
    const real = Date.now;
    let clock = 1_800_000_000_000;
    Date.now = () => clock;
    try {
      const h = harness({ reply: 'lost', onWait: (ms) => { clock += ms; } });
      const answer = refused(await post(h.api));
      assert.equal(answer.unanswered?.at, 1_800_000_000_000);
    } finally {
      Date.now = real;
    }
  });

  test('after five 5xx answers the error is the words of the server', async () => {
    const h = harness(status(500, { error: 'something broke' }));
    const answer = refused(await post(h.api));
    assert.equal(h.sent.length, 5);
    assert.equal(answer.uncertain, true);
    assert.equal(answer.error, 'something broke');
    assert.equal(answer.unanswered?.request, h.sent[0]!['request']);
  });

  test('it is not sent only if every try said so', async () => {
    const h = harness(status(503, { error: 'it did not go through; try again', sent: false }));
    const answer = refused(await post(h.api));
    assert.equal(h.sent.length, 5);
    assert.equal(answer.notSent, true);
    assert.equal(answer.uncertain, undefined);
    assert.equal(answer.error, 'it did not go through; try again');
  });

  const no: Reply = status(503, { error: 'it did not go through; try again', sent: false });
  for (const [what, replies] of [
    ['only the last try said it was not sent', ['lost', 'lost', 'lost', 'lost', no]],
    ['one earlier try was a 5xx that did not say so', [status(500, {}), no, no, no, no]],
    ['the last try had no answer', [no, no, no, no, 'lost']],
  ] as const) {
    test(`it stays uncertain and unanswered when ${what}`, async () => {
      const h = harness(...(replies as readonly Reply[]));
      const answer = refused(await post(h.api));
      assert.equal(h.sent.length, 5);
      assert.equal(answer.notSent, undefined);
      assert.equal(answer.uncertain, true);
      assert.equal(answer.unanswered?.request, h.sent[0]!['request']);
    });
  }

  test('[holds] a press made offline is not sent, and nothing waits', async () => {
    const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } });
    try {
      const h = harness(ok());
      const answer = refused(await post(h.api));
      assert.equal(answer.notSent, true);
      assert.equal(h.sent.length, 0);
      assert.deepEqual(h.waits, []);
    } finally {
      if (before) Object.defineProperty(globalThis, 'navigator', before);
    }
  });
});

describe('settle', () => {
  const press = (action: string): Unanswered => ({ request: P, action, at: 0 });

  test('posts the id and answers landed with the value of the action', async () => {
    const h = harness(ok({ did: 'landed', answer: ACT_ROW }));
    const answer = await h.api.settle(press('post'));
    assert.deepEqual(h.sent, [{ action: 'settle', request: P }]);
    assert.deepEqual(answer, { ok: true, value: { did: 'landed', value: ACT } });
  });

  test('the value of a landed purchase is what a purchase answers', async () => {
    const h = harness(ok({ did: 'landed', answer: { card: 'whoops', balance: 362, held: 2 } }));
    assert.deepEqual(await h.api.settle(press('buyCard')), { ok: true, value: { did: 'landed', value: { card: 'whoops', balance: 362, held: 2 } } });
  });

  test('answers nothing for a press that did not land', async () => {
    const h = harness(ok({ did: 'nothing' }));
    assert.deepEqual(await h.api.settle(press('post')), { ok: true, value: { did: 'nothing' } });
    assert.deepEqual(h.sent, [{ action: 'settle', request: P }]);
  });

  test('an answer that is lost again is an uncertain refusal', async () => {
    const h = harness('lost');
    const answer = refused(await h.api.settle(press('post')));
    assert.equal(answer.uncertain, true);
    assert.equal(h.sent[0]!['action'], 'settle');
  });
});
