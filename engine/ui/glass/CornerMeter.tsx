/**
 * The corner plate (docs/plans/2026-12-30-glass-loading-design.md, sections 2.1, 2.2 and 2.5): a slanted plate with the Signal meter that says
 * the next screen is coming, at the menu bar's upper right corner, or the window's on a page with no bar. It shows once a move has been out
 * for 150 ms and then stays 400 ms at least. It takes no press and says nothing: the page's status does (Page.tsx).
 */
import { useEffect, useState } from 'react';
import { motionReduced } from '../appearance.ts';
import { useKayfa } from '../context.tsx';
import { CORNER_KEEP_MS, useShown } from '../wait.ts';
import { useFeel } from './motion.ts';
import { Spinner } from './Spinner.tsx';

/** How long the plate takes to slide out, in ms (shell.css). */
const CORNER_OUT_MS = 180;

/** The plate as it stands: `on` while it is shown, `drawn` for its slide out too. */
export interface Corner { readonly on: boolean; readonly drawn: boolean }

/** The plate's state for a move that is out (`moving`: a load that is not a silent re-read). A page holds it, so it outlives a bar that comes or goes as the move lands. */
export function useCorner(moving: boolean): Corner {
  const { ui } = useKayfa();
  const feel = useFeel(ui.glass.motion);
  const on = useShown(moving, { keep: CORNER_KEEP_MS });
  /* Kept drawn for the slide out, so a press during it brings the same plate back from where it is. */
  const [drawn, setDrawn] = useState(false);
  if (on && !drawn) setDrawn(true);
  const still = !feel || motionReduced();
  useEffect(() => {
    if (on || !drawn) return undefined;
    if (still) { setDrawn(false); return undefined; }
    const t = setTimeout(() => setDrawn(false), CORNER_OUT_MS);
    return () => clearTimeout(t);
  }, [on, drawn, still]);
  return { on, drawn: on || (drawn && !still) };
}

export function CornerMeter({ corner, fixed = false, kept = false }: { readonly corner: Corner; /** At the window's corner, for a page with no menu bar. */ readonly fixed?: boolean; /** It was already shown in the other place, so it does not slide in again. */ readonly kept?: boolean }) {
  if (!corner.drawn) return null;
  return (
    <span className="kb-glass-menu-corner" aria-hidden="true" data-kb-on={corner.on ? '' : undefined} data-kb-fixed={fixed ? '' : undefined} data-kb-kept={kept ? '' : undefined}>
      <span className="kb-glass-menu-plate"><Spinner /></span>
    </span>
  );
}
