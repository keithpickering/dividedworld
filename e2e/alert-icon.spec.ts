import { expect, test, type Locator } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';

/** An alert's icon's color, and the animation on the `::after` of the row or toast that holds it, where the glass draws a press's ripple. */
const drawn = (at: Locator) => at.evaluate((el) => ({ color: getComputedStyle(el.querySelector('.kb-alerts-ico, .kb-toast-ico')!).color, ripple: getComputedStyle(el, '::after').animationName }));

/**
 * The ink of an alert, on its row in Alerts and on its toast. The glass marks a pressed control with an ink of its own (engine/ui/glass/ink.ts), whose ripple ends by taking its
 * mark off, so an alert that shared the mark would ripple as it came in and lose its color a moment later. Motion is on here: with it off no ripple is drawn.
 */
test('a toast and a row keep their color, and no press\'s ripple runs on them', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const { __kbFake: fake, __kbDemo: demo } = globalThis as E2eWindow;
    const [first] = await fake.acts(demo.thread, 1, 1);
    fake.seed.alert(demo.me, { kind: 'ruling', act: first!.id, character: demo.characters.pipewrench, sub: 'warning' });
  });
  const salty = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--kb-glass-salty)';
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  });
  const holds = async (at: Locator) => {
    await expect(at).toBeVisible();
    /* Well past the ripple's length (the motion feel's enter time, 380ms). */
    await page.waitForTimeout(1000);
    expect(await drawn(at)).toEqual({ color: salty, ripple: 'none' });
  };
  await holds(page.locator('.kb-toast').first());
  await page.evaluate(() => { history.pushState(null, '', '/alerts'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await holds(page.locator('.kb-alerts-row').first());
});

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
