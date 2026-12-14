/**
 * Heads Will Roll's sky (docs/plans/2026-12-13-heads-will-roll-gravity-plan.md, Task 2; the pictures are
 * docs/research/2026-12-13-heads-will-roll-gravity/space.py's, run as it stands): `space.webp` the dark sky with its dust clouds, `stars.webp` the
 * bright stars alone on a clear ground. The words are drawn in #f2f5ff (relative luminance 0.905), so 4.5 to 1 over the sky needs a luminance of
 * at most 0.162; the faint stars are the 1% allowed over it. `skyFaults` is pure over the folder's files, so the last test drives it red.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { webpInfo } from '../../../../tools/art-files.mjs';
import { initWebp } from '../../../../tools/webp-wasm.mjs';

const art = path.join(path.dirname(fileURLToPath(import.meta.url)), 'art');
const BUDGET = 60 * 1024;
const WIDTH = 1280;
const HEIGHT = 720;
/** The most a sky pixel's relative luminance may be for 4.5 to 1 under #f2f5ff. */
const MOST_LUMINANCE = 0.162;

interface Pixels { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray }
type Decode = (bytes: Buffer) => Promise<Pixels>;

const linear = (c: number): number => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminance = (r: number, g: number, b: number): number => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** Every fault of the sky's folder, as lines naming the file and the predicate; [] when all is well. */
export async function skyFaults(files: ReadonlyMap<string, Buffer>, decode: Decode): Promise<string[]> {
  const out: string[] = [];
  const licensesRaw = files.get('licenses.json');
  if (licensesRaw === undefined) return ['licenses.json is missing'];
  const licensed = new Set((JSON.parse(licensesRaw.toString('utf8')) as { files: string[] }[]).flatMap((l) => l.files));
  for (const name of files.keys()) if (name !== 'licenses.json' && !licensed.has(name)) out.push(`${name}: is in the folder but not in licenses.json`);
  for (const name of licensed) if (!files.has(name)) out.push(`${name}: is in licenses.json but not in the folder`);
  let total = 0;
  for (const b of files.values()) total += b.length;
  if (total > BUDGET) out.push(`the folder is ${total} bytes, over the ${BUDGET} budget`);
  for (const name of ['space.webp', 'stars.webp']) {
    const bytes = files.get(name);
    if (bytes === undefined) { out.push(`${name}: is missing`); continue; }
    const info = webpInfo(bytes);
    if ('fault' in info) { out.push(`${name}: ${info.fault}`); continue; }
    if (info.width !== WIDTH || info.height !== HEIGHT) out.push(`${name}: is ${info.width} x ${info.height}, not ${WIDTH} x ${HEIGHT}`);
    const px = await decode(bytes);
    const n = px.width * px.height;
    let count = 0;
    for (let i = 0; i < n; i++) {
      const [r, g, b, a] = [px.data[i * 4]!, px.data[i * 4 + 1]!, px.data[i * 4 + 2]!, px.data[i * 4 + 3]!];
      if (name === 'space.webp' ? luminance(r, g, b) > MOST_LUMINANCE : a === 0) count++;
    }
    if (name === 'space.webp' && count > n * 0.01) out.push(`space.webp: ${(100 * count / n).toFixed(2)}% of pixels are brighter than ${MOST_LUMINANCE}, over 1%`);
    if (name === 'stars.webp' && count < n * 0.97) out.push(`stars.webp: only ${(100 * count / n).toFixed(2)}% of pixels are clear, under 97%`);
  }
  return out;
}

const readFolder = (): Map<string, Buffer> => new Map(fs.readdirSync(art).map((f) => [f, fs.readFileSync(path.join(art, f))]));
const decoder = async (): Promise<Decode> => {
  const { decode } = await initWebp({ encode: false });
  return async (bytes) => decode(bytes) as Promise<Pixels>;
};

test('the sky: every file licensed, each picture 1280 x 720, the clouds under the words\' contrast, the stars on a clear ground, at most 60 KB', async () => {
  assert.deepEqual(await skyFaults(readFolder(), await decoder()), []);
});

test('the guard is red on an unlicensed file, a bright sky, an opaque star field, a folder over budget, a wrong size, a missing picture and no licenses', async () => {
  const real = readFolder();
  const decode = await decoder();
  const stray = new Map(real).set('extra.png', Buffer.alloc(10));
  assert.match((await skyFaults(stray, decode)).join('\n'), /extra\.png: is in the folder but not in licenses\.json/u);
  const bright: Decode = async (b) => { const p = await decode(b); return { ...p, data: p.data.map((v, i) => (i % 4 === 3 ? 255 : 200)) as Uint8ClampedArray }; };
  const faults = (await skyFaults(real, bright)).join('\n');
  assert.match(faults, /space\.webp: 100\.00% of pixels are brighter/u);
  assert.match(faults, /stars\.webp: only 0\.00% of pixels are clear/u);
  const big = new Map(real).set('space.webp', Buffer.concat([real.get('space.webp')!, Buffer.alloc(BUDGET)]));
  assert.match((await skyFaults(big, decode)).join('\n'), /over the 61440 budget/u);
  const other = fs.readFileSync(path.join(art, '..', '..', 'present-for-you', 'art', 'rest-paper.webp'));
  assert.match((await skyFaults(new Map(real).set('stars.webp', other), decode)).join('\n'), /stars\.webp: is \d+ x \d+, not 1280 x 720/u);
  const gone = new Map(real);
  gone.delete('space.webp');
  assert.match((await skyFaults(gone, decode)).join('\n'), /space\.webp: is in licenses\.json but not in the folder/u);
  const unlicensed = new Map(real);
  unlicensed.delete('licenses.json');
  assert.deepEqual(await skyFaults(unlicensed, decode), ['licenses.json is missing']);
});
