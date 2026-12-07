import { useEffect, useRef, useState } from 'react';
import type { EffectProps } from '../engine/ui/cards/types.ts';

/**
 * A test-only effect for e2e/settled.spec.ts (deterministic end-to-end plan, Task 5; design section 1): a card that makes its room late. It says it is
 * settling at mount, grows its post's content area by `GROWTH` px (its minimum height, since a thread's area is as tall as its post's tallest column and a spacer in the words would not always move it) once `LATE_MS` has passed, and then says it is settled. A wait that does not ask the engine
 * (`EffectProps.settling`) reads the area at its first size and returns before the growth. It is served only by the end-to-end build's story route
 * (e2e/late-room.board.stories.tsx, through web/src/data/fixtures/stories.tsx): no card of the instance wears it and a production bundle carries none of it.
 */
export const LATE_MS = 600;
export const GROWTH = 120;
/** The event that releases a room held by `?late=hold`: the self-test decides when the growth comes, so no timing in it can err. */
export const RELEASE = 'late-room-release';
/** Read once as the module loads: the app rewrites its address once it is up, as .storybook/preview.tsx notes of its own parameters. */
const held = new URLSearchParams(globalThis.location?.search).get('late') === 'hold';

export function LateRoom({ settling, children }: EffectProps) {
  const mark = useRef<HTMLDivElement>(null);
  const [grown, setGrown] = useState<number | null>(null);
  useEffect(() => {
    settling(true);
    const grow = () => {
      const area = mark.current?.closest<HTMLElement>('[data-kb-content-area]');
      const from = area?.getBoundingClientRect().height ?? 0;
      if (area) {
        /* A minimum height is the content box's where the area is content-box sized, so the area's own padding and border are taken off. */
        const css = getComputedStyle(area);
        const own = css.boxSizing === 'border-box' ? 0 : ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce((sum, p) => sum + parseFloat(css[p as 'paddingTop']), 0);
        area.style.minHeight = `${from + GROWTH - own}px`;
      }
      setGrown(from);
      settling(false);
    };
    /* `?late=hold` waits for the test's release event instead of the clock; the default story grows by itself. */
    if (held) globalThis.addEventListener(RELEASE, grow, { once: true });
    const timer = held ? null : setTimeout(grow, LATE_MS);
    return () => { if (timer !== null) clearTimeout(timer); globalThis.removeEventListener(RELEASE, grow); settling(false); };
  }, [settling]);
  return <>{children}<div ref={mark} data-late-room={grown === null ? 'waiting' : 'grown'} data-grown-from={grown ?? undefined} aria-hidden="true" /></>;
}
