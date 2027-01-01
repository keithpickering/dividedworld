/**
 * A moving avatar's `<img>` (docs/plans/2027-01-01-moving-avatars-design.md, section 2): the still until the picture is in view, then the moving
 * file, unless motion is reduced or the moving file fails to load. An address that does not say it moves is shown as it is and not watched.
 * Once in view it stays in view: the browser itself stops what is scrolled away.
 */
import { useEffect, useState } from 'react';
import { movingOf } from '../rules/moving-avatar.ts';
import { useMotionReduced } from './appearance.ts';
import { watchInView } from './shine/inView.ts';

export function useMovingPicture(still: string | null): { readonly ref: (img: HTMLImageElement | null) => void; readonly src: string | null; readonly onError: () => void } {
  /* The element is state, so one drawn after mount, or drawn anew, is watched. */
  const [img, ref] = useState<HTMLImageElement | null>(null);
  const [inView, setInView] = useState(false);
  /** The still whose moving file failed, forgotten when the address changes. */
  const [failed, setFailed] = useState<string | null>(null);
  if (failed !== null && failed !== still) setFailed(null);
  const reduced = useMotionReduced();
  const moving = movingOf(still);
  const watch = moving !== null && !inView;
  useEffect(() => {
    if (!img || !watch) return;
    return watchInView(img, (showing) => { if (showing) setInView(true); });
  }, [img, watch]);
  const src = moving !== null && inView && !reduced && failed !== still ? moving : still;
  /* Only the moving file's failure is answered: the still has nothing to fall back to. */
  const onError = () => { if (src !== still) setFailed(still); };
  return { ref, src, onError };
}
