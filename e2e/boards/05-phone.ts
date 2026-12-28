/**
 * Board 05, the phone board (docs/research/2026-11-02-alerts/05-phone.html, 1760 by 924): four phone screens, 390 by 844, side by side in one
 * page: the board with toasts over the HUD (its bell between Posting as and Menu), the Alerts page, one Updates post, and the Season page's
 * News tab (the alerts design, sections 4, 6, 7 and 8). The match opens both pages at one size, so the page is read at the phone's 390 by 844
 * and the first screen is found inside it, where it stands at 40px, and compared as it sits from its own HUD (`origin`). The build is the app at
 * the toasts moment (web/src/data/fixtures/boards.ts), five alerts arriving as the HUD listens.
 *
 * DEPARTURE (the phone HUD's tab, docs/plans/2026-12-12-phone-hud-tab-design.md, section 3 "The rows"): the HUD's first row is the tab (24px, holding the orbs and the figures) and the controls stand one row under it, so Posting as, the bell, Menu and Hand each stand about 41px lower from the HUD's corner than the board draws them (`buildShift` below). The HUD's own box is unchanged (the tab stands above it, in the shoulder line's 24px).
 *
 * Compared: the HUD's size and the places of Posting as, the bell, Menu and Hand from the HUD's corner, and the toasts' dismiss buttons (44px).
 *
 * NOT compared: the other three screens (Alerts, Updates, Season news on a phone). They were tried against the build at this width and differ in
 * type by the phone's sizes (the menu's tabs and Back at 20px where the board draws 17px, Back's weight, the menu bar 8px taller, the Alerts
 * heading's width), which is a decision between the board and the glass's phone sizes that no part of the design or plan has made, so no
 * manifest can honestly pass them. The words of those pages are held by the desk boards' manifests (02-alerts, 03-updates, 04-season-news),
 * and their phone layouts by the phone stories (engine/ui/alerts, updates and season board stories) in the a11y and glass-text suites.
 */
import type { BoardManifest } from '../board-match.ts';
import { withMoves, type Moves } from '../board-moves.ts';

const manifest: BoardManifest = {
  board: '05-phone',
  size: { width: 390, height: 844 },
  build: { moment: '01-board-toasts' },
  landmarks: [
    /* The first screen: the HUD, 124px of it at the foot, with the bell between Posting as and Menu. */
    { id: 'hud', role: 'region', name: 'Game HUD', type: false, box: 'size' },
    /* The select is the phone's display size (20px) where the board draws 19px, so its type is not compared; its width is what the row leaves it. */
    { id: 'hud-swap', role: 'combobox', name: 'Posting as', within: 'hud', origin: 'hud', box: 'position', type: false, buildShift: { y: 41.2 } },
    /* The bell, Menu and Hand are one cluster at the row's right (issue #2018 and the owner's answer on it): the bell and Menu one width, the
       hand the rest of a cluster as wide as its widest state (the default one here, since the armed hand's cap is 8rem), so the bell's x is the
       cluster's width short of the row's end. 02-phone holds Menu and Hand whole (size and place); here the bell is held in its row and its size,
       and Menu by its place, 4px left of the board's, and Hand by its place, 12px left of the board's (the hand is 72px where the board draws 60, its right edge on the row's end): the bell is 48px where the board draws 52 (issue #2043, one width with Menu, which is 12px narrower than the board's), and the hand takes the
       cluster's rest, which a renderer that sets "Hand" a few pixels wider no longer moves. */
    { id: 'hud-alerts', role: 'link', name: 'Alerts, 5 new', buildName: 'Alerts 5 new', within: 'hud', origin: 'hud', type: false, box: 'height', buildShift: { y: 41.1 } },
    { id: 'hud-menu', role: 'button', name: 'Menu', within: 'hud', origin: 'hud', type: false, buildShift: { x: -4, y: 41, width: -12 } },
    { id: 'hud-hand', role: 'button', name: 'Hand, 3 postcards', within: 'hud', origin: 'hud', type: false, box: 'position', buildShift: { x: -12, y: 41 } },
    { id: 'dismiss-1', role: 'button', name: 'Dismiss', nth: 0, box: 'size', type: false },
    { id: 'dismiss-2', role: 'button', name: 'Dismiss', nth: 1, box: 'size', type: false },
  ],
};

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - The toasts' column stands on the HUD (measured) and the phone's toast is the s step of padding with its line the `read` role's 17px (22px before) and its detail the `label` role's 16px: each toast
 *    is shorter, so the first dismiss stands 19px and the second 11.1px higher.
 */
const SCALES: Moves = {
  'dismiss-1': { y: -19 },
  'dismiss-2': { y: -11.1 },
};

export default withMoves(manifest, SCALES);
