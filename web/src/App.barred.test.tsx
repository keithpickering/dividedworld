/**
 * An account an admin suspends or bans while its player is signed in (#2957): the first load, and a page already open, land on the gate's
 * locked screen with its ways out, and the player is let back in by itself when a suspension ends.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Session } from '../../engine/ui/data/api.ts';
import { createFake, type Fake } from '../../engine/ui/data/fake.ts';
import { BAR_AGAIN_MS } from '../../engine/ui/player.tsx';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { createSupabaseApi } from './data/supabase.ts';
import { seedDemo } from './demo.ts';

const WAIT = { timeout: 3_000 };
const DAY = 86_400_000;
const UNTIL = Date.parse('2099-01-02T15:04:00Z');
const DETAILS = 'An admin may have emailed you the details. To appeal, reply to that email, or reach a person through Contact.';
const SUSPENDED = `This account is suspended until January 2, 2099 at 15:04 UTC. ${DETAILS}`;

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

/** The demo's player, signed in. */
function world(): { fake: Fake; me: string } {
  const fake = createFake({ instance, settings: fallbackSettings });
  const { me } = seedDemo(fake);
  fake.signInAs(me);
  return { fake, me };
}
const open = (fake: Fake, path = '/') => { window.history.pushState(null, '', path); return render(<App api={fake} />); };
const locked = (name = 'This account is suspended') => screen.findByRole('heading', { level: 1, name }, WAIT);
const cannotDisplay = () => screen.queryByRole('heading', { name: 'The page cannot be displayed' });
const board = () => waitFor(() => {
  expect(screen.queryByRole('heading', { level: 1, name: 'Index' })).not.toBeNull();
  expect(screen.queryByRole('combobox', { name: 'Swap mask' })).not.toBeNull();
}, WAIT);
const settle = (ms = 100) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

describe('the first load of a barred account', () => {
  test.each(['/', '/settings', '/sign-in', '/c/none'])('%s is the locked screen, saying when the suspension ends, with Contact and Sign out', async (path) => {
    const { fake, me } = world();
    fake.seed.bar(me, UNTIL);
    open(fake, path);
    await locked();
    expect(screen.getByText(SUSPENDED)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reach a person' })).toHaveAttribute('href', '/contact');
    expect(cannotDisplay()).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'This account is suspended' })).toBeNull(), WAIT);
    expect((await fake.session()).signedIn).toBe(false);
  });

  test.each(['/', '/settings'])('at %s it stands on the glass its lettering is made for, never on the board\'s page', async (path) => {
    const { fake, me } = world();
    fake.seed.bar(me, UNTIL);
    open(fake, path);
    const heading = await locked();
    expect(heading.closest('[data-kb-world]')).toHaveAttribute('data-kb-world', 'glass');
    expect(document.querySelector('[data-kb-world="board"]')).toBeNull();
  });

  test('a ban says so with no date', async () => {
    const { fake, me } = world();
    fake.seed.bar(me, null);
    open(fake);
    await locked('This account is banned');
    expect(screen.getByText(`This account is banned. ${DETAILS}`)).toBeInTheDocument();
  });

  test('/contact is the page itself, and so is the screen\'s own link to it', async () => {
    const { fake, me } = world();
    fake.seed.bar(me, UNTIL);
    const first = open(fake, '/contact');
    expect(await screen.findByRole('heading', { level: 1, name: 'Reach a person' }, WAIT)).toBeInTheDocument();
    first.unmount();
    open(fake);
    await locked();
    await userEvent.click(screen.getByRole('link', { name: 'Reach a person' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Reach a person' }, WAIT)).toBeInTheDocument();
  });

  test('asks for none of the account\'s own rows, which the server would refuse', async () => {
    const { fake, me } = world();
    fake.seed.bar(me, UNTIL);
    const own = (['boot', 'estimate', 'myCharacters', 'wallet', 'myCards'] as const).map((name) => vi.spyOn(fake, name));
    const channel = vi.spyOn(fake, 'subscribeAccount');
    open(fake);
    await locked();
    await settle();
    for (const spy of own) expect(spy).not.toHaveBeenCalled();
    expect(channel).not.toHaveBeenCalledWith(expect.objectContaining({ onSelf: expect.any(Function) }));
  });

  test('a bar the session read missed (it landed after, or that read failed) is read again when boot is refused', async () => {
    const { fake, me } = world();
    const before = await fake.session();
    fake.seed.bar(me, UNTIL);
    vi.spyOn(fake, 'session').mockResolvedValueOnce(before);
    open(fake);
    await locked();
    expect(screen.getByText(SUSPENDED)).toBeInTheDocument();
    expect(cannotDisplay()).toBeNull();
  });

  test('a boot that fails for an account no bar holds is still the page that cannot be displayed', async () => {
    const { fake } = world();
    vi.spyOn(fake, 'boot').mockRejectedValue(new Error('down'));
    open(fake);
    await waitFor(() => expect(cannotDisplay()).not.toBeNull(), WAIT);
  });
});

describe('a bar that lands while a page is open', () => {
  test('the next refusal shows the locked screen, saying when it ends', async () => {
    const { fake, me } = world();
    open(fake);
    await board();
    fake.seed.bar(me, UNTIL);
    await act(async () => { await fake.boot().catch(() => {}); });
    await locked();
    expect(screen.getByText(SUSPENDED)).toBeInTheDocument();
  });
});

describe('when the suspension ends', () => {
  /** Time under the test's hand: the page's timers and the fake's clock, moved together. */
  const clocks = () => vi.useFakeTimers({ shouldAdvanceTime: true });
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  test('a page that opened locked lets the player in by itself, with the account\'s rows as they are now', async () => {
    clocks();
    const { fake, me } = world();
    fake.seed.bar(me, fake.clock.now() + 60_000);
    open(fake);
    await locked();
    fake.seed.wallet(me, 123);
    fake.clock.advance(60_000);
    await pass(60_000);
    await board();
    expect(screen.queryByRole('heading', { name: 'This account is suspended' })).toBeNull();
    expect(cannotDisplay()).toBeNull();
    expect(screen.getByRole('region', { name: 'Game HUD' }).textContent).toContain('1.23');
  });

  test('a page the bar landed on lets the player back in, with rows read afresh', async () => {
    clocks();
    const { fake, me } = world();
    open(fake);
    await board();
    fake.seed.bar(me, fake.clock.now() + 60_000);
    await act(async () => { await fake.boot().catch(() => {}); });
    await locked();
    fake.seed.wallet(me, 123);
    fake.clock.advance(60_000);
    await pass(60_000);
    await board();
    expect(screen.getByRole('region', { name: 'Game HUD' }).textContent).toContain('1.23');
  });

  test('a load after the end is the board', async () => {
    const { fake, me } = world();
    fake.seed.bar(me, fake.clock.now() + DAY);
    fake.clock.advance(DAY);
    open(fake);
    await board();
  });

  test('a server that still holds it (this device\'s clock is ahead) is asked again, the screen kept until it lets go', async () => {
    clocks();
    const { fake, me } = world();
    const until = fake.clock.now() + 60_000;
    fake.seed.bar(me, until);
    const barred = await fake.session();
    open(fake);
    await locked();
    const real = fake.session.bind(fake);
    let ended = false;
    const asked = vi.spyOn(fake, 'session').mockImplementation(async (): Promise<Session> => (ended ? real() : barred));
    fake.clock.advance(60_000);
    await pass(60_000);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: 'This account is suspended' })).toBeInTheDocument();
    asked.mockRejectedValueOnce(new Error('down'));
    await pass(BAR_AGAIN_MS);
    expect(asked, 'and again after a read that failed').toHaveBeenCalledTimes(2);
    expect(screen.getByRole('heading', { name: 'This account is suspended' })).toBeInTheDocument();
    ended = true;
    await pass(BAR_AGAIN_MS);
    await board();
  });

  test('a sign-out while the session is being read again stands: the late answer does not bring the account back', async () => {
    clocks();
    const { fake, me } = world();
    fake.seed.bar(me, fake.clock.now() + 60_000);
    open(fake);
    await locked();
    fake.clock.advance(60_000);
    const free = await fake.session();
    let answer = (_: Session) => {};
    vi.spyOn(fake, 'session').mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    await pass(60_000);
    await act(async () => { await fake.signOut(); });
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'This account is suspended' })).toBeNull(), WAIT);
    const boot = vi.spyOn(fake, 'boot');
    await act(async () => { answer(free); });
    await pass(1_000);
    expect(boot).not.toHaveBeenCalled();
    expect(screen.queryByRole('combobox', { name: 'Swap mask' })).toBeNull();
  });

  test('a suspension longer than a timer can count is waited for, not asked after at once', async () => {
    clocks();
    const { fake, me } = world();
    fake.seed.bar(me, fake.clock.now() + 60 * DAY);
    const looked = vi.spyOn(globalThis, 'setTimeout');
    open(fake);
    await locked();
    const asked = vi.spyOn(fake, 'session');
    await pass(10_000);
    expect(asked).not.toHaveBeenCalled();
    expect(looked.mock.calls.filter(([, ms]) => (ms ?? 0) > 2 ** 31 - 1), 'a wait that long would end at once, and be started again without end').toEqual([]);
  });
});

describe('over the Supabase adapter', () => {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_');
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u-1', aud: 'authenticated', role: 'authenticated', exp: 4102444800 })}.sig`;
  const user = { id: 'u-1', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  test('the server\'s own refusal comes to the locked screen, and nothing is asked without end', async () => {
    const log: string[] = [];
    const answer = (path: string): Response => {
      if (path === '/functions/v1/account') return json({ session: { access_token: token, refresh_token: 'r', expires_in: 3600, token_type: 'bearer', user }, account: true });
      if (path === '/auth/v1/user') return json(user);
      if (path.endsWith('/rpc/whoami')) return json('11111111-1111-4111-8111-111111111111');
      if (path.endsWith('/rpc/my_bar')) return json({ kind: 'suspended', until: '2099-01-02T15:04:00+00:00' });
      if (path.endsWith('/rpc/conduct_accepted')) return json(true);
      if (path.endsWith('/screen_settings')) return json([]);
      return json({ code: '28000', message: 'this account is suspended until 2099-01-02', hint: 'kayfabb.barred', details: null }, 403);
    };
    const api = createSupabaseApi({
      url: 'https://barred.supabase.co', publishableKey: 'sb_publishable_x', settingsFallback: fallbackSettings, wait: async () => {},
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => { const path = new URL(new Request(input as string, init).url).pathname; log.push(path); return answer(path); }) as typeof fetch,
    });
    await api.verifyCode('a@b.c', '123456');
    render(<App api={api} />);
    await locked();
    expect(screen.getByText(SUSPENDED)).toBeInTheDocument();
    await settle(500);
    const asked = log.length;
    await settle(1_000);
    expect(log.slice(asked)).toEqual([]);
    expect(log.filter((p) => p.endsWith('/rpc/boot'))).toEqual([]);
  });
});
