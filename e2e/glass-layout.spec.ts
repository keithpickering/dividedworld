import fs from 'node:fs';
import { buildSync } from 'esbuild';
import { expect, test, type Page } from '@playwright/test';
import { FIXTURE_OVERLAYS, OVERLAYS, PAGES, STORIES, open, type E2eWindow, type Screen } from './glass-screens.ts';
import { judgeLayout, type LayoutFacts } from './glass-layout.ts';
import type * as Gatherer from './glass-layout-page.ts';
import { settled } from './settled.ts';

/**
 * The layout check (docs/plans/2026-11-04-glass-polish-design.md, section 3): every glass screen
 * and dialog (e2e/glass-screens.ts), at a phone (390×844), a tablet (834×1112) and a desktop
 * (1440×900), at each text size the preference offers (100, 125, 150, 200%), laid out as the browser
 * lays it out, and judged by e2e/glass-layout.ts, which says the six things it refuses and
 * e2e/glass-layout.test.ts drives each red on plain data. The facts are gathered in the page by
 * e2e/glass-layout-page.ts, bundled here for the browser.
 *
 * The text size is set through the preference, as e2e/glass-preferences.spec.ts sets it, and kept
 * for the tab across the load that opens the screen. Motion is reduced so nothing is read mid-slide.
 * The page's policy refuses a script put into it, so it is set aside as the contrast spec does.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1 });

const GATHERER = buildSync({
  entryPoints: [new URL('./glass-layout-page.ts', import.meta.url).pathname],
  bundle: true, format: 'iife', globalName: 'kbGlassLayout', target: 'es2022', write: false,
}).outputFiles[0]!.text;

/** The surfaces whose every text node stands in a calm (refusal 5, e2e/glass-layout.ts), from the ceilings the contrast measurement reads. */
const CEILINGS = JSON.parse(fs.readFileSync(new URL('./glass-ceilings.json', import.meta.url), 'utf8')) as Record<string, { surfaces: Record<string, { calmAll: boolean }>; overlays: Record<string, { calmAll?: boolean }> }>;
const CALM_ALL = Object.values(CEILINGS).flatMap((i) => [...Object.entries(i.surfaces), ...Object.entries(i.overlays ?? {})].filter(([, v]) => v.calmAll === true).map(([k]) => k));

type Bundled = typeof globalThis & { kbGlassLayout: typeof Gatherer };

const VIEWPORTS = [['a phone, 390×844', { width: 390, height: 844 }], ['a tablet, 834×1112', { width: 834, height: 1112 }], ['a desktop, 1440×900', { width: 1440, height: 900 }]] as const;
const TEXT_SIZES = [100, 125, 150, 200] as const;

/** Every screen and dialog. */
const SCREENS: readonly Screen[] = [...PAGES, ...OVERLAYS, ...FIXTURE_OVERLAYS, ...STORIES];

/** The preference, kept for the tab across the load `open` makes next. */
async function setTextSize(page: Page, textSize: (typeof TEXT_SIZES)[number]) {
  await page.goto('/characters');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(async (t) => { await (globalThis as E2eWindow).__kbFake.setPreferences({ textSize: t }); }, textSize);
}

/**
 * A pane that scrolls itself and is cut along its foot: the phone hand's sheet (frame.css: capped above the HUD's tab, as at 200% text), whose foot is cut along the tab, and the Lens's
 * body (lens.css `.kb-lens-body`), cut along the frame's bottom left corner. Its padding holds the last part clear of the cut at the scroll's end.
 */
const SHEET = '.kb-hand-drawer:not([hidden]), .kb-lens-body';

/** Scrolls the open sheet to its top or its end, if it scrolls; whether it does. */
const scrollSheet = (page: Page, to: 'top' | 'end') => page.evaluate(([sel, where]) => {
  const el = document.querySelector<HTMLElement>(sel);
  if (!el || el.scrollHeight <= el.clientHeight + 1) return Promise.resolve(false);
  el.scrollTop = where === 'top' ? 0 : el.scrollHeight;
  return new Promise<boolean>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))));
}, [SHEET, to] as const);

/** A cut control's own name in a judgment, without where its box is (which moves as the sheet scrolls). */
const cutControl = (fault: string) => /^cut control: (.*?), its box at /u.exec(fault)?.[1] ?? null;

async function judgeScreen(page: Page, name: string): Promise<string[]> {
  /* Entrances are over: a box is measured where it rests. */
  await settled(page);
  await page.addScriptTag({ content: GATHERER });
  const judge = async () => judgeLayout({ screen: name, ...(await page.evaluate((calmAll) => (globalThis as Bundled).kbGlassLayout.gather(calmAll), CALM_ALL)) } as LayoutFacts);
  const scrolls = await scrollSheet(page, 'top');
  const atTop = await judge();
  if (!scrolls) return atTop;
  /*
   * A sheet that scrolls itself is read at its top and at its end. Its only cut is along its foot, and scrolling moves what it holds up and away from the foot: a
   * control the cut covers at the top may lie below the fold, where the reader scrolls to it, and the end is the furthest from the cut it can stand, where the
   * sheet's padding holds the last part clear. So a cut control is read at the end, and every other fault at the top, as on any page.
   */
  await scrollSheet(page, 'end');
  const atEnd = await judge();
  return [...atTop.filter((f) => cutControl(f) === null), ...atEnd.filter((f) => cutControl(f) !== null)];
}

/* The sheet's padding is what stands its last part clear of the tab's cut at the scroll's end: without it the Vending Machine button is under the cut at every scroll, and is named. */
test('a control the phone hand sheet\'s cut covers at every scroll is named as cut', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setTextSize(page, 200);
  await open(page, SCREENS.find((x) => x.name === 'The hand, open')!);
  await page.addStyleTag({ content: ":where(:root[data-kb-layout='phone']) .kb-hand-drawer.kb-glass-pane { padding-bottom: 0 !important; }" });
  expect(await judgeScreen(page, 'The hand, open, its padding taken away')).toContainEqual(expect.stringMatching(/^cut control: .*kb-hand-vending.*, its box at .* is cut off by /u));
});

/* The same of the Lens's body: the author's Lens on Whoops! at the phone stands its Who fold across the body's foot at the top, and the body's own foot padding (and its Report link's inset) is what holds the last control clear at the end. */
test('a control the phone Lens body\'s cut covers at every scroll is named as cut', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setTextSize(page, 100);
  await open(page, SCREENS.find((x) => x.name === 'The author\'s Lens on Whoops!, in its story')!);
  await page.addStyleTag({ content: '.kb-lens-body { padding-bottom: 0 !important; } .kb-lens-body .kb-report-foot { padding-left: 0 !important; }' });
  expect(await judgeScreen(page, 'The author\'s Lens, its padding taken away')).toContainEqual(expect.stringMatching(/^cut control: .*kb-lens-/u));
});

for (const [label, viewport] of VIEWPORTS) {
  for (const size of TEXT_SIZES) {
    test.describe(`at ${label}, text ${size}%`, () => {
      test.use({ viewport });
      for (const s of SCREENS) {
        test(`${s.name.replace(' › ', ' > ')}: the layout holds`, async ({ page }) => {
          await setTextSize(page, size);
          await open(page, s);
          expect(await judgeScreen(page, `${s.name} (${viewport.width}px, text ${size}%)`)).toEqual([]);
        });
      }
    });
  }
}

/*
 * A page title never breaks inside a word. The display headings allow it (`overflow-wrap: anywhere`, base.css, once) so that a long one never runs past
 * the column, and the phone's title size is capped against the width so that no single word of the page's titles needs it: at 390px and
 * 200% text, each word of each page title lies on one line.
 */
test.describe('on a phone at 200% text', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const s of PAGES) {
    test(`${s.name.replace(' › ', ' > ')}: no page title breaks inside a word`, async ({ page }) => {
      await setTextSize(page, 200);
      await open(page, s);
      const broken = await page.evaluate(() => {
        const out: string[] = [];
        for (const el of document.querySelectorAll('.kb-page-head-title')) {
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            for (const m of (n.textContent ?? '').matchAll(/\S+/gu)) {
              const range = document.createRange();
              range.setStart(n, m.index!);
              range.setEnd(n, m.index! + m[0].length);
              const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top / 4)));
              if (tops.size > 1) out.push(`"${m[0]}" in ${el.tagName.toLowerCase()}.${el.className}`);
            }
          }
        }
        return out;
      });
      expect(broken).toEqual([]);
    });
  }
});

/*
 * The title's slab hangs from the menu bar (the glass look plan, Task 8; the glass language design, section 3): its top is the bar's foot, with no gap
 * between them, on every page that has a menu bar and a title, and the slab bleeds off the window's left edge (the owner's answer of 2026-12-08, #1497) and its box
 * stays inside the window on the right. The window's own left edge is the column's up to 1440px wide (the column's measure is 1312px and the gutter 64px); on a wider
 * window the column stays centered, and the lockup, the slab and the fact strip, reach the window's edge past it while the title's words stay on the column's text edge:
 * this holds that, at 1920 and 2560, with no sideways scroll.
 *
 * The slab holds the title's ink and no more room than the reference board gives it: the glyph band the glass-text guard reads (its INK_SAMPLE, in the loaded face), at every layout,
 * with at most the board's room of air above and below it together (20px above the line, and below it the descenders' depth and 4px of air, at least the board's 10px, to a whole pixel: the owner's note of 2026-12-06,
 * design section 3). A taller box is the defect: the slab is a thin band that hangs from the bar.
 */
const SLAB_WINDOWS = [['a phone', { width: 390, height: 844 }], ['a desktop', { width: 1440, height: 900 }], ['a wide desktop, 1920', { width: 1920, height: 1080 }], ['a very wide desktop, 2560', { width: 2560, height: 1440 }]] as const;
for (const [label, viewport] of SLAB_WINDOWS) {
  for (const size of [100, 200] as const) {
    test.describe(`at ${label}, text ${size}%`, () => {
      test.use({ viewport });
      for (const s of PAGES) {
        test(`${s.name.replace(' › ', ' > ')}: the title's slab hangs from the menu bar and holds the title's ink`, async ({ page }) => {
          await setTextSize(page, size);
          await open(page, s);
          await settled(page);
          await page.addScriptTag({ content: GATHERER });
          const found = await page.evaluate(async () => {
            const slab = document.querySelector('.kb-page-head-slab');
            const bar = document.querySelector('.kb-glass-menu');
            if (!slab || !bar) return null;
            const box = slab.getBoundingClientRect();
            const column = document.querySelector('.kb-glass-content')!.getBoundingClientRect();
            /* Where the words' own box begins: the pane's left edge and its padding (the title's lean skews the words' own rect, so that one cannot say). */
            const wordsAt = (pane: Element | null) => (pane ? pane.getBoundingClientRect().left + parseFloat(getComputedStyle(pane).paddingLeft) : null);
            const strip = document.querySelector('.kb-page-head-strip')?.getBoundingClientRect() ?? null;
            const gutter = parseFloat(getComputedStyle(document.querySelector('.kb-glass-content')!).paddingLeft);
            return { gap: box.top - bar.getBoundingClientRect().bottom, left: box.left, right: box.right, column: column.left, gutter, textLeft: wordsAt(slab), stripLeft: strip?.left ?? null, stripText: wordsAt(document.querySelector('.kb-page-head-strip')), scrolls: document.documentElement.scrollWidth - document.documentElement.clientWidth, width: window.innerWidth, title: await (globalThis as Bundled).kbGlassLayout.titleInk() };
          });
          test.skip(found === null, 'this page has no title slab or no menu bar');
          expect(found!.gap).toBeCloseTo(0, 0);
          /* The slab bleeds off the window's left edge, wider than the column or not (#1497); the title's words stay on the column's text edge, and the fact strip bleeds the same way. */
          expect(found!.left, 'the slab starts at the window\'s left edge').toBeCloseTo(0, 0);
          expect(found!.textLeft, 'the title\'s words stand on the column\'s text edge').toBeCloseTo(found!.column + found!.gutter, 0);
          if (found!.stripLeft !== null) {
            expect(found!.stripLeft, 'the fact strip starts at the window\'s left edge').toBeCloseTo(0, 0);
            expect(found!.stripText, 'the strip\'s words stand on the column\'s text edge').toBeCloseTo(found!.column + found!.gutter, 0);
          }
          expect(found!.scrolls, 'the page does not scroll sideways').toBeLessThanOrEqual(0);
          expect(found!.right).toBeLessThanOrEqual(found!.width + 1);
          const { slab, ink, fontSize } = found!.title!;
          expect(ink.length).toBeGreaterThan(0);
          for (const band of ink) {
            expect(band.y, 'the ink does not rise above the slab').toBeGreaterThanOrEqual(slab.y - 0.5);
            expect(band.y + band.height, 'the ink does not hang below the slab').toBeLessThanOrEqual(slab.y + slab.height + 0.5);
            expect(band.x, 'the ink does not pass the slab\'s left end').toBeGreaterThanOrEqual(slab.x - 0.5);
            expect(band.x + band.width, 'the ink does not pass the slab\'s right end').toBeLessThanOrEqual(slab.x + slab.width + 0.5);
          }
          /* The lockup is a whole number of pixels tall, so the page under it stands on whole pixels: a cut piece's diagonal is a clip-path that is not snapped to the pixel grid, so a piece
             set a fraction of a pixel down draws its edge in a different place on the grid (e2e/chamfer-borders.spec.ts reads it at four device pixels to the pixel). */
          expect(slab.height % 1, 'the slab is a whole number of pixels tall').toBeLessThan(0.01);
          const air = slab.height - (Math.max(...ink.map((b) => b.y + b.height)) - Math.min(...ink.map((b) => b.y)));
          expect(air, 'the air above and below the ink: the board\'s 20px above the line, and below it the descenders\' depth and 4px (the board\'s 10px at least), rounded up').toBeLessThanOrEqual(20 + Math.ceil(Math.max(10, 0.087 * fontSize + 4)) + 1);
        });
      }
    });
  }
}

/*
 * The error screens' head stands in a panel, not at the top of the page's column (engine/ui/glass/Unavailable.tsx): it is a bare head (no slab, #1977) set in
 * from the page's edge, so the panel keeps its padding above it and the title's words stay inside the panel's box. Each is a board story, drawn in the glass page's shell.
 */
const FAILURES: readonly Screen[] = ['display', 'display-offline', 'find'].map((id) => ({
  name: `the error screen "${id}", in its story`,
  board: { none: 'the error screens have a board of their own (2026-11-06-board-look/17-cannot-display); the glass checks hold them here' },
  path: `/?fixture=boards&story=boards-glass-unavailable--${id}`,
}));
for (const [label, viewport] of SLAB_WINDOWS) {
  test.describe(`at ${label}`, () => {
    test.use({ viewport });
    for (const s of FAILURES) {
      test(`${s.name}: its head is inside the panel's padding, with no slab, and its title's words stay in the panel and its lockup`, async ({ page }) => {
        await open(page, s);
        await settled(page);
        const found = await page.evaluate(() => {
          const panel = document.querySelector('.kb-glass-unavailable-panel');
          const head = panel?.querySelector('.kb-page-head-bare');
          const h1 = head?.querySelector('h1');
          if (!panel || !head || !h1) return null;
          const p = panel.getBoundingClientRect();
          const b = head.getBoundingClientRect();
          /* The lockup clips on x (a head in a panel, parts.css), so it is the box the words must stay inside, not only the panel. */
          const l = head.closest('.kb-page-head-lockup')!.getBoundingClientRect();
          const pad = getComputedStyle(panel);
          /* The words' own runs, as titleInk reads them (glass-layout-page.ts): the heading's box is wider than its words by the lean, which the lockup clips. */
          const words: number[][] = [];
          const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(n);
            for (const r of range.getClientRects()) if (r.width > 0) words.push([r.left, r.top, r.right, r.bottom]);
          }
          return { panel: [p.left, p.top, p.right, p.bottom], lockup: [l.left, l.right], head: [b.left, b.top, b.right, b.bottom], padTop: parseFloat(pad.paddingTop), padLeft: parseFloat(pad.paddingLeft), slabs: document.querySelectorAll('.kb-page-head-slab').length, words };
        });
        expect(found, 'the error screen draws its panel and its bare head').not.toBeNull();
        const f = found!;
        expect(f.slabs, 'no slab band behind the title').toBe(0);
        expect(f.padTop, 'the panel has its padding').toBeGreaterThan(0);
        expect(f.head[1]! - f.panel[1]!, 'the head is below the panel\'s own padding, not flush with its top').toBeCloseTo(f.padTop, 0);
        expect(f.head[0]!, 'the head does not bleed past the panel\'s content').toBeGreaterThanOrEqual(f.panel[0]! + f.padLeft - 0.5);
        expect(f.head[2]!, 'the head ends inside the panel').toBeLessThanOrEqual(f.panel[2]! + 0.5);
        expect(f.words.length, 'the title has words').toBeGreaterThan(0);
        for (const w of f.words) {
          expect(w[0]!, 'the title\'s words start inside the panel').toBeGreaterThanOrEqual(f.panel[0]! - 0.5);
          expect(w[2]!, 'the title\'s words end inside the panel').toBeLessThanOrEqual(f.panel[2]! + 0.5);
          /* The lean carries the top of the words right, past the title's own box, and the lockup clips on x: its right end must leave room for the lean (#1977's final review: the R of ERROR at a
             desktop). The left needs no such check: what the shear moves left of the lockup is the face box under the baseline, not ink. */
          expect(w[2]!, 'the title\'s words end inside the lockup, which clips').toBeLessThanOrEqual(f.lockup[1]! + 0.5);
        }
      });
    }
  });
}
