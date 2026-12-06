/**
 * Kick Me's painting, pure: no DOM, no canvas, arrays in and arrays out (docs/plans/2026-12-06-kick-me-renders-design.md, sections 1 and 2; the prototype is
 * docs/research/2026-12-06-kick-me-renders/paint.py).
 *
 * Blender renders the sign's shape and light as four layers (shade, uv, tape, shadow); the page paints the flat sheet (cardboard, a boot print per kick, a dirt
 * splotch per boo) and `wrapPixels` samples the sheet where each pixel's uv says, in linear light, multiplied by the shade, with the shadow under and the tape over.
 * The placements are public and seeded from the play's id, so every reader of one post sees the same sign, and each kick and splotch has its own generator, so adding
 * one moves no other. A splotch is drawn per boo since the sign went up: `boosOf`, over the kinds `isBooOf` finds in the Gimmick's quadrants (design section 1).
 */
import type { ReactionKind } from '../../../../engine/rules/types.ts';
import type { LocalKind } from '../../../../engine/ui/cards/plays.ts';
import { rng } from '../steel-chair/body.ts';
import { seedOfIds } from '../steel-chair/seed.ts';

/** sRGB byte to linear light. */
const LINEAR: Float64Array = new Float64Array(256).map((_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** Linear light to an sRGB byte, clamped. */
const toByte = (v: number): number => {
  const c = v <= 0 ? 0 : v >= 1 ? 1 : v;
  return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
};

/** The uv layer's packing: 12 bits each, u = r x 16 + (b >> 4), v = g x 16 + (b & 15). (0, 0, 0) is no sheet there. */
export function unpackUv(r: number, g: number, b: number): { u: number; v: number } | null {
  if (r === 0 && g === 0 && b === 0) return null;
  return { u: (r * 16 + (b >> 4)) / 4095, v: (g * 16 + (b & 15)) / 4095 };
}

/**
 * Wraps the painted sheet over one frame. `sheet` is opaque sRGB RGBA (sw x sh); `shade`, `tape` and `shadow` are straight-alpha sRGB RGBA (w x h); `uv` carries
 * the packing in its RGB. In linear light, premultiplied: the sign is lin(bilinear sheet) x lin(shade) x exposure x shadeAlpha, the shadow (black) goes under it,
 * the tape over it, and the pixel is sRGB(p / a) with alpha a. A pixel with no uv takes no sheet (the packing gives every covered pixel one). Returns a new array.
 */
export function wrapPixels(
  sheet: Uint8ClampedArray, sw: number, sh: number, shade: Uint8ClampedArray, uv: Uint8ClampedArray,
  tape: Uint8ClampedArray, shadow: Uint8ClampedArray, w: number, h: number, exposure: number,
): Uint8ClampedArray {
  const n = w * h * 4;
  if (shade.length !== n || uv.length !== n || tape.length !== n || shadow.length !== n) throw new Error('the layers are not one size');
  if (sheet.length !== sw * sh * 4) throw new Error('the sheet is not sw x sh');
  const out = new Uint8ClampedArray(n);
  const c = [0, 0, 0];
  for (let i = 0; i < n; i += 4) {
    const sa = shade[i + 3]! / 255;
    const p = sa > 0 ? unpackUv(uv[i]!, uv[i + 1]!, uv[i + 2]!) : null;
    c[0] = c[1] = c[2] = 0;
    let a = 0;
    if (p) {
      const x = p.u * (sw - 1);
      const y = (1 - p.v) * (sh - 1);
      const x0 = Math.min(Math.floor(x), sw - 1);
      const y0 = Math.min(Math.floor(y), sh - 1);
      const x1 = Math.min(x0 + 1, sw - 1);
      const y1 = Math.min(y0 + 1, sh - 1);
      const fx = x - x0;
      const fy = y - y0;
      for (let k = 0; k < 3; k++) {
        const at = (xx: number, yy: number) => LINEAR[sheet[(yy * sw + xx) * 4 + k]!]!;
        const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx;
        const bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
        c[k] = (top * (1 - fy) + bottom * fy) * LINEAR[shade[i + k]!]! * exposure * sa;
      }
      a = sa;
    }
    const ha = shadow[i + 3]! / 255; // black, under: it adds no color
    a = a + ha * (1 - a);
    const ta = tape[i + 3]! / 255;
    for (let k = 0; k < 3; k++) c[k] = LINEAR[tape[i + k]!]! * ta + c[k]! * (1 - ta);
    a = ta + a * (1 - ta);
    for (let k = 0; k < 3; k++) out[i + k] = a > 0 ? toByte(c[k]! / a) : 0;
    out[i + 3] = Math.round(a * 255);
  }
  return out;
}

/** The flat sheet's size in pixels, and a sole print's length in them. */
export const SHEET = { w: 800, h: 360 } as const;
export const SOLE_LENGTH = 270;
/** How many sole sprites and splotch sprites the art ships. */
export const SOLES = 3;
export const SPLOTCHES = 6;

/** The mud a print is made in (dark browns), and the dirt a splotch is (browns and grays). */
export const MUDS: readonly string[] = ['#3b2a1c', '#4a3322', '#2e2218'];
export const DIRTS: readonly string[] = ['#5a4733', '#6b5a48', '#4d4a45'];

export interface Grit { readonly x: number; readonly y: number; readonly r: number }
/** One boot print on the sheet: its center in sheet pixels (it may run off the edge), and everything its painting draws from. Grit is relative to the center, in sole pixels. */
export interface Print {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly scale: number;
  readonly sole: number;
  readonly grain: { readonly x: number; readonly y: number };
  readonly drag: { readonly dx: number; readonly dy: number };
  readonly grit: readonly Grit[];
  readonly mud: string;
}
export interface Splotch {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly scale: number;
  readonly index: number;
  readonly color: string;
  readonly alpha: number;
}

const between = (r: () => number, lo: number, hi: number) => lo + r() * (hi - lo);
const pick = <T>(r: () => number, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(r() * list.length))]!;

/** The first `kicks` prints of a play, each from its own generator. */
export function printsOf(play: string, kicks: number): readonly Print[] {
  const edge = SOLE_LENGTH / 3;
  return Array.from({ length: kicks }, (_, k) => {
    const r = rng(seedOfIds([play, 'kick', String(k)]));
    const x = between(r, -edge, SHEET.w + edge);
    const y = between(r, -edge, SHEET.h + edge);
    const angle = r() * 2 * Math.PI;
    const scale = between(r, 0.95, 1.2);
    const sole = Math.min(SOLES - 1, Math.floor(r() * SOLES));
    const grain = { x: r() * 256, y: r() * 256 };
    const dragAngle = r() * 2 * Math.PI;
    const dragLength = r() * 20;
    const drag = { dx: Math.cos(dragAngle) * dragLength, dy: Math.sin(dragAngle) * dragLength };
    const count = 6 + Math.min(12, Math.floor(r() * 13));
    const grit = Array.from({ length: count }, () => {
      const a = r() * 2 * Math.PI;
      const d = between(r, 0.3, 0.75) * SOLE_LENGTH;
      return { x: Math.cos(a) * d, y: Math.sin(a) * d * 0.5, r: between(r, 0.8, 3) };
    });
    return { x, y, angle, scale, sole, grain, drag, grit, mud: pick(r, MUDS) };
  });
}

/** The first `n` splotches of a play, each from its own generator. */
export function splotchesOf(play: string, n: number): readonly Splotch[] {
  return Array.from({ length: n }, (_, j) => {
    const r = rng(seedOfIds([play, 'boo', String(j)]));
    return {
      x: r() * SHEET.w, y: r() * SHEET.h, angle: r() * 2 * Math.PI, scale: between(r, 0.7, 1.4),
      index: Math.min(SPLOTCHES - 1, Math.floor(r() * SPLOTCHES)), color: pick(r, DIRTS), alpha: between(r, 0.35, 0.6),
    };
  });
}

/** At most this many splotches are drawn, so a pile-on maxes out. The owner may tune it. */
export const BOO_CAP = 12;

type Counts = Readonly<Record<string, number>> | null | undefined;

/** The boos since the sign went up: the sum over boo kinds of the growth in their counts, never below zero each, capped. Zero when either count is absent. */
export function boosOf(tally: Counts, tallyAt: Counts, isBoo: (kind: string) => boolean): number {
  if (!tally || !tallyAt) return 0;
  let sum = 0;
  for (const k of Object.keys(tally)) if (isBoo(k)) sum += Math.max(0, (tally[k] ?? 0) - (tallyAt[k] ?? 0));
  return Math.min(BOO_CAP, sum);
}

/** Which kinds are a boo: those whose single quadrant, in the instance's reactions and the post's local kinds, is one of `quadrants`. A kind with two quadrants or none is not. */
export function isBooOf(
  reactions: readonly Pick<ReactionKind, 'key' | 'quadrant'>[], localKinds: readonly Pick<LocalKind, 'key' | 'quadrant'>[], quadrants: readonly string[],
): (kind: string) => boolean {
  const found = new Map<string, Set<string>>();
  for (const k of [...reactions, ...localKinds]) found.set(k.key, (found.get(k.key) ?? new Set()).add(k.quadrant));
  return (kind) => {
    const q = found.get(kind);
    if (!q || q.size !== 1) return false;
    return quadrants.includes([...q][0]!);
  };
}
