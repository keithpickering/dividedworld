/**
 * The deal (docs/plans/2026-11-27-season-two-cards-design.md, section 5.1), pure: which ads a load of AdFlock puts up and where, so that a flock covers the post's words rather
 * than piles up. Every box is in CSS px in the flock layer's own coordinates (the row plus the overhang, clipped there), its top-left the layer's.
 *
 * A words box with no area (nothing is laid out) has nothing to cover, so it deals nothing. A hand is drawn from the ads at random until their windows add up to `cover` of the words' box (a share over 1 allows for the overlap a jittered grid still leaves), and never
 * more than `most`; each takes one cell of a grid over the words, jittered inside it. The window sizes are estimates by look (`LOOK_SIZE`), which the CSS keeps its widths to; the
 * effect clamps a dragged window by its measured size.
 */
import type { Ad, Look } from './ads.ts';

export interface Box { readonly left: number; readonly top: number; readonly width: number; readonly height: number }
export interface Placed { readonly ad: Ad; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
interface Size { readonly width: number; readonly height: number }

/** A window's box by look, px: the width is the CSS's (adflock.css), the height is what its words usually make. */
export const LOOK_SIZE: Readonly<Record<Look, { readonly w: number; readonly h: number }>> = { classic: { w: 230, h: 190 }, loud: { w: 240, h: 205 }, chat: { w: 210, h: 165 }, slick: { w: 250, h: 210 }, keygen: { w: 320, h: 300 } };
/** A large ad's box, whatever its look: the width the CSS keeps (`.dw-ad[data-size="large"]`) and what its stage and words usually make. */
export const LARGE = { w: 320, h: 300 } as const;
/** The gap a window keeps from the layer's side when the layer is narrower than the window (adflock.css: `max-width: calc(100% - 8px)`). */
export const SIDE_GAP = 8;

/**
 * A window's size in a layer `layerWidth` wide and `layerHeight` tall. A window is never taller than the layer (the effect gives it `max-height` and scrolls its body), so in a short layer, the ORIGIN
 * box of a three-line post, no window overruns the layer's bottom border with its call to action clipped away: a window that cannot fit scrolls, and its controls stay inside.
 */
export function sizeOf(ad: Ad, layerWidth: number, layerHeight = Infinity): { w: number; h: number } {
  const own = ad.size === 'large' ? LARGE : LOOK_SIZE[ad.look];
  return { w: Math.max(1, Math.min(own.w, layerWidth - SIDE_GAP)), h: Math.max(1, Math.min(own.h, layerHeight)) };
}

/** Where a window of this size may stand: inside the layer, and at the layer's top or left where it is bigger than the layer. */
export function clampTo(layer: Size, win: { x: number; y: number; w: number; h: number }): { x: number; y: number } {
  return { x: Math.max(0, Math.min(layer.width - win.w, win.x)), y: Math.max(0, Math.min(layer.height - win.h, win.y)) };
}

function place(ad: Ad, layer: Size, cx: number, cy: number): Placed {
  const { w, h } = sizeOf(ad, layer.width, layer.height);
  return { ad, w, h, ...clampTo(layer, { x: cx - w / 2, y: cy - h / 2, w, h }) };
}

/** The ads in a random order (a Fisher-Yates shuffle). */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * A load's flock: at least one window, enough to cover `cover` of the words' box, at most `most` and at most one to an ad. Cells: a grid of the words' shape with a row to fill
 * in each, the last row's windows sharing the width among them, each centered in its cell and moved by up to a quarter of the cell either way.
 */
export function deal(ads: readonly Ad[], words: Box, layer: Size, settings: { readonly cover: number; readonly most: number }, random: () => number): Placed[] {
  const most = Math.min(Math.max(1, Math.floor(settings.most)), ads.length);
  if (most === 0 || words.width * words.height <= 0) return [];
  const need = words.width * words.height * settings.cover;
  const hand: Ad[] = [];
  let covered = 0;
  for (const ad of shuffled(ads, random)) {
    if (hand.length > 0 && (covered >= need || hand.length >= most)) break;
    const { w, h } = sizeOf(ad, layer.width, layer.height);
    covered += w * h;
    hand.push(ad);
  }
  const n = hand.length;
  const cols = Math.min(n, Math.max(1, Math.round(Math.sqrt(n * words.width / Math.max(1, words.height)))));
  const rows = Math.ceil(n / cols);
  const rh = words.height / rows;
  return hand.map((ad, i) => {
    const r = Math.floor(i / cols), c = i % cols;
    const inRow = r === rows - 1 ? n - cols * (rows - 1) : cols;
    const cw = words.width / inRow;
    return place(ad, layer, words.left + (c + 0.5) * cw + (random() - 0.5) * cw * 0.5, words.top + (r + 0.5) * rh + (random() - 0.5) * rh * 0.5);
  });
}

/** One window put somewhere on the words (a spawn): its center anywhere in the words' box. */
export function scatter(ad: Ad, words: Box, layer: Size, random: () => number): Placed {
  return place(ad, layer, words.left + random() * words.width, words.top + random() * words.height);
}
