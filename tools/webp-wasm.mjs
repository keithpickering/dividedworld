/**
 * The WebP codec for the tools, @jsquash/webp (libwebp compiled to WebAssembly), started in node: the package expects a browser's loader, so the
 * modules' own `.wasm` files are compiled here and handed to it. Shared by tools/make-haze-assets.mjs (which encodes) and
 * tools/check-haze-assets.mjs (which decodes what is committed), and by tools/make-art-copies.mjs, which resizes between
 * the two with @jsquash/resize (Squoosh's resizer), started the same way.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.dirname(require.resolve('@jsquash/webp/package.json'));
const load = async (file) => WebAssembly.compile(fs.readFileSync(path.join(root, 'codec', file)));

/** `resize(imageData, options)`, ready. */
export async function initResize() {
  const at = path.dirname(require.resolve('@jsquash/resize/package.json'));
  const m = await import(pathToFileURL(path.join(at, 'index.js')).href);
  await m.initResize(await WebAssembly.compile(fs.readFileSync(path.join(at, 'lib/resize/pkg/squoosh_resize_bg.wasm'))));
  return m.default;
}

/** `{ encode(imageData, options), decode(bytes) }`, each ready. */
export async function initWebp({ encode: wantEncode = true, decode: wantDecode = true } = {}) {
  const out = {};
  if (wantEncode) {
    const m = await import(pathToFileURL(path.join(root, 'encode.js')).href);
    await m.init(await load('enc/webp_enc.wasm'));
    out.encode = m.default;
  }
  if (wantDecode) {
    const m = await import(pathToFileURL(path.join(root, 'decode.js')).href);
    await m.init(await load('dec/webp_dec.wasm'));
    out.decode = m.default;
  }
  return out;
}
