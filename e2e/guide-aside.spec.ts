import { expect, test, type Page } from '@playwright/test';

/**
 * Where the guide places an aside (docs/plans/2026-12-20-guide-polaroid-plan.md, Task 2), seen on the engine's own story: the aside drawn as a
 * plain block 389px wide on the desktop and 259px on the phone (engine/ui/guide/Guide.board.stories.tsx). A float is laid out by the browser
 * alone, so this is where the placement is pinned. On the desktop the main layout scales the page rather than narrowing the prose, so the
 * narrow case is reached by giving the prose a width of its own; the rule under test reads only the prose's width (a margin's percentage) and
 * the read size (an em), so the shell around it does not matter.
 *
 * Where the prose is too narrow for the aside, its gap and about 320px of words beside it (14.5em at the read size), it stands centered on its
 * own lines at its desktop width, as on the phone; otherwise it floats at the prose's right edge. An aside inside a blockquote is measured
 * against the quote.
 */
test.use({ reducedMotion: 'reduce' });

const DESKTOP = '/?fixture=boards&story=boards-02-guide--aside';
const PHONE = '/?fixture=boards&story=boards-02-guide--aside-phone';

interface Placement {
  /** The figure's box, and the content box it is placed in, in CSS pixels from that box's left edge. */
  readonly left: number;
  readonly right: number;
  readonly width: number;
  readonly box: number;
  readonly marginTop: number;
  /** The first line of the paragraph after the figure: where it ends across, and whether it begins below the figure's foot. */
  readonly lineRight: number;
  readonly lineBelow: boolean;
}

/** Opens a story, waits for its aside, and (where given) sets the prose to a width of its own. */
async function open(page: Page, url: string, size: { width: number; height: number }, proseWidth?: number): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(url);
  await expect(page.locator('figure.kb-guide-aside')).toHaveCount(1);
  if (proseWidth !== undefined) {
    await page.evaluate((w) => { (document.querySelector('figure.kb-guide-aside')!.closest('.kb-guide-prose') as HTMLElement).style.width = `${w}px`; }, proseWidth);
  }
}

/**
 * The figure's placement in the content box of `container` (the prose, or a blockquote), measured in CSS pixels: the layout is scaled at some
 * desktop widths, so every length is divided by the prose's scale (its box against its own offsetWidth).
 */
async function placement(page: Page, figureSelector: string, containerSelector: string): Promise<Placement> {
  return page.evaluate(([fs, cs]) => {
    const figure = document.querySelector(fs) as HTMLElement;
    const box = figure.closest(cs) as HTMLElement;
    const scale = box.getBoundingClientRect().width / box.offsetWidth;
    const style = getComputedStyle(box);
    const f = figure.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const contentLeft = b.left + (parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)) * scale;
    const contentWidth = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    let next = figure.nextElementSibling;
    while (next && next.tagName !== 'P') next = next.nextElementSibling;
    const range = document.createRange();
    range.selectNodeContents(next!);
    const line = range.getClientRects()[0]!;
    return {
      left: (f.left - contentLeft) / scale,
      right: (f.right - contentLeft) / scale,
      width: f.width / scale,
      box: contentWidth,
      marginTop: parseFloat(getComputedStyle(figure).marginTop),
      lineRight: (line.right - contentLeft) / scale,
      lineBelow: line.top >= f.bottom - 0.5,
    };
  }, [figureSelector, containerSelector] as const);
}

/** It floats at the right edge of its box at its desktop width, the words beside it on its left. */
function expectFloated(p: Placement): void {
  expect(p.width).toBeCloseTo(389, 0);
  expect(Math.abs(p.right - p.box)).toBeLessThanOrEqual(1);
  expect(p.marginTop).toBe(0);
  expect(p.lineBelow).toBe(false);
  expect(p.lineRight).toBeLessThanOrEqual(p.left);
}

/** It stands centered on its own lines at `width`, the words below it. */
function expectStanding(p: Placement, width: number): void {
  expect(p.width).toBeCloseTo(width, 0);
  expect(Math.abs(p.left - (p.box - p.right))).toBeLessThanOrEqual(1);
  expect(p.lineBelow).toBe(true);
}

test('desktop, the prose as drawn: the aside floats at its right edge, the words wrapping beside it', async ({ page }) => {
  await open(page, DESKTOP, { width: 1440, height: 1000 });
  const p = await placement(page, 'figure.kb-guide-aside', '.kb-guide-prose');
  expect(p.box).toBeGreaterThan(760);
  expectFloated(p);
});

/* The welcome page loads the engine's prose sheet and not the guide's own, so the aside's rules are held there too. */
for (const [layout, size] of [['desktop', { width: 1440, height: 1000 }], ['phone', { width: 390, height: 844 }]] as const) {
  test(`${layout}, the welcome letter opened by its own address: the aside is placed as the guide places it, and ends above Before you start`, async ({ page }) => {
    await open(page, '/welcome', size);
    const p = await placement(page, 'figure.kb-guide-aside', '.kb-welcome-prose');
    if (layout === 'desktop') expectFloated(p);
    else expectStanding(p, 259);
    const [foot, next] = await page.evaluate(() => [document.querySelector('figure.kb-guide-aside')!.getBoundingClientRect().bottom, document.querySelector('.kb-welcome-setup')!.getBoundingClientRect().top]);
    expect(foot).toBeLessThanOrEqual(next!);
  });
}

test('desktop, prose of 760px (wide enough for 389px, its gap and 14.5em of words): it still floats', async ({ page }) => {
  await open(page, DESKTOP, { width: 1440, height: 1000 }, 760);
  expectFloated(await placement(page, 'figure.kb-guide-aside', '.kb-guide-prose'));
});

for (const width of [720, 600]) {
  test(`desktop, prose of ${width}px (too narrow): it stands centered on its own lines at its desktop width, a space above it`, async ({ page }) => {
    await open(page, DESKTOP, { width: 1440, height: 1000 }, width);
    const p = await placement(page, 'figure.kb-guide-aside', '.kb-guide-prose');
    expectStanding(p, 389);
    expect(p.marginTop).toBeGreaterThan(0);
  });
}

test('desktop, an aside in a blockquote narrower than it needs: it stands centered in the quote, while the prose around is wide', async ({ page }) => {
  await open(page, DESKTOP, { width: 1440, height: 1000 });
  /*
   * The story's guide has no quote, so one is made at the end of the prose: the same figure and a paragraph in a blockquote of 600px. It clears
   * the story's own aside, which floats beside the prose's last paragraphs; beside that float there is no room for a second at any width.
   */
  await page.evaluate(() => {
    const figure = document.querySelector('figure.kb-guide-aside')!;
    const quote = document.createElement('blockquote');
    quote.id = 'quoted';
    quote.style.width = '600px';
    quote.style.clear = 'both';
    const words = document.createElement('p');
    words.textContent = 'Words in the quote, after the picture, long enough to run across a line or two of the quote.';
    quote.append(figure.cloneNode(true), words);
    figure.closest('.kb-guide-prose')!.append(quote);
  });
  expectStanding(await placement(page, '#quoted figure.kb-guide-aside', 'blockquote'), 389);
  expectFloated(await placement(page, '.kb-guide-prose > figure.kb-guide-aside', '.kb-guide-prose'));
});

/* The Strategy Guide's own aside is its section's first block, under the heading (Task 3), so the story's is moved there. */
for (const [width, floats] of [[869, true], [700, false]] as const) {
  test(`desktop, the aside as the prose's first block, prose of ${width}px: it ${floats ? 'floats at the right edge' : 'stands above the first paragraph'}`, async ({ page }) => {
    await open(page, DESKTOP, { width: 1440, height: 1000 }, width);
    await page.evaluate(() => { const figure = document.querySelector('figure.kb-guide-aside')!; figure.closest('.kb-guide-prose')!.prepend(figure); });
    const p = await placement(page, 'figure.kb-guide-aside', '.kb-guide-prose');
    if (floats) expectFloated(p);
    else expectStanding(p, 389);
  });
}

test('phone: it stands centered on its own lines at its phone width', async ({ page }) => {
  await open(page, PHONE, { width: 390, height: 844 });
  const p = await placement(page, 'figure.kb-guide-aside', '.kb-guide-prose');
  expectStanding(p, 259);
});

test('phone, 320px (prose narrower than the phone width): it is no wider than the prose, and stands centered on its own lines', async ({ page }) => {
  await open(page, PHONE, { width: 320, height: 700 });
  const p = await placement(page, 'figure.kb-guide-aside', '.kb-guide-prose');
  expect(p.box).toBeLessThan(259);
  expectStanding(p, p.box);
  expect(p.left).toBeGreaterThanOrEqual(-0.5);
  expect(p.right).toBeLessThanOrEqual(p.box + 0.5);
});
