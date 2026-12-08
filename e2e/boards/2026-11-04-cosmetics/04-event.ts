/**
 * Board 04 of the cosmetics boards, the Random Event dialog (docs/research/2026-11-04-cosmetics/04-event.html, 1440 by 1080), finding a gear: the dialog over a page. The build is the story
 * `Boards/00 Random Event` (engine/ui/events/RandomEvent.board.stories.tsx), the instance's cap in its own line for Pipewrench. The title, Wear it and OK are held from the dialog's corner.
 *
 * Departures by decision:
 *  - The dialog is the glass's overlay, standing in the middle of the window (298px lower than the board's, which hangs it 150px from the top over a forum), and the title, the buttons
 *    and the line are the glass's type (type: false, position only; Wear it is a link to the wardrobe, and OK carries no Esc key cap).
 *  - The dialog is 48px shorter than the board's, and its buttons 53px higher in it (the owner, 2026-11-18: polish and distill it, in the manner of the pet sites' "Something has
 *    happened!"): the title stands over the picture and the line, where the board sets the picture beside them all, the picture is bare (no 150px box), and the board's note is the
 *    rarity's words under the line and a lock's "Only you see this" in the buttons' row. It names no mask, and OK is its one control for closing, so the bar has no Close.
 *  - The forum under the dialog is the board's illustration of a page; the story's page is the glass's shell, so it is not held. The two smaller states the board insets (a line alone,
 *    a found card) are drawn as the stories `Glass/Random Event` (RandomEvent.stories.tsx) in the dialog's own frame, not as the board's mini cards, so they are not held.
 *  - The dialog's words stand 48px from its sides where the board's stand 40, and 32px from its top and foot where the board's stand 36 (the spacing scale, docs/plans/2026-12-03-glass-language-design.md section 10).
 *    So the title and Wear it stand 8px further right and the title 4px higher than they did, and the text column is 16px narrower: the line wraps once more (three lines where the
 *    board draws two), so the dialog is 25.6px taller than it was (the extra line of 33.6px, less the 8px of its top and foot; 22.7px shorter than the board's, where it was 48.3px shorter), centers 12.8px higher in the window, and its
 *    buttons stand 29.6px lower in it (the extra line, less the 4px of top). Each of those is held by its shift below.
 *  - The picture is the instance's art at 120 by 80.
 */
import type { BoardManifest } from '../../board-match.ts';
const manifest: BoardManifest = {
  board: '2026-11-04-cosmetics/04-event',
  size: { width: 1440, height: 1080 },
  build: { story: 'boards-00-random-event--gear-found' },
  landmarks: [
    /*
     * The dialog is 9.22px taller than it was (docs/plans/2026-12-03-glass-language-design.md section 10): the line is the `open` leading, 36px a line where 1.4 made 33.6 (2.4px at each of its three lines), and the found item's top margin is the `s` step, 12px where it was 10;
     * it is centered, so it stands 4.61px higher, and the foot stands 9.22px lower in it.
     */
    { id: 'dialog', role: 'dialog', name: 'SOMETHING HAPPENED!', buildName: 'Something happened!', type: false, buildShift: { y: 280.69, height: -13.48 } },
    { id: 'title', role: 'heading', name: 'SOMETHING HAPPENED!', buildName: 'Something happened!', type: false, box: 'position', origin: 'dialog', buildShift: { x: -155, y: 9 } },
    { id: 'wear', role: 'button', name: 'WEAR IT', buildName: 'Wear it', buildRole: 'link', type: false, box: 'position', origin: 'dialog', buildShift: { x: -154.3, y: -14.48 } },
    { id: 'ok', role: 'button', name: 'ESC OK', buildName: 'OK', type: false, box: 'position', origin: 'dialog', buildShift: { x: -164.1, y: -14.48 } },
  ],
};
export default manifest;
