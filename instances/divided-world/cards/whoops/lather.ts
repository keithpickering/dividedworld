/**
 * The lather: every cell its own, laid mostly along the brush's two edges after the lather already under the brush has
 * been pushed aside; the amounts the cells add up to; and the one pass that shades them into foam. Pure arithmetic: no
 * canvas, no DOM, and no chance except the `rnd` each call is handed. The numbers follow the suds bench
 * (docs/research/2026-12-12-whoops-suds-bench/01-bench.html: `washMass`, `stepStage`, `massPass`).
 */
import type { BubbleTile } from './bubbles.ts';

export interface Pt { readonly x: number; readonly y: number }
/** One cell of lather. `born` is ms, `life` seconds. */
export interface Cell { x: number; y: number; vx: number; vy: number; readonly r: number; born: number; readonly life: number; readonly ink: boolean }

/** A cell's lather reaches this many of its radii; lather slides down at SAG px a second; a full cell's amount at its middle; foam is where the amount passes FOAM_AT; one call lays for at most MAX_TRAVEL px. */
export const REACH = 2.9;
export const SAG = 3;
export const FULL = 0.9;
export const FOAM_AT = 0.5;
export const MAX_TRAVEL = 400;

const TAU = Math.PI * 2;
/** How fast a cell's push dies away, per second. A cell sent at speed v ends v / DAMP px away. */
const DAMP = 8;
/** Cells pushed out head for the rim, 0.85 to 1.1 brush radii from the line; the ones under 0.8 are pushed. */
const PUSH_UNDER = 0.8;
/** The share of clusters laid along the brush's rim, and how far out. */
const RIM_SHARE = 0.78;
/** The sponge brings this share of pushed cells nearer their end, by this much of their life. */
const SPONGE_SHARE = 0.12;
const SPONGE_BY = 0.35;

/** The cells a wash from `from` to `to` lays. `lasts` is how long lather lasts, in seconds. */
export function layCells(from: Pt, to: Pt, brush: number, overInk: boolean, now: number, lasts: number, rnd: () => number): Cell[] {
  const r = brush / 2, raw = Math.hypot(to.x - from.x, to.y - from.y), d = Math.min(MAX_TRAVEL, raw || 4);
  const ux = raw > 0.5 ? (to.x - from.x) / raw : 0, uy = raw > 0.5 ? (to.y - from.y) / raw : 0;
  const out: Cell[] = [];
  const clusters = Math.floor(d / 8 + rnd());
  for (let i = 0; i < clusters; i++) {
    const f = rnd();
    let cx = from.x + (to.x - from.x) * f, cy = from.y + (to.y - from.y) * f;
    if (rnd() < RIM_SHARE) {
      const side = rnd() < 0.5 ? -1 : 1, off = r * (0.72 + 0.38 * rnd());
      if (raw > 0.5) { cx += -uy * side * off; cy += ux * side * off; } else { const a = rnd() * TAU; cx += Math.cos(a) * off; cy += Math.sin(a) * off; }
    } else { cx += (rnd() - 0.5) * r * 1.2; cy += (rnd() - 0.5) * r * 1.1; }
    const n = 3 + ((rnd() * 5) | 0), life = lasts * (0.55 + rnd() * 0.9);
    for (let k = 0; k < n; k++) {
      out.push({ x: cx + (rnd() - 0.5) * 9, y: cy + (rnd() - 0.5) * 7, vx: 0, vy: 0, r: 1.4 + rnd() * 3.4, born: now, life: life * (0.7 + rnd() * 0.6), ink: overInk });
    }
  }
  return out;
}

/** A stroke from `from` to `to` pushes the cells lying under it out to the brush's edge. Changes the cells in place. */
export function pushCells(cells: readonly Cell[], from: Pt, to: Pt, brush: number, rnd: () => number): void {
  const r = brush / 2, raw = Math.hypot(to.x - from.x, to.y - from.y);
  const ux = raw > 0.5 ? (to.x - from.x) / raw : 0, uy = raw > 0.5 ? (to.y - from.y) / raw : 0;
  const along = raw * 1.2;
  for (const c of cells) {
    const px = c.x - from.x, py = c.y - from.y, tt = raw > 0.5 ? Math.max(0, Math.min(raw, px * ux + py * uy)) : 0;
    const ex = px - tt * ux, ey = py - tt * uy, d = Math.hypot(ex, ey);
    if (d >= r * PUSH_UNDER) continue;
    let nx: number, ny: number;
    if (d > 1e-3) { nx = ex / d; ny = ey / d; } else {
      const s = rnd() < 0.5 ? -1 : 1;
      nx = -uy * s; ny = ux * s;
      if (!nx && !ny) { const a = rnd() * TAU; nx = Math.cos(a); ny = Math.sin(a); }
    }
    /* Sent out to the brush's edge, and a little along with the brush; whatever speed it already has that way counts, so a cell on its way is not sent twice. */
    const want = (r * (0.85 + 0.25 * rnd()) - d) * DAMP, has = c.vx * nx + c.vy * ny, add = Math.max(0, want - has);
    const addAlong = raw > 0.5 ? Math.max(0, along - (c.vx * ux + c.vy * uy)) : 0;
    c.vx += nx * add + ux * addAlong; c.vy += ny * add + uy * addAlong;
    /* The sponge takes some up. */
    if (rnd() < SPONGE_SHARE) c.born -= c.life * SPONGE_BY * 1000;
  }
}

/** `dt` seconds pass: each cell moves by its velocity and slides down, and its velocity dies away. Changes the cells in place. */
export function moveCells(cells: readonly Cell[], dt: number): void {
  const damp = Math.exp(-DAMP * dt);
  for (const c of cells) {
    c.x += c.vx * dt; c.y += (c.vy + SAG) * dt;
    c.vx *= damp; c.vy *= damp;
  }
}

const sstep = (v: number): number => { const t = v < 0 ? 0 : v > 1 ? 1 : v; return t * t * (3 - 2 * t); };

/** A cell's look into `into[0]` (amount) and `into[1]` (reach); false when it is not live. No allocation. */
function lookInto(c: Cell, now: number, into: Float64Array): boolean {
  const age = (now - c.born) / 1000;
  if (age < 0) return false;
  const k = age / c.life;
  if (!(k < 1)) return false;
  /* It does not shrink: it thins and spreads, and the bubbles under it open as it does. */
  const f = sstep((k - 0.6) / 0.4), grow = Math.min(1, age * 8);
  into[0] = FULL * (1 - f) * grow;
  into[1] = REACH * c.r * (1 + 0.35 * f);
  return true;
}
const scratch = new Float64Array(2);

/** A cell's amount at its middle and how far its lather reaches at `now`, or null before it is born and once its life is over. */
export function cellLook(cell: Cell, now: number): { amount: number; reach: number } | null {
  if (!lookInto(cell, now, scratch)) return null;
  return { amount: scratch[0]!, reach: scratch[1]! };
}

export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/** The lather over a box of whole CSS px: `all[j * w + i]` is the amount at the middle of px (x + i, y + j), `ink` the part of it from cells laid over ink. The arrays may be longer than w * h and are used again by the next call. */
export interface Amounts extends Box { readonly all: Float32Array; readonly ink: Float32Array }

/** A cell thinner than this adds nothing worth the box it would take. */
const FAINT = 0.01;
/** The box leaves this much to spare around the lather, so the shading can read just past its edge. */
const SPARE = 2;
let allBuf = new Float32Array(1), inkBuf = new Float32Array(1);

/**
 * The lather's amounts, one to a CSS px over only the box it takes: the pass's cost follows the lather, never the post.
 * The arrays are this module's own and the next call writes over them, so a caller shades one host's amounts before
 * asking for another's.
 */
export function amountsOf(cells: readonly Cell[], now: number, clip: Box): Amounts | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of cells) {
    if (!lookInto(c, now, scratch) || scratch[0]! <= FAINT) continue;
    const R = scratch[1]!;
    if (c.x - R < x0) x0 = c.x - R;
    if (c.x + R > x1) x1 = c.x + R;
    if (c.y - R < y0) y0 = c.y - R;
    if (c.y + R > y1) y1 = c.y + R;
  }
  if (x1 < x0) return null;
  const cx0 = Math.ceil(clip.x), cy0 = Math.ceil(clip.y), cx1 = Math.floor(clip.x + clip.w), cy1 = Math.floor(clip.y + clip.h);
  /* What the lather reaches, in whole px and inside the clip; with under 2px of it there is nothing to shade. */
  const tx0 = Math.max(cx0, Math.floor(x0)), ty0 = Math.max(cy0, Math.floor(y0)), tx1 = Math.min(cx1, Math.ceil(x1)), ty1 = Math.min(cy1, Math.ceil(y1));
  if (tx1 - tx0 < 2 || ty1 - ty0 < 2) return null;
  const lx = Math.max(cx0, tx0 - SPARE), ly = Math.max(cy0, ty0 - SPARE), w = Math.min(cx1, tx1 + SPARE) - lx, h = Math.min(cy1, ty1 + SPARE) - ly;
  const n = w * h;
  if (allBuf.length < n) { allBuf = new Float32Array(n); inkBuf = new Float32Array(n); } else { allBuf.fill(0, 0, n); inkBuf.fill(0, 0, n); }
  const all = allBuf, ink = inkBuf;
  for (const c of cells) {
    if (!lookInto(c, now, scratch) || scratch[0]! <= FAINT) continue;
    const amp = scratch[0]!, R = scratch[1]!, inv = 1 / (R * R), isInk = c.ink;
    const cx = c.x - lx, cy = c.y - ly;
    const ax = Math.max(0, Math.floor(cx - R)), zx = Math.min(w - 1, Math.ceil(cx + R)), ay = Math.max(0, Math.floor(cy - R)), zy = Math.min(h - 1, Math.ceil(cy + R));
    for (let y = ay; y <= zy; y++) {
      const dy = y + 0.5 - cy, dy2 = dy * dy * inv;
      if (dy2 >= 1) continue;
      for (let x = ax, i = y * w + ax; x <= zx; x++, i++) {
        const dx = x + 0.5 - cx, u = 1 - dx * dx * inv - dy2;
        if (u <= 0) continue;
        const v = amp * u * u * u;
        all[i]! += v;
        if (isInk) ink[i]! += v;
      }
    }
  }
  return { x: lx, y: ly, w, h, all, ink };
}

/** `relief` and `lace` as the bench's sliders; `tint` is the color of lather laid over ink. */
export interface MassLook { readonly relief: number; readonly lace: number; readonly tint: readonly [number, number, number] }
export const RELIEF = 8;
export const LACE = 0.7;
/** RGBA, not premultiplied, row by row, for the canvas px box (x, y, width, height). `data` is used again by the next call. */
export interface Picture { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly data: Uint8ClampedArray }

/** The light, from the upper left and above, and the half-way vector to the eye for the glint. */
const LIGHT = (() => { const n = Math.hypot(-0.5, -0.6, 0.62); return [-0.5 / n, -0.6 / n, 0.62 / n] as const; })();
const HALF = (() => { const n = Math.hypot(LIGHT[0], LIGHT[1], LIGHT[2] + 1); return [LIGHT[0] / n, LIGHT[1] / n, (LIGHT[2] + 1) / n] as const; })();
/** The tile's dome adds this much lean. */
const DOME = 0.42;
/** The soft edge of the foam: from FOAM_AT - EDGE to FOAM_AT + EDGE. */
const EDGE = 0.07;
const SHADOW = [150, 172, 200] as const;

/** Two pictures' bytes, taken in turns: a picture is left alone by the next call and drawn over by the one after, so a caller puts each picture before shading a third. */
const outBufs = [new Uint8ClampedArray(4), new Uint8ClampedArray(4)];
let turn = 0;
let colI = new Int32Array(1), colF = new Float32Array(1), slopeX = new Float32Array(1), slopeY = new Float32Array(1);

/**
 * The lather as one lit body of bubbles, a picture to put on a canvas. Its cost is its px (about 0.2 ms a thousand),
 * which is why `suds.ts` holds the density at 2 and drops it to 1 on a page whose passes run slow.
 */
export function shadeMass(amounts: Amounts, density: number, tile: BubbleTile | null, look: MassLook): Picture | null {
  const { w: lw, h: lh, all: den, ink: tin } = amounts;
  const bx = Math.round(amounts.x * density), by = Math.round(amounts.y * density);
  const bw = Math.floor(lw * density), bh = Math.floor(lh * density);
  /* Amounts under 2px a side are never made (`amountsOf` returns null for them), and reading between px middles needs two. */
  if (bw < 1 || bh < 1 || lw < 2 || lh < 2) return null;
  const n = bw * bh;
  turn ^= 1;
  if (outBufs[turn]!.length < n * 4) outBufs[turn] = new Uint8ClampedArray(n * 4);
  const out = outBufs[turn]!;
  /* The lean of the lather at each amounts' px middle, a difference across it, so lather that is level at its middle leans nowhere there. */
  const ln = lw * lh;
  if (slopeX.length < ln) { slopeX = new Float32Array(ln); slopeY = new Float32Array(ln); }
  for (let j = 0; j < lh; j++) {
    const up = (j > 0 ? j - 1 : j) * lw, mid = j * lw, dn = (j < lh - 1 ? j + 1 : j) * lw, sy = (j > 0 && j < lh - 1) ? 0.5 : 1;
    for (let i = 0; i < lw; i++) {
      const l = i > 0 ? i - 1 : i, rr = i < lw - 1 ? i + 1 : i, sx = (i > 0 && i < lw - 1) ? 0.5 : 1;
      slopeX[mid + i] = (den[mid + rr]! - den[mid + l]!) * sx;
      slopeY[mid + i] = (den[dn + i]! - den[up + i]!) * sy;
    }
  }
  if (colI.length < bw) { colI = new Int32Array(bw); colF = new Float32Array(bw); }
  /* The amount at a picture px is read between the amounts' px middles, wherever the picture's own px fall. */
  for (let x = 0; x < bw; x++) {
    const u = (bx + x + 0.5) / density - amounts.x - 0.5, i = Math.max(0, Math.min(lw - 2, Math.floor(u)));
    colI[x] = i; const fr = u - i; colF[x] = fr < 0 ? 0 : fr > 1 ? 1 : fr;
  }
  const TS = tile ? tile.size : 1, K = look.relief, lace = look.lace;
  const [LX, LY, LZ] = LIGHT, [HX, HY, HZ] = HALF, LO = FOAM_AT - EDGE;
  const [tr, tg, tb] = look.tint;
  for (let y = 0; y < bh; y++) {
    const v = (by + y + 0.5) / density - amounts.y - 0.5, yi = Math.max(0, Math.min(lh - 2, Math.floor(v)));
    const fy = v - yi < 0 ? 0 : v - yi > 1 ? 1 : v - yi, r0 = yi * lw, ty = (((by + y) % TS) + TS) % TS * TS;
    for (let x = 0, o = y * bw * 4; x < bw; x++, o += 4) {
      const i = r0 + colI[x]!, a00 = den[i]!, a10 = den[i + 1]!, a01 = den[i + lw]!, a11 = den[i + lw + 1]!;
      if (a00 <= LO && a10 <= LO && a01 <= LO && a11 <= LO) { out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0; continue; }
      const fx = colF[x]!, top = a00 + (a10 - a00) * fx, bot = a01 + (a11 - a01) * fx, a = top + (bot - top) * fy;
      if (a <= LO) { out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0; continue; }
      let e = (a - LO) / (2 * EDGE); if (e > 1) e = 1;
      const cov0 = e * e * (3 - 2 * e);
      let thick = (a - FOAM_AT) / 0.8; thick = thick < 0 ? 0 : thick > 1 ? 1 : thick;
      /* The height is the amount pressed flat as it piles up, so deep lather is a smooth top and not a heap of its cells. */
      const flat = K / ((1 + a) * (1 + a));
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      let nx = -(slopeX[i]! * w00 + slopeX[i + 1]! * w10 + slopeX[i + lw]! * w01 + slopeX[i + lw + 1]! * w11) * flat;
      let ny = -(slopeY[i]! * w00 + slopeY[i + 1]! * w10 + slopeY[i + lw]! * w01 + slopeY[i + lw + 1]! * w11) * flat;
      let cov = cov0, wall = 0;
      if (tile) {
        const ti = ty + ((((bx + x) % TS) + TS) % TS);
        wall = tile.wall[ti]!;
        if (thick < tile.own[ti]! * lace) cov *= 0.05 + 0.95 * wall * wall;
        nx += tile.nx[ti]! * DOME; ny += tile.ny[ti]! * DOME;
      }
      if (cov < 0.01) { out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0; continue; }
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1), diff = (nx * LX + ny * LY + LZ) * inv, hd = (nx * HX + ny * HY + HZ) * inv;
      let spec = 0;
      if (hd > 0.94) { const h2 = hd * hd, h4 = h2 * h2, h8 = h4 * h4, h16 = h8 * h8, h32 = h16 * h16; spec = h32 * h16 * 0.42; }
      let shade = 0.97 + 0.5 * (diff - LZ);
      shade = shade < 0.7 ? 0.7 : shade > 1.04 ? 1.04 : shade;
      /* Shadowed foam goes to a cool gray, the wall between two bubbles is a touch darker, and the mass's own edge is a soft line. */
      const dark = shade < 1 ? (1 - shade) * 0.9 : 0, k = shade * (1 - 0.07 * wall) * (1 - 0.7 * cov0 * (1 - cov0));
      const f = (tin[i]! * w00 + tin[i + 1]! * w10 + tin[i + lw]! * w01 + tin[i + lw + 1]! * w11) / a;
      const ff = f < 0 ? 0 : f > 1 ? 1 : f;
      const r = 255 + (tr - 255) * ff, g = 255 + (tg - 255) * ff, b = 255 + (tb - 255) * ff;
      out[o] = (r + (SHADOW[0] - r) * dark) * k + 255 * spec;
      out[o + 1] = (g + (SHADOW[1] - g) * dark) * k + 255 * spec;
      out[o + 2] = (b + (SHADOW[2] - b) * dark) * k + 255 * spec;
      out[o + 3] = cov * (0.74 + 0.26 * thick) * 255;
    }
  }
  /* Exactly the picture's bytes: `new ImageData(data, width, height)` throws on any other length. */
  return { x: bx, y: by, width: bw, height: bh, data: out.subarray(0, n * 4) };
}
