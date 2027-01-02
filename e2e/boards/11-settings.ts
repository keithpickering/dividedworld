/**
 * Board 11, the Settings board (docs/research/2026-10-29-two-worlds/11-settings.html, 1440 by 1360):
 * Settings › Accessibility as the player sees it at 08:30 on Oct 30, the app at the boards fixture's
 * `11-settings` moment. The glass plan's section 7 lists what is compared, in full: the menu bar, the
 * heading, `navigation "Settings sections"`, and Accessibility's heading, its sentence, each of the
 * radiogroups Motion, Smoke, Contrast, Text size and The board with its label, its choices and its
 * sentence, and "Changes save as you make them."
 *
 * Where the build differs by a decision:
 *  - the Smoke, Contrast and Text size sentences are the copy pass's shorter ones (docs/plans/2026-11-27-copy-pass-plan.md, Task 4),
 *    named by `buildName` and compared by their place and type; Smoke's and Contrast's each run a line shorter, so the rows under them stand
 *    `SENTENCE_LINE` higher for each;
 *  - the menu bar holds all six tabs (web Task 3; the glass plan, section 3), as the board draws them
 *    now (it draws Rankings and the Vending Machine too, which the Market tab holds now), each compared in full;
 *  - the sections' navigation holds Account, Accessibility, The board and Notifications (the glass plan, section 9, choice 3; the board look's section 9):
 *    the board's Privacy and Export my data are not built;
 *  - "The board" is the radiogroup's name, as its row's label, where the board names it "Board colors";
 *    it offers Follow my device and the instance's own themes beside the board's two (section 9,
 *    choice 4), and a row of its own, Posts, follows it, where the board draws Read-outs, which is not
 *    built (web Task 11);
 *  - The board's sentence, with more than two choices, says "whichever you choose" for "either way"
 *    and "its colors" for "its two colors". (Motion's names Stick Around in the instance's own copy,
 *    `InstanceUi.copy.reducedMotionCard`, since the engine names no card, and reads as the board's.)
 *
 * Departures by the glass polish (docs/plans/2026-11-04-glass-polish-design.md, section 2): the head is a PageHead (engine/ui/glass/PageHead.tsx), which
 * leaves 36px under the title where the board leaves 66, so the sections' navigation and the page stand 40px higher than the board draws them: the
 * navigation and the heading are compared across, and what follows the heading from the heading's own corner. The row labels' column is 10px wider.
 *
 * The Board colors row (the board's, and once the build's "The board") moved to Settings › The board, between Accessibility and Notifications
 * (the board look design, section 9; board 19 of 2026-11-06-board-look holds it), so the rail holds a third tab and this page one row fewer.
 *
 * Not compared: the smoke and its calms, which are the guards' (tools/check-glass-contrast.mjs and
 * e2e/glass-text.spec.ts). "Changes save as you make them." follows the build's own rows (Posts, and the card tips'
 * row) where the board's follows Read-outs, so it is held by its words and type, not its place.
 */
import type { BoardManifest, Landmark } from '../board-match.ts';
import { NEON_TEXT, TEXT_HI, withMoves, type Moves, themedBack } from '../board-moves.ts';

/**
 * A row of choices: its label, its radiogroup, each choice's face by its words, and its sentence. The radiogroup is found by its role and name
 * and its box is not compared: in the build the row's fieldset is the radiogroup, named by its legend so that the group is named once (the
 * onboarding plan's Task 7, shared with the welcome page's Before you start), so its box is the whole row, label, choices and sentence, where
 * the board's is the choices' column alone. The label, each choice and the sentence are compared by their own boxes.
 */
/** One line of a row's sentence at the glass's body size: the copy pass's shorter Smoke and Contrast sentences each run a line shorter than the
    board's, so each row under them stands that much higher (`docs/plans/2026-11-27-copy-pass-plan.md`, Task 4). */
const SENTENCE_LINE = 31.5;

function row(id: string, label: string, group: string, choices: readonly string[], sentence: string, buildGroup?: string, buildSentence?: string, raisedBy = 0): Landmark[] {
  const shift = raisedBy ? { buildShift: { y: -raisedBy } } : {};
  return [
    /* The label's column is 10px wider in the build (240px to the board's 230), so its width is not compared. */
    { id: `${id}-label`, role: 'heading', name: label, origin: 'accessibility', box: 'position', ...shift },
    { id, role: 'radiogroup', name: group, ...(buildGroup ? { buildName: buildGroup } : {}), type: false, box: 'none' },
    ...choices.map((c): Landmark => ({ id: `${id}-${c.toLowerCase().replace(/\W+/g, '-')}`, role: 'text', name: c, within: id, origin: 'accessibility', ...shift })),
    /* A sentence the build words otherwise runs to its own length: its place and its type are compared. */
    { id: `${id}-sentence`, role: 'text', name: sentence, origin: 'accessibility', ...(buildSentence ? { buildName: buildSentence, box: 'position' as const } : {}), ...shift },
  ];
}

const manifest: BoardManifest = {
  board: '11-settings',
  size: { width: 1440, height: 1360 },
  build: { moment: '11-settings' },
  landmarks: [
    /*
     * The menu bar, Settings current, its tabs compared in full (the Vending Machine's, now the Market tab, joined the
     * bar with the cards, the glass build's Part 3).
     */
    { id: 'menu', role: 'navigation', name: 'Menu', type: false },
    themedBack({ id: 'menu-back', role: 'link', name: 'ESC BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', box: 'height' }),
    /*
     * REVISED by the alerts design (docs/plans/2026-11-02-alerts-design.md, sections 4, 6 and 7; the menu as docs/research/2026-11-02-alerts/02-alerts.html draws it):
     * the tabs are now Alerts, Market (the Vending Machine and the Trading Post), My characters, Season, My log, Guide, Updates and Settings after Back (the boards draw no Guide tab, so none is compared), and Rankings is the Season
     * tab's page. This board is a record of the earlier menu and is not edited, so the build's tabs sit further right than this board
     * draws them (the new menu sets its tabs 16px padded and spaced 1.5px, with Back 8px further left, to hold eight): Back and each tab are compared by their y and height and their type, not their x and width. The Season tab is this board's Rankings. The new menu
     * is held in full by e2e/boards/02-alerts.ts.
     */
    { id: 'menu-market', role: 'link', name: 'Market', within: 'menu', box: 'height' },
    { id: 'menu-characters', role: 'link', name: 'My characters', buildName: 'Characters', within: 'menu', box: 'height' },
    { id: 'menu-rankings', role: 'link', name: 'Rankings', buildName: 'Season', within: 'menu', box: 'height' },
    { id: 'menu-log', role: 'link', name: 'My log', within: 'menu', box: 'height' },
    { id: 'menu-settings', role: 'link', name: 'Settings', within: 'menu', box: 'height' },

    { id: 'title', role: 'heading', name: 'Settings', nth: 0 },

    /* The sections: Account and Accessibility, the board's first two, in their places. */
    { id: 'sections', role: 'navigation', name: 'Settings sections', box: 'across', type: false },
    /* The unselected tab is a `secondary` GlassButton, as every tab strip's is (the board's quiet one reads #e4def7, which fails contrast on the bare smoke): its text is the glass's #f1ecff, so its type is not compared. */
    { id: 'section-account', role: 'link', name: 'Account', within: 'sections', origin: 'sections', type: false },
    { id: 'section-accessibility', role: 'link', name: 'Accessibility', within: 'sections', origin: 'sections' },

    { id: 'accessibility', role: 'heading', name: 'Accessibility', box: 'across' },

    ...row('motion', 'Motion', 'Motion', ['Follow my device', 'Off', 'Smooth', 'Snappy'],
      'Off stops every animation. A card\'s effect still happens: Stick Around still snaps you back, only instantly. Smooth and Snappy are two speeds of the same animations.'),
    ...row('smoke', 'Smoke', 'Smoke', ['Full', 'Low', 'Off'], 'How much cloud sits behind the glass. Off leaves plain black. Text is readable at every setting.',
      undefined, 'How much cloud sits behind the glass.'),
    ...row('contrast', 'Contrast', 'Contrast', ['Standard', 'High'],
      'High puts solid black behind every line of text on the glass and lifts it all to at least 7:1. The smoke stays at the edges of the screen.',
      undefined, 'High puts solid black behind every line of text on the glass and lifts it all to at least 7:1.', SENTENCE_LINE),
    ...row('text-size', 'Text size', 'Text size', ['100%', '125%', '150%', '200%'],
      'Applies to the board and the glass together. Past 150% the glass folds into one column, and nothing is cut off.',
      undefined, 'Applies to the board and the glass together.', 2 * SENTENCE_LINE),
    /* The board's Board colors row is not here: the board look made it Settings › The board, a section of its own (the board look design's section 9), held by board 19 of that folder. */

    /* The build's Accessibility sections carry a row the board does not (Tips: its switch, Show tips again and Replay the HUD tour, the onboarding plan's Task 9), so this line stands lower than the board's: held by its words and type alone. */
    { id: 'saves', role: 'text', name: 'Changes save as you make them.', box: 'none' },
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 9; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The page's top padding is the l step (24px for 27px): the title stands 3px higher.
 *  - A choice's words are tracked at the `label` step (0.09em, 1.89px at 21px) for 1.5px, 0.39px a letter wider: Follow my device is 6.2px wider, and each choice after it that much further right.
 */
const SCALES: Moves = {
  title: { y: -3 },
  'motion-follow-my-device': { width: 6.2 },
  'motion-off': { x: 14.2 },
  'motion-smooth': { x: 21.4 },
  'motion-snappy': { x: 29.8 },
  'smoke-low': { x: 9.6 },
  'smoke-off': { x: 16.7 },
  'contrast-high': { x: 11.1 },
  'text-size-125-': { x: 9.6 },
  'text-size-150-': { x: 17.1 },
  'text-size-200-': { x: 24.7 },
};

/** The chosen face of a row of choices is a `Choice`'s (the glass screens plan, Task 4): the neon's text color, #9ef4ff, with the bar that marks it, where the board draws the dark ink on a cyan fill (docs/plans/2026-12-03-glass-language-design.md sections 8 and 9). */
const INK: Moves = {
  /* The current section's tab is a link tab, inked as every row of tabs inks its current tab (tabs.css): the neon's text color with its bar, where the board draws the dark ink on a cyan fill. */
  'section-accessibility': { color: NEON_TEXT },
  'motion-follow-my-device': { color: NEON_TEXT },
  'smoke-full': { color: NEON_TEXT },
  'contrast-standard': { color: NEON_TEXT },
  'text-size-100-': { color: NEON_TEXT },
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
 * The glass's screens (docs/plans/2026-12-03-glass-screens-plan.md, Task 4; docs/plans/2026-12-03-glass-language-design.md sections 5, 8 and 9). Each move below is the distance of this board's landmark from the build's, measured with
 * Settings on the parts, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - Each section is a `Pane` (section 5), so the section's box starts 40px further in (the pane's 32px padding and the 8px the page's column had) and is 64px narrower (a padding each side); its sentences are as much narrower and, being narrower, the first one runs a line more (31.5px).
 *  - A row of choices is a `Choice` (section 9): its words are a tab face's, whose face is taller than the board's skewed segment, so each row after the first stands lower by what the rows above gained (the label of Smoke 27.5px lower than the board and its shifts, Contrast 21.5px, Text size 47px; the
 *    faces 26.5px, 20.5px and 46px, and each sentence 21.5px, 15.5px and 41px).
 */
const GLASS: Moves = {
  accessibility: { x: 40, width: -64 },
  'motion-sentence': { width: -64, height: 31.5 },
  'smoke-label': { y: 27.5 },
  'smoke-full': { y: 26.5 },
  'smoke-low': { y: 26.5 },
  'smoke-off': { y: 26.5 },
  'smoke-sentence': { y: 21.5 },
  'contrast-label': { y: 21.5 },
  'contrast-standard': { y: 20.5 },
  'contrast-high': { y: 20.5 },
  'contrast-sentence': { y: 15.5 },
  'text-size-label': { y: 47 },
  'text-size-100-': { y: 46 },
  'text-size-125-': { y: 46 },
  'text-size-150-': { y: 46 },
  'text-size-200-': { y: 46 },
  'text-size-sentence': { y: 41 },
};

/** The wordiness pass (2027-01-01, the owner): the page lost a lead or a sentence that said what the screen already shows, so what follows it stands where it was measured without it. */
const WORDS: Moves = {
  'motion-label': { y: -85 },
  'motion-follow-my-device': { y: -86 },
  'motion-off': { y: -86 },
  'motion-smooth': { y: -86 },
  'motion-snappy': { y: -86 },
  'motion-sentence': { y: -91 },
  'smoke-label': { y: -87 },
  'smoke-full': { y: -87 },
  'smoke-low': { y: -87 },
  'smoke-off': { y: -87 },
  'smoke-sentence': { y: -87 },
  'contrast-label': { y: -87 },
  'contrast-standard': { y: -87 },
  'contrast-high': { y: -87 },
  'contrast-sentence': { y: -87 },
  'text-size-label': { y: -87 },
  'text-size-100-': { y: -87 },
  'text-size-125-': { y: -87 },
  'text-size-150-': { y: -87 },
  'text-size-200-': { y: -87 },
  'text-size-sentence': { y: -87 },
};

export default withMoves(withMoves(withMoves(withMoves(withMoves(manifest, SCALES), INK), LOCKUP), GLASS), WORDS);
