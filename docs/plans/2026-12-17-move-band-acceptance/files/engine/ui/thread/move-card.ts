/**
 * STUB (acceptance pack, the move band plan, Task 3): the types and functions of the Spec, with bodies that throw. The build replaces this file.
 */
import type { MoveNow } from '../data/api.ts';

export type MoveStory = 'land' | 'met' | 'drain' | 'struck' | 'short' | 'handover';
export type MoveCap = 'met' | 'gone' | 'down' | 'hand';
export interface MoveCardInput {
  readonly move: MoveNow;
  /** Who made it, as a sentence begins ("The Boss", "A Moderator"): `officeRole` of the instance's copy and `move.office`. */
  readonly role: string;
  /** The keeper's name where `move.keep` is set and the page knows it, else null. */
  readonly keeper: string | null;
  /** A date in words ("Dec 17"). */
  readonly date: (iso: string) => string;
}
export interface MoveCard {
  readonly state: 'force' | 'ended';
  readonly story: MoveStory;
  readonly label: string;
  readonly chip: { readonly text: string; readonly meter: number | null; readonly lit: boolean };
  readonly plate: { readonly word: string; readonly cap: MoveCap; readonly hollow: boolean } | null;
  readonly ghost: string;
  readonly sub: string;
  readonly said: string;
  readonly playKey: string;
}
export function moveCard(_input: MoveCardInput): MoveCard {
  throw new Error('not built');
}
export interface MoveStripCard { readonly kind: 'ended' | 'kept'; readonly tag: string; readonly plate: string; readonly said: string }
export function moveStrip(_act: { readonly kind: 'move_end' | 'move_keep'; readonly payload: Readonly<Record<string, unknown>> }, _keeper: string | null): MoveStripCard {
  throw new Error('not built');
}
