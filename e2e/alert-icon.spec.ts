import { expect, test } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';

/**
 * The mark of a card on its tile in Alerts (engine/ui/alerts/alert-icon.css), where the device picks the colors. A mark is a picture with its own colors, drawn for the glass's
 * dark ground, so its light parts would be lost on a white page: the tile keeps that ground, and its frame takes the text's color.
 */
test('where the device picks the colors, a card\'s mark keeps the ground it was drawn for, in a frame that reads on the page', async ({ page }) => {
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(() => {
    const { __kbFake: fake, __kbDemo: demo } = globalThis as E2eWindow;
    const post = fake.seed.post(demo.thread, demo.characters.pipewrench, 'A post somebody liked.');
    fake.seed.card(demo.characters.spritey, post, 'feelin-fab');
    history.pushState(null, '', '/alerts');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  const tile = page.locator('[data-kb-card="feelin-fab"]');
  await expect(tile).toBeVisible();
  const look = () => tile.evaluate((el) => {
    const { backgroundColor, borderTopColor } = getComputedStyle(el);
    return { ground: backgroundColor, frame: borderTopColor, words: getComputedStyle(el.closest('li')!.querySelector('.kb-alerts-line')!).color };
  });
  const usual = await look();
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'light' });
  const forced = await look();
  expect(forced.words, 'the device picked the words\' color').not.toBe(usual.words);
  expect(forced.ground).toBe(usual.ground);
  expect(forced.frame).toBe(forced.words);
});
