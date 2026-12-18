import { expect, test, type Page } from '@playwright/test';
import { throttle } from './throttle.ts';

/**
 * A landing whose row grows while it plays (issue #1940). The flood fills the post's row border to border ("An effect fills the post, border to border";
 * docs/plans/2026-12-17-landing-row-design.md, points 4 and 5), so its circle reaches the row's farthest corner on every frame it is shut, not only the corners
 * the row had when the landing started. In the owner's recording the ORIGIN box grew under the flood of As it landed, because You Were Saying on the spun post
 * typed its words out again in the moment, and the flood's circle, sized once, left the row's lower corners bare.
 *
 * The case is the box of `boards-26-origin-effects--curtains-landed` (a curtain that landed and has ended), opened to As it landed from the curtain's mark, as
 * the owner did. The words are grown here, by the content area's height, the moment the flood is up: what grows them (a typing replay, a curtain opening on
 * typed words) is no part of what this holds, and a card that stops growing them would leave the case holding nothing.
 */
test.use({ bypassCSP: true, viewport: { width: 1440, height: 1120 } });
test.beforeEach(({ page }) => throttle(page));

const box = (page: Page) => page.getByRole('group', { name: 'Origin', exact: true });
/** How much the words grow under the flood, in px: past the 2 px the circle reaches beyond the farthest corner, by far. */
const GROWTH = 160;

test("the flood reaches every corner of the ORIGIN box's row on each frame it is shut, as the row grows under it", async ({ page }) => {
  await page.goto('/?fixture=boards&story=boards-26-origin-effects--curtains-landed');
  await expect(box(page)).toBeVisible({ timeout: 20_000 });
  await box(page).getByRole('button', { name: /It.s Curtains/u }).first().click();
  const lens = page.getByRole('dialog', { name: 'Cards on this post' });
  const landed = lens.getByRole('button', { name: 'As it landed' });
  /* The curtain's play has ended, so its kind and its row in the Lens may start folded: each is opened where it is. */
  const who = lens.getByRole('button', { name: /1 play · Spritey/u });
  await expect(who).toBeVisible();
  if ((await who.getAttribute('aria-expanded')) === 'false') await who.click();
  const played = lens.getByRole('button', { name: /Spritey played/u });
  await expect(played.or(landed).first()).toBeVisible();
  if (!(await landed.isVisible())) await played.click();
  await expect(landed).toBeVisible();
  /*
   * Every frame from the press to the flood's end: the row's padding box and the circle the flood's face is cut to, where it is a circle. The frame the flood
   * first shows, the content area is given more height, as words typed out again give it.
   */
  await page.evaluate((growth) => {
    const frames: { w: number; h: number; r: number; x: number; y: number }[] = [];
    const seen = { frames, before: 0, up: false };
    (window as unknown as { __seen: typeof seen }).__seen = seen;
    let grown = false;
    const t0 = performance.now();
    const look = (): void => {
      const face = document.querySelector<HTMLElement>('.kb-origin-row > .kb-landing-flood > .kb-glass-pane-face');
      const row = face?.parentElement?.parentElement;
      if (face && row && !grown) {
        const area = row.querySelector<HTMLElement>(':scope > .kb-origin-area')!;
        seen.before = row.clientHeight;
        area.style.minHeight = `${area.getBoundingClientRect().height + growth}px`;
        grown = true;
      }
      const m = face ? /circle\(([\d.]+)px at ([\d.]+)px ([\d.]+)px\)/u.exec(getComputedStyle(face).clipPath) : null;
      if (m && row) frames.push({ w: row.clientWidth, h: row.clientHeight, r: Number(m[1]), x: Number(m[2]), y: Number(m[3]) });
      /* Until the flood has come and gone, with a cap far past a landing's length so a lost flood cannot hold the page. */
      if (face) seen.up = true;
      if (!(seen.up && !face) && performance.now() - t0 < 30_000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, GROWTH);
  await landed.click();
  await expect(box(page).locator('.kb-origin-row > .kb-landing-flood')).toHaveCount(1, { timeout: 10_000 });
  await expect(box(page).locator('.kb-landing-flood')).toHaveCount(0, { timeout: 15_000 });
  const { frames, before } = await page.evaluate(() => (window as unknown as { __seen: { frames: { w: number; h: number; r: number; x: number; y: number }[]; before: number } }).__seen);
  /* The row grew under the flood: otherwise this case holds nothing. */
  expect(Math.min(...frames.map((f) => f.h)) - before, 'the row grew under the flood').toBeGreaterThanOrEqual(GROWTH - 2);
  /* The frames the flood is fully open on, once the row has grown: its circle has stopped widening, so it must cover the row. */
  const open = frames.filter((f, i) => f.r > 0 && i > 0 && f.r <= frames[i - 1]!.r);
  expect(open.length, 'the flood opened').toBeGreaterThan(0);
  const bare = open.filter((f) => Math.max(...[[0, 0], [f.w, 0], [0, f.h], [f.w, f.h]].map(([cx, cy]) => Math.hypot(cx! - f.x, cy! - f.y))) > f.r);
  expect(bare.map((f) => `row ${f.w}x${f.h}, circle ${f.r} at ${f.x},${f.y}`), 'frames whose circle leaves a corner of the row bare').toEqual([]);
});
