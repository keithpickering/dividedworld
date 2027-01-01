/**
 * Board 34, the Vending Machine's card info (docs/research/2026-11-05-backfill/34-vending-info.html, 1440 by 1000): About Whoops!, from slot A2, in the
 * dialog frame (the backfill design's section 7, the plan's Task 11): the card's face at the sheet's size (276px) beside its rules, over them the slot and the
 * card's kind, the title at the frame's heading size, and the price said in words ("1.00 to buy · more to play on a long post"; the build says 0.50, its price now).
 * The build is the Vending page at the boards fixture's `07-vending` moment, reached as a player reaches it: About Whoops!.
 *
 * Every part is compared from the dialog's own top-left corner (`origin`), as the glass's other dialogs' boards are, and the dialog by its x and its width.
 * The face is compared by its box alone: it is the instance's art, and the board draws a stand-in (a figure) where the build draws the Postcard (an article).
 *
 * What is compared is every part's place (and the dialog's x and width, Close's size, the face's box) and no part's type. A part's type is one flag, color included, and
 * the glass's own colors stand where the board's literals do (the eyebrow's neon text, the title's text-hi, the rules' text-2), so no part's type could pass; and the
 * price reuses the build's display face (Anton, 26px, the card's alignment color) where the board draws Barlow Condensed 24px. The title's size is held where it is
 * set: a test in engine/ui/vending/Vending.test.tsx reads the card info's title rule (display-l, 52px, the play form's, where the board draws 60px; display-m, 40px, on
 * the phone, which is board 36's 40px).
 *
 * Departures by decision:
 *  - The eyebrow says the slot and the card's kind, "Slot E1 · Move" (the instance's word for how the card is played, from the card's face), where the board draws
 *    the card's alignment ("SLOT A2 · SALTY"): the alignment is on the face's badge already. The build's slot is E1, where the machine's rule puts Whoops! (the Booster, then the commons by name, docs/plans/2026-11-14-base-set-design.md, section 4.3), so the code is not the board's.
 *  - The title is the frame's heading in the glass's display face at 52px, as the play form's is, where the board draws 60px (see above for where its size is held).
 *  - The frame's bar holds the eyebrow, the title and Close at the top and the body (the face beside the price and the rules) starts under it, so the face stands
 *    where the bar ends and not beside the eyebrow as the board draws it: `BAR` and `FACE`.
 *  - The rules' prose is gone: the card info draws a facts table (its rows) and, under an EFFECT heading, the effect, where the board draws the rules' paragraphs
 *    (docs/plans/2026-12-17-card-info-plan.md, Task 5). The board's rules column is matched to the table's first row ("Rarity Common"), which stands where the rules'
 *    first line stood, and only its place is held; the effect under the table has no part on the board.
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';

/** A part of the dialog, held by its place from the dialog's corner. */
const part = (id: string, role: string, name: string, more: Partial<Landmark> = {}): Landmark => ({ id, role, name, within: 'dialog', origin: 'dialog', box: 'position', type: false, ...more });

/**
 * Where the build stands what the board draws in its right column, as the run measured: the board sets the eyebrow and the title at the top of that column,
 * beside the face; the frame's bar sets them at the dialog's left, over everything, and the body (the face, then the price and the rules beside it) starts under the bar.
 * (The body also starts 32px under the bar, one glow's reach of the face, so the glow never lies under the title.) So the eyebrow and the title stand 308px further left (the 276px face column and its 40px gap, less the 8px the dialog's words stand further in from its side), the face 103px lower, and the price and the rules, which the board
 * draws under its title, stand 2px higher and 11px higher, beside the face. All of them stand 8px further right than the board's and 4px higher than they did, and the dialog's top and
 * foot are 32px where they were 36, its sides 48px where they were 40 (the spacing scale, docs/plans/2026-12-03-glass-language-design.md section 10); the eyebrow and the title stand 6px above
 * the board's, 4px of it that and 2px the bar's own middle line.
 */
const BAR = { x: -308, y: -6 } as const;
const FACE = { x: 8, y: 103 } as const;

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/34-vending-info',
  size: { width: 1440, height: 1000 },
  build: { moment: '07-vending' },
  press: [{ role: 'button', name: 'About Whoops!' }],
  landmarks: [
    { id: 'dialog', role: 'dialog', name: 'Whoops!', type: false, box: 'across' },
    part('eyebrow', 'text', 'SLOT A2 · SALTY', { buildName: 'Slot E1 · Move', buildShift: BAR }),
    part('title', 'heading', 'WHOOPS!', { buildShift: BAR }),
    part('close', 'button', 'Close', { box: 'size' }),
    part('face', 'figure', 'Whoops!, Salty, Cast, Common', { buildRole: 'article', buildName: 'Whoops!, Salty, Move, common postcard', box: 'full', buildShift: FACE }),
    /*
     * The face and the rules stand a `2xl` step apart, 48px where the board draws 40 (docs/plans/2026-12-03-glass-language-design.md section 10), so the column of the words begins 8px further right (16px in all with the shift above).
     */
    part('price', 'text', '1.00 to buy · more to play on a long post', { buildName: '0.50 to buy · more to play on a long post', buildShift: { x: 16, y: -2 } }),
    part('rules', 'text', "It splats a post in the ink you choose, and a reader can scrub the ink away on their own screen; the post's author can wash it away for everyone. Up to three can stack on one post, each in its own ink.", { buildRole: 'row', buildName: 'Rarity Common', buildShift: { x: 16, y: -11 } }),
  ],
};

export default manifest;
