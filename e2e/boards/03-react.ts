/**
 * Board 03, the React board (docs/research/2026-10-29-two-worlds/03-react.html, 900 by 700): the
 * rival's view of Mrs. Hooligan's #42 with the picker open. The build side is its story,
 * engine/ui/reactions/Picker.board.stories.tsx, on the boards fixture's `03-react` moment, opened
 * through the end-to-end build's story route and pressed open as the player opens it. The glass
 * plan's section 7 lists what is compared, all in full: the dialog by its name, its heading and its
 * count, the four quadrants' groups and each emoji's button by its name; the two axes' words and
 * Groan's label are compared too. The board's hint, a line of prose at the picker's foot, is not
 * compared: the build draws the controls there as keys, at
 * the frame's foot under what scrolls
 * (docs/plans/2026-12-26-control-hints-design.md), shown unless the device's main pointer is a
 * finger, and the picker's own size is held by the room above the board's foot, so the keys do not
 * move it.
 *
 * The picker opens by its post's reactions row (Overlay.tsx's anchor), and the post under it is the
 * board's drawing on one side and the thread's own article on the other (the app's postbit column,
 * the fixture's two paragraphs of #42 where the board drew one), so the row, and with it the picker,
 * stands elsewhere on the page: about 100px left and 36px up. The picker is compared by its size
 * (`size`), and every part of it by its place measured from the picker's own corner (`origin`), in
 * full; where the picker stands by its post is held by e2e/reactions.spec.ts ("a wide window") and
 * engine/ui/glass/Overlay.test.tsx.
 *
 * Where the build differs by a decision:
 *  - each button is named by its emoji's name and its quadrant (web Task 6, "each button named by its
 *    emoji's name and quadrant"), so "Tomato" is "Tomato, Heat", and the rival's own Tea is
 *    "Folded hands, Calm, your reaction"; a name is its key made readable, so 'hundred-points' is
 *    "Hundred points";
 *  - the grid is 4 by 4, where the board draws 8 by 2 (docs/plans/2026-12-15-reaction-grid-design.md): each quadrant holds its four kinds two
 *    across, the two left quadrants' at their left and the two right quadrants' at their right, so the corner kinds stand in the outer corners
 *    and the middle is open around the cross. The kinds' places are compared by quadrant group, not by slot: a button is found inside the group
 *    of its quadrant and its box is not compared (`KINDS` maps the board's buttons to the build's kinds by quadrant); the groups' boxes still are,
 *    each 42px taller (`GRID_Y`, below), and what stands under a row of quadrants stands lower by as much. The kinds fill their quadrant's width and height with a 4px gap between them
 *    (docs/plans/2026-12-16-picker-stretch-design.md), so the picker has no set tile width, and a kind a card added to the post (none on this one) takes a column or a row of its own;
 *  - the buttons' type is not compared: their only text is the emoji, which the board leaves bare
 *    and the build hides from a screen reader behind the button's name, and an emoji's face is the
 *    system's, not the glass's;
 *  - the groups' type is not compared: a group's first text is its label in the top quadrants and an
 *    emoji in the bottom ones on the board, which draws the bottom labels after the kinds, where the
 *    build keeps the label first (it names the group) and sets it below by style; and the labels of
 *    Heat, Hype and Calm are in the large text of the class the instance gives each quadrant
 *    (InstanceUi.quadrantClasses, glass.json's classes), which the board drew a shade apart (Heat
 *    #ff8a96, where the owner lifted Heel's large text to #ff959f; Hype #9fdcff and Calm #8af7c9,
 *    where Face's and the Technician's are #8fd6ff and #7dffc8). Groan's is the same on both, so its label's
 *    type is compared, and every group's box is.
 *
 * The frame (Frame.tsx) is the owner's correction to the Modals: one frame for every dialog, the Reveal modal's, with Close in a sticky title row;
 * the board's picker holds Close at the foot, so the parts under the row are shifted (`buildShift`, below).
 *
 * Not compared: the post under the picker, which is the 2003 board's (its chips and its React are
 * the thread's own, and the build's #42 carries a fourth chip the board left out, the fixture's
 * salute), the smoke, and the cross through the quadrants.
 */
import type { BoardManifest, Landmark } from '../board-match.ts';

/**
 * Each quadrant's emoji, as the board names its buttons, with the quadrant's group (by its label) and the build's own name where the
 * build's kind differs. The build lays out the grid of docs/plans/2026-12-15-reaction-grid-design.md, four kinds to a quadrant in reading order
 * (instances/divided-world/reactions.ts), so each board button stands for the build's kind that holds its place in its quadrant, and the
 * kinds the build no longer has are dropped: the board's Angry is Vomiting, its Thumbs down in Heat is Red flag (Thumbs down moved to Groan, where
 * it stands for Trash), and Crickets is retired and not offered, so no button stands for it.
 */
const KINDS: readonly (readonly [name: string, quadrant: string, group: string, built?: string])[] = [
  ['Tomato', 'Heat', 'heat'], ['Angry', 'Heat', 'heat', 'Vomiting'], ['Cursing', 'Heat', 'heat'], ['Thumbs down', 'Heat', 'heat', 'Red flag'],
  ['Fire', 'Hype', 'hype'], ['Heart', 'Hype', 'hype'], ['Raised hands', 'Hype', 'hype', 'Laughing'], ['Star-struck', 'Hype', 'hype', 'Hundred points'],
  ['Zzz', 'Groan', 'groan', 'Facepalm'], ['Eye roll', 'Groan', 'groan'], ['Trash', 'Groan', 'groan', 'Thumbs down'], ['Yawn', 'Groan', 'groan'],
  ['Relieved', 'Calm', 'calm', 'Thumbs up'], ['Handshake', 'Calm', 'calm', 'Salute'], ['Meditating', 'Calm', 'calm', 'Light bulb'],
];

/**
 * The shared dialog frame's title row holds Close (engine/ui/glass/Frame.tsx), where the board's picker holds it at the foot:
 * the row is Close's 52px tall under the frame's top, so everything under it stands about 24px lower (LOWER, held within the match's
 * tolerance), the picker is 16px taller (PICKER_TALLER: it fills the room above the board's foot, so a bar's clearance does not change its height), and the count stands
 * beside Close, which the board's does not (COUNT_LEFT, from the board's right edge to Close's left). The frame's other departures from the
 * board are the owner's: the fifth chamfer and a 1.5px neon border where the board draws the third and a 1px pale one (not compared).
 */
const LOWER = 24;
const PICKER_TALLER = 16;
const COUNT_LEFT = 67;
/**
 * The bar stands clear of the frame's top right cut (the owner, 2026-11-17: Close keeps about 11px off the chamfer, glass/shell.css `--kb-dialog-chamfer-clear`):
 * the picker takes the clearance as Close's inset, 20px in from the side (CLOSE_IN, so the count beside it stands that much further left), and the bar's top is
 * 16px where it was 14: the cut plus the clearance (the spacing scale's `m` step, 16px, where it was 20) less the picker's 20px sides and 20px inset. The title and the count stand on Close's middle line
 * (BAR_LOWER, the two together). What stands under the bar is held by LOWER, 4px less than it was when the clearance was 20px (docs/plans/2026-12-03-glass-language-design.md section 10).
 */
const CLOSE_IN = 20;
const BAR_LOWER = 10;
/**
 * The group bar (docs/plans/2026-11-06-member-groups-design.md, the look the owner approved in docs/research/2026-11-06-member-groups/01-bars.html,
 * option A) stands under #42's author, which the board, drawn before it, does not: the post is 26.5px taller, so its reactions row, and the picker
 * under it, stand that much lower, and the picker fills the room left above the board's 700px foot (engine/ui/glass/Overlay.tsx's maxHeight), 17.8px
 * shorter than it stands with the room. Its parts are measured from its own corner, so only its height moves.
 */
const GROUP_BAR_ROOM = 17.8;
/**
 * The reactions row stands at the foot of the post's body, which is at least 22.5em tall (engine/ui/thread/thread.css; the owner, 2026-11-14), where the
 * board draws it straight under the words: the row, and the picker under it, stand 118.8px lower, so the picker fills that much less room above the foot.
 */
const ROW_AT_FOOT = 118.8;
/**
 * The reactions row keeps a pending tile's grace ring clear of its neighbors and the post's edge (PR #885: the list's block padding, engine/ui/reactions/
 * reactions.css `--kb-grace-reach`), so the row is 12px taller, and the picker, which fills the room the row leaves it in the window
 * (engine/ui/glass/Overlay.tsx's maxHeight), stands 13.8px shorter. The owner accepted the shorter picker (option (a) in #885's PR body).
 */
const GRACE_REACH_ROOM = 13.8;
/**
 * The 4 by 4 (docs/plans/2026-12-15-reaction-grid-design.md, its tiles stretched by docs/plans/2026-12-16-picker-stretch-design.md): a quadrant holds its four kinds in two rows
 * of at least 58px, 4px apart, where the board's holds one row of four, so each quadrant is 42px taller than the board's 134px (its rows are one height, the fuller one's), and what stands under a row of quadrants stands
 * that much lower: the bottom quadrants by one quadrant's growth, GRID_Y (less 2px, which the board's own 134px row had of slack in the scale's measure), Low-key and
 * the bottom labels (which stand at their quadrant's foot) by two of them (the same slack, and 4px for the label's own line: SCALES below holds each sum).
 */
const GRID_Y = 42;
/**
 * What the spacing scale and the type roles moved in the picker (docs/plans/2026-12-03-glass-language-design.md section 10), measured from the picker's corner, each added to the
 * landmark's shift above. Its title
 * is the `subhead` role, 26px where the board draws 30 (the line is 4px shorter and 10.17px narrower, and stands 2px lower on Close's middle line), and the count's tracking is
 * the `label` step, 0.09em (1.89px at 21px) where it was 2px, so it stands 1.2px nearer its right edge. The field's top margin is the `s` step (12px where it was 10) and its room for
 * the axis words the `xl` step (32px where it was 28), so Excited stands 2px lower and the quadrants 6px; each quadrant's padding is the `s` step (12px where it was 10), which
 * puts its kinds 2px further in and, with the row gap now `xs` (8px where it was 6), the second row of quadrants 2px lower still and Low-key 12px lower in all
 * (6 for the field, 4 for the two quadrant paddings of a row each and 2 for the gap); the right column stands 1px further left of where its wider gap and 2px of padding would put it, since the columns share what is left.
 */
const SCALES: Readonly<Record<string, { x?: number; y?: number; width?: number; height?: number }>> = {
  heading: { y: 2, width: -10.17, height: -4 },
  left: { x: 1.2, width: -1.2 },
  excited: { y: 2 },
  'low-key': { y: 12 + GRID_Y * 2 - 2 },
  heat: { y: 6, width: -1, height: GRID_Y },
  hype: { x: 1, y: 6, width: -1, height: GRID_Y },
  groan: { y: 8 + GRID_Y - 2, width: -1, height: GRID_Y },
  'groan-label': { x: 2, y: 6 + GRID_Y * 2 - 4, width: -5 },
  calm: { x: 1, y: 8 + GRID_Y - 2, width: -1, height: GRID_Y },
};
const scaled = (l: Landmark): Landmark => {
  const m = SCALES[l.id];
  if (m === undefined) return l;
  const sum = (a: number | undefined, b: number | undefined) => (a === undefined && b === undefined ? undefined : Math.round(((a ?? 0) + (b ?? 0)) * 100) / 100);
  const shift = { x: sum(l.buildShift?.x, m.x), y: sum(l.buildShift?.y, m.y), width: sum(l.buildShift?.width, m.width), height: sum(l.buildShift?.height, m.height) };
  return { ...l, buildShift: Object.fromEntries(Object.entries(shift).filter(([, v]) => v !== undefined)) };
};

/* A kind is found inside its quadrant's group and its place is not compared: the build puts each quadrant's kinds at its outer side (the grid design), where the board's 8x2 laid them out in its own slots. */
const buttons: Landmark[] = KINDS.map(([name, quadrant, group, built]) => ({
  id: `kind-${name.toLowerCase().replace(/\W+/g, '-')}`, role: 'button', name, buildName: `${(built ?? name).replace('-', ' ')}, ${quadrant}`, within: group, box: 'none', type: false,
}));

const manifest: BoardManifest = {
  board: '03-react',
  size: { width: 900, height: 700 },
  build: { story: 'boards-03-react--board' },
  press: [{ role: 'button', name: 'React' }],
  landmarks: ([
    { id: 'picker', role: 'dialog', name: 'React to Mrs. Hooligan\'s post', box: 'size', buildShift: { height: PICKER_TALLER - GROUP_BAR_ROOM - ROW_AT_FOOT - GRACE_REACH_ROOM }, buildSize: 26 },
    { id: 'heading', role: 'heading', name: 'React', within: 'picker', origin: 'picker', buildSize: 26, buildShift: { y: BAR_LOWER } },
    { id: 'left', role: 'text', name: '2 of 3 left', within: 'picker', origin: 'picker', buildShift: { x: -COUNT_LEFT - CLOSE_IN, y: BAR_LOWER } },
    { id: 'excited', role: 'text', name: 'Excited', within: 'picker', origin: 'picker', buildShift: { y: LOWER } },
    { id: 'low-key', role: 'text', name: 'Low-key', within: 'picker', origin: 'picker', buildShift: { y: LOWER } },
    { id: 'heat', role: 'group', name: 'Heat', within: 'picker', origin: 'picker', type: false, buildShift: { y: LOWER } },
    { id: 'hype', role: 'group', name: 'Hype', within: 'picker', origin: 'picker', type: false, buildShift: { y: LOWER } },
    { id: 'groan', role: 'group', name: 'Groan', within: 'picker', origin: 'picker', type: false, buildShift: { y: LOWER } },
    /* 24px where the board draws 22px: WCAG's large size, so a class's large color stands at 3:1 on the react smoke (the owner's answer on #54). */
    { id: 'groan-label', role: 'text', name: 'Groan', within: 'groan', origin: 'picker', buildSize: 24, buildShift: { y: LOWER } },
    { id: 'calm', role: 'group', name: 'Calm', within: 'picker', origin: 'picker', type: false, buildShift: { y: LOWER } },
    ...buttons,
    { id: 'kind-tea', role: 'button', name: 'Tea, your reaction', buildName: 'Folded hands, Calm, your reaction', within: 'calm', box: 'none', type: false },
  ] satisfies Landmark[]).map(scaled),
};

export default manifest;
