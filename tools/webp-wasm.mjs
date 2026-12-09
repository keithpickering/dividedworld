/**
 * The WebP codec for the tools, @jsquash/webp (libwebp compiled to WebAssembly), started in node: the package expects a browser's loader, so the
 * modules' own `.wasm` files are compiled here and handed to it. Shared by tools/make-haze-assets.mjs (which encodes) and
 * tools/check-haze-assets.mjs (which decodes what is committed).
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.dirname(require.resolve('@jsquash/webp/package.json'));
const load = async (file) => WebAssembly.compile(fs.readFileSync(path.join(root, 'codec', file)));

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
