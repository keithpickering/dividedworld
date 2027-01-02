/**
 * Board 09, a character's full public record, in the Silver house theme (docs/research/2026-11-06-board-look/09-record.html, 1440 by 1000; 09-record-dark.html
 * is the same page in the dark mode and is compared on colors only, by web/contrast.test.tsx): the crumb, the name's "public record", the kinds as a
 * row of small Chrome buttons with the current one (All) pressed, the note under them, the table with its heads, and the pager, as the story `Boards/10 Record`
 * (engine/ui/profile/Record.board.stories.tsx, which is also the phone board's third screen) draws them.
 *
 * Departures, each a decision:
 *  - The story holds eight rows and one page where the board draws twelve of three pages, so the table is held by its top, its heads and its width, not its height,
 *    and the pager, which a single page does not draw, is not compared; what stands under the table (the footer) is not compared either.
 *  - The note's words are the build's ("past seasons" where the board says "season reveal posts"); it is held by its place alone.
 *  - A row's words and dates are the story's (a date reads "9 days ago" for a while and then a date), so no row is compared.
 *  - The kinds' buttons are held by their words, place and size: the current one (All) is no link, so Posts and Seasons stand for the row's ends.
 *  - The build's nav is named Main, as in 02-board.
 *  - The build sets the tagline under the name (#1012), so the masthead is two lines, centered in a banner the board's height: the name stands 10px
 *    higher than the board draws it (y 25, the board's 35), and nothing under the banner moves (the owner's word of 2026-11-23).
 */
import type { BoardManifest } from '../../board-match.ts';
import { houseInks, houseLogo } from '../../house-masthead.ts';

/** A small Chrome button's type: --kb-size-fine (12.5px), the board-look plan's Task 4, where the board draws it at 11.25px; its width follows (the button's words and padding at that size). */
const BUTTON_SIZE = 12.5;

const manifest: BoardManifest = {
  board: '2026-11-06-board-look/09-record',
  inks: houseInks,
  size: { width: 1440, height: 1000 },
  build: { story: 'boards-10-record--record' },
  // The kind pills stand in a row under 'kinds' (origin), each placed by the widths of those before it, so House's pill padding moves the later ones:
  // Class statements stood -0.23px from where the board draws it and Seasons +11.09px. The Threads kind (docs/plans/2027-01-01-profiles-and-people-plan.md, Task 1)
  // stands after Posts, where the board has none, so Spins, Cards, Class statements and Seasons stand its button and gap further right. All are the measured
  // stand from the comparison's report, not derived.
  landmarks: [
    { id: 'logo', role: 'text', buildRole: 'link', name: 'DIVIDED WORLD', buildName: 'Divided World', ...houseLogo('desk', -10) },
    { id: 'crumb-index', role: 'link', name: 'Index', nth: 1, buildNth: 1, buildShift: { y: 22.81 } },
    { id: 'crumb-name', role: 'link', name: 'Spritey', buildShift: { y: 22.81 } },
    { id: 'title', role: 'heading', name: 'Spritey’s public record', buildShift: { y: 50.31 } },
    { id: 'kinds', role: 'navigation', name: 'Kind of row', type: false, buildShift: { y: 53.31 } },
    { id: 'kind-all', role: 'text', name: 'All', buildSelector: '.kb-record-kind', within: 'kinds', origin: 'kinds', buildSize: BUTTON_SIZE },
    { id: 'kind-posts', role: 'link', name: 'Posts', within: 'kinds', origin: 'kinds', buildSize: BUTTON_SIZE },
    { id: 'kind-spins', role: 'link', name: 'Spins', within: 'kinds', origin: 'kinds', buildSize: BUTTON_SIZE, buildShift: { x: 77.55 } },
    { id: 'kind-cards', role: 'link', name: 'Cards', within: 'kinds', origin: 'kinds', buildSize: BUTTON_SIZE, buildShift: { x: 78.31 } },
    { id: 'kind-class', role: 'link', name: 'Class statements', within: 'kinds', origin: 'kinds', buildSize: BUTTON_SIZE, buildShift: { x: 79.42, width: 11.8 } },
    { id: 'kind-seasons', role: 'link', name: 'Seasons', within: 'kinds', origin: 'kinds', buildSize: BUTTON_SIZE, buildShift: { x: 89.19, width: 5 } },
    { id: 'note', role: 'text', name: 'Its Acts with its reveals, announced Turns and season reveal posts, newest first.', buildName: 'Its Acts with its reveals, announced Turns and past seasons, newest first.', box: 'position', type: false, buildShift: { y: 61.81 } },
    { id: 'record', role: 'table', name: 'Public record, newest first', type: false, box: 'position', buildShift: { y: 65.56 } },
    { id: 'record-when', role: 'columnheader', name: 'When', within: 'record', origin: 'record' },
    { id: 'record-what', role: 'columnheader', name: 'What', within: 'record', origin: 'record' },
  ],
};

export default manifest;
