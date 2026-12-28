/**
 * Board 28, the Lens (docs/research/2026-11-05-backfill/28-lens.html, 1440 by 1000): the Lens on Whoops! over the Main board's thread, docked at the right from 16px
 * under the page's top to just above the HUD, 460px wide, its bar (the tabs and Close) standing still and its body scrolling under it with a fade at its foot, the
 * current tab filled in the card's ink and the others outlined, the tabs one row that scrolls with a fade where more wait, a play's actions as a two-by-two grid.
 * The thread and the HUD behind it are drawn for place only and are not compared. The build is the story `Boards/01 Lens` > `Five kinds`
 * (instances/divided-world/ui/whoops/Lens.board.stories.tsx): #41 with Whoops!, Force Field, Autocorrect, Glitter Bomb and Stick Around, the Lens opened on
 * Whoops! with Who unfolded, as a reader opens it; it opens on its own once the thread is read.
 *
 * How the boards 28 and 29 divide the Lens (the question the first phase left open): this board is the Lens as a reader meets it on a post, Whoops!'s tab, over the
 * page (so it is compared at its place on the page: the dock's right edge, top and width, and its parts from its own corner); board 29 draws two more states of the
 * same panel, Stick Around's and the author's Whoops!, alone on the board's ground (compared from each panel's own corner only). Five kinds are drawn here
 * because the tab strip is this board's, and the story that holds them is `Five kinds`.
 *
 * Every part is compared from the dialog's own top-left corner (`origin`), as the glass's dialogs' boards are. What wraps under another part's words is held from that
 * part's bottom edge (`originEdge`), so a machine that sets the same words in a line more or less does not move what stands under them.
 *
 * Departures by decision:
 *  - The panel is 756px tall where the board draws 764: the board's HUD stand-in is 196px high where the build's is 212, and the panel ends 16px above the HUD's top
 *    (plan Task 10), so it is 8px shorter at 1440 by 1000.
 *  - The board's headline is an h2 in the display face; the build's is the state's first line, a paragraph in the body face (Task 9's roles: the heading is what the card is
 *    doing to this reader now, in the glass's type). Both say a percent: the board's is 41% where the story's partly washed ink is 32% (and the top layer's 95%), so the
 *    words are the story's and the type is not compared.
 *  - The thread moves aside for the dock (the owner, 2026-11-06: "Dock, but move the post"): the page ends 492px from the window's right edge (the dock's 460px and its two 16px gaps), so
 *    at 1440 the post is 948px wide and not 1200. The panel's own parts are held from its corner and are not moved by it; what moved is the top layer's share washed, which is read off the ink's
 *    geometry (the splat covers the post's body, now narrower), so the story's note says 97% where it said 95% before the page moved.
 *  - The glass's type scale (the polish, design section 7) and its 44px tiles set the Lens's words a step off the board's 19 to 21px: type is not compared, only places.
 *  - The board's Close is a box with a cross in it, the build's is the frame's CloseCross (52px).
 *  - Each play's row draws its caster's avatar left of the caster line (docs/plans/2026-11-07-lens-avatars-design.md), a square the board predates: the caster line
 *    stands 52px right of the board's (the 2.75rem square and the row head's gap, the spacing scale's `xs` step, 8px), and the message, held from that line, as far left of it.
 *  - The tabs: the board's order (Whoops!, Stick Around, Glitter Bomb, Autocorrect, Force Field) is the build's billing order (most drawn first, then the newest), which
 *    the story plays so that it is the same.
 *  - The bar stands clear of the frame's top right cut (the owner, 2026-11-17: Close and the corners' words keep about 11px off the chamfer, glass/shell.css
 *    `--kb-dialog-chamfer-clear`). The board draws Close 18px under the top and 20px in, its corner on the 40px cut; the bar's top is 36px where the board's is 16, so the
 *    tabs, Close and the words under them stand lower by the shifts below (`CHAMFER_CLEAR` and the constants after it), here and on board 29.
 *  - A play's row on the thread page draws no Go to post (docs/plans/2026-11-20-lens-who-rows-design.md, decision 5: the Lens is opened from the post it would
 *    link to), so the board's GO TO POST is not compared. Its three tiles left are React and Spin thread side by side and As it landed under them across the
 *    row, which stands where the board draws it.
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';

/**
 * How much lower the bar's tabs stand than the board draws them: the clearance from the top right cut (the header's last departure). The bar's top is the frame's
 * `--kb-dialog-bar-top`: the cut (40px) plus the clearance (`--kb-dialog-chamfer-clear`, the spacing scale's `m` step, 16px, where it was 20) less the Lens's pad-x
 * (24px, the `l` step, where the board draws 20; it was 20 before the cards' stylesheets took the scales) and Close's inset (none), so 32px where it was 36 and where the board draws 16. Every part of the bar and
 * under it stands 4px higher than it did (the Lens's side room, 4px more, takes that much from the bar's top; docs/plans/2026-12-03-glass-language-design.md section 10), and each is held at what the
 * current tree measures: the tabs' own shifts below, and the rest here. What is under the bar also stands 4px right of where it did, by the same side room.
 */
export const CHAMFER_CLEAR = 18;
/** The rest of the bar and what stands under it, measured from the dialog's corner: each a further 4px higher than before the Lens's side room took the `l` step (and the headline and the lines under it, which are the `label` role's `snug` leading, a little more). */
/* The tab strip's own box is 6px higher than it was: the bar's top 4px higher (the Lens's side room), and the strip's margin and padding the `xs` step, 8px, where they were 6px, so its box reaches 2px higher over the same tabs (the spacing scale, design section 10). */
export const TABS_Y = 10;
export const CLOSE_Y = 14;
/** Close stands 8px left of the board's, 4px further than it did: the same side room. */
export const CLOSE_X = -8;
/*
 * The Lens's name is now its first line, an h2 (`.kb-lens-title`, Lens.tsx; docs/plans/2026-12-19-lens-marks-plan.md, Task 3), which the board does not draw: the heading step's one line and
 * its margin, so the state's headline and the sentence under it stand 48px lower than they did (the heading's 44px line, the glass's heading step, and the `xs` margin over it less what the bar gave back).
 * The numbers are the tree's measure, as every shift here is: -8 and -21 before, 40 and 27 now.
 */
export const HEADLINE_Y = 40;
export const ENDS_Y = 27;
/*
 * The state and the controls stand in the Controls box (`fieldset.kb-lens-controls`, Lens.tsx and lens.css; docs/plans/2026-12-19-lens-marks-plan.md, Task 4) on a card whose tab has controls,
 * which the board does not draw: its margin, border and padding stand the state's lines 15px right of the board's and 36px lower (the legend's line and the box's top margin), and what stands
 * under the box (the fold) 17px lower under the hold (the box's padding, border and margin) and, since it is outside the box, 15px left of it. The numbers are the tree's measure, as every shift here is.
 * Used as `HEADLINE_Y + CONTROLS_Y` and `x: CONTROLS_X` on the parts inside the box; a part held from another part inside it (the hold, the tools) moves with it and has no shift of its own.
 * On the phone the legend is at the phone's label size, so the box takes 31.16px lower and 13px right.
 */
export const CONTROLS_X = 15;
export const CONTROLS_Y = 36;
export const CONTROLS_FOOT = 17;
export const CONTROLS_PHONE_X = 13;
export const CONTROLS_PHONE_Y = 31.16;
/*
 * The card's icon on its tab (docs/plans/2026-11-20-spent-marks-design.md, section 5) is why the Whoops! tab is wider than the record's, and why the tab after it stands further right:
 * the icon and the 8px gap lens.css sets between it and the name. Each was first measured while base.css's inline-block on the tab's upright beat
 * lens.css's inline-flex, with no gap, and is 8px more now that the tab lays its icon out as lens.css says.
 */
/* Each tab is 4px wider than before: its padding is the `m` step, 16px where the board draws 14 (and where it was 14), and the label tracking 0.09em (1.8px at 20px) where the board draws 1.5px, which is 2.1px more across the name (docs/plans/2026-12-03-glass-language-design.md section 10). */
/*
 * The tabs are now marks, larger (docs/plans/2026-12-19-lens-marks-design.md, section 1): the kind's icon in a 44px by 52px tile and no words, where the board draws the name in caps.
 * So the Whoops! tab is 38.9px narrower than the board's (the board's 117.4px, the tile's 78.5px: it had the icon and the name, 39.25px wider than the board's name), and the tab after it stands 30.4px left of the board's.
 */
export const TAB_ICON_WIDTH = -38.94;
export const TAB_ICON_SHIFT = -30.42;
/* On the phone the Lens's words are the `label` role's phone size, 16px (the rule has no phone size of its own and takes its role's; it was 20px), so the first tab is 15.3px narrower than it was and the next stands that much nearer: 18.6px right of where its tab stood by the board's. */
/* The same on the phone, from the first tab's edge: the tile's width against the board's name at 19px (8 + the shift was 26.6; the tile stands 34px nearer than the board's tab, so 8 + shift = -34.0). */
export const TAB_ICON_PHONE_SHIFT = -42.0;

/** A part of the Lens, held by its place from the dialog's corner. */
export const part = (id: string, role: string, name: string, more: Partial<Landmark> = {}): Landmark => ({ id, role, name, within: 'dialog', origin: 'dialog', box: 'position', type: false, ...more });

/** What stands under another part, held from that part's bottom edge. */
const under = (of: string) => ({ origin: of, originEdge: 'bottom' }) as const;

/** The Lens's dialog, as the board draws it docked (its own place on the page is held by the first board). */
export const dialog = (more: Partial<Landmark> = {}): Landmark => ({ id: 'dialog', role: 'dialog', name: 'Cards on this post', type: false, box: 'size', buildShift: { height: -8 }, ...more });

const manifest: BoardManifest = {
  board: '2026-11-05-backfill/28-lens',
  size: { width: 1440, height: 1000 },
  build: { story: 'boards-01-lens--five-kinds' },
  landmarks: [
    { ...dialog(), box: 'full' },
    part('tabs', 'tablist', '', { buildName: 'Card kinds', box: 'position', buildShift: { y: TABS_Y } }),
    part('tab-whoops', 'tab', 'WHOOPS!', { box: 'full', within: 'tabs', buildShift: { y: CHAMFER_CLEAR, width: TAB_ICON_WIDTH } }),
    part('tab-stick-around', 'tab', 'STICK AROUND', { box: 'position', within: 'tabs', buildShift: { x: TAB_ICON_SHIFT, y: CHAMFER_CLEAR } }),
    part('close', 'button', 'Close', { box: 'position', buildShift: { x: CLOSE_X, y: CLOSE_Y } }),
    part('headline', 'text', '41% washed for you', { buildName: '32% washed for you', box: 'position', buildShift: { x: CONTROLS_X, y: HEADLINE_Y + CONTROLS_Y } }),
    part('ends', 'text', 'Ends on your screen when you scrub every layer off.', { box: 'position', buildShift: { x: CONTROLS_X, y: ENDS_Y + CONTROLS_Y } }),
    part('hold', 'button', 'HOLD TO SCRUB', { buildName: 'Hold to scrub', ...under('ends'), box: 'position' }),
    part('fold', 'button', '3 plays · Gloomba, Pipewrench, Mrs. Hooligan', { ...under('hold'), box: 'position', buildShift: { x: -CONTROLS_X, y: -14 + CONTROLS_FOOT } }),
    part('note', 'text', 'LAYER 3 OF 3, ON TOP · 41% WASHED', { buildName: 'Layer 3 of 3, on top · 97% washed', ...under('fold'), box: 'position', buildShift: { y: -11 } }),
    part('who', 'text', 'GLOOMBA', { ...under('note'), box: 'position', buildShift: { x: 52 } }),
    part('message', 'text', '“fine, I\'ll do it myself”', { buildName: '“fine, I\'ll do it myself”', ...under('who'), box: 'position', buildShift: { x: -52 } }),
    part('react', 'button', '+ REACT', { buildName: 'React', ...under('message'), box: 'position', buildShift: { y: -6 } }),
    part('spin', 'button', 'SPIN THREAD', { ...under('message'), box: 'position', buildShift: { y: -6 } }),
    part('landed', 'button', 'AS IT LANDED', { ...under('message'), box: 'position', buildShift: { y: -14 } }),
  ],
};

export default manifest;

/*
 * Board 32, the Lens and My log on a phone (docs/research/2026-11-05-backfill/32-lens-log-phone.html): three phone screens at 390 by 844 side by side on one page, as board 18 draws
 * the door's: the Lens as a sheet that ends on the HUD's top edge and scrolls inside, My log before anything has settled with its character tabs as one row that scrolls and the
 * current one in view, and a settlement's posts open with each post's kind beside its link. A phone board has one parent and is compared at 390 by 844 (e2e/boards.spec.ts), so this
 * export is the whole board: the Lens is its own side, the two log screens further sides (`also`), each its own story. The page is opened at 390 wide with its screens at
 * x = 20, 430 and 840; each screen's parts are held from a part of that screen (`origin`), so a screen's place on the page is never compared.
 *
 * By decision: the board is drawn in the desktop's sizes and the build sets a phone in the glass's phone tokens (as board 18's header says), so no phone type is compared and a part is
 * held by its place; the sheet's board has no role or name (its first screen is a `figure`), so its parts are found by their words and held from the WHOOPS! tab; the Lens's words
 * are the build's (the state "33% washed for you" where the board's older "3 layers · top: Gloomba's yellow, 41% washed"; 33% and not the desktop's 32%, since the
 * share is of the post's body and a phone's body is the 22.5em min-height, engine/ui/thread/thread.css); the empty row's sentence is the one the desktop says, in the build's truer words
 * (the board's phone draws only its second half, which the build does not say, so the build's is found and not placed); the board's sheet is 420px tall, the build's 55% of the room above the HUD (the Float's SHEET_SHARE).
 * STICK AROUND stands 8px right of the board's (`x: 8`) because the WHOOPS! tab before it is set at the phone's 21px where the board draws
 * 19px, and a tab's place is held from the first tab's left edge, so it carries the first tab's width. The shift is CI's measure (8.5px; 7.8px
 * here, and it did not go red here). A tab held from the previous tab's right edge would carry no shift, but an `originEdge` acts on y only
 * today: that is a follow-up, not this board's.
 *
 * On the board the WHOOPS! tab is found by its words; on the build it is the tab button itself (`buildRole: 'tab'`), since its label is a span
 * trimmed to its caps inside it (#1248). The button's skewed box starts 18.9px left of where its words did (its 1px border, 14px padding and
 * the skew's overhang), so the headline and hold's `x` shifts are 11.9 and 8.9 (9.9 and 7.7 before the cards' stylesheets took the scales) where they were -9 and -11.2; both tabs are held the same way, so
 * STICK AROUND's shift is unchanged.
 */
const PHONE = '2026-11-05-backfill/32-lens-log-phone';

const bar = (nth: number): Landmark[] => [
  { id: 'menu', role: 'navigation', name: 'Menu', nth, buildNth: 0, type: false, box: 'none' },
  { id: 'menu-back', role: 'link', name: '‹ BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', origin: 'menu', box: 'height', type: false },
];
const at = (id: string, role: string, name: string, shift: { x?: number; y?: number } = {}, more: Partial<Landmark> = {}): Landmark => ({
  id, role, name, origin: 'menu', box: 'position', type: false, buildShift: shift, ...more,
});
const sheet = (id: string, role: string, name: string, shift: { x?: number; y?: number } = {}, more: Partial<Landmark> = {}): Landmark => ({
  id, role, name, origin: 'tab', box: 'position', type: false, buildShift: shift, ...more,
});

export const phone: BoardManifest = {
  board: PHONE,
  size: { width: 390, height: 844 },
  build: { story: 'boards-01-lens--lens-whoops-phone' },
  landmarks: [
    { id: 'tab', role: 'text', name: 'WHOOPS!', buildRole: 'tab', box: 'none', type: false },
    sheet('tab-stick-around', 'text', 'STICK AROUND', { x: 8 + TAB_ICON_PHONE_SHIFT }, { buildRole: 'tab' }),
    /*
     * The headline and the hold stand at what the tree measures from the tab, -1.5 and -52.0 vertically (they were held at -8.5 and -25), each measured against the tree before the cards took the scales
     * (docs/plans/2026-12-03-glass-language-design.md section 10):
     *  - The headline's -1.5 is not a move: that tree measured -1.5 too (56px under the tab's top, the board's 57.5), and the -8.5 held was a number it had not been measured at for a while, within the match's 8px of it.
     *  - The hold's -34.8 was -18.0 before (the -25 held was 7px stale) and moved 16.8px, all of it the sheet's words taking the `label` role's phone size, 16px at the `snug` leading, 19.2px a line where the rule was
     *    20px at 25px (the rule has no phone size of its own and takes its role's): the stat block above the hold, the headline's one line and the two lines of the sentence under it, is 18.2px shorter
     *    (3 lines of 5.8px, and 0.8px from the block's row gap, the `2xs` step, 4px where it was 4.8), and the hold's label stands 1.4px lower in its 36px tile. The -18.0 it was before is the board's headline, which
     *    is the longer words "3 layers · top: Gloomba's yellow, 41% washed" in two lines where the build's state is one.
     *  - The hold's -52.0 was -34.8 until the Lens's card line came in (the lens-fit-and-about plan): the sentence under the state lost its second sentence, which the card's summary says above it, and
     *    is one line where it was two, so the hold stands 17.2px higher. The board's own sheet draws the one sentence.
     * The tab row is narrower, 2px further right of the first tab's edge (the `l` side room).
     * The Lens's name (the h2, above) is a line more over both: the headline's -1.5 is 34.5 now and the hold's -52.0 is -18.0 (36.0px and 34.0px lower: the heading's line at the phone's heading step and its margin).
     */
    sheet('headline', 'text', "3 layers · top: Gloomba's yellow, 41% washed", { x: 11.9 + CONTROLS_PHONE_X, y: 34.5 + CONTROLS_PHONE_Y }, { buildName: '33% washed for you' }),
    sheet('hold', 'text', 'HOLD TO SCRUB', { x: 8.9 + CONTROLS_PHONE_X, y: -18.0 + CONTROLS_PHONE_Y }, { buildName: 'Hold to scrub' }),
    sheet('fold', 'text', '⌄ 3 plays · Gloomba, Pipewrench, Mrs. Hooligan', {}, { box: 'none', buildName: '3 plays · Gloomba, Pipewrench, Mrs. Hooligan' }),
  ],
  also: [
    {
      name: 'My log, empty',
      build: { story: 'boards-12-log--empty-phone' },
      landmarks: [
        ...bar(0),
        at('title', 'heading', 'MY LOG', { y: 56 }, { buildName: 'My log' }),
        at('tab-all', 'tab', 'ALL', {}, { buildRole: 'button', box: 'none' }),
        at('tab-hooligan', 'tab', 'MRS. HOOLIGAN', {}, { buildRole: 'button', box: 'none' }),
        at('nothing', 'text', 'Nothing yet', {}, { box: 'none' }),
        at('first', 'text', 'Its first settlement, in 7 h 42 min, is the first line here.', {}, { box: 'none', buildName: 'Nothing has settled for Mrs. Hooligan yet. A line comes here when a settlement scores it; the next is in 7 h 42 min.' }),
      ],
    },
    {
      name: "My log, a settlement's posts open",
      build: { story: 'boards-12-log--open-phone' },
      landmarks: [
        ...bar(1),
        at('kind-1', 'text', 'HEAT', {}, { box: 'none' }),
        at('post-1', 'text', 'your post #43', {}, { nth: 0, box: 'none' }),
        at('amount-1', 'text', '+0.20', {}, { box: 'none' }),
      ],
    },
  ],
};
