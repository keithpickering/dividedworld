/**
 * Acceptance for Task 3 of docs/plans/2026-12-29-one-move-in-plan.md: the email's link signs in by itself where the code was asked
 * for. `<App api={fake} />` over the demo world, signed out. "Asking" is the form on /sign-in in one render that is then unmounted,
 * localStorage left as it stands; "opening the link" is a new render at /sign-in with the link in the fragment, in a new tab (so
 * with no session storage). The fake's link signs in the address of the last code asked for.
 */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, TEST_CODE, TEST_LINK, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const DEMO = 'demo-player@example.test';
const OTHER = 'known@example.test';
const WAIT = { timeout: 3_000 };
const PANEL = 'This link signs you in. It works once.';
const REFUSED = 'That link does not work, or it has expired: ask for a new code';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'visibilityState');
  Reflect.deleteProperty(document, 'hidden');
});

async function signedOut(): Promise<{ fake: Fake; demo: Demo; other: string }> {
  const fake = createFake({ instance, settings: fallbackSettings });
  const demo = seedDemo(fake);
  await fake.signOut();
  const other = fake.seed.account('known', { email: OTHER, seasoned: true });
  return { fake, demo, other };
}

const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

/** Fills the address in and presses Send a code, leaving the app up on the code's step. */
async function askOnTheForm(fake: Fake, email: string): Promise<void> {
  window.history.pushState(null, '', '/sign-in');
  render(<App api={fake} />);
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), email);
  await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
  await screen.findByLabelText('Code from the email', {}, WAIT);
}

/** Closes the page: what a tab holds goes, what the browser keeps stays. */
function leave(): void {
  cleanup();
  sessionStorage.clear();
  window.history.pushState(null, '', '/');
}

async function ask(fake: Fake, email = DEMO): Promise<void> {
  await askOnTheForm(fake, email);
  leave();
}

function openLink(fake: Fake, { next, hash = TEST_LINK }: { next?: string; hash?: string } = {}): void {
  window.history.pushState(null, '', `/sign-in${next === undefined ? '' : `?next=${encodeURIComponent(next)}`}#token_hash=${hash}`);
  render(<App api={fake} />);
}

/** Watches for the signed-in panel, its sentence or its Continue, at any moment from now. */
function watchForPanel() {
  const seen: string[] = [];
  const read = () => {
    if (document.body.textContent?.includes('You are signed in as')) seen.push('You are signed in as');
    if (Array.from(document.querySelectorAll('button, a')).some((b) => b.textContent?.trim() === 'Continue')) seen.push('Continue');
  };
  const observer = new MutationObserver(read);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  return { seen: () => { read(); return [...new Set(seen)]; }, stop: () => observer.disconnect() };
}

/** The link signs the demo player in with nothing pressed and lands on /settings. */
async function landsByItself(email: string): Promise<void> {
  const { fake, demo } = await signedOut();
  await ask(fake, email);
  const verify = vi.spyOn(fake, 'verifyLink');
  const panel = watchForPanel();
  openLink(fake, { next: '/settings' });
  await waitFor(() => expect(window.location.pathname).toBe('/settings'), WAIT);
  expect(await screen.findByRole('radiogroup', { name: 'Smoke' }, WAIT)).toBeInTheDocument();
  await settle();
  panel.stop();
  expect(window.location.pathname).toBe('/settings');
  expect((await fake.session()).account).toBe(demo.me);
  expect(verify).toHaveBeenCalledTimes(1);
  expect(panel.seen(), 'the signed-in panel').toEqual([]);
}

/** As the panel stood before: it says what the link does, and nothing is spent until Sign in is pressed. */
async function asksForThePress(fake: Fake): Promise<void> {
  const verify = vi.spyOn(fake, 'verifyLink');
  openLink(fake);
  expect(await screen.findByText(PANEL, {}, WAIT)).toBeInTheDocument();
  await settle(500);
  expect(verify).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
  await waitFor(() => expect(verify).toHaveBeenCalledTimes(1), WAIT);
}

test('1. in the browser that asked, the link signs in and lands with nothing pressed', async () => {
  await landsByItself(DEMO);
});

test('2. while the link is being taken, the page says it is signing in', async () => {
  const { fake } = await signedOut();
  await ask(fake);
  vi.spyOn(fake, 'verifyLink').mockImplementation(() => new Promise<never>(() => {}));
  openLink(fake);
  await waitFor(() => expect(screen.queryAllByRole('status').map((s) => s.textContent)).toContain('Signing you in…'), WAIT);
  expect(screen.queryByRole('button', { name: /^Sign in$/u })).toBeNull();
});

test('3. an address asked for with capitals and spaces is the same address', async () => {
  await landsByItself(' Demo-Player@Example.test ');
});

/** The demo player asks here; another account's code is asked for elsewhere; the link signs that one in. */
async function linkForAnother() {
  const w = await signedOut();
  await ask(w.fake);
  await w.fake.requestCode(OTHER, null, null);
  openLink(w.fake);
  expect(await screen.findByText(`You are signed in as ${OTHER}.`, {}, WAIT)).toBeInTheDocument();
  return w;
}

test('4. a link for another address says who it signed in, and waits', async () => {
  const { fake, other } = await linkForAnother();
  await settle();
  expect(screen.getByText(`You are signed in as ${OTHER}.`)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Not you? Sign out' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/sign-in');
  expect((await fake.session()).account).toBe(other);
});

test('5. from there, Continue draws the Index', async () => {
  await linkForAnother();
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Index' }, WAIT)).toBeInTheDocument();
  expect(window.location.pathname).toBe('/');
});

test('5. from there, Not you? Sign out shows the form, signed out', async () => {
  const { fake } = await linkForAnother();
  await userEvent.click(screen.getByRole('button', { name: 'Not you? Sign out' }));
  expect(await screen.findByLabelText('Email address', {}, WAIT)).toBeInTheDocument();
  expect((await fake.session()).signedIn).toBe(false);
});

test('6. in another browser the panel asks for the press [holds]', async () => {
  const { fake } = await signedOut();
  await ask(fake);
  localStorage.clear();
  await asksForThePress(fake);
});

test('7. a link opened too long after asking asks for the press [holds]', async () => {
  const { fake } = await signedOut();
  await ask(fake);
  fake.clock.advance(61 * 60_000);
  await asksForThePress(fake);
});

test('8. a browser already signed in says so and spends nothing [holds]', async () => {
  const { fake, other } = await signedOut();
  await ask(fake);
  fake.signInAs(other);
  const verify = vi.spyOn(fake, 'verifyLink');
  openLink(fake);
  expect(await screen.findByText(/This browser is signed in as/u, {}, WAIT)).toBeInTheDocument();
  await settle(500);
  expect(verify).not.toHaveBeenCalled();
});

test('9. a refused link shows the form and why, with nothing pressed', async () => {
  const { fake } = await signedOut();
  await ask(fake);
  openLink(fake, { hash: 'a'.repeat(20) });
  await waitFor(() => expect(screen.queryByLabelText('Email address')).not.toBeNull(), WAIT);
  const alerts = screen.getAllByRole('alert').map((a) => a.textContent ?? '');
  expect(alerts.some((words) => words.includes(REFUSED)), `alerts: ${alerts.join(' | ')}`).toBe(true);
});

test('10. no answer: an alert and a way on, and no second try by itself', async () => {
  const { fake, demo } = await signedOut();
  await ask(fake);
  const verify = vi.spyOn(fake, 'verifyLink').mockRejectedValueOnce(new Error('no answer came back'));
  openLink(fake);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeNull(), WAIT);
  expect(screen.getByRole('alert')).not.toBeEmptyDOMElement();
  expect(screen.getByRole('button', { name: 'Use a code instead' })).toBeInTheDocument();
  await settle(1_000);
  expect(verify).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(async () => expect((await fake.session()).account).toBe(demo.me), WAIT);
  expect(verify).toHaveBeenCalledTimes(2);
});

test('11. a page not on show spends nothing until it is', async () => {
  const { fake } = await signedOut();
  await ask(fake);
  let state: DocumentVisibilityState = 'hidden';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => state === 'hidden' });
  const verify = vi.spyOn(fake, 'verifyLink');
  openLink(fake);
  await settle(1_000);
  expect(verify, 'while hidden').not.toHaveBeenCalled();
  state = 'visible';
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  await waitFor(() => expect(verify).toHaveBeenCalledTimes(1), WAIT);
  await settle();
  expect(verify).toHaveBeenCalledTimes(1);
});

test('12. signing in with the code uses up the asking [holds]', async () => {
  const { fake, demo } = await signedOut();
  await askOnTheForm(fake, DEMO);
  await userEvent.type(screen.getByLabelText('Code from the email'), TEST_CODE);
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
  await waitFor(async () => expect((await fake.session()).account).toBe(demo.me), WAIT);
  await settle();
  leave();
  await fake.signOut();
  await fake.requestCode(DEMO, null, null);
  await asksForThePress(fake);
});
