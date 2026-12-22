import { expect, test, type ElementHandle, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';

/**
 * A press on a button in a lower AdFlock window (issue #2247): the first press both raises the window and works the button.
 * The fault: the press raised the window on `pointerdown`, and the raise moved the window's element to the layer's end, out of the page and back, between the press and its release. A browser sends no
 * click to a button that left the page while it was held, so the window came up and its button did nothing. The windows now keep their places in the page and only their levels change (Effect.tsx).
 * The mouse here is the browser's own: a synthetic click is sent whatever became of the press, and would pass with the fault in place.
 */
const TAG = 'THE-WORDS-OF-THE-LOWER-PRESS-POST';
const PARAGRAPH = 'The physics in the original engine were never the problem, and I will say so again. I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.';
const WORDS = [TAG, ...Array.from({ length: 5 }, (_, i) => `Paragraph ${i + 2}. ${PARAGRAPH} ${PARAGRAPH}`)].join('\n\n');
/** The ads whose × is no decoy (ads.ts, `decoy: null`): the rest dodge, open another or do nothing, so only one of these must close at the first press. */
const PLAIN = ['Sponsored', 'Doctors HATE this card', 'Hot Wigglers in your thread', 'PUNCH THE MOD BOT & WIN!!!'];
const article = (page: Page) => page.locator('article', { has: page.locator('.kb-act-main', { hasText: TAG }) }).last();
const windows = (page: Page) => article(page).locator('.dw-ad');

/** Seeds a thread whose one post wears AdFlock, opens it with the game's sound off, and waits for the whole hand to land. */
async function open(page: Page, seed: string): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => { try { sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ gameSound: 'off' })); } catch { /* not kept */ } });
  await page.goto(`/b/general?seed=${seed}`);
  await page.waitForFunction(() => '__kbFake' in globalThis, undefined, { polling: 100 });
  const thread = await page.evaluate((words) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    const { characters } = w.__kbDemo;
    const made = fake.seed.thread('general', characters.spritey, 'Lower press', 'The thread the lower press is in.');
    const post = fake.seed.post(made.thread, characters.spritey, words);
    const caster = fake.seed.character(fake.seed.account('lower-press-caster', { seasoned: true }), 'Casty', 'face');
    fake.seed.card(caster, post, 'adflock', { layer: 1, live: true, config: {}, message: 'Lower press', id: '00000000-0000-4000-8000-000000002247' });
    return made.thread;
  }, WORDS);
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  await expect(article(page)).toBeVisible({ timeout: 20_000 });
  await article(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect.poll(() => windows(page).count(), { message: 'a flock is dealt' }).toBeGreaterThan(1);
  await expect(article(page).locator('.dw-adflock-layer[data-dw-arriving]'), 'every window of the hand has arrived').toHaveCount(0, { timeout: 15_000 });
}

interface Lower { readonly win: ElementHandle<HTMLElement>; readonly at: { x: number; y: number } }

/** A window under the top one with `button` clear to press, and the point to press, or null where this hand has none. `only` keeps to the windows with those titles. */
async function lowerWith(page: Page, button: string, only: readonly string[] | null = null): Promise<Lower | null> {
  const count = await windows(page).count();
  for (let i = 0; i < count; i++) {
    const win = (await windows(page).nth(i).elementHandle()) as ElementHandle<HTMLElement>;
    const at = await win.evaluate((el, [sel, titles]) => {
      const level = (w: Element) => Number((w as HTMLElement).style.zIndex);
      const top = Math.max(...[...el.parentElement!.children].map(level));
      if (level(el) === top || (titles && !titles.includes(el.querySelector('.dw-ad-title')?.textContent ?? ''))) return null;
      const b = el.querySelector(sel);
      if (!b) return null;
      const r = b.getBoundingClientRect();
      for (let y = r.top + 3; y < r.bottom - 2; y += 3) for (let x = r.left + 3; x < r.right - 2; x += 3) if (b.contains(document.elementFromPoint(x, y))) return { x, y };
      return null;
    }, [button, only] as const);
    if (at) return { win, at };
  }
  return null;
}

/** Opens hands until one has such a window: what a hand holds and covers is the load's chance. */
async function openWithLower(page: Page, seed: string, button: string, only?: readonly string[]): Promise<Lower> {
  /* A hand takes some seconds to land, and up to six are opened. */
  test.setTimeout(90_000);
  for (let load = 0; load < 6; load++) {
    await open(page, `${seed}-${load}`);
    const found = await lowerWith(page, button, only);
    if (found) return found;
  }
  throw new Error(`no hand of six had a lower window with ${button} clear to press`);
}

/** One press of the mouse, held as long as a hand holds it. */
async function pressOnce(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
}

test('one press on a lower window\'s × closes it', async ({ page }) => {
  const { win, at } = await openWithLower(page, 'lower-close', '.dw-ad-x', PLAIN);
  const before = await windows(page).count();
  await pressOnce(page, at);
  await expect.poll(() => win.evaluate((el) => el.isConnected), { message: 'the pressed window is gone' }).toBe(false);
  expect(await windows(page).count(), 'and no other window with it').toBe(before - 1);
});

test('one press on a lower window\'s call to action raises the window and opens another ad over it', async ({ page }) => {
  /* A toy may take its window's call to action for its own (`setCta`), so the window pressed is one with no stage. */
  const { win, at } = await openWithLower(page, 'lower-cta', '.dw-ad-bd:not(:has(.dw-ad-stage)) > .dw-ad-cta');
  const before = await windows(page).count();
  await pressOnce(page, at);
  await expect(windows(page), 'the press opened one more ad').toHaveCount(before + 1);
  const above = await win.evaluate((el) => [...el.parentElement!.children].filter((w) => Number((w as HTMLElement).style.zIndex) > Number(el.style.zIndex)).length);
  expect(above, 'the pressed window was raised: only the new ad is above it').toBe(1);
});
