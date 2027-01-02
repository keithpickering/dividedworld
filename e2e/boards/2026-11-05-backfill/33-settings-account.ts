/**
 * Board 33, Settings › Account (docs/research/2026-11-05-backfill/33-settings-account.html, 1440 by 1000) with two invites made, one open and one used, as
 * the story `Boards/00 Settings account` (engine/ui/account/Settings.board.stories.tsx) draws it. The backfill design's section 7 and the plan's Task 11 list
 * what is compared: the heading and the section rail with Reach a person under it, ruled off (it was stranded at the page's foot-left); the section's
 * heading and lead; the Sign-in address row; the Invites row, each invite a row of its own (which one it is, its state and when, and Reissue while it is unused)
 * with Make an invite after the list; and Sign out.
 *
 * Every part of the section is compared from the section heading's own corner (`origin`), and the rail's from the rail's: the page head
 * (engine/ui/glass/PageHead.tsx) leaves 36px under the title where the board leaves 66, so the rail and the section stand 40px higher than the board
 * draws them, which no part is held to by its page place. What follows the invites' sentence (it runs to two lines on the board and the build may set it in
 * two or three) is held from where the sentence ends (`originEdge: 'bottom'`).
 *
 * The rail holds a fourth tab since the board look (Settings › The board, between Accessibility and Notifications; this board draws three), so Notifications stands a
 * tab (48px and the 8px gap, less the 12px the shorter tabs before it give back) lower than the board draws it, and Reach a person with it (`buildShift`, as the run measured).
 * Settings holds a Sound tab as well, between Accessibility and The board (docs/plans/2026-11-11-laugh-track-design.md: Settings gains a Sound section), which this board does not
 * draw: one more tab, 48px and the 8px gap, so Notifications and Reach a person stand another 56px lower than before (`buildShift`, as the run measured).
 *
 * Departures by decision:
 *  - The board draws each invite with a code ("ab12cd34") and "USED · Nov 2". The build never has a code to show: the server gives a code once, when the
 *    invite is made or reissued (engine/ui/account/Invites.tsx), so a row names the invite by its number among the player's own, oldest first ("Invite 2"; never the global id), and a used invite keeps the date it was
 *    made, which is all the account holds of it. The board's text is found as the build's by `buildName`.
 *  - The buttons are GlassButtons, 48px tall where the board's `.btn` is 52 to 54 (and Reissue 44), at the glass's own width, so each is compared by its y and
 *    height and its type.
 *
 * Phone: this module also exports `phone`, board 36 (docs/research/2026-11-05-backfill/36-account-phone.html), the account at 390 by 844 beside two more
 * screens. The second is the card info as a sheet (board 34's dialog at the phone's width, with the card's Postcard face above its rules), a further side
 * measured from its own corner; the third is the HUD past its cap, another.
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';
import { TEXT_HI, withMoves, type Moves, themedBack, NEON_INK } from '../../board-moves.ts';

/** A GlassButton, 48px tall where the board's `.btn` is 54. */
const BUTTON = { height: -6 } as const;

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/33-settings-account',
  size: { width: 1440, height: 1000 },
  build: { story: 'boards-00-settings-account--account' },
  landmarks: [
    { id: 'menu', role: 'navigation', name: 'Menu', type: false },
    themedBack({ id: 'menu-back', role: 'link', name: 'ESC BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', box: 'height' }),
    { id: 'title', role: 'heading', name: 'SETTINGS', nth: 0 },

    /* The rail: the sections, then Reach a person under them, ruled off. */
    { id: 'sections', role: 'navigation', name: 'Settings sections', box: 'across', type: false },
    { id: 'section-account', role: 'link', name: 'ACCOUNT', within: 'sections', origin: 'sections', box: 'height', type: false, buildShift: BUTTON },
    { id: 'section-accessibility', role: 'link', name: 'ACCESSIBILITY', within: 'sections', origin: 'sections', box: 'height', type: false, buildShift: { y: -6, height: -6 } },
    { id: 'section-notifications', role: 'link', name: 'NOTIFICATIONS', within: 'sections', origin: 'sections', box: 'height', type: false, buildShift: { y: 100, height: -6 } },
    { id: 'reach', role: 'link', name: 'Reach a person', origin: 'sections', box: 'position', buildShift: { y: 96 } },

    { id: 'account', role: 'heading', name: 'ACCOUNT', box: 'across' },

    { id: 'address-label', role: 'heading', name: 'SIGN-IN ADDRESS', origin: 'account', box: 'position' },
    { id: 'address', role: 'text', name: 'demo-player@example.test', origin: 'account', box: 'position', buildSize: 24 },
    { id: 'address-note', role: 'text', name: 'The address the code and the link come to. It is not shown to anyone else.', buildName: 'The address the code and the link come to.', origin: 'account', box: 'position' },

    { id: 'invites-label', role: 'heading', name: 'INVITES', origin: 'account', box: 'position' },
    {
      id: 'invites-count', role: 'text', origin: 'account', box: 'position',
      name: 'You hold 1 of 3 open invites. An invite is one use, and expires 7 days after it is made or reissued. One used or expired frees one.',
    },
    ...invite('open', 'ab12cd34', 'Invite 2', 'OPEN · expires Nov 12', 'OPEN', 'Open'),
    { id: 'open-reissue', role: 'button', name: 'REISSUE', buildName: 'Reissue invite 2', origin: 'invites-count', originEdge: 'bottom', box: 'height', buildSize: 20 },
    ...invite('used', '9f3k2m7q', 'Invite 1', 'USED · Nov 2', 'USED', 'Used', 'USED · made Nov 2'),
    { id: 'make', role: 'button', name: 'MAKE AN INVITE', origin: 'invites-count', originEdge: 'bottom', box: 'height', buildShift: BUTTON },

    { id: 'sign-out-label', role: 'heading', name: 'SIGN OUT', origin: 'invites-count', originEdge: 'bottom', box: 'position' },
    { id: 'sign-out', role: 'button', name: 'SIGN OUT', origin: 'invites-count', originEdge: 'bottom', box: 'height', buildShift: BUTTON },
    { id: 'sign-out-note', role: 'text', name: 'Ends this session on this device. Your characters and settings stay with your account.', buildName: 'Signs out this device.', origin: 'invites-count', originEdge: 'bottom', box: 'position' },
  ],
};

/** One invite's row: what names it, its state in bold, and its state line (the state and its when, as one phrase). Held from where the count's sentence ends. */
function invite(id: string, code: string, buildCode: string, when: string, state: string, buildState: string, buildWhen = when): Landmark[] {
  return [
    { id: `${id}-code`, role: 'text', name: code, buildName: buildCode, origin: 'invites-count', originEdge: 'bottom', box: 'position', type: false },
    { id: `${id}-state`, role: 'text', name: state, buildName: buildState, origin: 'invites-count', originEdge: 'bottom', box: 'position', type: false },
    { id: `${id}-line`, role: 'text', name: when, buildName: buildWhen, origin: 'invites-count', originEdge: 'bottom', box: 'position', type: false },
  ];
}

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 9; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The page's top padding is the l step (24px for 27px): the title stands 3px higher.
 *  - Reach a person's and the address's 700 are the `strong` weight (800).
 *  - The invites' count stands 4.4px lower (the address row's label takes the `snug` leading, 1.2 for 1.1: 2.4px at 24px, and its value's margin is the s step, 12px for 10px: 2px), and Make an invite 6px (the
 *    invites' rows are padded the m step, 16px for 14px).
 */
const SCALES: Moves = {
  title: { y: -3 },
  reach: { weight: 800 },
  address: { weight: 800 },
  'invites-count': { y: 4.4 },
  make: { y: 6 },
};

/** What a primary button at rest is drawn in: the dark ink on the tone's flat fill (docs/plans/2026-12-12-glass-flat-controls-design.md, section 3; e2e/board-moves.ts's NEON_INK). */
const INK: Moves = {
  'make': { color: NEON_INK },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is 19.7px wider (the lean's reach over its height); it is 5.6px shorter (the display role's 0.95 leading for the board's 1); it is drawn in the high text color.
 *  - The heading stands 12px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 */
const LOCKUP: Moves = {
  title: { y: -12, width: 19.7, height: -6, color: TEXT_HI },
};

/**
 * The glass's screens (docs/plans/2026-12-03-glass-screens-plan.md, Task 4; docs/plans/2026-12-03-glass-language-design.md sections 5 and 8). Each move below is the distance of this board's landmark from the build's, measured with Settings on the parts, and is added to
 * the shift a landmark already has (e2e/board-moves.ts).
 *  - The sections' navigation is a column of tabs (`Tabs`, section 8): its fourth tab and Reach a person stand 16px lower, the tabs' pitch being a step more than the buttons'.
 *  - The section is a `Pane` (section 5): its box starts 40px further in (the pane's padding and the page column's own 8px) and is 64px narrower.
 */
const GLASS: Moves = {
  'section-notifications': { y: 16 },
  reach: { y: 16 },
  account: { x: 40, width: -64 },
};

/** The wordiness pass (2027-01-01, the owner): the page lost a lead or a sentence that said what the screen already shows, so what follows it stands where it was measured without it. */
const WORDS: Moves = {
  'address-label': { y: -53.5 },
  address: { y: -51.5 },
  'address-note': { y: -48.7 },
};

/**
 * Connected accounts (docs/plans/2027-01-01-connected-accounts-plan.md, Task 6): the row stands between the Sign-in address and the Invites, and this board draws no such
 * row, so the Invites and everything held from them stand lower by its height, as the run measured. With nothing connected it holds two buttons with the companies' marks.
 */
const CONNECTED: Moves = {
  'invites-label': { y: 195.3 },
  'invites-count': { y: 192.9 },
};

export default withMoves(withMoves(withMoves(withMoves(withMoves(withMoves(manifest, SCALES), INK), LOCKUP), GLASS), WORDS), CONNECTED);

/*
 * Board 36's first screen, Account on a phone (docs/research/2026-11-05-backfill/36-account-phone.html): three phone screens at 390 by 844 side by side on one
 * page, at x = 20, 430 and 840: Account, the card info as a sheet (the first further side) and the HUD past its cap. As board 18 is held, each screen
 * is found as that screen's own and measured from its own corner (`origin`), so a screen's place on the page is never compared.
 *
 * The board draws only the Invites row under the heading; the build holds the page's other rows too (the sign-in address first), so what follows the heading
 * stands lower by the row that precedes it. The board is drawn in the desktop's sizes and the build in the phone tokens (17px and 20px), so no type is compared
 * (`type: false`) and a part is held by its place, with the shift the first run measured. The board's invite row puts the code and its state on one line and
 * Reissue under it; the build's list row does the same (engine/ui/account/account.css).
 */
const PHONE = '2026-11-05-backfill/36-account-phone';

/**
 * The card info sheet's bar stands clear of the frame's top right cut (the owner, 2026-11-17: Close and the corners' words keep about 14px off the chamfer,
 * glass/shell.css `--kb-dialog-chamfer-clear`): its top is 48px where it was 32, so everything in the sheet stands `SHEET_LOWER` lower, and the eyebrow (the kicker)
 * stands at Close's top, `KICKER_AT_CLOSE` from there. The title stands right under the kicker beside Close's lower half (the owner, 2026-12-19: on the phone
 * the eyebrow and the title stood far apart and low against Close; glass/shell.css, the phone bar), so it and what follows it stand `TITLE_UNDER_KICKER` higher.
 */
const SHEET_LOWER = 16;
const KICKER_AT_CLOSE = -4;
const TITLE_UNDER_KICKER = -49;

const at = (id: string, role: string, name: string, shift: { x?: number; y?: number } = {}, more: Partial<Landmark> = {}): Landmark => ({
  id, role, name, origin: 'menu', box: 'position', type: false, buildShift: shift, ...more,
});

export const phone: BoardManifest = {
  board: PHONE,
  size: { width: 390, height: 844 },
  build: { story: 'boards-00-settings-account--account-phone' },
  landmarks: [
    /* The signed-in menu holds every tab, wrapped to two rows (127px) where the board draws Back alone (71px): its place is not compared, only Back's from its corner. */
    { id: 'menu', role: 'navigation', name: 'Menu', nth: 0, buildNth: 0, type: false, box: 'none' },
    { id: 'menu-back', role: 'link', name: '‹ BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', origin: 'menu', box: 'height', type: false },
    /* The page's heading and rail stand above the section in the build and the board draws neither: the section is held from its own heading, whose place is not. */
    at('account', 'heading', 'ACCOUNT', {}, { box: 'none' }),
    /* What the Invites row stands under is the board's heading and, in the build, the last paragraph before it (the Sign-in address's sentence, which wraps in two lines on one machine and three on another, as the lead above it does), so the row is held from that paragraph's bottom edge. */
    at('above', 'text', 'ACCOUNT', {}, { buildName: 'The address the code and the link come to.', box: 'none' }),
    /* Connected accounts stands between the address and the Invites, which this board does not draw: its height is in the two shifts below. */
    at('invites-label', 'text', 'INVITES', { y: 246 }, { buildName: 'Invites', origin: 'above', originEdge: 'bottom' }),
    {
      id: 'invites-count', role: 'text', origin: 'above', originEdge: 'bottom', box: 'position', type: false, buildShift: { y: 259.5 },
      name: 'You hold 1 of 3 open invites. One use each; 7 days.',
      buildName: 'You hold 1 of 3 open invites. An invite is one use, and expires 7 days after it is made or reissued. One used or expired frees one.',
    },
    /* The board's code ("ab12cd34", 8 spaced characters) is wider than the build's "Invite 2", so the state beside it stands 19px and 25px further left; and the build's Reissue (48px on the phone's controls, the board's 44) makes the open row 11px taller, so what follows it stands that much lower (the shifts below are added to the board's places). */
    ...phoneInvite('open', 'ab12cd34', 'Invite 2', 'OPEN', 'Open', 'OPEN · expires Nov 12', 'OPEN · expires Nov 12', { x: -19, y: 0 }),
    { id: 'open-reissue', role: 'button', name: 'REISSUE', buildName: 'Reissue invite 2', origin: 'invites-count', originEdge: 'bottom', box: 'position', type: false },
    ...phoneInvite('used', '9f3k2m7q', 'Invite 1', 'USED', 'Used', 'USED · Nov 2', 'USED · made Nov 2', { x: -25, y: -0.4 }),
    /* The used invite's row and Make an invite stand about 11px nearer the count than they did: on the phone layout the page's own text is the body role's 17px, where it inherited 21 (the type roles, docs/plans/2026-12-03-glass-language-design.md section 10). */
    { id: 'make', role: 'button', name: 'MAKE AN INVITE', origin: 'invites-count', originEdge: 'bottom', box: 'position', type: false, buildShift: { y: 3.3 } },
  ],
  also: [
    {
      /*
       * The card info as a sheet (the Vending Machine's About Whoops!, at 390 by 844): the dialog frame is the sheet, so the board's screen is found as the dialog, and
       * its parts are measured from its own corner. The board's face sits between the title and the price and so does the build's (the frame's bar holds the eyebrow and the
       * title; the face, the price and the rules follow it). The eyebrow says the kind where the board draws the alignment (board 34's departure), and the board's
       * price says "more on a long post" where the build says "more to play on a long post" (the plan's copy). The board's face is a 170px stand-in where the build draws
       * the Postcard at the sheet's 276px: the face is held by its center and its y, and what follows it stands its 168px of extra height and the glow's gaps lower; the sheet's corner is 8px
       * in from the window's edge, so the board's centered face stands 8px left of center in the build; the frame's kicker stands 30px above the board's eyebrow.
       */
      name: 'The card info, as a sheet',
      build: { moment: '07-vending' },
      press: [{ role: 'button', name: 'About Whoops!' }],
      landmarks: [
        { id: 'sheet', role: 'figure', name: 'Card info, as a sheet', buildRole: 'dialog', buildName: 'Whoops!', type: false, box: 'none' },
        at('eyebrow', 'text', 'SLOT A2 · SALTY', { y: -30 + SHEET_LOWER + KICKER_AT_CLOSE }, { within: 'sheet', origin: 'sheet', buildName: 'Slot E1 · Move' }),
        at('title', 'heading', 'WHOOPS!', { y: 14 + SHEET_LOWER + TITLE_UNDER_KICKER }, { within: 'sheet', origin: 'sheet' }),
        at('face', 'figure', 'Whoops!, Salty, Cast, Common', { x: -8, y: 32 + SHEET_LOWER + TITLE_UNDER_KICKER }, { within: 'sheet', origin: 'sheet', buildRole: 'article', buildName: 'Whoops!, Salty, Move, common postcard', box: 'center' }),
        at('price', 'text', '1.00 to buy · more on a long post', { y: 209 + SHEET_LOWER + TITLE_UNDER_KICKER }, { within: 'sheet', origin: 'sheet', buildName: '0.50 to buy · more to play on a long post' }),
      ],
    },
    {
      name: 'The HUD past its cap',
      build: { story: 'boards-00-hud-past-the-cap--past-the-cap-phone' },
      landmarks: [
        /* The board's screen stands at x = 840 on its page and the build's HUD is its own height: only its parts are compared, from its corner. */
        { id: 'hud', role: 'region', name: 'Game HUD', type: false, box: 'none' },
        /* The build's phone HUD has the mask's rows above the orbs where the board draws the plate and the hand; the Aura notch stood 23px lower, and is held by board 02-phone. DEPARTURE (the phone HUD's tab, docs/plans/2026-12-12-phone-hud-tab-design.md, sections 3 "The tab" and "Past the cap"): the orbs and the figure now stand in the tab, above the HUD's own top, so the figure stands 44.5px further left and 80px higher than it did (57px above where the board draws it), and the past-the-cap line has a row of its own, the window's width and centered, so it stands 35.6px further right than the board's left-aligned line. The note is the same line and is held as it was. */
        at('figure', 'text', '6.00', { x: -44.5, y: -57 }, { within: 'hud', origin: 'hud' }),
        at('over', 'text', '+0.85 est. past the cap.', { x: 35.6, y: 23 }, { within: 'hud', origin: 'hud', buildName: '+0.85 est. past the cap' }),
        /* The board's one line is a paragraph with the figure bold in it; the build's is the note holding both (no full stop after the figure). */
        at('note', 'text', "+0.85 est. past the cap. Spend some before the settlement, or it won't fit.", { y: 23 }, { within: 'hud', origin: 'hud', buildName: "+0.85 est. past the cap Spend some before the settlement, or it won't fit." }),
      ],
    },
  ],
};

function phoneInvite(id: string, code: string, buildCode: string, state: string, buildState: string, when: string, buildWhen: string, shift: { x: number; y: number }): Landmark[] {
  const from = { origin: 'invites-count', originEdge: 'bottom', box: 'position', type: false } as const;
  return [
    { id: `${id}-code`, role: 'text', name: code, buildName: buildCode, ...from, buildShift: { y: shift.y } },
    { id: `${id}-state`, role: 'text', name: state, buildName: buildState, ...from, buildShift: shift },
    { id: `${id}-line`, role: 'text', name: when, buildName: buildWhen, ...from, buildShift: shift },
  ];
}
