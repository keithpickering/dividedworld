/**
 * The sponge's voice (docs/plans/2026-11-30-whoops-graffiti-sounds-design.md, section 2.2): what the sponge's sounds do
 * for the hand that moves it. A pure class with no DOM and no mixer, in px of the post's box and ms, so every rule here
 * is tested without either. It reads three shapes of motion.
 *
 * Back and forth plays takes. A take plays at a sharp turn of a quick hand, and only then. A turn is a move heading back
 * against the last WINDOW_PX of the path (the cosine between the move and the window's summed heading is below TURN_COS,
 * and the window holds at least TURN_PX), so a circle or a figure 8, whose window bends with it, is never a turn. The
 * stretch since the last turn is timed (the first move of a stroke counts as FIRST_MOVE_MS, so it has a speed), and a
 * turn plays a take only when the stretch ran at SCRUB_PX_S or more: a fast take at FAST_PX_S or more, a slow one below.
 * A slower turn is part of a trail and plays nothing, and a stroke's start plays nothing. Each kind's takes go round in
 * order, so one never plays twice running, and each plays at its own pitch, near 1 and a step away from the last take's,
 * so two takes running never sound alike.
 *
 * Along plays two loops that follow the hand's speed, smoothed so a hand whose moves arrive every few frames does not
 * make them wobble. The drag is a slow trail's, and gives way to the swipe, a forceful one's, as that rises.
 *
 * A take takes over. While a take sounds the drag and the swipe are held silent, so a steady scrub is its takes alone;
 * the hold lasts the take's own length, and ends early once the hand has gone ALONG_PX since the take (the distance of
 * the moves that did not turn, counted from the take; a turn that plays no take does not restart it), so a forceful
 * move after a scrub brings the swipe back at once.
 *
 * The suds fill by the distance washed, over bare post as over ink, and drain slowly once the hand stops, as bubbles
 * go on popping. The drips are heard while the drawn sponge cursor is over the post and the sponge is not being heard
 * moving, because the cursor already sheds drips there. The goop (Whoops!'s ink) follows the speed of the sponge over
 * ink and of the author's pen; bare post makes none.
 *
 * Nothing here touches a clock: a caller hands in each move's time and each frame's length.
 */

/** How much of the path behind the hand a turn is judged against, px. */
export const WINDOW_PX = 40;
/** The least path the window must hold for a move to count as a turn, px. */
export const TURN_PX = 14;
/** A move is a turn when its cosine against the window's heading is below this (more than 120 degrees round). */
export const TURN_COS = -0.5;
/** The slowest a stretch may run and its turn still play a take, px a second. */
export const SCRUB_PX_S = 250;
/** At or above this a stretch's take is a fast one, px a second. */
export const FAST_PX_S = 600;
/** What the first move of a stroke counts as lasting, so that it has a speed, ms. */
export const FIRST_MOVE_MS = 16;
/** How many slow takes there are, played in turn. */
export const SLOW_TAKES = 6;
/** How many fast takes there are, played in turn. */
export const FAST_TAKES = 4;
/** How long a slow take sounds at rate 1, ms. */
export const SLOW_TAKE_MS = 470;
/** How long a fast take sounds at rate 1, ms. */
export const FAST_TAKE_MS = 260;
/** The distance along, without a turn, that ends a take's hold early, px. */
export const ALONG_PX = 120;
/** A take's pitch lies this far either side of 1, cents. */
export const PITCH_CENTS = 80;
/** A take's pitch is at least this far from the last take's, cents. */
export const PITCH_STEP_CENTS = 25;
/** The speed at which the drag is at full level, px a second. */
export const DRAG_FULL_PX_S = 250;
/** The speed at which the swipe begins to rise, px a second. */
export const SWIPE_FROM_PX_S = 250;
/** The speed at which the swipe is at full level, px a second. */
export const SWIPE_FULL_PX_S = 700;
/** The time constant of the smoothed speed, ms. */
export const SPEED_TAU_MS = 40;
/** Below this the smoothed speed is read as a hand at rest, px a second. */
export const STILL_PX_S = 10;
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
/** The time constant of the drag, the swipe and the goop rising, ms. */
export const ATTACK_MS = 40;
/** The time constant of the drag, the swipe and the goop falling, ms. */
export const RELEASE_MS = 150;

/** A take to play: which kind, which of that kind (from 1), and the rate to play it at. */
export type Take = { readonly kind: 'slow' | 'fast'; readonly n: number; readonly rate: number };

/** A level below this, aiming at 0, is 0. */
const FLOOR = 0.01;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Moves `level` toward `target` over `ms`, with the time constant for its direction; a level under FLOOR aiming at 0 is 0. */
function follow(level: number, target: number, ms: number, rise: number, fall: number): number {
  const tau = target > level ? rise : fall;
  const next = level + (target - level) * (1 - Math.exp(-ms / tau));
  return target === 0 && next < FLOOR ? 0 : next;
}

type Step = { readonly dx: number; readonly dy: number; readonly len: number };

export class Voice {
  private readonly random: () => number;
  /** The path behind the hand, oldest first, no longer than WINDOW_PX beyond its newest move. */
  private window: Step[] = [];
  private windowX = 0;
  private windowY = 0;
  private windowLen = 0;
  /** The stretch since the last turn: its length, when it began, and when its newest move came. */
  private stretchLen = 0;
  private stretchStart = 0;
  private lastT = 0;
  /** Whether the next move is the first of a stroke. */
  private fresh = true;
  /** How long the drag and the swipe stay held silent yet, ms, and the distance along since the take, px. */
  private hold = 0;
  private along = 0;
  private slowNext = 0;
  private fastNext = 0;
  private lastCents: number | null = null;
  private dist = 0;
  private inkDist = 0;
  private speed = 0;
  private shown = false;
  private dragLevel = 0;
  private swipeLevel = 0;
  private popsLevel = 0;
  private goopLevel = 0;
  private dripsLevel = 0;

  /** `random` gives each take its pitch: a number from 0 up to 1, as `Math.random` does. */
  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /** The loops' levels, 0 to 1, after the last frame. */
  get drag(): number { return this.dragLevel; }
  get swipe(): number { return this.swipeLevel; }
  get pops(): number { return this.popsLevel; }
  get goop(): number { return this.goopLevel; }
  get drips(): number { return this.dripsLevel; }

  /** The sponge moved by (dx, dy) px at `t` ms, over ink or not. The take to play, if this move turned. */
  wash(dx: number, dy: number, t: number, overInk: boolean): Take | null {
    const len = Math.hypot(dx, dy);
    if (!(len > 0)) return null;
    this.dist += len;
    if (overInk) this.inkDist += len;
    this.popsLevel = Math.min(1, this.popsLevel + len / POP_FILL_PX);

    let take: Take | null = null;
    const heading = Math.hypot(this.windowX, this.windowY);
    const turned =
      this.windowLen >= TURN_PX && heading > 0 &&
      (dx * this.windowX + dy * this.windowY) / (len * heading) < TURN_COS;
    if (turned) {
      const speed = this.stretchLen / (Math.max(this.lastT - this.stretchStart, 1) / 1000);
      if (speed >= SCRUB_PX_S) take = this.take(speed >= FAST_PX_S ? 'fast' : 'slow');
      this.window = [];
      this.windowX = this.windowY = this.windowLen = 0;
      this.stretchLen = 0;
      this.fresh = true;
    } else if (this.hold > 0) {
      this.along += len;
      if (this.along >= ALONG_PX) this.hold = 0;
    }

    if (this.fresh) {
      this.stretchStart = t - FIRST_MOVE_MS;
      this.fresh = false;
    }
    this.stretchLen += len;
    this.lastT = t;
    this.window.push({ dx, dy, len });
    this.windowX += dx;
    this.windowY += dy;
    this.windowLen += len;
    while (this.window.length > 1 && this.windowLen - this.window[0]!.len >= WINDOW_PX) {
      const old = this.window.shift()!;
      this.windowX -= old.dx;
      this.windowY -= old.dy;
      this.windowLen -= old.len;
    }
    return take;
  }

  /** The author's pen moved `px`. */
  pen(px: number): void {
    if (px > 0) this.inkDist += px;
  }

  /** Whether the drawn sponge cursor is over the post. */
  hover(on: boolean): void {
    this.shown = on;
  }

  /** The stroke ended: the next move starts one with nothing behind it to turn against. */
  end(): void {
    this.window = [];
    this.windowX = this.windowY = this.windowLen = 0;
    this.stretchLen = 0;
    this.fresh = true;
  }

  /** A frame of `ms`: the loops follow the moves since the last frame. True while any loop is above 0 or the sponge shows. */
  frame(ms: number): boolean {
    // A frame with no length to it (0, negative, NaN or infinite) changes nothing, so no speed is ever 0/0 or negative;
    // it answers from the levels as they stand, and its moves wait for the next real frame.
    if (!(ms > 0) || !Number.isFinite(ms)) return this.active();
    const secs = ms / 1000;
    const instant = this.dist / secs;
    this.speed += (instant - this.speed) * (1 - Math.exp(-ms / SPEED_TAU_MS));
    if (this.speed < STILL_PX_S) this.speed = 0;

    const held = this.hold > 0;
    const swipeTarget = clamp01((this.speed - SWIPE_FROM_PX_S) / (SWIPE_FULL_PX_S - SWIPE_FROM_PX_S));
    const dragTarget = Math.min(1, this.speed / DRAG_FULL_PX_S) * (1 - swipeTarget);
    this.swipeLevel = follow(this.swipeLevel, held ? 0 : swipeTarget, ms, ATTACK_MS, RELEASE_MS);
    this.dragLevel = follow(this.dragLevel, held ? 0 : dragTarget, ms, ATTACK_MS, RELEASE_MS);
    const goopTarget = Math.min(1, this.inkDist / secs / GOOP_FULL_PX_S);
    this.goopLevel = follow(this.goopLevel, goopTarget, ms, ATTACK_MS, RELEASE_MS);

    const dripsTarget = this.shown && !held ? 1 - Math.max(this.dragLevel, this.swipeLevel) : 0;
    this.dripsLevel = follow(this.dripsLevel, dripsTarget, ms, DRIP_IN_MS, DRIP_OUT_MS);

    this.hold = Math.max(0, this.hold - ms);
    this.popsLevel *= Math.exp(-ms / (POP_DRAIN_MS / 3));
    if (this.popsLevel < FLOOR) this.popsLevel = 0;
    this.dist = 0;
    this.inkDist = 0;

    return this.active();
  }

  /** Whether the sponge shows or any loop is above 0. */
  private active(): boolean {
    return this.shown || this.dragLevel > 0 || this.swipeLevel > 0 || this.popsLevel > 0 || this.goopLevel > 0 || this.dripsLevel > 0;
  }

  /** The next take of a kind, in order, at a pitch a step from the last take's; it also holds the drag and the swipe silent. */
  private take(kind: 'slow' | 'fast'): Take {
    const n = kind === 'slow' ? (this.slowNext++ % SLOW_TAKES) + 1 : (this.fastNext++ % FAST_TAKES) + 1;
    let cents = (this.random() * 2 - 1) * PITCH_CENTS;
    const last = this.lastCents;
    if (last !== null && Math.abs(cents - last) < PITCH_STEP_CENTS) cents = last > 0 ? last - PITCH_STEP_CENTS : last + PITCH_STEP_CENTS;
    this.lastCents = cents;
    const rate = 2 ** (cents / 1200);
    this.hold = (kind === 'slow' ? SLOW_TAKE_MS : FAST_TAKE_MS) / rate;
    this.along = 0;
    return { kind, n, rate };
  }
}
