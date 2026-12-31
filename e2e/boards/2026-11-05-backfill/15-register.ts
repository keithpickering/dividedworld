/**
 * Board 15, Register (docs/research/2026-11-05-backfill/15-register.html, 1440 by 1000): signed out, opened from an invite link so the invite is
 * filled in, as the story `Boards/00 Sign in`'s Register (engine/ui/account/SignIn.board.stories.tsx) draws it. What is compared is board 14's, and
 * the same departures hold (14-sign-in.ts: the page head's 40px, the GlassButtons' 48px), plus the invite field with its note, and the 18+ check
 * ("Already playing?" with Sign in in the aside).
 *
 * The check's line is set in the regular weight where the board draws 700 (the backfill design, section 2: "its line regular weight"), so its type is
 * not compared; the box and the 30px check are. The acknowledgement the board draws under it is not in the build
 * (docs/plans/2026-12-30-short-application-plan.md, Task 1), so it is not compared.
 *
 * The build's second check, "I've read and agree to the code of conduct" (the conduct plan, Task 5), is a row the board does not draw, standing where the board has the
 * 18+ check's note: Send a code stands 40.5px lower for the two (`SEND`).
 */
import type { BoardManifest } from '../../board-match.ts';
import { TEXT_HI, withMoves, type Moves, themedBack, NEON_INK } from '../../board-moves.ts';

const UP = { y: -40 } as const;
const BUTTON = { y: -40, height: -6 } as const;
const AFTER = { y: -46 } as const;
/** The BUTTON shift and the conduct check's row (the conduct plan, Task 5), which the board does not draw, less the 18+ check's note, which the build does not: Send a code stands 40.5px lower. */
const SEND = { y: -40 + 40.5, height: -6 } as const;

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/15-register',
  size: { width: 1440, height: 1000 },
  build: { story: 'boards-00-sign-in--register' },
  landmarks: [
    { id: 'menu', role: 'navigation', name: 'Menu', type: false },
    themedBack({ id: 'menu-back', role: 'link', name: 'ESC BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', box: 'height' }),
    { id: 'title', role: 'heading', name: 'Register' },
    { id: 'form', role: 'form', name: 'Register', type: false, box: 'across' },
    { id: 'lead', role: 'text', name: 'No password. We email you a code and a link; either one makes your account.', buildShift: UP },
    { id: 'email-label', role: 'text', name: 'EMAIL ADDRESS', buildShift: UP },
    { id: 'email', role: 'textbox', name: 'EMAIL ADDRESS', type: false, buildShift: UP },
    { id: 'invite-label', role: 'text', name: 'INVITE', buildShift: UP },
    { id: 'invite', role: 'textbox', name: 'INVITE', type: false, buildShift: UP },
    { id: 'invite-note', role: 'text', name: 'Registration is by invite for now. Your invite link filled this in.', buildShift: UP },
    { id: 'ack', role: 'checkbox', name: 'I am 18 or older.', type: false, buildShift: UP },
    { id: 'ack-line', role: 'text', name: 'I am 18 or older.', type: false, buildShift: UP },
    { id: 'send', role: 'button', name: 'SEND A CODE', box: 'height', buildShift: SEND },
    { id: 'aside', role: 'complementary', name: 'Other ways in', type: false, box: 'across' },
    { id: 'back-heading', role: 'heading', name: 'ALREADY PLAYING?', within: 'aside', buildShift: UP },
    { id: 'back-text', role: 'text', name: 'Sign in with the email you registered.', within: 'aside', buildShift: UP },
    { id: 'sign-in', role: 'link', name: 'SIGN IN', within: 'aside', box: 'height', buildShift: BUTTON },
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
  'back-heading': { x: -30 },
  'back-text': { x: -30 },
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
 *  - The heading is 19.7px wider (the lean's reach over its height); it is 5.6px shorter (the display role's 0.95 leading for the board's 1); it is drawn in the high text color.
 *  - The heading stands 12px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 *  - What the head holds under the title and what follows it stands between 3px higher and 3.81px lower than the board draws it: the slab is the board's room around the title's line (the owner's note of 2026-12-06): 20px above it, and below it the descenders' depth and 4px of air, 14px at the display size (the board's 10px is under a line of 1.0, whose descenders hang about 7px into it and leave about 3px), the room the title's ink needs (e2e/glass-layout.spec.ts holds the ink in the slab), so the head is within 2px of the board's: the title's leading (0.95 of the display size for the board's 1) takes 6px and the descenders' room gives 4px back. The landmarks differ among themselves by up to 6.81px: that is the board's spacing between them and the build's, and every one of them rises alike with the slab's height.
 */
const LOCKUP: Moves = {
  title: { y: -12, width: 19.7, height: -6, color: TEXT_HI },
  lead: { y: -3 },
  'email-label': { y: 0 },
  email: { y: -0.59 },
  'invite-label': { y: -2.59 },
  invite: { y: 1.81 },
  'invite-note': { y: 1.81 },
  ack: { y: 3.81 },
  'ack-line': { y: 3.81 },
  send: { y: 3.81 },
  'back-heading': { y: -3 },
  'back-text': { y: 1.41 },
  'sign-in': { y: -0.59 },
  'stuck-heading': { y: -0.59 },
  'stuck-text': { y: 3.81 },
  reach: { y: 3.81 },
};

export default withMoves(withMoves(withMoves(manifest, SCALES), INK), LOCKUP);
