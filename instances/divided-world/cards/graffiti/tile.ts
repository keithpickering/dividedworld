/**
 * Where the Draw tile stands (issue #2461). It covers no word of the post and no reaction. It stands at the right of the body's foot, in the first of these places that is
 * clear: level with the last line of the reactions row; in the corner of the body itself, where there is no row (the ORIGIN box, a player's own post with no reaction on it)
 * or something under the row leaves that corner clear; over a row that is full. None of them takes any room. Where none is clear `tileSpot` answers null and the effect gives the tile a line of its own under the words, in the flow.
 *
 * That line moves what stands under it, so a body that has it is read as it would lie without it (lines.ts `readBody`), and the answer does not turn on itself.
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
