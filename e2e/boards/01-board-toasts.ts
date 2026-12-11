/**
 * Board 01, the toasts board (docs/research/2026-11-02-alerts/01-board-toasts.html, 1440 by 1120): the Main board's moment with the hand closed,
 * the HUD's new Alerts button above Hand with its count, and a column of toasts rising above the seam with "+N more" over them (the alerts
 * design, section 8). The build is the app at the fixture's moment of the same name (web/src/data/fixtures/boards.ts), where five alerts
 * arrive as the HUD first listens, so three toasts show and two fold into the "+2 more" link, as the board draws them.
 *
 * Compared: the HUD as the Main board's manifest compares it (this design adds the Alerts button to it, which e2e/boards/01-main.ts, a
 * record of the board before it, does not draw), the Alerts button by its box, its word and its count, Hand closed, and the toasts' column: its
 * "+N more" link, each toast's line, its dismiss button, and the dismiss buttons' boxes.
 *
 * Not the board's words: the board's three toasts are a quote, a card and a hint, written by characters the player does not own and a pattern
 * of reactions; the fixture's five are rulings and traps on the player's own posts (the written kinds that toast by default, which a seed can
 * announce), so each toast's own words are found by the build's name and the toasts are compared by their box and type. A hint does not toast
 * by default (engine/ui/alerts/toast-kinds.ts), so the board's third toast, a hint, is a kind the player has switched on there. Each toast's
 * time is "now" in the build and "2 min", "1 min" and "now" on the board, so it is not compared. The thread above the HUD is the Main board's
 * and is compared by e2e/boards/01-main.ts.
 */
import type { BoardManifest } from '../board-match.ts';
import { withMoves, type Moves } from '../board-moves.ts';

const manifest: BoardManifest = {
  board: '01-board-toasts',
  size: { width: 1440, height: 1120 },
  build: { moment: '01-board-toasts' },
  landmarks: [
    { id: 'hud', role: 'region', name: 'Game HUD', type: false },
    { id: 'hud-name', role: 'text', name: 'Pipewrench', within: 'hud' },
    /* Weights: the board's 700 is the `strong` weight, 800, in the glass's text (the weight scale), and the tracking is the `label` step (0.09em, 1.8px at 20px where the board draws 1.5px; within the match's 0.5px): the weight and tracking scales' mapping of the board's literals (docs/plans/2026-12-03-glass-language-design.md section 10). */
    /* The class tag is a Tag now (the glass screens plan, Task 8; the glass language design, section 9): the landmark is the words' box inside the skewed tag, 13.1px in from the tag's left and 18.6px narrower than the skewed tag's box (e2e/boards/01-main.ts). */
    { id: 'hud-class', role: 'text', name: 'Heel', within: 'hud', buildShift: { x: 13.1, width: -18.6 }, buildType: { weight: 800 } },
    { id: 'hud-secret', role: 'text', name: 'Only you see this', buildName: 'Secret', within: 'hud', buildShift: { width: -93.2 }, buildType: { weight: 800 } }, // #1147: the HUD's class badge says "Secret" (the owner, 2026-11-26), 84.4px where the board's "Only you see this" is 182.4; 4.8px wider than it was by the `strong` weight and the `label` tracking (the weight and tracking scales, docs/plans/2026-12-03-glass-language-design.md section 10)
    { id: 'hud-swap', role: 'combobox', name: 'Swap mask', within: 'hud' },
    /* The orbs stand 7px lower than the board draws them (5px before the spacing scale): the aura's top margin is the `s` step, 12px where the board draws 10px, and the legend's own height, the `label` role's 20px line, is 2px taller than the board's (docs/plans/2026-12-03-glass-language-design.md section 10). */
    { id: 'hud-orbs', role: 'img', name: 'Aura: 4.62 of 6.00 settled, about 0.30 more estimated', buildName: 'Wallet 4.62 of 6 orbs, 0.30 pending until the next settlement (estimate)', within: 'hud', type: false, buildShift: { y: 7 } },
    /* The estimate is the `read` role's 22px at the `strong` weight, 800 where the board draws 700: 6.1px wider and, with the orbs' own gap (the `s` step, 12px where the board draws 10px), 6.1px left (docs/plans/2026-12-03-glass-language-design.md section 10). */
    { id: 'hud-estimate', role: 'text', name: '+0.30 est.', within: 'hud', buildShift: { x: -6.1, width: 6.1 }, buildType: { weight: 800 } },
    /*
     * The right side's restyle (PR #951, the owner's): the clock and Alerts over Menu and Hand are one step apart, the pair of rows centered on the
     * plate and the lower row stood left by the glass's lean, so Hand's edge carries on from Alerts' and Menu's from the clock (engine/ui/frame/frame.css,
     * `--kb-hud-lean`). Each part that moved is held to where it stands now: the clock 22px right and 9px down, over Menu's leaning edge; Alerts 11px
     * down; Menu, its word and its key cap 15px up and 1.4px left (the row's width now sets its left); Hand 15px up and 13.4px left by the lean. The corner's gaps are the spacing scale's `l` step, 24px
     * where the board draws 20px (docs/plans/2026-12-03-glass-language-design.md section 10): the rows stand 4px further apart and the lean runs 0.7px further. The clock's label is "Next settle", the owner's
     * old-video-game shortening, so it holds one line beside Alerts at 125% text and clears the hand's first card at 100%.
     */
    { id: 'hud-clock', role: 'text', name: 'Next settlement', buildName: 'Next settle', within: 'hud', box: 'position', buildShift: { x: 22, y: 9 }, buildType: { weight: 800 } },

    /* Alerts: the bell (named "Alerts 5 new" in the build, without the comma, so its visible words "Alerts 5" are inside its name: WCAG 2.5.3),  its word and its gold count, above Hand and beside the clock. Its word and count are each compared by their own type. */
    { id: 'hud-alerts', role: 'link', name: 'Alerts, 5 new', buildName: 'Alerts 5 new', within: 'hud', type: false, buildShift: { y: 11 } },
    { id: 'hud-alerts-word', role: 'text', name: 'Alerts', within: 'hud-alerts', buildShift: { y: 11 } },
    /* The count's ink is the instance's ink-ready (#1a1403) where the board draws #14100a, so its box is compared and not its color. */
    { id: 'hud-alerts-count', role: 'text', name: '5', within: 'hud-alerts', type: false, buildShift: { y: 11 } },

    { id: 'hud-menu', role: 'button', name: 'Menu', within: 'hud', type: false, buildShift: { x: -1.4, y: -15 } },
    { id: 'hud-menu-word', role: 'text', name: 'Menu', within: 'hud-menu', buildShift: { x: 0.2, y: -15 } },
    { id: 'hud-esc', role: 'text', name: 'ESC', within: 'hud', buildShift: { x: -3.8, y: -14.5, width: 4, height: -1 } },
    /* Hand, closed: where the Main board's manifest presses it open, this board draws it unopened, three postcards in it. */
    { id: 'hud-hand', role: 'button', name: 'Hand, 3 postcards', within: 'hud', buildShift: { x: -13.4, y: -15 } },

    /*
     * The column of toasts. The board's toasts say less than the build's, which holds the words of the Alerts row (so a toast and its row say the same
     * thing, words.ts), each with its link, so a toast is taller in the build and the column's places down the page are not the board's. What is
     * compared is what does not move with the words: the dismiss buttons' 44px, and each line's type. The "+N more" link is the build's own
     * short words ("+2 more", named "+2 more alerts") where the board draws a sentence, so it is found and not compared.
     */
    { id: 'more', role: 'link', name: '+2 MORE ON THE ALERTS PAGE', buildName: '+2 more alerts', box: 'none', type: false },
    { id: 'dismiss-1', role: 'button', name: 'Dismiss', nth: 0, box: 'size', type: false },
    { id: 'dismiss-2', role: 'button', name: 'Dismiss', nth: 1, box: 'size', type: false },
    { id: 'dismiss-3', role: 'button', name: 'Dismiss', nth: 2, box: 'size', type: false },
    { id: 'toast-1', role: 'text', name: 'Mrs. Hooligan quoted Pipewrench', buildName: 'A ruling landed on Pipewrench', box: 'none' },
    { id: 'toast-2', role: 'text', name: 'Glitter Bomb was played on Spritey', buildName: 'A face-down card struck a post of Spritey\'s', box: 'none' },
    { id: 'toast-3', role: 'text', name: 'Your post is picking up heat', buildName: 'A ruling landed on Mrs. Hooligan', box: 'none' },
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - A toast's padding is the m step on every side (16px for 14px and 18px at the right): the dismiss button stands 2px further right and the toast's box is 2px narrower. Its line is the `read` role (22px) at the `snug`
 *    leading (1.2 for 1.25) tracked at the `hair` step (0.22px for 0.3px), its detail the `label` role at the `open` leading (1.5 for 1.35): each toast is 1.1px to 2.2px shorter, and the column stands on the HUD's
 *    measured height, so each toast stands higher by the heights under it (6.9px, 16.7px and 27.6px from the last to the first). The "+N more" chip's padding is the xs and m steps (8px and 16px for 6px and 14px).
 */
const SCALES: Moves = {
  'dismiss-1': { x: 2, y: -25.6 },
  'dismiss-2': { x: 2, y: -14.7 },
  'dismiss-3': { x: 2, y: -4.9 },
};

export default withMoves(manifest, SCALES);
