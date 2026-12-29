/**
 * Cut to Pieces' effect on a post (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 4). The puzzle is the card's `Cover` (Cover.tsx), over the whole row; this draws `children` alone and tells the Lens what the cover
 * says (status.ts) and how it ends. It also makes the page read the reader's releases of the play (an effect's plays are what the page reads them for), so a reader who solved it on another device is never covered.
 * Where a post has no row there is no `cover`, and the words stand plain.
 */
import { useEffect, useRef } from 'react';
import type { CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { keyOf, useCount, useMoved } from './status.ts';

const ENDS = 'Ends when you put the last piece in place.';

/** One component with or without a `cover`, so the words it holds are never mounted again when the cover comes or goes (tune-it-out/Effect.tsx says why). */
export function CutToPiecesEffect({ plays, cover, released, show, followed, moment, children }: EffectProps) {
  const id = plays[0]?.id;
  const has = cover !== undefined;
  const count = useCount(id === undefined ? undefined : keyOf(id, moment !== null));
  const shut = has && cover.shut > 0 && !(id !== undefined && released.has(id));
  /* A piece moved is the reader following the cue: said once, and never in a moment. */
  const said = useRef(false);
  useMoved(id, () => {
    if (!has || said.current || moment !== null) return;
    said.current = true;
    followed();
  });
  const state = !shut ? 'Back together' : count ? `${count.placed} of ${count.of} in place` : 'In pieces';
  const progress = !shut ? 1 : count ? count.placed / count.of : 0;

  useEffect(() => {
    if (!has) return;
    const view: CardView = { progress, state, ...(shut ? { ends: ENDS } : {}), yours: shut, controls: [], notes: {} };
    show(view);
  }, [show, has, state, progress, shut]);
  useEffect(() => () => { if (has) show(null); }, [show, has]);

  return <>{children}</>;
}
