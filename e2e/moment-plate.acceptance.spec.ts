import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * A moment in a thread wears the plate (docs/plans/2026-12-19-moment-plate-plan.md, Task 3). Whoops!'s moment on post #41 (the Lens story, at a desktop's width and a phone's) shows a
 * plate above the row in place of the ring and the tag, an edge around plate and row, a foot that is inert and dimmed, no mask, and a page that does not jump when the moment comes
 * and goes. A curtain shut over the moment's row leaves the plate's Back to now reachable. The Time Machine's present has a plate of its own, with no Reset and no note, and its foot is not inert.
 * "The row" is the post's `[data-kb-post-row]`, "the plate" its `.kb-moment-plate`, "the edge" its `.kb-moment-edge`. Each case waits for the fonts and for the replayed landing to end.
 */
test.use({ bypassCSP: true });

const TOL = 1;
const DESKTOP = { width: 1440, height: 1120 };
const PHONE = { width: 390, height: 844 };
const LENS_STORIES = [
  { story: 'boards-01-lens--washed-clean-as-it-landed', size: DESKTOP, phone: false },
  { story: 'boards-01-lens--washed-clean-as-it-landed-phone', size: PHONE, phone: true },
] as const;

const settle = async (page: Page): Promise<void> => {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForFunction(() => document.querySelector('.kb-landing-layer, .kb-landing-flood') === null, null, { timeout: 20_000 });
  /* Two frames, so a measure that the end of the landing woke has been made. */
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
};

async function openStory(page: Page, story: string, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(`/?fixture=boards&story=${story}`);
}

/** Whoops!'s moment on #41, once it is shown and the landing has ended. */
async function openWhoops(page: Page, story: string, size: { width: number; height: number }): Promise<Locator> {
  await openStory(page, story, size);
  const post = page.locator('#post-41');
  await expect(post.locator('.kb-moment')).toBeAttached({ timeout: 20_000 });
  await settle(page);
  return post;
}

const plateOf = (post: Locator) => post.locator('.kb-moment-plate');
const rowOf = (post: Locator) => post.locator('[data-kb-post-row]').first();
const back = (post: Locator) => post.getByRole('button', { name: 'Back to now', exact: true });
const frames = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
const box = async (el: Locator) => (await el.boundingBox())!;

for (const { story, size, phone } of LENS_STORIES) {
  const where = phone ? 'on a phone' : 'on a desktop';

  test.describe(`W. ${story}`, () => {
    test(`W1 The plate is a visible group named "As it landed…" with Reset, Back to now and the note (${where})`, async ({ page }) => {
      const post = await openWhoops(page, story, size);
      const plate = plateOf(post);
      await expect(plate).toBeVisible();
      expect(await plate.getAttribute('role')).toBe('group');
      expect(await plate.getAttribute('aria-label')).toMatch(/^As it landed/u);
      await expect(post.getByRole('group', { name: /^As it landed/u })).toHaveCount(1);
      await expect(plate.getByRole('button', { name: 'Reset', exact: true })).toBeVisible();
      await expect(plate.getByRole('button', { name: 'Back to now', exact: true })).toBeVisible();
      await expect(plate.getByText('Nothing you do here is saved.')).toBeVisible();
    });

    test(`W2 The plate is outside the row; its bottom is the row's top, its left and right the row's (${where})`, async ({ page }) => {
      const post = await openWhoops(page, story, size);
      await expect(plateOf(post)).toBeVisible();
      expect(await plateOf(post).evaluate((p) => p.closest('[data-kb-post-row]') !== null), 'the plate is not inside the row').toBe(false);
      const p = await box(plateOf(post));
      const r = await box(rowOf(post));
      expect(Math.abs(p.y + p.height - r.y), "the plate's bottom is the row's top").toBeLessThanOrEqual(TOL);
      expect(Math.abs(p.x - r.x), 'left edges').toBeLessThanOrEqual(TOL);
      expect(Math.abs(p.x + p.width - (r.x + r.width)), 'right edges').toBeLessThanOrEqual(TOL);
    });

    test(`W3 The old frame is gone: no ring, tag or list, and the date is visible and pressable (${where})`, async ({ page }) => {
      const post = await openWhoops(page, story, size);
      /* A plate is there, so a post that draws nothing of a moment is not what passes. */
      await expect(plateOf(post)).toBeVisible();
      await expect(post.locator('.kb-moment-ring')).toHaveCount(0);
      await expect(post.locator('.kb-moment-tag')).toHaveCount(0);
      await expect(post.locator('.kb-moment-list')).toHaveCount(0);
      const time = post.locator('.kb-act-meta > time');
      await expect(time).toBeVisible();
      const atCenter = await time.evaluate((t) => {
        const r = t.getBoundingClientRect();
        const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return el !== null && (el === t || t.contains(el));
      });
      expect(atCenter, 'the element at the date\'s center is the date or inside it').toBe(true);
    });

    test(`W4 The edge: data-kb-moment="moment", its box the plate and the row together, taking no pointer (${where})`, async ({ page }) => {
      const post = await openWhoops(page, story, size);
      await expect(post).toHaveAttribute('data-kb-moment', 'moment');
      const edge = post.locator('.kb-moment-edge');
      await expect(edge).toHaveCount(1);
      const e = await box(edge);
      const p = await box(plateOf(post));
      const r = await box(rowOf(post));
      expect(Math.abs(e.y - p.y), "the edge's top is the plate's top").toBeLessThanOrEqual(TOL);
      expect(Math.abs(e.x - r.x), "left is the row's").toBeLessThanOrEqual(TOL);
      expect(Math.abs(e.x + e.width - (r.x + r.width)), "right is the row's").toBeLessThanOrEqual(TOL);
      expect(Math.abs(e.y + e.height - (r.y + r.height)), "bottom is the row's").toBeLessThanOrEqual(TOL);
      await expect(edge).toHaveCSS('pointer-events', 'none');
    });

    test(`W5 The hold's ring does not apply while the moment shows, and does after Back to now (${where})`, async ({ page }) => {
      const post = await openWhoops(page, story, size);
      await expect(plateOf(post)).toBeVisible();
      await expect(post).toHaveCSS('box-shadow', 'none');
      await back(post).click();
      await expect(post.locator('.kb-moment')).toHaveCount(0);
      await frames(page);
      expect(await post.evaluate((a) => getComputedStyle(a).boxShadow)).not.toBe('none');
    });

    test(`W6 The foot is inert and dimmed while the moment shows, and neither after Back to now (${where})`, async ({ page }) => {
      const post = await openWhoops(page, story, size);
      const foot = post.locator('.kb-act-foot');
      await expect(plateOf(post)).toBeVisible();
      await expect(foot).toHaveAttribute('inert', '');
      expect(Number(await foot.evaluate((f) => getComputedStyle(f).opacity))).toBeLessThan(1);
      await back(post).click();
      await expect(post.locator('.kb-moment')).toHaveCount(0);
      await frames(page);
      await expect(foot).not.toHaveAttribute('inert', /.*/u);
      expect(Number(await foot.evaluate((f) => getComputedStyle(f).opacity))).toBeGreaterThanOrEqual(1);
    });

    test(`W7 No mask: the moment's body has no clip-path and the content area is not marked clipped (${where})`, async ({ page }) => {
      const post = await openWhoops(page, story, size);
      await expect(plateOf(post)).toBeVisible();
      await expect(post.locator('.kb-moment-body')).toHaveCSS('clip-path', 'none');
      await expect(post.locator('[data-kb-content-area]').first()).not.toHaveAttribute('data-kb-moment-clipped', /.*/u);
    });

    test(`[holds] W9 After Reset the moment is still there (${where})`, async ({ page }) => {
      const post = await openWhoops(page, story, size);
      await post.getByRole('button', { name: 'Reset', exact: true }).click();
      await frames(page);
      await expect(post.locator('.kb-moment')).toHaveCount(1);
    });
  });
}

test.describe('W8. the page does not jump (desktop only)', () => {
  const story = 'boards-01-lens--washed-clean-as-it-landed';
  const rowTop = (post: Locator) => post.evaluate((a) => a.querySelector('[data-kb-post-row]')!.getBoundingClientRect().top);

  test('W8 the row\'s top is the same before and after Back to now, and before and after As it landed is pressed again', async ({ page }) => {
    const post = await openWhoops(page, story, DESKTOP);
    await expect(plateOf(post)).toBeVisible();
    const plateHeight = (await box(plateOf(post))).height;
    /* The page is scrolled so that it has moved at least the plate's height: the reader is below the plate's top and the page can take the correction. */
    await page.evaluate((h) => window.scrollTo(0, Math.max(h * 3, 200)), plateHeight);
    await frames(page);
    expect(await page.evaluate(() => window.scrollY), 'the page has moved at least the plate\'s height').toBeGreaterThanOrEqual(plateHeight);

    const before = await rowTop(post);
    await back(post).click();
    await expect(post.locator('.kb-moment')).toHaveCount(0);
    await expect(plateOf(post)).toHaveCount(0);
    await frames(page);
    const afterBack = await rowTop(post);
    expect(Math.abs(afterBack - before), 'Back to now').toBeLessThanOrEqual(TOL);

    /* As it landed pressed again in the Lens: measured once the plate is back. */
    await page.getByRole('dialog').getByRole('button', { name: 'As it landed', exact: true }).first().click();
    await expect(plateOf(post)).toBeVisible();
    await settle(page);
    const afterLanded = await rowTop(post);
    expect(Math.abs(afterLanded - afterBack), 'As it landed pressed again').toBeLessThanOrEqual(TOL);
  });
});

test.describe("C. boards-28-it-s-curtains--one-shut: a curtain shut over the moment's row", () => {
  /* The curtained post is marked before anything opens; the moment's curtain is then shut over its row, as e2e/its-curtains.spec.ts opens it. */
  async function openMoment(page: Page): Promise<Locator> {
    await page.setViewportSize(DESKTOP);
    await page.goto('/?fixture=boards&story=boards-28-it-s-curtains--one-shut');
    const curtained = page.locator('article:has(.dw-curtain-button)').first();
    await expect(curtained).toBeVisible({ timeout: 20_000 });
    await curtained.evaluate((a) => a.setAttribute('data-test-curtained', ''));
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const post = page.locator('article[data-test-curtained]');
    await post.locator('.dw-curtain-button').click();
    await expect(page.locator('.kb-row-cover')).toHaveCount(0, { timeout: 10_000 });
    await post.getByRole('button', { name: /It.s Curtains/u }).first().click();
    const lens = page.getByRole('dialog');
    const landed = lens.getByRole('button', { name: 'As it landed' });
    if (!(await landed.isVisible())) await lens.getByText(/\d+ plays?/u).first().click();
    await landed.click();
    await expect(post.locator('.kb-moment')).toBeAttached({ timeout: 10_000 });
    await settle(page);
    return post;
  }

  test('C1 the row holds one .kb-row-cover, and the plate is visible', async ({ page }) => {
    const post = await openMoment(page);
    await expect(rowOf(post).locator('.kb-row-cover')).toHaveCount(1);
    await expect(plateOf(post)).toBeVisible();
  });

  test('C2 the element at the center of the plate\'s Back to now is that button, and no ancestor of it is inert', async ({ page }) => {
    const post = await openMoment(page);
    const button = plateOf(post).getByRole('button', { name: 'Back to now', exact: true });
    await expect(button).toBeVisible();
    const result = await button.evaluate((b) => {
      const r = b.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { onTop: el !== null && el.closest('button') === b, inert: b.closest('[inert]') !== null };
    });
    expect(result.onTop, "the button is what is at its center, under the curtain's cover").toBe(true);
    expect(result.inert, 'no ancestor is inert').toBe(false);
  });

  test('C3 a click on Back to now ends the moment: no .kb-moment and no plate', async ({ page }) => {
    const post = await openMoment(page);
    await expect(plateOf(post)).toBeVisible();
    await plateOf(post).getByRole('button', { name: 'Back to now', exact: true }).click();
    await expect(post.locator('.kb-moment')).toHaveCount(0);
    await expect(plateOf(post)).toHaveCount(0);
  });
});

test.describe('P. boards-34-time-machine--played: the present', () => {
  /* The first mark's Lens, and the button that shows the post as it is now. */
  async function openPresent(page: Page): Promise<Locator> {
    await page.setViewportSize(DESKTOP);
    await page.goto('/?fixture=boards&story=boards-34-time-machine--played');
    await expect(page.locator('.kb-mark').first()).toBeVisible({ timeout: 20_000 });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.locator('.kb-mark').first().click();
    await page.getByRole('dialog').getByRole('button', { name: /present/iu }).first().click();
    const post = page.locator('article:has(.kb-moment)').first();
    await expect(post).toBeVisible({ timeout: 10_000 });
    await settle(page);
    return post;
  }

  test('P1 the post has data-kb-moment="present" and a plate named "The present" with a button "Back to the rewind"', async ({ page }) => {
    const post = await openPresent(page);
    await expect(post).toHaveAttribute('data-kb-moment', 'present');
    const plate = plateOf(post);
    await expect(plate).toBeVisible();
    expect(await plate.getAttribute('aria-label')).toBe('The present');
    await expect(post.getByRole('group', { name: 'The present', exact: true })).toHaveCount(1);
    await expect(plate.getByRole('button', { name: 'Back to the rewind', exact: true })).toBeVisible();
  });

  test('P2 the plate has no Reset and no "Nothing you do here is saved."', async ({ page }) => {
    const post = await openPresent(page);
    /* The plate (`.kb-moment-plate`) is there first, so a post with no plate does not pass for one with nothing on it. */
    const plate = plateOf(post);
    await expect(plate).toBeVisible();
    expect(await plate.getAttribute('aria-label')).toBe('The present');
    await expect(plate.getByRole('button', { name: 'Reset' })).toHaveCount(0);
    await expect(plate.getByText('Nothing you do here is saved.')).toHaveCount(0);
  });

  test("P3 the post's .kb-act-foot is not inert", async ({ page }) => {
    const post = await openPresent(page);
    /* With the present's plate drawn: the foot of a post that wears no plate is not inert either, and that is not this case. */
    await expect(plateOf(post)).toBeVisible();
    await expect(post.locator('.kb-act-foot')).not.toHaveAttribute('inert', /.*/u);
  });
});
