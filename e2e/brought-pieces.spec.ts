import { expect, test, type Locator } from '@playwright/test';

/**
 * The empty elements a row holds for the pieces a rewind brought back (engine/ui/cards/brought.ts) take no pointer, which only a browser computes: what is drawn into one later lies over a bar, a curtain
 * and a row of smoke, and every press must still reach what is under it. The post is e2e/brought-pieces.board.stories.tsx's.
 */
const STORY = '/?fixture=boards&story=e2e-brought-pieces--rewound';

const pointerEvents = (of: Locator): Promise<string[]> => of.evaluateAll((els) => els.map((el) => getComputedStyle(el).pointerEvents));

test('a rewound row\'s `over` and `line` take no pointer, and the bar under them is pressed as before', async ({ page }) => {
  await page.goto(STORY);
  const post = page.getByRole('article', { name: /^Post 2 /u });
  const show = post.getByRole('button', { name: /^Show post #/u });
  await expect(show).toBeVisible();
  const over = post.locator('.kb-brought-over');
  const line = post.locator('.kb-brought-line');
  /* The bar's, the curtain's and the smoke's. */
  await expect(over).toHaveCount(3);
  await expect(line).toHaveCount(1);
  expect(await pointerEvents(over)).toEqual(['none', 'none', 'none']);
  expect(await pointerEvents(line)).toEqual(['none']);
  /* The bar's `over` covers it from edge to edge, inside its border. */
  const bar = await post.locator('.kb-fold-bar').boundingBox();
  const cover = await post.locator('.kb-fold-bar > .kb-brought-over').boundingBox();
  expect(cover!.width).toBeCloseTo(bar!.width, 0);
  expect(cover!.height).toBeCloseTo(bar!.height, 0);
  /* An empty `line` takes no room: the number stands one gap from what follows it, as on a bar no rewind brought back. */
  const between = await post.locator('.kb-fold-bar').evaluate((el) => {
    const edge = (part: string) => el.querySelector(part)!.getBoundingClientRect();
    return edge('.kb-fold-gap').left - edge('.kb-fold-seq').right - parseFloat(getComputedStyle(el).columnGap);
  });
  expect(between).toBeCloseTo(0, 0);
  /* A press where it lies reaches the toggle under it. */
  await post.locator('.kb-fold-bar').click();
  await expect(post.getByRole('button', { name: /^Hide post #/u })).toBeVisible();
});
