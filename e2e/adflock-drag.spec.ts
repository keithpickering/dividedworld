import { expect, test, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';

/**
 * A fast drag of an ad's title bar (issue #2127): the owner's mouse, pressed on a title bar and moved fast, left the window behind partway, the button still down.
 * The cause: pressing a window that is not the top one raises it, and the raise reorders the layer's windows, which moves the pressed window's element in the page. A move
 * takes an element out and puts it back, and the browser drops the pointer capture the title bar had just taken, so the moves after it reached the bar only while the
 * pointer was still over it: a slow drag kept up, a fast one outran it. A drag in progress now takes the pointer again once the windows are laid out (Effect.tsx, after `raise`).
 * Each case presses a bar and moves the mouse in a few large steps, and the window must end where the pointer was released.
 */
const TAG = 'THE-WORDS-OF-THE-FAST-DRAG-POST';
const PARAGRAPH = 'The physics in the original engine were never the problem, and I will say so again. I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.';
const WORDS = [TAG, ...Array.from({ length: 5 }, (_, i) => `Paragraph ${i + 2}. ${PARAGRAPH} ${PARAGRAPH}`)].join('\n\n');
const article = (page: Page) => page.locator('article', { has: page.locator('.kb-act-main', { hasText: TAG }) }).last();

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
    const made = fake.seed.thread('general', characters.spritey, 'Fast drag', 'The thread the fast drag is in.');
    const post = fake.seed.post(made.thread, characters.spritey, words);
    const caster = fake.seed.character(fake.seed.account('fast-drag-caster', { seasoned: true }), 'Casty', 'face');
    fake.seed.card(caster, post, 'adflock', { layer: 1, live: true, config: {}, message: 'Fast drag', id: '00000000-0000-4000-8000-000000002127' });
    return made.thread;
  }, WORDS);
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  await expect(article(page)).toBeVisible({ timeout: 20_000 });
  await article(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect.poll(() => article(page).locator('.dw-ad').count(), { message: 'a flock is dealt' }).toBeGreaterThan(1);
  await expect(article(page).locator('.dw-adflock-layer[data-dw-arriving]'), 'every window of the hand has arrived').toHaveCount(0, { timeout: 15_000 });
}

/** Presses the title bar of the `index`th window and drags it in two large steps; the window is found again by its title after (a raise reorders the windows). */
async function fastDrag(page: Page, index: number): Promise<{ title: string; moved: { x: number; y: number }; by: { x: number; y: number } }> {
  const win = article(page).locator('.dw-ad').nth(index);
  const title = await win.locator('.dw-ad-title').innerText();
  const bar = win.locator('.dw-ad-tb');
  const layer = (await article(page).locator('.dw-adflock-layer').boundingBox())!;
  const w0 = (await win.boundingBox())!;
  /* A point on the bar clear of its × and of any window drawn over it: the bar's own element must be what the pointer presses. */
  const from = await bar.evaluate((el) => {
    const r = el.getBoundingClientRect();
    for (let x = r.left + 4; x < r.right - 40; x += 4) {
      const y = r.top + r.height / 2;
      const at = document.elementFromPoint(x, y);
      if (at && el.contains(at) && !at.closest('button')) return { x, y };
    }
    return null;
  });
  expect(from, `some point of "${title}"'s title bar is clear to press`).not.toBeNull();
  /* Far across the layer and back within it, toward the side with room: large moves, two steps each, faster than any window keeps up with. */
  const by = {
    x: w0.x - layer.x > layer.x + layer.width - (w0.x + w0.width) ? -Math.min(240, w0.x - layer.x - 4) : Math.min(240, layer.x + layer.width - (w0.x + w0.width) - 4),
    y: w0.y - layer.y > layer.y + layer.height - (w0.y + w0.height) ? -Math.min(160, w0.y - layer.y - 4) : Math.min(160, layer.y + layer.height - (w0.y + w0.height) - 4),
  };
  await page.mouse.move(from!.x, from!.y);
  await page.mouse.down();
  await page.mouse.move(from!.x + by.x, from!.y + by.y, { steps: 2 });
  await page.mouse.up();
  const after = article(page).locator('.dw-ad', { has: page.locator('.dw-ad-title', { hasText: title }) }).first();
  const w1 = (await after.boundingBox())!;
  return { title, moved: { x: w1.x - w0.x, y: w1.y - w0.y }, by };
}

test('a fast drag of the top window\'s title bar ends where the pointer is released', async ({ page }) => {
  await open(page, 'fast-drag-top');
  const top = (await article(page).locator('.dw-ad').count()) - 1;
  const { moved, by } = await fastDrag(page, top);
  expect(Math.abs(by.x) + Math.abs(by.y), 'the drag is a long one').toBeGreaterThan(100);
  expect(moved.x, 'the window followed the pointer across').toBeCloseTo(by.x, 0);
  expect(moved.y, 'and down').toBeCloseTo(by.y, 0);
});

test('a fast drag of a lower window\'s title bar raises it and ends where the pointer is released', async ({ page }) => {
  await open(page, 'fast-drag-lower');
  /* The bottom window of the stack whose bar is clear to press: pressing it raises it. */
  const count = await article(page).locator('.dw-ad').count();
  let index = -1;
  for (let i = 0; i < count - 1 && index < 0; i++) {
    const clear = await article(page).locator('.dw-ad').nth(i).locator('.dw-ad-tb').evaluate((el) => {
      const r = el.getBoundingClientRect();
      for (let x = r.left + 4; x < r.right - 40; x += 4) { const at = document.elementFromPoint(x, r.top + r.height / 2); if (at && el.contains(at) && !at.closest('button')) return true; }
      return false;
    });
    if (clear) index = i;
  }
  expect(index, 'some window under the top one has a bar clear to press').toBeGreaterThanOrEqual(0);
  const { title, moved, by } = await fastDrag(page, index);
  expect(Math.abs(by.x) + Math.abs(by.y), 'the drag is a long one').toBeGreaterThan(100);
  expect(moved.x, 'the window followed the pointer across').toBeCloseTo(by.x, 0);
  expect(moved.y, 'and down').toBeCloseTo(by.y, 0);
  /* The press raised it: it is the last window, drawn over the rest. */
  expect(await article(page).locator('.dw-ad').last().locator('.dw-ad-title').innerText(), 'the dragged window is on top').toBe(title);
});
