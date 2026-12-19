import { expect, test, type Page } from '@playwright/test';

/**
 * Fan Site's banner toy in a browser (docs/plans/2026-12-07-fan-site-banner-plan.md, Task 5). Fan Site is picked in Settings' theme picker
 * (the story `Boards/19 Theme picker`, which applies a theme as Settings does), which gives the address of the theme's own built stylesheet;
 * the index (board 01, the frame with its banner) is then opened with that stylesheet and the theme marked on the root, as the app applies a
 * theme. The page's seed is pinned, so the level is the same each run.
 */
const PICKER = '/?fixture=boards&story=boards-19-theme-picker--picker';
const INDEX = '/?fixture=boards&story=boards-01-index--index&seed=toy-1';

async function fanSite(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(PICKER);
  /* The tile takes the press, as a pointer reaches it: its name plate's reach lies over the radio (ThemePicker.tsx). */
  const fan = page.getByRole('radio', { name: /Fan Site/u });
  await page.locator('label', { has: fan }).click();
  await expect(fan).toBeChecked();
  const href = await page.waitForFunction(() => [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].find((l) => /fan-site/u.test(l.href))?.href).then((h) => h.jsonValue() as Promise<string>);
  await page.goto(INDEX);
  await expect(page.locator('.kb-banner')).toBeVisible();
  await page.evaluate((h) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = h;
    document.head.append(link);
    document.documentElement.setAttribute('data-kb-theme', 'fan-site');
  }, href);
}
const mushroom = (page: Page) => page.getByRole('button', { name: 'Mushroom' });
const box = async (page: Page) => (await mushroom(page).boundingBox())!;

for (const [name, size] of [['desk', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  test.describe(name, () => {
    test.use({ reducedMotion: 'no-preference' });

    test('the toy draws the level and the mushroom, and the banner draws the scene the theme leaves under it', async ({ page }) => {
      await fanSite(page, size);
      await expect(page.locator('.kb-banner')).toHaveAttribute('data-kb-toy', '');
      await expect(mushroom(page)).toBeVisible();
      await expect(page.locator('.kb-toy-level')).toBeVisible();
      const scene = await page.locator('.kb-banner').evaluate((b) => getComputedStyle(b).getPropertyValue('--kb-banner-scene-now').trim());
      expect(scene).toBe('none');
    });

    test('a press sets it walking: within three seconds it has moved two tiles', async ({ page }) => {
      await fanSite(page, size);
      const before = await box(page);
      await mushroom(page).click();
      await expect.poll(async () => Math.abs((await box(page)).x - before.x), { timeout: 3000 }).toBeGreaterThan(32);
    });

    test('Tab from the last control before it (the banner\'s search where it shows, else the toolbar\'s) reaches the mushroom, and Enter on it sets it walking, so a keyboard finds it too', async ({ page }) => {
      await fanSite(page, size);
      /* The last control drawn before the toy: the search box's button on a desk; on a phone, where the search is not drawn and the index's name is
         text (Frame.tsx), the last of the toolbar's above the banner. */
      await page.locator('.kb-banner').evaluate((banner) => {
        const toy = banner.querySelector('.kb-banner-toy')!;
        const all = [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')];
        all.filter((e) => e.checkVisibility() && (e.compareDocumentPosition(toy) & Node.DOCUMENT_POSITION_FOLLOWING) && !toy.contains(e)).at(-1)!.focus();
      });
      await page.keyboard.press('Tab');
      await expect(mushroom(page)).toBeFocused();
      const before = await box(page);
      await page.keyboard.press('Enter');
      await expect.poll(async () => Math.abs((await box(page)).x - before.x), { timeout: 3000 }).toBeGreaterThan(32);
    });

    test('off the ground the mushroom takes a press (its one turn) only clear of the banner\'s content, so it never catches one meant for what it passes over', async ({ page }) => {
      await fanSite(page, size);
      const search = (await page.locator('.kb-banner-side').boundingBox())!;
      /* Where the first run of touching floating blocks it meets begins: the left edge of the rightmost run, left of the mushroom. */
      const gate = await page.evaluate((right) => {
        const floats = [...document.querySelectorAll('.kb-toy-float')].map((f) => f.getBoundingClientRect()).filter((r) => r.right <= right).sort((p, q) => q.x - p.x);
        let left = floats[0]!.x;
        for (const r of floats) { if (r.right >= left - 1) left = Math.min(left, r.x); else break; }
        return left;
      }, (await box(page)).x + (await box(page)).width);
      await mushroom(page).click();
      /* Past the floating blocks by the start, so the jump rises clear. The toy walks in real time (a frame's dt, capped), so how far it has come in a
         fixed 2 s depends on the page's frame rate, which the glass's compositing lowers; the test waits for where it is, not for how long it has walked: the
         mushroom's right edge left of the left edge of the first run of touching floating blocks it meets. */
      await expect.poll(async () => (await box(page)).x + (await box(page)).width).toBeLessThanOrEqual(gate);
      await mushroom(page).click({ force: true });
      const rest = (await box(page)).y;
      const samples: { up: number; over: boolean; events: string }[] = [];
      for (let i = 0; i < 120; i++) {
        /* Its place and whether it takes a press, read in one go: it moves between two reads, and in the air it now takes one where it is clear. */
        const { b, events } = await mushroom(page).evaluate((m) => {
          const r = m.getBoundingClientRect();
          return { b: { x: r.x, y: r.y, width: r.width, height: r.height }, events: getComputedStyle(m).pointerEvents };
        });
        /* On a phone the search is not drawn and its box is empty (no height): nothing there to catch a press, and the toy keeps clear of no empty box. */
        const over = search.width > 0 && search.height > 0
          && b.x < search.x + search.width && search.x < b.x + b.width && b.y < search.y + search.height && search.y < b.y + b.height;
        samples.push({ up: rest - b.y, over, events });
        await page.waitForTimeout(8);
      }
      const aloft = samples.filter((s) => s.up > 16);
      expect(aloft.length, 'it rose').toBeGreaterThan(0);
      /* In the air it has its turn (docs/plans/2026-12-19-mushroom-charge-design.md, section 3): pressable where it is clear of the content. */
      expect(aloft.some((s) => !s.over && s.events === 'auto'), 'clear of the content, in the air, it takes its turn').toBe(true);
      for (const s of samples.filter((x) => x.over && x.up > 0)) expect(s.events, 'over the search box, in the air').toBe('none');
    });
  });
}

/** Walks the first mushroom and jumps it under the first lit ? block it passes beneath; true once it has. */
async function bumpQuestion(page: Page): Promise<boolean> {
  await mushroom(page).first().click();
  for (let i = 0; i < 400; i++) {
    const under = await page.evaluate(() => {
      const m = document.querySelector('.kb-toy-mushroom')!.getBoundingClientRect();
      const mid = m.x + m.width / 2;
      return [...document.querySelectorAll<HTMLImageElement>('.kb-toy-float:not([data-kb-spent])')]
        .some((f) => /ffd21a/iu.test(decodeURIComponent(f.src)) && mid > f.getBoundingClientRect().x + 2 && mid < f.getBoundingClientRect().right - 2);
    });
    if (under) { await mushroom(page).first().click({ force: true }); return true; }
    await page.waitForTimeout(10);
  }
  return false;
}
/** The boxes of the banner's own content: every child of the banner but the toy's layer, with a size. */
const content = (page: Page) => page.locator('.kb-banner').evaluate((b) => [...b.children].filter((c) => !c.classList.contains('kb-banner-toy'))
  .map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0).map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })));
type Box = { x: number; y: number; width: number; height: number };
const meets = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const [name, size] of [['desk', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  test.describe(`${name}, blocks and coins (design, section 11)`, () => {
    test.use({ reducedMotion: 'no-preference' });

    test('a ? block bumped from below goes dim and a second mushroom rises out of it; no mushroom takes a press over the banner\'s content', async ({ page }) => {
      await fanSite(page, size);
      expect(await bumpQuestion(page), 'it passed under a ? block').toBe(true);
      await expect(mushroom(page)).toHaveCount(2);
      await expect(page.locator('.kb-toy-float[data-kb-spent]')).toHaveCount(1);
      const boxes = await content(page);
      for (let i = 0; i < 120; i++) {
        const all = await page.locator('.kb-toy-mushroom').evaluateAll((ms) => ms.map((m) => {
          const r = m.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height, events: getComputedStyle(m).pointerEvents };
        }));
        for (const m of all) if (boxes.some((b) => meets(m, b))) expect(m.events, 'over the banner\'s content').toBe('none');
        await page.waitForTimeout(16);
      }
    });

    test('the first coin is on the banner from the start, before any press, over none of the banner\'s content (design, section 16)', async ({ page }) => {
      await fanSite(page, size);
      await expect(page.locator('.kb-toy-coin')).toHaveCount(1);
      const coin = (await page.locator('.kb-toy-coin').boundingBox())!;
      for (const b of await content(page)) expect(meets(coin, b), 'the coin clear of the banner\'s content').toBe(false);
    });

    test('the coin counter\'s corner (design, section 14) is clear of the banner\'s content, and its white reads at 4.5:1 or more on the sky behind it', async ({ page }) => {
      await fanSite(page, size);
      const counter = (await page.locator('.kb-toy-count').boundingBox())!;
      const banner = (await page.locator('.kb-banner').boundingBox())!;
      expect(counter.width, 'its box is drawn while empty, so its corner is known').toBeGreaterThan(0);
      expect(counter.x + counter.width, 'in the right-hand corner').toBeGreaterThan(banner.x + banner.width - 24);
      expect(counter.y, 'at the top').toBeLessThan(banner.y + 24);
      for (const b of await content(page)) expect(meets(counter, b), `the counter clear of ${JSON.stringify(b)}`).toBe(false);
      /* The sky behind it, as drawn (a glow, the hills, the gradient): its corner shot with the counter hidden, its lightest pixel taken. */
      const ink = await page.locator('.kb-toy-count').evaluate((e) => getComputedStyle(e).color);
      await page.locator('.kb-toy-count').evaluate((e) => { e.style.visibility = 'hidden'; });
      const shot = (await page.screenshot({ clip: counter, animations: 'disabled' })).toString('base64');
      const lightest = await page.evaluate(async (png) => {
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d')!;
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        const lin = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
        let most = 0;
        for (let k = 0; k < d.length; k += 4) most = Math.max(most, 0.2126 * lin(d[k]!) + 0.7152 * lin(d[k + 1]!) + 0.0722 * lin(d[k + 2]!));
        return most;
      }, shot);
      const [r, g, b] = (ink.match(/\d+/gu) ?? []).map(Number);
      const lin = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
      const lum = 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!);
      expect(lum, 'the ink is the lighter').toBeGreaterThan(lightest);
      expect((lum + 0.05) / (lightest + 0.05), `${ink} on the sky's lightest pixel behind it`).toBeGreaterThanOrEqual(4.5);
    });
  });
}

for (const [name, size] of [['desk', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  test.describe(`${name}, with motion reduced`, () => {
    test.use({ reducedMotion: 'reduce' });
    test('no toy is mounted, and the theme\'s still scene is drawn', async ({ page }) => {
      await fanSite(page, size);
      await page.waitForTimeout(500);
      await expect(mushroom(page)).toHaveCount(0);
      await expect(page.locator('.kb-banner')).not.toHaveAttribute('data-kb-toy', '');
      const scene = await page.locator('.kb-banner').evaluate((b) => getComputedStyle(b).getPropertyValue('--kb-banner-scene-now').trim());
      expect(scene).toMatch(/^url\("data:image\/svg\+xml,/u);
    });
  });
}

/**
 * Holding, many at once, and no stray highlight (design, section 18; the plan's Task 16). A press holds a mushroom where it stands from the
 * moment it goes down; let go within TAP_MS it is a press, held longer it only resumes. Fingers hold and let go together, on the same step.
 */
const waitPressable = (page: Page) => expect.poll(() => mushroom(page).first().evaluate((m) => getComputedStyle(m).pointerEvents), { timeout: 5000 }).toBe('auto');
const centerOf = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

test.describe('desk, holding a mushroom and the stray highlight (design, section 18)', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('held down on a walking mushroom for a second it stays where it is; let go, it walks on with its foot on the ground, not jumping', async ({ page }) => {
    await fanSite(page, { width: 1440, height: 900 });
    await mushroom(page).click();
    await waitPressable(page);
    await page.waitForTimeout(300);
    await waitPressable(page);
    const there = centerOf(await box(page));
    await page.mouse.move(there.x, there.y);
    await page.mouse.down();
    expect(await mushroom(page).evaluate((m) => getComputedStyle(m).pointerEvents), 'it took the press').toBe('auto');
    const held = await box(page);
    await page.waitForTimeout(1000);
    const still = await box(page);
    expect(still.x, 'it has not moved along').toBeCloseTo(held.x, 0);
    expect(still.y, 'it has not moved up or down').toBeCloseTo(held.y, 0);
    await page.mouse.up();
    const samples: Box[] = [];
    for (let i = 0; i < 40; i++) {
      samples.push(await box(page));
      await page.waitForTimeout(15);
    }
    expect(Math.abs(samples.at(-1)!.x - still.x), 'it walks on').toBeGreaterThan(4);
    for (const s of samples) expect(s.y, 'its foot stays on the ground').toBeCloseTo(still.y, 0);
  });

  test('a triple click that starts on the mushroom and lands beside it selects nothing', async ({ page }) => {
    await fanSite(page, { width: 1440, height: 900 });
    /* A point on the tagline, inside the toy's layer, where a double or triple click would select its words if nothing stopped it. */
    const text = await page.locator('.kb-tagline').boundingBox();
    const layer = (await page.locator('.kb-banner-toy').boundingBox())!;
    const over = { x: text!.x + Math.min(text!.width / 2, 40), y: text!.y + text!.height / 2 };
    expect(over.x > layer.x && over.x < layer.x + layer.width && over.y > layer.y && over.y < layer.y + layer.height, 'inside the toy\'s layer').toBe(true);
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.kb-tagline') !== null, over), 'over the tagline\'s text').toBe(true);

    /* The control, so the point proves something: a double click there, with no mushroom pressed, selects a word. */
    await page.mouse.click(over.x, over.y, { clickCount: 2 });
    expect((await page.evaluate(() => getSelection()!.toString())).trim(), 'a double click on the tagline selects a word').not.toBe('');
    await page.mouse.click(over.x, over.y);
    await expect.poll(() => page.evaluate(() => getSelection()!.toString())).toBe('');

    /* The mushroom click and the clicks beside it all land inside MULTI_CLICK_MS (800ms), where the guard holds. */
    const there = centerOf(await box(page));
    const started = Date.now();
    await page.mouse.click(there.x, there.y);
    await page.mouse.click(over.x, over.y, { clickCount: 2 });
    expect(await page.evaluate(() => getSelection()!.toString()), 'after the mushroom, a double click selects nothing').toBe('');
    await page.mouse.click(over.x, over.y, { clickCount: 3 });
    expect(await page.evaluate(() => getSelection()!.toString()), 'after the mushroom, a triple click selects nothing').toBe('');
    expect(Date.now() - started, 'the clicks landed inside MULTI_CLICK_MS (800ms)').toBeLessThan(800);
  });
});

test.describe('desk, the focus ring after a mouse press (design, section 20)', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('a mouse press focuses the mushroom with no focus ring; Tab to it shows one', async ({ page }) => {
    await fanSite(page, { width: 1440, height: 900 });
    const m = mushroom(page).first();
    await m.click();
    await expect(m, 'a press focuses it, so a key can follow').toBeFocused();
    expect(await m.evaluate((el) => el.matches(':focus-visible')), 'no ring after a mouse press').toBe(false);
    expect(await m.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(m).toBeFocused();
    expect(await m.evaluate((el) => el.matches(':focus-visible')), 'a ring once a key moves focus to it').toBe(true);
  });
});

test.describe('desk, no stray highlight without a mushroom (design, section 18)', () => {
  test.use({ reducedMotion: 'no-preference' });

  /* The name is a link (a double click on it follows the link and selects nothing, with or without the toy), so the words that select are the tagline's. */
  test('a double click on the banner\'s tagline, more than the guard\'s window after a mushroom press, still selects a word', async ({ page }) => {
    await fanSite(page, { width: 1440, height: 900 });
    /* A mushroom pressed, then left for longer than MULTI_CLICK_MS (800ms): the guard has run out, so the double click selects as ever. */
    await mushroom(page).click();
    await page.waitForTimeout(900);
    await page.locator('.kb-tagline').dblclick();
    expect((await page.evaluate(() => getSelection()!.toString())).trim(), 'a double click on the tagline selects a word').not.toBe('');
  });
});

test.describe('phone, fingers on mushrooms (design, section 18)', () => {
  test.use({ reducedMotion: 'no-preference', hasTouch: true });

  const touch = (page: Page) => page.context().newCDPSession(page);

  test('two fingers down on two mushrooms and lifted in one event jump both on the same frame', async ({ page }) => {
    await fanSite(page, { width: 390, height: 844 });
    expect(await bumpQuestion(page), 'it passed under a ? block').toBe(true);
    await expect(mushroom(page)).toHaveCount(2);
    /* Both out on the ground, walking, apart, and taking a press. */
    const both = () => page.locator('.kb-toy-mushroom').evaluateAll((ms) => ms.map((m) => {
      const r = m.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height, events: getComputedStyle(m).pointerEvents };
    }));
    let pair: Awaited<ReturnType<typeof both>> = [];
    await expect.poll(async () => {
      pair = await both();
      return pair.length === 2 && pair.every((m) => m.events === 'auto') && Math.abs(pair[0]!.y - pair[1]!.y) < 0.5 && !meets(pair[0]!, pair[1]!);
    }, { timeout: 10_000, intervals: [30] }).toBe(true);
    const cdp = await touch(page);
    const points = pair.map((m, id) => ({ x: Math.round(centerOf(m).x), y: Math.round(centerOf(m).y), id }));
    /* Both mushrooms' y, every animation frame, from before the fingers go down. */
    await page.evaluate(() => {
      const w = window as unknown as { __ys: number[][]; __xs: { t: number; x: number[] }[]; __on: boolean; __down: number; __up: number };
      w.__ys = [];
      w.__xs = [];
      w.__down = Infinity;
      w.__up = Infinity;
      w.__on = true;
      /* When the fingers went down and came up, on the page's own clock, so no read is needed between the two events. */
      document.addEventListener('pointerdown', () => { w.__down = Math.min(w.__down, performance.now()); }, true);
      document.addEventListener('pointerup', () => { w.__up = Math.min(w.__up, performance.now()); }, true);
      const tick = (t: number) => {
        const rects = [...document.querySelectorAll('.kb-toy-mushroom')].map((m) => m.getBoundingClientRect());
        w.__ys.push(rects.map((r) => r.y));
        w.__xs.push({ t, x: rects.map((r) => r.x) });
        if (w.__on) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.waitForFunction(() => (window as unknown as { __ys: number[][] }).__ys.length > 2);
    /* The fingers are down for under TAP_MS (200ms), so letting go is a press. */
    const sent = Date.now();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
    await page.waitForTimeout(60);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const heldFor = Date.now() - sent;
    expect(heldFor, 'the fingers were down for less than TAP_MS (200ms), so the release is a press').toBeLessThan(200);
    await page.waitForTimeout(400);
    const { ys, xs, down, up } = await page.evaluate(() => {
      const w = window as unknown as { __ys: number[][]; __xs: { t: number; x: number[] }[]; __on: boolean; __down: number; __up: number };
      w.__on = false;
      return { ys: w.__ys, xs: w.__xs, down: w.__down, up: w.__up };
    });
    /* While the fingers were down, from the first frame after they went down to the last before they came up, neither mushroom moved along. */
    const during = xs.filter((f) => f.t > down && f.t < up);
    expect(during.length, 'frames were drawn while the fingers were down').toBeGreaterThan(1);
    for (const f of during) for (let i = 0; i < 2; i++) expect(f.x[i], `mushroom ${i} held still while the fingers were down`).toBeCloseTo(during[0]!.x[i]!, 1);
    const rest = ys[0]!;
    const risen = ys.findIndex((f) => f.some((y, i) => y < rest[i]! - 1));
    expect(risen, 'they rose').toBeGreaterThan(-1);
    for (const f of ys.slice(risen, risen + 12)) {
      expect(f[0]! - rest[0]!, 'both mushrooms are at the same height on every frame').toBeCloseTo(f[1]! - rest[1]!, 3);
    }
    expect(ys[risen]![0]! < rest[0]! - 1 && ys[risen]![1]! < rest[1]! - 1, 'both have left the ground on the first frame either has').toBe(true);
  });

  test('a touch held on the mushroom does not scroll the page, while one that starts elsewhere on the banner does', async ({ page }) => {
    await fanSite(page, { width: 390, height: 844 });
    await page.evaluate(() => {
      const spacer = document.createElement('div');
      spacer.style.cssText = 'height:3000px;width:1px';
      document.body.append(spacer);
    });
    expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 500), 'the page can scroll').toBe(true);
    await mushroom(page).click();
    await waitPressable(page);
    const cdp = await touch(page);
    const drag = async (from: { x: number; y: number }) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(from.x), y: Math.round(from.y) }] });
      for (let i = 1; i <= 10; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(from.x), y: Math.round(from.y) - i * 12 }] });
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(300);
    };
    /* A point on the banner clear of its content and of the mushroom, for the control. */
    const elsewhere = await page.evaluate(() => {
      const b = document.querySelector('.kb-banner')!.getBoundingClientRect();
      const m = document.querySelector('.kb-toy-mushroom')!.getBoundingClientRect();
      return { x: b.right - 8, y: m.top > b.top + 40 ? b.top + 20 : b.bottom - 4 };
    });
    await drag(elsewhere);
    await expect.poll(() => page.evaluate(() => scrollY), { message: 'a touch that starts elsewhere on the banner scrolls' }).toBeGreaterThan(20);
    await page.evaluate(() => scrollTo(0, 0));
    await waitPressable(page);
    const m = await box(page);
    await drag({ x: m.x + m.width / 2, y: m.y + m.height / 2 });
    expect(await page.evaluate(() => scrollY), 'a touch held on the mushroom does not').toBe(0);
  });
});
