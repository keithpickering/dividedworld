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
 * 5 to 9 are on the pieces a rewind brought back (docs/plans/2026-12-23-rewind-tape-plan.md, Task 2), the stories of Rewound.board.stories.tsx; each says its poison.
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

const piece = (page: Page, kind: string) => page.locator(`.dw-tm-layer[data-tm-piece='${kind}']`);

/** Opens a story of a rewound piece: the piece's tape is up, the rewind has run (the read-out says PLAY) and the fonts are in. */
async function openPiece(page: Page, name: string, kind: string) {
  await page.goto(STORY(name, '-picture'));
  await expect(piece(page, kind)).toBeAttached({ timeout: 20_000 });
  await expect(page.locator('.dw-tm-osd').first()).toHaveText('PLAY', { timeout: 10_000 });
  await expect(page.locator('[data-tm-streak]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}

/* The bar's band: 12 px of the noise, which goes the bar's height and shivers. Its poisons are the drift's animation removed (it stands), and the band left to render under reduced motion. */
test('5. on the bar the band travels the bar\'s height and shivers, and reduced motion draws none', async ({ page }) => {
  await openPiece(page, 'bar-shut', 'bar');
  const track = piece(page, 'bar').locator('.dw-tm-track');
  /* The band's own animations, running, and then read at times across one drift, so a busy machine's missed frames change nothing. */
  expect(await track.evaluate((el) => el.getAnimations().map((a) => a.playState)), 'the drift and the shiver run').toEqual(['running', 'running']);
  const seen = await track.evaluate((el) => [0, 90, 170, 1500, 2990].map((t) => {
    for (const a of el.getAnimations()) { a.pause(); a.currentTime = t; }
    return { y: new DOMMatrix(getComputedStyle(el).transform).m42, x: getComputedStyle(el).backgroundPositionX };
  }));
  const bar = (await page.locator('.kb-fold-bar').boundingBox())!;
  const ys = seen.map((s) => s.y);
  expect((await track.boundingBox())!.height, 'the band is 12 px').toBe(12);
  expect(Math.min(...ys), 'it starts over the bar').toBeLessThan(0);
  expect(Math.max(...ys), 'and reaches its foot').toBeGreaterThan(bar.height * 0.9);
  expect(new Set(seen.map((s) => s.x)).size, 'it shivers').toBeGreaterThan(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.dw-tm-track')).toHaveCount(0);
});

/* The read-out of a fill's tape stands in the content area, where it would with no fill: clear of a sign over the area's top. Its poisons are the fill's read-out left at the row's own corner, and the area's padding ignored. */
for (const name of ['hot-box-sign', 'ad-flock-sign']) {
  test(`6. beside a card that fills the row (${name}) the read-out is in the content area, clear of the sign, with no word under it`, async ({ page }) => {
    for (const [wide, width, height] of [['wide', 1440, 900], ['phone', 390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await openPiece(page, name, 'fill');
      await expect(page.locator('.dw-kick-frame')).toBeVisible();
      await expect(page.locator('.dw-tm-osd')).toHaveCount(2);
      await settled(page, { loops: true });
      const found = await measure(page);
      const at = await page.evaluate(() => {
        const area = document.querySelector('.dw-tm')!.closest('[data-kb-content-area]')!.getBoundingClientRect();
        const boxes = [...document.querySelectorAll('.dw-tm-osd')].map((e) => e.getBoundingClientRect());
        /* As test 4 reads the sign: 320 of the frame's 432 px wide, its lowest stage 0.45 of that below the area's top. */
        const sign = area.top + document.querySelector('.dw-kick-frame')!.getBoundingClientRect().width * (320 / 432) * 0.45;
        return { inside: boxes.every((b) => b.left >= area.left - 0.5 && b.right <= area.right + 0.5 && b.top >= area.top - 0.5), top: Math.min(...boxes.map((b) => b.top)), sign };
      });
      expect(at.inside, `${wide}: the read-out is in the content area`).toBe(true);
      expect(at.top, `${wide}: the read-out begins below the sign`).toBeGreaterThanOrEqual(at.sign);
      expect(found.words, `${wide}: the words are measured`).toBeGreaterThan(10);
      expect(found.under, `${wide}: words under the read-out`).toEqual([]);
    }
  });
}

/* Its poison is a tape layer that takes the pointer. */
test('7. a press through the tape reaches the bar and the curtain under it', async ({ page }) => {
  await openPiece(page, 'bar-shut', 'bar');
  await page.locator('.kb-fold-bar').click({ timeout: 5_000 });
  await expect(page.getByRole('button', { name: /^Hide post #/u })).toBeVisible();
  await openPiece(page, 'curtain', 'cover');
  await page.getByRole('button', { name: 'Open the curtain' }).click({ timeout: 5_000 });
  await expect(page.locator('.dw-tm-layer[data-tm-piece=\'cover\']')).toHaveCount(0, { timeout: 10_000 });
});

/* The bar's focus outline is under the tape, so it is drawn again over it. Its poison is that rule deleted. */
test('8. the bar\'s focus outline is drawn over the tape', async ({ page }) => {
  await openPiece(page, 'bar-shut', 'bar');
  const after = () => page.locator('.kb-fold-bar > .kb-brought-over').evaluate((el) => {
    const s = getComputedStyle(el, '::after');
    const bar = getComputedStyle(el.parentElement!);
    return { content: s.content, over: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} ${s.outlineOffset}`, bar: `${bar.outlineStyle} ${bar.outlineWidth} ${bar.outlineColor} ${bar.outlineOffset}` };
  });
  expect((await after()).content, 'no outline at rest').toBe('none');
  await page.getByRole('button', { name: /^Show post #/u }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const focused = await after();
  expect(focused.content).not.toBe('none');
  expect(focused.bar).toContain('solid 2px');
  expect(focused.over).toBe(focused.bar);
});

/* Where the bar is too narrow for all of it, the name gives way, then the date drops whole, then the word (at 320 and 360 px), and nothing leaves the bar. Its poisons are the line held at its width (`flex: none`) and the date left to be cut mid-letter. */
test('9. a narrow bar keeps "Show post" on it, and its date whole or not at all', async ({ page }) => {
  const dates: Record<number, string> = {};
  for (const width of [320, 360, 390, 600, 640, 700, 800, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await openPiece(page, 'bar-crowded', 'bar');
    const found = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const bar = box('.kb-fold-bar'), toggle = box('.kb-fold-words'), line = box('.kb-brought-line'), readout = box('.kb-brought-line .dw-tm-readout'), name = document.querySelector('.kb-fold-name')!;
      const [, date] = [...document.querySelectorAll('.kb-brought-line .dw-tm-osd')].map((e) => e.getBoundingClientRect());
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('.kb-brought-line .dw-tm-osd')!.lastChild!);
      const letters = range.getBoundingClientRect();
      const shown = date!.height > 0 && date!.top < readout.bottom - 1;
      return {
        /* Within the bar's own padding: what is pushed past it is on its way off the bar. */
        toggle: toggle.left >= bar.left && box('.kb-fold-toggle').right <= bar.right - parseFloat(getComputedStyle(document.querySelector('.kb-fold-bar')!).paddingRight) + 0.5,
        /* The letters, which wrap out of their box whole where the line has no room for them. */
        word: letters.top >= readout.bottom - 1 ? 'dropped' : letters.right <= line.right + 0.5 ? 'whole' : 'cut',
        date: !shown ? (date!.height === 0 ? 'none' : 'dropped') : date!.right <= line.right + 0.5 ? 'whole' : 'cut',
        nameCut: name.scrollWidth > name.clientWidth + 1,
        height: readout.height,
      };
    });
    dates[width] = found.date;
    expect(found.toggle, `${width}: "Show post" is on the bar`).toBe(true);
    expect(found.word, `${width}: the word is never cut`).not.toBe('cut');
    if (width >= 390) expect(found.word, `${width}: the word is there`).toBe('whole');
    expect(found.date, `${width}: the date is never cut`).not.toBe('cut');
    expect(found.height, `${width}: the read-out is one row`).toBeLessThan(25);
    if (found.date === 'dropped') expect(found.nameCut, `${width}: the name gave way first`).toBe(true);
  }
  expect(dates[390], 'no date under 600 px').toBe('none');
  expect(dates[1440], 'the date on a wide screen').toBe('whole');
});

/*
 * Stick Around's full-screen view under a rewind (docs/plans/2026-12-23-rewind-tape-plan.md, Task 3), the stories under-rewind of Hold.board.stories.tsx: the tape lies on the whole panel, out to the box's cut corners, the read-out in the title
 * bar is over its noise, and nothing of it takes a press. Its poisons are the element over the box held inside the box's padding (`.kb-glass-overlay-over`'s `inset: 0`), the line held under the noise, the phone's bar left as one column, the title
 * let shrink, and the element over the box taking the pointer.
 */
const VIEW = (name: string) => `/?fixture=boards&story=boards-08-hold--${name}`;

/** Opens the view and waits for its tape, the rewind run (the read-out says PLAY) and the fonts. */
async function openView(page: Page, name: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto(VIEW(name));
  await expect(page.locator('.kb-hold-view .dw-tm-layer[data-tm-piece="view"]')).toBeAttached({ timeout: 20_000 });
  await expect(page.locator('.kb-hold-view .dw-tm-osd').first()).toHaveText('PLAY', { timeout: 10_000 });
  await expect(page.locator('[data-tm-streak]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await settled(page, { loops: true });
}

for (const [name, width, height] of [['under-rewind', 1440, 980], ['under-rewind-dark', 700, 800], ['under-rewind-phone', 390, 844], ['under-rewind', 320, 640]] as const) {
  test(`10. in the view (${name}, ${width} px) the tape fills the panel to its cut corners, and the read-out is over it in the title bar`, async ({ page }) => {
    await openView(page, name, width, height);
    const at = await page.evaluate(() => {
      const rect = (s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
      const dialog = document.querySelector<HTMLElement>('.kb-hold-view')!;
      const title = dialog.querySelector('h2')!;
      /* What is painted over what is asked of the browser with everything taking the pointer, which changes nothing that is drawn. */
      const style = document.head.appendChild(document.createElement('style'));
      style.textContent = '.kb-hold-view *, .kb-hold-view .kb-glass-overlay-over { pointer-events: auto !important; }';
      const osd = dialog.querySelector('.kb-brought-line .dw-tm-osd')!.getBoundingClientRect();
      const onReadout = document.elementFromPoint(osd.left + osd.width / 2, osd.top + osd.height / 2)?.closest('.kb-brought-line, .kb-glass-overlay-over')?.className ?? null;
      /* The panel's own corner is cut off, so nothing of the panel, tape included, is there; a little in from it along the diagonal the tape is. */
      const box = dialog.getBoundingClientRect();
      /* The view's cut corners are its top right and bottom left. */
      const corner = dialog.contains(document.elementFromPoint(box.right - 2, box.top + 2)) || dialog.contains(document.elementFromPoint(box.left + 2, box.bottom - 2));
      const inset = document.elementFromPoint(box.right - 24, box.top + 24)?.closest('.kb-glass-overlay-over') !== null && document.elementFromPoint(box.left + 24, box.bottom - 24)?.closest('.kb-glass-overlay-over') !== null;
      style.remove();
      const boxes = [...dialog.querySelectorAll<HTMLElement>('.kb-brought-line .dw-tm-osd')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0);
      const titleText = document.createRange();
      titleText.selectNodeContents(title);
      return {
        dialog: rect('.kb-hold-view'), over: rect('.kb-hold-view > .kb-glass-overlay-over'), layer: rect('.kb-hold-view .dw-tm-layer'), bar: rect('.kb-hold-view .kb-glass-dialog-bar'), line: rect('.kb-hold-view .kb-brought-line'),
        onReadout, corner, inset,
        readout: { left: Math.min(...boxes.map((b) => b.left)), top: boxes[0]!.top, right: boxes[0]!.right, bottom: boxes[0]!.bottom },
        title: [...titleText.getClientRects()].map((r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })),
        titleCut: title.scrollWidth > title.clientWidth + 1,
        tag: rect('.kb-hold-view .kb-hold-tag > span'),
      };
    });
    for (const [what, r] of [['the element over the box', at.over], ['the tape', at.layer]] as const) {
      for (const side of ['left', 'top', 'right', 'bottom'] as const) expect(Math.abs(r[side] - at.dialog[side]), `${what}: its ${side} edge is the panel's`).toBeLessThanOrEqual(1.5);
    }
    expect(at.corner, 'the corner is cut').toBe(false);
    expect(at.inset, 'the tape reaches the corner').toBe(true);
    expect(at.onReadout, 'the read-out is over the noise').toContain('kb-brought-line');
    const meets = (a: typeof at.readout, b: typeof at.readout) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
    expect(at.readout.top, 'the read-out is in the title bar').toBeGreaterThanOrEqual(at.bar.top - 0.5);
    expect(at.readout.bottom, 'the read-out is in the title bar').toBeLessThanOrEqual(at.bar.bottom + 0.5);
    expect(at.readout.right, 'the read-out is inside the panel').toBeLessThanOrEqual(at.dialog.right);
    expect(at.titleCut, 'the title is whole').toBe(false);
    expect(at.title.length, 'the title is on one line: the read-out gives way first').toBe(1);
    expect(at.title.filter((t) => meets(at.readout, t)), 'the read-out is off the title').toEqual([]);
    expect(meets(at.readout, at.tag), 'the read-out is off the tag').toBe(false);
    expect(at.tag.right, "the caster's tag is inside the panel").toBeLessThanOrEqual(at.dialog.right);
    if (width === 390) {
      expect(at.readout.top, "on a phone the read-out shares the tag's row").toBeLessThan(at.tag.bottom);
      expect(at.readout.left, "on a phone the read-out stands right of the tag").toBeGreaterThanOrEqual(at.tag.right);
    }
  });
}

test('11. in the view a press goes through the tape to the checkbox, and Return to present from the post\'s marks leaves the page as it was', async ({ page }) => {
  await openView(page, 'under-rewind', 1440, 980);
  const box = page.locator('.kb-hold-view').getByRole('checkbox');
  await box.scrollIntoViewIfNeeded();
  /* Playwright's own click refuses a target another element covers, so a tape that took the pointer fails here. */
  await box.click({ timeout: 5_000 });
  await expect(page.locator('.kb-hold-view')).toHaveCount(0, { timeout: 10_000 });
  await openView(page, 'under-rewind', 1440, 980);
  await page.locator('.kb-hold-view').getByRole('button', { name: /^Time Machine, /u }).click({ timeout: 5_000 });
  await page.getByRole('button', { name: 'Return to present' }).click({ timeout: 5_000 });
  await expect(page.getByRole('button', { name: 'Back to the rewind' })).toBeVisible({ timeout: 10_000 });
});

/* K1 of issue #2514: the view lifts the post out of its content area, and still says how far its marks reach, so Kick Me's sign stands clear of them there too. Its poison is the box of words no longer marked as under the marks. */
test('12. in the view the reach of the post\'s marks is told to the words under them', async ({ page }) => {
  await openView(page, 'under-rewind', 700, 800);
  const found = await page.evaluate(() => {
    const body = document.querySelector<HTMLElement>('.kb-hold-view .kb-hold-post-body')!;
    const strip = document.querySelector('.kb-hold-view .kb-hold-post-line .kb-marks')!.getBoundingClientRect();
    return { told: parseFloat(body.style.getPropertyValue('--kb-marks-reach')), reach: body.getBoundingClientRect().right - strip.left };
  });
  expect(found.reach).toBeGreaterThan(0);
  expect(Math.abs(found.told - found.reach)).toBeLessThanOrEqual(1.5);
});

/**
 * The page itself under a rewind, the reader pulled in as they stop on the held post and let go: the tape goes from the words to the panel and back with them, one at a time. Its poisons are the body's tape drawn beside the panel's, and the
 * panel never said to be gone (HoldView.tsx's `panel(null)`), which leaves the words with no tape. The last check's is a visit that forgets the reader was let go.
 */
for (const way of ['Break free', 'the checkbox'] as const) {
  test(`13. under a rewind the reader is pulled in, and let go by ${way} to the taped post, with nothing left inert`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 700 });
    await page.goto(VIEW('under-rewind-live'));
    const body = page.locator('article .dw-tm-layer:not([data-tm-piece])');
    await expect(body).toHaveCount(1, { timeout: 20_000 });
    await page.mouse.move(700, 400);
    /* The held post stands below the first screen. */
    await page.mouse.wheel(0, 800);
    const view = page.locator('.kb-hold-view');
    await expect(view).toBeVisible({ timeout: 10_000 });
    await expect(view.locator('.dw-tm-layer')).toHaveCount(1);
    await expect(page.locator('.dw-tm-layer'), 'one tape while the panel is up').toHaveCount(1);
    await expect(page.locator('.dw-tm-readout')).toHaveCount(1);
    /* One press fills a part of the bar, which drains, so the button is pressed until the view lets go; made in the page, so none lands on what is under it afterward. */
    if (way === 'Break free') {
      await page.evaluate(async () => {
        for (let i = 0; i < 60; i += 1) {
          const button = [...document.querySelectorAll<HTMLButtonElement>('.kb-hold-view button')].find((b) => b.textContent === 'Break free' && !b.closest('[data-kb-exiting]'));
          if (!button) return;
          button.click();
          await new Promise((r) => setTimeout(r, 130));
        }
      });
    } else await view.getByRole('checkbox').click({ timeout: 5_000 });
    await expect(view).toHaveCount(0, { timeout: 10_000 });
    await expect(body, 'the words have their tape again').toHaveCount(1);
    await expect(page.locator('.dw-tm-layer')).toHaveCount(1);
    await expect(page.locator('.dw-tm-readout')).toHaveCount(1);
    expect(await page.evaluate(() => document.querySelectorAll('[inert]').length), 'nothing is left inert').toBe(0);
    /* Let go for the visit: stopping on it again pulls nobody. Break free leaves it off the screen, so it is brought back first. The settle is waited out, since nothing marks a pull that does not come. */
    await page.locator('article:has(.dw-tm)').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.mouse.wheel(0, 40);
    await expect(page.locator('.dw-tm')).toBeInViewport({ ratio: 0.9 });
    await page.waitForTimeout(1_500);
    await expect(view).toHaveCount(0);
  });
}
