/**
 * The Vending Machine's title keeps the board's 78px on the Main layout at every width (docs/plans/2026-12-03-glass-scales-plan.md, section 17: "Step 1 keeps the cap and takes the role"):
 * in the three columns the left column is 320px, and where the page stacks that column is as wide as the machine (up to 620px), so a cap that is only a share of the column's width
 * lets the title grow to the role's 112px there. On the phone the role's own 64px stands, which is the plan's rule and not 78.
 */
import { expect, test, type Page } from '@playwright/test';
import { PAGES, open } from './glass-screens.ts';

const size = (page: Page) => page.locator('.kb-vending-title').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

/*
 * The Main layout is the three columns at 100% and 125% text and folds to the phone's from 150%, so the stacked page (the frame narrower than 20em + 768px, vending.css) never
 * stands in the app at Main; the frame is made 1000px wide here, as a narrower container (a story, a window the board's scale does not reach) would make it, which stacks the
 * page with the left column as wide as the machine (up to 620px), where a cap that is only a share of that column's width lets the title grow to the role's 112px.
 */
for (const [label, frame] of [['stacked in a 1000px frame', 1000], ['stacked in a 700px frame', 700], ['in three columns, the board\'s 1312px frame', null]] as const) {
  test(`the Vending Machine's title is no larger than the board's 78px on Main, ${label}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, PAGES.find((p) => p.path === '/vending')!);
    if (frame !== null) await page.locator('.kb-vending-frame').evaluate((el, w) => { (el as HTMLElement).style.width = `${w}px`; }, frame);
    expect(await page.locator('.kb-vending').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(frame === null ? 3 : 1);
    const px = await size(page);
    expect(px).toBeLessThanOrEqual(78.1);
    expect(px).toBeGreaterThan(77);
  });
}

test('the Vending Machine\'s title on a phone is the display role\'s phone size, 64px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, PAGES.find((p) => p.path === '/vending')!);
  expect(await size(page)).toBeCloseTo(64, 1);
});

/*
 * The sign is laid out at no more than the marquee's width over 0.55 em a character (vending.css; the 0.55 is half an em and the open tracking's 0.05 em), so a typical name at the sign's 20-character limit
 * stands inside the marquee on Main and on the phone. It is a heuristic, not a bound: twenty wide letters (W, M) overflow,
 * as they did under the old 0.5 em + 3px; the test goes red on a tracking change of about 0.1 em.
 */
for (const [label, viewport] of [['Main', { width: 1440, height: 900 }], ['a phone', { width: 390, height: 844 }]] as const) {
  test(`the Vending Machine's sign holds a 20-character name inside the marquee, on ${label}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page, PAGES.find((p) => p.path === '/vending')!);
    const fit = await page.locator('.kb-vending-sign').evaluate((el) => {
      const sign = el as HTMLElement;
      const name = 'WHOOPS! STICK AROUND'.slice(0, 20);
      sign.textContent = name;
      sign.style.setProperty('--kb-sign-chars', String(name.length));
      const marquee = sign.parentElement!.getBoundingClientRect();
      const ink = sign.getBoundingClientRect();
      return { name: name.length, marquee: marquee.width, sign: ink.width };
    });
    expect(fit.name).toBe(20);
    expect(fit.sign).toBeLessThanOrEqual(fit.marquee);
  });
}
