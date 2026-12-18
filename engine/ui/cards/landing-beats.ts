/**
 * The beats of a landing and the look a play lands with. A landing is one card thrown at one post: it flies in, hits
 * (the shake and the sting's first strike), floods the post's content area in its flavor's color (a cover) or does not
 * (a tap), holds, then the card falls and the flood recedes. This module is pure arithmetic and a lookup, so the one
 * host that runs a post's landings, and its tests, read one timetable and never a second copy of the numbers.
 *
 * Every duration is its constant times the pace, rounded by itself, and every time is a sum of rounded durations, so
 * the beats always add up exactly whatever the pace; at a pace of 0 every beat is 0 and the landing is instant.
 */
import type { Alignment } from '../../rules/types.ts';

/** `cover`: the flood covers the content area. `tap`: the card hits and falls with no flood. */
export type LandingKind = 'cover' | 'tap';

export const THROW_MS = 300;
export const FLOOD_MS = 135;
export const HOLD_MS = 280;
export const FALL_MS = 440;
export const RECEDE_LAG_MS = 53;
export const RECEDE_MS = 352;
export const CASCADE_STEP_MS = 90;
/** The longest a shut cover waits for the post's effects to settle. */
export const SETTLE_CAP_MS = 600;
/** How long a post is framed before a waiting landing starts on it. */
export const LANDING_FRAMED_MS = 300;
/** Where no animation frame comes (a hidden tab), how long a step that waits one for waits before it goes on without it. */
export const FRAME_FALLBACK_MS = 100;

export interface LandingBeats {
  readonly startAt: number;   // the throw starts
  readonly throwMs: number;
  readonly hitAt: number;     // the card lands: the shake and the sting's first strike
  readonly floodMs: number;   // 0 for a tap
  readonly shutAt: number;    // the area is covered (a tap: the hit); the play is drawn from here
  readonly holdMs: number;
  readonly openAt: number;    // the card starts to fall
  readonly fallMs: number;
  readonly recedeAt: number;  // the flood starts to leave (a tap: openAt)
  readonly recedeMs: number;  // 0 for a tap
  readonly endsAt: number;    // nothing of the landing is left: the card's own entrance starts here
}

const scaled = (base: number, pace: number): number => Math.round(base * pace);

/** The timetable of one landing, in ms from the moment the host begins; `index` is its place in a cascade of landings. */
export function landingBeats(kind: LandingKind, pace: number, index = 0): LandingBeats {
  const throwMs = scaled(THROW_MS, pace);
  const holdMs = scaled(HOLD_MS, pace);
  const fallMs = scaled(FALL_MS, pace);
  const startAt = index * scaled(CASCADE_STEP_MS, pace);
  const hitAt = startAt + throwMs;
  const cover = kind === 'cover';
  const floodMs = cover ? scaled(FLOOD_MS, pace) : 0;
  const shutAt = hitAt + floodMs;
  const openAt = shutAt + holdMs;
  const recedeAt = cover ? openAt + scaled(RECEDE_LAG_MS, pace) : openAt;
  const recedeMs = cover ? scaled(RECEDE_MS, pace) : 0;
  return { startAt, throwMs, hitAt, floodMs, shutAt, holdMs, openAt, fallMs, recedeAt, recedeMs, endsAt: openAt + fallMs };
}

export interface LandingLook {
  readonly kind: LandingKind;
  /** The played card's own face, or the engine's card back. */
  readonly face: 'card' | 'back';
  /** The flavor whose color floods and whose sting sounds; null sounds the impact alone and floods nothing. */
  readonly flavor: Alignment | null;
}

/**
 * What a play lands as. A face-down play, or a card this machine does not have, shows the card back and gives nothing
 * away. A caught or untaken play shows its own face but only taps; otherwise a card that draws covers. A play drawn
 * under the row's shut covers (`behind`) taps too, keeping its face and flavor: its flood would be hidden by the
 * cover, so the card's throw says it landed.
 */
export function landingLook(
  play: { readonly faceDown?: true; readonly caught?: string; readonly untaken?: true },
  card: { readonly alignment: Alignment; readonly draws: boolean; readonly behind?: boolean } | undefined,
): LandingLook {
  if (play.faceDown || !card) return { kind: 'tap', face: 'back', flavor: null };
  const taps = play.caught !== undefined || play.untaken === true || !card.draws || card.behind === true;
  return { kind: taps ? 'tap' : 'cover', face: 'card', flavor: card.alignment };
}
