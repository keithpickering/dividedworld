/**
 * Guard: an instance's baked haze is there, is what the manifest says it is, and was made from the sources that decide its pixels.
 *
 *   node tools/check-haze-assets.mjs [--root <directory>]     (default: the repository)
 *
 * The haze is drawn when the site is built and never in the player's browser (#1510), by tools/make-haze-assets.mjs, which writes each layer of the
 * field at each size class (engine/ui/glass/haze-classes.ts) as a lossless WebP into `<instance>/ui/haze/` with `manifest.json` beside them. This
 * has no browser. For each instance with a `ui/glass.json` it fails, naming the file and what it found, when:
 *
 * 1. `manifest.json` is missing;
 * 2. a source that decides the pixels has changed since the bake: the shader and the way a layer is given it (haze.ts), the pixels a layer gets
 *    (raster-size.ts), the size classes (haze-classes.ts), or the field's `layers` or `narrow` in glass.json. The sources are hashed as code with its
 *    comments gone, so only a change that can move a pixel counts; it says `node tools/make-haze-assets.mjs <ui>` bakes it again;
 * 3. a class or a layer is missing: a class at a density (haze-classes.ts's `HAZE_DENSITIES`) the table has that the manifest has not (or the reverse), or a class
 *    with fewer masks than the field has layers;
 * 4. a file is missing from `haze/`, or is there that the manifest does not name, or is not the bytes the manifest hashed, or is named by two layers (one file
 *    serves one layer at both densities of a class, where the pixel cap makes them the same image, and no other);
 * 5. a file is not a lossless WebP, or its pixel size is not the manifest's, or its highest alpha is not the manifest's, is 0 (blank), or is over the
 *    layer's cap, `ceil(max * 255)`: tools/check-glass-contrast.mjs reads the shader's last statement as the layer's worst alpha, and a baked mask
 *    over it would be a haze the guard never composited.
 *
 * `hazeFaults` is exported and pure over what it is handed (shapes at its definition), so tools/test-haze-assets.mjs drives each fault red.
 * `loadRoot` reads a repository root into those arguments; `--root` points it at a scratch folder, as tools/check-mail.mjs does.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ENGINE_SOURCES, HAZE_DIR, LICENSES, RECORD, alphaCap, layersOf, sha256, sourceSlices, webpChunk } from './haze-assets.mjs';
import { initWebp } from './webp-wasm.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The faults of one instance's baked haze, as lines.
 * @param {{
 *   ui: { path: string, glass: any, record: any, files: Record<string, Buffer> },
 *   texts: Record<string, string>,
 *   classes: { wide: readonly { width: number, height: number }[], narrow: readonly { width: number, height: number }[] },
 *   densities: readonly number[],
 *   decode: (bytes: Buffer) => Promise<{ width: number, height: number, data: Uint8ClampedArray }>,
 * }} args
 * @returns {Promise<string[]>}
 */
export async function hazeFaults({ ui, texts, classes, densities, decode }) {
  const faults = [];
  const dir = `${ui.path}/${HAZE_DIR}`;
  const again = `node tools/make-haze-assets.mjs ${ui.path} bakes it again`;
  const record = ui.record;
  if (!record || typeof record !== 'object') return [`${dir}/${RECORD}: missing; node tools/make-haze-assets.mjs ${ui.path} bakes the haze`];

  /* (2) The sources. */
  const slices = sourceSlices(ui.glass, texts);
  const recorded = record.sources && typeof record.sources === 'object' ? record.sources : {};
  for (const [name, text] of Object.entries(slices)) {
    const now = sha256(Buffer.from(text));
    if (recorded[name] === undefined) faults.push(`${dir}/${RECORD}: has no record of ${name}; ${again}`);
    else if (recorded[name] !== now) faults.push(`${name} changed after the haze was baked (${RECORD} records ${recorded[name].slice(0, 12)}, the source is ${now.slice(0, 12)}); ${again}`);
  }
  for (const name of Object.keys(recorded)) if (!(name in slices)) faults.push(`${dir}/${RECORD}: records ${name}, which the bake no longer reads; ${again}`);

  /* (3) to (5) Each class of each kind, each layer of the field. */
  const named = new Map();
  for (const kind of ['wide', 'narrow']) {
    const layers = layersOf(ui.glass, kind);
    const wanted = layers.length === 0 ? [] : classes[kind].flatMap((c) => densities.map((density) => ({ ...c, density })));
    const had = Array.isArray(record.classes?.[kind]) ? record.classes[kind] : [];
    const same = (a, b) => a.width === b.width && a.height === b.height && a.density === b.density;
    for (const cls of wanted) if (!had.some((h) => same(h, cls))) faults.push(`${dir}/${RECORD}: the ${kind} class ${cls.width}x${cls.height} at ${cls.density}x is missing from ${RECORD}; ${again}`);
    for (const h of had) if (!wanted.some((c) => same(c, h))) faults.push(`${dir}/${RECORD}: the ${kind} class ${h.width}x${h.height} at ${h.density}x is in ${RECORD} and engine/ui/glass/haze-classes.ts does not have it; ${again}`);
    for (const h of had) {
      const label = `the ${kind} class ${h.width}x${h.height} at ${h.density}x`;
      const entries = Array.isArray(h.layers) ? h.layers : [];
      if (wanted.some((c) => same(c, h)) && entries.length !== layers.length) faults.push(`${dir}/${RECORD}: ${label} has ${entries.length} mask${entries.length === 1 ? '' : 's'}, and the field has ${layers.length} layers; ${again}`);
      for (const [i, e] of entries.entries()) {
        const layer = layers[i];
        const file = `${dir}/${e?.file}`;
        if (typeof e?.file !== 'string') { faults.push(`${dir}/${RECORD}: ${label}, layer ${i} names no file`); continue; }
        const was = named.get(e.file);
        /* One file serves one layer of one class at both densities, where the pixel cap makes them one image; named by another layer or class it is a mistake. */
        if (was) {
          if (was.kind === kind && was.width === h.width && was.height === h.height && was.layer === i && was.density !== h.density && ['sha256', 'bytes', 'width', 'height', 'peak'].every((k) => was.entry[k] === e[k])) continue;
          faults.push(`${file}: named twice in ${RECORD} (${was.label} and ${label}, layer ${i})`);
          continue;
        }
        named.set(e.file, { kind, width: h.width, height: h.height, density: h.density, layer: i, entry: e, label: `${label}, layer ${i}` });
        const bytes = ui.files[e.file];
        if (!bytes) { faults.push(`${file}: missing (${label}, layer ${i}); ${again}`); continue; }
        if (sha256(bytes) !== e.sha256 || bytes.length !== e.bytes) { faults.push(`${file}: differs from ${RECORD} (${bytes.length} bytes, ${sha256(bytes).slice(0, 12)}; it records ${e.bytes} bytes, ${String(e.sha256).slice(0, 12)}): changed after the haze was baked; ${again}`); continue; }
        if (webpChunk(bytes) !== 'VP8L') { faults.push(`${file}: not a lossless WebP (its first chunk is ${JSON.stringify(webpChunk(bytes))}, not "VP8L"): the dither the shader draws is lost to a lossy encoding`); continue; }
        let image;
        try {
          image = await decode(bytes);
        } catch (err) {
          faults.push(`${file}: does not decode (${err.message})`);
          continue;
        }
        if (image.width !== e.width || image.height !== e.height) faults.push(`${file}: is ${image.width}x${image.height} and ${RECORD} says ${e.width}x${e.height}; ${again}`);
        let peak = 0;
        for (let p = 3; p < image.data.length; p += 4) if (image.data[p] > peak) peak = image.data[p];
        if (peak !== e.peak) faults.push(`${file}: its highest alpha is ${peak} and ${RECORD} says ${e.peak}; ${again}`);
        else if (peak === 0) faults.push(`${file}: blank (every alpha is 0): a layer with no haze`);
        else if (layer && peak > alphaCap(layer.max)) faults.push(`${file}: its highest alpha ${peak} is over the layer's cap ${alphaCap(layer.max)} (max ${layer.max}), which tools/check-glass-contrast.mjs reads as the layer's worst`);
      }
    }
  }
  for (const f of Object.keys(ui.files).sort()) if (!named.has(f)) faults.push(`${dir}/${f}: in ${HAZE_DIR}/ and not named by ${RECORD}; ${again}`);
  return faults;
}

const readIf = (f) => (fs.existsSync(f) ? fs.readFileSync(f) : null);

/**
 * Reads a repository root into `hazeFaults`'s arguments, one per instance with a `ui/glass.json`.
 * @returns {Promise<{ ui: any, texts: any, classes: any, densities: any, decode: any }[]>}
 */
export async function loadRoot(root) {
  const instances = path.join(root, 'instances');
  const names = fs.existsSync(instances)
    ? fs.readdirSync(instances, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(instances, e.name, 'ui', 'glass.json'))).map((e) => e.name).sort()
    : [];
  if (names.length === 0) return [];
  const texts = Object.fromEntries(ENGINE_SOURCES.map((f) => {
    const bytes = readIf(path.join(root, f));
    if (!bytes) throw new Error(`${f} is missing`);
    return [f, bytes.toString('utf8')];
  }));
  const { HAZE_CLASSES, HAZE_DENSITIES } = await import(pathToFileURL(path.join(root, 'engine/ui/glass/haze-classes.ts')).href);
  const { decode } = await initWebp({ encode: false });
  const rel = (p) => path.relative(root, p) || p;
  return names.map((name) => {
    const uiDir = path.join(instances, name, 'ui');
    const dir = path.join(uiDir, HAZE_DIR);
    const record = readIf(path.join(dir, RECORD));
    const files = {};
    if (fs.existsSync(dir)) for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isFile() && e.name !== RECORD && e.name !== LICENSES) files[e.name] = fs.readFileSync(path.join(dir, e.name));
    return {
      ui: { path: rel(uiDir), glass: JSON.parse(fs.readFileSync(path.join(uiDir, 'glass.json'), 'utf8')), record: record ? JSON.parse(record.toString('utf8')) : null, files },
      texts,
      classes: HAZE_CLASSES,
      densities: HAZE_DENSITIES,
      decode: (bytes) => decode(bytes),
    };
  });
}

async function main() {
  const i = process.argv.indexOf('--root');
  const root = path.resolve(i === -1 ? repoRoot : process.argv[i + 1]);
  let loaded;
  try {
    loaded = await loadRoot(root);
  } catch (e) {
    console.error(`  haze: ${e.message}`);
    process.exit(1);
  }
  if (loaded.length === 0) {
    console.error('  haze: no instance has a ui/glass.json, so there is nothing to check; refusing to report a pass on nothing');
    process.exit(1);
  }
  const faults = (await Promise.all(loaded.map((args) => hazeFaults(args)))).flat();
  if (faults.length) {
    console.error(`  haze: ${faults.length} fault(s):`);
    for (const f of faults) console.error(`    ${f}`);
    process.exit(1);
  }
  const files = loaded.reduce((n, l) => n + Object.keys(l.ui.files).length, 0);
  console.log(`  haze: ${loaded.map((l) => l.ui.path).join(', ')} hold ${files} baked masks as recorded, from the sources recorded`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
