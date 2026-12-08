/**
 * Present For You's lid (docs/plans/2026-12-05-present-renders-design.md, section 3, step 3). When the box opens its lid is thrown up out of the post and is gone, drawn from the
 * pre-rendered `lid` sheet (a tumble loop of LID_FRAMES frames) at the place this arc says. It is the can's lid (steel-chair/lid.ts) with another rule: the can's lid never leaves through
 * the top, this one always does. This file is the arc and nothing else (pure: no DOM, no clock): `presentLidArcOf` draws it whole from a generator, `presentLidAt` says where the lid is
 * and which frame it shows `t` seconds after the open.
 *
 * The launch is within LID_SPREAD_DEG (12) of straight up, its side and size drawn from `rand`, under the world's gravity (steel-chair/body.ts `GRAVITY`). Its speed is LAUNCH_MARGIN (1.15) times what carries
 * its peak just GONE_PX (80) above the content area's top from where it starts, so from any start in the box it is past the top by about half
 * LID_SECONDS and fades only after. The spin is a rate of LID_TURNS_MIN to LID_TURNS_MAX turns a second, either way, and the frame shown is the spin's phase. The generator is the play's
 * own, `rng(seedOfIds([play, 'present-lid']))` (Lid.tsx), from the helpers the can's lid uses, so no other draw moves. Everything is in the content area's px, y down.
 */
import { GRAVITY } from '../steel-chair/body.ts';

/** The most the launch is off straight up, degrees, either way. */
export const LID_SPREAD_DEG = 12;
/** The most the lid is flown for, in seconds; it fades over the last fifth of it. */
export const LID_SECONDS = 1.2;
/** How far past the content area's border the lid is when it is done, px; and the least its peak is above the top. */
export const GONE_PX = 80;
/** The spin's rate, turns a second, either way. */
export const LID_TURNS_MIN = 1.5;
export const LID_TURNS_MAX = 3;
/** The frames in the lid sheet's tumble loop (art/manifest.json). */
export const LID_FRAMES = 12;
/** The launch is this much faster than the one whose peak just reaches GONE_PX above the top, so it is past the top in good time. */
const LAUNCH_MARGIN = 1.15;

export interface Point { x: number; y: number }
export interface PresentLidArc {
  /** Where the lid starts, and the box's size (the content area's px): `done` is judged against it. */
  readonly start: Point;
  readonly box: { readonly width: number; readonly height: number };
  /** Launch velocity, px/s, y down. */
  readonly vx: number;
  readonly vy: number;
  /** The spin, turns a second, signed. */
  readonly turns: number;
}
export interface PresentLidState {
  /** The lid's middle, in the content area's px. */
  readonly position: Point;
  /** Which of the LID_FRAMES the spin's phase shows. */
  readonly frame: number;
  readonly opacity: number;
  readonly done: boolean;
}

/** The arc of a lid thrown from `from` in a box `box` px wide and tall. Four draws, always: the side, the angle, the spin's sign and its rate, in that order. */
export function presentLidArcOf(rand: () => number, from: Point, box: { width: number; height: number }): PresentLidArc {
  const side = rand() < 0.5 ? -1 : 1;
  const angle = side * rand() * LID_SPREAD_DEG * Math.PI / 180;
  const turns = (rand() < 0.5 ? -1 : 1) * (LID_TURNS_MIN + (LID_TURNS_MAX - LID_TURNS_MIN) * rand());
  const vy = -LAUNCH_MARGIN * Math.sqrt(2 * GRAVITY * (Math.max(0, from.y) + GONE_PX));
  return { start: { x: from.x, y: from.y }, box: { width: box.width, height: box.height }, vx: -vy * Math.tan(angle), vy, turns };
}

/** The lid `t` seconds after the open. `done` once it is GONE_PX past the box's top or a side, or LID_SECONDS have passed; it fades by time only, over the last fifth of that. */
export function presentLidAt(arc: PresentLidArc, t: number): PresentLidState {
  const x = arc.start.x + arc.vx * t;
  const y = arc.start.y + arc.vy * t + 0.5 * GRAVITY * t * t;
  const past = Math.max(-x, x - arc.box.width, -y);
  const done = past >= GONE_PX || t >= LID_SECONDS;
  const opacity = Math.min(1, Math.max(0, (LID_SECONDS - t) / (LID_SECONDS * 0.2)));
  const phase = Math.abs(arc.turns) * t;
  const forward = Math.floor((phase - Math.floor(phase)) * LID_FRAMES + 1e-9) % LID_FRAMES;
  const frame = arc.turns >= 0 ? forward : (LID_FRAMES - forward) % LID_FRAMES;
  return { position: { x, y }, frame, opacity, done };
}
