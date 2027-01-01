/**
 * Acceptance for Task 3 of docs/plans/2027-01-01-connected-accounts-plan.md, cases 5 to 10: atproto's adapter over a stand-in
 * network, handed in as `fetch` and `resolve`. The stand-in holds the handle alice.test (a DNS TXT record at the DoH address), DID
 * documents at plc.directory, their servers, and the servers' authorization servers, each with a pushed-request endpoint and a
 * token endpoint that first answer use_dpop_nonce. bsky.social is an authorization server there too.
 *
 * Not decided by the Spec, so not asserted: which refusal a guarded address gives (case 10), what a failing plc.directory or DNS
 * answer gives, what `signal` does, whether the session is revoked, and what is logged.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atprotoProvider } from './atproto.ts';
import type { Provider } from './provider.ts';

const SITE = 'https://board.test';
const CLIENT_ID = 'https://board.test/oauth-client-metadata.json';
const PUBLIC = '93.184.216.34';
const did = (letter: string) => `did:plc:${letter.repeat(24)}`;
const ALICE = did('a');
/** Bsky's own: the account signed in when no handle is given. */
const BOB = did('b');
/** An account whose server is led by another authorization server. */
const MALLORY = did('m');
/** An account whose document names another handle. */
const CAROL = did('c');

const ACCOUNTS: Record<string, { handle: string; pds: string }> = {
  [ALICE]: { handle: 'alice.test', pds: 'pds.test' },
  [BOB]: { handle: 'bob.test', pds: 'pds.bsky.test' },
  [MALLORY]: { handle: 'mallory.test', pds: 'pds2.test' },
  [CAROL]: { handle: 'someoneelse.test', pds: 'pds.test' },
};
/** Each server and its authorization server. */
const SERVERS: Record<string, string> = { 'pds.test': 'auth.test', 'pds.bsky.test': 'bsky.social', 'pds2.test': 'auth2.test' };
const HANDLES: Record<string, string> = { 'alice.test': ALICE, 'liar.test': CAROL };

interface Hit { method: string; url: URL; body: string }
type Override = (hit: Hit) => Response | 'reject' | undefined;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const claimsOf = (proof: string | null): { nonce?: string } => JSON.parse(Buffer.from(proof?.split('.')[1] ?? '', 'base64url').toString() || '{}');

function network(o: { override?: Override; sub?: string } = {}) {
  const hits: Hit[] = [];
  /** The pushed requests that were taken. */
  const pushed: Record<string, string>[] = [];
  let requests = 0;
  const state = { override: o.override, sub: o.sub };

  const serverMetadata = (as: string) => ({
    issuer: `https://${as}`,
    authorization_endpoint: `https://${as}/oauth/authorize`,
    token_endpoint: `https://${as}/oauth/token`,
    pushed_authorization_request_endpoint: `https://${as}/oauth/par`,
    revocation_endpoint: `https://${as}/oauth/revoke`,
    require_pushed_authorization_requests: true,
    scopes_supported: ['atproto'],
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
    token_endpoint_auth_signing_alg_values_supported: ['ES256'],
    authorization_response_iss_parameter_supported: true,
    dpop_signing_alg_values_supported: ['ES256'],
    client_id_metadata_document_supported: true,
    protected_resources: Object.entries(SERVERS).filter(([, a]) => a === as).map(([pds]) => `https://${pds}`),
  });

  const route = async (request: Request, hit: Hit): Promise<Response> => {
    const { host, pathname, searchParams } = hit.url;
    const missing = () => json({ error: 'not_found' }, 404);
    if (host === 'cloudflare-dns.com') {
      const name = (searchParams.get('name') ?? '').replace(/\.$/, '');
      const found = name.startsWith('_atproto.') ? HANDLES[name.slice('_atproto.'.length)] : undefined;
      return new Response(JSON.stringify({
        Status: found ? 0 : 3,
        Question: [{ name: `${name}.`, type: 16 }],
        ...(found ? { Answer: [{ name: `${name}.`, type: 16, TTL: 60, data: `"did=${found}"` }] } : {}),
      }), { headers: { 'content-type': 'application/dns-json' } });
    }
    if (host === 'plc.directory') {
      const id = decodeURIComponent(pathname.slice(1));
      const account = ACCOUNTS[id];
      if (!account) return missing();
      return new Response(JSON.stringify({
        '@context': ['https://www.w3.org/ns/did/v1'],
        id,
        alsoKnownAs: [`at://${account.handle}`],
        service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: `https://${account.pds}` }],
      }), { headers: { 'content-type': 'application/did+ld+json' } });
    }
    const behind = SERVERS[host];
    if (behind !== undefined) {
      if (pathname === '/.well-known/oauth-protected-resource') return json({ resource: `https://${host}`, authorization_servers: [`https://${behind}`] });
      return missing();
    }
    if (!Object.values(SERVERS).includes(host)) return missing();
    if (pathname === '/.well-known/oauth-authorization-server') return json(serverMetadata(host));
    if (pathname === '/oauth/par' || pathname === '/oauth/token') {
      if (!claimsOf(request.headers.get('dpop')).nonce) return json({ error: 'use_dpop_nonce' }, 400, { 'dpop-nonce': 'nonce-1' });
      const form = (request.headers.get('content-type') ?? '').includes('json')
        ? JSON.parse(hit.body) as Record<string, string>
        : Object.fromEntries(new URLSearchParams(hit.body));
      if (pathname === '/oauth/par') {
        pushed.push(form);
        return json({ request_uri: `urn:ietf:params:oauth:request_uri:${++requests}`, expires_in: 60 }, 201, { 'dpop-nonce': 'nonce-1' });
      }
      return json({
        access_token: 'an-access-token', token_type: 'DPoP', expires_in: 300, scope: 'atproto',
        sub: state.sub ?? (host === 'bsky.social' ? BOB : ALICE),
      }, 200, { 'dpop-nonce': 'nonce-1' });
    }
    if (pathname === '/oauth/revoke') return json({});
    return missing();
  };

  const fetch = (async (input: Parameters<typeof globalThis.fetch>[0], init?: Parameters<typeof globalThis.fetch>[1]) => {
    const request = new Request(input, init);
    const hit: Hit = { method: request.method, url: new URL(request.url), body: await request.text() };
    hits.push(hit);
    const other = state.override?.(hit);
    if (other === 'reject') throw new TypeError('the connection was refused');
    return other ?? route(request, hit);
  }) as typeof globalThis.fetch;

  const resolve = async (_host: string): Promise<readonly string[]> => [PUBLIC];
  /** A new adapter on this network. */
  const adapter = (more: { resolve?: (host: string) => Promise<readonly string[]> } = {}): Provider =>
    atprotoProvider({ site: SITE, name: 'Test Board', fetch, resolve: more.resolve ?? resolve });
  return { hits, pushed, state, adapter };
}

type Began = { url: string; state: string; data: unknown };
async function began(provider: Provider, input: string | null): Promise<Began> {
  const out = await provider.begin({ input });
  assert.ok('url' in out, JSON.stringify(out));
  return out;
}
/** What the database gives back of `data`. */
const stored = (data: unknown): unknown => JSON.parse(JSON.stringify(data));
const back = (b: Began, iss: string, more: Record<string, string> = {}) => ({ params: { state: b.state, code: 'a-code', iss, ...more }, data: stored(b.data) });

/** `data` without the keys a JSON round trip drops for being undefined; anything that is not a plain object or list is left as it is. */
function defined(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(defined);
  if (typeof value !== 'object' || value === null || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, defined(v)]));
}

test("5. Begin with a handle: the authorization server's page, a pushed request, and data that survives JSON", async () => {
  const net = network();
  const out = await began(net.adapter(), 'alice.test');
  const url = new URL(out.url);
  assert.equal(`${url.origin}${url.pathname}`, 'https://auth.test/oauth/authorize');
  assert.equal(url.searchParams.get('client_id'), CLIENT_ID);
  assert.equal(url.searchParams.get('request_uri'), 'urn:ietf:params:oauth:request_uri:1');
  assert.equal(net.pushed.length, 1);
  const request = net.pushed[0]!;
  assert.equal(request.scope, 'atproto');
  assert.equal(request.redirect_uri, 'https://board.test/connect');
  assert.equal(request.login_hint, 'alice.test');
  assert.equal(request.code_challenge_method, 'S256');
  assert.equal(request.state, out.state);
  assert.deepEqual(stored(out.data), defined(out.data));
});

test('6. Finish: a second adapter that never saw the first answers her DID', async () => {
  const net = network();
  const out = await began(net.adapter(), 'alice.test');
  assert.deepEqual(await net.adapter().finish(back(out, 'https://auth.test')), { subject: ALICE });
});

test('7. No handle: it starts at bsky.social with no hint, and answers the DID that leads back there', async () => {
  const net = network();
  const out = await began(net.adapter(), null);
  assert.equal(new URL(out.url).origin, 'https://bsky.social');
  assert.equal(net.pushed.length, 1);
  assert.equal(net.pushed[0]!.login_hint, undefined);
  assert.deepEqual(await net.adapter().finish(back(out, 'https://bsky.social')), { subject: BOB });
});

test('8. A false server: a token for an account another server leads is failed', async () => {
  const net = network();
  const first = await began(net.adapter(), 'alice.test');
  assert.deepEqual(await net.adapter().finish(back(first, 'https://auth.test')), { subject: ALICE });
  const second = await began(net.adapter(), 'alice.test');
  net.state.sub = MALLORY;
  assert.deepEqual(await net.adapter().finish(back(second, 'https://auth.test')), { refused: 'failed' });
});

test('8. A false server: an iss that is not the one begun with is failed', async () => {
  const net = network();
  const first = await began(net.adapter(), 'alice.test');
  assert.deepEqual(await net.adapter().finish(back(first, 'https://auth.test')), { subject: ALICE });
  const second = await began(net.adapter(), 'alice.test');
  assert.deepEqual(await net.adapter().finish(back(second, 'https://bsky.social')), { refused: 'failed' });
});

test('9. Begin: a handle with no DID, or whose document does not name it, is notFound', async () => {
  for (const handle of ['nobody.test', 'liar.test']) {
    assert.deepEqual(await network().adapter().begin({ input: handle }), { refused: 'notFound' }, handle);
  }
});

test('9. Begin: a server that answers 500 or rejects is noAnswer', async () => {
  const broken: [string, string | null, (hit: Hit) => boolean][] = [
    ["her server", 'alice.test', (h) => h.url.host === 'pds.test'],
    ['her authorization server', 'alice.test', (h) => h.url.host === 'auth.test'],
    ['its pushed requests', 'alice.test', (h) => h.url.host === 'auth.test' && h.url.pathname === '/oauth/par'],
    ['bsky.social', null, (h) => h.url.host === 'bsky.social'],
  ];
  for (const [what, input, at] of broken) {
    for (const how of ['500', 'reject'] as const) {
      const net = network({ override: (hit) => (!at(hit) ? undefined : how === 'reject' ? 'reject' : json({ error: 'server_error' }, 500)) });
      assert.deepEqual(await net.adapter().begin({ input }), { refused: 'noAnswer' }, `${what}: ${how}`);
    }
  }
});

test('9. Finish: access_denied is canceled', async () => {
  const net = network();
  const out = await began(net.adapter(), 'alice.test');
  const params = { error: 'access_denied', state: out.state, iss: 'https://auth.test' };
  assert.deepEqual(await net.adapter().finish({ params, data: stored(out.data) }), { refused: 'canceled' });
});

test('9. Finish: a wrong or missing state, a missing code, and data that is not ours are failed', async () => {
  const net = network();
  const good = await began(net.adapter(), 'alice.test');
  const { params, data } = back(good, 'https://auth.test');
  const { state: _state, ...noState } = params;
  const { code: _code, ...noCode } = params;
  const cases: [string, Record<string, string>, unknown][] = [
    ['a wrong state', { ...params, state: 'not-the-state' }, data],
    ['no state', noState, data],
    ['no code', noCode, data],
    ['data null', params, null],
    ['data empty', params, {}],
    ['data a string', params, 'junk'],
    ['data a number', params, 42],
    ['data a list', params, []],
  ];
  for (const [what, given, kept] of cases) {
    assert.deepEqual(await net.adapter().finish({ params: given, data: kept }), { refused: 'failed' }, what);
  }
});

test('9. Finish: a token endpoint that rejects is noAnswer', async () => {
  const net = network();
  const out = await began(net.adapter(), 'alice.test');
  net.state.override = (hit) => (hit.url.pathname === '/oauth/token' ? 'reject' : undefined);
  assert.deepEqual(await net.adapter().finish(back(out, 'https://auth.test')), { refused: 'noAnswer' });
});

test("10. Guarded: her server on a private address is refused and never fetched", async () => {
  const open = network();
  await began(open.adapter(), 'alice.test');
  assert.ok(open.hits.some((h) => h.url.host === 'pds.test'), 'a good begin reads her server');

  const net = network();
  const resolve = async (host: string) => (host === 'pds.test' ? ['10.0.0.1'] : [PUBLIC]);
  const out = await net.adapter({ resolve }).begin({ input: 'alice.test' });
  assert.ok('refused' in out, JSON.stringify(out));
  assert.deepEqual(net.hits.filter((h) => h.url.host === 'pds.test').map((h) => h.url.href), []);
});
