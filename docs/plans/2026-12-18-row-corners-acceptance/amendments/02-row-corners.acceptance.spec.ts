import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

/**
 * The row's shape (docs/plans/2026-12-18-row-corners-plan.md, Task 1). A layer a post's row holds (a cover, a fill's layer, the landing's
 * flood, marked `data-kb-row-layer`) is clipped to the row's rounded corners where the row meets the thread frame's corners, so the
 * layer never paints square past the frame's rounded corner. It is read in a browser from the engine's own sheets (tokens, base, thread,
 * fold and landing, their `@import`s removed) by `document.elementFromPoint`, which a clip answers: a point outside the clipped corner
 * lands on whatever is under the layer, a point inside it lands on the layer. Points are offsets from the row's padding box.
 *
 * Each case is one row of the plan's table. A case that guards what holds today (a point that is not at a frame's rounded corner, a
 * layer marked to leave the clip, no radius) is marked [holds]; the rest fail on the base, where nothing clips.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'engine', 'ui');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8').replace(/@import[^;]*;/gu, '');
const sheet = ['tokens.css', 'base.css', 'thread/thread.css', 'thread/fold.css', 'cards/landing.css'].map(read).join('\n');

const post = (id: string, o: { fold?: 'open'; under?: boolean; layer?: string } = {}) =>
  `<article class="kb-act" id="${id}" data-kb-kind="post" data-kb-postbit="side"${o.fold ? ` data-kb-fold="${o.fold}"` : ''}${o.under ? ' data-kb-under=""' : ''}>` +
  (o.fold ? `<div class="kb-fold-bar" id="${id}-bar">bar</div>` : '') +
  `<div class="kb-act-grid" id="${id}-grid" data-kb-post-row>` +
  `<div class="kb-postbit">P</div><header class="kb-act-meta">m</header><div class="kb-act-main">words</div><div class="kb-act-foot">f</div><div class="kb-act-panels"></div>` +
  `${o.layer ?? ''}</div></article>`;
const HEAD = '<div class="kb-acts-head" aria-hidden="true"><span>Author</span><span>Message</span></div>';
const frame = (...rows: string[]) => `<div class="kb-acts">${rows.join('')}</div>`;
const phoneFrame = (...rows: string[]) => `<div class="kb-acts">${HEAD}${rows.join('')}</div>`;

const PAINT = 'inset:0;z-index:50;pointer-events:auto;background:#f0f';
/** A layer the test positions itself, with extra attributes. */
const layer = (extra = '') => `<div data-kb-row-layer${extra ? ` ${extra}` : ''} id="layer" style="position:absolute;${PAINT}"></div>`;
/** A layer positioned by its class alone (no inline position). */
const classed = (cls: string) => `<div class="${cls}" data-kb-row-layer id="layer" style="${PAINT}"></div>`;

/** A probe point: from the left (fx 0) or the right (fx 1) by dx, from the top (fy 0) or the bottom (fy 1) by dy, of the row's padding box. */
type Pt = { fx: 0 | 1; dx: number; fy: 0 | 1; dy: number };
const TL = (d: number): Pt => ({ fx: 0, dx: d, fy: 0, dy: d });
const TR = (d: number): Pt => ({ fx: 1, dx: d, fy: 0, dy: d });
const BL = (d: number): Pt => ({ fx: 0, dx: d, fy: 1, dy: d });
const BR = (d: number): Pt => ({ fx: 1, dx: d, fy: 1, dy: d });

async function hits(page: Page, width: number, markup: string, rowId: string, points: Pt[], radius: string): Promise<boolean[]> {
  await page.setViewportSize({ width, height: 900 });
  await page.setContent(`<!doctype html><html data-kb-room="${width <= 640 ? 'narrow' : 'wide'}"><style>${sheet}${radius}[data-kb-post-row]{position:relative}</style><body>${markup}</body>`);
  return page.evaluate(([id, pts]) => {
    const row = document.getElementById(id as string)!;
    const layerEl = row.querySelector('#layer')!;
    const r = row.getBoundingClientRect();
    const left = r.left + row.clientLeft, top = r.top + row.clientTop;
    return (pts as Pt[]).map((p) => {
      /* The point is offset by 1 less than the table's (1, h - 1 is the pixel one in from the far edge). */
      const x = left + (p.fx ? row.clientWidth - p.dx : p.dx);
      const y = top + (p.fy ? row.clientHeight - p.dy : p.dy);
      return document.elementFromPoint(x, y) === layerEl;
    });
  }, [rowId, points] as const);
}

const R8 = ':root{--kb-radius:8px}';
const DESK = 1280;

test('8px, last post side by side, bottom left: the corner pixel is clipped, a point inside the 7px curve is the layer', async ({ page }) => {
  const [corner, inside] = await hits(page, DESK, frame(post('a'), post('b', { layer: layer() })), 'b-grid', [BL(1), BL(4)], R8);
  expect.soft(corner, '(1, h - 1)').toBe(false);
  expect.soft(inside, '(4, h - 4)').toBe(true);
});

test('8px, last post side by side, bottom right: the corner pixel is clipped', async ({ page }) => {
  const [corner] = await hits(page, DESK, frame(post('a'), post('b', { layer: layer() })), 'b-grid', [BR(1)], R8);
  expect(corner, '(w - 1, h - 1)').toBe(false);
});

test('8px, first post side by side with no head: top left and top right are clipped', async ({ page }) => {
  const [tl, tr] = await hits(page, DESK, frame(post('a', { layer: layer() }), post('b')), 'a-grid', [TL(1), TR(1)], R8);
  expect.soft(tl, '(1, 1)').toBe(false);
  expect.soft(tr, '(w - 1, 1)').toBe(false);
});

test('[holds] 8px, first post, bottom left (not a frame corner): the layer reaches it', async ({ page }) => {
  const [bl] = await hits(page, DESK, frame(post('a', { layer: layer() }), post('b')), 'a-grid', [BL(1)], R8);
  expect(bl, '(1, h - 1)').toBe(true);
});

test('8px, a phone with the head, first post, top left: clipped', async ({ page }) => {
  const [tl] = await hits(page, 390, phoneFrame(post('a', { layer: layer() }), post('b')), 'a-grid', [TL(1)], R8);
  expect(tl, '(1, 1)').toBe(false);
});

test('[holds] 8px, an open fold on the first post (the bar takes the corners): the layer on the grid reaches (1, 1)', async ({ page }) => {
  const [tl] = await hits(page, DESK, frame(post('a', { fold: 'open', layer: layer() }), post('b')), 'a-grid', [TL(1)], R8);
  expect(tl, '(1, 1)').toBe(true);
});

test('8px, a nested reply last (data-kb-under): its left is indented, so the layer reaches (1, h - 1), and its right corner is clipped', async ({ page }) => {
  const [bl, br] = await hits(page, DESK, frame(post('a'), post('b', { under: true, layer: layer() })), 'b-grid', [BL(1), BR(1)], R8);
  /* The left of a nested reply is not the frame's corner, so the layer reaches it: this half holds on the base. */
  expect.soft(bl, '(1, h - 1)').toBe(true);
  expect.soft(br, '(w - 1, h - 1)').toBe(false);
});

test('[holds] 8px, last post, the layer also carries data-kb-leaves: it leaves the clip and reaches (1, h - 1)', async ({ page }) => {
  const [bl] = await hits(page, DESK, frame(post('a'), post('b', { layer: layer('data-kb-leaves') })), 'b-grid', [BL(1)], R8);
  expect(bl, '(1, h - 1)').toBe(true);
});

test('[holds] no radius, last post: the corners are square, the layer reaches (1, h - 1)', async ({ page }) => {
  const [bl] = await hits(page, DESK, frame(post('a'), post('b', { layer: layer() })), 'b-grid', [BL(1)], '');
  expect(bl, '(1, h - 1)').toBe(true);
});

/** The engine's own classes give the layer its position; the mark alone brings the clip. */
for (const cls of ['kb-row-cover', 'kb-row-layer', 'kb-landing-flood']) {
  test(`8px, last post, the layer is div.${cls}, marked, no inline position: clipped at the corner, reached inside the curve`, async ({ page }) => {
    const [corner, inside] = await hits(page, DESK, frame(post('a'), post('b', { layer: classed(cls) })), 'b-grid', [BL(1), BL(4)], R8);
    expect.soft(corner, '(1, h - 1)').toBe(false);
    expect.soft(inside, '(4, h - 4)').toBe(true);
  });
}
