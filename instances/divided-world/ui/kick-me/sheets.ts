/**
 * Kick Me's painter (docs/plans/2026-12-06-kick-me-renders-design.md, sections 2 and 6; paint.ts holds the pure arithmetic, present-for-you/sheets.ts is the model).
 * `signFrames(play, kicks, boos, sheet)` paints the flat cardboard (a splotch per boo (at most BOO_CAP), then a boot print per kick, in order), wraps it over each frame of the named
 * render sheet, and answers one PNG object URL for the frames laid in a horizontal strip, or null when anything would not load, so the caller draws its fallback.
 *
 * Colors (a print's mud, a splotch's dirt) are `#rrggbb` strings, as paint.ts's MUDS and DIRTS are; nothing else is parsed.
 *
 * What is painted: the flat sheet is painted in plain JS over its pixels (source-over in sRGB, alpha masks sampled bilinearly), so a canvas is needed only to decode the
 * art and to encode the answer, and one scratch canvas is enough. A print is its sole mask in its mud, modulated by `grain` at its grain offset, plus a fainter copy
 * offset along its drag and its grit as small dots. `rest` is four frames, stages 0 to 3: frame i is painted with the first i prints, so one strip serves every kick count
 * and its key is the play and the boos alone (the `kicks` argument is not in it). A kick sheet `kickN` is asked with kicks = N: its frames before the manifest's impact
 * frame wrap the sheet with kicks - 1 prints, the rest with all of them, so the boot does not leave its print before it lands.
 *
 * The cache holds 24 strips, drops the least recently asked and revokes its URL. A failed load is retried on the next ask, never cached. Two askers of one key share one
 * job; jobs run one at a time. Every `signFrames` that answers a URL counts one hold, and eviction never drops a held entry: callers MUST call `releaseFrames` with the
 * same arguments once per answered ask, in an effect's teardown. A release for an entry not held is a no-op.
 *
 * `impactPoint(sheet, x, y)` answers where on a frame of the sheet the flat sheet's point (a print's center, in sheet pixels) is drawn at that sheet's impact frame, as a share of the frame's width and height
 * (paint.ts `uvPoint`), or null when it cannot be found; the impact frame's uv layer is kept, one frame a sheet, and a failed load is retried on the next ask.
 *
 * `makeFramePainter` takes its loaders, encoder and wrap, so a test runs it with no canvas; `signFrames` is the one on the real ones, whose art is imported lazily with
 * `?url`. The scratch canvas is the size of one painted strip (at most 14 frames of 432 x 304), never a post's.
 */
import { BOO_CAP, printsOf, splotchesOf, uvPoint, wrapPixels, type Print, type Splotch } from './paint.ts';

export type SheetName = 'rest' | 'kick1' | 'kick2' | 'kick3';
export interface Pixels { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray }
export type ArtName = 'sheet' | 'soles' | 'splotches' | 'grain';
export interface Size { readonly w: number; readonly h: number }
export interface FrameManifest {
  readonly frame: Size;
  readonly exposure: number;
  readonly sheets: Readonly<Record<string, { readonly frames: number; readonly impact?: number }>>;
  readonly sprites: { readonly soles: { readonly cell: Size }; readonly splotches: { readonly cell: Size } };
}
export interface FramePainterDeps {
  manifest(): Promise<FrameManifest>;
  loadLayer(sheet: string, layer: 'shade' | 'uv' | 'tape' | 'shadow'): Promise<Pixels>;
  loadArt(name: ArtName): Promise<Pixels>;
  encode(px: Pixels): Promise<string>;
  revoke(url: string): void;
  /** The wrap; `wrapPixels` unless a test spies on it. */
  wrap?: typeof wrapPixels;
}

export const CACHE_LIMIT = 24;

const hex = (c: string): [number, number, number] => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Bilinear read of one channel of a pixel array, 0 outside it. */
function sample(px: Pixels, x: number, y: number, ch: number, x0: number, y0: number, cw: number, chh: number): number {
  if (x < 0 || y < 0 || x > cw - 1 || y > chh - 1) return 0;
  const ix = Math.min(Math.floor(x), cw - 2 < 0 ? 0 : cw - 2), iy = Math.min(Math.floor(y), chh - 2 < 0 ? 0 : chh - 2);
  const fx = x - ix, fy = y - iy;
  const jx = Math.min(ix + 1, cw - 1), jy = Math.min(iy + 1, chh - 1), w = px.width, d = px.data;
  const r0 = (y0 + iy) * w + x0, r1 = (y0 + jy) * w + x0;
  return ((d[(r0 + ix) * 4 + ch]! * (1 - fx) + d[(r0 + jx) * 4 + ch]! * fx) * (1 - fy) + (d[(r1 + ix) * 4 + ch]! * (1 - fx) + d[(r1 + jx) * 4 + ch]! * fx) * fy) / 255;
}

interface Stamp {
  readonly mask: Pixels; readonly cell: Size; readonly index: number; // the cell `index` of a horizontal strip, its alpha the mask
  readonly x: number; readonly y: number; readonly angle: number; readonly scale: number;
  readonly color: string; readonly alpha: number;
  readonly grain: Pixels | null; readonly grainAt: { readonly x: number; readonly y: number };
}

/** Source-over of a rotated, scaled mask in one color onto opaque sRGB pixels, in place. */
function stamp(dst: Uint8ClampedArray, w: number, h: number, s: Stamp): void {
  const [r, g, b] = hex(s.color);
  const cos = Math.cos(s.angle), sin = Math.sin(s.angle);
  const reach = (Math.hypot(s.cell.w, s.cell.h) / 2) * s.scale + 1;
  const xa = Math.max(0, Math.floor(s.x - reach)), xb = Math.min(w - 1, Math.ceil(s.x + reach));
  const ya = Math.max(0, Math.floor(s.y - reach)), yb = Math.min(h - 1, Math.ceil(s.y + reach));
  const gw = s.grain?.width ?? 1, gh = s.grain?.height ?? 1;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const dx = x + 0.5 - s.x, dy = y + 0.5 - s.y;
    const u = (dx * cos + dy * sin) / s.scale + s.cell.w / 2 - 0.5;
    const v = (-dx * sin + dy * cos) / s.scale + s.cell.h / 2 - 0.5;
    let a = sample(s.mask, u, v, 3, s.index * s.cell.w, 0, s.cell.w, s.cell.h);
    if (a <= 0) continue;
    if (s.grain) {
      const gx = (((Math.floor(x + s.grainAt.x) % gw) + gw) % gw), gy = (((Math.floor(y + s.grainAt.y) % gh) + gh) % gh);
      a *= 0.45 + 0.55 * (s.grain.data[(gy * gw + gx) * 4]! / 255); // uneven pressure: a light grain leaves less mud
    }
    a = clamp01(a * s.alpha);
    const o = (y * w + x) * 4;
    dst[o] = dst[o]! * (1 - a) + r * a;
    dst[o + 1] = dst[o + 1]! * (1 - a) + g * a;
    dst[o + 2] = dst[o + 2]! * (1 - a) + b * a;
  }
}

/** A filled dot, source-over, in place. */
function dot(dst: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, rad: number, color: string, alpha: number): void {
  const [r, g, b] = hex(color);
  for (let y = Math.max(0, Math.floor(cy - rad - 1)); y <= Math.min(h - 1, Math.ceil(cy + rad + 1)); y++) {
    for (let x = Math.max(0, Math.floor(cx - rad - 1)); x <= Math.min(w - 1, Math.ceil(cx + rad + 1)); x++) {
      const a = clamp01(rad + 0.5 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy)) * alpha;
      if (a <= 0) continue;
      const o = (y * w + x) * 4;
      dst[o] = dst[o]! * (1 - a) + r * a;
      dst[o + 1] = dst[o + 1]! * (1 - a) + g * a;
      dst[o + 2] = dst[o + 2]! * (1 - a) + b * a;
    }
  }
}

export interface FlatArt { readonly sheet: Pixels; readonly soles: Pixels; readonly splotches: Pixels; readonly grain: Pixels }

type Cells = { readonly soles: Size; readonly splotches: Size };

/** The cardboard with the splotches on it, a new array; `art.sheet` is untouched. Pure. */
export function paintSplotches(art: FlatArt, cells: Cells, splotches: readonly Splotch[]): Uint8ClampedArray {
  const { width: w, height: h } = art.sheet;
  const out = new Uint8ClampedArray(art.sheet.data);
  for (const s of splotches) {
    stamp(out, w, h, { mask: art.splotches, cell: cells.splotches, index: s.index, x: s.x, y: s.y, angle: s.angle, scale: s.scale, color: s.color, alpha: s.alpha, grain: null, grainAt: { x: 0, y: 0 } });
  }
  return out;
}

/** One print, its drag and its grit, stamped onto `out` in place. */
export function paintPrint(out: Uint8ClampedArray, art: FlatArt, cells: Cells, p: Print): void {
  const { width: w, height: h } = art.sheet;
  const base = { mask: art.soles, cell: cells.soles, index: p.sole, angle: p.angle, scale: p.scale, color: p.mud, grain: art.grain, grainAt: p.grain };
  stamp(out, w, h, { ...base, x: p.x + p.drag.dx, y: p.y + p.drag.dy, alpha: 0.28 }); // the drag, a fainter copy
  stamp(out, w, h, { ...base, x: p.x, y: p.y, alpha: 0.9 });
  const cos = Math.cos(p.angle), sin = Math.sin(p.angle);
  for (const g of p.grit) dot(out, w, h, p.x + (g.x * cos - g.y * sin) * p.scale, p.y + (g.x * sin + g.y * cos) * p.scale, g.r * p.scale, p.mud, 0.8);
}

/** The flat cardboard with the splotches, then the prints, painted in order. Returns a new array. Pure. */
export function paintSheet(art: FlatArt, cells: Cells, splotches: readonly Splotch[], prints: readonly Print[]): Uint8ClampedArray {
  const out = paintSplotches(art, cells, splotches);
  for (const p of prints) paintPrint(out, art, cells, p);
  return out;
}

const frameOf = (px: Pixels, f: number, fw: number, fh: number): Uint8ClampedArray => {
  const out = new Uint8ClampedArray(fw * fh * 4);
  for (let y = 0; y < fh; y++) out.set(px.data.subarray((y * px.width + f * fw) * 4, (y * px.width + (f + 1) * fw) * 4), y * fw * 4);
  return out;
};

export function makeFramePainter(deps: FramePainterDeps) {
  const wrap = deps.wrap ?? wrapPixels;
  const cache = new Map<string, string>(); // insertion order is recency: a hit is deleted and set again
  const holds = new Map<string, number>();
  const inflight = new Map<string, Promise<string | null>>();
  let queue: Promise<unknown> = Promise.resolve();
  let flat: Promise<FlatArt> | null = null; // the four flat art files, decoded once; a failed load is dropped so the next ask retries
  const capped = (boos: number) => Math.min(BOO_CAP, Math.max(0, Math.floor(boos) || 0)); // a pile-on maxes out, so past the cap is the same entry and the same painting
  const keyOf = (play: string, kicks: number, boos: number, sheet: SheetName) => `${sheet}|${play}|${sheet === 'rest' ? '' : kicks}|${boos}`;

  const art = (): Promise<FlatArt> => {
    flat ??= Promise.all([deps.loadArt('sheet'), deps.loadArt('soles'), deps.loadArt('splotches'), deps.loadArt('grain')])
      .then(([sheet, soles, splotches, grain]) => ({ sheet, soles, splotches, grain }))
      .catch((e) => { flat = null; throw e; });
    return flat;
  };

  async function paint(play: string, kicks: number, boos: number, sheet: SheetName): Promise<string | null> {
    try {
      const m = await deps.manifest();
      const spec = m.sheets[sheet];
      if (!spec) return null;
      const [a, shade, uv, tape, shadow] = await Promise.all([art(), deps.loadLayer(sheet, 'shade'), deps.loadLayer(sheet, 'uv'), deps.loadLayer(sheet, 'tape'), deps.loadLayer(sheet, 'shadow')]);
      const { w: fw, h: fh } = m.frame;
      for (const px of [shade, uv, tape, shadow]) if (px.width !== spec.frames * fw || px.height !== fh) return null;
      const cells = { soles: m.sprites.soles.cell, splotches: m.sprites.splotches.cell };
      const splotches = splotchesOf(play, boos);
      const prints = printsOf(play, sheet === 'rest' ? 3 : Math.max(0, kicks));
      const painted: Uint8ClampedArray[] = []; // by how many prints: the splotches once, then each stage is the one before with one print stamped on
      const sheetWith = (n: number): Uint8ClampedArray => {
        if (painted[n]) return painted[n]!;
        if (n === 0) return (painted[0] = paintSplotches(a, cells, splotches));
        const next = new Uint8ClampedArray(sheetWith(n - 1));
        paintPrint(next, a, cells, prints[n - 1]!);
        return (painted[n] = next);
      };
      const out = new Uint8ClampedArray(spec.frames * fw * fh * 4);
      for (let f = 0; f < spec.frames; f++) {
        const n = sheet === 'rest' ? f : Math.min(prints.length, f < (spec.impact ?? 0) ? Math.max(0, kicks - 1) : kicks);
        const wrapped = wrap(sheetWith(n), a.sheet.width, a.sheet.height, frameOf(shade, f, fw, fh), frameOf(uv, f, fw, fh), frameOf(tape, f, fw, fh), frameOf(shadow, f, fw, fh), fw, fh, m.exposure);
        for (let y = 0; y < fh; y++) out.set(wrapped.subarray(y * fw * 4, (y + 1) * fw * 4), (y * spec.frames * fw + f * fw) * 4);
      }
      return await deps.encode({ width: spec.frames * fw, height: fh, data: out });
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

  const impacts = new Map<string, Promise<{ frame: Uint8ClampedArray; w: number; h: number; sw: number; sh: number } | null>>(); // the impact frame's uv, by sheet
  function impactPoint(sheet: SheetName, x: number, y: number): Promise<{ x: number; y: number } | null> {
    if (!impacts.has(sheet)) {
      impacts.set(sheet, (async () => {
        const m = await deps.manifest();
        const spec = m.sheets[sheet];
        if (!spec) return null;
        const [a, uv] = await Promise.all([art(), deps.loadLayer(sheet, 'uv')]);
        const { w, h } = m.frame;
        if (uv.width !== spec.frames * w || uv.height !== h) return null;
        return { frame: frameOf(uv, spec.impact ?? 0, w, h), w, h, sw: a.sheet.width, sh: a.sheet.height };
      })().catch(() => { impacts.delete(sheet); return null; }));
    }
    return impacts.get(sheet)!.then((f) => (f === null ? null : uvPoint(f.frame, f.w, f.h, f.sw, f.sh, x, y)));
  }

  const hold = (key: string) => holds.set(key, (holds.get(key) ?? 0) + 1);

  function signFrames(play: string, kicks: number, boos: number, sheet: SheetName): Promise<string | null> {
    boos = capped(boos);
    const key = keyOf(play, kicks, boos, sheet);
    const hit = cache.get(key);
    if (hit !== undefined) { cache.delete(key); cache.set(key, hit); hold(key); return Promise.resolve(hit); }
    const pending = inflight.get(key);
    if (pending) return pending.then((url) => { if (url !== null) hold(key); return url; });
    const job = queue.then(() => paint(play, kicks, boos, sheet)).then((url) => {
      if (url === null) return null;
      cache.set(key, url);
      hold(key); // the first asker's, before eviction, so the entry just made is not the one dropped
      evict();
      return url;
    }).finally(() => { inflight.delete(key); });
    queue = job.catch(() => null); // paint answers null on any failure, so this never fires today: kept so a later paint that throws cannot wedge the queue
    inflight.set(key, job);
    return job;
  }

  /** Drops one hold taken by a `signFrames` that answered a URL. An entry that is not held is left alone. */
  function releaseFrames(play: string, kicks: number, boos: number, sheet: SheetName): void {
    boos = capped(boos);
    const key = keyOf(play, kicks, boos, sheet);
    const n = holds.get(key);
    if (n === undefined || !cache.has(key)) return;
    if (n > 1) holds.set(key, n - 1); else holds.delete(key);
    evict();
  }

  return { signFrames, releaseFrames, impactPoint, size: () => cache.size };
}

/* ---- the real loaders and encoder: Vite's ?url imports, one reused scratch canvas ---- */

const URLS: Record<string, () => Promise<{ default: string }>> = {
  sheet: () => import('./art/sheet.webp?url'), soles: () => import('./art/soles.webp?url'), splotches: () => import('./art/splotches.webp?url'), grain: () => import('./art/grain.webp?url'),
  'rest-shade': () => import('./art/rest-shade.webp?url'), 'rest-uv': () => import('./art/rest-uv.webp?url'), 'rest-tape': () => import('./art/rest-tape.webp?url'), 'rest-shadow': () => import('./art/rest-shadow.webp?url'),
  'kick1-shade': () => import('./art/kick1-shade.webp?url'), 'kick1-uv': () => import('./art/kick1-uv.webp?url'), 'kick1-tape': () => import('./art/kick1-tape.webp?url'), 'kick1-shadow': () => import('./art/kick1-shadow.webp?url'),
  'kick2-shade': () => import('./art/kick2-shade.webp?url'), 'kick2-uv': () => import('./art/kick2-uv.webp?url'), 'kick2-tape': () => import('./art/kick2-tape.webp?url'), 'kick2-shadow': () => import('./art/kick2-shadow.webp?url'),
  'kick3-shade': () => import('./art/kick3-shade.webp?url'), 'kick3-uv': () => import('./art/kick3-uv.webp?url'), 'kick3-tape': () => import('./art/kick3-tape.webp?url'), 'kick3-shadow': () => import('./art/kick3-shadow.webp?url'),
};

let scratch: HTMLCanvasElement | null = null;
const surface = (w: number, h: number): CanvasRenderingContext2D => {
  scratch ??= document.createElement('canvas');
  scratch.width = w; scratch.height = h; // a size change clears it
  return scratch.getContext('2d', { willReadFrequently: true })!;
};

async function decode(key: string): Promise<Pixels> {
  const load = URLS[key];
  if (!load) throw new Error(`no art for ${key}`);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = (await load()).default;
  await img.decode();
  const ctx = surface(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, img.naturalWidth, img.naturalHeight);
  return { width: d.width, height: d.height, data: d.data };
}

const real = makeFramePainter({
  manifest: async () => (await import('./art/manifest.json')).default as FrameManifest,
  loadLayer: (sheet, layer) => decode(`${sheet}-${layer}`),
  loadArt: (name) => decode(name),
  async encode(px) {
    const ctx = surface(px.width, px.height);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
    const blob = await new Promise<Blob | null>((res) => scratch!.toBlob(res, 'image/png'));
    if (!blob) throw new Error('the strip would not encode');
    return URL.createObjectURL(blob);
  },
  revoke: (url) => URL.revokeObjectURL(url),
});

export const signFrames = real.signFrames;
export const releaseFrames = real.releaseFrames;
export const impactPoint = real.impactPoint;
