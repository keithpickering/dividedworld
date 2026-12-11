/**
 * Guard: an instance's haze loop is the one its manifest records, was rendered from the field and shader as they are, and holds the contrast guard's caps.
 *
 *   node tools/check-haze-motion.mjs [--root <directory>]     (default: the repository)
 *
 * What the build measures and what it only reads: it measures the files' bytes (their length and their `sha256`, against the record), the layers' hash, the shader's
 * hash, the caps and the draw's source. `drawnPeak`, `frame0P999Diff` and `frame0MeanDiff` it does not measure: they are as recorded when the loop was rendered
 * (tools/make-haze-motion.mjs decoded the file then), and the build, which has no browser or decoder, trusts the record for them, tied to the file by its hash.
 * The record holds, for each loop, what is the same in every file (size, view, frames, hashes, and each layer's `cap` and `drawnPeak`) and a list of `sources`, in the order
 * of tools/haze-motion.mjs's `CODECS`; each source is one file: `name`, `codec`, `file`, `bytes`, `sha256`, and each layer's `peak` and frame-0 differences.
 *
 * The loop (`<instance>/ui/haze-motion/<kind>.av1.webm`, `<kind>.vp9.webm`, `manifest.json`) is drawn by tools/make-haze-motion.mjs, by hand, in a browser and with
 * ffmpeg, neither of which the build has. This reads the record and the files' bytes only, so it has no browser and decodes nothing; what it holds is what the
 * record says was measured at the render (the design's section 3, amended by the owner's answer to #1522). For each instance with a `ui/glass.json` it fails,
 * naming the file and what it found, when:
 *
 * 1. `haze-motion/manifest.json` is missing, or a loop the field has (`smoke.field.layers`, `smoke.field.narrow`) is not in it, or the other way round;
 * 2. a loop is stale: the hash of the field layers it was rendered from (`layersSha256`), or of the shader's code (`shaderSha256`, haze.ts as tools/check-haze-assets.mjs
 *    hashes it), is not that of the layers and shader as they are now; `node tools/make-haze-motion.mjs <ui>` renders it again;
 * 3. a loop's layer is missing, or its recorded `cap` is not `ceil(max * 255)` (tools/haze-assets.mjs's `alphaCap`, the number tools/check-glass-contrast.mjs trusts), or its
 *    brightest alpha as drawn before encoding (`drawnPeak`, as recorded when the loop was rendered) is over that cap;
 * 4. the draw (engine/ui/glass/motion-gl.ts) does not clamp each layer's alpha at its cap. The loop is encoded lossy and overshoots a cap at a sharp edge, so the clamp
 *    is in the draw and nowhere else. The signature is textual, as engine/ui/glass/haze.test.ts reads haze.ts's last statement (`min(u_max, ...)`), and it is read
 *    from the code, never from a comment or an ordinary string: comments are stripped first (`//` and `/* *\/`, in the TypeScript and in the GLSL inside its
 *    template strings). The fragment shader (a template string) must hold `min(texture2D(...).r, u_cap[i])` on the sampled alpha and `uniform float u_cap[...];` (one cap for each layer
 *    the one pass reads), and the TypeScript outside every string must set each, `gl.uniform1f(u.cap[i], layers[i]?.max ...)`, from the layer's `max`. A restructure of the
 *    shader keeps those three: the minimum of the sampled alpha and the layer's `u_cap` as one expression, the cap uniform, and its value from `max`.
 *    A draw that reads the frame and does not take the minimum, or sets the cap from anything else, is red;
 * 5. a source's layer's frame 0 is not the still mask's within the design's bounds (a source with another count of layers than the field is a fault too): its 99.9th percentile of difference (`frame0P999Diff`, as recorded when the loop was rendered)
 *    over 6/255, or its mean (`frame0MeanDiff`, the same) over 1/255 (the largest difference is recorded, never bounded);
 * 6. a source's file is missing, is not the bytes the record says (a different length, or a `sha256` that is not the file's), or is over its budget: 1,000,000 for the wide
 *    loop and 600,000 for the narrow (decimal, tools/haze-motion.mjs's `BUDGET_BYTES`), each file on its own;
 * 7. a loop has no `sources`, or they are not the bake's codecs (`CODECS`) exactly, once each, in its order, or a source's `codec` is not the string the bake writes for that
 *    codec at the loop's size and rate (`codecString`);
 * 8. a `.webm` in the folder is named by no source (a file left behind ships to no one and nothing else checks it).
 *
 * `motionFaults` is exported and pure over what it is handed (shapes at its definition), so tools/test-haze-motion.mjs drives each fault red. `loadRoot` reads a
 * repository root into those arguments; `--root` points it at a scratch folder, as tools/check-haze-assets.mjs does.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ENGINE_SOURCES, alphaCap, layersOf, sha256, sourceSlices } from './haze-assets.mjs';
import { BUDGET_BYTES, CODECS, codecString, layersHash } from './haze-motion.mjs';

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
 * The draw's source in two parts, each with its comments removed: `shaders`, the bodies of its template strings (the GLSL, `//` and block comments stripped), and
 * `code`, everything outside every string, with strings blanked (`//` and block comments stripped). A comment or an ordinary string holds nothing the clamp is read
 * from. A `${...}` inside a template is not parsed; the draw's shaders have none.
 * @param {string} text
 * @returns {{ code: string, shaders: string[] }}
 */
export function drawParts(text) {
  const stripComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  let code = '';
  const shaders = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (c === '/' && n === '/') { const e = text.indexOf('\n', i); i = e === -1 ? text.length : e; continue; }
    if (c === '/' && n === '*') { const e = text.indexOf('*/', i + 2); i = e === -1 ? text.length : e + 2; code += ' '; continue; }
    if (c === '\'' || c === '"' || c === '`') {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === '\\' ? 2 : 1;
      if (c === '`') shaders.push(stripComments(text.slice(i + 1, j)));
      code += '""';
      i = j + 1;
      continue;
    }
    code += c;
    i++;
  }
  return { code, shaders };
}

/**
 * The parts of the draw's clamp: in a shader string, the minimum of the frame's alpha and the cap and the cap's uniform; in the code outside the strings, the cap's
 * value set from the layer's `max`.
 * @type {{ in: 'shaders' | 'code', re: RegExp, what: string }[]}
 */
const CLAMP = [
  { in: 'shaders', re: /min\(\s*texture2D\([^;]*?\)\.r\s*,\s*u_cap\s*\[\s*i\s*\]\s*\)/, what: 'a fragment shader that takes min(texture2D(u_frame, ...).r, u_cap[i])' },
  { in: 'shaders', re: /uniform\s+float\s+u_cap\s*\[[^\]]*\]\s*;/, what: 'uniform float u_cap[...] in the shader' },
  { in: 'code', re: /uniform1f\(\s*u\.cap\[\s*i\s*\]!?\s*,\s*layers\[i\]\??\.max\b/, what: 'u_cap set from the layer\'s max (gl.uniform1f(u.cap[i], layers[i]?.max ...))' },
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
  else {
    const parts = drawParts(draw);
    for (const { in: where, re, what } of CLAMP) {
      const found = where === 'code' ? re.test(parts.code) : parts.shaders.some((sh) => re.test(sh));
      if (!found) faults.push(`${DRAW_SOURCE}: does not clamp each layer at its cap (missing: ${what}, outside comments); the loop's decoded alpha can be a step over the cap the contrast guard trusts`);
    }
  }

  const shaderNow = sha256(Buffer.from(sourceSlices(ui.glass, texts)['engine/ui/glass/haze.ts']));
  const kinds = ['wide', 'narrow'];
  /** The files the record's sources name. */
  const named = new Set();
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

    /* (3) Each layer of the loop: its cap and what was drawn. */
    const entries = Array.isArray(entry.layers) ? entry.layers : [];
    if (entries.length !== layers.length) faults.push(`${dir}/${RECORD}: ${label} has ${entries.length} layer${entries.length === 1 ? '' : 's'}, and the field has ${layers.length}; ${again}`);
    for (const [i, l] of entries.entries()) {
      const layer = layers[i];
      if (!layer) continue;
      const where = `${label}, layer ${i}`;
      const cap = alphaCap(layer.max);
      const num = (v) => typeof v === 'number' && Number.isFinite(v);
      if (l?.cap !== cap) faults.push(`${dir}/${RECORD}: ${where} records a cap of ${l?.cap} and the layer's is ${cap} (max ${layer.max}); ${again}`);
      if (!num(l?.drawnPeak)) faults.push(`${dir}/${RECORD}: ${where} records no brightest alpha as drawn (drawnPeak, as recorded when the loop was rendered); ${again}`);
      else if (l.drawnPeak > cap) faults.push(`${dir}/${RECORD}: ${where} was drawn up to alpha ${l.drawnPeak} (as recorded when the loop was rendered), over the layer's cap ${cap} (max ${layer.max}), which tools/check-glass-contrast.mjs reads as the layer's worst`);
    }

    /* (6) and (7) The sources, in the bake's order, and each one's file and layers. */
    const sources = Array.isArray(entry.sources) ? entry.sources : [];
    const wanted = CODECS.map((c) => c.name);
    const names = sources.map((s) => s?.name);
    if (sources.length === 0) faults.push(`${dir}/${RECORD}: ${label} records no sources (no file the engine could play); ${again}`);
    else if (names.join() !== wanted.join()) {
      if ([...names].sort().join() === [...wanted].sort().join()) faults.push(`${dir}/${RECORD}: ${label}'s sources are in the wrong order (${names.join(', ')}), and the bake's order is ${wanted.join(', ')}, the order the engine tries them in; ${again}`);
      else faults.push(`${dir}/${RECORD}: ${label}'s sources are ${names.length ? names.join(', ') : 'none'}, and the bake writes exactly ${wanted.join(', ')}, one each; ${again}`);
    }
    for (const src of sources) {
      if (!src || typeof src.file !== 'string') { faults.push(`${dir}/${RECORD}: ${label} has a source with no file; ${again}`); continue; }
      named.add(src.file);
      const file = `${dir}/${src.file}`;
      const codecOf = CODECS.find((c) => c.name === src.name);
      if (codecOf && src.file !== `${kind}.${codecOf.ext}.webm`) faults.push(`${file}: is the file of a ${src.name} source of the ${kind} loop, and its \`file\` must be ${kind}.${codecOf.ext}.webm; ${again}`);
      let codec = null;
      try { codec = codecString(src.name, entry.width, entry.height, entry.fps); } catch { /* an unknown name is a fault of the sources, above */ }
      if (codec !== null && src.codec !== codec) faults.push(`${file}: records the codec ${src.codec} and the bake writes ${codec} for a ${src.name} loop of ${entry.width}x${entry.height} at ${entry.fps} frames a second; ${again}`);

      /* (5) Each layer's frame 0, as recorded when the file was decoded. */
      const rows = Array.isArray(src.layers) ? src.layers : [];
      if (rows.length !== layers.length) faults.push(`${file}: records ${rows.length} layer${rows.length === 1 ? '' : 's'}, and the field has ${layers.length}; ${again}`);
      for (const [i, l] of rows.entries()) {
        const where = `${label}, layer ${i}`;
        const num = (v) => typeof v === 'number' && Number.isFinite(v);
        if (!num(l?.frame0P999Diff) || !num(l?.frame0MeanDiff)) { faults.push(`${file}: ${where} records no frame 0 difference from the still (frame0P999Diff, frame0MeanDiff, as recorded when the file was decoded); ${again}`); continue; }
        if (l.frame0P999Diff > FRAME0_P999) faults.push(`${file}: ${where}'s frame 0 is ${l.frame0P999Diff}/255 from the still at the 99.9th percentile as recorded when the loop was rendered, over ${FRAME0_P999}/255`);
        if (l.frame0MeanDiff > FRAME0_MEAN) faults.push(`${file}: ${where}'s frame 0 is ${l.frame0MeanDiff}/255 from the still on average as recorded when the loop was rendered, over ${FRAME0_MEAN}/255`);
      }

      /* (6) The file. */
      const bytes = ui.files[src.file];
      if (!bytes) { faults.push(`${file}: missing (${label}); ${again}`); continue; }
      if (bytes.length !== src.bytes) faults.push(`${file}: is ${bytes.length} bytes and ${RECORD} says ${src.bytes}: changed after the loop was rendered; ${again}`);
      if (typeof src.sha256 !== 'string') faults.push(`${file}: ${RECORD} records no sha256 for the ${kind} loop's ${src.name} source; ${again}`);
      else if (sha256(bytes) !== src.sha256) faults.push(`${file}: has other bytes than ${RECORD} hashed (sha256 ${sha256(bytes).slice(0, 12)} against the record's ${src.sha256.slice(0, 12)}): changed after the loop was rendered; ${again}`);
      if (bytes.length > BUDGET_BYTES[kind]) faults.push(`${file}: is ${bytes.length} bytes, over the ${kind} loop's budget of ${BUDGET_BYTES[kind]}`);
    }
  }

  /* (8) A file no source names ships to no one and is never checked. */
  for (const f of Object.keys(ui.files).sort()) if (!named.has(f)) faults.push(`${dir}/${f}: no source in ${RECORD} names it, so it ships to no one and nothing checks it; delete it, or ${again}`);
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
  const loops = loaded.reduce((n, l) => n + Object.keys(l.ui.record ?? {}).length, 0);
  const files = loaded.reduce((n, l) => n + Object.keys(l.ui.files).length, 0);
  console.log(`  haze-motion: ${loaded.map((l) => l.ui.path).join(', ')} hold ${loops} loops in ${files} files as recorded, from the layers and shader recorded, drawn at or under each cap`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
