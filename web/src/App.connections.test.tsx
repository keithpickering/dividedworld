/**
 * The connect screens past what the plan's acceptance tests hold: the deployed build is dark, a trip is finished once, a lost or
 * refused answer ends in a sentence, and no control is left pending or loses focus.
 */
import { StrictMode } from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LOAD_LIMIT_MS } from '../../engine/ui/ahead.ts';
import { createFake, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';
import { isGlass } from './glass-paths.ts';

const WAIT = { timeout: 4_000 };
const SETTINGS = '/settings?section=account';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ').trim();

function world(): { fake: Fake; demo: Demo } {
  const fake = createFake({ instance, settings: fallbackSettings });
  const demo = seedDemo(fake);
  fake.signInAs(demo.me);
  return { fake, demo };
}
function open(fake: Fake, path = SETTINGS, strict = false): void {
  window.history.pushState(null, '', path);
  render(strict ? <StrictMode><App api={fake} /></StrictMode> : <App api={fake} />);
}
const row = () => screen.findByRole('group', { name: 'Connected accounts' }, WAIT);
const press = async (name: string) => userEvent.click(await within(await row()).findByRole('button', { name }, WAIT));
const said = (role: 'status' | 'alert', sentence: string) => waitFor(() => expect(screen.queryAllByRole(role).map(words).join('|')).toContain(sentence), WAIT);

test('a trip is finished once, even when React runs every effect twice', async () => {
  const { fake } = world();
  const finished = vi.spyOn(fake, 'finishProvider');
  open(fake, SETTINGS, true);
  await press('Connect Discord');
  await said('status', 'Discord is connected.');
  await settle();
  expect(finished).toHaveBeenCalledTimes(1);
  expect(finished.mock.calls[0]![1]).toMatchObject({ code: expect.any(String), state: expect.any(String) });
});

test('the word is said once, and not on a later visit', async () => {
  const { fake } = world();
  open(fake);
  await press('Connect Discord');
  await said('status', 'Discord is connected.');
  await userEvent.click(screen.getByRole('link', { name: 'Sound' }));
  await screen.findByRole('heading', { name: 'Sound' }, WAIT);
  /* The section left is inert for a moment before it is gone, out of reach of a role query, and is the same one if it is turned back to. */
  await waitFor(() => expect(document.querySelector('.kb-connected')).toBeNull(), WAIT);
  await userEvent.click(screen.getByRole('link', { name: 'Account' }));
  await row();
  await settle();
  expect(document.body.textContent).not.toContain('Discord is connected.');
});

test('a finish that throws ends in a sentence on Settings', async () => {
  const { fake } = world();
  vi.spyOn(fake, 'finishProvider').mockRejectedValue(new Error('lost'));
  open(fake);
  await press('Connect Discord');
  await said('alert', 'No answer came back');
  expect(window.location.pathname).toBe('/settings');
});

test('a finish that never answers ends in a sentence on Settings', async () => {
  const { fake } = world();
  vi.spyOn(fake, 'finishProvider').mockReturnValue(new Promise<never>(() => {}));
  open(fake);
  const button = await within(await row()).findByRole('button', { name: 'Connect Discord' }, WAIT);
  const real = globalThis.setTimeout;
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => real(fn, ms === LOAD_LIMIT_MS ? 500 : ms)) as typeof setTimeout);
  await userEvent.click(button);
  await said('alert', 'No answer came back');
  expect(window.location.pathname).toBe('/settings');
});

test('what one account\'s trip came to is never told to another that signed in meanwhile', async () => {
  const { fake, demo } = world();
  let answer: (v: Awaited<ReturnType<Fake['finishProvider']>>) => void = () => {};
  const finished = vi.spyOn(fake, 'finishProvider').mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  open(fake);
  await press('Connect Discord');
  await waitFor(() => expect(finished).toHaveBeenCalledTimes(1), WAIT);
  act(() => fake.signInAs(demo.other));
  await waitFor(() => expect(document.body.textContent).toContain('That did not finish. Start again.'), WAIT);
  await act(async () => { answer({ ok: true, value: { connected: 'discord' } }); });
  await settle();
  expect(document.body.textContent).not.toContain('Discord is connected.');
  expect(finished).toHaveBeenCalledTimes(1);
});

test('a start given up by Cancel moves nobody when it answers, and keeps no trip', async () => {
  const { fake } = world();
  let answer: (v: Awaited<ReturnType<Fake['beginProvider']>>) => void = () => {};
  vi.spyOn(fake, 'beginProvider').mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  const finished = vi.spyOn(fake, 'finishProvider');
  open(fake);
  await press('Connect Bluesky / atproto');
  await userEvent.click(await screen.findByRole('button', { name: 'Go to Bluesky' }, WAIT));
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('button', { name: 'Connect Bluesky / atproto' })).not.toHaveAttribute('aria-busy', 'true');
  await act(async () => { answer({ ok: true, value: { url: '/connect?state=x&code=y', hold: 'h' } }); });
  await settle();
  expect(window.location.pathname).toBe('/settings');
  expect(localStorage.getItem('kb-connect-trip')).toBeNull();
  /* A trip begun here would be walked whole by now, and back at Settings. */
  expect(finished).not.toHaveBeenCalled();
});

test('what a trip came to is said even where the connections could not be read', async () => {
  const { fake } = world();
  open(fake);
  await within(await row()).findByRole('button', { name: 'Connect Discord' }, WAIT);
  vi.spyOn(fake, 'myConnections').mockRejectedValue(new Error('x'));
  await press('Connect Discord');
  await said('status', 'Discord is connected.');
  expect(words(await row())).toContain('could not be read right now');
});

test('/connect with nothing sent back is a glass page that says so', async () => {
  expect(isGlass('/connect')).toBe(true);
  open(world().fake, '/connect');
  await waitFor(() => expect(document.body.textContent).toContain('That did not finish. Start again.'), WAIT);
});

test('a trip that is over is not told again by a later visit to /connect', async () => {
  const { fake } = world();
  open(fake);
  await press('Connect Discord');
  await said('status', 'Discord is connected.');
  await settle();
  act(() => { window.history.pushState(null, '', '/connect'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await said('status', 'That did not finish. Start again.');
  await settle();
  expect(window.location.pathname).toBe('/connect');
});

test('a start that is never answered says so where it was pressed', async () => {
  const { fake } = world();
  vi.spyOn(fake, 'beginProvider').mockRejectedValue(new Error('lost'));
  open(fake);
  await press('Connect Discord');
  await said('alert', 'That did not start. Try again.');
  expect(await within(await row()).findByRole('button', { name: 'Connect Discord' })).not.toHaveAttribute('aria-busy', 'true');
});

test('each button wears its own company\'s mark, and only the way pressed waits', async () => {
  const { fake } = world();
  vi.spyOn(fake, 'beginProvider').mockReturnValue(new Promise(() => {}));
  open(fake);
  const mark = async (name: string) => (await within(await row()).findByRole('button', { name }, WAIT)).querySelector('img')?.getAttribute('src');
  expect(await mark('Connect Bluesky / atproto')).toContain('bluesky-butterfly-white');
  expect(await mark('Connect Discord')).toContain('discord-symbol-white');
  await press('Connect Bluesky / atproto');
  await userEvent.type(await screen.findByRole('textbox', { name: 'Your handle' }, WAIT), 'name.bsky.social{Enter}');
  const [go, on] = [screen.getByRole('button', { name: 'Go to Bluesky' }), screen.getByRole('button', { name: 'Continue' })];
  await waitFor(() => expect(on).toHaveAttribute('aria-busy', 'true'), WAIT);
  expect(go).not.toHaveAttribute('aria-busy', 'true');
  expect(go).toHaveAttribute('aria-disabled', 'true');
});

test('a sign-in trip is not finished here: nothing is asked', async () => {
  const { fake } = world();
  const finished = vi.spyOn(fake, 'finishProvider');
  localStorage.setItem('kb-connect-trip', JSON.stringify({ hold: 'h', provider: 'discord', purpose: 'sign-in', page: '/sign-in', next: null, at: fake.now() }));
  open(fake, '/connect?state=x&code=y');
  await waitFor(() => expect(document.body.textContent).toContain('That did not finish. Start again.'), WAIT);
  await settle();
  expect(finished).not.toHaveBeenCalled();
  expect(window.location.search).toBe('');
});

test('a second press begins nothing, and a page restored from the back cache releases the button', async () => {
  const { fake } = world();
  const begun = vi.spyOn(fake, 'beginProvider').mockResolvedValue({ ok: true, value: { url: 'https://provider.example/a', hold: 'h' } });
  const assign = vi.fn();
  const real = window.location;
  open(fake);
  const button = await within(await row()).findByRole('button', { name: 'Connect Discord' }, WAIT);
  vi.spyOn(window, 'location', 'get').mockReturnValue({ ...real, href: real.href, origin: real.origin, pathname: real.pathname, search: real.search, hash: real.hash, assign } as Location);
  await userEvent.click(button);
  await userEvent.click(button);
  await waitFor(() => expect(assign).toHaveBeenCalledTimes(1), WAIT);
  expect(begun).toHaveBeenCalledTimes(1);
  expect(button).toHaveAttribute('aria-busy', 'true');
  const back = new Event('pageshow') as PageTransitionEvent;
  Object.defineProperty(back, 'persisted', { value: true });
  act(() => { window.dispatchEvent(back); });
  expect(button).not.toHaveAttribute('aria-busy', 'true');
  /* A provider's app that takes the address leaves this page where it is: coming back to it releases the button too. */
  await userEvent.click(button);
  await waitFor(() => expect(assign).toHaveBeenCalledTimes(2), WAIT);
  expect(button).toHaveAttribute('aria-busy', 'true');
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(button).not.toHaveAttribute('aria-busy', 'true');
});

test('a disconnect that fails says so and releases the button; one that works moves focus to Connect', async () => {
  const { fake, demo } = world();
  fake.seed.connection(demo.me, 'discord', 'test-discord');
  const gone = vi.spyOn(fake, 'disconnectProvider').mockResolvedValueOnce({ ok: false, error: 'That could not be done right now. Try again.' });
  open(fake);
  await press('Disconnect Discord');
  await said('alert', 'That could not be done right now.');
  const again = within(await row()).getByRole('button', { name: 'Disconnect Discord' });
  expect(again).not.toHaveAttribute('aria-busy', 'true');
  await userEvent.click(again);
  await waitFor(async () => expect(within(await row()).getByRole('button', { name: 'Connect Discord' })).toHaveFocus(), WAIT);
  expect(gone).toHaveBeenCalledTimes(2);
});

test('Cancel puts focus back on Bluesky, and typing clears the refusal', async () => {
  const { fake } = world();
  open(fake);
  await press('Connect Bluesky / atproto');
  const field = await screen.findByRole('textbox', { name: 'Your handle' }, WAIT);
  await userEvent.type(field, 'name{Enter}');
  await said('alert', 'Type your whole handle');
  expect(field).toHaveAccessibleDescription('Type your whole handle, such as name.bsky.social.');
  expect(field).toHaveAttribute('autocapitalize', 'none');
  expect(field).toHaveAttribute('spellcheck', 'false');
  await userEvent.type(field, '.');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(field).not.toHaveAttribute('aria-invalid');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Connect Bluesky / atproto' })).toHaveFocus(), WAIT);
});

test('Cancel takes the refusal with it', async () => {
  const { fake } = world();
  open(fake);
  await press('Connect Bluesky / atproto');
  await userEvent.type(await screen.findByRole('textbox', { name: 'Your handle' }, WAIT), 'name{Enter}');
  await said('alert', 'Type your whole handle');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await screen.findByRole('button', { name: 'Connect Bluesky / atproto' }, WAIT);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('connections that could not be read are said so, and the rest of the section draws', async () => {
  const { fake } = world();
  vi.spyOn(fake, 'myConnections').mockRejectedValue(new Error('x'));
  open(fake);
  await waitFor(async () => expect(words(await row())).toContain('Your connected accounts could not be read right now. Reload the page to try again.'), WAIT);
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
});

test('deployed, there is no row, nothing is asked for, and /connect is no page', async () => {
  vi.resetModules();
  vi.doMock('../../engine/ui/where.ts', () => ({ WHERE: 'deployed', whereOf: () => 'deployed' }));
  const lib = await import('@testing-library/react');
  const { App: Dark } = await import('./App.tsx');
  const fakes = await import('../../engine/ui/data/fake.ts');
  const demos = await import('./demo.ts');
  const { instance: fresh } = await import('../../instances/divided-world/index.ts');
  const { fallbackSettings: base } = await import('./data/settings.ts');
  const fake = fakes.createFake({ instance: fresh, settings: base });
  fake.signInAs(demos.seedDemo(fake).me);
  const read = vi.spyOn(fake, 'myConnections');
  window.history.pushState(null, '', SETTINGS);
  lib.render(<Dark api={fake} />);
  expect(await lib.screen.findByText('demo-player@example.test', {}, WAIT)).toBeInTheDocument();
  await settle();
  expect(lib.screen.queryByRole('group', { name: 'Connected accounts' })).toBeNull();
  expect(read).not.toHaveBeenCalled();
  lib.cleanup();
  window.history.pushState(null, '', '/connect?state=x&code=y');
  lib.render(<Dark api={fake} />);
  await lib.waitFor(() => expect(document.body.textContent).toContain("There is no page at this address."), WAIT);
  expect(document.body.textContent).not.toContain('That did not finish.');
  lib.cleanup();
  vi.doUnmock('../../engine/ui/where.ts');
}, 60_000);

test('a provider disconnected here comes back where a fresh read still shows it', async () => {
  const { fake, demo } = world();
  fake.seed.connection(demo.me, 'discord', 'test-discord');
  /* Answered as done and not done, as where another tab connected it again before the read. */
  vi.spyOn(fake, 'disconnectProvider').mockResolvedValue({ ok: true, value: { disconnected: 'discord' } });
  open(fake);
  await press('Disconnect Discord');
  await said('status', 'Discord is disconnected.');
  expect(await within(await row()).findByRole('button', { name: 'Disconnect Discord' }, WAIT)).toBeInTheDocument();
  expect(within(await row()).queryByRole('button', { name: 'Connect Discord' })).toBeNull();
});
