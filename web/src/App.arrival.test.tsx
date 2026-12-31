/**
 * The sign-in's one move, past the laid acceptance test (App.arrival.acceptance.test.tsx): what is read and how often, what a move made
 * meanwhile does, the theme's wait, history and focus, and the emailed link's notice holding the arrival.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ReadFailure, type Boot, type Session } from '../../engine/ui/data/api.ts';
import { createFake, TEST_CODE, TEST_LINK, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { LOAD_LIMIT_MS } from '../../engine/ui/router.tsx';
import { App, readArrival, THEME_WAIT_MS } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const DEMO = 'demo-player@example.test';
const WAIT = { timeout: 3_000 };

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

async function world(): Promise<{ fake: Fake; demo: Demo }> {
  const fake = createFake({ instance, settings: fallbackSettings });
  const demo = seedDemo(fake);
  await fake.signOut();
  return { fake, demo };
}
function held(fake: Fake, name: 'boot' | 'indexPage') {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const real = fake[name].bind(fake) as () => Promise<never>;
  const asked = vi.spyOn(fake, name).mockImplementation(async () => { await gate; return real(); });
  return { asked, release: () => act(async () => { release(); }) };
}
const settle = (ms = 200) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const at = () => `${window.location.pathname}${window.location.search}`;
const index = () => screen.queryByRole('heading', { level: 1, name: 'Index' });
const swapMask = () => screen.queryByRole('combobox', { name: 'Swap mask' });

type Props = Partial<Parameters<typeof App>[0]>;
async function signIn(fake: Fake, path = '/sign-in', props: Props = {}, strict = false) {
  window.history.pushState(null, '', path);
  const app = <App api={fake} {...props} />;
  const drawn = render(strict ? <StrictMode>{app}</StrictMode> : app);
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), DEMO);
  await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
  await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
  const spies = {
    boot: vi.spyOn(fake, 'boot'), estimate: vi.spyOn(fake, 'estimate'), indexPage: vi.spyOn(fake, 'indexPage'), boardPage: vi.spyOn(fake, 'boardPage'),
    myCharacters: vi.spyOn(fake, 'myCharacters'), wallet: vi.spyOn(fake, 'wallet'), myCards: vi.spyOn(fake, 'myCards'),
  };
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
  return { drawn, spies };
}
const landed = () => waitFor(() => { expect(index()).not.toBeNull(); expect(swapMask()).not.toBeNull(); }, WAIT);

describe('what a sign-in reads', () => {
  test.each([false, true])('one boot, one estimate, one page, and no row read of its own (StrictMode %s)', async (strict) => {
    const { fake } = await world();
    const { spies } = await signIn(fake, '/sign-in', {}, strict);
    await landed();
    await settle();
    expect(spies.boot).toHaveBeenCalledTimes(1);
    expect(spies.estimate).toHaveBeenCalledTimes(1);
    expect(spies.indexPage).toHaveBeenCalledTimes(1);
    expect(spies.myCharacters).not.toHaveBeenCalled();
    expect(spies.wallet).not.toHaveBeenCalled();
    expect(spies.myCards).not.toHaveBeenCalled();
  });

  test('agreeing to the code: the boot already asked is shared, no estimate is asked, one page', async () => {
    const { fake, demo } = await world();
    fake.seed.unaccepted(demo.me);
    await signIn(fake);
    await screen.findByRole('heading', { level: 1, name: 'Code of conduct' }, WAIT);
    await settle();
    const boot = vi.spyOn(fake, 'boot');
    const estimate = vi.spyOn(fake, 'estimate');
    const page = vi.spyOn(fake, 'indexPage');
    boot.mockClear(); estimate.mockClear(); page.mockClear();
    await userEvent.click(await screen.findByRole('checkbox', { name: 'I am 18 or older.' }, WAIT));
    await userEvent.click(screen.getByRole('button', { name: 'I agree' }));
    await landed();
    await settle();
    expect(boot).not.toHaveBeenCalled();
    expect(estimate).not.toHaveBeenCalled();
    expect(page).toHaveBeenCalledTimes(1);
  });
});

describe('a boot that is not to be used again', () => {
  /** The first boot asked never answers; every later one does. */
  function firstHangs(fake: Fake) {
    const real = fake.boot.bind(fake);
    return vi.spyOn(fake, 'boot').mockImplementationOnce(() => new Promise<never>(() => {})).mockImplementation(async () => real());
  }

  test('one that never answered by the limit is asked again, so the frame is not left without it', async () => {
    const { fake } = await world();
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    const boot = firstHangs(fake);
    await signIn(fake);
    await waitFor(() => expect(boot).toHaveBeenCalledTimes(1), WAIT);
    await act(async () => { await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS + 100); });
    await screen.findByRole('heading', { name: 'The page cannot be displayed' }, WAIT);
    expect(boot).toHaveBeenCalledTimes(2);
  });

  test('one asked under a session that ended is not the next sign-in\'s, though the account is the same', async () => {
    const { fake, demo } = await world();
    const boot = firstHangs(fake);
    await signIn(fake);
    await waitFor(() => expect(boot).toHaveBeenCalledTimes(1), WAIT);
    await act(async () => { await fake.signOut(); });
    await act(async () => { fake.signInAs(demo.me); });
    await landed();
    expect(boot).toHaveBeenCalledTimes(2);
  });

  test('one whose account is not the session\'s is asked for once, not again after every answer, and again when the session has its account (#2869)', async () => {
    const { fake, demo } = await world();
    fake.signInAs(demo.me);
    const listeners: ((s: Session) => void)[] = [];
    const real = fake.onSession.bind(fake);
    vi.spyOn(fake, 'onSession').mockImplementation((l) => { listeners.push(l); return real(l); });
    render(<App api={fake} />);
    await landed();
    const whole = await fake.session();
    const answer = fake.boot.bind(fake);
    /* A page that asks without end is let go at the cap, so a red run ends. */
    const boot = vi.spyOn(fake, 'boot').mockImplementation(() => (boot.mock.calls.length > 30 ? new Promise<never>(() => {}) : answer()));
    await act(async () => { for (const l of listeners) l({ ...whole, account: null }); });
    await settle(400);
    expect(boot).toHaveBeenCalledTimes(1);
    await act(async () => { for (const l of listeners) l(whole); });
    await landed();
    await settle();
    expect(boot).toHaveBeenCalledTimes(2);
  });

  test('one that answered for no account is asked for afresh when the session has its account again', async () => {
    const { fake, demo } = await world();
    const listeners: ((s: Session) => void)[] = [];
    const real = fake.onSession.bind(fake);
    vi.spyOn(fake, 'onSession').mockImplementation((l) => { listeners.push(l); return real(l); });
    render(<App api={fake} />);
    await settle();
    /* The session of an account yet to agree to the code is taken at once, with no arrival to read its boot. */
    fake.signInAs(demo.me);
    await settle();
    const whole = await fake.boot();
    await act(async () => { await fake.signOut(); });
    await settle();
    const unagreed: Session = { signedIn: true, account: demo.me, bar: null, conductAccepted: false };
    const boot = vi.spyOn(fake, 'boot').mockResolvedValue(whole).mockResolvedValueOnce({ ...whole, account: null });
    const tell = (s: Session) => act(async () => { for (const l of listeners) l(s); });
    await tell(unagreed);
    await settle();
    expect(boot).toHaveBeenCalledTimes(1);
    await tell({ ...unagreed, account: null });
    await settle();
    expect(boot).toHaveBeenCalledTimes(2);
    await tell(unagreed);
    await settle();
    expect(boot).toHaveBeenCalledTimes(3);
  });

  test('one that answers after the session moved to another account does not take the place of the new account\'s', async () => {
    const { fake, demo } = await world();
    const listeners: ((s: Session) => void)[] = [];
    const real = fake.onSession.bind(fake);
    vi.spyOn(fake, 'onSession').mockImplementation((l) => { listeners.push(l); return real(l); });
    render(<App api={fake} />);
    await settle();
    fake.signInAs(demo.me);
    await settle();
    const whole = await fake.boot();
    await act(async () => { await fake.signOut(); });
    await settle();
    const unagreed = (account: string): Session => ({ signedIn: true, account, bar: null, conductAccepted: false });
    let late = (_: Boot) => {};
    const boot = vi.spyOn(fake, 'boot').mockResolvedValue({ ...whole, account: 'another' }).mockImplementationOnce(() => new Promise<Boot>((resolve) => { late = resolve; }));
    const tell = (s: Session) => act(async () => { for (const l of listeners) l(s); });
    await tell(unagreed(demo.me));
    await tell(unagreed('another'));
    await settle();
    expect(boot).toHaveBeenCalledTimes(2);
    /* A page left without its account's boot reads the preferences for itself. */
    const preferences = vi.spyOn(fake, 'preferences');
    await act(async () => { late(whole); });
    await settle();
    expect(preferences).not.toHaveBeenCalled();
  });

  test('one that answered for another account does not drop the newer read of the same account (#2990)', async () => {
    const { fake, demo } = await world();
    const listeners: ((s: Session) => void)[] = [];
    const real = fake.onSession.bind(fake);
    vi.spyOn(fake, 'onSession').mockImplementation((l) => { listeners.push(l); return real(l); });
    render(<App api={fake} />);
    await settle();
    fake.signInAs(demo.me);
    await settle();
    const whole = await fake.boot();
    await act(async () => { await fake.signOut(); });
    await settle();
    const unagreed: Session = { signedIn: true, account: demo.me, bar: null, conductAccepted: false };
    let late = (_: Boot) => {};
    const boot = vi.spyOn(fake, 'boot').mockImplementation(() => new Promise<never>(() => {})).mockImplementationOnce(() => new Promise<Boot>((resolve) => { late = resolve; }));
    const tell = (s: Session) => act(async () => { for (const l of listeners) l(s); });
    await tell(unagreed);
    await tell({ ...unagreed, signedIn: false, account: null });
    await tell(unagreed);
    expect(boot).toHaveBeenCalledTimes(2);
    await act(async () => { late({ ...whole, account: 'another' }); });
    /* The account goes for a moment, which asks for a boot of its own, and comes back: the newer read is still out, and is shared. */
    await tell({ ...unagreed, account: null });
    expect(boot).toHaveBeenCalledTimes(3);
    await tell(unagreed);
    await settle();
    expect(boot).toHaveBeenCalledTimes(3);
  });

  test('one read before the session lost its account for a moment is not the arrival\'s', async () => {
    const { fake, demo } = await world();
    fake.signInAs(demo.me);
    const listeners: ((s: Session) => void)[] = [];
    const real = fake.onSession.bind(fake);
    vi.spyOn(fake, 'onSession').mockImplementation((l) => { listeners.push(l); return real(l); });
    const boot = vi.spyOn(fake, 'boot');
    render(<App api={fake} />);
    await landed();
    const whole = await fake.session();
    boot.mockImplementationOnce(() => new Promise<never>(() => {}));
    await act(async () => { for (const l of listeners) l({ ...whole, account: null }); });
    fake.seed.wallet(demo.me, 600);
    boot.mockClear();
    await act(async () => { for (const l of listeners) l(whole); });
    await landed();
    await settle();
    expect(boot, 'boot is read afresh').toHaveBeenCalledTimes(1);
    expect(screen.getByRole('region', { name: 'Game HUD' }).textContent).toContain('6.00');
  });
});

describe('a move made while the sign-in arrives', () => {
  test('reads nothing of the account\'s, and after the session ends nothing of it is on the page', async () => {
    const { fake } = await world();
    held(fake, 'boot');
    const { spies } = await signIn(fake);
    await settle();
    await act(async () => { window.history.pushState(null, '', '/b/general'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await settle();
    expect(spies.boardPage).not.toHaveBeenCalled();
    await act(async () => { await fake.signOut(); });
    await settle();
    expect(at()).toBe('/b/general');
    expect(swapMask()).toBeNull();
    expect(screen.queryByRole('link', { name: 'Who keeps reacting with a thumbs up?' })).toBeNull();
  });

  test('a move that landed is where the sign-in lands', async () => {
    const { fake } = await world();
    const boot = held(fake, 'boot');
    await signIn(fake);
    await settle();
    await act(async () => { window.history.pushState(null, '', '/b/general'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await settle();
    await boot.release();
    expect(await screen.findByRole('link', { name: 'Who keeps reacting with a thumbs up?' }, WAIT)).toBeInTheDocument();
    expect(at()).toBe('/b/general');
  });
});

describe('the landing', () => {
  test('the sign-in entry is replaced, so Back does not return to it', async () => {
    const { fake } = await world();
    const length = window.history.length;
    await signIn(fake);
    await landed();
    await settle();
    expect(window.history.length).toBe(length + 1);
    await act(async () => { window.history.back(); await new Promise((r) => setTimeout(r, 100)); });
    expect(at()).not.toContain('sign-in');
  });

  test('a page that fails lands its failure with the boot in hand, read once', async () => {
    const { fake } = await world();
    vi.spyOn(fake, 'indexPage').mockRejectedValue(new ReadFailure('server'));
    const { spies } = await signIn(fake);
    expect(await screen.findByRole('heading', { name: 'The page cannot be displayed' }, WAIT)).toBeInTheDocument();
    await settle();
    expect(at()).toBe('/');
    expect(swapMask()).not.toBeNull();
    expect(spies.boot).toHaveBeenCalledTimes(1);
  });

  test('a boot for another account is a failed read', async () => {
    const { fake } = await world();
    const real = fake.boot.bind(fake);
    vi.spyOn(fake, 'boot').mockImplementation(async () => ({ ...(await real()), account: 'somebody-else' }));
    await signIn(fake);
    expect(await screen.findByRole('heading', { name: 'The page cannot be displayed' }, WAIT)).toBeInTheDocument();
  });
});

describe('the theme', () => {
  const stage = () => {
    let done = () => {};
    const gate = new Promise<void>((resolve) => { done = resolve; });
    return { stageIn: vi.fn((_pref: unknown) => gate), done: () => act(async () => { done(); }) };
  };

  test('the landing waits for its sheet', async () => {
    const { fake } = await world();
    const t = stage();
    await signIn(fake, '/sign-in', { stageIn: t.stageIn });
    await settle(500);
    expect(index()).toBeNull();
    expect(t.stageIn).toHaveBeenCalledTimes(1);
    await t.done();
    await landed();
  });

  test('and no longer than THEME_WAIT_MS', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    const { fake } = await world();
    await signIn(fake, '/sign-in', { stageIn: () => new Promise<never>(() => {}) });
    await act(async () => { await vi.advanceTimersByTimeAsync(THEME_WAIT_MS - 500); });
    expect(index()).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    await landed();
  });

  test('is not asked for an arrival that has ended', async () => {
    const { fake } = await world();
    const boot = held(fake, 'boot');
    const t = stage();
    await signIn(fake, '/sign-in', { stageIn: t.stageIn });
    await settle();
    await act(async () => { await fake.signOut(); });
    await boot.release();
    await settle();
    expect(t.stageIn).not.toHaveBeenCalled();
  });
});

describe('the emailed link\'s notice holds the arrival', () => {
  async function toTheNotice() {
    const { fake } = await world();
    await fake.requestCode(DEMO, null, null, null);
    window.history.pushState(null, '', `/sign-in#token_hash=${TEST_LINK}`);
    render(<App api={fake} />);
    const boot = vi.spyOn(fake, 'boot');
    await userEvent.click(await screen.findByRole('button', { name: /^Sign in$/u }, WAIT));
    await screen.findByText(`You are signed in as ${DEMO}.`, {}, WAIT);
    await waitFor(() => expect(boot).toHaveBeenCalled(), WAIT);
    await settle(400);
    return { fake, boot };
  }
  const menu = () => within(screen.getByRole('navigation', { name: 'Menu' })).getAllByRole('link');

  test('the page stays signed out around it, and Continue lands', async () => {
    await toTheNotice();
    expect(menu()).toHaveLength(1);
    expect(index()).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await landed();
    expect(at()).toBe('/');
  });

  test('Continue pressed while boot is still out stays on the notice, busy, and never shows the form', async () => {
    const { fake } = await world();
    await fake.requestCode(DEMO, null, null, null);
    const boot = held(fake, 'boot');
    window.history.pushState(null, '', `/sign-in#token_hash=${TEST_LINK}`);
    render(<App api={fake} />);
    await userEvent.click(await screen.findByRole('button', { name: /^Sign in$/u }, WAIT));
    await userEvent.click(await screen.findByRole('button', { name: 'Continue' }, WAIT));
    await settle();
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByLabelText('Email address')).toBeNull();
    await boot.release();
    await landed();
  });

  test('"Not you? Sign out" drops the arrival and shows the form', async () => {
    await toTheNotice();
    await userEvent.click(screen.getByRole('button', { name: 'Not you? Sign out' }));
    expect(await screen.findByLabelText('Email address', {}, WAIT)).toBeInTheDocument();
    await settle();
    expect(swapMask()).toBeNull();
    expect(at()).toBe('/sign-in');
  });

  test('a sign-out that fails keeps the notice and the hold', async () => {
    const { fake } = await toTheNotice();
    vi.spyOn(fake, 'signOut').mockRejectedValue(new Error('no'));
    await userEvent.click(screen.getByRole('button', { name: 'Not you? Sign out' }));
    await screen.findByRole('alert', {}, WAIT);
    await settle();
    expect(index()).toBeNull();
    /* The hold and the arrival are kept: Continue still lands. */
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await landed();
  });

  test.each([[false, 'at once: nothing is read twice'], [true, 'after half a minute: what was read under it is read again']])('Continue pressed (late: %s) %s', async (late) => {
    const { fake, boot } = await toTheNotice();
    const page = vi.spyOn(fake, 'indexPage');
    const me = (await fake.session()).account!;
    fake.seed.wallet(me, 600);
    const asked = boot.mock.calls.length;
    const clock = Date.now.bind(Date);
    if (late) vi.spyOn(Date, 'now').mockImplementation(() => clock() + 31_000);
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await landed();
    await settle();
    expect(boot.mock.calls.length - asked).toBe(late ? 1 : 0);
    expect(page).toHaveBeenCalledTimes(late ? 1 : 0);
    if (late) expect(screen.getByRole('region', { name: 'Game HUD' }).textContent).toContain('6.00');
  });

  const later = () => { const clock = Date.now.bind(Date); vi.spyOn(Date, 'now').mockImplementation(() => clock() + 31_000); };
  test('a boot that failed under the notice is asked again by a late Continue, and the board lands', async () => {
    const { fake } = await world();
    await fake.requestCode(DEMO, null, null, null);
    window.history.pushState(null, '', `/sign-in#token_hash=${TEST_LINK}`);
    render(<App api={fake} />);
    const boot = vi.spyOn(fake, 'boot').mockRejectedValueOnce(new ReadFailure('server'));
    await userEvent.click(await screen.findByRole('button', { name: /^Sign in$/u }, WAIT));
    await waitFor(() => expect(boot).toHaveBeenCalledTimes(1), WAIT);
    await settle(400);
    later();
    const page = vi.spyOn(fake, 'indexPage');
    await userEvent.click(await screen.findByRole('button', { name: 'Continue' }, WAIT));
    await landed();
    expect(screen.queryByRole('heading', { name: 'The page cannot be displayed' })).toBeNull();
    expect(page, 'the page is read by the arrival, not left to Try again').toHaveBeenCalledTimes(1);
  });
  test('a late sign-out reads nothing more', async () => {
    const { boot } = await toTheNotice();
    const asked = boot.mock.calls.length;
    later();
    await userEvent.click(screen.getByRole('button', { name: 'Not you? Sign out' }));
    await screen.findByLabelText('Email address', {}, WAIT);
    await settle();
    expect(boot.mock.calls.length).toBe(asked);
  });

  test('leaving the page releases the hold', async () => {
    await toTheNotice();
    fireEvent.click(screen.getByRole('link', { name: 'Back to the board' }));
    await waitFor(() => expect(swapMask()).not.toBeNull(), WAIT);
  });
});

/* The backend tells a session a macrotask after the call that changed it has answered, as supabase.ts does: a settled arrival must not land in between. */
describe('a sign-out before the backend has told of it', () => {
  function tellLate(fake: Fake) {
    const real = fake.onSession.bind(fake);
    vi.spyOn(fake, 'onSession').mockImplementation((listener) => real((s) => { setTimeout(() => listener(s), 30); }));
  }
  /** Signs out, and lets the held boot go a macrotask later, before the listener hears of it. */
  function releaseOnSignOut(fake: Fake, release: () => void) {
    const real = fake.signOut.bind(fake);
    vi.spyOn(fake, 'signOut').mockImplementation(async () => { await real(); setTimeout(release, 0); });
  }
  function watchSwap() {
    let seen = false;
    const o = new MutationObserver(() => { if (swapMask()) seen = true; });
    o.observe(document.body, { subtree: true, childList: true });
    return () => { o.disconnect(); return seen; };
  }
  function gatedBoot(fake: Fake) {
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const real = fake.boot.bind(fake);
    const asked = vi.spyOn(fake, 'boot').mockImplementation(async () => { await gate; return real(); });
    return { asked, release: () => release() };
  }

  test('the link\'s notice: the settled arrival never lands, and the form is usable', async () => {
    const { fake, demo } = await world();
    await fake.requestCode(DEMO, null, null, null);
    tellLate(fake);
    window.history.pushState(null, '', `/sign-in#token_hash=${TEST_LINK}`);
    render(<App api={fake} />);
    const boot = vi.spyOn(fake, 'boot');
    await userEvent.click(await screen.findByRole('button', { name: /^Sign in$/u }, WAIT));
    await screen.findByText(`You are signed in as ${DEMO}.`, {}, WAIT);
    await waitFor(() => expect(boot).toHaveBeenCalled(), WAIT);
    await settle(400);
    const swap = watchSwap();
    localStorage.setItem(`kb-hud:${demo.me}`, 'a-mask');
    await userEvent.click(screen.getByRole('button', { name: 'Not you? Sign out' }));
    await screen.findByLabelText('Email address', {}, WAIT);
    await settle(400);
    expect(swap()).toBe(false);
    expect(localStorage.getItem(`kb-hud:${demo.me}`), 'what the device keeps for the account').toBeNull();
    expect(at()).toBe('/sign-in');
    expect(screen.getByRole('button', { name: 'Send a code' })).not.toHaveAttribute('aria-busy', 'true');
  });

  test('the code of conduct\'s Sign out, while the agreement lands', async () => {
    const { fake, demo } = await world();
    fake.seed.unaccepted(demo.me);
    tellLate(fake);
    const boot = gatedBoot(fake);
    await signIn(fake);
    await screen.findByRole('heading', { level: 1, name: 'Code of conduct' }, WAIT);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'I am 18 or older.' }, WAIT));
    await userEvent.click(screen.getByRole('button', { name: 'I agree' }));
    await settle();
    const swap = watchSwap();
    releaseOnSignOut(fake, boot.release);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await settle(400);
    expect(swap()).toBe(false);
    expect(index()).toBeNull();
    expect(at()).toBe('/sign-in');
    expect(screen.getByRole('button', { name: 'Send a code' })).not.toHaveAttribute('aria-busy', 'true');
  });

  test.each(['Sign out', 'Use another address'])('the open-account form\'s %s, while the account lands', async (name) => {
    const { fake, demo } = await world();
    fake.signInAs(demo.me);
    const invite = await fake.createInvite();
    if (!invite.ok) throw new Error(invite.error);
    await fake.signOut();
    tellLate(fake);
    fake.seed.login('newcomer@example.test');
    const boot = gatedBoot(fake);
    window.history.pushState(null, '', '/sign-in');
    render(<App api={fake} />);
    await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), 'newcomer@example.test');
    await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
    await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
    await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
    await userEvent.type(await screen.findByLabelText('Invite', {}, WAIT), invite.value.code);
    await userEvent.click(screen.getByRole('button', { name: 'Open the account' }));
    await waitFor(() => expect(boot.asked).toHaveBeenCalled(), WAIT);
    await settle();
    expect(screen.getByRole('button', { name: 'Open the account' })).toHaveAttribute('aria-busy', 'true');
    releaseOnSignOut(fake, boot.release);
    await userEvent.click(screen.getByRole('button', { name }));
    await settle(500);
    expect(screen.queryByRole('heading', { level: 1, name: 'Welcome' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Game HUD' })?.textContent ?? '').not.toContain('Swap');
    expect(at()).not.toContain('welcome');
    /* The sign-in page is where it stood, and its form is usable. */
    expect(at()).toBe('/sign-in');
    expect(screen.getByRole('button', { name: /^Sign in$/u })).not.toHaveAttribute('aria-busy', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Use another address' }));
    expect(await screen.findByRole('button', { name: 'Send a code' }, WAIT)).not.toHaveAttribute('aria-busy', 'true');
  });
});

describe('focus after a landing', () => {
  const arrived = () => document.querySelector('[data-kb-world]:not([inert]) main');
  const onIt = () => waitFor(() => { expect(arrived()).not.toBeNull(); expect(document.activeElement).toBe(arrived()); }, WAIT);

  test.each([['/sign-in', 'Index'], ['/sign-in?next=%2Fsettings', 'Settings']])('from %s it is on the new page\'s main', async (path) => {
    const { fake } = await world();
    await signIn(fake, path);
    await waitFor(() => expect(window.location.pathname).not.toBe('/sign-in'), WAIT);
    await settle(400);
    await onIt();
  });
  test('on the welcome', async () => {
    const { fake } = await world();
    fake.seed.account('newcomer', { email: 'newcomer@example.test' });
    window.history.pushState(null, '', '/sign-in');
    render(<App api={fake} />);
    await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), 'newcomer@example.test');
    await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
    await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
    await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
    await screen.findByRole('heading', { level: 1, name: 'Welcome' }, WAIT);
    await settle(400);
    await onIt();
  });
  test('after agreeing to the code', async () => {
    const { fake, demo } = await world();
    fake.seed.unaccepted(demo.me);
    await signIn(fake);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'I am 18 or older.' }, WAIT));
    await userEvent.click(screen.getByRole('button', { name: 'I agree' }));
    await landed();
    await settle(400);
    await onIt();
  });
  test('after agreeing to the code on the page the player stays on', async () => {
    const { fake, demo } = await world();
    fake.seed.unaccepted(demo.me);
    fake.signInAs(demo.me);
    render(<App api={fake} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'I am 18 or older.' }, WAIT));
    await userEvent.click(screen.getByRole('button', { name: 'I agree' }));
    await landed();
    await settle(400);
    await onIt();
  });
  test('after opening an account on the page the player stays on', async () => {
    const { fake, demo } = await world();
    fake.signInAs(demo.me);
    const invite = await fake.createInvite();
    if (!invite.ok) throw new Error(invite.error);
    await fake.signOut();
    fake.seed.login('newcomer@example.test');
    await fake.verifyCode('newcomer@example.test', TEST_CODE);
    window.history.pushState(null, '', '/settings');
    render(<App api={fake} />);
    await userEvent.type(await screen.findByLabelText('Invite', {}, WAIT), invite.value.code);
    await userEvent.click(screen.getByRole('button', { name: 'Open the account' }));
    await screen.findByRole('heading', { level: 1, name: 'Settings' }, WAIT);
    await waitFor(() => expect(screen.queryByLabelText('Invite')).toBeNull(), WAIT);
    await settle(400);
    expect(at()).toBe('/settings');
    await onIt();
  });
  test('an account back after a moment without one leaves focus in the frame\'s Address field, where the player is typing', async () => {
    const { fake, demo } = await world();
    fake.signInAs(demo.me);
    const listeners: ((s: Session) => void)[] = [];
    const real = fake.onSession.bind(fake);
    vi.spyOn(fake, 'onSession').mockImplementation((l) => { listeners.push(l); return real(l); });
    render(<App api={fake} />);
    await landed();
    const whole = await fake.session();
    vi.spyOn(fake, 'boot').mockImplementationOnce(() => new Promise<never>(() => {}));
    await act(async () => { for (const l of listeners) l({ ...whole, account: null }); });
    const field = document.querySelector<HTMLInputElement>('#kb-tb-url')!;
    act(() => { field.focus(); });
    await act(async () => { for (const l of listeners) l(whole); });
    await landed();
    await settle(400);
    expect(field.isConnected).toBe(true);
    expect(document.activeElement).toBe(field);
  });
  test('a landing at the same address, for a session that started elsewhere, moves none', async () => {
    const { fake, demo } = await world();
    window.history.pushState(null, '', '/');
    render(<App api={fake} />);
    await screen.findByRole('region', { name: 'Game HUD' }, WAIT);
    const before = document.activeElement;
    await act(async () => { fake.signInAs(demo.me); });
    await waitFor(() => expect(swapMask()).not.toBeNull(), WAIT);
    await settle(400);
    expect(document.activeElement).toBe(before);
  });
  test('a landing on a glass page says "Screen loaded", as a move there does', async () => {
    const { fake } = await world();
    let said = false;
    const o = new MutationObserver(() => { if (Array.from(document.querySelectorAll('[role="status"]')).some((n) => !n.closest('[inert]') && n.textContent === 'Screen loaded')) said = true; });
    o.observe(document.body, { subtree: true, childList: true, characterData: true });
    await signIn(fake, '/sign-in?next=%2Fsettings');
    await waitFor(() => expect(window.location.pathname).toBe('/settings'), WAIT);
    await settle(400);
    o.disconnect();
    expect(said).toBe(true);
  });
});

/* Nothing in the app can move the address between an arrival's last look and its commit, so the arrival itself is asked. */
describe('an address that moves in the last moment', () => {
  test('is left to the account\'s re-read: the page prepared is not put over it', async () => {
    let shown = '/';
    const landAs = vi.fn(() => true);
    const setBoot = vi.fn();
    const setLanded = vi.fn();
    const known = { session: null, live: null as Session | null, settings: null, unread: null, boot: null };
    const booted = { account: 'a', characters: [{}], preferences: { welcomedAt: '2026-10-01T00:00:00Z' } } as unknown as Boot;
    const api = { estimate: async () => null, boot: async () => booted } as never;
    const router = { target: () => shown, landAs, prepare: async (to: string) => ({ to, route: null, key: null, doc: 'd', failure: null }) };
    const session = { signedIn: true, account: 'a', bar: null, conductAccepted: true } as Session;
    const arrival = await readArrival({ api, known, router, routes: [], stageIn: undefined, setBoot, setLanded }, session, new AbortController().signal, async () => {}, false);
    shown = '/b/general';
    arrival.commit();
    expect(setBoot).toHaveBeenCalledWith(booted);
    expect(known.live).toBe(session);
    expect(landAs).not.toHaveBeenCalled();
    expect(setLanded).not.toHaveBeenCalled();
  });
  test('an arrival that has ended reads no page for the welcome its boot would send it to', async () => {
    const ended = new AbortController();
    let answer = (_: Boot) => {};
    const known = { session: null, live: null as Session | null, settings: null, unread: null, boot: null };
    const api = { estimate: async () => null, boot: () => new Promise<Boot>((resolve) => { answer = resolve; }) } as never;
    const prepare = vi.fn(async (to: string) => ({ to, route: null, key: null, doc: 'd', failure: null }));
    const session = { signedIn: true, account: 'a', bar: null, conductAccepted: true } as Session;
    const arriving = readArrival({ api, known, router: { target: () => '/', landAs: () => true, prepare }, routes: [], stageIn: undefined, setBoot: () => {}, setLanded: () => {} }, session, ended.signal, async () => {}, false);
    ended.abort();
    answer({ account: 'a', characters: [], preferences: { welcomedAt: null } } as unknown as Boot);
    await arriving;
    expect(prepare.mock.calls.map(([to]) => to)).toEqual(['/']);
  });
});
