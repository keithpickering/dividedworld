/**
 * The banner toy's numbers, in one place (docs/plans/2026-12-07-fan-site-banner-plan.md, "The numbers"). Lengths are in tiles unless
 * named in px; times in seconds unless named in ms. A running jump spans 3.5 tiles: WALK * 2 * JUMP / GRAVITY.
 */
export { TILE } from './art.ts';
/** The ground row and three above it. */
export const ROWS = 4;
/** The physics step, and the most steps one frame catches up (a frame after a long pause does not tunnel through a wall). */
export const STEP = 1 / 120;
export const MAX_STEPS = 8;
/** Walking speed, gravity, and the jump's upward speed (apex 2.5 tiles). */
export const WALK = 3;
export const GRAVITY = 14.7;
export const JUMP = 8.57;
/** The upward speed a bump gives a mushroom on the block's top (design, section 19): half a jump's, so it tops out LAUNCH² / (2 · GRAVITY) = 0.62 tiles up. */
export const LAUNCH = JUMP / 2;
/** The beat between falling out of a pit and coming back. */
export const RESPAWN_MS = 700;
/** The mushroom's box: narrower than its drawing (31.2 by 26 px, the 24 by 20 drawing at 1.3), as tall. */
export const BODY_W = 1.5;
export const BODY_H = 1.625;
/** The drawing's scale, as the still scene draws it. */
export const BODY_SCALE = 1.3;
/** The row floating blocks sit in: rows 1 and 2 under them are empty, so the mushroom walks beneath. */
export const FLOAT_ROW = 3;
/** How far a block bumped from below rises, and how long it takes to settle. */
export const BUMP_PX = 4;
export const BUMP_MS = 160;
/** The mushroom's drawing, in px: wider than its box, as tall. */
export const DRAW_W = 24 * BODY_SCALE;
export const DRAW_H = 20 * BODY_SCALE;
/** How long a mushroom takes to rise out of a `?` block (design, section 11). */
export const RISE_MS = 800;
/** How many tiles above a top a walker stands on a coin may sit: a jump's box reaches past it. */
export const COIN_REACH = 2;
/** The px kept round the banner's own content (BannerToyProps.clear): a coin sits no nearer, and the logo's edge runs past its box. */
export const CLEAR_PAD = 4;
/** How long a mushroom landed on another's top holds there while the one under it squashes and springs back (design, section 13). */
export const SQUASH_MS = 140;
/** How far the one under it squashes at the deepest, as a share of its height. */
export const SQUASH_DEPTH = 0.25;
/** The bounce's upward speed off another's top, in tiles a second: a jump's, to which the one under it adds its own rise. */
export const BOUNCE = JUMP;
/** The coins of a game placed within a plain jump; from the next on, a coin may be anywhere in open sky (design, section 14). */
export const EASY_COINS = 3;
/** The coin counter's box, in px from the layer's top-right corner (toy.css draws it at these). */
export const COUNTER = { top: 6, right: 8, width: 64, height: 16 } as const;
/**
 * How long a hold may last and still be a press: let go sooner than this, the mushroom acts from where it was held (design,
 * section 18); later, it resumes.
 */
export const TAP_MS = 200;
/**
 * How long after a pointer down on a mushroom a double or triple click in the toy's layer is read as part of the same run of
 * presses, and selects nothing (design, section 18).
 */
export const MULTI_CLICK_MS = 800;
/** How long a hold lasts before the mushroom is charged: it flashes and squashes, and the next let go is a super jump (docs/plans/2026-12-19-mushroom-charge-design.md, section 1). */
export const CHARGE_MS = 2000;
/** The charged jump's upward speed: a jump's times root two, so it tops out twice as high, 5 tiles (charge design, section 2). */
export const SUPER_JUMP = JUMP * Math.SQRT2;
/** How far a charged mushroom is squashed while it is held, as a share of its height (charge design, section 1). */
export const CHARGE_SQUASH = 0.15;
