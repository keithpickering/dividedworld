/**
 * The waits' light where only a browser shows it (engine/ui/glass/wait.css), past loading-light.acceptance.spec.ts: a card that is a
 * link keeps its place with its line at its foot, a wrapped link is lit along every line, and forced colors, which drops gradients,
 * still draws both forms.
 */
import { expect, test, type Page } from '@playwright/test';

/** Holds every code file asked from here, so the screen a press goes to does not land, and presses with no pointer near. */
async function pressHeld(page: Page, link: ReturnType<Page['locator']>): Promise<void> {
  await page.route('**/assets/*.js', async (route) => {
    await new Promise((done) => setTimeout(done, 4000));
    await route.continue().catch(() => undefined);
  });
  await link.evaluate((e) => (e as HTMLElement).click());
}

const guideLink = (page: Page) => page.locator('main p a.kb-glass-link[href^="/"]:not([href^="/guide"])').first();

const boxOf = (e: Element) => {
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height, position: getComputedStyle(e).position };
};

test('the New character card, placed absolutely, keeps its box and has the line at its foot', async ({ page }) => {
  await page.goto('/characters');
  const card = page.locator('.kb-roster-new-link');
  await expect(card).toBeVisible({ timeout: 20_000 });
  await card.scrollIntoViewIfNeeded();
  /*
   * At rest: its entrance is over, and two reads half a second apart agree, so what moves next is the press's doing. Stillness alone
   * is not rest: the entrance stands still through its delay, which is longer than the half second, and then moves the card (#3132).
   */
  await expect.poll(() => card.evaluate((e) => e.getAnimations().filter((a) => a.playState !== 'finished').length), { timeout: 15_000 }).toBe(0);
  await expect.poll(async () => {
    const first = JSON.stringify(await card.evaluate(boxOf));
    await page.waitForTimeout(500);
    return JSON.stringify(await card.evaluate(boxOf)) === first;
  }, { timeout: 15_000 }).toBe(true);
  const before = await card.evaluate(boxOf);
  await pressHeld(page, card);
  const line = card.locator('.kb-wait-line');
  await expect(line).toBeVisible();
  const [after, at] = [await card.evaluate(boxOf), await line.evaluate(boxOf)];
  expect(after).toEqual(before);
  expect(after.position).toBe('absolute');
  expect(at.y + at.height).toBeLessThanOrEqual(after.y + after.height + 1);
  expect(at.y).toBeGreaterThanOrEqual(after.y + after.height - 8);
});

test('a link wrapped onto several lines is one light, lit a line at a time', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/guide');
  const link = guideLink(page);
  await expect(link).toBeVisible({ timeout: 20_000 });
  await link.evaluate((e) => { e.textContent = 'a link with words enough to run over more than one line of the narrow window it is in'; });
  await pressHeld(page, link);
  await expect(link).toHaveAttribute('data-kb-waiting', 'text');
  const drawn = await link.evaluate((e) => ({ lines: e.getClientRects().length, break: getComputedStyle(e).boxDecorationBreak, image: getComputedStyle(e).backgroundImage }));
  expect(drawn.lines).toBeGreaterThan(1);
  expect(drawn.break).toBe('slice');
  expect(drawn.image).toContain('linear-gradient');
});

test('under forced colors a waiting link of words is underlined thick, and a waiting tab has a solid line', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/guide');
  const link = guideLink(page);
  await expect(link).toBeVisible({ timeout: 20_000 });
  await pressHeld(page, link);
  await expect(link).toHaveAttribute('data-kb-waiting', 'text');
  expect(await link.evaluate((e) => getComputedStyle(e).textDecorationThickness)).toBe('3px');

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.goto('/guide?latency=3000');
  const tab = page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Season' });
  await expect(tab).toBeVisible({ timeout: 20_000 });
  await tab.evaluate((e) => (e as HTMLElement).click());
  const line = tab.locator('.kb-wait-line');
  await expect(line).toBeVisible();
  const [fill, ground] = await line.evaluate((e) => {
    const probe = document.createElement('i');
    probe.style.background = 'Canvas';
    document.body.append(probe);
    return [getComputedStyle(e).backgroundColor, getComputedStyle(probe).backgroundColor];
  });
  expect(fill).not.toBe(ground);
  expect(fill).not.toBe('rgba(0, 0, 0, 0)');
});
