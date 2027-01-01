/**
 * atproto's adapter (design §3), over the official client, which checks that the server answering is the one the account
 * names. Each call makes a client of its own, so nothing is kept between requests but `data`. The client wraps what goes
 * wrong, so a server that did not answer is told from a refusal by what this file's own fetches saw.
 */
import { createHash } from 'node:crypto';
import { AtprotoDohHandleResolver } from '@atproto-labs/handle-resolver';
import { JoseKey } from '@atproto/jwk-jose';
import { OAuthClient, type OAuthClientOptions } from '@atproto/oauth-client';
import { clientMetadata } from '../../../engine/rules/providers.ts';
import { answered, bounded, DOH, guardedFetch } from './guarded-fetch.ts';
import type { Provider } from './provider.ts';

/** Where a sign-in with no handle starts. */
const ENTRYWAY = 'https://bsky.social';
/**
 * The client checks answers with zod 3, which makes an error for every bad value (GHSA-mrhx-c7xc-m3w5): a document
 * within the size limit could cost gigabytes. Honest ones hold a few dozen values.
 */
const MOST_VALUES = 5_000;

type Stored = OAuthClientOptions['stateStore'];
type Kept = NonNullable<Awaited<ReturnType<Stored['get']>>>;
type Session = NonNullable<Awaited<ReturnType<OAuthClientOptions['sessionStore']['get']>>>;
/** `data`: the state as its digest alone, and the one-time key as a JWK. */
interface Data {
  state: string;
  iss: string;
  verifier: string;
  dpopKey: Record<string, unknown>;
  authMethod: Kept['authMethod'];
}

const digest = (text: string) => createHash('sha256').update(text).digest('base64url');

function ours(data: unknown, state: string): data is Data {
  const d = data as Partial<Data> | null;
  return d?.state === digest(state) && typeof d.iss === 'string' && typeof d.verifier === 'string' && typeof d.authMethod?.method === 'string';
}

/** The plain fetch, for the DNS address alone. */
export function dnsOnly(fetch: typeof globalThis.fetch): typeof globalThis.fetch {
  const get = bounded(fetch);
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (`${url.origin}${url.pathname}` !== DOH) throw new TypeError('not the DNS address');
    return get(input, init);
  };
}

/** Throws for an answer of too many values. What is not JSON passes. */
function counted(text: string): void {
  let values = 0;
  try {
    JSON.parse(text, (_, value: unknown) => {
      if (++values > MOST_VALUES) throw new RangeError('the answer holds too many values');
      return value;
    });
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
  }
}

/** Nothing of what was thrown but its class: its message may name a handle, an account or an address. */
const note = (e: unknown) => console.warn('connect: atproto', e instanceof Error ? e.constructor.name : typeof e);

export function atprotoProvider(options: {
  site: string;
  name: string;
  fetch: typeof globalThis.fetch;
  resolve: (host: string) => Promise<readonly string[]>;
}): Provider {
  const metadata = clientMetadata(options.site, options.name) as OAuthClientOptions['clientMetadata'];
  const web = guardedFetch(options);
  const dns = dnsOnly(options.fetch);

  /** One call's client, and what its fetches saw. `handles`: whether a handle's lookup decides anything, as in `begin`. */
  function call(caller: AbortSignal | undefined, handles: boolean, stateStore: Stored) {
    /** `down`: something did not answer. `reached`: past the account's name and document, to a server. */
    const saw = { down: false, reached: false };
    const watched = (send: typeof globalThis.fetch, lookup: boolean): typeof globalThis.fetch => async (input, init) => {
      const request = new Request(input, init);
      const { hostname, pathname } = new URL(request.url);
      // A handle's own web address: most handles live in DNS alone, so no answer there means nothing.
      const own = pathname === '/.well-known/atproto-did';
      // Taking a token back, which says nothing about how the sign-in went.
      const revoking = new URLSearchParams(await request.clone().text()).has('token');
      const counts = !own && !revoking && (handles || !lookup);
      if (!lookup && !own && hostname !== 'plc.directory' && !pathname.endsWith('/did.json')) saw.reached = true;
      try {
        const response = await send(request, { signal: caller ? AbortSignal.any([caller, request.signal]) : request.signal });
        if (counts && (response.status >= 500 || response.status === 429 || (lookup && !response.ok))) saw.down = true;
        const text = await response.clone().text();
        counted(text);
        // The client reads a lookup that failed as a handle with no account.
        if (counts && lookup && !answered(JSON.parse(text).Status)) saw.down = true;
        return response;
      } catch (e) {
        if (counts) saw.down = true;
        throw e;
      }
    };
    const fetch = watched(web, false);
    const sessions = new Map<string, Session>();
    const client = new OAuthClient({
      clientMetadata: metadata,
      responseMode: 'query',
      fetch,
      safeFetch: fetch,
      handleResolver: new AtprotoDohHandleResolver({ dohEndpoint: DOH, fetch: watched(dns, true), safeFetch: fetch }),
      allowHttp: false,
      runtimeImplementation: {
        createKey: (algs) => JoseKey.generate(algs),
        getRandomValues: (length) => crypto.getRandomValues(new Uint8Array(length)),
        digest: async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      },
      stateStore,
      sessionStore: {
        get: (sub) => sessions.get(sub),
        set: (sub, session) => void sessions.set(sub, session),
        del: (sub) => void sessions.delete(sub),
      },
    });
    return { client, saw };
  }

  return {
    async begin({ input, signal }) {
      let kept: { state: string; value: Kept } | undefined;
      const { client, saw } = call(signal, true, { get: () => undefined, set: (state, value) => void (kept = { state, value }), del: () => {} });
      try {
        const url = await client.authorize(input ?? ENTRYWAY, { signal });
        if (url.protocol !== 'https:') throw new TypeError('the authorization page is not https');
        const { state, value } = kept!;
        const { iss, verifier, dpopKey, authMethod } = value;
        const data: Data = { state: digest(state), iss, verifier, dpopKey: JSON.parse(JSON.stringify(dpopKey.privateJwk)), authMethod };
        return { url: url.href, state, data };
      } catch (e) {
        if (!saw.down) note(e);
        return { refused: saw.down || saw.reached || signal?.aborted ? 'noAnswer' : 'notFound' };
      }
    },

    async finish({ params, data, signal }) {
      let saw = { down: false };
      try {
        const { state, error } = params;
        if (typeof state !== 'string' || !ours(data, state)) return { refused: 'failed' };
        if (error !== undefined) return { refused: error === 'access_denied' ? 'canceled' : 'failed' };
        const { iss, verifier, authMethod } = data;
        const dpopKey = await JoseKey.fromJWK(data.dpopKey);
        const made = call(signal, false, { get: () => ({ iss, verifier, authMethod, dpopKey }), set: () => {}, del: () => {} });
        saw = made.saw;
        // Named one by one: a `response` would turn on a mode we do not use.
        const given = new URLSearchParams();
        for (const key of ['state', 'code', 'iss']) {
          const value = params[key];
          if (typeof value === 'string') given.set(key, value);
        }
        const { session } = await made.client.callback(given);
        await session.signOut().catch(() => {});
        return { subject: session.did };
      } catch (e) {
        if (!saw.down) note(e);
        return { refused: saw.down ? 'noAnswer' : 'failed' };
      }
    },
  };
}
