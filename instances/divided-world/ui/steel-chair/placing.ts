/**
 * Where a body's solid picture falls, and its shadow (the Steel Chair solids design, section 2): the rectangle of the content area a tile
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

/**
 * The rectangle of the content area, px, that a body's picture and its shadow lie inside: the drawn corners of its shape with the
 * object's protrusion (and 2 px for the rim's antialiasing) to spare, and, once it has hit, its corners' shadows on the floor with the
 * shadow's soft edge to spare. A flying body casts none, so its cover does not depend on the floor.
 */
export function coverOf(view: BodyView, object: ThrownObject, floorY: number): Cover {
  const s = view.scale;
  const c = view.position;
  const grow = protrusionOf(object) * s + 2;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  const hold = (p: { x: number; y: number }, spare: number) => {
    left = Math.min(left, p.x - spare);
    top = Math.min(top, p.y - spare);
    right = Math.max(right, p.x + spare);
    bottom = Math.max(bottom, p.y + spare);
  };
  const corners = cornersOf(view, SHAPES[object]);
  const middle = { x: c.x + INSET, y: c.y, z: c.z };
  for (const k of corners) hold(drawn([c.x + s * (k[0] - c.x) + INSET, c.y + s * (k[1] - c.y), c.z + s * (k[2] - c.z)], middle), grow);
  if (view.phase === 'tumbling') {
    for (const k of corners) {
      const w = shadowOf(k, floorY);
      hold(project({ x: w.x + INSET, y: floorY, z: w.z }), SHADOW.soft);
    }
  }
  return { left: Math.floor(left), top: Math.floor(top), right: Math.ceil(right), bottom: Math.ceil(bottom) };
}
