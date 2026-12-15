// A stub the build replaces: the entrance's beats, stings and rest cue.
import type { MoveName } from '../glass/moves.ts';
import type { EventStory } from './event.ts';

export type EventPart = 'window' | 'seams' | 'star' | 'eyebrow' | 'name' | 'ghost' | 'from' | 'blade' | 'chevron'
  | 'plate' | 'shutters' | 'mount' | 'scan' | 'pane' | 'bloom' | 'glint' | 'air' | 'line' | 'foot';
export type StageMove = 'run' | 'turn' | 'thicken';
export type EventCue = 'open' | 'latch' | 'blade' | 'arrive' | 'hit' | 'empty';
export interface Beat { readonly at: number; readonly ms: number; readonly part: EventPart; readonly move: MoveName | StageMove }
export interface Sting { readonly at: number; readonly cue: EventCue }
export interface EventTimeline {
  readonly beats: readonly Beat[];
  readonly stings: readonly Sting[];
  readonly hitAt: number | null;
  readonly thickensAt: number | null;
  readonly endsAt: number;
}
export function eventTimeline(_story: EventStory, _pace?: number): EventTimeline {
  throw new Error('not built');
}
export function restCue(_story: EventStory): EventCue {
  throw new Error('not built');
}
