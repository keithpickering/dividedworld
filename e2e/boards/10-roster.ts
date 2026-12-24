/**
 * Board 10, the Roster board (docs/research/2026-10-29-two-worlds/10-roster.html): My characters at
 * 08:30 on Oct 30, just after the settlement that took Pipewrench's Turn to Face, Pipewrench
 * selected. The glass plan's section 7 lists what is compared; where the build departs from the
 * board, the landmark says why where it sets a `buildName` or a box mode.
 *
 * Words the screen had before the glass and keeps (web Task 9's, which every glass amendment says
 * stand): its heading "Your characters (3 of 6)" for the board's MY CHARACTERS, its lead line, and
 * Edit profile for the board's Change avatar. The menu bar's tabs are compared in full: the
 * Vending Machine's joined it with the cards (the glass build plan, Part 3).
 *
 * Departures by the glass polish (docs/plans/2026-11-04-glass-polish-design.md, sections 2 and 4): the head is a PageHead (engine/ui/glass/PageHead.tsx), which
 * sets its lead on the title's baseline and leaves 36px under the head, so the lead stands 36px lower and everything under the head 37px lower than
 * the board draws it. The lead is not compared by place, and the roster and the panel by their size and the places of their parts from
 * their own corners.
 *
 * Section 4 (the roster is a carousel of tabs): the roster is a tablist and the selected panel its tabpanel. Where the page has room, as it
 * does here, they stand as the board draws them, the grid of three beside a 500px panel (docs/plans/2026-11-07-carousel-edges-design.md,
 * section 3); on a narrower page the roster is one row with the panel under it. The comparisons below were relaxed for the row and are
 * kept as they are, so they hold either way: the roster is compared by its x and width as
 * the three tabs (its row gap is the board's 20px), New character, which stands beside the tablist and not in it, by its size, and the
 * panel by nothing of its own: the labels keep their places from the panel's top-left, the parts whose width follows the panel (its head, the Was
 * line, the pip style: 1252px under the row, the board's 438px) are held by their y and height from that corner, and the cooldown, the Turn button
 * and the two links, whose widths follow the panel too and whose places already follow the Online status row, are held by their words.
 *
 * "Pipewrench's log" opens My log on Pipewrench's tab (the glass build's Part 4); its place follows the
 * panel's actions, where Reveal… sits beside Edit profile (for a character whose class is private; a public one shows a plain Revealed line there), so it is compared by size. Left out: Mrs. Hooligan's and Spritey's classes and
 * Turns are the fixture's, not the board's (the board's Mrs. Hooligan is a Jabroni in her cooldown;
 * the fixture's is a Face who has never Turned), so only Pipewrench's card and Spritey's Turn line
 * are compared.
 *
 * The cooldown is the instance's, not the board's: Divided World's launch design sets it to 21 days (instances/divided-world/settings.ts,
 * `turnCooldown`) where the board draws 30, so the Turn that opened Nov 29 after the Oct 30 settlement opens Nov 20, and the cooldown's line says 21 days;
 * both are held by their words (`buildName`).
 */
import type { BoardManifest } from '../board-match.ts';
import { TEXT_HI, withMoves, type Moves, themedBack } from '../board-moves.ts';

const manifest: BoardManifest = {
  board: '10-roster',
  size: { width: 1440, height: 1160 },
  build: { moment: '10-roster' },
  landmarks: [
    /* The menu bar, My characters current. */
    { id: 'menu', role: 'navigation', name: 'Menu', type: false },
    /* The board writes the key cap into the link's name; the build hides it (MenuBar.tsx). */
    themedBack({ id: 'menu-back', role: 'link', name: 'ESC BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', box: 'height' }),
    /*
     * REVISED by the alerts design (docs/plans/2026-11-02-alerts-design.md, sections 4, 6 and 7; the menu as docs/research/2026-11-02-alerts/02-alerts.html draws it):
     * the tabs are now Alerts, Market (the Vending Machine and the Trading Post), My characters, Season, My log, Guide, Updates and Settings after Back (the boards draw no Guide tab, so none is compared), and Rankings is the Season
     * tab's page. This board is a record of the earlier menu and is not edited, so the build's tabs sit further right than this board
     * draws them (the new menu sets its tabs 16px padded and spaced 1.5px, with Back 8px further left, to hold eight): Back and each tab are compared by their y and height and their type, not their x and width. The Season tab is this board's Rankings. The new menu
     * is held in full by e2e/boards/02-alerts.ts.
     */
    { id: 'menu-market', role: 'link', name: 'Market', within: 'menu', box: 'height' },
    { id: 'menu-characters', role: 'link', name: 'My characters', buildName: 'Characters', within: 'menu', box: 'height' },
    { id: 'menu-rankings', role: 'link', name: 'Rankings', buildName: 'Season', within: 'menu', box: 'height' },
    { id: 'menu-log', role: 'link', name: 'My log', within: 'menu', box: 'height' },
    { id: 'menu-settings', role: 'link', name: 'Settings', within: 'menu', box: 'height' },

    /*
     * The head: the heading's words are the screen's own, and longer, so its box is compared by
     * position; the lead line beside it, its words the screen's too, is pushed right by the heading,
     * and its top and height, two lines at the heading's foot, are compared.
     */
    /* Every page's title is the `display` role, 112px: the roster's was 96px, and it is the page head's one size now - docs/plans/2026-12-03-glass-language-design.md section 10. */
    { id: 'title', role: 'heading', name: 'My characters', buildName: 'Your characters (3 of 6)', box: 'position', buildSize: 112 },
    {
      id: 'lead', role: 'text',
      name: 'Only you see this page. The classes here are never shown to anyone else unless you announce them.',
      buildName: 'This page is out of character, and no other player can see it. Classes are shown here and nowhere else unless you reveal them.',
      /* Its x and width follow the title's, which carries the count: the lead is held by its words and type. */
      box: 'none',
    },

    /* The roster, and Pipewrench's card: its name, its class in its color, its rank and its next Turn. */
    { id: 'roster', role: 'list', buildRole: 'tablist', name: 'Roster, 3 of 6 slots used', type: false, box: 'across' },
    { id: 'card-name', role: 'text', name: 'Pipewrench', within: 'roster', origin: 'roster' },
    { id: 'card-class', role: 'text', name: 'Face', within: 'roster', origin: 'roster' },
    { id: 'card-rank', role: 'text', name: 'Midcarder', within: 'roster', origin: 'roster' },
    { id: 'card-turn', role: 'text', name: 'Next Turn opens Nov 29', buildName: 'Next Turn opens Nov 20', within: 'roster', origin: 'roster' },
    /*
     * Spritey's Turn, ready: the third card on both sides, in the order they joined. The fixture's
     * Mrs. Hooligan has never Turned, so the build's first "Turn ready" is hers and Spritey's the second.
     */
    { id: 'card-ready', role: 'text', name: 'Turn ready', within: 'roster', buildNth: 1, origin: 'roster' },
    /* Beside the tablist, the row's last card: a link is no tab. The board draws it in the grid's next row, so its size is held. */
    { id: 'new', role: 'link', name: 'New character', box: 'size' },

    /*
     * The selected panel, chamfer step 4. The build adds Online status under the pip style (the presence
     * plan, docs/plans/2026-10-31-presence-plan.md, Task 5), which the board predates: the panel grows by
     * that row and its line, so the panel is compared across, its parts from its corner, and what follows the row by size.
     */
    { id: 'panel', role: 'region', buildRole: 'tabpanel', name: 'Pipewrench', type: false, box: 'none' },
    { id: 'panel-selected', role: 'text', name: 'Selected', within: 'panel', origin: 'panel', box: 'height' },
    { id: 'panel-name', role: 'heading', name: 'Pipewrench', within: 'panel', origin: 'panel', box: 'height' },
    /* The class's "no other player" tag (#1163) follows it on the build's line (web Task 9), so the chip stands left of the board's: its size is compared. */
    { id: 'panel-class', role: 'text', name: 'Face', within: 'panel', box: 'size' },
    { id: 'panel-was-label', role: 'text', name: 'Was', within: 'panel', origin: 'panel' },
    { id: 'panel-was', role: 'text', name: 'Heel, announced publicly', within: 'panel', origin: 'panel', box: 'height' },
    { id: 'panel-rank-label', role: 'text', name: 'Rank', within: 'panel', origin: 'panel' },
    { id: 'panel-wallet-label', role: 'text', name: 'Wallet', within: 'panel', origin: 'panel' },
    { id: 'panel-posts-label', role: 'text', name: 'Posts', within: 'panel', origin: 'panel' },
    /* The pip style, the profile's own, chosen here. */
    { id: 'panel-pip', role: 'combobox', name: 'Pip style', within: 'panel', origin: 'panel', box: 'height' },
    /* The Turn that opens later, in the neon's text on a dashed edge; its name is the screen's own. */
    { id: 'panel-turn', role: 'button', name: 'TURN · OPENS NOV 29', buildName: 'Turn Pipewrench', within: 'panel', box: 'none', buildType: { family: 'Barlow Condensed' } },
    { id: 'panel-cooldown', role: 'text', name: 'A character can Turn once every 30 days. Pipewrench last Turned at the Oct 30 settlement.', buildName: 'A character can Turn once every 21 days. Pipewrench last Turned at the Oct 30 settlement.', within: 'panel', box: 'none' },
    /* Two GlassButtons (48px; the board's are 56px), compared across. */
    { id: 'panel-avatar', role: 'link', name: 'Change avatar', buildName: 'Edit profile', within: 'panel', box: 'none' },
    { id: 'panel-log', role: 'link', name: 'Pipewrench\'s log', within: 'panel', box: 'none' },
    {
      id: 'panel-most', role: 'text', name: 'Six characters at most. To free a slot, ask an admin to retire one; every Act it made stays on the board.',
      /* The build is lit, so it says what the Pound's plan (docs/plans/2026-12-21-the-pound-plan.md, Task 13) says: giving one up frees its slot, which the board predates. */
      buildName: '6 characters at most. Giving one up frees its slot; every Act it made stays on the board.',
      /* Below the Online status row, so only found: its words are compared, and neither its place nor its size (the board's line is shorter). */
      within: 'panel', box: 'none',
    },
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 9; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - A card's name is the `title` role (34px for the mapping's 32), 9.3px wider; the new-character link's words are `subhead` (26px for 28); the panel's name is `headline` (52px for 58), 6px
 *    shorter; a ready Turn line's 700 is the `strong` weight (800).
 *  - The panel's Turn button is held to the `tight` tracking, 0.025em of its 26px (0.65px), where the board draws none.
 */
const SCALES: Moves = {
  'card-name': { width: 9.3, size: 34 },
  'card-ready': { weight: 800 },
  new: { size: 26 },
  'panel-name': { height: -6, size: 52 },
  'panel-turn': { letterSpacing: 0.65 },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is drawn in the high text color.
 *  - The heading stands 7px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 */
const LOCKUP: Moves = {
  title: { y: -7, color: TEXT_HI },
};

/**
 * The glass's screens (docs/plans/2026-12-03-glass-screens-plan.md, Task 3; docs/plans/2026-12-03-glass-language-design.md sections 8 and 9). Each move below is the distance of this board's landmark from the build's, measured
 * with the roster on the parts, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The panel's facts are `Stats` (the design's section 9): a row is its label in the `label` role (20px, 800, the neon's text color, 1.8px apart) at the start and its value at the end, with a hairline between rows, so
 *    every label is the label role's type where the board sets them in the body's, a row is taller (the label's line, 8px of padding each side and the hairline), and the value stands at the row's end.
 *    The rows beneath stand lower by what the rows above them gained: the Was line 25px, the pip style 89px.
 *  - A class is a `Tag` (a skewed chip, 20px, 1.8px apart, 20px tall where the board's chip is 26), so a class is 6px shorter and 15px narrower, and on a card its row stands 9px lower and 15px right of the board's, the rank 13px right with it.
 *  - The Turn is a `GlassButton` (the design's section 8): Barlow Condensed at the body's 21px, 800, 1.89px apart, where the board draws Anton at 26px.
 */
const STATS: Moves = {
  'card-class': { x: 15, y: 9.36, width: -14.8, height: -6 },
  'card-rank': { x: 13.2 },
  'panel-class': { width: -14.58, height: -5, size: 20, letterSpacing: 1.8 },
  'panel-was-label': { y: 31.09, width: -9.14, height: -7.3, size: 20, weight: 800, color: '#9ef4ff', letterSpacing: 1.8 },
  'panel-was': { y: 25.09, height: 4.2 },
  'panel-rank-label': { y: 44.3, height: -7.3, size: 20, weight: 800, color: '#9ef4ff', letterSpacing: 1.8 },
  'panel-wallet-label': { y: 57.5, width: 23.7, height: -7.3, size: 20, weight: 800, color: '#9ef4ff', letterSpacing: 1.8 },
  'panel-posts-label': { y: 70.7, width: 10.13, height: -7.3, size: 20, weight: 800, color: '#9ef4ff', letterSpacing: 1.8 },
  'panel-pip': { y: 88.91 },
  'panel-turn': { size: 21, weight: 800, letterSpacing: 1.89 },
};

/**
 * The strip under the bar (the Pound plan, Task 14): My characters is one of two pages under the menu's Characters, so the bar holds the strip under its tabs, as the Market's pages do, and is 68px taller;
 * everything on the page stands that much lower. The board was drawn before there was a Pound and is not edited.
 */
const STRIP: Moves = {
  menu: { height: 68 },
  title: { y: 68 },
};

export default withMoves(withMoves(withMoves(withMoves(manifest, SCALES), LOCKUP), STATS), STRIP);
