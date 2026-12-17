/**
 * The desktop behind the board's window (the board-window design, section 4): the glass's haze, the same field the HUD and the pause menu
 * draw, in the instance's `desktop` recipe. Mounted only while the board is windowed (the browser is wider than the window; `useWindowed`), so a
 * maximized board pays nothing for it. It is paint: hidden from a screen reader, and frame.css gives it no press. Its smoke is on the page's
 * layer, so a modal's hold holds it as it holds a glass page's haze (base.css). The frame's own ground lies over it inside the window.
 */
import { Smoke } from '../glass/Smoke.tsx';
import { PAGE_LAYER } from '../glass/smoke-hold.ts';
import { useWindowed } from './windowed.ts';

export function Desktop() {
  if (!useWindowed()) return null;
  return (
    <div className="kb-desktop" aria-hidden="true">
      <Smoke surface="desktop" loop layer={PAGE_LAYER} />
    </div>
  );
}
