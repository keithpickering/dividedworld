/**
 * Stub (the glass stand-in plan, Task 1): the exports the acceptance tests import, doing nothing yet. The build replaces it.
 */
export const CUT_OFF_ATTR = 'data-kb-cut-off' as const;

/** Stub: sets nothing; its release does nothing. */
export function holdCutOff(_el: Element): () => void {
  return () => undefined;
}

/** Stub: always false. */
export function cutsOff(_frames: readonly Readonly<Record<string, unknown>>[] | Readonly<Record<string, unknown>>): boolean {
  return false;
}
