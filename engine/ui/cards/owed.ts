/**
 * The entrances a covered effect is owed (docs/plans/2026-12-17-covered-landings-plan.md, Task 3): a pure reducer. A play whose `opened` beat came while the post was covered is owed, and given one at a time, oldest first, once the post is uncovered and the effect holds nothing.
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

/** The first owed play moves to `giving` when nothing is being given, the post is uncovered, and the effect holds nothing. */
function give(state: OwedState): OwedState {
  if (state.giving !== null || state.covered || state.held || state.owed.length === 0) return state;
  return { ...state, owed: state.owed.slice(1), giving: state.owed[0]! };
}

export function stepOwed(state: OwedState, event: OwedEvent): OwedState {
  switch (event.kind) {
    case 'opened':
      if (!state.covered || state.giving === event.play || state.owed.includes(event.play)) return state;
      return { ...state, owed: [...state.owed, event.play] };
    case 'covered':
      if (state.covered === event.covered) return state;
      return give({ ...state, covered: event.covered });
    case 'held':
      if (state.held === event.held) return state;
      return give({ ...state, held: event.held });
    case 'frame':
      if (state.giving !== null) return { ...state, giving: null };
      return give(state);
    case 'gone': {
      const wasGiving = state.giving === event.play;
      const wasOwed = state.owed.includes(event.play);
      if (!wasGiving && !wasOwed) return state;
      return { ...state, owed: wasOwed ? state.owed.filter((p) => p !== event.play) : state.owed, giving: wasGiving ? null : state.giving };
    }
  }
}

/**
 * A live run reached `opened` while the post is uncovered, but an owed play is being given or others still wait for their frame: the play is owed behind them, once, so it is given after them in play order and never lost. Otherwise the state is returned as it was (an uncovered run with nothing owed is simply live; a covered one is `opened`'s).
 */
export function oweBehind(state: OwedState, play: Id): OwedState {
  if (state.covered || (state.giving === null && state.owed.length === 0)) return state;
  if (state.giving === play || state.owed.includes(play)) return state;
  return { ...state, owed: [...state.owed, play] };
}

/** What the effect's wiring sends: every `stepOwed` event, and `behind`. */
export type OwedWiring = OwedEvent | { readonly kind: 'behind'; readonly play: Id };

export function stepOwedWiring(state: OwedState, event: OwedWiring): OwedState {
  return event.kind === 'behind' ? oweBehind(state, event.play) : stepOwed(state, event);
}
