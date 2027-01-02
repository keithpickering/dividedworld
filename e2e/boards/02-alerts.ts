/**
 * Board 02, the Alerts page (docs/research/2026-11-02-alerts/02-alerts.html, 1440 by 1560): the player's alerts in the pause menu, with the
 * filters by character, the two buttons under the lead, the divider "new since you last looked" at the account's mark, and Earlier under it
 * (the alerts design, section 4). The build side is its story, engine/ui/alerts/Alerts.board.stories.tsx, opened through the end-to-end
 * build's story route.
 *
 * Compared in full: the menu bar as the design revises it (Alerts after Back, Updates before Settings, Season for Rankings), the heading and
 * the filters, the lead and the two buttons, both dividers, and the rows the story and the board share by their lines. The board's rows
 * are the world the design drew (a warning's appeal, a Boss's arrival); the story seeds the kinds the build has words for, so a row only
 * the board draws is not compared, and the rows' own details are the words' tests' (engine/ui/alerts/words.test.tsx).
 *
 * Departure by the glass polish (docs/plans/2026-11-04-glass-polish-plan.md, Task 4): the heading is a PageHead (engine/ui/glass/PageHead.tsx), which
 * stands 36px clear of what follows (the lead and the dividers stand 15 to 18px lower than the board draws them), and the filters are GlassButtons in
 * a ButtonRow, 48px tall where the board's are 54, in the secondary kind's own color. The filters are
 * held to their y and height (the board's place plus the shift, 19px down and 6px shorter), not their x or width, and the buttons' type is not compared.
 */
import type { BoardManifest } from '../board-match.ts';
import { NEON_TEXT, withMoves, type Moves, themedBack } from '../board-moves.ts';

const manifest: BoardManifest = {
  board: '02-alerts',
  size: { width: 1440, height: 1560 },
  build: { story: 'boards-02-alerts--open' },
  landmarks: [
    /* The menu bar. The board writes the key cap into the Back link's name; the build hides it and names the link by its words (MenuBar.tsx). */
    { id: 'menu', role: 'navigation', name: 'Menu', type: false },
    /* Back is the board theme's Chrome button inside the bar's target (docs/plans/2026-12-12-themed-back-design.md): its place and height are the board's, its width is its words' in the theme's lettering, so it is held by place and height, as the later boards hold it. */
    themedBack({ id: 'menu-back', role: 'link', name: 'ESC BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', box: 'height' }),
    /*
     * REVISED by the backfill boards (docs/plans/2026-11-05-backfill-boards-design.md section 8; docs/plans/2026-11-05-backfill-boards-plan.md Task 5): a bar
     * of more than five tabs steps its tabs down to 13px padding, as the backfill boards draw a player's eight (docs/research/2026-11-05-backfill/gen.mjs), so
     * these tabs are narrower and later than this board draws them: compared by their y and height and their type, not their x and width. Back is held in full.
     */
    { id: 'menu-alerts', role: 'link', name: 'Alerts', within: 'menu', box: 'height' },
    { id: 'menu-market', role: 'link', name: 'Market', within: 'menu', box: 'height' },
    { id: 'menu-characters', role: 'link', name: 'My characters', buildName: 'Characters', within: 'menu', box: 'height' },
    { id: 'menu-season', role: 'link', name: 'Season', within: 'menu', box: 'height' },
    { id: 'menu-log', role: 'link', name: 'My log', within: 'menu', box: 'height' },
    /*
     * The build's menu gains a Guide tab before Updates (the onboarding plan, Task 8; the Strategy Guide's page) that this board, drawn before the guide,
     * does not have. So Updates and Settings, which follow it, stand one tab's width further right than the board draws them: each is compared by its
     * y and height and its type, not its x and width. Every tab before the Guide is still held in full.
     */
    { id: 'menu-updates', role: 'link', name: 'Updates', within: 'menu', box: 'height' },
    { id: 'menu-settings', role: 'link', name: 'Settings', within: 'menu', box: 'height' },

    /* The heading, whose outline the board draws as a stroke with no fill, and the filters by character. */
    { id: 'title', role: 'heading', name: 'Alerts', type: false },
    { id: 'filters', role: 'navigation', name: 'Whose alerts', box: 'height', buildShift: { y: 19, height: -6 }, type: false },
    /* The filters are buttons that hold their state (aria-pressed), where the board draws links; the build lists the player's characters by name, not in the order they joined, so a character's place in the row is not compared. */
    { id: 'filter-all', role: 'link', name: 'All', buildRole: 'button', within: 'filters', box: 'height', buildShift: { y: 19, height: -6 } },
    { id: 'filter-pipewrench', role: 'link', name: 'Pipewrench', buildRole: 'button', within: 'filters', box: 'height', buildShift: { y: 19, height: -6 }, type: false },
    { id: 'filter-hooligan', role: 'link', name: 'Mrs. Hooligan', buildRole: 'button', within: 'filters', box: 'height', buildShift: { y: 19, height: -6 }, type: false },
    { id: 'filter-spritey', role: 'link', name: 'Spritey', buildRole: 'button', within: 'filters', box: 'height', buildShift: { y: 19, height: -6 }, type: false },

    /*
     * The board draws a lead here, which the build dropped (the wordiness pass, 2027-01-01), and two buttons beside it, "Threads you follow · 6" and "Alert settings", which neither the design nor the plan
     * decided and the build does not have; they are left out here until the part that builds them (the report of this task names the gap).
     */

    /*
     * The rows. The hint's line and the update's line are the same words in the story and on the board; the lines sit in the row's own grid (the build's
     * line text starts after its new-row diamond, where the board's box is the whole column), so they are compared by type, not by box.
     */
    { id: 'row-heat', role: 'text', name: 'Your post is picking up heat', box: 'none' },
    { id: 'row-update', role: 'text', name: 'New update from Gabe: “Traps now bite board cards”', box: 'none' },

    /* The dividers. */
    /* Its ink: the board draws #ffd93d; the build sets body-sized text in the instance's lighter ready-text (#ffe27a, glass.json, tagged for body), so its color is not compared, its box is. Times are the reader's own, with the zone said (the board draws UTC with none), here and on each row. */
    { id: 'divider-new', role: 'heading', name: 'New since you last looked, Nov 2 · 08:52', buildName: 'New since you last looked, Nov 2 · 08:52 UTC', type: false, buildShift: { y: 18 } },
    { id: 'divider-earlier', role: 'heading', name: 'Earlier', box: 'none' },
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - A row's line is the `lead` role, 24px for the board's 23px (the plan's nearest step), so each line's words are wider (8.6px and 16.8px in the two rows held by width) and held to that size.
 *  - The dividers' margin is the l and 2xs steps (24px and 4px for 26px and 4px) and a row's padding the m step (16px), 2px less above the second row's line. The rows' boxes and the `Earlier` divider are not compared (box 'none'), so the up to 9.6px they stand higher in all, with the line leading `snug` (1.2 for 1.3), is not recorded here; the New divider's place did not move by 1px.
 */
const SCALES: Moves = {
  'row-heat': { size: 24 },
  'row-update': { size: 24 },
};

/** The pressed character filter is a `Tabs` toggle (the glass screens plan, Task 5), not a primary button: its words are the pressed tab's neon, where the board draws dark ink on a cyan fill (e2e/board-moves.ts's NEON_TEXT). */
const INK: Moves = {
  'filter-all': { color: NEON_TEXT },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is 19.5px wider (the lean's reach over its height); it is 5.6px shorter (the display role's 0.95 leading for the board's 1).
 *  - The heading stands 11px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 *  - What the head holds under the title and what follows it stands between 4 and 8px higher than the board draws it: the slab is the board's room around the title's line (the owner's note of 2026-12-06): 20px above it, and below it the descenders' depth and 4px of air, 14px at the display size (the board's 10px is under a line of 1.0, whose descenders hang about 7px into it and leave about 3px), the room the title's ink needs (e2e/glass-layout.spec.ts holds the ink in the slab), so the head is within 2px of the board's: the title's leading (0.95 of the display size for the board's 1) takes 6px and the descenders' room gives 4px back. The tab row rises 4px less than the lead and the divider: its foot is the head's foot (it is bottom-aligned to the head, `align-self: flex-end`), and the build's head ends 4px nearer what follows it than the board's tab row does; the slab's height moves the tab row and what follows it alike.
 */
const LOCKUP: Moves = {
  title: { y: -11, width: 19.43, height: -6 },
  filters: { y: -4 },
  'filter-all': { y: -4 },
  'filter-pipewrench': { y: -4 },
  'filter-hooligan': { y: -4 },
  'filter-spritey': { y: -4 },
  'divider-new': { y: -8 },
};

/** The wordiness pass (2027-01-01, the owner): the page lost a lead or a sentence that said what the screen already shows, so what follows it stands where it was measured without it. */
const WORDS: Moves = {
  'divider-new': { y: -95 },
};

export default withMoves(withMoves(withMoves(withMoves(manifest, SCALES), INK), LOCKUP), WORDS);
