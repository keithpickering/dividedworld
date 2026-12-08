import type { BoardManifest, Landmark } from './board-match.ts';

/**
 * How far House: Factory's masthead moves the board look's boards (docs/plans/2026-12-05-period-themes-design.md, Task 7). The manifests
 * of docs/research/2026-11-06-board-look/ hold each landmark to a measured offset from where the board draws it, and the House masthead
 * (--kb-banner-pad 12px, where the board draws 6px, and the board's own wordmark) lowers everything under it by one
 * amount at each width. Each amount is measured, not derived: run `node tools/test-e2e.mjs e2e/boards.spec.ts --trace off` with the
 * constant at 0 and read how far the mismatches say each landmark stands from where the manifest holds it.
 */

/**
 * A desk (1280 wide): the navigation, and with it everything under the banner, stands 15px lower than before House: the 12px padding
 * (6 more above the wordmark and 6 more below it) lowered it 6.63px, the rest absorbed by the desk banner's search field, which is taller
 * than the wordmark's line; the sky design's coin (docs/plans/2026-12-05-house-sky-design.md, 54px, taller than the name and the tagline
 * stacked) lowered it 8.37px more.
 */
export const DESK_MAST = 15;

/**
 * A phone (390 wide): the title, crumbs and rows right under the banner stand 8.57px lower than before House. The phone's banner holds the
 * 44px Boards target, which fills more of the padding than a desk's wordmark does, so the padding adds less here than at a desk. Each landmark
 * measured 8.53 to 8.60; the constant is their middle, well inside the comparison's tolerance. The sky design's coin (40px on a phone) is
 * shorter than that target, so it moves nothing here.
 *
 * The browser toolbar (docs/plans/2026-12-06-browser-toolbar-design.md) took the address and its meter out of the phone's banner, where they stood in a row
 * of their own under the name and the Boards control: the row was one line of the small type, 13.75px at 1.2, so 16.5px, and the banner is that
 * much shorter than the comps and than the build was. The toolbar itself is not on the page the boards compare (e2e/board-snapshot.ts takes it out).
 * Measured, the five phone boards each stood 16.50 to 16.55 above where the constant held them.
 */
const PHONE_MAST_HOUSE = 8.57;
const PHONE_ADDRESS_ROW = 16.5;
export const PHONE_MAST = PHONE_MAST_HOUSE - PHONE_ADDRESS_ROW;

/**
 * The inks House now draws where the board look's boards draw black and grays (docs/plans/2026-12-05-house-sky-design.md, decision 1:
 * sky in light, the boards being light): each board ink, the token that replaced it, and that token's light value in
 * instances/divided-world/ui/theme.css, which e2e/house-masthead.test.ts holds this list to. A board's black is House's text and its
 * links alike, so it pairs with both. The logo is not here: its color, face and spacing are each manifest's `buildType`.
 */
export const HOUSE_INKS: readonly { readonly board: string; readonly token: string; readonly build: string }[] = [
  { board: '#000000', token: '--kb-fg', build: '#0d1b2e' },
  { board: '#000000', token: '--kb-link', build: '#123e7a' },
  { board: '#454545', token: '--kb-muted', build: '#36465c' },
  { board: '#111111', token: '--kb-button-fg', build: '#0d2547' },
];

/** HOUSE_INKS as a manifest's `inks`. */
export const houseInks: NonNullable<BoardManifest['inks']> = HOUSE_INKS.map((i) => [i.board, i.build] as const);

/**
 * House's logo where the board look's boards draw their Courier wordmark (docs/plans/2026-12-05-house-sky-design.md, decision 2): PT Sans
 * in white at the theme's -0.01em, after the coin and its 12px gap (54px at a desk, 40px on a phone), so it stands that much further right,
 * and as wide as its own letters, which are narrower than the letterspaced Courier's (measured: 181.78 to the board's 278.11 at a desk,
 * 129.02 to 197.38 on a phone). `y` is the board's own shift for the logo's line.
 */
export function houseLogo(at: 'desk' | 'phone', y: number): Pick<Landmark, 'buildType' | 'buildShift'> {
  return at === 'desk'
    ? { buildType: { family: 'PT Sans', color: '#ffffff', letterSpacing: -0.31 }, buildShift: { x: 54 + 12, y, width: -96.33 } }
    : { buildType: { family: 'PT Sans', color: '#ffffff', letterSpacing: -0.22 }, buildShift: { x: 40 + 12, y, width: -68.36 } };
}
