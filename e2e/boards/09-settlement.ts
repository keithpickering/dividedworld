/**
 * Board 09, the Settlement board (docs/research/2026-10-29-two-worlds/09-settlement.html, 1440 by
 * 960): the settlement's summary on the player's first load after the Oct 30 settlement, Pipewrench's
 * tab (the fixture's 09-settlement moment). No menu bar: a screen of results whose ways out are Open
 * my log, Back to the board and Esc (the glass plan, section 9, choice 8). The glass plan's section 7
 * lists what is compared; the reason lines as the notes below say.
 *
 * Where the build departs from the board, by a decision:
 *  - The tabs are buttons, not links: which character is shown is the page's own state, never in an
 *    address (engine/ui/log/Settlement.tsx).
 *  - Every figure after the 21:52 play is 1.50 more: a card is paid for once at the machine (#78; the
 *    glass plan's section 2.1 amendment), which is 1.00, and Whoops! costs 0.50 less there than the
 *    board's 1.00. So the wallet went from 4.87 to 5.22.
 *  - Each reason is in the instance's words (`reasonWords`), the log's own (the web plan's Task 8:
 *    "each line equal to the log's line for the same reason"), where the board wrote its own
 *    sentences; and "Stole thunder" is on Gloomba's #46, not Spritey's #41 (the glass plan's section
 *    3). Their words differ, so each line's text is compared by height.
 *  - The board's "Every Act behind these lines is in your log" link is not built: Open my log is the
 *    one way into the log, and it opens the log on this settlement, open.
 *  - Three colors the board drew have no token in the glass's closed list (the glass plan, section 4), so those
 *    landmarks' type is not compared: the change's green (the build's gain is the log's neon text, as board 12
 *    draws a gain), the new rank's pale gold (the build's is the ready text), and FACE's #9fdcff (the build's is
 *    the class's own large color, #8fd6ff, the near value the plan made one).
 *  - The heading, the settled line and the tabs are a PageHead (engine/ui/glass/PageHead.tsx; the glass polish plan, Task 4): the settled line is the
 *    eyebrow, over the heading, in the page head's neon where the board draws amber, and the tabs, GlassButtons, stand under the heading, not on the
 *    board's top row. So the heading stands 21px higher, the wallet, rank and Turn columns about 58px lower, and the ways out 47px closer under the Turn card and 14px
 *    shorter than the board draws them (each is held to the board's place plus its shift), the heading's type is not compared (its letter-spacing is
 *    the page head's, 1px; its box is the page head's line-height 1, where the calm it stood in had 1.15, so the columns stand 18px higher than they did), the settled line and the tabs are compared by words and role alone, and the ways out's Back is the glass's primary button.
 *  - The reason lines are one line each in the build where the board's sentences take two: the first is
 *    compared by position, and the two under it, which stand higher for it, by their words and type alone.
 *  - The big figures are set with room in their own boxes, so the words lie inside the calm they stand in (the rendered measurement
 *    holds it), which moves the figures a few pixels; they are compared by position or height where it shows. The heading stands on the
 *    bare smoke, as every page's does (the settlement recipe's cyan layer is 0.30 for it, the board's 0.40).
 */
import type { BoardManifest } from '../board-match.ts';
import { NEON_TEXT, withMoves, type Moves } from '../board-moves.ts';

const manifest: BoardManifest = {
  board: '09-settlement',
  size: { width: 1440, height: 960 },
  build: { moment: '09-settlement' },
  landmarks: [
    { id: 'when', role: 'text', name: 'Settled Oct 30 · 08:17 UTC', box: 'none', type: false },
    { id: 'tabs', role: 'navigation', name: 'Your characters', box: 'none', type: false },
    { id: 'tab-pipewrench', role: 'link', buildRole: 'button', name: 'Pipewrench', within: 'tabs', box: 'none' },
    { id: 'tab-hooligan', role: 'link', buildRole: 'button', name: 'Mrs. Hooligan', within: 'tabs', box: 'none' },
    { id: 'tab-spritey', role: 'link', buildRole: 'button', name: 'Spritey', within: 'tabs', box: 'none' },
    { id: 'title', role: 'heading', name: 'While you were away', box: 'position', buildShift: { y: -21 }, type: false },

    { id: 'wallet', role: 'region', name: 'Wallet', type: false, box: 'position', buildShift: { y: 58 } },
    /* The board's img is the column's 640px row; the build's is the orbs' own, so its place is compared. */
    { id: 'orbs', role: 'img', name: 'Wallet now 3.72 of 6.00', buildName: 'Wallet now 5.22 of 6.00', within: 'wallet', type: false, box: 'position', buildShift: { y: 58 } },
    { id: 'was', role: 'text', name: '3.37 →', buildName: '4.87 →', within: 'wallet', box: 'position', buildShift: { y: 58 } },
    { id: 'now', role: 'text', name: '3.72', buildName: '5.22', within: 'wallet', box: 'position', buildShift: { y: 58 } },
    { id: 'change', role: 'text', name: '+0.35', within: 'wallet', box: 'position', type: false, buildShift: { y: 58 } },
    { id: 'why', role: 'heading', name: 'Why, in plain words · scored as a Heel', within: 'wallet', box: 'position', buildShift: { y: 58 } },
    {
      id: 'line-heat', role: 'text', within: 'wallet', box: 'position', buildShift: { y: 58 },
      name: 'Drew heat: 6 heat reactions on 2 posts. The live estimate said up to +0.30; the shared vote and halving made it +0.20.',
      buildName: 'Drew heat: excited, negative reactions to the character\'s posts and cards',
    },
    {
      id: 'line-thunder', role: 'text', within: 'wallet', box: 'none',
      name: 'Stole thunder: your Whoops! on Spritey\'s post #41 drew more reactions than the post.',
      buildName: 'Stole the thunder: a Salty card the character played on another\'s post drew more votes than the post this window',
    },
    {
      id: 'line-shrug', role: 'text', within: 'wallet', box: 'none',
      name: 'The polite shrug: 1 calm reaction on your post #43.',
      buildName: 'Shrugged off: calm, positive reactions to the character\'s posts and cards',
    },

    { id: 'rank', role: 'region', name: 'Rank up', type: false, buildShift: { y: 58 } },
    { id: 'rank-label', role: 'text', name: 'New rank', within: 'rank', buildShift: { y: 58 } },
    { id: 'rank-was', role: 'text', name: 'Enhancement Talent', within: 'rank', buildShift: { y: 58 } },
    { id: 'rank-now', role: 'text', name: 'Midcarder', within: 'rank', type: false, buildShift: { y: 58 } },
    { id: 'rank-pips', role: 'img', name: 'Rank: 3 of 6 pips', within: 'rank', type: false, buildShift: { y: 58 } },
    { id: 'rank-words', role: 'text', name: 'Season standing 2.95 → 3.30. Every post of Pipewrench\'s now shows the new rank.', within: 'rank', buildShift: { y: 58 } },

    /* The Turn's sentence names the settlement's day (below), a line longer than the board's: the card is compared by position. */
    { id: 'turn', role: 'region', name: 'Turn', type: false, box: 'position', buildShift: { y: 58 } },
    { id: 'turn-was', role: 'text', name: 'Heel', within: 'turn', buildShift: { y: 58 } },
    { id: 'turn-now', role: 'text', name: 'Face', within: 'turn', type: false, buildShift: { y: 58 } },
    {
      id: 'turn-words', role: 'text', within: 'turn', box: 'position', buildShift: { y: 58 },
      name: 'Pipewrench\'s Turn took effect. From today it scores as a Face. The System announced it, with the old class, in Season 1: Who Turned.',
      /* The summary opens on a later load too, and by its address, where "today" would be false: the settlement's own day is always true. A Turn is announced in a thread it names (the staff board threads plan, Task 3), so the sentence says where, as a link to it, and no longer says whose Promo it was. */
      buildName: 'Pipewrench\'s Turn took effect. From the Oct 30 settlement it scores as a Face. It was announced in Season 1: Who Turned, with the old class.',
    },

    /*
     * The two links are GlassButtons (docs/plans/2026-11-04-glass-polish-design.md, section 2): 48px of Barlow Condensed at the body's 21px, where
     * the board draws Anton at 26px, so each is a little narrower and "Back to the board" stands further left. Compared by y and height, and the
     * type (the parts' own) not at all. They flow under the Turn card, whose sentence one browser's text metrics wrap to two lines and another's to
     * three, so their y is the gap under the card (`originEdge: 'bottom'`), never a place on the page: 40px in the build, where the board, which pins
     * them to the screen's foot, leaves 87px. "Back to the board" is the glass's primary, not the board's yellow, which no other button uses.
     */
    { id: 'log', role: 'link', name: 'Open my log', box: 'height', origin: 'turn', originEdge: 'bottom', buildShift: { y: -47, height: -14 } },
    { id: 'back', role: 'link', name: 'Back to the board', box: 'height', origin: 'turn', originEdge: 'bottom', buildShift: { y: -47, height: -14 }, type: false },
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The new figure is the `display` role, 112px for the board's 96px (the plan's step: the display role absorbs 96 and 112), so its box is 27.4px wider and 24px taller; the change beside it stands 12.6px further right and
 *    15px lower on the same baseline, and what is under it (the reasons, the lines) 24px and 26px lower. The old figure is the `subhead` role, 26px for 30px, so it is 10.8px narrower, and it stands 19px lower
 *    (the baseline of the taller figure).
 *  - The page's top padding is the xl step (32px for 36px): the title and everything over the figure stands 4px higher, the wallet and the orbs 5px, held with the l step of margin under the figure (24px for 20px).
 *  - The rank card's name is the `headline` role, 52px for 80px, so it is 28px shorter and the pips and the words under it stand 31px and 33px higher; its label is tracked at the `wide` step (0.15em, 3px for 4px).
 *  - The Turn's old class is the `heading` role, 40px for 44px (6.9px narrower, 4px shorter) and its padding the l and xl steps (24px and 32px for 20px and 28px, +8px over the top and bottom) with the margin above its words the s step (12px for 10px, +2px): its box is 10px taller (the new class's own 52px line is the tallest in it and does not change).
 */
const SCALES: Moves = {
  title: { y: -4 },
  wallet: { y: -5, height: 12 },
  orbs: { y: -5 },
  was: { y: 19, width: -10.8, height: -5.8, size: 26 },
  now: { x: -12.8, y: -4, width: 27.4, height: 24, size: 112 },
  change: { x: 12.6, y: 15 },
  why: { y: 24 },
  'line-heat': { y: 26 },
  rank: { y: -5 },
  'rank-label': { y: -7, letterSpacing: 3 },
  'rank-was': { y: -5 },
  'rank-now': { y: -5, height: -28 },
  'rank-pips': { y: -31 },
  'rank-words': { y: -33 },
  turn: { y: -3, height: 10 },
  'turn-was': { x: 4, y: 3, width: -6.9, height: -4, size: 40 },
  'turn-now': { x: -2.9, y: 1 },
  'turn-words': { x: 4, y: 3, width: -8 },
  log: { y: 1 },
  back: { y: 1 },
};

/** The pressed character filter is a `Tabs` toggle (the glass screens plan, Task 5), not a primary button: its words are the pressed tab's neon, where the board draws dark ink on a cyan fill (e2e/board-moves.ts's NEON_TEXT). */
const INK: Moves = {
  'tab-pipewrench': { color: NEON_TEXT },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading stands 53px higher than the board draws it, on top of the shift the heading already has (above): the slab's top is the top of the column (this screen has no menu bar) and the title's line begins 20px below it,
 *    the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 *  - What the head holds under the title and what follows it (the wallet, rank and Turn columns, the reason lines) stands between 16.56 and 22px higher than the board draws it: the slab is the board's room around the title's line (the owner's
 *    note of 2026-12-06): 20px above it, and below it the descenders' depth and 4px of air, 14px at the display size (the board's 10px is under a line of 1.0, whose descenders hang about 7px into it and leave about 3px), the room the title's ink
 *    needs (e2e/glass-layout.spec.ts holds the ink in the slab), so the head is within 2px of the board's: the title's leading (0.95 of the display size for the board's 1) takes 6px and the descenders' room gives 4px back. The 5.4px among
 *    them is the board's spacing between those landmarks and the build's, and every one rises alike with the slab's height.
 *  - The ways out (`log`, `back`) are measured from the bottom of the Turn card and stand 16px lower than the board draws them: they stand at the window's foot (the screen's min-height, with `margin-top: auto`,
 *    engine/ui/log/settlement.css), so they do not rise with the head while the Turn card does.
 */
const LOCKUP: Moves = {
  title: { y: -53 },
  wallet: { y: -21 },
  orbs: { y: -21 },
  was: { y: -16.56 },
  now: { y: -20.56 },
  change: { y: -17.56 },
  why: { y: -20.17 },
  'line-heat': { y: -17.17 },
  rank: { y: -21 },
  'rank-label': { y: -22 },
  'rank-was': { y: -22 },
  'rank-now': { y: -22 },
  'rank-pips': { y: -22 },
  'rank-words': { y: -22 },
  turn: { y: -21 },
  'turn-was': { y: -21 },
  'turn-now': { y: -21 },
  'turn-words': { y: -21 },
  log: { y: 16 },
  back: { y: 16 },
};

/**
 * The earned bloom (the glass screens plan, Task 5; docs/plans/2026-12-03-glass-language-design.md section 8): the new rank's name wears `.kb-glass-earned`, so its one bloom is drawn behind the words and not behind the card's whole width,
 * and its box is the words' (`width: fit-content`, engine/ui/log/settlement.css), 234.4px where the board's is the card's inside width, 550px. Nothing else of it moves.
 */
const EARNED: Moves = {
  'rank-now': { width: -315.6 },
};

export default withMoves(withMoves(withMoves(withMoves(manifest, SCALES), INK), LOCKUP), EARNED);
