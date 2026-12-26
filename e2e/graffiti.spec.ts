import { expect, test, devices, type Locator, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';
import type { Demo } from '../web/src/demo.ts';
import { armCard } from './focus.ts';

/**
 * Graffiti in a real browser, which jsdom cannot draw (docs/plans/2026-11-11-graffiti-plan.md, Task 12), against the fake data: a card played on a
 * post by drawing on it and Tag it, a second character's tag through the Draw tile, the author's wash and the meter falling for both masks, a
 * reader's scrub that a reload brings back, a tag over the limit refused with the figures, a stencil tagged by keyboard alone, and, on an emulated
 * Pixel 7, a quick vertical swipe over the wall that scrolls the page and draws nothing.
 *
 * The demo world is Mrs. Hooligan and Pipewrench (both the signed-in player's) and Spritey (another player's) in "Who keeps reacting with a thumbs up?". Post
 * #2 is Pipewrench's, so Mrs. Hooligan casts the card on it and Pipewrench is the author who may wash. A seed has to land before the player's hand is
 * read, so an init script waits for the demo to be exposed (web/src/demo.ts `exposeFake`) and seeds in the same task.
 */
type E2eWindow = typeof globalThis & { readonly __kbFake: Fake; readonly __kbDemo: Demo; __kbWall?: Promise<string> };

const THREAD = 'Who keeps reacting with a thumbs up?';
const POST = 2;
const LIMIT = 40;
/** Longer than the Graffiti effect's save debounce, WASH_AFTER_MS (1500 ms, instances/divided-world/cards/graffiti/Effect.tsx): a wall unchanged this long has no save still waiting. */
const WASH_SETTLED_MS = 2000;

/** The box the seeded strokes are drawn in, in ems (a body three times as wide as it is tall, at the board's 15px), as the stage and the wall stories draw. */
const BOX = { w: 60, h: 20 } as const;
/** A wave across the body about the height `y`, in shares of that box (0 to 1, across and down); the seed turns them into a group's ems from the box's center. */
type Spec = readonly [can: string, cap: string, y: number, x0: number, x1: number, amp: number];
/** One fat stroke: a wall of about 8%. */
const SMALL: readonly Spec[] = [['red', 'fat', 0.3, 0.04, 0.7, 0.08]];
/** Three: about 25%, enough paint to scrub and to see. */
const SOME: readonly Spec[] = [['red', 'fat', 0.3, 0.04, 0.7, 0.08], ['orange', 'fat', 0.62, 0.2, 0.9, 0.1], ['lime', 'fat', 0.12, 0.4, 0.95, 0.05]];
/** Five: the story's wall at 31% of its 40% limit (the last stroke is short, as the story's: the new pen is wider, so each tag counts its own paint). */
const NEAR: readonly Spec[] = [...SOME, ['pink', 'stock', 0.82, 0.05, 0.6, 0.06], ['purple', 'fat', 0.45, 0.05, 0.26, 0.12]];

/**
 * Hands the demo player a Graffiti card (and a Whoops!, so the hand is not one card) before the app reads its hand, and, for `wall`, Mrs. Hooligan's play of
 * the card on post 2 with her tag on it (`by` Spritey, another player's mask, for a reader who is neither tagger nor author), as a real draw so the fake's surface model counts it. `__kbWall` settles to the play's id once it is written.
 */
async function world(page: Page, wall: readonly Spec[] | null = null, by: 'hooligan' | 'spritey' = 'hooligan', body: string | null = null): Promise<void> {
  await page.addInitScript(([strokes, by, box, body]) => {
    let demo: unknown;
    Object.defineProperty(globalThis, '__kbDemo', {
      configurable: true,
      get: () => demo,
      set(v: Demo) {
        demo = v;
        const w = globalThis as E2eWindow;
        w.__kbFake.seed.cards(v.me, { graffiti: 2, whoops: 1 });
        /* Every card met, so no cue hangs off a mark over the post's Draw tile. */
        for (const card of ['graffiti', 'whoops', 'stick-around']) void w.__kbFake.closeCue(card);
        if (!strokes) return;
        w.__kbWall = (async () => {
          const fake = w.__kbFake;
          const target = (await fake.acts(v.thread, 1, 3)).find((a) => a.seq === 2)!;
          /* A longer post, written by its own author before the play, so the wall is drawn against the words a reader sees. */
          if (body) fake.seed.edit(target.id, target.character!, body);
          const tagger = v.characters[by];
          const play = fake.seed.card(tagger, target.id, 'graffiti', { layer: 1 });
          const wave = ([can, cap, y, x0, x1, amp]: readonly [string, string, number, number, number, number]) => ({
            can, cap,
            points: Array.from({ length: 25 }, (_, i) => [
              Math.round(((x0 + (x1 - x0) * (i / 24)) - 0.5) * box.w * 100) / 100,
              Math.round(((y + amp * Math.sin((i / 24) * Math.PI * 2)) - 0.5) * box.h * 100) / 100,
            ]),
          });
          /* Spritey is another player's: the draw is made as that account (the call reads the session as it starts), and the player is signed back in at once. */
          if (by === 'spritey') fake.signInAs(v.other);
          const drawing = fake.draw(play, tagger, { box, groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: strokes.map(wave) }] });
          if (by === 'spritey') fake.signInAs(v.me);
          const drawn = await drawing;
          if (!drawn.ok) throw new Error(drawn.error);
          return play;
        })();
      },
    });
  }, [wall, by, BOX, body] as const);
}

async function openThread(page: Page): Promise<void> {
  await page.goto('/b/general');
  await page.getByRole('link', { name: THREAD, exact: true }).click();
  await expect(page.locator(`#post-${POST}`)).toBeVisible();
  if (await page.evaluate(() => (globalThis as E2eWindow).__kbWall !== undefined)) await page.evaluate(() => (globalThis as E2eWindow).__kbWall);
}

const post = (page: Page) => page.locator(`#post-${POST}`);
const wallInk = (page: Page) => post(page).locator('.kb-graffiti-ink');
const dock = (page: Page) => page.getByRole('group', { name: 'Graffiti tools' });
const surface = (page: Page) => page.locator(`#post-${POST} [data-kb-draw-surface]`);
const swap = (page: Page, name: string) => page.getByLabel(/^(Swap mask|Posting as)$/).selectOption({ label: name });

/** The pixels of the wall's canvas that hold paint. */
const inked = (page: Page, over = 40) => page.evaluate(([n, min]) => {
  const c = document.querySelector<HTMLCanvasElement>(`#post-${n} .kb-graffiti-ink`);
  if (!c) return 0;
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let count = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i]! > min!) count++;
  return count;
}, [POST, over] as const);
/** The px of full paint: a pass of the sponge thins a coat, which takes a line's core under this, while the faint mist beside it is never over it. */
const SOLID = 200;

/** A stroke with the mouse across the drawing surface at `y` (a share of its height), from `x0` to `x1`. */
async function stroke(page: Page, y: number, x0 = 0.1, x1 = 0.9): Promise<void> {
  /* The dock is fixed over the foot of the window, so the surface is brought to the top, clear of it, as a player scrolls to draw. */
  await surface(page).evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const box = (await surface(page).boundingBox())!;
  await page.mouse.move(box.x + box.width * x0, box.y + box.height * y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * x1, box.y + box.height * y, { steps: 14 });
  await page.mouse.up();
}

/** Opens the Draw tile as the HUD's character, reads the dock's meter ("Wall 12% of 40%") and leaves with nothing drawn. */
async function meter(page: Page): Promise<number> {
  await post(page).getByRole('button', { name: 'Draw' }).click();
  const label = dock(page).locator('.kb-graffiti-label');
  await expect(label).toContainText(`% of ${LIMIT}%`);
  const text = ((await label.textContent()) ?? "").replace(/\s+/gu, " ");
  await dock(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(dock(page)).toBeHidden();
  return Number(/Wall (\d+)% of/iu.exec(text)![1]);
}

/** The Lens's hold, pressed by keyboard for `ms` and let go: the kit's tile starts on Space and stops on its release. */
async function hold(page: Page, name: 'Hold to scrub' | 'Wash', ms: number): Promise<void> {
  await post(page).locator('.kb-mark[data-kb-card="graffiti"]:not(.kb-ghost-mark)').click();
  const lens = page.getByRole('dialog', { name: 'Cards on this post' });
  const tile = lens.getByRole('button', { name });
  await tile.focus();
  await page.keyboard.down('Space');
  await page.waitForTimeout(ms);
  await page.keyboard.up('Space');
  await page.keyboard.press('Escape');
  await expect(lens).toBeHidden();
}

test.describe('on a wide screen', () => {
  test.use({ viewport: { width: 1280, height: 1100 }, reducedMotion: 'reduce' });

  test('Graffiti is played on a post by drawing on it and Tag it, and the post becomes a wall', async ({ page }) => {
    await world(page);
    await openThread(page);
    await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
    await page.getByRole('dialog', { name: 'Your hand' }).getByRole('button', { name: /^Graffiti, / }).first().click();
    const ghost = post(page).getByRole('button', { name: `Play Graffiti on post ${POST}` });
    await ghost.click();
    /* The drawing is the card's form: Tag it waits for something drawn, and says so. */
    const tag = dock(page).getByRole('button', { name: 'Tag it' });
    await expect(tag).toHaveAttribute('aria-disabled', 'true');
    await expect(dock(page)).toContainText('Draw something first');
    await dock(page).getByRole('radio', { name: 'Fat' }).click();
    await stroke(page, 0.5);
    await expect(surface(page)).toHaveAttribute('data-kb-strokes', '1');
    await expect(dock(page).locator('.kb-graffiti-label')).not.toContainText('Wall 0%');
    /* The figure the toolbar read for the drawing is the wall's once it lands: the drawing and the wall are in the body's one box. */
    const drawn = Number(/Wall (\d+)% of/iu.exec((await dock(page).locator('.kb-graffiti-label').textContent()) ?? '')![1]);
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThan(LIMIT);
    await tag.click();
    await expect(dock(page)).toBeHidden();
    /* The post wears the card: its mark and the wall's ink. */
    await expect(post(page).locator('.kb-mark[data-kb-card="graffiti"]:not(.kb-ghost-mark)')).toBeVisible();
    await expect(wallInk(page)).toBeVisible();
    await expect.poll(() => inked(page)).toBeGreaterThan(500);
    expect(await meter(page)).toBe(drawn);
    /* A wall takes a Draw tile for any character, at the right of the body's foot, off the words (issue #2461; e2e/graffiti-tile.spec.ts holds the place at every size). */
    const tile = await post(page).getByRole('button', { name: 'Draw' }).boundingBox();
    const body = (await post(page).locator('.kb-act-main').boundingBox())!;
    expect(tile).not.toBeNull();
    expect(tile!.y + tile!.height).toBeLessThanOrEqual(body.y + body.height);
    expect(tile!.y + tile!.height, 'the tile stands at the foot of the body').toBeGreaterThan(body.y + body.height - 20);
    expect(tile!.x + tile!.width, 'and inside its right edge').toBeLessThanOrEqual(body.x + body.width + 1);
  });

  test('a second character draws through the Draw tile, the author washes, and the meter falls for both masks', async ({ page }) => {
    /* The 6 s hold, a 15 s poll for the fall and a 15 s poll for the settle can pass the default 30 s: leave room so a failure shows the poll's own message. */
    test.setTimeout(75_000);
    await world(page, SMALL);
    await openThread(page);
    await expect.poll(() => inked(page)).toBeGreaterThan(500);
    /* Mrs. Hooligan's tag is there: the meter reads it. Pipewrench, the post's author, is a second mask and tags like anyone. */
    const first = await meter(page);
    expect(first).toBeGreaterThan(0);
    await swap(page, 'Pipewrench');
    await post(page).getByRole('button', { name: 'Draw' }).click();
    await dock(page).getByRole('radio', { name: 'Fat' }).click();
    await dock(page).getByRole('radio', { name: 'Cyan' }).click();
    await stroke(page, 0.8);
    await dock(page).getByRole('button', { name: 'Tag it' }).click();
    await expect(dock(page)).toBeHidden();
    const both = await meter(page);
    expect(both, 'two tags cover more than one').toBeGreaterThan(first);
    /* The other mask reads the same wall before the wash. */
    await swap(page, 'Mrs. Hooligan');
    expect(await meter(page)).toBe(both);
    await swap(page, 'Pipewrench');
    /* The author washes: held on the Lens's Wash (Space), the wall is swept and saved for everyone. */
    await hold(page, 'Wash', 6000);
    await expect.poll(() => meter(page), { timeout: 15_000 }).toBeLessThan(both);
    /* The first reading below the wall may be mid-fall: the sweep saves in batches and the rest waits Effect.tsx's WASH_AFTER_MS (1.5 s) after each answer (issue #2050). The wall has settled when the fake's saved wall (its covered cells and its live Acts, since a batch can thin coats without uncovering a cell) has not changed for longer than that debounce; two readings a shorter beat apart could both read a plateau. */
    let last = '';
    let since = Date.now();
    await expect
      .poll(async () => {
        const now = JSON.stringify(await page.evaluate(async () => { const w = globalThis as E2eWindow; const s = (await w.__kbFake.surfaceActs(await w.__kbWall!))!; return [s.covered, s.acts.map((a) => a.id)]; }));
        if (now !== last) { last = now; since = Date.now(); }
        return Date.now() - since > WASH_SETTLED_MS;
      }, { timeout: 15_000, intervals: [250] })
      .toBe(true);
    const washed = await meter(page);
    /* The fall is the other mask's too: the wall is one, not each mask's own. */
    await swap(page, 'Mrs. Hooligan');
    expect(await meter(page)).toBe(washed);
    expect(washed).toBeLessThan(both);
  });

  test('a reader who neither tagged nor wrote the post scrubs on their own screen only, and the wall is back on coming to the page again', async ({ page }) => {
    /* Spritey's tag on Pipewrench's post: the signed-in player's Mrs. Hooligan is the reader. */
    await world(page, SOME, 'spritey');
    await openThread(page);
    await expect(wallInk(page)).toBeVisible();
    await expect.poll(() => inked(page)).toBeGreaterThan(1500);
    /* What a scrub shows is paint thinned: the solid px are counted, since a thinned line is still over the faint threshold. */
    const before = await inked(page, SOLID);
    const wall = () => page.evaluate(async () => {
      const w = globalThis as E2eWindow;
      const s = (await w.__kbFake.surfaceActs(await w.__kbWall!))!;
      return { acts: s.acts.map((a) => a.id + a.kind), covered: s.covered };
    });
    const saved = await wall();
    const figure = await meter(page);
    /* Washes take coats now, not cells: a pass over a stroke lifts part of its paint, so the hold runs longer than the cell-cutting scrub's 3s. */
    await hold(page, 'Hold to scrub', 6000);
    await expect.poll(() => inked(page, SOLID)).toBeLessThan(before * 0.9);
    /* The scrub is this screen's: the wall's own Acts and the covered figure are what they were, and the toolbar still reads them. */
    await page.waitForTimeout(1500);
    expect(await wall()).toEqual(saved);
    expect(await meter(page)).toBe(figure);
    /* Leaving the page and coming back (client-side: a reload would seed the demo again) brings the paint back. */
    await page.getByRole('link', { name: 'General', exact: true }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'General' })).toBeVisible();
    await page.getByRole('link', { name: THREAD, exact: true }).click();
    await expect(wallInk(page)).toBeVisible();
    await expect.poll(() => inked(page, SOLID)).toBeGreaterThan(before * 0.95);
  });

  test('a tag over the limit is refused with the figures, in the toolbar and by the data itself', async ({ page }) => {
    await world(page, NEAR);
    await openThread(page);
    await expect.poll(() => inked(page)).toBeGreaterThan(1500);
    expect(await meter(page)).toBe(31);
    await post(page).getByRole('button', { name: 'Draw' }).click();
    const tag = dock(page).getByRole('button', { name: 'Tag it' });
    await dock(page).getByRole('radio', { name: 'Fat' }).click();
    for (const y of [0.1, 0.25, 0.4, 0.55, 0.7, 0.85]) await stroke(page, y, 0.05, 0.95);
    /* The toolbar says what the tag would do, with both figures, and Tag it sends nothing. */
    await expect(dock(page).locator('.kb-graffiti-reason')).toHaveText(/^This tag would take the wall to \d+%; its limit is 40%$/u);
    await expect(tag).toHaveAttribute('aria-disabled', 'true');
    /* Pressed anyway (force: the button is aria-disabled, which a click would wait on forever): nothing is sent, and the toolbar stays. */
    await tag.click({ force: true });
    await expect(dock(page)).toBeVisible();
    expect(await page.evaluate(async () => {
      const w = globalThis as E2eWindow;
      return (await w.__kbFake.surfaceActs(await w.__kbWall!))!.acts.filter((a) => a.kind === 'draw').length;
    })).toBe(1);
    /* Not a guard the screen alone holds: the data refuses the same tag in the database's own words, with the figures. */
    const refused = await page.evaluate(async () => {
      const w = globalThis as E2eWindow;
      const box = { w: 60, h: 20 };
      const rows = Array.from({ length: 8 }, (_, i) => ({ can: 'black', cap: 'fat', points: [[(0.02 - 0.5) * box.w, (0.05 + i * 0.12 - 0.5) * box.h], [(0.98 - 0.5) * box.w, (0.05 + i * 0.12 - 0.5) * box.h]] }));
      return w.__kbFake.draw(await w.__kbWall!, w.__kbDemo.characters.hooligan, { box, groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: rows }] });
    });
    expect(refused).toMatchObject({ ok: false });
    expect((refused as { error: string }).error).toMatch(/^this wall is 31% covered, and its limit is 40%; this tag would take it to \d+%$/u);
  });

  test('a stencil is tagged by keyboard alone', async ({ page }) => {
    await world(page, SMALL);
    await openThread(page);
    await expect.poll(() => inked(page)).toBeGreaterThan(500);
    const before = await page.evaluate(async () => { const w = globalThis as E2eWindow; return (await w.__kbFake.surfaceActs(await w.__kbWall!))!.acts.length; });
    /* Focus is put on the tile as a Tab would reach it; every key after it is the keyboard's. */
    await post(page).getByRole('button', { name: 'Draw' }).focus();
    await page.keyboard.press('Enter');
    await expect(dock(page)).toBeVisible();
    const tabs = dock(page).getByRole('tab');
    await expect(tabs.first()).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(dock(page).getByRole('tab', { name: 'Stencils' })).toHaveAttribute('aria-selected', 'true');
    await expect(dock(page)).toContainText('Choose a stencil first');
    /* Tab goes on into the stencils (one stop for the group), where an arrow chooses and the group's own focus follows. */
    const tabTo = async (target: Locator) => {
      for (let i = 0; i < 40; i++) {
        if (await target.evaluate((el) => el === document.activeElement)) return;
        await page.keyboard.press('Tab');
      }
      throw new Error(`the keyboard never reached the control; it is on ${await page.evaluate(() => { const e = document.activeElement; return `${e?.tagName} ${e?.getAttribute('aria-label') ?? e?.textContent?.slice(0, 20)}`; })}`);
    };
    const stencils = dock(page).getByRole('radiogroup', { name: 'Stencil' });
    await tabTo(stencils.locator('[role="radio"][tabindex="0"]'));
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await expect(stencils.getByRole('radio', { checked: true })).toHaveCount(1);
    const spot = dock(page).getByRole('radiogroup', { name: 'Spot' });
    /* A group is one stop, the chosen choice's (the spot starts at the middle). */
    await tabTo(spot.locator('[role="radio"][tabindex="0"]'));
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await expect(dock(page).getByRole('button', { name: 'Tag it' })).toHaveAttribute('aria-disabled', 'false');
    await tabTo(dock(page).getByRole('button', { name: 'Tag it' }));
    await page.keyboard.press('Enter');
    await expect(dock(page)).toBeHidden();
    const after = await page.evaluate(async () => { const w = globalThis as E2eWindow; return (await w.__kbFake.surfaceActs(await w.__kbWall!))!.acts; });
    expect(after.length).toBe(before + 1);
    expect(JSON.stringify(after.at(-1)!.payload)).toContain('stencil');
    /* Focus returns to the tile the keyboard came from. */
    await expect(post(page).getByRole('button', { name: 'Draw' })).toBeFocused();
  });
});

/*
 * A finger on the wall (design section 6), sent as real touches through the protocol on an emulated Pixel 7: a quick vertical swipe over the wall is the
 * page's. It scrolls, and draws nothing, whether the toolbar is closed (the wall's own scrub) or open (the drawing surface).
 */
test.describe('on a Pixel 7', () => {
  const { defaultBrowserType: _browser, ...pixel } = devices['Pixel 7'];
  test.use({ ...pixel });

  test('a quick vertical swipe over the wall scrolls the page and draws nothing, closed and open', async ({ page }) => {
    await world(page, SOME);
    await openThread(page);
    await expect(wallInk(page)).toBeVisible();
    await expect.poll(() => inked(page)).toBeGreaterThan(1500);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x!, y: y! }] });
    const scrollY = () => page.evaluate(() => window.scrollY);
    /* The point is on the wall's body, above the toolbar's foot and the HUD, whatever the layout. */
    const swipe = async () => {
      await wallInk(page).evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await page.evaluate(() => window.scrollBy(0, -140));
      const box = (await wallInk(page).boundingBox())!;
      const x = box.x + box.width / 2, y = Math.min(box.y + box.height * 0.5, 600);
      const y0 = await scrollY();
      await touch('touchStart', x, y);
      for (let i = 1; i <= 8; i++) { await touch('touchMove', x, y - i * 20); await page.waitForTimeout(8); }
      await touch('touchEnd');
      await expect.poll(scrollY).toBeGreaterThan(y0);
    };
    const before = await inked(page);
    await swipe();
    expect(await inked(page), 'the swipe scrubbed nothing off the wall').toBe(before);
    /* The toolbar open: the surface lies over the body, and the same swipe is still the page's. */
    await post(page).getByRole('button', { name: 'Draw' }).tap();
    await expect(surface(page)).toBeVisible();
    await swipe();
    await expect(surface(page)).toHaveAttribute('data-kb-strokes', '0');
    await expect(dock(page).getByRole('button', { name: 'Tag it' })).toHaveAttribute('aria-disabled', 'true');
  });
});

/*
 * A mark never changes where a line breaks (design section 2; plan Review focus). Draw mode lays an empty mark at each word (Compose's `Marked`), so the words a reader sees
 * are measured by them. At the narrowest width a mark that took any width, or was a block, would move a word to another line. Each word's line, the top of its first client
 * rect, is read from the text itself before draw mode opens and again with the marks in, and the two are the same.
 */
test.describe('at 320px', () => {
  test.use({ viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' });
  test('a mark at every word leaves every word on the line it was on', async ({ page }) => {
    const long = Array.from({ length: 60 }, (_, i) => `word${i}${'x'.repeat((i * 7) % 11)}`).join(' ');
    await world(page, SMALL, 'hooligan', long);
    await openThread(page);
    /* A wall is drawn only on a post near the viewport (the Effect's observer, a screen above or below), and the entrance bands before the posts above it push this one past that at 320px: the reader scrolls to it, as a player does. */
    await post(page).scrollIntoViewIfNeeded();
    await expect(wallInk(page)).toBeVisible();
    /* Each word's lines (the tops of the rects it occupies, from the content area's own top) in the post's visible text, read by range over the words' text nodes, marks and the dock aside. */
    const lines = () => post(page).evaluate((root) => {
      const area = root.querySelector('[data-kb-content-area]') ?? root;
      const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentElement?.closest('button, canvas, [aria-hidden="true"]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
      const top = area.getBoundingClientRect().top, out: string[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent ?? '';
        for (const m of text.matchAll(/\S+/gu)) {
          const range = document.createRange();
          range.setStart(n, m.index!);
          range.setEnd(n, m.index! + m[0].length);
          out.push(`${m[0]}@${[...range.getClientRects()].map((r) => Math.round(r.top - top)).join(',')}`);
        }
      }
      return out;
    });
    const marks = () => post(page).locator('[data-kb-word-mark]').count();
    expect(await marks(), 'no mark before draw mode').toBe(0);
    const without = await lines();
    expect(without.filter((w) => w.startsWith('word')).length, 'the words are all there').toBe(60);
    expect(new Set(without.map((w) => w.split('@')[1])).size, 'the post wraps over several lines at 320px').toBeGreaterThan(5);
    await post(page).getByRole('button', { name: 'Draw' }).click();
    await expect(dock(page)).toBeVisible();
    expect(await marks(), 'a mark at every word').toBeGreaterThanOrEqual(60);
    expect(await lines(), 'no word moved to another line').toEqual(without);
  });
});

/*
 * Playing the card face up (docs/plans/2026-11-12-graffiti-face-up-design.md, sections 2 and 3): one ghost on one's own post, and pressing it opens draw mode with the
 * toolbar's dock fixed in the window above the HUD however tall the post is. The hand's tag says which post is being played, the other ghosts hide, and Esc brings
 * them back. The demo's posts are short, so the post under play is made taller than the window.
 */
/** The hand's peek tag, the copies on screen only (the hand's own and the HUD's keep one each, one of them hidden). */
const peek = (page: Page, text: string) => page.getByText(text, { exact: true }).locator('visible=true');
const ghosts = (page: Page) => page.getByRole('button', { name: /^Play Graffiti on post \d+$/ });

/** Arms Graffiti from the hand's dialog on the thread, the way a player does. */
async function arm(page: Page): Promise<void> {
  /* The hand is a modal dialog on both layouts (Hud.tsx), where it may already be open; on the phone a card is brought to the middle, then armed. */
  const hand = page.getByRole('dialog', { name: 'Your hand' });
  if (!(await hand.isVisible())) await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
  await armCard(page, /^Graffiti, /);
  /* The peek stands where the arming press landed, and under the pointer its tag reads "Put it back" (Hud.tsx); the pointer leaves it, so the tag reads what is armed. */
  await page.mouse.move(1, 1);
}

async function playingFlow(page: Page): Promise<void> {
  await world(page);
  await openThread(page);
  /* The page's CSP forbids a style tag, not a style set through the CSSOM. */
  await page.evaluate((n) => { document.querySelector<HTMLElement>(`#post-${n} .kb-act-main`)!.style.minHeight = '1500px'; }, POST);
  const viewport = page.viewportSize()!;
  expect((await post(page).boundingBox())!.height, 'the post is taller than the window').toBeGreaterThan(viewport.height);
  await arm(page);
  const own = post(page).getByRole('button', { name: /^Play Graffiti on post \d+$/ });
  await expect(own, 'one ghost on the player\'s own post').toHaveCount(1);
  await expect(own).toHaveAccessibleName(`Play Graffiti on post ${POST}`);
  /* The player's other masks wrote other posts, which carry their ghosts until the card is playing: more than one ghost on the page, one to a post. */
  const everywhere = await ghosts(page).count();
  expect(everywhere, 'another post of the player\'s has its ghost too').toBeGreaterThan(1);
  await expect(peek(page, 'Armed · pick a post').first()).toBeVisible();
  await own.click();
  await expect(dock(page)).toBeVisible();
  /* The dock is in the window and clears the HUD, wherever the post's own toolbar slot is on the page. */
  const box = (await dock(page).boundingBox())!;
  const hud = (await page.getByRole('region', { name: 'Game HUD' }).boundingBox())!;
  expect(box.x, 'dock left in the window').toBeGreaterThanOrEqual(0);
  expect(box.y, 'dock top in the window').toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, 'dock right in the window').toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y + box.height, 'dock above the HUD').toBeLessThanOrEqual(hud.y + 1);
  /* Over the posts that follow the one under play the dock still takes the pointer: with the next post scrolled to the top, it lies beneath the dock, and the point at the middle of each of its controls is the control's. */
  await page.evaluate(() => document.querySelector('#post-3')!.scrollIntoView({ block: 'start' }));
  const buried = await dock(page).evaluate((el) => [...el.querySelectorAll<HTMLElement>('button')].filter((b) => {
    const r = b.getBoundingClientRect();
    return r.height > 0 && !b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }).map((b) => b.getAttribute('aria-label') ?? b.textContent));
  expect(buried, 'controls of the dock with another post painted over them').toEqual([]);
  /* Wide, the hand's peek tag names the post; on the phone's layout the HUD's hand button says what is armed (Hud.tsx), without a post number. */
  const wide = viewport.width >= 1024;
  const hand = page.getByRole('region', { name: 'Game HUD' }).getByRole('button', { name: /^(Armed|Playing) · Graffiti/ });
  if (wide) {
    await expect(peek(page, `Playing · post #${POST}`).first()).toBeVisible();
    await expect(peek(page, 'Armed · pick a post')).toHaveCount(0);
  } else {
    await expect(hand).toHaveAccessibleName('Playing · Graffiti, press to put it back');
  }
  /* The other posts' ghosts hide; the one on the post under play stays (it is the post the dock is for). */
  await expect(ghosts(page), 'no other post shows a ghost while playing').toHaveCount(1);
  await expect(own).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dock(page)).toBeHidden();
  if (wide) await expect(peek(page, 'Armed · pick a post').first()).toBeVisible();
  else await expect(hand).toHaveAccessibleName('Armed · Graffiti, press to put it back');
  await expect(own).toHaveCount(1);
  await expect(ghosts(page), 'the other posts\' ghosts are back').toHaveCount(everywhere);
}

test.describe('playing Graffiti, wide', () => {
  test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  test('one ghost, the dock in the window above the HUD, and Esc brings the ghost back', async ({ page }) => { await playingFlow(page); });
});

test.describe('playing Graffiti, on a phone', () => {
  const { defaultBrowserType: _browser, ...pixel } = devices['Pixel 7'];
  test.use({ ...pixel });
  test('one ghost, the dock in the window above the HUD, and Esc brings the ghost back', async ({ page }) => { await playingFlow(page); });
});

/*
 * Focus is not obscured by the dock (WCAG 2.4.11): with draw mode open, Tab through the page's controls from the top, and every control of a post that takes focus is in
 * the window clear of the dock, which lies over the foot of the window. The post under play is taller than the window, so its low controls (Quote, Edit, History, Report,
 * Permalink, React) start below the dock's top and the browser must scroll them clear.
 */
test.describe('focus under the dock, wide', () => {
  test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  test('a post control reached by Tab is scrolled clear of the dock', async ({ page }) => {
    await world(page);
    await openThread(page);
    await page.evaluate((n) => { document.querySelector<HTMLElement>(`#post-${n} .kb-act-main`)!.style.minHeight = '1500px'; }, POST);
    await arm(page);
    await post(page).getByRole('button', { name: /^Play Graffiti on post \d+$/ }).click();
    await expect(dock(page)).toBeVisible();
    await page.evaluate(() => { window.scrollTo(0, 0); (document.activeElement as HTMLElement | null)?.blur(); });
    const seen: string[] = [];
    const hidden: string[] = [];
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      const r = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        const d = document.querySelector('.kb-graffiti-dock');
        if (!el || !d || d.contains(el) || !el.closest('[id^="post-"]')) return null;
        const b = el.getBoundingClientRect();
        return { name: el.getAttribute('aria-label') ?? (el.textContent ?? '').trim().slice(0, 30), bottom: b.bottom, dockTop: d.getBoundingClientRect().top };
      });
      if (!r) continue;
      seen.push(r.name);
      if (r.bottom > r.dockTop + 0.5) hidden.push(`${r.name} (bottom ${Math.round(r.bottom)} > dock top ${Math.round(r.dockTop)})`);
    }
    expect(seen.length, 'Tab reached controls of posts').toBeGreaterThan(3);
    expect(hidden, 'post controls left behind the dock').toEqual([]);
  });
});

/*
 * The dock is short on a wide screen and folds to its header at every width (Toolbar.tsx, graffiti.css): the same controls take the width there is, and "Hide tools"
 * leaves the meter, Cancel and Tag it. Measured, with room to spare: the expanded dock is 162px at 1280px wide (Spray tab) and the bound below is 180.
 */
const WIDE_DOCK_MAX = 180;
async function dockOpen(page: Page): Promise<void> {
  await world(page);
  await openThread(page);
  await arm(page);
  await post(page).getByRole('button', { name: /^Play Graffiti on post \d+$/ }).click();
  await expect(dock(page)).toBeVisible();
}
const height = async (page: Page) => (await dock(page).boundingBox())!.height;
async function inWindow(page: Page, name: string): Promise<void> {
  const box = (await dock(page).getByRole('button', { name }).boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.y, `${name} in the window`).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, `${name} in the window`).toBeLessThanOrEqual(view.height);
  expect(box.x + box.width, `${name} in the window`).toBeLessThanOrEqual(view.width + 0.5);
}

test.describe('the dock folds, wide', () => {
  test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  test('at most 180px tall expanded, shorter folded, with Cancel and Tag it in the window', async ({ page }) => {
    await dockOpen(page);
    const open = await height(page);
    expect(open, 'expanded dock height').toBeLessThanOrEqual(WIDE_DOCK_MAX);
    const fold = dock(page).getByRole('button', { name: 'Hide tools' });
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    for (const name of ['Cancel', 'Tag it']) expect((await dock(page).getByRole('button', { name }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await fold.click();
    await expect(dock(page).getByRole('tab')).toHaveCount(0);
    const shut = await height(page);
    expect(shut, 'folded dock height').toBeLessThan(open - 40);
    await inWindow(page, 'Cancel');
    await inWindow(page, 'Tag it');
    /* The page's foot follows the dock: the root's measured height is the dock's. */
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--kb-graffiti-dock-h'))).toBe(`${Math.round(shut)}px`);
    await dock(page).getByRole('button', { name: 'Show tools' }).click();
    await expect(dock(page).getByRole('tab', { name: 'Spray' })).toBeVisible();
    expect(await height(page)).toBeCloseTo(open, 0);
  });
});

test.describe('the dock folds, on a phone', () => {
  const { defaultBrowserType: _browser, ...pixel } = devices['Pixel 7'];
  test.use({ ...pixel });
  test('folded is shorter than expanded, with Cancel and Tag it in the window', async ({ page }) => {
    await dockOpen(page);
    const open = await height(page);
    await dock(page).getByRole('button', { name: 'Hide tools' }).click();
    const shut = await height(page);
    expect(shut).toBeLessThan(open - 100);
    await inWindow(page, 'Cancel');
    await inWindow(page, 'Tag it');
  });
});

/*
 * Draw mode opens with the post clear of the dock, and no dock control is under the HUD's peek. The scroll is instant (bringClear), so a press right after
 * opening lands on the post, not on where it was; the post starts low in the window, where the dock is about to cover it.
 */
const body = (page: Page) => page.locator(`#post-${POST} .kb-act-main`);
const clear = (page: Page) => page.evaluate((n) => {
  const b = document.querySelector(`#post-${n} .kb-act-main`)!.getBoundingClientRect();
  const top = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const d = document.querySelector('.kb-graffiti-dock')!.getBoundingClientRect();
  return { top: b.top, bottom: b.bottom, clearTop: top, dockTop: d.top };
}, POST);
/** The post is clear and has stopped moving: two polls in a row read the same top, so a scroll still on its way is not taken for its end. */
async function settledClear(page: Page): Promise<void> {
  let last: number | null = null;
  await expect.poll(async () => {
    const r = await clear(page);
    const still = last !== null && Math.abs(r.top - last) < 0.5;
    last = r.top;
    try { expectClear(r, 'settling'); } catch { return false; }
    return still;
  }, { message: 'the post comes to rest clear of the dock', timeout: 10_000 }).toBe(true);
}
function expectClear(r: { top: number; bottom: number; clearTop: number; dockTop: number }, how: string): void {
  if (r.bottom - r.top > r.dockTop - r.clearTop) expect(Math.abs(r.top - r.clearTop), `${how}: a tall body's top at the clear top`).toBeLessThanOrEqual(2);
  else {
    expect(r.top, `${how}: body top below the menu bar`).toBeGreaterThanOrEqual(r.clearTop - 1);
    expect(r.bottom, `${how}: body bottom above the dock`).toBeLessThanOrEqual(r.dockTop + 1);
  }
}
const AFTER_MOVE_FRAMES = 30;
const NEVER_MOVED_SECONDS = 8;
/**
 * The body's top on every animation frame of the page itself from now: until it has changed by more than half a pixel, then AFTER_MOVE_FRAMES more. Started before
 * the press, so the first frame of the scroll is not missed, and not on a frame budget, so a scroll that begins late is still seen; NEVER_MOVED_SECONDS of wall-clock
 * time (not frames: a slow runner or a throttled rAF must not decide it) without a change ends it as "never moved", which the caller fails on. A post absent from the
 * page ends it at once with a `missing` reason, which the caller reports.
 */
const startRecording = (page: Page) => page.evaluate(([n, after, capMs]) => {
  const w = window as unknown as { __rec: { tops: number[]; moved: boolean; done: boolean; missing: string | null } };
  const rec = { tops: [] as number[], moved: false, done: false, missing: null as string | null };
  w.__rec = rec;
  let left = after;
  const started = performance.now();
  const tick = () => {
    const el = document.querySelector(`#post-${n} .kb-act-main`);
    if (!el) {
      rec.missing = 'the post is not in the page';
      rec.done = true;
      return;
    }
    const top = el.getBoundingClientRect().top;
    const prev = rec.tops[rec.tops.length - 1];
    rec.tops.push(top);
    if (prev !== undefined && Math.abs(top - prev) > 0.5) rec.moved = true;
    if (rec.moved) left--;
    if (left <= 0 || performance.now() - started >= capMs) rec.done = true;
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, [POST, AFTER_MOVE_FRAMES, NEVER_MOVED_SECONDS * 1000] as const);
const recorded = async (page: Page) => {
  await page.waitForFunction(() => (window as unknown as { __rec: { done: boolean } }).__rec.done);
  return page.evaluate(() => (window as unknown as { __rec: { tops: number[]; moved: boolean; missing: string | null } }).__rec);
};
/** The post scrolled so its top lies at `share` of the window's height, below where the dock will be, then the card armed (the ghost) ready to press. */
async function placeLow(page: Page, share: number, tile: boolean): Promise<void> {
  await world(page, tile ? SOME : null);
  await openThread(page);
  await page.evaluate(([n, s]) => {
    const r = document.querySelector(`#post-${n} .kb-act-main`)!.getBoundingClientRect();
    window.scrollBy({ top: r.top - window.innerHeight * s, behavior: 'instant' });
  }, [POST, share] as const);
  if (!tile) await arm(page);
}
async function press(page: Page, tile: boolean): Promise<void> {
  if (tile) await post(page).getByRole('button', { name: 'Draw' }).click();
  else await post(page).getByRole('button', { name: /^Play Graffiti on post \d+$/ }).click();
  await expect(dock(page)).toBeVisible();
}
/** The post placed low, the press made, and the post waited for until it rests clear of the dock. */
async function lowThenPress(page: Page, share: number, tile: boolean): Promise<void> {
  await placeLow(page, share, tile);
  await press(page, tile);
  await settledClear(page);
}
/** The post jumps clear and stays: it starts outside the clear area, so its top must change, and it changes (by more than half a pixel) exactly once, then rests clear of the dock. */
async function expectJump(page: Page, share: number, tile: boolean, how: string): Promise<void> {
  await placeLow(page, share, tile);
  await startRecording(page);
  await press(page, tile);
  const { tops, moved, missing } = await recorded(page);
  expect(missing, `${how}: the recording ended early: ${missing}`).toBeNull();
  expect(moved, `${how}: the post never moved in ${NEVER_MOVED_SECONDS} seconds (${tops.length} frames seen)`).toBe(true);
  let moves = 0;
  for (let i = 1; i < tops.length; i++) if (Math.abs(tops[i]! - tops[i - 1]!) > 0.5) moves++;
  expect(moves, `${how}: the body's top changed ${moves} times (once is a jump): ${tops.map(Math.round).join(', ')}`).toBe(1);
  await settledClear(page);
  expectClear(await clear(page), how);
}

for (const [name, reduced] of [['motion not reduced', 'no-preference'], ['reduced motion', 'reduce']] as const) {
  test.describe(`the post is brought clear of the dock, wide, ${name}`, () => {
    test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: reduced });
    test('pressing the ghost on a post low in the window', async ({ page }) => {
      await lowThenPress(page, 0.75, false);
      expectClear(await clear(page), 'ghost');
    });
    test('the Draw tile on a wall', async ({ page }) => {
      await lowThenPress(page, 0.75, true);
      expectClear(await clear(page), 'Draw tile');
    });
  });
}

/* Motion is not reduced, so a smooth scroll would show. The page must not glide to the post: a press made while it moves lands on whatever is under the pointer then. */
for (const [where, viewport] of [['wide', { width: 1280, height: 800 }], ['on a phone', null]] as const) {
  test.describe(`the post jumps clear of the dock at once, ${where}`, () => {
    const { defaultBrowserType: _browser, ...pixel } = devices['Pixel 7'];
    test.use(viewport ? { viewport, reducedMotion: 'no-preference' } : { ...pixel, reducedMotion: 'no-preference' });
    /*
     * Wide, the body's top goes at 60% of the window: low enough that the dock (351px over an 800px window) covers the body. (Until post bodies kept their
     * min-height, the page was too short to put the post that low at all.) The Draw tile is at the body's foot, so for it the body goes higher: low enough that the
     * dock covers its foot, and high enough that the tile is clear of the HUD. Lower, the HUD covers the tile, so the click's own scroll to reach it would be the
     * post's first move.
     */
    const share = viewport ? 0.6 : 0.7;
    const tileShare = viewport ? 0.25 : 0.35;
    test('pressing the ghost on a post low in the window', async ({ page }) => {
      await expectJump(page, share, false, 'ghost');
    });
    test('the Draw tile on a wall', async ({ page }) => {
      await expectJump(page, tileShare, true, 'Draw tile');
    });
  });
}

test.describe('the post is brought clear of the dock, on a phone', () => {
  const { defaultBrowserType: _browser, ...pixel } = devices['Pixel 7'];
  test.use({ ...pixel });
  test('pressing the ghost on a post low in the window', async ({ page }) => {
    await lowThenPress(page, 0.7, false);
    expectClear(await clear(page), 'ghost');
  });
  test('the Draw tile', async ({ page }) => {
    await lowThenPress(page, 0.7, true);
    expectClear(await clear(page), 'Draw tile');
  });
  test('reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await lowThenPress(page, 0.7, false);
    expectClear(await clear(page), 'ghost, reduced');
  });
});

/*
 * The HUD's peek (the "Playing · post #N" tag and the hand's card) hangs up over the dock's right edge on the wide layout, and takes no pointer, so elementFromPoint cannot
 * see it: no dock button's box may meet the box of the tag or of the card, expanded or folded. (Below the wide layout there is no peek, and there is nothing to meet.)
 */
for (const width of [1024, 1280, 1600]) {
  test.describe(`the HUD's peek covers no dock control, ${width}px`, () => {
    test.use({ viewport: { width, height: 800 }, reducedMotion: 'reduce' });
    /** The peek's visible boxes against every dock button's: what meets, and how many peek boxes there were to meet. */
    const met = (page: Page) => page.evaluate(() => {
      const dock = document.querySelector('.kb-graffiti-dock')!;
      const peeks = [...document.querySelectorAll('.kb-hand-armed, .kb-hand-peek-card')].map((e) => ({ name: e.className, r: e.getBoundingClientRect() })).filter((p) => p.r.width > 0);
      const meets = [...dock.querySelectorAll<HTMLElement>('button, [role="tab"]')].flatMap((b) => {
        const r = b.getBoundingClientRect();
        if (r.height === 0) return [];
        return peeks.filter(({ r: p }) => r.left + 2 < p.right && r.right - 2 > p.left && r.top + 2 < p.bottom && r.bottom - 2 > p.top).map((p) => `${b.getAttribute('aria-label') ?? b.textContent?.trim()} meets ${p.name}`);
      });
      return { meets, peeks: peeks.length };
    });
    /** Wide enough, the peek is on screen and clear of every button; narrower, there is none, and the check says so rather than pass on nothing. */
    async function clearOfPeek(page: Page, how: string): Promise<void> {
      const peeking = width >= 1280;
      if (peeking) await expect(peek(page, `Playing · post #${POST}`).first()).toBeVisible();
      await expect.poll(async () => (await met(page)).peeks > 0, { message: `${how}: ${peeking ? 'the peek is shown' : 'no peek is shown at this width'}` }).toBe(peeking);
      expect((await met(page)).meets, `${how}: controls under the peek`).toEqual([]);
    }
    test('expanded and folded', async ({ page }) => {
      await dockOpen(page);
      await clearOfPeek(page, 'expanded');
      await dock(page).getByRole('button', { name: 'Hide tools' }).click();
      await expect(dock(page).getByRole('tab')).toHaveCount(0);
      await clearOfPeek(page, 'folded');
    });
    if (width === 1280) {
      test('the hand opened and put away again over the open dock', async ({ page }) => {
        await dockOpen(page);
        await clearOfPeek(page, 'before');
        const hand = page.getByRole('dialog', { name: 'Your hand' });
        await page.getByRole('button', { name: /^Hand, \d+ postcards?/ }).click();
        await expect(hand).toBeVisible();
        /* The hand's own close control is not offered while a card is playing; the HUD's Hand button, which reads "open", puts it away. */
        await page.getByRole('button', { name: /^Hand, \d+ postcards?, open$/ }).click();
        await expect(hand).toBeHidden();
        await expect(dock(page)).toBeVisible();
        await clearOfPeek(page, 'after the hand closed');
      });
    }
  });
}

/*
 * A tag's frame is held to its post (issue #1259; engine/rules/frame.ts): the fake refuses, as the act function does, a box taller than the post could lay out and an
 * image group wider than its box. A real tag made through the Draw tile, on the demo's short post and on a long one, at a phone's width and a wide desktop's, at the
 * smallest and the largest text size Settings offers, lands, and the box it was counted in is the body's own box as Compose measured it.
 */
const LONG_WORDS = Array.from({ length: 8 }, (_, i) => `Paragraph ${i + 1}. ` + 'The quick brown fox jumps over the lazy dog while everyone on the board argues about whether the sprite sheet is any good at all. '.repeat(3)).join('\n\n');
for (const width of [320, 1600]) for (const size of [100, 200] as const) for (const [what, body] of [['the demo post', null], ['a long post', LONG_WORDS]] as const) {
  test.describe(`an honest tag lands, ${width}px at ${size}% text, on ${what}`, () => {
    test.use({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    test('its frame is held to the post and passes', async ({ page }) => {
      await world(page, SMALL, 'hooligan', body);
      await openThread(page);
      await expect.poll(() => inked(page)).toBeGreaterThan(100);
      if (size !== 100) await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
      const measured = await post(page).locator('.kb-act-main').evaluate((el) => {
        const px = parseFloat(getComputedStyle(el).fontSize);
        return { w: el.clientWidth / px, h: el.clientHeight / px };
      });
      const draws = () => page.evaluate(async () => { const w = globalThis as E2eWindow; return (await w.__kbFake.surfaceActs(await w.__kbWall!))!.acts.filter((a) => a.kind === 'draw'); });
      const before = (await draws()).length;
      await post(page).getByRole('button', { name: 'Draw' }).click();
      await dock(page).getByRole('radio', { name: 'Fat' }).click();
      /* One stroke over the words near the top and one lower down, within the window (the surface is brought to its top, and a long post's runs far below it). */
      const tall = (await surface(page).boundingBox())!.height;
      await stroke(page, 40 / tall, 0.1, 0.9);
      await stroke(page, Math.min(0.85, 500 / tall), 0.1, 0.9);
      await dock(page).getByRole('button', { name: 'Tag it' }).click();
      await expect(dock(page)).toBeHidden();
      const after = await draws();
      expect(after.length, 'the tag landed').toBe(before + 1);
      const box = (after.at(-1)!.payload as { box: { w: number; h: number } }).box;
      expect(box.w).toBeCloseTo(measured.w, 1);
      expect(box.h).toBeCloseTo(measured.h, 1);
    });
  });
}

test.describe('a crafted frame, wide', () => {
  test.use({ viewport: { width: 1280, height: 1100 }, reducedMotion: 'reduce' });
  test('a box far taller than the post, sent to the data directly, is refused in the words that say it is bigger than the post, and nothing lands', async ({ page }) => {
    await world(page, SMALL);
    await openThread(page);
    const answer = await page.evaluate(async () => {
      const w = globalThis as E2eWindow;
      const strokes = Array.from({ length: 10 }, (_, i) => ({ can: 'black', cap: 'fat', points: [[-29, -18 + i * 4], [29, -18 + i * 4]] }));
      const before = (await w.__kbFake.surfaceActs(await w.__kbWall!))!.acts.length;
      const drawn = await w.__kbFake.draw(await w.__kbWall!, w.__kbDemo.characters.hooligan, { box: { w: 200, h: 2000 }, groups: [{ at: [0.5, 0.01], anchor: { kind: 'box' }, unit: 'em', strokes }] });
      return { drawn, same: (await w.__kbFake.surfaceActs(await w.__kbWall!))!.acts.length === before };
    });
    expect(answer.drawn).toMatchObject({ ok: false, error: 'That tag is drawn bigger than this post. Reload it and tag again.' });
    expect(answer.same).toBe(true);
  });
});

/** One frame of the page: whether a drawing is going on, whether the spray can is in sight, and the solid px on the wall. */
type SprayFrame = { readonly on: boolean; readonly can: boolean; readonly solid: number };
type SprayWindow = E2eWindow & { __kbFrames?: SprayFrame[] };

/*
 * A drawing that arrives is sprayed on (docs/plans/2026-12-23-graffiti-spray-on-design.md), with motion on, so the canvas is read as it goes. The can's sound takes as long as the drawing
 * does; here the canvas is what is read.
 */
test.describe('a drawing that arrives', () => {
  test.use({ viewport: { width: 1280, height: 1100 }, reducedMotion: 'no-preference' });

  test('another player\'s drawing is part way on, then whole, and a scrub of it holds', async ({ page }) => {
    await world(page, SMALL);
    await openThread(page);
    await wallInk(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    /* The effect puts a drawing up whole while its observer's last word is that the wall is off the screen, and on a slow browser the drawing could land before the frame that reports this scroll.
       This observer is newer than the effect's, so once it answers the effect's has. */
    await post(page).locator('.kb-graffiti-frame').evaluate((el) => new Promise<void>((resolve) => {
      const watch = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { watch.disconnect(); resolve(); } });
      watch.observe(el);
    }));
    await expect.poll(() => inked(page, SOLID)).toBeGreaterThan(100);
    const before = await inked(page, SOLID);
    /* The page is read every frame from here on, the can too: a look from outside could come after a drawing that is on in under a second (issue #2546). */
    await page.evaluate(([n, min]) => {
      const w = globalThis as SprayWindow;
      w.__kbFrames = [];
      const read = () => {
        const root = document.querySelector<HTMLElement>(`#post-${n} .kb-graffiti`)!;
        const c = document.querySelector<HTMLCanvasElement>(`#post-${n} .kb-graffiti-ink`)!;
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let solid = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i]! > min!) solid++;
        const can = document.querySelector<HTMLElement>('[data-kb-spray-can]');
        const at = can?.getBoundingClientRect();
        w.__kbFrames!.push({ on: Boolean(root.dataset.kbSpraying), can: at !== undefined && at.width > 0 && at.height > 0 && getComputedStyle(can!).visibility === 'visible', solid });
        if (w.__kbFrames!.length < 600) requestAnimationFrame(read);
      };
      requestAnimationFrame(read);
    }, [POST, SOLID] as const);
    await page.evaluate(async (box) => {
      const w = globalThis as E2eWindow;
      const fake = w.__kbFake, v = w.__kbDemo;
      const rows = [0.25, 0.6].map((y) => ({ can: 'cyan', cap: 'fat', points: [[(0.1 - 0.5) * box.w, (y - 0.5) * box.h], [(0.9 - 0.5) * box.w, (y - 0.5) * box.h]] }));
      fake.signInAs(v.other);
      const drawing = fake.draw(await w.__kbWall!, v.characters.spritey, { box, groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: rows }] });
      fake.signInAs(v.me);
      const drawn = await drawing;
      if (!drawn.ok) throw new Error(drawn.error);
    }, BOX);
    const recorded = () => page.evaluate(() => (globalThis as SprayWindow).__kbFrames!);
    await expect.poll(async () => {
      const seen = await recorded();
      const start = seen.findIndex((f) => f.on);
      return start < 0 ? 'not started' : seen.slice(start).some((f) => !f.on) ? 'done' : 'going on';
    }, { message: 'the drawing goes on, then is done' }).toBe('done');
    await expect(post(page).locator('.kb-graffiti')).not.toHaveAttribute('data-kb-spraying');
    await expect(page.locator('[data-kb-spray-can]')).toHaveCount(0);
    const whole = await inked(page, SOLID);
    const width = () => wallInk(page).evaluate((c) => (c as HTMLCanvasElement).width);
    const wide = await width();
    const frames = await recorded();
    const going = frames.filter((f) => f.on);
    const partWay = going.filter((f) => f.solid > before * 1.05 && f.solid < whole * 0.9);
    expect(partWay.length, `part way on: ${before} before, ${whole} whole, ${going.map((f) => f.solid).join(' ')}`).toBeGreaterThan(0);
    expect(partWay.some((f) => f.can), 'the spray can is in sight while the drawing is part way on').toBe(true);
    /* It only ever goes on: never whole before it starts, never losing paint. */
    const all = frames.map((f) => f.solid);
    expect(all.filter((s, i) => i > 0 && s < all[i - 1]! - 20)).toEqual([]);
    /* A scrub of it holds: the paint stays thinned. */
    await hold(page, 'Hold to scrub', 6000);
    /* The Lens narrows the post while it is open, and a narrower wall has fewer px of the same paint. The wall is drawn at its full width again only once the page has reported the
       change of size, a frame or more after the Lens has gone, so the paint is counted from then on, at the width `whole` was counted at (issue #2639). */
    await expect.poll(width, { message: 'the wall is as wide as before the Lens opened' }).toBe(wide);
    await expect.poll(() => inked(page, SOLID)).toBeLessThan(whole * 0.9);
    const scrubbed = await inked(page, SOLID);
    await page.waitForTimeout(2000);
    expect(await inked(page, SOLID)).toBeLessThanOrEqual(scrubbed);
  });
});

/*
 * A tag wider than the post is shrunk to fit it, and the sponge with it, so a wash takes the same paint on every screen and by the server's count (issue #2639): before, a tag washed clean
 * on a phone was still there for a wide screen, and still counted.
 */
test.describe('a tag washed clean on a phone', () => {
  test.use({ viewport: { width: 390, height: 1000 }, reducedMotion: 'reduce' });

  test('is clean on a desktop, and no longer counts', async ({ page }) => {
    test.setTimeout(60_000);
    const counted = () => page.evaluate(async () => { const w = globalThis as E2eWindow; return (await w.__kbFake.surfaceActs(await w.__kbWall!))!.covered; });
    await world(page, SMALL);
    await openThread(page);
    await wallInk(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect.poll(() => inked(page)).toBeGreaterThan(1000);
    const before = await inked(page), cells = await counted();
    expect(cells).toBeGreaterThan(500);
    await post(page).locator('.kb-mark[data-kb-card="graffiti"]:not(.kb-ghost-mark)').click();
    const lens = page.getByRole('dialog', { name: 'Cards on this post' });
    await lens.getByRole('button', { name: 'Wash', exact: true }).focus();
    await page.keyboard.down('Space');
    await expect.poll(() => inked(page), { timeout: 30_000, message: 'the phone\'s wall is clean' }).toBeLessThan(before * 0.02);
    /* What is left past here is under a cell of the phone's paint: the sweep is given time to take it, and stops by itself. */
    await page.waitForTimeout(2000);
    await page.keyboard.up('Space');
    await page.keyboard.press('Escape');
    await expect(lens).toBeHidden();
    await expect.poll(counted, { message: 'the cells counted once the wash is saved' }).toBeLessThan(cells * 0.01);
    await page.setViewportSize({ width: 1280, height: 1000 });
    /* Counted once the wall is drawn at the wide post's width, not on the phone's canvas (a wall with no paint may have none). */
    await expect.poll(() => wallInk(page).evaluateAll((all) => all.every((el) => (el as HTMLCanvasElement).width > 900)), { message: 'the wall is drawn at the wide post\'s width' }).toBe(true);
    expect(await inked(page), 'the paint a desktop shows').toBeLessThan(before * 0.05);
  });
});

test('while settlement is late, whose note makes the HUD taller, a small phone at 200% text still has room for the drawing tools and a part of the page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    let held: Fake | undefined;
    Object.defineProperty(globalThis, '__kbFake', {
      configurable: true,
      get: () => held,
      set: (fake: Fake) => { held = fake; fake.seed.job('kayfabb-settle', { lastOkAt: new Date(Date.now() - 3 * 86_400_000).toISOString() }); },
    });
  });
  await world(page, SMALL);
  await openThread(page);
  await page.getByRole('button', { name: /^Draw/u }).first().click();
  await expect(dock(page)).toBeVisible();
  await page.evaluate(() => document.documentElement.setAttribute('data-kb-text-size', '200'));
  await expect(page.locator('.kb-hud-late')).toBeVisible();
  const room = () => page.evaluate(() => {
    const d = document.querySelector('.kb-graffiti-dock')!.getBoundingClientRect();
    return { tools: Math.round(d.height), page: Math.round(d.top), foot: Math.round(d.bottom - document.querySelector('.kb-hud')!.getBoundingClientRect().top) };
  });
  await expect.poll(async () => (await room()).tools, { message: 'two rows of tools at least' }).toBeGreaterThanOrEqual(120);
  const at = await room();
  expect(at.page, 'the page shows above the tools').toBeGreaterThanOrEqual(60);
  expect(Math.abs(at.foot), 'the tools stand on the strip').toBeLessThanOrEqual(1);
});
