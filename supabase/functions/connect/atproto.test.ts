import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { dnsOnly } from './atproto.ts';
import { DID, OTHER, WEB, document, json, network, serverMetadata, type Override } from './test-network.ts';

type Net = ReturnType<typeof network>;
const ISS = 'https://auth.test';

async function began(net: Net, input: string | null = 'alice.test') {
  const out = await net.adapter().begin({ input });
  assert.ok('url' in out, JSON.stringify(out));
  return out;
}
type Began = Awaited<ReturnType<typeof began>>;
const params = (b: Began, more: Record<string, string> = {}) => ({ state: b.state, code: 'a-code', iss: ISS, ...more });
const finish = (net: Net, b: Began, more: { params?: Record<string, string>; data?: unknown; signal?: AbortSignal } = {}) =>
  net.adapter().finish({ params: more.params ?? params(b), data: more.data ?? JSON.parse(JSON.stringify(b.data)), signal: more.signal });
const begin = (override: Override, input: string | null = 'alice.test') => network(override).adapter().begin({ input });

const at = (host: string, path: string, answer: () => ReturnType<Override>): Override => (hit) =>
  hit.url.host === host && hit.url.pathname.startsWith(path) ? answer() : undefined;
const all = (...overrides: Override[]): Override => (hit) => overrides.map((o) => o(hit)).find((r) => r !== undefined);
const NO = { refused: 'noAnswer' };
const GONE = { refused: 'notFound' };
const FAILED = { refused: 'failed' };

test('the round trip, and the session is signed out of', async () => {
  const net = network();
  const out = await began(net);
  assert.deepEqual(await finish(net, out), { subject: DID });
  assert.equal(net.hits.filter((h) => h.url.pathname === '/oauth/revoke').length, 1);
});

test('signing out failing changes nothing', async () => {
  for (const how of ['reject', 500] as const) {
    const net = network(at('auth.test', '/oauth/revoke', () => (how === 'reject' ? how : json({}, how))));
    assert.deepEqual(await finish(net, await began(net)), { subject: DID });
  }
});

test('data holds the state only as its digest', async () => {
  const out = await began(network());
  assert.ok(!JSON.stringify(out.data).includes(out.state));
  assert.equal((out.data as { state: string }).state, createHash('sha256').update(out.state).digest('base64url'));
});

test('nothing is kept from one call to the next', async () => {
  const net = network();
  const adapter = net.adapter();
  await adapter.begin({ input: 'alice.test' });
  const first = net.hits.length;
  await adapter.begin({ input: 'alice.test' });
  assert.equal(net.hits.length, first * 2);
});

test('the plain fetch of the runtime is never used', async (t) => {
  const used: unknown[] = [];
  const net = network();
  t.mock.method(globalThis, 'fetch', async (input: unknown) => { used.push(input); throw new TypeError('no'); });
  assert.deepEqual(await finish(net, await began(net)), { subject: DID });
  assert.deepEqual(await net.adapter().begin({ input: 'nobody.test' }), GONE);
  assert.deepEqual(used, []);
});

test('the DNS fetch goes to the DNS address alone', async () => {
  const asked: string[] = [];
  const get = dnsOnly((async (input: Request) => { asked.push(String(input.url ?? input)); return new Response(); }) as typeof fetch);
  await get('https://cloudflare-dns.com/dns-query?name=a&type=TXT');
  for (const url of ['https://cloudflare-dns.com/other', 'https://evil.test/dns-query', 'http://cloudflare-dns.com/dns-query']) await assert.rejects(get(url), /not the DNS address/);
  assert.equal(asked.length, 1);
});

test('a handle answered over https alone, with a did:web document', async () => {
  const net = network(all(
    at('cloudflare-dns.com', '/', () => json({ Status: 3 })),
    at('web.test', '/.well-known/atproto-did', () => new Response(WEB)),
  ));
  net.state.sub = WEB;
  const out = await began(net, 'web.test');
  assert.deepEqual(await finish(net, out), { subject: WEB });
});

test('a server with no pushed requests', async () => {
  const { pushed_authorization_request_endpoint: _, ...plain } = serverMetadata('auth.test');
  const net = network(at('auth.test', '/.well-known/oauth-authorization-server', () => json(plain)));
  const out = await began(net);
  assert.equal(new URL(out.url).searchParams.get('state'), out.state);
  assert.deepEqual(await finish(net, out), { subject: DID });
});

test('an authorization page that is not https is noAnswer', async () => {
  const { pushed_authorization_request_endpoint: _, ...plain } = serverMetadata('auth.test');
  for (const page of ['http://localhost/authorize', 'http://127.0.0.1/authorize']) {
    assert.deepEqual(await begin(at('auth.test', '/.well-known/oauth-authorization-server', () => json({ ...plain, authorization_endpoint: page }))), NO, page);
  }
});

test('a handle that leads nowhere is notFound, whatever its own web address does', async () => {
  for (const answer of ['reject', 500, 404] as const) {
    const net = network(at('nobody.test', '/', () => (answer === 'reject' ? answer : json({}, answer))));
    assert.deepEqual(await net.adapter().begin({ input: 'nobody.test' }), GONE, String(answer));
  }
  const net = network();
  net.state.resolve = (host) => (host === 'nobody.test' ? [] : ['93.184.216.34']);
  assert.deepEqual(await net.adapter().begin({ input: 'nobody.test' }), GONE);
});

test('a lookup or a directory that fails is noAnswer', async () => {
  for (const answer of ['reject', 429, 500] as const) {
    const give = () => (answer === 'reject' ? answer : json({}, answer));
    assert.deepEqual(await begin(at('cloudflare-dns.com', '/', give)), NO, `DNS ${answer}`);
    assert.deepEqual(await begin(at('plc.directory', '/', give)), NO, `directory ${answer}`);
  }
  assert.deepEqual(await begin(at('plc.directory', '/', () => json({}, 404))), GONE);
  assert.deepEqual(await begin(at('plc.directory', '/', () => json({}, 428))), GONE);
  assert.deepEqual(await begin(at('plc.directory', '/', () => json({}, 430))), GONE);
  assert.deepEqual(await begin(at('plc.directory', '/', () => json({}, 499))), GONE);
});

test('a DNS answer that says it failed is noAnswer, and one that says there is no such name is notFound', async () => {
  for (const [body, want] of [[{ Status: 2 }, NO], [{ Status: 5 }, NO], [null, NO], [{ Status: 3 }, GONE], [{ Status: 0 }, GONE]] as const) {
    assert.deepEqual(await begin(at('cloudflare-dns.com', '/', () => json(body))), want, JSON.stringify(body));
  }
});

test('a did:web document that is not there is notFound', async () => {
  assert.deepEqual(await begin(at('web.test', '/.well-known/did.json', () => json({}, 404)), 'web.test'), GONE);
});

test('a server that is there but wrong is noAnswer', async () => {
  assert.deepEqual(await begin(at('pds.test', '/', () => json({}, 404))), NO);
  assert.deepEqual(await begin(at('auth.test', '/', () => json({}, 404))), NO);
  assert.deepEqual(await begin(at('bsky.social', '/', () => json({}, 404)), null), NO);
  assert.deepEqual(await begin(at('pds.test', '/', () => new Response(null, { status: 302, headers: { location: 'https://auth.test/' } }))), NO);
});

/** How many values a JSON value holds, itself among them. */
const values = (v: unknown): number => (typeof v === 'object' && v !== null ? 1 + Object.values(v).reduce<number>((n, x) => n + values(x), 0) : 1);
const padded = (total: number) => {
  const doc = document(DID, 'alice.test');
  return { ...doc, pad: new Array<number>(total - values(doc) - 1).fill(0) };
};

test('a document of 5,000 values is read, and one more is refused', async () => {
  assert.equal(values(padded(5_000)), 5_000);
  const give = (doc: unknown) => at('plc.directory', '/', () => json(doc));
  assert.ok('url' in (await begin(give(padded(5_000)))));
  assert.deepEqual(await begin(give(padded(5_001))), NO);
});

test('a document made to cost memory is refused quickly', async () => {
  const doc = { ...document(WEB, 'web.test'), service: new Array<object>(170_000).fill({}) };
  const start = performance.now();
  assert.deepEqual(await begin(at('web.test', '/.well-known/did.json', () => json(doc)), 'web.test'), NO);
  assert.ok(performance.now() - start < 2_000);
});

test('an aborted signal gives noAnswer, before or during', async () => {
  assert.deepEqual(await network().adapter().begin({ input: 'alice.test', signal: AbortSignal.abort() }), NO);
  for (const host of ['cloudflare-dns.com', 'plc.directory', 'pds.test']) {
    const caller = new AbortController();
    let seen: AbortSignal | undefined;
    const net = network((hit) => {
      if (hit.url.host !== host) return undefined;
      seen = hit.signal;
      setImmediate(() => caller.abort());
      return new Promise<Response>(() => {});
    });
    const start = performance.now();
    assert.deepEqual(await net.adapter().begin({ input: 'alice.test', signal: caller.signal }), NO, host);
    assert.equal(seen?.aborted, true, host);
    assert.ok(performance.now() - start < 2_000, host);
  }
});

test("finish: the caller's signal stops it, though the client takes none", async () => {
  const net = network();
  const out = await began(net);
  const before = net.hits.length;
  assert.deepEqual(await finish(net, out, { signal: AbortSignal.abort() }), NO);
  assert.equal(net.hits.length, before);
});

test('finish: a false server is failed, even when taking the token back does not answer', async () => {
  for (const how of ['answers', 'reject', 500] as const) {
    const net = network(how === 'answers' ? undefined : at('auth.test', '/oauth/revoke', () => (how === 'reject' ? how : json({}, how))));
    const out = await began(net);
    net.state.sub = OTHER;
    assert.deepEqual(await finish(net, out), FAILED, String(how));
    assert.ok(net.hits.some((h) => h.url.pathname === '/oauth/revoke'));
  }
});

test('finish: a handle lookup that fails changes nothing, since the account is known by its DID', async () => {
  for (const how of ['reject', 500] as const) {
    const net = network();
    const out = await began(net);
    net.state.override = at('cloudflare-dns.com', '/', () => (how === 'reject' ? how : json({}, how)));
    assert.deepEqual(await finish(net, out), { subject: DID }, String(how));
    const again = { ...out };
    net.state.sub = OTHER;
    assert.deepEqual(await finish(net, again), FAILED, String(how));
  }
});

test('finish: a token for an account begun at another server is failed', async () => {
  const net = network();
  net.state.sub = OTHER;
  const out = await began(net);
  assert.deepEqual(await finish(net, out), FAILED);
});

test('finish: a token endpoint or a directory that fails is noAnswer, a refusal is failed', async () => {
  for (const [what, override, want] of [
    ['token 500', at('auth.test', '/oauth/token', () => json({}, 500)), NO],
    ['token 400', at('auth.test', '/oauth/token', () => json({ error: 'invalid_grant' }, 400)), FAILED],
    ['directory 500', at('plc.directory', '/', () => json({}, 500)), NO],
    ['metadata rejects', at('auth.test', '/.well-known/', () => 'reject'), NO],
  ] as const) {
    const net = network();
    const out = await began(net);
    net.state.override = override;
    assert.deepEqual(await finish(net, out), want, what);
  }
});

test('finish: iss missing, iss wrong, and data with another iss are failed', async () => {
  const net = network();
  const out = await began(net);
  const { iss: _, ...noIss } = params(out);
  assert.deepEqual(await finish(net, out, { params: noIss }), FAILED);
  assert.deepEqual(await finish(net, out, { params: params(out, { iss: 'https://bsky.social' }) }), FAILED);
  assert.deepEqual(await finish(net, out, { data: { ...(out.data as object), iss: 'https://bsky.social' } }), FAILED);
});

test('finish: an error is canceled only for access_denied, ours, and asks no server', async () => {
  const net = network();
  const out = await began(net);
  const before = net.hits.length;
  const error = (state: string, error: string) => finish(net, out, { params: { state, error, iss: ISS } });
  assert.deepEqual(await error(out.state, 'access_denied'), { refused: 'canceled' });
  assert.deepEqual(await error(out.state, 'server_error'), FAILED);
  assert.deepEqual(await error(out.state, ''), FAILED);
  assert.deepEqual(await error('another', 'access_denied'), FAILED);
  assert.equal(net.hits.length, before);
});

test('finish: a JARM response is not handed on', async () => {
  const net = network();
  const out = await began(net);
  assert.deepEqual(await finish(net, out, { params: params(out, { response: 'x.y.z' }) }), { subject: DID });
});

test('finish: data and params of any shape are failed without asking a server', async () => {
  const net = network();
  const out = await began(net);
  const before = net.hits.length;
  const data = out.data as Record<string, unknown>;
  const without = (key: string) => Object.fromEntries(Object.entries(data).filter(([k]) => k !== key));
  const throwing = { get state(): string { throw new Error('no'); } };
  for (const bad of [without('state'), without('iss'), without('verifier'), without('authMethod'), without('dpopKey'), { ...data, dpopKey: { kty: 'junk' } }, { ...data, verifier: 7 }, { ...data, iss: 7 }, { ...data, iss: [ISS] }, { ...data, authMethod: 'none' }, { ...data, authMethod: null }, throwing]) {
    assert.deepEqual(await net.adapter().finish({ params: params(out), data: bad }), FAILED, JSON.stringify(Object.keys(bad)));
  }
  for (const bad of [null, {}, { state: 7 }, { state: ['a'] }, JSON.parse('{"__proto__":{"state":"x"}}')]) {
    assert.deepEqual(await net.adapter().finish({ params: bad as Record<string, string>, data }), FAILED, JSON.stringify(bad));
  }
  assert.equal(net.hits.length, before);
});

/** Everything said on any console method. */
function said(t: TestContext) {
  const lines: unknown[][] = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir'] as const) t.mock.method(console, method, (...a: unknown[]) => { lines.push(a); });
  return lines;
}

test('only the class of what was thrown is logged, and nothing when a server did not answer', async (t) => {
  const lines = said(t);
  const net = network();
  await net.adapter().begin({ input: 'nobody.test' });
  assert.deepEqual(lines, [['connect: atproto', 'OAuthResolverError']]);
  lines.length = 0;

  const out = await began(net);
  net.state.sub = OTHER;
  await finish(net, out);
  await finish(net, out, { params: params(out, { iss: 'https://secret.test' }) });
  await finish(net, out, { data: { ...(out.data as object), dpopKey: { kty: 'secret' } } });
  await finish(net, out, { data: { get state(): string { throw 'secret'; } } });
  assert.equal(lines.length, 4);
  for (const line of lines) {
    assert.equal(line[0], 'connect: atproto');
    assert.match(String(line[1]), /^(\w*Error|string)$/);
    assert.equal(line.length, 2);
  }
  lines.length = 0;

  net.state.override = () => 'reject';
  assert.deepEqual(await net.adapter().begin({ input: 'alice.test' }), NO);
  assert.deepEqual(await finish(net, out), NO);
  assert.deepEqual(lines, []);
});

test("a handle's own web address is fetched guarded: a host at a private address is never reached", async () => {
  const net = network();
  net.state.resolve = (host) => (host === 'nobody.test' ? ['10.0.0.1'] : ['93.184.216.34']);
  assert.deepEqual(await net.adapter().begin({ input: 'nobody.test' }), GONE);
  assert.deepEqual(net.hits.filter((h) => h.url.host === 'nobody.test'), []);
});
