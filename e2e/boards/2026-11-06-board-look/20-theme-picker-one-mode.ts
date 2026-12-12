/**
 * Board 20, Settings › The board with Hot Rod (Hot Debate since 2026-11-23) chosen (docs/research/2026-11-06-board-look/20-theme-picker-one-mode.html, 1440 by 1120): a theme that holds one mode,
 * the Mode row held to it and the others greyed, and the note that says why and names the house theme. The page is board 19's, so its parts are 19's
 * (e2e/boards/2026-11-06-board-look/19-theme-picker.ts), as the story `Boards/19 Theme picker`'s `One mode` draws it.
 *
 * Departures by decision: board 19's, among them its six themes in two rows of three (`rows()` carries the tiles' and the rows' shifts). And Hot Rod is one of the story's four test themes until Task 17 adds the instance's own (the story's header), so the
 * tile and the note are the story's, in the same words the instance's will say.
 */
import type { BoardManifest } from '../../board-match.ts';
import { TEXT_HI, withMoves, type Moves } from '../../board-moves.ts';
import { GLASS, HOT_DEBATE_TILE, SCALES, rail, rows } from './19-theme-picker.ts';
import { houseInks } from '../../house-masthead.ts';

const manifest: BoardManifest = {
  board: '2026-11-06-board-look/20-theme-picker-one-mode',
  inks: houseInks,
  size: { width: 1440, height: 1120 },
  build: { story: 'boards-19-theme-picker--one-mode' },
  landmarks: [
    ...rail('THE BOARD'),
    /* The board was drawn when the theme was Hot Rod; the build says its name since, Hot Debate. */
    ...rows({ name: 'Hot Rod comes in dark only, so the board stays dark whatever your device says. Choose House for light and dark.', buildName: 'Hot Debate comes in dark only, so the board stays dark whatever your device says. Choose House for light and dark.' }, ['HOUSE', 'BLUE STEEL', 'MIDNIGHT', HOT_DEBATE_TILE, 'FAN SITE']),
  ],
};

/* The scales' moves are board 19's, whose rows these are (their causes are written there). */
/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is 19.7px wider (the lean's reach over its height); it is 5.6px shorter (the display role's 0.95 leading for the board's 1); it is drawn in the high text color.
 *  - The heading stands 12px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 */
const LOCKUP: Moves = {
  title: { y: -12, width: 19.7, height: -6, color: TEXT_HI },
};

export default withMoves(withMoves(withMoves(manifest, SCALES), LOCKUP), GLASS);
