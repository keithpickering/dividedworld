/**
 * Guard: the committed bar face is the one tools/make-bar-face.mjs writes from the glyph table.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning tools/check-bar-face.mjs
 *
 * engine/ui/postbit/bar-face.otf is made from `GLYPHS` in engine/rules/bar-face.ts (docs/plans/2026-12-13-group-bars-design.md). This
 * rebuilds it in memory with the same builder the make tool uses and fails when the committed file is missing or differs by a byte,
 * naming `node tools/make-bar-face.mjs`. It reads only repository files, so no database question arises.
 *
 * `barFaceFaults` takes the glyph table and the font's path, so tools/test-bar-face.mjs drives it red on a changed glyph, a removed
 * glyph and a missing file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FONT_FILE, GLYPHS, buildBarFace } from './make-bar-face.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The faults of the committed font against a glyph table, as lines.
 * @param {{ glyphs: Readonly<Record<string, readonly string[]>>, fontPath: string }} args
 * @returns {string[]}
 */
export function barFaceFaults({ glyphs, fontPath }) {
  const again = 'node tools/make-bar-face.mjs writes it again';
  if (!fs.existsSync(fontPath)) return [`${FONT_FILE}: missing; ${again}`];
  const had = fs.readFileSync(fontPath);
  const want = buildBarFace(glyphs);
  if (!had.equals(want)) return [`${FONT_FILE}: is not what the glyph table in engine/rules/bar-face.ts builds (${had.length} bytes committed, ${want.length} built); ${again}`];
  return [];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const faults = barFaceFaults({ glyphs: GLYPHS, fontPath: path.join(repoRoot, FONT_FILE) });
  for (const f of faults) console.error(f);
  if (faults.length) process.exit(1);
  console.log(`check-bar-face: ${FONT_FILE} is what tools/make-bar-face.mjs writes`);
}
