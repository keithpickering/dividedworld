import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { bounded, dnsAddresses, guardedFetch } from './guarded-fetch.ts';

const PUBLIC = '93.184.216.34';
const GOOD = 'https://pds.test/xrpc';
const MOST = 524_288;

const give = (response: () => Response) => (async () => response()) as typeof fetch;
const guarded = (addresses: readonly string[]) => guardedFetch({ fetch: give(() => new Response('ok')), resolve: async () => addresses });
const turns = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };

test('the address ranges end where they should', async () => {
  for (const address of [
    '1.0.0.0', '9.255.255.255', '11.0.0.0', '100.63.255.255', '100.128.0.0', '126.255.255.255', '128.0.0.0', '169.253.255.255', '169.255.0.0',
    '172.15.255.255', '172.32.0.0', '191.255.255.255', '192.0.1.0', '192.167.255.255', '192.169.0.0', '198.17.255.255', '198.20.0.0', '223.255.255.255',
    '2000::', '2000::1', '3fff:ffff::1', '2001:1::1', '2001:4860:4860::8888', '2003::1', '2A00:1450:4001:82B::200E',
    '2606:2800:220:1:248:1893:25c8:1946', '2606:2800:220:1:248:1893:25c8::', '2606::',
  ]) assert.equal(await (await guarded([address])(GOOD)).text(), 'ok', address);
});

test('what is not an address, and what is past the ranges, is refused', async () => {
  for (const address of [
    '1fff:ffff::1', '4000::1', '', 'pds.test', '93.184.216.34.1', '256.1.1.1', '93.184.216.256', '093.184.216.34', '93.184.216', ' 93.184.216.34', '93.184.216.34 ',
    '2606::1::1', '2606:1:2:3:4:5:6', '2606:1:2:3:4:5:6:7:8', '2606:1:2:3::4:5:6:7', '2606:12345::1', '2606:g::1', '2606::g', '2606::1%eth0', '2606:::1',
    '2606::1.2.3.4', '2606:', '::2606:1:2:3:4:5:6',
  ]) await assert.rejects(guarded([address])(GOOD), TypeError, address);
});

test('resolve is asked for the name, and no refusal says it', async () => {
  const asked: string[] = [];
  for (const resolve of [async () => ['10.0.0.1'], async () => [] as string[], async () => { throw new Error('no such name pds.test'); }]) {
    const get = guardedFetch({ fetch: give(() => new Response()), resolve: (host) => { asked.push(host); return resolve(); } });
    await assert.rejects(get(GOOD), (e: Error) => !e.message.includes('pds') && !e.message.includes('10.0'));
  }
  assert.deepEqual(asked, ['pds.test', 'pds.test', 'pds.test']);
  await assert.rejects(guarded([PUBLIC])('https://u:secret@pds.test/'), (e: Error) => !e.message.includes('secret') && !e.message.includes('pds'));
});

test('the answer keeps its status, text, headers and bytes', async () => {
  const get = bounded(give(() => new Response('body', { status: 418, statusText: 'Teapot', headers: { 'x-mark': 'kept', 'content-length': '4' } })));
  const out = await get(GOOD);
  assert.deepEqual([out.status, out.statusText, out.headers.get('x-mark'), out.headers.get('content-length'), await out.text()], [418, 'Teapot', 'kept', '4', 'body']);
});

test('a decoded body drops the headers that described it encoded', async () => {
  const out = await bounded(give(() => new Response('decoded', { headers: { 'content-encoding': 'gzip', 'content-length': '3', 'x-mark': 'kept' } })))(GOOD);
  assert.deepEqual([out.headers.get('content-encoding'), out.headers.get('content-length'), out.headers.get('x-mark')], [null, null, 'kept']);
});

test('a status with no body gets none', async () => {
  for (const status of [204, 205, 304]) {
    const out = await bounded(give(() => new Response(null, { status })))(GOOD);
    assert.deepEqual([out.status, out.body], [status, null]);
  }
});

/** A body that gives `sizes` and then ends, or hangs; `canceled` says it was let go. */
function body(sizes: number[], then: 'end' | 'hang' = 'end') {
  const seen = { canceled: false, pulls: 0 };
  const stream = new ReadableStream<Uint8Array>({
    pull(c) {
      seen.pulls++;
      const size = sizes.shift();
      if (size !== undefined) c.enqueue(new Uint8Array(size).fill(97));
      else if (then === 'end') c.close();
      else return new Promise<void>(() => {});
    },
    cancel() { seen.canceled = true; },
  }, { highWaterMark: 0 });
  return { seen, stream };
}

test('512 KB is read and one byte more is not', async () => {
  const exact = await bounded(give(() => new Response(body([MOST - 1, 1]).stream)))(GOOD);
  const text = await exact.text();
  assert.equal(text.length, MOST);
  assert.equal(text, 'a'.repeat(MOST));
  const over = body([MOST, 1], 'hang');
  await assert.rejects(bounded(give(() => new Response(over.stream)))(GOOD), TypeError);
  assert.equal(over.seen.canceled, true);
});

test('a Content-Length of 512 KB is let through, and one more is refused unread', async () => {
  const at = (length: number, stream: ReadableStream) => bounded(give(() => new Response(stream, { headers: { 'content-length': String(length) } })))(GOOD);
  assert.equal(await (await at(MOST, body([2]).stream)).text(), 'aa');
  const over = body([2]);
  await assert.rejects(at(MOST + 1, over.stream), TypeError);
  assert.deepEqual(over.seen, { canceled: true, pulls: 0 });
});

test('a cancel that hangs does not hold the refusal', async () => {
  const stream = new ReadableStream({ cancel: () => new Promise<void>(() => {}) });
  await assert.rejects(bounded(give(() => new Response(stream, { headers: { 'content-length': String(MOST + 1) } })))(GOOD), TypeError);
});

const clock = (t: TestContext) => t.mock.timers.enable({ apis: ['setTimeout'] });
const watch = (work: Promise<unknown>) => {
  const seen = { failed: false };
  work.catch(() => { seen.failed = true; });
  return seen;
};

test('a fetch, a resolve or a body that ignores the signal is left at 5 seconds', async (t) => {
  clock(t);
  const hung = body([1], 'hang');
  let fetched = 0;
  let answer: (addresses: string[]) => void = () => {};
  const waits = [
    watch(bounded((() => new Promise<Response>(() => {})) as typeof fetch)(GOOD)),
    watch(guardedFetch({ fetch: (async () => { fetched++; return new Response(); }) as typeof fetch, resolve: () => new Promise<string[]>((r) => { answer = r; }) })(GOOD)),
    watch(bounded(give(() => new Response(hung.stream)))(GOOD)),
  ];
  await turns();
  t.mock.timers.tick(4_999);
  await turns();
  assert.deepEqual(waits.map((w) => w.failed), [false, false, false]);
  t.mock.timers.tick(1);
  await turns();
  assert.deepEqual(waits.map((w) => w.failed), [true, true, true]);
  assert.equal(hung.seen.canceled, true);
  answer([PUBLIC]);
  await turns();
  assert.equal(fetched, 0, 'an answer that came late is not acted on');
});

test('the 5 seconds run from the start, resolve and fetch together', async (t) => {
  clock(t);
  const get = guardedFetch({
    fetch: (() => new Promise<Response>(() => {})) as typeof fetch,
    resolve: () => new Promise((r) => setTimeout(() => r([PUBLIC]), 3_000)),
  });
  const wait = watch(get(GOOD));
  await turns();
  t.mock.timers.tick(3_000);
  await turns();
  t.mock.timers.tick(2_000);
  await turns();
  assert.equal(wait.failed, true);
});

test('a signal already aborted fetches nothing', async () => {
  let fetched = 0;
  const get = bounded((async () => { fetched++; return new Response(); }) as typeof fetch);
  await assert.rejects(get(GOOD, { signal: AbortSignal.abort() }));
  await assert.rejects(get(new Request(GOOD, { signal: AbortSignal.abort() })));
  assert.equal(fetched, 0);
});

test('the timer is cleared when the answer comes and when it does not', async (t) => {
  const cleared = t.mock.method(globalThis, 'clearTimeout');
  await bounded(give(() => new Response('ok')))(GOOD);
  assert.equal(cleared.mock.callCount(), 1);
  await assert.rejects(bounded((async () => { throw new TypeError('down'); }) as typeof fetch)(GOOD));
  assert.equal(cleared.mock.callCount(), 2);
});

type Dns = { Status?: unknown; Answer?: unknown } | null;
function dns(a: Dns | 'reject' | number, aaaa: Dns | 'reject' | number = { Status: 0 }) {
  const asked: { url: string; accept: string | null; redirect: string | undefined }[] = [];
  const fake = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = String(input);
    asked.push({ url, accept: new Headers(init?.headers).get('accept'), redirect: init?.redirect });
    const answer = url.endsWith('type=A') ? a : aaaa;
    if (answer === 'reject') throw new TypeError('down');
    return typeof answer === 'number' ? Response.json({ Status: 0 }, { status: answer }) : Response.json(answer);
  }) as typeof fetch;
  return { asked, addresses: () => dnsAddresses(fake)('pds.test') };
}
const A = { Status: 0, Answer: [{ type: 5, data: 'other.test.' }, { type: 1, data: PUBLIC }, { type: 28, data: 'no' }] };
const AAAA = { Status: 0, Answer: [{ type: 5, data: 'other.test.' }, { type: 28, data: '2606::1' }, { type: 1, data: 'no' }] };

test('dnsAddresses asks for both kinds and takes only the addresses', async () => {
  const net = dns(A, AAAA);
  assert.deepEqual(await net.addresses(), [PUBLIC, '2606::1']);
  assert.deepEqual(net.asked, ['A', 'AAAA'].map((type) => ({ url: `https://cloudflare-dns.com/dns-query?name=pds.test&type=${type}`, accept: 'application/dns-json', redirect: 'error' })));
  assert.deepEqual(await dns(A, { Status: 3 }).addresses(), [PUBLIC]);
  assert.deepEqual(await dns({ Status: 3 }, AAAA).addresses(), ['2606::1']);
});

test('dnsAddresses gives no address when either lookup fails', async () => {
  for (const bad of ['reject', 500, 404, { Status: 2 }, { Status: '0' }, {}, null, { Status: 0, Answer: {} }, { Status: 0, Answer: [null] }, { Status: 0, Answer: [{ type: 28, data: 7 }, { type: 1, data: ['10.0.0.1'] }] }] as const) {
    assert.deepEqual(await dns(A, bad as Dns).addresses(), [], `AAAA ${JSON.stringify(bad)}`);
    assert.deepEqual(await dns(bad as Dns, AAAA).addresses(), [], `A ${JSON.stringify(bad)}`);
  }
});

test('dnsAddresses escapes the name', async () => {
  let url = '';
  await dnsAddresses((async (input: Parameters<typeof fetch>[0]) => { url = String(input); return Response.json({ Status: 0 }); }) as typeof fetch)('a&type=x');
  assert.match(url, /name=a%26type%3Dx&type=/);
});

test('a given limit replaces the 5 seconds', async (t) => {
  clock(t);
  const wait = watch(bounded((() => new Promise<Response>(() => {})) as typeof fetch, { ms: 10_000 })(GOOD));
  await turns();
  t.mock.timers.tick(9_999);
  await turns();
  assert.equal(wait.failed, false);
  t.mock.timers.tick(1);
  await turns();
  assert.equal(wait.failed, true);
});
