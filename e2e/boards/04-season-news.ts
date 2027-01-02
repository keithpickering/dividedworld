/**
 * Board 04, the Season page's News tab (docs/research/2026-11-02-alerts/04-season-news.html, 1440 by 1500): Rankings grown into the season page, with
 * its News tab open (the alerts design, section 7). The build side is its story, engine/ui/season/Season.board.stories.tsx, opened through the
 * end-to-end build's story route. The Rankings tab under the same heading is two-worlds board 13 (e2e/boards/13-rankings.ts).
 *
 * Compared: the menu bar as the design revises it, the heading with its two tabs, the lead, and the feed's first items by their headings.
 * The story's world is its own (its Boss, its debut and its Turn are not the board's), so what only the board draws is not compared, and the
 * words the story shares with the board are compared by place and type.
 *
 * Departure by the glass polish (docs/plans/2026-11-04-glass-polish-plan.md, Task 4): the heading is a PageHead (engine/ui/glass/PageHead.tsx), which
 * stands 36px clear of what follows (the lead and the items stand 15px lower than the board draws them), and the tabs are 48px tall where the
 * board's are 54 (GlassButtons then, and `Tabs` since Task 9 of the glass look plan, with the boxes the buttons had). The tabs are held to their y and height (the board's place plus the shift, 19px down and 6px shorter), not their x or width.
 *
 * Departure by the pronouns plan (docs/plans/2026-11-07-pronouns-plan.md): the Turn item names the character where the board says "It is now a",
 * so its line wraps once more and the Boss's item under it stands a further 32px lower (47px in all).
 */
import type { BoardManifest } from '../board-match.ts';
import { NEON_TEXT, withMoves, type Moves, themedBack } from '../board-moves.ts';

const manifest: BoardManifest = {
  board: '04-season-news',
  size: { width: 1440, height: 1500 },
  build: { story: 'boards-04-season-news--news' },
  landmarks: [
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
    /* The board draws Settings twice at the end of its menu (a slip of the board's own); the first is compared. */
    { id: 'menu-settings', role: 'link', name: 'Settings', within: 'menu', nth: 0, box: 'height' },

    { id: 'title', role: 'heading', name: 'Season 2', type: false },
    /* The two tabs are a real tab list in the build (one selected, each controlling the panel), where the board draws a nav of two links. */
    { id: 'tabs', role: 'navigation', name: 'Season', buildRole: 'tablist', box: 'height', buildShift: { y: 19, height: -6 }, type: false },
    /* The idle tab's ink is the board's #e4def7 (text-2); the build sets it in the text color, #f1ecff (a tab is `Tabs`' now and its ink is the glass's text, docs/plans/2026-12-03-glass-language-design.md section 8), which the `INK` move below holds it to. */
    { id: 'tab-rankings', role: 'link', name: 'Rankings', buildRole: 'tab', within: 'tabs', box: 'height', buildShift: { y: 19, height: -6 } },
    { id: 'tab-news', role: 'link', name: 'News', buildRole: 'tab', within: 'tabs', box: 'height', buildShift: { y: 19, height: -6 } },

    /* The build says when the season began, where the board counts its days ("Day 2 of 28", a season length no part of the design decided). */
    { id: 'lead', role: 'text', name: 'Day 2 of 28. The Boss this season is Mister Spreadsheet. Everything here is public: results, debuts, Turns, and the Boss coming and going.', buildName: 'Season 2 began Nov 1, 8:17 AM. The Boss this season is Mister Spreadsheet.', buildShift: { y: 15 } },

    /* The feed, newest first: each item's heading. */
    { id: 'item-debut', role: 'heading', name: 'Thwompson debuted', buildShift: { y: 15 } },
    { id: 'item-turn', role: 'heading', name: 'Pipewrench turned', buildShift: { y: 15 } },
    { id: 'item-boss', role: 'heading', name: 'The Boss has arrived', buildName: 'Mister Spreadsheet has arrived', buildShift: { y: 47 } },
    /*
     * The board draws Season 1's results above the old Boss leaving; both happened at the same instant, and the build lists the leaving first (its
     * news query's order among equal times), so these two are found and compared by their type, not their places.
     */
    { id: 'item-results', role: 'heading', name: 'Season 1 results', box: 'none' },
    { id: 'item-left', role: 'heading', name: 'Lady Ledger has left', box: 'none' },
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - A news item's grid gap is the xl step (32px for 28px): the item's words stand 4px further right and are 4px narrower; its title is the `heading` role at the `hair` tracking and its paragraph the `open` leading, so
 *    the item is 2px shorter; the items' padding is the l step (24px for 22px), 1px to 5px lower for the items above.
 */
const SCALES: Moves = {
  'item-debut': { x: 4, y: 1, width: -4, height: -2 },
  'item-turn': { x: 4, y: 3, width: -4, height: -2 },
  'item-boss': { x: 4, y: 5, width: -4, height: -2 },
};

/**
 * What a tab is drawn in (docs/plans/2026-12-03-glass-look-plan.md, Task 9; docs/plans/2026-12-03-glass-language-design.md section 8; `Tabs`, engine/ui/glass/Tabs.tsx). The open tab is the neon text color, with its bar, where the board draws dark ink
 * on a cyan fill (e2e/board-moves.ts's NEON_TEXT); the other is the glass's text color, #f1ecff, where the board draws #e4def7. Both measured from this board's build with `Tabs`, whose boxes are the boxes the buttons had.
 */
const TEXT = '#f1ecff';
const INK: Moves = {
  'tab-rankings': { color: TEXT },
  'tab-news': { color: NEON_TEXT },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is 19.7px wider (the lean's reach over its height); it is 5.6px shorter (the display role's 0.95 leading for the board's 1).
 *  - The heading stands 11px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 *  - What the head holds under the title and what follows it stands between 4 and 8.5px higher than the board draws it: the slab is the board's room around the title's line (the owner's note of 2026-12-06): 20px above it, and below it the descenders' depth and 4px of air, 14px at the display size (the board's 10px is under a line of 1.0, whose descenders hang about 7px into it and leave about 3px), the room the title's ink needs (e2e/glass-layout.spec.ts holds the ink in the slab), so the head is within 2px of the board's: the title's leading (0.95 of the display size for the board's 1) takes 6px and the descenders' room gives 4px back. The landmarks differ among themselves by up to 4.5px: that is the board's spacing between them and the build's, and every one of them rises alike with the slab's height.
 */
const LOCKUP: Moves = {
  title: { y: -11, width: 19.7, height: -6 },
  tabs: { y: -4 },
  'tab-rankings': { y: -4 },
  'tab-news': { y: -4 },
  lead: { y: -8 },
  'item-debut': { y: -8 },
  'item-turn': { y: -8 },
  'item-boss': { y: -8.5 },
};

/**
 * The names on rows of their own (#2842, the owner's answer of 2026-12-29): a debut's or a Turn's character stands under its sentence, the class tags at the right edge, where the board sets both in the sentence.
 * Measured from this board's build before and after.
 *  - The debut, whose name had stood at the end of its one line, is 47.5px taller, so the Turn under it is as much lower.
 *  - The Turn's sentence is one line for two and its character's row is under it: 16px taller, so the Boss's item is 63.5px lower in all.
 */
const ROWS: Moves = {
  'item-turn': { y: 47.5 },
  'item-boss': { y: 63.5 },
};

/** The wordiness pass (2027-01-01, the owner): the page lost a lead or a sentence that said what the screen already shows, so what follows it stands where it was measured without it. */
const WORDS: Moves = {
  lead: { height: -31.5 },
  'item-debut': { y: -31.5 },
  'item-turn': { y: -31.5 },
  'item-boss': { y: -31.5 },
};

export default withMoves(withMoves(withMoves(withMoves(withMoves(manifest, SCALES), INK), LOCKUP), ROWS), WORDS);
