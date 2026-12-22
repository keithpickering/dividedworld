/**
 * Makes the two smaller copies of every raster art, and each instance's record of them
 * (docs/plans/2026-12-19-art-copies-design.md, section 2; what the copies and the record are is in tools/art-copies.mjs).
 * Run it after adding or changing any `art.webp`, and commit what it writes; tools/check-card-art.mjs fails until then.
 *
 *   node tools/make-art-copies.mjs [--root <directory>]     (default: the repository)
 *
 * The copies are committed rather than made by the build, so the build pays for no resize and a copy is seen in review.
 * Each is resized with @jsquash/resize (Lanczos3, in linear light, with alpha premultiplied, so a pack picture's
 * transparent ground does not darken its edge) and saved as lossy WebP with its alpha kept.
 *
 * It also removes what no art stands behind any more: the copies in a folder that has lost its `art.webp` (a card
 * redrawn as SVG), and the record of an instance with no raster art left. The guard refuses both, and nothing else
 * would take them away.
 *
 * Everything is made in memory first: a source that is not a whole, still WebP of 1080 by 1680, or a copy over its cap,
 * throws naming the file, and nothing is written or removed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { COPY_CAPS, COPY_WIDTHS, RECORD, artFolders, copyName, copySize, instanceNames, rasterFolders, sha256 } from './art-copies.mjs';
import { webpInfo } from './art-files.mjs';
import { canonicalJson } from './haze-assets.mjs';
import { initResize, initWebp } from './webp-wasm.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SOURCE = [1080, 1680];
const ENCODE = { quality: 82, alpha_quality: 100, exact: 0 };
const RESIZE = { method: 'lanczos3', premultiply: true, linearRGB: true };

/** A source's bytes, or a throw naming it when it is not the picture the copies are made from. */
function readSource(root, file) {
  const bytes = fs.readFileSync(path.join(root, file));
  const info = webpInfo(bytes);
  if ('fault' in info) throw new Error(`${file}: ${info.fault}`);
  if (info.width !== SOURCE[0] || info.height !== SOURCE[1]) throw new Error(`${file}: is ${info.width} by ${info.height}; a raster canvas is exactly ${SOURCE[0]} by ${SOURCE[1]}`);
  if (info.animated) throw new Error(`${file}: is animated; a card's art is a still image`);
  return bytes;
}

/**
 * Writes art-324.webp and art-648.webp beside every raster art (art.webp) under `root`'s instances
 * (ui/cards/<key>/, ui/packs/<key>/, ui/card-back/), and each instance's ui/art-copies.json.
 * Resolves to the repository-relative paths it wrote, sorted, and those it removed.
 * @param {string} root
 * @returns {Promise<{ readonly written: readonly string[], readonly removed: readonly string[] }>}
 */
export async function makeArtCopies(root) {
  const at = (instance, ...rest) => path.posix.join('instances', instance, 'ui', ...rest);
  const raster = rasterFolders(root);
  const sources = raster.map(({ instance, folder }) => ({ instance, folder, bytes: readSource(root, at(instance, folder, 'art.webp')) }));

  const { encode, decode } = await initWebp();
  const resize = await initResize();
  /** @type {Map<string, Buffer | string>} path -> what to write there */
  const writes = new Map();
  /** @type {Map<string, Record<string, Record<string, string>>>} instance -> its record */
  const records = new Map();
  for (const { instance, folder, bytes } of sources) {
    const image = await decode(bytes).catch((e) => {
      throw new Error(`${at(instance, folder, 'art.webp')}: cannot be decoded (${e.message})`);
    });
    const entry = { source: sha256(bytes) };
    for (const width of COPY_WIDTHS) {
      const [, height] = copySize(width);
      const file = at(instance, folder, copyName(width));
      const copy = Buffer.from(await encode(await resize(image, { ...RESIZE, width, height }), ENCODE));
      if (copy.length > COPY_CAPS[width]) throw new Error(`${file}: would be ${copy.length} bytes; it may be at most ${COPY_CAPS[width] / 1024} KB`);
      writes.set(file, copy);
      entry[width] = sha256(copy);
    }
    records.set(instance, { ...records.get(instance), [folder]: entry });
  }
  for (const [instance, record] of records) writes.set(at(instance, RECORD), `${canonicalJson(record)}\n`);

  const stale = [
    ...artFolders(root)
      .filter((f) => !raster.some((r) => r.instance === f.instance && r.folder === f.folder))
      .flatMap(({ instance, folder }) => COPY_WIDTHS.map((w) => at(instance, folder, copyName(w)))),
    ...instanceNames(root).filter((i) => !records.has(i)).map((i) => at(i, RECORD)),
  ].filter((file) => fs.existsSync(path.join(root, file)));

  for (const [file, body] of writes) fs.writeFileSync(path.join(root, file), body);
  for (const file of stale) fs.rmSync(path.join(root, file));
  return { written: [...writes.keys()].sort(), removed: stale.sort() };
}

async function main() {
  const i = process.argv.indexOf('--root');
  const root = path.resolve(i === -1 ? repoRoot : process.argv[i + 1]);
  const { written, removed } = await makeArtCopies(root);
  for (const file of written) console.log(`  wrote ${file}`);
  for (const file of removed) console.log(`  removed ${file}`);
  console.log(`  art copies: ${written.length} file(s) written, ${removed.length} removed`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
