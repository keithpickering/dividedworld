/**
 * Tune It Out's effect on a post (docs/plans/2026-11-27-season-two-cards-design.md, section 4; the plan's Task 10; every place has the row, docs/plans/2026-11-29-origin-row-design.md).
 * Wherever a post is drawn with a row (a thread's post, the ORIGIN box, the front door, a moment) the card sets `coversRow`, the engine draws the set over the whole row (Cover.tsx) and
 * gives this effect `cover`; the effect then draws `children` alone and tells the Lens what the set shows, which the Cover keeps for it (status.ts), and how it ends. It also makes the
 * page read the reader's releases of the play (an effect's plays are what the page reads them for), so a reader who tuned the post in on another device is never covered. Where a post has
 * no row (History, which draws no row card) there is no `cover` and the effect draws the words alone and says nothing: it has no set of its own.
 * Nothing is saved or sent from here: the release is the Cover's, at the lock. A moment's set is the Cover's too (`CoverProps.moment`): it sounds as a live one and keeps nothing.
 */
import { useEffect, useRef } from 'react';
import type { CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { useDialTurned, useSetWords } from './status.ts';

/** The Lens's way out of a set that is tuned to static. */
export const LENS_ENDS = 'Ends when you turn both dials to the station.';

/**
 * One component whether or not the engine gives a `cover`, so the words it holds are never mounted again when the cover comes or goes: a moment's play is withheld while it lands, then
 * its row's cover arrives, and a moment mounted again would land its play again, for good. With no cover it draws the words alone and says nothing.
 */
export function TuneItOutEffect({ plays, cover, released, show, followed, moment, children }: EffectProps) {
  const id = plays[0]?.id;
  const has = cover !== undefined;
  const said = useSetWords(id);
  const through = id !== undefined && released.has(id);
  const shut = has && cover.shut > 0 && !through;
  /* A dial turned is the reader following the cue: said once, and never in a moment. */
  const followed1 = useRef(false);
  useDialTurned(id, () => {
    if (!has || followed1.current || moment !== null) return;
    followed1.current = true;
    followed();
  });
  const state = shut ? said ?? 'Static on the screen' : 'Tuned in';

  useEffect(() => {
    if (!has) return;
    const view: CardView = { progress: null, state, ...(shut ? { ends: LENS_ENDS } : {}), yours: shut, controls: [], notes: {} };
    show(view);
  }, [show, has, state, shut]);
  useEffect(() => () => { if (has) show(null); }, [show, has]);

  /* The engine draws the set over the row; this draws the words alone. */
  return <>{children}</>;
}
