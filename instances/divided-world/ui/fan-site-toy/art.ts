/**
 * Fan Site's drawings, written once: the riveted block (blue, and gold for a `?` block), the mushroom in each of its colorings, and
 * the banner's still scene built from them (docs/plans/2026-12-07-fan-site-banner-design.md, sections 3 and 9). The banner toy draws
 * from these, and the theme's tokens (instances/divided-world/ui/themes/fan-site.css) hold the same strings, percent-encoded, because a
 * theme file cannot import; art.test.ts holds the two together. `themeTokens()` gives every token value that is drawn from here, so
 * the theme is regenerated from this file and never edited by hand where these drawings are.
 *
 * Plain strings, no DOM: a test under node reads them.
 */

/** A block's colors: the theme's blue, a lit `?` block's gold, and a spent `?` block's dim blue, darker than the blue (design, section 11). */
const BLOCK = { blue: ['#3456e0', '#8aa0f0', '#0a1468'], gold: ['#ffd21a', '#fff6a0', '#a86a00'], used: ['#18226e', '#2c3a96', '#040838'] } as const;

/** A riveted block, 16 by 16, in a group at (x, y). */
export function block(kind: keyof typeof BLOCK, x = 0, y = 0): string {
  const [face, hi, lo] = BLOCK[kind];
  return `<g transform='translate(${x} ${y})'><rect width='16' height='16' fill='${face}'/><path d='M0 16V0H16L14 2H2V14Z' fill='${hi}'/>`
    + `<path d='M16 0V16H0L2 14H14V2Z' fill='${lo}'/><circle cx='4.5' cy='4.5' r='1' fill='${lo}'/><circle cx='11.5' cy='4.5' r='1' fill='${lo}'/>`
    + `<circle cx='4.5' cy='11.5' r='1' fill='${lo}'/><circle cx='11.5' cy='11.5' r='1' fill='${lo}'/></g>`;
}

/** A mushroom's colors; `spotHi` is the cap's highlight where it crosses a spot. */
export interface MushroomColors { readonly cap: string; readonly spot: string; readonly stem: string; readonly ink: string; readonly hi: string; readonly spotHi: string }
/** The thread icons' dim mushroom (an old thread). */
export const DIM: MushroomColors = { cap: '#2a3ea8', spot: '#4458c8', stem: '#5a6ec0', ink: '#0a1250', hi: '#4458c8', spotHi: '#4458c8' };
/** The thread icons' lit mushroom (a new post). */
export const LIT: MushroomColors = { cap: '#ffd21a', spot: '#ff3a2a', stem: '#c4d8ff', ink: '#05082a', hi: '#fff6a0', spotHi: '#ffc4bc' };
/** The banner's mushroom, the toy's too. */
export const BANNER: MushroomColors = { cap: '#3456e0', spot: '#22d4ff', stem: '#c4d8ff', ink: '#05082a', hi: '#8aa0f0', spotHi: '#c4d8ff' };

const CAP = 'M12 1.2C5.700 1.2 1.2 5.300 1.2 9.700c0 1.500.9 2.400 2.500 2.400 2.600 0 4.400-1.500 8.300-1.500s5.700 1.500 8.300 1.500c1.600 0 2.500-.9 2.500-2.400C22.800 5.300 18.300 1.2 12 1.2Z';
const STEM = 'M7.200 10h9.600c.9 1.900 1.300 3.900 1.200 5.600a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3c-.1-1.700.3-3.700 1.200-5.600Z';

/** The cap's spots: the top one, and the two at its sides, which the cap's edge cuts. */
const SPOT_TOP = "cx='12' cy='3.424' rx='4.314' ry='3.299'";
const SPOT_L = "cx='1.400' cy='8.600' r='3'";
const SPOT_R = "cx='22.600' cy='8.600' r='3'";
const HI = 'M3.243 6.588C4.649 4.304 7.226 2.820 10.038 2.477';

/**
 * The mushroom in a 24 by 20 box: the cap tucked over the stem with its shadow on the stem, the side spots cut by the cap's edge
 * (clipped to it) so they read as facing away, the cap's highlight lighter where it crosses a spot (masked to the spots), the eyes
 * close together. No smile.
 */
export function mushroom(c: MushroomColors): string {
  const hi = (color: string, extra = '') => `<path${extra} d='${HI}' stroke='${color}' stroke-width='1.272' stroke-linecap='round'/>`;
  return `<defs><clipPath id='c'><path d='${CAP}'/></clipPath><clipPath id='s'><path d='${STEM}'/></clipPath>`
    + `<mask id='m' maskUnits='userSpaceOnUse'><ellipse ${SPOT_TOP} fill='#fff'/><circle ${SPOT_L} fill='#fff'/></mask></defs>`
    + `<path d='${STEM}' fill='${c.stem}'/>`
    + `<path clip-path='url(#s)' d='M5 9h14v5c-2-1.200-4.300-1.600-7-1.600s-5 .4-7 1.600Z' fill='${c.ink}' fill-opacity='.5'/>`
    + `<path d='${STEM}' stroke='${c.ink}'/>`
    + `<ellipse cx='10.680' cy='13.478' rx='.7' ry='1.350' fill='${c.ink}'/><ellipse cx='13.409' cy='13.478' rx='.7' ry='1.350' fill='${c.ink}'/>`
    + `<path d='${CAP}' fill='${c.cap}'/>`
    + `<g clip-path='url(#c)'><circle ${SPOT_R} fill='${c.spot}'/><ellipse ${SPOT_TOP} fill='${c.spot}'/><circle ${SPOT_L} fill='${c.spot}'/>`
    + `<path d='M1.580 8.254C4.189 10.346 7.233 7.731 12.016 7.731s7.826 2.615 10.435.523V19.758H1.580Z' fill='${c.ink}' fill-opacity='.3'/>`
    + hi(c.hi) + hi(c.spotHi, " mask='url(#m)'") + `</g>`
    + `<path d='${CAP}' stroke='${c.ink}'/>`;
}

/**
 * The coin's colors: Divided World's coin (instances/divided-world/ui/icon/coin.svg) in yellow alone. The top half pale, the bottom
 * gold, the seam between them a white glint over a gold bar, a dark dot above and a pale dot below, so it reads as the division sign;
 * the rim darker gold with a light edge, and the toy's ink round it all.
 */
const COIN: Readonly<Record<string, string>> = {
  K: '#05082a', T: '#fff6a0', G: '#ffffff', S: '#ffd21a', B: '#e0a200', D: '#a86a00', L: '#fff6a0', R: '#c88400', H: '#ffd21a',
};
const QUARTER = [
  '....KKKKKKKK....', '...KTTTTTKRHK...', '..KTTTTTTTKRHK..', '..KTTDDTTTKRHK..', '.KTTTDDTTTTKRHK.', '.KTTTDDTTTTKRHK.', '.KTTTTTTTTTKRHK.', '.KGGGGGGGGGKHHK.',
  '.KSSSSSSSSSKRHK.', '.KBBBBBBBBBKRHK.', '.KBBBLLBBBBKRHK.', '.KBBBLLBBBBKRHK.', '..KBBLLBBBKRHK..', '..KBBBBBBBKRHK..', '...KBBBBBKRHK...', '....KKKKKKKK....',
];
/**
 * The coin's four frames, 16 by 16 pixels each, placed by hand: front, three-quarter, side, and the three-quarter mirrored. The toy
 * steps through them with no motion between, as a sprite turns (design, section 15). The front fills the tile. Every row of every frame
 * is centered on the tile, so the coin stays put as it turns; the three-quarter face is a pixel wider for it, and its dots sit half a
 * pixel off the face's middle. Letters are COIN's colors, '.' is clear.
 */
export const COIN_FRAMES: readonly (readonly string[])[] = [
  [
    '.....KKKKKK.....', '...KKTTTTTTKK...', '..KTTTTTTTTTTK..', '.KTTTTTDDTTTTTK.', '.KTTTTDDDDTTTTK.', 'KTTTTTTDDTTTTTTK', 'KTTTTTTTTTTTTTTK', 'KGGGGGGGGGGGGGGK',
    'KSSSSSSSSSSSSSSK', 'KBBBBBBBBBBBBBBK', 'KBBBBBBLLBBBBBBK', '.KBBBBLLLLBBBBK.', '.KBBBBBLLBBBBBK.', '..KBBBBBBBBBBK..', '...KKBBBBBBKK...', '.....KKKKKK.....',
  ],
  QUARTER,
  ['.......KK.......', ...Array.from({ length: 14 }, (_, y) => (y === 6 ? '......KHHK......' : '......KHRK......')), '.......KK.......'],
  QUARTER.map((row) => [...row].reverse().join('')),
];

/** One of the coin's frames as pixels, in a 16 by 16 tile. */
export function coinFrame(i: number): string {
  const rects = COIN_FRAMES[i]!.map((row, y) => [...row].map((ch, x) => (ch === '.' ? '' : `<rect x='${x}' y='${y}' width='1' height='1' fill='${COIN[ch]}'/>`)).join('')).join('');
  return `<g shape-rendering='crispEdges'>${rects}</g>`;
}

/** The coin, face on, in a 16 by 16 tile: the first frame, which the counter shows still. */
export function coin(): string {
  return coinFrame(0);
}

/** The coin's four frames side by side, 64 by 16, which the toy steps through as it turns (toy.css). */
export function coinStrip(): string {
  return COIN_FRAMES.map((_, i) => `<g transform='translate(${i * 16} 0)'>${coinFrame(i)}</g>`).join('');
}

/** A twinkle, 8 by 8: a small four-pointed star, white over gold. A few twinkle in turn where a coin was collected. */
export function twinkle(): string {
  return `<path d='M4 0L4.800 3.200 8 4 4.800 4.800 4 8 3.200 4.800 0 4 3.200 3.200Z' fill='#ffd21a'/>`
    + `<path d='M4 1.600L4.400 3.600 6.400 4 4.400 4.400 4 6.400 3.600 4.400 1.600 4 3.600 3.600Z' fill='#fff'/>`;
}

/** A whole SVG document of a width and height around a body. */
export function svg(width: number, height: number, body: string): string {
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}' fill='none'>${body}</svg>`;
}

/** An SVG as a CSS image: a quoted, plain data URI, which is the one url( a theme may hold (tools/check-theme.mjs). */
export function cssImage(doc: string): string {
  return `url("data:image/svg+xml,${doc.replace(/#/gu, '%23')}")`;
}

const FLAME = "<g transform='translate(6.500 12.400) scale(.68)'><path d='M20 .5C20.600 3 23.300 4 23.300 7a3.300 3.300 0 0 1-6.600 0c0-1.300.7-2 1.100-2.900.5.600.9 1 1 1.500C19.200 4.500 19.800 2.600 20 .5Z' fill='#ff3a2a' stroke='#05082a' stroke-width='.8'/>"
  + "<path d='M20 4.500C20.300 5.800 21.500 6.200 21.500 7.600a1.500 1.500 0 0 1-3 0C18.500 6.500 19.600 6 20 4.500Z' fill='#ffd21a'/></g>";

/** The tile grid of the level and the still scene: 16px tiles, four rows, the ground row at the foot. */
export const TILE = 16;
/** How far the banner's foot is lowered for the scene: the three rows above the ground, and the ground row. */
export const SCENE_CLEAR = 64;

/**
 * The still scene's right end, in tiles counted from the banner's right edge (column 0 the rightmost) and rows from the ground
 * (row 0 the ground, which the strip draws): steps of blue blocks, floating blocks in the top row with two empty rows under them,
 * and the mushroom standing on the ground before the steps. The toy's level keeps this tail (level.ts), so the banner looks the
 * same before the mushroom is pressed.
 */
export const TAIL: readonly { readonly col: number; readonly row: number; readonly kind: 'blue' | 'gold' }[] = [
  { col: 2, row: 1, kind: 'blue' }, { col: 1, row: 1, kind: 'blue' }, { col: 0, row: 1, kind: 'blue' },
  { col: 1, row: 2, kind: 'blue' }, { col: 0, row: 2, kind: 'blue' },
  { col: 10, row: 3, kind: 'gold' }, { col: 9, row: 3, kind: 'blue' }, { col: 8, row: 3, kind: 'gold' },
];
/** The columns the tail spans, from the right edge. */
export const TAIL_COLS = 12;
/** Where the mushroom stands in the still scene: its box's left edge, in px from the tail's left edge. */
export const TAIL_MUSHROOM_X = 84;

/** The still scene's right end as one SVG, TAIL_COLS tiles wide and the clear tall, laid against the banner's right edge. */
function tailSvg(): string {
  const w = TAIL_COLS * TILE, h = SCENE_CLEAR;
  const blocks = TAIL.map((b) => block(b.kind, w - (b.col + 1) * TILE, h - (b.row + 1) * TILE)).join('');
  const m = `<g transform='translate(${TAIL_MUSHROOM_X} ${h - TILE - 26})'><g transform='scale(1.300)'>${mushroom(BANNER)}</g></g>`;
  return svg(w, h, blocks + m);
}

/** One hill with a lighter rim and two dot eyes. */
function hill(x: number, w: number, top: number, base: number, fill: string, rim: string, eye: string, er: readonly [number, number]): string {
  const l = x - w / 2, r = x + w / 2, k = top + (base - top) * 0.45;
  const d = `M${l} ${base}C${l + w * 0.08} ${k} ${x - w * 0.28} ${top} ${x} ${top}S${r - w * 0.08} ${k} ${r} ${base}Z`;
  const ey = top + (base - top) * 0.22, gap = er[0] * 3.2;
  return `<path d='${d}' fill='${fill}' stroke='${rim}' stroke-width='1.500'/>`
    + `<ellipse cx='${x - gap}' cy='${ey}' rx='${er[0]}' ry='${er[1]}' fill='${eye}'/><ellipse cx='${x + gap}' cy='${ey}' rx='${er[0]}' ry='${er[1]}' fill='${eye}'/>`;
}
const FAR = ['#101c74', '#2638a4', '#030722'] as const;
const NEAR = ['#0a1456', '#1e2e92', '#000'] as const;
/** The hills' tile: 24 of the ground's tiles wide, the far row and the near row in one picture. */
const HILLS_W = 384;
const HILLS_H = 96;
/**
 * The hills, for the glow: one tile holding both rows, repeated from the banner's right edge as the ground is, so the banner shows the
 * repeat as the early web's tiled backgrounds did (design, section 11). A hill that crosses the tile's edge is drawn at both ends of it,
 * so no seam shows.
 */
function hills(): string {
  const wrap = (x: number, w: number, draw: (x: number) => string) =>
    draw(x) + (x - w / 2 < 0 ? draw(x + HILLS_W) : '') + (x + w / 2 > HILLS_W ? draw(x - HILLS_W) : '');
  const far = wrap(112, 232, (x) => hill(x, 232, 6, 100, ...FAR, [2.4, 3.8])) + wrap(318, 140, (x) => hill(x, 140, 38, 100, ...FAR, [2, 3.2]));
  const near = wrap(228, 160, (x) => hill(x, 160, 42, 100, ...NEAR, [2.2, 3.4])) + wrap(14, 104, (x) => hill(x, 104, 58, 100, ...NEAR, [1.700, 2.800]));
  return `${cssImage(svg(HILLS_W, HILLS_H, far + near))} 100% 100% / ${HILLS_W}px ${HILLS_H}px repeat-x`;
}
/** The ground strip, tiled from the banner's right edge so the tail's blocks stand on its columns. */
function ground(): string {
  return `${cssImage(svg(TILE, TILE, block('blue')))} 100% 100% / ${TILE}px ${TILE}px repeat-x`;
}

/** Every token value of the theme drawn from this file. */
export function themeTokens(): Record<string, string> {
  const icon = (body: string) => cssImage(svg(24, 20, body));
  return {
    '--kb-folder-old': icon(mushroom(DIM)),
    '--kb-folder-new': icon(mushroom(LIT)),
    '--kb-folder-hot': icon(`<g>${mushroom(DIM)}</g>${FLAME}`),
    '--kb-folder-new-hot': icon(`<g>${mushroom(LIT)}</g>${FLAME}`),
    '--kb-banner-scene': `${cssImage(tailSvg())} 100% 100% / ${TAIL_COLS * TILE}px ${SCENE_CLEAR}px no-repeat, ${ground()}`,
    /* While the toy is on, it draws the ground, the blocks and the mushroom itself; the hills are the glow and stay. */
    '--kb-banner-scene-under-toy': 'none',
    /* The hills stand behind the words, so they are the glow (tokens.css: a layer over the ground, under the scene): darker than the
       ground, they only add contrast to the light words over them. */
    '--kb-banner-glow': hills(),
    '--kb-banner-scene-clear': `${SCENE_CLEAR}px`,
  };
}
