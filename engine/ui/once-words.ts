/**
 * What a screen says of a press that got no answer, where the press is not a card's form (cards/left-words.ts has those)
 * (docs/plans/2026-12-24-one-press-plan.md, Task 6). Why a thing cannot be done anymore is said by its own screen. Out of character, plain and true.
 */

/** A press with no answer, where pressing again asks after it first (`pressOnce`). */
export const SAFE_AGAIN = "No answer came back. Trying again is safe: it won't go through twice.";

/** What the page found on asking, with nobody pressing. */
export const wentThrough = (what: string): string => `Your ${what} went through.`;
export const didNotGo = (what: string): string => `Your ${what} didn't go through.`;

/** The one before landed and what is pressed now is something else: nothing was sent, and the next press sends it. */
export const SECOND_OFFER = 'That offer was posted, so posting this makes a second one.';
export const SECOND_DRAWING = 'That drawing was posted, so posting this makes a second one.';
export const SECOND_GIFT = 'That gift went through, so giving this makes a second one.';
/** What stands of a line: "didn't go through" is of an older press while a newer one of the same thing has no answer, so the line about that one shows instead. */
export const standing = (said: string | null, waiting: boolean, what: string): string | null => (waiting && said === didNotGo(what) ? null : said);
