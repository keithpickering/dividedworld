import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { settled } from './settled.ts';

/**
 * A duel's mark as a browser draws it (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 12): the mark stands on both characters'
 * postbits, Tab reaches each and Enter opens its Lens, whose row names both characters and both times of the window, and axe finds
 * nothing with the Lens shut or open. The story is `Boards/01 Lens: a duel` > `At rest` (engine/ui/cards/Duel.board.stories.tsx), which
 * plays the instance's own duel card and opens nothing itself.
 */
test.use({ bypassCSP: true });

const STORY = '/?fixture=boards&story=boards-01-lens-a-duel--at-rest';
const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** The mark of the duel on one post's postbit: Ash, who played it, wrote post 1, and Birch, whom it landed on, post 2. */
const MARK = (post: number) => `#post-${post} .kb-postbit .kb-mark[data-kb-card="loser-leaves-town"]`;

async function open(page: Page) {
  await page.goto(STORY);
  for (const post of [1, 2]) await expect(page.locator(MARK(post)), `the mark on post ${post}`).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  await settled(page, { loops: true });
}

/** Presses Tab until the element is focused; fails where the page's whole tab order does not hold it. */
async function tabTo(page: Page, selector: string) {
  for (let i = 0; i < 150; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return;
  }
  throw new Error(`Tab never reached ${selector}`);
}

/** axe's violations over the whole page, contrast included; none when the page is right. */
async function violations(page: Page): Promise<string[]> {
  await page.addStyleTag({ content: '.kb-smoke-layers { display: none !important; }' });
  await page.evaluate(axeSource);
  const found = await page.evaluate(async (tags) => {
    const axe = (window as unknown as { axe: { run(c: unknown, o: unknown): Promise<{ violations: { id: string; nodes: { target: unknown }[] }[] }> } }).axe;
    return (await axe.run(document, { runOnly: { type: 'tag', values: tags } })).violations;
  }, TAGS);
  /* The page's own scroll is the viewport's, as e2e/a11y.spec.ts lets go. */
  return found
    .map((v) => ({ ...v, nodes: v.id === 'scrollable-region-focusable' ? v.nodes.filter((n) => !(Array.isArray(n.target) && n.target.length === 1 && (n.target[0] === 'body' || n.target[0] === 'html'))) : v.nodes }))
    .filter((v) => v.nodes.length > 0)
    .map((v) => `${v.id}: ${v.nodes.slice(0, 8).map((n) => JSON.stringify(n.target)).join(' | ')}`);
}

for (const [who, post] of [['the character that played it', 1], ['the character it landed on', 2]] as const) {
  test(`Tab reaches the mark on the postbit of ${who}, and Enter opens a Lens that names both characters and both times`, async ({ page }) => {
    await open(page);
    await tabTo(page, MARK(post));
    await page.keyboard.press('Enter');
    const lens = page.locator('.kb-lens');
    await expect(lens).toBeVisible();
    await expect(lens).toContainText('Loser Leaves Town');
    await expect(lens).toContainText(/Ash against Birch, from the settlement of \S.*\d.* to the settlement of \S.*\d.*\. Whichever earns less Aura in that window is banned for 3 days\. A tie bans both\./u);
    await settled(page, { loops: true });
    expect(await violations(page)).toEqual([]);
  });
}

test('axe finds nothing on the thread with the mark on both postbits', async ({ page }) => {
  await open(page);
  expect(await violations(page)).toEqual([]);
});
