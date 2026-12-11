/**
 * Board 19, Settings › The board (docs/research/2026-11-06-board-look/19-theme-picker.html, 1440 by 1120) with the house theme chosen, as the story `Boards/19 Theme picker`
 * (engine/ui/account/ThemePicker.board.stories.tsx) draws it. The board look design's section 9 and the plan's Task 16 list what is compared: the heading and the
 * rail with the new section between Accessibility and Notifications; the Theme row (the chosen theme's miniature, one tile per theme with its modes, the sentence)
 * and the Mode row (Follow my device, Light, Dark, with the sentence).
 *
 * Every part of the section is compared from the section heading's own corner (`origin`), as board 33 is: the page head leaves 36px under the title where the
 * board leaves 66, so the rail and the section stand 40px higher than the board draws them.
 *
 * Departures by decision:
 *  - The board shows five themes; the instance offered House alone until Task 17, so the story added four test themes of the boards' names and colors after it
 *    (the story's header). The tiles are compared by their names and modes, which are the stories'.
 *  - The instance now offers six themes, Minimal Green the sixth (docs/plans/2026-11-23-minimal-green-plan.md). The owner's note: "the desktop view currently shows a 5-column
 *    view for the themes so that will need to be adjusted (2 rows of 3 if 6 in a row makes them too tiny)". Six across measured about 100px a tile with the labels
 *    overflowing, so the row is two rows of three, tiles 211px wide. The tiles and everything under them stand where the run measured (`TILE_SHIFTS`, `BELOW_TILES`); the sixth
 *    tile is not on the board, so it is not compared.
 *  - The miniature's sample text is plain (the authors are Ann, Bo and Cy where the board names the instance's characters), and it is decoration, so it is held
 *    by its banner, its bar and its button, not by the rows' words.
 *  - The rail holds a Sound tab between Accessibility and The board that the board does not draw (docs/plans/2026-11-11-laugh-track-design.md: Settings gains a Sound
 *    section), one tab of 48px and the 8px gap, so The board, Notifications and Reach a person stand 56px lower than they did (`rail`'s `buildShift`, as the run measured).
 *  - The buttons of the rail are GlassButtons, 48px tall where the board's `.btn` is 54, as board 33 holds them.
 *
 * Phone: board 21 is the picker at 390 by 844 (its own manifest); board 20 is this page with Hot Rod chosen.
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';
import { TEXT_HI, withMoves, type Moves } from '../../board-moves.ts';
import { houseInks } from '../../house-masthead.ts';

/** A GlassButton, 48px tall where the board's `.btn` is 54. */
const BUTTON = { height: -6 } as const;

/** A part of the section, held from the section heading's corner. */
export const inSection = (id: string, role: string, name: string, more: Partial<Landmark> = {}): Landmark => ({ id, role, name, origin: 'board', box: 'position', type: false, ...more });

export const rail = (current: string): Landmark[] => [
  { id: 'menu', role: 'navigation', name: 'Menu', type: false },
  { id: 'menu-back', role: 'link', name: 'ESC BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', box: 'height' },
  { id: 'title', role: 'heading', name: 'SETTINGS', nth: 0 },
  { id: 'sections', role: 'navigation', name: 'Settings sections', box: 'across', type: false },
  { id: 'section-account', role: 'link', name: 'ACCOUNT', within: 'sections', origin: 'sections', box: 'height', type: false, buildShift: BUTTON },
  { id: 'section-accessibility', role: 'link', name: 'ACCESSIBILITY', within: 'sections', origin: 'sections', box: 'height', type: false, buildShift: { y: -6, height: -6 } },
  { id: 'section-board', role: 'link', name: current, within: 'sections', origin: 'sections', box: 'height', type: false, buildShift: { y: 44, height: -6 } },
  { id: 'section-notifications', role: 'link', name: 'NOTIFICATIONS', within: 'sections', origin: 'sections', box: 'height', type: false, buildShift: { y: 38, height: -6 } },
  { id: 'reach', role: 'link', name: 'Reach a person', origin: 'sections', box: 'position', buildShift: { y: 34 } },
];

/**
 * The section's two rows, the Theme row's miniature and tiles by their words, and the Mode row's choices. A tile renamed since the board
 * was drawn gives the build's name beside the board's (Hot Rod is Hot Debate since 2026-11-23, the owner's word).
 */
type Words = { readonly name: string; readonly buildName?: string };
export const HOT_DEBATE_TILE: Words = { name: 'HOT ROD', buildName: 'HOT DEBATE' };
/** Two rows of three where the board draws one of five (the run measured): tiles 1 to 4 stand where the row of three puts them, 166.1px lower from the second row on. */
const TILE_SHIFTS: readonly (Landmark['buildShift'])[] = [undefined, { x: 89.3 }, { x: 178.7 }, { x: -402, y: 166.1 }, { x: -312.7, y: 166.1 }];
/** Under the tiles: the second row's height (and the tiles' own 3px of rounding), as the run measured. */
const BELOW_TILES = { y: 169.3 } as const;
/** The sentence under the tiles stands 0.2px less far, as the run measured. */
const BELOW_TILES_NOTE = { y: 169.1 } as const;
export const rows = (note: Words, tileNames: readonly (string | Words)[]): Landmark[] => [
  { id: 'board', role: 'heading', name: 'THE BOARD', box: 'across' },
  inSection('theme-label', 'heading', 'THEME'),
  inSection('preview-logo', 'text', 'DIVIDED WORLD'),
  inSection('preview-button', 'text', 'start a thread', { buildSelector: '.kb-tp-btn' }),
  ...tileNames.map((n, i) => typeof n === 'string' ? inSection(`tile-${i}`, 'text', n, { nth: 0, buildShift: TILE_SHIFTS[i] }) : inSection(`tile-${i}`, 'text', n.name, { nth: 0, buildName: n.buildName, buildShift: TILE_SHIFTS[i] })),
  inSection('theme-note', 'text', 'Applies to the board at once, on every device you sign in on.', { buildShift: BELOW_TILES_NOTE }),
  inSection('mode-label', 'heading', 'MODE', { buildRole: 'text', buildShift: BELOW_TILES }),
  inSection('mode-device', 'text', 'FOLLOW MY DEVICE', { buildShift: BELOW_TILES }),
  inSection('mode-light', 'text', 'LIGHT', { nth: 0, buildShift: BELOW_TILES }),
  inSection('mode-dark', 'text', 'DARK', { nth: 0, buildShift: BELOW_TILES }),
  inSection('mode-note', 'text', note.name, { buildName: note.buildName, buildShift: BELOW_TILES }),
];

const manifest: BoardManifest = {
  board: '2026-11-06-board-look/19-theme-picker',
  inks: houseInks,
  size: { width: 1440, height: 1120 },
  build: { story: 'boards-19-theme-picker--picker' },
  landmarks: [
    ...rail('THE BOARD'),
    ...rows({ name: 'The 2003 board stays 2003 whichever you choose. Only its look changes. The game’s own pieces (orbs, cards, reactions, marks) keep theirs.', buildName: 'The 2003 board stays 2003 whichever you choose. Only its look changes. The game\'s own pieces (orbs, cards, reactions, marks) keep theirs.' }, ['HOUSE', 'BLUE STEEL', 'MIDNIGHT', HOT_DEBATE_TILE, 'FAN SITE']),
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 9; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The page's top padding is the l step (24px for 27px): the title stands 3px higher. Reach a person's 700 is the `strong` weight (800).
 *  - Each of the tiles' two rows is 6px taller (a tile's gap is the xs step, 8px for 6px, twice: 4px; its second line's leading is `snug`, 1.2 for 1.1: 2px), so the note under them and the Mode row stand
 *    12px lower. The mode choices are tracked at the `label` step (0.09em, 1.89px for 1.5px at 21px): the 2nd and 3rd stand 14.2px and 22.2px further right.
 */
export const SCALES: Moves = {
  title: { y: -3 },
  reach: { weight: 800 },
  'theme-note': { y: 12 },
  'mode-label': { y: 12 },
  'mode-device': { y: 12 },
  'mode-light': { x: 14.2, y: 12 },
  'mode-dark': { x: 22.2, y: 12 },
  'mode-note': { y: 12 },
};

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

/**
 * The glass's screens (docs/plans/2026-12-03-glass-screens-plan.md, Task 4; docs/plans/2026-12-03-glass-language-design.md sections 5, 8 and 9), shared by boards 19 and 20. Each move is the distance of this board's landmark from the build's, measured with Settings
 * on the parts, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The sections' navigation is a column of tabs (`Tabs`, section 8): its third tab stands 12px lower and its fourth and Reach a person 16px, the tabs' pitch being a step more than the buttons'.
 *  - The section is a `Pane` (section 5): its box starts 40px further in (the pane's padding and the page column's own 8px) and is 64px narrower, so the tiles lie in three across, the second and third 21px and 43px nearer the first, the fourth and fifth on the second line 10px lower.
 *  - Mode is a `Choice` (section 9): its label is the Choice's legend, not a heading (`buildRole`), and its note stands 8px higher, the tabs being a row shorter than the board's segments.
 */
export const GLASS: Moves = {
  'section-board': { y: 12 },
  'section-notifications': { y: 16 },
  reach: { y: 16 },
  board: { x: 40, width: -64 },
  'tile-1': { x: -21.3 },
  'tile-2': { x: -42.7 },
  'tile-3': { y: 9.99 },
  'tile-4': { x: -21.3, y: 9.99 },
  'mode-note': { y: -8 },
};

export default withMoves(withMoves(withMoves(manifest, SCALES), LOCKUP), GLASS);
