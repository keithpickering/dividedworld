import { expect, test, type Page } from '@playwright/test';

/**
 * Every content area (`[data-kb-content-area]`) is isolated and positioned (docs/plans/2026-12-18-effect-bands-design.md, section 4): the effect bands'
 * layers are absolute in the area, so the area must be their containing block and their stacking context. Held by computed style on a thread, the
 * front door and a spun thread's ORIGIN box, and each test first holds that it found areas at all, so a selector that matches none cannot pass.
 * Where an area is already positioned (an absolute or sticky one) the rule leaves its value, so the test asks only for "not static".
 */
async function areas(page: Page): Promise<{ cls: string; position: string; isolation: string }[]> {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-kb-content-area]')].map((el) => {
    const css = getComputedStyle(el);
    return { cls: el.className, position: css.position, isolation: css.isolation };
  }));
}

function holds(found: { cls: string; position: string; isolation: string }[], cls: string): void {
  expect(found.some((a) => a.cls.includes(cls)), `the spec finds a ${cls} area`).toBe(true);
  expect(found.filter((a) => a.position === 'static' || a.isolation !== 'isolate').map((a) => `${a.cls}: ${a.position}, ${a.isolation}`)).toEqual([]);
}

test('every content area of a thread is isolated and positioned', async ({ page }) => {
  await page.goto('/?fixture=boards&story=boards-01-marks--one-play');
  await expect(page.locator('.kb-act[data-kb-kind="post"]').first()).toBeVisible({ timeout: 15_000 });
  holds(await areas(page), 'kb-act-main');
});

test('every content area of the front door is isolated and positioned', async ({ page }) => {
  await page.goto('/?fixture=boards&story=boards-00-front-door--front-door');
  await expect(page.locator('.kb-act-main').first()).toBeVisible({ timeout: 15_000 });
  holds(await areas(page), 'kb-act-main');
});

test("every content area of a spun thread's ORIGIN box is isolated and positioned", async ({ page }) => {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.locator('#post-1').getByRole('button', { name: 'Spin thread' }).click();
  await page.getByRole('textbox', { name: 'Thread title' }).fill('Area check');
  await page.getByRole('textbox', { name: 'Your opening post (optional)' }).fill('Carrying on over here.');
  await page.getByRole('form', { name: /^Spin a thread/ }).locator('button[data-kb-primary]').click();
  await expect(page.getByRole('group', { name: 'Origin', exact: true })).toBeVisible();
  holds(await areas(page), 'kb-origin-area');
});
