/**
 * Paints the drawings in this folder with the staff's canvas (`engine/system/canvas.ts`) and writes them as PNGs, for the owner to look
 * at. A canvas pixel is four of the file's: the site shows a drawing at twice its size, and a dense screen doubles that again.
 *
 * Run from the repository root: node --experimental-strip-types docs/research/2027-01-02-staff-drawings/draw.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { CANVAS, paint } from '../../../engine/system/canvas.ts';
import { decodePng, encodePng } from '../../../supabase/functions/_shared/pictures/png.ts';

const HERE = 'docs/research/2027-01-02-staff-drawings';
const BY = 4;
const GAP = 4;

/**
 * The Wiggler pieces the trial's drawings name, cut from Divided World's own sheet at the boxes the plan's Task 3 gives. The sheet's
 * white ground is see-through where it reaches the box's edge, and in the gaps between the legs, which are `holes` from the box's corner.
 */
const sheet = await decodePng(new Uint8Array(readFileSync('instances/divided-world/ui/adflock/toys/wiggler/wiggler-sprites.png')));
const KEYS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
function cut(name, left, top, width, height, holes = []) {
  const colorAt = (x, y) => {
    const at = ((top + y) * sheet.width + left + x) * 4;
    return sheet.rgba[at + 3] === 0 ? '#ffffff' : `#${Buffer.from(sheet.rgba.subarray(at, at + 3)).toString('hex')}`;
  };
  const clear = new Set();
  const look = [...holes];
  for (let x = 0; x < width; x++) look.push([x, 0], [x, height - 1]);
  for (let y = 0; y < height; y++) look.push([0, y], [width - 1, y]);
  while (look.length > 0) {
    const [x, y] = look.pop();
    if (x < 0 || y < 0 || x >= width || y >= height || clear.has(`${x} ${y}`) || colorAt(x, y) !== '#ffffff') continue;
    clear.add(`${x} ${y}`);
    look.push([x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]);
  }
  const keys = new Map();
  const rows = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
    if (clear.has(`${x} ${y}`)) return '.';
    const color = colorAt(x, y);
    if (!keys.has(color)) keys.set(color, KEYS[keys.size]);
    return keys.get(color);
  }).join(''));
  return { name, about: name, rows, colors: Object.fromEntries([...keys].map(([color, key]) => [key, color])) };
}
const sprites = { ready: [cut('wiggler', 28, 118, 57, 34, [[28, 22], [37, 22], [46, 22]]), cut('wiggler-head-angry', 56, 221, 22, 24)], own: [] };

/** Pictures side by side on a gray ground, `across` to a row. */
async function write(file, pictures, across) {
  const down = Math.ceil(pictures.length / across);
  const width = across * (CANVAS.width + GAP) + GAP, height = down * (CANVAS.height + GAP) + GAP;
  const rgba = new Uint8Array(width * height * 4).fill(255).map((v, i) => (i % 4 === 3 ? v : 40));
  pictures.forEach((picture, i) => {
    const left = GAP + (i % across) * (CANVAS.width + GAP), top = GAP + Math.floor(i / across) * (CANVAS.height + GAP);
    for (let y = 0; y < CANVAS.height; y++) {
      rgba.set(picture.subarray(y * CANVAS.width * 4, (y + 1) * CANVAS.width * 4), ((top + y) * width + left) * 4);
    }
  });
  writeFileSync(`${HERE}/${file}`, await encodePng(rgba, width, height, BY));
}
function painted(name) {
  const { rgba, marks, skipped } = paint(readFileSync(`${HERE}/${name}.txt`, 'utf8'), sprites);
  console.log(`${name}: ${marks} marks, ${skipped.length} skipped`, ...skipped.map((s) => `\n  ${s.line}: ${s.text} (${s.why})`));
  return rgba;
}
await write('canvas-letters.png', [painted('letters')], 1);
await write('canvas-trial.png', ['level-first', 'level-fixed', 'title-first', 'title-fixed', 'doodle-first', 'doodle-fixed'].map(painted), 2);
await write('canvas-hand.png', ['hand-level', 'hand-form', 'hand-chart'].map(painted), 1);
