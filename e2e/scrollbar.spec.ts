import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';
import type { Demo } from '../web/src/demo.ts';
import { armCard } from './focus.ts';
import { decodePng } from './story-shots.ts';

/**
 * The Windows 95 scrollbar (the window-titlebar design, section 7): on a board page the document's scrollbar is 16px wide, drawn with
 * ::-webkit-scrollbar (engine/ui/frame/scrollbar.css); a glass page, and glass that scrolls itself on a board page, keep the browser's
 * own. The browser's default width is read from a bare page with no stylesheet, in the same browser run, so no width is assumed. The
 * tests of a box's bar need a browser whose own bar takes room and is not 16px wide, as Chromium's is on Linux, and say so where it is not.
 */
/* Playwright's headless Chromium starts with --hide-scrollbars, which hides the styled bar too; this spec keeps the bars. The other flags are the config's. */
test.use({
  deviceScaleFactor: 1,
  viewport: { width: 1000, height: 500 },
  launchOptions: { args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb'], ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const barWidth = (page: Page): Promise<number> => page.evaluate(() => window.innerWidth - document.documentElement.clientWidth);

async function browserDefault(page: Page): Promise<number> {
  await page.setContent('<!doctype html><html><body><div style="height:4000px">tall</div></body></html>');
  return barWidth(page);
}

test('a board page draws the 16px scrollbar', async ({ page }, testInfo) => {
  await page.goto('/b/general');
  await expect(page.locator('.kb-frame')).toBeVisible();
  await page.evaluate(() => { document.body.style.minHeight = '4000px'; });
  expect(await barWidth(page)).toBe(16);
  await page.screenshot({ path: testInfo.outputPath('scrollbar.png'), clip: { x: 1000 - 120, y: 0, width: 120, height: 500 } });
});

test('a glass page keeps the browser default scrollbar', async ({ page }) => {
  const dflt = await browserDefault(page);
  await page.goto('/settings');
  await expect(page.locator('.kb-frame')).toHaveCount(0);
  await page.evaluate(() => { document.body.style.minHeight = '4000px'; });
  expect(await barWidth(page)).toBe(dflt);
});

test('on a board page the glass laid over the body keeps its themed colors, and the frame leaves them', async ({ page }) => {
  await page.goto('/b/general');
  await expect(page.locator('.kb-frame')).toBeVisible();
  const colors = await page.evaluate(() => {
    const outside = document.body.appendChild(document.createElement('div'));
    const inside = document.querySelector('.kb-frame')!.appendChild(document.createElement('div'));
    return [getComputedStyle(outside).scrollbarColor, getComputedStyle(inside).scrollbarColor, getComputedStyle(document.documentElement).scrollbarColor];
  });
  expect(colors[0]).not.toBe('auto');
  expect(colors[1]).toBe('auto');
  expect(colors[2]).toBe('auto');
});

test('windowed (1400 wide) the document\'s own bar takes no width: the window draws its own', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 500 });
  await page.goto('/b/general');
  await expect(page.locator('.kb-frame')).toBeVisible();
  await page.evaluate(() => { document.body.style.minHeight = '4000px'; });
  expect(await barWidth(page)).toBe(0);
  await expect(page.locator('.kb-wsb')).toBeVisible();
});

/*
 * Glass that scrolls itself inside `.kb-frame` keeps the browser's own bar (issue #2405): the phone hand's sheet and a card's dock of
 * tools stand in the frame and are not the board. A bar is measured as the room it takes in its box, against the same box on a bare page.
 */
/** The room a box's vertical bar takes, and the two properties a themed bar would set. */
const boxBar = (box: Locator) => box.evaluate((el: HTMLElement) => {
  const s = getComputedStyle(el);
  return { width: el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth), color: s.scrollbarColor, size: s.scrollbarWidth };
});
/** Whether a box scrolls: a box with nothing to scroll shows no bar and would prove nothing. */
const scrolls = (box: Locator) => box.evaluate((el) => el.scrollHeight > el.clientHeight);

/** The browser's own bar on a box that scrolls, on a page with no stylesheet. */
async function nativeBar(page: Page) {
  await page.setContent('<!doctype html><html><body><div id="box" style="height:100px;overflow:auto"><div style="height:900px">tall</div></div></body></html>');
  const bar = await boxBar(page.locator('#box'));
  expect(bar.width, 'the browser draws a bar that takes room').toBeGreaterThan(0);
  expect(bar.width, "the browser's bar can be told from the board's").not.toBe(16);
  return bar;
}

/** Whether the colors scrollbar.css gives a browser with no ::-webkit-scrollbar (Firefox) reach a box. Chromium keeps the branch unread, so its selectors are matched here. */
const takesFirefoxColors = (box: Locator) => box.evaluate((el) => {
  const selectors: string[] = [];
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSSupportsRule) || !/^not selector\(::-webkit-scrollbar\)/u.test(rule.conditionText)) continue;
      for (const inner of rule.cssRules) if (inner instanceof CSSStyleRule && inner.style.getPropertyValue('scrollbar-color')) selectors.push(inner.selectorText);
    }
  }
  if (selectors.length === 0) throw new Error('no Firefox branch in the page\'s stylesheets');
  return selectors.some((s) => el.matches(s));
});

/** A box of the board's own, tall enough to scroll, put in the page, or in a glass note there (as a code block stands in a hidden post's words): it keeps the board's bar. */
async function boardBox(page: Page, within: 'page' | 'glass'): Promise<Locator> {
  await page.evaluate((within) => {
    const main = document.querySelector('.kb-page')!;
    const into = within === 'page' ? main : main.appendChild(document.createElement('div'));
    if (within === 'glass') into.className = 'kb-glass';
    const box = into.appendChild(document.createElement('div'));
    box.id = `kb-board-box-${within}`;
    box.style.cssText = 'height: 60px; overflow: auto';
    box.appendChild(document.createElement('div')).style.height = '600px';
  }, within);
  return page.locator(`#kb-board-box-${within}`);
}

/** The Phone board's hand, open and dealt, in a window short enough that its sheet scrolls. */
async function openHand(page: Page): Promise<Locator> {
  await page.goto('/b/general');
  await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Your hand' });
  await expect(sheet).not.toHaveAttribute('data-kb-dealing', '', { timeout: 10_000 });
  expect(await scrolls(sheet), 'the sheet is tall enough to scroll').toBe(true);
  return sheet;
}

/** Graffiti's dock of tools, open on a post, in a window short enough that it scrolls. */
async function openDock(page: Page): Promise<Locator> {
  await page.addInitScript(() => {
    let demo: Demo | undefined;
    Object.defineProperty(globalThis, '__kbDemo', {
      configurable: true,
      get: () => demo,
      set(v: Demo) { demo = v; (globalThis as unknown as { __kbFake: Fake }).__kbFake.seed.cards(v.me, { graffiti: 1 }); },
    });
  });
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
  await armCard(page, /^Graffiti\b/);
  await page.locator('#post-2').getByRole('button', { name: /^Play Graffiti on post \d+$/ }).click();
  const dock = page.getByRole('group', { name: 'Graffiti tools' });
  await expect(dock).toBeVisible();
  expect(await scrolls(dock), 'the dock is tall enough to scroll').toBe(true);
  return dock;
}

/** How bright a box's vertical bar is drawn, 0 (black) to 255 (white): the mean of its pixels, over the height of the box that is in the window. */
async function barBrightness(page: Page, box: Locator): Promise<number> {
  const clip = await box.evaluate((el: HTMLElement) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    const width = el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
    return { x: r.right - parseFloat(s.borderRightWidth) - width, y: r.top + el.clientTop, width, height: el.clientHeight };
  });
  const { data } = decodePng(await page.screenshot({ clip }));
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
  return sum / (data.length / 4);
}

/* The Phone board in a narrow desktop window, whose bars take room; an emulated phone's are laid over the box and measure nothing. */
test.describe('on the Phone board', () => {
  test.use({ viewport: { width: 390, height: 420 }, reducedMotion: 'reduce' });

  test("the hand's sheet scrolls with the browser's own bar, its row of cards shows none, and a board box keeps the board's", async ({ page }, testInfo) => {
    const native = await nativeBar(page);
    const sheet = await openHand(page);
    await page.screenshot({ path: testInfo.outputPath('hand.png') });
    expect(await boxBar(sheet)).toEqual(native);
    expect(await takesFirefoxColors(sheet), "the board's colors in Firefox").toBe(false);
    const row = sheet.locator('.kb-hand-cards');
    expect(await row.evaluate((el: HTMLElement) => [el.scrollWidth > el.clientWidth, el.offsetHeight - el.clientHeight])).toEqual([true, 0]);
    for (const within of ['page', 'glass'] as const) {
      const board = await boardBox(page, within);
      expect((await boxBar(board)).width, `a board box in the ${within}`).toBe(16);
      expect(await takesFirefoxColors(board), `a board box in the ${within}, in Firefox`).toBe(true);
    }
  });

  test("a card's dock of tools scrolls with the browser's own bar", async ({ page }, testInfo) => {
    const native = await nativeBar(page);
    const dock = await openDock(page);
    await page.screenshot({ path: testInfo.outputPath('dock.png') });
    expect(await boxBar(dock)).toEqual(native);
    expect(await takesFirefoxColors(dock), "the board's colors in Firefox").toBe(false);
  });
});

/*
 * The glass is dark over either theme, so the two boxes ask the browser for its own dark bar whatever the system's scheme is (issue #2418):
 * each is held between how bright the browser draws a light box's bar and a dark one's on a page with no stylesheet. A bar's brightness
 * moves with the length of its thumb, so it is held to the nearer of the two and not to either's value.
 */
for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`in a ${colorScheme} system scheme`, () => {
    test.use({ colorScheme, reducedMotion: 'reduce' });

    /** How bright the browser's own bar is on a bare box of each scheme. */
    async function nativeBrightness(page: Page) {
      await nativeBar(page);
      const box = page.locator('#box');
      const of = async (scheme: 'light' | 'dark') => { await box.evaluate((el, scheme) => { el.style.colorScheme = scheme; }, scheme); return barBrightness(page, box); };
      const bars = { light: await of('light'), dark: await of('dark') };
      expect(bars.light - bars.dark, "the browser's light bar can be told from its dark one").toBeGreaterThan(100);
      return bars;
    }

    for (const [name, viewport, open] of [
      ["the hand's sheet", { width: 390, height: 420 }, openHand],
      ["a card's dock of tools", { width: 390, height: 420 }, openDock],
      /* Beside the HUD's rail (engine/ui/glass/side.ts) the dock has the window's whole height, so the window is shorter than it was with the HUD at its foot. */
      ["a card's dock of tools in a short desktop window", { width: 1100, height: 270 }, openDock],
    ] as const) {
      test(`${name} scrolls with the browser's dark bar`, async ({ page }) => {
        await page.setViewportSize(viewport);
        const native = await nativeBrightness(page);
        const box = await open(page);
        expect(await barBrightness(page, box), "nearer the browser's dark bar than its light one").toBeLessThan((native.light + native.dark) / 2);
      });
    }
  });
}

/* In forced colors the reader's own palette says light or dark, so neither box asks for a scheme there. The computed value is what is read: Chromium shows the difference only in a selection. */
test.describe('in forced colors', () => {
  test.use({ viewport: { width: 390, height: 420 }, forcedColors: 'active', reducedMotion: 'reduce' });

  for (const [name, open] of [["the hand's sheet", openHand], ["a card's dock of tools", openDock]] as const) {
    test(`${name} takes the page's scheme`, async ({ page }) => {
      const box = await open(page);
      const [own, root] = await box.evaluate((el) => [getComputedStyle(el).colorScheme, getComputedStyle(document.documentElement).colorScheme]);
      expect(own).toBe(root);
    });
  }
});
