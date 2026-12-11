/**
 * The cue (docs/plans/2026-12-11-effect-cues-design.md, section 6): a small glass panel beside a Mark that says, in a few words and
 * one looping drawing, the way through an effect the screen does not label. It is the glass tooltip's look (glass/tooltip.css) with a
 * gesture first, the words, a thin rule and a ✕ that closes it. It is no live region and takes no focus: while it shows, its Mark names
 * the words (`id`) as its description. Its place and its clock belong to the Mark, which also says on which side of it the cue stands (`side`, drawn as `data-kb-side`).
 */
import type { JSX } from 'react';
import { Gesture } from './gestures.tsx';
import './cue.css';

export type CueGesture = 'scrub' | 'peel' | 'tap' | 'sweep' | 'turn' | 'type' | 'catch';
export const CUE_GESTURES: readonly CueGesture[] = ['scrub', 'peel', 'tap', 'sweep', 'turn', 'type', 'catch'];
export interface CueProps {
  /** The words' element's id: the mark names it as its description. */
  readonly id: string;
  readonly words: string;
  readonly gesture: CueGesture;
  readonly onClose: () => void;
  /** Which way the tail points: right at a mark beside the cue (the default), or down at one below it. */
  readonly side?: 'left' | 'above';
}

export function Cue({ id, words, gesture, onClose, side = 'left' }: CueProps): JSX.Element {
  return (
    <div className="kb-cue" data-kb-cue="" data-kb-side={side}>
      <Gesture gesture={gesture} />
      <span id={id} className="kb-cue-words">{words}</span>
      <span className="kb-cue-rule" aria-hidden="true" />
      <button type="button" className="kb-cue-close" aria-label="Close tip" onClick={onClose}><span aria-hidden="true">✕</span></button>
      <span className="kb-cue-tail" aria-hidden="true" />
    </div>
  );
}
