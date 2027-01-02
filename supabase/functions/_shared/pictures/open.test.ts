/** openPicture beyond its acceptance tests: more ways to write a private address, and a far end that will not stop or let go. No address is ever opened. */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { peakOf } from './peak-test-kit.ts';
import { openPicture, OPEN, type Opened, type Why } from './open.ts';

const ADDRESS = 'https://i.example.com/a.gif';
const bytesOf = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
const GIF = bytesOf('GIF89a\x01\x00\x01\x00\x00\x00\x00;');
const no = (why: Why): Opened => ({ ok: false, why, again: why === 'time' || why === 'network' });
const gif = () => new Response(GIF);
const to = (location: string) => new Response(null, { status: 302, headers: { location } });

function fake(answer: (n: number, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = ((url: string, init: RequestInit) => {
    calls.push({ url, init });
    return answer(calls.length - 1, init);
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}
const open = (answer: Parameters<typeof fake>[0]) => openPicture(ADDRESS, { fetch: fake(answer).fetch });

const PRIVATE = [
  '0177.0.0.1', '127.1', '0', '１２７.０.０.１', '%31%32%37.0.0.1', '127。0。0。1', '2852039166', '0xa9.0xfe.0xa9.0xfe',
  'metadata.google.internal', 'METADATA.GOOGLE.INTERNAL.', 'ＬＯＣＡＬＨＯＳＴ', 'home.arpa',
  'localhost.localdomain', 'box.localdomain', 'api.default.svc', 'wiki.intranet', 'nas.home', 'git.corp.', 'GIT.CORP',
  '[fc00::1]', '[fd12:3456::1]', '[fe80::1]', '[::ffff:169.254.169.254]', '[64:ff9b::a9fe:a9fe]', '[::]',
  '127.0.0.1..', 'localhost..', 'box.internal..', 'a..example.com', '.example.com',
].map((host) => `https://${host}/a.gif`);

test('a private address in any writing is refused, first or as where a redirect leads', async () => {
  for (const address of PRIVATE) {
    const first = fake(gif);
    assert.deepEqual(await openPicture(address, { fetch: first.fetch }), no('address'), address);
    assert.equal(first.calls.length, 0, address);
    const led = fake(() => to(encodeURI(address).replaceAll('%25', '%').replaceAll('%5B', '[').replaceAll('%5D', ']')));
    assert.deepEqual(await openPicture(ADDRESS, { fetch: led.fetch }), no('address'), address);
    assert.equal(led.calls.length, 1, address);
  }
});

test('a public name that only looks like a private one is opened', async () => {
  for (const host of ['notlocalhost.com', 'a.wlan', 'box.notlocal', 'myhome.arpa', 'my.athome', 'a.notcorp', 'svc.example.com', 'corp.example.com', 'home.example.com', 'lan.example.com', '1.example.com', '1.2.3.4.example.com']) {
    assert.equal((await openPicture(`https://${host}/a.gif`, { fetch: fake(gif).fetch })).ok, true, host);
  }
});

test('a location that is no address ends it', async () => {
  assert.deepEqual(await open(() => to('https://')), no('address'));
});

test('it asks for pictures', async () => {
  const f = fake(gif);
  await openPicture(ADDRESS, { fetch: f.fetch });
  assert.deepEqual(f.calls[0]!.init.headers, { accept: 'image/jpeg,image/png,image/gif,image/webp', 'user-agent': 'KayfaBB picture reader' });
});

test('a fetch that throws at once is a network failure', async () => {
  assert.deepEqual(await open(() => { throw new TypeError('no'); }), no('network'));
});

test('bytes that only nearly start like a picture are not one', async () => {
  for (const text of ['\xff\xd8', '\x89PNG\r\n\x1a\r', 'GIF88a', 'RIFF\x04\x00\x00\x00WEBX', 'RIFX\x04\x00\x00\x00WEBP', ' GIF89a', ' \xff\xd8\xff', ' \x89PNG\r\n\x1a\n', ' RIFF\x04\x00\x00\x00WEBP']) {
    assert.deepEqual(await open(() => new Response(bytesOf(text))), no('kind'), JSON.stringify(text));
  }
});

test('a content-length that is no number is ignored', async () => {
  assert.equal((await open(() => new Response(GIF, { headers: { 'content-length': 'lots' } }))).ok, true);
});

test('many small chunks come back whole and alone', async () => {
  const want = new Uint8Array(100_000).map((_, i) => i % 251);
  want.set(GIF);
  let i = 0;
  const body = new ReadableStream<Uint8Array>({ pull(c) { if (i === want.length) return c.close(); c.enqueue(want.slice(i, ++i)); } });
  const got = await open(() => new Response(body));
  assert.ok(got.ok);
  assert.ok(Buffer.from(got.bytes).equals(Buffer.from(want)));
  assert.equal(got.bytes.buffer.byteLength, want.length);
});

test('a million chunks of a byte take no more memory than the file', () => {
  const { said, megabytes } = peakOf('./open.ts', `
    let i = 0;
    const body = new ReadableStream({ pull(c) { if (i++ === 1_000_000) c.close(); else c.enqueue(new Uint8Array(1)); } });
    say((await it.openPicture('https://i.example.com/a.gif', { fetch: async () => new Response(body) })).why);`);
  assert.equal(said, 'kind');
  assert.ok(megabytes < 250, `${megabytes} MB`);
});

/** A response whose body is a hand-made reader: one that ignores the signal, or will not let go. */
const reading = (read: () => Promise<{ done: boolean; value?: Uint8Array }>, cancel: () => Promise<void>) =>
  ({ status: 200, ok: true, headers: new Headers(), body: { getReader: () => ({ read, cancel }) } }) as unknown as Response;

test('a body past the limit is cancelled, and a cancel that hangs or rejects changes nothing', async () => {
  for (const end of [() => new Promise<void>(() => {}), () => Promise.reject(new Error('cancel'))]) {
    let cancels = 0;
    const big = () => Promise.resolve({ done: false as const, value: new Uint8Array(OPEN.bytes + 1) });
    assert.deepEqual(await open(() => reading(big, () => { cancels++; return end(); })), no('size'));
    assert.equal(cancels, 1);
  }
});

test('the signal is aborted and the timer cleared once there is an answer, whatever it is', async (t) => {
  // Replaced by hand: Deno's mock.method cannot take this one.
  const real = globalThis.clearTimeout;
  let cleared = 0;
  globalThis.clearTimeout = (timer) => { cleared++; real(timer); };
  t.after(() => { globalThis.clearTimeout = real; });
  for (const status of [200, 404]) {
    const f = fake(() => new Response(GIF, { status }));
    await openPicture(ADDRESS, { fetch: f.fetch });
    assert.equal(f.calls[0]!.init.signal!.aborted, true, String(status));
  }
  assert.equal(cleared, 2);
});

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
/** The answer once the timers have run on by the whole deadline, or a plain word where none has come. */
async function afterDeadline(t: TestContext, start: () => Promise<Opened>) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let got: Opened | 'no answer yet' = 'no answer yet';
  void start().then((o) => { got = o; });
  await settle();
  t.mock.timers.tick(OPEN.ms);
  await settle();
  // Deno does not put the timers back by itself.
  t.mock.timers.reset();
  return got;
}

test('a fetch that ignores the signal still ends, and failing later harms nothing', async (t) => {
  let fail = (_: Error) => {};
  assert.deepEqual(await afterDeadline(t, () => open(() => new Promise((_, reject) => { fail = reject; }))), no('time'));
  fail(new Error('late'));
  await settle();
});

test('a body that ignores the signal still ends, and is cancelled', async (t) => {
  let cancels = 0;
  const stuck = () => new Promise<never>(() => {});
  assert.deepEqual(await afterDeadline(t, () => open(() => reading(stuck, () => { cancels++; return stuck(); }))), no('time'));
  assert.equal(cancels, 1);
});

test('a redirect that lands at the deadline is not followed', async () => {
  let time = 1_000;
  const f = fake(() => { time += OPEN.ms; return to('/b.gif'); });
  assert.deepEqual(await openPicture(ADDRESS, { fetch: f.fetch, now: () => time }), no('time'));
  assert.equal(f.calls.length, 1);
});

test('a hop asked for just inside the deadline is made', async () => {
  let time = 0;
  const f = fake((n) => { if (n === 0) time = OPEN.ms - 1; return n === 0 ? to('/b.gif') : gif(); });
  assert.equal((await openPicture(ADDRESS, { fetch: f.fetch, now: () => time })).ok, true);
});

test('a failure past the deadline is time, not network', async () => {
  let time = 0;
  const f = fake(() => { time = OPEN.ms; throw new TypeError('reset'); });
  assert.deepEqual(await openPicture(ADDRESS, { fetch: f.fetch, now: () => time }), no('time'));
});

test('with no clock given it reads Date.now', async (t) => {
  let time = 0;
  t.mock.method(Date, 'now', () => time);
  assert.deepEqual(await open(() => { time = OPEN.ms; return to('/b.gif'); }), no('time'));
});

test('a body that ends past the deadline is time, though the timer has not come round', async () => {
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(GIF);
      controller.close();
      at = OPEN.ms;
    },
  }, { highWaterMark: 0 });
  assert.deepEqual(await openPicture(ADDRESS, { now: () => at, fetch: fake(() => new Response(body)).fetch }), no('time'));
});
