/**
 * Which move the board started plays the board's click (the board-click design, sections 2 and 4). One pure rule, so the component that plays
 * the sound holds no judgment of its own: the app gives it `isGlass`, as it gives the engine `keepBoardPlace`.
 *
 * The click is the board's: a move from or to a glass page is the glass's own, which has its cues, so it is silent here whatever its query
 * or fragment (`isGlass` is asked of paths only). A `navigate` that replaces is a re-address of the page shown (a tab, a sort), not a move;
 * a Refresh always replaces and still clicks, as the press that it is. A move made after an account change is the app's, not the reader's.
 * Everything else clicks, including a move to the very address shown and to another fragment of the page: the press happened.
 *
 * A board button that loads clicks as it is pressed (the press-and-landing-sounds design, section 3), and one press is one click, so the move
 * it starts says nothing: a move started before the press's task ends (a form's submit) finds the press's mark standing (`pressMarked`,
 * which `NavClick` asks), and one started after the server answers is asked with `clicked: true`, which this rule refuses.
 */
import type { MoveStart } from '../router.tsx';

/** How the board's click plays, for a move's start and a button's press alike: one voice, so a second click starts it again from its beginning. */
export const CLICK_PLAY = { group: 'board.navigate', voices: 1, fadeMs: 5, caption: null } as const;

/** Whether a move the board started plays the board's click. */
export function navClicks(start: MoveStart, isGlass: (path: string) => boolean): boolean {
  if (start.clicked || start.afterAccountChange) return false;
  if (start.by === 'navigate' && start.replace) return false;
  if (isGlass(start.from.path)) return false;
  return !isGlass(start.to.split(/[?#]/, 1)[0]!);
}

let marked = false;

/** Marks that a board press has played the click; the mark stands until the task that made it ends. */
export function markPress(): void {
  marked = true;
  setTimeout(() => { marked = false; }, 0);
}

/** Whether a board press's mark stands. */
export function pressMarked(): boolean {
  return marked;
}
