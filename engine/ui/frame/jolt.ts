/**
 * The jolt (docs/plans/2026-11-29-below-the-fold-sounds-design.md, sections 5 and 8): a short shake of the board's own parts, for a thing
 * that lands hard. It shakes the banner, the nav, the page and the footer, the parts the frame marks
 * `data-kb-jolt` (Frame.tsx), and never the glass: the HUD, the Lens and the vignette are the player's window onto the game, so they hold
 * still while the board they look at moves, which is what makes the board read as the thing that was hit.
 *
 * A transform on a part makes that part the containing block of any fixed element inside it for as long as the jolt runs (the same
 * reason the glass's motion leaves no filter or transform at rest, glass/motion.ts). So the board must keep no fixed element inside a
 * marked part (glass drawn by a screen mounts in the frame instead, glass-host.ts), and the animation sets no `fill`: when it ends, nothing is left on any part.
 *
 * The shake is the bench's (docs/research/2026-11-29-below-the-fold-sounds/bench.html, `shake()`), tuned there and approved by the owner
 * on 2026-11-29. This file names no card: whoever has a reason to jolt calls `jolt()`. Under Off (the glass's motion setting, or a device
 * that reduces motion) it does nothing, and so it does where the browser cannot animate an element.
 */
import { currentFeel } from '../glass/motion.ts';

/** The jolt's shape: how far up and down, how long, how many bounces, and how far sideways as a share of up and down. Approved at the bench, 2026-11-29. */
export const JOLT = Object.freeze({ amplitudePx: 5, ms: 260, bounces: 4, side: 0.25 });

/** Two places; `+ 0` turns a rounded `-0` into `0`, so a frame never reads `-0px`. */
const px = (n: number) => String(Math.round(n * 100) / 100 + 0);

/** The frames of one jolt: at rest, then `2 * bounces` offsets that alternate and decay, then at rest. Pure. */
export function joltFrames(j: typeof JOLT = JOLT): Keyframe[] {
  const rest: Keyframe = { transform: 'translate(0px, 0px)' };
  const n = 2 * j.bounces;
  const frames: Keyframe[] = [rest];
  for (let i = 1; i <= n; i++) {
    const dir = i % 2 ? 1 : -1;
    const decay = 1 - i / (n + 1);
    frames.push({ transform: `translate(${px(-dir * j.amplitudePx * j.side * decay)}px, ${px(dir * j.amplitudePx * decay)}px)` });
  }
  frames.push(rest);
  return frames;
}

/** What the last jolt started, cancelled by the next so two never stack on a part. */
let running: Animation[] = [];

/** Shakes every part marked `data-kb-jolt`; nothing under Off or where `Element.animate` is missing. */
export function jolt(doc: Document = document): void {
  if (currentFeel(doc) === 'off' || typeof Element.prototype.animate !== 'function') return;
  for (const a of running) a.cancel();
  const frames = joltFrames();
  running = [...doc.querySelectorAll('[data-kb-jolt]')].map((el) => el.animate(frames, { duration: JOLT.ms, easing: 'linear' }));
}
