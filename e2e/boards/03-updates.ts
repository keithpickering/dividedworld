/**
 * Board 03, the Updates page (docs/research/2026-11-02-alerts/03-updates.html, 1440 by 1180): the newest update open, written as the instance's
 * developer persona, with the archive beside it (the alerts design, sections 3 and 6). The build side is its story,
 * engine/ui/updates/Updates.board.stories.tsx, opened through the end-to-end build's story route.
 *
 * Compared: the menu bar as the design revises it, the heading and the lead, the archive's four titles in order, the open update's byline,
 * title, time, its changes' head and the react and spin buttons. The persona's prose and its change list are the story's own words, not the
 * board's, so only their places are compared where the words are the same.
 *
 * Departure by the glass polish (docs/plans/2026-11-04-glass-polish-plan.md, Task 4): the heading is a PageHead (engine/ui/glass/PageHead.tsx), which
 * stands 36px clear of what follows, so the lead, the archive and the post stand 32 to 40px lower than the board draws them (each is held to the board's
 * place plus a shift), and the heading is as wide as its words, not the page, so it is held to its y and height.
 */
import type { BoardManifest } from '../board-match.ts';
import { withMoves, type Moves, themedBack } from '../board-moves.ts';

const manifest: BoardManifest = {
  board: '03-updates',
  size: { width: 1440, height: 1180 },
  build: { story: 'boards-03-updates--newest' },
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
    { id: 'menu-settings', role: 'link', name: 'Settings', within: 'menu', box: 'height' },

    { id: 'title', role: 'heading', name: 'Updates', box: 'height', type: false },

    /* The archive, newest first: its four titles and their days. */
    { id: 'archive', role: 'navigation', name: 'Earlier updates', buildName: 'All updates', type: false, buildShift: { y: 37 } },
    { id: 'archive-1', role: 'link', name: 'Traps now bite board cards Nov 2', within: 'archive', type: false, buildShift: { y: 37 } },
    { id: 'archive-2', role: 'link', name: 'Season 2 is open, and so is the Vending Machine\'s back panel Nov 1', within: 'archive', type: false, buildShift: { y: 37 } },
    { id: 'archive-3', role: 'link', name: 'Whoops! washes 20% faster, because you asked nicely Oct 30', within: 'archive', type: false, buildShift: { y: 37 } },
    { id: 'archive-4', role: 'link', name: 'Welcome to the playtest Oct 28', within: 'archive', type: false, buildShift: { y: 37 } },

    /* The time's ink is the board's lilac #d9ceff, which is no token of the instance's; the build sets it in text-2, so only its box is compared. */
    /* The open update (the board's article has no name; the build names it by its headline): the persona's name, the headline and its time (the board's UTC, the build's with its zone said), the changes' head and the note. */
    { id: 'post', role: 'article', name: '', buildName: 'Traps now bite board cards', type: false, box: 'position', buildShift: { y: 36 } },
    { id: 'post-by', role: 'text', name: 'Gabe', within: 'post', nth: 1, buildNth: 0, buildShift: { y: 36 } },
    { id: 'post-title', role: 'heading', name: 'Traps now bite board cards', within: 'post', buildShift: { y: 36 } },
    { id: 'post-time', role: 'text', name: 'Nov 2 · 08:00 UTC', within: 'post', type: false, buildShift: { y: 36 } },
    { id: 'post-changed', role: 'heading', name: 'What changed', within: 'post', buildShift: { y: 36 } },
    { id: 'post-note', role: 'text', name: 'Reactions here pay no one. A spun thread opens on the board with this update in its origin box.', buildName: 'Reactions here pay no one.', within: 'post', box: 'position', buildShift: { y: 36 } },
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The post's headline is the `headline` role, 52px for the board's 64px (design section 17): its box is 13.3px shorter (one line of 1.0, not 1.02) and the words stand 8px narrower where the post's side padding is
 *    the 2xl step (48px for 44px, so every part inside the post stands 4px further right, and the byline's name 2px: its gap to the picture is the m step, 16px for 18px). The post's top padding is the xl step (32px for 36px),
 *    so the byline stands 4px higher; the headline's margin above is the l step (24px for 26px), so it stands 6px higher. What stands under it, each by the steps between: the time, 17.3px higher (the headline's 6px and 13.3px,
 *    less 2px: its margin under is the xs step, 8px for 6px); the changes' head 19.3px higher by the steps, 19.2px measured (the time's 17.3px, 2px more for the paragraph's margin above and 2px for its first block's margin under, both the m step,
 *    16px for 18px, less 2px, since the head's margin above is the xl step, 32px for 30px, plus 2px); the note 11.3px higher by the steps, 11.2px measured (the head's 19.3px, less 8px: the list's items' margins are the xs step, 8px for 6px, +4px over its
 *    three items, the actions' margin is the xl step, +2px, their padding the l step, 24px for 20px, +4px, and the note's own margin is the m step, 16px for 18px, -2px).
 *  - The lede's margin is the l step (24px for 20px): 4px lower. An archive entry's title is the `read` role at the `snug` leading and its padding the m step (16px for 14px): each entry is 1.8px to 2.8px taller.
 */
const SCALES: Moves = {
  archive: { height: 2.8 },
  'archive-1': { height: 1.8 },
  'archive-2': { y: 1.8 },
  'archive-3': { y: 1.4 },
  'archive-4': { y: 1, height: 1.8 },
  post: { height: -11.2 },
  'post-by': { x: 2, y: -4 },
  'post-title': { x: 4, y: -6, width: -8, height: -13.3, size: 52 },
  'post-time': { x: 4, y: -17.3, width: 3.4 },
  'post-changed': { x: 4, y: -19.2, width: -8 },
  'post-note': { x: 4, y: -11.2 },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is 5.6px shorter (the display role's 0.95 leading for the board's 1).
 *  - The heading stands 11px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 *  - What the head holds under the title and what follows it stands between 3.63 and 11.72px higher than the board draws it: the slab is the board's room around the title's line (the owner's note of 2026-12-06): 20px above it, and below it the descenders' depth and 4px of air, 14px at the display size (the board's 10px is under a line of 1.0, whose descenders hang about 7px into it and leave about 3px), the room the title's ink needs (e2e/glass-layout.spec.ts holds the ink in the slab), so the head is within 2px of the board's: the title's leading (0.95 of the display size for the board's 1) takes 6px and the descenders' room gives 4px back. The landmarks differ among themselves by up to 8.09px: that is the board's spacing between them and the build's, and every one of them rises alike with the slab's height.
 */
const LOCKUP: Moves = {
  title: { y: -11, height: -6 },
  archive: { y: -9.5 },
  'archive-1': { y: -9.5 },
  'archive-2': { y: -8.5 },
  'archive-3': { y: -7.51 },
  'archive-4': { y: -6.52 },
  post: { y: -9 },
  'post-by': { y: -11.72 },
  'post-title': { y: -9 },
  'post-time': { y: -6.97 },
  'post-changed': { y: -3.63 },
  'post-note': { y: -9.24 },
};

/** The wordiness pass (2027-01-01, the owner): the page lost a lead or a sentence that said what the screen already shows, so what follows it stands where it was measured without it. */
const WORDS: Moves = {
  archive: { y: -118.5 },
  'archive-1': { y: -118.5 },
  'archive-2': { y: -118.5 },
  'archive-3': { y: -118.5 },
  'archive-4': { y: -118.5 },
};

export default withMoves(withMoves(withMoves(manifest, SCALES), LOCKUP), WORDS);
