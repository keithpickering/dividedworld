/**
 * Board 23, New character (docs/research/2026-11-05-backfill/23-new-character.html, 1440 by 1720): a name typed, Face chosen, as the story
 * `Boards/00 New character` (engine/ui/characters/NewCharacter.board.stories.tsx) draws it and the manifest presses it. The backfill design's
 * section 5 and the plan's Task 8 list what is compared: the lead under the title, the name's count on its field's own line, the classes with
 * each card's hurt set apart, the three sections 48px from the next (the spacing scale's `2xl`, which `.kb-new-form` and `.kb-reveal` read), and the footer's one line beside Cancel
 * and Make the character.
 *
 * Departures by decision:
 *  - The board draws a "When it debuts" choice, "How loud" with Silent, Announced and Announced, with its class, and a "What everyone will see" preview; the build has
 *    none of them (a new character is on the board at once and nobody is told, 0436), so they are not compared, and the footer's one line is the build's words.
 *  - No pronouns are checked until the player says (docs/plans/2026-12-30-multiple-pronouns-plan.md, Task 3), so it/its is pressed: the sentences here are written with it.
 *  - The page head (engine/ui/glass/PageHead.tsx) is the `display` role's 112px, as the board's is, and it leaves 32px under the lead
 *    (the glass polish, design section 2; the spacing scale, docs/plans/2026-12-03-glass-language-design.md section 10), so everything under it is
 *    compared by its place from the form's own corner (`origin`), which the head's height does not move.
 *  - On the phone the roster pages' title is the `display` role's 64px (it was 40px: every page's title is one role, docs/plans/2026-12-03-glass-language-design.md section 10), so
 *    "Edit Mrs. Hooligan" and "Your characters" take two lines, and what stands under a title stands about 90px lower than it did.
 *  - The class cards are the carousel's, 216px wide at the board's 14px gap (the Technician design, section 3), where the board draws them 236px
 *    wide and 33px apart so that all five fill the row, with the count and the arrows drawn. The build has a sixth, the Tweener (the Tweener
 *    plan's Task 6), which the board does not draw; six cards of 216px do not fit 1312px, so the build's row overflows and draws its count and
 *    arrows, which the board does not (the arrows are held on the Turn board, and by the layout check's cut-control refusal). The cards are
 *    therefore compared by their names' words and not by place, and the marks and the words by their type alone.
 *  - New character's surface draws no class's large text (engine/ui/glass/apply.ts `classLargeText`), so a class's name stands in the glass's text with
 *    the class's color on its card's edge and marks, where the board draws the name in the class's color; and the card's words are the body's 21px
 *    (600) where the board draws 20px (500). So the cards' names and hurts are compared by their words and not by their type.
 *  - Field labels are the lead's 24px at 1.5px (the character forms' boards, 23 to 26, all set them so), and section labels (the legends, "What
 *    everyone will see") the glass's body-size label in its quieter text where the board draws 22px in the full text, so those are compared by
 *    their words and place.
 *  - A button's measure is the glass's own (48px of the body's size, parts.test.tsx), where the board's `.btn` is 52px, so Cancel and Make the
 *    character are compared by their words' type and place, and their size not at all.
 *  - The glass sets its labels, hints and counts at the type scale (the glass polish, design section 7), so the board's 19px count and hint are
 *    the build's label size, and the lines under a section's label stand a few px apart from the board's: `buildShift`, from what the first run measured.
 *  - The Face's hurt says when stolen thunder is not charged (docs/plans/2026-11-18-face-thunder-design.md, section 3), which the board,
 *    drawn before that rule, does not: `buildName` holds the build's sentence.
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';
import { TEXT_HI, withMoves, type Moves, themedBack } from '../../board-moves.ts';

/** A part held by its place from the form's top-left corner and its type. */
const at = (id: string, role: string, name: string, more: Partial<Landmark> = {}): Landmark => ({ id, role, name, within: 'form', origin: 'form', box: 'position', ...more });

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/23-new-character',
  size: { width: 1440, height: 1720 },
  build: { story: 'boards-00-new-character--new-character-form' },
  press: [
    { role: 'textbox', name: 'Name', fill: 'Waiting Wanda' },
    { role: 'radio', name: 'Face' },
    { role: 'checkbox', name: 'it/its' },
  ],
  landmarks: [
    { id: 'menu', role: 'navigation', name: 'Menu', type: false },
    themedBack({ id: 'menu-back', role: 'link', name: 'ESC BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', box: 'height' }),
    { id: 'title', role: 'heading', name: 'New character', box: 'position' },
    { id: 'lead', role: 'text', name: 'This page is out of character and only you can see it. Nobody else can tell who plays a character.', buildName: 'This page is out of character, and no other player can see it. No other player can tell who plays a character.', box: 'none', type: false },
    { id: 'form', role: 'form', name: 'New character', type: false, box: 'across' },

    at('name-label', 'text', 'NAME'),
    at('name-hint', 'text', 'Letters, marks, digits and single spaces. Names are unique, look-alikes included.', { type: false }),
    at('name-count', 'text', '13 of 40', { type: false }),

    at('classes', 'radiogroup', 'Class', { buildRole: 'group', type: false, box: 'none' }),
    at('face', 'text', 'Face', { within: 'classes', box: 'none', type: false }),
    at('heel', 'text', 'Heel', { within: 'classes', box: 'none', type: false }),
    at('jabroni', 'text', 'Jabroni', { within: 'classes', box: 'none', type: false }),
    at('technician', 'text', 'Technician', { within: 'classes', box: 'none', type: false }),
    at('lurker', 'text', 'Lurker', { within: 'classes', box: 'none', type: false }),
    at('face-hurt', 'text', 'Hurt by bored reactions, and by a card that outdraws the post it was played on.', { buildName: 'Hurt by bored reactions, and by stealing a non-Salty post\'s thunder.', within: 'classes', box: 'none', type: false }),
    at('note', 'text', 'Only you will know its class, unless you choose to reveal it.', { buildName: 'No other player will know its class, unless you choose to reveal it.', type: false, origin: 'classes', originEdge: 'bottom', buildShift: { y: 0 } }),

    at('foot-line', 'text', 'Waiting Wanda is on the board as soon as you make it, and The System announces it. Its class stays yours alone.', { buildName: 'Waiting Wanda is on the board as soon as you make it. Nobody is told, and its first post is its entrance. Its class stays hidden from every other player.', box: 'none' }),
    at('cancel', 'button', 'CANCEL', { buildName: 'Cancel', buildRole: 'link', type: false, box: 'none' }),
    at('make', 'button', 'MAKE THE CHARACTER', { buildName: 'Make the character', type: false, box: 'none' }),
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 9; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The page's top padding is the l step (24px for 27px): the title stands 3px higher.
 *  - On the phone, the class cards' legend is tracked at the `wide` step (0.15em, 2.55px at 17px, for 3px) and its count at the `label` step (1.8px for 2px): the count stands 11.4px further right
 *    of the legend's left edge, the legend being that much narrower.
 *  - On the phone's Edit profile, the pronoun cards are the `body` role's 17px (they stood at 21px: the rule that gave them 17 reached only New character, so the choices are narrower in em), two across
 *    where one stood, and the Save button 103px higher. The fields above it stand lower by three steps (the sizes measured on this story before and after, element by element): each field's label is a
 *    24px line for 22px (the `snug` leading: +2px), the gap between a label and its control is the s step, 12px for 10px (+2px), and the gap between the fields is the xl step, 32px for 30px (+2px).
 *    So Title's count, under the character's field (label +2, gap +2), the fields' gap (+2) and Title's own field (+2, +2), stands 10px lower; Signature's label, one more gap (+2), 12px lower;
 *    Signature's count, under its own field's label (+2) and gap (+2), 16px lower (measured raw: 10.0, 12.0 and 16.0).
 */
const SCALES: Moves = {
  title: { y: -3 },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is drawn in the high text color.
 *  - The heading stands 12px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 */
const LOCKUP: Moves = {
  title: { y: -12, color: TEXT_HI },
};

/**
 * The strip under the bar (the Pound plan, Task 14): New character and Edit profile are under My characters, one of two pages under the menu's Characters, so the bar holds the strip as the Market's pages do
 * and everything on the page stands lower by its height (68px at the boards' width, 72px on the phone, whose Edit profile and My characters are held from the menu's corner). The board was drawn before
 * there was a Pound and is not edited.
 */
const STRIP: Moves = { menu: { height: 68 }, title: { y: 68 } };
const PHONE_STRIP: Moves = { title: { y: 72 }, lead: { y: 72 } };
const PHONE_STRIP_EDIT_PROFILE: Moves = { ...PHONE_STRIP, 'title-label': { y: 72 }, 'title-count': { y: 72 }, 'signature-label': { y: 72 }, 'signature-count': { y: 72 }, save: { y: 72 } };
const PHONE_STRIP_MY_CHARACTERS: Moves = { ...PHONE_STRIP, count: { y: 72 } };

export default withMoves(withMoves(withMoves(manifest, SCALES), LOCKUP), STRIP);

/*
 * Board 27, the characters on a phone (docs/research/2026-11-05-backfill/27-characters-phone.html): four phone screens at 390 by 844 side by side on one
 * page, New character's class carousel, the Debut dialog as a sheet (gone: a character is on the board when it is made), Edit profile, and My characters' title with its count on its own line. A phone
 * board has one parent and is compared at 390 by 844 (e2e/boards.spec.ts), so this export is the whole board: New character is its own side, and the
 * other three are further sides (the Debut sheet, the second, is gone, so the build compares two of them) (`also`), each its own story against the same page. The board page is opened at 390 wide with its four screens at
 * x = 20, 430, 840 and 1250; each landmark of a screen is found as that screen's nth (`nth`, where the build has one of each) and measured from a
 * landmark of that screen (`origin`), so a screen's place on the page is never compared. This is the manner of board 18's, as Task 6 held it.
 *
 * What the phone board draws that the build does not follow, by decision:
 *  - The board is drawn in the desktop's sizes; the build sets a phone in the glass's phone tokens (engine/ui/glass/tokens.css), so no type on this board is
 *    compared (`type: false`), and a part is compared by its place, x and y, at the shift the first run measured (`buildShift`).
 *  - The first screen is the page scrolled to its classes, with no head and no name field above them; the build's page starts at the top, so its parts are
 *    held from the CLASS label (`origin`), not from the menu. The board draws the class row as one card of 300px with the next peeking under the
 *    fade and "1 OF 5"; the build's carousel says "1–1 of 6" or "1–2 of 6" for the cards it shows whole, so the count is held by its place.
 *  - Edit profile on the board is the head, the lead, Title, Signature and the save button; the build adds the character's select above Title, and the pip style,
 *    the avatar and the preview under the save, so Title and what follows stand lower by the select's height.
 *  - The build's New character and Edit profile each carry the pronoun picker (the pronouns plan, docs/plans/2026-11-07-pronouns-plan.md), which the board
 *    predates: on New character it stands under the class note, where the board's When it debuts and Drop now stood (gone: a character is on the board when it is made);
 *    on Edit profile it stands above the save, which stands 472.5px lower.
 *  - The Face's hurt says when stolen thunder is not charged (docs/plans/2026-11-18-face-thunder-design.md, section 3), a longer sentence than the board's, which wraps
 *    onto more lines in the phone's narrow card, and a line count that also moves with how a browser breaks it. The class note and what is held from it stand lower
 *    by those lines, so the note is held from the bottom of the Face's hurt (`origin`, `originEdge: 'bottom'`) and not from the CLASS label, and `face-hurt` holds the
 *    build's sentence in `buildName`.
 *  - The class carousel's row is as tall as its tallest card, and the cards' words differ in length: the Tweener's description (the Tweener plan, and longer again
 *    with the debate rule) makes its card the tallest, 382.5px where the Face's is 359px, so the Face's hurt does not move while the note under the row stands
 *    23.5px lower, and a longer line in any class's words would move it again. So the note is held from the bottom of the row, which the tallest class card sets,
 *    and not from the bottom of the Face's hurt. The board draws one card with no landmark of its own, whose bottom is its hurt's bottom and the card's
 *    padding; the build's row is the Class group (the carousel's fieldset). `row` is therefore found by the board's hurt and the build's Class group, and the
 *    note's `buildShift` (20px across, -20px down) is the card's padding and gap that the board's hurt does not include, measured from the first run.
 *  - My characters' count stands on its own line under the title: the board's "3 OF 6" is the build's "(3 of 6)", its box a line of its own that is not broken.
 */
const PHONE = '2026-11-05-backfill/27-characters-phone';

/** The menu bar of the screen that is the board page's `nth` (the sheet has none), and Back in it, as the phone's bar draws them. */
const bar = (nth: number): Landmark[] => [
  { id: 'menu', role: 'navigation', name: 'Menu', nth, buildNth: 0, type: false, box: 'none' },
  { id: 'menu-back', role: 'link', name: '‹ BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', origin: 'menu', box: 'height', type: false },
];

/** A part held by its place from its screen's origin landmark, by the shift the phone's type and the build's fuller screen make. */
const held = (origin: string, id: string, role: string, name: string, shift: { x?: number; y?: number } = {}, more: Partial<Landmark> = {}): Landmark => ({
  id, role, name, origin, box: 'position', type: false, buildShift: shift, ...more,
});

const PHONE_SCALES: Moves = {
  count: { x: 11.4 },
};

const PHONE_SCALES_EDIT_PROFILE: Moves = {
  'title-count': { y: 10 },
  'signature-label': { y: 12 },
  'signature-count': { y: 16 },
  save: { y: -103 },
};

const phoneDrawn: BoardManifest = withMoves({
  board: PHONE,
  size: { width: 390, height: 844 },
  build: { story: 'boards-00-new-character--new-character-phone' },
  press: [{ role: 'radio', name: 'Face' }, { role: 'checkbox', name: 'it/its' }],
  landmarks: [
    { id: 'class-label', role: 'text', name: 'CLASS', type: false, box: 'none' },
    held('class-label', 'count', 'text', '1 OF 5', { x: -20 }, { buildName: '1–1 of 6' }),
    { id: 'face-hurt', role: 'text', name: 'Hurt by bored reactions, and by a card that outdraws the post it was played on.', buildName: 'Hurt by bored reactions, and by stealing a non-Salty post\'s thunder.', type: false, box: 'none' },
    { id: 'row', role: 'text', name: 'Hurt by bored reactions, and by a card that outdraws the post it was played on.', buildRole: 'group', buildName: 'Class', type: false, box: 'none' },
    held('class-label', 'note', 'text', 'Only you will know its class, unless you choose to reveal it.', { x: 20, y: -20 }, { buildName: 'No other player will know its class, unless you choose to reveal it.', origin: 'row', originEdge: 'bottom' }),
  ],
  also: [
    {
      name: 'Edit profile',
      build: { story: 'boards-00-edit-profile--edit-profile-phone' },
      press: [
        { role: 'textbox', name: 'Title', fill: 'Magenta enthusiast (classier)' },
        { role: 'textbox', name: 'Signature', fill: '[i]not the ink. never the ink.[/i]' },
      ],
      landmarks: [
        ...bar(1),
        held('menu', 'title', 'heading', 'EDIT MRS. HOOLIGAN', { y: 51 }, { buildName: 'Edit Mrs. Hooligan' }),
        held('menu', 'lead', 'text', "What you set here is public: it shows beside Mrs. Hooligan's posts.", { y: 45 }),
        held('menu', 'title-label', 'text', 'TITLE', { y: 166 }),
        held('menu', 'title-count', 'text', '29 of 40', { y: 161.6 }),
        held('menu', 'signature-label', 'text', 'SIGNATURE', { y: 176.1 }),
        held('menu', 'signature-count', 'text', '34 of 500', { y: 192.7 }),
        held('menu', 'save', 'button', 'SAVE THE PROFILE', { y: 784 }, { buildName: 'Save the profile' }),
      ],
    },
    {
      name: 'My characters',
      build: { story: 'boards-00-characters--characters-phone' },
      landmarks: [
        ...bar(2),
        held('menu', 'title', 'heading', 'YOUR CHARACTERS', { y: 51 }, { buildName: 'Your characters (3 of 6)' }),
        held('menu', 'count', 'text', '3 OF 6', { y: 51 }, { buildName: '(3 of 6)' }),
        held('menu', 'lead', 'text', 'This page is out of character and only you can see it. Classes are shown here and nowhere else unless you reveal them.', { y: 35 }, { buildName: 'This page is out of character, and no other player can see it. Classes are shown here and nowhere else unless you reveal them.' }),
      ],
    },
  ],
}, PHONE_SCALES, { 'Edit profile': PHONE_SCALES_EDIT_PROFILE });

/**
 * The title lockup on the phone (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the title leans on a slab that spans the width and holds its line in the board's room, 20px above it and 10px below it (the owner's note of 2026-12-06)
 * (the phone's title is capped at 17vw, and wraps where the words are long), so what follows the head stands higher than the board draws it. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is
 * added to the shift a landmark already has (e2e/board-moves.ts).
 * The heading stands 5px lower than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way higher.
 */
const PHONE_LOCKUP_EDIT_PROFILE: Moves = {
  title: { y: 5 },
  lead: { y: 7 },
  'title-label': { y: 13 },
  'title-count': { y: 7 },
  'signature-label': { y: 7 },
  'signature-count': { y: 7 },
  save: { y: 6.97 },
};

const PHONE_LOCKUP_MY_CHARACTERS: Moves = {
  title: { y: 5 },
  count: { y: 11 },
  lead: { y: 6 },
};

export const phone: BoardManifest = withMoves(withMoves(phoneDrawn, {}, {'Edit profile': PHONE_LOCKUP_EDIT_PROFILE, 'My characters': PHONE_LOCKUP_MY_CHARACTERS}), {}, {'Edit profile': PHONE_STRIP_EDIT_PROFILE, 'My characters': PHONE_STRIP_MY_CHARACTERS});
