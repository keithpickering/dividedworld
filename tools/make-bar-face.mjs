/**
 * Makes the bar's face: the pixel lettering a group's rank bar is drawn in, as a font file.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning tools/make-bar-face.mjs
 *
 * The glyphs are `GLYPHS` in engine/rules/bar-face.ts (drawn for docs/plans/2026-12-13-group-bars-design.md); this writes
 * engine/ui/postbit/bar-face.otf from them, and tools/check-bar-face.mjs fails the build when the committed file is not what this
 * would write. Family "KayfaBB Bar", 800 font units to the em and 100 to an art pixel, so a `font-size` of 16px draws an art pixel
 * as two screen pixels. Each run of ink in a row is one rectangle; a glyph's advance is its width plus one pixel. Every glyph is
 * mapped at its capital, and each letter also at its lowercase code point. The baseline is under the fifth row (ascender 500,
 * descender -100, no line gap). The file's dates are fixed, so two runs write the same bytes.
 *
 * `buildBarFace(glyphs)` is the one builder, shared with the check, and returns the file's bytes. It reads only what it is handed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import opentype from 'opentype.js';
// @ts-expect-error: node runs the .ts file itself (--experimental-strip-types); tsconfig.tools.json cannot import a .ts path
import { GLYPHS } from '../engine/rules/bar-face.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const FONT_FILE = 'engine/ui/postbit/bar-face.otf';
export { GLYPHS };
const PIXEL = 100;
const ROWS = 5;
/** Font units to the em: 800, so a `font-size` of 16px draws an art pixel as two screen pixels. */
const EM = 800;
/** 2020-01-01T00:00:00Z, seconds since the Unix epoch: the one date the file carries. */
const FIXED_DATE = 1577836800;

/**
 * The font's bytes for a table of glyphs ({ character: 5 rows of '#' and '.' }).
 * @param {Readonly<Record<string, readonly string[]>>} glyphs
 * @returns {Buffer}
 */
export function buildBarFace(glyphs) {
  const notdef = new opentype.Path();
  for (const [x0, y0, x1, y1] of [[PIXEL, 0, 5 * PIXEL, ROWS * PIXEL], [2 * PIXEL, PIXEL, 4 * PIXEL, (ROWS - 1) * PIXEL]]) {
    const outer = x0 === PIXEL;
    // Outer clockwise, inner counter-clockwise, so the frame is a ring.
    const pts = outer ? [[x0, y0], [x0, y1], [x1, y1], [x1, y0]] : [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    pts.forEach(([x, y], i) => (i === 0 ? notdef.moveTo(x, y) : notdef.lineTo(x, y)));
    notdef.close();
  }
  const out = [new opentype.Glyph({ name: '.notdef', unicode: undefined, advanceWidth: 600, path: notdef })];
  for (const [ch, rows] of Object.entries(glyphs)) {
    if (rows.length !== ROWS || rows.some((row) => row.length !== rows[0].length)) {
      throw new Error(`glyph ${JSON.stringify(ch)} is not ${ROWS} rows of one length`);
    }
    const outline = new opentype.Path();
    rows.forEach((row, r) => {
      const top = (ROWS - r) * PIXEL;
      for (const m of row.matchAll(/#+/g)) {
        const x0 = m.index * PIXEL;
        const x1 = (m.index + m[0].length) * PIXEL;
        // Clockwise in a y-up outline, which is what CFF fills.
        outline.moveTo(x0, top - PIXEL);
        outline.lineTo(x0, top);
        outline.lineTo(x1, top);
        outline.lineTo(x1, top - PIXEL);
        outline.close();
      }
    });
    const points = [ch.codePointAt(0)];
    if (ch.toLowerCase() !== ch) points.push(ch.toLowerCase().codePointAt(0));
    out.push(new opentype.Glyph({
      name: ch === ' ' ? 'space' : `u${points[0].toString(16).toUpperCase().padStart(4, '0')}`,
      unicode: points[0],
      unicodes: points,
      advanceWidth: (rows[0].length + 1) * PIXEL,
      path: outline,
    }));
  }
  const font = new opentype.Font({
    familyName: 'KayfaBB Bar',
    styleName: 'Regular',
    unitsPerEm: EM,
    ascender: ROWS * PIXEL,
    descender: -PIXEL,
    createdTimestamp: FIXED_DATE,
    glyphs: out,
  });
  // The head table stamps `modified` with the clock and the encoder offers no way to set it, so the clock is the fixed date while it writes.
  const RealDate = globalThis.Date;
  const FixedDate = class extends RealDate {
    /** @param {any[]} args */
    constructor(...args) {
      // @ts-expect-error: Date's constructor overloads do not take a spread
      super(...(args.length === 0 ? [FIXED_DATE * 1000] : args));
    }
    static now() {
      return FIXED_DATE * 1000;
    }
  };
  globalThis.Date = /** @type {DateConstructor} */ (/** @type {unknown} */ (FixedDate));
  try {
    return Buffer.from(font.toArrayBuffer());
  } finally {
    globalThis.Date = RealDate;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const bytes = buildBarFace(GLYPHS);
  fs.writeFileSync(path.join(repoRoot, FONT_FILE), bytes);
  console.log(`${FONT_FILE}: ${Object.keys(GLYPHS).length} glyphs, ${bytes.length} bytes`);
}
