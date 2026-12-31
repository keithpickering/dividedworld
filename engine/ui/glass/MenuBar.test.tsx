/**
 * The menu bar on every glass page (the web plan's glass amendment to Task 3, and the glass plan's
 * section 8): Back to the board with its Esc key, then the pages, the current one marked; signed
 * out, Back alone.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { useNavigate, useRouterInternals } from '../router.tsx';
import { Routes, type Route } from '../routes.tsx';
import { buildWorld, renderIn, renderInWorld } from '../test-world.tsx';
import { boardPlace, forgetBoard, rememberBoard } from './back.ts';
import fs from 'node:fs';
import path from 'node:path';
import { borderContrast, tokenDefaults } from './border-contrast.ts';
import { MenuBar } from './MenuBar.tsx';
import { menuEntries } from './menu.ts';
import { GLASS_NAV } from './nav.ts';
import { CUE_WORLD, heard } from './cue-recorder.ts';

/* The flag's one read is WHERE: a test sets it to 'deployed' to draw the bar as a deployed build does. */
const where = vi.hoisted(() => ({ value: 'dev' as string }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));
vi.mock('../audio/mixer.ts', async (orig) => (await import('./cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

const signedIn = (fake: Fake) => fake.signInAs(fake.seed.account('me'));

const bar = () => screen.getByRole('navigation', { name: 'Menu' });
/* The tabs' words, in the menu's own order (menu.ts), in the test world's copy; no spec keeps a list of its own. */
const entries = (admin: boolean) => menuEntries({ market: 'Market', vending: 'Shop', trading: 'Trading Post' }, admin);
const BACK = 'Back to the board';
/* The bar's own links: a group's strip, inside the bar too, is no tab. */
const tabs = () => within(bar()).getAllByRole('link').filter((a) => !a.closest('.kb-glass-menu-strip')).map((a) => a.textContent?.trim());

/** The strip's geometry, which jsdom does not lay out: a strip 200 wide (or `width`) holding tabs 90 wide every 100, 50 from the window's edge, its scroll position kept in `at`. */
function laidOut(width = 200) {
  const at = { left: 0 };
  const scrollTo = vi.fn((o: { left: number }) => { at.left = o.left; });
  const scrollIntoView = vi.fn();
  const scrollWindow = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const restores: (() => void)[] = [];
  const define = (key: string, value: PropertyDescriptor) => {
    const was = Object.getOwnPropertyDescriptor(Element.prototype, key);
    Object.defineProperty(Element.prototype, key, { configurable: true, ...value });
    restores.push(() => { if (was) Object.defineProperty(Element.prototype, key, was); else delete (Element.prototype as unknown as Record<string, unknown>)[key]; });
  };
  const isStrip = (el: Element) => el.classList.contains('kb-glass-menu-list');
  const slot = (el: Element) => { const li = el.closest('li'); return li?.parentElement ? [...li.parentElement.children].indexOf(li) : 0; };
  const box = (left: number, width: number): DOMRect => ({ left, right: left + width, top: 0, bottom: 40, width, height: 40, x: left, y: 0, toJSON: () => ({}) });
  define('clientWidth', { get(this: Element) { return isStrip(this) ? width : 0; } });
  define('scrollWidth', { get(this: Element) { return isStrip(this) ? this.children.length * 100 : 0; } });
  define('scrollLeft', { get(this: Element) { return isStrip(this) ? at.left : 0; }, set(this: Element, v: number) { if (isStrip(this)) at.left = v; } });
  define('scrollTo', { value: scrollTo, writable: true });
  define('scrollIntoView', { value: scrollIntoView, writable: true });
  define('getBoundingClientRect', { value(this: Element): DOMRect { return isStrip(this) ? box(50, width) : this.closest('.kb-glass-menu-list') ? box(50 + slot(this) * 100 - at.left, 90) : box(0, 0); } });
  return { at, slot, scrollTo, scrollIntoView, scrollWindow, restore: () => { for (const r of restores.reverse()) r(); } };
}

beforeEach(() => { sessionStorage.clear(); forgetBoard(); });
afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-kb-motion');
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true });
});

describe('the menu bar', () => {
  test('Back to the board comes first, with Esc as its key, then the pages in the boards\' order', async () => {
    renderInWorld(<MenuBar />, { path: '/characters', seed: signedIn });
    const back = await within(bar()).findByRole('link', { name: 'Back to the board' });
    expect(back).toHaveAttribute('aria-keyshortcuts', 'Escape');
    expect(tabs()).toEqual([BACK, ...entries(false).map((e) => e.label)]);
  });
  test('Alerts and Updates are links to their pages, each the current page there and no other', async () => {
    const { unmount } = renderInWorld(<MenuBar />, { path: '/alerts', seed: signedIn });
    const alerts = await within(bar()).findByRole('link', { name: 'Alerts' });
    expect(alerts).toHaveAttribute('href', '/alerts');
    expect(alerts).toHaveAttribute('aria-current', 'page');
    expect(within(bar()).getByRole('link', { name: 'Updates' })).not.toHaveAttribute('aria-current');
    unmount();
    renderInWorld(<MenuBar />, { path: '/updates', seed: signedIn });
    const updates = await within(bar()).findByRole('link', { name: 'Updates' });
    expect(updates).toHaveAttribute('href', '/updates');
    expect(updates).toHaveAttribute('aria-current', 'page');
    expect(within(bar()).getByRole('link', { name: 'Alerts' })).not.toHaveAttribute('aria-current');
  });
  test('Guide is a link to the Strategy Guide, between My log and Updates, and the current page at /guide and no other', async () => {
    renderInWorld(<MenuBar />, { path: '/guide', seed: signedIn });
    const guide = await within(bar()).findByRole('link', { name: 'Guide' });
    expect(guide).toHaveAttribute('href', '/guide');
    expect(guide).toHaveAttribute('aria-current', 'page');
    expect(within(bar()).getByRole('link', { name: 'Updates' })).not.toHaveAttribute('aria-current');
    const order = entries(false).map((e) => e.key);
    const at = order.indexOf('log');
    expect(order.slice(at, at + 3)).toEqual(['log', 'guide', 'updates']);
    expect(tabs().slice(at + 1, at + 4)).toEqual(entries(false).slice(at, at + 3).map((e) => e.label));
  });
  test('the current page carries aria-current, the character pages under Characters and invites under Settings', async () => {
    const { unmount } = renderInWorld(<MenuBar />, { path: '/characters/new', seed: signedIn });
    expect(await within(bar()).findByRole('link', { name: 'Characters' })).toHaveAttribute('aria-current', 'page');
    expect(within(bar()).getByRole('link', { name: 'Settings' })).not.toHaveAttribute('aria-current');
    unmount();
    renderInWorld(<MenuBar />, { path: '/invites', seed: signedIn });
    expect(await within(bar()).findByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
    expect(within(bar()).getByRole('link', { name: 'Characters' })).not.toHaveAttribute('aria-current');
  });
  test('the Market tab goes to the Vending Machine, and is current on both of its pages', async () => {
    const { unmount } = renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
    const market = await within(bar()).findByRole('link', { name: 'Market' });
    expect(market).toHaveAttribute('href', '/vending');
    expect(market).not.toHaveAttribute('aria-current');
    unmount();
    const vending = renderInWorld(<MenuBar />, { path: '/vending', seed: signedIn });
    expect(await within(bar()).findByRole('link', { name: 'Market' })).toHaveAttribute('aria-current', 'page');
    expect(within(bar()).getByRole('link', { name: 'Characters' })).not.toHaveAttribute('aria-current');
    vending.unmount();
    renderInWorld(<MenuBar />, { path: '/trading', seed: signedIn });
    expect(await within(bar()).findByRole('link', { name: 'Market' })).toHaveAttribute('aria-current', 'page');
  });
  test('the tab\'s words are the instance\'s marketName, and the engine writes none of its own', async () => {
    renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn, copy: { marketName: 'Bazaar' } });
    expect(await within(bar()).findByRole('link', { name: 'Bazaar' })).toHaveAttribute('href', '/vending');
    expect(within(bar()).queryByRole('link', { name: 'Market' })).toBeNull();
  });
});

describe('the strip under the Market tab', () => {
  const strip = () => screen.getByRole('navigation', { name: 'Market' });
  const links = () => within(strip()).getAllByRole('link').map((a) => [a.textContent?.trim(), a.getAttribute('href'), a.getAttribute('aria-current')]);
  test('on the Vending Machine it holds the group\'s two pages, inside the bar, after the tab list, with the Vending Machine current', async () => {
    renderInWorld(<MenuBar />, { path: '/vending', seed: signedIn, copy: { shopName: 'Vending Machine' } });
    await within(bar()).findByRole('link', { name: 'Market' });
    expect(links()).toEqual([['Vending Machine', '/vending', 'page'], ['Trading Post', '/trading', null]]);
    expect(bar().contains(strip())).toBe(true);
    expect(bar().querySelector('.kb-glass-menu-list')!.compareDocumentPosition(strip()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(bar()).getAllByRole('navigation').length).toBe(1);
  });
  test('the strip is a bar pane of its own, and the bar\'s one seam lies after it, under it', async () => {
    renderInWorld(<MenuBar />, { path: '/vending', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Market' });
    expect(strip()).toHaveAttribute('data-kb-pane', 'bar');
    const seam = bar().querySelector('svg.kb-glass-seam')!;
    expect(strip().compareDocumentPosition(seam) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bar().querySelectorAll('svg.kb-glass-seam')).toHaveLength(1);
  });
  test('on the Trading Post the same two links stand, the Trading Post current, in the instance\'s words', async () => {
    renderInWorld(<MenuBar />, { path: '/trading', seed: signedIn, copy: { tradingPostName: 'Swap Meet', shopName: 'Shop', marketName: 'Bazaar' } });
    await within(bar()).findByRole('link', { name: 'Bazaar' });
    expect(within(screen.getByRole('navigation', { name: 'Bazaar' })).getAllByRole('link').map((a) => [a.textContent?.trim(), a.getAttribute('aria-current')])).toEqual([['Shop', null], ['Swap Meet', 'page']]);
  });
  test('no other page has a strip, and signed out there is none', async () => {
    const { unmount } = renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Market' });
    expect(screen.queryByRole('navigation', { name: 'Market' })).toBeNull();
    unmount();
    renderInWorld(<MenuBar />, { path: '/vending' });
    await within(bar()).findByRole('link', { name: 'Back to the board' });
    expect(screen.queryByRole('navigation', { name: 'Market' })).toBeNull();
  });
});

describe('the menu\'s list and the routes', () => {
  test('every address in the menu is the matching GLASS_NAV route, so a route changed in nav.ts cannot leave menu.ts stale', () => {
    const nav: Readonly<Record<string, string>> = { ...GLASS_NAV };
    for (const e of menuEntries({ market: 'M', vending: 'V', trading: 'T' }, true)) {
      expect(e.to, e.key).toBe(e.key === 'market' ? GLASS_NAV.vending : nav[e.key]);
      for (const p of e.pages) expect(p.to, p.key).toBe(nav[p.key]);
    }
  });
});

describe('the menu bar, continued', () => {
  test('Season goes to its own page, marked current there', async () => {
    const { unmount } = renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
    const season = await within(bar()).findByRole('link', { name: 'Season' });
    expect(season).toHaveAttribute('href', '/season');
    expect(season).not.toHaveAttribute('aria-current');
    unmount();
    renderInWorld(<MenuBar />, { path: '/season', seed: signedIn });
    expect(await within(bar()).findByRole('link', { name: 'Season' })).toHaveAttribute('aria-current', 'page');
    expect(within(bar()).getByRole('link', { name: 'Settings' })).not.toHaveAttribute('aria-current');
  });
  test('My log goes to the log, and is the current page there', async () => {
    const { unmount } = renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
    const log = await within(bar()).findByRole('link', { name: 'My log' });
    expect(log).toHaveAttribute('href', '/log');
    expect(log).not.toHaveAttribute('aria-current');
    unmount();
    renderInWorld(<MenuBar />, { path: '/log', seed: signedIn });
    expect(await within(bar()).findByRole('link', { name: 'My log' })).toHaveAttribute('aria-current', 'page');
  });
  test('signed out, the bar holds Back to the board alone: its tabs are a player\'s', async () => {
    renderInWorld(<MenuBar />, { path: '/sign-in' });
    await act(async () => {});
    expect(tabs()).toEqual(['Back to the board']);
  });
});

describe('going back', () => {
  function onPost() {
    document.body.insertAdjacentHTML('beforeend', '<article id="post-4"></article>');
    vi.spyOn(document.getElementById('post-4')!, 'getBoundingClientRect').mockReturnValue({ top: 20, bottom: 400, height: 380 } as DOMRect);
    Object.defineProperty(window, 'scrollY', { value: 900, configurable: true, writable: true });
    rememberBoard('/t/abc?page=2');
    document.getElementById('post-4')!.remove();
  }
  test('Back goes to the board\'s route and the post that was in view', async () => {
    onPost();
    renderInWorld(<MenuBar />, { path: '/characters', seed: signedIn });
    await userEvent.click(await within(bar()).findByRole('link', { name: 'Back to the board' }));
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/t/abc?page=2#post-4');
  });
  test('Esc does the same from anywhere on the page', async () => {
    onPost();
    renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Settings' });
    await userEvent.keyboard('{Escape}');
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/t/abc?page=2#post-4');
  });
  test('an Esc while the bar\'s tree is leaving (inert, held for an exit) is not the bar\'s', async () => {
    const { container } = renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Settings' });
    const leaving = document.createElement('div');
    leaving.setAttribute('inert', '');
    container.parentElement!.append(leaving);
    leaving.append(container);
    await userEvent.keyboard('{Escape}');
    expect(window.location.pathname).toBe('/settings');
  });
  test('the selected tab\'s underline is one element, and the same one after a change of tab', async () => {
    renderInWorld(<MenuBar />, { path: '/alerts', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Alerts' });
    const one = () => bar().querySelectorAll('.kb-glass-menu-underline');
    expect(one()).toHaveLength(1);
    const before = one()[0]!;
    expect(before.closest('li')).toHaveTextContent('Alerts');
    await userEvent.click(within(bar()).getByRole('link', { name: 'Settings' }));
    await waitFor(() => expect(within(bar()).getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page'));
    expect(one()).toHaveLength(1);
    expect(one()[0]!.closest('li')).toHaveTextContent('Settings');
  });
  test('with nothing kept, Back goes to the index', async () => {
    renderInWorld(<MenuBar />, { path: '/characters', seed: signedIn });
    expect(await within(bar()).findByRole('link', { name: 'Back to the board' })).toHaveAttribute('href', '/');
  });
  test('an Esc another control has handled, or one typed in a text field, stays on the page', async () => {
    renderInWorld(<><MenuBar /><input aria-label="Address" /></>, { path: '/settings', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Settings' });
    const handled = (e: KeyboardEvent) => { if (e.key === 'Escape') e.preventDefault(); };
    document.addEventListener('keydown', handled, true);
    await userEvent.keyboard('{Escape}');
    document.removeEventListener('keydown', handled, true);
    expect(window.location.pathname).toBe('/settings');
    await userEvent.click(screen.getByRole('textbox', { name: 'Address' }));
    await userEvent.keyboard('{Escape}');
    expect(window.location.pathname).toBe('/settings');
  });
});

describe('from the Task 1.4 reviews', () => {
  const here = () => window.location.pathname + window.location.search + window.location.hash;
  function kept() {
    document.body.insertAdjacentHTML('beforeend', '<article id="post-4"></article>');
    vi.spyOn(document.getElementById('post-4')!, 'getBoundingClientRect').mockReturnValue({ top: 20, bottom: 400, height: 380 } as DOMRect);
    Object.defineProperty(window, 'scrollY', { value: 900, configurable: true, writable: true });
    rememberBoard('/t/abc?page=2');
    document.getElementById('post-4')!.remove();
  }
  test('a held Esc (its repeats) and an Esc that ends an IME composition do not go back', async () => {
    kept();
    renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Settings' });
    fireEvent.keyDown(document.body, { key: 'Escape', repeat: true });
    expect(here()).toBe('/settings');
    fireEvent.keyDown(document.body, { key: 'Escape', isComposing: true });
    expect(here()).toBe('/settings');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(here()).toBe('/t/abc?page=2#post-4');
  });
  test('Back forgets the place it used, so a later glass page opened by address does not go back to it', async () => {
    kept();
    renderInWorld(<MenuBar />, { path: '/characters', seed: signedIn });
    await userEvent.click(await within(bar()).findByRole('link', { name: 'Back to the board' }));
    expect(boardPlace()).toBeNull();
  });
  test('a modified click on Back opens as the browser would, and keeps the place', async () => {
    kept();
    renderInWorld(<MenuBar />, { path: '/characters', seed: signedIn });
    const back = await within(bar()).findByRole('link', { name: 'Back to the board' });
    expect(back).toHaveAttribute('href', '/t/abc?page=2#post-4');
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      fireEvent.click(back, mod);
      expect(here()).toBe('/characters');
    }
    expect(boardPlace()).not.toBeNull();
  });
  test('a stored place with a post that is not a post id goes nowhere but the index', async () => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type: 'reload' } as unknown as PerformanceEntry]);
    sessionStorage.setItem('kb-glass-back', JSON.stringify({ href: '/t/abc', post: 'post-1"><img src=x>', scrollY: 0 }));
    renderInWorld(<MenuBar />, { path: '/characters', seed: signedIn });
    expect(await within(bar()).findByRole('link', { name: 'Back to the board' })).toHaveAttribute('href', '/');
  });
  /* The strip's reach is what a tab inside it is measured against: a row 200 wide holding tabs 90 wide every 100 (jsdom lays nothing out). */
  test('the current tab is scrolled into view by the strip alone, smoothly unless motion is reduced', async () => {
    const g = laidOut();
    try {
      const { unmount } = renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
      const settings = await within(bar()).findByRole('link', { name: 'Settings' });
      const end = (tab: HTMLElement) => g.slot(tab) * 100 + 90 - 200;
      /* The scroll is an effect after the commit that shows the link: waited for, not assumed done (it raced under load). */
      await waitFor(() => expect(g.scrollTo).toHaveBeenLastCalledWith({ left: end(settings), behavior: 'smooth' }));
      expect(g.scrollTo.mock.contexts.at(-1)).toBe(settings.closest('ul'));
      expect(g.at.left, 'the tab ends at the strip\'s end').toBe(end(settings));
      unmount();
      document.documentElement.setAttribute('data-kb-motion', 'reduce');
      g.at.left = 0;
      renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
      await within(bar()).findByRole('link', { name: 'Settings' });
      await waitFor(() => expect(g.scrollTo).toHaveBeenLastCalledWith({ left: end(settings), behavior: 'auto' }));
      expect(g.scrollIntoView, 'scrollIntoView would scroll every ancestor, the window included (#2922)').not.toHaveBeenCalled();
      expect(g.scrollWindow).not.toHaveBeenCalled();
    } finally { g.restore(); }
  });

  test('a tab before the strip\'s start is brought to its start', async () => {
    const g = laidOut();
    try {
      g.at.left = 10_000;
      renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
      const settings = await within(bar()).findByRole('link', { name: 'Settings' });
      await waitFor(() => expect(g.at.left).toBe(g.slot(settings) * 100));
    } finally { g.restore(); }
  });

  test('a tab wider than the strip (large text on a narrow phone) is brought to the strip\'s nearer edge', async () => {
    const g = laidOut(60);
    try {
      renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
      const settings = await within(bar()).findByRole('link', { name: 'Settings' });
      await waitFor(() => expect(g.at.left, 'its start at the strip\'s start').toBe(g.slot(settings) * 100));
    } finally { g.restore(); }
  });

  /* `past` is how far the strip is scrolled past the tab's start. */
  test.each([
    ['whole inside it', 200, -50], ['whole and at its start', 200, 0], ['whole and at its end', 200, -110],
    ['wider and over both edges', 60, 10], ['wider and at its start', 60, 0], ['wider and at its end', 60, 30],
  ])('the strip is left where it is with the tab %s', async (_, width, past) => {
    const g = laidOut(width);
    try {
      const first = renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
      const at = g.slot(await within(bar()).findByRole('link', { name: 'Settings' })) * 100 + past;
      first.unmount();
      g.at.left = at;
      g.scrollTo.mockClear();
      renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
      await within(bar()).findByRole('link', { name: 'Settings' });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(g.scrollTo).not.toHaveBeenCalled();
      expect(g.at.left).toBe(at);
    } finally { g.restore(); }
  });
});

describe('the ADMIN tab', () => {
  test('is not on a player\'s menu, and is the last tab on an admin\'s, going to the queue and marked current there', async () => {
    const { unmount } = renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Settings' });
    await waitFor(() => expect(tabs()).toEqual([BACK, ...entries(false).map((e) => e.label)]));
    expect(within(bar()).queryByRole('link', { name: 'Admin' })).toBeNull();
    unmount();
    renderInWorld(<MenuBar />, { path: '/admin/queue', seed: (fake) => fake.signInAs(fake.seed.account('boss', { admin: true })) });
    const admin = await within(bar()).findByRole('link', { name: 'Admin' });
    expect(admin).toHaveAttribute('href', '/admin/queue');
    expect(admin).toHaveAttribute('aria-current', 'page');
    expect(tabs()).toEqual([BACK, ...entries(true).map((e) => e.label)]);
  });

  test('the current Admin tab is scrolled into view once it arrives, since the admin flag is asked for after the first scroll', async () => {
    const g = laidOut();
    try {
      renderInWorld(<MenuBar />, { path: '/admin/queue', seed: (fake) => fake.signInAs(fake.seed.account('boss', { admin: true })) });
      const admin = await within(bar()).findByRole('link', { name: 'Admin' });
      await waitFor(() => expect(g.at.left).toBe(g.slot(admin) * 100 + 90 - 200));
    } finally { g.restore(); }
  });

  test('the tab list says how crowded it is, for the stylesheet to step the tabs down: many past five, most past eight (few is for an instance with five or fewer): a player\'s eight are many and an admin\'s nine most', async () => {
    const list = () => within(bar()).getAllByRole('list')[0]!;
    const { unmount } = renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Settings' });
    expect(list()).toHaveAttribute('data-kb-tabs', 'many');
    unmount();
    renderInWorld(<MenuBar />, { path: '/admin/queue', seed: (fake) => fake.signInAs(fake.seed.account('boss', { admin: true })) });
    await within(bar()).findByRole('link', { name: 'Admin' });
    expect(list()).toHaveAttribute('data-kb-tabs', 'most');
  });

  test('is not there signed out, where the bar holds Back alone', async () => {
    renderInWorld(<MenuBar />, { path: '/sign-in' });
    await within(bar()).findByRole('link', { name: 'Back to the board' });
    expect(tabs()).toEqual(['Back to the board']);
  });
});

/* The corner plate (CornerMeter.tsx), with the plan's flag lit: every move shows it, once it has been out for 150 ms. */
describe('the corner plate in the bar', () => {
  afterEach(() => { vi.useRealTimers(); document.documentElement.removeAttribute('data-kb-motion'); });
  const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const drawn = () => bar().querySelector('.kb-glass-menu-corner');
  const on = () => bar().querySelector('.kb-glass-menu-corner[data-kb-on]');

  async function mount(motion: 'full' | 'reduce' = 'full') {
    document.documentElement.setAttribute('data-kb-motion', motion);
    const resolves: Array<(d: unknown) => void> = [];
    const load = () => new Promise<unknown>((r) => { resolves.push(r); });
    let retry: () => void = () => undefined;
    function Retry() { retry = useRouterInternals().retry; return null; }
    const routes: Route[] = [
      { path: '/alerts', load, render: () => <p>alerts</p> },
      { path: '/season', load, render: () => <p>season words</p> },
    ];
    renderInWorld(<><MenuBar /><Retry /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Season' });
    const land = async () => { await act(async () => { resolves.splice(0).forEach((r) => r('doc')); }); };
    await land();
    await screen.findByText('alerts');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const season = () => act(async () => { fireEvent.click(within(bar()).getByRole('link', { name: 'Season' })); });
    return { land, season, retry: () => act(async () => { retry(); }) };
  }

  test('is a hidden span holding the plate and one meter', async () => {
    const at = await mount();
    await at.season();
    await tick(150);
    expect(on()).toHaveAttribute('aria-hidden', 'true');
    expect(on()!.querySelectorAll(':scope > .kb-glass-menu-plate > .kb-spinner')).toHaveLength(1);
  });

  test('stays in the document for its 180 ms slide out, then goes', async () => {
    const at = await mount();
    await at.season();
    /* Two steps: the 400 ms the plate is kept for starts in the render that shows it. */
    await tick(150);
    await tick(400);
    await at.land();
    expect(on()).toBeNull();
    await tick(179);
    expect(drawn()).not.toBeNull();
    await tick(1);
    expect(drawn()).toBeNull();
  });

  test('goes at once with motion off', async () => {
    const at = await mount('reduce');
    await at.season();
    /* Two steps: the 400 ms the plate is kept for starts in the render that shows it. */
    await tick(150);
    await tick(400);
    expect(on()).not.toBeNull();
    await at.land();
    expect(drawn()).toBeNull();
  });

  test('a press during the slide out brings the same element back', async () => {
    const at = await mount();
    await at.season();
    /* Two steps: the 400 ms the plate is kept for starts in the render that shows it. */
    await tick(150);
    await tick(400);
    const first = on();
    await at.land();
    await act(async () => { fireEvent.click(within(bar()).getByRole('link', { name: 'Alerts' })); });
    await tick(150);
    expect(on()).not.toBeNull();
    expect(on()).toBe(first);
    await tick(1000);
    expect(on()).toBe(first);
  });

  test('a silent re-read shows nothing', async () => {
    const at = await mount();
    await at.retry();
    await tick(1000);
    expect(drawn()).toBeNull();
  });
});

/* While the flag is dark the old corner stands, for the loads no control claims and for Back's and the tabs'. */
describe('a load the menu bar waits on, while the flag is dark', () => {
  beforeEach(() => { where.value = 'deployed'; });
  afterEach(() => { where.value = 'dev'; });

  test('a silent re-read shows no corner', async () => {
    let retry: () => void = () => undefined;
    function Retry() { retry = useRouterInternals().retry; return null; }
    let reads = 0;
    const routes: Route[] = [{ path: '/alerts', load: () => (reads++ === 0 ? Promise.resolve('doc') : new Promise<unknown>(() => undefined)), render: () => <p>alerts</p> }];
    renderInWorld(<><MenuBar /><Retry /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    await screen.findByText('alerts');
    await act(async () => { retry(); });
    expect(reads).toBe(2);
    expect(bar().querySelector('.kb-glass-menu-corner')).toBeNull();
  });

  function loading(paths: readonly string[]) {
    const resolves: Array<(d: unknown) => void> = [];
    const routes: Route[] = [
      { path: '/alerts', render: () => <p>alerts</p> },
      ...paths.map((path) => ({ path, load: () => new Promise<unknown>((r) => { resolves.push(r); }), render: () => <p>arrived</p> })),
    ];
    return { routes, land: async () => { await act(async () => { resolves.splice(0).forEach((r) => r('doc')); }); } };
  }
  const spinners = () => bar().querySelectorAll('.kb-spinner');
  const corner = () => bar().querySelector('.kb-glass-menu-corner[data-kb-old][data-kb-on] .kb-spinner');

  test('a strip link pressed toward a loading route is data-kb-pending, and the corner shows the one spinner', async () => {
    const { routes, land } = loading(['/trading']);
    renderInWorld(<><MenuBar /><Routes routes={routes} /></>, { path: '/vending', seed: signedIn });
    const post = await within(await screen.findByRole('navigation', { name: 'Market' })).findByRole('link', { name: 'Trading Post' });
    expect(post).not.toHaveAttribute('data-kb-pending');
    await userEvent.click(post);
    expect(post).toHaveAttribute('data-kb-pending');
    expect(corner()).not.toBeNull();
    expect(spinners()).toHaveLength(1);
    await land();
    await waitFor(() => expect(spinners()).toHaveLength(0));
  });

  test('a tab pressed toward a loading route is data-kb-pending and the corner shows the spinner, not the tab, until it lands', async () => {
    const { routes, land } = loading(['/season']);
    renderInWorld(<><MenuBar /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    const season = await within(bar()).findByRole('link', { name: 'Season' });
    expect(season).not.toHaveAttribute('data-kb-pending');
    expect(spinners()).toHaveLength(0);
    await userEvent.click(season);
    expect(within(bar()).getByRole('link', { name: 'Season' })).toHaveAttribute('data-kb-pending');
    expect(within(bar()).getByRole('link', { name: 'Season' }).querySelector('.kb-spinner')).toBeNull();
    expect(corner()).not.toBeNull();
    expect(within(bar()).getByRole('link', { name: 'Alerts' })).not.toHaveAttribute('data-kb-pending');
    await land();
    await waitFor(() => expect(spinners()).toHaveLength(0));
    expect(within(bar()).getByRole('link', { name: 'Season' })).not.toHaveAttribute('data-kb-pending');
  });

  test('a tab pressed is the only wait drawn: one spinner, in the corner', async () => {
    const { routes } = loading(['/season']);
    renderInWorld(<><MenuBar /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    await userEvent.click(await within(bar()).findByRole('link', { name: 'Season' }));
    expect(spinners()).toHaveLength(1);
    expect(corner()).not.toBeNull();
  });

  test('a tab draws nothing of its own while it waits: no slot, so its width never changes', async () => {
    const { routes } = loading(['/season']);
    renderInWorld(<><MenuBar /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    const season = await within(bar()).findByRole('link', { name: 'Season' });
    const before = season.innerHTML;
    await userEvent.click(season);
    expect(within(bar()).getByRole('link', { name: 'Season' }).innerHTML).toBe(before);
  });

  test('under reduced motion the corner spinner goes at once when the load lands, with no fade to wait on', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const { routes, land } = loading(['/season']);
    renderInWorld(<><MenuBar /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    await userEvent.click(await within(bar()).findByRole('link', { name: 'Season' }));
    expect(corner()).not.toBeNull();
    await land();
    expect(spinners()).toHaveLength(0);
  });

  test('with motion on, the corner spinner stays for its fade out after the load lands, marked as leaving', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    const { routes, land } = loading(['/season']);
    renderInWorld(<><MenuBar /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    await userEvent.click(await within(bar()).findByRole('link', { name: 'Season' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 150)); });
    await land();
    expect(bar().querySelector('.kb-glass-menu-corner:not([data-kb-on]) .kb-spinner')).not.toBeNull();
    await waitFor(() => expect(spinners()).toHaveLength(0));
  });

  test('with motion on, a wait that ends within a beat leaves no fade behind it', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    const { routes, land } = loading(['/season']);
    renderInWorld(<><MenuBar /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    await userEvent.click(await within(bar()).findByRole('link', { name: 'Season' }));
    await land();
    expect(spinners()).toHaveLength(0);
  });

  test('Esc\'s load is Back\'s: Back is pending and no other control, and the corner shows the one spinner', async () => {
    const { routes, land } = loading(['/']);
    renderInWorld(<><MenuBar /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    const back = await within(bar()).findByRole('link', { name: 'Back to the board' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(back).toHaveAttribute('data-kb-pending', '');
    expect(back.querySelector('.kb-spinner')).toBeNull();
    expect(spinners()).toHaveLength(1);
    expect(corner()).not.toBeNull();
    await land();
    await waitFor(() => expect(spinners()).toHaveLength(0));
  });

  test('Back is never read ahead: a press on it that is not let go reads nothing, where a tab\'s reads its page', async () => {
    const reads: string[] = [];
    const routes: Route[] = ['/', '/season'].map((path) => ({ path, load: () => { reads.push(path); return new Promise<unknown>(() => undefined); }, render: () => <p>arrived</p> }));
    routes.push({ path: '/alerts', render: () => <p>alerts</p> });
    renderInWorld(<><MenuBar /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    fireEvent.pointerDown(await within(bar()).findByRole('link', { name: 'Back to the board' }), { button: 0 });
    fireEvent.pointerDown(within(bar()).getByRole('link', { name: 'Season' }), { button: 0 });
    await waitFor(() => expect(reads).toEqual(['/season']));
  });

  test('an Esc while Back\'s load is out stops it and starts no other: the page stays', async () => {
    const calls: AbortSignal[] = [];
    const routes: Route[] = [
      { path: '/alerts', render: () => <p>alerts</p> },
      { path: '/', load: ({ signal }) => new Promise<unknown>(() => { calls.push(signal); }), render: () => <p>arrived</p> },
    ];
    renderInWorld(<><MenuBar /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Back to the board' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(calls).toHaveLength(1);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.aborted).toBe(true);
    expect(window.location.pathname).toBe('/alerts');
    await waitFor(() => expect(spinners()).toHaveLength(0));
  });

  test('a silent re-read of the shown page does not take the Esc: Back still goes', async () => {
    const calls: AbortSignal[] = [];
    let retry: () => void = () => undefined;
    function Retry() { retry = useRouterInternals().retry; return null; }
    let reads = 0;
    const routes: Route[] = [
      { path: '/alerts', load: () => (reads++ === 0 ? Promise.resolve('doc') : new Promise<unknown>(() => undefined)), render: () => <p>alerts</p> },
      { path: '/', load: ({ signal }) => new Promise<unknown>(() => { calls.push(signal); }), render: () => <p>arrived</p> },
    ];
    renderInWorld(<><MenuBar /><Retry /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    await screen.findByText('alerts');
    act(() => retry());
    expect(reads).toBe(2);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(calls).toHaveLength(1);
  });

  test('pressing Back with the mouse is Back\'s load too', async () => {
    const { routes } = loading(['/']);
    renderInWorld(<><MenuBar /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    await userEvent.click(await within(bar()).findByRole('link', { name: 'Back to the board' }));
    expect(within(bar()).getByRole('link', { name: 'Back to the board' })).toHaveAttribute('data-kb-pending', '');
    expect(spinners()).toHaveLength(1);
    expect(corner()).not.toBeNull();
  });

  test('a navigate with no source shows the spinner in the bar\'s corner, and it goes when the load lands', async () => {
    const { routes, land } = loading(['/season']);
    function Go() { const go = useNavigate(); return <button type="button" onClick={() => go('/season')}>go</button>; }
    renderInWorld(<><MenuBar /><Go /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Season' });
    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(corner()).not.toBeNull();
    expect(spinners()).toHaveLength(1);
    await land();
    expect(corner()).toBeNull();
  });

  test('a navigate naming a source no control has claimed shows the corner spinner too', async () => {
    const { routes } = loading(['/season']);
    function Go() { const go = useNavigate(); return <button type="button" onClick={() => go('/season', { source: 'nobody' })}>go</button>; }
    renderInWorld(<><MenuBar /><Go /><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Season' });
    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(corner()).not.toBeNull();
  });

  test('with boot holding admin: true the Admin tab shows and the menu bar asks isAdmin nothing', async () => {
    const fake = buildWorld();
    fake.signInAs(fake.seed.account('boss', { admin: true }));
    const boot = await fake.boot();
    const asked = vi.spyOn(fake, 'isAdmin');
    renderIn(fake, <MenuBar />, { path: '/season', boot });
    expect(await within(bar()).findByRole('link', { name: 'Admin' })).toBeInTheDocument();
    expect(asked).not.toHaveBeenCalled();
  });
});

describe('the Admin tab\'s marker', () => {
  const adminWorld = (stopped: readonly string[]) => (fake: Fake) => {
    fake.signInAs(fake.seed.account('boss', { admin: true }));
    for (const j of stopped) fake.seed.job(`kayfabb-${j}`, { lastOkAt: new Date(fake.clock.now() - 40 * 60_000).toISOString() });
  };
  test('names one stopped job in the tab\'s accessible name, and the marker itself is hidden from readers', async () => {
    renderInWorld(<MenuBar />, { path: '/admin/queue', seed: adminWorld(['conceal']) });
    const admin = await within(bar()).findByRole('link', { name: 'Admin, 1 job stopped' });
    expect(admin.querySelector('[data-kb-job-mark]')).toHaveAttribute('aria-hidden', 'true');
  });
  test('says how many when more than one has stopped', async () => {
    renderInWorld(<MenuBar />, { path: '/admin/queue', seed: adminWorld(['conceal', 'mail']) });
    expect(await within(bar()).findByRole('link', { name: 'Admin, 2 jobs stopped' })).toBeInTheDocument();
  });
  test('a player\'s bar never reads the jobs', async () => {
    const fake = buildWorld();
    signedIn(fake);
    const read = vi.spyOn(fake, 'jobStatus');
    renderIn(fake, <MenuBar />, { path: '/settings' });
    await within(bar()).findByRole('link', { name: 'Settings' });
    expect(read).not.toHaveBeenCalled();
  });
  test('the mark\'s border reaches 3:1 on the bar\'s dark ground with the tokens\' defaults', () => {
    const sheet = (name: string) => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(borderContrast(sheet('shell.css'), /\.kb-glass-job-mark/, tokenDefaults(sheet('tokens.css')), 0)).toBeGreaterThanOrEqual(3);
  });
  test('is absent while every job is running', async () => {
    renderInWorld(<MenuBar />, { path: '/admin/queue', seed: adminWorld([]) });
    const admin = await within(bar()).findByRole('link', { name: 'Admin' });
    expect(admin.querySelector('[data-kb-job-mark]')).toBeNull();
  });
});

describe('the menu bar\'s seam (the glass look plan, Task 5)', () => {
  test('is drawn along the bar\'s foot by one Seam, and the bar keeps neither its border nor its shadow', async () => {
    renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Settings' });
    const seam = bar().querySelector('svg.kb-glass-seam');
    expect(seam).not.toBeNull();
    expect(seam).toHaveAttribute('aria-hidden', 'true');
    expect(bar().querySelectorAll('svg.kb-glass-seam')).toHaveLength(1);
    const shell = fs.readFileSync(path.join(__dirname, 'shell.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = /\.kb-glass-menu\s*\{([^}]*)\}/.exec(shell)![1]!;
    expect(rule).not.toMatch(/border-bottom/);
    expect(rule).not.toMatch(/box-shadow/);
    expect(rule).toMatch(/var\(--kb-glass-ground\)/);
  });
  test('is a bar pane, the page\'s smoke under it', async () => {
    renderInWorld(<MenuBar surface="settings" />, { path: '/settings', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Settings' });
    expect(bar()).toHaveAttribute('data-kb-pane', 'bar');
    expect(bar().querySelector(':scope > .kb-smoke')).not.toBeNull();
  });
  test('draws no smoke of its own where the page names no surface', async () => {
    renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
    await within(bar()).findByRole('link', { name: 'Settings' });
    expect(bar().querySelector('.kb-smoke')).toBeNull();
  });
  describe('where its hot spot rests (rects mocked, since jsdom draws none)', () => {
    const rect = (left: number, width: number) => ({ x: left, y: 0, left, top: 0, right: left + width, bottom: 40, width, height: 40, toJSON: () => ({}) }) as DOMRect;
    /* The tab's and Back's boxes, and the bar's width, as the test moves them. */
    const at = { bar: 1000, tab: [300, 100] as [number, number], back: [20, 100] as [number, number] };
    const mock = () => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('nav[aria-label="Menu"], svg.kb-glass-seam')) return rect(0, at.bar);
      if (this.matches('[aria-current="page"]')) return rect(...at.tab);
      if (this.matches('.kb-glass-menu-back')) return rect(...at.back);
      return rect(0, 0);
    });
    const hotStop = () => {
      const stop = bar().querySelector('svg.kb-glass-seam linearGradient')!.querySelector('stop.kb-glass-seam-hot')!;
      return Math.round(Number(stop.getAttribute('offset')) * 1e4) / 1e4;
    };
    beforeEach(() => { at.bar = 1000; at.tab = [300, 100]; at.back = [20, 100]; });

    test('is under the current tab\'s middle', async () => {
      mock();
      renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
      await within(bar()).findByRole('link', { name: 'Settings' });
      await waitFor(() => expect(hotStop()).toBe(0.35));
    });
    test('is under Back\'s middle where no tab is current', async () => {
      mock();
      renderInWorld(<MenuBar />, { path: '/some/other/page', seed: signedIn });
      await within(bar()).findByRole('link', { name: 'Settings' });
      expect(bar().querySelector('[aria-current="page"]')).toBeNull();
      await waitFor(() => expect(hotStop()).toBe(0.07));
    });
    test('is measured again after the strip scrolls and after the window resizes', async () => {
      mock();
      renderInWorld(<MenuBar />, { path: '/settings', seed: signedIn });
      await within(bar()).findByRole('link', { name: 'Settings' });
      await waitFor(() => expect(hotStop()).toBe(0.35));
      at.tab = [500, 100];
      fireEvent.scroll(bar().querySelector('.kb-glass-menu-list')!);
      await waitFor(() => expect(hotStop()).toBe(0.55));
      at.bar = 500;
      at.tab = [200, 100];
      act(() => { window.dispatchEvent(new Event('resize')); });
      await waitFor(() => expect(hotStop()).toBe(0.5));
    });
  });
});

/* The tabs' notes (the glass sounds plan, Task 6): a press by pointer or key sounds the tab's index in the bar's entries as its step. */
describe('the menu bar\'s sounds', () => {
  beforeEach(() => { heard(); });
  test('a tab\'s step is its index in the bar\'s entries, by click and by Enter', async () => {
    renderInWorld(<MenuBar />, { path: '/alerts', seed: signedIn, ...CUE_WORLD });
    const at = (label: string) => entries(false).findIndex((e) => e.label === label);
    await userEvent.click(await within(bar()).findByRole('link', { name: 'Characters' }));
    await waitFor(() => expect(heard()).toEqual([`tab.major:${at('Characters')}`]));
    within(bar()).getByRole('link', { name: 'Settings' }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(heard()).toEqual([`tab.major:${at('Settings')}`]));
    expect(at('Settings')).toBeGreaterThan(at('Characters'));
  });
  test('a strip link sounds tab.minor with its index in the strip, and Back sounds nothing of its own', async () => {
    renderInWorld(<MenuBar />, { path: '/vending', seed: signedIn, ...CUE_WORLD });
    await within(bar()).findByRole('link', { name: 'Market' });
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Market' })).getByRole('link', { name: 'Trading Post' }));
    await waitFor(() => expect(heard()).toEqual(['tab.minor:1']));
    await userEvent.click(within(bar()).getByRole('link', { name: BACK }));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(heard()).toEqual([]);
  });
});
