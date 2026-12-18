/**
 * The floating bands' hook (docs/plans/2026-12-18-floating-bands-plan.md, Task 2): a glass piece (an event band's window, a move's end strip) floats with the page's
 * scroll (float.ts) while the player's motion feel is on; under Off (or reduced motion) it registers nothing. Keyed on the feel's float tokens, so a change of feel
 * re-registers the piece with the new spring.
 */
import { useEffect, type RefObject } from 'react';
import { useKayfaIfAny } from '../context.tsx';
import { floatOnScroll } from './float-driver.ts';
import { useFeel } from './motion.ts';

export function useFloat(ref: RefObject<HTMLElement | null>): void {
  /* A piece is also drawn bare (a test, a story of the part alone): with no context it has the default feel's overrides, none. */
  const feel = useFeel(useKayfaIfAny()?.ui.glass.motion);
  const stiffness = feel?.float.stiffness;
  const damping = feel?.float.damping;
  const reach = feel?.float.reach;
  useEffect(() => {
    const el = ref.current;
    if (el === null || stiffness === undefined || damping === undefined || reach === undefined) return;
    return floatOnScroll(el, { stiffness, damping, reach });
  }, [ref, stiffness, damping, reach]);
}
