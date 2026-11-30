/**
 * The voice (docs/plans/2026-11-30-autocorrect-sounds-design.md, sections 2.1 and 2.2): what the tape's loops sound like and which
 * one-shot a peek begins with, from how far tape moved each frame. A fast start plays one of two takes; a slow start is silent (the
 * owner's decision, 2026-11-30: tape lifting slowly is nearly silent, and the recording clacked), and only the peek loop's lead-in follows. Pure: no DOM and no mixer, so the whole rule is tested without
 * either. The Effect feeds it `Hands.travel()` and the frame's length, and plays what it returns.
 */
import type { Travel } from './hands.ts';

export type Loop = 'peek' | 'settle' | 'peel' | 'unroll';
export type Once = 'peek-fast-1' | 'peek-fast-2';
export interface VoiceSettings { readonly pace: number; readonly peekSettle: number }

/** A peek's start is chosen (a fast take, or silence for a slow one) once it has lifted this far, or has run this long, whichever comes first. */
export const DECIDE_PX = 24;
export const DECIDE_MS = 80;
/** At or above this speed over the deciding stretch, a fast take plays. */
export const FAST_PX_S = 400;
/** The peek loop fades in over this long after the start is chosen. */
export const LOOP_IN_MS = 300;
/** The peek loop is at full volume at this speed. */
export const PEEK_FULL_PX_S = 300;
/** A gain rises over ATTACK_MS and falls over RELEASE_MS. */
export const ATTACK_MS = 40;
export const RELEASE_MS = 120;

const LOOPS: readonly Loop[] = ['peek', 'settle', 'peel', 'unroll'];
const clamp01 = (n: number): number => (n < 0 ? 0 : n > 1 ? 1 : n);

export class Voice {
  private settings: VoiceSettings;
  private readonly gains: Record<Loop, number> = { peek: 0, settle: 0, peel: 0, unroll: 0 };
  private window: { px: number; ms: number } | null = null;
  private take: 1 | 2 = 1;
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
    if (t.starts > 0 && this.window === null) {
      this.window = { px: 0, ms: 0 };
      this.since = null;
    } else if (this.since !== null && this.window === null) {
      this.since += ms;
    }
    const w = this.window;
    if (w !== null) {
      w.px += t.lift;
      w.ms += ms;
      if (w.px >= DECIDE_PX || w.ms >= DECIDE_MS) {
        const fast = w.ms > 0 ? w.px / (w.ms / 1000) >= FAST_PX_S : w.px > 0;
        if (fast) {
          once.push(this.take === 1 ? 'peek-fast-1' : 'peek-fast-2');
          this.take = this.take === 1 ? 2 : 1;
        }
        this.window = null;
        this.since = 0;
      }
    }
    if (ms > 0) {
      const s = ms / 1000;
      const ramp = this.since === null ? 0 : clamp01(this.since / LOOP_IN_MS);
      const full = (n: number): number => (n > 0 ? n : Infinity);
      const targets: Record<Loop, number> = {
        peek: clamp01(t.lift / s / PEEK_FULL_PX_S) * ramp,
        settle: clamp01(t.lay / s / full(this.settings.peekSettle)),
        peel: clamp01(t.peel / s / full(this.settings.pace)),
        unroll: clamp01(t.unroll / s / full(this.settings.pace)),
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
