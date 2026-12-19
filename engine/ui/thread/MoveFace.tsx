/**
 * What stands on the move band's pane (the move band design, section 3), drawn from a MoveCard by props alone: it reads no context, so a thread, a story and a
 * test draw it the same. It is the event face's own face (EventFace.tsx) for a move: the parts that are the same part keep its class names, so the band finds them
 * as it finds the event face's, and what is a move's own (the chip, its meter, the sub line) is `kb-move-*`. Everything but the sentence, the meta, the move's
 * line, the sub and the controls is hidden from a screen reader, because the sentence (visually hidden, and first) says all of it once. A move has no class, so no
 * class color is drawn here: the chip and the plate are bare steel (move-band.css). The headline is the kind's short title ("Board renamed", the move band titles
 * design), never the label: who moved is said in words by the sentence, which reads the label.
 */
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import type { MoveCard } from './move-card.ts';
import './event-band.css';
import './move-band.css';

export interface MoveFaceProps {
  readonly card: MoveCard;
  /** The move's maker's avatar. */
  readonly star: ReactNode;
  /** The move's date and permalink. */
  readonly meta: ReactNode;
  /** The move's sentence. */
  readonly line: ReactNode;
  /** Replay, where the entrance can play. */
  readonly controls?: ReactNode;
}

export function MoveFace({ card, star, meta, line, controls }: MoveFaceProps): ReactElement {
  const { chip, plate } = card;
  const meterStyle = chip.meter === null ? undefined : ({ '--kb-move-meter': `${Number((chip.meter * 100).toFixed(2))}%` } as CSSProperties);
  return (
    <div className="kb-event-face kb-move-face" data-kb-move-story={card.story} data-kb-move-state={card.state}>
      <p className="kb-event-said kb-visually-hidden">{card.said}</p>
      <div className="kb-event-head">
        <div className="kb-event-star" aria-hidden="true">{star}</div>
        <div className="kb-event-who">
          <i className="kb-event-bloom" aria-hidden="true" />
          <div className="kb-event-eyebrow">
            <span className="kb-event-kind" aria-hidden="true">Move</span>
            <span className="kb-event-meta">{meta}</span>
          </div>
          <div className="kb-event-name" aria-hidden="true" style={{ '--kb-event-word': Math.max(1, ...card.title.split(/\s+/u).map((w) => w.length)) } as CSSProperties}>{card.title}</div>
        </div>
      </div>
      <div className="kb-event-story">
        <span className="kb-move-chip" aria-hidden="true" {...(chip.lit ? { 'data-kb-lit': '' } : {})}>
          <span className="kb-event-half">{chip.text}</span>
          <span className="kb-event-half">{chip.text}</span>
          <i className="kb-event-blade" />
          {chip.meter === null ? null : <i className="kb-move-meter" style={meterStyle} />}
          {card.story === 'short' ? <i className="kb-event-scan" /> : null}
        </span>
        {plate === null ? null : (
          <>
            <span className="kb-event-chevron" aria-hidden="true">»</span>
            <span className="kb-event-plate" aria-hidden="true" data-kb-cap={plate.cap} {...(plate.hollow ? { 'data-kb-hollow': '' } : {})}>
              <span className="kb-event-cap" />
              <span className="kb-event-word">{plate.word}</span>
              <i className="kb-event-glint" />
            </span>
          </>
        )}
      </div>
      <div className="kb-event-ghost" data-kb-art="" aria-hidden="true">{card.ghost}</div>
      <p className="kb-event-line">{line}</p>
      <p className="kb-move-sub">{card.sub}</p>
      {controls === undefined ? null : <div className="kb-event-controls">{controls}</div>}
    </div>
  );
}
