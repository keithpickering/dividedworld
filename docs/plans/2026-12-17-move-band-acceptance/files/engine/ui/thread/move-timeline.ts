/**
 * STUB (acceptance pack, the move band plan, Task 4): the types and functions of the Spec, with bodies that throw. The build replaces this file.
 */
import type { MoveName } from '../glass/moves.ts';
import type { EventCue } from './event-timeline.ts';
import type { MoveStory } from './move-card.ts';

export type MovePart = 'window' | 'seams' | 'star' | 'eyebrow' | 'name' | 'ghost' | 'chip' | 'meter' | 'scan'
  | 'blade' | 'chevron' | 'plate' | 'pane' | 'bloom' | 'glint' | 'line' | 'foot';
export interface MoveBeat { readonly at: number; readonly ms: number; readonly part: MovePart; readonly move: MoveName | 'run' }
export interface MoveTimeline {
  readonly beats: readonly MoveBeat[];
  readonly stings: readonly { readonly at: number; readonly cue: EventCue }[];
  readonly hitAt: number;
  readonly endsAt: number;
}
export function moveTimeline(_story: MoveStory, _pace?: number, _turnover?: boolean): MoveTimeline {
  throw new Error('not built');
}
export function moveRestCue(_story: MoveStory): EventCue {
  throw new Error('not built');
}
