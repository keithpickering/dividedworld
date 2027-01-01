/**
 * Acceptance for Task 6 of docs/plans/2027-01-01-connected-accounts-plan.md: connecting and disconnecting in Settings.
 * `<App api={fake} />` over the demo world, signed in as the demo player, at /settings?section=account. "The row" is the group
 * named "Connected accounts"; a button is
 * named by the provider's label and a sentence says its name. The fake's address for a provider is this site's own /connect, so a trip is walked whole.
 */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const WAIT = { timeout: 4_000 };
const SETTINGS = '/settings?section=account';
const LEAD = 'Sign in with one of these instead of an emailed code. No other player can see them here.';
const NOT_FINISHED = 'That did not finish. Start again.';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ').trim();
const page = () => words(document.body);

function world(): { fake: Fake; demo: Demo } {
  const fake = createFake({ instance, settings: fallbackSettings });
  const demo = seedDemo(fake);
  fake.signInAs(demo.me);
  return { fake, demo };
}

function open(fake: Fake, path = SETTINGS): void {
  window.history.pushState(null, '', path);
  render(<App api={fake} />);
}

/** A second world in the same case: the first page goes, and what the browser kept with it. */
function leave(): void {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  window.history.pushState(null, '', '/');
}

const row = () => screen.getByRole('group', { name: 'Connected accounts' });
const findRow = () => screen.findByRole('group', { name: 'Connected accounts' }, WAIT);
const button = (name: string | RegExp) => within(row()).queryByRole('button', { name });
const press = async (name: string | RegExp) => {
  await findRow();
  await userEvent.click(await within(row()).findByRole('button', { name }, WAIT));
};

async function said(role: 'status' | 'alert', sentence: string): Promise<void> {
  await waitFor(() => {
    const all = screen.queryAllByRole(role).map(words);
    expect(all.some((w) => w.includes(sentence)), `${role}: ${all.join(' | ')}`).toBe(true);
  }, WAIT);
}

function atAccountSection(): void {
  expect(window.location.pathname).toBe('/settings');
  expect(new URLSearchParams(window.location.search).get('section')).toBe('account');
}

/** A trip that worked: back at the Account section, said in a status, the row and the fake holding it, the address clean. */
async function connected(fake: Fake, demo: Demo, provider: 'atproto' | 'discord', name: string, label: string): Promise<void> {
  await said('status', `${name} is connected.`);
  atAccountSection();
  await waitFor(() => expect(button(`Disconnect ${label}`)).not.toBeNull(), WAIT);
  expect(words(row())).toContain('Connected October 29, 2026');
  expect(button(`Connect ${label}`)).toBeNull();
  expect(fake.connectionsOf(demo.me).map((c) => c.provider)).toEqual([provider]);
  const query = new URLSearchParams(window.location.search);
  expect(query.has('code')).toBe(false);
  expect(query.has('state')).toBe(false);
}

const handle = () => screen.getByRole('textbox', { name: 'Your handle' });

test('1. with nothing connected the row says what it is for and offers both', async () => {
  const { fake } = world();
  open(fake);
  await findRow();
  await waitFor(() => expect(button('Connect Discord')).not.toBeNull(), WAIT);
  expect(words(row())).toContain(LEAD);
  expect(button('Connect Bluesky / atproto')).not.toBeNull();
});

test('2. Connect Discord connects it and comes back to the Account section', async () => {
  const { fake, demo } = world();
  open(fake);
  await press('Connect Discord');
  await connected(fake, demo, 'discord', 'Discord', 'Discord');
  expect(words(row())).toContain('Discord');
});

test('3. Bluesky asks for a handle first, and may be passed by or canceled', async () => {
  const { fake, demo } = world();
  const begun = vi.spyOn(fake, 'beginProvider');
  open(fake);
  await press('Connect Bluesky / atproto');
  const field = await screen.findByRole('textbox', { name: 'Your handle' }, WAIT);
  await waitFor(() => expect(field).toHaveFocus(), WAIT);
  expect(field.getAttribute('placeholder') === 'name.bsky.social' || page().includes('name.bsky.social'), 'the example').toBe(true);
  expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
  const go = () => screen.getByRole('button', { name: 'Go to Bluesky' });
  const asks = screen.getByText("Don't know your handle?", { exact: false });
  expect((asks.compareDocumentPosition(go()) & (Node.DOCUMENT_POSITION_FOLLOWING | Node.DOCUMENT_POSITION_CONTAINED_BY)) !== 0, 'the words come before the button').toBe(true);
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Your handle' })).toBeNull(), WAIT);
  expect(button('Connect Bluesky / atproto')).not.toBeNull();
  expect(button('Connect Discord')).not.toBeNull();

  await press('Connect Bluesky / atproto');
  await userEvent.type(handle(), '@Name.bsky.social');
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(begun).toHaveBeenCalledWith('atproto', expect.objectContaining({ purpose: 'connect', handle: '@Name.bsky.social' })), WAIT);
  await connected(fake, demo, 'atproto', 'Bluesky', 'Bluesky / atproto');

  leave();
  const other = world();
  const asked = vi.spyOn(other.fake, 'beginProvider');
  open(other.fake);
  await press('Connect Bluesky / atproto');
  await userEvent.click(await screen.findByRole('button', { name: 'Go to Bluesky' }, WAIT));
  await waitFor(() => expect(asked).toHaveBeenCalledWith('atproto', expect.objectContaining({ purpose: 'connect', handle: null })), WAIT);
  await connected(other.fake, other.demo, 'atproto', 'Bluesky', 'Bluesky / atproto');
});

test('4. a handle that is none is said, marked, and left standing', async () => {
  const { fake } = world();
  open(fake);
  await press('Connect Bluesky / atproto');
  await userEvent.type(await screen.findByRole('textbox', { name: 'Your handle' }, WAIT), 'name');
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await said('alert', 'Type your whole handle, such as name.bsky.social.');
  expect(handle()).toHaveAttribute('aria-invalid', 'true');
  expect(handle()).toHaveValue('name');
});

test('5. Disconnect takes one press, with no question first', async () => {
  const { fake, demo } = world();
  fake.seed.connection(demo.me, 'discord', 'test-discord');
  open(fake);
  await press('Disconnect Discord');
  await said('status', 'Discord is disconnected.');
  await waitFor(() => expect(button('Connect Discord')).not.toBeNull(), WAIT);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(fake.connectionsOf(demo.me)).toEqual([]);
});

test('6. an account another player holds is refused, and nothing is connected', async () => {
  const { fake, demo } = world();
  fake.seed.connection(demo.other, 'discord', 'test-discord');
  open(fake);
  await press('Connect Discord');
  await said('alert', 'That Discord account is already connected to another account here.');
  atAccountSection();
  await findRow();
  await waitFor(() => expect(button('Connect Discord')).not.toBeNull(), WAIT);
  expect(fake.connectionsOf(demo.me)).toEqual([]);
});

test('7. canceled there comes back to Settings with why, and a provider that is down is said where it was pressed', async () => {
  const first = world();
  first.fake.seed.provider('discord', 'canceled');
  open(first.fake);
  await press('Connect Discord');
  await said('alert', 'Discord was not connected, because it was canceled there.');
  atAccountSection();
  expect(first.fake.connectionsOf(first.demo.me)).toEqual([]);

  leave();
  const { fake, demo } = world();
  fake.seed.provider('discord', 'down');
  const finished = vi.spyOn(fake, 'finishProvider');
  open(fake);
  await press('Connect Discord');
  await said('alert', 'Discord did not answer. Try again, or use your email.');
  await settle();
  atAccountSection();
  expect(finished).not.toHaveBeenCalled();
  expect(fake.connectionsOf(demo.me)).toEqual([]);
});

/** The page's own link to `path`: the menu bar has links of its own. */
const inPage = (path: string) => Array.from(document.querySelectorAll(`a[href^="${path}"]`)).filter((a) => a.closest('nav, header') === null);

test('8. a trip this browser did not begin does not finish, signed in or out', async () => {
  for (const [signedIn, way] of [[true, '/settings'], [false, '/sign-in']] as const) {
    const { fake } = world();
    if (!signedIn) await fake.signOut();
    const finished = vi.spyOn(fake, 'finishProvider');
    open(fake, '/connect?state=x&code=y');
    await waitFor(() => expect(page()).toContain(NOT_FINISHED), WAIT);
    await waitFor(() => expect(inPage(way).length, `a link to ${way} in the page`).toBeGreaterThan(0), WAIT);
    await settle();
    expect(finished).not.toHaveBeenCalled();
    leave();
  }
});

/**
 * The app over the same instance listing no provider. The app takes the instance from its module, frozen there, so the module is
 * read afresh with that one object left open, and the app and the fake are read after it.
 */
async function withNoProviders() {
  vi.resetModules();
  const freeze = Object.freeze.bind(Object);
  const spy = vi.spyOn(Object, 'freeze').mockImplementation(<T,>(o: T): Readonly<T> =>
    (o !== null && typeof o === 'object' && (o as { key?: unknown }).key === 'divided-world' ? o : freeze(o)));
  const { instance: fresh } = await import('../../instances/divided-world/index.ts');
  spy.mockRestore();
  (fresh as unknown as { providers: readonly string[] }).providers = [];
  const lib = await import('@testing-library/react');
  const { App: FreshApp } = await import('./App.tsx');
  const fakes = await import('../../engine/ui/data/fake.ts');
  const demos = await import('./demo.ts');
  const { fallbackSettings: base } = await import('./data/settings.ts');
  const fake = fakes.createFake({ instance: fresh, settings: base });
  const demo = demos.seedDemo(fake);
  return { lib, App: FreshApp, fake, demo };
}

test('9. an instance with no providers has no row [holds]', async () => {
  const { lib, App: Bare, fake, demo } = await withNoProviders();
  fake.signInAs(demo.me);
  window.history.pushState(null, '', SETTINGS);
  lib.render(<Bare api={fake} />);
  expect(await lib.screen.findByText('demo-player@example.test', {}, WAIT)).toBeInTheDocument();
  await settle();
  expect(lib.screen.queryByRole('group', { name: 'Connected accounts' })).toBeNull();
  expect(lib.screen.queryByRole('button', { name: /^Connect (?:Bluesky|Discord)/u })).toBeNull();
  lib.cleanup();
}, 60_000);
