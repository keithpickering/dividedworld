/** The in-memory backend's connections answer as the `connect` function does (the connected accounts plan, Task 5). */
import { describe, expect, test } from 'vitest';
import { testInstance } from '../test-world.tsx';
import { createFake } from './fake.ts';
import type { Fake } from './fake.ts';

function world() {
  const fake = createFake({ instance: { ...testInstance, providers: ['atproto', 'discord'] } });
  const me = fake.seed.account('one');
  const other = fake.seed.account('two');
  fake.signInAs(me);
  return { fake, me, other };
}
const params = (url: string) => Object.fromEntries(new URL(url, 'https://x.test').searchParams);
async function trip(fake: Fake, provider: 'atproto' | 'discord' = 'discord', purpose: 'sign-in' | 'connect' = 'connect') {
  const r = await fake.beginProvider(provider, { purpose });
  if (!r.ok) throw new Error(r.error);
  return { hold: r.value.hold, params: params(r.value.url) };
}
const said = (r: { ok: boolean; error?: string }) => r.error;

describe('a trip', () => {
  test('is used once, by the browser that holds it, with its state, within ten minutes', async () => {
    const { fake, me } = world();
    const a = await trip(fake);
    expect(said(await fake.finishProvider('another', a.params))).toBe('That did not finish. Start again.');
    expect(said(await fake.finishProvider(a.hold, { ...a.params, state: 'x' }))).toBe('That did not finish. Start again.');
    expect(await fake.finishProvider(a.hold, a.params)).toEqual({ ok: true, value: { connected: 'discord' } });
    expect(said(await fake.finishProvider(a.hold, a.params))).toBe('That did not finish. Start again.');
    const b = await trip(fake);
    fake.clock.advance(10 * 60_000 + 1);
    expect(said(await fake.finishProvider(b.hold, b.params))).toBe('That did not finish. Start again.');
    expect(fake.connectionsOf(me)).toEqual([{ provider: 'discord', subject: 'test-discord' }]);
  });
  test('connects only for the account that began it', async () => {
    const { fake, other } = world();
    const a = await trip(fake);
    fake.signInAs(other);
    expect(said(await fake.finishProvider(a.hold, a.params))).toBe('That did not finish. Start again.');
    expect(fake.connectionsOf(other)).toEqual([]);
  });
  test('refuses in the words of the function: held, full, canceled, down, a handle that is none, signed out', async () => {
    const { fake, me, other } = world();
    fake.seed.connection(other, 'discord', 'test-discord');
    let a = await trip(fake);
    expect(said(await fake.finishProvider(a.hold, a.params))).toBe('That Discord account is already connected to another account here.');
    fake.seed.connection(me, 'discord', 'mine');
    a = await trip(fake);
    fake.seed.provider('discord', { subject: 'third' });
    expect(said(await fake.finishProvider(a.hold, a.params))).toBe('Your account already has a Discord account connected. Disconnect it first.');
    fake.seed.provider('discord', 'canceled');
    a = await trip(fake);
    expect(a.params.error).toBe('access_denied');
    expect(a.params.code).toBeUndefined();
    expect(said(await fake.finishProvider(a.hold, a.params))).toBe('Discord was not connected, because it was canceled there.');
    const s = await trip(fake, 'discord', 'sign-in');
    expect(said(await fake.finishProvider(s.hold, s.params))).toBe('Signing in with Discord was canceled.');
    fake.seed.provider('atproto', 'down');
    expect(said(await fake.beginProvider('atproto', { purpose: 'connect' }))).toBe('Bluesky did not answer. Try again.');
    expect(said(await fake.beginProvider('atproto', { purpose: 'sign-in' }))).toBe('Bluesky did not answer. Try again, or use your email.');
    fake.seed.provider('discord', { subject: 'an-id' });
    a = await trip(fake);
    fake.seed.provider('discord', 'down');
    expect(said(await fake.finishProvider(a.hold, a.params))).toBe('Discord did not answer. Try again.');
    expect(await fake.beginProvider('atproto', { purpose: 'connect', handle: 'name' })).toEqual({ ok: false, field: 'handle', error: 'Type your whole handle, such as name.bsky.social.' });
    await fake.signOut();
    expect((await fake.beginProvider('discord', { purpose: 'connect' })).ok).toBe(false);
    expect((await fake.disconnectProvider('discord')).ok).toBe(false);
    expect((await fake.claimProvider('c', me)).ok).toBe(false);
  });
  test('signs in a connected account, and gives an unknown one a claim used once within an hour', async () => {
    const { fake, me } = world();
    fake.seed.connection(me, 'discord', 'test-discord');
    await fake.signOut();
    let s = await trip(fake, 'discord', 'sign-in');
    expect(await fake.finishProvider(s.hold, s.params)).toEqual({ ok: true, value: { account: true } });
    expect((await fake.session()).account).toBe(me);
    await fake.signOut();
    fake.seed.provider('discord', { subject: 'nobody' });
    s = await trip(fake, 'discord', 'sign-in');
    const got = await fake.finishProvider(s.hold, s.params);
    const claim = got.ok && 'unknown' in got.value ? got.value.unknown.claim : '';
    expect(claim).not.toBe('');
    fake.signInAs(me);
    /* Sent for another than the session's: refused, and the claim is not spent. */
    expect(await fake.claimProvider(claim, 'another')).toEqual({ ok: false, field: 'account', error: 'Another account is signed in here now.' });
    expect(said(await fake.claimProvider(claim, me))).toBe('Your account already has a Discord account connected. Disconnect it first.');
    expect(said(await fake.claimProvider(claim, me))).toBe('That did not finish. Connect it from Settings.');
    await fake.disconnectProvider('discord');
    await fake.signOut();
    s = await trip(fake, 'discord', 'sign-in');
    const late = await fake.finishProvider(s.hold, s.params);
    fake.signInAs(me);
    fake.clock.advance(60 * 60_000 + 1);
    expect(said(await fake.claimProvider(late.ok && 'unknown' in late.value ? late.value.unknown.claim : '', me))).toBe('That did not finish. Connect it from Settings.');
  });
  test('reads the caller\'s own connections, oldest first', async () => {
    const { fake, me, other } = world();
    fake.seed.connection(me, 'discord', 'd');
    fake.clock.advance(1000);
    fake.seed.connection(me, 'atproto', 'a');
    fake.seed.connection(other, 'discord', 'o');
    expect((await fake.myConnections()).map((c) => c.provider)).toEqual(['discord', 'atproto']);
    expect(await fake.disconnectProvider('discord')).toEqual({ ok: true, value: { disconnected: 'discord' } });
    expect((await fake.myConnections()).map((c) => c.provider)).toEqual(['atproto']);
    await fake.signOut();
    expect(await fake.myConnections()).toEqual([]);
  });
});
