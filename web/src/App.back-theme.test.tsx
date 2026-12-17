/**
 * Signed out, a glass page whose own address names no look wears the look of the board place its Back to the board returns
 * to, so Back's face (the active theme's board button) shows the page the visitor will land on (#1858). The glass page's own
 * address still wins where it names a look, and signed in the account wins over both.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../../engine/ui/data/fake.ts';
import { forgetBoard } from '../../engine/ui/glass/back.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { instanceUi } from '../../instances/divided-world/ui/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo } from './demo.ts';

const root = document.documentElement;
const hrefOf = (key: string): string => instanceUi.themes.find((t) => t.key === key)?.href ?? `no theme ${key}`;
const look = () => ({
  theme: root.getAttribute('data-kb-theme'),
  mode: root.getAttribute('data-kb-mode'),
  href: document.querySelector('link#kb-theme')?.getAttribute('href') ?? null,
});
const shows = (key: string, mode: 'light' | 'dark' | null) => waitFor(() => expect(look()).toEqual({ theme: key, mode, href: hrefOf(key) }));
const signedOut = () => createFake({ instance, settings: fallbackSettings });
const signIn = async () => within(await screen.findByRole('region', { name: 'Game HUD' })).findByRole('link', { name: 'Sign in' });
const back = async () => within(await screen.findByRole('navigation', { name: 'Menu' })).findByRole('link', { name: 'Back to the board' });
/** A move inside the app to `to`, as the browser's Forward would make it: the router reads it from popstate. */
const moveTo = (to: string) => act(() => { window.history.pushState(null, '', to); window.dispatchEvent(new PopStateEvent('popstate')); });

afterEach(() => { vi.restoreAllMocks(); });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  forgetBoard();
  window.history.pushState(null, '', '/');
  document.querySelector('link#kb-theme')?.remove();
  for (const a of ['data-kb-theme', 'data-kb-mode', 'data-kb-motion']) root.removeAttribute(a);
});

describe('signed out, a glass page wears the look of the board Back returns to', () => {
  test('from /?theme=midnight, Sign in shows Midnight on /sign-in, and Back returns to the themed front door', async () => {
    window.history.pushState(null, '', '/?theme=midnight');
    render(<App api={signedOut()} />);
    await shows('midnight', 'dark');
    await userEvent.click(await signIn());
    await waitFor(() => expect(window.location.pathname).toBe('/sign-in'));
    expect(window.location.search).not.toMatch(/[?&](?:theme|mode)=/u);
    await shows('midnight', 'dark');
    const link = await back();
    expect(link.getAttribute('href')).toBe('/?theme=midnight');
    await userEvent.click(link);
    await waitFor(() => expect(window.location.search).toBe('?theme=midnight'));
    await shows('midnight', 'dark');
  });

  test('the kept place\'s mode comes too: from /?theme=house&mode=dark, /sign-in shows House, dark', async () => {
    window.history.pushState(null, '', '/?theme=house&mode=dark');
    render(<App api={signedOut()} />);
    await shows('house', 'dark');
    await userEvent.click(await signIn());
    await waitFor(() => expect(window.location.pathname).toBe('/sign-in'));
    await shows('house', 'dark');
  });

  test('the glass page\'s own address wins: from /?theme=midnight, /sign-in?theme=blue-steel shows Blue Steel', async () => {
    window.history.pushState(null, '', '/?theme=midnight');
    render(<App api={signedOut()} />);
    await shows('midnight', 'dark');
    await userEvent.click(await signIn());
    await shows('midnight', 'dark');
    moveTo('/sign-in?theme=blue-steel');
    await shows('blue-steel', 'light');
    expect((await back()).getAttribute('href')).toBe('/?theme=midnight');
  });

  test('[holds] from a front door with no look, /sign-in shows House, following the device', async () => {
    render(<App api={signedOut()} />);
    await shows('house', null);
    await userEvent.click(await signIn());
    await waitFor(() => expect(window.location.pathname).toBe('/sign-in'));
    await shows('house', null);
  });

  test('[holds] a glass page opened with no board kept shows House, following the device', async () => {
    window.history.pushState(null, '', '/sign-in');
    render(<App api={signedOut()} />);
    expect((await back()).getAttribute('href')).toBe('/');
    await shows('house', null);
  });

  test('[holds] leaving the glass for a board address with no look shows House again', async () => {
    window.history.pushState(null, '', '/?theme=midnight');
    render(<App api={signedOut()} />);
    await userEvent.click(await signIn());
    await waitFor(() => expect(window.location.pathname).toBe('/sign-in'));
    moveTo('/');
    await shows('house', null);
  });
});

test('[holds] signed in, the account wins on a glass page entered from a themed address', async () => {
  window.history.pushState(null, '', '/?theme=midnight');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  const r = await fake.setPreferences({ theme: 'hot-rod' });
  if (!r.ok) throw new Error('the fake refused the preferences');
  render(<App api={fake} />);
  await waitFor(() => expect(look().theme).toBe('hot-rod'));
  moveTo('/updates');
  await screen.findByRole('heading', { level: 1, name: /Updates/u });
  expect(look().theme).toBe('hot-rod');
});

test('Back from the glass to the themed front door never wears House on the way', async () => {
  window.history.pushState(null, '', '/?theme=midnight');
  render(<App api={signedOut()} />);
  await userEvent.click(await signIn());
  await shows('midnight', 'dark');
  const seen: (string | null)[] = [];
  const watch = new MutationObserver(() => { seen.push(root.getAttribute('data-kb-theme')); });
  watch.observe(root, { attributes: true, attributeFilter: ['data-kb-theme'] });
  await userEvent.click(await back());
  await waitFor(() => expect(window.location.search).toBe('?theme=midnight'));
  await shows('midnight', 'dark');
  watch.disconnect();
  expect(seen).not.toContain('house');
});

test('a thread kept behind the glass lends its look, and Back from the glass never wears House on the way', async () => {
  const fake = createFake({ instance, settings: fallbackSettings });
  const demo = seedDemo(fake);
  await fake.signOut();
  window.history.pushState(null, '', `/t/${demo.thread}?theme=midnight`);
  render(<App api={fake} />);
  await userEvent.click(await signIn());
  await waitFor(() => expect(window.location.pathname).toBe('/sign-in'));
  await shows('midnight', 'dark');
  const seen: (string | null)[] = [];
  const watch = new MutationObserver(() => { seen.push(root.getAttribute('data-kb-theme')); });
  watch.observe(root, { attributes: true, attributeFilter: ['data-kb-theme'] });
  await userEvent.click(await back());
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/t\//u));
  await shows('midnight', 'dark');
  watch.disconnect();
  expect(seen).not.toContain('house');
});

test('a move between glass pages keeps the kept board\'s look: /sign-in to /register still shows Midnight', async () => {
  window.history.pushState(null, '', '/?theme=midnight');
  render(<App api={signedOut()} />);
  await userEvent.click(await signIn());
  await shows('midnight', 'dark');
  moveTo('/register');
  await waitFor(() => expect(window.location.pathname).toBe('/register'));
  await shows('midnight', 'dark');
  expect((await back()).getAttribute('href')).toBe('/?theme=midnight');
});

test('a reload of a glass page wears the look of the place kept in the tab before it', async () => {
  sessionStorage.setItem('kb-glass-back', JSON.stringify({ href: '/?theme=midnight', post: null, scrollY: 0, thread: null }));
  const real = performance.getEntriesByType.bind(performance);
  vi.spyOn(performance, 'getEntriesByType').mockImplementation((type: string) => (type === 'navigation' ? [{ type: 'reload' } as unknown as PerformanceEntry] : real(type)));
  window.history.pushState(null, '', '/sign-in');
  render(<App api={signedOut()} />);
  expect((await back()).getAttribute('href')).toBe('/?theme=midnight');
  await shows('midnight', 'dark');
});
