import { expect, test, type Page } from '@playwright/test';
import { windowPlace } from '../engine/ui/frame/window-place.ts';
import type { E2eWindow } from './glass-screens.ts';

/**
 * The board's window (docs/plans/2026-12-15-board-window-design.md, sections 1, 2 and 5): wider than 1280px a board page is a 1280px
 * framed window, centered, on the glass's plain ground, with no scrollbar drawn (the drawn one is a later task's); at 1280px and
 * narrower it is as it stands, the frame spanning the screen and the document's styled bar. The window's place is `windowPlace`'s.
 */
/* Playwright's headless Chromium starts with --hide-scrollbars, which hides the styled bar too; this spec keeps the bars, so a
   document bar that is meant not to show is proven by its width, not by the flag. The other flags are the config's. */
test.use({
  deviceScaleFactor: 1,
  launchOptions: { args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb'], ignoreDefaultArgs: ['--hide-scrollbars'] },
});

/* engine/ui/glass/Float.tsx's `dockWidth` (460px at most, 360px at least, 32% of the screen between), restated here because that module pulls in stylesheets Playwright cannot load: every case that uses it also asserts the dock the page draws is this wide. */
const dockWidth = (viewport: number): number => Math.round(Math.min(460, Math.max(360, viewport * 0.32)));

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox();
  expect(b, selector).not.toBeNull();
  return b!;
};
const barWidth = (page: Page) => page.evaluate(() => window.innerWidth - document.documentElement.clientWidth);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function openThread(page: Page): Promise<void> {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'The long one', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
}

for (const width of [2560, 1920, 1281]) {
  test.describe(`windowed, ${width}px wide`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('the frame is the window\'s place, with the bars inside its edges, the column whole, no bar and no sideways scroll', async ({ page }) => {
      await openThread(page);
      const place = windowPlace(width, null);
      expect(place.windowed).toBe(true);
      const frame = await box(page, '.kb-frame');
      expect(frame.x).toBe(place.left);
      expect(frame.width).toBe(place.width);
      /* Left and right the frame wears 4px of the face; the bars stand inside them. */
      const edge = await page.locator('.kb-frame').evaluate((e) => { const c = getComputedStyle(e); return [c.borderLeftWidth, c.borderRightWidth, c.borderTopWidth, c.borderBottomWidth]; });
      expect(edge).toEqual(['4px', '4px', '0px', '0px']);
      for (const selector of ['.kb-titlebar', '.kb-tb']) {
        const b = await box(page, selector);
        expect(b.x, `${selector} left`).toBe(place.left + 4);
        expect(b.width, `${selector} width`).toBe(place.width - 8);
      }
      const column = await box(page, '.kb-frame > .kb-page');
      if (width >= 1920) expect(column.width).toBeCloseTo(1200, 0);
      expect(column.x).toBeGreaterThanOrEqual(place.left + 4);
      expect(column.x + column.width).toBeLessThanOrEqual(place.left + place.width - 4 - 16 + 0.5);
      /* No bar is drawn by the document, and nothing scrolls sideways. */
      expect(await barWidth(page)).toBe(0);
      expect(await overflow(page)).toBe(0);
      /* The HUD is glass over the desktop and spans the screen. */
      const hud = await box(page, '.kb-hud');
      expect(hud.x).toBe(0);
      expect(hud.width).toBe(width);
    });

    test('the window stays a window while the page is long, and a long page scrolls by wheel', async ({ page }) => {
      await openThread(page);
      await page.mouse.move(width / 2, 400);
      await page.mouse.wheel(0, 600);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      expect(await barWidth(page)).toBe(0);
    });
  });
}

for (const width of [1280, 390]) {
  test.describe(`maximized, ${width}px wide`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('the frame spans the screen with no border, and the document\'s bar is the styled one', async ({ page }) => {
      await openThread(page);
      const frame = await box(page, '.kb-frame');
      expect(frame.x).toBe(0);
      /* The screen's width is what the document's bar leaves: the frame is all of it. */
      const client = await page.evaluate(() => document.documentElement.clientWidth);
      expect(frame.width).toBe(client);
      const edge = await page.locator('.kb-frame').evaluate((e) => { const c = getComputedStyle(e); return [c.borderLeftWidth, c.borderRightWidth]; });
      expect(edge).toEqual(['0px', '0px']);
      await page.evaluate(() => { document.body.style.minHeight = '4000px'; });
      /* A phone's bar is the device's overlay one where it has no room for a classic bar; the styled one is 16px wherever a bar is drawn. */
      expect(await barWidth(page)).toBe(16);
      expect(await overflow(page)).toBe(0);
      expect((await box(page, '.kb-hud')).width).toBe(client);
    });
  });
}

/*
 * The window's drawn scrollbar (the board-window design, section 3; engine/ui/frame/WindowScrollbar.tsx): on the long thread, at 1920 by 1080.
 * Every distance is read from the page, so the cases hold whatever the thread's length.
 */
test.describe('the drawn scrollbar, windowed at 1920 by 1080', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
  const maxScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);

  test('dragging the thumb to the track\'s end reaches the page\'s end', async ({ page }) => {
    await openThread(page);
    const thumb = await box(page, '.kb-wsb-thumb');
    const track = await box(page, '.kb-wsb-track');
    await page.mouse.move(thumb.x + 8, thumb.y + thumb.height / 2);
    await page.mouse.down();
    await page.mouse.move(thumb.x + 8, track.y + track.height / 2, { steps: 5 });
    await page.mouse.move(thumb.x + 8, track.y + track.height + 200, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => scrollY(page)).toBe(await maxScroll(page));
  });

  test('a click below the thumb pages by the bar\'s height less 40', async ({ page }) => {
    await openThread(page);
    const bar = await box(page, '.kb-wsb');
    const track = await box(page, '.kb-wsb-track');
    expect(await scrollY(page)).toBe(0);
    await page.mouse.click(track.x + 8, track.y + track.height - 20);
    await expect.poll(() => scrollY(page)).toBe(Math.round(bar.height) - 40);
  });

  test('a click on the down arrow steps 40', async ({ page }) => {
    await openThread(page);
    const down = await box(page, '.kb-wsb-down');
    await page.mouse.click(down.x + 8, down.y + 8);
    await expect.poll(() => scrollY(page)).toBe(40);
  });

  test('the bar stands from under the toolbar to the HUD\'s band, in the window\'s right frame', async ({ page }) => {
    await openThread(page);
    const bar = await box(page, '.kb-wsb');
    const toolbar = await box(page, '.kb-tb');
    const band = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb-hud-band')) || 0);
    const place = windowPlace(1920, null);
    expect(bar.width).toBe(16);
    expect(bar.y).toBeCloseTo(toolbar.y + toolbar.height, 0);
    expect(bar.y + bar.height).toBeCloseTo(1080 - band, 0);
    expect(bar.x).toBe(place.left + place.width - 4 - 16);
    expect(await page.locator('.kb-wsb').getAttribute('aria-hidden')).toBe('true');
  });

  test('the wheel with the pointer over the desktop scrolls the page', async ({ page }) => {
    await openThread(page);
    await page.mouse.move(40, 500);
    await page.mouse.wheel(0, 600);
    await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
  });
});

test.describe('no drawn scrollbar when maximized', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test('the bar is not in the page', async ({ page }) => {
    await openThread(page);
    await expect(page.locator('.kb-wsb')).toHaveCount(0);
  });
});

/*
 * The desktop (the board-window design, section 4; engine/ui/frame/Desktop.tsx): the glass's haze behind the window, drawn only while
 * windowed. Inside the window the frame's own ground lies over it; outside, it shows.
 */
/** The color of the one pixel at (x, y) of the screen, as "r,g,b". */
async function pixel(page: Page, x: number, y: number): Promise<string> {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  return page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;
    ctx.drawImage(bmp, 0, 0);
    return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)].join(',');
  }, png.toString('base64'));
}
/** A color as the page resolves it ("rgb(r, g, b)" to "r,g,b"), through an element it styles. */
const resolved = (page: Page, css: string) => page.evaluate((c) => {
  const el = document.createElement('div');
  el.style.background = c;
  document.body.append(el);
  const rgb = getComputedStyle(el).backgroundColor.match(/[\d.]+/gu)!.slice(0, 3).map((n) => String(Math.round(+n)));
  el.remove();
  return rgb.join(',');
}, css);
const hazeDrawn = (page: Page) => page.locator('.kb-desktop .kb-smoke-layer, .kb-desktop .kb-smoke-motion').count();

test.describe('the desktop, windowed at 1920 by 1080', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('the haze is drawn on the desktop outside the window, and the window\'s ground covers it inside', async ({ page }) => {
    await page.goto('/b/general');
    await expect(page.locator('.kb-desktop')).toHaveCount(1);
    expect(await page.locator('.kb-desktop').getAttribute('aria-hidden')).toBe('true');
    await expect.poll(() => hazeDrawn(page), { timeout: 15_000 }).toBeGreaterThan(0);
    const place = windowPlace(1920, null);
    const ground = await resolved(page, 'var(--kb-glass-ground)');
    const pageBg = await resolved(page, 'var(--kb-page-bg)');
    /* Outside the window the haze shows over the ground; inside, in the window's gutter, the page's ground is all there is. */
    const outside = async () => {
      const seen: string[] = [];
      for (let y = 40; y < 880; y += 60) for (const x of [60, 1860]) seen.push(await pixel(page, x, y));
      return seen;
    };
    await expect.poll(async () => (await outside()).some((c) => c !== ground), { message: 'the haze tints the desktop' }).toBe(true);
    expect((await outside()).every((c) => c !== pageBg), 'the window\'s ground is not on the desktop').toBe(true);
    for (const y of [300, 500, 700]) expect(await pixel(page, place.left + 4 + 6, y), `inside the window at ${y}`).toBe(pageBg);
  });

  test('with Smoke Off no haze layer is drawn and the plain ground shows', async ({ page }) => {
    await page.goto('/b/general');
    await expect.poll(() => hazeDrawn(page), { timeout: 15_000 }).toBeGreaterThan(0);
    await page.evaluate(() => document.documentElement.setAttribute('data-kb-smoke-level', 'off'));
    await expect.poll(() => hazeDrawn(page)).toBe(0);
    expect(await pixel(page, 100, 500)).toBe(await resolved(page, 'var(--kb-glass-ground)'));
  });

  test('with a modal open the desktop\'s haze is held: its layers and loop are hidden', async ({ page }) => {
    await page.goto('/b/general');
    await expect.poll(() => hazeDrawn(page), { timeout: 15_000 }).toBeGreaterThan(0);
    await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
    await page.locator('#post-3').getByRole('button', { name: 'React' }).click();
    await expect(page.getByRole('dialog', { name: /^React to / })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-kb-smoke-held', '');
    const shown = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.kb-desktop .kb-smoke-layers, .kb-desktop .kb-smoke-calm, .kb-desktop .kb-smoke-motion')]
      .filter((el) => getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none').map((el) => el.className));
    expect(shown, 'desktop haze elements still shown').toEqual([]);
  });
});

test.describe('no desktop when maximized', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test('there is no .kb-desktop in the page', async ({ page }) => {
    await page.goto('/b/general');
    await expect(page.locator('.kb-frame')).toBeVisible();
    await expect(page.locator('.kb-desktop')).toHaveCount(0);
  });
});

/* The hype camera's plane takes the window's ground (Camera.tsx `turnBoard`: the frame's `::before`, not its own transparent background). */
for (const width of [1280, 1920]) {
  test(`the hype camera's plane wears the frame's ground, ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/?fixture=boards&story=boards-hype-stage--main');
    await expect.poll(() => page.evaluate(() => (window as unknown as { __kbStage?: unknown }).__kbStage !== undefined)).toBe(true);
    await expect(page.locator('.kb-frame')).toBeVisible();
    await page.evaluate(() => { (window as unknown as { __kbStage: { camera: { turn(t: object): void } } }).__kbStage.camera.turn({ rz: 1 }); });
    const read = await page.evaluate(() => {
      const plane = getComputedStyle(document.getElementById('kb-plane')!);
      const ground = getComputedStyle(document.querySelector('.kb-frame')!, '::before');
      const probe = document.createElement('i');
      probe.style.background = 'var(--kb-glass-ground)';
      document.body.append(probe);
      const glass = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return { plane: [plane.backgroundColor, plane.backgroundImage], ground: [ground.backgroundColor, ground.backgroundImage], glass };
    });
    expect(read.plane).toEqual(read.ground);
    if (width === 1920) expect(read.plane[0]).not.toBe(read.glass);
  });
}

/*
 * The Lens beside the window (the board-window design, section 6; glass/Float.tsx): docked, the Lens stands on the desktop 16px from the
 * window's right edge and the window slides left only as far as it must. Every place is `windowPlace`'s.
 */
const LENS_STORY = '/?fixture=boards&story=boards-01-lens--five-kinds';
for (const width of [2560, 1920, 1600]) {
  test.describe(`the Lens docked, ${width} by 1000`, () => {
    test.use({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });

    test('the window is where windowPlace says, the Lens is 16px beside it and on the screen, the post is whole, and closing puts the window back', async ({ page }) => {
      await page.goto(LENS_STORY);
      const lens = page.getByRole('dialog', { name: 'Cards on this post' });
      await expect(lens).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('html')).toHaveAttribute('data-kb-float', 'dock');
      /* The dock is as wide as the Float says for this screen, and that is what the page measures. */
      expect(await page.evaluate(() => document.querySelector('.kb-float-box')!.getBoundingClientRect().width)).toBe(dockWidth(width));
      const place = windowPlace(width, dockWidth(width));
      expect(place.windowed).toBe(true);
      const moved = windowPlace(width, null).left !== place.left || windowPlace(width, null).width !== place.width;
      if (width === 2560) expect(moved, 'at 2560 nothing moves').toBe(false);
      else expect(moved, 'the window moves for the dock').toBe(true);
      /* The window's frame, its two bars and the drawn scrollbar stand in its place (the Lens places itself a frame after the page narrows). */
      await expect.poll(async () => (await box(page, '.kb-frame')).x).toBe(place.left);
      expect((await box(page, '.kb-frame')).width).toBe(place.width);
      for (const selector of ['.kb-titlebar', '.kb-tb']) {
        const b = await box(page, selector);
        expect(b.x, `${selector} left`).toBe(place.left + 4);
        expect(b.width, `${selector} width`).toBe(place.width - 8);
      }
      const bar = await box(page, '.kb-wsb');
      expect(bar.x, 'the scrollbar').toBe(place.left + place.width - 4 - 16);
      /* The Lens: 16px from the window's right edge, and wholly on the screen. */
      const l = await box(page, '.kb-float-box');
      expect(l.x - (place.left + place.width), 'the Lens is 16px from the window').toBe(16);
      expect(l.x + l.width, 'the Lens is on the screen').toBeLessThanOrEqual(width - 16 + 0.5);
      /* The post it is open on lies whole beside it, inside the window. */
      const post = await box(page, '#post-41');
      expect(post.x + post.width).toBeLessThanOrEqual(l.x);
      expect(post.x).toBeGreaterThanOrEqual(place.left);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      /* Closing the Lens puts the window back. */
      await page.keyboard.press('Escape');
      await expect(lens).toHaveCount(0);
      const back = windowPlace(width, null);
      await expect.poll(async () => (await box(page, '.kb-frame')).x).toBe(back.left);
      expect((await box(page, '.kb-frame')).width).toBe(back.width);
      expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--kb-window-left'))).toBe('');
    });
  });
}

/*
 * The new-posts bar is drawn in the frame's glass host, outside the page, and stands in the window's place whether the Lens is docked beside it or not.
 * The thread is the long one at its last page with a card on post 163 (whose mark opens the Lens) and a post written while the reader was in the glass,
 * so the bar is there when the reader comes back (the same way e2e/focus.spec.ts holds a new post behind it).
 */
async function openWaitingThread(page: Page): Promise<void> {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'The long one', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Pages, top' }).getByRole('link', { name: 'Page 9' }).click();
  await expect(page.locator('#post-170')).toBeAttached();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('region', { name: 'Game HUD' }).getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  await expect(page.locator('.kb-world')).toHaveCount(1);
  await page.evaluate(async () => {
    const { __kbFake: fake, __kbDemo: demo } = globalThis as unknown as E2eWindow;
    const [on] = await fake.acts(demo.longThread, 163, 163);
    fake.seed.card(demo.characters.spritey, on!.id, 'heads-will-roll', { layer: 1, live: true, config: {}, message: '' });
    fake.seed.post(demo.longThread, demo.characters.spritey, 'Post 171, written while you were away.');
  });
  await page.getByRole('link', { name: 'Back to the board' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
  await expect(page.locator('.kb-new-bar')).toHaveCount(1);
}

for (const [width, docked] of [[2560, true], [1920, true], [1600, true], [1920, false]] as const) {
  test.describe(`the new-posts bar, ${width} by 1000, ${docked ? 'with the Lens docked' : 'windowed'}`, () => {
    test.use({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });

    test('its box is the window\'s place, exactly', async ({ page }) => {
      await openWaitingThread(page);
      if (docked) {
        await page.locator('#post-163 .kb-mark[data-kb-card="heads-will-roll"]:not(.kb-ghost-mark)').click();
        await expect(page.getByRole('dialog', { name: 'Cards on this post' })).toBeVisible({ timeout: 15_000 });
        await expect(page.locator('html')).toHaveAttribute('data-kb-float', 'dock');
      }
      const place = windowPlace(width, docked ? dockWidth(width) : null);
      await expect.poll(async () => (await box(page, '.kb-frame')).x).toBe(place.left);
      await expect(page.locator('.kb-new-bar')).toHaveCount(1);
      const n = await box(page, '.kb-new-bar');
      expect(n.x, 'the new-posts bar\'s left').toBe(place.left);
      expect(n.width, 'the new-posts bar\'s width').toBe(place.width);
    });
  });
}
