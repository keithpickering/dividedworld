import { expect, test, type Page } from '@playwright/test';
import { menuEntries } from '../engine/ui/glass/menu.ts';
import { open, type E2eWindow } from './glass-screens.ts';

/* The counts are the menu's own list (engine/ui/glass/menu.ts): the words in it are not read here. */
const NAMES = { market: 'Market', vending: 'Vending Machine', trading: 'Trading Post' };
const PLAYER_TABS = menuEntries(NAMES, false, true).length;
const ADMIN_TABS = menuEntries(NAMES, true, true).length;

/**
 * The menu bar holds an admin's tabs and Back on one row (board 37, the admin queue): the bar is as tall as a player's, every tab
 * stands at the same top, and where the tabs still do not fit, the row scrolls sideways with the current tab inside the bar.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1 });

const facts = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  const bar = document.querySelector('nav.kb-glass-menu')!.getBoundingClientRect();
  const tabs = [...document.querySelectorAll('.kb-glass-menu-tab')].map((t) => t.getBoundingClientRect());
  const current = document.querySelector('.kb-glass-menu-tab[aria-current="page"]')?.getBoundingClientRect();
  const list = document.querySelector('.kb-glass-menu-list')!;
  return {
    height: Math.round(bar.height), tops: [...new Set(tabs.map((t) => Math.round(t.top)))], count: tabs.length,
    current: current && { left: current.left, right: current.right }, bar: { left: bar.left, right: bar.right },
    scrolls: list.scrollWidth > list.clientWidth, fade: list.getAttribute('data-kb-fade'),
  };
});

/* Signed in as a new admin account, not open(asAdmin): that seeds the flag after the menu may have asked, and the menu does not ask again. */
async function asAdmin(page: Page) {
  await page.goto('/settings');
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  await page.evaluate(() => {
    const w = globalThis as E2eWindow;
    w.__kbFake.signInAs(w.__kbFake.seed.account('boss', { admin: true }));
  });
  await expect(page.getByRole('link', { name: 'Admin' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test('at 1440 an admin\'s tabs stand on the one row a player\'s do', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, { name: 'Settings', path: '/settings' });
  const player = await facts(page);
  expect(player.count).toBe(PLAYER_TABS);
  expect(player.scrolls).toBe(false);
  const other = await context.newPage();
  await other.setViewportSize({ width: 1440, height: 900 });
  await asAdmin(other);
  const admin = await facts(other);
  expect(admin.count).toBe(ADMIN_TABS);
  expect(admin.tops).toHaveLength(1);
  expect(admin.height).toBe(player.height);
  /* The step-down fits them before any scroll. */
  expect(admin.scrolls).toBe(false);
  expect(admin.fade).toBe('none');
});

test('at 834 an admin\'s tabs scroll in their strip, the current one inside the bar, and the strip fades where more wait', async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 900 });
  await asAdmin(page);
  await expect.poll(async () => (await facts(page)).scrolls).toBe(true);
  await expect.poll(async () => { const f = await facts(page); return f.current!.right <= f.bar.right && f.current!.left >= f.bar.left; }).toBe(true);
  await expect(page.locator('.kb-glass-menu-list')).toHaveAttribute('data-kb-fade', /^(start|end|both)$/u);
});

test('at 1440 a focused tab\'s ring lies inside the list\'s visible box', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await asAdmin(page);
  for (const label of ['Alerts', 'Admin']) {
    await page.getByRole('link', { name: label }).focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => {
      const tab = document.activeElement!;
      const cs = getComputedStyle(tab);
      const reach = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
      const r = tab.getBoundingClientRect();
      const l = document.querySelector('.kb-glass-menu-list')!.getBoundingClientRect();
      return { style: cs.outlineStyle, top: r.top - reach - l.top, bottom: l.bottom - (r.bottom + reach), left: r.left - reach - l.left, right: l.right - (r.right + reach) };
    });
    expect(ring.style).not.toBe('none');
    expect(Math.min(ring.top, ring.bottom)).toBeGreaterThanOrEqual(0);
    expect(label === 'Alerts' ? ring.left : ring.right).toBeGreaterThanOrEqual(0);
  }
});

test('at 1440 Back is clickable across its whole box, not under the list\'s ring room', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await asAdmin(page);
  const hit = await page.evaluate(() => {
    const back = document.querySelector('.kb-glass-menu-back')!;
    const r = back.getBoundingClientRect();
    /* The link is skewed: its layout box, not its wider bounding box, is what a click reaches at mid-height. */
    const at = document.elementFromPoint((r.left + r.right) / 2 + (back as HTMLElement).offsetWidth / 2 - 2, r.top + r.height / 2);
    return back.contains(at);
  });
  expect(hit).toBe(true);
});

test('at 834 under high contrast the edge fade does not mask the tabs', async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 900 });
  await asAdmin(page);
  const list = page.locator('.kb-glass-menu-list');
  await expect(list).toHaveAttribute('data-kb-fade', /^(start|end|both)$/u);
  expect(await list.evaluate((el) => getComputedStyle(el).maskImage)).not.toBe('none');
  await page.evaluate(() => document.documentElement.setAttribute('data-kb-contrast', 'high'));
  expect(await list.evaluate((el) => getComputedStyle(el).maskImage)).toBe('none');
});

test('at 834 the strip lies within the bar\'s content, its ring room taken back on both sides', async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 900 });
  await asAdmin(page);
  const got = await page.evaluate(() => {
    const l = document.querySelector('.kb-glass-menu-list')!.getBoundingClientRect();
    const b = document.querySelector('.kb-glass-menu-back')!.getBoundingClientRect();
    const row = document.querySelector('.kb-glass-menu-row')!.getBoundingClientRect();
    return { left: l.left - row.left, right: row.right - l.right, b: b.left };
  });
  expect(Math.abs(got.left)).toBeLessThan(2);
  expect(Math.abs(got.right)).toBeLessThan(2);
});

/* The strip under the Characters tab, beside the tabs that scroll (the Pound plan, Task 14): the end-to-end build has the Pound lit. */
test('at 390 the Characters strip holds its two pages beside the scrolling tabs, inside the window', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { name: 'The Pound', path: '/pound' });
  const got = await page.evaluate(async () => {
    await document.fonts.ready;
    const links = [...document.querySelectorAll('nav[aria-label="Characters"] a')];
    return {
      labels: links.map((a) => a.textContent?.trim()), current: links.map((a) => a.getAttribute('aria-current')),
      outside: links.filter((a) => { const r = a.getBoundingClientRect(); return r.left < 0 || r.right > document.documentElement.clientWidth; }).length,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(got).toEqual({ labels: ['My characters', 'The Pound'], current: [null, 'page'], outside: 0, sideways: 0 });
});

/* The strip under the Market tab, on the two pages of its group. */
const strip = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  const nav = document.querySelector('nav.kb-glass-menu')!;
  const group = nav.querySelector('nav[aria-label="Market"]');
  const links = group ? [...group.querySelectorAll('a')] : [];
  const tab = nav.querySelector('.kb-glass-menu-list a[aria-current="page"]')!.getBoundingClientRect();
  const first = links[0]?.getBoundingClientRect();
  return {
    labels: links.map((a) => a.textContent?.trim()), current: links.map((a) => a.getAttribute('aria-current')),
    height: Math.round(nav.getBoundingClientRect().height), stuck: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb-glass-menu-height')),
    tab: tab.left, first: first?.left, widths: links.map((a) => Math.round(a.getBoundingClientRect().width)),
    inside: group ? nav.contains(group) : false,
  };
});

for (const [name, path, current] of [['the Vending Machine', '/vending', 'Vending Machine'], ['the Trading Post', '/trading', 'Trading Post']] as const) {
  test(`at 1440 on ${name} the strip holds two links, ${current} current, under the Market tab's left edge`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, { name, path });
    const got = await strip(page);
    expect(got.labels).toEqual(['Vending Machine', 'Trading Post']);
    expect(got.current).toEqual(current === 'Vending Machine' ? ['page', null] : [null, 'page']);
    expect(got.inside).toBe(true);
    /*
     * Both are skewed, so their bounding boxes reach left of their layout boxes by half their height times the skew's tangent: 4.6px on the tab, 3.2px on the link.
     * The strip's spacer is measured in the frame after the tabs change size (MenuBar.tsx), and the display face swapping in narrows every tab as
     * `document.fonts.ready` resolves: read at once, the first link can stand one frame where the tab was before the swap (a CI run read it 26.5px off,
     * the Market tab's move). So the edge is read until it settles, and a strip that never follows the tab still fails.
     */
    await expect.poll(async () => { const now = await strip(page); return Math.abs(now.first! - now.tab); }).toBeLessThan(2.5);
    expect(got.stuck).toBe(got.height);
  });
}

test('the bar is as tall on the Trading Post as on the Vending Machine', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, { name: 'The Vending Machine', path: '/vending' });
  const vending = await strip(page);
  await page.getByRole('link', { name: 'Trading Post' }).click();
  await expect(page).toHaveURL(/\/trading/u);
  await expect(page.locator('nav[aria-label="Market"] a[aria-current="page"]')).toHaveText('Trading Post');
  const trading = await strip(page);
  expect(trading.height).toBe(vending.height);
  /* The bar is taller than a page's own bar by the strip, and the page's scroll padding is that height. */
  expect(trading.stuck).toBe(trading.height);
});

test('a control scrolled to on the Vending Machine stands at the strip\'s foot, the page having scrolled', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, { name: 'The Vending Machine', path: '/vending' });
  const got = await page.evaluate(async () => {
    const bar = document.querySelector('nav.kb-glass-menu')!;
    const doc = document.documentElement;
    /* A control with a screenful of page under it, so the scroll can put it at the top. */
    const target = [...document.querySelectorAll<HTMLElement>('main a[href], main button:not([disabled])')]
      .find((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().top + scrollY > 400 && doc.scrollHeight - (e.getBoundingClientRect().top + scrollY) > innerHeight)!;
    target.focus();
    target.scrollIntoView({ block: 'start' });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { scrolled: scrollY, gap: target.getBoundingClientRect().top - bar.getBoundingClientRect().bottom };
  });
  expect(got.scrolled).toBeGreaterThan(0);
  /* The page's scroll padding is the bar's height with the strip in it: the control stands at the bar's foot, not under it. */
  expect(Math.abs(got.gap)).toBeLessThan(2);
});

test('at 390 the strip\'s links share the width equally, and no other page has a strip', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { name: 'The Vending Machine', path: '/vending' });
  const got = await strip(page);
  expect(got.labels).toHaveLength(2);
  expect(Math.abs(got.widths[0]! - got.widths[1]!)).toBeLessThanOrEqual(1);
  /* They fill the bar's content inset: the first link's left and the last one's right stand on the tab row's content edges (the skew reaches 3.5px past a layout box). */
  const edges = await page.evaluate(() => {
    const row = document.querySelector('.kb-glass-menu-row')!.getBoundingClientRect();
    const links = [...document.querySelectorAll('nav[aria-label="Market"] a')].map((a) => a.getBoundingClientRect());
    return { left: links[0]!.left - row.left, right: row.right - links.at(-1)!.right };
  });
  expect(Math.abs(edges.left)).toBeLessThan(5);
  expect(Math.abs(edges.right)).toBeLessThan(5);
  await open(page, { name: 'Settings', path: '/settings' });
  expect(await page.locator('nav[aria-label="Market"]').count()).toBe(0);
});
