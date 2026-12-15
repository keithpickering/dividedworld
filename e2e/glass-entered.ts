/**
 * The entrance rule's judgment (docs/plans/2026-12-15-entrance-coverage-plan.md, Task 4): whether every control and every element that
 * holds words of its own, visible in the window on a glass screen at its first rest, was played a move of the entrance, as a pure
 * function over plain data, so e2e/glass-entered.test.ts drives each poison red without a browser and the spec hands the same function
 * the facts it gathers in the page.
 *
 * A fact taken out with `data-kb-enter="none"` (on the element or around it) is never a fault. A page that draws no glass screen is a
 * fault unless it is named as exempt, and a page that is exempt must not draw one. A screen where no fact entered means the entrance
 * did not play at all, so that is one fault and not one for each part.
 */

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
/** Every fault in a page's read, naming the page and the width; [] is clean. */
export function enteredFaults(read: EnteredRead): string[] {
  const at = `${read.name} at ${read.size}`;
  if (!read.screen) return read.exempt === null ? [`${at}: no glass screen was drawn, and the page is not named as exempt`] : [];
  if (read.exempt !== null) return [`${at}: it is named as exempt (${read.exempt}) but draws a glass screen; take it off the exempt list`];
  if (read.facts.length === 0) return [`${at}: nothing was read, so no part of the glass screen was judged`];
  if (!read.facts.some((f) => f.entered)) return [`${at}: nothing entered; the entrance did not play on the glass screen`];
  return read.facts
    .filter((f) => !f.entered && !f.out)
    .map((f) => `${at}: ${f.who} (${f.kind}) did not enter; give it a move of the entrance or take it out with data-kb-enter="none"`);
}
