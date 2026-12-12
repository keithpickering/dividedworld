import { expect, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';

/** The Set card the demo thread's face-down back is of (a Set with a trap: engine/ui/cards/Backs.board.stories.tsx names the same). */
const SET = '4d-chess';

/**
 * Opens the demo's thread with a card set face down on its first post, so its post carries the face-down back's mark (`.kb-mark[data-kb-back="down"]`): the mark whose tile is the card's own cloud.
 * The demo player's Hooligan sets it on one of its own posts, through the fake as e2e/season-two-cards.spec.ts plays its cards, and the thread is then opened in the app.
 */
export async function openWithBack(page: Page): Promise<void> {
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(async (card) => {
    const w = globalThis as unknown as E2eWindow;
    const fake = w.__kbFake;
    const thread = w.__kbDemo.thread;
    /* The fake dates its Acts on its own clock, and a back is over a week after it was set by the browser's: the fake's clock is brought to the browser's first. */
    const gap = Date.now() - fake.clock.now();
    if (gap > 0) fake.clock.advance(gap);
    const { me, characters } = w.__kbDemo;
    fake.seed.cards(me, { [card]: 1 });
    fake.seed.wallet(me, 900);
    const theirs = (await fake.acts(thread, 1, 30)).find((a) => a.character === characters.hooligan);
    const set = await fake.setCard(card, characters.hooligan, theirs!.id, { card: 'whoops', quadrant: 'excitedPositive' });
    if (!set.ok) throw new Error(`the Set was refused: ${JSON.stringify(set)}`);
    history.pushState(null, '', `/t/${thread}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, SET);
  /* A post's marks are read when it comes into view. */
  await page.locator('article').nth(3).scrollIntoViewIfNeeded();
  await expect(page.locator('.kb-mark[data-kb-back="down"]').first()).toBeVisible({ timeout: 20_000 });
}
