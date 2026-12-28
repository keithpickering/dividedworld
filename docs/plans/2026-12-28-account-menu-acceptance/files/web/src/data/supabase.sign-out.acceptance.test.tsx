/**
 * Acceptance tests for docs/plans/2026-12-28-account-menu-plan.md, Task 1: the web client's `signOut` ends this device's session alone,
 * and rejects where the device still holds it. Driven through the client `createSupabaseApi` makes, with the network faked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScreenSettings } from '../../../engine/ui/data/api.ts';
import { createSupabaseApi } from './supabase.ts';

/* The settings the adapter falls back to; nothing about signing out depends on them. */
const FALLBACK = {
  postsPerPage: 20, hotReplies: 5, charactersPerPlayer: 6, walletCap: 600, postMaxLength: 20000, titleMaxLength: 120, cardSettings: {}, cardEconomy: {}, economy: {}, toastDefaults: [], groups: [],
} as unknown as ScreenSettings;

const HOUR = 3600;
const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const USER = { id: 'u-1', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/[=]+$/u, '');
/** A session whose access token lasts an hour from now, as the server gives one. */
const session = () => {
  const exp = Math.floor(Date.now() / 1000) + HOUR;
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, aud: 'authenticated', role: 'authenticated', exp })}.c2ln`, refresh_token: 'refresh-1', expires_in: HOUR, expires_at: exp, token_type: 'bearer', user: USER };
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A client signed in over a faked network. `logout` is what `/auth/v1/logout` answers with; `net.down` makes every request get no answer. */
async function signedIn(logout: () => Response = () => new Response(null, { status: 204 })) {
  const net = { down: false };
  const seen: URL[] = [];
  const fetchFake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(new Request(input as string, init).url);
    seen.push(url);
    if (net.down) throw new TypeError('Failed to fetch');
    if (url.pathname === '/functions/v1/account') return json({ session: session(), account: true });
    if (url.pathname === '/auth/v1/user') return json(USER);
    if (url.pathname === '/auth/v1/logout') return logout();
    if (url.pathname.endsWith('/rpc/whoami')) return json(ACCOUNT);
    if (url.pathname.endsWith('/rpc/conduct_accepted')) return json(true);
    return json(null);
  }) as typeof fetch;
  const api = createSupabaseApi({ url: 'https://proj.supabase.co', publishableKey: 'sb_publishable_test0123456789', settingsFallback: FALLBACK, fetch: fetchFake, wait: async () => {} });
  await api.verifyCode('a@b.c', '123456');
  expect(await api.session(), 'the client starts signed in').toMatchObject({ signedIn: true, account: ACCOUNT });
  return { api, net, logouts: () => seen.filter((u) => u.pathname === '/auth/v1/logout') };
}

beforeEach(() => { localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); localStorage.clear(); });

describe('signOut in the web client', () => {
  it('1. this device alone: one request to /auth/v1/logout, and its scope is local', async () => {
    const c = await signedIn();
    await c.api.signOut();
    expect(c.logouts().map((u) => u.searchParams.get('scope'))).toEqual(['local']);
  });

  it('2. signed out here: session() says signed out after it [holds]', async () => {
    const c = await signedIn();
    await c.api.signOut();
    expect(await c.api.session()).toMatchObject({ signedIn: false, account: null });
  });

  it('3. a server that answers with an error still signs out here: it resolves, and session() says signed out [holds]', async () => {
    const c = await signedIn(() => json({ code: 500, error_code: 'unexpected_failure', msg: 'boom' }, 500));
    await expect(c.api.signOut()).resolves.toBeUndefined();
    expect(c.logouts()).toHaveLength(1);
    expect(await c.api.session()).toMatchObject({ signedIn: false, account: null });
  });

  it('4. a failure is told: with the access token expired and the refresh getting no answer, it rejects', async () => {
    /* The clock is faked, so the auth client's own retries of the refresh take no real time. */
    vi.useFakeTimers();
    const c = await signedIn();
    c.net.down = true;
    vi.setSystemTime(Date.now() + 2 * HOUR * 1000);
    let came = 'nothing yet';
    void c.api.signOut().then(() => { came = 'resolved'; }, () => { came = 'rejected'; });
    await vi.advanceTimersByTimeAsync(180_000);
    expect(came).toBe('rejected');
  });
});
