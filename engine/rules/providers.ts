/**
 * The providers a player can connect, as rules (docs/plans/2027-01-01-connected-accounts-plan.md, Task 1): their words,
 * what a player typed as the atproto client takes it, the public file an atproto app is known by, and what is wrong with
 * an instance's list of them.
 */
export type ProviderKey = 'atproto' | 'discord';

/** `label` follows "Continue with" on the button; `name` is the word in a sentence. */
export const PROVIDERS: Readonly<Record<ProviderKey, { label: string; name: string }>> = Object.freeze({
  atproto: Object.freeze({ label: 'Bluesky / atproto', name: 'Bluesky' }),
  discord: Object.freeze({ label: 'Discord', name: 'Discord' }),
});

export const CONNECT_PATH = '/connect';
export const CLIENT_METADATA_PATH = '/oauth-client-metadata.json';

/* Zero-width and direction marks, which come along with a pasted handle and cannot be seen. */
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
/* Last labels that name no public host, so nothing typed sends a lookup inward. */
const RESERVED = new Set(['local', 'localhost', 'internal', 'arpa', 'onion', 'invalid', 'example', 'alt']);

/* One rule for a handle, a did:web's host and an address's. A last label that begins with a digit refuses an IP address. */
function isHost(host: string): boolean {
  const last = host.slice(host.lastIndexOf('.') + 1);
  return host.length <= 253 && HOST.test(host) && !/^\d/.test(last) && !RESERVED.has(last);
}

/* A handle or a DID. A did:web with a port or a path is no host, so it is refused. */
function identityOf(x: string): string | null {
  if (x.startsWith('did:')) return /^did:plc:[a-z2-7]{24}$/.test(x) || (x.startsWith('did:web:') && isHost(x.slice(8))) ? x : null;
  return isHost(x) ? x : null;
}

/** What a player typed, as the atproto client takes it: a handle, a DID or a server's origin; null for none of them. */
export function handleOf(typed: string): string | null {
  const text = typed.replace(INVISIBLE, '').trim().toLowerCase().replace(/^@/, '');
  if (text.startsWith('at://')) return identityOf(text.slice(5).split('/')[0]!);
  if (!text.startsWith('https://')) return identityOf(text);
  if (!URL.canParse(text)) return null;
  const url = new URL(text);
  if (url.username || url.password || url.port || !isHost(url.hostname)) return null;
  /* A Bluesky profile's address names a person; any other address names their server. */
  const profile = url.hostname === 'bsky.app' ? /^\/profile\/([^/]+)/.exec(url.pathname) : null;
  return profile ? identityOf(profile[1]!) : url.origin;
}

/** The public file an atproto app is known by. It throws for a site that is not an https origin, since the file would be wrong. */
export function clientMetadata(site: string, name: string) {
  const url = URL.canParse(site) ? new URL(site) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`a site is an https origin with no port or path, such as https://board.test, and ${JSON.stringify(site)} is not one`);
  }
  return {
    client_id: `${url.origin}${CLIENT_METADATA_PATH}`,
    client_name: name,
    client_uri: url.origin,
    redirect_uris: [`${url.origin}${CONNECT_PATH}`],
    scope: 'atproto',
    grant_types: ['authorization_code'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    application_type: 'web',
    dpop_bound_access_tokens: true,
  };
}

/** Problems with an instance's list of providers, each a sentence; none when whole, and when it names none. */
export function providersProblems(given: unknown): string[] {
  if (given === undefined) return [];
  if (!Array.isArray(given)) return ['providers is not a list of provider keys'];
  const keys = Object.keys(PROVIDERS);
  const unknown = [...new Set(given.filter((k) => !keys.includes(k)))];
  const twice = [...new Set(given.filter((k, i) => keys.includes(k) && given.indexOf(k) !== i))];
  return [
    ...unknown.map((k) => `${JSON.stringify(k)} is not a provider; a provider is ${keys.join(' or ')}`),
    ...twice.map((k) => `provider "${k}" is listed twice`),
  ];
}
