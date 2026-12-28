/**
 * The glass's field of haze (the glass polish design, section 6; the glass language design, section 4). The smoke is one field in the viewport's
 * coordinates and every surface is a window onto it: each layer's haze is an image, and a window draws the layer as an element masked by that image.
 *
 * The images are baked when the site is built (#1510; the owner's answer of 2026-12-09: "Bake at build time"), by tools/make-haze-assets.mjs, which draws
 * each layer with haze.ts's shader in a browser once, at a few size classes (haze-classes.ts), and keeps the pixels exactly as lossless WebP. The instance
 * supplies them (`GlassTheme.smoke.field.masks`); the engine never draws the haze, so there is no WebGL, no worker, no canvas and no draw to schedule
 * around the page's own work: the browser fetches and decodes an image, off the main thread, as it did the SVG the smoke was on main. A page that has
 * no GPU pays what a page that has one pays.
 *
 * The clouds keep a fixed size in CSS pixels, so a window is shown the class whose viewport is nearest to it (`pickMaskClass`), at the density nearest the
 * screen's pixel ratio, and the class's image is stretched over the window (`mask-size: 100% 100%`, Smoke.tsx): the classes stand so that no window is
 * further than 15% across and 25% down from one (haze-classes.ts), the stretch the runtime that drew the haze for the window's own size accepted before it drew again. A phone's address bar
 * showing and hiding is not a resize here at all: the field's height is the large viewport's (viewport.ts).
 *
 * A layer is drawn only once its image has decoded (`useFieldMasks`): a mask that is not there yet would paint its element whole, and the ground the
 * page is legible on shows meanwhile, as it does where an instance supplies no masks or an image never comes. The decoded images are held by the one
 * cache for the whole page, shared by every window, so a crossing between the board and a glass page, which unmounts the HUD's window and mounts the
 * page's in the same commit, finds the set decoded. The last window to want an image going away starts a grace (`GRACE_MS`); at its end the image
 * is let go. On a resize to another class the set shown stays until the new one is whole, so no frame is without smoke.
 *
 * These masks are the haze's still form: they stand still (they do not slide), are the first thing drawn, and are what is drawn where the loop (glass/haze-motion.ts)
 * cannot play or has failed; where it plays it is drawn over them and then instead (Smoke.tsx).
 *
 * The cache takes its loader as a parameter: jsdom decodes nothing, so tests give it a stand-in.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { FieldLayer, FieldMaskClass } from '../types.ts';
import type { Size } from './raster-size.ts';
import { largeViewportHeight } from './viewport.ts';

/** The width below which the field's narrow layers are drawn (base.css and tools/check-glass-contrast.mjs agree: 600px). */
export const NARROW_QUERY = '(max-width: 599.98px)';

/** How long the last window to want an image going away waits for another before the image is let go. */
export const GRACE_MS = 5000;

/**
 * Dispatched on `window` by a surface that has moved itself (an overlay, placed by its anchor), so the
 * windows it holds, the calm regions on them, and a tip's ring round something in it measure their place again: a placement is made after its children mount.
 */
export const FIELD_PLACED = 'kb-field-placed';

/** What a class may be stretched by, across and down, before another is nearer: the tolerance haze-classes.ts sets the classes apart by. */
const STRETCH_X = 0.15;
const STRETCH_Y = 0.25;

/** How far `view` is from `cls`, in units of the tolerance: 1 is the edge of what a class is made to be stretched by, across or down. */
export const stretchOf = (cls: Size, view: Size): number =>
  Math.max(Math.abs(view.width / cls.width - 1) / STRETCH_X, Math.abs(view.height / cls.height - 1) / STRETCH_Y);

/**
 * The class to show a window of `view` on a screen of pixel ratio `dpr`: of the classes at the density nearest the ratio (the denser where it is between two,
 * a ratio of 1.5 being shown a 2), the one nearest the window, narrower first where two are as near; null where there are none. A screen of one pixel to a CSS
 * pixel is not given the pixels only a denser one shows.
 */
export function pickMaskClass<T extends Size & { readonly density: number }>(classes: readonly T[], view: Size, dpr: number): T | null {
  let density = Infinity;
  for (const cls of classes) {
    const gap = Math.abs(cls.density - dpr);
    const best = Math.abs(density - dpr);
    if (gap < best || (gap === best && cls.density > density)) density = cls.density;
  }
  let best: T | null = null;
  let bestStretch = Infinity;
  for (const cls of classes) {
    if (cls.density !== density) continue;
    const stretch = stretchOf(cls, view);
    if (stretch < bestStretch) { best = cls; bestStretch = stretch; }
  }
  return best;
}

/** Decodes the image at `url` and answers what keeps it decoded for as long as it is held. */
export type LoadMask = (url: string) => Promise<unknown>;

/**
 * The real loader: an image, decoded off the main thread (`decode()` resolves once it can be painted without a decode on the way). A `mask-image` is fetched in
 * the CORS mode, and an image not asked for in it is another request for the same file and another entry in the browser's cache, so the image here is asked for
 * as the mask will be (`crossOrigin`), and the one fetch and the one decode serve both.
 */
export const loadMask: LoadMask = (url) => new Promise((resolve, reject) => {
  if (typeof Image === 'undefined') { reject(new Error('this environment decodes no images')); return; }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  /* Where the browser has no `decode()` (an old one; jsdom, which loads nothing) the image is ready when it has loaded: it is a loader, and a missing method is an image that does not come, not an error in the page. */
  const decodes = typeof img.decode === 'function';
  if (!decodes) img.onload = () => { resolve(img); };
  img.onerror = () => { reject(new Error(`the haze mask ${url} did not load`)); };
  img.src = url;
  if (decodes) img.decode().then(() => { resolve(img); }, reject);
});

/**
 * A cache of the field's decoded masks, by URL. `acquire` says a window wants a set of images and hands back what ends its want; `get` and
 * `subscribe` are a store for `useSyncExternalStore`, whose value changes whenever an image becomes ready or is let go. `load` is called as it is
 * written, so a test can change it.
 */
export function createMasks(initial: LoadMask = loadMask) {
  let load = initial;
  /* How many windows want each URL, what keeps each decoded one decoded, and the loads on their way. */
  const wanted = new Map<string, number>();
  const kept = new Map<string, unknown>();
  const loading = new Set<string>();
  const graces = new Map<string, ReturnType<typeof setTimeout>>();
  const listeners = new Set<() => void>();
  let version = 0;
  const emit = () => { version++; for (const l of listeners) l(); };

  function begin(url: string) {
    if (kept.has(url) || loading.has(url)) return;
    loading.add(url);
    new Promise<unknown>((resolve) => { resolve(load(url)); }).then(
      (pin) => {
        loading.delete(url);
        /* Wanted by no one by the time it came (the window left, and the grace ran out): not kept. */
        if (!wanted.has(url)) return;
        kept.set(url, pin);
        emit();
      },
      /* An image that does not come (or a loader that throws) is not drawn: the ground shows. A window that wants it again tries again. */
      () => { loading.delete(url); },
    );
  }

  function letGo(url: string) {
    graces.delete(url);
    if (wanted.has(url)) return;
    if (kept.delete(url)) emit();
  }

  return {
    get: (): number => version,
    subscribe(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** Whether `url` is decoded and held. */
    ready: (url: string): boolean => kept.has(url),

    /** A window wants `urls`. Returns the call that ends this want, which counts once however often it is called. */
    acquire(urls: readonly string[]): () => void {
      const mine = [...new Set(urls)];
      for (const url of mine) {
        wanted.set(url, (wanted.get(url) ?? 0) + 1);
        const grace = graces.get(url);
        if (grace !== undefined) { clearTimeout(grace); graces.delete(url); }
        begin(url);
      }
      let ended = false;
      return () => {
        if (ended) return;
        ended = true;
        for (const url of mine) {
          const left = (wanted.get(url) ?? 1) - 1;
          if (left > 0) { wanted.set(url, left); continue; }
          wanted.delete(url);
          graces.set(url, setTimeout(() => { letGo(url); }, GRACE_MS));
        }
      };
    },

    /** The one function that decodes, replaced by a test (jsdom decodes nothing). */
    setLoader(next: LoadMask) { load = next; },

    /** Gives everything back at once and forgets what was wanted (a test's reset; the page never needs it). */
    reset() {
      for (const t of graces.values()) clearTimeout(t);
      graces.clear(); wanted.clear(); loading.clear();
      const had = kept.size > 0;
      kept.clear();
      if (had) emit();
    },
  };
}

/** The page's cache: one for every window of every surface. */
export const fieldMasks = createMasks();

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
    dpr: window.devicePixelRatio || 1,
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
 * The URLs of `layers`' masks, each undefined until the set is ready; empty while `layers` is null (no window draws: smoke Off), where `classes` holds none
 * (an instance with no masks), or while the set shown is another field's. `classes` are the instance's masks for this field (`GlassTheme.smoke.field.masks`),
 * the class nearest `view` at the density nearest `dpr` is the one shown, and a layer is drawn only once all of its class's images have decoded; until then the set shown before stays, if
 * it is this field's, and when the class changes (a resize) the old set stays until the new one is whole. Holds the want while mounted.
 */
export function useFieldMasks(layers: readonly FieldLayer[] | null, classes: readonly FieldMaskClass[] | undefined, view: Size, dpr: number): readonly (string | undefined)[] {
  const version = useSyncExternalStore(fieldMasks.subscribe, fieldMasks.get, fieldMasks.get);
  void version;
  const picked = layers && classes ? pickMaskClass(classes, view, dpr) : null;
  /* A class that does not hold a mask for every layer is not shown: the field's layers and the instance's masks have parted, and the guard names it at build time. */
  const want = picked && layers && picked.urls.length === layers.length ? picked : null;
  useEffect(() => (want ? fieldMasks.acquire(want.urls) : undefined), [want]);
  const shown = useRef<{ readonly layers: readonly FieldLayer[]; readonly urls: readonly string[] } | null>(null);
  if (!layers) shown.current = null;
  else if (want && want.urls.every((u) => fieldMasks.ready(u))) shown.current = { layers, urls: want.urls };
  return layers && shown.current?.layers === layers ? shown.current.urls : [];
}
