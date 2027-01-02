/**
 * A new account goes from the last sign-up screen straight to the welcome (#3070): no frame of the board, nor of the sign-in form, between.
 * The arrival's own path is App.arrival.test.tsx's; these are the ways in that no arrival takes: a sign-in over another account, and a load
 * of a board's address.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Session } from '../../engine/ui/data/api.ts';
import { createFake, TEST_CODE, TEST_LINK, type Fake } from '../../engine/ui/data/fake.ts';
import { readAhead, resetReadAhead } from '../../engine/ui/ahead.ts';
import { noteAsked } from '../../engine/ui/account/asked.ts';
import { LOAD_LIMIT_MS } from '../../engine/ui/router.tsx';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

/* The welcome's route waits for the guide's asides beside its chunk, so holding them holds the page. */
const asides = vi.hoisted(() => ({ wait: Promise.resolve() as Promise<unknown> }));
vi.mock('../../instances/divided-world/ui/index.ts', async (real) => {
  const { instanceUi, ...rest } = await real<typeof import('../../instances/divided-world/ui/index.ts')>();
  return { ...rest, instanceUi: { ...instanceUi, guide: { ...instanceUi.guide, preload: () => asides.wait } } };
});

const NEW = 'newcomer@example.test';
const DEMO = 'demo-player@example.test';
const WAIT = { timeout: 3_000 };

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); asides.wait = Promise.resolve(); });
afterEach(() => { stop(); vi.restoreAllMocks(); vi.useRealTimers(); });

const settle = (ms = 200) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const at = () => `${window.location.pathname}${window.location.search}`;

function world(): { fake: Fake; demo: Demo; fresh: string } {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: 'open' } });
  const demo = seedDemo(fake);
  return { fake, demo, fresh: fake.seed.account('newcomer', { email: NEW }) };
}
/** Every answer of `name` comes `ms` late, as on a slow connection. */
function late(fake: Fake, name: 'boot' | 'preferences', ms: number) {
  const real = fake[name].bind(fake) as () => Promise<never>;
  return vi.spyOn(fake, name).mockImplementation(async () => { await new Promise((r) => setTimeout(r, ms)); return real(); });
}
let watching: MutationObserver | null = null;
function stop(): void { watching?.disconnect(); watching = null; }
/** Everything the page has had for a first heading, and whether the board's frame, or the form that asks for an address, was ever there, from now on. */
function watch() {
  const seen = { headings: new Set<string>(), board: false, form: false };
  const read = () => {
    for (const h of document.querySelectorAll('h1')) seen.headings.add(h.textContent?.trim() ?? '');
    if (document.querySelector('[data-kb-world="board"]')) seen.board = true;
    if (document.querySelector('input[type="email"]')) seen.form = true;
  };
  stop();
  watching = new MutationObserver(read);
  watching.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  read();
  return seen;
}
const welcomed = () => screen.findByRole('heading', { level: 1, name: 'Welcome' }, WAIT);

describe('the emailed link, in a browser signed in as another account', () => {
  /** `slow` runs once the page is drawn, before the link signs in: boot is asked for from then. */
  async function over(fake: Fake, address: string, path = '/register', slow = () => {}) {
    await fake.requestCode(address, null, null, null);
    window.history.pushState(null, '', `${path}#token_hash=${TEST_LINK}`);
    render(<App api={fake} />);
    const press = await screen.findByRole('button', { name: 'Sign in with the link' }, WAIT);
    slow();
    await userEvent.click(press);
    return screen.findByRole('button', { name: 'Continue' }, WAIT);
  }

  test.each([
    ['/register', 'the boot is late', 1_500, 300], ['/register', 'the preferences are late', 700, 1_500], ['/sign-in', 'the boot is late', 1_500, 300], ['/sign-in', 'the preferences are late', 700, 1_500],
  ])('a new account goes from Continue at %s to the welcome, where %s', async (path, _, boot, preferences) => {
    const { fake } = world();
    const go = await over(fake, NEW, path, () => { late(fake, 'boot', boot); late(fake, 'preferences', preferences); });
    const seen = watch();
    await userEvent.click(go);
    await welcomed();
    await settle();
    expect(at()).toBe('/welcome');
    expect(seen.board, 'the board was drawn').toBe(false);
    expect(seen.form, 'the form was drawn').toBe(false);
  });

  test('a move the player makes while it is asked stands, and one they stop leaves them on the way', async () => {
    const { fake, demo } = world();
    let answer = () => {};
    const asked = new Promise<void>((r) => { answer = r; });
    const preferences = fake.preferences.bind(fake);
    const go = await over(fake, NEW, '/sign-in', () => {
      vi.spyOn(fake, 'boot').mockImplementation(() => new Promise<never>(() => {}));
      vi.spyOn(fake, 'preferences').mockImplementation(async () => { await asked; return preferences(); });
    });
    /* The player's own move, by Back to a thread whose page is slow. */
    let page = () => {};
    const slow = new Promise<void>((r) => { page = r; });
    const thread = fake.threadPage.bind(fake);
    vi.spyOn(fake, 'threadPage').mockImplementation(async (...a) => { await slow; return thread(...a); });
    await userEvent.click(go);
    await settle();
    await act(async () => { window.history.pushState(null, '', `/t/${demo.thread}`); window.dispatchEvent(new PopStateEvent('popstate')); });
    answer();
    await settle();
    expect(screen.queryByRole('heading', { level: 1, name: 'Welcome' })).toBeNull();
    expect(window.location.pathname).toBe(`/t/${demo.thread}`);
    await userEvent.keyboard('{Escape}');
    await welcomed();
    page();
    await settle();
    expect(at()).toBe('/welcome');
  });

  test('the boot landing while the player\'s own move loads does not end that move', async () => {
    const { fake, demo } = world();
    let land = () => {};
    const booted = new Promise<void>((r) => { land = r; });
    const boot = fake.boot.bind(fake);
    const go = await over(fake, NEW, '/sign-in', () => {
      vi.spyOn(fake, 'boot').mockImplementation(async () => { await booted; return boot(); });
      vi.spyOn(fake, 'preferences').mockImplementation(() => new Promise<never>(() => {}));
    });
    vi.spyOn(fake, 'threadPage').mockImplementation(() => new Promise<never>(() => {}));
    await userEvent.click(go);
    await settle();
    await act(async () => { window.history.pushState(null, '', `/t/${demo.thread}`); window.dispatchEvent(new PopStateEvent('popstate')); });
    land();
    await settle(500);
    expect(screen.queryByRole('heading', { level: 1, name: 'Welcome' })).toBeNull();
    expect(window.location.pathname).toBe(`/t/${demo.thread}`);
  });

  test.each(['/sign-in', '/register'])('Escape while the next page loads leaves no one at %s: the move is made again', async (path) => {
    const { fake, fresh } = world();
    fake.signInAs(fresh);
    const go = await over(fake, DEMO, path);
    const index = fake.indexPage.bind(fake);
    let calls = 0;
    vi.spyOn(fake, 'indexPage').mockImplementation((...a) => { calls += 1; return calls === 1 ? new Promise<never>(() => {}) : index(...a); });
    await userEvent.click(go);
    await waitFor(() => expect(calls).toBe(1), WAIT);
    await settle();
    expect(at()).toBe(path);
    await userEvent.keyboard('{Escape}');
    await screen.findByRole('heading', { level: 1, name: 'Index' }, WAIT);
    expect(at()).toBe('/');
  });

  test('a new account goes to the page asked for where that is on the glass', async () => {
    const { fake } = world();
    await userEvent.click(await over(fake, NEW, '/sign-in?next=%2Fsettings'));
    await screen.findByRole('heading', { level: 1, name: 'Settings' }, WAIT);
    await settle();
    expect(at()).toBe('/settings');
  });

  test('a player who has seen the welcome goes to the board, its page read once', async () => {
    const { fake, demo, fresh } = world();
    fake.signInAs(fresh);
    const go = await over(fake, DEMO, '/sign-in');
    const page = vi.spyOn(fake, 'indexPage');
    await userEvent.click(go);
    await screen.findByRole('heading', { level: 1, name: 'Index' }, WAIT);
    await settle();
    expect(at()).toBe('/');
    expect((await fake.session()).account).toBe(demo.me);
    expect(page).toHaveBeenCalledTimes(1);
  });

  test('the page is read at once, beside the question, though another read ahead is out', async () => {
    const { fake } = world();
    const never = () => new Promise<never>(() => {});
    const go = await over(fake, NEW, '/sign-in', () => { vi.spyOn(fake, 'boot').mockImplementation(never); vi.spyOn(fake, 'preferences').mockImplementation(never); });
    const page = vi.spyOn(fake, 'indexPage');
    resetReadAhead();
    readAhead(never);
    await userEvent.click(go);
    await waitFor(() => expect(page).toHaveBeenCalledTimes(1), WAIT);
    resetReadAhead();
  });

  test('neither the boot nor the preferences can be read: the board is still reached', async () => {
    const { fake } = world();
    const first = fake.boot.bind(fake);
    vi.spyOn(fake, 'boot').mockImplementationOnce(first).mockRejectedValue(new Error('down'));
    const go = await over(fake, NEW);
    vi.spyOn(fake, 'preferences').mockRejectedValue(new Error('down'));
    await userEvent.click(go);
    await screen.findByRole('heading', { level: 1, name: 'Index' }, WAIT);
    expect(at()).toBe('/');
  });

  test('nor ever answer: the board is reached at the limit', async () => {
    const { fake } = world();
    const never = () => new Promise<never>(() => {});
    const first = fake.boot.bind(fake);
    vi.spyOn(fake, 'boot').mockImplementationOnce(first).mockImplementation(never);
    const go = await over(fake, NEW);
    vi.spyOn(fake, 'preferences').mockImplementation(never);
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    await userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) }).click(go);
    await act(async () => { await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS - 1_000); });
    expect(at()).toBe('/register');
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
    await screen.findByRole('heading', { level: 1, name: 'Index' }, WAIT);
    expect(at()).toBe('/');
  });
});

test('the emailed link in the browser that asked: Auth\'s first word, that no one is signed in, heard after the press, does not bring the sign-in form up', async () => {
  const { fake } = world();
  await fake.signOut();
  await fake.requestCode(NEW, null, null, null);
  noteAsked(localStorage, NEW, fake.now(), 'register');
  const listeners: ((s: Session) => void)[] = [];
  vi.spyOn(fake, 'onSession').mockImplementation((l) => { listeners.push(l); return () => {}; });
  const verify = fake.verifyLink.bind(fake);
  /* The answer first, then the session, as the Supabase client has them. */
  vi.spyOn(fake, 'verifyLink').mockImplementation(async (hash) => {
    for (const l of listeners) l({ signedIn: false, account: null, bar: null, conductAccepted: true });
    await new Promise((r) => setTimeout(r, 50));
    const answer = await verify(hash);
    const session = await fake.session();
    setTimeout(() => { for (const l of listeners) l(session); }, 300);
    return answer;
  });
  const seen = watch();
  window.history.pushState(null, '', `/register#token_hash=${TEST_LINK}`);
  render(<App api={fake} />);
  await welcomed();
  await settle();
  expect([...seen.headings]).toEqual(['Register', 'Welcome']);
  expect(seen.board).toBe(false);
});

describe('a load of a board\'s address by an account that has not seen the welcome', () => {
  test('draws the welcome first, and nothing of the board while the page is fetched', async () => {
    const { fake, fresh } = world();
    fake.signInAs(fresh);
    let release = () => {};
    asides.wait = new Promise<void>((r) => { release = r; });
    const seen = watch();
    render(<App api={fake} />);
    await settle(500);
    expect(document.querySelector('main')).toHaveAttribute('aria-busy', 'true');
    release();
    await welcomed();
    await settle();
    expect(at()).toBe('/welcome');
    expect([...seen.headings]).toEqual(['Welcome']);
    expect(seen.board).toBe(false);
  });

  test('nor where the boot comes after the board\'s own page', async () => {
    const { fake, fresh } = world();
    fake.signInAs(fresh);
    late(fake, 'boot', 500);
    const seen = watch();
    render(<App api={fake} />);
    await settle(300);
    expect(document.querySelector('main')).toHaveAttribute('aria-busy', 'true');
    await welcomed();
    await settle();
    expect([...seen.headings]).toEqual(['Welcome']);
    expect(seen.board).toBe(false);
  });

  test('a page of the glass gone to while the welcome is fetched is not replaced by it', async () => {
    const { fake, fresh } = world();
    fake.signInAs(fresh);
    let release = () => {};
    asides.wait = new Promise<void>((r) => { release = r; });
    render(<App api={fake} />);
    await settle(500);
    await act(async () => { window.history.pushState(null, '', '/settings'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await screen.findByRole('heading', { level: 1, name: 'Settings' }, WAIT);
    release();
    await settle(500);
    expect(at()).toBe('/settings');
    expect(screen.queryByRole('heading', { level: 1, name: 'Welcome' })).toBeNull();
  });

  test('Back to the board then stays on the board', async () => {
    const { fake, demo, fresh } = world();
    fake.signInAs(fresh);
    window.history.pushState(null, '', `/t/${demo.thread}?page=1`);
    render(<App api={fake} />);
    await welcomed();
    const back = screen.getByRole('link', { name: /Back to the board/u });
    expect(back).toHaveAttribute('href', `/t/${demo.thread}?page=1`);
    await userEvent.click(back);
    await screen.findByRole('region', { name: 'Game HUD' }, WAIT);
    await settle();
    expect(window.location.pathname).toBe(`/t/${demo.thread}`);
  });

  test('a welcome that never comes ends at the limit, with the way to try again', async () => {
    const { fake, fresh } = world();
    fake.signInAs(fresh);
    asides.wait = new Promise(() => {});
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    render(<App api={fake} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS); });
    asides.wait = Promise.resolve();
    await userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) }).click(await screen.findByRole('button', { name: 'Try again' }, WAIT));
    await welcomed();
    expect(at()).toBe('/welcome');
  });

  test('one that has not agreed to the code agrees first, then goes to the welcome', async () => {
    const { fake, fresh } = world();
    fake.seed.unaccepted(fresh);
    fake.signInAs(fresh);
    render(<App api={fake} />);
    await screen.findByRole('heading', { level: 1, name: 'Code of conduct' }, WAIT);
    await settle();
    expect(at()).toBe('/');
    const seen = watch();
    await userEvent.click(screen.getByRole('checkbox', { name: 'I am 18 or older.' }));
    await userEvent.click(screen.getByRole('button', { name: 'I agree' }));
    await welcomed();
    await settle();
    expect(seen.headings.has('Index')).toBe(false);
  });
});

test.each(['/sign-in', '/register'])('the welcome shows once: %s come back to on the same page goes to the board', async (path) => {
  const { fake, fresh } = world();
  fake.signInAs(fresh);
  render(<App api={fake} />);
  await welcomed();
  await userEvent.click(screen.getByRole('link', { name: /Back to the board/u }));
  await screen.findByRole('heading', { level: 1, name: 'Index' }, WAIT);
  /* The glass has closed: the welcome it held is not one shown again. */
  await waitFor(() => expect(document.querySelector('[data-kb-world="glass"]')).toBeNull(), WAIT);
  const seen = watch();
  await act(async () => { window.history.pushState(null, '', path); window.dispatchEvent(new PopStateEvent('popstate')); });
  await waitFor(() => expect(at()).not.toBe(path), WAIT);
  await settle(500);
  expect(at()).toBe('/');
  expect(seen.headings.has('Welcome')).toBe(false);
});

test('a code typed at Register over no account still goes straight to the welcome', async () => {
  const { fake } = world();
  await fake.signOut();
  noteAsked(localStorage, NEW, fake.now(), 'register');
  window.history.pushState(null, '', '/register');
  render(<App api={fake} />);
  await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
  late(fake, 'boot', 400);
  const seen = watch();
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
  await welcomed();
  await settle();
  expect(seen.board).toBe(false);
});
