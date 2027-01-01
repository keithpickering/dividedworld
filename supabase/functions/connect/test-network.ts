/**
 * atproto's stand-in network for atproto.test.ts, handed in as `fetch` and `resolve`: a handle's DNS record, DID documents, a
 * server and the authorization servers, which first answer use_dpop_nonce. A smaller cousin of the one in
 * atproto.acceptance.test.ts, which may not be imported. Not a test itself: the build's test glob takes `*.test.ts`.
 */
import { atprotoProvider } from './atproto.ts';

export const DID = `did:plc:${'a'.repeat(24)}`;
export const OTHER = `did:plc:${'m'.repeat(24)}`;
export const WEB = 'did:web:web.test';
const PUBLIC = '93.184.216.34';

export interface Hit { method: string; url: URL; body: string; signal: AbortSignal }
export type Override = (hit: Hit) => Response | Promise<Response> | 'reject' | undefined;

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

export const document = (id: string, handle: string, pds = 'pds.test') => ({
  '@context': ['https://www.w3.org/ns/did/v1'],
  id,
  alsoKnownAs: [`at://${handle}`],
  service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: `https://${pds}` }],
});

export const serverMetadata = (as: string) => ({
  issuer: `https://${as}`,
  authorization_endpoint: `https://${as}/oauth/authorize`,
  token_endpoint: `https://${as}/oauth/token`,
  pushed_authorization_request_endpoint: `https://${as}/oauth/par`,
  revocation_endpoint: `https://${as}/oauth/revoke`,
  scopes_supported: ['atproto'],
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
  token_endpoint_auth_signing_alg_values_supported: ['ES256'],
  authorization_response_iss_parameter_supported: true,
  dpop_signing_alg_values_supported: ['ES256'],
  client_id_metadata_document_supported: true,
});

const DOCUMENTS: Record<string, unknown> = { [DID]: document(DID, 'alice.test'), [OTHER]: document(OTHER, 'mallory.test', 'pds2.test') };
const SERVERS: Record<string, string> = { 'pds.test': 'auth.test', 'pds2.test': 'auth2.test' };
const HANDLES: Record<string, string> = { 'alice.test': DID, 'web.test': WEB };

export function network(override?: Override) {
  const hits: Hit[] = [];
  const state = { override, sub: DID, resolve: (_host: string): readonly string[] => [PUBLIC] };

  const route = (request: Request, { url: { host, pathname, searchParams }, body }: Hit): Response => {
    const missing = () => json({ error: 'not_found' }, 404);
    if (host === 'cloudflare-dns.com') {
      const name = searchParams.get('name') ?? '';
      const found = HANDLES[name.replace('_atproto.', '')];
      return json({ Status: found ? 0 : 3, Answer: found ? [{ name, type: 16, TTL: 60, data: `"did=${found}"` }] : [] });
    }
    if (host === 'plc.directory') {
      const found = DOCUMENTS[decodeURIComponent(pathname.slice(1))];
      return found ? json(found) : missing();
    }
    if (host === 'web.test') return pathname === '/.well-known/did.json' ? json(document(WEB, 'web.test')) : missing();
    const behind = SERVERS[host];
    if (behind) return pathname === '/.well-known/oauth-protected-resource' ? json({ resource: `https://${host}`, authorization_servers: [`https://${behind}`] }) : missing();
    if (host !== 'bsky.social' && !Object.values(SERVERS).includes(host)) return missing();
    if (pathname === '/.well-known/oauth-authorization-server') return json(serverMetadata(host));
    if (pathname === '/oauth/revoke') return json({});
    if (pathname !== '/oauth/par' && pathname !== '/oauth/token') return missing();
    const proof = JSON.parse(Buffer.from(request.headers.get('dpop')?.split('.')[1] ?? '', 'base64url').toString()) as { nonce?: string };
    if (!proof.nonce) return json({ error: 'use_dpop_nonce' }, 400, { 'dpop-nonce': 'nonce-1' });
    if (pathname === '/oauth/par') return json({ request_uri: 'urn:ietf:params:oauth:request_uri:1', expires_in: 60 }, 201);
    if (!new URLSearchParams(body).get('code_verifier')) return json({ error: 'invalid_grant' }, 400);
    return json({ access_token: 'an-access-token', token_type: 'DPoP', expires_in: 300, scope: 'atproto', sub: state.sub });
  };

  const fetch = (async (input: Parameters<typeof globalThis.fetch>[0], init?: Parameters<typeof globalThis.fetch>[1]) => {
    const request = new Request(input, init);
    const hit: Hit = { method: request.method, url: new URL(request.url), body: await request.text(), signal: init?.signal ?? request.signal };
    hits.push(hit);
    const other = state.override?.(hit);
    if (other === 'reject') throw new TypeError('the connection was refused');
    const response = await (other ?? route(request, hit));
    if (response.status >= 300 && response.status < 400 && request.redirect === 'error') throw new TypeError('redirected');
    return response;
  }) as typeof globalThis.fetch;

  const adapter = () => atprotoProvider({ site: 'https://board.test', name: 'Test Board', fetch, resolve: async (host) => state.resolve(host) });
  return { hits, state, adapter };
}
