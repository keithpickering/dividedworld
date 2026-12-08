/**
 * What the can's lid watchers keep (e2e/origin-effects.spec.ts, e2e/steel-chair.spec.ts) so that what they claim does not depend on how many frames a
 * loaded runner gives them (#1331). The lid's arc is a pure function of its age (lid.ts `lidAt`) and the effect ages it by the frame's real time
 * (clock.ts `frameTime`). A watcher that sampled the arc on whatever frames the machine drew would see the short stretch in which the lid is wholly
 * outside the content area only if a frame fell in it, and on a slow frame none might. So the page's frames are made the same on every machine:
 * `VIRTUAL_FRAMES` replaces `requestAnimationFrame` with one that calls every callback of a frame together with a time 1/60 s later than the last
 * frame's, whenever the machine gets to it. The effect and the watcher both read that time, so each frame ages the lid 1/60 s and the watcher sees
 * 1/60 s steps of the arc, on a fast machine and a throttled one alike; a slow one takes longer in wall time and never samples less. The frames are held
 * from the page's start until the watcher is in place (`releaseFrames`, called as the watcher's first frame is asked for), since virtual frames run
 * faster than the wall's and a lid thrown before the watcher stood would be missed.
 */
import { LID_SECONDS } from '../instances/divided-world/ui/steel-chair/lid.ts';

/** How long a virtual frame is, in seconds. */
export const FRAME_S = 1 / 60;
/** A page script (`page.addInitScript`) that gives the page those frames. The top document only: a frame inside it keeps its own. */
export const VIRTUAL_FRAMES = `(() => {
  if (window !== window.top) return;
  const waiting = new Map();
  let next = 1, now = performance.now(), timer = 0, held = true;
  const flush = () => {
    timer = 0;
    if (held) return;
    now += ${FRAME_S * 1000};
    const run = [...waiting.values()];
    waiting.clear();
    for (const cb of run) cb(now);
  };
  window.requestAnimationFrame = (cb) => { const id = next++; waiting.set(id, cb); if (!timer) timer = window.setTimeout(flush, 0); return id; };
  window.cancelAnimationFrame = (id) => { waiting.delete(id); };
  window.__releaseFrames = () => { held = false; if (waiting.size > 0 && !timer) timer = window.setTimeout(flush, 0); };
})();`;
/** How long a lid's arc lasts on that clock. */
export { LID_SECONDS };
/** How much of that clock a can is given to throw its lid before a watcher gives up: a lid flies as the can first lands, well inside it. */
export const NO_LID_BY_S = 5;
