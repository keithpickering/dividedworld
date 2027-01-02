/**
 * The web client's trips to a provider against the real `connect` core, so that the two cannot drift: a fetch that gives
 * /functions/v1/connect to runConnect over fakes, and answers Auth's /user for the session it installs.
 */
import { describe, expect, it } from 'vitest';
import { runConnect, type ConnectDeps } from '../../../supabase/functions/connect/core.ts';
import type { Provider } from '../../../supabase/functions/connect/provider.ts';
import { createSupabaseApi } from './supabase.ts';
import { fallbackSettings } from './settings.ts';

const B64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const USER = { id: 'u-1', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const JWT = `${B64({ alg: 'HS256', typ: 'JWT' })}.${B64({ sub: USER.id, aud: 'authenticated', role: 'authenticated', exp: 4102444800 })}.sig`;
const SESSION = { access_token: JWT, refresh_token: 'refresh-1', expires_in: 3600, user: USER };

interface World {
  counted?: boolean;
  /** What connection_login answers. */
  known?: boolean;
  barred?: boolean;
  lit?: boolean;
  session?: boolean;
  refuses?: 'canceled';
  outcome?: 'connected' | 'held';
}

async function world(o: World = {}) {
  let attempt: Record<string, unknown> | null = null;
  let randoms = 0;
  const adapter: Provider = {
    begin: async () => ({ url: 'https://provider.test/authorize', state: 's', data: 'd' }),
    finish: async () => (o.refuses ? { refused: o.refuses } : { subject: '42' }),
  };
  const deps: ConnectDeps = {
    lit: o.lit ?? true,
    providers: ['atproto', 'discord'],
    adapters: { atproto: adapter, discord: adapter },
    auth: { sessionFor: async () => (o.barred ? { refused: 'barred' } : { session: SESSION }) },
    service: {
      rpc: async <T,>(fn: string, args: Record<string, unknown>) => {
        if (fn === 'begin_connection') attempt = { provider: args['provider'], purpose: args['purpose'], account: args['account'], data: args['data'] };
        const answers: Record<string, unknown> = {
          connection_counted: o.counted ?? true,
          take_connection: attempt,
          connection_login: o.known ? { login: USER.id, email: 'a@b.c' } : null,
          connect_account: o.outcome ?? 'connected',
          claim_connection: { provider: 'discord', outcome: o.outcome ?? 'connected' },
        };
        return (answers[fn] ?? null) as T;
      },
    },
    player: (token) => ({ rpc: async <T,>(fn: string) => (fn === 'whoami' ? (token === JWT ? USER.id : null) : {}) as T }),
    clock: { now: () => 0, sleep: async () => {} },
    secret: 'a-secret',
    random: () => `random-${++randoms}`,
  };
  const posted: unknown[] = [];
  const fetchFake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input as string, init);
    const { pathname } = new URL(req.url);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (pathname === '/auth/v1/user') return json(USER);
    if (pathname !== '/functions/v1/connect') return json(null);
    const body: unknown = JSON.parse(await req.text());
    posted.push(body);
    const bearer = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const out = await runConnect(deps, body, bearer || null);
    return json(out.body, out.status);
  }) as typeof fetch;
  localStorage.clear();
  const api = createSupabaseApi({ url: 'https://proj.supabase.co', publishableKey: 'sb_publishable_test0123456789', settingsFallback: fallbackSettings, fetch: fetchFake, wait: async () => {} });
  /* Signed in as a code's sign-in leaves the client: the session is installed by a trip that signs in. */
  if (o.session) {
    const known = o.known;
    o.known = true;
    const begun = await api.beginProvider('discord', { purpose: 'sign-in' });
    if (!begun.ok) throw new Error(begun.error);
    await api.finishProvider(begun.value.hold, { state: 's' });
    o.known = known;
    posted.length = 0;
  }
  const signedIn = async () => (await api.session()).signedIn;
  /** Begins a trip and finishes it. */
  const trip = async (purpose: 'sign-in' | 'connect' = 'sign-in') => {
    const begun = await api.beginProvider('discord', { purpose });
    if (!begun.ok) throw new Error(begun.error);
    return api.finishProvider(begun.value.hold, { state: 's', code: 'c' });
  };
  return { api, trip, posted, signedIn };
}

describe("the client's trips to a provider, against the function", () => {
  it('begins with the address to go to and the hold to keep, with a handle where one was typed', async () => {
    const w = await world();
    expect(await w.api.beginProvider('atproto', { purpose: 'sign-in', handle: '@Alice.Bsky.Social' })).toEqual({ ok: true, value: { url: 'https://provider.test/authorize', hold: 'random-1' } });
    expect(await w.api.beginProvider('atproto', { purpose: 'sign-in', handle: 'name' })).toEqual({ ok: false, error: 'Type your whole handle, such as name.bsky.social.', field: 'handle' });
    expect(w.posted[0]).toEqual({ action: 'begin', provider: 'atproto', purpose: 'sign-in', handle: '@Alice.Bsky.Social' });
  });

  it('installs the session of a connected subject', async () => {
    const w = await world({ known: true });
    expect(await w.trip()).toEqual({ ok: true, value: { account: true } });
    expect(await w.signedIn()).toBe(true);
  });

  it('gives the claim of a subject nobody holds, and signs nothing in', async () => {
    const w = await world();
    expect(await w.trip()).toEqual({ ok: true, value: { unknown: { provider: 'discord', claim: 'random-2' } } });
    expect(await w.signedIn()).toBe(false);
  });

  it('connects from Settings, claims, and disconnects, as the signed-in player', async () => {
    const w = await world({ session: true });
    expect(await w.trip('connect')).toEqual({ ok: true, value: { connected: 'discord' } });
    expect(await w.api.claimProvider('a-claim', USER.id)).toEqual({ ok: true, value: { connected: 'discord' } });
    expect(await w.api.disconnectProvider('discord')).toEqual({ ok: true, value: { disconnected: 'discord' } });
  });

  it("answers a barred login with the sign-in's barred value", async () => {
    const w = await world({ known: true, barred: true });
    expect(await w.trip()).toEqual({ ok: true, value: { account: false, barred: { until: undefined } } });
    expect(await w.signedIn()).toBe(false);
  });

  it("says the function's own words for each refusal", async () => {
    const refusal = (error: string) => ({ ok: false, error });
    expect(await (await world({ refuses: 'canceled' })).trip()).toEqual(refusal('Signing in with Discord was canceled.'));
    expect(await (await world({ session: true, outcome: 'held' })).trip('connect')).toEqual(refusal('That Discord account is already connected to another account here.'));
    const signedOut = await world();
    expect(await signedOut.api.beginProvider('discord', { purpose: 'connect' })).toEqual(refusal('Sign in first.'));
    expect(await signedOut.api.claimProvider('a-claim', USER.id)).toEqual(refusal('Sign in first.'));
    expect(await signedOut.api.disconnectProvider('discord')).toEqual(refusal('Sign in first.'));
    expect(await (await world({ counted: false })).api.beginProvider('discord', { purpose: 'sign-in' })).toEqual(refusal('Too many tries from here. Try again within the hour, or use your email.'));
    expect(await (await world({ lit: false })).api.beginProvider('discord', { purpose: 'sign-in' })).toEqual(refusal('This is not open.'));
  });
});
