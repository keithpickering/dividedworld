import { expect, test, type Page } from '@playwright/test';
import { settled } from './settled.ts';
import { throttle } from './throttle.ts';

/**
 * Time Machine's tape in a browser (docs/plans/2026-12-13-time-machine-tape-plan.md, Task 3). The stories are instances/divided-world/ui/time-machine/TimeMachine.board.stories.tsx.
 *
 * 1. On `LongFirstLine` no word's box lies under the read-out: the strip (`.dw-tm`'s 26 px of top padding) begins the words below it. Its poison is the strip's padding removed, which lets the first line run up under the boxes.
 * 3. On `Phone` and on `Narrow` (a 240 px area, where the read-out's date drops below its word) no word lies under a read-out box and the boxes stay inside the layer: the strip grows to hold both rows. Its poison is the strip held at 26 px.
 * 4. On the `Picture` stories (Rewound.board.stories.tsx), where the rewind brings back a sign taped over the content area's top border, no read-out box meets the sign, on a wide screen, beside the open Lens and on the
 *    phone, and no word lies under the read-out. Its poison is the read-out held at the area's top (`--dw-tm-top` ignored).
 * 2. On `Played` a link in the words under the tape takes a press: every part of the tape takes no pointer. Its poison is a tape layer that takes the pointer (`pointer-events: auto` on the layer).
 */
test.use({ bypassCSP: true, viewport: { width: 1440, height: 1120 } });
test.beforeEach(({ page }) => throttle(page));

/** `file` is the stories' own file under the title, `-picture` for Rewound.board.stories.tsx. */
const STORY = (name: string, file = '') => `/?fixture=boards&story=boards-34-time-machine${file}--${name}`;

/** Opens a story and waits for the tape's play read-out (the rewind has run, so the date box is there) and the fonts. */
async function open(page: Page, name: string, file = '') {
  await page.goto(STORY(name, file));
  await expect(page.locator('.dw-tm-layer')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.dw-tm-osd')).toHaveCount(2, { timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
  await settled(page, { loops: true });
}

/**
 * Measures the words and the read-out's boxes: the boxes drawn, the words, the words whose box meets a read-out box, and whether the boxes stay inside the layer that clips them.
 * Each word is measured by the client rects of a range over it, so a word that wraps is measured on each line.
 */
const measure = (page: Page) => page.evaluate(() => {
  const boxes = [...document.querySelectorAll('.dw-tm-osd')].map((e) => e.getBoundingClientRect());
  const host = document.querySelector('.dw-tm')!;
  const layer = document.querySelector('.dw-tm-layer')!.getBoundingClientRect();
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
  const outside = boxes.filter((b) => b.left < layer.left - 0.5 || b.right > layer.right + 0.5 || b.top < layer.top - 0.5 || b.bottom > layer.bottom + 0.5).length;
  const firstWord = Math.min(...words.map((w) => w.top));
  return { boxes: boxes.length, words: words.length, under, outside, rows: new Set(boxes.map((b) => Math.round(b.top))).size, readoutTop: Math.min(...boxes.map((b) => b.top)), readoutBottom: Math.max(...boxes.map((b) => b.bottom)), firstWord };
});

/* `LongFirstLine`'s first line spans the full width, so it reaches under the read-out's boxes unless the strip holds them clear of it. */
test('1. on a post whose first line is long, no word lies under the read-out', async ({ page }) => {
  await open(page, 'long-first-line');
  const found = await measure(page);
  expect(found.boxes, 'the read-out is drawn').toBe(2);
  expect(found.words, 'the words are measured').toBeGreaterThan(20);
  expect(found.under).toEqual([]);
});

test('3. on the phone and on a narrow area, no word lies under the read-out and its boxes stay inside the area', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const seen: Record<string, number> = {};
  for (const name of ['phone', 'narrow']) {
    await open(page, name);
    const found = await measure(page);
    seen[name] = found.rows;
    expect(found.boxes, `${name}: the read-out is drawn`).toBe(2);
    expect(found.words, `${name}: the words are measured`).toBeGreaterThan(20);
    expect(found.under, `${name}: words under the read-out`).toEqual([]);
    expect(found.outside, `${name}: read-out boxes outside the layer`).toBe(0);
    expect(found.firstWord, `${name}: the words begin below the read-out`).toBeGreaterThanOrEqual(found.readoutBottom);
  }
  /* The narrow area is narrow enough that the date drops below its word, so the wrap is what is being held. */
  expect(seen['narrow'], 'the narrow story wraps the read-out to two rows').toBe(2);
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

test('4. the read-out stands clear of a sign the rewind brought back over the area\'s top border', async ({ page }) => {
  for (const [name, width, height, lens] of [['wide', 1440, 900, false], ['wide with the Lens', 1440, 900, true], ['phone', 390, 844, false]] as const) {
    await page.setViewportSize({ width, height });
    await open(page, 'washed-and-worn-off', '-picture');
    await expect(page.locator('.dw-kick-frame')).toBeVisible();
    if (lens) {
      await page.getByRole('button', { name: /^Kick Me, / }).click();
      await expect(page.getByRole('dialog', { name: 'Cards on this post' })).toBeVisible();
      await settled(page, { loops: true });
    }
    const found = await measure(page);
    /* The frame is larger than the sign: the sign is 320 of its 432 px wide, and its lowest stage reaches 0.45 of the sign's width below the area's top (art/manifest.json). */
    const signBottom = await page.evaluate(() => document.querySelector('.dw-tm-layer')!.getBoundingClientRect().top + document.querySelector('.dw-kick-frame')!.getBoundingClientRect().width * (320 / 432) * 0.45);
    expect(found.boxes, `${name}: the read-out is drawn`).toBe(2);
    expect(found.readoutTop, `${name}: the read-out begins below the sign`).toBeGreaterThanOrEqual(signBottom);
    expect(found.under, `${name}: words under the read-out`).toEqual([]);
    expect(found.outside, `${name}: read-out boxes outside the layer`).toBe(0);
  }
});
