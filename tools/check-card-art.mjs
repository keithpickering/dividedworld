/**
 * Guard: a card's art folder is complete, is the right shape, and holds nothing that runs.
 *
 * The SVG safety reading (rule 6 and the hostile cases) and the WebP header reading live in tools/art-files.mjs, which
 * tools/check-gear-art.mjs reads with too; the rules below say what each is held to here.
 *
 *   node tools/check-card-art.mjs [--root <directory>]     (default: the repository)
 *
 * The design is docs/plans/2026-11-05-card-template-plan.md (Task 2), and, for a raster canvas,
 * docs/plans/2026-11-11-rendered-card-art-design.md (section 3). An instance keeps a card's art in
 * `ui/cards/<key>/`: a canvas (`art.svg` or `art.webp`, exactly one), `mark.svg` (its small emblem)
 * and `art.json` (who made it, and under what license). Plain files directly in `ui/cards/` are not
 * folders and are not read here, and neither is any other file in a card's folder (a `scene.py`
 * beside its art, say), nor a folder whose name could not be a card's key (lowercase words joined by
 * hyphens): `__pycache__` or a dot-folder is a tool's leavings, not a card. Every card folder, of
 * every instance, must pass:
 *
 * 1. mark.svg and art.json are there, and exactly one canvas: art.svg or art.webp, not neither and
 *    not both;
 * 2. art.svg's root `svg` has a viewBox of four numbers, exactly `0 0 540 840`;
 * 3. mark.svg's viewBox is square;
 * 4. art.json parses, and its `credit` and `license` are non-empty strings;
 * 5. art.svg is at most 200 KB, art.webp at most 400 KB, mark.svg at most 20 KB, art.json at most 2 KB;
 * 6. nothing in either SVG runs or reaches out, read case-insensitively over the whole file: no
 *    `<script`, `<foreignObject` or `<image`; no attribute whose name starts `on`; no `@import`;
 *    every `href`, `xlink:href` and `url(` value starts with `#`;
 * 7. art.webp is a WebP, read by its header alone (nothing is decoded): a RIFF file of form WEBP
 *    whose first chunk is `VP8 `, `VP8L` or `VP8X`, whose width and height are exactly 1080 by 1680
 *    (twice the SVG canvas), and which is not animated (a `VP8X` file with its animation flag set).
 *    An image runs nothing in an `<img>`, so this is a shape check, not a safety one.
 *
 * Beyond the plan's list, for a hostile file (a card is shown through `<img>`, where a browser runs
 * and loads nothing, so this is the second wall, for an editor or a raw view): no `<!DOCTYPE` or
 * `<!ENTITY` (an entity can expand to a URL after the checks above read the file); no `xml:base`
 * (it re-bases a relative reference); no `<set>` or `<animate...>` whose attributeName is an href
 * (it writes one after load); and no numeric character reference (`&#x6a;`, `&#106;`) inside an
 * attribute value, since it hides a character from the reading above. Not caught: a CSS escape in
 * a `<style>` (`u\72l(`), a `values`/`to` computed some other way, anything a viewer does with
 * a `data-` attribute, and a character reference in a `<style>` that spells `url(`; none of these
 * runs inside an `<img>`. Text and comments are read as markup, deliberately: a false positive is
 * cheap and a miss is not.
 *
 * Not caught in a WebP: a right header over corrupt image data (the browser draws nothing, and a card
 * with no picture is still a whole card); an extended header that claims 1080 by 1680 over a frame of
 * another size, since only the first chunk is read; and EXIF or XMP chunks, which are inert in an `<img>`.
 *
 * A raster art (`art.webp` in a card's, a pack's or a back's folder) has two smaller copies beside it and a line in its
 * instance's record, `ui/art-copies.json` (tools/art-copies.mjs says what they are; tools/make-art-copies.mjs makes
 * them; docs/plans/2026-12-19-art-copies-design.md, section 2). Each copy is there, is a still WebP of exactly its size
 * (324 by 504, 648 by 1008), and is at most its cap (60 KB, 160 KB). The record is an object with one entry for each
 * raster folder and no other, holding exactly the SHA-256 of the `art.webp` (`source`) and of each copy (`324`,
 * `648`): a source that no longer matches was changed without making its copies again, and a copy that does not is not
 * the one the tool made. A folder with no `art.webp` holds no copy, and an instance with no raster art has no record.
 * The guard hashes and reads headers only, so it cannot tell that a copy shows the picture it was recorded against.
 *
 * An instance's card back is one folder, `ui/card-back/` (docs/plans/2026-11-11-rendered-card-back-design.md,
 * section 3), read where it exists: `art.svg` or `art.webp`, exactly one (the back of every card, with no separate back
 * for a hit pull), and `art.json`, as a card's. It has no `mark.svg`. Its picture is held to what a card's canvas is
 * (rules 2, 5, 6 and 7), and `art.json` to rule 4. But for a raster art's copies (above), any other file
 * in a back folder, as in a card's, is not read. A repository with no such folder passes.
 *
 * A pack's art is one folder too, `ui/packs/<key>/` (docs/plans/2026-11-12-booster-pack-render-design.md, section 5),
 * read where it exists, with the same key pattern. It is held to all a card's folder is (rules 1 to 7, with its own
 * sentence for what it holds: art.svg or art.webp, mark.svg and art.json, and it may hold relief.webp beside art.webp),
 * and then to `relief.webp` where there is one: at most 200 KB, a still WebP of exactly 540 by 840 (rule 7's header
 * reading, at half a card's raster), and only beside an `art.webp`, since the relief is the relief of a rendered pack.
 *
 * `cardArtFaults` is exported and reads only the root it is handed, so tools/test-card-art.mjs
 * drives it red over scratch folders. A repository with no card folder passes: there is nothing
 * to check, and no instance is named here.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { COPY_CAPS, COPY_WIDTHS, RECORD, artFolders, copyName, copySize, instanceNames, sha256 } from './art-copies.mjs';
import { read, rootFaults, safetyFaults, webpInfo } from './art-files.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const KB = 1024;
const CAPS = { 'art.svg': 200 * KB, 'art.webp': 400 * KB, 'relief.webp': 200 * KB, 'mark.svg': 20 * KB, 'art.json': 2 * KB };
const CANVAS = [0, 0, 540, 840];
const RASTER = [1080, 1680];
const RELIEF = [540, 840];

/** Faults of a WebP read by its header alone, decoding nothing: [] when it is a still image of `size` (1080 by 1680 unless said). */
function webpFaults(name, bytes, size = RASTER, what = 'a raster canvas') {
  const info = webpInfo(bytes);
  if ('fault' in info) return [`${name}: ${info.fault}`];
  const out = [];
  if (info.width !== size[0] || info.height !== size[1]) out.push(`${name}: is ${info.width} by ${info.height}; ${what} is exactly ${size[0]} by ${size[1]}`);
  if (info.animated) out.push(`${name}: is animated; a card's art is a still image`);
  return out;
}

/**
 * The faults of the canvas in a folder: `art.svg` or `art.webp`. Having neither is a fault, and so is having both (`holds` says what
 * the folder holds, for the first message); each file gets its cap, and an SVG its viewBox and safety, a WebP its header.
 */
function canvasFaults(dir, holds) {
  const out = [];
  const svg = 'art.svg';
  const webp = 'art.webp';
  const files = {};
  for (const f of [svg, webp]) {
    files[f] = read(path.join(dir, f));
    if (files[f] !== null && files[f].length > CAPS[f]) out.push(`${path.join(dir, f)}: is ${files[f].length} bytes; it may be at most ${CAPS[f] / KB} KB`);
  }
  const at = (f) => path.join(dir, f);
  if (files[svg] === null && files[webp] === null) out.push(`${dir}: missing a canvas; ${holds}`);
  if (files[svg] !== null && files[webp] !== null) out.push(`${dir}: holds ${svg} and ${webp}; a card has one canvas`);
  if (files[webp]) out.push(...webpFaults(at(webp), files[webp]));
  if (files[svg]) {
    const text = files[svg].toString('utf8');
    out.push(...rootFaults(at(svg), text, 'the canvas must be exactly 0 0 540 840', (b) => b.every((n, i) => n === CANVAS[i])));
    out.push(...safetyFaults(at(svg), text));
  }
  return out;
}

/** The faults of an `art.json` in a folder: present, JSON, `credit` and `license` non-empty strings. */
function manifestFaults(dir, holds) {
  const p = path.join(dir, 'art.json');
  const bytes = read(p);
  if (bytes === null) return [`${p}: missing; ${holds}`];
  const out = [];
  if (bytes.length > CAPS['art.json']) out.push(`${p}: is ${bytes.length} bytes; it may be at most ${CAPS['art.json'] / KB} KB`);
  let data;
  try {
    data = JSON.parse(bytes.toString('utf8'));
  } catch (e) {
    out.push(`${p}: is not JSON (${e.message})`);
  }
  if (data !== undefined) {
    for (const k of ['credit', 'license']) {
      if (data === null || typeof data !== 'object' || typeof data[k] !== 'string' || data[k].trim() === '') out.push(`${p}: ${k} must be a non-empty string`);
    }
  }
  return out;
}

const CARD_HOLDS = "a card's art folder holds art.svg or art.webp, mark.svg and art.json";
const BACK_HOLDS = "a card back's folder holds art.svg or art.webp and art.json";

const PACK_HOLDS = "a pack's art folder holds art.svg or art.webp, mark.svg and art.json, and may hold relief.webp beside art.webp";

/** The faults of one card folder, or (with `holds` a pack's sentence) the part of a pack folder that is a card's. */
function folderFaults(dir, holds = CARD_HOLDS) {
  const out = canvasFaults(dir, holds);
  const mark = read(path.join(dir, 'mark.svg'));
  if (mark === null) out.push(`${path.join(dir, 'mark.svg')}: missing; ${holds}`);
  else {
    if (mark.length > CAPS['mark.svg']) out.push(`${path.join(dir, 'mark.svg')}: is ${mark.length} bytes; it may be at most ${CAPS['mark.svg'] / KB} KB`);
    const text = mark.toString('utf8');
    out.push(...rootFaults(path.join(dir, 'mark.svg'), text, 'the mark must be square', (b) => b[2] > 0 && b[2] === b[3]));
    out.push(...safetyFaults(path.join(dir, 'mark.svg'), text));
  }
  out.push(...manifestFaults(dir, holds));
  return out;
}

/**
 * The faults of one pack folder: all a card's folder is held to, and `relief.webp` where it exists, which is the
 * relief of a rendered pack: at most 200 KB, a still WebP of 540 by 840, and only beside an `art.webp`.
 */
function packFaults(dir) {
  const out = folderFaults(dir, PACK_HOLDS);
  const p = path.join(dir, 'relief.webp');
  const relief = read(p);
  if (relief === null) return out;
  if (relief.length > CAPS['relief.webp']) out.push(`${p}: is ${relief.length} bytes; it may be at most ${CAPS['relief.webp'] / KB} KB`);
  out.push(...webpFaults(p, relief, RELIEF));
  if (read(path.join(dir, 'art.webp')) === null) out.push(`${p}: relief.webp is the relief of a rendered pack; this folder has no art.webp`);
  return out;
}

/** The faults of an instance's card-back folder: the back's canvas and art.json. */
function backFaults(dir) {
  return [...canvasFaults(dir, BACK_HOLDS), ...manifestFaults(dir, BACK_HOLDS)];
}

/** Every art folder of one kind (`cards`, `packs` or `card-back`) under a root, as a path. */
const foldersOf = (root, kind) => artFolders(root).filter((f) => f.kind === kind).map((f) => path.join(root, 'instances', f.instance, 'ui', f.folder));
const cardFolders = (root) => foldersOf(root, 'cards');
const packFolders = (root) => foldersOf(root, 'packs');
const backFolders = (root) => foldersOf(root, 'card-back');

const REMAKE = 'run node tools/make-art-copies.mjs';

/** The faults of one raster folder's copies: each there, under its cap, a still WebP of its size. */
function copyFaults(dir) {
  const out = [];
  for (const width of COPY_WIDTHS) {
    const p = path.join(dir, copyName(width));
    const bytes = read(p);
    if (bytes === null) {
      out.push(`${p}: missing; ${REMAKE}`);
      continue;
    }
    if (bytes.length > COPY_CAPS[width]) out.push(`${p}: is ${bytes.length} bytes; it may be at most ${COPY_CAPS[width] / KB} KB`);
    out.push(...webpFaults(p, bytes, copySize(width), 'this copy'));
  }
  return out;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The faults of one raster folder's entry in the record: its keys, and each hash against the file it names. */
function entryFaults(record, key, entry, dir) {
  if (!isObject(entry)) return [`${record}: the entry for ${key} is not an object; ${REMAKE}`];
  const out = [];
  const files = { source: 'art.webp', ...Object.fromEntries(COPY_WIDTHS.map((w) => [w, copyName(w)])) };
  for (const k of Object.keys(entry)) {
    if (!Object.hasOwn(files, k)) out.push(`${record}: the entry for ${key} has the key "${k}", which it does not take; ${REMAKE}`);
  }
  for (const [k, name] of Object.entries(files)) {
    if (typeof entry[k] !== 'string') {
      out.push(`${record}: the entry for ${key} has no "${k}" hash; ${REMAKE}`);
      continue;
    }
    const bytes = read(path.join(dir, name));
    if (bytes === null || sha256(bytes) === entry[k]) continue;
    const said = k === 'source' ? 'changed after its copies were made' : 'is not the file the record holds';
    out.push(`${path.join(dir, name)}: ${said}; ${REMAKE}`);
  }
  return out;
}

/** The faults of one instance's record against its raster folders (`keys`, relative to its `ui/`). */
function recordFaults(ui, keys) {
  const p = path.join(ui, RECORD);
  const bytes = read(p);
  if (bytes === null) return keys.length ? [`${p}: missing; ${REMAKE}`] : [];
  let record;
  try {
    record = JSON.parse(bytes.toString('utf8'));
  } catch (e) {
    return [`${p}: is not JSON (${e.message}); ${REMAKE}`];
  }
  if (!isObject(record)) return [`${p}: is not an object of folder entries; ${REMAKE}`];
  const out = [];
  for (const key of keys) {
    if (!Object.hasOwn(record, key)) out.push(`${p}: has no entry for ${key}; ${REMAKE}`);
    else out.push(...entryFaults(p, key, record[key], path.join(ui, key)));
  }
  for (const key of Object.keys(record)) if (!keys.includes(key)) out.push(`${p}: has an entry for ${key}, which holds no art.webp; ${REMAKE}`);
  if (keys.length === 0 && out.length === 0) out.push(`${p}: no folder here holds an art.webp, so there is no record; ${REMAKE}`);
  return out;
}

/** Every fault in the copies and records under a root. */
function artCopyFaults(root) {
  const out = [];
  const ui = (instance) => path.join(root, 'instances', instance, 'ui');
  const raster = [];
  for (const { instance, folder } of artFolders(root)) {
    const dir = path.join(ui(instance), folder);
    if (read(path.join(dir, 'art.webp')) !== null) {
      raster.push({ instance, folder });
      out.push(...copyFaults(dir));
      continue;
    }
    for (const width of COPY_WIDTHS) {
      const p = path.join(dir, copyName(width));
      if (fs.existsSync(p)) out.push(`${p}: is a copy of an art.webp, and this folder has none; ${REMAKE}`);
    }
  }
  for (const instance of instanceNames(root)) out.push(...recordFaults(ui(instance), raster.filter((r) => r.instance === instance).map((r) => r.folder)));
  return out;
}

/**
 * Every fault in the card-art, pack and card-back folders under a root, and in the copies and records of their raster
 * art: a list of lines, each naming the file and the rule it broke; empty when all is well.
 * @param {string} root
 */
export function cardArtFaults(root) {
  return [...cardFolders(root).map((d) => folderFaults(d)).flat(), ...packFolders(root).flatMap(packFaults), ...backFolders(root).flatMap(backFaults), ...artCopyFaults(root)];
}

function main() {
  const i = process.argv.indexOf('--root');
  const root = path.resolve(i === -1 ? repoRoot : process.argv[i + 1]);
  const faults = cardArtFaults(root);
  const rel = (s) => s.split(root + path.sep).join('');
  if (faults.length) {
    console.error(`  card art: ${faults.length} fault(s):`);
    for (const f of faults) console.error(`    ${rel(f)}`);
    process.exit(1);
  }
  console.log(`  card art: ${cardFolders(root).length} card folder(s), ${packFolders(root).length} pack folder(s) and ${backFolders(root).length} card back folder(s) hold a canvas and a manifest, on the right canvas, running nothing, each raster art with its copies`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
