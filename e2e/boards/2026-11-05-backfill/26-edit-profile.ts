/**
 * Board 26, Edit profile (docs/research/2026-11-05-backfill/26-edit-profile.html, 1440 by 1420): the fields on the left, "What everyone will see" on the
 * right, the picture chosen with a secondary button beside the two crops' frames. The build is the story `Boards/00 Edit profile`
 * (engine/ui/profile-edit/ProfileEdit.board.stories.tsx), the board's title and signature typed by the manifest as a player types them.
 *
 * Every part is compared from the title's own top-left corner (`origin`), so the head's height (below) is never compared; what stands under it
 * is held at the shift the first run measured (`UNDER`).
 *
 * Departures by decision:
 *  - The page head is the `display` role's 112px, as the board's is, with the lead under it and the glass's 32px under the head (the spacing scale, docs/plans/2026-12-03-glass-language-design.md section 10), so what is
 *    under it stands lower by `UNDER`. The lead's color is the page head's, the quieter text (`type: false`).
 *  - A field's label is the lead's 24px at 1.5px (characters.css, the same on boards 23 to 26); the glass's body-size section label is the quieter text where the board
 *    draws 22px in the full text. Both are compared by their words and place.
 *  - The board's field labels are not tied to their fields, so no name finds them there (the build's are named Character, Title, Signature and Pip style): each is
 *    found as the board's nth select or textbox. A button's measure is the glass's own (48px where the board's `.btn` is 52px).
 *  - The postbit is the thread's own (engine/ui/postbit/Postbit.tsx): its avatar slot, rank and pips are the instance's, and it counts the character's own
 *    posts, so only its box and its name are compared, and the made-up post beside it holds the board's own sample line's place and not its words.
 *  - "Choose a picture" is a GlassButton whose label the board draws as a `<label>`; the two frames are drawn at the board's 120 by 160 and 72 by 72.
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';
import { TEXT_HI, withMoves, type Moves } from '../../board-moves.ts';

/** How much lower the build stands what is under the page head than the board draws it: the lead under the title and the glass's 32px under the head. */
const UNDER = { y: -4.5 } as const;

/** A part held by its place from the title's corner. */
const at = (id: string, role: string, name: string, more: Partial<Landmark> = {}): Landmark => ({ id, role, name, origin: 'title', box: 'position', buildShift: UNDER, ...more });

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/26-edit-profile',
  size: { width: 1440, height: 1420 },
  build: { story: 'boards-00-edit-profile--edit-profile' },
  press: [
    { role: 'textbox', name: 'Title', fill: 'Magenta enthusiast (classier)' },
    { role: 'textbox', name: 'Signature', fill: '[i]not the ink. never the ink.[/i]' },
  ],
  landmarks: [
    { id: 'title', role: 'heading', name: 'Edit Mrs. Hooligan', box: 'position' },
    at('lead', 'text', "What you set here is public: it shows beside Mrs. Hooligan's posts.", { type: false, box: 'none' }),
    { id: 'form', role: 'form', name: 'Profile', type: false, box: 'across' },
    at('character-label', 'text', 'CHARACTER'),
    at('title-label', 'text', 'TITLE'),
    at('title-hint', 'text', 'Under the name on every post.', { type: false }),
    at('title-count', 'text', '29 of 40', { type: false }),
    at('signature-label', 'text', 'SIGNATURE', { buildShift: { y: 4 } }),
    at('signature-hint', 'text', 'BBCode, as in a post.', { type: false, buildShift: { y: 1 } }),
    at('signature-count', 'text', '34 of 500', { type: false, buildShift: { y: 1 } }),
    at('pip-label', 'text', 'PIP STYLE', { buildShift: { y: 9.5 } }),
    at('save', 'button', 'SAVE THE PROFILE', { buildName: 'Save the profile', type: false, box: 'none' }),
    at('avatar', 'heading', 'AVATAR', { type: false, box: 'none' }),
    at('avatar-none', 'text', 'No picture yet.', { type: false, box: 'none' }),
    at('choose', 'text', 'CHOOSE A PICTURE', { type: false, box: 'none' }),
    { id: 'aside', role: 'complementary', name: 'WHAT EVERYONE WILL SEE', type: false, box: 'across' },
    at('preview-head', 'text', 'WHAT EVERYONE WILL SEE', { within: 'aside', type: false, box: 'none' }),
    at('preview-name', 'text', 'Mrs. Hooligan', { within: 'aside', type: false, box: 'none' }),
    at('preview-note', 'text', 'The preview follows what you type. Nothing changes on the board until you save.', { within: 'aside', type: false, box: 'none' }),
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 9; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The page's top padding is the l step (24px for 27px): the title stands 3px higher.
 *  - Each field stands lower by the steps above it: the form's gap is the xl step (32px for 30px), a label's leading the `snug` step (1.2 for 1.1: 2.4px at 24px), the textarea's padding the s and m
 *    steps and its leading `open` (1.5 for 1.4): the title's count and hint 10.8px lower, the signature's label 12.8px, its hint and count 17.2px, the pip style's label 19.2px.
 */
const SCALES: Moves = {
  title: { y: -3 },
  'title-hint': { y: 10.8 },
  'title-count': { y: 10.8 },
  'signature-label': { y: 12.8 },
  'signature-hint': { y: 17.2 },
  'signature-count': { y: 17.2 },
  'pip-label': { y: 19.2 },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is drawn in the high text color.
 *  - The heading stands 12px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 *  - What the head holds under the title and what follows it stands between 8 and 14.41px lower than the board draws it: the slab is the board's room around the title's line (the owner's note of 2026-12-06): 20px above it, and below it the descenders' depth and 4px of air, 14px at the display size (the board's 10px is under a line of 1.0, whose descenders hang about 7px into it and leave about 3px), the room the title's ink needs (e2e/glass-layout.spec.ts holds the ink in the slab), so the head is within 2px of the board's: the title's leading (0.95 of the display size for the board's 1) takes 6px and the descenders' room gives 4px back. The landmarks differ among themselves by up to 6.41px: that is the board's spacing between them and the build's, and every one of them rises alike with the slab's height.
 */
const LOCKUP: Moves = {
  title: { y: -12, color: TEXT_HI },
  'character-label': { y: 8 },
  'title-label': { y: 14.4 },
  'title-hint': { y: 8 },
  'title-count': { y: 8 },
  'signature-label': { y: 8 },
  'signature-hint': { y: 8 },
  'signature-count': { y: 8 },
  'pip-label': { y: 8 },
};

/**
 * The strip under the bar (the Pound plan, Task 14): Edit profile is under My characters, one of two pages under the menu's Characters, so the bar is the strip's 68px taller and the page stands that much lower.
 * Every other part is held from the title's corner, so the title is the one that moves. The board was drawn before there was a Pound and is not edited.
 */
const STRIP: Moves = { title: { y: 68 } };

export default withMoves(withMoves(withMoves(manifest, SCALES), LOCKUP), STRIP);
