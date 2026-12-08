/**
 * The sponge's voice (docs/plans/2026-11-30-sponge-friction-design.md, Task 3): what the sponge's sounds do for the hand
 * that moves it. A pure class with no DOM and no mixer, in px of the post's box and ms, so every rule here is tested
 * without either.
 *
 * The sponge is one drag, a friction sound that follows the hand's velocity. Each frame the voice averages the moves'
 * velocity as a vector over VEL_TAU_MS and takes that vector's length as the speed. Because the vector is averaged and
 * not the speed, a reversal passes through 0 (the sound lets go at each turn of a scrub), and a circle keeps its speed
 * (the sound holds). The speed sets three things: the drag's level (a curve over the speed, so a gentle hand is still
 * heard), its brightness (the tone, a lowpass's cutoff) and its pitch (the rate). The pitch follows the speed averaged
 * again over RATE_TAU_MS, so it tracks how hard the hand is scrubbing and does not swoop at each turn.
 *
 * The suds fill by the distance washed, over bare post as over ink, and drain slowly once the hand stops, as bubbles go
 * on popping. The drips are heard while the drawn sponge cursor is over the post, and give way to the drag as it rises,
 * because the cursor already sheds drips there. The goop (Whoops!'s ink) follows the speed of the sponge over ink and of
 * the author's pen; bare post makes none.
 *
 * Nothing here touches a clock: a caller hands in each frame's length.
 */

/** The time constant of the averaged velocity vector, ms. */
export const VEL_TAU_MS = 30;
/** Below this the averaged speed is read as a hand at rest, px a second. */
export const STILL_PX_S = 8;
/** The speed at which the drag is at full level, full tone and full rate, px a second. */
export const FULL_PX_S = 900;
/** The exponent of the drag's level over the speed (below 1, so a gentle hand is still heard). */
export const GAIN_CURVE = 0.6;
/** The drag's rate at rest. */
export const RATE_MIN = 0.8;
/** The drag's rate at full speed. */
export const RATE_MAX = 1.3;
/** The time constant of the speed the rate follows, ms: long, so the pitch does not swoop at each turn of a scrub. */
export const RATE_TAU_MS = 200;
/** The tone's cutoff at rest, Hz. */
export const TONE_MIN_HZ = 700;
/** The tone's cutoff at full speed, Hz. */
export const TONE_MAX_HZ = 9000;
/** The time constant of the drag rising, ms. */
export const DRAG_ATTACK_MS = 15;
/** The time constant of the drag falling, ms. */
export const DRAG_RELEASE_MS = 60;
/** The distance washed that fills the suds, px. */
export const POP_FILL_PX = 500;
/** How long the suds take to drain once the hand stops, ms (the drain's time constant is a third of it). */
export const POP_DRAIN_MS = 1200;
/** The ink speed at which the goop is at full level, px a second. */
export const GOOP_FULL_PX_S = 500;
/** The time constant of the drips rising, ms. */
export const DRIP_IN_MS = 300;
/** The time constant of the drips falling, ms. */
export const DRIP_OUT_MS = 200;
/** The time constant of the goop rising, ms. */
export const ATTACK_MS = 40;
/** The time constant of the goop falling, ms. */
export const RELEASE_MS = 150;

/** A level below this, aiming at 0, is 0. */
const FLOOR = 0.01;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Moves `level` toward `target` over `ms`, with the time constant for its direction; a level under FLOOR aiming at 0 is 0. */
function follow(level: number, target: number, ms: number, rise: number, fall: number): number {
  const tau = target > level ? rise : fall;
  const next = level + (target - level) * (1 - Math.exp(-ms / tau));
  return target === 0 && next < FLOOR ? 0 : next;
}

export class Voice {
  /** The moves since the last real frame, px. */
  private fdx = 0;
  private fdy = 0;
  /** The averaged velocity vector, px a second, and the speed averaged again for the rate. */
  private vx = 0;
  private vy = 0;
  private rateSpeed = 0;
  private inkDist = 0;
  private shown = false;
  private dragLevel = 0;
  private rateNow = RATE_MIN;
  private toneNow = TONE_MIN_HZ;
  private popsLevel = 0;
  private goopLevel = 0;
  private dripsLevel = 0;

  /** The loops' levels, 0 to 1, after the last frame. */
  get drag(): number { return this.dragLevel; }
  get pops(): number { return this.popsLevel; }
  get goop(): number { return this.goopLevel; }
  get drips(): number { return this.dripsLevel; }
  /** The drag's playback rate, RATE_MIN to RATE_MAX, after the last frame. */
  get rate(): number { return this.rateNow; }
  /** The drag's lowpass cutoff, TONE_MIN_HZ to TONE_MAX_HZ, after the last frame. */
  get tone(): number { return this.toneNow; }

  /** The sponge moved by (dx, dy) px, over ink or not. Its time is not read: the frame's length is. */
  wash(dx: number, dy: number, _t: number, overInk: boolean): void {
    const len = Math.hypot(dx, dy);
    if (!(len > 0) || !Number.isFinite(len)) return;
    this.fdx += dx;
    this.fdy += dy;
    if (overInk) this.inkDist += len;
    this.popsLevel = Math.min(1, this.popsLevel + len / POP_FILL_PX);
  }

  /** The author's pen moved `px`. */
  pen(px: number): void {
    if (px > 0) this.inkDist += px;
  }

  /** Whether the drawn sponge cursor is over the post. */
  hover(on: boolean): void {
    this.shown = on;
  }

  /** The stroke ended. The velocity needs no reset: with no moves it dies away within a few frames. */
  end(): void {}

  /** A frame of `ms`: the loops follow the moves since the last frame. True while any loop is above 0 or the sponge shows. */
  frame(ms: number): boolean {
    // A frame with no length to it (0, negative, NaN or infinite) changes nothing, so no speed is ever 0/0 or negative;
    // it answers from the levels as they stand, and its moves wait for the next real frame.
    if (!(ms > 0) || !Number.isFinite(ms)) return this.active();
    const secs = ms / 1000;
    const k = 1 - Math.exp(-ms / VEL_TAU_MS);
    this.vx += (this.fdx / secs - this.vx) * k;
    this.vy += (this.fdy / secs - this.vy) * k;
    this.fdx = this.fdy = 0;
    const fs = Math.hypot(this.vx, this.vy);
    const speed = fs < STILL_PX_S ? 0 : fs;
    this.rateSpeed += (speed - this.rateSpeed) * (1 - Math.exp(-ms / RATE_TAU_MS));
    if (this.rateSpeed < STILL_PX_S) this.rateSpeed = 0;

    const norm = clamp01(speed / FULL_PX_S);
    this.dragLevel = follow(this.dragLevel, norm ** GAIN_CURVE, ms, DRAG_ATTACK_MS, DRAG_RELEASE_MS);
    this.toneNow = TONE_MIN_HZ * (TONE_MAX_HZ / TONE_MIN_HZ) ** norm;
    this.rateNow = RATE_MIN + (RATE_MAX - RATE_MIN) * clamp01(this.rateSpeed / FULL_PX_S);
    const goopTarget = Math.min(1, this.inkDist / secs / GOOP_FULL_PX_S);
    this.goopLevel = follow(this.goopLevel, goopTarget, ms, ATTACK_MS, RELEASE_MS);

    const dripsTarget = this.shown ? 1 - this.dragLevel : 0;
    this.dripsLevel = follow(this.dripsLevel, dripsTarget, ms, DRIP_IN_MS, DRIP_OUT_MS);

    this.popsLevel *= Math.exp(-ms / (POP_DRAIN_MS / 3));
    if (this.popsLevel < FLOOR) this.popsLevel = 0;
    this.inkDist = 0;

    return this.active();
  }

  /** Whether the sponge shows or any loop is above 0. */
  private active(): boolean {
    return this.shown || this.dragLevel > 0 || this.popsLevel > 0 || this.goopLevel > 0 || this.dripsLevel > 0;
  }
}
