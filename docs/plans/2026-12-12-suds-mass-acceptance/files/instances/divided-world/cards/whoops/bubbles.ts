/** Stub for the acceptance pack: the boundary's exports, every function a throw. The build replaces this file. */

/** The tile covers this many CSS px a side, and a bubble is about this many across. */
export const TILE_PX = 160;
export const BUBBLE_PX = 7;
/** `size` texels a side; each array holds size * size values, row by row. */
export interface BubbleTile {
  readonly size: number;
  /** How near the texel is to the wall between two bubbles: 1 on the wall, 0 well inside a bubble. */
  readonly wall: Float32Array;
  /** The texel's bubble's own number, the same for every texel of one bubble. */
  readonly own: Float32Array;
  /** Which way the bubble's dome leans at the texel: away from the bubble's middle, 0 there, at most 1 long. */
  readonly nx: Float32Array;
  readonly ny: Float32Array;
}
/** The tile for a canvas at `density` canvas px a CSS px. */
export function bubbleTile(_density: number): BubbleTile {
  throw new Error('not built');
}
