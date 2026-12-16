/**
 * Which move the board started plays the board's click (the board-click design, sections 2 and 4). One pure rule, so the component that plays
 * the sound holds no judgment of its own: the app gives it `isGlass`, as it gives the engine `keepBoardPlace`.
 *
 * The click is the board's: a move from or to a glass page is the glass's own, which has its cues, so it is silent here whatever its query
 * or fragment (`isGlass` is asked of paths only). A `navigate` that replaces is a re-address of the page shown (a tab, a sort), not a move;
 * a Refresh always replaces and still clicks, as the press that it is. A move made after an account change is the app's, not the reader's.
 * Everything else clicks, including a move to the very address shown and to another fragment of the page: the press happened.
 */
import type { MoveStart } from '../router.tsx';

/** Whether a move the board started plays the board's click. */
export function navClicks(start: MoveStart, isGlass: (path: string) => boolean): boolean {
  if (start.afterAccountChange) return false;
  if (start.by === 'navigate' && start.replace) return false;
  if (isGlass(start.from.path)) return false;
  return !isGlass(start.to.split(/[?#]/, 1)[0]!);
}
