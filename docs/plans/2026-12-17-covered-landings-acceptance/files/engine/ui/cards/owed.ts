/**
 * Stub, laid with the plan's acceptance pack (docs/plans/2026-12-17-covered-landings-plan.md, Task 3): the owed entrances of a covered effect. The build replaces it.
 */
import type { Id } from '../data/api.ts';

export interface OwedState {
  /** Plays whose beat came while covered, oldest first. */
  readonly owed: readonly Id[];
  /** The play whose 'opened' beat the effect is given now. */
  readonly giving: Id | null;
  readonly covered: boolean;
  /** The effect holds the post's landings. */
  readonly held: boolean;
}

export type OwedEvent =
  | { readonly kind: 'opened'; readonly play: Id }
  | { readonly kind: 'covered'; readonly covered: boolean }
  | { readonly kind: 'held'; readonly held: boolean }
  | { readonly kind: 'frame' }
  | { readonly kind: 'gone'; readonly play: Id };

export const OWED_START: OwedState = { owed: [], giving: null, covered: false, held: false };

export function stepOwed(_state: OwedState, _event: OwedEvent): OwedState { throw new Error('stepOwed: not built'); }
