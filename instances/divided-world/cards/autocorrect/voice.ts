/**
 * The voice (docs/plans/2026-11-30-autocorrect-sounds-design.md, sections 2.1 and 2.2): what the tape's loops sound like and which
 * one-shots a peek plays, from how far tape moved each frame. A peek plays the pick-up the moment it begins (a few soft ticks of tape:
 * the owner's decision and take, 2026-11-30, after the first slow start clacked, none at all left a slow lift with no pick-up, and one
 * held for the start's verdict sounded only on a still press's let-go). A start that proves fast then plays one of two fast takes, in
 * turn, and a slow peek that speeds up plays one too (the owner's, the same day), once until it slows again. Pure: no
 * DOM and no mixer, so the whole rule is tested without either. The Effect feeds it `Hands.travel()` and the frame's length, and plays
 * what it returns.
 *
 * Speed is read on moving time: a frame counts at most MOVE_MS toward it. A hand that pressed and held still, then flicked, arrives as
 * one long frame, but its travel happened in the last pointer move, not across the rest before it.
 */
import type { Travel } from './hands.ts';

export type Loop = 'peek' | 'settle' | 'peel' | 'unroll' | 'corner';
export type Once = 'peek-fast-1' | 'peek-fast-2' | 'peek-start';
export interface VoiceSettings { readonly pace: number; readonly peekSettle: number }

/** Whether a peek's start was fast (a fast take follows its pick-up) is decided once it has lifted this far, or has moved for this long, whichever comes first. */
export const DECIDE_PX = 24;
export const DECIDE_MS = 80;
/** At or above this speed over the deciding stretch, a fast take plays; after the start, at or above it over the last SPEED_MS. */
export const FAST_PX_S = 400;
/** The most a frame counts toward speed, ms: about two pointer moves' worth, so a rest before a move is not read as the move's time. */
export const MOVE_MS = 33;
/** After the start, speed is read over this much of the latest moving time. */
export const SPEED_MS = 60;
/** A speed-up is no fast take unless at least this much tape moved over SPEED_MS: one twitch of a few px is not a pull. */
export const FAST_MIN_PX = 12;
/** After a fast take, the next waits until the speed has fallen below this. */
export const REARM_PX_S = 200;
/** The peek loop fades in over this long after the start is chosen, and again after a fast take mid-peek. */
export const LOOP_IN_MS = 300;
/** The peek loop is at full volume at this speed. */
export const PEEK_FULL_PX_S = 300;
/** A gain rises over ATTACK_MS and falls over RELEASE_MS. */
export const ATTACK_MS = 40;
export const RELEASE_MS = 120;

const LOOPS: readonly Loop[] = ['peek', 'settle', 'peel', 'unroll', 'corner'];
const clamp01 = (n: number): number => (n < 0 ? 0 : n > 1 ? 1 : n);

export class Voice {
  private settings: VoiceSettings;
  private readonly gains: Record<Loop, number> = { peek: 0, settle: 0, peel: 0, unroll: 0, corner: 0 };
  private window: { px: number; ms: number } | null = null;
  private take: 1 | 2 = 1;
  /** The latest frames' travel and moving time, at most SPEED_MS of it, for the speed after the start. */
  private recent: { px: number; ms: number }[] = [];
  /** Whether a speed-up may play a fast take: false from a fast take until the speed falls below REARM_PX_S. */
  private armed = false;
  /** Milliseconds since the window closed; null while the lead-in is not running (a window is open) and 1 before any peek. */
  private since: number | null = LOOP_IN_MS;

  constructor(settings: VoiceSettings) {
    this.settings = settings;
  }

  setSettings(settings: VoiceSettings): void {
    this.settings = settings;
  }

  /** One frame: what moved and how long the frame was. Returns the one-shots to play now and each loop's gain, 0 to 1. */
  step(t: Travel, ms: number): { readonly once: readonly Once[]; readonly gains: Readonly<Record<Loop, number>> } {
    const once: Once[] = [];
    const moving = Math.min(ms, MOVE_MS);
    const fastTake = (): void => {
      once.push(this.take === 1 ? 'peek-fast-1' : 'peek-fast-2');
      this.take = this.take === 1 ? 2 : 1;
      this.armed = false;
      this.since = 0;
    };
    if (t.starts > 0 && this.window === null) {
      once.push('peek-start');
      this.window = { px: 0, ms: 0 };
      this.since = null;
      this.recent = [];
    } else if (this.since !== null && this.window === null) {
      this.since += ms;
    }
    this.recent.push({ px: t.lift, ms: moving });
    let span = this.recent.reduce((n, f) => n + f.ms, 0);
    while (this.recent.length > 1 && span - this.recent[0]!.ms >= SPEED_MS) span -= this.recent.shift()!.ms;
    const w = this.window;
    if (w !== null) {
      w.px += t.lift;
      w.ms += moving;
      if (w.px >= DECIDE_PX || w.ms >= DECIDE_MS) {
        const fast = w.ms > 0 ? w.px / (w.ms / 1000) >= FAST_PX_S : w.px > 0;
        this.window = null;
        if (fast) fastTake();
        else { this.armed = true; this.since = 0; }
      }
    } else {
      const px = this.recent.reduce((n, f) => n + f.px, 0);
      const speed = span > 0 ? px / (span / 1000) : 0;
      if (this.armed && px >= FAST_MIN_PX && speed >= FAST_PX_S) fastTake();
      else if (!this.armed && speed < REARM_PX_S) this.armed = true;
    }
    if (ms > 0) {
      const s = moving / 1000;
      const ramp = this.since === null ? 0 : clamp01(this.since / LOOP_IN_MS);
      const full = (n: number): number => (n > 0 ? n : Infinity);
      const targets: Record<Loop, number> = {
        peek: clamp01(t.lift / s / PEEK_FULL_PX_S) * ramp,
        settle: clamp01(t.lay / s / full(this.settings.peekSettle)),
        peel: clamp01(t.peel / s / full(this.settings.pace)),
        unroll: clamp01(t.unroll / s / full(this.settings.pace)),
        /* A pick's corner lifting (the owner's, 2026-11-30: a peel starting should sound before its roll does): full while it lifts the whole frame. */
        corner: clamp01(t.corner / ms),
      };
      for (const l of LOOPS) {
        const g = this.gains[l];
        const next = g + (targets[l] - g) * (1 - Math.exp(-ms / (targets[l] > g ? ATTACK_MS : RELEASE_MS)));
        this.gains[l] = next < 0.001 ? 0 : next;
      }
    }
    return { once, gains: { ...this.gains } };
  }
}
