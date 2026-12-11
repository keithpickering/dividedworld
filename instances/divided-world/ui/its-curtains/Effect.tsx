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

/** The Lens's way out of a curtain that is shut. */
export const LENS_ENDS = 'Ends when you press the curtain.';

/** The Lens's state, a status of at most six words: which of a stack is shut, or that it is open. */
export const stateOf = (shut: number, total: number): string => (shut === 0 ? 'Open for you' : total === 1 ? 'Shut for you' : `${shut} of ${total} shut for you`);

export function ItsCurtainsEffect({ cover, ...props }: EffectProps) {
  return cover ? <CoveredWords cover={cover} {...props} /> : <>{props.children}</>;
}

function CoveredWords({ cover, show, followed, moment, children }: EffectProps & { readonly cover: NonNullable<EffectProps['cover']> }) {
  const { total, shut, open, encore } = cover;

  /* The curtain opening is the reader following the cue: fewer shut of the same total, seen as it happens (never on mount, and never in a moment). Said once. */
  const was = useRef({ shut, total });
  const followed1 = useRef(false);
  useEffect(() => {
    const before = was.current;
    was.current = { shut, total };
    if (followed1.current || moment !== null || total !== before.total || shut >= before.shut) return;
    followed1.current = true;
    followed();
  }, [shut, total, moment, followed]);

  /* The Lens's tab: the reader's state, its one control (the press on the curtain, or Encore), and the way out while shut. */
  useEffect(() => {
    const view: CardView = {
      progress: null,
      state: stateOf(shut, total),
      ...(shut > 0 ? { ends: LENS_ENDS } : {}),
      yours: shut > 0,
      controls: [shut > 0 ? { kind: 'press', label: 'Open the curtain', run: open } : { kind: 'press', label: 'Encore', run: encore }],
      notes: {},
    };
    show(view);
  }, [show, shut, total, open, encore]);
  useEffect(() => () => show(null), [show]);

  /* The engine draws the cover over the row; this draws the words alone. */
  return <>{children}</>;
}
