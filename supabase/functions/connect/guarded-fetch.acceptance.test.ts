/**
 * Acceptance for Task 3 of docs/plans/2027-01-01-connected-accounts-plan.md, cases 1 to 4: the guarded fetch.
 *
 * No real network or time: the fetch and `resolve` are handed in, and the five seconds run on node's mock timers, with
 * AbortSignal.timeout put on them too.
 *
 * Not decided by the Spec, so not asserted: exactly where "512 KB" ends (600 KB and more is over, 400 KB is let through),
 * which public addresses besides the ones here are let through, a name with a trailing
 * dot, and whether `resolve` is asked about an address that is refused for its spelling.
 */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { guardedFetch } from './guarded-fetch.ts';

type Input = Parameters<typeof fetch>[0];
type Init = Parameters<typeof fetch>[1];
interface Seen { input: Input; init: Init; request: Request; redirect: string; signal: AbortSignal | null | undefined; body: Promise<string> }

const PUBLIC = '93.184.216.34';
const GOOD = 'https://pds.test/xrpc';

function world(o: { addresses?: (host: string) => readonly string[]; answer?: (seen: Seen) => Response | Promise<Response> } = {}) {
  const seen: Seen[] = [];
  const fake = (async (input: Input, init?: Init) => {
    const request = new Request(input, init);
    const s: Seen = {
      input, init, request,
      redirect: init?.redirect ?? (input instanceof Request ? input.redirect : 'follow'),
      signal: init?.signal ?? (input instanceof Request ? input.signal : undefined),
      body: request.clone().text(),
    };
    seen.push(s);
    return o.answer ? o.answer(s) : new Response('ok');
  }) as typeof fetch;
  const resolve = async (host: string) => (o.addresses ? o.addresses(host) : [PUBLIC]);
  return { seen, get: guardedFetch({ fetch: fake, resolve }) };
}

/** The refusal of `url`: a rejection, with the given fetch never called. */
async function refused(w: ReturnType<typeof world>, url: string, what = url) {
  const before = w.seen.length;
  await assert.rejects(async () => w.get(url), (e: Error) => e.message !== 'not built', what);
  assert.equal(w.seen.length, before, `${what}: fetched`);
}

async function letThrough(w: ReturnType<typeof world>, url = GOOD) {
  const before = w.seen.length;
  assert.equal(await (await w.get(url)).text(), 'ok', url);
  assert.equal(w.seen.length, before + 1, url);
}

test('1. Where it will not go', async () => {
  const w = world();
  await letThrough(w);
  for (const url of [
    'http://pds.test/', 'https://pds.test:8443/', 'https://pds.test:80/', 'https://someone@pds.test/', 'https://someone:word@pds.test/',
    'https://93.184.216.34/', 'https://127.0.0.1/', 'https://[2606:2800:220:1::1]/', 'https://[::1]/',
    'https://localhost/', 'https://intranet/', 'https://a.localhost/', 'https://printer.local/', 'https://metadata.google.internal/',
  ]) await refused(w, url);
});

test('2. Private addresses are refused, alone or beside a public one', async () => {
  let addresses: readonly string[] = [PUBLIC];
  const w = world({ addresses: () => addresses });
  await letThrough(w);
  const barred = [
    '0.0.0.0', '0.255.255.255', '10.0.0.1', '10.255.255.255', '100.64.0.1', '100.127.255.255', '127.0.0.1', '127.255.255.254',
    '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.0.0.1', '192.168.1.1', '198.18.0.1', '198.19.255.255', '224.0.0.1',
    '239.255.255.255', '240.0.0.1', '255.255.255.255',
    '::', '::1', 'fc00::1', 'fdff:ffff::1', 'fe80::1', 'febf::1', 'ff00::1', 'ff02::1',
    '::ffff:10.0.0.1', '::ffff:127.0.0.1', '::ffff:169.254.169.254', '::ffff:192.168.1.1', '::ffff:a00:1',
    '64:ff9b::a00:1', '64:ff9b::7f00:1', '64:ff9b::5db8:d822', '64:ff9b:1::1', '64:ff9b:1:ffff::1',
    '2002::1', '2002:a00:1::1', '2002:5db8:d822::1', '2001::1', '2001:0:ffff:ffff::1',
  ];
  for (const address of barred) {
    addresses = [address];
    await refused(w, GOOD, address);
    addresses = [PUBLIC, address];
    await refused(w, GOOD, `${PUBLIC} and ${address}`);
  }
});

test('2. A name with no address is refused', async () => {
  let addresses: readonly string[] = [PUBLIC];
  const w = world({ addresses: () => addresses });
  await letThrough(w);
  addresses = [];
  await refused(w, GOOD);
});

test('2. A name whose resolve rejects is refused', async () => {
  let down = false;
  const w = world({ addresses: () => { if (down) throw new Error('the lookup failed'); return [PUBLIC]; } });
  await letThrough(w);
  down = true;
  await refused(w, GOOD);
});

test('2. Public addresses are let through, one beside the refused 2001::/32 among them', async () => {
  for (const address of [PUBLIC, '2606:2800:220:1::1', '2001:4860:4860::8888']) await letThrough(world({ addresses: () => [address] }));
});

test("3. No redirect, whatever was asked; the method, body and headers go through", async () => {
  const asked = { method: 'POST', body: 'grant=1', headers: { 'x-mark': 'kept' } } as const;
  const calls: [string, Input, Init][] = [
    ['a string', GOOD, asked],
    ['a string asking to follow', GOOD, { ...asked, redirect: 'follow' }],
    ['a URL asking to follow', new URL(GOOD), { ...asked, redirect: 'manual' }],
    ['a Request', new Request(GOOD, asked), undefined],
    ['a Request asking to follow', new Request(GOOD, { ...asked, redirect: 'follow' }), undefined],
    ['a Request and an init asking to follow', new Request(GOOD, asked), { redirect: 'follow' }],
  ];
  for (const [what, input, init] of calls) {
    const w = world();
    await w.get(input, init);
    assert.equal(w.seen.length, 1, what);
    const s = w.seen[0]!;
    assert.equal(s.redirect, 'error', what);
    assert.equal(s.request.url, GOOD, what);
    assert.equal(s.request.method, 'POST', what);
    assert.equal(s.request.headers.get('x-mark'), 'kept', what);
    assert.equal(await s.body, 'grant=1', what);
  }
});

const KB = 1024;
/** A body of `chunks` times 64 KB, given as a stream, so the answer names no length. */
const streamed = (chunks: number) => {
  let left = chunks;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (left-- > 0) c.enqueue(new Uint8Array(64 * KB).fill(97));
      else c.close();
    },
  });
};
const read = async (w: ReturnType<typeof world>) => (await (await w.get(GOOD)).arrayBuffer()).byteLength;

test('4. Size: an answer over 512 KB by its Content-Length rejects', async () => {
  const under = world({ answer: () => new Response(new Uint8Array(400 * KB), { headers: { 'content-length': String(400 * KB) } }) });
  assert.equal(await read(under), 400 * KB);
  const over = world({ answer: () => new Response('small', { headers: { 'content-length': String(1024 * KB) } }) });
  await assert.rejects(() => read(over));
});

test('4. Size: an answer with no length that runs over 512 KB rejects as it is read', async () => {
  const under = world({ answer: () => new Response(streamed(6)) });
  assert.equal(await read(under), 384 * KB);
  const over = world({ answer: () => new Response(streamed(20)) });
  await assert.rejects(() => read(over));
});

/** Mock timers, with AbortSignal.timeout running on them. */
function clock(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(AbortSignal, 'timeout', (ms: number) => {
    const c = new AbortController();
    setTimeout(() => c.abort(new DOMException('timed out', 'TimeoutError')), ms);
    return c.signal;
  });
}

/** A fetch that answers only by being aborted. */
const never = () => world({
  answer: (s) => new Promise<Response>((_resolve, reject) => {
    s.signal?.addEventListener('abort', () => reject(s.signal!.reason));
  }),
});

/** Lets the promises run until the fake has been called. */
async function called(w: ReturnType<typeof world>) {
  for (let i = 0; i < 50 && w.seen.length === 0; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(w.seen.length, 1);
}

test('4. Time: a fetch that has not answered in 5 seconds is aborted through its signal', async (t) => {
  clock(t);
  const w = never();
  let failed = false;
  const out = w.get(GOOD).catch(() => { failed = true; });
  await called(w);
  t.mock.timers.tick(4_999);
  assert.equal(w.seen[0]!.signal?.aborted, false, 'aborted before 5 seconds');
  t.mock.timers.tick(1);
  assert.equal(w.seen[0]!.signal?.aborted, true, 'not aborted at 5 seconds');
  await out;
  assert.equal(failed, true);
});

test("4. Time: the caller's own signal aborts it, in the init or on a Request", async (t) => {
  clock(t);
  for (const how of ['init', 'request'] as const) {
    const w = never();
    const caller = new AbortController();
    let failed = false;
    const out = (how === 'init' ? w.get(GOOD, { signal: caller.signal }) : w.get(new Request(GOOD, { signal: caller.signal }))).catch(() => { failed = true; });
    await called(w);
    assert.equal(w.seen[0]!.signal?.aborted, false, how);
    caller.abort();
    assert.equal(w.seen[0]!.signal?.aborted, true, how);
    await out;
    assert.equal(failed, true, how);
  }
});
