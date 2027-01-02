/**
 * How densely Deplatformer's tower is drawn (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): the device's density, at most 2,
 * lower where the last second's frames ran long, and up again only after it has run smooth for a while, longer each time going up
 * turned out wrong, so that it does not go up and down. Where no density down to the least makes the frames clearly shorter it is put
 * back to what it was and left there: a screen held to 30 frames a second is not slow for what is drawn on it. One drop alone shows
 * nothing where a screen waits for its next refresh, so each is tried before that is said. Pure.
 */
export interface Density {
  readonly ratio: number;
  /** One frame took this many seconds. Gives the new ratio where it changed. */
  note(seconds: number): number | null;
}

const MOST = 2, LEAST = 0.75, STEP_BY = 0.25;
/** A frame this long is long (under 45 a second); a window is long where this share of its frames are, and smooth where under this share are. */
const LONG = 1 / 45, TOO_MANY = 0.33, FEW = 0.05;
const WINDOW = 1;
/** Clearly shorter: frames take under this share of what they took before the first drop. */
const HELPED = 0.9;
/** Left alone as no slower for the density, it is lowered again only where frames take this many times as long as they did then. */
const WORSE = 1.3;
/** Smooth windows before it goes up, doubling each time it had to come down again, and no more than this. */
const WAIT = 4, LONGEST_WAIT = 64;

export function densityOf(device: number): Density {
  const top = Math.max(LEAST, Math.min(MOST, device || 1));
  let ratio = top, time = 0, frames = 0, long = 0, smooth = 0, wait = WAIT, wentUp = false;
  /* What a frame took, and the density, before the drops being tried; and what one took where they were found to help nothing. */
  let before: { mean: number; ratio: number } | null = null, held = 0;
  return {
    get ratio() { return ratio; },
    note(seconds) {
      time += seconds;
      frames++;
      if (seconds > LONG) long++;
      if (time < WINDOW) return null;
      const share = long / frames, mean = time / frames;
      time = frames = long = 0;
      if (before !== null) {
        if (share <= TOO_MANY || mean < before.mean * HELPED) before = null;
        else if (ratio <= LEAST) {
          held = before.mean;
          smooth = 0;
          ratio = before.ratio;
          before = null;
          return ratio;
        }
      }
      if (share > TOO_MANY) {
        smooth = 0;
        if (wentUp) wait = Math.min(LONGEST_WAIT, wait * 2);
        wentUp = false;
        if (ratio <= LEAST || mean < held * WORSE) return null;
        before ??= { mean, ratio };
        ratio = Math.max(LEAST, ratio - STEP_BY);
        return ratio;
      }
      smooth = share < FEW ? smooth + 1 : 0;
      if (smooth < wait || ratio >= top) return null;
      smooth = 0;
      wentUp = true;
      ratio = Math.min(top, ratio + STEP_BY);
      return ratio;
    },
  };
}
