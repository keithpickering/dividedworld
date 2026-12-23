/**
 * Where the Draw tile stands (issue #2461). It covers no word of the post and no reaction. It stands at the right of the body's foot, in the first of these places that is
 * clear: level with the last line of the reactions row; at the foot of the body itself, where there is no row (the ORIGIN box, a player's own post with no reaction on it);
 * over a row that is full. None of them takes any room. Where none is clear `tileSpot` answers null and the effect gives the tile a line of its own under the words, in the flow.
 *
 * That line moves what stands under it, so a body that has it is read as it would lie without it (`readBody`), and the answer does not turn on itself.
 */

/** A box as `getBoundingClientRect` reads it. */
export interface Edges { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
/** What a content area draws, as its Draw tile must keep clear of it. */
export interface Body {
  readonly area: Edges;
  /** The reactions row's own: its reactions, "+ React" and the lines under them, in order. */
  readonly row: readonly Edges[];
  /** Everything else in the area: the words whole, and the lines of what stands beside them. */
  readonly rest: readonly Edges[];
}

/** How far the tile is inside the body's corner, and over a row, px. */
const INSET = 8;
/** The room kept between the tile and a reaction beside it, px: the row's own between two tiles (reactions.css, twice `--kb-grace-reach`), so a pending tile's ring meets neither. */
const APART = 12;
/** Two boxes that share an edge do not meet, whatever fraction of a px a browser rounds them by. */
const TOUCH = 0.5;

const drawn = (r: Edges): boolean => r.right > r.left && r.bottom > r.top;
const meets = (a: Edges, b: Edges, apart = 0): boolean => a.left < b.right + apart - TOUCH && a.right > b.left - apart + TOUCH && a.top < b.bottom - TOUCH && a.bottom > b.top + TOUCH;

/** The tile's right edge and top, in the coordinates the body is in, or null where no place at its foot is clear. */
export function tileSpot(tile: { readonly w: number; readonly h: number }, { area, row, rest }: Body): { readonly right: number; readonly top: number } | null {
  const tiles = row.filter(drawn), others = rest.filter(drawn);
  const right = area.right - INSET;
  const last = tiles[tiles.length - 1];
  const tops = [area.bottom - INSET - tile.h];
  if (last) {
    tops.unshift((last.top + last.bottom) / 2 - tile.h / 2);
    tops.push(Math.min(...tiles.map((r) => r.top)) - INSET - tile.h);
  }
  const top = tops.find((y) => {
    const box: Edges = { left: right - tile.w, top: y, right, bottom: y + tile.h };
    return box.left >= area.left && box.top >= area.top && box.bottom <= area.bottom && !tiles.some((r) => meets(box, r, APART)) && !others.some((r) => meets(box, r));
  });
  return top === undefined ? null : { right, top };
}

const CONTROLS = 'a[href], button, input, select, textarea, img, svg, video, iframe, canvas';
/** The boxes of what `el` draws: each line of its words and each control or picture in it. What the engine lifts over a post's ink brings its own ground, so it is one box. */
function linesOf(el: Element): Edges[] {
  if (el.matches('[data-kb-over-ink]')) return [el.getBoundingClientRect()];
  const out: Edges[] = [...el.querySelectorAll(CONTROLS)].map((c) => c.getBoundingClientRect());
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim() || n.parentElement?.closest('.kb-visually-hidden')) continue;
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(n);
    out.push(...range.getClientRects());
  }
  return out;
}

const moved = (r: Edges, up: number): Edges => ({ left: r.left, top: r.top - up, right: r.right, bottom: r.bottom - up });

/** What the content area holds in its flow, the reactions row apart: the effects' own layers lie over all of it, and are nothing the tile could cover. Only its own row: an ORIGIN box's area has none, and never answers with the row of the post it stands in. */
export function partsOf(cell: HTMLElement): { readonly row: HTMLElement | null; readonly parts: readonly HTMLElement[] } {
  const all = ([...cell.children] as HTMLElement[]).filter((el) => !el.hasAttribute('data-kb-band'));
  const row = all.find((el) => el.classList.contains('kb-reactions')) ?? null;
  return { row, parts: all.filter((el) => el !== row) };
}

/**
 * The body as it lies with no line given to the tile, whose element is `foot`, `area` being the padding box of `cell`. Without the line (`foot` is then no taller than nothing) it is
 * as it is read. With it, what stands between the words and the foot would lie higher by the line, and the foot itself (the row and what is under it, or the
 * body's end) stays where the body has room to spare. Where it has none the foot would rise too, by at most the line: it is read as rising by all of it, the least room the
 * foot could have, so a place found clear is still clear once the line is gone.
 */
export function readBody(cell: HTMLElement, area: Edges, foot: Element): Body {
  const { row, parts } = partsOf(cell);
  const line = foot.getBoundingClientRect().height;
  const at = row ? [...cell.children].indexOf(row) : Infinity;
  const under = (el: Element) => [...cell.children].indexOf(el) > at;
  const over = parts.filter((el) => !under(el));
  const end = row ? row.getBoundingClientRect().top : area.bottom - (parseFloat(getComputedStyle(cell).paddingBottom) || 0);
  const flowEnd = Math.max(...over.map((el) => el.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(el).marginBottom) || 0)));
  const rise = end - flowEnd > 1 ? 0 : line;
  const box = (el: Element): Edges => el.getBoundingClientRect();
  const rest = parts.flatMap((el): Edges[] => {
    if (el.contains(foot)) { const r = box(el); return [{ left: r.left, top: r.top, right: r.right, bottom: r.bottom - line }]; }
    return linesOf(el).map((r) => moved(r, under(el) ? rise : line));
  });
  const tiles = row ? [...row.querySelectorAll(':scope > ul > li, :scope > button, :scope > p')].map((el) => moved(box(el), rise)) : [];
  return { area: { ...area, bottom: area.bottom - rise }, row: tiles, rest };
}
