/**
 * Board 05 of the cosmetics boards, the trophies and gear admin page (docs/research/2026-11-04-cosmetics/05-admin.html, 1440 by 1080): Award a trophy and Grant gear down the left,
 * Make a trophy and Recent awards down the right, each column its own height. The build is the story `Boards/00 Admin trophies`
 * (engine/ui/admin/Trophies.board.stories.tsx), signed in as an admin: Pipewrench's belt, its made trophy and Dr. Bones's met-demand award.
 *
 * Every part is held from the Award heading's corner (the Grant, Make and Recent parts from their own headings), so a wrapped line never moves what follows it.
 *
 * Departures by decision:
 *  - The page head: the build adds the page's title, lead and the admin pages' strip (Moves, The machine, Trophies, which the board's own menu draws as tabs) above the panels, so the
 *    Award heading stands 280px lower, and the board's panel frames and Anton headings are the glass's section labels (neon text, no frame, 24px of panel padding less: x -24).
 *  - Award a trophy's belt note shows only when a belt is chosen (the build's first option is not one), so Award stands 50px higher than the board's, and Grant gear's heading 104px higher.
 *  - Make a trophy has an Its line (optional) field the board does not draw (an award's line, set at the making), 102px more above Kind and the button 139px lower from the heading; the picture
 *    is a file field whose label says what the build does with it (any picture, drawn down to 48 pixels) where the board's button says Choose a file, so it is not held.
 *  - Grant gear's three fields stand in one row as the board's do; its column is 48px wider (no panel padding), so the second and third fields stand 20px and 40px further right.
 *  - Field and heading type, the buttons' measure and the table's art and cells are the glass's (type: false, position only); the recent awards' names and the belt art come from the instance.
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';
import { withMoves, type Moves } from '../../board-moves.ts';

/** A part held by its place from the Award panel's heading's corner. */
const at = (id: string, role: string, name: string, more: Partial<Landmark> = {}): Landmark => ({ id, role, name, origin: 'award', type: false, box: 'position', ...more });

const manifest: BoardManifest = {
  board: '2026-11-04-cosmetics/05-admin',
  size: { width: 1440, height: 1080 },
  build: { story: 'boards-00-admin-trophies--admin-trophies' },
  landmarks: [
    { id: 'menu', role: 'navigation', name: 'Menu', type: false, box: 'height' },
    { id: 'award', role: 'heading', name: 'AWARD A TROPHY', buildName: 'Award a trophy', type: false, box: 'position', buildShift: { x: -24, y: 280 } },
    at('trophy', 'combobox', 'TROPHY', { buildShift: { y: -9 } }),
    at('who', 'textbox', 'TO THE CHARACTER'),
    at('line', 'textbox', 'ITS LINE (OPTIONAL)', { buildShift: { y: 15 } }),
    at('award-button', 'button', 'AWARD', { buildShift: { y: -50 }, buildName: 'Award' }),
    at('grant', 'heading', 'GRANT GEAR', { buildShift: { y: -104 }, buildName: 'Grant gear' }),
    at('item', 'combobox', 'ITEM', { buildName: 'Gear', origin: 'grant' }),
    at('grant-who', 'textbox', 'TO THE CHARACTER', { buildShift: { x: 20 }, nth: 1, origin: 'grant' }),
    at('copies', 'textbox', 'COPIES', { buildShift: { x: 40 }, buildName: 'Copies', buildRole: 'spinbutton', origin: 'grant' }),
    at('grant-button', 'button', 'GRANT', { buildName: 'Grant', origin: 'grant' }),
    at('make', 'heading', 'MAKE A TROPHY', { buildName: 'Make a trophy' }),
    at('name', 'textbox', 'NAME', { buildShift: { y: -9 }, buildName: 'Name', origin: 'make' }),
    at('kind', 'combobox', 'KIND', { buildShift: { x: 25, y: 102 }, buildName: 'Kind', origin: 'make' }),
    at('make-button', 'button', 'MAKE IT', { buildShift: { y: 139 }, buildName: 'Make it', origin: 'make' }),
    at('recent', 'heading', 'RECENT AWARDS', { buildShift: { y: 85 }, buildName: 'Recent awards' }),
    at('head-trophy', 'columnheader', 'TROPHY', { buildShift: { y: -9 }, buildName: 'Trophy', origin: 'recent' }),
    at('head-to', 'columnheader', 'TO', { buildShift: { x: 46, y: -9 }, buildName: 'To', origin: 'recent' }),
    at('head-by', 'columnheader', 'BY', { buildShift: { x: 29, y: -9 }, buildName: 'By', origin: 'recent' }),
  ],
};
/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The page's bottom padding is the 2xl step (48px for 40px) and the lead and note are the `body` role at the `open` leading (1.5 for 1.5: the same), the columns' gap the xl step (32px for 28px), the panels' heads tracked at the
 *    `label` step (0.09em for 2.5px), a label's margin the s and xs steps (12px and 8px for 12px and 6px) and a field's row the m step (16px for 14px): what stands under each panel's heading stands lower by the steps
 *    above it, 2px at the first label to 10px at Grant, and the text is 2px narrower (the panel's inner gap).
 */
const SCALES: Moves = {
  award: { y: 2, width: -2 },
  trophy: { y: 4, width: -2 },
  who: { y: 6, width: -2 },
  line: { y: 8, width: -2 },
  'award-button': { y: 6 },
  grant: { y: 10, width: -2 },
  item: { y: 4, width: -2.4 },
  'grant-who': { y: 4, width: -2.4 },
  copies: { y: 4, width: -1.2 },
  'grant-button': { y: 2 },
  make: { x: 2, width: -2 },
  name: { y: 4, width: -2 },
  kind: { y: 8, width: -2 },
  'make-button': { y: 6 },
  recent: { x: 2, y: 10, width: -2 },
  'head-trophy': { y: 2 },
  'head-to': { y: 2 },
  'head-by': { y: 2, width: -2.9 },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - What the head holds under the title and what follows it stands about 5px higher than the board draws it: the slab is the board's room around the title's line (the owner's note of 2026-12-06): 20px above it, and below it the descenders' depth and 4px of air, 14px at the display size (the board's 10px is under a line of 1.0, whose descenders hang about 7px into it and leave about 3px), the room the title's ink needs (e2e/glass-layout.spec.ts holds the ink in the slab), so the head is within 2px of the board's: the title's leading (0.95 of the display size for the board's 1) takes 6px and the descenders' room gives 4px back.
 */
const LOCKUP: Moves = {
  award: { y: -5 },
};

/**
 * The strip of the admin's pages is the glass's tabs (docs/plans/2026-12-03-glass-screens-plan.md, Task 10): a row of tabs 12px taller than the small buttons the board draws, so the page under the strip stands 12px lower.
 */
const TABS: Moves = {
  award: { y: 12 },
};

/**
 * The faces in the lists (docs/plans/2026-12-17-list-faces-design.md, section 2): each name in Recent awards' To column has its character's face before it, which the board, drawn before the faces, does not. The
 * To column is wider by the face and its gap, and the table shares its width out again: the To head stands 16px further left and the By head 19.5px further right.
 */
const FACES: Moves = {
  'head-to': { x: -16 },
  'head-by': { x: 19.5 },
};

/** The wordiness pass (2027-01-01, the owner): the page has no lead under its title, so the panels stand higher. */
const WORDS: Moves = {
  award: { y: -95 },
};

export default withMoves(withMoves(withMoves(withMoves(withMoves(manifest, SCALES), LOCKUP), TABS), FACES), WORDS);
