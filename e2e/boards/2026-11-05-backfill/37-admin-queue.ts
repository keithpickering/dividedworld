/**
 * Board 37, the admin queue (docs/research/2026-11-05-backfill/37-admin-queue.html, 1440 by 1640): the queue first (To do, Waiting to land, In force,
 * Ended) with a move waiting and one in force, then How players reach you as its own section, ruled off, its two fields of each row labeled in view and
 * Remove shown. The build is the story `Boards/00 Admin queue` (engine/ui/admin/Queue.board.stories.tsx), the mock's sample world with the board's two
 * ways to reach the admins. This file also exports the phone drawing, board 39 (`phone`), whose second screen, Write an update, is board 38's build.
 *
 * Every part is held from a part above it, and a part under a paragraph or a block whose height a renderer could change by a line is held from that
 * part's bottom edge (`originEdge: 'bottom'`), so a wrapped line never moves what follows it. The first group is held from the lead's bottom, a group's
 * parts from its head, the next head from the bottom of the part above.
 *
 * Departures by decision:
 *  - The page head leaves 36px under the title where the board's lead stands 8px under it (the glass polish, design section 2), so the lead is 30px lower, and
 *    the first group stands 11px lower than the board's (the board overlaps the lead's box by 11px).
 *  - A group's head is the glass's display token, 40px, where the board draws 44px (`buildSize`).
 *  - A move is drawn in the build's fuller words (the board's are shorter: a demand's sentence, the why's name, the progress line "5 of 12, counted …"), so
 *    its article is taller than the board's, and its countdown and button stand lower in it, as the grid centers them: the shifts below are what the
 *    first run measured. The count of the move in force is the build's own world's (5 of 12), not the board's 7.
 *  - The build draws the admin pages' strip (Moves, The machine: engine/ui/admin/AdminPages.tsx) under the lead, which the board does not: the booster packs design's
 *    amendment of 2026-11-07 ("the admin pages share sub-navigation"), whose own board, 05, draws it. The strip is a small button (36px) and the 28px above it, so
 *    what stands below it stands 64px lower, and the first group is held from the lead's bottom with that as part of its shift. On the phone the strip is 32px and 28px, so the phone's first part stands 60px lower.
 *  - The build also draws the Mod Bots' cards group between In force and Ended (a heading and its empty line), which the board does not draw; Ended is
 *    held from In force's REVERSE with that group's height as its shift. Ended's head carries its count in the build (the board's carries none).
 *  - A waiting rename also carries Replace description, a button under HOLD (shut until pressed, so the row keeps the board's width and wrapping), which
 *    the board does not draw; the row centers HOLD higher by half of it, so HOLD stands 22px higher than it did, and In force 22px lower from HOLD's bottom (HOLD's own shift is smaller, the head's larger). On the phone the
 *    button stands under HOLD in the column, so In force stands 48px lower from HOLD's bottom.
 *  - The build also draws the Boards group (each board with its description and a shut Replace description) between Ended and How players reach you, which
 *    the board does not draw; How players reach you is held from Ended's bottom with that group's height as its shift. The staff board's name,
 *    Staff Announcements (the board look's Task 11), takes one more line in its row than The System did, 31.2px of that group.
 *  - The Boards group lists the instance's own boards, and Divided World's launch design has seven (instances/divided-world/index.ts) where the first
 *    run held two: five more rows. A row sets its board's name and description at the full width of the group with a shut Replace description under
 *    them (a description in the 130px column beside the button wrapped a row to a height that follows its words), so the group puts How players
 *    reach you 1247.6px lower than the board draws it. Each row is as the design draws a row; only the count is the instance's.
 *  - The warning's color is the glass's lighter text token for it (contrast on the smoke), so the countdown's type is not compared.
 *  - A small button is 9px wider than the board's (Hold, Reverse): the control's padding is the spacing scale's 16px where it was 14, and its tracking the label's (docs/plans/2026-12-03-glass-language-design.md section 10), so Hold stands 9.2px further left, the head under it 9.2px further right of it, and Reverse 8.9px further left.
 *  - The labels of the contact rows are the glass's label size, 20px, where the board draws 19px.
 *  - A button's measure is the glass's own, so a button is compared by its place and not its size.
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';
import { TEXT_HI, withMoves, type Moves } from '../../board-moves.ts';

/** A part held by its place from the part named (the title's corner unless `origin` says another). */
const at = (id: string, role: string, name: string, more: Partial<Landmark> = {}): Landmark => ({ id, role, name, origin: 'title', box: 'position', ...more });

/** A row's Remove: the board's `.btn` is 56px tall and 25px wider than the glass's, at the row's right edge and its input's foot, so the build's 48px button stands lower and further right by what the first run measured. */
const REMOVE = { x: 24.7, y: 22.1 } as const;

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/37-admin-queue',
  size: { width: 1440, height: 1640 },
  build: { story: 'boards-00-admin-queue--admin-queue' },
  landmarks: [
    { id: 'menu', role: 'navigation', name: 'Menu', type: false, box: 'height' },
    { id: 'title', role: 'heading', name: "THE SYSTEM'S MOVES", buildName: "The System's moves", box: 'position' },
    at('lead', 'text', 'Moves that reshape a board wait here before they land, and land unless you hold them. Anything in force can be reversed. Players never see a held move.', { type: false, buildShift: { y: 26 } }),
    at('todo-head', 'heading', 'TO DO 0', { buildName: 'To do 0', buildSize: 40, buildShift: { y: 75 }, origin: 'lead', originEdge: 'bottom' }),
    at('todo-empty', 'text', 'Nothing to do.', { origin: 'todo-head' }),
    at('waiting-head', 'heading', 'WAITING TO LAND 1', { buildName: 'Waiting to land 1', buildSize: 40, origin: 'todo-empty', originEdge: 'bottom' }),
    at('countdown', 'text', 'IN 17 HOURS', { origin: 'waiting-head', type: false, buildShift: { y: 23.2 } }),
    at('hold', 'button', 'HOLD', { buildName: 'Hold: Small Soldiers Situation Room', origin: 'waiting-head', buildShift: { x: -9.2, y: 9.6 } }),
    at('force-head', 'heading', 'IN FORCE 1', { buildName: 'In force 1', buildSize: 40, origin: 'hold', originEdge: 'bottom', buildShift: { x: 9.2, y: 59.6 } }),
    at('reverse', 'button', 'REVERSE', { buildName: 'Reverse: Pointless Toast Palace', origin: 'force-head', buildShift: { x: -8.9 } }),
    at('ended', 'text', '· the last 30 days, with how each ended ›', { origin: 'reverse', originEdge: 'bottom', buildShift: { x: 23, y: 151.5 } }),
    at('reach-head', 'heading', 'HOW PLAYERS REACH YOU', { buildName: 'How players reach you', buildSize: 40, origin: 'ended', originEdge: 'bottom', buildShift: { x: -17.4, y: 1247.6 } }),
    at('reach-note', 'text', 'Players read these on the Reach a person page, which they can open signed out. Up to 5 links, each a label and an address: a web address that starts with https://, or an email address.', { origin: 'reach-head', type: false }),
    at('label-1', 'text', 'LABEL', { nth: 0, origin: 'reach-note', originEdge: 'bottom', buildSize: 20 }),
    at('address-1', 'text', 'ADDRESS', { nth: 0, origin: 'reach-note', originEdge: 'bottom', buildSize: 20 }),
    at('label-2', 'text', 'LABEL', { nth: 1, origin: 'reach-note', originEdge: 'bottom', buildSize: 20 }),
    at('remove-1', 'button', 'Remove link 1', { origin: 'reach-note', originEdge: 'bottom', type: false, buildShift: REMOVE }),
    at('remove-2', 'button', 'Remove link 2', { origin: 'reach-note', originEdge: 'bottom', type: false, buildShift: REMOVE }),
    at('add', 'button', 'ADD A LINK', { buildName: 'Add a link', origin: 'reach-note', originEdge: 'bottom', type: false }),
    at('save', 'button', 'SAVE HOW PLAYERS REACH YOU', { buildName: 'Save how players reach you', origin: 'reach-note', originEdge: 'bottom', type: false, box: 'height' }),
  ],
};
/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The page's lead and notes are the `body` role at the `open` leading, the page's strip's margin the xl step (32px for 28px), a group's margin the xl step (32px for 34px) and its head's the m step (16px for 14px):
 *    the heads stand 2px to 9.6px apart from where they stood, each by the steps above it (the page's reach head, the lowest, 9.6px higher); a move's plate padding is the m and l steps (16px and 24px for 16px and 22px)
 *    and the reach section's labels are tracked at the `label` step (1.8px for 1.5px). Under the reach section's rows, measured from the note's foot, the Add a link and Save buttons each stand 2px higher.
 */
const SCALES: Moves = {
  'todo-head': { y: 2 },
  'todo-empty': { y: 2, height: 4 },
  'waiting-head': { y: -2 },
  countdown: { x: 2 },
  hold: { x: -2 },
  'force-head': { x: 2, y: -3.2 },
  reverse: { x: -2 },
  ended: { x: 4 },
  'reach-head': { x: -2, y: -9.6 },
  'reach-note': { y: 2 },
  'label-1': { y: 2 },
  'address-1': { y: 2 },
  'label-2': { y: 2 },
  'remove-1': { y: 2 },
  'remove-2': { y: 2 },
  add: { y: -2 },
  save: { y: -2 },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is drawn in the high text color.
 *  - The heading stands 15px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 *  - What the head holds under the title and what follows it stands about 8px lower than the board draws it: the slab is the board's room around the title's line (the owner's note of 2026-12-06): 20px above it, and below it the descenders' depth and 4px of air, 14px at the display size (the board's 10px is under a line of 1.0, whose descenders hang about 7px into it and leave about 3px), the room the title's ink needs (e2e/glass-layout.spec.ts holds the ink in the slab), so the head is within 2px of the board's: the title's leading (0.95 of the display size for the board's 1) takes 6px and the descenders' room gives 4px back.
 */
const LOCKUP: Moves = {
  title: { y: -15, color: TEXT_HI },
  lead: { y: 8 },
};

/**
 * The strip of the admin's pages is the glass's tabs (docs/plans/2026-12-03-glass-screens-plan.md, Task 10): a row of tabs 12px taller than the small buttons the board draws, so the To do group under it stands 12px lower.
 */
const TABS: Moves = {
  'todo-head': { y: 12 },
};

export default withMoves(withMoves(withMoves(manifest, SCALES), LOCKUP), TABS);

/*
 * Board 39, the admin screens on a phone (docs/research/2026-11-05-backfill/39-admin-phone.html): two phone screens at 390 by 844 side by side on one page,
 * the queue and Write an update. A phone board has one parent and is compared at 390 by 844, so this export is the whole board: the queue is its own side, and
 * Write an update is a further side (`also`), a story of its own against the same page, which is opened at 390 wide with its two screens at x = 20 and 430.
 * Each landmark is found as its screen's nth (`nth`, where the build has one of each) and measured from that screen's menu bar (`origin`), so a screen's place
 * on the page is never compared.
 */
const PHONE = '2026-11-05-backfill/39-admin-phone';

const bar = (nth: number): Landmark[] => [
  { id: 'menu', role: 'navigation', name: 'Menu', nth, buildNth: 0, type: false, box: 'none' },
  { id: 'menu-back', role: 'link', name: '‹ BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', origin: 'menu', box: 'height', type: false },
];

const on = (id: string, role: string, name: string, more: Partial<Landmark> = {}): Landmark => ({ id, role, name, origin: 'menu', box: 'position', type: false, ...more });


/*
 * What the phone board draws that the build does not follow, by decision: the board's screens are cut from the middle of each page (the queue from its
 * Waiting group, Write an update from its head), where the build draws the whole page: the title and lead and To do above the queue, and Updates' title
 * and the Write an update button above the form, which also has its note under the head. So a screen's first part stands lower than the board's, by the shift
 * measured (the 601.4 is 42.3px more than the first run's: the admin pages' strip wraps to a second row at 390px, Trophies standing alone on it, since main's trophies admin page, cosmetics Task 11, added its button after our Reports one, conduct plan Task 7), and each part under it is held from that first part, at the shift the build's fuller words and spacing make. Write an update's
 * head stood 266.5px lower when the page had a title and lede above the form (the lede is gone: PHONE_WORDS_WRITE_AN_UPDATE). Its presses end with `scroll: 'top'`, since a fill scrolls the page
 * by how the hint under What changed wraps, and the sticky bar then stands over a page that has moved with it (CI's narrower text moved it
 * 26px). The phone's menu is a Back row with the tabs in a row of their own under it, which the board draws as Back alone, so the bar is not compared by its size. No type on this board is compared (the build sets a phone in
 * the glass's phone tokens), and a button's measure is the glass's own.
 */
/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - On the phone every rule without a phone size of its own takes its role's phone size: a group's head is the `heading` role's 26px (it stood at 40px), so each head is 14px shorter, and the lead, the notes and a move's
 *    words are the 17px `body` role (21px), which wraps fewer lines: Waiting to land stands 63.3px higher (-14px for the To do head, -55px for the text over it, +5.7px for the steps: the xl margin and the m margin
 *    under a head), and each plate's text 12px to 103.5px higher (the plate's lines are the `body` role's 17px at the `open` leading).
 */
const PHONE_SCALES: Moves = {
  'waiting-head': { y: -63.3, height: -14 },
  countdown: { x: 2, y: -12, width: -4, height: -5.8 },
  hold: { y: 2 },
  'force-head': { x: -2, y: -2, height: -14 },
  since: { x: 2, y: -12, width: -4, height: -5.8 },
  reverse: { y: 2 },
};

const PHONE_SCALES_WRITE_AN_UPDATE: Moves = {
  head: { height: -14 },
  'title-label': { y: -12, height: 2 },
  'words-label': { y: -6, height: 2 },
  'changed-label': { y: 2, width: -6, height: 2 },
};

const phoneDrawn: BoardManifest = withMoves({
  board: PHONE,
  size: { width: 390, height: 844 },
  build: { story: 'boards-00-admin-queue--admin-queue-phone' },
  landmarks: [
    ...bar(0),
    on('waiting-head', 'heading', 'WAITING TO LAND 1', { buildName: 'Waiting to land 1', buildShift: { y: 601.4 + 42.3 } }),
    on('countdown', 'text', 'IN 17 HOURS', { origin: 'waiting-head', buildShift: { y: 11 } }),
    on('why', 'text', 'Changes back when 8 different characters post there, or Nov 14.', { buildName: "Why, in The Director's words: “Games has gone soft. Time for discipline.”", origin: 'waiting-head', box: 'none' }),
    on('hold', 'button', 'HOLD', { buildName: 'Hold: Small Soldiers Situation Room', origin: 'why', originEdge: 'bottom' }),
    on('force-head', 'heading', 'IN FORCE 1', { buildName: 'In force 1', origin: 'hold', originEdge: 'bottom', buildShift: { y: 48 } }),
    on('since', 'text', 'SINCE OCT 30', { buildName: 'SINCE OCT 28', origin: 'force-head', buildShift: { y: 11 } }),
    on('progress', 'text', '7 of 12', { buildName: '5 of 12, counted Oct 29, 12:00 PM', origin: 'force-head', box: 'none' }),
    on('reverse', 'button', 'REVERSE', { buildName: 'Reverse: Pointless Toast Palace', origin: 'progress', originEdge: 'bottom' }),
  ],
  also: [
    {
      name: 'Write an update',
      build: { story: 'boards-00-write-update--write-update-phone' },
      press: [
        { role: 'button', name: 'Write an update' },
        { role: 'textbox', name: 'Title', fill: 'Whoops! costs less on short posts' },
        { role: 'textbox', name: 'Words', fill: 'A long post still costs more to splat.' },
        { role: 'textbox', name: 'Change 1 label', fill: 'Whoops!' },
        { role: 'textbox', name: 'Change 1 text', fill: '0.25 more for every 500 characters.' },
        { scroll: 'top' },
      ],
      landmarks: [
        ...bar(1),
        on('head', 'heading', 'WRITE AN UPDATE', { buildName: 'Write an update', buildShift: { x: 17.3, y: 266.5 } }),
        on('title-label', 'text', 'TITLE', { origin: 'head', buildShift: { y: 102.5 } }),
        on('words-label', 'text', 'WORDS', { origin: 'head', buildShift: { y: 104.1 } }),
        on('count', 'text', '38 of 20000', { origin: 'head', buildName: '38 of 20000', buildShift: { x: -22, y: 136.7 } }),
        on('changed-label', 'text', 'WHAT CHANGED', { origin: 'head', buildShift: { y: 142.9 } }),
        /* The build's hint under What changed (the board's phone omits it) wraps in as many lines as the renderer sets, which moves what is under it: these are found, and held on the 1440 board. */
        on('remove', 'button', 'Remove change 1', { origin: 'head', box: 'none' }),
        on('add', 'button', 'ADD A CHANGE', { buildName: 'Add a change', origin: 'head', box: 'none' }),
        on('post', 'button', 'POST UPDATE', { buildName: 'Post update', origin: 'head', box: 'none' }),
      ],
    },
  ],
}, PHONE_SCALES, { 'Write an update': PHONE_SCALES_WRITE_AN_UPDATE });

/**
 * The title lockup on the phone (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the title leans on a slab that spans the width and holds its line in the board's room, 20px above it and 10px below it (the owner's note of 2026-12-06)
 * (the phone's title is capped at 17vw, and wraps where the words are long), so what follows the head stands lower than the board draws it. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is
 * added to the shift a landmark already has (e2e/board-moves.ts).
 */
const PHONE_LOCKUP: Moves = {
  'waiting-head': { y: 51.74 },
};

/**
 * The strip of the admin's pages is the glass's tabs (docs/plans/2026-12-03-glass-screens-plan.md, Task 10): on a phone it is one row that scrolls sideways, where the small buttons wrapped to a second row
 * (the 42.3px in the first part's shift above), and a tab is 12px taller than a button, so Waiting to land stands 36px higher.
 */
const PHONE_TABS: Moves = {
  'waiting-head': { y: -36 },
};

const PHONE_LOCKUP_WRITE_AN_UPDATE: Moves = {
  head: { y: 8 },
};

/** The wordiness pass (2027-01-01, the owner): Updates has no lede above the form, so its head stands higher, and the form's note is a line shorter, so what follows it does too. */
const PHONE_WORDS_WRITE_AN_UPDATE: Moves = {
  head: { y: -41.5 },
  'title-label': { y: -25.5 },
  'words-label': { y: -25.5 },
  count: { y: -25.5 },
  'changed-label': { y: -25.5 },
};

export const phone: BoardManifest = withMoves(
  withMoves(withMoves(phoneDrawn, PHONE_LOCKUP, { 'Write an update': PHONE_LOCKUP_WRITE_AN_UPDATE }), PHONE_TABS),
  {},
  { 'Write an update': PHONE_WORDS_WRITE_AN_UPDATE },
);
