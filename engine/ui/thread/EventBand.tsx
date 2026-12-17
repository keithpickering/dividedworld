/**
 * The event band in a thread (docs/plans/2026-12-14-event-band-design.md, sections 4, 6 and 8): an Act that is a reveal or an announced Turn, drawn as a window of the glass set in the board. The
 * window, the haze, the seams, the entrance's machinery, what "once" holds and the line of bands are `GlassBand`'s (GlassBand.tsx), shared with the move band; this gives it the event face (`EventFace`),
 * the class names of the face's parts, the event timeline at the player's pace, the story's rest cue, the sound keys the instance gives (`UiInstance.eventBand`) and the air: the class's tint, and
 * the thin air of the story that names none.
 */
import type { ReactElement, ReactNode } from 'react';
import { useKayfa } from '../context.tsx';
import type { EventBandCue, InstanceUi } from '../types.ts';
import { EventFace } from './EventFace.tsx';
import type { EventCard } from './event.ts';
import { eventTimeline, restCue, type EventCue, type EventPart } from './event-timeline.ts';
import { GlassBand, resetGlassBands } from './GlassBand.tsx';
import './event-band.css';

export { FRAMED_MS } from './GlassBand.tsx';
/** What this page has played, and the line, forgotten: for a test, which starts a page of its own. */
export const resetEventBands = resetGlassBands;

/** The parts of the face that a beat moves, by the class that finds them; the window, the pane, the seams and the air are the band's own. A part the face does not draw for the story (the blade where nothing is left, say) is not found and its beats are skipped. */
const PART: Readonly<Partial<Record<EventPart, string>>> = {
  star: '.kb-event-star', eyebrow: '.kb-event-eyebrow', name: '.kb-event-name', ghost: '.kb-event-ghost', from: '.kb-event-from', chevron: '.kb-event-chevron',
  plate: '.kb-event-plate', mount: '.kb-event-mount', blade: '.kb-event-blade', shutters: '.kb-event-shutters', scan: '.kb-event-scan', bloom: '.kb-event-bloom',
  glint: '.kb-event-glint', line: '.kb-event-line', foot: '.kb-event-effect',
};

/* ------------------------------------------------------------------------------------------ the sounds ---- */
/* The instance's cue names (types.ts) and the timeline's are one list: this does not compile if either gains or loses one. */
const SAME_CUES: [EventCue] extends [EventBandCue] ? ([EventBandCue] extends [EventCue] ? true : never) : never = true;
void SAME_CUES;

/** The sound key an instance gives a cue for a class: the class's own hit, else the hit it gives all, else the cue's. */
function keyOf(band: InstanceUi['eventBand'], cue: EventCue, to: string | null): string | undefined {
  if (band === undefined) return undefined;
  return cue === 'hit' && to !== null ? band.hits?.[to] ?? band.cues.hit : band.cues[cue];
}

export interface EventBandProps {
  /** The Act's id: what "this page has played it" is kept by. */
  readonly id: string;
  readonly card: EventCard;
  readonly name: string;
  /** The character's avatar. */
  readonly star: ReactNode;
  /** The Act's date and permalink. */
  readonly meta: ReactNode;
  readonly className: (key: string) => string;
  readonly pattern?: (key: string) => string | undefined;
  /** A date in words, for when a Turn took effect. */
  readonly date: (iso: string) => string;
}

export function EventBand({ id, card, name, star, meta, className, pattern, date }: EventBandProps): ReactElement {
  const { ui } = useKayfa();
  return (
    <GlassBand
      id={id}
      air={{ to: card.to, thin: card.story === 'scan' }}
      face={(controls) => <EventFace card={card} name={name} className={className} {...(pattern === undefined ? {} : { pattern })} star={star} meta={meta} date={date} {...(controls === undefined ? {} : { controls })} />}
      parts={PART}
      timeline={(pace) => eventTimeline(card.story, pace)}
      restCue={restCue(card.story)}
      soundKey={(cue) => keyOf(ui.eventBand, cue, card.to)}
      cueKey={`${card.story}:${card.to ?? ''}`}
    />
  );
}
