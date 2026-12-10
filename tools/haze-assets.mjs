/**
 * What the baked haze is made from, shared by tools/make-haze-assets.mjs (which writes the images and their record) and
 * tools/check-haze-assets.mjs (which reads the record against the committed files and the sources).
 *
 * The haze is drawn when the site is built and never in the player's browser (#1510; the owner's answer of 2026-12-09: "Bake at build time").
 * What decides a baked pixel is the shader and the way a layer is given it (engine/ui/glass/haze.ts), the pixels a layer gets and its size
 * classes (raster-size.ts, haze-classes.ts) and the field's layers in the instance's `glass.json`. `sourceSlices` names each as text, so the record
 * holds a hash of each: the TypeScript is hashed as the JavaScript it becomes with its comments gone, so a comment or a type changed leaves the
 * images as they are and a number or a line of the shader does not. The recipes' colors and opacities are not here: the mask is the same
 * under every surface's color (engine/ui/glass/Smoke.tsx), which is why all of them share one set.
 */
import crypto from 'node:crypto';
import ts from 'typescript';
import { canonicalJson } from './mail-assets.mjs';

export { canonicalJson };

/** SHA-256, hex. */
export const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

/** The engine files whose code decides a pixel, from the repository's root. */
export const ENGINE_SOURCES = ['engine/ui/glass/haze.ts', 'engine/ui/glass/raster-size.ts', 'engine/ui/glass/haze-classes.ts'];

/** Where an instance keeps what is baked, under its ui folder, and the record's name there. */
export const HAZE_DIR = 'haze';
export const RECORD = 'manifest.json';

/** The licensing declaration written beside the masks (tools/check-licenses.mjs reads it: every media file's terms are declared where its folder can be read). */
export const LICENSES = 'licenses.json';

/** The `licenses.json` rows for the baked masks `files`: one row, the layer's own terms. */
export const licenseRows = (files) => [{
  files: [...files].sort(),
  maker: 'Divided World',
  terms: 'layer',
  work: 'The field\'s haze masks',
  note: 'Computed when the site is built by the haze shader in engine/ui/glass/haze.ts from the numbers in ui/glass.json (tools/make-haze-assets.mjs). No one drew them, and a machine-made image may hold no copyright for this license to cover.',
}];

/** The libwebp options every layer is encoded with: lossless, and the pixels under zero alpha kept as they are. */
export const WEBP_OPTIONS = { lossless: 1, exact: 1, quality: 100, method: 6 };

/** The file one layer of one class is kept in, at one density (the pixel ratio it is drawn at). `kind` is `wide` or `narrow`. */
export const maskFile = (kind, cls, density, layer) => `${kind}-${cls.width}x${cls.height}-${density}x-${layer}.webp`;

/** The highest 8-bit alpha a layer whose recipe-free cap is `max` (0 to 1) can hold: the shader's last statement clamps to it. */
export const alphaCap = (max) => Math.ceil(max * 255);

/** TypeScript as the JavaScript it becomes with no comment: what the pixels depend on, and nothing the words or the types around it say. */
export function codeOf(text, fileName) {
  return ts.transpileModule(text, { fileName, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, removeComments: true } }).outputText;
}

/**
 * The parts the baked pixels are made from, as text keyed by the name the record uses. `texts` is each of ENGINE_SOURCES' text by path.
 * Throws, naming the part, where one is missing.
 * @returns {Record<string, string>}
 */
export function sourceSlices(glass, texts) {
  const field = glass?.smoke?.field;
  if (!Array.isArray(field?.layers) || field.layers.length === 0) throw new Error('glass.json smoke.field.layers: missing or empty');
  /** @type {Record<string, string>} */
  const out = {};
  for (const f of ENGINE_SOURCES) {
    if (typeof texts?.[f] !== 'string') throw new Error(`${f}: missing`);
    out[f] = codeOf(texts[f], f);
  }
  out['glass.json#smoke.field.layers'] = canonicalJson(field.layers);
  out['glass.json#smoke.field.narrow'] = canonicalJson(Array.isArray(field.narrow) ? field.narrow : []);
  return out;
}

/** The layers a kind of class is drawn with: the field's `layers` for `wide`, its `narrow` for `narrow` (none where there are none). */
export const layersOf = (glass, kind) => (kind === 'wide' ? glass.smoke.field.layers : Array.isArray(glass.smoke.field.narrow) ? glass.smoke.field.narrow : []);

/** What a WebP file's first chunk is, from its header: `VP8L` is lossless; null is not a WebP at all. */
export function webpChunk(bytes) {
  if (bytes.length < 16 || bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WEBP') return null;
  return bytes.toString('latin1', 12, 16);
}
