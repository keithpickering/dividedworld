/**
 * Board 14, Sign in (docs/research/2026-11-05-backfill/14-sign-in.html, 1440 by 1000): signed out, as the story
 * `Boards/00 Sign in` (engine/ui/account/SignIn.board.stories.tsx) draws it. The backfill design's section 2 and the plan's Task 6 list what is
 * compared: the menu bar, the heading, the form in its 680px column (the lead, the field, Send a code), and the aside in the right column
 * ("New here?" with Register as a secondary button, "Stuck?" with Reach a person).
 *
 * Departures by the glass polish (docs/plans/2026-11-04-glass-polish-design.md, section 2), as boards 11 and 02-alerts hold them: the page head
 * (engine/ui/glass/PageHead.tsx) leaves 36px under the title where the board leaves 66, so everything under the title stands 40px higher than the
 * board draws it (`UP`); and the buttons are GlassButtons, 48px tall where the board's are 54 (so what follows a button stands 6px higher still),
 * at the glass's own width, so a button is compared by its y and height and its type, not its width. Back, in a bar that holds it alone, is the
 * glass's own width, so it is compared by its y and height too.
 *
 * Register's second check, "I've read and agree to the code of conduct" (the conduct plan, Task 5), is a row the board does not draw, and the build has no
 * note under the 18+ check where the board draws one: Send a code is moved for the two, on the desktop (15-register.ts) and on the phone (the
 * Register screen of board 18, below).
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';
import { TEXT_HI, withMoves, type Moves, themedBack, NEON_INK } from '../../board-moves.ts';

/** Under the title, the page head's 36px where the board draws 66. */
const UP = { y: -40 } as const;
/** A GlassButton, 48px where the board's `.btn` is 54. */
const BUTTON = { y: -40, height: -6 } as const;
/** What follows a button in the aside: the button's 6px shorter again. */
const AFTER = { y: -46 } as const;

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/14-sign-in',
  size: { width: 1440, height: 1000 },
  build: { story: 'boards-00-sign-in--sign-in' },
  landmarks: [
    { id: 'menu', role: 'navigation', name: 'Menu', type: false },
    themedBack({ id: 'menu-back', role: 'link', name: 'ESC BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', box: 'height' }),
    { id: 'title', role: 'heading', name: 'Sign in' },
    { id: 'form', role: 'form', name: 'Sign in', type: false, box: 'across' },
    { id: 'lead', role: 'text', name: 'No password. We email you a code and a link; either one signs you in.', buildShift: UP },
    { id: 'email-label', role: 'text', name: 'EMAIL ADDRESS', buildShift: UP },
    { id: 'email', role: 'textbox', name: 'EMAIL ADDRESS', type: false, buildShift: UP },
    { id: 'send', role: 'button', name: 'SEND A CODE', box: 'height', buildShift: BUTTON },
    { id: 'aside', role: 'complementary', name: 'Other ways in', type: false, box: 'across' },
    { id: 'new-heading', role: 'heading', name: 'NEW HERE?', within: 'aside', buildShift: UP },
    { id: 'new-text', role: 'text', name: 'Registering takes an invite from someone who plays. The same email code signs you in after.', within: 'aside', buildShift: UP },
    { id: 'register', role: 'link', name: 'REGISTER', within: 'aside', box: 'height', buildShift: BUTTON },
    { id: 'stuck-heading', role: 'heading', name: 'STUCK?', within: 'aside', buildShift: AFTER },
    { id: 'stuck-text', role: 'text', name: 'No code arrived, or the link has expired. The admins can help.', within: 'aside', buildShift: AFTER },
    { id: 'reach', role: 'link', name: 'Reach a person', within: 'aside', buildShift: AFTER },
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 9; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The page's top padding is the l step (24px for 27px): the title stands 3px higher, and the email's label 5px (3px, and its box is taller by the `snug` leading, 1.2 for 1.1).
 *  - Reach a person's 700 is the `strong` weight (800).
 *  - The aside's column gap is the `4xl` step (96px for the board's 126px: the nearest step breaks nothing, so no sum of steps keeps the 30px): the aside and all it holds stand 30px nearer the form.
 */
const SCALES: Moves = {
  title: { y: -3 },
  'email-label': { y: -5 },
  reach: { x: -30, weight: 800 },
  aside: { x: -30 },
  'new-heading': { x: -30 },
  'new-text': { x: -30 },
  'stuck-heading': { x: -30 },
  'stuck-text': { x: -30 },
};

/** What a primary button at rest is drawn in: the dark ink on the tone's flat fill (docs/plans/2026-12-12-glass-flat-controls-design.md, section 3; e2e/board-moves.ts's NEON_INK). */
const INK: Moves = {
  'send': { color: NEON_INK },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is 19.6px wider (the lean's reach over its height); it is 5.6px shorter (the display role's 0.95 leading for the board's 1); it is drawn in the high text color.
 *  - The heading stands 12px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 *  - What the head holds under the title and what follows it stands between 3px higher and 3.81px lower than the board draws it: the slab is the board's room around the title's line (the owner's note of 2026-12-06): 20px above it, and below it the descenders' depth and 4px of air, 14px at the display size (the board's 10px is under a line of 1.0, whose descenders hang about 7px into it and leave about 3px), the room the title's ink needs (e2e/glass-layout.spec.ts holds the ink in the slab), so the head is within 2px of the board's: the title's leading (0.95 of the display size for the board's 1) takes 6px and the descenders' room gives 4px back. The landmarks differ among themselves by up to 6.81px: that is the board's spacing between them and the build's, and every one of them rises alike with the slab's height.
 */
const LOCKUP: Moves = {
  title: { y: -12, width: 19.53, height: -6, color: TEXT_HI },
  lead: { y: -3 },
  'email-label': { y: 0 },
  email: { y: -0.59 },
  send: { y: -2.59 },
  'new-heading': { y: -3 },
  'new-text': { y: 1.41 },
  register: { y: -0.59 },
  'stuck-heading': { y: -0.59 },
  'stuck-text': { y: 3.81 },
  reach: { y: 3.81 },
};

export default withMoves(withMoves(withMoves(manifest, SCALES), INK), LOCKUP);

/*
 * Board 18, the door on a phone (docs/research/2026-11-05-backfill/18-door-phone.html): four phone screens at 390 by 844 side by side on one page,
 * Sign in, Register, Reach a person and the front door's HUD. A phone board has one parent and is compared at 390 by 844 (e2e/boards.spec.ts), so
 * this export is the whole board: Sign in is its own side, and the other three are further sides (`also`), each its own story against the same page.
 * The board page is opened at 390 wide, with its four screens at x = 20, 430, 840 and 1250; each landmark of a screen is found as that screen's
 * nth (`nth`, where the build has one of each) and measured from that screen's menu bar (or, for the HUD, from its own corner: `origin`), so a
 * screen's place on the page is never compared.
 *
 * What the phone board draws that the build does not follow, by decision:
 *  - The board is drawn in the desktop's sizes (buttons and the Sign in 21px, labels 24px, the lead 20px, the HUD's prompt 28px); the build sets a phone
 *    in the glass's phone tokens (17px, 20px and 20px, the HUD's prompt 20px: engine/ui/glass/tokens.css), which the glass polish (design section 7)
 *    and the owner's phone sizes fixed. So no type on this board is compared (`type: false`), and a part's box is compared by its place, its x and y,
 *    with the shift the smaller type and the build's fuller words make (`buildShift`, in px, from what the first run measured).
 *  - The board's words are shorter on the phone (Register's aside is the one sentence "Registering takes an invite from someone who plays."; the
 *    invite note is "Your invite link filled this in."), and its Register screen has no "Stuck?" and no Reach a person, only a "Sign in" link
 *    under the form. The build says the 1440 board's words on both and gives Register the same aside, so the parts it adds stand lower than the
 *    board's: the aside's Reach a person link is 138px lower, the check and Send a code on Register 80 and 120.
 *  - The board's Reach a person labels are `div`s, not headings, and its Sign in field's label is not tied to the field, so a label is found by its
 *    words and the field is not found by its name.
 * What is held: that each screen's parts are there, in the board's order, in the board's column (x and the 358px width, `across`), at the shifts above.
 */
const PHONE = '2026-11-05-backfill/18-door-phone';

/** The menu bar of the screen that is the board page's `nth` (the front door has none), and Back in it, as the phone's bar draws them. */
const bar = (nth: number): Landmark[] => [
  { id: 'menu', role: 'navigation', name: 'Menu', nth, buildNth: 0, type: false, box: 'size' },
  { id: 'menu-back', role: 'link', name: '‹ BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', origin: 'menu', box: 'height', type: false },
];

/** A part held by its place, x and y, measured from its screen's origin, shifted by what the phone's type and the build's words make. */
const at = (id: string, role: string, name: string, shift: { x?: number; y?: number } = {}, more: Partial<Landmark> = {}): Landmark => ({
  id, role, name, origin: 'menu', box: 'position', type: false, buildShift: shift, ...more,
});

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - Reach a person's address on the phone is the `lead` role at the `strong` weight (800), its words 3.6px wider.
 */
const SCALES_REACH_A_PERSON: Moves = {
  email: { width: 3.6 },
};

const phoneDrawn: BoardManifest = withMoves({
  board: PHONE,
  size: { width: 390, height: 844 },
  build: { story: 'boards-00-sign-in--sign-in-phone' },
  landmarks: [
    ...bar(0),
    at('title', 'heading', 'Sign in'),
    at('lead', 'text', 'No password. We email you a code and a link; either one signs you in.', { y: 9 }),
    at('email-label', 'text', 'EMAIL ADDRESS', { y: 0 }, { nth: 0 }),
    at('send', 'button', 'SEND A CODE', { y: -6 }, { nth: 0 }),
    at('new-heading', 'heading', 'NEW HERE?', { y: -10 }),
    at('new-text', 'text', 'Registering takes an invite from someone who plays.', { y: -14 }, { buildName: 'Registering takes an invite from someone who plays. The same email code signs you in after.' }),
    at('register', 'link', 'REGISTER', { y: -27 }),
    /* The board has no "Stuck?" block on this screen; the build's last paragraph before Reach a person stands in the board's last (Register's lead), so that Reach a person is held from where the paragraph ends. */
    at('stuck-end', 'text', 'Registering takes an invite from someone who plays.', {}, { buildName: 'No code arrived, or the link has expired. The admins can help.', box: 'none' }),
    at('reach', 'link', 'Reach a person', { y: -73 }, { nth: 0, origin: 'stuck-end', originEdge: 'bottom' }),
  ],
  also: [
    {
      name: 'Register',
      build: { story: 'boards-00-sign-in--register-phone' },
      landmarks: [
        ...bar(1),
        at('title', 'heading', 'Register'),
        at('lead', 'text', 'No password. We email you a code and a link; either one makes your account.', { y: 9 }),
        at('email-label', 'text', 'EMAIL ADDRESS', { y: 4 }, { nth: 1, buildNth: 0 }),
        at('invite-label', 'text', 'INVITE', { y: -8 }),
        /* The invite's note is one line on one machine and two on another (its words fill the 358px column), so what follows it is held from where it ends. */
        at('invite-note', 'text', 'Your invite link filled this in.', {}, { buildName: 'Registration is by invite for now. Your invite link filled this in.', box: 'none' }),
        at('ack', 'text', 'I am 18 or older.', { y: 12 }, { origin: 'invite-note', originEdge: 'bottom' }),
        at('send', 'button', 'SEND A CODE', { y: 100 }, { nth: 1, buildNth: 0, origin: 'invite-note', originEdge: 'bottom' }),
      ],
    },
    {
      name: 'Reach a person',
      build: { story: 'boards-00-reach-a-person--contact-phone' },
      landmarks: [
        ...bar(2),
        at('title', 'heading', 'Reach a person'),
        at('discord-label', 'text', 'DISCORD', { y: -45 }),
        at('discord', 'link', 'OPEN THE DISCORD', { y: -45 }),
        at('email-label', 'text', 'EMAIL', { y: -62 }),
        at('email', 'link', 'admin@example.test', { y: -62 }),
      ],
    },
    {
      name: 'The front door',
      build: { story: 'boards-00-front-door--front-door-phone' },
      landmarks: [
        /* The phone's HUD is the build's own height (171.4px) where the board draws 237, and the board's screen stands at x = 1250 on its page: only its parts are compared, from its corner. It is 1.6px shorter than it was: the pitch's two lines are the `snug` leading, 1.2 where they were 1.25 (docs/plans/2026-12-03-glass-language-design.md section 10). */
        { id: 'hud', role: 'region', name: 'Game HUD', type: false, box: 'none' },
        /* The owner's door of 2026-12-12 (docs/plans/2026-12-12-phone-hud-tab-design.md, sections 3 and 5): the six sockets stand in the tab, no "?" mark and no legend; the prompt (the `title` role's 34px) and the pitch are centered, so the prompt stands 56px further left than it did and 29px lower, under the tab and the sockets; Register and Sign in are one row, Register taking the room Sign in leaves, and the note under them, so Register stands 23.8px lower than it did, the note 15.4px lower, and Sign in 24.2px higher, on Register's row. */
        /* The prompt's words are the owner's (board 17's departures): "Who will you play?". */
        at('prompt', 'heading', 'WHO WILL YOU PLAY AS?', { x: -70, y: 29 }, { buildName: 'WHO WILL YOU PLAY?', within: 'hud', origin: 'hud' }),
        at('register', 'link', 'REGISTER WITH AN INVITE', { y: -9.8 }, { within: 'hud', origin: 'hud' }),
        at('no-invite', 'text', 'No invite? Ask someone who plays.', { y: -42.8 }, { within: 'hud', origin: 'hud' }),
        at('sign-in', 'link', 'SIGN IN', { x: 15, y: -77.8 }, { within: 'hud', origin: 'hud' }),
      ],
    },
  ],
}, {}, { 'Reach a person': SCALES_REACH_A_PERSON });

/**
 * The title lockup on the phone (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the title leans on a slab that spans the width and holds its line in the board's room, 20px above it and 10px below it (the owner's note of 2026-12-06)
 * (the phone's title is capped at 17vw, and wraps where the words are long), so what follows the head stands higher than the board draws it. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is
 * added to the shift a landmark already has (e2e/board-moves.ts).
 * The heading stands where the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3).
 */
const PHONE_LOCKUP: Moves = {
  title: { y: 0 },
  lead: { y: 6 },
  'email-label': { y: 6 },
  send: { y: 7.61 },
  'new-heading': { y: 9.61 },
  'new-text': { y: 13.22 },
  register: { y: 12.22 },
};

const PHONE_LOCKUP_REGISTER: Moves = {
  title: { y: 0 },
  lead: { y: 6 },
  'email-label': { y: 6 },
  'invite-label': { y: 7.61 },
};

const PHONE_LOCKUP_REACH_A_PERSON: Moves = {
  title: { y: 0 },
  'discord-label': { y: 9.5 },
  discord: { y: 7.11 },
  'email-label': { y: 6.11 },
  email: { y: 5.72 },
};

export const phone: BoardManifest = withMoves(phoneDrawn, PHONE_LOCKUP, {'Register': PHONE_LOCKUP_REGISTER, 'Reach a person': PHONE_LOCKUP_REACH_A_PERSON});
