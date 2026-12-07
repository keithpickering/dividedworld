import { expect, test, type Locator, type Page } from '@playwright/test';
import { settled, settledPost } from './settled.ts';
import { GROWTH } from './late-room.tsx';

/**
 * The settled helper waits on what the effects say (deterministic end-to-end plan, Task 5; design section 1): a post whose card is still making room marks its content
 * area `data-kb-settling`, and `settled` does not return while any area carries it. The post is `LateRoom`'s (e2e/late-room.tsx): it says it is settling, grows its
 * content area by 120 px after 600 ms, and then says it is done. The second test is the helper's self-test: the same function with the `[data-kb-settling]`
 * condition removed (`withoutSettling`, for this spec alone) returns before the growth on the same page, so the first test's wait is shown to be the one that
 * does the work.
 */
test.use({ bypassCSP: true });

const STORY = '/?fixture=boards&story=e2e-late-room--grows';

/** The content area `LateRoom` grows, and where it says it grew from. */
const area = (page: Page): Locator => page.locator('[data-kb-content-area]:has([data-late-room])').first();
const room = (page: Page): Locator => page.locator('[data-late-room]').first();
const grown = (page: Page): Promise<string | null> => room(page).getAttribute('data-late-room');
const height = (el: Locator): Promise<number> => el.evaluate((node) => Math.round(node.getBoundingClientRect().height));

/** Opens the story, where the room has not been made yet. */
async function open(page: Page): Promise<void> {
  await page.goto(STORY);
  await expect(room(page)).toBeAttached();
  expect(await grown(page)).toBe('waiting');
}

test('settled returns after the content area has grown', async ({ page }) => {
  await open(page);
  await settled(page, { loops: true });
  expect(await grown(page)).toBe('grown');
  const from = Number(await room(page).getAttribute('data-grown-from'));
  expect(await height(area(page))).toBe(Math.round(from + GROWTH));
  await expect(area(page)).not.toHaveAttribute('data-kb-settling', /.*/u);
});

test('the helper without its settling condition returns before the growth', async ({ page }) => {
  await open(page);
  await settled(page, { loops: true, withoutSettling: true });
  expect(await grown(page)).toBe('waiting');
  const ungrown = await height(area(page));
  await settled(page, { loops: true });
  expect(await height(area(page))).toBeGreaterThanOrEqual(ungrown + GROWTH - 1);
});

test('settledPost waits on the one content area alone', async ({ page }) => {
  await open(page);
  await settledPost(page, room(page));
  expect(await grown(page)).toBe('grown');
});
