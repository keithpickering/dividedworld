/**
 * Tests for the guard in tools/check-haze-assets.mjs.
 *
 *   node tools/test-haze-assets.mjs
 *
 * The guard fails an instance whose baked haze is not what the manifest says, or was made from sources that have moved since (#1510). This reads
 * no instance's masks: each case writes a repository-shaped scratch folder (the engine's three source files, copied as they are, and an instance's
 * ui/ with glass.json and haze/ holding a tiny lossless WebP for every layer of every class and a manifest of them), from bytes made here, and runs
 * the check over it through its function and through the command, whose exit code is what the build reads. A poison is applied to the folder and
 * the guard must name it.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hazeFaults, loadRoot } from './check-haze-assets.mjs';
import { ENGINE_SOURCES, WEBP_OPTIONS, alphaCap, layersOf, maskFile, sha256, sourceSlices } from './haze-assets.mjs';
import { sorted } from './mail-assets.mjs';
import { initWebp } from './webp-wasm.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const script = path.join(here, 'check-haze-assets.mjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'haze-'));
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

const { encode } = await initWebp({ decode: false });
/** @type {{ HAZE_CLASSES: Record<string, { width: number, height: number }[]>, HAZE_DENSITIES: number[] }} */
const { HAZE_CLASSES, HAZE_DENSITIES } = await import(pathToFileURL(path.join(repo, 'engine/ui/glass/haze-classes.ts')).href);

const ui = 'instances/x/ui';
const layer = (kind, lit, seed, max) => ({ kind, lit, scale: [1, 2], seed, cut: [0.3, 0.8], reach: 0.5, base: 0.1, max, drift: { seconds: 30, travel: 100 } });
const GLASS = { smoke: { field: { layers: [layer('soft', 'top', 3, 0.5), layer('sharp', 'floor', 8, 0.6)], narrow: [layer('soft', 'top', 9, 0.5)], lights: { top: { at: 0.58, spread: 0.4 }, floor: {} } } } };

/** A lossless WebP of 8 by 6, white, whose alpha climbs to `peak` (and is `peak` alone at one pixel), or lossy where asked. */
async function webp(peak, { lossy = false, width = 8, height = 6 } = {}) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let p = 0; p < width * height; p++) data[p * 4 + 3] = Math.min(peak, Math.round((peak * p) / (width * height - 1)));
  return { bytes: Buffer.from(await encode({ data, width, height }, lossy ? { quality: 40 } : WEBP_OPTIONS)), width, height };
}

/** A repository-shaped folder, the record made as tools/make-haze-assets.mjs makes it, `poison` applied to the files (null deletes) before they are written. */
/** @param {string} name @param {(ctx: any) => unknown} [poison] */
async function build(name, poison = () => {}) {
  const files = {};
  for (const f of ENGINE_SOURCES) files[f] = fs.readFileSync(path.join(repo, f), 'utf8');
  const glass = structuredClone(GLASS);
  const texts = { ...files };
  const classes = { wide: [], narrow: [] };
  const masks = {};
  for (const kind of ['wide', 'narrow']) {
    const layers = layersOf(glass, kind);
    for (const cls of HAZE_CLASSES[kind]) {
      /* The classes the pixel cap makes one image at both densities (the large ones) are one file, as the bake writes them. */
      const one = cls.width >= 1920;
      const made = new Map();
      for (const density of HAZE_DENSITIES) {
        const entry = { width: cls.width, height: cls.height, density, layers: [] };
        for (const [i, l] of layers.entries()) {
          if (one && made.has(i)) { entry.layers.push(made.get(i)); continue; }
          const peak = Math.min(alphaCap(l.max), 100 + i);
          const m = await webp(peak);
          const file = maskFile(kind, cls, density, i);
          masks[file] = m.bytes;
          const e = { file, width: m.width, height: m.height, bytes: m.bytes.length, sha256: sha256(m.bytes), peak };
          made.set(i, e);
          entry.layers.push(e);
        }
        classes[kind].push(entry);
      }
    }
  }
  const sources = sorted(Object.fromEntries(Object.entries(sourceSlices(glass, texts)).map(([k, t]) => [k, sha256(Buffer.from(t))])));
  const ctx = { files, glass, masks, record: { classes, sources }, ui };
  await poison(ctx);
  const dir = path.join(root, name);
  const put = (f, bytes) => {
    if (bytes === null) return;
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), bytes);
  };
  for (const [f, text] of Object.entries(ctx.files)) put(f, text);
  put(`${ui}/glass.json`, JSON.stringify(ctx.glass));
  for (const [f, bytes] of Object.entries(ctx.masks)) put(`${ui}/haze/${f}`, bytes);
  put(`${ui}/haze/manifest.json`, ctx.record === null ? null : JSON.stringify(ctx.record, null, 2) + '\n');
  return dir;
}

const faultsOf = async (dir) => {
  try {
    return (await Promise.all((await loadRoot(dir)).map((args) => hazeFaults(args)))).flat();
  } catch (e) {
    return [`threw: ${e.message}`];
  }
};
const run = (dir) => spawnSync(process.execPath, [script, '--root', dir], { encoding: 'utf8' });

/** One poison: the function names it (matching `want`), and the command exits 1 saying so. */
async function red(name, poison, want) {
  const dir = await build(name.replace(/\W+/g, '-'), poison);
  const faults = await faultsOf(dir);
  check(name, faults.some((f) => want.test(f)), JSON.stringify(faults));
  const c = run(dir);
  check('  and the command exits 1 naming it', c.status === 1 && want.test(c.stderr), `${c.status} ${c.stderr}`);
}
const bake = /make-haze-assets\.mjs/;
const wide1440 = (c, density = 1) => c.record.classes.wide.find((k) => k.width === 1440 && k.density === density);

try {
  /* ---- clean ---- */
  {
    const dir = await build('clean');
    const faults = await faultsOf(dir);
    check('a clean instance has no fault', faults.length === 0, JSON.stringify(faults));
    const c = run(dir);
    check('  and the command exits 0', c.status === 0, `${c.status} ${c.stderr}`);
  }

  /* ---- (2) a source moved after the bake ---- */
  await red('the shader changed after the bake (the dither\'s weight)', (c) => { c.files['engine/ui/glass/haze.ts'] = c.files['engine/ui/glass/haze.ts'].replace('* .012', '* .013'); }, /haze\.ts.*changed after the haze was baked.*make-haze-assets\.mjs/);
  await red('the way a layer is given its numbers changed (the seed\'s offset)', (c) => { c.files['engine/ui/glass/haze.ts'] = c.files['engine/ui/glass/haze.ts'].replace('0.7548776662', '0.7548776663'); }, /haze\.ts.*changed after the haze was baked/);
  await red('the pixel budget changed', (c) => { c.files['engine/ui/glass/raster-size.ts'] = c.files['engine/ui/glass/raster-size.ts'].replace('2_000_000', '3_000_000'); }, /raster-size\.ts.*changed after the haze was baked/);
  await red('a size class moved', (c) => { c.files['engine/ui/glass/haze-classes.ts'] = c.files['engine/ui/glass/haze-classes.ts'].replace('width: 1440, height: 900', 'width: 1450, height: 900'); }, /haze-classes\.ts.*changed after the haze was baked/);
  await red('a field layer\'s scale changed', (c) => { c.glass.smoke.field.layers[1].scale = [6, 2]; }, /smoke\.field\.layers.*changed after the haze was baked.*make-haze-assets\.mjs/);
  await red('a narrow layer\'s cut changed', (c) => { c.glass.smoke.field.narrow[0].cut = [0.2, 0.7]; }, /smoke\.field\.narrow.*changed after the haze was baked/);
  await red('a layer\'s drift travel changed (the size it is drawn at)', (c) => { c.glass.smoke.field.layers[0].drift.travel = 140; }, /smoke\.field\.layers.*changed after the haze was baked/);
  {
    const dir = await build('comment-only', (c) => { c.files['engine/ui/glass/haze.ts'] = c.files['engine/ui/glass/haze.ts'].replace('/** GLSL ES 1.00.', '/* A comment, changed. GLSL ES 1.00.'); });
    const faults = await faultsOf(dir);
    check('a comment changed in haze.ts leaves the images as they are', faults.length === 0, JSON.stringify(faults));
  }
  {
    const dir = await build('reordered', (c) => {
      const flip = (o) => (Array.isArray(o) ? o.map(flip) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).reverse().map((k) => [k, flip(o[k])])) : o);
      c.glass = flip(c.glass);
    });
    const faults = await faultsOf(dir);
    check('a glass.json with its keys in another order is clean', faults.length === 0, JSON.stringify(faults));
  }
  {
    const dir = await build('recipes', (c) => { c.glass.smoke.recipes = { page: { colors: [{ color: '#fff', opacity: 1 }] } }; c.glass.keys = { standard: {} }; });
    const faults = await faultsOf(dir);
    check('a recipe or a color changed leaves the masks as they are (every surface shares them)', faults.length === 0, JSON.stringify(faults));
  }

  /* ---- (1) the record ---- */
  await red('a missing manifest.json', (c) => { c.record = null; }, /manifest\.json.*missing.*make-haze-assets\.mjs/);

  /* ---- (3) a class or a layer is missing ---- */
  await red('a class the table has and the manifest has not', (c) => { c.record.classes.wide = c.record.classes.wide.filter((k) => k.width !== 1440); }, /wide class 1440x900 at 1x is missing from manifest\.json/);
  await red('a narrow class the manifest has not', (c) => { c.record.classes.narrow.pop(); }, /narrow class 590x900 at 2x is missing from manifest\.json/);
  await red('a class the manifest has and the table has not', (c) => { c.record.classes.wide.push({ ...wide1440(c), width: 1500 }); }, /wide class 1500x900 at 1x.*haze-classes\.ts does not/);
  await red('a class with a layer short', (c) => { wide1440(c).layers.pop(); }, /wide class 1440x900 at 1x has 1 mask.*2 layers/);
  await red('a manifest with no narrow classes where the field has a narrow layer', (c) => { c.record.classes.narrow = []; }, /narrow class 360x800 at 1x is missing/);

  /* ---- (4) the files ---- */
  await red('a mask file missing', (c) => { delete c.masks[maskFile('wide', { width: 1440, height: 900 }, 1, 1)]; }, /wide-1440x900-1x-1\.webp.*missing/);
  await red('a mask file with other pixels (a good WebP, not the baked one)', async (c) => { c.masks[maskFile('wide', { width: 1440, height: 900 }, 1, 0)] = (await webp(60)).bytes; }, /wide-1440x900-1x-0\.webp.*differs from manifest\.json.*make-haze-assets\.mjs/);
  await red('a mask file with one byte changed', (c) => { const f = maskFile('narrow', { width: 480, height: 900 }, 1, 0); const b = Buffer.from(c.masks[f]); b[b.length - 1] ^= 1; c.masks[f] = b; }, /narrow-480x900-1x-0\.webp.*differs from manifest\.json/);
  await red('a mask file the manifest does not name', async (c) => { c.masks['wide-1440x900-9.webp'] = (await webp(10)).bytes; }, /wide-1440x900-9\.webp.*not named by manifest\.json/);
  await red('a file under a name two layers share', (c) => { wide1440(c).layers[1].file = wide1440(c).layers[0].file; }, /wide-1440x900-1x-0\.webp.*named twice/);

  await red('a density the table has and the manifest has not', (c) => { c.record.classes.wide = c.record.classes.wide.filter((k) => !(k.width === 1440 && k.density === 2)); }, /wide class 1440x900 at 2x is missing from manifest\.json/);
  await red('a file named by a layer of another class', (c) => { c.record.classes.wide.find((k) => k.width === 1280 && k.density === 2).layers[0] = { ...wide1440(c).layers[0] }; }, /wide-1440x900-1x-0\.webp.*named twice/);
  await red('one file named for both densities of a class, the second lying about the highest alpha', (c) => {
    const k = c.record.classes.wide.find((x) => x.width === 1920 && x.density === 2);
    k.layers[0] = { ...k.layers[0], peak: k.layers[0].peak - 1 };
  }, /wide-1920x1000-1x-0\.webp.*named twice/);
  {
    const dir = await build('one-file-two-densities');
    const m = JSON.parse(fs.readFileSync(path.join(dir, ui, 'haze', 'manifest.json'), 'utf8')).classes.wide;
    const at = (d) => m.find((x) => x.width === 1920 && x.density === d).layers[0].file;
    check('a large class names one file for both densities, and that is clean', at(1) === at(2) && at(1) === 'wide-1920x1000-1x-0.webp');
  }

  /* ---- (5) what is in a file ---- */
  const kept = async (c, file, entry, made) => { c.masks[file] = made.bytes; Object.assign(entry, { bytes: made.bytes.length, sha256: sha256(made.bytes) }); };
  await red('a lossy WebP, with the manifest made to agree with it', async (c) => {
    const e = wide1440(c).layers[0];
    await kept(c, e.file, e, await webp(e.peak, { lossy: true }));
  }, /wide-1440x900-1x-0\.webp.*not a lossless WebP/);
  await red('a PNG named .webp, with the manifest made to agree with it', (c) => {
    const e = wide1440(c).layers[0];
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
    c.masks[e.file] = png; Object.assign(e, { bytes: png.length, sha256: sha256(png) });
  }, /wide-1440x900-1x-0\.webp.*not a lossless WebP/);
  await red('a mask whose pixel size is not the manifest\'s', (c) => { wide1440(c).layers[0].width += 1; }, /wide-1440x900-1x-0\.webp.*is 8x6.*manifest\.json says 9x6/);
  await red('a mask whose highest alpha is not the manifest\'s', (c) => { wide1440(c).layers[1].peak -= 1; }, /wide-1440x900-1x-1\.webp.*highest alpha is 101.*manifest\.json says 100/);
  await red('a mask over its layer\'s cap (a haze the contrast guard never composited)', async (c) => {
    const e = wide1440(c).layers[0];
    await kept(c, e.file, e, await webp(200));
    e.peak = 200;
  }, /wide-1440x900-1x-0\.webp.*highest alpha 200 is over the layer's cap 128/);
  await red('a blank mask', async (c) => {
    const e = wide1440(c).layers[0];
    await kept(c, e.file, e, await webp(0));
    e.peak = 0;
  }, /wide-1440x900-1x-0\.webp.*blank/);
  await red('a narrow mask over its cap', async (c) => {
    const e = c.record.classes.narrow[0].layers[0];
    await kept(c, e.file, e, await webp(130));
    e.peak = 130;
  }, /narrow-360x800-1x-0\.webp.*over the layer's cap 128/);

  /* ---- no instance ---- */
  {
    const dir = await build('no-instance');
    fs.rmSync(path.join(dir, 'instances'), { recursive: true });
    const c = run(dir);
    check('no instance with a ui/glass.json exits 1 naming it', c.status === 1 && /no instance has a ui\/glass\.json/.test(c.stderr), `${c.status} ${c.stderr}`);
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`\n  haze: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-haze-assets: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
