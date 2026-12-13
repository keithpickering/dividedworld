/**
 * Tune It Out's rendered art (docs/plans/2026-12-13-tune-it-out-renders-plan.md, Task 1; the pipeline is
 * docs/research/2026-12-13-tune-it-out-renders/tune-set.py and pack.py): every picture the plan lists is in art/, every picture the
 * stylesheet names under art/ is there too, the manifest's strip is whole numbers above zero (the page's `knobFrame` divides by them),
 * each picture's pixel size is its box in the plan's table times the manifest's `px` and none is animated (the WebP headers are read with
 * tools/art-files.mjs, nothing is decoded), and the folder's pictures total at most 400 KB. `artFaults` is pure over the stylesheet, the manifest and a way to read a folder,
 * so the last test drives it red with a missing picture, a fractional strip and a folder that is too big.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { webpInfo } from '../../../../tools/art-files.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const art = path.join(here, 'art');
const BUDGET = 400 * 1024;
const PICTURES = [
  'wood-v.webp', 'wood-h.webp', 'plate-v.webp', 'plate-h.webp', 'lamp-v.webp', 'lamp-h.webp',
  'knob.webp', 'pointer.webp', 'grille.webp', 'bezel.webp', 'glass.webp',
];

interface Manifest {
  px: number;
  knob: { flutes: number; frames: number; box: number };
  lamp: { box: number };
  plates: Record<'v' | 'h', { frame: [number, number] }>;
  grille: { frame: [number, number] };
  bezel: { box: number };
}
interface Folder { names: string[]; size: (name: string) => number; info: (name: string) => { width: number; height: number; animated: boolean } | { fault: string } }

/** Each picture's size in pixels, from the plan's table: its box in units times px (the wood and the glass are the plan's own boxes). */
export function expected(m: Manifest): Record<string, [number, number]> {
  const at = (w: number, h: number): [number, number] => [Math.round(w * m.px), Math.round(h * m.px)];
  return {
    'wood-v.webp': at(128, 256), 'wood-h.webp': at(256, 128),
    'plate-v.webp': at(...m.plates.v.frame), 'plate-h.webp': at(...m.plates.h.frame),
    'lamp-v.webp': at(m.lamp.box, m.lamp.box), 'lamp-h.webp': at(m.lamp.box, m.lamp.box),
    'knob.webp': at(m.knob.frames * m.knob.box, m.knob.box), 'pointer.webp': at(64, 64),
    'grille.webp': at(...m.grille.frame), 'bezel.webp': at(m.bezel.box, m.bezel.box), 'glass.webp': at(160, 120),
  };
}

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
  if (Number.isInteger(manifest.px) && manifest.px > 0) {
    for (const [name, [w, h]] of Object.entries(expected(manifest))) {
      if (!folder.names.includes(name)) continue;
      const info = folder.info(name);
      if ('fault' in info) { out.push(`${name}: ${info.fault}`); continue; }
      if (info.width !== w) out.push(`${name}: is ${info.width} px wide, not ${w}`);
      if (info.height !== h) out.push(`${name}: is ${info.height} px tall, not ${h}`);
      if (info.animated) out.push(`${name}: is animated; art is one still image`);
    }
  } else out.push(`manifest.px is ${String(manifest.px)}, not a whole number above zero`);
  const total = folder.names.filter((n) => n.endsWith('.webp')).reduce((sum, n) => sum + folder.size(n), 0);
  if (total > BUDGET) out.push(`the pictures total ${total} bytes, over the ${BUDGET} budget`);
  return out;
}

const css = fs.readFileSync(path.join(here, 'tune-it-out.css'), 'utf8');
const real: Folder = {
  names: fs.existsSync(art) ? fs.readdirSync(art) : [],
  size: (name) => fs.statSync(path.join(art, name)).size,
  info: (name) => webpInfo(fs.readFileSync(path.join(art, name))),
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

test('the guard is red on a missing picture, a stylesheet naming one that is not there, a fractional strip, a picture of the wrong size or px, an animated picture and art that is too big', () => {
  const good: Manifest = { px: 3, knob: { flutes: 12, frames: 15, box: 64 }, lamp: { box: 56 }, plates: { v: { frame: [112, 232] }, h: { frame: [280, 108] } }, grille: { frame: [112, 76] }, bezel: { box: 120 } };
  const sizes = expected(good);
  const info = (name: string) => ({ width: sizes[name]![0], height: sizes[name]![1], animated: false });
  const folder: Folder = { names: [...PICTURES, 'manifest.json'], size: () => 1000, info };
  assert.deepEqual(artFaults('', good, folder), []);
  assert.deepEqual(artFaults('', good, { ...folder, names: PICTURES.slice(1) }), ['wood-v.webp: is not in art/, and the plan lists it']);
  assert.deepEqual(artFaults('a { background: url(art/nope.webp); }', good, folder), ['nope.webp: is not in art/, and the stylesheet names it']);
  assert.equal(artFaults('', { ...good, knob: { ...good.knob, flutes: 12.5 } }, folder).length, 1);
  assert.equal(artFaults('', { ...good, knob: { ...good.knob, frames: 0 } }, folder).filter((l) => l.startsWith('manifest.knob')).length, 1);
  assert.equal(artFaults('', { ...good, knob: {} } as Manifest, folder).filter((l) => l.startsWith('manifest.knob')).length, 2);
  const wrongSize = artFaults('', good, { ...folder, info: (n) => (n === 'bezel.webp' ? { ...info(n), width: 361 } : info(n)) });
  assert.deepEqual(wrongSize, ['bezel.webp: is 361 px wide, not 360']);
  const wrongPx = artFaults('', { ...good, px: 2 }, folder);
  assert.ok(wrongPx.length >= PICTURES.length - 1 && wrongPx.every((l) => / px (wide|tall), not /u.test(l)), wrongPx.join('\n'));
  const moving = artFaults('', good, { ...folder, info: (n) => ({ ...info(n), animated: n === 'knob.webp' }) });
  assert.deepEqual(moving, ['knob.webp: is animated; art is one still image']);
  const share = (extra: number) => (n: string) => (n === 'knob.webp' ? BUDGET - (PICTURES.length - 1) + extra : 1);
  assert.deepEqual(artFaults('', good, { ...folder, size: share(0) }), [], 'a folder of exactly the budget is within it');
  const fat = artFaults('', good, { ...folder, size: share(1) });
  assert.deepEqual(fat, [`the pictures total ${BUDGET + 1} bytes, over the ${BUDGET} budget`]);
});
