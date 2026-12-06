/**
 * The unwrap's beats (Effect.tsx, Box.tsx, present.css), in one place so the effect, the box, the stylesheet's numbers and the tests agree. An open is told in beats a reader can follow, one thing
 * at a time, rather than all at once: the shake stops and the box sits still for a breath; it pops (the lid is thrown, the box recoils, the pop sounds); a moment later the burst goes off with its
 * sound; the open box holds while the burst plays out; then the box fades and the gift rises out of it, in its place, with the line that says what it was.
 *
 * From the answer, a gift's unwrap takes HUSH_MS + the open's frames at OPEN_FPS + HOLD_MS + FADE_MS (UNWRAP_MS), and the gift's rise (RISE_MS) runs on past the box's fade. Under reduced motion
 * there are no beats: the box goes with the answer and the gift is shown.
 */
import manifest from './art/manifest.json';

/** The breath between the answer and the pop: the rattle fades and the box sits shut and still, so the open reads as its own event. */
export const HUSH_MS = 220;
/** The open sheet's frames are played at this rate (its drawings on fives, at 24 a second), so the box's recoil is seen and not a blink. */
export const OPEN_FPS = 10;
/** The burst (confetti, the puff, the fizzle, and its sound) goes off this long after the pop, so the pop and the ta-da are two beats. */
export const BURST_AFTER_MS = 150;
/** The open box holds this long after its last frame, while the burst plays out, before the gift rises. */
export const HOLD_MS = 650;
/** How long the box fades under the gift, ms (the `is-fading` animation in present.css). */
export const FADE_MS = 450;
/** How long the gift takes to rise out of the box, ms (the `is-lifting` animation in present.css). */
export const RISE_MS = 900;
/** How long the open's frames play, ms. */
export const OPEN_MS = Math.ceil((manifest.sheets.open.frames * 1000) / OPEN_FPS);
/** From the answer to the box gone. */
export const UNWRAP_MS = HUSH_MS + OPEN_MS + HOLD_MS + FADE_MS;
