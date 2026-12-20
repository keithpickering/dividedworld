import { expect, test, type Page } from '@playwright/test';

/**
 * A moment on the front door's staged post (engine/ui/front-door/FrontDoor.tsx, `StagedPost`; issue #2114; docs/plans/2026-12-19-moment-plate-plan.md, Task 5; docs/plans/2026-12-18-front-door-moments-design.md).
 * The door's post #3 wears Whoops!, and every staged play has As it landed in its Lens row. The plate is the frame's small print and no part of the content area an effect fills: it stands in the thread's slot above the row,
 * outside `[data-kb-content-area]`, so Whoops!'s ink cannot paint over its words or take a press on Back to now. A visitor who presses Back to now with the mouse ends the moment ("No player is ever stuck"). Held at a
 * desktop's width and a phone's; each case waits for the fonts and for the replayed landing to end.
 */
const DOOR = '/?fixture=boards&story=boards-00-front-door--front-door';
const SIZES = [
  { name: 'a desktop', size: { width: 1440, height: 1120 } },
  { name: 'a phone', size: { width: 390, height: 844 } },
] as const;

/** Post #3's Whoops! play opened to As it landed, with the plate shown and the landing ended. */
async function openMoment(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(DOOR);
  const post = page.locator('#front-door-post-3');
  await expect(post).toBeVisible({ timeout: 20_000 });
  await post.locator('.kb-act-meta').getByRole('button', { name: /Whoops/u }).first().click();
  const lens = page.getByRole('dialog');
  const landed = lens.getByRole('button', { name: 'As it landed' });
  if (!(await landed.isVisible())) await lens.getByText(/\d+ plays?/u).first().click();
  await landed.click();
  await expect(post.locator('.kb-moment-plate')).toBeAttached({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForFunction(() => document.querySelector('.kb-landing-layer, .kb-landing-flood') === null, null, { timeout: 20_000 });
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

for (const { name, size } of SIZES) {
  test(`the door's plate stands outside the content area, and Back to now is the top element at its center (${name})`, async ({ page }) => {
    await openMoment(page, size);
    const plate = page.locator('#front-door-post-3 .kb-moment-plate');
    await expect(plate).toBeVisible();
    expect(await plate.evaluate((el) => el.closest('[data-kb-content-area]') !== null), "the plate is inside the post's content area").toBe(false);
    /* A reader scrolls to the button before pressing it; `elementFromPoint` answers null for a point outside the window. */
    await plate.getByRole('button', { name: 'Back to now', exact: true }).evaluate((b) => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const hit = await page.evaluate(() => {
      const button = [...document.querySelectorAll<HTMLElement>('#front-door-post-3 .kb-moment-plate button')].find((b) => b.textContent?.trim() === 'Back to now')!;
      const r = button.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { onButton: top !== null && (top === button || button.contains(top)), top: top ? `${top.tagName}.${top.className}` : null };
    });
    expect(hit.onButton, `the element on top at Back to now's center is ${hit.top}`).toBe(true);
  });

  test(`Back to now pressed with the mouse ends the door's moment (${name})`, async ({ page }) => {
    await openMoment(page, size);
    const post = page.locator('#front-door-post-3');
    const button = post.locator('.kb-moment-plate').getByRole('button', { name: 'Back to now', exact: true });
    await expect(button).toBeVisible();
    /* A reader scrolls to the button before pressing it. */
    await button.evaluate((b) => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const box = (await button.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(post.locator('.kb-moment-plate'), 'the plate is still there after the press').toHaveCount(0, { timeout: 5_000 });
  });
}
