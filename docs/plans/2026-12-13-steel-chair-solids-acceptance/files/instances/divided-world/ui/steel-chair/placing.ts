/** Stub for the acceptance tests (Task 3): the build replaces this file. */
import type { BodyView, Vec3 } from './body.ts';
import type { ThrownObject } from './objects.ts';

export const SHADOW = { across: 0.2, back: 0.3, fade: 150, soft: 12, ink: 0.4 } as const;
export function shadowOf(_p: Vec3, _floorY: number): { x: number; z: number; strength: number } {
  throw new Error('not built');
}
export interface Cover { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
export function coverOf(_view: BodyView, _object: ThrownObject, _floorY: number): Cover {
  throw new Error('not built');
}
