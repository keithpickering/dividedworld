/**
 * Board 31, My log with a settlement's posts open (docs/research/2026-11-05-backfill/31-log-open.html, 1440 by 1000): Pipewrench's tab, the latest settlement's breakdown
 * shown under its row, every nested amount (each reason's total and each post's share) in the Aura column with the Wallet column left empty there. The build is the story
 * `Boards/12 Log` > `Open` (engine/ui/log/Log.board.stories.tsx). The page's head is held as board 30 holds it (`logHead`): the PageHead's 36px clearance, the tabs as buttons.
 *
 * What this board is held for is the columns: a nested amount's x is held (`box: 'position'`), so one in the Wallet column fails. The board draws no line under its table, so none is compared. The first reason's total stands at the board's
 * Aura x and so does the first post's share. Departures by decision: the build's Aura column is the table's own 110px where the board's nested grid draws 120, so a nested amount and the kind beside it stand 9.3px (the column's difference, less the skew) right of the board's, which a shift holds, and the settlement's own row carries Hide posts under its sentence where the board's is the same, and its
 * words are the instance's reason words ("stole the thunder", "shrugged off"); the nested rows' heights are the glass's body line (1.5) and the board draws 1.3 to 1.5, so what
 * stands under the first reason is held from the settlement row's Hide posts button, which is itself found and not placed: it stands under the settlement's sentence, which a narrower
 * word spacing sets in one line more or less (e2e/boards-wrap.spec.ts).
 */
import type { BoardManifest } from '../../board-match.ts';
import { TEXT_HI, withMoves, type Moves } from '../../board-moves.ts';
import { logHead } from './30-log-empty.ts';

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/31-log-open',
  size: { width: 1440, height: 1000 },
  build: { story: 'boards-12-log--open' },
  landmarks: [
    ...logHead('Pipewrench', ['ALL', 'PIPEWRENCH', 'MRS. HOOLIGAN', 'SPRITEY']),
    /* The rows stand 12px higher than the board's: the page head's 32px clearance, where it was 36 (the spacing scale, docs/plans/2026-12-03-glass-language-design.md section 10), and the table's other 8px. */
    { id: 'row-what', role: 'text', name: 'Settlement', within: 'table', box: 'position', type: false, buildShift: { y: -12 } },
    { id: 'row-aura', role: 'text', name: '+0.35', within: 'table', box: 'none', type: false },
    { id: 'row-wallet', role: 'text', name: '4.72', within: 'table', box: 'position', type: false, buildShift: { y: -12 } },
    { id: 'hide', role: 'button', name: 'HIDE POSTS', buildName: 'Hide posts', within: 'table', box: 'none', type: false },
    { id: 'reason-1', role: 'text', name: 'Drew heat: excited, negative reactions to its posts and cards', buildName: "Drew heat: excited, negative reactions to the character's posts and cards", within: 'table', origin: 'hide', originEdge: 'bottom', box: 'position', type: false },
    { id: 'reason-1-amount', role: 'text', name: '+0.20', within: 'table', origin: 'hide', originEdge: 'bottom', box: 'position', type: false, buildShift: { x: 9.3 } },
    { id: 'share-1', role: 'text', name: 'your post #43', within: 'table', origin: 'hide', originEdge: 'bottom', box: 'position', type: false },
    { id: 'share-1-kind', role: 'text', name: 'HEAT', within: 'table', origin: 'hide', originEdge: 'bottom', box: 'position', type: false, buildShift: { x: 9.3 } },
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The table's top margin is the 2xl step (48px for 46px): the table, its heads and its rows stand 2px lower, and the table is 45.9px taller (the `open` leading, 1.5 for 1.4, on every line of the breakdown, and the xs and
 *    s steps of padding, 8px and 12px for 6px and 10px). A reason stands 3px lower and each share 8.1px, the share's kind with it.
 */
const SCALES: Moves = {
  table: { y: 2, height: 45.9 },
  'head-when': { y: 2 },
  'head-what': { y: 2 },
  'head-details': { y: 2 },
  'head-aura': { y: 2 },
  'head-wallet': { y: 2 },
  'row-what': { y: 2 },
  'row-wallet': { y: 2 },
  'reason-1': { y: 3 },
  'reason-1-amount': { y: 2, height: 2.1 },
  'share-1': { x: -2, y: 8.1 },
  'share-1-kind': { y: 8.1 },
};

/**
 * The title lockup (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the heading leans in the high text color on a slab that hangs from the menu
 * bar's seam, and its eyebrow and count stand in the fact strip under the slab. Each move below is measured from this board's build before and after the lockup and is added to the shift a landmark already has
 * (e2e/board-moves.ts).
 *  - The heading is 19.5px wider (the lean's reach over its height); it is 5.6px shorter (the display role's 0.95 leading for the board's 1); it is drawn in the high text color.
 *  - What the head holds under the title and what follows it stands about 30px lower: the slab holds the title's line with 0.3em of room above and below it (33.6px at the display size), because the contrast measurement reads a line as its font's content area and the slab holds all of it.
 */
const LOCKUP: Moves = {
  title: { width: 19.5, height: -5.6, color: TEXT_HI },
  tabs: { y: 29.6 },
  'tab-ALL': { y: 29.6 },
  'tab-PIPEWRENCH': { y: 29.6 },
  'tab-MRS. HOOLIGAN': { y: 29.6 },
  'tab-SPRITEY': { y: 29.6 },
  lead: { y: 33.6 },
  table: { y: 29.6 },
  'head-when': { y: 29.6 },
  'head-what': { y: 29.6 },
  'head-details': { y: 29.6 },
  'row-what': { y: 29.6 },
  'row-wallet': { y: 29.6 },
};

export default withMoves(withMoves(manifest, SCALES), LOCKUP);
