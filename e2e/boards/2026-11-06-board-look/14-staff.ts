/**
 * Board 14, a staff character's profile, in the Silver house theme (docs/research/2026-11-06-board-look/14-staff.html, 1440 by 1000; 14-staff-dark.html
 * is the same page in the dark mode and is compared on colors only, by web/contrast.test.tsx): the Director's "About" table (its badges, title, interests,
 * favorite members, mood, career, posts and joined as label rows, the signature and the plain note closing it) and its moderation log as one full-width
 * table under it, as the story `Boards/14 Staff` (engine/ui/profile/Staff.board.stories.tsx) draws them.
 *
 * Departures, each a decision:
 *  - The labels' words are the build's: "Favorite Members" and "Current Mood" where the board draws "Favorite members" and "Current mood" (each fact's words
 *    are kept); the build's nav is named Main, as in 02-board.
 *  - The story's world is the move world's (engine/ui/board/move-world.ts): its log's four rows rename General and Off Topic (the board draws General for all
 *    four) and their dates are the clock's; its Posts and Joined are the world's. A log row is held by its place and its end, never by its words or date.
 *  - The crumb and the title stand 8.1px and 35.6px lower than the board draws them, and the About table 38.6px lower and 7.4px shorter, as in 08-profile; the log's
 *    table is named by the build's words (the board's caption reads "The Director's moves, newest first") and is held by its place.
 *  - The log stands 26.2px lower than the board's (the card's rows are taller by their 24px targets and its gap is the profile's); the build's nav reads the renamed
 *    board's name (Pointless Toast Palace) where the board draws General, so the staff board's link stands 95.1px to the right, and 638.06px further for the launch design's seven boards (instances/divided-world/index.ts: five more links before it than the drawing held), 733.16px in all.
 *  - The avatar is decoration and is not compared; the badges' chips are held by their words.
 *  - The Group row (docs/plans/2026-11-06-member-groups-design.md, the member groups plan's Task 12) stands after Title, which the board, drawn before it,
 *    does not hold: the About table is that much taller, and every fact under Title and the log stand GROUP_ROW lower.
 *  - The build has a Pronouns row after Title (the pronouns plan, docs/plans/2026-11-07-pronouns-plan.md), which the board predates, so the About table is a
 *    row (39.2px) taller, every fact after Title stands that much lower, and the log 39.2px lower than the 26.2px above. The log's middle column reads the
 *    Director's own pronouns ("What she did") where the board draws "What it did".
 *  - The Threads started row (docs/plans/2027-01-01-profiles-and-people-plan.md, Task 1) stands after Posts, which the board predates: the About table is that
 *    much taller, and Joined and the log stand STARTED_ROW lower.
 *  - The build's boards bar holds Members beside Search (the profiles and people plan, Task 2), and with this cast the two take a second row: everything
 *    under the bar stands NAV_ROW lower.
 *  - The build sets the tagline under the name (#1012), so the masthead is two lines, centered in a banner the board's height: the name stands 10px
 *    higher than the board draws it (y 25, the board's 35), and nothing under the banner moves (the owner's word of 2026-11-23).
 *  - The build's Crowd Response section (here empty, "No crowd response yet.") stands between the About table and the moderation log, which the board predates
 *    (docs/plans/2026-12-04-staff-recap-design.md section 9): the log stands CROWD_ROW lower.
 */
import type { BoardManifest } from '../../board-match.ts';
import { houseInks, houseLogo } from '../../house-masthead.ts';

/**
 * How much taller the group bar is (19px, the gel bar the House theme draws, where it was 18; it was 22px, the pixel bar, before docs/plans/2026-12-13-bar-styles-design.md). It grows the Group row's cell and the Staff row's (whose bar is the
 * office's, in the same stack), so the Group row's room grows by it once, and what stands under the Staff row by it again (the Staff row's height and the Title row's place).
 */
const GROUP_BAR_GROWTH = 1;

/** The Group row's room in the About table at 1440, in px: its row and its grid line, with its bar's 19px. */
const GROUP_ROW = 39.5 + GROUP_BAR_GROWTH;
/** The Threads started row's height, in px. */
const STARTED_ROW = 39.5;

/** The empty Crowd Response section's room at 1440, in px: its 78.25px box (a bar and one line) and the 9px of margin it adds, measured as the log's drop with the section shown and hidden. */
const CROWD_ROW = 87.25;

/** The bar's second row at 1440, in px. */
const NAV_ROW = 28.25;

const manifest: BoardManifest = {
  board: '2026-11-06-board-look/14-staff',
  inks: houseInks,
  size: { width: 1440, height: 1000 },
  build: { story: 'boards-14-staff--staff' },
  landmarks: [
    { id: 'logo', role: 'text', buildRole: 'link', name: 'DIVIDED WORLD', buildName: 'Divided World', ...houseLogo('desk', -10) },
    { id: 'nav', role: 'navigation', name: 'Boards', buildName: 'Main', type: false, buildShift: { y: 14.69, height: NAV_ROW } },
    { id: 'nav-system', role: 'link', name: 'Staff Announcements', within: 'nav', box: 'position', type: false, buildShift: { x: 733.16, y: 14.69 } },
    { id: 'crumb-index', role: 'link', name: 'Index', nth: 1, buildNth: 1, buildShift: { y: 22.81 + NAV_ROW } },
    { id: 'title', role: 'heading', name: 'The Director', box: 'position', buildShift: { y: 50.31 + NAV_ROW } },
    { id: 'about', role: 'table', name: 'About The Director', type: false, buildShift: { y: 53.31 + NAV_ROW, height: 31.8 + GROUP_ROW + STARTED_ROW + GROUP_BAR_GROWTH } },
    { id: 'about-band', role: 'columnheader', name: 'About The Director', within: 'about', origin: 'about' },
    { id: 'fact-staff', role: 'rowheader', name: 'Staff', within: 'about', origin: 'about', buildShift: { height: GROUP_BAR_GROWTH } },
    { id: 'fact-title', role: 'rowheader', name: 'Title', within: 'about', origin: 'about', buildShift: { y: GROUP_BAR_GROWTH } },
    { id: 'fact-interests', role: 'rowheader', name: 'Interests', within: 'about', origin: 'about', buildShift: { y: 39 + GROUP_ROW + GROUP_BAR_GROWTH } },
    { id: 'fact-favorites', role: 'rowheader', name: 'Favorite members', buildName: 'Favorite Members', within: 'about', origin: 'about', buildShift: { y: 39.5 + GROUP_ROW + GROUP_BAR_GROWTH } },
    { id: 'fact-mood', role: 'rowheader', name: 'Current mood', buildName: 'Current Mood', within: 'about', origin: 'about', buildShift: { y: 40 + GROUP_ROW + GROUP_BAR_GROWTH } },
    { id: 'fact-career', role: 'rowheader', name: 'Career', within: 'about', origin: 'about', buildShift: { y: 40.5 + GROUP_ROW + GROUP_BAR_GROWTH } },
    { id: 'fact-posts', role: 'rowheader', name: 'Posts', within: 'about', origin: 'about', buildShift: { y: 41 + GROUP_ROW + GROUP_BAR_GROWTH } },
    { id: 'fact-joined', role: 'rowheader', name: 'Joined', within: 'about', origin: 'about', buildShift: { y: 41.5 + GROUP_ROW + STARTED_ROW + GROUP_BAR_GROWTH } },
    { id: 'log', role: 'table', name: 'The Director’s moves, newest first', buildName: 'Moderation log', type: false, box: 'position', buildShift: { y: 65.4 + NAV_ROW + GROUP_ROW + STARTED_ROW + GROUP_BAR_GROWTH + CROWD_ROW + 14.73 } },
    { id: 'log-band', role: 'heading', name: 'Moderation log', within: 'log', origin: 'log' },
    { id: 'log-when', role: 'columnheader', name: 'When', within: 'log', origin: 'log' },
    { id: 'log-did', role: 'columnheader', name: 'What it did', buildName: 'What she did', within: 'log', origin: 'log' },
    { id: 'log-ended', role: 'columnheader', name: 'How it ended', within: 'log', origin: 'log' },
  ],
};

export default manifest;
