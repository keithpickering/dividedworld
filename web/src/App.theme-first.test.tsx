/**
 * The first page waits for its theme, for a while, and wears one look once it is drawn (docs/plans/2026-12-29-one-move-in-design.md
 * section 2). The wait is the `themeIn` prop, which a unit test can settle or leave unsettled.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ReadFailure, type Boot, type Session } from '../../engine/ui/data/api.ts';
import { createFake } from '../../engine/ui/data/fake.ts';
import { forgetBoard } from '../../engine/ui/glass/back.ts';
import { LOAD_LIMIT_MS } from '../../engine/ui/router.tsx';
import { instance } from '../../instances/divided-world/index.ts';
import { App, lookFor, THEME_WAIT_MS } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo } from './demo.ts';

const root = document.documentElement;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  forgetBoard();
  window.history.pushState(null, '', '/');
  document.querySelector('link#kb-theme')?.remove();
  for (const a of ['data-kb-theme', 'data-kb-mode']) root.removeAttribute(a);
});
afterEach(() => { vi.useRealTimers(); });

const hud = () => screen.queryByRole('region', { name: 'Game HUD' });
/* The app's own timers are the test's to turn; its reads and chunks run on the real clock. */
const turns = () => act(() => new Promise<void>((r) => setImmediate(r)));
const until = async (done: () => boolean) => { for (let i = 0; i < 500 && !done(); i++) await turns(); expect(done()).toBe(true); };
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const fakeClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
const signedOut = () => createFake({ instance, settings: fallbackSettings });

describe('the first page and its theme', () => {
  test('a theme that never lands holds the page for THEME_WAIT_MS and no longer', async () => {
    expect(THEME_WAIT_MS).toBe(3000);
    fakeClock();
    const themeIn = vi.fn(() => new Promise<void>(() => {}));
    render(<App api={signedOut()} themeIn={themeIn} />);
    await until(() => themeIn.mock.calls.length > 0);
    await advance(THEME_WAIT_MS - 1);
    expect(hud()).toBeNull();
    await advance(1);
    expect(hud()).not.toBeNull();
  });

  test('the theme landing opens the page at once, and so does a rejection', async () => {
    for (const fail of [false, true]) {
      fakeClock();
      let done!: () => void;
      const themeIn = vi.fn(() => new Promise<void>((resolve, reject) => { done = fail ? () => reject(new Error('x')) : resolve; }));
      const { unmount } = render(<App api={signedOut()} themeIn={themeIn} />);
      await until(() => themeIn.mock.calls.length > 0);
      expect(hud()).toBeNull();
      await act(async () => { done(); });
      expect(hud()).not.toBeNull();
      unmount();
      vi.useRealTimers();
    }
  });

  test.each(['settings', 'indexPage'] as const)('the wait starts only when %s is in too', async (held) => {
    fakeClock();
    const fake = signedOut();
    /* Signed out the board's address asks for no document, so the route's case is a player's. */
    if (held === 'indexPage') seedDemo(fake);
    const real = fake[held].bind(fake) as (...args: unknown[]) => Promise<never>;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    vi.spyOn(fake, held).mockImplementation((async (...args: unknown[]) => { await gate; return real(...args); }) as never);
    const themeIn = vi.fn(() => new Promise<void>(() => {}));
    render(<App api={fake} themeIn={themeIn} />);
    for (let i = 0; i < 50; i++) await turns();
    await advance(THEME_WAIT_MS + 1000);
    expect(themeIn).not.toHaveBeenCalled();
    await act(async () => { release(); });
    await until(() => themeIn.mock.calls.length > 0);
    await advance(THEME_WAIT_MS - 1);
    expect(hud()).toBeNull();
    await advance(1);
    expect(hud()).not.toBeNull();
  });

  test('with boot in hand the page wears the account\'s look and never the device\'s first', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    await fake.setPreferences({ theme: 'hot-rod' });
    const seen: (string | null)[] = [];
    const watch = new MutationObserver((records) => { for (const r of records) seen.push(r.oldValue); });
    watch.observe(root, { attributes: true, attributeOldValue: true, attributeFilter: ['data-kb-theme'] });
    render(<App api={fake} />);
    await waitFor(() => expect(hud()).not.toBeNull());
    for (const r of watch.takeRecords()) seen.push(r.oldValue);
    watch.disconnect();
    expect(root.getAttribute('data-kb-theme')).toBe('hot-rod');
    expect(seen).not.toContain('house');
  });
});

describe('what the page asks for, and when', () => {
  test('the account\'s theme is on the page before its stylesheet is waited for', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    await fake.setPreferences({ theme: 'hot-rod' });
    const worn: (string | null)[] = [];
    render(<App api={fake} themeIn={() => { worn.push(root.getAttribute('data-kb-theme')); return Promise.resolve(); }} />);
    await waitFor(() => expect(hud()).not.toBeNull());
    expect(worn).toEqual(['hot-rod']);
  });

  test('a signed-out move between addresses of one look applies nothing', async () => {
    render(<App api={signedOut()} />);
    await waitFor(() => expect(hud()).not.toBeNull());
    /* A mark the next apply would take off. */
    root.setAttribute('data-kb-contrast', 'high');
    act(() => { window.history.pushState(null, '', '/t/anything'); window.dispatchEvent(new PopStateEvent('popstate')); });
    for (let i = 0; i < 20; i++) await turns();
    expect(root.getAttribute('data-kb-contrast')).toBe('high');
    act(() => { window.history.pushState(null, '', '/t/anything?theme=midnight'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await waitFor(() => expect(root.getAttribute('data-kb-theme')).toBe('midnight'));
    expect(root.hasAttribute('data-kb-contrast')).toBe(false);
  });
});

describe('an answer that comes too late', () => {
  test('preferences read for an account that has signed out put nothing on the page', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    const demo = seedDemo(fake);
    await fake.setPreferences({ theme: 'hot-rod' });
    const prefs = await fake.preferences();
    await fake.signOut();
    render(<App api={fake} />);
    await waitFor(() => expect(hud()).not.toBeNull());
    let answer!: () => void;
    const held = new Promise<void>((r) => { answer = r; });
    /* A signed-in page has no boot, and reads its preferences, where boot failed: a boot still out is a sign-in not yet taken. */
    vi.spyOn(fake, 'boot').mockRejectedValue(new ReadFailure('server'));
    const read = vi.spyOn(fake, 'preferences').mockImplementation(async () => { await held; return prefs; });
    act(() => { fake.signInAs(demo.me); });
    await waitFor(() => expect(read).toHaveBeenCalled());
    await act(async () => { await fake.signOut(); });
    await act(async () => { answer(); });
    for (let i = 0; i < 20; i++) await turns();
    expect(root.getAttribute('data-kb-theme')).toBe('house');
  });

  test('a load that failed keeps the reason it failed for, past the load limit', async () => {
    fakeClock();
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    vi.spyOn(fake, 'boot').mockRejectedValue(new ReadFailure('server'));
    render(<App api={fake} />);
    await until(() => screen.queryByText(/answered, but with an error/u) !== null);
    await advance(LOAD_LIMIT_MS);
    expect(screen.getByText(/answered, but with an error/u)).toBeInTheDocument();
  });
});

describe('lookFor', () => {
  const device = { pref: { theme: 'system', motion: 'system' }, remember: true };
  const out: Session = { signedIn: false, account: null, bar: null, conductAccepted: true };
  const me: Session = { signedIn: true, account: 'a1', bar: null, conductAccepted: true };
  const boot = { account: 'a1', preferences: { theme: 'hot-rod', motion: 'system' } } as unknown as Boot;

  test('signed in, the account\'s by boot, whatever the address names', () => {
    expect(lookFor(me, boot, '/', '?theme=midnight')).toEqual({ pref: boot.preferences, remember: true });
  });
  test('signed in with no boot, or with another account\'s, the device\'s', () => {
    expect(lookFor(me, null, '/', '?theme=midnight')).toEqual(device);
    expect(lookFor({ ...me, account: 'a2' }, boot, '/', '')).toEqual(device);
  });
  test('signed out, the address\'s, not remembered; else the device\'s', () => {
    expect(lookFor(out, null, '/', '?theme=midnight')).toEqual({ pref: { theme: 'midnight', mode: 'system', motion: 'system' }, remember: false });
    expect(lookFor(out, null, '/', 'mode=dark')).toEqual({ pref: { theme: 'default', mode: 'dark', motion: 'system' }, remember: false });
    expect(lookFor(out, null, '/', '')).toEqual(device);
  });
  test('signed out, a glass page naming none wears the kept board\'s', () => {
    sessionStorage.setItem('kb-glass-back', JSON.stringify({ href: '/?theme=midnight', post: null, scrollY: 0, thread: null }));
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type: 'reload' } as unknown as PerformanceEntry]);
    expect(lookFor(out, null, '/sign-in', '').pref).toMatchObject({ theme: 'midnight' });
    expect(lookFor(out, null, '/', '').pref).toEqual(device.pref);
    vi.restoreAllMocks();
  });
});
