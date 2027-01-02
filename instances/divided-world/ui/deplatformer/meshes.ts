/**
 * The shapes of Deplatformer's platforms and where each one's words lie on them (docs/plans/2027-01-01-deplatformer-plan.md,
 * Task 7): a piece of the post is fitted on a face from its own width and height, never stretched and never from the grid's row
 * height, since the last row's pieces are cut short where the post's row ends. A face is drawn in the platform's paper color with
 * the words laid over it as a plane of their own. No picture and no DOM.
 */
import { type BufferAttribute, BufferGeometry, Float32BufferAttribute, PlaneGeometry, Shape, ShapeGeometry } from 'three';
import type { Piece } from './pieces.ts';

/** A part of the picture in the row's own px. */
export interface Region { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/** What of a piece a face shows and how large, in the world. */
export interface Fit { readonly w: number; readonly h: number; readonly region: Region }

/** A top's words are never drawn narrower than this share of it: past that, the foot of a piece is cut instead. */
const NARROWEST = 0.7;

/**
 * A piece on a face `w` wide and `h` deep, or null where there is nothing of it to show. A `top` shows the whole piece where it can,
 * centered; a `flat` one (a front) shows the piece's head across its whole width.
 */
export function faceFit(piece: Piece | undefined, w: number, h: number, how: 'top' | 'flat'): Fit | null {
  if (!piece || piece.w <= 0 || piece.h <= 0) return null;
  const across = w / piece.w;
  const scale = how === 'flat' ? across : Math.max(Math.min(across, h / piece.h), NARROWEST * across);
  const tall = Math.min(h, piece.h * scale);
  return { w: piece.w * scale, h: tall, region: { x: piece.x, y: piece.y, w: piece.w, h: tall / scale } };
}

/** The part of a fit between `x0` and `x1` of the face's width (0 in the middle), where it has words there: its own span and its region. */
export function sliceFit(fit: Fit, x0: number, x1: number): { x0: number; x1: number; region: Region } | null {
  const a = Math.max(x0, -fit.w / 2), b = Math.min(x1, fit.w / 2);
  if (b - a <= 0) return null;
  const at = (x: number) => fit.region.x + ((x + fit.w / 2) / fit.w) * fit.region.w;
  return { x0: a, x1: b, region: { x: at(a), y: fit.region.y, w: at(b) - at(a), h: fit.region.h } };
}

/** Sets a four-cornered plane's picture to a region of one `w` by `h` px; the corners are in three's order. */
export function setRegion(g: BufferGeometry, r: Region, w: number, h: number): void {
  const uv = g.getAttribute('uv') as BufferAttribute;
  [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([u, v], i) => uv.setXY(i, (r.x + u! * r.w) / w, 1 - (r.y + v! * r.h) / h));
  uv.needsUpdate = true;
}

/** A plane from `x0` to `x1` wide and `h` tall, facing the front, with a region of the picture on it. */
export function wordsPlane(x0: number, x1: number, h: number, region: Region, pictureW: number, pictureH: number): PlaneGeometry {
  const g = new PlaneGeometry(x1 - x0, h);
  g.translate((x0 + x1) / 2, 0, 0);
  setRegion(g, region, pictureW, pictureH);
  return g;
}

/** Several shapes as one geometry, each part in the material `of(part, its own group)`. */
export function joined(parts: readonly BufferGeometry[], of: (part: number, group: number) => number): BufferGeometry {
  const out = new BufferGeometry();
  const all: Record<'position' | 'normal' | 'uv', number[]> = { position: [], normal: [], uv: [] };
  const index: number[] = [];
  let from = 0;
  parts.forEach((g, i) => {
    for (const k of ['position', 'normal', 'uv'] as const) all[k].push(...g.getAttribute(k).array);
    const start = index.length;
    for (const v of g.index!.array) index.push(v + from);
    from += g.getAttribute('position').count;
    if (g.groups.length) for (const q of g.groups) out.addGroup(start + q.start, q.count, of(i, q.materialIndex ?? 0));
    else out.addGroup(start, g.index!.count, of(i, 0));
    g.dispose();
  });
  out.setAttribute('position', new Float32BufferAttribute(all.position, 3));
  out.setAttribute('normal', new Float32BufferAttribute(all.normal, 3));
  out.setAttribute('uv', new Float32BufferAttribute(all.uv, 2));
  out.setIndex(index);
  out.computeBoundingSphere();
  return out;
}

/**
 * A bridge's blocks as one geometry: each part is a shape of the block it names, painted `of(its own group)`, and the parts are
 * given a block at a time, so that a block is a run of vertices that can be moved alone (`upTo` is where each block's run ends).
 * Drawn in one call to a paint.
 */
export function blocks(parts: readonly { g: BufferGeometry; block: number; of: (group: number) => number }[]): { geometry: BufferGeometry; upTo: readonly number[] } {
  const geometry = new BufferGeometry();
  const all: Record<'position' | 'normal' | 'uv', number[]> = { position: [], normal: [], uv: [] };
  const painted: number[][] = [];
  const upTo: number[] = [];
  let from = 0;
  for (const { g, block, of } of parts) {
    for (const k of ['position', 'normal', 'uv'] as const) all[k].push(...g.getAttribute(k).array);
    const index = g.index!.array;
    for (const q of g.groups.length ? g.groups : [{ start: 0, count: index.length, materialIndex: 0 }]) {
      const into = (painted[of(q.materialIndex ?? 0)] ??= []);
      for (let i = q.start; i < q.start + q.count; i++) into.push(index[i]! + from);
    }
    from += g.getAttribute('position').count;
    upTo[block] = from;
    g.dispose();
  }
  const index: number[] = [];
  painted.forEach((of, paint) => {
    geometry.addGroup(index.length, of.length, paint);
    index.push(...of);
  });
  geometry.setAttribute('position', new Float32BufferAttribute(all.position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(all.normal, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(all.uv, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return { geometry, upTo };
}

/** A turner's body: `n` sides about its length, `apothem` from the axle, `length` long and `side` wide a side, with its two ends. */
export function prism(n: number, apothem: number, length: number, side: number): BufferGeometry {
  const c = apothem / Math.cos(Math.PI / n);
  const end = new Shape();
  for (let k = 0; k < n; k++) {
    const q = ((k + 0.5) * 2 * Math.PI) / n;
    end[k ? 'lineTo' : 'moveTo'](Math.sin(q) * c, Math.cos(q) * c);
  }
  const sides = Array.from({ length: n }, (_, k) => new PlaneGeometry(length, side).rotateX(-Math.PI / 2).translate(0, apothem, 0).rotateX((k * 2 * Math.PI) / n));
  const ends = [1, -1].map((s) => {
    const g = new ShapeGeometry(end).rotateY((s * Math.PI) / 2).translate((s * length) / 2, 0, 0);
    /* A shape's geometry has no index. */
    g.setIndex(g.index ?? Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
    return g;
  });
  return joined([...sides, ...ends], (i) => (i < n ? 0 : 1));
}
