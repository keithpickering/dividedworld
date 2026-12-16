import { expect, test, type Page } from '@playwright/test';
import { settled } from './settled.ts';
import { throttle } from './throttle.ts';

/**
 * Time Machine's tape in a browser (docs/plans/2026-12-13-time-machine-tape-plan.md, Task 3). The stories are instances/divided-world/ui/time-machine/TimeMachine.board.stories.tsx.
 *
 * 1. On `LongFirstLine` no word's box lies under the read-out: the strip (`.dw-tm`'s 26 px of top padding) begins the words below it. Its poison is the strip's padding removed, which lets the first line run up under the boxes.
 * 2. On `Played` a link in the words under the tape takes a press: every part of the tape takes no pointer. Its poison is a tape layer that takes the pointer (`pointer-events: auto` on the layer).
 */
test.use({ bypassCSP: true, viewport: { width: 1440, height: 1120 } });
test.beforeEach(({ page }) => throttle(page));

const STORY = (name: string) => `/?fixture=boards&story=boards-34-time-machine--${name}`;

/** Opens a story and waits for the tape's play read-out (the rewind has run, so the date box is there) and the fonts. */
async function open(page: Page, name: string) {
  await page.goto(STORY(name));
  await expect(page.locator('.dw-tm-layer')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.dw-tm-osd')).toHaveCount(2, { timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
  await settled(page, { loops: true });
}

test('1. on a post whose first line is long, no word lies under the read-out', async ({ page }) => {
  await open(page, 'long-first-line');
  const found = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.dw-tm-osd')].map((e) => e.getBoundingClientRect());
    const host = document.querySelector('.dw-tm')!;
    const words: { text: string; top: number; bottom: number; left: number; right: number }[] = [];
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement?.closest('.dw-tm-layer, .kb-visually-hidden')) continue;
      for (const m of (node.textContent ?? '').matchAll(/\S+/gu)) {
        const range = document.createRange();
        range.setStart(node, m.index!);
        range.setEnd(node, m.index! + m[0].length);
        for (const r of range.getClientRects()) words.push({ text: m[0], top: r.top, bottom: r.bottom, left: r.left, right: r.right });
      }
    }
    const under = words.filter((w) => boxes.some((b) => w.left < b.right && w.right > b.left && w.top < b.bottom && w.bottom > b.top)).map((w) => w.text);
    return { boxes: boxes.length, words: words.length, under };
  });
  expect(found.boxes, 'the read-out is drawn').toBe(2);
  expect(found.words, 'the words are measured').toBeGreaterThan(20);
  expect(found.under).toEqual([]);
});

test('2. a link in the words under the tape takes a press', async ({ page }) => {
  await open(page, 'played');
  /* The press is caught and turned away, so the page does not leave; what the page asks to open is read. */
  await page.evaluate(() => {
    (window as { __pressed?: string[] }).__pressed = [];
    document.addEventListener('click', (e) => { e.preventDefault(); (window as { __pressed?: string[] }).__pressed!.push((e.target as Element).closest('a')?.getAttribute('href') ?? ''); }, true);
  });
  /* Playwright's own click refuses a target another element covers, so a tape that took the pointer fails here. */
  await page.getByRole('link', { name: 'a link under the tape' }).click({ timeout: 10_000 });
  expect(await page.evaluate(() => (window as { __pressed?: string[] }).__pressed)).toEqual(['https://example.com/tape']);
});
