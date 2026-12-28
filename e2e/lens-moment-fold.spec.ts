import { expect, test } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';

/**
 * As it landed keeps the Lens and shows the moment when the moment's row folds differently from the live row's (#2130). Post #2 carries Hot Box and You Were Saying?, then a
 * Below the Fold, then Whoops! and Graffiti: the post is folded now, and Hot Box's and You Were Saying?'s moments, which landed before the fold, are not. A moment draws the row as
 * it stood, so showing one of those two moves the post's marks from the fold's bar to the date row. Each card's As it landed, pressed in the Lens, leaves the Lens open with the
 * moment's plate on the post, and the strip it was opened from is the same strip.
 */
test.use({ bypassCSP: true, viewport: { width: 1440, height: 1120 } });

const CARDS = [
  { key: 'hot-box', config: { color: '#ff69b4' } },
  { key: 'you-were-saying', config: { steps: 0 } },
  { key: 'below-the-fold', config: {} },
  { key: 'whoops', config: { color: 'magenta' } },
  { key: 'graffiti', config: {} },
] as const;

test('As it landed for every card on a folded post keeps the Lens open and shows the moment, whether or not the moment folds (#2130)', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => { try { sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ gameSound: 'off' })); } catch { /* not kept */ } });
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const thread = await page.evaluate((cards) => {
    const w = globalThis as unknown as E2eWindow;
    const { characters } = w.__kbDemo;
    const made = w.__kbFake.seed.thread('general', characters.spritey, 'Cards over a fold', 'The first post.');
    const post = w.__kbFake.seed.post(made.thread, characters.hooligan, 'The second post, which carries several cards and has words enough to be continued.\n\nAnother line of it.');
    cards.forEach((c, i) => {
      w.__kbFake.clock.advance(60_000);
      w.__kbFake.seed.card(characters.spritey, post, c.key, { layer: 1 + i, message: '', config: c.config });
    });
    return made.thread;
  }, CARDS);
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  const post = page.locator('#post-2');
  await expect(post).toHaveAttribute('data-kb-fold', 'folded', { timeout: 20_000 });
  const lens = page.locator('.kb-lens');
  for (const { key } of CARDS) {
    if (key === 'below-the-fold') continue;
    await test.step(key, async () => {
      await post.locator('.kb-mark').first().click();
      await expect(lens).toBeVisible();
      const strip = await post.locator('.kb-marks-anchor').elementHandle();
      await lens.locator(`[role="tab"][data-kb-card="${key}"]`).click();
      await lens.getByRole('button', { name: 'As it landed' }).first().click();
      await expect(post.locator('.kb-moment-plate'), `${key}'s moment shows its plate`).toBeVisible();
      await expect(lens, `the Lens stays open for ${key}`).toBeVisible();
      expect(await post.locator('.kb-marks-anchor').evaluate((el, was) => el === was, strip), `${key}'s strip is the one the Lens was opened from`).toBe(true);
      await post.getByRole('button', { name: 'Back to now' }).click();
      await expect(post.locator('.kb-moment-plate')).toHaveCount(0);
      await expect(post).toHaveAttribute('data-kb-fold', 'folded');
      await page.keyboard.press('Escape');
      await expect(lens).toHaveCount(0);
    });
  }
});
