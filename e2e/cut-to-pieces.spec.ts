import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';
import { effectsLoaded } from './settled.ts';
import { throttle } from './throttle.ts';

/**
 * Cut to Pieces in a browser (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 6). The puzzle, its words and the cover's own conditions are Vitest's (instances/divided-world/ui/cut-to-pieces/);
 * what is here is what only a browser decides: a finger's drag against the page's scroll, what stands under the pointer, the row's real heights, which words the ink really covers, and the post's own words
 * pressed once it is whole. The cases run in the app, with a post seeded through `__kbFake` (the e2e build's hook), the post Mrs. Hooligan's and the cut Spritey's.
 */
test.use({ bypassCSP: true });
test.beforeEach(async ({ page }) => { await throttle(page); });

const TAG = 'CASTLE-IN-PIECES';
const WORDS = `${TAG} I would like to formally announce that Double Dash is the greatest game ever made and nobody can tell me otherwise.\n\nA second paragraph says that again, slowly, for whoever was scrolling quickly past the first.`;
const KEY = '00000000-0000-4000-8000-00000000c017';
const PHONE = devices['Pixel 7'];

const article = (page: Page) => page.locator('article', { has: page.locator('.kb-row-cover, .kb-act-main', { hasText: TAG }) }).last();
const cut = (page: Page) => page.locator('.dw-cut');
const board = (page: Page) => page.getByRole('application', { name: 'This post, in pieces' });
const said = (page: Page) => cut(page).getByRole('status');
/* The live row's: each piece's copy holds one like it, later in the page. */
const main = (page: Page) => page.locator('[data-kb-post-row]', { hasText: TAG }).first().locator('> .kb-act-main');

interface Opts { readonly pieces?: 12 | 24 | 48; readonly body?: string; readonly ink?: boolean; readonly reduced?: boolean; readonly spun?: 'live' | 'moment' }

/**
 * Opens a thread with a cut post and room to scroll on both sides of it, and puts the row in the middle of the window. `spun`: a thread spun from it instead, whose ORIGIN box shows the post as it is now (spun from the
 * post) or as it was at the play (spun from the card).
 */
async function open(page: Page, { pieces = 12, body = WORDS, ink = false, reduced = true, spun }: Opts = {}): Promise<void> {
  if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => { try { sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ gameSound: 'off' })); } catch { /* not kept */ } });
  await page.goto('/b/general?seed=cut-to-pieces');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const thread = await page.evaluate(async ({ pieces: count, body: words, ink: inked, id, spun: from }) => {
    const w = globalThis as E2eWindow;
    const { characters } = w.__kbDemo;
    const made = w.__kbFake.seed.thread('general', characters.spritey, 'In pieces', 'The thread the puzzle is in.');
    const filler = () => { for (let i = 0; i < 3; i++) w.__kbFake.seed.post(made.thread, characters.spritey, `Filler ${i + 1}: ${'ordinary words '.repeat(60)}`); };
    filler();
    const post = w.__kbFake.seed.post(made.thread, characters.hooligan, words);
    filler();
    if (inked) w.__kbFake.seed.card(characters.spritey, post, 'whoops', { layer: 1, live: true, config: { color: '#ff2bd6', seed: 20261228 }, message: 'Whoops' });
    const play = w.__kbFake.seed.card(characters.spritey, post, 'cut-to-pieces', { layer: 2, live: true, config: { pieces: count }, message: 'Some assembly required', id });
    if (!from) return made.thread;
    const answer = await w.__kbFake.spin(from === 'live' ? post : play, characters.hooligan, 'Spun off', 'Taking this elsewhere.');
    if (!answer.ok) throw new Error(answer.error);
    return answer.value.thread.id;
  }, { pieces, body, ink, id: KEY, spun });
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  /* A moment's card is thrown again once its box is in view. */
  if (spun) await page.locator('.kb-origin').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(cut(page)).toBeVisible({ timeout: 20_000 });
  await board(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  if (ink && reduced) await effectsLoaded(page, '.kb-whoops[data-kb-pictures="1"]');
  if (reduced) await heap(page, pieces);
}

/** Until the pieces lie in their heap, each with its copy. */
async function heap(page: Page, pieces: number): Promise<void> {
  await expect(cut(page)).toHaveAttribute('data-phase', 'heap', { timeout: 25_000 });
  await expect(cut(page).locator('[data-dw-still]')).toHaveCount(pieces, { timeout: 25_000 });
  await expect(cut(page).locator('[data-kb-loading]')).toHaveCount(0);
}

interface Lying { readonly n: number; readonly from: { readonly x: number; readonly y: number }; readonly by: { readonly x: number; readonly y: number } }
/** The loose pieces whose middle can be pressed where it lies, farthest from its place first: where to press, and how far its place is from there. */
const loose = (page: Page) => page.evaluate((key): Lying[] => {
  const kept = JSON.parse(localStorage.getItem(`kb-reader:${key}`)!) as { cols: number; rows: number; at: ([number, number] | null)[] };
  const b = document.querySelector('.dw-cut-board')!.getBoundingClientRect();
  return kept.at.flatMap((at, n) => {
    if (!at) return [];
    const from = { x: b.left + (at[0] + 0.5 / kept.cols) * b.width, y: b.top + (at[1] + 0.5 / kept.rows) * b.height };
    const home = { x: b.left + ((n % kept.cols) + 0.5) * b.width / kept.cols, y: b.top + (Math.floor(n / kept.cols) + 0.5) * b.height / kept.rows };
    if (from.y < 0 || from.y > innerHeight || document.elementFromPoint(from.x, from.y)?.closest('[data-dw-piece]')?.getAttribute('data-dw-piece') !== String(n)) return [];
    return [{ n, from, by: { x: home.x - from.x, y: home.y - from.y } }];
  }).sort((a, z) => Math.hypot(z.by.x, z.by.y) - Math.hypot(a.by.x, a.by.y));
}, KEY);

/** A finger down at a point, moved by so much in steps and up. */
async function finger(cdp: CDPSession, from: { x: number; y: number }, by: { x: number; y: number }): Promise<void> {
  const at = (share: number) => [{ x: from.x + by.x * share, y: from.y + by.y * share }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 8) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Solves what is left by keys alone, reading where each piece belongs off its number. */
async function solveByKeys(page: Page, each: (n: number) => Promise<void> = async () => {}): Promise<void> {
  await board(page).focus();
  await page.keyboard.press('ArrowRight');
  for (;;) {
    const piece = cut(page).locator('[data-dw-piece][data-at]');
    if (await piece.count() === 0) return;
    const n = Number(await piece.getAttribute('data-dw-piece'));
    await each(n);
    await page.keyboard.press('Enter');
    const spot = cut(page).locator('.dw-cut-spot');
    await expect(spot).toBeVisible();
    const { across, down } = await spot.evaluate((el, [key, piece]) => {
      const { cols, rows } = JSON.parse(localStorage.getItem(`kb-reader:${key}`)!) as { cols: number; rows: number };
      const s = el as HTMLElement, b = s.closest<HTMLElement>('.dw-cut-board')!;
      return { across: (piece % cols) - Math.round(s.offsetLeft / (b.offsetWidth / cols)), down: Math.floor(piece / cols) - Math.round(s.offsetTop / (b.offsetHeight / rows)) };
    }, [KEY, n] as const);
    for (let i = 0; i < Math.abs(across); i++) await page.keyboard.press(across > 0 ? 'ArrowRight' : 'ArrowLeft');
    for (let i = 0; i < Math.abs(down); i++) await page.keyboard.press(down > 0 ? 'ArrowDown' : 'ArrowUp');
    await page.keyboard.press('Enter');
  }
}

test.describe('by finger', () => {
  test.use({ viewport: PHONE.viewport, userAgent: PHONE.userAgent, deviceScaleFactor: 1, isMobile: true, hasTouch: true });

  test('the puzzle\'s buttons are drawn as small as the post\'s own, and each takes a press 44 px each way that is its alone', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Solve by words' }).tap();
    const buttons = cut(page).locator('.dw-cut-foot button');
    await expect(buttons).toHaveCount(8);
    await cut(page).locator('.dw-cut-foot').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const quote = await page.getByRole('button', { name: 'Quote', exact: true }).first().evaluate((el) => (el as HTMLElement).offsetHeight);
    for (const button of await buttons.all()) {
      const { name, tall, wide, high } = await button.evaluate((el) => {
        const b = el.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2;
        const takes = (px: number, py: number) => document.elementFromPoint(px, py)?.closest('button') === el;
        const reach = (dx: number, dy: number) => { let n = 0; while (n < 200 && takes(x + dx * (n + 1), y + dy * (n + 1))) n++; return n; };
        return { name: el.textContent, tall: (el as HTMLElement).offsetHeight, wide: reach(-1, 0) + reach(1, 0) + 1, high: reach(0, -1) + reach(0, 1) + 1 };
      });
      expect(tall, `${name} is drawn no taller than Quote`).toBeLessThanOrEqual(quote);
      expect(wide, `${name} across`).toBeGreaterThanOrEqual(44);
      expect(high, `${name} down`).toBeGreaterThanOrEqual(44);
    }
  });

  test('a drag of a loose piece clicks it in and leaves the page where it was, and a drag of the bare table scrolls the page', async ({ page }) => {
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    /* One that goes up or down the page by more than a scroll's slop. */
    const piece = (await loose(page)).find((p) => Math.abs(p.by.y) > 40)!;
    expect(piece, 'some piece lies above or below its place').toBeDefined();
    const before = await page.evaluate(() => scrollY);
    await finger(cdp, piece.from, piece.by);
    await expect(cut(page).locator(`[data-dw-piece="${piece.n}"]`)).toHaveAttribute('data-in', 'true');
    await expect(cut(page)).toContainText('1 of 12 in place');
    expect(await page.evaluate(() => scrollY), 'the page stayed').toBe(before);

    const bare = await board(page).evaluate((el) => {
      const b = el.getBoundingClientRect();
      for (let y = b.bottom - 6; y > b.top; y -= 6) for (let x = b.left + 6; x < b.right; x += 6) if (!document.elementFromPoint(x, y)?.closest('[data-dw-piece][data-in="false"]') && document.elementFromPoint(x, y)?.closest('.dw-cut-board')) return { x, y };
      return null;
    });
    expect(bare, 'there is bare table for a finger').not.toBeNull();
    await finger(cdp, bare!, { x: 0, y: -120 });
    await expect.poll(() => page.evaluate(() => scrollY), { message: 'the page scrolled' }).toBeGreaterThan(before + 40);
  });
});

test('a lifted piece stays under the pointer as far as it is dragged', async ({ page }) => {
  await open(page, { pieces: 24 });
  const piece = (await loose(page))[0]!;
  const box = () => cut(page).locator(`[data-dw-piece="${piece.n}"]`).evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(piece.from.x, piece.from.y);
  await page.mouse.down();
  for (const share of [0.3, 0.7]) {
    await page.mouse.move(piece.from.x + piece.by.x * share, piece.from.y + piece.by.y * share);
    await expect.poll(async () => { const at = await box(); return Math.hypot(at.x - piece.from.x - piece.by.x * share, at.y - piece.from.y - piece.by.y * share); }, { message: 'how far its middle is from the pointer' }).toBeLessThan(2);
  }
  await page.mouse.up();
});

test('until the blade the live post is what shows, from before the puzzle has loaded, and then its copies are, with no table seen before the burst', async ({ page }) => {
  /* The puzzle's code comes late, as on a slow phone. */
  await page.route(/\/Cover-[^/]*\.js/, async (route) => { await new Promise((r) => { setTimeout(r, 400); }); await route.continue(); });
  await page.addInitScript(() => {
    const seen: Record<string, number[]> = {};
    const tables: Record<string, Set<string>> = {};
    const blank = { frames: 0, loading: 0 };
    Object.assign(window, { seenBy: seen, tablesBy: tables, blankFor: blank });
    const look = () => {
      const el = document.querySelector('.dw-cut');
      const hole = el?.querySelector('.dw-cut-hole');
      if (el && hole) (seen[el.getAttribute('data-phase')!] ??= []).push(Number(getComputedStyle(hole).opacity));
      if (el) (tables[el.getAttribute('data-phase')!] ??= new Set()).add(getComputedStyle(el.querySelector('.dw-cut-board')!).backgroundColor);
      if (document.querySelector('.kb-row-cover > .kb-row-cover-wait')) blank.frames++;
      if (document.querySelector('.kb-row-cover') && !el) blank.loading++;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await open(page, { reduced: false });
  await heap(page, 12);
  const seen = await page.evaluate(() => (window as unknown as { seenBy: Record<string, number[]> }).seenBy);
  expect(Object.keys(seen)).toEqual(['whole', 'glimpse', 'slice', 'burst', 'heap']);
  for (const phase of ['whole', 'glimpse']) expect(Math.max(...seen[phase]!), `no copy is drawn over the post while it is ${phase}`).toBe(0);
  for (const phase of ['slice', 'burst', 'heap']) expect(Math.min(...seen[phase]!), `the copies stand in the ${phase}`).toBe(1);
  const { tables, blank } = await page.evaluate(() => {
    const at = window as unknown as { tablesBy: Record<string, Set<string>>; blankFor: { frames: number; loading: number } };
    return { tables: Object.fromEntries(Object.entries(at.tablesBy).map(([phase, colors]) => [phase, [...colors]])), blank: at.blankFor };
  });
  /* The copies may be painted a frame after they are shown, so what is under them until they fly is the live post. */
  for (const phase of ['whole', 'glimpse', 'slice']) expect(tables[phase], `the table is clear in the ${phase}`).toEqual(['rgba(0, 0, 0, 0)']);
  expect(tables['burst']).not.toContain('rgba(0, 0, 0, 0)');
  expect(blank.loading, 'the puzzle was still loading for some frames').toBeGreaterThan(5);
  expect(blank.frames, 'frames with the post hidden while it did').toBe(0);
});

test('12 pieces are solved by keys, a carried piece above the rest, and the post\'s own words are then pressed and selected', async ({ page }) => {
  await open(page);
  let looked = false;
  await board(page).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const levels = await cut(page).evaluate((el) => {
    const level = (of: Element) => Number(getComputedStyle(of).zIndex);
    const pieces = [...el.querySelectorAll('[data-dw-piece]')];
    return { carried: pieces.filter((p) => p.hasAttribute('data-carried')).map(level), rest: Math.max(...pieces.filter((p) => !p.hasAttribute('data-carried')).map(level)) };
  });
  expect(levels.carried, 'one piece is carried').toHaveLength(1);
  expect(levels.carried[0], 'and it stands above every other').toBeGreaterThan(levels.rest);
  await page.keyboard.press('Escape');

  await solveByKeys(page, async () => {
    if (looked) return;
    looked = true;
    expect(await main(page).evaluate((el) => el.closest('[inert]') !== null), 'in pieces, the post is out of reach').toBe(true);
  });
  await expect(cut(page)).toHaveCount(0);
  await expect(article(page).getByRole('button', { name: 'Quote', exact: true }).first()).toBeEnabled();
  const word = await main(page).evaluate((el, tag) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const from = node.textContent!.indexOf('announce');
      if (!node.textContent!.includes(tag) || from < 0) continue;
      const range = document.createRange();
      range.setStart(node, from); range.setEnd(node, from + 'announce'.length);
      const r = range.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }
    return null;
  }, TAG);
  await page.mouse.dblclick(word!.x, word!.y);
  expect(await page.evaluate(() => getSelection()?.toString().trim())).toBe('announce');
});

test('a piece says the words that show on it, and none that the ink covers', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 });
  await open(page, { ink: true });
  /* What the ink covers, read off the live row as it is painted with the puzzle out of the way: each word that lies in one cell, with the share of its box that is ink's pink. */
  await cut(page).evaluate((el) => { (el as HTMLElement).style.visibility = 'hidden'; });
  const shot = (await page.screenshot()).toString('base64');
  await cut(page).evaluate((el) => { (el as HTMLElement).style.visibility = ''; });
  const words = await main(page).evaluate(async (el, [key, png]) => {
    const { cols, rows } = JSON.parse(localStorage.getItem(`kb-reader:${key}`)!) as { cols: number; rows: number };
    const b = document.querySelector('.dw-cut-board')!.getBoundingClientRect();
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width; canvas.height = image.height;
    const g = canvas.getContext('2d')!;
    g.drawImage(image, 0, 0);
    const found: { word: string; piece: number; covered: number }[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (n) => (n.parentElement!.closest('.kb-visually-hidden, .kb-marks') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
    for (let node = walk.nextNode(); node; node = walk.nextNode()) for (const m of node.textContent!.matchAll(/[A-Za-z]{4,}/g)) {
      const range = document.createRange();
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      const r = range.getBoundingClientRect();
      const col = (x: number) => Math.floor((x - b.left) / (b.width / cols)), line = (y: number) => Math.floor((y - b.top) / (b.height / rows));
      if (r.width === 0 || r.bottom > Math.min(b.bottom, innerHeight) || col(r.left - 1) !== col(r.right + 1) || line(r.top) !== line(r.bottom)) continue;
      const { data } = g.getImageData(Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height));
      let pink = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i]! > 120 && data[i + 1]! < 130 && data[i]! - data[i + 1]! > 60) pink++;
      found.push({ word: m[0], piece: line(r.top) * cols + col(r.left), covered: pink / (data.length / 4) });
    }
    return found;
  }, [KEY, shot] as const);
  const only = words.filter(({ word }) => words.filter((w) => w.word === word).length === 1);
  const clear = only.filter((w) => w.covered < 0.1), covered = only.filter((w) => w.covered > 0.9);
  expect(clear.length, 'the ink leaves some words clear').toBeGreaterThan(2);
  expect(covered.length, 'and covers some').toBeGreaterThan(2);

  const heard = new Map<number, string>();
  await board(page).focus();
  await page.keyboard.press('ArrowRight');
  while (heard.size < 12) {
    const n = Number(await cut(page).locator('[data-dw-piece][data-at]').getAttribute('data-dw-piece'));
    if (heard.has(n)) break;
    await expect(said(page)).toHaveText(/^Piece \d+ of 12\./);
    heard.set(n, (await said(page).textContent())!);
    await page.keyboard.press('ArrowRight');
  }
  expect(heard.size, 'the arrows go through every loose piece').toBe(12);
  for (const { word, piece } of clear) expect(heard.get(piece), `piece ${piece} says ${word}, which shows on it`).toMatch(new RegExp(`\\b${word}\\b`));
  const all = [...heard.values()].join(' ');
  for (const { word } of covered) expect(all, `${word} is under the ink`).not.toMatch(new RegExp(`\\b${word}\\b`));
});

test('ink that is still being built as the post is met is cut up finished, never as the flat circles that stand in for it', async ({ page }) => {
  /* Read as the blade starts, off the pieces' own pictures of the ink: how much of it is the layer's one flat color. */
  await page.addInitScript(() => {
    const look = async () => {
      const cover = document.querySelector('.dw-cut');
      if (cover?.getAttribute('data-phase') !== 'slice') { requestAnimationFrame(() => { void look(); }); return; }
      let flat = 0, all = 0;
      const read = (from: CanvasImageSource, w: number, h: number) => {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const x = c.getContext('2d')!;
        x.drawImage(from, 0, 0);
        const { data } = x.getImageData(0, 0, w, h);
        for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 250) { all++; if (Math.abs(data[i]! - 0xff) < 3 && Math.abs(data[i + 1]! - 0x2b) < 3 && Math.abs(data[i + 2]! - 0xd6) < 3) flat++; }
      };
      const urls: string[] = [];
      for (const ink of cover.querySelectorAll<HTMLElement>('[data-dw-piece] .kb-whoops-ink')) {
const url = /url\("([^"]+)"\)/u.exec(getComputedStyle(ink).backgroundImage)?.[1];
        if (url) urls.push(url); else if (ink instanceof HTMLCanvasElement && ink.width && ink.height) read(ink, ink.width, ink.height);
      }
      for (const url of new Set(urls)) { const image = new Image(); image.src = url; await image.decode(); read(image, image.width, image.height); }
      (globalThis as { inkRead?: unknown }).inkRead = { flat, all };
    };
    requestAnimationFrame(() => { void look(); });
  });
  await open(page, { pieces: 24, ink: true, reduced: false });
  const ink = await (await page.waitForFunction(() => (globalThis as { inkRead?: { flat: number; all: number } }).inkRead, null, { timeout: 40_000 })).jsonValue();
  expect(ink!.all, 'there is ink on the pieces').toBeGreaterThan(5000);
  expect(ink!.flat / ink!.all).toBeLessThan(0.05);
});

test('with motion reduced nothing of the pieces is seen until every one has the post on it, the ink on it included', async ({ page }) => {
  await page.addInitScript(() => {
    const seen = { filling: 0, bare: 0 };
    Object.assign(globalThis, { seenPieces: seen });
    const look = () => {
      if (document.querySelector('.dw-cut[data-phase="heap"]')) {
        const pieces = [...document.querySelectorAll('[data-dw-piece]')];
        /* Whatever in them can be seen, a copied picture's own `visibility` included, while any is without its copy. */
        const shows = pieces.filter((el) => [el, ...el.querySelectorAll('*')].some((part) => part.checkVisibility({ opacityProperty: true, visibilityProperty: true })));
        if (pieces.some((el) => !el.querySelector('[data-dw-still]'))) { seen.filling++; seen.bare = Math.max(seen.bare, shows.length); }
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await open(page, { pieces: 48, ink: true });
  await expect(cut(page).locator('[data-dw-piece="0"]')).toBeVisible();
  const seen = await page.evaluate(() => (globalThis as unknown as { seenPieces: { filling: number; bare: number } }).seenPieces);
  expect(seen.filling, 'frames looked at while the copies went in').toBeGreaterThan(3);
  expect(seen.bare, 'pieces seen while some had nothing on them').toBe(0);
});

for (const spun of ['live', 'moment'] as const) {
  test(`in a spun thread's ORIGIN box (${spun}) a loose piece hides what lies under it, as it does in a thread`, async ({ page }) => {
    await open(page, { pieces: 24, spun });
    await expect(page.locator('.kb-origin .dw-cut')).toBeVisible();
    await expect(page.locator('.kb-origin').getByRole('group', { name: 'As it landed' })).toHaveCount(spun === 'moment' ? 1 : 0);
    /* The middles of the pieces that lie whole over another. */
    const over = await cut(page).evaluate((el) => [...el.querySelectorAll('[data-dw-piece]')].flatMap((piece) => {
      const b = piece.getBoundingClientRect(), side = Math.min(b.width, b.height) * 0.25;
      const clip = { x: b.x + b.width / 2 - side / 2, y: b.y + b.height / 2 - side / 2, width: side, height: side };
      const at = [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]].map(([x, y]) => document.elementsFromPoint(clip.x + x! * side, clip.y + y! * side).flatMap((e) => (e.matches('[data-dw-hit]') ? [e.closest('[data-dw-piece]')!] : [])));
      return at.every((pieces) => pieces[0] === piece) && at.some((pieces) => pieces.length > 1) ? [{ n: piece.getAttribute('data-dw-piece')!, clip }] : [];
    }));
    expect(over.length, 'pieces that lie over others').toBeGreaterThan(2);
    for (const { n, clip } of over) {
      const lies = await page.screenshot({ clip });
      const alone = await page.addStyleTag({ content: `[data-dw-piece]:not([data-dw-piece="${n}"]) { opacity: 0 !important; } .dw-cut-board { background: #f0f !important; }` });
      expect((await page.screenshot({ clip })).equals(lies), `piece ${n} looks the same with nothing under it`).toBe(true);
      await alone.evaluate((el) => { (el as Element).remove(); });
    }
  });
}

test('a piece is dragged home in a spun thread\'s ORIGIN box', async ({ page }) => {
  await open(page, { spun: 'live' });
  const piece = (await loose(page))[0]!;
  await page.mouse.move(piece.from.x, piece.from.y);
  await page.mouse.down();
  await page.mouse.move(piece.from.x + piece.by.x, piece.from.y + piece.by.y, { steps: 8 });
  await page.mouse.up();
  await expect(cut(page).locator(`[data-dw-piece="${piece.n}"]`)).toHaveAttribute('data-in', 'true');
  await expect(cut(page)).toContainText('1 of 12 in place');
});

test('a long post is 560 px tall in pieces, its content area as tall as it was, and its full height once it is solved', async ({ page }) => {
  await open(page, { body: Array.from({ length: 40 }, (_, i) => `${i === 0 ? `${TAG} ` : ''}Paragraph ${i + 1}, with a word or two about every cup.`).join('\n\n') });
  const row = page.locator('[data-kb-post-row][data-dw-cut]');
  const tall = () => main(page).evaluate((el) => ({ area: (el as HTMLElement).offsetHeight, row: (el.closest('[data-kb-post-row]') as HTMLElement).offsetHeight, top: el.closest('[data-kb-post-row]')!.getBoundingClientRect().top }));
  const foot = await cut(page).locator('.dw-cut-foot').evaluate((el) => (el as HTMLElement).offsetHeight);
  const held = await tall();
  expect(await board(page).evaluate((el) => (el as HTMLElement).offsetHeight)).toBe(560);
  expect(held.row, 'the row is the picture and the foot').toBe(560 + foot);
  await solveByKeys(page);
  await expect(row).toHaveCount(0);
  const whole = await tall();
  expect(whole.row).toBeGreaterThan(1200);
  expect(whole.area, 'the content area kept its height while it was in pieces').toBe(held.area);
});

test('the card\'s cue stands whole over the puzzle, its top border inside the row', async ({ page }) => {
  await open(page);
  const cue = page.locator('[data-kb-post-row][data-dw-cut] > [data-kb-cue-slot] > .kb-cue');
  await expect(cue).toBeVisible();
  await expect(cue).toContainText('Put it back together!');
  const { bubble, row } = await cue.evaluate((el) => {
    const top = Math.min(...[el, ...el.querySelectorAll('*')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => r.top));
    return { bubble: top, row: el.closest('[data-kb-post-row]')!.getBoundingClientRect().top };
  });
  expect(bubble).toBeGreaterThanOrEqual(row);
});
