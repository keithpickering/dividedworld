/**
 * The move band in a thread (docs/plans/2026-12-17-move-band-design.md, sections 3 to 6): a move that is in force, or has ended, drawn as a window of the glass set in the board. It is `GlassBand`
 * (GlassBand.tsx, the event band's machinery) with the move's face (`MoveFace`) in the pane, the move's timeline (`moveTimeline`) at the player's pace, and the move's sounds.
 *
 * The play key is the card's (`moveCard`): the move's Act while it is in force, and the Act and the end's Act once it has ended. So a band whose move ends while it is mounted (an end that arrives
 * live) has a new key and is a new entrance: it is not seen, it joins the line when it has been framed for 300ms (the event band's line, one for every face) and plays its ending as a turnover, with
 * no opening, the band standing as it was, where the reader was shown the band's pane at the key before; where the band was still waiting for its first sight (the landing never shown), it plays the
 * ending as a whole entrance, opening and all, and shows nothing of the ending until it starts. A keep changes the star, the sub line and the sentence at rest and plays nothing. A band mounted at a key this page has already played is at rest with no
 * sound, and a band mounted at an ended move's key with none played sounds its rest cue once when framed, as any band does.
 *
 * The air is the house's, in every story: it never turns to a color and never thickens, because a move has no class. The sound of a cue: `hit` is the instance's `moveHits` for the story, else its `hit`;
 * every other cue is the instance's own for it.
 */
import { useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { officeRole } from '../board/move-words.ts';
import { useKayfa } from '../context.tsx';
import type { MoveNow } from '../data/api.ts';
import { shortDate } from '../postbit/dates.ts';
import type { MoveBandStory } from '../types.ts';
import { GlassBand } from './GlassBand.tsx';
import { MoveFace } from './MoveFace.tsx';
import { moveCard, type MoveCard, type MoveStory } from './move-card.ts';
import { moveRestCue, moveTimeline, type MovePart } from './move-timeline.ts';

/* The instance's story names (types.ts) and the card's are one list: this does not compile if either gains or loses one. */
const SAME_CUES: [MoveStory] extends [MoveBandStory] ? ([MoveBandStory] extends [MoveStory] ? true : never) : never = true;
void SAME_CUES;

/** The parts of the face that a beat moves, by the class that finds them; the window, the pane, the seams and the air are the band's own. */
const PART: Readonly<Partial<Record<MovePart, string>>> = {
  star: '.kb-event-star', eyebrow: '.kb-event-eyebrow', name: '.kb-event-name', ghost: '.kb-event-ghost', chip: '.kb-move-chip', meter: '.kb-move-meter',
  scan: '.kb-event-scan', blade: '.kb-event-blade', chevron: '.kb-event-chevron', plate: '.kb-event-plate', bloom: '.kb-event-bloom', glint: '.kb-event-glint',
  line: '.kb-event-line', foot: '.kb-move-sub',
};

export interface MoveBandProps {
  readonly move: MoveNow;
  /** The move's maker's avatar. */
  readonly star: ReactNode;
  /** The move's date and permalink. */
  readonly meta: ReactNode;
  /** The move's sentence. */
  readonly line: ReactNode;
  /** The keeper's name where the move was kept and the page knows it, else null. */
  readonly keeper: string | null;
  /** A link down to the move's end or keep, where there is one. */
  readonly down?: ReactNode;
}

export function MoveBand({ move, star, meta, line, keeper, down }: MoveBandProps): ReactElement {
  const { ui } = useKayfa();
  const card = moveCard({ move, role: officeRole(ui.copy, move.office ?? undefined), keeper, date: shortDate });
  /* The look the face shows: a turnover plays from the chip standing, so a new key's card waits for the band to say its entrance has begun (or that it rests there). Its `said` is the log-like truth for a screen reader and is never held. */
  const [revealed, setRevealed] = useState(card.playKey);
  const held = useRef<MoveCard>(card);
  /* The held look is written when a render commits, so a render React discards leaves none held. */
  useLayoutEffect(() => { if (revealed === card.playKey) held.current = card; });
  const visual: MoveCard = revealed === card.playKey ? card : { ...held.current, said: card.said };
  return (
    <GlassBand
      id={card.playKey}
      onReveal={setRevealed}
      face={(controls) => (
        <MoveFace
          card={visual} star={star} meta={meta} line={line}
          {...(controls === undefined && down === undefined ? {} : { controls: <>{controls}{down}</> })}
        />
      )}
      parts={PART}
      timeline={(pace, turnover) => moveTimeline(card.story, pace, turnover)}
      restCue={moveRestCue(card.story)}
      soundKey={(cue) => (cue === 'hit' ? ui.eventBand?.moveHits?.[card.story] ?? ui.eventBand?.cues.hit : ui.eventBand?.cues[cue])}
      cueKey={card.story}
    />
  );
}
