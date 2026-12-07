/**
 * The page's clock for Steel Chair's world (#1331): how much of a frame's real time the physics steps. It is its own module, not part of body.ts, so that
 * a test of the effect that watches body.ts's `step` sees every step it runs.
 */
import { step, STEP, type Event, type World } from './body.ts';

/**
 * The most real time one frame adds to the world's clock, in seconds: a quarter second, 30 steps (a step costs up to 0.12 ms on a desktop, several
 * times that on a phone). Frames shorter than that are stepped in full, so the world keeps the page's time on a loaded runner too: when a frame
 * took 240 ms under CPU throttling and only 4 steps of it were run, the rest dropped, an extinguisher's 2.9 s to rest took 24 s of the page's
 * (#1331). A longer gap (a background tab coming back) loses the rest. The e2e lid watchers count on the same clock (e2e/lid-watch.ts).
 */
export const MOST_FRAME_S = 0.25;
/**
 * The most one frame ages a lid in flight, in seconds: 4 steps, as every frame's physics was capped before MOST_FRAME_S. A lid is a picture and the e2e watchers
 * sample its arc one frame at a time, so a slow frame must not skip a long stretch of it (the window where the lid is wholly outside the content area is short).
 */
export const MOST_LID_FRAME_S = 4 * STEP;
/**
 * One frame of the page's clock: the world catches up to the real time the frame brought, up to MOST_FRAME_S, in whole STEPs (the steps are the
 * same whatever the frame lengths, so a seeded throw rests in the same pose on every timing). `owed` is the simulated time not yet stepped, less than
 * one STEP between frames, carried to the next frame and never dropped; the result is what is still owed after it. `onStep` is called after each step.
 */
export function advance(world: World, owed: number, frameS: number, onStep: (events: Event[]) => void = () => {}): number {
  owed += Math.min(MOST_FRAME_S, Math.max(0, frameS));
  while (owed >= STEP) { onStep(step(world, STEP)); owed -= STEP; }
  return owed;
}
