/**
 * Board 02 of the cosmetics boards, the wardrobe (docs/research/2026-11-04-cosmetics/02-dressup.html, 1440 by 1080): the Selected panel with the keyboard moves, On the square and
 * Save the outfit. The build is the story `Boards/00 Wardrobe` (engine/ui/wardrobe/Wardrobe.board.stories.tsx): Pipewrench in the cap, mustache and button, the mustache selected by
 * the press on its row of Worn now. Every part is held from the Selected panel's label.
 *
 * Departures by decision:
 *  - The page frame: the build's own page head (title, lead and the Character select across the page) stands above the three columns, where the board sets the dressing select and its note
 *    in a row of its own over them and the title in the third column; the select, the portrait stage and the wardrobe's tiles are therefore not held, and the build's third column is
 *    the class cards' carousel (the owner's addition on confirming the board) beside the chosen piece's panel, not the board's grid of tiles.
 *  - The Selected panel carries Worn now (a list of tab-faced toggle buttons, `Tabs as="toggles" list`, one for each layer) the board does not draw, and the intro sentence wraps to one more line in the build's wider panel, so what follows stands 113 to 137px lower (before the Facing row).
 *  - The Facing row is new: the mustache ships five views in the story, so under the size and turn buttons the build draws a radio group of five picture tiles in one line, with a line naming the checked one, which the board does not; Take it off, On the square and Save the outfit therefore stand 139px lower than before it (113 to 129px became 252 to 268px).
 *  - The menu is the glass's, without a Wardrobe tab (the page is reached from My characters and from a Random Event's Wear it); only its height is held.
 *  - The glass's button measure and type (type: false, position only); the pieces and the portrait are the instance's and the story's placeholders.
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';
import { withMoves, type Moves } from '../../board-moves.ts';

/** A part held by its place from the Selected panel's label. */
const at = (id: string, role: string, name: string, more: Partial<Landmark> = {}): Landmark => ({ id, role, name, origin: 'selected', type: false, box: 'position', ...more });

const manifest: BoardManifest = {
  board: '2026-11-04-cosmetics/02-dressup',
  size: { width: 1440, height: 1080 },
  build: { story: 'boards-00-wardrobe--arranging' },
  press: [{ role: 'button', name: 'Layer 2 Mustache' }],
  landmarks: [
    { id: 'menu', role: 'navigation', name: 'Menu', type: false, box: 'height' },
    { id: 'selected', role: 'text', name: 'SELECTED · MUSTACHE', buildName: 'Selected · Mustache', type: false, box: 'none' },
    at('left', 'button', 'Move left', { buildShift: { y: 126 } }),
    at('bigger', 'button', 'BIGGER', { buildShift: { y: 122 }, buildName: 'Bigger' }),
    at('forward', 'button', 'BRING FORWARD', { buildShift: { y: 137 }, buildName: 'Bring forward' }),
    at('off', 'button', 'TAKE IT OFF', { buildShift: { y: 268 }, buildName: 'Take it off' }),
    at('square', 'text', 'ON THE SQUARE', { buildShift: { y: 252 }, buildName: 'On the square' }),
    at('save', 'button', 'SAVE THE OUTFIT', { buildShift: { y: 263 }, buildName: 'Save the outfit' }),
    at('title', 'heading', 'THE WARDROBE', { buildShift: { x: 126 }, buildName: 'The wardrobe', buildNth: 1 }),
  ],
};
/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 9; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The panels' padding is the m step (16px for 14px) and their gaps the s and xs steps (12px for 10px, 8px for 6px), so what stands under the first panel's heading stands 10px lower at its
 *    first row of controls, 16px at the next row, 18px at the square's and the foot, measured from the selected piece.
 */
const SCALES: Moves = {
  left: { y: 10 },
  bigger: { y: 10 },
  forward: { y: 10 },
  off: { y: 16 },
  square: { y: 18 },
  save: { y: 18 },
};

/**
 * The glass's screens (docs/plans/2026-12-03-glass-screens-plan.md, Task 3; docs/plans/2026-12-03-glass-language-design.md section 9): the panels are Panes with the moves as GlassButtons of the small size, a little taller than the board's buttons, so what follows
 * them stands lower. Each move is measured from the selected piece's label and is added to the shift a landmark already has (e2e/board-moves.ts).
 * The moves under Bring forward include the 20px the Turn buttons' row stands shorter than the board's: the board draws "Turn right" in two lines, and so does the build once the last word and its arrow are kept together
 * (`.kb-wardrobe-nowrap`, wardrobe.css); before that the arrow, a fallback glyph of a different width on each machine, wrapped alone to a third line here and not in CI, so the same build stood 20px apart on the two.
 */
const SCREENS: Moves = {
  bigger: { y: -8.19 },
  forward: { y: -21.19 },
  off: { y: -29.31 },
  square: { y: -31.31 },
  save: { y: -32.09 },
};

/**
 * Worn now is `Tabs as="toggles"` in its list form (the owner's answer on #1554, 2026-12-11): each piece is a tab-faced button, a little taller than the plain bordered button it was (the control's height and the
 * tabs' gap), so everything under the list stands about 24px lower, measured from the selected piece's label, which the list stands under.
 */
const WORN: Moves = {
  left: { y: 24.19 },
  bigger: { y: 24.38 },
  forward: { y: 24.38 },
  off: { y: 24.37 },
  square: { y: 24.37 },
  save: { y: 24.37 },
};

export default withMoves(withMoves(withMoves(manifest, SCALES), SCREENS), WORN);
