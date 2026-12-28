import { expect, test, type Locator, type Page } from '@playwright/test';
import { signInUnseasonedOnBoard, walkTour } from './onboarding.ts';

/**
 * Gabe's holiday snap in the Strategy Guide's introduction (docs/plans/2026-12-20-guide-polaroid-plan.md, Task 3). Signed in as
 * `signInUnseasonedOnBoard` leaves a player, at /guide: `#introduction` holds exactly one `figure.kb-guide-aside`, named by the alt text, before the
 * section's first paragraph, with the sprite's 119 × 119 grid of 20 paths inside, tilted 3.5° clockwise on an element that holds the sprite. On the
 * desktop (1440 × 1000) it is 389px wide, at the right edge of the section's prose, with the words beside it; on the phone (390 × 844) it is 259px
 * wide and centered on its own lines above the first paragraph. No other section holds one.
 */
test.use({ reducedMotion: 'reduce', bypassCSP: true });

const ALT = 'Pixel art of Gabe lounging in an inner tube off a tropical beach, sweating and raising a pink cocktail.';
const DESKTOP = { width: 1440, height: 1000 };
const PHONE = { width: 390, height: 844 };

const raf2 = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

/** Signs in, closes the tour and goes to /guide in the app (a reload would reset the fake's world), at this size. */
async function openGuide(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await signInUnseasonedOnBoard(page);
  await walkTour(page);
  await page.evaluate(() => { history.pushState(null, '', '/guide'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await expect(page.getByRole('heading', { level: 1, name: 'Strategy Guide' })).toBeVisible();
  await expect(page.locator('#introduction')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await raf2(page);
}

const figureOf = (page: Page): Locator => page.locator('#introduction figure.kb-guide-aside');

/** Boxes read in one go, in CSS pixels of the page: the figure, the section's prose, and the prose's first paragraph. */
async function boxes(page: Page) {
  return page.evaluate(() => {
    const figure = document.querySelector('#introduction figure.kb-guide-aside')!;
    const prose = document.querySelector('#introduction .kb-guide-prose')!;
    const first = document.querySelector('#introduction .kb-guide-prose p')!;
    const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; };
    return { figure: box(figure), prose: box(prose), first: box(first), before: Boolean(figure.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) };
  });
}

test.describe('Gabe\'s Polaroid in the introduction', () => {
  test('the figure: exactly one in the introduction, named by the alt text, before the section\'s first paragraph', async ({ page }) => {
    await openGuide(page, DESKTOP);
    await expect(figureOf(page)).toHaveCount(1);
    await expect(page.locator('#introduction').getByRole('img', { name: ALT, exact: true })).toHaveCount(1);
    expect(await page.locator('#introduction').getByRole('img', { name: ALT, exact: true }).evaluate((el) => el.matches('figure.kb-guide-aside'))).toBe(true);
    expect((await boxes(page)).before, 'the figure comes before the first p in the document').toBe(true);
  });

  test('the sprite: one svg on the 119 × 119 grid with 20 paths, each d made only of runs', async ({ page }) => {
    await openGuide(page, DESKTOP);
    await expect(figureOf(page)).toHaveCount(1);
    const sprite = figureOf(page).locator('svg[viewBox="0 0 119 119"]');
    await expect(sprite).toHaveCount(1);
    await expect(sprite.locator('path')).toHaveCount(20);
    const ds = await sprite.locator('path').evaluateAll((els) => els.map((el) => el.getAttribute('d') ?? ''));
    const bad = ds.filter((d) => !/^(?:M\d+ \d+h(\d+)v1h-\1z)+$/u.test(d));
    expect(bad.map((d) => d.slice(0, 40)), 'every d is runs of M<x> <y>h<n>v1h-<n>z').toEqual([]);
  });

  test('the tilt: an element inside the figure that holds the sprite is turned 3.5° clockwise', async ({ page }) => {
    await openGuide(page, DESKTOP);
    await expect(figureOf(page)).toHaveCount(1);
    const turns = await figureOf(page).evaluate((figure) => {
      const sprite = figure.querySelector('svg[viewBox="0 0 119 119"]');
      const out: { tag: string; transform: string; degrees: number | null; scale: number | null }[] = [];
      for (let el = sprite?.parentElement ?? null; el && el !== figure; el = el.parentElement) {
        const transform = getComputedStyle(el).transform;
        const m = /^matrix\(([^)]+)\)$/u.exec(transform);
        const [a, b, c, d] = m ? m[1]!.split(',').map(Number) : [];
        out.push({ tag: el.tagName.toLowerCase(), transform, degrees: m ? (Math.atan2(b!, a!) * 180) / Math.PI : null, scale: m ? Math.hypot(a!, b!) : null });
        void c; void d;
      }
      return out;
    });
    expect(turns.length, 'the sprite sits inside elements of the figure').toBeGreaterThan(0);
    const turned = turns.filter((t) => t.degrees !== null && Math.abs(t.degrees - 3.5) <= 0.05);
    expect(turned.length, `an element holding the sprite is a rotation of 3.5° (read: ${JSON.stringify(turns)})`).toBeGreaterThan(0);
  });

  test('desktop, 1440 × 1000: 389px wide at the right edge of the prose, the words beside it, its top by the first paragraph\'s', async ({ page }) => {
    await openGuide(page, DESKTOP);
    await expect(figureOf(page)).toHaveCount(1);
    const b = await boxes(page);
    expect(Math.abs(b.figure.width - 389), `the figure is ${b.figure.width}px wide`).toBeLessThanOrEqual(1);
    expect(Math.abs(b.figure.right - b.prose.right), `its right edge ${b.figure.right} against the prose's ${b.prose.right}`).toBeLessThanOrEqual(2);
    expect(b.figure.left - b.first.left, 'its left edge is right of the first paragraph\'s by at least 300px').toBeGreaterThanOrEqual(300);
    expect(Math.abs(b.figure.top - b.first.top), `its top ${b.figure.top} against the first paragraph's ${b.first.top}`).toBeLessThanOrEqual(40);
  });

  test('phone, 390 × 844: 259px wide, centered in the prose, above the first paragraph', async ({ page }) => {
    await openGuide(page, PHONE);
    await expect(page.locator(':root')).toHaveAttribute('data-kb-layout', 'phone');
    await expect(figureOf(page)).toHaveCount(1);
    const b = await boxes(page);
    expect(Math.abs(b.figure.width - 259), `the figure is ${b.figure.width}px wide`).toBeLessThanOrEqual(1);
    const figureCenter = (b.figure.left + b.figure.right) / 2;
    const proseCenter = (b.prose.left + b.prose.right) / 2;
    expect(Math.abs(figureCenter - proseCenter), `its center ${figureCenter} against the prose's ${proseCenter}`).toBeLessThanOrEqual(2);
    expect(b.figure.bottom, `its bottom ${b.figure.bottom} is above the first paragraph's top ${b.first.top}`).toBeLessThanOrEqual(b.first.top);
  });

  test('[holds] no other section holds a figure.kb-guide-aside', async ({ page }) => {
    await openGuide(page, DESKTOP);
    expect(await page.locator('.kb-guide-section').count(), 'the guide has its sections').toBeGreaterThan(1);
    await expect(page.locator('.kb-guide-section:not(#introduction) figure.kb-guide-aside')).toHaveCount(0);
  });
});
