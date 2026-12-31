/**
 * Board 17, the front door (docs/research/2026-11-05-backfill/17-front-door.html, 1440 by 1000): the board world's sample thread above, which is #224's
 * and not compared here, and the signed-out HUD docked under it, as the story `Boards/00 Front door` (engine/ui/front-door/FrontDoor.board.stories.tsx)
 * draws it. Only the HUD is compared (the design's section 2): it is the signed-in HUD's own frame, so the door previews the game it opens onto: the
 * prompt and the pitch centered in the mask panel, the Aura notch with its six empty sockets and its line, and Sign in (secondary) and Register with an
 * invite (primary) as one row, "No invite? Ask someone who plays." under it. The sockets are decoration (`aria-hidden`), so they are not landmarks.
 *
 * The board draws the HUD 190px tall, where the signed-in HUD's board (01-main) draws it 212, and docks it at the window's foot: its top is 22px
 * lower on the board than in the build, so the HUD is compared across, and every part from the HUD's own top-left corner (`origin`).
 *
 * Departures: the board draws a "?" mark in the mask panel and an AURA label over the sockets, and the build draws neither (the owner's door of 2026-12-12,
 * docs/plans/2026-12-12-phone-hud-tab-design.md, section 5): the prompt and the pitch are centered in the plate's block, where the board left-aligns them
 * beside the mark, and the aura's sockets and line stand at the height they did, the label's room kept as spacing (see the comment on the landmarks below), and are centered in the tab where the board starts them at its left (#3072, e2e/hud-door-center.spec.ts). The prompt is the `title` role's 34px where the
 * board draws 30px, and the pitch is 20px where the board draws 19, which is under the glass's smallest size (its label step), so it is compared by its place
 * and its type is the build's by decision. The line under the sockets and the note stand on the line height the build gives its labels (29px to the board's
 * 24), so their boxes are compared by place; and Sign in and Register are GlassButtons, 48px tall where the board's are 54, at the glass's own width, so each is
 * compared by its y and height.
 *
 * Departures by the build's copy (instances/divided-world/ui/front-door.ts and the HUD): the prompt reads "Who will you play?" where the board draws "Who will
 * you play as?", the pitch reads "Divided World: a forum and a fighting game all-in-one." where the board draws "A message board where everyone wears a mask,
 * and everyone is someone you know.", and the empty notch's line reads "Earn reactions to fill your Aura and add effects to posts." where the board draws "No
 * mask, no Aura, no hand yet. Your first character fills them."; each is found by the build's words (`buildName`) and compared by place (the prompt's shorter
 * words make it narrower).
 */
import type { BoardManifest } from '../../board-match.ts';
import { withMoves, type Moves, NEON_INK } from '../../board-moves.ts';

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/17-front-door',
  size: { width: 1440, height: 1000 },
  build: { story: 'boards-00-front-door--front-door' },
  landmarks: [
    /* The owner's door of 2026-12-12 (docs/plans/2026-12-12-phone-hud-tab-design.md, section 5): no "?" mark, no AURA label over the sockets, the prompt (the `title` role's 34px where the board draws 30px) and the pitch centered in the plate's block where the board left-aligns them beside the mark, so each stands 91px left of the board's, and the pitch on two lines 9px lower. The notch's line stands where the board draws it, level with the note, though the label over the sockets is gone: the empty aura keeps the label's room as spacing (e2e/hud-door-aura-line.spec.ts). */
    { id: 'hud', role: 'region', name: 'Game HUD', type: false, box: 'across' },
    { id: 'prompt', role: 'heading', name: 'WHO WILL YOU PLAY AS?', buildName: 'WHO WILL YOU PLAY?', within: 'hud', origin: 'hud', box: 'position', buildSize: 34, buildShift: { x: -91 } },
    { id: 'pitch', role: 'text', name: 'A message board where everyone wears a mask, and everyone is someone you know.', buildName: 'Divided World: a forum and a fighting game all-in-one.', within: 'hud', origin: 'hud', box: 'position', buildSize: 20, buildShift: { x: -91, y: 9 } },
    { id: 'notch-line', role: 'text', name: 'No mask, no Aura, no hand yet. Your first character fills them.', buildName: 'Earn reactions to fill your Aura and add effects to posts.', within: 'hud', origin: 'hud', box: 'position' },
    /* The links stand 4px higher than the board draws them, and 6px shorter as before: the way in's top margin is the `2xl` step, 48px where it was 52px (docs/plans/2026-12-03-glass-language-design.md section 10). */
    { id: 'sign-in', role: 'link', name: 'SIGN IN', within: 'hud', origin: 'hud', box: 'height', buildShift: { y: -4, height: -6 } },
    { id: 'register', role: 'link', name: 'REGISTER WITH AN INVITE', within: 'hud', origin: 'hud', box: 'height', buildShift: { y: -4, height: -6 } },
    /* The note under the way in is held 4px higher with it, on the 6px it already stood above (the same `2xl` step, docs/plans/2026-12-03-glass-language-design.md section 10). */
    { id: 'no-invite', role: 'text', name: 'No invite? Ask someone who plays.', within: 'hud', origin: 'hud', box: 'position', buildShift: { y: -10 } },
  ],
};

/** What a primary button at rest is drawn in: the dark ink on the tone's flat fill (docs/plans/2026-12-12-glass-flat-controls-design.md, section 3; e2e/board-moves.ts's NEON_INK). */
const INK: Moves = {
  'register': { color: NEON_INK },
};

export default withMoves(manifest, INK);
