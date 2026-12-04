/**
 * Board 25, the Reveal modal (docs/research/2026-11-05-backfill/25-reveal.html, 1440 by 1000): the dialog over My characters with the class
 * sentence, Board and Thread as one row of two equal fields, the character's words with their hint at the left of the count's own line, the
 * preview and the footer's one line beside Cancel and the reveal. The build is the story `Boards/00 Characters` › `Debuted`
 * (engine/ui/characters/Dialogs.board.stories.tsx), reached as a player reaches it: Reveal Pipewrench's class. The player's one character there is
 * Pipewrench, a Heel, as the board's is.
 *
 * Every part is compared from the dialog's own top-left corner (`origin`), as board 24's are, and the dialog by its x and its width. The board's
 * Board and Thread each hold a chosen option, which a press cannot choose, so the build's say "Choose a board" and "Choose a thread" and the
 * fields are compared by their place and size. The board's words ("Took you long enough.") are typed by the manifest; the count then reads
 * "21 of 200" as the board's.
 *
 * The board's selects are not tied to their labels, so they have no accessible name there (and the build's are named Board and Thread); each is found
 * as the board's nth combobox. Departures by decision are board 24's: the frame's 68px title, the glass's button measure (the reveal button says the character's name and class, as the
 * board's does), section labels in the glass's quieter text, and the preview's words and type being previews.ts's; and the field labels are the lead's 24px
 * (characters.css), compared by their words and place with the board's 24px. The count's own line is held (the hint at the left, the count at the right).
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';
import { withMoves, type Moves } from '../../board-moves.ts';

/** A part of the dialog, held by its place from the dialog's corner. */
const part = (id: string, role: string, name: string, more: Partial<Landmark> = {}): Landmark => ({ id, role, name, within: 'dialog', origin: 'dialog', box: 'position', ...more });

/**
 * How much lower the build stands what is under the sentence, from what the first run measured: the dialog's section gap, the spacing scale's `2xl` step (48px,
 * the gap of `.kb-reveal`), where the board draws 24 to 30 between its sections (the Reveal board's own are uneven). The first gap (the sentence's to the fields) is 4px more than the
 * 44px it was; the words' label is two gaps down (8px more). They add as the parts go down the dialog. Each is measured from the sentence's bottom edge (`UNDER`), not from the
 * dialog's corner: the sentence is 680px wide and its words stand within a few percent of two lines' worth, so one machine sets it in two lines and another in three (CI two, a local
 * run three), which moves everything under it by a line. What follows the sentence is held from where the sentence ends, whatever its lines.
 */
const DOWN = {
  fields: { y: 20 },
  /* Board and Thread are two equal columns of a row 16px narrower than it was (the dialog's words stand 48px from its sides where the board's stand 40, 8px each), so Thread starts 8px nearer the sentence's corner. */
  thread: { x: -8, y: 20 },
  selects: { y: 20 },
  words: { y: 44 },
  /* The count stands 19.1px nearer the dialog's left than the board's, measured from the sentence's corner: 16px of it the dialog's words standing 48px from its sides where the board's stand 40 (the spacing scale, docs/plans/2026-12-03-glass-language-design.md section 10), the rest the board's own 3.1px. */
  count: { x: -19.1, y: 44 },
} as const;
/** The dialog's words stand 48px from its sides where the board's stand 40, and 32px from its top where the board's stand 36 (the spacing scale, docs/plans/2026-12-03-glass-language-design.md section 10): the bar's words stand 8px further right and 4px higher. */
const PAD = { x: 8, y: -4 } as const;
const UNDER = { origin: 'sentence', originEdge: 'bottom' } as const;

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/25-reveal',
  size: { width: 1440, height: 1000 },
  build: { story: 'boards-00-characters--debuted' },
  press: [
    { role: 'button', name: "Reveal Pipewrench's class" },
    { role: 'textbox', name: "In the character's words (optional)", fill: 'Took you long enough.' },
  ],
  landmarks: [
    { id: 'dialog', role: 'dialog', name: "Reveal Pipewrench's class", type: false, box: 'across' },
    part('kicker', 'text', 'MY CHARACTERS › REVEAL', { buildName: 'My characters › Reveal', type: false, buildShift: PAD }),
    part('title', 'heading', "Reveal Pipewrench's class", { type: false, buildShift: PAD }),
    part('close', 'button', 'Close', { type: false, box: 'size' }),
    part('sentence', 'text', "Pipewrench is a Heel. This shows everyone that, as checked by The System, as Pipewrench's own post. Anyone can react to it or spin a thread from it, and this can't be taken back.", { buildName: "Pipewrench is a Heel. This shows everyone that, as checked by the game, as Pipewrench's own post. Anyone can react to it or spin a thread from it, and this can't be taken back.", box: 'none', type: false }),
    part('board-label', 'text', 'BOARD', { ...UNDER, buildShift: DOWN.fields }),
    part('board', 'combobox', '', { ...UNDER, type: false, buildName: 'Board (optional)', buildShift: DOWN.selects }),
    part('thread-label', 'text', 'THREAD', { ...UNDER, buildShift: DOWN.thread }),
    part('thread', 'combobox', '', { ...UNDER, type: false, buildName: 'Thread', nth: 1, buildNth: 0, buildShift: { ...DOWN.thread } }),
    part('words-label', 'text', "IN THE CHARACTER'S WORDS (OPTIONAL)", { ...UNDER, buildShift: DOWN.words }),
    part('hint', 'text', 'Plain text.', { ...UNDER, type: false, buildShift: { y: DOWN.count.y } }),
    part('count', 'text', '21 of 200', { ...UNDER, type: false, buildShift: DOWN.count }),
    part('preview-head', 'text', 'What everyone will see', { box: 'none', type: false }),
    part('foot-line', 'text', 'The reveal is checked by The System and posted at once.', { buildName: 'The reveal is checked by the game and posted at once.', box: 'none', type: false }),
    part('cancel', 'button', 'CANCEL', { buildName: 'Cancel', type: false, box: 'none' }),
    part('reveal', 'button', 'REVEAL PIPEWRENCH AS A HEEL', { buildName: 'Reveal Pipewrench as a Heel', type: false, box: 'none' }),
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 9; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - Each field above the words' count stands 4.4px lower: its label's leading is the `snug` step (1.2 for 1.1: 2.4px at 24px) and its gap the s step (12px for 10px: 2px). The hint and the count are
 *    two fields down: 8.8px.
 */
const SCALES: Moves = {
  hint: { y: 8.8 },
  count: { y: 8.8 },
};

export default withMoves(manifest, SCALES);
