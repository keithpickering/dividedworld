/**
 * Acceptance for Task 2 of docs/plans/2027-01-01-picture-descriptions-plan.md: openPicture opens an address a player
 * posted, within bounds (cases 1 to 7). Every `fetch` is a fake; no address is ever opened.
 */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { openPicture, OPEN, type Opened, type Why } from './open.ts';

const ADDRESS = 'https://i.example.com/a/wiggler.gif';
const bytesOf = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
const GIF = bytesOf('GIF89a\x01\x00\x01\x00\x00\x00\x00;');

interface Call { readonly request: Request; readonly init: RequestInit | undefined }
/** A fake `fetch` that answers each call from `answer`, and remembers what it was asked. */
function fake(answer: (url: string, n: number, signal: AbortSignal | null | undefined) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    calls.push({ request, init });
    return answer(request.url, calls.length - 1, init?.signal ?? (input instanceof Request ? input.signal : undefined));
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}
const open = (answer: Parameters<typeof fake>[0], address = ADDRESS) => openPicture(address, { fetch: fake(answer).fetch });
const gif = () => new Response(GIF);
const to = (status: number, location?: string) => new Response(null, { status, ...(location === undefined ? {} : { headers: { location } }) });
const not = (why: Why, again: boolean): Opened => ({ ok: false, why, again });
const opened = (bytes: Uint8Array, type: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp'): Opened => ({ ok: true, bytes, type, hash: createHash('sha256').update(bytes).digest('hex') });
/** The answer with its bytes as a plain Uint8Array, whatever view of them it holds. */
const plain = (o: Opened): Opened => (o.ok ? { ...o, bytes: new Uint8Array(o.bytes) } : o);

const REFUSED = [
  'http://i.example.com/a.gif', 'ftp://i.example.com/a.gif', 'file:///etc/hosts', 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
  'https://i.example.com:8443/a.gif', 'https://i.example.com:80/a.gif',
  'https://user@i.example.com/a.gif', 'https://user:pass@i.example.com/a.gif', 'https://:pass@i.example.com/a.gif',
  'https://127.0.0.1/a.gif', 'https://2130706433/a.gif', 'https://0x7f.1/a.gif', 'https://192.0.2.1/a.gif', 'https://127.0.0.1./a.gif',
  'https://[::1]/a.gif', 'https://[2001:db8::1]/a.gif', 'https://[::ffff:127.0.0.1]/a.gif',
  'https://intranet/a.gif', 'https://localhost/a.gif', 'https://localhost./a.gif', 'https://LOCALHOST/a.gif',
  ...['localhost', 'local', 'internal', 'lan', 'home.arpa'].flatMap((end) => [`https://box.${end}/a.gif`, `https://box.${end}./a.gif`]),
  'https://home.arpa/a.gif', 'https://home.arpa./a.gif', 'https://intranet./a.gif',
  'not a URL', '',
];

test('1. an address outside the rules is refused and never fetched', async () => {
  assert.deepEqual(OPEN, { bytes: 8_388_608, ms: 15_000, redirects: 3 });
  const f = fake(gif);
  for (const address of REFUSED) assert.deepEqual(await openPicture(address, { fetch: f.fetch }), not('address', false), address);
  assert.equal(f.calls.length, 0);
  for (const address of [ADDRESS, 'https://i.example.com:443/a.gif', 'https://local.example.com/a.gif', 'https://i.example.com./a.gif']) assert.equal((await openPicture(address, { fetch: f.fetch })).ok, true, address);
  assert.equal(f.calls.length, 4);
});

test('2. each fetch is a bare GET that sends no credential or referrer and names only a picture reader', async () => {
  const f = fake((_url, n) => (n === 0 ? to(302, '/b.gif') : gif()));
  await openPicture(ADDRESS, { fetch: f.fetch });
  assert.equal(f.calls.length, 2);
  for (const { request, init } of f.calls) {
    assert.equal(request.method, 'GET');
    assert.equal(request.redirect, 'manual');
    assert.equal(request.credentials, 'omit');
    assert.equal(request.referrerPolicy, 'no-referrer');
    assert.ok(init?.signal instanceof AbortSignal, 'a signal');
    assert.deepEqual([...request.headers.keys()].sort(), ['accept', 'user-agent']);
    assert.equal(request.headers.get('user-agent'), 'KayfaBB picture reader');
  }
});

test('3. each kind of redirect is followed, resolved against the address it came from', async () => {
  for (const status of [301, 302, 303, 307, 308]) {
    const f = fake((_url, n) => (n === 0 ? to(status, '../b.gif') : n === 1 ? to(status, '//cdn.example.com/c/d.gif') : n === 2 ? to(status, 'e.gif') : gif()));
    assert.deepEqual(plain(await openPicture(ADDRESS, { fetch: f.fetch })), opened(GIF, 'image/gif'), String(status));
    assert.deepEqual(f.calls.map((c) => c.request.url), [ADDRESS, 'https://i.example.com/b.gif', 'https://cdn.example.com/c/d.gif', 'https://cdn.example.com/c/e.gif']);
  }
});

test('3. a redirect to a refused address, a fourth redirect and a redirect to nowhere are given up', async () => {
  for (const location of ['http://i.example.com/a.gif', 'https://127.0.0.1/a.gif', 'https://box.internal/a.gif', 'https://user@i.example.com/a.gif']) {
    const f = fake(() => to(302, location));
    assert.deepEqual(await openPicture(ADDRESS, { fetch: f.fetch }), not('address', false), location);
    assert.equal(f.calls.length, 1, location);
  }
  const f = fake((_url, n) => to(302, `/${n}.gif`));
  assert.deepEqual(await openPicture(ADDRESS, { fetch: f.fetch }), not('redirects', false));
  assert.equal(f.calls.length, 4);
  for (const status of [301, 302, 303, 307, 308]) assert.deepEqual(await open(() => to(status)), not('gone', false), String(status));
});

test('4. a status says whether the picture is gone, refused or to be tried again', async () => {
  for (const [why, again, statuses] of [['gone', false, [404, 410]], ['refused', false, [401, 403, 451]], ['network', true, [300, 304, 400, 429, 500, 503]]] as const) {
    for (const status of statuses) assert.deepEqual(await open(() => new Response(null, { status })), not(why, again), String(status));
  }
});

test('4. a fetch that throws, or a body that breaks off, is a network failure to try again', async () => {
  assert.deepEqual(await open(() => { throw new TypeError('fetch failed'); }), not('network', true));
  assert.deepEqual(await open(() => Promise.reject(new Error('reset'))), not('network', true));
  let sent = false;
  const broken = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent) controller.error(new TypeError('terminated'));
      else controller.enqueue(GIF.slice(0, 6));
      sent = true;
    },
  });
  assert.deepEqual(await open(() => new Response(broken)), not('network', true), 'a body that breaks off');
  assert.equal((await open(gif)).ok, true);
});

const MIB = 1_048_576;
/** A GIF header, then zeros, a chunk at a time, `size` bytes in all; `reads` counts the chunks asked for. */
function stream(size: number) {
  const seen = { reads: 0 };
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      seen.reads++;
      const chunk = new Uint8Array(Math.min(MIB, size - sent));
      if (sent === 0) chunk.set(GIF.subarray(0, 6));
      sent += chunk.length;
      controller.enqueue(chunk);
      if (sent >= size) controller.close();
    },
  }, { highWaterMark: 0 });
  return { seen, body };
}

test('5. a content-length over the limit is refused with the body not read', async () => {
  const s = stream(2 * MIB);
  assert.deepEqual(await open(() => new Response(s.body, { headers: { 'content-length': String(OPEN.bytes + 1) } })), not('size', false));
  assert.equal(s.seen.reads, 0);
});

test('5. a body that passes the limit is refused and read no further, whatever the header said', async () => {
  for (const headers of [{}, { 'content-length': '100' }] as Record<string, string>[]) {
    const s = stream(40 * MIB);
    assert.deepEqual(await open(() => new Response(s.body, { headers })), not('size', false), JSON.stringify(headers));
    assert.ok(s.seen.reads <= 10, `${s.seen.reads} chunks read`);
  }
  const most = await open(() => new Response(stream(OPEN.bytes).body, { headers: { 'content-length': String(OPEN.bytes) } }));
  assert.ok(most.ok && most.bytes.length === OPEN.bytes, 'a file of exactly the limit is opened');
});

/** Time the test moves by hand: timers, `Date` and `AbortSignal.timeout` all run on it. */
function clock(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  t.mock.method(AbortSignal, 'timeout', (ms: number) => {
    const c = new AbortController();
    setTimeout(() => c.abort(new DOMException('timed out', 'TimeoutError')), ms);
    return c.signal;
  });
  /* A digest is worked out off the main thread, so no number of turns waits for it: on a busy machine the time moved by hand would run out first. */
  const digests = new Set<Promise<ArrayBuffer>>();
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  t.mock.method(crypto.subtle, 'digest', (...args: Parameters<typeof digest>) => {
    const made = digest(...args);
    digests.add(made);
    return made;
  });
  /** The answer after at most `ms` of that time, or a plain word where none has come. */
  return async (answer: Promise<Opened>, ms: number): Promise<Opened | 'no answer yet'> => {
    let got: Opened | undefined;
    void answer.then((o) => { got = o; });
    const turns = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
    /** Everything under way at this moment of the time, done: the turns, then any digest they began, and the turns after it. */
    const settle = async () => {
      await turns();
      while (digests.size > 0) {
        const begun = [...digests];
        digests.clear();
        await Promise.allSettled(begun);
        await turns();
      }
    };
    await settle();
    for (let passed = 0; passed < ms && got === undefined; passed += 500) {
      t.mock.timers.tick(500);
      await settle();
    }
    return got === undefined ? 'no answer yet' : plain(got);
  };
}
/** An answer `ms` from now, or the signal's own error where that comes first, as a real fetch gives. */
const after = (ms: number, response: () => Response, signal: AbortSignal | null | undefined) => new Promise<Response>((resolve, reject) => {
  const timer = setTimeout(() => resolve(response()), ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); });
});

test('6. 15 seconds over the whole of it, redirects included', async (t) => {
  const run = clock(t);
  const slow = (hop: number, hops: number) => openPicture(ADDRESS, { now: Date.now, fetch: fake((_url, n, signal) => after(hop, () => (n < hops ? to(302, `/${n}.gif`) : gif()), signal)).fetch });
  assert.deepEqual(await run(slow(4_000, 2), 20_000), opened(GIF, 'image/gif'), 'three answers in 12 seconds');
  assert.deepEqual(await run(slow(6_000, 2), 20_000), not('time', true), 'three answers in 18 seconds');
  assert.deepEqual(await run(slow(60_000, 0), 20_000), not('time', true), 'one answer that never comes');
});

test('6. a body that stalls is cut off by the signal', async (t) => {
  const run = clock(t);
  const f = fake((_url, _n, signal) => new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(GIF.slice(0, 6));
      signal?.addEventListener('abort', () => controller.error(signal.reason));
    },
  })));
  const answer = openPicture(ADDRESS, { now: Date.now, fetch: f.fetch });
  assert.equal(await run(answer, 14_000), 'no answer yet');
  assert.deepEqual(await run(answer, 2_000), not('time', true));
});

const KINDS = [
  ['image/jpeg', '\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01'],
  ['image/png', '\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR'],
  ['image/gif', 'GIF87a\x01\x00\x01\x00\x00\x00\x00;'],
  ['image/gif', 'GIF89a\x01\x00\x01\x00\x00\x00\x00;'],
  ['image/webp', 'RIFF\x0c\x00\x00\x00WEBPVP8L\x00\x00\x00\x00'],
] as const;

test('7. the type is from the first bytes, whatever content-type says', async () => {
  for (const [type, text] of KINDS) {
    const bytes = bytesOf(text);
    assert.deepEqual(plain(await open(() => new Response(bytes, { headers: { 'content-type': 'text/html' } }))), opened(bytes, type), type);
  }
});

test('7. anything else is not a picture', async () => {
  for (const text of ['<!DOCTYPE html><p>hi', '<svg xmlns="http://www.w3.org/2000/svg"/>', '<?xml version="1.0"?><svg/>', 'BM\x00\x00\x00\x00', 'RIFF\x04\x00\x00\x00WAVE', '']) {
    assert.deepEqual(await open(() => new Response(bytesOf(text), { headers: { 'content-type': 'image/png' } })), not('kind', false), JSON.stringify(text));
  }
  assert.deepEqual(await open(() => new Response(null)), not('kind', false), 'no body at all');
});
