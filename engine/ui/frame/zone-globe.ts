/**
 * The zone pane's Earth: the one drawing the loaded toolbar (Toolbar.tsx's ZoneGlobe) and the first-load splash's toolbar layout
 * (splash/markup.ts, which React cannot come into) both draw. It is the inside of a 16-unit `<svg>`, as a string, so swapping the
 * drawing is a change to this file alone. Each color is `var(--kb-tb-*, <hex>)`: the toolbar takes the token, and the splash, which
 * cannot read the app's stylesheet, falls back to the hex, which markup.test.ts keeps equal to the token's value in tokens.css.
 */
const sea = 'var(--kb-tb-sea, #5aa0e6)';
const seaEdge = 'var(--kb-tb-sea-edge, #1c4f8a)';
const land = 'var(--kb-tb-green, #2f9e3a)';
const white = 'var(--kb-tb-white, #fff)';

/* Drawn on a 16-unit grid so its edges fall on whole pixels at 1x: the Americas on the left of the disc, the western edge of
 * Europe and Africa at its right, flat green on ocean blue, a dark outline and a one-pixel highlight at the upper left. */
export const ZONE_GLOBE_INNER =
  `<circle cx="8" cy="8" r="6.5" fill="${sea}" stroke="${seaEdge}"/>` +
  `<path d="M3 5 4 3h3v2L6 6v1H5L4 6z" fill="${land}"/>` +
  `<path d="M5 9h2l1 1-1 2-1 1-1-2z" fill="${land}"/>` +
  `<path d="M10 4h2l1 2-1 1v2l-1 2-1 1V9L9 7l1-1z" fill="${land}"/>` +
  `<path d="M5 2h1v1H5z" fill="${white}" fill-opacity=".7"/>`;
