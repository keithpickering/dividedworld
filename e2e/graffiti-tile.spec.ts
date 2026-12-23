import { devices, expect, test, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';
import type { Demo } from '../web/src/demo.ts';

/**
 * Where Graffiti's Draw tile stands (issue #2461): off every word of the post and off every reaction, at any width and any length of post. It stands at the
 * right of the body's foot: level with "+ React" where the row leaves it room, in the body's own corner where there is no row (an ORIGIN box, a player's own post with
 * no reactions), and on a line of its own under the words only where nowhere at the foot is clear. In a real browser, against the fake data, under the site's own content security policy.
 *
 * The posts are the demo thread's: #3 is Spritey's, another player's, so its row holds "+ React"; #2 is the reader's own Pipewrench's, whose row is not drawn while
 * it holds no reaction.
 */
type E2eWindow = typeof globalThis & { readonly __kbFake: Fake; readonly __kbDemo: Demo; __kbWall?: Promise<string> };

const THREAD = 'Who keeps reacting with a thumbs up?';
const SPUN = 'About that wall';
/** Words with no break in them wider than a phone, so the lines run the full width and reach the right edge at every size. */
const LONG = Array.from({ length: 260 }, (_, i) => ['paint', 'over', 'every', 'single', 'word', 'of', 'it'][i % 7]).join(' ');
const EVERY = ['laughing', 'fire', 'hundred-points', 'heart', 'cursing', 'tomato', 'vomiting', 'red-flag', 'thumbs-up', 'folded-hands', 'light-bulb', 'salute', 'facepalm', 'thumbs-down', 'yawn', 'eye-roll'];

interface World {
  /** The demo's #2 or #3, or #5: a post written long from the start, so it has no "Last edited" line, whose last line reaches the right edge. */
  readonly post: 2 | 3 | 5;
  /** Whose #5 is: the reader's own Pipewrench's (no "+ React"), or Spritey's. */
  readonly own?: boolean;
  /** The post's words, or the demo's own one line. */
  readonly body?: string;
  /** How many of the kinds have been left on it, ten of each. */
  readonly kinds?: number;
  /** Whether the post wears a wall (true unless told). */
  readonly wall?: boolean;
  readonly whoops?: boolean;
  /** Another card played on the post, whose effect wraps the wall's. */
  readonly under?: 'laugh-track' | 'stick-around';
  /** Spins a thread from the post, which draws it in an ORIGIN box. */
  readonly spun?: boolean;
}

async function open(page: Page, w: World): Promise<void> {
  await page.addInitScript(([w, long, every, spun]) => {
    let demo: unknown;
    Object.defineProperty(globalThis, '__kbDemo', {
      configurable: true,
      get: () => demo,
      set(v: Demo) {
        demo = v;
        const g = globalThis as E2eWindow;
        for (const card of ['graffiti', 'whoops', 'stick-around']) void g.__kbFake.closeCue(card);
        g.__kbWall = (async () => {
          const fake = g.__kbFake;
          if (w.post === 5) fake.seed.post(v.thread, w.own ? v.characters.pipewrench : v.characters.spritey, `[right]${long}[/right]`);
          const target = (await fake.acts(v.thread, 1, 5)).find((a) => a.seq === w.post)!;
          if (w.body) fake.seed.edit(target.id, target.character!, w.body === 'long' ? long : w.body);
          fake.seed.tally(target.id, Object.fromEntries(every.slice(0, w.kinds ?? 0).map((k) => [k, 10])));
          if (w.wall !== false) {
            const play = fake.seed.card(v.characters.hooligan, target.id, 'graffiti', { layer: 1 });
            const points = Array.from({ length: 25 }, (_, i) => [Math.round((i / 24 - 0.5) * 5000) / 100, Math.round(Math.sin(i / 4) * 200) / 100]);
            const drawn = await fake.draw(play, v.characters.hooligan, { box: { w: 60, h: 20 }, groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: [{ can: 'red', cap: 'fat', points }] }] });
            if (!drawn.ok) throw new Error(drawn.error);
          }
          if (w.whoops) fake.seed.card(v.characters.hooligan, target.id, 'whoops', { layer: 2 });
          if (w.under) fake.seed.card(v.characters.hooligan, target.id, w.under, { layer: 2 });
          if (w.spun) {
            const made = await fake.spin(target.id, v.characters.hooligan, spun, 'Look at the state of it.');
            if (!made.ok) throw new Error(made.error);
          }
          return target.id;
        })();
      },
    });
  }, [w, LONG, EVERY, SPUN] as const);
  await page.goto('/b/general');
  await page.evaluate(() => (globalThis as E2eWindow).__kbWall);
  const link = page.getByRole('link', { name: w.spun ? SPUN : THREAD, exact: true });
  /* The board was read as the page came up; a thread spun since is on it when it is next read. */
  if (w.spun) { await page.getByRole('link', { name: THREAD, exact: true }).click(); await expect(page.locator('#post-1')).toBeVisible(); await page.getByRole('link', { name: 'General', exact: true }).first().click(); }
  await link.click();
  await expect(page.locator(AREA(w))).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.locator(AREA(w)).scrollIntoViewIfNeeded();
}

const AREA = (w: World) => (w.spun ? '#post-1 .kb-origin-area' : `#post-${w.post} .kb-act-main`);
const draw = (page: Page, w: World) => page.locator(AREA(w)).getByRole('button', { name: 'Draw', exact: true });

interface Look { readonly over: string[]; readonly tile: { left: number; top: number; right: number; bottom: number }; readonly area: { left: number; top: number; right: number; bottom: number }; readonly react: { top: number; bottom: number } | null }
/** What the tile lies on: each line of the area's text and each reaction whose box it meets, by name. */
const look = (page: Page, w: World) => page.evaluate((sel): Look => {
  const area = document.querySelector<HTMLElement>(sel)!;
  const tile = area.querySelector<HTMLElement>('.kb-graffiti-draw')!;
  const t = tile.getBoundingClientRect();
  const meets = (r: DOMRect) => r.width > 1 && r.height > 1 && r.left < t.right - 0.5 && r.right > t.left + 0.5 && r.top < t.bottom - 0.5 && r.bottom > t.top + 0.5;
  const over: string[] = [];
  const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent ?? '';
    if (!text.trim() || tile.contains(n) || n.parentElement?.closest('.kb-visually-hidden')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (meets(r)) over.push(text.slice(0, 20));
  }
  for (const r of area.querySelectorAll('.kb-reaction')) if (meets(r.getBoundingClientRect())) over.push(`reaction ${r.textContent}`);
  const box = (r: DOMRect) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  const react = area.querySelector('.kb-react-button');
  return { over, tile: box(t), area: box(area.getBoundingClientRect()), react: react ? box(react.getBoundingClientRect()) : null };
}, AREA(w));

/** Polled, since the tile is placed from a measurement of the row. */
async function clear(page: Page, w: World): Promise<Look> {
  await expect(draw(page, w)).toBeVisible();
  await expect.poll(async () => (await look(page, w)).over, { message: 'the tile lies on no word and no reaction' }).toEqual([]);
  const at = await look(page, w);
  expect(at.tile.bottom - at.tile.top, '44px to press').toBeGreaterThanOrEqual(44);
  expect(at.tile.left, 'inside the body, left').toBeGreaterThanOrEqual(at.area.left);
  expect(at.tile.right, 'inside the body, right').toBeLessThanOrEqual(at.area.right);
  expect(at.tile.bottom, 'inside the body, bottom').toBeLessThanOrEqual(at.area.bottom);
  return at;
}
const ownLine = (page: Page, w: World) => page.locator(`${AREA(w)} [data-kb-own-line]`);
const middle = (r: { top: number; bottom: number }) => (r.top + r.bottom) / 2;
const heightOf = (page: Page, w: World) => page.locator(AREA(w)).evaluate((el) => el.getBoundingClientRect().height);

const { defaultBrowserType: _browser, ...pixel } = devices['Pixel 7'];
for (const [size, use] of [['wide', { viewport: { width: 1280, height: 1100 } }], ['phone', pixel], ['320px', { viewport: { width: 320, height: 640 } }]] as const) {
  test.describe(size, () => {
    test.use({ ...use, reducedMotion: 'reduce' });

    for (const body of [undefined, 'long'] as const) {
      const named = body ? 'a long post' : 'a one-line post';
      test(`${named}: the tile is level with "+ React", at the right, and covers nothing`, async ({ page }) => {
        const w: World = { post: 3, ...(body ? { body } : {}) };
        await open(page, w);
        const at = await clear(page, w);
        expect(Math.abs(middle(at.tile) - middle(at.react!)), 'level with + React').toBeLessThanOrEqual(1);
        expect(at.area.right - at.tile.right, 'at the right').toBeLessThan(24);
      });

      test(`${named} with every reaction on it: the tile covers none of them and no word`, async ({ page }) => {
        const w: World = { post: 3, kinds: 16, ...(body ? { body } : {}) };
        await open(page, w);
        await clear(page, w);
      });

      test(`${named} of the reader's own, with no row under it: the tile covers no word`, async ({ page }) => {
        const w: World = { post: 2, ...(body ? { body } : {}) };
        await open(page, w);
        const at = await clear(page, w);
        expect(at.react).toBeNull();
        if (!body) expect(at.area.bottom - at.tile.bottom, "in the body's foot").toBeLessThan(12);
      });

      test(`${named} in an ORIGIN box: the tile covers no word`, async ({ page }) => {
        const w: World = { post: 3, spun: true, ...(body ? { body } : {}) };
        await open(page, w);
        const at = await clear(page, w);
        expect(at.area.bottom - at.tile.bottom, "in the area's foot").toBeLessThan(12);
      });
    }

    /* Laugh Track's and Stick Around's own elements have no box (`display: contents`), so the words are not where a rect of the area's child says. */
    for (const under of [undefined, 'laugh-track', 'stick-around'] as const) for (const spun of [false, true]) {
      test(`a long post never edited${under ? `, under ${under}` : ''}${spun ? ', in an ORIGIN box' : ", the reader's own"}: the tile covers no word`, async ({ page }) => {
        const w: World = { post: 5, own: !spun, spun, ...(under ? { under } : {}) };
        await open(page, w);
        if (under) await expect(page.locator(`${AREA(w)} ${under === 'laugh-track' ? '.dw-lt' : '.kb-hold-off'} .kb-graffiti`), 'the wall is inside the other card').toBeAttached();
        await clear(page, w);
      });
    }
  });
}

test.describe('the body', () => {
  test.use({ viewport: { width: 1280, height: 1100 }, reducedMotion: 'reduce' });

  test('a long post whose row has room for the tile is no taller with a wall than without one', async ({ page, context }) => {
    const heights: number[] = [];
    for (const [w, at] of [[{ post: 3, body: 'long', wall: false }, await context.newPage()], [{ post: 3, body: 'long' }, page]] as const) {
      await open(at, w);
      if (!('wall' in w)) await clear(at, w);
      heights.push(await heightOf(at, w));
    }
    expect(heights[1]).toBeCloseTo(heights[0]!, 0);
  });

  test('opening draw mode and leaving it does not change the size of a body whose tile has a line of its own, and focus comes back to the tile', async ({ page }) => {
    const w: World = { post: 2, body: 'long' };
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, w);
    await clear(page, w);
    await expect(ownLine(page, w), 'nowhere at the foot is clear').toBeAttached();
    const before = await heightOf(page, w);
    await draw(page, w).focus();
    await page.keyboard.press('Enter');
    const dock = page.getByRole('group', { name: 'Graffiti tools' });
    await expect(dock).toBeVisible();
    expect(await heightOf(page, w)).toBeCloseTo(before, 0);
    await dock.getByRole('button', { name: 'Cancel' }).click();
    await expect(dock).toBeHidden();
    await expect(draw(page, w)).toBeFocused();
    expect(await heightOf(page, w)).toBeCloseTo(before, 0);
  });

  test('a row that fills while the page is open sends the tile to a line of its own, and one that empties takes it back', async ({ page }) => {
    const w: World = { post: 3, body: 'long' };
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, w);
    await clear(page, w);
    /* The row's own buttons, pressed one by one, are what a reader fills it with; here the row is given tiles in the page, as a broadcast's tally would. */
    await page.locator(AREA(w)).evaluate((el) => {
      const row = el.querySelector('.kb-reactions')!;
      const list = document.createElement('ul');
      list.className = 'kb-reaction-list';
      for (let i = 0; i < 5; i++) { const li = document.createElement('li'); li.innerHTML = '<span class="kb-meta-tile kb-reaction">X 10</span>'; list.append(li); }
      list.id = 'planted';
      row.prepend(list);
      row.querySelector<HTMLElement>('.kb-react-button')!.hidden = true;
    });
    await expect(ownLine(page, w)).toBeAttached();
    await clear(page, w);
    await page.locator(AREA(w)).evaluate((el) => { el.querySelector('#planted')!.remove(); el.querySelector<HTMLElement>('.kb-react-button')!.hidden = false; });
    await expect(ownLine(page, w)).not.toBeAttached();
    await clear(page, w);
  });
});

test.describe('over a splat, and the HUD', () => {
  test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });

  test('on a phone, under a splat, a tap on a tile that has a line of its own opens draw mode', async ({ page }) => {
    const w: World = { post: 2, body: 'long', whoops: true };
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, w);
    await expect(ownLine(page, w)).toBeAttached();
    await clear(page, w);
    await expect(page.locator(`${AREA(w)} .kb-whoops-ink`).first()).toBeAttached();
    await draw(page, w).click();
    await expect(page.getByRole('group', { name: 'Graffiti tools' })).toBeVisible();
  });

  test('over a full row that has room over it the tile stands there, and the body keeps its size', async ({ page }) => {
    const w: World = { post: 2, kinds: 4 };
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, w);
    const at = await clear(page, w);
    await expect(ownLine(page, w)).not.toBeAttached();
    const row = (await page.locator(`${AREA(w)} > .kb-reactions .kb-reaction`).first().boundingBox())!;
    expect(row.y - at.tile.bottom, 'just over the row').toBeGreaterThan(0);
    expect(row.y - at.tile.bottom).toBeLessThan(20);
  });

  for (const spun of [false, true]) {
    test(`with Whoops! over the wall${spun ? ' in an ORIGIN box' : ''} a press on the tile opens draw mode`, async ({ page }) => {
      const w: World = { post: 3, whoops: true, spun };
      await open(page, w);
      await clear(page, w);
      await expect(page.locator(`${AREA(w)} .kb-whoops-ink`).first()).toBeAttached();
      await draw(page, w).click();
      await expect(page.getByRole('group', { name: 'Graffiti tools' })).toBeVisible();
    });
  }

  for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) test(`after a one-line post is drawn on and left, the tile is clear of the HUD, ${size.width}px`, async ({ page }) => {
    const w: World = { post: 3 };
    await page.setViewportSize(size);
    await open(page, w);
    await draw(page, w).click();
    await page.getByRole('group', { name: 'Graffiti tools' }).getByRole('button', { name: 'Cancel' }).click();
    await expect(draw(page, w)).toBeFocused();
    const at = await look(page, w);
    const hud = (await page.getByRole('region', { name: 'Game HUD' }).boundingBox())!;
    expect(at.tile.bottom).toBeLessThanOrEqual(hud.y);
    expect(at.tile.top).toBeGreaterThanOrEqual(0);
  });

  test('a keyboard that leaves draw mode on a post taller than the window finds the tile in the window', async ({ page }) => {
    const w: World = { post: 3, body: 'long' };
    await page.setViewportSize({ width: 390, height: 640 });
    await open(page, w);
    await draw(page, w).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('group', { name: 'Graffiti tools' }).getByRole('button', { name: 'Cancel' }).focus();
    await page.keyboard.press('Enter');
    await expect(draw(page, w)).toBeFocused();
    const hud = (await page.getByRole('region', { name: 'Game HUD' }).boundingBox())!;
    await expect.poll(async () => { const at = await look(page, w); return at.tile.top >= 0 && at.tile.bottom <= hud.y; }).toBe(true);
  });
});
