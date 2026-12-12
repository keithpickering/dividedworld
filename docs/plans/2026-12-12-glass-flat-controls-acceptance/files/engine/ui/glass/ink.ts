/**
 * Stub, laid by the acceptance pack of docs/plans/2026-12-12-glass-flat-controls-plan.md (Task 1).
 * The build replaces it.
 */

/** What the ink reads of a window. */
export interface InkWindow {
  readonly document: { readonly documentElement: Element };
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
  matchMedia?(query: string): { readonly matches: boolean };
}
export interface Ink {
  /** Asks the ink to listen; returns what releases the hold. */
  hold(): () => void;
}

export function createInk(win: InkWindow): Ink {
  void win;
  return {
    hold() {
      return () => {};
    },
  };
}

/** The page's one ink, made on the real window at the first hold. */
export const ink: Ink = {
  hold() {
    return () => {};
  },
};

/** Holds `source` (the page's ink by default) while the component is mounted. */
export function useInk(source?: Ink): void {
  void source;
}
