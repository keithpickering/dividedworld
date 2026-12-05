/**
 * Present For You's tinted sheets (docs/plans/2026-12-05-present-renders-design.md, section 2; tint.ts holds the arithmetic). `tintedSheet(sheet, wrapping)`
 * loads that sheet's layers (art/manifest.json lists them: three, or four with `inside`), tints them once per color pair and sheet, and answers an object URL
 * of the result, or null when a layer would not load, so the caller draws its fallback. A failed load is not cached. The cache holds 24 sheets, drops the least
 * recently asked and revokes its URL. Two askers of one pair and sheet share one job. Jobs run one at a time on the one scratch canvas, which is the size of one
 * sheet (at most 12 frames of 192 x 240, never a post's).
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
  const inflight = new Map<string, Promise<string | null>>();
  let queue: Promise<unknown> = Promise.resolve();

  async function tint(sheet: string, wrapping: Wrapping): Promise<string | null> {
    try {
      const m = await deps.manifest();
      const names = m.sheets[sheet]?.layers;
      if (!names) return null;
      const L: Record<string, Pixels> = {};
      for (const name of names) L[name] = await deps.load(sheet, name);
      const paper = L.paper, ribbon = L.ribbon, shine = L.shine;
      if (!paper || !ribbon || !shine) return null;
      for (const px of Object.values(L)) if (px.width !== paper.width || px.height !== paper.height || px.data.length !== paper.data.length) return null;
      const data = tintPixels(paper.data, ribbon.data, shine.data, L.inside?.data ?? null, { paper: paperOf(wrapping.paper).hex, ribbon: ribbonOf(wrapping.ribbon).hex }, m.exposure);
      return await deps.encode({ width: paper.width, height: paper.height, data });
    } catch {
      return null;
    }
  }

  function tintedSheet(sheet: string, wrapping: Wrapping): Promise<string | null> {
    const key = `${sheet}|${wrapping.paper}|${wrapping.ribbon}`;
    const hit = cache.get(key);
    if (hit !== undefined) { cache.delete(key); cache.set(key, hit); return Promise.resolve(hit); }
    const pending = inflight.get(key);
    if (pending) return pending;
    const job = queue.then(() => tint(sheet, wrapping)).then((url) => {
      inflight.delete(key);
      if (url === null) return null;
      cache.set(key, url);
      while (cache.size > CACHE_LIMIT) {
        const oldest = cache.keys().next().value!;
        deps.revoke(cache.get(oldest)!);
        cache.delete(oldest);
      }
      return url;
    });
    queue = job;
    inflight.set(key, job);
    return job;
  }

  return { tintedSheet, size: () => cache.size };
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
