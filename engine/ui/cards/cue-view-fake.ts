/**
 * A hand-driven IntersectionObserver for the tests of the cue (a jsdom page has none, and lays out nothing): `stubViewport()` installs it as the
 * global one, and the test says which watched elements are in view (`show`) or not (`hide`), as the browser would after a scroll.
 */
import { vi } from 'vitest';

/** Only the cue's own watching counts: a post's content area (the thread's other observers watch other things). */
const areaOf = (el: Element): boolean => el.matches('[data-kb-content-area], .kb-fold-bar');

class Fake {
  static made: Fake[] = [];
  readonly watched = new Set<Element>();
  disconnected = false;
  constructor(readonly callback: IntersectionObserverCallback) { Fake.made.push(this); }
  sawArea = false;
  observe(el: Element) { this.watched.add(el); if (areaOf(el)) this.sawArea = true; }
  unobserve(el: Element) { this.watched.delete(el); }
  disconnect() { this.disconnected = true; this.watched.clear(); }
}

export interface Viewport {
  /** Every post content area being watched now, by any observer. */
  watched(): Element[];
  /** How many observers that watch content areas were made, and how many of them are still connected. */
  observers(): { readonly made: number; readonly live: number };
  /** The elements (all watched ones, or the one given) are now wholly in view. */
  show(el?: Element): void;
  /** The elements are now out of view. */
  hide(el?: Element): void;
}

export function stubViewport(): Viewport {
  Fake.made = [];
  vi.stubGlobal('IntersectionObserver', Fake);
  const send = (inView: boolean, only?: Element) => {
    for (const o of Fake.made) {
      const targets = [...o.watched].filter((el) => only === undefined || el === only);
      if (targets.length === 0) continue;
      o.callback(targets.map((target) => ({
        target, isIntersecting: inView, intersectionRect: { height: inView ? 300 : 0 }, boundingClientRect: { height: 300 }, rootBounds: { height: 900 },
      }) as unknown as IntersectionObserverEntry), o as unknown as IntersectionObserver);
    }
  };
  return {
    watched: () => Fake.made.flatMap((o) => [...o.watched]).filter(areaOf),
    observers: () => {
      const cues = Fake.made.filter((o) => o.sawArea);
      return { made: cues.length, live: cues.filter((o) => !o.disconnected).length };
    },
    show: (el) => send(true, el),
    hide: (el) => send(false, el),
  };
}
