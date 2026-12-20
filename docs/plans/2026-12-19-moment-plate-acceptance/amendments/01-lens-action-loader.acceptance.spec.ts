import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * The Lens's actions load with the loader alone (docs/plans/2026-12-19-moment-plate-plan.md, Task 1). A busy As it landed holds its label and its loader in one stack:
 * the tile keeps the one line and the width it has at rest, the label is hidden (its box kept), and the loader stands centered where the label was.
 * Story: `boards-01-lens--as-it-landed-loading` (post #41's Lens open on Whoops!, the top play's As it landed pressed, its moment's read never answering) at 1440 × 1120.
 * The first row's tile is the busy one; the second row's is at rest, and is the height, the width and the label opacity the busy tile is held to.
 */
test.use({ bypassCSP: true });

const TOL = 0.5;
const STORY = 'boards-01-lens--as-it-landed-loading';

const rows = (page: Page) => page.locator('.kb-lens-row');
const landed = (row: Locator) => row.getByRole('button', { name: 'As it landed' });

async function open(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 1120 });
  await page.goto(`/?fixture=boards&story=${STORY}`);
  await expect(landed(rows(page).first())).toHaveAttribute('aria-busy', 'true', { timeout: 20_000 });
  await expect(rows(page).nth(1)).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  /* The fade is the glass button's; 400 ms is past it. */
  await page.waitForTimeout(400);
}

const box = async (el: Locator) => (await el.boundingBox())!;

/* Amendment 01: Spin thread shares its grid row with React (44px) and is stretched to it, while As it landed sits in the next grid row, 36px busy or at rest;
   so the one line the busy tile keeps is read against the same tile at rest in the second row. */
test("The busy tile's height equals the height of the As it landed tile in the second row, which is at rest", async ({ page }) => {
  await open(page);
  const busy = await box(landed(rows(page).first()));
  const rest = await box(landed(rows(page).nth(1)));
  expect(Math.abs(busy.height - rest.height)).toBeLessThanOrEqual(TOL);
});

test("The busy tile's width equals the width of the As it landed tile in the second row, which is at rest", async ({ page }) => {
  await open(page);
  const busy = await box(landed(rows(page).first()));
  const rest = await box(landed(rows(page).nth(1)));
  expect(Math.abs(busy.width - rest.width)).toBeLessThanOrEqual(TOL);
});

test('The busy tile\'s label is hidden (opacity 0) with its box kept', async ({ page }) => {
  await open(page);
  const label = landed(rows(page).first()).locator('.kb-kit-tile-label');
  await expect(label).toHaveCSS('opacity', '0');
  expect((await box(label)).width).toBeGreaterThan(0);
});

test("The busy tile's spinner is visible and centered on the label", async ({ page }) => {
  await open(page);
  const tile = landed(rows(page).first());
  const spinner = tile.locator('.kb-spinner');
  await expect(spinner).toHaveCSS('opacity', '1');
  const s = await box(spinner);
  const l = await box(tile.locator('.kb-kit-tile-label'));
  expect(Math.abs(s.x + s.width / 2 - (l.x + l.width / 2))).toBeLessThanOrEqual(1);
});

/*
 * A guard that must pass on the base, where the busy story does not exist: the same world with no play pressed (`LensWhoopsWho`), whose second row's tile is at rest as the
 * busy story's is.
 */
test("[holds] The tile at rest in the second row shows its label (opacity 1)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1120 });
  await page.goto('/?fixture=boards&story=boards-01-lens--lens-whoops-who');
  await expect(rows(page).nth(1)).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(landed(rows(page).nth(1)).locator('.kb-kit-tile-label')).toHaveCSS('opacity', '1');
});
