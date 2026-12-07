import { expect, test, type Locator, type Page } from '@playwright/test';
import { settled, settledPost } from './settled.ts';
import { GROWTH, RELEASE } from './late-room.tsx';

/**
 * The settled helper waits on what the effects say (deterministic end-to-end plan, Task 5; design section 1): a post whose card is still making room marks its content
 * area `data-kb-settling`, and `settled` does not return while any area carries it. The post is `LateRoom`'s (e2e/late-room.tsx): it says it is settling, grows its
 * content area by 120 px after 600 ms, and then says it is done. The second test is the helper's self-test: the same function with the `[data-kb-settling]`
 * condition removed (`withoutSettling`, for this spec alone) returns before the growth on the same page, so the first test's wait is shown to be the one that
 * does the work.
 */
test.use({ bypassCSP: true });

const STORY = '/?fixture=boards&story=e2e-late-room--grows';
/** The same story with the room held until the test releases it, so the self-test depends on no clock. */
const HELD = `${STORY}&late=hold`;
const release = (page: Page) => page.evaluate((name) => globalThis.dispatchEvent(new Event(name)), RELEASE);

/** The content area `LateRoom` grows, and where it says it grew from. */
const area = (page: Page): Locator => page.locator('[data-kb-content-area]:has([data-late-room])').first();
const room = (page: Page): Locator => page.locator('[data-late-room]').first();
const grown = (page: Page): Promise<string | null> => room(page).getAttribute('data-late-room');
const height = (el: Locator): Promise<number> => el.evaluate((node) => Math.round(node.getBoundingClientRect().height));

/** Opens the story, where the room has not been made yet. */
async function open(page: Page, address = STORY): Promise<void> {
  await page.goto(address);
  await expect(room(page)).toBeAttached();
  /* Only the held story is known to be waiting here; the timed one may already have grown on a slow machine. */
  if (address === HELD) expect(await grown(page)).toBe('waiting');
}

test('settled returns after the content area has grown', async ({ page }) => {
  await open(page);
  await settled(page, { loops: true });
  expect(await grown(page)).toBe('grown');
  const from = Number(await room(page).getAttribute('data-grown-from'));
  expect(await height(area(page))).toBe(Math.round(from + GROWTH));
  await expect(area(page)).not.toHaveAttribute('data-kb-settling', /.*/u);
});

test('the helper without its settling condition returns while the room is still being made', async ({ page }) => {
  await open(page, HELD);
  try {
    /* Raced against a sentinel, so a helper that waits for the room fails here by name and not by the test's timeout. */
    const returned = settled(page, { loops: true, withoutSettling: true }).then(() => 'returned' as const, () => 'failed' as const);
    expect(await Promise.race([returned, page.waitForTimeout(3_000).then(() => 'still waiting' as const)])).toBe('returned');
    expect(await grown(page)).toBe('waiting');
    const ungrown = await height(area(page));
    await release(page);
    await settled(page, { loops: true });
    expect(await height(area(page))).toBeGreaterThanOrEqual(ungrown + GROWTH - 1);
  } finally {
    await release(page);
  }
});

test('the helper holds while the room is being made and returns when it is made', async ({ page }) => {
  await open(page, HELD);
  /* A wait still pending when an assertion fails would reject after the test is over: it is released and its outcome swallowed. */
  const done = settled(page, { loops: true }).then(() => 'returned' as const, () => 'failed' as const);
  try {
    /* A timed claim that can only err toward passing: the helper cannot return while an effect says it is settling, however slow the machine. */
    expect(await Promise.race([done, page.waitForTimeout(1_000).then(() => 'waiting' as const)])).toBe('waiting');
    expect(await grown(page)).toBe('waiting');
    await release(page);
    expect(await done).toBe('returned');
    const from = Number(await room(page).getAttribute('data-grown-from'));
    expect(await height(area(page))).toBe(Math.round(from + GROWTH));
  } finally {
    await release(page);
    await done;
  }
});

test('settledPost waits on the one content area alone', async ({ page }) => {
  await open(page, HELD);
  /* Another post's area on the same page, which has no card that is settling. */
  const other = page.locator('[data-kb-content-area]:not(:has([data-late-room]))').first();
  await expect(other).toBeAttached();
  const race = (done: Promise<'returned'>, wait: number) => Promise.race([done, page.waitForTimeout(wait).then(() => 'waiting' as const)]);
  const held = settledPost(page, room(page)).then(() => 'returned' as const, () => 'failed' as const);
  try {
    /* Raced against a sentinel so a wait that is page-wide fails here by name. */
    expect(await race(settledPost(page, other).then(() => 'returned' as const), 3_000)).toBe('returned');
    /* A timed claim that can only err toward passing: the wait cannot return while the post's own card says it is settling. */
    expect(await race(held as Promise<'returned'>, 1_000)).toBe('waiting');
    await release(page);
    expect(await held).toBe('returned');
    expect(await grown(page)).toBe('grown');
  } finally {
    await release(page);
    await held;
  }
});
