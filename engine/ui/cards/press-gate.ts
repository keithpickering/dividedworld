/**
 * The press gate ("An obstacle blocks only what it sits on"; docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md, sections 2.1 and 5): a press that lands where a card covers the
 * words does nothing to the words under it, whatever is there (a link, a spoiler, a button a BBCode tag drew), and a press that lands clear of the cover is as on any post.
 *
 * It is judged where the press lands, by the covers as they stand at that moment, with the press's own `timeStamp` so a cover can leave out what the press itself opened (`Obscured.at`).
 * The `pointerdown` is never stopped or prevented: an ancestor that listens for it (a row's own press, the card's own controls) hears it as ever, and it is marked (`markPressCovered`) so an
 * effect inside the words that acts on a pointer-down itself can ask `pressCovered`. What follows it is the press's other half, and that is what is swallowed: its `mousedown`, `click`,
 * `auxclick` and `selectstart`, caught on the way down at the words box, marked, defaulted away and stopped, so a link does not navigate, an `onClick` inside does not run and no selection
 * starts. A press whose pointer went elsewhere never clicks, so the swallowing also ends when the browser cancels the pointer or after a second; the next pointer-down ends it first, so nothing of the next press is ever swallowed; and a click no pointer made (Enter on a link, `detail` 0) is never the press's.
 *
 * A press on something drawn over the covers (`[data-kb-over-ink]`, `liftedOver`) is never judged: what a card lifts above its own cover stays pressable. No listener is on the box while no
 * card covers anything, so a post with no cover pays nothing for this.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { liftedOver } from './body.ts';
import { markPressCovered, type Covers } from './obscure.ts';

/** How long a covered press's following events are swallowed if its click never comes (the pointer went up elsewhere). */
const SWALLOW_MS = 1000;

const FOLLOWING = ['mousedown', 'click', 'auxclick', 'selectstart'] as const;

/** What ends a covered press without a click: the browser took the pointer (a pan, a scroll) or the menu opened. */
const ENDING = ['pointercancel', 'contextmenu'] as const;

/** Judge each press on `box` (the post's words box; null until it is drawn) against `covers`, while any is registered. */
export function usePressGate(box: HTMLElement | null, covers: Covers): void {
  const any = useSyncExternalStore(covers.subscribe, () => covers.snapshot().covers.length > 0, () => false);
  useEffect(() => {
    if (!box || !any) return;
    let end: (() => void) | null = null;
    const swallow = (event: Event) => {
      /* A click with no clicks counted (`detail` 0) came from no pointer: Enter on a focused link, or a script. It is not this press's, and the keyboard's own way to a link is judged by Tab. */
      if (event.type === 'click' && (event as MouseEvent).detail === 0) return;
      markPressCovered(event);
      event.preventDefault();
      event.stopPropagation();
      /* The click (or aux click) is the press's last event: nothing after it belongs to it. */
      if (event.type === 'click' || event.type === 'auxclick') end?.();
    };
    const onDown = (event: Event) => {
      const down = event as PointerEvent;
      end?.();
      if (liftedOver(down.target, box)) return;
      if (!covers.all().some((c) => c.at(down.clientX, down.clientY, down.timeStamp))) return;
      markPressCovered(down);
      for (const type of FOLLOWING) box.addEventListener(type, swallow, true);
      const stop = () => end?.();
      for (const type of ENDING) box.addEventListener(type, stop, true);
      const timer = setTimeout(() => end?.(), SWALLOW_MS);
      end = () => {
        clearTimeout(timer);
        for (const type of FOLLOWING) box.removeEventListener(type, swallow, true);
        for (const type of ENDING) box.removeEventListener(type, stop, true);
        end = null;
      };
    };
    box.addEventListener('pointerdown', onDown, true);
    return () => { box.removeEventListener('pointerdown', onDown, true); end?.(); };
  }, [box, any, covers]);
}
