import { expect, test, type Page } from '@playwright/test';

/**
 * Whoops!'s moment hangs its tag on the date bar (docs/plans/2026-12-18-row-corners-plan.md, Task 2), and where it stands vertically and how far it
 * reaches are the other half of its place (the moment-tag-shake acceptance spec holds its left): at rest the tag's foot is on the top edge of the
 * post's content area as Moment.tsx measures it (`[data-kb-content-area]`'s top plus its border, `clientTop`), and the tag's right edge is at or
 * left of the left edge, less the 8px room, of the first visible item on the date bar to the right of the date (`.kb-act-meta > :not(time)` with a width, as the
 * measure picks them). Where the bar has no such item, the tag stops within the bar.
 * Stories: Lens "washed clean, as it landed", at a desktop's width and a phone's. Only the phone's tag is wide enough for its reach to bind
 * (a poison that dropped the room turned the phone red and left the desktop green); the desktop's reach case is kept as a bound that holds.
 */
test.use({ bypassCSP: true });

const TOL = 0.5;
const ROOM = 8;
const STORIES = [
  { story: 'boards-01-lens--washed-clean-as-it-landed', size: { width: 1440, height: 1120 } },
  { story: 'boards-01-lens--washed-clean-as-it-landed-phone', size: { width: 390, height: 844 } },
];

async function atRest(page: Page, story: string, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(`/?fixture=boards&story=${story}`);
  await expect(page.locator('#post-41 .kb-moment-tag[data-kb-hung]')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForFunction(() => document.querySelector('.kb-landing-layer, .kb-landing-flood') === null, null, { timeout: 20_000 });
  /* Two frames, so a measure that the end of the landing woke has been made. */
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

const measure = (page: Page) => page.evaluate(() => {
  const tag = document.querySelector('#post-41 .kb-moment-tag[data-kb-hung]')!.getBoundingClientRect();
  const body = document.querySelector('#post-41 [data-kb-content-area]') as HTMLElement;
  const bar = document.querySelector('#post-41 .kb-act-meta') as HTMLElement;
  const date = bar.querySelector(':scope > time')!.getBoundingClientRect();
  const items = [...bar.querySelectorAll<HTMLElement>(':scope > :not(time)')]
    .filter((e) => e.offsetWidth > 0 && e.getBoundingClientRect().left > date.left)
    .map((e) => e.getBoundingClientRect().left);
  return {
    bottom: tag.bottom,
    bodyTop: body.getBoundingClientRect().top + body.clientTop,
    right: tag.right,
    next: items.length > 0 ? Math.min(...items) : null,
    barRight: bar.getBoundingClientRect().right,
  };
});

for (const { story, size } of STORIES) {
  test(`at rest the tag's foot is on the content area's top edge (${story})`, async ({ page }) => {
    await atRest(page, story, size);
    const m = await measure(page);
    expect(Math.abs(m.bottom - m.bodyTop)).toBeLessThanOrEqual(1);
  });

  test(`at rest the tag stops short of the next item on the date bar (${story})`, async ({ page }) => {
    await atRest(page, story, size);
    const m = await measure(page);
    /* The room Moment.tsx keeps from the next item (TAG_GAP, 8px); with no item, the bar's right edge. */
    expect(m.right).toBeLessThanOrEqual((m.next === null ? m.barRight : m.next - ROOM) + TOL);
  });
}
