import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * The ORIGIN boxes wear the plate (docs/plans/2026-12-19-moment-plate-plan.md, Task 4). "The box" is the group named "Origin" (`.kb-origin`). A live box opened to As it landed
 * (`curtains-landed`) shows a plate above its head, outside its row, with Back to now still reachable under the moment's curtain, and an edge around the box. A play-spun box whose content
 * the moment is (`chair-landed`) shows a plate above its head with Reset and the note, and no Back to now, no edge, no "as it landed" in the head, and no old note in the foot.
 * Stories: `/?fixture=boards&story=boards-26-origin-effects--<name>` at 1440 × 1120.
 */
test.use({ bypassCSP: true });

const TOL = 1;
const SIZE = { width: 1440, height: 1120 };
const STORY = (name: string) => `/?fixture=boards&story=boards-26-origin-effects--${name}`;

const box = (page: Page) => page.getByRole('group', { name: 'Origin', exact: true });
const rowEl = (page: Page) => box(page).locator(':scope > .kb-origin-row');
const head = (page: Page) => box(page).locator('.kb-origin-head');
const plateOf = (page: Page) => box(page).locator('.kb-moment-plate');
const rect = async (el: Locator) => (await el.boundingBox())!;

/**
 * The plate draws in the glass's body face, which the page first needs when the plate mounts, after `openBox`'s `fonts.ready` has resolved. Until the face loads, the plate's
 * note can wrap to a second line; when it loads, the plate is one line shorter, and a keeping plate scrolls the page back by the difference before paint (MomentPlate.tsx,
 * `follow`). So the moment's geometry is read once the fonts it asked for are in and two frames have passed (amendment 02).
 */
async function settled(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))));
}

async function openBox(page: Page, name: string): Promise<void> {
  await page.setViewportSize(SIZE);
  await page.goto(STORY(name));
  await expect(box(page)).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** `curtains-landed`: the box's mark with a play, the Lens's fold where it is shut, and As it landed, as e2e/origin-effects.spec.ts 33c does. */
async function landed(page: Page): Promise<void> {
  await openBox(page, 'curtains-landed');
  await box(page).getByRole('button', { name: /, 1 play/u }).first().click();
  const lens = page.getByRole('dialog', { name: 'Cards on this post' });
  const who = lens.getByRole('button', { name: /^1 play · Spritey/u });
  if ((await who.getAttribute('aria-expanded')) === 'false') await who.click();
  await expect(who).toHaveAttribute('aria-expanded', 'true');
  await lens.getByRole('button', { name: 'As it landed' }).click();
  /* The moment's curtain is shut over the box's row. */
  await expect(rowEl(page).locator(':scope > .kb-row-cover')).toHaveCount(1);
  await expect(plateOf(page)).toBeAttached();
  await settled(page);
}

test.describe('L. curtains-landed: a live box opened to As it landed', () => {
  test("L1 the box holds a visible plate, outside the row, whose bottom is the head's top", async ({ page }) => {
    await landed(page);
    const plate = plateOf(page);
    await expect(plate).toBeVisible();
    expect(await plate.evaluate((p) => p.closest('.kb-origin-row') !== null), 'the plate is not inside the row').toBe(false);
    const p = await rect(plate);
    const h = await rect(head(page));
    expect(Math.abs(p.y + p.height - h.y)).toBeLessThanOrEqual(TOL);
  });

  test("L2 the element at the center of the plate's Back to now is that button, with no inert ancestor, while the row holds a cover", async ({ page }) => {
    await landed(page);
    const button = plateOf(page).getByRole('button', { name: 'Back to now', exact: true });
    await expect(button).toBeVisible();
    const result = await button.evaluate((b) => {
      const r = b.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { onTop: el !== null && el.closest('button') === b, inert: b.closest('[inert]') !== null };
    });
    expect(result.onTop, 'the button is what is at its center').toBe(true);
    expect(result.inert, 'no ancestor is inert').toBe(false);
    await expect(rowEl(page).locator('.kb-row-cover')).not.toHaveCount(0);
  });

  test("L3 the box has data-kb-moment=\"moment\" and an edge whose box is the box's own", async ({ page }) => {
    await landed(page);
    await expect(plateOf(page)).toBeVisible();
    await expect(box(page)).toHaveAttribute('data-kb-moment', 'moment');
    const edge = box(page).locator('.kb-moment-edge');
    await expect(edge).toHaveCount(1);
    const e = await rect(edge);
    const b = await rect(box(page));
    expect(Math.abs(e.x - b.x), 'left').toBeLessThanOrEqual(TOL);
    expect(Math.abs(e.y - b.y), 'top').toBeLessThanOrEqual(TOL);
    expect(Math.abs(e.x + e.width - (b.x + b.width)), 'right').toBeLessThanOrEqual(TOL);
    expect(Math.abs(e.y + e.height - (b.y + b.height)), 'bottom').toBeLessThanOrEqual(TOL);
  });

  test('L4 a click on Back to now leaves the box with no plate and no data-kb-moment', async ({ page }) => {
    await landed(page);
    await expect(plateOf(page)).toBeVisible();
    await plateOf(page).getByRole('button', { name: 'Back to now', exact: true }).click();
    await expect(plateOf(page)).toHaveCount(0);
    await expect(box(page)).not.toHaveAttribute('data-kb-moment', /.*/u);
  });
});

test.describe('S. chair-landed: a play-spun box, whose content the moment is', () => {
  async function openChair(page: Page): Promise<void> {
    await openBox(page, 'chair-landed');
    await expect(box(page).locator('.kb-moment')).toBeAttached({ timeout: 10_000 });
    await expect(plateOf(page)).toBeAttached();
    await settled(page);
  }

  test('S1 the box holds a visible plate above the head named "As it landed…", with Reset and the note, and no Back to now', async ({ page }) => {
    await openChair(page);
    const plate = plateOf(page);
    await expect(plate).toBeVisible();
    expect(await plate.getAttribute('aria-label')).toMatch(/^As it landed/u);
    const p = await rect(plate);
    const h = await rect(head(page));
    expect(p.y + p.height, "the plate is above the head: its bottom is at or above the head's top").toBeLessThanOrEqual(h.y + TOL);
    await expect(plate.getByRole('button', { name: 'Reset', exact: true })).toBeVisible();
    await expect(plate.getByText('Nothing you do here is saved.')).toBeVisible();
    await expect(box(page).getByRole('button', { name: 'Back to now' })).toHaveCount(0);
  });

  test('S2 the box has no data-kb-moment and holds no .kb-moment-edge', async ({ page }) => {
    await openChair(page);
    /* With the plate drawn: a box that draws no moment at all has no edge either, and that is not this case. */
    await expect(plateOf(page)).toBeVisible();
    await expect(box(page)).not.toHaveAttribute('data-kb-moment', /.*/u);
    await expect(box(page).locator('.kb-moment-edge')).toHaveCount(0);
  });

  test("S3 the head's text does not contain \"as it landed\", and the box holds no .kb-origin-reset", async ({ page }) => {
    await openChair(page);
    expect(await head(page).innerText()).not.toContain('as it landed');
    await expect(box(page).locator('.kb-origin-reset')).toHaveCount(0);
  });

  test('S4 the box\'s text does not contain "Nothing you do to this post is saved."', async ({ page }) => {
    await openChair(page);
    expect(await box(page).innerText()).not.toContain('Nothing you do to this post is saved.');
  });

  test("[holds] S5 the box's content area still holds the moment's words", async ({ page }) => {
    await openChair(page);
    await expect(box(page).locator('.kb-moment')).toHaveCount(1);
  });
});
