/**
 * Tests for the guard in tools/check-haze-motion.mjs.
 *
 *   node tools/test-haze-motion.mjs
 *
 * The guard fails an instance whose haze loop is not what its manifest says, was rendered from layers or a shader that have moved since, was drawn over a cap,
 * is drawn by a shader that does not clamp, or has a frame 0 too far from the still (#1522). This reads no instance's loop: each case writes a repository-shaped
 * scratch folder (the engine's source files, copied as they are, and an instance's ui/ with glass.json and haze-motion/ holding a few bytes for each source of each loop
 * (`<kind>.av1.webm`, `<kind>.vp9.webm`) and a manifest of them, made here), and runs the check over it through its function and through the command, whose exit code is what the build reads. A poison is
 * applied to the folder and the guard must name it.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DRAW_SOURCE, loadRoot, motionFaults } from './check-haze-motion.mjs';
import { ENGINE_SOURCES, alphaCap, layersOf, sha256, sourceSlices } from './haze-assets.mjs';
import { BUDGET_BYTES, CODECS, codecString, layersHash } from './haze-motion.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const script = path.join(here, 'check-haze-motion.mjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'haze-motion-'));
let pass = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    pass++;
    console.log('  PASS  ' + name);
  } else {
    failures.push(name + (detail ? '  <- ' + detail : ''));
    console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : ''));
  }
  return Boolean(condition);
}

const ui = 'instances/x/ui';
const layer = (kind, lit, seed, max) => ({ kind, lit, scale: [1, 2], seed, cut: [0.3, 0.8], reach: 0.5, base: 0.1, max, drift: { seconds: 30, travel: 100 } });
const GLASS = { smoke: { field: { layers: [layer('soft', 'top', 3, 0.5), layer('sharp', 'floor', 8, 0.6)], narrow: [layer('soft', 'top', 9, 0.5)], lights: { top: { at: 0.58, spread: 0.4 }, floor: {} } } } };

/** A repository-shaped folder with the record made as tools/make-haze-motion.mjs makes it, `poison` applied to what it writes (a file set to null is not written). */
/** @param {string} name @param {(ctx: any) => unknown} [poison] */
function build(name, poison = () => {}) {
  const texts = {};
  for (const f of [...ENGINE_SOURCES, DRAW_SOURCE]) texts[f] = fs.readFileSync(path.join(repo, f), 'utf8');
  const glass = structuredClone(GLASS);
  const shaderSha256 = sha256(Buffer.from(sourceSlices(glass, texts)['engine/ui/glass/haze.ts']));
  const loops = {};
  const files = {};
  for (const kind of ['wide', 'narrow']) {
    const layers = layersOf(glass, kind);
    const size = { wide: { width: 1440, height: 1586 }, narrow: { width: 442, height: 1184 } }[kind];
    const sources = CODECS.map((c, n) => {
      const bytes = Buffer.alloc((kind === 'wide' ? 5000 : 3000) + 100 * n, 7 + n);
      const file = `${kind}.${c.ext}.webm`;
      files[file] = bytes;
      return {
        name: c.name,
        codec: codecString(c.name, size.width, size.height, 24),
        file,
        bytes: bytes.length,
        sha256: sha256(bytes),
        layers: layers.map((l, i) => ({ layer: i, peak: alphaCap(l.max) + 14, frame0MaxDiff: 19, frame0P999Diff: 6, frame0MeanDiff: 0.9 })),
      };
    });
    loops[kind] = {
      seconds: 24,
      fps: 24,
      frames: 576,
      css: { width: 590, height: 900 },
      ...size,
      view: { width: size.width, height: 676 },
      layersSha256: layersHash(layers),
      shaderSha256,
      layers: layers.map((l, i) => ({ layer: i, lit: l.lit, rect: { x: 0, y: 0, width: size.width, height: 100 }, view: { y: 0, height: 100 }, cap: alphaCap(l.max), drawnPeak: alphaCap(l.max) })),
      sources,
    };
  }
  const ctx = { texts, glass, files, record: loops, ui };
  poison(ctx);
  const dir = path.join(root, name);
  const put = (f, bytes) => {
    if (bytes === null) return;
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), bytes);
  };
  for (const [f, text] of Object.entries(ctx.texts)) put(f, text);
  put(`${ui}/glass.json`, JSON.stringify(ctx.glass));
  for (const [f, bytes] of Object.entries(ctx.files)) put(`${ui}/haze-motion/${f}`, bytes);
  put(`${ui}/haze-motion/manifest.json`, ctx.record === null ? null : JSON.stringify(ctx.record, null, 2) + '\n');
  return dir;
}

const src = (c, kind, name) => c.record[kind].sources.find((x) => x.name === name);
const faultsOf = (dir) => {
  try {
    return loadRoot(dir).flatMap((args) => motionFaults(args));
  } catch (e) {
    return [`threw: ${e.message}`];
  }
};
const run = (dir) => spawnSync(process.execPath, [script, '--root', dir], { encoding: 'utf8' });

/** One poison: the function names it (matching `want`), and the command exits 1 saying so. Prints the red line the guard gave. */
function red(name, poison, want) {
  const dir = build(name.replace(/\W+/g, '-'), poison);
  const faults = faultsOf(dir);
  const line = faults.find((f) => want.test(f));
  check(name, Boolean(line), JSON.stringify(faults));
  if (line) console.log(`        red: ${line}`);
  const c = run(dir);
  check('  and the command exits 1 naming it', c.status === 1 && want.test(c.stderr), `${c.status} ${c.stderr}`);
}

try {
  /* ---- clean ---- */
  {
    const dir = build('clean');
    const faults = faultsOf(dir);
    check('a clean instance has no fault', faults.length === 0, JSON.stringify(faults));
    const c = run(dir);
    check('  and the command exits 0', c.status === 0, `${c.status} ${c.stderr}`);
  }
  {
    const dir = build('edge-clean', (c) => {
      for (const name of ['av1', 'vp9']) {
        src(c, 'wide', name).layers[0].frame0P999Diff = 6;
        src(c, 'wide', name).layers[0].frame0MeanDiff = 1;
        c.files[`wide.${name}.webm`] = Buffer.alloc(BUDGET_BYTES.wide, 1);
        src(c, 'wide', name).bytes = BUDGET_BYTES.wide;
        src(c, 'wide', name).sha256 = sha256(c.files[`wide.${name}.webm`]);
      }
    });
    const faults = faultsOf(dir);
    check('a frame 0 at exactly 6/255 and 1/255, and a file at exactly its budget, are clean', faults.length === 0, JSON.stringify(faults));
  }

  /* ---- (1) the record ---- */
  red('a missing manifest.json', (c) => { c.record = null; }, /manifest\.json: missing.*make-haze-motion\.mjs/);
  red('a loop the field has and the manifest has not', (c) => { delete c.record.narrow; }, /no narrow loop.*make-haze-motion\.mjs/);

  /* ---- (2) a stale loop ---- */
  red('a field layer\'s seed changed after the render', (c) => { c.glass.smoke.field.layers[0].seed = 4; }, /wide loop was rendered from other layers.*stale.*make-haze-motion\.mjs/);
  red('a narrow layer\'s cut changed after the render', (c) => { c.glass.smoke.field.narrow[0].cut = [0.2, 0.7]; }, /narrow loop was rendered from other layers/);
  red('the shader changed after the render (the dither\'s weight)', (c) => { c.texts['engine/ui/glass/haze.ts'] = c.texts['engine/ui/glass/haze.ts'].replace('* .012', '* .013'); c.record.wide.shaderSha256 = 'was'; }, /wide loop was rendered from another shader/);
  {
    const dir = build('shader-only', (c) => { c.texts['engine/ui/glass/haze.ts'] = c.texts['engine/ui/glass/haze.ts'].replace('* .012', '* .013'); });
    check('the shader changed with the record as it was is stale in both loops', faultsOf(dir).filter((f) => /another shader/.test(f)).length === 2, JSON.stringify(faultsOf(dir)));
  }
  {
    const dir = build('comment-only', (c) => {
      const text = c.texts['engine/ui/glass/haze.ts'];
      c.texts['engine/ui/glass/haze.ts'] = text.replace('/** GLSL ES 1.00.', '/* A comment, changed. GLSL ES 1.00.');
    });
    check('a comment changed in haze.ts leaves the loop as it is', faultsOf(dir).length === 0, JSON.stringify(faultsOf(dir)));
  }

  /* ---- (3) a layer drawn over its cap ---- */
  red('a layer drawn one step over its cap (drawnPeak = cap + 1)', (c) => { const l = c.record.wide.layers[1]; l.drawnPeak = l.cap + 1; }, /wide loop, layer 1 was drawn up to alpha 154 \(as recorded when the loop was rendered\), over the layer's cap 153/);
  red('a narrow layer drawn one step over its cap', (c) => { const l = c.record.narrow.layers[0]; l.drawnPeak = l.cap + 1; }, /narrow loop, layer 0 was drawn up to alpha 129 \(as recorded when the loop was rendered\), over the layer's cap 128/);
  red('a recorded cap that is not the layer\'s', (c) => { c.record.wide.layers[0].cap = 130; c.record.wide.layers[0].drawnPeak = 130; }, /layer 0 records a cap of 130 and the layer's is 128/);
  red('a layer with no drawnPeak', (c) => { delete c.record.wide.layers[0].drawnPeak; }, /layer 0 records no brightest alpha as drawn/);
  red('a layer short in the record', (c) => { c.record.wide.layers.pop(); }, /wide loop has 1 layer, and the field has 2/);
  {
    const dir = build('decoded-over', (c) => { src(c, 'wide', 'av1').layers[1].peak = c.record.wide.layers[1].cap + 18; });
    check('a decoded peak over the cap is recorded, not bounded (the draw clamps it)', faultsOf(dir).length === 0, JSON.stringify(faultsOf(dir)));
  }

  /* ---- (4) the draw's clamp ---- */
  const draw = (c, f) => { c.texts[DRAW_SOURCE] = f(c.texts[DRAW_SOURCE]); };
  red('the draw\'s clamp removed (the frame\'s alpha is not taken to the cap)', (c) => draw(c, (t) => t.replace(/min\((texture2D\([^;]*?\)\.r), u_cap\[i\]\)/, '$1')), /motion-gl\.ts: does not clamp each layer at its cap \(missing: a fragment shader that takes min\(texture2D/);
  red('the draw\'s cap uniform set to 1 and not to the layer\'s max', (c) => draw(c, (t) => t.replace(/gl\.uniform1f\(u\.cap\[i\]!, layers\[i\]\?\.max \?\? 1\)/, 'gl.uniform1f(u.cap[i]!, 1)')), /motion-gl\.ts: does not clamp.*missing: u_cap set from the layer's max/);
  const SAMPLE = 'min(texture2D(u_frame, st).r, u_cap[i])';
  const CAPSET = 'gl.uniform1f(u.cap[i]!, layers[i]?.max ?? 1)';
  red('the clamp removed from the shader and left in a // comment', (c) => draw(c, (t) => t.replace(SAMPLE, 'texture2D(u_frame, st).r') + `\n// ${SAMPLE}\n`), /missing: a fragment shader that takes min\(texture2D/);
  red('the clamp removed from the shader and left in a GLSL comment inside the template', (c) => draw(c, (t) => t.replace(`float a = ${SAMPLE} * on;`, `float a = texture2D(u_frame, st).r * on; // ${SAMPLE};`)), /missing: a fragment shader that takes min\(texture2D/);
  red('the clamp removed from the shader and left in a block comment', (c) => draw(c, (t) => t.replace(SAMPLE, 'texture2D(u_frame, st).r') + `\n/* ${SAMPLE} uniform float u_cap; */\n`), /missing: a fragment shader that takes min\(texture2D/);
  red('the clamp removed from the shader and left in an ordinary string', (c) => draw(c, (t) => t.replace(SAMPLE, 'texture2D(u_frame, st).r') + `\nexport const NOTE = '${SAMPLE}';\n`), /missing: a fragment shader that takes min\(texture2D/);
  red('the cap uniform set to 1 and the real call left in a comment', (c) => draw(c, (t) => t.replace(CAPSET, 'gl.uniform1f(u.cap[i]!, 1)') + `\n// ${CAPSET}\n`), /missing: u_cap set from the layer's max/);
  red('the cap uniform set to 1 and the call left inside the shader string', (c) => draw(c, (t) => t.replace(CAPSET, 'gl.uniform1f(u.cap[i]!, 1)').replace('void main() {', `// ${CAPSET}\nvoid main() {`)), /missing: u_cap set from the layer's max/);
  red('a draw that is missing', (c) => { delete c.texts[DRAW_SOURCE]; }, /motion-gl\.ts is missing/);

  /* ---- (5) frame 0 against the still ---- */
  red('a frame 0 whose 99.9th percentile is 7/255', (c) => { src(c, 'wide', 'av1').layers[0].frame0P999Diff = 7; }, /wide\.av1\.webm: the wide loop, layer 0's frame 0 is 7\/255 from the still at the 99\.9th percentile as recorded when the loop was rendered, over 6\/255/);
  red('a frame 0 whose mean is 1.01/255', (c) => { src(c, 'narrow', 'vp9').layers[0].frame0MeanDiff = 1.01; }, /narrow\.vp9\.webm: the narrow loop, layer 0's frame 0 is 1\.01\/255 from the still on average as recorded when the loop was rendered, over 1\/255/);
  red('a frame 0 with no difference recorded', (c) => { delete src(c, 'wide', 'vp9').layers[1].frame0P999Diff; }, /wide\.vp9\.webm: .*layer 1 records no frame 0 difference/);
  {
    const dir = build('max-diff', (c) => { src(c, 'wide', 'vp9').layers[0].frame0MaxDiff = 90; });
    check('the largest frame 0 difference is recorded, not bounded', faultsOf(dir).length === 0, JSON.stringify(faultsOf(dir)));
  }

  /* ---- (6) the files ---- */
  red('a wide file of 1,000,000 + 1 bytes', (c) => { c.files['wide.av1.webm'] = Buffer.alloc(BUDGET_BYTES.wide + 1, 1); src(c, 'wide', 'av1').bytes = BUDGET_BYTES.wide + 1; src(c, 'wide', 'av1').sha256 = sha256(c.files['wide.av1.webm']); }, /wide\.av1\.webm: is 1000001 bytes, over the wide loop's budget of 1000000/);
  red('a narrow file of 600,000 + 1 bytes', (c) => { c.files['narrow.av1.webm'] = Buffer.alloc(BUDGET_BYTES.narrow + 1, 1); src(c, 'narrow', 'av1').bytes = BUDGET_BYTES.narrow + 1; src(c, 'narrow', 'av1').sha256 = sha256(c.files['narrow.av1.webm']); }, /narrow\.av1\.webm: is 600001 bytes, over the narrow loop's budget of 600000/);
  red('a file with other bytes than the manifest records', (c) => { c.files['wide.av1.webm'] = Buffer.alloc(4999, 7); }, /wide\.av1\.webm: is 4999 bytes and manifest\.json says 5000/);
  red('a file of the same length with other bytes than the manifest hashed', (c) => { c.files['wide.av1.webm'] = Buffer.alloc(5000, 8); }, /wide\.av1\.webm: has other bytes than manifest\.json hashed \(sha256 [0-9a-f]{12} against the record's [0-9a-f]{12}\)/);
  red('a source whose record has no sha256', (c) => { delete src(c, 'narrow', 'vp9').sha256; }, /narrow\.vp9\.webm: manifest\.json records no sha256 for the narrow loop's vp9 source/);
  red('a file missing', (c) => { delete c.files['narrow.av1.webm']; }, /narrow\.av1\.webm: missing/);

  red('a vp9 file missing', (c) => { delete c.files['wide.vp9.webm']; }, /wide\.vp9\.webm: missing/);
  red('a vp9 file of the same length with other bytes', (c) => { c.files['wide.vp9.webm'] = Buffer.alloc(5100, 1); }, /wide\.vp9\.webm: has other bytes than manifest\.json hashed/);
  red('a vp9 file one byte off its record', (c) => { src(c, 'wide', 'vp9').bytes += 1; }, /wide\.vp9\.webm: is 5100 bytes and manifest\.json says 5101/);

  /* ---- (7) the sources ---- */
  red('a loop whose sources are []', (c) => { c.record.wide.sources = []; }, /the wide loop records no sources/);
  red('a loop with no sources key', (c) => { delete c.record.narrow.sources; }, /the narrow loop records no sources/);
  red('sources vp9 then av1', (c) => { c.record.wide.sources.reverse(); }, /the wide loop's sources are in the wrong order \(vp9, av1\)/);
  red('sources av1 alone', (c) => { c.record.narrow.sources = [src(c, 'narrow', 'av1')]; }, /the narrow loop's sources are av1, and the bake writes exactly av1, vp9/);
  red('two av1 sources and a vp9', (c) => { c.record.wide.sources = [src(c, 'wide', 'av1'), structuredClone(src(c, 'wide', 'av1')), src(c, 'wide', 'vp9')]; }, /the wide loop's sources are av1, av1, vp9/);
  red('a vp9 source with the codec string of another level', (c) => { src(c, 'wide', 'vp9').codec = 'vp09.00.40.08'; }, /wide\.vp9\.webm: records the codec vp09\.00\.40\.08 and the bake writes vp09\.00\.50\.08/);
  red('an av1 source with the codec string of another size', (c) => { src(c, 'narrow', 'av1').codec = 'av01.0.08M.08'; }, /narrow\.av1\.webm: records the codec av01\.0\.08M\.08 and the bake writes av01\.0\.04M\.08/);
  red('a vp9 source with a layer fewer than the field', (c) => { src(c, 'narrow', 'vp9').layers.pop(); }, /narrow\.vp9\.webm: records 0 layers, and the field has 1/);
  red('a wide vp9 source naming another loop\'s file', (c) => { src(c, 'wide', 'vp9').file = 'narrow.av1.webm'; }, /narrow\.av1\.webm: .*file.*wide\.vp9\.webm/);
  red('both sources naming one file', (c) => { src(c, 'wide', 'vp9').file = 'wide.av1.webm'; }, /wide\.av1\.webm: .*file.*wide\.vp9\.webm/);
  red('sources an object and not a list', (c) => { c.record.wide.sources = { av1: src(c, 'wide', 'av1') }; }, /the wide loop records no sources/);
  red('a null source entry', (c) => { c.record.wide.sources[1] = null; }, /the wide loop has a source with no file/);
  red('a source with no layers', (c) => { delete src(c, 'wide', 'vp9').layers; }, /wide\.vp9\.webm: records 0 layers, and the field has 2/);
  red('a source with no file', (c) => { delete src(c, 'wide', 'vp9').file; }, /the wide loop has a source with no file/);
  red('a file in the folder no source names', (c) => { c.files['old.av1.webm'] = Buffer.alloc(100, 1); }, /old\.av1\.webm: no source in manifest\.json names it/);

  /* ---- no instance ---- */
  {
    const dir = build('no-instance');
    fs.rmSync(path.join(dir, 'instances'), { recursive: true });
    const c = run(dir);
    check('no instance with a ui/glass.json exits 1 naming it', c.status === 1 && /no instance has a ui\/glass\.json/.test(c.stderr), `${c.status} ${c.stderr}`);
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`\n  haze-motion: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-haze-motion: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
