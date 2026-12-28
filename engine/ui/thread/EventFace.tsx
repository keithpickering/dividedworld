/**
 * What stands on the event band's pane (the event band design, sections 3 and 4), drawn from an EventCard by props alone: it reads no
 * context (a debut, the debut band design, draws a glint over the name, a bloom behind it and no story row), so a thread, a story and a test draw it the same. Everything but the sentence, the meta and the controls is hidden from a
 * screen reader, because the sentence (visually hidden, and first) says all of it once. The line is text and never markup. A class's
 * colors are its own (`classVars`), drawn from the card, which is public once announced; nothing here reads a private fact.
 */
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { classVars } from '../characters/classVars.ts';
import type { EventCard } from './event.ts';

export interface EventFaceProps {
  readonly card: EventCard;
  readonly name: string;
  readonly className: (key: string) => string;
  /** A class's pattern as a CSS background-image, where it has one. */
  readonly pattern?: (key: string) => string | undefined;
  /** The character's avatar. */
  readonly star: ReactNode;
  /** The Act's date and permalink. */
  readonly meta: ReactNode;
  /** A date in words, for when a Turn took effect. */
  readonly date: (iso: string) => string;
  /** Replay, where the entrance can play. */
  readonly controls?: ReactNode;
}

export function EventFace({ card, name, className: C, pattern, star, meta, date, controls }: EventFaceProps): ReactElement {
  const pat = card.to === null ? undefined : pattern?.(card.to);
  const plateStyle = { ...(card.to === null ? {} : classVars(card.to)), ...(pat === undefined ? {} : { '--kb-event-pattern': pat }) } as CSSProperties;
  return (
    <div className="kb-event-face" data-kb-event-kind={card.kind} data-kb-event-story={card.story}>
      <p className="kb-event-said kb-visually-hidden">{card.sentence}</p>
      <div className="kb-event-head">
        <div className="kb-event-star" aria-hidden="true">{star}</div>
        <div className="kb-event-who">
          {card.kind === 'debut' ? <i className="kb-event-bloom" aria-hidden="true" /> : null}
          <div className="kb-event-eyebrow">
            <span className="kb-event-kind" aria-hidden="true">{card.kind === 'debut' ? (card.again ? 'Re-debut' : 'Debut') : card.kind === 'reveal' ? 'Reveal' : 'Turn'}</span>
            <span className="kb-event-meta">{meta}</span>
          </div>
          <div className="kb-event-name" aria-hidden="true" style={{ '--kb-event-word': Math.max(1, ...name.split(/\s+/u).map((w) => w.length)) } as CSSProperties}>
            {name}
            {card.kind === 'debut' ? <i className="kb-event-glint" /> : null}
          </div>
        </div>
      </div>
      <div className="kb-event-story">
        {card.kind === 'debut' ? null : <>{card.from === null ? null : (
          <>
            <span className="kb-event-from" data-kb-class={card.from} style={classVars(card.from)} aria-hidden="true">
              <span className="kb-event-half">{C(card.from)}</span>
              <span className="kb-event-half">{C(card.from)}</span>
              <i className="kb-event-blade" />
            </span>
            <span className="kb-event-chevron" aria-hidden="true">»</span>
          </>
        )}
        {card.to === null ? (
          <span className="kb-event-mount" aria-hidden="true">
            Class not named
            {card.from === null ? <i className="kb-event-scan" /> : null}
          </span>
        ) : (
          <span className="kb-event-land" aria-hidden="true">
            <i className="kb-event-bloom" style={classVars(card.to)} />
            <span className="kb-event-plate" data-kb-class={card.to} style={plateStyle}>
              <span className="kb-event-cap" />
              <span className="kb-event-word">{C(card.to)}</span>
              <i className="kb-event-glint" />
              {card.kind === 'reveal' ? <i className="kb-event-shutters" /> : null}
            </span>
          </span>
        )}</>}
      </div>
      {card.kind === 'debut' ? <div className="kb-event-ghost" data-kb-art="" aria-hidden="true">{name}</div> : card.to === null ? null : <div className="kb-event-ghost" data-kb-art="" aria-hidden="true">{C(card.to)}</div>}
      {card.line === '' ? null : <p className="kb-event-line" aria-hidden="true">{`“${card.line}”`}</p>}
      {card.effect === null ? null : (
        <p className="kb-event-effect" aria-hidden="true">
          {card.effect.state === 'ahead' ? 'Takes effect at the next settlement' : `Took effect ${date(card.effect.at)}`}
        </p>
      )}
      {controls === undefined ? null : <div className="kb-event-controls">{controls}</div>}
    </div>
  );
}
