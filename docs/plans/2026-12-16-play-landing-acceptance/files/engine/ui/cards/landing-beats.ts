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

export interface LandingBeats {
  readonly startAt: number;
  readonly throwMs: number;
  readonly hitAt: number;
  readonly floodMs: number;
  readonly shutAt: number;
  readonly holdMs: number;
  readonly openAt: number;
  readonly fallMs: number;
  readonly recedeAt: number;
  readonly recedeMs: number;
  readonly endsAt: number;
}
export function landingBeats(_kind: LandingKind, _pace: number, _index?: number): LandingBeats {
  throw new Error('not built');
}

export interface LandingLook {
  readonly kind: LandingKind;
  readonly face: 'card' | 'back';
  readonly flavor: Alignment | null;
}
export function landingLook(
  _play: { readonly faceDown?: true; readonly caught?: string; readonly untaken?: true },
  _card: { readonly alignment: Alignment; readonly draws: boolean } | undefined,
): LandingLook {
  throw new Error('not built');
}
