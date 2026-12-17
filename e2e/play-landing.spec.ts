import { expect, test, type Page } from '@playwright/test';
import { throttle } from './throttle.ts';

/**
 * A play's landing in a browser (docs/plans/2026-12-16-play-landing-plan.md, Task 5). The stories are engine/ui/cards/Landing.board.stories.tsx: each opens a thread, and a moment
 * later the reader's own card is played through the fake, which comes back on the thread's channel as another player's play does.
 *
 * 1. On `Salty`, a play arriving on a framed post puts the card's layer in the post's row and the flood in its content area, takes both out again, and the post then wears the effect (the
 *    ink Whoops! marks, `data-kb-effect-ink`, in the content area). Its poison is the host mounted nowhere (no layer ever appears), or layers that are never taken out.
 * 2. On `Off` (motion off) the play lands at once: no layer is ever mounted, and the post wears the effect. Its poison is a host that draws its layers at rest.
 */
test.use({ bypassCSP: true, viewport: { width: 1440, height: 1120 } });
test.beforeEach(({ page }) => throttle(page));

const STORY = (name: string) => `/?fixture=boards&story=boards-35-landing--${name}`;

/** Watches the page for the landing's layers from before the story starts, so one that is up for a few hundred milliseconds is seen however the test polls. */
async function watchLayers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = { card: false, flood: false, cardInRow: false, floodInArea: false };
    (window as unknown as { __kbLanding: typeof seen }).__kbLanding = seen;
    const look = (): void => {
      if (document.querySelector('.kb-landing-layer')) { seen.card = true; if (document.querySelector('[data-kb-post-row] > .kb-landing-layer .kb-postcard')) seen.cardInRow = true; }
      if (document.querySelector('.kb-landing-flood')) { seen.flood = true; if (document.querySelector('[data-kb-content-area] > .kb-landing-flood')) seen.floodInArea = true; }
    };
    new MutationObserver(look).observe(document, { childList: true, subtree: true });
  });
}

const seen = (page: Page) => page.evaluate(() => (window as unknown as { __kbLanding: Record<string, boolean> }).__kbLanding);

test('1. a play arriving on a framed post is thrown at it as a card over its row and a flood in its area, and the post wears the effect after', async ({ page }) => {
  await watchLayers(page);
  await page.goto(STORY('salty'));
  const layer = page.locator('.kb-landing-layer');
  await expect(layer).toHaveCount(1, { timeout: 20_000 });
  await expect(page.locator('[data-kb-post-row] > .kb-landing-layer .kb-postcard')).toHaveCount(1);
  await expect(page.locator('[data-kb-content-area] > .kb-landing-flood')).toHaveCount(1);
  await expect(layer).toHaveCount(0, { timeout: 10_000 });
  await expect(page.locator('.kb-landing-flood')).toHaveCount(0);
  await expect(page.locator('[data-kb-content-area] [data-kb-effect-ink]').first()).toBeAttached({ timeout: 10_000 });
  expect(await seen(page)).toMatchObject({ card: true, flood: true, cardInRow: true, floodInArea: true });
});

test('2. with motion off the play lands at once and no layer is ever drawn', async ({ page }) => {
  await watchLayers(page);
  await page.goto(STORY('off'));
  await expect(page.locator('[data-kb-content-area] [data-kb-effect-ink]').first()).toBeAttached({ timeout: 20_000 });
  expect(await seen(page)).toMatchObject({ card: false, flood: false });
});
