/**
 * It's Curtains' effect on a post (docs/plans/2026-11-23-its-curtains-design.md, sections 2.2 to 2.4 and 2.10; the plan's Task 6; every place has the row, docs/plans/2026-11-29-origin-row-design.md).
 * The curtain hangs over the post, author and all, and each reader opens it for themselves with a press: the open state is the reader's, in the page's memory, and nothing is saved, sent or counted.
 *
 * Wherever a post is drawn with a row (a thread's post, the ORIGIN box, the front door, a moment) the card sets `coversRow`, the engine draws the card's `Cover` over the whole row (Cover.tsx) and
 * gives this effect `cover`; the effect then draws `children` alone and only tells the Lens the cover's state, with the cover's own presses as its controls. Where a post has no row (History, which
 * draws no row card) there is no `cover` and the effect draws the words alone and says nothing: it has no curtain of its own.
 *
 * The Lens says the reader's state (`show`) and how it ends: the press on the curtain, or on the Lens's Open the curtain. Once all are open its control is Encore, which
 * shuts them again so the reader can replay the show. A moment's curtain is the moment's row's own: the reader's, opening nothing for anyone.
 */
import { useEffect, useRef } from 'react';
import type { CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { useShutCards } from '../../../../engine/ui/thread/cover.tsx';
import { itsCurtains } from '../../cards/its-curtains.ts';

const NO_COVER = { total: 0, shut: 0, open: () => {}, encore: () => {} };

/** The Lens's way out of a curtain that is shut. */
export const LENS_ENDS = 'Ends when you press the curtain.';

/** The Lens's state, a status of at most six words: which of a stack is shut, or that it is open. */
export const stateOf = (shut: number, total: number): string => (shut === 0 ? 'Open for you' : total === 1 ? 'Shut for you' : `${shut} of ${total} shut for you`);

/**
 * One component whether or not the engine gives a `cover`, so the words it holds are never mounted again when the cover comes or goes: a moment's play is withheld while it lands, then
 * its row's cover arrives, and a moment mounted again would land its play again, for good. With no cover it draws the words alone and says nothing.
 */
export function ItsCurtainsEffect({ cover, show, followed, moment, children }: EffectProps) {
  const { total, shut, open, encore } = cover ?? NO_COVER;
  const has = cover !== undefined;

  /* The curtain opening is the reader following the cue: fewer of its own shut, of the same total, seen as it happens (never on mount, and never in a moment). Said once.
     `cover` counts every card's covers on the post, and a set over the curtain that opens is not the curtain opening (#2410), so its own are counted from the row's shut cards. */
  const own = useShutCards().filter((card) => card === itsCurtains.key).length;
  const was = useRef({ own, total });
  const followed1 = useRef(false);
  useEffect(() => {
    const before = was.current;
    was.current = { own, total };
    if (!has || followed1.current || moment !== null || total !== before.total || own >= before.own) return;
    followed1.current = true;
    followed();
  }, [has, own, total, moment, followed]);

  /* The Lens's tab: the reader's state, its one control (the press on the curtain, or Encore), and the way out while shut. */
  useEffect(() => {
    if (!has) return;
    const view: CardView = {
      progress: null,
      state: stateOf(shut, total),
      ...(shut > 0 ? { ends: LENS_ENDS } : {}),
      yours: shut > 0,
      controls: [shut > 0 ? { kind: 'press', label: 'Open the curtain', run: open } : { kind: 'press', label: 'Encore', run: encore }],
      notes: {},
    };
    show(view);
  }, [show, has, shut, total, open, encore]);
  useEffect(() => () => { if (has) show(null); }, [show, has]);

  /* The engine draws the cover over the row; this draws the words alone. */
  return <>{children}</>;
}
