/**
 * Acceptance: the focus follows the row to where it lands (docs/plans/2026-12-31-hand-swipe-plan.md, Task 4). The story is the phone's
 * hand open on every kind the instance has, at 390 by 844 with touch. The e2e build serves no `frame-hand-arc` story, so the hand is the
 * demo player's, dealt every card before the page reads it.
 */
import { expect, test, type Page } from '@playwright/test';
import { instance } from '../instances/divided-world/index.ts';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce', bypassCSP: true });

const CARDS = 'ul.kb-hand-cards > li.kb-hand-card';
const EVERY = Object.fromEntries(instance.cards.map((c, i) => [c.key, (i % 3) + 1]));

/** Waits for rest: the row's scroll the same over 300ms, and no `data-kb-aiming` on it. */
const atRest = (page: Page) => expect.poll(() => page.evaluate(async () => {
  const ul = document.querySelector('ul.kb-hand-cards')!;
  const from = ul.scrollLeft;
  const until = performance.now() + 300;
  while (performance.now() < until) {
    await new Promise((r) => requestAnimationFrame(r));
    if (ul.scrollLeft !== from || ul.hasAttribute('data-kb-aiming')) return false;
  }
  return true;
}), { message: 'the row at rest', timeout: 10_000 }).toBe(true);

const button = (page: Page, i: number) => page.locator(`${CARDS} > button`).nth(i);
const middle = (page: Page) => page.locator(CARDS).evaluateAll((items) => items.findIndex((li) => li.hasAttribute('data-kb-middle')));
const scrolled = (page: Page) => page.locator('ul.kb-hand-cards').evaluate((ul) => ul.scrollLeft);

async function story(page: Page): Promise<void> {
  await page.addInitScript((held) => {
    let demo: unknown;
    Object.defineProperty(globalThis, '__kbDemo', {
      configurable: true,
      get: () => demo,
      set(v: { me: string }) {
        demo = v;
        (globalThis as unknown as { __kbFake: { seed: { cards: (me: string, c: Record<string, number>) => void } } }).__kbFake.seed.cards(v.me, held);
      },
    });
  }, EVERY);
  await page.goto('/b/general');
  await page.locator('.kb-hud-hand').click();
  await expect(page.locator(CARDS)).toHaveCount(instance.cards.length);
  await expect(button(page, 0)).toBeFocused();
  await atRest(page);
}

/** Scrolls the row to the sixth card, as a finger would leave it, and waits for it to rest there. */
async function toSixth(page: Page): Promise<void> {
  await page.locator(CARDS).nth(5).evaluate((li: HTMLElement) => {
    const ul = li.parentElement!;
    ul.scrollLeft = li.offsetLeft + li.offsetWidth / 2 - ul.clientWidth / 2;
  });
  await expect.poll(() => middle(page), { message: 'the card in the middle' }).toBe(5);
  await atRest(page);
}

test('a row that lands on the sixth card takes the focus there from the first, and does not move from it', async ({ page }) => {
  await story(page);
  await toSixth(page);
  await expect(button(page, 5)).toBeFocused();
  const at = await scrolled(page);
  /* A focus that moved the row would have by now; nothing marks that it did not. */
  await page.evaluate(() => new Promise((r) => setTimeout(r, 1000)));
  expect(await scrolled(page)).toBe(at);
  await expect(button(page, 5)).toBeFocused();
});

test('Right from a row that was scrolled to the sixth card goes to the seventh', async ({ page }) => {
  await story(page);
  await toSixth(page);
  await page.keyboard.press('ArrowRight');
  await expect(button(page, 6)).toBeFocused();
  await expect.poll(() => middle(page)).toBe(6);
});

test('the focus on Close stays there when the row lands on another card [holds]', async ({ page }) => {
  await story(page);
  const close = page.getByRole('button', { name: 'Close the hand' });
  await close.focus();
  await toSixth(page);
  await expect(close).toBeFocused();
});
