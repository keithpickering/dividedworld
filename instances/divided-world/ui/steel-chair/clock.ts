/**
 * The page's clock for Steel Chair's world (#1331): how much of a frame's real time the physics steps. It is its own module, not part of body.ts, so that
 * a test of the effect that watches body.ts's `step` sees every step it runs.
 */
import { step, STEP, type Event, type World } from './body.ts';

/**
 * The most real time one frame adds to the world's clock, in seconds: a quarter second, 30 steps (a step costs up to 0.12 ms on a desktop, several
 * times that on a phone). Frames shorter than that are stepped in full, so the world keeps the page's time on a loaded runner too: when a frame
 * took 240 ms under CPU throttling and only 4 steps of it were run, the rest dropped, an extinguisher's 2.9 s to rest took 24 s of the page's
 * (#1331). A longer gap (a background tab coming back) loses the rest. The lid in flight ages by the same time, so the world has one clock: a can is
 * settled when its lid is gone and its body asleep, after the same page time on every frame length. `frameTime` is the one place the cap is applied.
 */
export const MOST_FRAME_S = 0.25;
/** The real time a frame brings, in seconds, from the raw gap since the last frame: capped at MOST_FRAME_S, never negative. The one owner of the cap. */
export function frameTime(gapS: number): number {
  return Math.min(MOST_FRAME_S, Math.max(0, gapS));
}
/**
 * One frame of the page's clock: the world catches up to the real time the frame brought (`frameS`, already through `frameTime`), in whole STEPs (the steps are the
 * same whatever the frame lengths, so a seeded throw rests in the same pose on every timing). `owed` is the simulated time not yet stepped, less than
 * one STEP between frames, carried to the next frame and never dropped; the result is what is still owed after it. `onStep` is called after each step.
 */
export function advance(world: World, owed: number, frameS: number, onStep: (events: Event[]) => void = () => {}): number {
  owed += frameS;
  while (owed >= STEP) { onStep(step(world, STEP)); owed -= STEP; }
  return owed;
}
