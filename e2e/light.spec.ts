import { expect, test, type Locator, type Page } from '@playwright/test';
import { open, OVERLAYS, PAGES } from './glass-screens.ts';
import { settled } from './settled.ts';

/**
 * The light, followed in a browser (docs/plans/2026-12-03-glass-look-plan.md, Task 4; the glass language design, sections 2 (item 12) and 6):
 * a pane registers with the one light, and a pointer move writes the pane's own `--kb-light-x` and `--kb-light-y` (its place in the pane's
 * own box), never the root's. It is read on the pane story, and on the two floats the owner asked for by name, the Lens and the React
 * picker, opened as a player opens them. Under reduced motion the light is parked: the pane's style holds none.
 */
const PANES = '/?fixture=boards&story=boards-glass-pane--main';
const LENS = '/?fixture=boards&story=boards-01-lens--five-kinds';

/** A pane's own light properties, or null where it holds none. */
const lightOf = (pane: Locator) => pane.evaluate((el) => {
  const s = (el as HTMLElement).style;
  const x = s.getPropertyValue('--kb-light-x');
  const y = s.getPropertyValue('--kb-light-y');
  return x === '' && y === '' ? null : { x, y };
});

const rootHasLight = (page: Page) => page.evaluate(() => document.documentElement.style.getPropertyValue('--kb-light-x') !== '' || document.documentElement.style.getPropertyValue('--kb-light-y') !== '');

/** Moves the pointer to a place inside a box, by steps (a real pointer arrives, it does not jump), and lets the light arrive. */
async function pointAt(page: Page, box: Locator, fx: number, fy: number) {
  const b = (await box.boundingBox())!;
  await page.mouse.move(b.x + b.width * fx, b.y + b.height * fy, { steps: 5 });
}

test.describe('with motion', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('a pointer move writes the pane its own light, in its own box, and never the root', async ({ page }) => {
    await page.goto(PANES);
    await settled(page, { loops: true });
    const pane = page.locator('[data-kb-pane="pane"]').first();
    await pane.scrollIntoViewIfNeeded();
    expect(await lightOf(pane)).toBeNull();
    await pointAt(page, pane, 0.25, 0.5);
    await expect.poll(() => lightOf(pane)).not.toBeNull();
    const before = (await lightOf(pane))!;
    await pointAt(page, pane, 0.75, 0.5);
    await expect.poll(async () => (await lightOf(pane))?.x).not.toBe(before.x);
    const b = (await pane.boundingBox())!;
    /* It settles on the pointer, in the pane's box (half a pixel, the loop's arrival). */
    await expect.poll(async () => Number.parseFloat((await lightOf(pane))!.x)).toBeCloseTo(b.width * 0.75, 0);
    expect(await rootHasLight(page)).toBe(false);
  });

  test('the pointer leaving the window gives the pane back its resting place', async ({ page }) => {
    await page.goto(PANES);
    await settled(page, { loops: true });
    const pane = page.locator('[data-kb-pane="pane"]').first();
    await pointAt(page, pane, 0.5, 0.5);
    await expect.poll(() => lightOf(pane)).not.toBeNull();
    await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: null })));
    await expect.poll(() => lightOf(pane)).toBeNull();
  });

  test('the Lens is lit', async ({ page }) => {
    await page.goto(LENS);
    const lens = page.getByRole('dialog', { name: 'Cards on this post' });
    await expect(lens).toBeVisible({ timeout: 15_000 });
    await settled(page, { loops: true });
    expect(await lightOf(lens)).toBeNull();
    await pointAt(page, lens, 0.5, 0.3);
    await expect.poll(() => lightOf(lens)).not.toBeNull();
    expect(await rootHasLight(page)).toBe(false);
  });

  test('the React picker is lit', async ({ page }) => {
    await open(page, OVERLAYS[0]!);
    const picker = page.getByRole('dialog', { name: /^React to / });
    await settled(page, { loops: true });
    /* The thread page holds glass panes of its own (a debut band's window is one, as a reveal's is), so the light is already listening when the click that opened the picker lands and the picker may hold the place of that click. The pointer leaving the window gives it back its resting place, so what is read next is only what a move writes. */
    await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: null })));
    await expect.poll(() => lightOf(picker)).toBeNull();
    await pointAt(page, picker, 0.5, 0.3);
    await expect.poll(() => lightOf(picker)).not.toBeNull();
    expect(await rootHasLight(page)).toBe(false);
  });

  /*
   * A screen change (#1866): the leaving screen's panes go and the arriving screen's register in one commit, so the light must neither park on the
   * way nor wait for the next move. Every frame is sampled, and any pane on screen with no light written in that frame is caught: before the fix the
   * arriving title's slab was drawn at the resting place until the next move, a glitch in its entrance.
   */
  test('a screen change keeps the light: every pane on screen is lit from its first frame, with the pointer still', async ({ page }) => {
    await page.goto('/updates');
    await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
    await settled(page, { loops: true });
    await page.mouse.move(700, 300, { steps: 5 });
    /* The light has arrived and its loop has stopped: a loop still easing toward the pointer would write the arriving panes on its own. */
    const slab = page.locator('.kb-page-head-slab').first();
    const arrived = async () => { const b = (await slab.boundingBox())!; const l = await lightOf(slab); return l !== null && Math.abs(Number.parseFloat(l.x) - (700 - b.x)) < 0.01; };
    await expect.poll(arrived).toBe(true);
    await page.evaluate(() => {
      const w = window as unknown as { __unlit: string[] };
      w.__unlit = [];
      /*
       * The pointer stays still: a move the browser makes up after the layout changes (Chromium sends one; not every browser does, nor on every frame)
       * would light the arriving panes on its own and hide the defect, so none reaches the light while the screen changes.
       */
      document.addEventListener('pointermove', (e) => { e.stopImmediatePropagation(); }, { capture: true });
      const sample = () => {
        for (const p of document.querySelectorAll<HTMLElement>('[data-kb-pane]')) {
          const r = p.getBoundingClientRect();
          const onScreen = r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
          if (onScreen && p.style.getPropertyValue('--kb-light-x') === '') w.__unlit.push(String(p.className));
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    /* The keyboard moves the screen, so the pointer stays where it is. */
    const link = page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Alerts' });
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-kb-exiting]')).toHaveCount(0);
    await expect(page).toHaveURL(/\/alerts/);
    await settled(page, { loops: true });
    expect(await page.evaluate(() => (window as unknown as { __unlit: string[] }).__unlit)).toEqual([]);
  });
});

test.describe('with reduced motion', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });

  test('the pane\'s style holds no light, on the story, the Lens and the picker', async ({ page }) => {
    await page.goto(PANES);
    await settled(page);
    const pane = page.locator('[data-kb-pane="pane"]').first();
    await pointAt(page, pane, 0.5, 0.5);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await lightOf(pane)).toBeNull();

    await page.goto(LENS);
    const lens = page.getByRole('dialog', { name: 'Cards on this post' });
    await expect(lens).toBeVisible({ timeout: 15_000 });
    await settled(page, { loops: true });
    await pointAt(page, lens, 0.5, 0.3);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await lightOf(lens)).toBeNull();

    await open(page, OVERLAYS[0]!);
    const picker = page.getByRole('dialog', { name: /^React to / });
    await settled(page, { loops: true });
    await pointAt(page, picker, 0.5, 0.3);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await lightOf(picker)).toBeNull();
  });
});

/**
 * The HUD's bar is parked (the glass screens plan, Task 8; the design's section 6): it is on screen the whole time the board is read, so with the pointer moving over it
 * nothing inside it has the light written on it, though the hand's sheet above it holds live panes. Its lit controls (Menu, Alerts, Hand, the orbs) take the lit fill by a rule,
 * the light's shine at its resting place. The phone sheet's heading slab is lit; its drawer draws nothing and is not.
 */
const HUD_SCREEN = "The HUD, on the Main board's moment";
const hudScreen = () => PAGES.find((s) => s.name === HUD_SCREEN)!;
const lightOnBar = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.kb-hud-bar, .kb-hud-bar *')].filter((el) => el.style.getPropertyValue('--kb-light-x') !== '' || el.style.getPropertyValue('--kb-light-y') !== '').map((el) => `${el.localName}.${String(el.className)}`));

for (const [label, viewport] of [['1440', { width: 1440, height: 900 }], ['a phone, 390', { width: 390, height: 844 }]] as const) {
  test.describe(`the HUD's bar at ${label}`, () => {
    test.use({ viewport });

    test('with the pointer moving over it, no element inside it has the light written on it, and its lit controls still light', async ({ page }) => {
      test.setTimeout(90_000);
      await open(page, hudScreen());
      await settled(page, { loops: true });
      const bar = page.locator('.kb-hud-bar');
      const b = (await bar.boundingBox())!;
      /* A point on each control that the pointer reaches (the board's moment fans cards over Alerts' middle): the first of a grid of points on it that is its own. */
      const targets = await page.evaluate(() => ['.kb-hud-menu', '.kb-hud-hand', '.kb-hud-alerts', '.kb-hud-orbs'].map((sel) => {
        const el = document.querySelector(sel);
        const r = el?.getBoundingClientRect();
        if (!el || !r || r.width === 0) return null;
        for (const fy of [0.5, 0.2, 0.8]) for (const fx of [0.5, 0.15, 0.85, 0.3, 0.7]) {
          const x = r.left + r.width * fx;
          const y = r.top + r.height * fy;
          if (el.contains(document.elementFromPoint(x, y))) return { sel, x, y };
        }
        return null;
      }).filter((t): t is { sel: string; x: number; y: number } => t !== null));
      expect(targets.length, 'the bar has its lit controls').toBeGreaterThanOrEqual(3);
      /* The hand's drawer and its panes are on the page, so a write here would be a leak, not a parked light. */
      expect(await page.locator('.kb-hand-drawer[data-kb-pane]').count(), 'the hand\'s drawer is on the page').toBe(1);
      await page.mouse.move(b.x + 4, b.y + 4);
      for (const t of targets) {
        await page.mouse.move(t.x - 2, t.y - 1, { steps: 6 });
        await page.mouse.move(t.x + 2, t.y + 1, { steps: 6 });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        expect(await page.evaluate((sel) => document.querySelector(sel)?.matches(':hover') ?? false, t.sel), `${t.sel} is under the pointer`).toBe(true);
        expect(await lightOnBar(page), `the light is written inside the bar over ${t.sel}`).toEqual([]);
        /* The control still lights, by its rule: the lit fill is drawn on its ::before under the pointer. */
        expect(await page.evaluate((sel) => getComputedStyle(document.querySelector(sel)!, '::before').content, t.sel), `${t.sel} draws its lit fill under the pointer`).toBe('""');
        expect(await page.evaluate((sel) => (document.querySelector(sel) as HTMLElement).style.getPropertyValue('--kb-light-x'), t.sel), `${t.sel} keeps the light parked`).toBe('');
      }
      expect(await rootHasLight(page)).toBe(false);
    });
  });
}

test.describe('the hand\'s sheet, on the phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('its heading slab is a live pane: a pointer over it writes the light into it, and none into the drawer, which draws nothing', async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, PAGES.find((p) => p.name === 'The hand, open')!);
    await settled(page, { loops: true });
    const drawer = page.getByRole('dialog', { name: 'Your hand' });
    await expect(drawer).toBeVisible();
    const slab = drawer.locator('.kb-hand-head-chip');
    expect(await slab.getAttribute('data-kb-pane')).toBe('slab');
    await pointAt(page, slab, 0.5, 0.5);
    await expect.poll(() => lightOf(slab)).not.toBeNull();
    expect(await lightOf(drawer), 'the drawer').toBeNull();
    expect(await rootHasLight(page)).toBe(false);
    /* The light is running, and the HUD's Hand button, which stays live under the open sheet, is still parked: the guard is needed here. */
    const hand = page.locator('.kb-hud-hand');
    await pointAt(page, hand, 0.4, 0.5);
    await pointAt(page, hand, 0.6, 0.5);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await lightOnBar(page), 'the light is written inside the bar while the sheet is open').toEqual([]);
  });

  test('its drawer and heading slab are not receivers while the hand is shut', async ({ page }) => {
    await open(page, PAGES.find((p) => p.name === "The HUD, on the Main board's moment")!);
    await settled(page, { loops: true });
    const drawer = page.locator('.kb-hand-drawer');
    await page.mouse.move(100, 100, { steps: 4 });
    await page.mouse.move(200, 300, { steps: 4 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await lightOf(drawer)).toBeNull();
    expect(await lightOf(drawer.locator('.kb-hand-head-chip'))).toBeNull();
  });
});
