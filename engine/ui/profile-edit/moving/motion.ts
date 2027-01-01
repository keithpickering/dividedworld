/**
 * What of a split picture moves, and whether it flashes (docs/plans/2027-01-01-moving-avatars-design.md, section 5).
 */
import { MOVING } from '../../../rules/moving-avatar.ts';
import { PIXELS, type Split, type SplitFrame } from './split.ts';

export type Motion =
  | { readonly kind: 'still' }
  | { readonly kind: 'held'; readonly why: string }
  | { readonly kind: 'moves'; readonly width: number; readonly height: number; readonly frames: readonly SplitFrame[]; readonly keep: readonly { readonly index: number; readonly ms: number }[] };

const FILE_BYTES = 20_000_000;
const UNREADABLE = 'This picture\'s frames could not be read, so your avatar will stay still.';
const TOO_BIG = 'This picture is too big to move here, so your avatar will stay still. A moving one is at most 20 MB, 4 million pixels and 60 seconds long.';

export function planMotion(fileBytes: number, split: Split): Motion {
  if (split.kind === 'still') return { kind: 'still' };
  if (split.kind === 'broken') return { kind: 'held', why: UNREADABLE };
  const { width, height, frames } = split;
  const lasting = (from: number, to: number) => frames.slice(from, to).reduce((ms, f) => ms + f.ms, 0);
  if (fileBytes > FILE_BYTES || width * height > PIXELS || lasting(0, frames.length) > MOVING.ms) return { kind: 'held', why: TOO_BIG };
  /* Evenly spaced, each kept frame lasting until the next, so it plays at the same speed. */
  const kept = Math.min(frames.length, MOVING.frames);
  const index = (i: number) => Math.floor((i * frames.length) / kept);
  const keep = Array.from({ length: kept }, (_, i) => ({ index: index(i), ms: lasting(index(i), index(i + 1)) }));
  return { kind: 'moves', width, height, frames, keep };
}

/** An sRGB channel as light. */
const linear = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;

/** Whether the events of one kind come more than six to a second, each the opposite of the last. */
function counter() {
  let last = 0;
  const times: number[] = [];
  return (up: boolean, down: boolean, at: number): boolean => {
    /* One turn a frame: where both ways happen at once, it is the one opposite to the last. */
    const way = up && (!down || last !== 1) ? 1 : down ? -1 : 0;
    if (!way || way === last) return false;
    last = way;
    times.push(at);
    return times.length > 6 && at - times[times.length - 7]! <= 1000;
  };
}

/**
 * WCAG 2.3.1's flashing, over the whole picture: a cell turns when its relative luminance moves by 0.1 or more with the
 * darker side below 0.8, or when it turns to or from a saturated red; the picture turns when a quarter of its cells do so
 * the same way at once. The animation loops, so it is run on past its seam.
 */
export function flashes(frames: readonly { readonly ms: number; readonly cells: Uint8ClampedArray }[]): boolean {
  const total = frames.reduce((ms, f) => ms + f.ms, 0);
  if (frames.length < 2 || total <= 0) return false;
  const seen = frames.map(({ ms, cells }) => {
    const light = new Float64Array(cells.length / 4);
    const red = new Uint8Array(light.length);
    for (let i = 0; i < light.length; i++) {
      const r = linear(cells[i * 4]!);
      const g = linear(cells[i * 4 + 1]!);
      const b = linear(cells[i * 4 + 2]!);
      light[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      /* The second test keeps a red too dim to see from counting. */
      red[i] = r >= 0.8 * (r + g + b) && (r - g - b) * 320 > 20 ? 1 : 0;
    }
    return { ms, light, red };
  });
  const first = seen[0]!;
  /* Which way each cell last turned, and its furthest luminance since. Before its first turn it may go either way, so
     its lowest (here) and its highest are both kept. */
  const extreme = first.light.slice();
  const highest = first.light.slice();
  const way = new Int8Array(extreme.length);
  let wasRed = first.red;
  const lightTurns = counter();
  const redTurns = counter();
  const passes = Math.ceil(2000 / total) + 1;
  let at = 0;
  for (let pass = 0; pass < passes; pass++) {
    for (const { ms, light, red } of seen) {
      let up = 0;
      let down = 0;
      let reddened = 0;
      let left = 0;
      for (let i = 0; i < light.length; i++) {
        const value = light[i]!;
        let from = extreme[i]!;
        if (!way[i]) {
          highest[i] = Math.max(highest[i]!, value);
          if (highest[i]! - value >= 0.1) from = highest[i]!;
        }
        const moved = value - from;
        if (way[i] && Math.sign(moved) === way[i]) {
          extreme[i] = value;
        } else if (Math.abs(moved) >= 0.1 && Math.min(value, from) < 0.8) {
          way[i] = Math.sign(moved);
          extreme[i] = value;
          if (moved > 0) up += 1;
          else down += 1;
        } else if (!way[i]) {
          extreme[i] = Math.min(extreme[i]!, value);
        }
        if (red[i]! > wasRed[i]!) reddened += 1;
        else if (red[i]! < wasRed[i]!) left += 1;
      }
      wasRed = red;
      const quarter = (n: number) => n * 4 >= light.length;
      if (lightTurns(quarter(up), quarter(down), at) || redTurns(quarter(reddened), quarter(left), at)) return true;
      at += ms;
    }
  }
  return false;
}
