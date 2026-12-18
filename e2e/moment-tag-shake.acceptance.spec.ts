import { expect, test, type Page } from '@playwright/test';

/**
 * Whoops!'s moment keeps its tag on the date bar (docs/plans/2026-12-18-row-corners-plan.md, Task 2). The tag
 * (`#post-41 .kb-moment-tag[data-kb-hung]`) hangs over the post's date (`#post-41 .kb-act-meta > time`): their left edges are equal, at rest and
 * after a measure taken while the content area (`[data-kb-content-area]`) is moved, as the landing's shake moves it: a render that measures the tag
 * against the moved area leaves it off the date until it is measured again. The area is moved by the test, so the case does not hang on whether a
 * render happens to fall inside the 220ms shake.
 * Stories: Lens "washed clean, as it landed", at a desktop's width and a phone's.
 */
test.use({ bypassCSP: true });

const TOL = 0.5;
const STORIES = [
  { story: 'boards-01-lens--washed-clean-as-it-landed', size: { width: 1440, height: 1120 } },
  { story: 'boards-01-lens--washed-clean-as-it-landed-phone', size: { width: 390, height: 844 } },
];

async function open(page: Page, story: string, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(`/?fixture=boards&story=${story}`);
  await expect(page.locator('#post-41 .kb-moment-tag[data-kb-hung]')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** The tag's left less the date's, now. */
const gap = (page: Page) => page.evaluate(() => {
  const tag = document.querySelector('#post-41 .kb-moment-tag[data-kb-hung]')!.getBoundingClientRect();
  const date = document.querySelector('#post-41 .kb-act-meta > time')!.getBoundingClientRect();
  return tag.left - date.left;
});

for (const { story, size } of STORIES) {
  test(`[holds] at rest the tag's left is the date's (${story})`, async ({ page }) => {
    await open(page, story, size);
    /* The landing replays first; once its layers are gone the page is at rest. */
    await page.waitForFunction(() => document.querySelector('.kb-landing-layer, .kb-landing-flood') === null, null, { timeout: 20_000 });
    expect(Math.abs(await gap(page))).toBeLessThanOrEqual(TOL);
  });

  for (const how of ['translate: -6px 0', 'transform: translateX(-6px)']) {
    test(`measured again with the area moved by "${how}" and then put back, the tag's left is the date's (${story})`, async ({ page }) => {
      await open(page, story, size);
      await page.waitForFunction(() => document.querySelector('.kb-landing-layer, .kb-landing-flood') === null, null, { timeout: 20_000 });
      const prop = how.split(':')[0]!;
      const value = how.split(':')[1]!.trim();
      await page.evaluate(([p, v]) => {
        (document.querySelector('#post-41 [data-kb-content-area]') as HTMLElement).style.setProperty(p!, v!);
      }, [prop, value]);
      /* Every observer measures again: the viewport one pixel wider, then back. */
      await page.setViewportSize({ width: size.width + 1, height: size.height });
      await page.waitForTimeout(100);
      await page.setViewportSize(size);
      await page.waitForTimeout(100);
      await page.evaluate((p) => {
        (document.querySelector('#post-41 [data-kb-content-area]') as HTMLElement).style.removeProperty(p);
      }, prop);
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      expect(Math.abs(await gap(page))).toBeLessThanOrEqual(TOL);
    });
  }
}
