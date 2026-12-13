/**
 * Board 19, Welcome (docs/research/2026-11-05-backfill/19-welcome.html, 1440 by 1720): a signed-in player with no character, as the story
 * `Boards/01 Welcome` (engine/ui/welcome/Welcome.board.stories.tsx) draws it. Compared: the menu bar, the page title, the column that says what
 * happens next, the letter's post (the persona's name, its headline as the instance writes it, Anton, on one line: the case the letter is written
 * in, not capitals), Before you start with its settings, and the two calls to action. The phone drawing of this page is board 22's.
 *
 * Departures, by the glass's own scale and frame (the glass polish, design section 7: every board size token at 1.25 times where it names one),
 * each held at what the first run measured so a shift that is wrong fails:
 *  - The letter's headline is 64px where the board draws 60 (the glass's `4rem`), and Before you start is the glass's display-m, 40px where the
 *    board draws 44; the prose is the glass's 22px body where the board draws 21, so its paragraphs run longer and the signature is 33px tall, not
 *    25, and everything under the prose stands 28px lower than the board draws it (`PROSE`). The signature's weight and color are the build's own
 *    (700 and the second text color, where the board draws 800 and the first), so its type is not compared.
 *  - The letter is the owner's new one (docs/plans/2026-11-21-gabes-voice-plan.md, Task 7), longer than the board's, and it wraps with the words, so
 *    what sits under it is measured from the bottom of the last paragraph above it (`p3`, then `p4`), never from the headline, which the
 *    paragraphs between them would move (e2e/boards-wrap.spec.ts). Its heading and paragraphs are named by `buildName`; the build has no separate
 *    signature (the sign-off "Have fun," and "Gabe" is the last paragraph, two short lines with a hard break between them, owner's call in #1146: it
 *    is 33.5px taller than the board's one-line call to action "Go make somebody." and 2px lower than it from the paragraph above, compared by
 *    its place and its height, and its words read "Have fun,Gabe" because the break holds no space), so the board's signature has no counterpart and is not compared. Measured from `p4`'s bottom, the parts
 *    under it stand 56.6px higher than before (`LETTER`) in place of 186.7px lower from the headline.
 *  - The post's top padding is 36px where the board draws 40, and the byline and the headline stand 12 and 9px higher.
 *  - The calls to action are GlassButtons, 48px tall where the board's `.btn` is 54 (the same as boards 14 to 17), at the glass's own width, so
 *    each is compared by its y and height.
 *  - The Text size note is the copy pass's shorter sentence (docs/plans/2026-11-27-copy-pass-plan.md, Task 4), named by `buildName`.
 *  - The settings' notes and the lede run the post's width where the board draws them 680px wide (compared by their places).
 *  - The Theme row is the board look's tiles (engine/ui/account/ThemePicker.tsx, the board look design's section 9: "the tiles alone" on this page) where the board
 *    draws three radios and a sentence: the sentence is not on this page (Settings › The board says it, held by board 19 of the board look), and the tile row is
 *    taller than the radios' row by the 79px every row under it stands lower (`TILES`).
 *  - Before you start has a fourth row the board does not draw, Brighter effects after Text size (docs/plans/2026-11-08-brighter-effects-design.md:
 *    the owner wanted a new player to meet the choice here), so the two calls to action under it stand lower again by that row's height (`EFFECTS`).
 *  - Before you start has two more rows the board does not draw, a Sound row for the game's sounds and one for the interface's, after Brighter effects
 *    (docs/plans/2026-11-11-laugh-track-design.md: the owner chose to offer the sound settings in the welcome step, as Brighter effects is, a new
 *    player's first meeting with the choice; Settings gains a Sound section too). Each is the skewed Off/On radios with its sentence, about 162px
 *    tall with the volume slider hidden (it shows only while On, and the default is Off), so the two calls to action stand lower again. The rows' sentences wrap with their copy, so those two are held by height only (`box: 'tall'`), the rows above them being the build's alone.
 */
import type { BoardManifest } from '../../board-match.ts';
import { TEXT_HI, withMoves, type Moves } from '../../board-moves.ts';

/** Under the letter: the owner's new letter (docs/plans/2026-11-21-gabes-voice-plan.md, Task 7) runs longer than the board's, so everything under it, measured from the sign-off's bottom, stands this much higher than the board draws it (as the run measured). */
const LETTER = -56.6;
/** Under the prose: the glass's 22px body and its longer wrapping put everything below it 28px lower than the board draws it. */
const PROSE = { y: 28 + LETTER } as const;
/** Under the theme row: the PROSE shift and the tile row's own height over the three radios' (79px as the first run measured, then 154.9px more for the second row of tiles: Minimal Green makes six, two rows of three at 1440). */
const TILES = { y: 262.1 + LETTER } as const;
/** Under the Brighter effects row: the TILES shift and that row's own height (178px, as the first run measured). */
const EFFECTS = { y: 440.1 + LETTER } as const;

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/19-welcome',
  size: { width: 1440, height: 1720 },
  build: { story: 'boards-01-welcome--welcome' },
  landmarks: [
    { id: 'menu', role: 'navigation', name: 'Menu', type: false },
    { id: 'title', role: 'heading', name: 'WELCOME' },
    { id: 'rail', role: 'complementary', name: 'What happens next', type: false, box: 'across' },
    /* The page head leaves 32px under its title where it left 36 (the spacing scale, docs/plans/2026-12-03-glass-language-design.md section 10), so the lede stands 9px higher than the board's. */
    { id: 'rail-lede', role: 'text', name: 'You\'re in. One letter, three settings, then your first character.', buildSize: 21, buildShift: { y: -9 } },
    { id: 'by', role: 'text', name: 'GABE', nth: 0, box: 'position', buildShift: { y: -16 } },
    { id: 'headline', role: 'heading', name: 'After nine years of development', buildName: 'Hi. I\'m Gabe.', buildSize: 64, box: 'position', buildShift: { y: -13 } },
    { id: 'p1', role: 'text', name: '...hopefully it would have been worth the wait.', buildName: 'You might know me as the creator of Minus World, a forum and a fighting game all-in-one. Recently, I made the decision to strip the RAM from Minus World\'s servers and sell it to Sam Altman to pay for another yacht for myself. As a result, Minus World had to be shut down. Its denizens were left stranded with nowhere to go, like sad, wandering hobos. Hobos without yachts.', box: 'position', buildSize: 22, origin: 'headline', originEdge: 'bottom' },
    { id: 'p3', role: 'text', name: 'Everything anyone does here is public. Who\'s doing it isn\'t. Work it out, or don\'t.', buildName: 'I can\'t lie to you. Prioritizing this project meant that several in-development games nearing completion, most notably Half-Life: Nuts & Bolts, had to be shelved, likely permanently. These games\' assets will be repurposed as purchasable cosmetics, so they will live on in our hats. Uh, I mean hearts.', box: 'none', type: false, origin: 'headline', originEdge: 'bottom' },
    { id: 'p4', role: 'text', name: 'Go make somebody.', buildName: 'Have fun,Gabe', type: false, buildSize: 22, buildShift: { y: 2, height: 33.5 }, origin: 'p3', originEdge: 'bottom' },
    { id: 'start', role: 'heading', name: 'BEFORE YOU START', buildSize: 40, buildShift: { y: 32 + LETTER }, origin: 'p4', originEdge: 'bottom' },
    { id: 'start-lede', role: 'text', name: 'How the board and the glass look and move. None of it changes how the game plays.', box: 'position', buildShift: PROSE, origin: 'p4', originEdge: 'bottom' },
    { id: 'theme', role: 'heading', name: 'THEME', box: 'position', buildShift: PROSE, origin: 'p4', originEdge: 'bottom' },
    { id: 'motion', role: 'heading', name: 'MOTION', box: 'position', buildShift: TILES, origin: 'p4', originEdge: 'bottom' },
    { id: 'motion-note', role: 'text', name: 'Off stops every animation. A card\'s effect still happens: Stick Around still snaps you back, only instantly. Smooth and Snappy are two speeds of the same animations.', box: 'position', buildShift: TILES, origin: 'p4', originEdge: 'bottom' },
    { id: 'size', role: 'heading', name: 'TEXT SIZE', box: 'position', buildShift: TILES, origin: 'p4', originEdge: 'bottom' },
    { id: 'size-note', role: 'text', name: 'Applies to the board and the glass together. Past 150% the glass folds into one column, and nothing is cut off.', buildName: 'Applies to the board and the glass together, and nothing is cut off at any size.', box: 'position', buildShift: TILES, origin: 'p4', originEdge: 'bottom' },
    { id: 'make', role: 'link', name: 'MAKE YOUR FIRST CHARACTER', box: 'tall', buildShift: { height: -6 }, origin: 'p4', originEdge: 'bottom' },
    { id: 'read', role: 'link', name: 'READ THE STRATEGY GUIDE FIRST', box: 'tall', buildShift: { height: -6 }, origin: 'p4', originEdge: 'bottom' },
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 9; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The theme tiles above the Motion and Text size rows are taller by the steps their rules take (measured element by element on this story before and after): a tile's three parts stand the xs step
 *    apart, 8px for 6px (+4px over its two gaps), and its note is a 24px line for 22px (the `open` leading, +2px), so each of the two rows of tiles is 6px taller, 12px in all.
 *  - The letter's headline is the `headline` role, 52px for the board's 64px (design section 17), 13.3px shorter; its box is 12px narrower and stands 8px further right: the grid's column gap is the 2xl step (48px for 44px, 4px)
 *    and the letter's side padding the 2xl step (48px for 44px, 4px each side). The letter's margin above (the l step, 24px for 20px, +4px) and its top padding (the xl step, 32px for 36px, -4px) cancel, so the byline stays
 *    and the headline's margin above, the l step (24px for 26px), puts it and the paragraphs 2px higher. The byline stands 6px further right: those 8px less 2px, its gap to the picture being the m step (16px for 18px).
 *    Before you start and its lede are 12px narrower by the same gap and padding.
 *    The Before you start rule and its title stand 8px lower and the rows under it 6px lower by the steps they take (the xl step of padding, 32px for 30px, and the 2xl step of margin, 48px for 42px).
 *  - The glass screens plan's Task 4 moves the rows of choices onto the glass's `Choice` (a fieldset whose legend is the row's label, a tab's face for each choice): Motion's sentence stands 10px nearer the tiles, Text size and its sentence 10px and 16px (the faces stand a step
 *    closer to the label than the skewed segments did), so the three moves above are those less that, and the label column is the label's ten em (240px at 24px, 170px on the board; a legend squeezed under ten of its own em is refused by the layout check), so the options column starts 66px further right and Motion's choices wrap onto a second line (60px), which moves the rows under it; on the phone, where the tiles take a step less padding, Motion and its sentence stand 30px and 34px nearer.
 *  - The rail (What happens next) is 25.7px taller, its width unchanged and only its place across compared: its lede's margin above is the l step (24px for 20px, +4px, so the lede stands 4px lower), the list's margin above the
 *    l step (24px for 26px, -2px), and its three rows' padding is the m step (16px for 14px) with the `open` leading (1.5 for 1.45, +1.05px a line): +7.2px, +8.2px and +8.2px.
 */
const SCALES: Moves = {
  motion: { y: 18 },
  'motion-note': { x: 70, y: 68, width: -16 },
  size: { y: 99.5 },
  'size-note': { x: 70, y: 93.5, width: -16 },
  rail: { height: 25.7 },
  'rail-lede': { y: 4 },
  by: { x: 6 },
  headline: { x: 8, y: -2, width: -12, height: -13.3, size: 52 },
  p1: { y: -2 },
  p4: { y: -2 },
  start: { y: 8, width: -12 },
  'start-lede': { y: 8, width: -12 },
  theme: { y: 6 },
  make: { y: 10 },
  read: { y: 10 },
};

/** What a primary button at rest is drawn in: the white of its ring and fill, where the board draws dark ink on a cyan fill (docs/plans/2026-12-12-glass-primary-button-design.md; e2e/board-moves.ts's TEXT_HI). */
const INK: Moves = {
  'make': { color: TEXT_HI },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is 19.6px wider (the lean's reach over its height); it is 5.6px shorter (the display role's 0.95 leading for the board's 1); it is drawn in the high text color.
 *  - The heading stands 15px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 *  - What the head holds under the title and what follows it stands between 4 and 4.22px higher than the board draws it: the slab is the board's room around the title's line (the owner's note of 2026-12-06): 20px above it, and below it the descenders' depth and 4px of air, 14px at the display size (the board's 10px is under a line of 1.0, whose descenders hang about 7px into it and leave about 3px), the room the title's ink needs (e2e/glass-layout.spec.ts holds the ink in the slab), so the head is within 2px of the board's: the title's leading (0.95 of the display size for the board's 1) takes 6px and the descenders' room gives 4px back.
 */
const LOCKUP: Moves = {
  title: { y: -15, width: 19.53, height: -6, color: TEXT_HI },
  'rail-lede': { y: -4 },
  by: { y: -4.22 },
  headline: { y: -4 },
};

export default withMoves(withMoves(withMoves(manifest, SCALES), INK), LOCKUP);

/*
 * Board 22, the onboarding on a phone (docs/research/2026-11-05-backfill/22-onboarding-phone.html): three phone screens at 390 by 844 side by side on
 * one page, as board 18 draws the door's: the welcome's Before you start, the guide, and the tour's second step. A phone board has one parent and is
 * compared at 390 by 844 (e2e/boards.spec.ts), so this export is the whole board: the welcome is its own side, the guide and the tour are further
 * sides (`also`), each its own story. The page is opened at 390 wide with its screens at x = 20, 430 and 840; each landmark is found as its screen's
 * nth and measured from a part of that screen (`origin`), so a screen's place on the page is never compared.
 *
 * Held by decision: the HUD (not compared here) wraps "Mrs. Hooligan" onto two lines on the phone where board 22 draws it on one (the plan's
 * "wraps or shrinks to fit before it truncates"; the phone's row cannot hold the whole name on one line beside the bell, Menu and Hand); the welcome's parts are compared from the Before you start heading (the board draws the page scrolled to it, the build from its
 * top), the options wrap one row more in the build's 326px column than the board's 358px, so the label stands 32px higher and the notes 32 and 19px
 * lower (`buildShift`, as the first run measured); the theme row is the tiles, three across (the board look's Task 16), six of them in three rows of two with Divided World's six themes (Task 17, and Minimal Green, docs/plans/2026-11-23-minimal-green-plan.md; two rows of three at 1440, the phone's 323px row holding two at a time), so its sentence
 * is not on this page and Motion and its sentence stand about 183px and 186px lower than the board draws them (Text size is measured from the sentence); the guide is compared from its top (the build is one long article, the board draws Classes alone);
 * and the tour's tip, whose top and height follow how its longer words wrap (docked by its bottom, so it is compared across only, and its Got it button by its place), is the owner's new Orbs tip (docs/plans/2026-11-21-gabes-voice-plan.md, Task 7), longer than the board's, with the docking above the build's own HUD, as the run measured.
 */
const PHONE = '2026-11-05-backfill/22-onboarding-phone';

/**
 * The same steps on the phone, in the glass's scales (docs/plans/2026-12-03-glass-language-design.md section 10): the phone's tiles stand in three rows, and each is 9.6px taller (its padding +2px at the top and +2px at the
 * bottom, +4px, the two gaps +4px, and the note's `open` leading, 19.2px for 17.6px, +1.6px); the Theme label above them is a 24px line for 22px (the `snug` leading, +2px). So Motion and its
 * sentence both stand 3 x 9.6 + 2 = 30.8px lower (measured raw: 30.8 and 30.8; the sentence's 34.8 was a stale figure the 8px tolerance did not catch).
 *  - Under Task 11 each stands 2px nearer the Before you start title (28.8px in the table), whose lede's margin under is the m step (16px for 18px), and the Theme label stands 2px nearer it too. The title itself stands 2.8px higher
 *    (the step the section's margin above and the page's gaps take); the title is not compared (box 'none').
 */
const PHONE_SCALES: Moves = {
  motion: { y: -1.23 },
  'motion-note': { y: -5.21 },
  theme: { y: -2 },
};

const phoneDrawn: BoardManifest = withMoves({
  board: PHONE,
  size: { width: 390, height: 844 },
  build: { story: 'boards-01-welcome--welcome-phone' },
  landmarks: [
    { id: 'menu', role: 'navigation', name: 'Menu', nth: 0, type: false, box: 'size' },
    { id: 'start', role: 'heading', name: 'BEFORE YOU START', buildSize: 26, box: 'none' },
    { id: 'theme', role: 'text', buildRole: 'heading', name: 'THEME', origin: 'start', box: 'position', type: false, buildShift: { y: -32 } },
    { id: 'motion', role: 'text', buildRole: 'heading', name: 'MOTION', origin: 'start', box: 'position', type: false, buildShift: { y: 182.6 } },
    /* The phone's Motion sentence is held to its own place, and TEXT SIZE is measured from its bottom edge: the build sets it at 17px and the board at 19px, and it wraps within a few percent of its column's width (boards-wrap.spec.ts). Its buildShift is the measured offset of the build's setting (17px type, shorter column, and the theme tiles' taller row in place of the theme sentence) from the board's. */
    { id: 'motion-note', role: 'text', name: 'Off stops every animation. A card\'s effect still happens: Stick Around still snaps you back, only instantly. Smooth and Snappy are two speeds of the same animations.', origin: 'start', box: 'position', type: false, buildShift: { y: 186.4 } },
    { id: 'size', role: 'text', buildRole: 'heading', name: 'TEXT SIZE', origin: 'motion-note', originEdge: 'bottom', box: 'position', type: false },
  ],
  also: [
    {
      name: 'The guide',
      build: { story: 'boards-02-guide--top-phone' },
      landmarks: [
        { id: 'menu', role: 'navigation', name: 'Menu', nth: 1, buildNth: 0, type: false, box: 'size' },
        { id: 'lede', role: 'text', name: 'How the game works, from the people who made it. The voice is Gabe\'s; every fact in it is true, and every number is today\'s.', origin: 'menu', box: 'position', type: false, buildShift: { y: 17 } },
        { id: 'contents', role: 'button', name: 'CONTENTS · CLASSES', buildName: 'Contents · Welcome letter', origin: 'lede', originEdge: 'bottom', box: 'position', type: false, buildShift: { y: 0 } },
      ],
    },
    {
      name: 'The tour, step 2',
      build: { story: 'boards-14-tips--tour-orbs-phone' },
      landmarks: [
        { id: 'tip', role: 'dialog', name: 'THESE ARE YOUR ORBS', type: false, box: 'across', buildShift: { x: -840 } },
        /*
         * The phone sheet's padding is the `m` step, 16px where it was 14 below (docs/plans/2026-12-03-glass-language-design.md section 10), and the sheet is held by its foot, so the buttons stand 2px higher.
         * Got it is a GlassButton now (the glass screens plan, Task 6), whose box is the glass control's, not the old skewed button's: its box differs from the old skewed button's by 11.8px across and 8px down (measured on this story before and after).
         */
        { id: 'got-it', role: 'button', name: 'GOT IT', type: false, box: 'position', buildShift: { x: -825.2, y: -2.2 } },
      ],
    },
  ],
}, PHONE_SCALES);

/**
 * The title lockup on the phone (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the title leans on a slab that spans the width and holds its line in the board's room, 20px above it and 10px below it (the owner's note of 2026-12-06)
 * (the phone's title is capped at 17vw, and wraps where the words are long), so what follows the head stands higher than the board draws it. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is
 * added to the shift a landmark already has (e2e/board-moves.ts).
 */
const PHONE_LOCKUP_THE_GUIDE: Moves = {
  lede: { y: 5 },
};

export const phone: BoardManifest = withMoves(phoneDrawn, {}, {'The guide': PHONE_LOCKUP_THE_GUIDE});
