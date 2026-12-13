import { expect, test, type Page } from '@playwright/test';
import { OVERLAYS, PANES, open, type E2eWindow, type Probe } from './glass-screens.ts';

/**
 * A chamfered piece draws its border along the cut (docs/plans/2026-11-05-backfill-boards-design.md section 4;
 * tools/check-chamfer-borders.mjs holds the stylesheets to it). The glass cut (engine/ui/glass/base.css) makes the element the
 * border's color, cut, and its ::after the panel one border in, cut by the same line moved in. So, in the browser, on each of
 * the pieces that were once clipped under an outline or a border (the season's podium, the settled rank card and the pages of words' posts (the welcome letter, the Updates post, the guide's article, Gabe's note on the front door) are panes now, held to the pane model below):
 *  - the ::after has a polygon clip-path, the element is painted (the border's color), it has no outline for the clip to cut,
 *    and its own --kb-cut wins over the class's;
 *  - on the welcome letter (a pane), the pixels say so: just inside the diagonal is the edge, brighter than the face inside it;
 *  - under forced colors, where an author background is replaced by a system color, the edge is still a different color from
 *    the panel inside it.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1 });

interface Piece { readonly name: string; readonly screen: Probe; readonly selector: string; readonly cut: string }
const PIECES: readonly Piece[] = [
  { name: 'the orbs board state', screen: { name: 'Orbs', path: '/?fixture=boards&story=boards-04-orbs--board' }, selector: '.kb-orbs-board-state', cut: '26px' },
];

for (const { name, screen, selector, cut } of PIECES) {
  test(`${name} draws its border on the cut`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, screen);
    const piece = page.locator(selector).first();
    await expect(piece).toBeVisible();
    const read = await piece.evaluate((el) => {
      const cs = getComputedStyle(el);
      const a = getComputedStyle(el, '::after');
      return { clip: cs.clipPath, background: cs.backgroundColor, outline: cs.outlineStyle, afterClip: a.clipPath, afterBackground: a.backgroundColor, afterContent: a.content, cut: cs.getPropertyValue('--kb-cut').trim() };
    });
    expect(read.clip, 'the element is cut').toContain('polygon(');
    expect(read.afterClip, 'its ::after is cut by the moved-in line').toContain('polygon(');
    expect(read.afterContent, 'the ::after is drawn').not.toBe('none');
    expect(read.background, 'the element is the border\'s color').not.toBe('rgba(0, 0, 0, 0)');
    expect(read.afterBackground, 'the ::after is an opaque ground, so the edge color is only at the rim').toMatch(/^rgb\(/u);
    expect(read.cut, 'its own size, not the class\'s').toBe(cut);
    expect(read.outline, 'no outline for the clip to cut').toBe('none');
  });
}

/*
 * A pane (engine/ui/glass/Pane.tsx; the glass look plan, Task 3) is translucent, so it cannot draw its border as the cut pieces do (the element in
 * the border's color, an opaque panel one border in). Its face is clipped by the cut and its edge by the ring between the cut and the cut one border in
 * (an even-odd polygon), so the edge is drawn along the cut: read as the browser computes it, then on the pixels just inside the diagonal.
 */
const PANE = '.kb-glass-pane[data-kb-cut="panel"][data-kb-pane="pane"]';

/* The panes held to that model: the glass story's pane, and a season's podium place, a solid pane (a nearly opaque face, no blur) cut small. */
const WELCOME: Probe = { name: 'Welcome', path: '/welcome' };
const PANE_CASES = [
  /* The pages of words (Task 6): the welcome letter, the Updates post and the guide's article are dialog-cut panes on the air, Gabe's note on the front door a solid one on the board. */
  { name: 'the welcome letter (a dialog-cut pane, Task 6)', screen: WELCOME, selector: '.kb-glass-pane.kb-welcome-post[data-kb-cut="dialog"][data-kb-pane="pane"]', cut: '24px', border: '1px', solid: false },
  { name: 'the Updates post (a dialog-cut pane, Task 6)', screen: { name: 'Updates', path: '/?fixture=boards&story=boards-03-updates--newest' }, selector: '.kb-glass-pane.kb-updates-post[data-kb-cut="dialog"][data-kb-pane="pane"]', cut: '24px', border: '1px', solid: false },
  { name: 'the guide article (a dialog-cut pane, Task 6)', screen: { name: 'Strategy Guide', path: '/guide' }, selector: '.kb-glass-pane.kb-guide-article[data-kb-cut="dialog"][data-kb-pane="pane"]', cut: '24px', border: '1px', solid: false },
  { name: "Gabe's note on the front door (a solid dialog-cut pane, Task 6)", screen: { name: 'Front door', path: '/', signedOut: true }, selector: '.kb-glass-pane.kb-front-door-note[data-kb-cut="dialog"][data-kb-solid]', cut: '24px', border: '1px', solid: true },
  { name: 'a pane', screen: PANES, selector: PANE, cut: '24px', border: '1.5px', solid: false },
  { name: 'the settled rank card (a dialog-cut pane, Task 5)', screen: { name: 'Settlement', path: '/?fixture=boards&moment=09-settlement' }, selector: '.kb-glass-pane.kb-settled-rank[data-kb-cut="dialog"][data-kb-pane="pane"]', cut: '40px', border: '1px', solid: false },
  { name: "a season's podium place", screen: { name: 'Season news', path: '/?fixture=boards&story=boards-04-season-news--news' }, selector: '.kb-season-podium.kb-glass-pane[data-kb-solid]', cut: '12px', border: null, solid: true },
] as const;

for (const { name, screen, selector, cut, border, solid } of PANE_CASES) {
  test(`${name} is cut by its face and its edge is the ring between the cut and the cut one border in`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, screen);
    const read = await page.locator(selector).first().evaluate((el) => {
      const face = getComputedStyle(el.querySelector('.kb-glass-pane-face')!);
      const edge = getComputedStyle(el.querySelector('.kb-glass-pane-edge')!);
      return { face: face.clipPath, faceImage: face.backgroundImage, edge: edge.clipPath, edgeBackground: edge.backgroundImage, filter: face.backdropFilter, cut: getComputedStyle(el).getPropertyValue('--kb-cut').trim(), border: getComputedStyle(el).getPropertyValue('--kb-border').trim() };
    });
    expect(read.face, 'the face is cut').toContain('polygon(');
    expect(read.edge, 'the edge is the ring between two cuts').toContain('polygon(');
    expect(read.edge.match(/polygon\(/gu), 'one polygon, drawn even-odd').toHaveLength(1);
    expect(read.edgeBackground, 'the edge is painted').toContain('gradient');
    if (solid) {
      expect(read.filter, 'a solid pane does not blur its backdrop').toBe('none');
      /* The kind's solid fill is nearly opaque (alpha .9 or more), not the air's translucent one. */
      const alpha = Number(read.faceImage.match(/linear-gradient\(rgba?\((?:[\d.]+, ){3}([\d.]+)\)/u)?.[1] ?? '1');
      expect(alpha, 'its ground is the solid fill, almost opaque').toBeGreaterThanOrEqual(0.9);
    } else {
      expect(read.filter, 'the face blurs its backdrop').toMatch(/blur\(\d+px\)/u);
    }
    expect(read.cut, 'its own size').toBe(cut);
    if (border) expect(read.border).toBe(border);
  });
}

test.describe('the pixels', () => {
  test.use({ deviceScaleFactor: 4 });

  /* A point `d` device pixels inside the top right diagonal of a piece's screenshot, from the diagonal's middle. */
  async function pixelsInside(page: Page, selector: string, cut: number, distances: readonly number[]) {
    const piece = page.locator(selector).first();
    await piece.scrollIntoViewIfNeeded();
    const box = (await piece.boundingBox())!;
    const png = (await piece.screenshot({ animations: 'disabled' })).toString('base64');
    return page.evaluate(async ({ png, w, cut, distances }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + png;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      const s = img.width / w;
      const mid = (cut * s) / 2;
      return distances.map((d) => {
        const x = Math.round(img.width - mid - d / Math.SQRT2);
        const y = Math.round(mid + d / Math.SQRT2);
        const [r = 0, gr = 0, b = 0] = g.getImageData(x, y, 1, 1).data;
        return r + gr + b;
      });
    }, { png, w: box.width, cut, distances });
  }

  test('the welcome letter: just inside the diagonal is the edge, brighter than the face inside it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, WELCOME);
    /* The 1px edge is 4 device pixels thick, measured along the diagonal's normal; the letter is a pane, so the face inside it is the pane's dark fill. */
    const [edge, face] = await pixelsInside(page, '.kb-welcome-post', 24, [2, 40]);
    expect(edge!, 'the diagonal has an edge, brighter than the face inside it').toBeGreaterThan(face! + 30);
  });
});

test.describe('a pane\'s pixels', () => {
  test.use({ deviceScaleFactor: 4 });

  test('just inside the diagonal is the edge, brighter than the face inside it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, PANES);
    const piece = page.locator(PANE).first();
    await piece.scrollIntoViewIfNeeded();
    const box = (await piece.boundingBox())!;
    const png = (await piece.screenshot({ animations: 'disabled' })).toString('base64');
    /* Points along the diagonal's normal from its middle: into the edge's ring (0.5 css px in), then well inside the face. */
    const [edge, face] = await page.evaluate(async ({ png, w, cut, distances }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + png;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      const s = img.width / w;
      const mid = (cut * s) / 2;
      return distances.map((d) => {
        const x = Math.round(img.width - mid - d / Math.SQRT2);
        const y = Math.round(mid + d / Math.SQRT2);
        const [r = 0, gr = 0, b = 0] = g.getImageData(x, y, 1, 1).data;
        return r + gr + b;
      });
    }, { png, w: box.width, cut: 24, distances: [2, 40] });
    expect(edge!, 'the diagonal has an edge, brighter than the face inside it').toBeGreaterThan(face! + 30);
  });
});

test.describe('forced colors', () => {
  test('a pane keeps an edge that is not its face\'s color', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, PANES);
    const read = await page.locator(PANE).first().evaluate((el) => ({ edge: getComputedStyle(el.querySelector('.kb-glass-pane-edge')!).backgroundColor, face: getComputedStyle(el.querySelector('.kb-glass-pane-face')!).backgroundColor }));
    expect(read.edge, 'the edge is a different color from the face inside it').not.toBe(read.face);
  });

  test('the welcome letter (a pane) keeps an edge that is not its face\'s color', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, WELCOME);
    const read = await page.locator('.kb-welcome-post').evaluate((el) => ({ edge: getComputedStyle(el.querySelector('.kb-glass-pane-edge')!).backgroundColor, face: getComputedStyle(el.querySelector('.kb-glass-pane-face')!).backgroundColor }));
    expect(read.edge, 'the edge is a different color from the face inside it').not.toBe(read.face);
  });

  /*
   * A dialog that scrolls itself keeps its ground under the scroll. The cut's panel (::after) is only as tall as the frame, so
   * below the first screen the dialog's own background is what lies there: it must be Canvas (the page's color), never CanvasText
   * all the way down. And the edge stays: CanvasText at the rim and along both diagonals, read at the foot of the scroll.
   * The dialogs are read as a phone sheet at 200% text, and as a centered overlay at a desktop width at 200% text.
   */
  test.describe('a dialog scrolled to its foot', () => {
    test.use({ deviceScaleFactor: 4 });
    const CASES = [['the phone sheet', { width: 390, height: 844 }], ['a desktop overlay', { width: 1440, height: 900 }]] as const;
    for (const [label, viewport] of CASES) {
      test(`${label}: Canvas below the first screen, CanvasText at the rim and on both diagonals`, async ({ page }) => {
        test.setTimeout(60_000);
        await page.emulateMedia({ forcedColors: 'active' });
        await page.setViewportSize(viewport);
        await page.goto('/characters');
        await page.waitForFunction(() => '__kbFake' in globalThis);
        await page.evaluate(async () => { await (globalThis as E2eWindow).__kbFake.setPreferences({ textSize: 200 }); });
        await open(page, OVERLAYS.find((s) => s.name.startsWith('The React picker'))!);
        /* At rest, before anything is scrolled: the top right diagonal, where the sticky title row has not yet come down over it. */
        const restBox = await page.locator('[role="dialog"]').last().boundingBox();
        const restShot = await page.screenshot();
        const at = await page.evaluate(async () => {
          const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
          const filler = document.createElement('div');
          filler.style.cssText = 'height:3000px;position:relative;z-index:1';
          box.lastElementChild!.append(filler);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          /* What scrolls: the frame's inner part where the frame is placed and capped (the phone sheet), else the overlay it stands in. */
          const inner = box.lastElementChild as HTMLElement;
          const own = inner.scrollHeight > inner.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(inner).overflowY);
          const scroller = own ? inner : box.parentElement!;

          /* Scroll to the foot and wait on the position: settled when it has not moved for three frames (a float places itself again). */
          let last = -1;
          let still = 0;
          for (let i = 0; i < 120 && still < 3; i++) {
            scroller.scrollTop = 1e6;
            await new Promise((r) => requestAnimationFrame(r));
            still = scroller.scrollTop === last ? still + 1 : 0;
            last = scroller.scrollTop;
          }
          const cs0 = getComputedStyle(box);
          const probe = document.createElement('i');
          probe.style.cssText = 'color:Canvas';
          document.body.append(probe);
          const canvas = getComputedStyle(probe).color;
          probe.style.cssText = 'color:CanvasText';
          const text = getComputedStyle(probe).color;
          probe.remove();
          const r = box.getBoundingClientRect();
          const cs = getComputedStyle(box);
          return { own, scrollbarColor: cs0.scrollbarColor, canvas, text, left: r.left, right: r.right, top: r.top, bottom: r.bottom, scrolled: scroller.scrollTop, cut: parseFloat(cs.getPropertyValue('--kb-cut')), border: parseFloat(cs.getPropertyValue('--kb-border')), vh: innerHeight };
        });
        expect(at.scrollbarColor, 'the scrollbar is the system\'s, not the page\'s colors').toBe('auto');
        expect(at.scrolled, 'it is scrolled past its first screen').toBeGreaterThan(300);
        expect(at.top, 'the frame\'s top corner is in the window').toBeGreaterThanOrEqual(0);
        expect(at.bottom, 'the frame\'s foot is in the window').toBeLessThanOrEqual(at.vh + 0.5);
        const canvasRgb = (at.canvas.match(/\d+/gu) ?? []).map(Number) as unknown as readonly [number, number, number];
        const shot = await page.screenshot();
        const rgb = async (x: number, y: number, reach = 0) => {
          const [r, g, b] = await pixelAt(page, shot, Math.round(x * 4), Math.round(y * 4), reach, canvasRgb);
          return `rgb(${r}, ${g}, ${b})`;
        };
        const midY = (at.top + at.bottom) / 2;
        expect(await rgb(at.right - 12, midY), 'the ground below the first screen is Canvas').toBe(at.canvas);
        expect(await rgb(at.right - at.border / 2, midY), 'the rim is CanvasText').toBe(at.text);
        /* A point inside each diagonal's stroke: halfway along the cut, half a border in along the normal. */
        const k = at.cut / 2 + at.border * 0.35;
        const [tr = 0, tg = 0, tb = 0] = await pixelAt(page, restShot, Math.round((restBox!.x + restBox!.width - k) * 4), Math.round((restBox!.y + k) * 4), 3, canvasRgb);
        expect(`rgb(${tr}, ${tg}, ${tb})`, 'the top right diagonal at rest is CanvasText').toBe(at.text);
        expect(await rgb(at.left + k, at.bottom - k, 3), 'the bottom left diagonal is CanvasText').toBe(at.text);
      });
    }
  });
});

/* The pixel at (x, y), or with `reach` the one farthest from `away` (the Canvas color) in the square that far around it: a hairline stroke is antialiased at a fraction of a pixel. */
async function pixelAt(page: Page, shot: Buffer, x: number, y: number, reach = 0, away: readonly [number, number, number] = [0, 0, 0]): Promise<readonly [number, number, number]> {
  return page.evaluate(async ([b64, px, py, rc, from]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const n = (rc as number) * 2 + 1;
    const d = g.getImageData((px as number) - (rc as number), (py as number) - (rc as number), n, n).data;
    const f = from as unknown as number[];
    const far = (i: number) => Math.abs(d[i]! - f[0]!) + Math.abs(d[i + 1]! - f[1]!) + Math.abs(d[i + 2]! - f[2]!);
    let best = 0;
    for (let i = 0; i < d.length; i += 4) if (far(i) > far(best)) best = i;
    return [d[best]!, d[best + 1]!, d[best + 2]!] as const;
  }, [shot.toString('base64'), x, y, reach, [...away]] as const);
}

test.describe('forced colors, the menu bar\'s seam', () => {
  test('is drawn in CanvasText, with no bloom', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, { name: 'Settings', path: '/settings' });
    const read = await page.getByRole('navigation', { name: 'Menu' }).evaluate((nav) => {
      const line = getComputedStyle(nav.querySelector('.kb-glass-seam-line')!);
      const probe = document.createElement('span');
      probe.style.color = 'CanvasText';
      document.body.append(probe);
      const text = getComputedStyle(probe).color;
      probe.remove();
      return { stroke: line.stroke, text, bloom: getComputedStyle(nav.querySelector('.kb-glass-seam-bloom')!).display };
    });
    expect(read.stroke, 'the line is the system\'s text color, not the gradient').toBe(read.text);
    expect(read.bloom, 'no bloom').toBe('none');
  });
});
