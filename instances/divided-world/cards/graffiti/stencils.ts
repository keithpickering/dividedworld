/**
 * Graffiti's stencils (docs/plans/2026-11-11-graffiti-design.md, section 9): drawings made by hand in code, each a list of strokes
 * in a unit box (across 0 to 1, down 0 to 1) with the cap of the can that draws it. A stencil is placed by `validateDraw`, which scales
 * it to a third of the wall's width, centers it in a spot of the 3 by 3 grid over the body and draws it at aspect 1, so the server, the
 * chatter and the screen all expand it the same. The drawings are instance content: the owner may change them.
 */
export type Cap = 'skinny' | 'stock' | 'fat';
export type Point = readonly [number, number];
export interface StencilStroke { readonly cap: Cap; readonly points: readonly Point[] }
export interface Stencil { readonly strokes: readonly StencilStroke[] }

/** A closed ring of `n` points about (cx, cy), `from` to `to` in turns, starting at the right and going clockwise down the screen. */
const arc = (cx: number, cy: number, r: number, from: number, to: number, n: number): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = (from + ((to - from) * i) / n) * 2 * Math.PI;
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)] as Point;
  });

/** Block letters on a unit glyph box, as polylines; only the letters KILROY WAS HERE needs. */
const GLYPHS: Record<string, readonly (readonly Point[])[]> = {
  K: [[[0, 0], [0, 1]], [[1, 0], [0, 0.55], [1, 1]]],
  I: [[[0.2, 0], [0.8, 0], [0.5, 0], [0.5, 1], [0.2, 1], [0.8, 1]]],
  L: [[[0, 0], [0, 1], [1, 1]]],
  R: [[[0, 1], [0, 0], [0.8, 0], [1, 0.25], [0.8, 0.5], [0, 0.5]], [[0.5, 0.5], [1, 1]]],
  O: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
  Y: [[[0, 0], [0.5, 0.5], [1, 0]], [[0.5, 0.5], [0.5, 1]]],
  W: [[[0, 0], [0.25, 1], [0.5, 0.4], [0.75, 1], [1, 0]]],
  A: [[[0, 1], [0.5, 0], [1, 1]], [[0.2, 0.65], [0.8, 0.65]]],
  S: [[[1, 0], [0, 0], [0, 0.5], [1, 0.5], [1, 1], [0, 1]]],
  H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.5], [1, 0.5]]],
  E: [[[1, 0], [0, 0], [0, 1], [1, 1]], [[0, 0.5], [0.8, 0.5]]],
};

/** A line of text as skinny strokes: glyphs of `w` by `h`, a gap of `w / 2` between them, the line centered on x = 0.5 with its top at `top`. */
function line(text: string, top: number, w: number, h: number): StencilStroke[] {
  const step = w * 1.5;
  const left = 0.5 - (text.length * step - w / 2) / 2;
  const out: StencilStroke[] = [];
  [...text].forEach((ch, i) => {
    for (const g of GLYPHS[ch] ?? []) out.push({ cap: 'skinny', points: g.map(([x, y]) => [left + i * step + x * w, top + y * h] as Point) });
  });
  return out;
}

export const STENCILS = {
  mustache: { strokes: [
    { cap: 'fat', points: [[0.08, 0.4], [0.12, 0.3], [0.2, 0.28], [0.3, 0.4], [0.42, 0.5], [0.5, 0.45], [0.58, 0.5], [0.7, 0.4], [0.8, 0.28], [0.88, 0.3], [0.92, 0.4]] },
    { cap: 'fat', points: [[0.2, 0.4], [0.35, 0.58], [0.5, 0.55], [0.65, 0.58], [0.8, 0.4]] },
  ] },
  horns: { strokes: [
    { cap: 'fat', points: [[0.28, 0.9], [0.16, 0.65], [0.2, 0.35], [0.36, 0.1]] },
    { cap: 'fat', points: [[0.72, 0.9], [0.84, 0.65], [0.8, 0.35], [0.64, 0.1]] },
    { cap: 'stock', points: [[0.28, 0.9], [0.72, 0.9]] },
  ] },
  crown: { strokes: [
    { cap: 'stock', points: [[0.1, 0.85], [0.1, 0.3], [0.3, 0.55], [0.5, 0.2], [0.7, 0.55], [0.9, 0.3], [0.9, 0.85], [0.1, 0.85]] },
    { cap: 'fat', points: [[0.5, 0.68]] },
    { cap: 'fat', points: [[0.28, 0.72]] },
    { cap: 'fat', points: [[0.72, 0.72]] },
  ] },
  // The nose over a wall, and the words under it, in two lines.
  kilroy: { strokes: [
    { cap: 'stock', points: [[0.02, 0.3], [0.98, 0.3]] },
    { cap: 'stock', points: [[0.3, 0.3], [0.32, 0.18], [0.4, 0.08], [0.5, 0.06], [0.6, 0.08], [0.68, 0.18], [0.7, 0.3]] },
    { cap: 'fat', points: [[0.4, 0.16]] },
    { cap: 'fat', points: [[0.6, 0.16]] },
    { cap: 'stock', points: [[0.5, 0.16], [0.5, 0.3]] },
    ...line('KILROY', 0.4, 0.08, 0.2),
    ...line('WAS HERE', 0.7, 0.08, 0.2),
  ] },
  x: { strokes: [
    { cap: 'fat', points: [[0.1, 0.1], [0.9, 0.9]] },
    { cap: 'fat', points: [[0.9, 0.1], [0.1, 0.9]] },
  ] },
  smiley: { strokes: [
    { cap: 'stock', points: arc(0.5, 0.5, 0.4, 0, 1, 24) },
    { cap: 'fat', points: [[0.36, 0.38]] },
    { cap: 'fat', points: [[0.64, 0.38]] },
    { cap: 'stock', points: arc(0.5, 0.5, 0.24, 0.1, 0.4, 10) },
  ] },
  // The painted M of Super Mario Sunshine, traced from the owner's picture: its two dabs, then each arch laid twice, side by side, for the width of the brush.
  // The mark is Nintendo's, and is not licensed here.
  sunshine: { strokes: [
    { cap: 'stock', points: [[0.58, 0.09], [0.56, 0.11], [0.545, 0.14], [0.535, 0.17], [0.53, 0.2], [0.53, 0.23]] },
    { cap: 'stock', points: [[0.9, 0.04], [0.87, 0.065], [0.845, 0.095], [0.825, 0.125], [0.81, 0.16], [0.8, 0.2]] },
    { cap: 'stock', points: [[0.1, 0.95], [0.11, 0.87], [0.15, 0.76], [0.21, 0.64], [0.3, 0.52], [0.38, 0.43], [0.45, 0.36], [0.49, 0.35], [0.52, 0.38], [0.52, 0.45], [0.51, 0.55], [0.49, 0.65], [0.48, 0.74]] },
    { cap: 'stock', points: [[0.12, 0.94], [0.14, 0.85], [0.18, 0.74], [0.25, 0.62], [0.32, 0.52], [0.4, 0.44], [0.46, 0.4], [0.5, 0.41], [0.49, 0.5], [0.48, 0.59], [0.47, 0.69], [0.47, 0.73]] },
    { cap: 'stock', points: [[0.49, 0.75], [0.53, 0.66], [0.59, 0.55], [0.67, 0.45], [0.74, 0.38], [0.78, 0.34], [0.79, 0.37], [0.79, 0.45], [0.77, 0.56], [0.75, 0.66], [0.72, 0.77], [0.69, 0.84], [0.66, 0.89]] },
    { cap: 'stock', points: [[0.51, 0.7], [0.55, 0.62], [0.62, 0.51], [0.7, 0.42], [0.76, 0.37], [0.78, 0.41], [0.77, 0.5], [0.76, 0.59], [0.75, 0.7]] },
  ] },
} as const satisfies Record<string, Stencil>;

export type StencilKey = keyof typeof STENCILS;
export const STENCIL_KEYS = Object.keys(STENCILS) as readonly StencilKey[];
