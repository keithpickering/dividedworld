/**
 * The slim strip a move's end or keep draws in its place in the thread (the move band design, section 3), from a MoveStripCard by props alone. The sentence
 * (visually hidden, and first) says all of it once to a screen reader, so the tag and the plate are hidden; the move's own line, the link up to the move and
 * the Act's date are read.
 */
import { useRef, type ReactElement, type ReactNode } from 'react';
import { useFloat } from '../glass/useFloat.ts';
import type { MoveStripCard } from './move-card.ts';
import './move-band.css';

export interface MoveStripProps {
  readonly strip: MoveStripCard;
  /** The move's sentence. */
  readonly line: ReactNode;
  /** The link up to the move. */
  readonly toMove: ReactNode;
  /** The Act's date and permalink. */
  readonly meta: ReactNode;
}

export function MoveStrip({ strip, line, toMove, meta }: MoveStripProps): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  useFloat(root);
  return (
    <div ref={root} className="kb-move-strip" data-kb-strip={strip.kind}>
      <p className="kb-move-strip-said kb-visually-hidden">{strip.said}</p>
      <span className="kb-move-strip-tag" aria-hidden="true">{strip.tag}</span>
      <span className="kb-move-strip-plate" aria-hidden="true">{strip.plate}</span>
      <span className="kb-move-strip-line">{line}</span>
      <span className="kb-move-strip-meta">{toMove}{meta}</span>
    </div>
  );
}
