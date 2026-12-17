import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Tabs, Tag and Stat as the browser draws them (the glass look plan, Task 7; the glass language design, sections 8 and 9), on the glass
 * parts story. engine/ui/glass/Tabs.test.tsx reads the stylesheet's rules and the keys; what a rule comes to in a browser (the cue forced
 * colors keeps, what the page does as a row scrolls, which of two rules wins) is read here from the computed style and the pixels.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1, viewport: { width: 1440, height: 900 } });

const STORY = '/?fixture=boards&story=boards-glass-parts--main';
const noMotion = (page: Page) => page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
const frames = (page: Page, n = 3) => page.evaluate((count) => new Promise<void>((resolve) => { let left = count; const tick = () => (--left <= 0 ? resolve() : requestAnimationFrame(tick)); requestAnimationFrame(tick); }), n);

async function open(page: Page) {
  await page.goto(STORY);
  await expect(page.locator('.kb-glass-page .kb-tabs').first()).toBeVisible();
  /* The story draws busy buttons on purpose, whose spinner never stops, so the page is not waited on to settle: a few frames are. */
  await frames(page, 4);
}
const list = (page: Page, name: string) => page.locator(`[role="tablist"][aria-label="${name}"]`);
const season = (page: Page) => list(page, 'Season');
const currentOf = (row: Locator) => row.locator('[role="tab"][aria-selected="true"]');
const pointerAway = async (page: Page) => { await page.mouse.move(0, 0); await frames(page, 2); };

/** The current tab's pixels with its bar, and with the bar taken out of the page: they differ only if the bar is painted. */
async function barIsPainted(page: Page, tab: Locator): Promise<{ painted: boolean; moved: boolean }> {
  await expect(tab.locator('.kb-glass-tab-bar'), 'the current tab has a bar').toHaveCount(1, { timeout: 2000 });
  const box = await tab.boundingBox();
  const withBar = await tab.screenshot({ animations: 'disabled' });
  await tab.evaluate((el) => el.querySelector('.kb-glass-tab-bar')!.remove());
  await frames(page, 2);
  const without = await tab.screenshot({ animations: 'disabled' });
  const after = await tab.boundingBox();
  return { painted: Buffer.compare(withBar, without) !== 0, moved: JSON.stringify(box) !== JSON.stringify(after) };
}

/*
 * The current tab keeps a cue in every mode the page can be in (the design, section 8: "the selected tab: cyan ink and a bar"). The bar is a
 * child element, since an inset shadow is dropped by forced colors and cleared by the lit state; each reads it from the pixels.
 */
const MODES = [
  ['the page as it is', async (_page: Page) => undefined],
  ['the high key', async (page: Page) => { await page.evaluate(() => document.documentElement.setAttribute('data-kb-contrast', 'high')); }],
  ['forced colors', async (page: Page) => { await page.emulateMedia({ forcedColors: 'active' }); }],
] as const;

for (const [label, enter] of MODES) {
  test(`the current tab differs from the others in ${label}, by a bar that moves nothing`, async ({ page }) => {
    await open(page);
    await noMotion(page);
    await enter(page);
    await pointerAway(page);
    const row = season(page);
    const others = row.locator('[role="tab"][aria-selected="false"]');
    expect(await others.count()).toBe(2);
    expect(await others.locator('.kb-glass-tab-bar').count(), 'only the current tab has a bar').toBe(0);
    const bar = currentOf(row).locator('.kb-glass-tab-bar');
    await expect(bar, 'the current tab has a bar').toHaveCount(1, { timeout: 2000 });
    expect(await bar.evaluate((el) => getComputedStyle(el).backgroundColor), 'the bar has a color').not.toBe('rgba(0, 0, 0, 0)');
    const height = await bar.evaluate((el) => el.getBoundingClientRect().height);
    expect(height, 'across, the bar is 3px').toBe(3);
    const seen = await barIsPainted(page, currentOf(row));
    expect(seen.painted, 'the bar is drawn').toBe(true);
    expect(seen.moved, 'the bar shifts no layout').toBe(false);
  });
}

test('in forced colors the bar is the system highlight, down the left edge 4px in a column', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page);
  await pointerAway(page);
  const highlight = await page.evaluate(() => { const p = document.createElement('i'); p.style.backgroundColor = 'Highlight'; document.body.append(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; });
  const across = currentOf(season(page)).locator('.kb-glass-tab-bar');
  await expect(across, 'the current tab has a bar').toHaveCount(1, { timeout: 2000 });
  expect(await across.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(highlight);
  const down = currentOf(list(page, 'Settings')).locator('.kb-glass-tab-bar');
  await expect(down, 'the current tab of a column has a bar').toHaveCount(1, { timeout: 2000 });
  /* Laid-out sizes, not the skewed box's bounds, which a skew widens. */
  const box = await down.evaluate((el: HTMLElement) => { const t = el.parentElement!; return { width: el.offsetWidth, height: el.offsetHeight, tab: t.clientHeight, edge: el.offsetLeft }; });
  expect(box.width).toBe(4);
  expect(box.height, 'it runs the tab\'s height inside its border').toBe(box.tab);
  expect(box.edge, 'at the left edge, inside the border').toBe(0);
});

test('in forced colors yours, a class and outline are three different chips', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page);
  const look = (name: string) => page.locator('.kb-glass-tag', { hasText: name }).evaluate((el) => { const cs = getComputedStyle(el); return [cs.backgroundColor, cs.color, cs.outlineStyle, cs.outlineWidth].join('|'); });
  const looks = [await look('Yours'), await look('Face'), await look('Open')];
  expect(new Set(looks).size, looks.join(' / ')).toBe(3);
});

/*
 * A lit current tab: the tint wins over the resting face (the pointer is on what the next press does), the words stay the neon text color the current mark gives them, and the bar stays
 * in them on the tint (the design: the current cue survives focus, and the roving focus lands on the current tab first).
 */
test('a lit current tab shows the tint and the sheen, and keeps its words and its bar', async ({ page }) => {
  await open(page);
  await noMotion(page);
  await pointerAway(page);
  const tab = currentOf(season(page));
  await expect(tab.locator('.kb-glass-tab-bar'), 'the current tab has a bar').toHaveCount(1, { timeout: 2000 });
  const read = () => tab.evaluate((el) => ({ ink: getComputedStyle(el).color, tint: getComputedStyle(el).backgroundColor, fill: getComputedStyle(el, '::before').backgroundImage, content: getComputedStyle(el, '::before').content, shadow: getComputedStyle(el).boxShadow, bar: getComputedStyle(el.querySelector('.kb-glass-tab-bar')!).backgroundColor }));
  const rest = await read();
  const box = (await tab.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await frames(page, 2);
  const lit = await read();
  expect(lit.content, 'the sheen is drawn').toBe('""');
  expect(lit.fill).not.toBe('none');
  expect(lit.tint, 'the tint is drawn').not.toBe(rest.tint);
  expect(lit.ink, 'the words are the current mark\'s neon text color, as at rest').toBe(rest.ink);
  expect(lit.bar, 'the bar follows the ink').toBe(lit.ink);
  const seen = await barIsPainted(page, tab);
  expect(seen.painted, 'the bar is drawn over the tint').toBe(true);
});

test('in forced colors a lit current tab keeps its bar, in the highlight on Canvas', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page);
  await noMotion(page);
  await pointerAway(page);
  const tab = currentOf(season(page));
  await expect(tab.locator('.kb-glass-tab-bar'), 'the current tab has a bar').toHaveCount(1, { timeout: 2000 });
  const frameOf = () => tab.evaluate((el) => `${getComputedStyle(el).outlineStyle} ${getComputedStyle(el).outlineWidth}`);
  const rest = await frameOf();
  const box = (await tab.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await frames(page, 2);
  /* Canvas is the tab's color at rest too: the frame is what says lit. */
  expect(await frameOf(), 'a lit tab has a 3px solid frame').toBe('solid 3px');
  expect(rest, 'and has none at rest').not.toBe('solid 3px');
  const system = (name: string) => page.evaluate((n) => { const p = document.createElement('i'); p.style.backgroundColor = n; document.body.append(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; }, name);
  const lit = await tab.evaluate((el) => ({ fill: getComputedStyle(el).backgroundColor, bar: getComputedStyle(el.querySelector('.kb-glass-tab-bar')!).backgroundColor }));
  expect(lit.fill, 'the tab is lit: Canvas under its CanvasText words, in a Highlight frame (#1631)').toBe(await system('Canvas'));
  expect(lit.bar, 'the bar is the highlight').toBe(await system('Highlight'));
  expect((await barIsPainted(page, tab)).painted).toBe(true);
});

test('a lit current tab shows its bar under keyboard focus, too', async ({ page }) => {
  await open(page);
  await noMotion(page);
  await pointerAway(page);
  const tab = currentOf(season(page));
  await tab.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(tab).toBeFocused();
  expect(await tab.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
  expect(await tab.evaluate((el) => getComputedStyle(el, '::before').content)).toBe('""');
  expect((await barIsPainted(page, tab)).painted).toBe(true);
});

/* A column's tabs keep their words at the start; the shared rule's centering is a lower rule than the column's, and the lit state is no part of it. */
test('a column\'s tabs keep their words at the start and a row\'s center them', async ({ page }) => {
  await open(page);
  const read = (row: Locator) => row.locator('[role="tab"]').first().evaluate((el) => { const cs = getComputedStyle(el); /* Chromium reads `flex-start` back as `flow-start`. */
    return { justify: cs.justifyContent.replace('flow-start', 'flex-start'), align: cs.textAlign }; });
  expect(await read(list(page, 'Settings'))).toEqual({ justify: 'flex-start', align: 'start' });
  expect(await read(season(page))).toEqual({ justify: 'center', align: 'center' });
  /* Lit, the column is the same: the lit state sets neither. */
  const first = list(page, 'Settings').locator('[role="tab"]').first();
  const box = (await first.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await frames(page, 2);
  expect(await read(list(page, 'Settings'))).toEqual({ justify: 'flex-start', align: 'start' });
});

test('a class the instance gave no colors is drawn as the outline chip, not a blank one', async ({ page }) => {
  await open(page);
  const look = (name: string) => page.locator('.kb-glass-tag', { hasText: name }).evaluate((el) => { const cs = getComputedStyle(el); return { image: cs.backgroundImage, color: cs.color, fill: cs.backgroundColor, border: cs.borderTopColor }; });
  const unlisted = await look('Unlisted');
  const outline = await look('Open');
  expect(unlisted).toEqual(outline);
  /* The outline chip is the flat hairline: no image, and an edge that is drawn. */
  expect(unlisted.image).toBe('none');
  expect(unlisted.border).not.toBe('rgba(0, 0, 0, 0)');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });

  test('a row below the fold scrolls itself and never the page, on mount and as the current tab changes', async ({ page }) => {
    await page.goto(STORY);
    const row = list(page, 'The whole season');
    await expect(row).toBeAttached();
    await frames(page, 90);
    const where = await row.evaluate((el) => ({ top: el.getBoundingClientRect().top + scrollY, view: innerHeight, scrollY, scrollLeft: el.scrollLeft, overflows: el.scrollWidth > el.clientWidth }));
    expect(where.top, 'the row is below the fold, or the check proves nothing').toBeGreaterThan(where.view);
    expect(where.overflows, 'the row overflows, or the check proves nothing').toBe(true);
    expect(where.scrollY, 'the page did not move on mount').toBe(0);
    for (const id of ['overview', 'history', 'standings']) {
      const before = await row.evaluate((el) => el.scrollLeft);
      await page.evaluate(([name, key]) => document.querySelector<HTMLElement>(`[role="tablist"][aria-label="${name}"] [data-kb-tab="${key}"]`)!.click(), ['The whole season', id]);
      await frames(page, 90);
      expect(await page.evaluate(() => scrollY), `the page did not move when ${id} became current`).toBe(0);
      expect(await row.evaluate((el) => el.scrollLeft), `the row moved for ${id}`).not.toBe(before);
    }
  });

  test('a row that comes to overflow once the phone layout is drawn has its current tab scrolled into view', async ({ page }) => {
    await page.goto(STORY);
    const row = list(page, 'The whole season');
    await expect(row).toBeAttached();
    await frames(page, 90);
    expect(await row.evaluate((el) => el.scrollWidth > el.clientWidth), 'the row overflows, or the check proves nothing').toBe(true);
    expect(await row.evaluate((el) => el.scrollLeft), 'the row scrolled its current tab into view').toBeGreaterThan(0);
    const facts = await row.evaluate((el) => { const t = el.querySelector('[aria-selected="true"]')!.getBoundingClientRect(), r = el.getBoundingClientRect(); return { left: t.left - r.left, right: r.right - t.right }; });
    expect(facts.left, 'in view at its start').toBeGreaterThanOrEqual(0);
    expect(facts.right, 'in view at its end').toBeGreaterThanOrEqual(0);
  });

  test.describe('the fade', () => {
    /* Each placement is read where it comes to rest, so none is eased. */
    test.use({ reducedMotion: 'reduce' });
    test('the current tab is clear of the fade at either end, whichever it is', async ({ page }) => {
      await page.goto(STORY);
      const row = list(page, 'The whole season');
      await expect(row).toBeAttached();
      await noMotion(page);
      const ids = await row.locator('[data-kb-tab]').evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset['kbTab']!));
      expect(ids.length).toBeGreaterThan(6);
      const fade = await row.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--kb-tabs-fade')));
      expect(fade, 'the stylesheet names the fade\'s width').toBeGreaterThan(0);
      const under: string[] = [];
      for (const id of ids) {
        await page.evaluate(([name, key]) => document.querySelector<HTMLElement>(`[role="tablist"][aria-label="${name}"] [data-kb-tab="${key}"]`)!.click(), ['The whole season', id]);
        await frames(page, 4);
        const facts = await row.evaluate((el, key) => {
          const tab = el.querySelector<HTMLElement>(`[data-kb-tab="${key}"]`)!.getBoundingClientRect(), r = el.getBoundingClientRect();
          return { fade: el.getAttribute('data-kb-fade') ?? 'none', fromStart: tab.left - r.left, fromEnd: r.right - tab.right };
        }, id);
        const startFades = facts.fade === 'start' || facts.fade === 'both';
        const endFades = facts.fade === 'end' || facts.fade === 'both';
        if ((startFades && facts.fromStart < fade - 1) || (endFades && facts.fromEnd < fade - 1)) under.push(`${id} (${JSON.stringify(facts)})`);
      }
      expect(under, 'a current tab under a fade').toEqual([]);
    });
  });

  test('a long label and a long value wrap inside their cells, the value staying at the end, and the page does not scroll sideways', async ({ page }) => {
    await open(page);
    const row = page.locator('.kb-glass-stat', { hasText: 'A label long enough' });
    await row.scrollIntoViewIfNeeded();
    const facts = await row.evaluate((el) => {
      const r = el.getBoundingClientRect(), dt = el.querySelector('dt')!.getBoundingClientRect(), dd = el.querySelector('dd')!.getBoundingClientRect();
      return { right: r.right, left: r.left, dtRight: dt.right, ddLeft: dd.left, ddRight: dd.right, ddHeight: dd.height, line: parseFloat(getComputedStyle(el.querySelector('dd')!).lineHeight), align: getComputedStyle(el.querySelector('dd')!).textAlign, page: document.documentElement.scrollWidth, view: innerWidth };
    });
    expect(facts.page, 'the page does not scroll sideways').toBeLessThanOrEqual(facts.view);
    expect(facts.ddRight, 'the value ends at the row\'s end').toBeLessThanOrEqual(facts.right + 0.5);
    expect(facts.ddRight, 'and reaches it').toBeGreaterThan(facts.right - 1);
    expect(facts.dtRight, 'the label ends before the value begins').toBeLessThanOrEqual(facts.ddLeft + 0.5);
    expect(facts.align).toBe('end');
    expect(facts.ddHeight, 'the value wrapped onto lines of its own').toBeGreaterThan(facts.line * 1.5);
    /* An unbroken name too long for the line breaks inside itself instead of widening the row past the pane. */
    expect(facts.ddRight - facts.ddLeft, 'the value is no wider than the row').toBeLessThanOrEqual(facts.right - facts.left);
  });
});

/*
 * The log's character filters (the glass screens plan, Task 5): the Log's own row that scrolled sideways on the phone, and kept its current filter in view, is `Tabs`' row now (as toggles). On a phone narrow enough that the filters do not
 * fit, the row scrolls itself and not the page, the filter that is pressed stands in view, and the page does not scroll sideways.
 */
test.describe('the log\'s filters on a narrow phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' });
  test('the row is Tabs\' row, overflows and scrolls itself, and keeps the pressed filter in view', async ({ page }) => {
    await page.goto('/?fixture=boards&moment=12-log');
    const row = page.locator('.kb-log .kb-tabs');
    await expect(row).toBeVisible();
    await frames(page, 30);
    const facts = await row.evaluate((el) => {
      const cs = getComputedStyle(el);
      const t = el.querySelector('[aria-pressed="true"]')!.getBoundingClientRect(), r = el.getBoundingClientRect();
      return { group: el.getAttribute('role'), overflow: cs.overflowX, overflows: el.scrollWidth > el.clientWidth, left: t.left - r.left, right: r.right - t.right, page: document.documentElement.scrollWidth, view: innerWidth, scrollY };
    });
    expect(facts.group).toBe('group');
    expect(['auto', 'scroll'], 'the row scrolls sideways itself').toContain(facts.overflow);
    expect(facts.overflows, 'the filters do not fit at 320, or the check proves nothing').toBe(true);
    expect(facts.left, 'the pressed filter is in view at its start').toBeGreaterThanOrEqual(0);
    expect(facts.right, 'and at its end').toBeGreaterThanOrEqual(0);
    expect(facts.page, 'the page does not scroll sideways').toBeLessThanOrEqual(facts.view);
    expect(facts.scrollY, 'and the scroll into view did not move the page').toBe(0);
    /* The pressed filter above stood in view unscrolled; the last one does not, so pressing it shows the row moving it into view and clear of the edge's fade. */
    const last = row.locator('.kb-glass-tab').last();
    expect(await row.evaluate((el) => el.scrollLeft), 'the row starts unscrolled').toBe(0);
    expect(await last.evaluate((t) => t.getBoundingClientRect().right > t.parentElement!.closest('.kb-tabs')!.getBoundingClientRect().right), 'the last filter starts out of view').toBe(true);
    /* Pressed by the DOM's click, which scrolls nothing (Playwright's click would scroll the target into view itself and prove nothing of the row). */
    await last.evaluate((b: HTMLElement) => b.click());
    await expect(last).toHaveAttribute('aria-pressed', 'true');
    await frames(page, 30);
    const after = await row.evaluate((el) => {
      const t = el.querySelector('[aria-pressed="true"]')!.getBoundingClientRect(), r = el.getBoundingClientRect();
      const fade = parseFloat(getComputedStyle(el).getPropertyValue('--kb-tabs-fade'));
      const ends = el.getAttribute('data-kb-fade') ?? '';
      return { scrolled: el.scrollLeft, left: t.left - r.left, right: r.right - t.right, fadeStart: /start|both/u.test(ends) ? fade : 0, fadeEnd: /end|both/u.test(ends) ? fade : 0 };
    });
    expect(after.scrolled, 'the row scrolled to the pressed filter').toBeGreaterThan(0);
    expect(after.left, 'the pressed filter stands clear of the start fade').toBeGreaterThanOrEqual(after.fadeStart - 1);
    expect(after.right, 'and of the end fade').toBeGreaterThanOrEqual(after.fadeEnd - 1);
  });
});
