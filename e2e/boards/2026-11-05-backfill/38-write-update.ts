/**
 * Board 38, Write an update (docs/research/2026-11-05-backfill/38-write-update.html, 1440 by 1600): the form in the glass's chamfered piece (headed Write an
 * update, its labels in the field label's color, each change's Remove shown), and under it "What everyone will see": the update as the Updates page draws it,
 * Gabe's frame. The build is the story `Boards/00 Write update` (engine/ui/admin/WriteUpdate.board.stories.tsx), an admin on Updates, who presses Write an
 * update and types the board's draft as an admin types it; the preview follows what is typed and nothing is posted.
 *
 * Departures by decision:
 *  - The form's own place and size are not compared (below): its top is the Updates page's, under its lede and the Write an update button, and its width the
 *    main column's (904px where the board draws 920).
 *  - The form's head is the glass's display token, 40px, where the board draws 44px; the preview's headline, name and tagline are the glass's tokens nearest the
 *    board's compact post (40, 26 and 21px where it draws 34, 28 and 20), and its heading the body's 21px where the board draws 22px.
 *  - A button's measure is the glass's own, so Remove and Post are held by their place with the width's difference as their shift (the right-aligned count
 *    is 20px left of the board's, which draws the form 16px wider, and the field count's own line is 9px taller than the board's).
 *  - The words' count is the build's own (the board's sample draws 78 for the 76 characters it shows), and the preview's "What changed" is the page's color
 *    for it, not the board's, so its type is not compared; the preview's list stands 24px lower than the board's (the page's own paragraph and list spacing).
 *
 * The board draws the form alone on its page, at the page's left; the build's is in the Updates page's main column, to the right of the lede and the archive. So
 * every part is held from the form's own top-left corner (`origin`), the form's place on the page is never compared, and the preview, which flows under the form,
 * is held from the form's bottom edge.
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';
import { withMoves, type Moves } from '../../board-moves.ts';

/** A part held by its place from the form's corner. */
const at = (id: string, role: string, name: string, more: Partial<Landmark> = {}): Landmark => ({ id, role, name, origin: 'form', box: 'position', ...more });
/** A part of the form under its note, held from the note's bottom edge: the build's note stands at the edge of a line, so how many lines it takes differs with the machine. */
const under = (id: string, role: string, name: string, more: Partial<Landmark> = {}): Landmark => at(id, role, name, { origin: 'note', originEdge: 'bottom', ...more });

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/38-write-update',
  size: { width: 1440, height: 1600 },
  build: { story: 'boards-00-write-update--write-update' },
  press: [
    { role: 'button', name: 'Write an update' },
    { role: 'textbox', name: 'Title', fill: 'Whoops! costs less on short posts' },
    { role: 'textbox', name: 'Words', fill: 'A long post still costs more to splat. A short one costs what the slot says.' },
    { role: 'textbox', name: 'Change 1 label', fill: 'Whoops!' },
    { role: 'textbox', name: 'Change 1 text', fill: '0.25 more for every 500 characters, from the first 500.' },
  ],
  landmarks: [
    { id: 'form', role: 'form', name: 'WRITE AN UPDATE', buildName: 'Write an update', type: false, box: 'none' },
    at('head', 'heading', 'WRITE AN UPDATE', { buildName: 'Write an update', buildSize: 40 }),
    at('note', 'text', 'This posts as Gabe. Every player gets it as an alert. No model writes it, and the page says it is always true, so check the facts.', { buildName: 'This posts as Gabe, and every player gets it as an alert. Check the facts before you post it.' }),
    under('title-label', 'text', 'TITLE'),
    under('words-label', 'text', 'WORDS'),
    under('count', 'text', '78 of 20000', { buildName: '76 of 20000', type: false, buildShift: { x: -20 } }),
    under('changed-label', 'text', 'WHAT CHANGED', { buildShift: { y: 9 } }),
    under('changed-hint', 'text', 'A bold label (it can be left empty) and the words after it, one change to a row. A row with nothing in it is left out.'),
    under('remove', 'button', 'Remove change 1', { type: false, buildShift: { x: 8.7, y: 9 } }),
    under('add', 'button', 'ADD A CHANGE', { buildName: 'Add a change', type: false }),
    under('post', 'button', 'POST UPDATE', { buildName: 'Post update', type: false, buildShift: { x: -11.6 } }),
    at('preview-head', 'heading', 'WHAT EVERYONE WILL SEE', { buildName: 'What everyone will see', buildSize: 21, originEdge: 'bottom' }),
    at('preview-name', 'text', 'GABE', { buildName: 'Gabe', buildSize: 26, originEdge: 'bottom' }),
    at('preview-tagline', 'text', 'Made this. Sorry.', { buildSize: 21, originEdge: 'bottom' }),
    at('preview-title', 'heading', 'Whoops! costs less on short posts', { buildSize: 40, originEdge: 'bottom' }),
    at('preview-changed', 'text', 'WHAT CHANGED', { nth: 1, buildNth: 1, originEdge: 'bottom', type: false, buildShift: { y: 24 } }),
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The piece's padding is the xl step (32px for 30px and 34px) and its gap the l step (24px for 22px); a label is the `lead` role at the `snug` leading and tracked at the `open` step (1.5px for 1.5px at 24px, 0.05em), 2.4px
 *    taller (1.2 for 1.1), a field's gap the s step (12px for 10px), the intro's xs gap: what stands under each label stands lower by the steps above it, 2px at the head to 29.2px at the buttons (title label 4px,
 *    words 10.4px, the count 16.8px, the changes 18.8px to 21.2px, Add and Post 29.2px).
 *  - The preview is the 2xl step under the form (48px for 54px): its name, tagline and heading stand 6px higher, its title is the `heading` role at the `hair` tracking and its changed list 10.8px higher still (the `label`
 *    role's tracking and the preview's xs and m steps of margin).
 */
const SCALES: Moves = {
  head: { x: -2, y: 2, width: 4 },
  note: { x: -2, y: 2 },
  'title-label': { x: -2, y: 4, width: 4, height: 2.4 },
  'words-label': { x: -2, y: 10.4, width: 4, height: 2.4 },
  count: { x: 2, y: 16.8 },
  'changed-label': { x: -2, y: 18.8, width: -3.6, height: 2.4 },
  'changed-hint': { x: -2, y: 21.2 },
  remove: { x: 2, y: 23.2 },
  add: { x: -2, y: 29.2 },
  post: { x: -2, y: 29.2 },
  'preview-head': { y: -6 },
  'preview-name': { y: -6 },
  'preview-tagline': { y: -6 },
  'preview-title': { x: 2, y: -6, width: -4 },
  'preview-changed': { x: 2, y: -10.8, width: -4 },
};

/** The wordiness pass (2027-01-01, the owner): with no update there is no column beside the form, so it is wider. The form's note is shorter too; what follows it is held from its bottom edge (`under`). */
const WORDS: Moves = {
  count: { x: 80.05 },
  remove: { x: 81.17 },
};

export default withMoves(withMoves(manifest, SCALES), WORDS);
