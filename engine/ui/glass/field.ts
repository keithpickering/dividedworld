/**
 * The glass's field of haze, rasterized (the glass polish design, section 6; the glass language design, section 4). The smoke is one
 * field in the viewport's coordinates and every surface is a window onto it, so each layer's haze
 * is drawn once, here, to an image, and a window draws the layer as an element masked by that
 * image. The shader (haze.ts, on one WebGL canvas) runs once per field, width class and
 * device pixel ratio, not once per window and never per frame; what moves a frame is a composited
 * transform.
 *
 * The images are `blob:` URLs, which cost memory until they are revoked, so the cache is one object
 * for the whole page, shared by every window, and it holds exactly one set: the layers of the
 * field in the width class the viewport is in, at the pixel ratio it is drawn at. Asking for
 * another set (the class changed, the ratio changed, the field changed) revokes the old one at
 * once. A window going away does not: a crossing between the board and a glass page unmounts the
 * HUD's window and mounts the page's in the same commit, and giving the rasters back between the two
 * would make every crossing a re-rasterization. The last window going away starts a grace
 * (`GRACE_MS`), and a window coming back inside it keeps the set; at its end everything is revoked.
 * So the live URLs are, at any moment, the one set's, and a long session of crossings holds the
 * same few images it started with.
 *
 * On a resize inside a width class the raster is kept and drawn stretched (`mask-size: 100% 100%`,
 * Smoke.tsx): a small stretch of haze is not seen as one, and re-rasterizing a layer on
 * every frame of a window drag would cost more than the stretch shows. A phone's address bar showing
 * and hiding is not a resize here at all: the field's height is the large viewport's (viewport.ts). Past a stretch of 15% across
 * or 25% down, once the window has been still for `RESIZE_MS`, the set is made again at the new
 * size, and the old one is revoked only when the new one is whole, so no frame is without smoke.
 *
 * Each layer is rasterized the viewport's width plus its own drift travel wide, so that sliding it
 * left by the travel never bares its right edge (the strips the HUD's smoke drifted on before the
 * field were wider than their frame for the same reason).
 *
 * Where the browser can, the layers are drawn in a worker (`rasterizeHaze`, hazeWorker.ts): reading a WebGL canvas back waits for the
 * shader, and that wait is the page's first frame's cost wherever the GL runs on the CPU. Otherwise they are drawn here, after the first
 * frame has painted and one to a task (`paced`). The worker is given the layers only while the player is not pressing anything (see
 * `HAZE_QUIET_MS`): where the GL runs on the CPU a layer is one draw of 240 to 480ms that takes every core and cannot be stopped once it
 * has begun, so one begun a moment before a press (a modal opening, a reveal's first frames) held the compositor for as long.
 *
 * `rasterize` is the one function that touches a canvas; jsdom has none, so the cache takes it as a
 * parameter and tests give it a stand-in. Where the browser cannot draw the image (no WebGL,
 * a canvas that will not allocate) the layer is simply not drawn, and the
 * ground the page is legible on shows, as it does before the raster is ready.
 */
import { useEffect, useSyncExternalStore } from 'react';
import type { FieldLayer } from '../types.ts';
import { drawHaze } from './haze.ts';
import type { HazeAnswer, HazeJob } from './hazeWorker.ts';
import { largeViewportHeight } from './viewport.ts';

/** A size in CSS pixels. */
export interface Size { readonly width: number; readonly height: number }

/** Draws one layer at `size` (CSS pixels) times `dpr` and returns the `blob:` URL of its image. */
export type Rasterize = (layer: FieldLayer, size: Size, dpr: number) => Promise<string>;

/** The width below which the field's narrow layers are drawn (base.css and tools/check-glass-contrast.mjs agree: 600px). */
export const NARROW_QUERY = '(max-width: 599.98px)';

/** How long the last window's going away waits for another before the rasters are revoked. */
export const GRACE_MS = 5000;

/**
 * Dispatched on `window` by a surface that has moved itself (an overlay, placed by its anchor), so the
 * windows it holds, and the calm regions on them, measure their place again: a placement is made after its children mount.
 */
export const FIELD_PLACED = 'kb-field-placed';
/** How long the window must be still before a stretched raster is made again. */
export const RESIZE_MS = 300;
/** A raster is made again once it would be stretched past this share of its width, or of its height. */
const STRETCH_X = 0.15;
const STRETCH_Y = 0.25;
/** The pixel ratio the field is rasterized at is capped here: the haze has no detail finer than a pixel at 2, so more is memory for nothing. */
const MAX_DPR = 2;
/**
 * A layer's pixels, at most. A decoded layer is 4 bytes a pixel and the field holds four, so 2 million pixels each is about 32MB for the
 * four. A sharp layer has detail a blurred cloud did not, so 4 million was looked at again against it (the glass look plan, Task 2): the
 * sharp layer at 1440 by 900 and ratio 2, drawn at 1.24 times (2 million) and at 1.76 times (4 million) and shown at ratio 2, side by side
 * and in crops at full size, is not told apart, its wisps' edges being soft in the shader's own smooth steps. So 2 million is kept, and
 * 4 million (about 64MB for the four) is not paid for.
 */
const MAX_PIXELS = 2_000_000;

/** The pixels a layer is drawn in for `size` CSS pixels at `dpr`: the ratio capped at 2, and lowered where the pixel budget needs it. */
export function rasterSize(size: Size, dpr: number): { readonly width: number; readonly height: number; readonly scale: number } {
  let scale = Math.min(Math.max(dpr || 1, 0.25), MAX_DPR);
  const area = size.width * size.height;
  if (area * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / area);
  return { width: Math.max(1, Math.floor(size.width * scale)), height: Math.max(1, Math.floor(size.height * scale)), scale };
}

/**
 * The real rasterizer: the layer's haze (haze.ts, drawn by a fragment shader on a WebGL canvas) kept as a PNG `blob:` URL. The image
 * is only the haze's alpha (its color is white; the window's own background-color is the layer's color), so it is used as a mask.
 * The one canvas is zeroed and its context lost once the PNG is made, so no WebGL context outlives the draw (a page holds only a
 * handful, and a lost context is what the browser frees at once). Where `drawHaze` throws (no WebGL, a program that will not link)
 * this throws and the layer is not drawn: the ground shows, as before a raster is ready.
 */
export const rasterize: Rasterize = async (layer, size, dpr) => {
  if (typeof document === 'undefined') throw new Error('this browser cannot rasterize the field');
  const pixels = rasterSize(size, dpr);
  const canvas = document.createElement('canvas');
  try {
    drawHaze(canvas, layer, size, pixels);
    const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
    if (!png) throw new Error('the canvas gave no image');
    return URL.createObjectURL(png);
  } finally {
    /* The canvas's own bytes are no use once it is a PNG: freed now rather than at collection, and the context given back. */
    (canvas.getContext('webgl') as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.width = canvas.height = 0;
  }
};

/**
 * Waits until the page has painted a frame: a callback in the next animation frame runs before that frame is painted, and the timer it
 * sets runs after. In a hidden tab no frame comes, so it waits for a timer alone (the haze is not seen there, and baking it then
 * is harmless).
 */
export const afterPaint = (): Promise<void> => new Promise((done) => {
  if (typeof requestAnimationFrame !== 'function' || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) { setTimeout(done, 0); return; }
  requestAnimationFrame(() => { setTimeout(done, 0); });
});

/**
 * `inner`, paced for the first frame: each layer is drawn only after a frame has painted, and one at a time, so what a page shows
 * (its rows, its words) paints before the haze behind it and between one layer and the next. The shader runs on the main thread
 * (a headless browser's software GL, a slow GPU anywhere) and a layer costs from 100ms to over 300ms there, so four drawn in the one
 * task that mounts the glass held the page's own content behind them: the first thread row of e2e/load.spec.ts came at 5.4s for the
 * 4.7s it came at when the haze was an SVG decoded off the thread. The ground the page is legible on shows until a layer is ready, as
 * it always did, so only when the haze appears moves, not what it looks like. `wait` is a test's stand-in.
 */
export function paced(inner: Rasterize, wait: () => Promise<void> = afterPaint): Rasterize {
  let tail: Promise<unknown> = Promise.resolve();
  return (layer, size, dpr) => {
    const job = tail.then(wait).then(() => inner(layer, size, dpr));
    /* The next layer waits for this one to be done, made or not. */
    tail = job.catch(() => undefined);
    return job;
  };
}

/** What the cache holds: the key of the set (`keyOf`) and each layer's URL, null where it is not ready or could not be made. */
export interface RasterSet {
  readonly key: string;
  readonly urls: readonly (string | null)[];
}

/** The size a layer is rasterized at: the viewport, and the layer's travel more across. */
const layerSize = (layer: FieldLayer, view: Size): Size => ({ width: view.width + layer.drift.travel, height: view.height });

/** Whether a raster made for `made` would be stretched past what the eye takes in drawn at `now`. */
const stale = (made: Size, now: Size): boolean =>
  Math.abs(now.width - made.width) / made.width > STRETCH_X || Math.abs(now.height - made.height) / made.height > STRETCH_Y;

/** An object's identity as a short number, for a key: the field's layers are one array the glass holds for the page's life. */
const ids = new WeakMap<object, number>();
let nextId = 0;
const idOf = (o: object): number => { let id = ids.get(o); if (id === undefined) { id = nextId++; ids.set(o, id); } return id; };

/**
 * A cache of the field's rasters. `acquire` says a window wants the set and hands back what ends
 * its want; `get` and `subscribe` are a store for `useSyncExternalStore`. `rasterizer` is called as
 * it is written, so a test can change it; `revoke` defaults to `URL.revokeObjectURL`, looked up when
 * it is called.
 */
export function createRasters(initial: Rasterize = rasterize, revoke: (url: string) => void = (u) => URL.revokeObjectURL(u)) {
  let raster = initial;
  let snapshot: RasterSet = { key: '', urls: [] };
  const listeners = new Set<() => void>();
  /* What is wanted: the layers, the ratio and the size the raster in `snapshot` was made for. */
  let layers: readonly FieldLayer[] | null = null;
  let dpr = 1;
  let made: Size = { width: 0, height: 0 };
  let latest: Size = made;
  let holders = 0;
  /* Each (re)start of the set is a generation; an answer from an earlier one is revoked on arrival. */
  let generation = 0;
  let grace: ReturnType<typeof setTimeout> | null = null;
  let still: ReturnType<typeof setTimeout> | null = null;

  const emit = () => { for (const l of listeners) l(); };
  const publish = (next: RasterSet) => { snapshot = next; emit(); };
  const revokeAll = (urls: readonly (string | null)[]) => { for (const u of urls) if (u !== null) revoke(u); };
  const cancel = (t: ReturnType<typeof setTimeout> | null) => { if (t !== null) clearTimeout(t); };

  const keyOf = (l: readonly FieldLayer[], ratio: number) => `${idOf(l)}@${Math.min(Math.max(ratio || 1, 0.25), MAX_DPR)}`;

  /**
   * Makes the set for `l` at `view`: one raster a layer, answered as each is ready. With `keep` the
   * set already shown stays until the new one is whole, and then it is swapped and revoked (a
   * resize); without it the old set is revoked now (another field, class or ratio).
   */
  function build(l: readonly FieldLayer[], view: Size, keep: boolean) {
    const mine = ++generation;
    const key = keyOf(l, dpr);
    made = view;
    const got: (string | null)[] = l.map(() => null);
    if (!keep) {
      revokeAll(snapshot.urls);
      publish({ key, urls: got.slice() });
    }
    let left = l.length;
    /* In a rebuild, a layer that fails keeps the URL it had (and it is not revoked below), so a failure costs one new raster, not the layer for the session. */
    const carried: boolean[] = l.map(() => false);
    l.forEach((layer, i) => {
      raster(layer, layerSize(layer, view), dpr).then(
        (url) => {
          if (mine !== generation) { revoke(url); return; }
          got[i] = url;
          if (!keep) publish({ key, urls: got.slice() });
        },
        () => {
          /* In a first build this layer stays undrawn and the others still draw; in a rebuild it keeps its old raster. */
          if (mine !== generation || !keep) return;
          got[i] = snapshot.urls[i] ?? null;
          carried[i] = got[i] !== null;
        },
      ).finally(() => {
        if (mine !== generation || --left > 0 || !keep) return;
        /* Whole: the new set replaces the old in one step, and the old is given back. */
        const old = snapshot.urls;
        publish({ key, urls: got.slice() });
        revokeAll(old.filter((_, i) => !carried[i]));
      });
    });
  }

  function release() {
    generation++;
    cancel(still); still = null;
    revokeAll(snapshot.urls);
    layers = null;
    made = latest = { width: 0, height: 0 };
    publish({ key: '', urls: [] });
  }

  return {
    keyOf,
    get: (): RasterSet => snapshot,
    subscribe(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; },

    /**
     * A window wants the field's `l` at `ratio`, the viewport being `view`. The same want as the one
     * held changes nothing; another set replaces it. Returns the call that ends this want, which
     * counts once however often it is called.
     */
    acquire(l: readonly FieldLayer[], ratio: number, view: Size): () => void {
      holders++;
      cancel(grace); grace = null;
      const key = keyOf(l, ratio);
      latest = view;
      if (layers === null || key !== snapshot.key) {
        cancel(still); still = null;
        layers = l;
        dpr = ratio;
        build(l, view, false);
      }
      let ended = false;
      return () => {
        if (ended) return;
        ended = true;
        if (--holders > 0) return;
        cancel(grace);
        grace = setTimeout(() => { grace = null; if (holders === 0) release(); }, GRACE_MS);
      };
    },

    /** The viewport is now `view`: kept as it is, stretched, until it would show, and made again after it has been still. */
    resize(view: Size) {
      latest = view;
      cancel(still); still = null;
      if (layers === null || !stale(made, view)) return;
      still = setTimeout(() => {
        still = null;
        if (layers !== null && stale(made, latest)) build(layers, latest, true);
      }, RESIZE_MS);
    },

    /** The one function that draws, replaced by a test (jsdom has no canvas). */
    setRasterizer(next: Rasterize) { raster = next; },

    /** Gives everything back at once and forgets what was wanted (a test's reset; the page never needs it). */
    reset() { cancel(grace); grace = null; holders = 0; release(); },
  };
}

/** How long the haze worker stays after its last layer is answered (the next page's field, or a resize's, starts on the same one). */
export const HAZE_IDLE_MS = 10_000;

/** Whether this browser can draw the haze in a worker: a Worker, and an OffscreenCanvas to draw on there. */
const offscreenHaze = (): boolean => typeof Worker === 'function' && typeof OffscreenCanvas !== 'undefined';

const defaultHazeWorker = (): Worker => new Worker(new URL('./hazeWorker.ts', import.meta.url), { type: 'module' });
let makeWorker: () => Worker = defaultHazeWorker;
/** A test's own worker (null: the default). It applies to the next worker started. */
export function setHazeWorker(maker: (() => Worker) | null): void { makeWorker = maker ?? defaultHazeWorker; }

/**
 * How long the page must have gone without a press or a key before the worker is given the layers. Where the GL runs on the CPU (a headless
 * browser, a machine with no GPU) a layer is one draw of 240 to 480ms that takes every core, the compositor's too: a modal's first frames
 * drawn beside one came 250 to 440ms apart (e2e/pack-reveal.spec.ts counted one frame before the tear in about one run in five, the same
 * reveal with the haze already drawn counted four to six). The shader cannot be stopped once it has begun, so what is done is to not begin it
 * where a press is likely to follow one: the haze is drawn when the player has gone quiet, and a press while it is drawn ends the worker
 * (the layers not yet answered start again from the start after the next quiet). The ground shows meanwhile, as it does before any raster.
 */
export const HAZE_QUIET_MS = 700;
/** The longest the haze waits for a quiet, from the first layer asked: a player who never stops pressing still gets it. */
export const HAZE_PATIENCE_MS = 6000;

/** What a layer waiting on the worker holds: how to answer it, what it was asked and told (to draw it here if the worker is lost), and whether this worker has it. */
interface Waiting { readonly ask: Parameters<Rasterize>; readonly done: (url: Promise<string>) => void; readonly job: HazeJob; sent: boolean }

let hazeWorker: Worker | null = null;
let hazeIdle: ReturnType<typeof setTimeout> | undefined;
let hazeId = 0;
const waiting = new Map<number, Waiting>();
/* When the layers now waiting were first asked (performance.now), when the page last had a press or a key, and the timer for the quiet's end. */
let hazeAskedAt = 0;
let hazePressedAt = 0;
let hazeQuiet: ReturnType<typeof setTimeout> | undefined;
/* A worker that could not load is not started again in this page: its layers, and every one after, are drawn here. */
let hazeBroken = false;

/** Drawn on this thread, once a frame has painted and one layer to a task (`paced`): where there is no worker, or it is lost. */
const rasterizeHere: Rasterize = paced(rasterize);

/** The worker is no more (it failed to load, sent what could not be read, or idled out): the layers it held are drawn here. */
function endHazeWorker(w: Worker, lost: boolean): void {
  if (hazeWorker !== w) return;
  clearTimeout(hazeIdle); hazeIdle = undefined;
  w.terminate();
  hazeWorker = null;
  if (lost) hazeBroken = true;
  const held = [...waiting.values()];
  waiting.clear();
  stopWatching();
  for (const h of held) h.done(rasterizeHere(...h.ask));
}

/** A press or a key: the quiet starts over, and a worker drawing is ended, its unanswered layers to be given again after the quiet. */
function pressed(): void {
  hazePressedAt = performance.now();
  if (waiting.size === 0 || hazePatient()) return;
  const w = hazeWorker;
  if (w) {
    clearTimeout(hazeIdle); hazeIdle = undefined;
    w.terminate();
    hazeWorker = null;
    for (const h of waiting.values()) h.sent = false;
  }
  giveLayers();
}

const hazePatient = (): boolean => performance.now() - hazeAskedAt >= HAZE_PATIENCE_MS;

function watching(on: boolean): void {
  if (typeof document === 'undefined') return;
  for (const kind of ['pointerdown', 'keydown']) {
    if (on) document.addEventListener(kind, pressed, { capture: true, passive: true });
    else document.removeEventListener(kind, pressed, { capture: true });
  }
}

/** Nothing waits any more: no timer, and no listener on the page. */
function stopWatching(): void {
  clearTimeout(hazeQuiet); hazeQuiet = undefined;
  hazeAskedAt = 0;
  watching(false);
}

/** Gives the worker the layers it has not got once the page has been quiet for `HAZE_QUIET_MS` (counted from the first ask or the last press), or at once once it has waited `HAZE_PATIENCE_MS`. */
function giveLayers(): void {
  clearTimeout(hazeQuiet); hazeQuiet = undefined;
  if (waiting.size === 0) return;
  const left = hazePatient() ? 0 : Math.max(hazeAskedAt, hazePressedAt) + HAZE_QUIET_MS - performance.now();
  if (left > 0) { hazeQuiet = setTimeout(giveLayers, left); return; }
  const w = startHazeWorker();
  for (const [id, h] of [...waiting]) {
    if (h.sent) continue;
    h.sent = true;
    try { w.postMessage(h.job); } catch (err) { waiting.delete(id); h.done(Promise.reject(err)); }
  }
  if (waiting.size === 0) stopWatching();
}

function startHazeWorker(): Worker {
  clearTimeout(hazeIdle); hazeIdle = undefined;
  if (hazeWorker) return hazeWorker;
  const w = makeWorker();
  /* Heard from: it loaded and answered. An `error` before that is a load failure (a policy that refuses it, a file that is not there). */
  let heard = false;
  w.addEventListener('error', (e) => {
    const at = (e as ErrorEvent).filename ? ` (${(e as ErrorEvent).filename}:${(e as ErrorEvent).lineno})` : '';
    console.error(`the haze worker failed: ${(e as ErrorEvent).message || 'no message'}${at}`);
    if (!heard) endHazeWorker(w, true);
  });
  w.addEventListener('messageerror', () => { console.error('the haze worker sent a message that could not be read'); endHazeWorker(w, true); });
  w.addEventListener('message', (e) => {
    if (hazeWorker !== w) return;
    heard = true;
    const answer = (e as MessageEvent<HazeAnswer>).data;
    const job = waiting.get(answer?.id);
    if (!job) return;
    waiting.delete(answer.id);
    job.done('png' in answer ? Promise.resolve(URL.createObjectURL(answer.png)) : Promise.reject(new Error(answer.error)));
    if (waiting.size === 0) { hazeIdle = setTimeout(() => endHazeWorker(w, false), HAZE_IDLE_MS); stopWatching(); }
  });
  hazeWorker = w;
  return w;
}

/**
 * What the page draws a layer with. Where the browser can draw in a worker, the layer's haze is drawn there (haze.ts on an OffscreenCanvas;
 * hazeWorker.ts): the wait for the shader, which is all of a layer's cost where GL runs on the CPU, blocks the worker and not the page,
 * so the page's content paints at once and no click or frame waits on the haze. Where it cannot, or the worker is lost, the layer is drawn on
 * this thread as `rasterize` does it, paced so that it comes after the page has painted (`paced`). The pixels are the same either way.
 */
export const rasterizeHaze: Rasterize = (layer, size, dpr) => {
  if (hazeBroken || !offscreenHaze()) return rasterizeHere(layer, size, dpr);
  return new Promise<string>((resolve, reject) => {
    const id = ++hazeId;
    if (waiting.size === 0) { hazeAskedAt = performance.now(); watching(true); }
    const job: HazeJob = { id, layer, size, pixels: rasterSize(size, dpr) };
    waiting.set(id, { ask: [layer, size, dpr], done: (url) => { url.then(resolve, reject); }, job, sent: false });
    giveLayers();
  });
};

/** For tests: ends the worker and forgets what waited on it and that it was lost. */
export const hazeProbe = {
  reset(): void {
    if (hazeWorker) { hazeWorker.terminate(); hazeWorker = null; }
    clearTimeout(hazeIdle); hazeIdle = undefined;
    waiting.clear(); stopWatching(); hazePressedAt = 0; hazeBroken = false; hazeId = 0;
  },
};

/** The page's cache: one for every window of every surface. */
export const fieldRasters = createRasters(rasterizeHaze);

/** The viewport's width class, pixel ratio and size, kept current. */
export interface FieldEnv { readonly narrow: boolean; readonly dpr: number; readonly view: Size }

/**
 * The size windows are drawn to: the layout viewport's width, which a scrollbar's width is not part of, and the large viewport's
 * height (viewport.ts). The layers' mask is drawn at 100% of their height, so a field as tall as `innerHeight` squashed and
 * stretched its clouds whenever a phone's address bar turned. Drawn to the large viewport, anchored at the window's top, the field
 * holds still, and while the bar shows its foot is cut off by the window's own `overflow: hidden` rather than squeezed.
 */
function viewport(): Size {
  return { width: document.documentElement.clientWidth || window.innerWidth, height: largeViewportHeight() };
}

function envNow(): FieldEnv {
  return {
    narrow: typeof matchMedia === 'function' && matchMedia(NARROW_QUERY).matches,
    dpr: Math.min(window.devicePixelRatio || 1, MAX_DPR),
    view: viewport(),
  };
}

const same = (a: FieldEnv, b: FieldEnv) => a.narrow === b.narrow && a.dpr === b.dpr && a.view.width === b.view.width && a.view.height === b.view.height;

/*
 * One watch on the window for every Smoke on the page, not one each: a busy screen has a window for the page, the HUD, the hand
 * and every open overlay. The listeners are on while any window is subscribed. A resize (which a zoom also is) is gathered into
 * one reading a frame; the width class's media query is read at once, as a class change is rare and wants no frame of the wrong set.
 */
let env: FieldEnv | null = null;
const watchers = new Set<() => void>();
let off: (() => void) | null = null;

function refresh() {
  const now = envNow();
  if (env && same(env, now)) return;
  env = now;
  for (const w of watchers) w();
}

function attach(): () => void {
  const mq = typeof matchMedia === 'function' ? matchMedia(NARROW_QUERY) : null;
  let frame: number | null = null;
  const soon = () => { if (frame === null) frame = requestAnimationFrame(() => { frame = null; refresh(); }); };
  mq?.addEventListener('change', refresh);
  window.addEventListener('resize', soon);
  return () => {
    mq?.removeEventListener('change', refresh);
    window.removeEventListener('resize', soon);
    if (frame !== null) cancelAnimationFrame(frame);
  };
}

function subscribeEnv(watcher: () => void): () => void {
  if (watchers.size === 0) { env = envNow(); off = attach(); }
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
    /* Nobody is watching, so what was read is going stale: the next window reads afresh. */
    if (watchers.size === 0) { off?.(); off = null; env = null; }
  };
}

const getEnv = (): FieldEnv => env ?? (env = envNow());

/** Where the window is: below 600px or not, at what pixel ratio and size, following a resize, a zoom and the class's media query. */
export function useFieldEnv(): FieldEnv {
  return useSyncExternalStore(subscribeEnv, getEnv, getEnv);
}

/**
 * The URLs of `layers`' rasters, each null until it is ready; all null while `layers` is null (no
 * window draws: smoke Off) or while the cache holds another set. Holds the want while mounted.
 */
export function useFieldRasters(layers: readonly FieldLayer[] | null, env: FieldEnv): readonly (string | null)[] {
  const snap = useSyncExternalStore(fieldRasters.subscribe, fieldRasters.get, fieldRasters.get);
  const { dpr, view } = env;
  useEffect(() => {
    if (!layers) return;
    return fieldRasters.acquire(layers, dpr, view);
    /* The size is not a dependency: a resize is told to the cache, which decides whether it is worth a new raster. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers, dpr]);
  useEffect(() => { if (layers) fieldRasters.resize(view); }, [layers, view]);
  return layers && snap.key === fieldRasters.keyOf(layers, dpr) ? snap.urls : [];
}
