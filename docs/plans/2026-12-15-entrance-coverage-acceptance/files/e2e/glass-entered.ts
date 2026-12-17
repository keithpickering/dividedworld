// A stub the build replaces: the judgment of whether a glass screen's parts entered (names and types only, none of the behavior).

/** One control, or one element that holds words of its own, visible in the window on a glass screen at its first rest. */
export interface EnteredFact {
  /** A reading of the element for the fault: its tag, classes and words. */
  readonly who: string;
  readonly kind: 'control' | 'text';
  /** A move of the entrance was played on the element or on an element around it. */
  readonly entered: boolean;
  /** The element, or an element around it, has `data-kb-enter="none"`. */
  readonly out: boolean;
}
export interface EnteredRead {
  /** The page's name in e2e/glass-screens.ts and the width it was read at. */
  readonly name: string;
  readonly size: string;
  /** The page drew a glass screen. */
  readonly screen: boolean;
  /** Why the page is exempt from the check, where it is named so; null where it is not. */
  readonly exempt: string | null;
  readonly facts: readonly EnteredFact[];
}
export function enteredFaults(_read: EnteredRead): string[] {
  throw new Error('not built');
}
