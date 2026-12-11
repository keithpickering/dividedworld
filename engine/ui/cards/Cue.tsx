// STUB (acceptance pack, effect cues, Task 4): the spec's types and the seven gestures; the component raises. The build replaces this file.
import type { JSX } from 'react';

export type CueGesture = 'scrub' | 'peel' | 'tap' | 'sweep' | 'turn' | 'type' | 'catch';
export const CUE_GESTURES: readonly CueGesture[] = ['scrub', 'peel', 'tap', 'sweep', 'turn', 'type', 'catch'];
export interface CueProps {
  readonly id: string;
  readonly words: string;
  readonly gesture: CueGesture;
  readonly onClose: () => void;
}
export function Cue(_props: CueProps): JSX.Element {
  throw new Error('not built');
}
