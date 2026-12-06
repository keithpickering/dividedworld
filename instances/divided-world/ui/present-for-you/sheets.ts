/**
 * Present For You's tinted sheets (docs/plans/2026-12-05-present-renders-design.md, section 2; tint.ts holds the arithmetic). `tintedSheet(sheet, wrapping)`
 * loads that sheet's layers (art/manifest.json lists them: three, or four with `inside`), tints them once per color pair and sheet, and answers an object URL
 * of the result, or null when a layer would not load, so the caller draws its fallback. The cache holds 24 sheets, drops the least
 * recently asked and revokes its URL. A failed load is retried on the next ask, never cached. Two askers of one pair and sheet share one job. Jobs run one at a time on the one scratch canvas, which is the size of one
 * sheet (at most 12 frames of 192 x 240, never a post's).
 *
 * Holding: every `tintedSheet` that answers a URL counts one hold on that entry, and eviction never drops a held one, so a mounted Box's image is never revoked
 * under it. Callers MUST call `releaseSheet(sheet, wrapping)` in their cleanup (an effect's teardown) once per answered ask; while every entry is held the cache
 * may exceed 24, and shrinks back as holds are released. A release for a pair not held is a no-op.
 *
 * `makeSheetTinter` takes its loader, encoder and manifest, so a test runs it with no canvas; `tintedSheet` is the one on the real ones. The art files are
 * imported lazily with `?url`, so the sheets a page never asks for are never fetched.
 */
import { paperOf, ribbonOf, type Wrapping } from '../../cards/present-wrapping.ts';
import { tintPixels } from './tint.ts';

export type SheetName = 'rest' | 'shake' | 'open' | 'lid';
export interface Pixels { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray }
export interface SheetTinterDeps {
  manifest(): Promise<{ readonly exposure: number; readonly sheets: Readonly<Record<string, { readonly layers: readonly string[] }>> }>;
  load(sheet: string, layer: string): Promise<Pixels>;
  encode(px: Pixels): Promise<string>;
  revoke(url: string): void;
}

export const CACHE_LIMIT = 24;

export function makeSheetTinter(deps: SheetTinterDeps) {
  const cache = new Map<string, string>(); // insertion order is recency: a hit is deleted and set again
  const holds = new Map<string, number>(); // how many askers still show an entry's URL
  const inflight = new Map<string, Promise<string | null>>();
  let queue: Promise<unknown> = Promise.resolve();
  const keyOf = (sheet: string, wrapping: Wrapping) => `${sheet}|${wrapping.paper}|${wrapping.ribbon}`;

  async function tint(sheet: string, wrapping: Wrapping): Promise<string | null> {
    try {
      const m = await deps.manifest();
      const names = m.sheets[sheet]?.layers;
      if (!names) return null;
      const L: Record<string, Pixels> = {};
      const loaded = await Promise.all(names.map((name) => deps.load(sheet, name))); // the fetches overlap; the canvas work below stays serial
      names.forEach((name, i) => { L[name] = loaded[i]!; });
      const paper = L.paper, ribbon = L.ribbon, shine = L.shine;
      if (!paper || !ribbon || !shine) return null;
      for (const px of Object.values(L)) if (px.width !== paper.width || px.height !== paper.height || px.data.length !== paper.data.length) return null;
      const data = tintPixels(paper.data, ribbon.data, shine.data, L.inside?.data ?? null, { paper: paperOf(wrapping.paper).hex, ribbon: ribbonOf(wrapping.ribbon).hex }, m.exposure);
      return await deps.encode({ width: paper.width, height: paper.height, data });
    } catch {
      return null;
    }
  }

  /** Drops the least recently asked entries that nobody holds until the cache is within its limit; held entries stay, so it may sit over. */
  function evict(): void {
    for (const key of [...cache.keys()]) {
      if (cache.size <= CACHE_LIMIT) return;
      if (holds.has(key)) continue;
      const url = cache.get(key)!;
      cache.delete(key);
      try { deps.revoke(url); } catch { /* the entry is gone either way */ }
    }
  }

  const hold = (key: string) => holds.set(key, (holds.get(key) ?? 0) + 1);

  function tintedSheet(sheet: string, wrapping: Wrapping): Promise<string | null> {
    const key = keyOf(sheet, wrapping);
    const hit = cache.get(key);
    if (hit !== undefined) { cache.delete(key); cache.set(key, hit); hold(key); return Promise.resolve(hit); }
    const pending = inflight.get(key);
    if (pending) return pending.then((url) => { if (url !== null) hold(key); return url; });
    const job = queue.then(() => tint(sheet, wrapping)).then((url) => {
      if (url === null) return null;
      cache.set(key, url);
      hold(key); // the first asker's, before eviction, so the entry just made is not the one dropped
      evict();
      return url;
    }).finally(() => { inflight.delete(key); });
    queue = job.catch(() => null); // the next job runs whatever became of this one
    inflight.set(key, job);
    return job;
  }

  /** Drops one hold taken by a `tintedSheet` that answered a URL. A pair that is not held is left alone. */
  function releaseSheet(sheet: string, wrapping: Wrapping): void {
    const key = keyOf(sheet, wrapping);
    const n = holds.get(key);
    if (n === undefined || !cache.has(key)) return;
    if (n > 1) holds.set(key, n - 1); else holds.delete(key);
    evict();
  }

  return { tintedSheet, releaseSheet, size: () => cache.size };
}

/* ---- the real loader and encoder: Vite's ?url imports, one reused scratch canvas ---- */

const URLS: Record<string, () => Promise<{ default: string }>> = {
  'rest-paper': () => import('./art/rest-paper.webp?url'), 'rest-ribbon': () => import('./art/rest-ribbon.webp?url'), 'rest-shine': () => import('./art/rest-shine.webp?url'),
  'shake-paper': () => import('./art/shake-paper.webp?url'), 'shake-ribbon': () => import('./art/shake-ribbon.webp?url'), 'shake-shine': () => import('./art/shake-shine.webp?url'),
  'open-paper': () => import('./art/open-paper.webp?url'), 'open-ribbon': () => import('./art/open-ribbon.webp?url'), 'open-shine': () => import('./art/open-shine.webp?url'), 'open-inside': () => import('./art/open-inside.webp?url'),
  'lid-paper': () => import('./art/lid-paper.webp?url'), 'lid-ribbon': () => import('./art/lid-ribbon.webp?url'), 'lid-shine': () => import('./art/lid-shine.webp?url'), 'lid-inside': () => import('./art/lid-inside.webp?url'),
};

let scratch: HTMLCanvasElement | null = null;
const surface = (w: number, h: number): CanvasRenderingContext2D => {
  scratch ??= document.createElement('canvas');
  scratch.width = w; scratch.height = h; // a size change clears it
  return scratch.getContext('2d', { willReadFrequently: true })!;
};

const real = makeSheetTinter({
  manifest: async () => (await import('./art/manifest.json')).default,
  async load(sheet, layer) {
    const load = URLS[`${sheet}-${layer}`];
    if (!load) throw new Error(`no art for ${sheet}-${layer}`);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = (await load()).default;
    await img.decode();
    const ctx = surface(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, img.naturalWidth, img.naturalHeight);
    return { width: d.width, height: d.height, data: d.data };
  },
  async encode(px) {
    const ctx = surface(px.width, px.height);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
    const blob = await new Promise<Blob | null>((res) => scratch!.toBlob(res, 'image/png'));
    if (!blob) throw new Error('the sheet would not encode');
    return URL.createObjectURL(blob);
  },
  revoke: (url) => URL.revokeObjectURL(url),
});

export const tintedSheet = real.tintedSheet;
export const releaseSheet = real.releaseSheet;

/** Decodes a sheet's URL before it is drawn, so swapping a background to it never shows a blank frame while the browser decodes. Answers when decoded, or at once where there is no decoder. */
export async function decodedSheet(url: string): Promise<void> {
  if (typeof Image === 'undefined') return;
  const img = new Image();
  img.src = url;
  try { if (typeof img.decode === 'function') await img.decode(); } catch { /* drawn undecoded, as before */ }
}

/**
 * Warms the sheets an open will draw (the open box and the flying lid) while the open's request is out, so neither is tinted or decoded at the pop: the lid leaves the box on the frame the box opens. Every
 * box shakes and warms the same sheets, whatever it holds, so the warming says nothing the answer has not. Each answered ask is held until `release` is called, which lets go of every one, once.
 */
export function warmSheets(wrapping: Wrapping, names: readonly SheetName[] = ['open', 'lid']): () => void {
  let live = true;
  const held: SheetName[] = [];
  for (const name of names) {
    void tintedSheet(name, wrapping).then(async (url) => {
      if (url === null) return;
      if (!live) { releaseSheet(name, wrapping); return; }
      held.push(name);
      await decodedSheet(url);
    });
  }
  return () => { if (!live) return; live = false; for (const name of held.splice(0)) releaseSheet(name, wrapping); };
}
