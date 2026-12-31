/**
 * Acceptance for Task 2 of docs/plans/2026-12-29-one-move-in-plan.md: a sign-in lands in one move.
 * `<App api={fake} />` over the demo world, signed out before the render unless a case says otherwise. "Held" is a method of the
 * fake wrapped so its answer waits for the test.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ReadFailure } from '../../engine/ui/data/api.ts';
import { createFake, TEST_CODE, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const DEMO = 'demo-player@example.test';
const WAIT = { timeout: 3_000 };
const HE = { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false };

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

function world(settings = fallbackSettings): { fake: Fake; demo: Demo } {
  const fake = createFake({ instance, settings });
  return { fake, demo: seedDemo(fake) };
}

/** A method of the fake whose answer waits for `release`; `asked` is the spy. */
function held(fake: Fake, name: 'boot' | 'indexPage') {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const real = fake[name].bind(fake) as () => Promise<never>;
  const asked = vi.spyOn(fake, name).mockImplementation(async () => { await gate; return real(); });
  return { asked, release: () => act(async () => { release(); }) };
}

const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const at = () => `${window.location.pathname}${window.location.search}`;

/** Draws the app at `path` and signs in by the form, up to and including the press of Sign in. `before` runs just ahead of that press. */
async function signIn(fake: Fake, email = DEMO, path = '/sign-in', before: () => void = () => {}): Promise<void> {
  window.history.pushState(null, '', path);
  render(<App api={fake} />);
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), email);
  await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
  await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
  before();
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
}

/** Every h1 in the document with these words, a leaving screen's too. */
const h1 = (words: string) => Array.from(document.querySelectorAll('h1')).filter((h) => h.textContent?.trim() === words);
const indexHeading = () => screen.queryByRole('heading', { level: 1, name: 'Index' });
const swapMask = () => {
  const hud = screen.queryByRole('region', { name: 'Game HUD' });
  return hud ? within(hud).queryByRole('combobox', { name: 'Swap mask' }) : null;
};
/** The menu bar's links other than Back to the board, in every "Menu" in the document, a leaving one's too. */
const otherMenuLinks = () => screen.queryAllByRole('navigation', { name: 'Menu', hidden: true })
  .flatMap((nav) => Array.from(nav.querySelectorAll('a')))
  .map((a) => a.textContent ?? '')
  .filter((words) => !words.startsWith('Back to the board'));

/** Runs `read` after every change of the document from now on. */
function watch(read: () => void) {
  const observer = new MutationObserver(read);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  return () => observer.disconnect();
}

/** Watches whether the Index heading is ever in the document. */
function watchForIndex() {
  let seen = false;
  const stop = watch(() => { if (h1('Index').length > 0) seen = true; });
  return { seen: () => seen || h1('Index').length > 0, stop };
}

/** The sign-in page as it stands while the board's reads are held. */
function expectStillOnTheForm(): void {
  expect(screen.queryByLabelText('Code from the email'), 'the code field').not.toBeNull();
  expect(screen.getByRole('button', { name: /^Sign in$/u })).toHaveAttribute('aria-busy', 'true');
  expect(at()).toBe('/sign-in');
  const bar = screen.getByRole('navigation', { name: 'Menu' });
  expect(within(bar).getAllByRole('link')).toHaveLength(1);
  expect(within(bar).getByRole('link', { name: 'Back to the board' })).toBeInTheDocument();
}

async function signedOut(settings = fallbackSettings) {
  const w = world(settings);
  await w.fake.signOut();
  return w;
}

test('1. held on boot, the sign-in page stays as it was', async () => {
  const { fake } = await signedOut();
  const boot = held(fake, 'boot');
  await signIn(fake);
  await waitFor(() => expect(boot.asked).toHaveBeenCalled(), WAIT);
  await settle();
  expectStillOnTheForm();
});

test('2. held on the page, the sign-in page stays as it was', async () => {
  const { fake } = await signedOut();
  const page = held(fake, 'indexPage');
  await signIn(fake);
  await waitFor(() => expect(page.asked).toHaveBeenCalled(), WAIT);
  await settle();
  expectStillOnTheForm();
});

test('3. the board arrives in one move', async () => {
  const { fake } = await signedOut();
  const boot = held(fake, 'boot');
  const page = held(fake, 'indexPage');
  let first: { swap: boolean; at: string } | null = null;
  const others = new Set<string>();
  let stop = () => {};
  await signIn(fake, DEMO, '/sign-in', () => {
    stop = watch(() => {
      for (const words of otherMenuLinks()) others.add(words);
      if (first === null && h1('Index').length > 0) first = { swap: swapMask() !== null, at: at() };
    });
  });
  await waitFor(() => { expect(boot.asked).toHaveBeenCalled(); expect(page.asked).toHaveBeenCalled(); }, WAIT);
  await settle();
  await boot.release();
  await page.release();
  await waitFor(() => expect(indexHeading()).not.toBeNull(), WAIT);
  await settle();
  stop();
  expect(first, 'the first change that holds the Index').toEqual({ swap: true, at: '/' });
  expect([...others], 'menu bar links other than Back to the board').toEqual([]);
});

test('4. a new player lands on the welcome, never on the Index', async () => {
  const { fake } = await signedOut();
  fake.seed.account('newcomer', { email: 'newcomer@example.test' });
  let index = { seen: () => false, stop: () => {} };
  await signIn(fake, 'newcomer@example.test', '/sign-in', () => { index = watchForIndex(); });
  await waitFor(() => expect(window.location.pathname).toBe('/welcome'), WAIT);
  expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' }, WAIT)).toBeInTheDocument();
  await settle();
  index.stop();
  expect(window.location.pathname).toBe('/welcome');
  expect(index.seen(), 'the Index heading was in the document').toBe(false);
});

test('5. the player lands where they came from [holds]', async () => {
  const { fake } = await signedOut();
  let index = { seen: () => false, stop: () => {} };
  await signIn(fake, DEMO, '/sign-in?next=%2Fsettings', () => { index = watchForIndex(); });
  await waitFor(() => expect(window.location.pathname).toBe('/settings'), WAIT);
  expect(await screen.findByRole('radiogroup', { name: 'Smoke' }, WAIT)).toBeInTheDocument();
  await settle();
  index.stop();
  expect(window.location.pathname).toBe('/settings');
  expect(index.seen(), 'the Index heading was in the document').toBe(false);
});

test('6. boot fails: the page says so, signed in, and Try again draws the Index', async () => {
  const { fake } = await signedOut();
  const real = fake.boot.bind(fake);
  const boot = vi.spyOn(fake, 'boot').mockRejectedValue(new ReadFailure('server'));
  await signIn(fake);
  expect(await screen.findByRole('heading', { name: 'The page cannot be displayed' }, WAIT)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  expect(at()).toBe('/');
  expect((await fake.session()).signedIn).toBe(true);
  boot.mockImplementation(async () => real());
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => { expect(indexHeading()).not.toBeNull(); expect(swapMask()).not.toBeNull(); }, WAIT);
});

test('7. boot never answers: at the limit the page says so', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
  const { fake } = await signedOut();
  const boot = vi.spyOn(fake, 'boot').mockImplementation(() => new Promise<never>(() => {}));
  await signIn(fake);
  await waitFor(() => expect(boot).toHaveBeenCalled(), WAIT);
  await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
  expect(screen.queryByRole('heading', { name: 'The page cannot be displayed' }), 'not before the limit').toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(5_100); });
  expect(screen.queryByRole('heading', { name: 'The page cannot be displayed' })).not.toBeNull();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
});

test('8. another tab signs in at the front door: the door stays until the board can be drawn', async () => {
  const { fake, demo } = await signedOut();
  render(<App api={fake} />);
  const hud = await screen.findByRole('region', { name: 'Game HUD' }, WAIT);
  await within(hud).findByRole('link', { name: 'Sign in' }, WAIT);
  const boot = held(fake, 'boot');
  act(() => { fake.signInAs(demo.me); });
  await waitFor(() => expect(boot.asked).toHaveBeenCalled(), WAIT);
  await settle();
  expect(within(screen.getByRole('region', { name: 'Game HUD' })).queryByRole('link', { name: 'Sign in' }), 'the front door\'s Sign in').not.toBeNull();
  await boot.release();
  await waitFor(() => expect(swapMask()).not.toBeNull(), WAIT);
});

test('9. the session ends while boot is held: back to the sign-in page', async () => {
  const { fake } = await signedOut();
  const boot = held(fake, 'boot');
  let swapped = false;
  let stop = () => {};
  await signIn(fake, DEMO, '/sign-in', () => { stop = watch(() => { if (swapMask() !== null) swapped = true; }); });
  await waitFor(() => expect(boot.asked).toHaveBeenCalled(), WAIT);
  await settle();
  await act(async () => { await fake.signOut(); });
  await boot.release();
  await settle(500);
  stop();
  expect(at()).toBe('/sign-in');
  expect(screen.getByRole('button', { name: /^Sign in$/u })).not.toHaveAttribute('aria-busy', 'true');
  expect(swapped || swapMask() !== null, 'Swap mask was in the document').toBe(false);
});

test('10. a login with no account is told so while boot is held [holds]', async () => {
  const { fake } = world({ ...fallbackSettings, registrationMode: 'invite' });
  const made = await fake.createInvite();
  if (!made.ok) throw new Error(made.error);
  await fake.signOut();
  /* Two apply with one invite, and the other opens an account with it first: the login is made, and no account opens. */
  const apply = (email: string, name: string) => fake.requestCode(email, made.value.code, null, null, undefined, { name, class: 'heel', pronouns: HE });
  expect((await apply('nobody@example.test', 'Gloomba')).ok).toBe(true);
  expect((await apply('first@example.test', 'Goombrat')).ok).toBe(true);
  expect((await fake.verifyCode('first@example.test', TEST_CODE)).ok).toBe(true);
  await fake.signOut();
  held(fake, 'boot');
  await signIn(fake, 'nobody@example.test');
  expect(await screen.findByText('You are signed in, with no account yet', {}, WAIT)).toBeInTheDocument();
});

/** The demo player, who has not agreed to the code of conduct, signs in with boot held. */
async function toTheCode() {
  const w = await signedOut();
  w.fake.seed.unaccepted(w.demo.me);
  const boot = held(w.fake, 'boot');
  await signIn(w.fake);
  await screen.findByRole('heading', { level: 1, name: 'Code of conduct' }, WAIT);
  return { ...w, boot };
}

test('11. the code of conduct shows while boot is held [holds]', async () => {
  await toTheCode();
  expect(screen.getByRole('button', { name: 'I agree' })).toBeInTheDocument();
});

test('12. agreeing lands in one move', async () => {
  const { fake, boot } = await toTheCode();
  const agreed = vi.spyOn(fake, 'acceptConduct');
  let neither = 0;
  const stop = watch(() => { if (h1('Code of conduct').length === 0 && h1('Index').length === 0) neither += 1; });
  await userEvent.click(screen.getByRole('checkbox', { name: 'I am 18 or older.' }));
  await userEvent.click(screen.getByRole('button', { name: 'I agree' }));
  await waitFor(() => expect(agreed).toHaveBeenCalled(), WAIT);
  await settle();
  expect(screen.queryByRole('heading', { level: 1, name: 'Code of conduct' }), 'the code page while boot is held').not.toBeNull();
  expect(screen.getByRole('button', { name: 'I agree' })).toHaveAttribute('aria-busy', 'true');
  await boot.release();
  await waitFor(() => expect(indexHeading()).not.toBeNull(), WAIT);
  await settle();
  stop();
  expect(neither, 'changes holding neither page').toBe(0);
});

describe('a player already signed in', () => {
  test('13. /sign-in?next=%2Fsettings goes on to /settings [holds]', async () => {
    const { fake } = world();
    window.history.pushState(null, '', '/sign-in?next=%2Fsettings');
    render(<App api={fake} />);
    await waitFor(() => expect(window.location.pathname).toBe('/settings'), WAIT);
    expect(await screen.findByRole('radiogroup', { name: 'Smoke' }, WAIT)).toBeInTheDocument();
  });
});
