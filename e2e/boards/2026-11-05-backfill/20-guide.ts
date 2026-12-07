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
import { TEXT_HI, withMoves, type Moves } from '../../board-moves.ts';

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

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is 20.4px wider (the lean's reach over its height); it is 5.6px shorter (the display role's 0.95 leading for the board's 1); it is drawn in the high text color.
 *  - The heading stands 15px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 *  - What the head holds under the title and what follows it stands about 8px higher than the board draws it: the slab is the board's room around the title's line (the owner's note of 2026-12-06): 20px above it, and below it the descenders' depth and 4px of air, 14px at the display size (the board's 10px is under a line of 1.0, whose descenders hang about 7px into it and leave about 3px), the room the title's ink needs (e2e/glass-layout.spec.ts holds the ink in the slab), so the head is within 2px of the board's: the title's leading (0.95 of the display size for the board's 1) takes 6px and the descenders' room gives 4px back.
 */
const LOCKUP: Moves = {
  title: { y: -15, width: 20.4, height: -6, color: TEXT_HI },
  lede: { y: -8 },
  first: { y: -8 },
};

export default withMoves(withMoves(manifest, SCALES, { 'Classes': SCALES_CLASSES }), LOCKUP);
