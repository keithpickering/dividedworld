/**
 * Where a body's solid picture falls, and its shadow (the Steel Chair solids design, section 2): the rectangles of the content area a tile
 * draws and copies for it, and where a point of the world throws its shadow on the floor. Pure: the renderer (solid.ts) draws the shadow by
 * the same arithmetic, from the same `SHADOW`.
 */
import { SHAPES, cornersOf, type BodyView, type Vec3 } from './body.ts';
import { INSET, Z_FRONT, drawn, project, protrusionOf } from './chair.ts';
import type { ThrownObject } from './objects.ts';

/**
 * The shadow: how far it leans across and back for each px of height, the height at which it is gone, how far its soft edge reaches, px,
 * and its ink's alpha. The light is steep and from the upper left and in front, so a high body's shadow leans right and back but never
 * climbs the back wall, and it never reaches the words: it is on the floor's band alone. solid.ts's shader carries the same numbers.
 */
export const SHADOW = { across: 0.2, back: 0.3, fade: 150, soft: 12, ink: 0.4 } as const;

/** Where a point of the world (body.ts coordinates) throws its shadow on the floor, and how strong it is there, 0 to 1. */
export function shadowOf(p: Vec3, floorY: number): { x: number; z: number; strength: number } {
  const h = Math.max(0, floorY - p[1]);
  return {
    x: p[0] + SHADOW.across * h,
    z: Math.min(Z_FRONT, p[2] - SHADOW.back * h),
    strength: Math.min(1, Math.max(0, 1 - h / SHADOW.fade)),
  };
}

export interface Cover { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

/** A rectangle that grows to hold each point it is given, with that point's spare around it. */
function holder() {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  return {
    hold(p: { x: number; y: number }, spare: number): void {
      left = Math.min(left, p.x - spare);
      top = Math.min(top, p.y - spare);
      right = Math.max(right, p.x + spare);
      bottom = Math.max(bottom, p.y + spare);
    },
    cover: (): Cover => ({ left: Math.floor(left), top: Math.floor(top), right: Math.ceil(right), bottom: Math.ceil(bottom) }),
  };
}

/** The body's own picture: the drawn corners of its shape with the object's protrusion (and 2 px for the rim's antialiasing) to spare. */
function holdBody(view: BodyView, object: ThrownObject, corners: readonly Vec3[], hold: (p: { x: number; y: number }, spare: number) => void): void {
  const s = view.scale;
  const c = view.position;
  const grow = protrusionOf(object) * s + 2;
  const middle = { x: c.x + INSET, y: c.y, z: c.z };
  for (const k of corners) hold(drawn([c.x + s * (k[0] - c.x) + INSET, c.y + s * (k[1] - c.y), c.z + s * (k[2] - c.z)], middle), grow);
}
/** The body's shadow: its corners' shadows on the floor with the shadow's soft edge to spare. */
function holdShadow(corners: readonly Vec3[], floorY: number, hold: (p: { x: number; y: number }, spare: number) => void): void {
  for (const k of corners) {
    const w = shadowOf(k, floorY);
    hold(project({ x: w.x + INSET, y: floorY, z: w.z }), SHADOW.soft);
  }
}

/**
 * The rectangle of the content area, px, that a body's picture and its shadow lie inside: the drawn corners of its shape with the
 * object's protrusion (and 2 px for the rim's antialiasing) to spare, and, once it has hit, its corners' shadows on the floor with the
 * shadow's soft edge to spare. A flying body casts none, so its cover does not depend on the floor.
 */
export function coverOf(view: BodyView, object: ThrownObject, floorY: number): Cover {
  const r = holder();
  const corners = cornersOf(view, SHAPES[object]);
  holdBody(view, object, corners, r.hold);
  if (view.phase === 'tumbling') holdShadow(corners, floorY, r.hold);
  return r.cover();
}

/**
 * What a body covers as the renderer needs it, apart: its own picture, and its shadow only where the shadow shows. That is `coverOf`'s two parts, not its
 * union: a body high over the floor has its picture far above its shadow's place, and the union of the two is the whole height between, drawn and copied
 * for nothing (a 9,900 px post's falling chair made every tile it passed a full one). A shadow shows only once the body has hit, and only while some point
 * of it is nearer the floor than `SHADOW.fade` (the shader's strength, `1 - h / fade`, is 0 above that): the lowest point is a corner of its shape, scaled
 * or not (the shader carries the scaled point, `shadowOf` the corner), less what the object reaches beyond its shape.
 */
export function coversOf(view: BodyView, object: ThrownObject, floorY: number): { readonly body: Cover; readonly shadow: Cover | null } {
  const corners = cornersOf(view, SHAPES[object]);
  const b = holder();
  holdBody(view, object, corners, b.hold);
  if (view.phase !== 'tumbling') return { body: b.cover(), shadow: null };
  const s = view.scale;
  const c = view.position;
  const reach = protrusionOf(object) * Math.max(1, s) + 2;
  let lowest = -Infinity;
  for (const k of corners) lowest = Math.max(lowest, k[1], c.y + s * (k[1] - c.y));
  if (floorY - (lowest + reach) >= SHADOW.fade) return { body: b.cover(), shadow: null };
  const sh = holder();
  holdShadow(corners, floorY, sh.hold);
  return { body: b.cover(), shadow: sh.cover() };
}

/** Whether two rectangles share any area or an edge. */
const meets = (a: Cover, b: Cover): boolean => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;

/**
 * The rectangles that cover `covers` and no two of which meet: any two that overlap or touch are taken together as their union, again until none do. So each
 * place a picture lies is drawn once (a copy laid twice over the same px would lay its alpha twice), pictures that overlap are drawn in one rectangle, with every
 * body that reaches it (the depth buffer keeps the nearer in front), and pictures apart are drawn apart, each in its own small rectangle rather than all in the one
 * that spans them.
 */
export function groupCovers(covers: readonly Cover[]): Cover[] {
  const out = [...covers];
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]!, b = out[j]!;
        if (!meets(a, b)) continue;
        out[i] = { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
        out.splice(j, 1);
        merged = true;
        break;
      }
    }
  }
  return out;
}
