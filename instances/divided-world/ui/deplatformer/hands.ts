/**
 * Deplatformer's keys and thumbs, as what is wanted of the body (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): arrows or
 * WASD and Space, and on a phone a stick under the left thumb that stands where the thumb lands, with Jump under the right.
 * Pure: the screen hands it each key and pointer, and reads it once a step. The stick's numbers are the bench's.
 */
import type { Want } from './tower.ts';

export interface KeyLike { readonly code: string; readonly ctrlKey: boolean; readonly altKey: boolean; readonly metaKey: boolean }
export interface Hands {
  /** Whether the key is one of its own (the caller prevents its default then). A key with Control, Alt or Meta is left alone. */
  down(k: KeyLike): boolean; up(k: KeyLike): boolean;
  /** The left thumb: where it lands is the stick's middle. `id` is the pointer's; a second pointer on the stick is ignored while one holds it. */
  stickDown(id: number, x: number, y: number): boolean; stickMove(id: number, x: number, y: number): void;
  jumpDown(id: number): void;
  /** Any pointer, wherever it was. */
  lift(id: number): void;
  /** Every key and thumb let go: blur, pause. */
  drop(): void;
  /** Right and away from the reader, at most 1 long together, and jump. */
  readonly lean: { readonly x: number; readonly y: number }; readonly jump: boolean;
  /** The stick as it is to be drawn, or null with no thumb on it: where it landed, as it was given, and how far the nub is from there (at most 46 px, down the screen as `y` is). */
  readonly stick: { readonly x: number; readonly y: number; readonly dx: number; readonly dy: number } | null;
  /** In the world, for a camera at angle `a` about the column. */
  want(a: number): Want;
}
/** A thumb that has gone no farther than this asks for nothing, one this far leans all the way, and the nub goes no farther than NUB, in pixels. */
const DEAD = 6;
const FULL = 40;
const NUB = 46;

/** Each key's way, right and away from the reader; Space has none. */
const KEYS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], Space: [0, 0],
};

export function hands(): Hands {
  const keys = new Set<string>();
  const jumps = new Set<number>();
  /** The stick's pointer, where it landed, and how far it is from there now. */
  let thumb: { id: number; x: number; y: number; dx: number; dy: number } | null = null;

  const own = (code: string) => Object.hasOwn(KEYS, code);
  const modified = (k: KeyLike) => k.ctrlKey || k.altKey || k.metaKey;

  const lean = () => {
    let x = 0, y = 0;
    for (const code of keys) {
      x += KEYS[code]![0];
      y += KEYS[code]![1];
    }
    const far = thumb ? Math.hypot(thumb.dx, thumb.dy) : 0;
    if (thumb && far > DEAD) {
      const much = Math.min(1, far / FULL) / far;
      x += thumb.dx * much;
      y -= thumb.dy * much;
    }
    const long = Math.max(1, Math.hypot(x, y));
    return { x: x / long, y: y / long };
  };

  return {
    down(k) {
      if (!own(k.code) || modified(k)) return false;
      keys.add(k.code);
      return true;
    },
    // Let go whatever is held down by now: a key held as Control goes down would otherwise run on.
    up(k) {
      const held = keys.delete(k.code);
      return held || (own(k.code) && !modified(k));
    },
    stickDown(id, x, y) {
      if (thumb) return false;
      thumb = { id, x, y, dx: 0, dy: 0 };
      return true;
    },
    stickMove(id, x, y) {
      if (thumb?.id !== id) return;
      thumb.dx = x - thumb.x;
      thumb.dy = y - thumb.y;
    },
    jumpDown(id) {
      jumps.add(id);
    },
    lift(id) {
      jumps.delete(id);
      if (thumb?.id === id) thumb = null;
    },
    drop() {
      keys.clear();
      jumps.clear();
      thumb = null;
    },
    get lean() {
      return lean();
    },
    get jump() {
      return keys.has('Space') || jumps.size > 0;
    },
    get stick() {
      if (!thumb) return null;
      const near = Math.min(1, NUB / (Math.hypot(thumb.dx, thumb.dy) || 1));
      return { x: thumb.x, y: thumb.y, dx: thumb.dx * near, dy: thumb.dy * near };
    },
    want(a) {
      const { x, y } = lean();
      const c = Math.cos(a), s = Math.sin(a);
      return { x: s * x - c * y, z: -c * x - s * y, jump: this.jump };
    },
  };
}
