/**
 * How far House: Factory's masthead moves the board look's boards (docs/plans/2026-12-05-period-themes-design.md, Task 7). The manifests
 * of docs/research/2026-11-06-board-look/ hold each landmark to a measured offset from where the board draws it, and the House masthead
 * (--kb-banner-pad 12px, where the board draws 6px, and the board's own wordmark) lowers everything under it by one
 * amount at each width. Each amount is measured, not derived: run `node tools/test-e2e.mjs e2e/boards.spec.ts --trace off` with the
 * constant at 0 and read how far the mismatches say each landmark stands from where the manifest holds it.
 */

/** A desk (1280 wide): the navigation, and with it everything under the banner, stands 6.63px lower than before House: the 12px padding (6 more above the wordmark and 6 more below it) is partly absorbed by the desk banner's search field, which is taller than the wordmark's line. */
export const DESK_MAST = 6.63;

/**
 * A phone (390 wide): the title, crumbs and rows right under the banner stand 8.57px lower than before House. The phone's banner holds the
 * 44px Boards target, which fills more of the padding than a desk's wordmark does, so the padding adds less here than at a desk. Each landmark
 * measured 8.53 to 8.60; the constant is their middle, well inside the comparison's tolerance.
 */
export const PHONE_MAST = 8.57;
