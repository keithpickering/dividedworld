/**
 * Board 20, the Strategy Guide (docs/research/2026-11-05-backfill/20-guide.html, 1440 by 1320): the guide's page and its Classes section. The
 * board draws the guide scrolled to Classes with the other sections left out, which the build, one long article, cannot be shown as: so the
 * board's page head and contents column are compared on the guide from its top (the story `Boards/02 Guide`, Top), and its Classes heading on
 * the guide opened at Classes (the same story's Classes), where the contents column is pinned and the page has scrolled, so that heading is
 * compared by its words, its height and its type, not its place. Both are the page's own Anton headings set as the instance writes them
 * ("Classes", not capitals), one line at 1440.
 *
 * Departures: the contents column is 300px wide where the board draws 290 and its lede, in the glass's 21px, is 126px tall where the board's is
 * 120 and stands 15px lower, with the first link 10px lower again (held at those shifts); the first link is the section the guide opens at, which
 * the build marks in the neon (its type is not compared, the board marks Classes); and the section's heading is the glass's `4rem`, 64px where
 * the board draws 60.
 */
import type { BoardManifest } from '../../board-match.ts';
import { withMoves, type Moves } from '../../board-moves.ts';

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/20-guide',
  size: { width: 1440, height: 1320 },
  build: { story: 'boards-02-guide--top' },
  landmarks: [
    { id: 'menu', role: 'navigation', name: 'Menu', type: false },
    { id: 'title', role: 'heading', name: 'STRATEGY GUIDE' },
    { id: 'lede', role: 'text', name: 'How the game works, from the people who made it. The voice is Gabe\'s; every fact in it is true, and every number is today\'s.', box: 'position', buildSize: 21, buildShift: { y: 15 } },
    { id: 'first', role: 'link', name: 'Welcome letter', box: 'position', type: false, buildShift: { y: 25 } },
  ],
  also: [
    {
      name: 'Classes',
      build: { story: 'boards-02-guide--classes' },
      landmarks: [
        { id: 'classes', role: 'heading', name: 'Classes', box: 'none', buildSize: 64 },
      ],
    },
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The contents' lede stands 4px lower (its margin is the l step, 24px for 20px) and the first contents link, Welcome letter, 6px lower: those 4px and 2px more where the list's margin above is the l step (24px for 22px). It is
 *    2.2px shorter: the links' lines are the `snug` leading (1.2 for 1.3). The article's section titles are the `headline` role (52px for the board's 64px, design section 17); none is a landmark of the first screen, and the
 *    Classes screen's own title (`classes`, not compared by box) is held to that 52px (`SCALES_CLASSES`).
 */
const SCALES: Moves = {
  lede: { y: 4 },
  first: { y: 6, height: -2.2 },
};

const SCALES_CLASSES: Moves = {
  classes: { size: 52 },
};

export default withMoves(manifest, SCALES, { 'Classes': SCALES_CLASSES });
