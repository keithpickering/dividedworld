/**
 * Board 08, a profile, in the Silver house theme (docs/research/2026-11-06-board-look/08-profile.html, 1440 by 1700; 08-profile-dark.html is the
 * same page in the dark mode and is compared on colors only, by web/contrast.test.tsx): Spritey's "About" table, each fact a row whose label is a
 * row header, the signature under them, and its public record's latest rows under their band with See the full record at the right, as the story
 * `Boards/08 Profile` (engine/ui/profile/Profile.board.stories.tsx) draws them.
 *
 * Departures, each a decision:
 *  - The build's bar is Divided World's own seven boards (instances/divided-world/index.ts, the launch design), so the staff board's link stands after the five boards the drawing never held: 638.05px further right than the board draws it at 305.06px. That is the content the instance holds, not a place the drawing moved.
 *  - The cosmetics are the cosmetics plan's (docs/plans/2026-11-04-cosmetics-plan.md, its Task 10, which takes this board's look for the Wearing row,
 *    the trophy case and the belt's lineage): the board's portrait dressed in a cap, a mustache and a button is the build's initial, the Wearing row
 *    is not drawn, and the trophy case and the lineage tables between the About table and the record are not drawn, so the record stands higher
 *    by their height and is compared from its own band. The avatar is decoration (the name beside it says who) and is not compared.
 *  - The words and numbers are the story's: its Aura, rank and counts are not the board's (a rank and its Aura agree in the build; the board's
 *    1.85 is a Main Eventer's), so a fact is held by its label and its place, never by its value; Place's link and the class fact's words are the same.
 *  - The build's nav is named Main, as in 02-board; the host and tagline are not repeated.
 *  - The story's times are read against the real clock, so no time is a landmark; a record row is held by its place and its words.
 *  - The Group row (docs/plans/2026-11-06-member-groups-design.md, the member groups plan's Task 12) stands after Rank, which the board, drawn before it,
 *    does not hold: the About table is that much taller, and every fact under Rank, the signature, the record, See the full record
 *    and the footer stand GROUP_ROW lower.
 *  - The build has a Pronouns row after Rank (the pronouns plan, docs/plans/2026-11-07-pronouns-plan.md), which the board predates, so the About table is
 *    a row (38.3px) taller and every fact, link and table after Rank stands that much lower than the shifts above would put it.
 *  - The Threads started row (docs/plans/2027-01-01-profiles-and-people-plan.md, Task 1) stands after Posts, which the board predates: the About table is that
 *    much taller, and every fact under Posts, the signature, the record, See the full record and the footer stand STARTED_ROW lower.
 *  - The Last active row (the same plan, Task 2) stands after Joined: the About table is that much taller, and the class, the signature, the record,
 *    See the full record and the footer stand ACTIVE_ROW lower.
 *  - The build sets the tagline under the name (#1012), so the masthead is two lines, centered in a banner the board's height: the name stands 10px
 *    higher than the board draws it (y 25, the board's 35), and nothing under the banner moves (the owner's word of 2026-11-23).
 */
import type { BoardManifest } from '../../board-match.ts';
import { houseInks, houseLogo } from '../../house-masthead.ts';

/** The Group row's room in the About table at 1440, in px: its row and its grid line. */
const GROUP_ROW = 39.5;
/** The Threads started row's height, in px. */
const STARTED_ROW = 40.3;
/** The Last active row's height, in px. */
const ACTIVE_ROW = 39.3;

const manifest: BoardManifest = {
  board: '2026-11-06-board-look/08-profile',
  inks: houseInks,
  size: { width: 1440, height: 1700 },
  build: { story: 'boards-08-profile--profile' },
  landmarks: [
    { id: 'logo', role: 'text', buildRole: 'link', name: 'DIVIDED WORLD', buildName: 'Divided World', ...houseLogo('desk', -10) },
    { id: 'nav', role: 'navigation', name: 'Boards', buildName: 'Main', type: false, buildShift: { y: 14.69 } },
    { id: 'nav-index', role: 'link', name: 'Index', within: 'nav', buildShift: { y: 14.69 } },
    { id: 'nav-general', role: 'link', name: 'General', within: 'nav', buildShift: { y: 14.69 } },
    { id: 'nav-system', role: 'link', name: 'Staff Announcements', within: 'nav', box: 'position', type: false, buildShift: { x: 638.05, y: 14.69 } },
    { id: 'crumb-index', role: 'link', name: 'Index', nth: 1, buildNth: 1, buildShift: { y: 22.81 } },
    { id: 'title', role: 'heading', name: 'Spritey', buildShift: { y: 50.31 } },
    { id: 'about', role: 'table', name: 'About Spritey', type: false, buildShift: { y: 53.31, height: 4.9 + GROUP_ROW + STARTED_ROW + ACTIVE_ROW } },
    { id: 'about-band', role: 'columnheader', name: 'About Spritey', within: 'about', origin: 'about' },
    { id: 'fact-title', role: 'rowheader', name: 'Title', within: 'about', origin: 'about' },
    { id: 'fact-rank', role: 'rowheader', name: 'Rank', within: 'about', origin: 'about' },
    { id: 'fact-aura-this-season', role: 'rowheader', name: 'Aura this season', within: 'about', origin: 'about', buildShift: { y: 39.6 + GROUP_ROW } },
    { id: 'fact-place', role: 'rowheader', name: 'Place', within: 'about', origin: 'about', buildShift: { y: 40.1 + GROUP_ROW } },
    { id: 'fact-posts', role: 'rowheader', name: 'Posts', within: 'about', origin: 'about', buildShift: { y: 40.6 + GROUP_ROW } },
    { id: 'fact-threads-spun', role: 'rowheader', name: 'Threads spun', within: 'about', origin: 'about', buildShift: { y: 41.1 + GROUP_ROW + STARTED_ROW } },
    { id: 'fact-cards-played', role: 'rowheader', name: 'Cards played', within: 'about', origin: 'about', buildShift: { y: 41.6 + GROUP_ROW + STARTED_ROW } },
    { id: 'fact-joined', role: 'rowheader', name: 'Joined', within: 'about', origin: 'about', buildShift: { y: 42.1 + GROUP_ROW + STARTED_ROW } },
    { id: 'fact-class', role: 'rowheader', name: 'Class', within: 'about', origin: 'about', buildShift: { y: 3.9 + GROUP_ROW + STARTED_ROW + ACTIVE_ROW } },
    { id: 'fact-title-words', role: 'cell', name: 'Level editor guy', within: 'about', origin: 'about' },
    { id: 'standings', role: 'link', name: 'season standings', within: 'about', origin: 'about', box: 'position', buildShift: { y: 40.4 + GROUP_ROW } },
    { id: 'signature', role: 'text', name: 'posting in pencil since 2003', within: 'about', origin: 'about', box: 'position', buildShift: { y: 4.6 + GROUP_ROW + STARTED_ROW + ACTIVE_ROW } },
    { id: 'record', role: 'table', name: 'Latest rows of the public record, newest first', type: false, buildShift: { y: -413.3 + GROUP_ROW + STARTED_ROW + ACTIVE_ROW + 14.67, height: 5.4 } },
    { id: 'record-band', role: 'heading', name: 'Public record', within: 'record', origin: 'record' },
    { id: 'record-when', role: 'columnheader', name: 'When', within: 'record', origin: 'record' },
    { id: 'record-what', role: 'columnheader', name: 'What', within: 'record', origin: 'record' },
    { id: 'see-all', role: 'link', name: 'See the full record', buildShift: { y: -409.4 + GROUP_ROW + STARTED_ROW + ACTIVE_ROW + 14.65 } },
    { id: 'footer', role: 'contentinfo', name: '', box: 'position', type: false, buildShift: { y: -410.4 + GROUP_ROW + STARTED_ROW + ACTIVE_ROW + 14.65 } },
  ],
};

export default manifest;
