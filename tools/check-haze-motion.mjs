/**
 * Guard: an instance's haze loop is the one its manifest records, was rendered from the field and shader as they are, and holds the contrast guard's caps.
 *
 *   node tools/check-haze-motion.mjs [--root <directory>]     (default: the repository)
 *
 * The loop (`<instance>/ui/haze-motion/wide.av1.webm`, `narrow.av1.webm`, `manifest.json`) is drawn by tools/make-haze-motion.mjs, by hand, in a browser and with
 * ffmpeg, neither of which the build has. This reads the record and the files' bytes only, so it has no browser and decodes nothing; what it holds is what the
 * record says was measured at the render (the design's section 3, amended by the owner's answer to #1522). For each instance with a `ui/glass.json` it fails,
 * naming the file and what it found, when:
 *
 * 1. `haze-motion/manifest.json` is missing, or a loop the field has (`smoke.field.layers`, `smoke.field.narrow`) is not in it, or the other way round;
 * 2. a loop is stale: the hash of the field layers it was rendered from (`layersSha256`), or of the shader's code (`shaderSha256`, haze.ts as tools/check-haze-assets.mjs
 *    hashes it), is not that of the layers and shader as they are now; `node tools/make-haze-motion.mjs <ui>` renders it again;
 * 3. a layer is missing, or its recorded `cap` is not `ceil(max * 255)` (tools/haze-assets.mjs's `alphaCap`, the number tools/check-glass-contrast.mjs trusts), or its
 *    brightest alpha as drawn before encoding (`drawnPeak`) is over that cap;
 * 4. the draw (engine/ui/glass/motion-gl.ts) does not clamp each layer's alpha at its cap. The loop is encoded lossy and overshoots a cap at a sharp edge, so the clamp
 *    is in the draw and nowhere else. The signature is textual, as engine/ui/glass/haze.test.ts reads haze.ts's last statement (`min(u_max, ...)`): the fragment
 *    shader takes `min(texture2D(...).r, u_cap)`, declares `uniform float u_cap`, and the draw sets `u_cap` from the layer's `.max`. A draw that reads the frame
 *    and does not take the minimum, or sets the cap from anything else, is red;
 * 5. a layer's frame 0 is not the still mask's within the design's bounds: its 99.9th percentile of difference over 6/255, or its mean over 1/255 (the largest difference
 *    is recorded, never bounded);
 * 6. a file is missing, is not the bytes the record says (a different length), or is over its budget: 1,000,000 for the wide loop and 600,000 for the narrow
 *    (decimal, tools/haze-motion.mjs's `BUDGET_BYTES`).
 *
 * `motionFaults` is exported and pure over what it is handed (shapes at its definition), so tools/test-haze-motion.mjs drives each fault red. `loadRoot` reads a
 * repository root into those arguments; `--root` points it at a scratch folder, as tools/check-haze-assets.mjs does.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ENGINE_SOURCES, alphaCap, layersOf, sha256, sourceSlices } from './haze-assets.mjs';
import { BUDGET_BYTES, layersHash } from './haze-motion.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The directory under an instance's ui/ that holds the loop, and its record. */
export const MOTION_DIR = 'haze-motion';
export const RECORD = 'manifest.json';
/** The draw's source, whose clamp the check reads. */
export const DRAW_SOURCE = 'engine/ui/glass/motion-gl.ts';
/** The frame 0 bounds, in steps of 1/255 (the design's section 3). */
export const FRAME0_P999 = 6;
export const FRAME0_MEAN = 1;

/**
 * The three parts of the draw's clamp, each a regular expression over motion-gl.ts: the fragment's minimum of the frame's alpha and the cap, the cap's uniform, and
 * the cap's value set from the layer's `max`.
 */
/** @type {[RegExp, string][]} */
const CLAMP = [
  [/min\(\s*texture2D\([^;]*?\)\.r\s*,\s*u_cap\s*\)/, 'a fragment shader that takes min(texture2D(u_frame, ...).r, u_cap)'],
  [/uniform\s+float\s+u_cap\s*;/, 'uniform float u_cap'],
  [/uniform1f\(\s*u\.cap\s*,\s*layers\[i\]\??\.max\b/, 'u_cap set from the layer\'s max (gl.uniform1f(u.cap, layers[i]?.max ...))'],
];

/**
 * The faults of one instance's haze loop, as lines.
 * @param {{
 *   ui: { path: string, glass: any, record: any, files: Record<string, Buffer> },
 *   texts: Record<string, string>,
 * }} args `texts` holds the engine sources the bake hashes (tools/haze-assets.mjs's `ENGINE_SOURCES`) and the draw's (`DRAW_SOURCE`).
 * @returns {string[]}
 */
export function motionFaults({ ui, texts }) {
  const faults = [];
  const dir = `${ui.path}/${MOTION_DIR}`;
  const again = `node tools/make-haze-motion.mjs ${ui.path} renders it again`;
  const record = ui.record;
  if (!record || typeof record !== 'object') return [`${dir}/${RECORD}: missing; node tools/make-haze-motion.mjs ${ui.path} renders the loop`];

  /* (4) The draw clamps each layer at its cap. */
  const draw = texts[DRAW_SOURCE];
  if (typeof draw !== 'string') faults.push(`${DRAW_SOURCE}: missing, so nothing holds the draw to the layers' caps`);
  else for (const [re, what] of CLAMP) if (!re.test(draw)) faults.push(`${DRAW_SOURCE}: does not clamp each layer at its cap (missing: ${what}); the loop's decoded alpha can be a step over the cap the contrast guard trusts`);

  const shaderNow = sha256(Buffer.from(sourceSlices(ui.glass, texts)['engine/ui/glass/haze.ts']));
  const kinds = ['wide', 'narrow'];
  for (const kind of Object.keys(record)) if (!kinds.includes(kind)) faults.push(`${dir}/${RECORD}: records a ${kind} loop, which is not a kind of field`);
  for (const kind of kinds) {
    const layers = layersOf(ui.glass, kind);
    const entry = record[kind];
    if (layers.length === 0) {
      if (entry) faults.push(`${dir}/${RECORD}: records a ${kind} loop, and the field has no ${kind} layers; ${again}`);
      continue;
    }
    if (!entry || typeof entry !== 'object') { faults.push(`${dir}/${RECORD}: has no ${kind} loop, and the field has ${layers.length} ${kind} layers; ${again}`); continue; }
    const label = `the ${kind} loop`;

    /* (2) Stale. */
    const layersNow = layersHash(layers);
    if (entry.layersSha256 !== layersNow) faults.push(`${dir}/${RECORD}: ${label} was rendered from other layers than the field's now (${RECORD} records ${String(entry.layersSha256).slice(0, 12)}, the layers are ${layersNow.slice(0, 12)}): the loop is stale; ${again}`);
    if (entry.shaderSha256 !== shaderNow) faults.push(`${dir}/${RECORD}: ${label} was rendered from another shader than haze.ts's now (${RECORD} records ${String(entry.shaderSha256).slice(0, 12)}, the shader is ${shaderNow.slice(0, 12)}): the loop is stale; ${again}`);

    /* (3) and (5) Each layer. */
    const entries = Array.isArray(entry.layers) ? entry.layers : [];
    if (entries.length !== layers.length) faults.push(`${dir}/${RECORD}: ${label} has ${entries.length} layer${entries.length === 1 ? '' : 's'}, and the field has ${layers.length}; ${again}`);
    for (const [i, l] of entries.entries()) {
      const layer = layers[i];
      if (!layer) continue;
      const where = `${label}, layer ${i}`;
      const cap = alphaCap(layer.max);
      const num = (v) => typeof v === 'number' && Number.isFinite(v);
      if (l?.cap !== cap) faults.push(`${dir}/${RECORD}: ${where} records a cap of ${l?.cap} and the layer's is ${cap} (max ${layer.max}); ${again}`);
      if (!num(l?.drawnPeak)) faults.push(`${dir}/${RECORD}: ${where} records no brightest alpha as drawn (drawnPeak); ${again}`);
      else if (l.drawnPeak > cap) faults.push(`${dir}/${RECORD}: ${where} was drawn up to alpha ${l.drawnPeak}, over the layer's cap ${cap} (max ${layer.max}), which tools/check-glass-contrast.mjs reads as the layer's worst`);
      if (!num(l?.frame0P999Diff) || !num(l?.frame0MeanDiff)) { faults.push(`${dir}/${RECORD}: ${where} records no frame 0 difference from the still (frame0P999Diff, frame0MeanDiff); ${again}`); continue; }
      if (l.frame0P999Diff > FRAME0_P999) faults.push(`${dir}/${RECORD}: ${where}'s frame 0 is ${l.frame0P999Diff}/255 from the still at the 99.9th percentile, over ${FRAME0_P999}/255`);
      if (l.frame0MeanDiff > FRAME0_MEAN) faults.push(`${dir}/${RECORD}: ${where}'s frame 0 is ${l.frame0MeanDiff}/255 from the still on average, over ${FRAME0_MEAN}/255`);
    }

    /* (6) The file. */
    const file = `${dir}/${entry.file}`;
    const bytes = typeof entry.file === 'string' ? ui.files[entry.file] : undefined;
    if (!bytes) { faults.push(`${file}: missing (${label}); ${again}`); continue; }
    if (bytes.length !== entry.bytes) faults.push(`${file}: is ${bytes.length} bytes and ${RECORD} says ${entry.bytes}: changed after the loop was rendered; ${again}`);
    if (bytes.length > BUDGET_BYTES[kind]) faults.push(`${file}: is ${bytes.length} bytes, over the ${kind} loop's budget of ${BUDGET_BYTES[kind]}`);
  }
  return faults;
}

const readIf = (f) => (fs.existsSync(f) ? fs.readFileSync(f) : null);

/**
 * Reads a repository root into `motionFaults`'s arguments, one per instance with a `ui/glass.json`.
 * @returns {{ ui: any, texts: any }[]}
 */
export function loadRoot(root) {
  const instances = path.join(root, 'instances');
  const names = fs.existsSync(instances)
    ? fs.readdirSync(instances, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(instances, e.name, 'ui', 'glass.json'))).map((e) => e.name).sort()
    : [];
  if (names.length === 0) return [];
  const texts = Object.fromEntries([...ENGINE_SOURCES, DRAW_SOURCE].map((f) => {
    const bytes = readIf(path.join(root, f));
    if (!bytes) throw new Error(`${f} is missing`);
    return [f, bytes.toString('utf8')];
  }));
  const rel = (p) => path.relative(root, p) || p;
  return names.map((name) => {
    const uiDir = path.join(instances, name, 'ui');
    const dir = path.join(uiDir, MOTION_DIR);
    const record = readIf(path.join(dir, RECORD));
    const files = {};
    if (fs.existsSync(dir)) for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isFile() && e.name.endsWith('.webm')) files[e.name] = fs.readFileSync(path.join(dir, e.name));
    return { ui: { path: rel(uiDir), glass: JSON.parse(fs.readFileSync(path.join(uiDir, 'glass.json'), 'utf8')), record: record ? JSON.parse(record.toString('utf8')) : null, files }, texts };
  });
}

function main() {
  const i = process.argv.indexOf('--root');
  const root = path.resolve(i === -1 ? repoRoot : process.argv[i + 1]);
  let loaded;
  try {
    loaded = loadRoot(root);
  } catch (e) {
    console.error(`  haze-motion: ${e.message}`);
    process.exit(1);
  }
  if (loaded.length === 0) {
    console.error('  haze-motion: no instance has a ui/glass.json, so there is nothing to check; refusing to report a pass on nothing');
    process.exit(1);
  }
  const faults = loaded.flatMap((args) => motionFaults(args));
  if (faults.length) {
    console.error(`  haze-motion: ${faults.length} fault(s):`);
    for (const f of faults) console.error(`    ${f}`);
    process.exit(1);
  }
  const files = loaded.reduce((n, l) => n + Object.keys(l.ui.files).length, 0);
  console.log(`  haze-motion: ${loaded.map((l) => l.ui.path).join(', ')} hold ${files} loops as recorded, from the layers and shader recorded, drawn at or under each cap`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
