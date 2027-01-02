/**
 * Paints Divided World's six ready-made sprites with the staff's canvas (`engine/system/canvas.ts`), each at four times its size on a
 * colored ground, and writes `sprites.png` for the owner to look at. A canvas pixel is two of the file's, as the site shows a drawing.
 *
 * Run from the repository root: node --experimental-strip-types docs/research/2027-01-02-staff-drawings/sprites.mjs
 */
import { writeFileSync } from 'node:fs';
import { CANVAS, paint } from '../../../engine/system/canvas.ts';
import { encodePng } from '../../../supabase/functions/_shared/pictures/png.ts';
import { drawing } from '../../../instances/divided-world/system/drawing.ts';

const SOURCES = [`bg #3a7bd5
put wiggler 14 4 4
text 14 142 1 #ffffff none wiggler
put wiggler-body 14 158 4
text 14 210 1 #ffffff none wiggler-body
put wiggler-body-angry 102 158 4
text 102 210 1 #ffffff none wiggler-body-angry`, `bg #3a7bd5
put wiggler-head 24 20 4
text 24 122 1 #ffffff none wiggler-head
put wiggler-head-angry 136 20 4
text 136 122 1 #ffffff none wiggler-head-angry
put wiggler-foot 24 158 4
text 24 210 1 #ffffff none wiggler-foot`];

const width = CANVAS.width * SOURCES.length;
const rgba = new Uint8Array(width * CANVAS.height * 4);
const placed = new Set();
SOURCES.forEach((source, i) => {
  const picture = paint(source, { ready: drawing.sprites, own: [] });
  if (picture.skipped.length > 0) throw new Error(JSON.stringify(picture.skipped));
  picture.ready.forEach((name) => placed.add(name));
  for (let y = 0; y < CANVAS.height; y++) {
    rgba.set(picture.rgba.subarray(y * CANVAS.width * 4, (y + 1) * CANVAS.width * 4), (y * width + i * CANVAS.width) * 4);
  }
});
const missing = drawing.sprites.filter((s) => !placed.has(s.name));
if (missing.length > 0) throw new Error(`not painted: ${missing.map((s) => s.name).join(', ')}`);
writeFileSync('docs/research/2027-01-02-staff-drawings/sprites.png', await encodePng(rgba, width, CANVAS.height, 2));
