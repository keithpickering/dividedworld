/**
 * Tune It Out's rendered art (docs/plans/2026-12-13-tune-it-out-renders-plan.md, Task 1; the pipeline is
 * docs/research/2026-12-13-tune-it-out-renders/tune-set.py and pack.py): every picture the plan lists is in art/, every picture the
 * stylesheet names under art/ is there too, the manifest's strip is whole numbers above zero (the page's `knobFrame` divides by them),
 * and the folder's pictures total at most 400 KB. `artFaults` is pure over the stylesheet, the manifest and a way to read a folder,
 * so the last test drives it red with a missing picture, a fractional strip and a folder that is too big.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const art = path.join(here, 'art');
const BUDGET = 400 * 1024;
const PICTURES = [
  'wood-v.webp', 'wood-h.webp', 'plate-v.webp', 'plate-h.webp', 'lamp-v.webp', 'lamp-h.webp',
  'knob.webp', 'pointer.webp', 'grille.webp', 'bezel.webp', 'glass.webp',
];

interface Manifest { knob: { flutes: number; frames: number } }
interface Folder { names: string[]; size: (name: string) => number }

/** Every fault of the art, as lines naming the file and the predicate; [] when all is well. */
export function artFaults(css: string, manifest: Manifest, folder: Folder): string[] {
  const out: string[] = [];
  const named = [...css.matchAll(/art\/([\w.-]+)/gu)].map((m) => m[1]!);
  for (const name of [...new Set([...PICTURES, ...named])]) {
    if (!folder.names.includes(name)) out.push(`${name}: is not in art/${named.includes(name) ? ', and the stylesheet names it' : ', and the plan lists it'}`);
  }
  for (const key of ['flutes', 'frames'] as const) {
    const n = manifest.knob?.[key];
    if (!Number.isInteger(n) || n <= 0) out.push(`manifest.knob.${key} is ${String(n)}, not a whole number above zero`);
  }
  const total = folder.names.filter((n) => n.endsWith('.webp')).reduce((sum, n) => sum + folder.size(n), 0);
  if (total > BUDGET) out.push(`the pictures total ${total} bytes, over the ${BUDGET} budget`);
  return out;
}

const css = fs.readFileSync(path.join(here, 'tune-it-out.css'), 'utf8');
const real: Folder = {
  names: fs.existsSync(art) ? fs.readdirSync(art) : [],
  size: (name) => fs.statSync(path.join(art, name)).size,
};
const manifest: Manifest = fs.existsSync(path.join(art, 'manifest.json'))
  ? JSON.parse(fs.readFileSync(path.join(art, 'manifest.json'), 'utf8'))
  : ({} as Manifest);

test('every picture the plan lists and the stylesheet names is in art/, the strip is whole numbers, and the pictures total at most 400 KB', () => {
  assert.deepEqual(artFaults(css, manifest, real), []);
});

test('licenses.json lists every picture, as CC0 by Divided World', () => {
  const [entry] = JSON.parse(fs.readFileSync(path.join(art, 'licenses.json'), 'utf8')) as { files: string[]; maker: string; terms: { name: string } }[];
  assert.deepEqual([...entry!.files].sort(), real.names.filter((n) => n.endsWith('.webp')).sort());
  assert.equal(entry!.maker, 'Divided World');
  assert.equal(entry!.terms.name, 'CC0 1.0');
});

test('the guard is red on a missing picture, a stylesheet naming one that is not there, a fractional strip and art that is too big', () => {
  const folder: Folder = { names: [...PICTURES, 'manifest.json'], size: () => 1000 };
  const good: Manifest = { knob: { flutes: 12, frames: 15 } };
  assert.deepEqual(artFaults('', good, folder), []);
  assert.deepEqual(artFaults('', good, { ...folder, names: PICTURES.slice(1) }), ['wood-v.webp: is not in art/, and the plan lists it']);
  assert.deepEqual(artFaults('a { background: url(art/nope.webp); }', good, folder), ['nope.webp: is not in art/, and the stylesheet names it']);
  assert.equal(artFaults('', { knob: { flutes: 12.5, frames: 15 } }, folder).length, 1);
  assert.equal(artFaults('', { knob: { flutes: 12, frames: 0 } }, folder).length, 1);
  assert.equal(artFaults('', {} as Manifest, folder).length, 2);
  const fat = artFaults('', good, { ...folder, size: () => BUDGET });
  assert.ok(fat.some((l) => l.includes(`over the ${BUDGET} budget`)), fat.join('\n'));
});
