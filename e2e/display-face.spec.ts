import { expect, test } from '@playwright/test';
import { FIXTURE_OVERLAYS, OVERLAYS, STORIES, open } from './glass-screens.ts';

/**
 * A role's `font` shorthand resets every font property it does not name, and the digits that line up (`.kb-num`, engine/ui/base.css) are one of them:
 * a figure set in the display face by a role (the vending sum, the card's price, the play form's total) keeps its tabular digits, so a number that
 * changes never moves the words beside it.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

const screen = (list: typeof STORIES, name: string) => list.find((s) => s.name === name)!;
const numeric = (selector: string) => (page: import('@playwright/test').Page) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontVariantNumeric);

test('the vending machine\'s sum keeps tabular digits', async ({ page }) => {
  await open(page, screen(STORIES, 'The machine with a Booster picked, in its story'));
  expect(await numeric('.kb-vending-sum b')(page)).toContain('tabular-nums');
});

test('a card\'s price in the vending machine\'s info keeps tabular digits', async ({ page }) => {
  await open(page, screen(OVERLAYS, 'The Vending Machine\'s card info, from a slot'));
  expect(await numeric('.kb-vending-about-price')(page)).toContain('tabular-nums');
});

test('the play form\'s total keeps tabular digits', async ({ page }) => {
  await open(page, screen(FIXTURE_OVERLAYS, 'The play form, on the Cards board\'s moment'));
  expect(await numeric('.kb-play-total dd')(page)).toContain('tabular-nums');
});
