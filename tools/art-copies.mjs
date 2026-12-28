/**
 * What the two smaller copies of a raster art are, held once for tools/make-art-copies.mjs, which makes them, and
 * tools/check-card-art.mjs, which holds them to their source (docs/plans/2026-12-19-art-copies-design.md, section 2).
 *
 * A raster art (`art.webp`, 1080 by 1680) is drawn at a fraction of its size almost everywhere, and a browser decodes
 * all of it each time. So each one has a copy of 324 by 504 and one of 648 by 1008 beside it, and each instance a
 * record, `ui/art-copies.json`, of what every copy was made from and what it is:
 *
 *   { "cards/<key>": { "source": <SHA-256 of art.webp>, "324": <of art-324.webp>, "648": <of art-648.webp> } }
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { KEY } from './art-files.mjs';

export const COPY_WIDTHS = [324, 648];
export const copyName = (width) => `art-${width}.webp`;
/** The art is 9:14, so both widths give whole pixels. */
export const copySize = (width) => [width, (width * 14) / 9];
export const COPY_CAPS = { 324: 60 * 1024, 648: 160 * 1024 };
export const RECORD = 'art-copies.json';
/** SHA-256, hex. */
export const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

const isDirectory = (p) => fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() === true;

/** The names of a root's instances, sorted. */
export function instanceNames(root) {
  const inst = path.join(root, 'instances');
  if (!isDirectory(inst)) return [];
  return fs.readdirSync(inst, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
}

/**
 * Every art folder of every instance, as `{ instance, folder, kind }` with `folder` relative to the instance's `ui/`:
 * `cards/<key>`, `packs/<key>` and `card-back`, each where it exists, whatever it holds. A folder whose name could not
 * be a card's key is a tool's leavings (Python's `__pycache__` when a scene is run, a dot-folder) and is not listed
 * (the owner, 2026-11-11).
 */
export function artFolders(root) {
  const out = [];
  for (const instance of instanceNames(root)) {
    const ui = path.join(root, 'instances', instance, 'ui');
    for (const kind of ['cards', 'packs']) {
      const dir = path.join(ui, kind);
      if (!isDirectory(dir)) continue;
      const keys = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && KEY.test(d.name)).map((d) => d.name).sort();
      for (const key of keys) out.push({ instance, folder: `${kind}/${key}`, kind });
    }
    if (isDirectory(path.join(ui, 'card-back'))) out.push({ instance, folder: 'card-back', kind: 'card-back' });
  }
  return out;
}

/** The art folders that hold an `art.webp`, the ones that have copies: `{ instance, folder }`. */
export function rasterFolders(root) {
  return artFolders(root)
    .filter(({ instance, folder }) => fs.existsSync(path.join(root, 'instances', instance, 'ui', folder, 'art.webp')))
    .map(({ instance, folder }) => ({ instance, folder }));
}
