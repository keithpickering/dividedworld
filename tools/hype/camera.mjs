/**
 * The hype video's camera: a headless Chromium whose frames this script asks for one at a time, so a shot is 60 frames for every second
 * of the page's own time however long each frame takes to draw. Nothing is screen-recorded, so nothing drops a frame.
 *
 *  - The browser is started with begin-frame control, and its page is made with it: no frame is drawn until one is asked for
 *    (HeadlessExperimental.beginFrame), and each is handed back as a picture.
 *  - The page's clock is virtual (Emulation.setVirtualTimePolicy): before each frame it is given one frame's worth of time, so timers,
 *    `Date`, `performance.now` and requestAnimationFrame all move at the film's pace.
 *  - The pointer is the page's real one (Input.dispatchMouseEvent), with a drawn arrow following it, since a headless page draws none.
 *    With `pointer: 'mouse'` the page's device is also a mouse (hover, a fine pointer), as a desktop's is: a launch setting, since
 *    Emulation.setEmulatedMedia ignores both in this Chromium.
 *  - What `serve` answers is a file with Range requests honored (206, Accept-Ranges), as a server's would be: a clip answered whole and
 *    without them is a stream with nothing seekable in it.
 *  - A video is held (`videos: 'film'`): its play(), pause() and currentTime are kept as the page's asks and moved by the film's clock, the
 *    native element is never played or seeked (under the paused clock a seek never finishes), and each frame the camera decodes the clip
 *    once with ffmpeg and hands the page the picture for the media time, in the page's own canvas. So `currentTime`,
 *    `requestVideoFrameCallback` (called on every filmed frame) and every place the page draws the video (2D, WebGL, a canvas in the video's place
 *    after it) agree with the film, whatever the decoder would do in real time.
 *
 * A proof (the owner asked for one shot end to end). It uses the Chromium Playwright already installed and downloads nothing.
 *
 * Chromium is always started with --no-sandbox, as Playwright does by default: CI's non-root Ubuntu runner forbids the sandbox
 * ("No usable sandbox!"), and the camera opens only the repository's own story and test pages.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir, uptime } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreScript } from '../deck/score.mjs';

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** Where Playwright keeps its browsers on this machine, in the order they are tried. */
export function browserRoots(env = process.env, home = homedir()) {
  return [
    ...(env.PLAYWRIGHT_BROWSERS_PATH ? [env.PLAYWRIGHT_BROWSERS_PATH] : []),
    '/opt/pw-browsers',
    ...(env.LOCALAPPDATA ? [join(env.LOCALAPPDATA, 'ms-playwright')] : []),
    join(home, '.cache', 'ms-playwright'),
  ];
}

/** The headless shell under the first of `roots` that holds one, newest build first; throws naming every root looked in. */
export function findHeadlessShell(roots, platform = process.platform) {
  const exes = platform === 'win32' ? ['chrome-headless-shell.exe', 'headless_shell.exe'] : ['chrome-headless-shell', 'headless_shell'];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    /* By build number, since as spelling "999" sorts after "1243". */
    const build = (d) => Number(d.slice('chromium_headless_shell-'.length)) || 0;
    const dirs = readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort((a, b) => build(b) - build(a));
    for (const d of dirs) {
      for (const sub of readdirSync(join(root, d))) {
        for (const exe of exes) {
          const p = join(root, d, sub, exe);
          if (existsSync(p)) return p;
        }
      }
    }
  }
  throw new Error(`no chromium headless shell under ${roots.join(', ')}`);
}

const headlessShell = () => findHeadlessShell(browserRoots());

/**
 * A CDP connection over one WebSocket, with flat sessions. A call or an event still waited on when the socket closes is rejected, and
 * so is one asked for after: Chromium may close the socket before it answers Browser.close, and a wait left pending holds nothing open,
 * so its caller would stop with the event loop empty and no error.
 */
export class Cdp {
  constructor(ws) {
    this.ws = ws; this.next = 1; this.waiting = new Map(); this.listeners = new Set(); this.awaited = new Set(); this.closed = false;
    ws.addEventListener('close', () => {
      this.closed = true;
      for (const w of [...this.waiting.values(), ...this.awaited]) w.reject(new Error(`${w.method}: the browser's socket closed before it answered`));
      this.waiting.clear(); this.awaited.clear();
    });
    ws.addEventListener('message', (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id !== undefined) {
        const w = this.waiting.get(msg.id); this.waiting.delete(msg.id);
        if (msg.error) w.reject(new Error(`${w.method}: ${msg.error.message}`)); else w.resolve(msg.result);
      } else for (const l of [...this.listeners]) l(msg);
    });
  }
  send(method, params = {}, sessionId) {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      if (this.closed) { reject(new Error(`${method}: the browser's socket is closed`)); return; }
      this.waiting.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  /**
   * The next event `method` (on `sessionId`, if given). A caller takes it after a call it sends first, and that call's rejection is the
   * one it sees when the socket closes, so this one is marked handled here: it still rejects for whoever awaits it.
   */
  once(method, sessionId) {
    const p = new Promise((resolve, reject) => {
      if (this.closed) { reject(new Error(`${method}: the browser's socket is closed`)); return; }
      const w = { reject, method };
      const l = (msg) => { if (msg.method === method && (!sessionId || msg.sessionId === sessionId)) { this.listeners.delete(l); this.awaited.delete(w); resolve(msg.params); } };
      this.listeners.add(l); this.awaited.add(w);
    });
    p.catch(() => {});
    return p;
  }
}

/**
 * Loads `url` on a page through `S` (a CDP sender bound to its session), with each of `init` (scripts' source) given to the page first,
 * in order, so each runs in every new document before the page's own scripts.
 */
export async function loadPage(S, url, init = []) {
  for (const source of init) await S('Page.addScriptToEvaluateOnNewDocument', { source });
  await S('Page.navigate', { url });
}

/**
 * What a served file answers to a request's Range header (`header`, undefined when there is none) for a file of `size` bytes: the status,
 * the first and last byte to send (inclusive) and the headers. A media element asks for the bytes it needs and treats an answer that takes
 * no ranges as a stream with nothing seekable in it, so a served clip says it takes them. A header that is not one byte range, or that runs
 * backward, is ignored, as the standard says, and the whole file is sent.
 */
export function rangeResponse(header, size) {
  const whole = { status: 200, start: 0, end: size - 1, headers: { 'Accept-Ranges': 'bytes', 'Content-Length': String(size) } };
  const m = header === undefined ? null : /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return whole;
  const unsatisfiable = { status: 416, start: 0, end: -1, headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes */${size}`, 'Content-Length': '0' } };
  let start, end;
  if (m[1] === '') {
    /* The last n bytes. */
    const n = Number(m[2]);
    if (n === 0) return unsatisfiable;
    start = Math.max(0, size - n); end = size - 1;
  } else {
    start = Number(m[1]);
    if (m[2] !== '' && Number(m[2]) < start) return whole;
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size) return unsatisfiable;
  return { status: 206, start, end, headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) } };
}

/**
 * Where a video the page asked to play is on the film's clock: `start` (its media time when asked, in seconds) plus the page's time since
 * `askedAt` (ms) at `rate`; wrapped by `duration` when it loops, stopped at the ends when it does not. A duration that is not a number (the
 * video has not loaded) wraps nothing. This function is also pasted into the page (see `filmScript`), so it uses nothing outside itself.
 */
export function steppedTime({ start, askedAt, now, rate, loop, duration }) {
  const t = start + ((now - askedAt) / 1000) * rate;
  if (!Number.isFinite(duration) || duration <= 0) return t;
  if (loop) return ((t % duration) + duration) % duration;
  return Math.min(Math.max(t, 0), duration);
}

/**
 * The script that holds the page's videos on the film's clock (see the header), run in every document before the page's own scripts (an
 * iframe's too, but the camera steps only the top frame's videos, so a video inside an iframe is held but never moved or handed a picture: it does not play). It
 * replaces what a page can ask of an HTMLVideoElement on its prototype, which is every way one is made (createElement, the parser, `new`,
 * cloneNode); an audio element is left alone. The native element is never played, and never seeked either: under the film's paused clock
 * a seek never finishes. The page is told what it asked (play, pause, seek) and is shown the picture the camera hands it:
 *
 *  - `window.__kbFilm.step(virtual)` is called by the camera before each frame is drawn. It moves each element the page asked to play to
 *    its place on the film's clock (the page's `performance.now()`, virtual from the freeze on), fires what a playing video fires, schedules
 *    the `requestVideoFrameCallback`s into the frame about to be drawn, and answers which decoded pictures it needs (or, after the freeze,
 *    which clips it is still waiting for).
 *  - `put` is handed a picture of the clip (a PNG the camera decoded with ffmpeg) and keeps it in a canvas of the element's own, sized as
 *    the video is. Wherever the page draws a held video (2D drawImage, createPattern, createImageBitmap, WebGL texImage2D and
 *    texSubImage2D) it draws that canvas instead, once the element has one: a canvas honors UNPACK_FLIP_Y_WEBGL and the pixel-store
 *    flags as a video does, and an ImageBitmap does not.
 *  - A held video that is on the page and visible also gets a canvas in its own place, right after it in the document, that shows the same
 *    picture where the video is (`data-kb-film-overlay`). A native element that is never played shows its first frame and nothing else; the
 *    canvas is what shows the film. It is laid on the video's untransformed border box and takes the video's transform, opacity, filter,
 *    clip-path, blend mode, z-index and border radius, so it follows the clip's transforms and is clipped by the same ancestors; it is never
 *    on a layer above the page.
 *    NOT HOOKED: texImage3D and texSubImage3D, `new VideoFrame(video)`, WebGPU's importExternalTexture and `captureStream` read the
 *    element's native picture, which is never stepped (its first frame, or none), not the film's.
 *    LIMITS: it is a positioned sibling right after the video, so it paints just above the video and below any later positioned sibling (the
 *    subtitles and snow Tune It Out lays over its clip); in-flow content after the video that overlaps it, which is rare, paints under it.
 *    A video that is not absolutely or fixed positioned is followed by measuring the canvas against it, which needs both to have the same
 *    offset parent; where they do not, the canvas is not shown. A mask on the video, `translate`, `rotate` and `scale` properties and the
 *    video's own `object-view-box` are not copied.
 */
function installFilm(stepped) {
  /* `all` is the elements held now, `byId` the same by id; a record outlives its element's place there (see `release`). */
  const held = new WeakMap(), all = new Set(), byId = new Map(), clipOf = new Map();
  let nextId = 0;
  const raf = window.requestAnimationFrame.bind(window);
  const mediaProto = HTMLMediaElement.prototype, proto = HTMLVideoElement.prototype;
  const nativePause = mediaProto.pause, nativeFrame = proto.requestVideoFrameCallback;
  const origBitmap = window.createImageBitmap.bind(window);
  const define = (target, name, descriptor) => Object.defineProperty(target, name, { configurable: true, ...descriptor });

  /* A task of the page's event loop that no clock holds back (a timer would wait for the film's time), run in the order queued. */
  const tasks = [], channel = new MessageChannel();
  channel.port1.onmessage = () => { const f = tasks.shift(); if (f) f(); };
  const task = (f) => { tasks.push(f); channel.port2.postMessage(0); };
  const fire = (v, ...types) => { for (const type of types) task(() => { v.dispatchEvent(new Event(type)); }); };
  /* Under the film's paused clock the page's tasks wait for the next frame's time, so what a step fires is fired at once, before the frame it belongs to. */
  const emit = (v, ...types) => { for (const type of types) v.dispatchEvent(new Event(type)); };

  /* Every way the page reaches an element (play, pause, a seek, a frame callback, its source) comes through here, so a released element that the page uses again is held again. */
  const track = (v, r) => { all.add(v); byId.set(r.id, v); if (!r.clip && r.src) r.clip = clipOf.get(r.src) ?? null; };
  const record = (v) => {
    const r = held.get(v);
    if (r) { if (!all.has(v)) track(v, r); return r; }
    const n = { id: nextId++, asked: false, start: 0, at: 0, shown: null, dirty: false, clip: null, src: '', canvas: null, hasFrame: false, drawn: -1, cbs: new Map(), cbId: 0, presented: 0, overlay: null, overlayKey: '', autoplayed: false };
    held.set(v, n); track(v, n);
    v.addEventListener('loadedmetadata', () => { record(v); known(v); }, true);
    if (v.readyState >= 1) known(v);
    return n;
  };
  /*
   * An element the page has let go of (out of the document, not asked to play, nothing to show or call back) is released: its overlay is
   * removed and it leaves the page's lists, so a page that mounts and drops videos does not keep an overlay, a step or a list entry for
   * each for good. Its record stays with the element (its time, its asks, and its picture, which a page that still draws a detached
   * paused video, a texture's source or a thumbnail, must go on getting), held only by the element, so it goes when the page drops the
   * element. A use by the page holds it again (`record`). One that is playing is never released, whether or not it is in the document:
   * the haze's video never is, and a browser plays it all the same.
   */
  const release = (v, r) => {
    if (r.overlay) { r.overlay.remove(); r.overlay = null; }
    r.overlayKey = '';
    all.delete(v); byId.delete(r.id);
  };
  /* The element knows its source (`currentSrc` covers <source> children): the camera is asked to decode the clip, and autoplay is an asked play. */
  const known = (v) => {
    const r = held.get(v), url = v.currentSrc;
    if (url && r.src !== url) {
      if (r.src) { r.start = 0; r.shown = null; }
      r.src = url; r.clip = clipOf.get(url) ?? null; r.hasFrame = false; r.drawn = -1;
      const bound = /** @type {any} */ (window).kbFilmDecode;
      if (typeof bound === 'function') bound(JSON.stringify({ url, id: r.id }));
    }
    if (v.autoplay && !r.autoplayed) { r.autoplayed = true; ask(v, r); }
  };
  const mediaTime = (r) => (r.shown === null ? r.start : r.shown);
  const isEnded = (v, r) => !v.loop && v.duration > 0 && Number.isFinite(v.duration) && mediaTime(r) >= v.duration;
  const ask = (v, r) => {
    if (r.asked) return;
    /* The element is never really playing, so nothing else makes it fetch data: ask for it, or it stays at "metadata". */
    if (v.preload !== 'auto') v.preload = 'auto';
    if (isEnded(v, r)) { r.start = 0; r.shown = 0; r.dirty = true; } else r.start = mediaTime(r);
    r.at = performance.now(); r.asked = true;
    fire(v, 'play', 'playing');
  };

  define(proto, 'play', { writable: true, value() { ask(this, record(this)); return Promise.resolve(); } });
  define(proto, 'pause', { writable: true, value() {
    const r = record(this);
    if (!r.asked) return;
    r.asked = false; r.start = mediaTime(r);
    fire(this, 'pause');
  } });
  define(proto, 'paused', { get() { return !record(this).asked; } });
  define(proto, 'ended', { get() { return isEnded(this, record(this)); } });
  define(proto, 'currentTime', {
    get() { return mediaTime(record(this)); },
    set(x) {
      const r = record(this);
      x = Number(x);
      if (!Number.isFinite(x)) throw new TypeError("Failed to set the 'currentTime' property on 'HTMLMediaElement': The provided double value is non-finite.");
      /*
       * GAP: the picture changes only at the camera's next `step`, which is before the next frame is drawn. A page that sets `currentTime`
       * and draws the video in the same task gets the picture of the previous media time until then (a native seek is as late, but not
       * by a frame of the film).
       */
      r.start = r.shown = Math.min(Math.max(x, 0), Number.isFinite(this.duration) ? this.duration : Infinity);
      r.at = performance.now(); r.dirty = true;
      fire(this, 'seeking', 'seeked', 'timeupdate');
    },
  });
  define(proto, 'requestVideoFrameCallback', { writable: true, value(cb) { const r = record(this); r.cbs.set(++r.cbId, cb); return r.cbId; } });
  define(proto, 'cancelVideoFrameCallback', { writable: true, value(id) { record(this).cbs.delete(id); } });

  /* What the native element still fires on its own (an autoplay that got started, its pause) is not what the page is told: it is told what the held element does. */
  for (const type of ['play', 'playing', 'pause', 'ended', 'timeupdate', 'seeking', 'seeked']) {
    window.addEventListener(type, (e) => {
      if (!e.isTrusted || !(e.target instanceof HTMLVideoElement)) return;
      e.stopImmediatePropagation();
      if (type === 'play') { const v = e.target; nativePause.call(v); const r = record(v); r.autoplayed = true; ask(v, r); }
    }, true);
  }

  /* The page's videos whose source the browser has not shown a picture of yet: `freeze` waits for them (see there). */
  const unshown = new WeakSet();
  window.addEventListener('loadstart', (e) => {
    const v = e.target;
    if (!(v instanceof HTMLVideoElement)) return;
    unshown.add(v);
    nativeFrame.call(v, () => { unshown.delete(v); });
  }, true);

  /* Where the page draws a held video that has a picture, it draws the picture. */
  const swap = (args) => args.map((x) => { if (x instanceof HTMLVideoElement) { const r = held.get(x); if (r && r.hasFrame) return r.canvas; } return x; });
  const hook = (target, name) => {
    const o = target && target[name];
    if (typeof o === 'function') define(target, name, { writable: true, value(...args) { return o.apply(this, swap(args)); } });
  };
  for (const C of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D]) if (C) { hook(C.prototype, 'drawImage'); hook(C.prototype, 'createPattern'); }
  for (const G of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) if (G) { hook(G.prototype, 'texImage2D'); hook(G.prototype, 'texSubImage2D'); }
  define(window, 'createImageBitmap', { writable: true, value(...args) { return origBitmap(...swap(args)); } });

  /*
   * The film's canvas, in the video's own place: the next sibling of the video, laid on its untransformed border box, so it keeps the clip's
   * transforms, opacity, filter and clip-path (copied from the video's computed style) and every ancestor clips and transforms it as it does
   * the video. Its borders are transparent and its padding the video's, so its content box is the video's content box, where the picture is
   * laid by the video's object-fit and object-position at the device's pixel ratio.
   */
  const place = (spec, freeX, freeY) => {
    const t = spec.trim().split(/\s+/);
    const one = (s, free) => (s.endsWith('%') ? (parseFloat(s) / 100) * free : parseFloat(s) || 0);
    return [one(t[0] ?? '50%', freeX), one(t[1] ?? '50%', freeY)];
  };
  const hide = (r) => { if (r.overlay && r.overlay.style.display !== 'none') r.overlay.style.display = 'none'; };
  const drop = (r) => { if (r.overlay) { r.overlay.remove(); r.overlay = null; } r.overlayKey = ''; };
  const COPIED = ['transform', 'transformOrigin', 'zIndex', 'opacity', 'filter', 'clipPath', 'mixBlendMode', 'visibility', 'borderRadius'];
  const paint = (v, r) => {
    if (!r.hasFrame) return hide(r);
    /* Out of the document there is no place to be in: the canvas is removed, and made again where the video is put back. */
    if (!v.isConnected) return drop(r);
    if (!v.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return hide(r);
    const ow = v.offsetWidth, oh = v.offsetHeight;
    if (!(ow > 0 && oh > 0)) return hide(r);
    const cs = getComputedStyle(v), px = (k) => parseFloat(cs[k]) || 0;
    const w = ow - px('borderLeftWidth') - px('borderRightWidth') - px('paddingLeft') - px('paddingRight');
    const h = oh - px('borderTopWidth') - px('borderBottomWidth') - px('paddingTop') - px('paddingBottom');
    if (!(w > 0 && h > 0)) return hide(r);
    let c = r.overlay, moved = false;
    if (!c) {
      c = document.createElement('canvas');
      c.setAttribute('data-kb-film-overlay', '');
      r.overlay = c; moved = true;
    }
    /* Kept right after the video, wherever the page moves either. */
    if (c.previousSibling !== v || c.parentNode !== v.parentNode) { v.after(c); moved = true; }
    const dpr = window.devicePixelRatio || 1, positioned = cs.position === 'absolute' || cs.position === 'fixed';
    const key = [ow, oh, w, h, dpr, r.drawn, r.canvas.width, r.canvas.height, cs.objectFit, cs.objectPosition, cs.position, positioned ? '' : `${v.offsetLeft},${v.offsetTop}`,
      cs.top, cs.left, cs.right, cs.bottom, cs.marginTop, cs.marginRight, cs.marginBottom, cs.marginLeft,
      cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth, cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft, ...COPIED.map((k) => cs[k])].join('|');
    if (key === r.overlayKey && !moved && c.style.display !== 'none') return;
    r.overlayKey = key;
    const st = c.style;
    st.display = 'block'; st.boxSizing = 'border-box'; st.pointerEvents = 'none';
    st.width = `${ow}px`; st.height = `${oh}px`;
    st.borderStyle = 'solid'; st.borderColor = 'transparent';
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) { st[`border${side}Width`] = cs[`border${side}Width`]; st[`padding${side}`] = cs[`padding${side}`]; }
    for (const k of COPIED) st[k] = cs[k];
    if (positioned) {
      st.position = cs.position;
      for (const k of ['top', 'left', 'right', 'bottom', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft']) st[k] = cs[k];
    } else {
      /*
       * A static, relative or sticky video is laid in the flow, which the canvas is not: it is absolute at zero, measured, and then moved by
       * the difference between where the video is and where that put it. That is the same place only when both have the same offset parent
       * (the nearest positioned ancestor); where they do not, the canvas is not shown, as a picture in the wrong place is worse than the
       * native element's own first frame.
       */
      st.position = 'absolute'; st.margin = '0'; st.left = '0'; st.top = '0'; st.right = 'auto'; st.bottom = 'auto';
      if (c.offsetParent !== v.offsetParent) { st.display = 'none'; r.overlayKey = ''; return; }
      st.left = `${v.offsetLeft - c.offsetLeft}px`; st.top = `${v.offsetTop - c.offsetTop}px`;
    }
    c.width = Math.max(1, Math.round(w * dpr)); c.height = Math.max(1, Math.round(h * dpr));
    const iw = r.canvas.width, ih = r.canvas.height, fit = cs.objectFit;
    const sc = fit === 'fill' ? null : fit === 'cover' ? Math.max(w / iw, h / ih) : fit === 'none' ? 1 : fit === 'scale-down' ? Math.min(1, w / iw, h / ih) : Math.min(w / iw, h / ih);
    const dw = sc === null ? w : iw * sc, dh = sc === null ? h : ih * sc;
    const [ox, oy] = place(cs.objectPosition, w - dw, h - dh);
    c.getContext('2d').drawImage(r.canvas, ox * dpr, oy * dpr, dw * dpr, dh * dpr);
  };

  /** @type {any} */ (window).__kbFilm = {
    /** How many videos in the document have a picture loaded that the browser has not shown yet (a sound file in a <video> has none to show). */
    unshown: () => [...document.querySelectorAll('video')].filter((v) => unshown.has(v) && v.readyState >= 2 && v.videoWidth > 0).length,
    clip(url, fps, frames) { clipOf.set(url, { fps, frames }); for (const v of all) { const r = held.get(v); if (r.src === url) r.clip = clipOf.get(url); } },
    step(virtual) {
      const now = performance.now();
      const live = [], waiting = [];
      for (const v of all) {
        const r = held.get(v);
        if (!(r.asked || r.dirty)) { if (!v.isConnected && r.cbs.size === 0) release(v, r); continue; }
        if (r.clip && v.readyState >= 1 && v.duration > 0) live.push(v);
        /*
         * After the freeze, a video whose clip the camera is decoding is waited for, on the wall clock, since the film must not run ahead of
         * its picture. One that does not know its source yet, or has been given another (the haze swaps its loop's), is loading natively,
         * which moves only with the film's time (waiting for it here would hold that time still for good): it is skipped, as a browser's video
         * asked to play before it has data does not move, and its clock starts when it is ready. Before the freeze a video that is not ready
         * is skipped alike.
         */
        else if (virtual && r.src && !r.clip && r.src === v.currentSrc && !v.error) waiting.push(r.src); else if (r.asked) r.at = now;
      }
      if (waiting.length > 0) return { waiting, need: [] };
      const need = [];
      for (const v of live) {
        const r = held.get(v), duration = v.duration, rate = v.playbackRate;
        const t = r.asked ? stepped({ start: r.start, askedAt: r.at, now, rate, loop: v.loop, duration }) : r.start;
        const playing = r.asked;
        r.shown = t; r.dirty = false;
        if (playing) emit(v, 'timeupdate');
        if (playing && !v.loop && rate > 0 && t >= duration) { r.asked = false; r.start = duration; emit(v, 'pause', 'ended'); }
        /* Played backward to 0 it stops there, paused, and has not ended. */
        if (playing && !v.loop && rate < 0 && t <= 0) { r.asked = false; r.start = 0; emit(v, 'pause'); }
        const index = Math.max(0, Math.min(Math.floor(t * r.clip.fps + 1e-6), r.clip.frames - 1));
        if (index !== r.drawn || !r.hasFrame) need.push({ id: r.id, url: r.src, index });
        if (r.cbs.size > 0) {
          const batch = [...r.cbs.values()]; r.cbs.clear();
          const meta = { mediaTime: t, width: v.videoWidth, height: v.videoHeight };
          raf((time) => { for (const cb of batch) { try { cb(time, { ...meta, presentationTime: time, expectedDisplayTime: time, presentedFrames: ++r.presented }); } catch (e) { reportError(e); } } });
        }
      }
      for (const v of all) { const r = held.get(v); if (r.hasFrame || r.overlay) paint(v, r); }
      return { waiting, need };
    },
    async put(id, index, base64) {
      const v = byId.get(id);
      if (!v) return;
      const r = held.get(v);
      const bin = atob(base64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const bitmap = await origBitmap(new Blob([bytes], { type: 'image/png' }));
      if (!r.canvas) r.canvas = document.createElement('canvas');
      if (r.canvas.width !== bitmap.width || r.canvas.height !== bitmap.height) { r.canvas.width = bitmap.width; r.canvas.height = bitmap.height; }
      const ctx = r.canvas.getContext('2d');
      ctx.clearRect(0, 0, bitmap.width, bitmap.height);
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      r.drawn = index; r.hasFrame = true;
      paint(v, r);
    },
  };
}
const filmScript = `(${installFilm})(${steppedTime})`;

/* The clips the camera has decoded, kept for the life of the process: a file's key is its path, size and time, a fetched address's its address. */
const clips = new Map();
const scratch = [];
const sweep = () => { for (const d of scratch.splice(0)) rmSync(d, { recursive: true, force: true }); };
process.once('exit', sweep);
/*
 * A signal skips 'exit', so the folders are removed on SIGINT and SIGTERM too. Once this listener has run it is gone, and the signal is
 * raised again only when no other listener of the process is left for it: the default action (ending by that signal) is then what the
 * process does, as without this file; a process that handles the signal itself keeps doing so.
 */
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => { sweep(); if (process.listenerCount(signal) === 0) process.kill(process.pid, signal); });
}
const tempDir = (what) => { const d = mkdtempSync(join(tmpdir(), `kb-hype-${what}-`)); scratch.push(d); return d; };
const run = (cmd, args) => new Promise((resolve, reject) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  p.on('error', reject);
  p.on('exit', (c) => (c === 0 ? resolve(out) : reject(new Error(`${cmd} left with ${c}: ${err.trim()}`))));
});

/* The matrix and range are said to ffmpeg because the clips say nothing (an unspecified matrix, limited range): Chromium reads such a picture as BT.709, and so does this. */
const FILM_CONVERT = 'scale=out_range=pc,format=rgb24';

/**
 * Every frame of the clip at `url` as a PNG in a temp folder (000000.png, 000001.png, …), once for each clip: `{ dir, fps, frames }`. The
 * bytes are a `serve` entry's file, a `file:` URL's file, or else what Node's fetch gets, kept in a temp file.
 *
 * The matrix and range are said to ffmpeg (FILM_CONVERT), so a frame is the one the browser itself would draw.
 *
 * FOOTPRINT: every frame is a full-size PNG on disk, about 296 MB for one of the game's clips, plus the clip itself when it was fetched.
 * Both live in `kb-hype-*` folders of the temp dir, are kept for the life of the process, and are removed when it exits or is stopped by
 * SIGINT or SIGTERM (not by SIGKILL, which no process can answer).
 *
 * LIMITS: a variable-frame-rate clip is indexed at its nominal rate (`r_frame_rate`), so its frames are not at the times it shows them;
 * alpha is dropped (the frames are rgb24; the game's clips have none). Only an address Node can read is decoded: a `serve` entry, a
 * `file:` URL, or http(s); a `blob:` or `data:` address is refused. A decode that fails is not kept: the next call tries again.
 */
export function decodeClip(url, serve = {}) {
  if (!serve[url] && !/^(file|https?):/i.test(url)) throw new Error(`the camera decodes only a served, file:, http or https address, not ${url.slice(0, 60)}`);
  const local = serve[url] ? serve[url].file : url.startsWith('file:') ? fileURLToPath(url) : null;
  const key = local ? `file:${local}:${statSync(local).size}:${statSync(local).mtimeMs}` : `url:${url}`;
  if (!clips.has(key)) {
    const decoded = (async () => {
      let file = local;
      if (!file) {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${url} answered ${res.status}`);
        file = join(tempDir('fetch'), 'clip');
        writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      }
      const probe = JSON.parse(await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'json', file])).streams[0];
      if (!probe) throw new Error(`${url} has no video stream`);
      const [n, d] = probe.r_frame_rate.split('/').map(Number);
      const dir = tempDir('frames');
      await run('ffmpeg', ['-v', 'error', '-i', file, '-fps_mode', 'passthrough', '-vf', FILM_CONVERT, '-compression_level', '1', '-start_number', '0', join(dir, '%06d.png')]);
      const frames = readdirSync(dir).length;
      if (frames === 0) throw new Error(`ffmpeg decoded no frames of ${url}`);
      return { dir, fps: n / (d || 1), frames };
    })();
    clips.set(key, decoded);
    decoded.catch(() => { if (clips.get(key) === decoded) clips.delete(key); });
  }
  return clips.get(key);
}

/**
 * Chromium's launch flags for a profile folder; --no-sandbox is always among them (see the header). With `pointer: 'mouse'` the device
 * is a mouse: hover and a fine pointer match. It is a launch setting because Emulation.setEmulatedMedia ignores hover and pointer in
 * this Chromium (primaryHoverType 2 is hover, primaryPointerType 4 is fine, and the available types are the same).
 *
 * WaitForLateScrollEvents is off: with it, a frame begun while the page scrolls (a wheel on the frame before and on this one) has the
 * renderer's compositor hold the frame for the scroll event until a deadline a third of a frame on. The deadline is a timer, the page's
 * time is paused once its budget is spent, so it never comes and `beginFrame` is never answered. It happens only when the frame is begun
 * before the event reaches the compositor, so it hung some takes and not others.
 */
export function chromiumArgs(profile, { pointer = undefined } = {}) {
  return [
    '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-sandbox',
    ...(pointer === 'mouse' ? ['--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4'] : []),
    '--enable-begin-frame-control', '--run-all-compositor-stages-before-draw', '--disable-new-content-rendering-timeout',
    '--disable-threaded-animation', '--disable-threaded-scrolling', '--disable-checker-imaging',
    '--disable-features=WaitForLateScrollEvents',
    '--font-render-hinting=none', '--force-color-profile=srgb', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--mute-audio',
    'about:blank',
  ];
}

/**
 * Starts a headless shell on a fresh profile and connects to it: `{ chrome, cdp, profile }`. The camera and tools/deck/render-score.mjs
 * both open their browser through this, so there is one launch. The caller closes it (`Browser.close`, then `chrome.kill()`), and removes
 * `profile` once the browser has left. `pointer` is passed to `chromiumArgs`.
 */
export async function launchBrowser({ pointer = undefined } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'kb-hype-'));
  const chrome = spawn(headlessShell(), chromiumArgs(profile, { pointer }), { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let err = '';
    chrome.stderr.on('data', (d) => { err += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(err); if (m) resolve(m[1]); });
    chrome.on('exit', (c) => reject(new Error(`chromium left with ${c}: ${err}`)));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  return { chrome, cdp: new Cdp(ws), profile };
}

/**
 * Returns the score, or throws when it has any fault. The recorder writes down every throw it makes and every rejection it returns,
 * because the page's mixer catches them (a broken audio stack must never break a player's page) and a take would film in silence with
 * no error. The Error names the first fault (its t relative to the score's zero, and its message) and how many there are.
 */
export function checkScore(score) {
  const faults = (score && score.faults) || [];
  if (!faults.length) return score;
  const [first] = faults;
  throw new Error(`score: the take's recorder faulted ${faults.length} time${faults.length === 1 ? '' : 's'}; the first, at ${(first.t - score.zero).toFixed(3)} s: ${first.message}`);
}
/**
 * The scripts a camera's page is given before its own: `init`, with the score's recorder FIRST when `score` is on (an init script that makes
 * an AudioContext is then recorded), then the video clock's when `film` is (it holds every video before the page's own scripts can make
 * one). The score hears a held video's `play`, `pause` and `seeked` as events and reads its `currentTime`, so it logs the film's times.
 */
export function pageScripts(init, score, film = false) {
  return [...(score ? [scoreScript()] : []), ...(film ? [filmScript] : []), ...init];
}

/**
 * The page's script that keeps the `deltaX` and `deltaY` a listener reads as they were. The page scrolls by the turn sent, but Chromium tells its listeners the turn
 * divided by the page's pixel ratio, and once more by the size the page is drawn at. The first was always so, and takes are timed on it (Stick Around adds the turns
 * up); the second comes with the full-size picture (#2582) and is taken back here. An event a script made is left alone.
 */
const wheelScript = (/** @type {number} */ scale) => `(() => {
  for (const name of ['deltaX', 'deltaY']) {
    const { get, ...rest } = Object.getOwnPropertyDescriptor(WheelEvent.prototype, name);
    Object.defineProperty(WheelEvent.prototype, name, { ...rest, get() { const d = get.call(this); return this.isTrusted ? Math.round(d * ${scale} * 1000) / 1000 : d; } });
  }
})()`;

/**
 * The page's script that keeps a box still while words in it are selected by a drag. Chromium scrolls a box by itself when the drag passes the box's edge, and looks for
 * the pointer by the window's coordinates, which are the page's times the scale: at scale 2 any drag below the middle of the page counts as past it, and the box runs to
 * its end. So from the selection's start until the button is up, the words' boxes and the page are `hidden`, which keeps the place each is scrolled to and stops the scroll.
 * A drag inside a text field is not held: the window hears no `selectstart` from one, and no take makes one.
 */
const selectScript = `(() => {
  const still = [];
  const release = () => { for (const [e, side, value, priority] of still.splice(0)) e.style.setProperty(side, value, priority); };
  addEventListener('selectstart', (event) => {
    if (!event.isTrusted) return;
    release();
    for (let e = event.target instanceof Element ? event.target : event.target.parentElement; e; e = e.parentElement) {
      /* The body's overflow is the window's, so where the body sets one the root is left alone: with both, the body would be a box of its own and the page would move. */
      if (e === document.documentElement ? getComputedStyle(document.body).overflow !== 'visible' : !/auto|scroll/.test(getComputedStyle(e).overflow)) continue;
      for (const side of ['overflow-x', 'overflow-y']) {
        still.push([e, side, e.style.getPropertyValue(side), e.style.getPropertyPriority(side)]);
        e.style.setProperty(side, 'hidden', 'important');
      }
    }
  }, true);
  addEventListener('mouseup', release, true);
  addEventListener('blur', (event) => { if (event.target === window) release(); }, true);
})()`;

/**
 * Opens the camera on a page. `css` is the page's size in CSS px, `scale` its device pixel ratio: the frames are css × scale.
 *
 * A frame's picture is the browser's window, which the page's emulated size and ratio do not resize: with those alone the page is drawn for its
 * scale and the picture still comes out at css × 1 (#2582). So the window is opened at css × scale and kept so (`dontSetVisibleSize`), and the page
 * is drawn `scale` times its size to fill it. The browser's own `--force-device-scale-factor` gives as large a picture, but it measures fonts in
 * device pixels, which moves words by up to a pixel, and a take is cut by what stands where on which frame. The window's coordinates are then the
 * page's times `scale`, so the pointer's are sent so; `move` still takes the page's, and `wheel` the length to scroll (see `wheelScript` for what a listener reads, and
 * `selectScript` for a drag over words).
 *
 * `serve` is files the camera answers for itself, by address ({ 'https://…': { file, type } }): a post shows a picture only from an
 * https address, and a film's picture is a file here, so the page asks for the address and the camera hands it the file.
 * `init` is scripts' source (strings), each run in every new document before the page's own scripts, in the order given.
 * `score: true` adds the score's recorder (tools/deck/score.mjs `scoreScript()`) to `init`, installed FIRST so an init script that touches AudioContext is recorded, and the camera gains `score()`, the page's
 * `window.__deckScore()`, and `markScore()`, which sets the score's zero to the page's `performance.now() / 1000` at the call. The page's
 * clock and the frame clock are aligned by `freeze()`, so a take calls `markScore()` after `freeze()`, on the frame the film starts on
 * (before it, the page's time is still the wall's and the zero would be off by however long the take waits). Without `score`, neither
 * method exists and nothing is added to the page. `score()` throws for a take whose score has a fault (`checkScore`).
 * `pointer: 'mouse'` makes the page's device a mouse (see `chromiumArgs`). `videos: 'film'` holds the page's videos on the film's clock
 * (see the header and `installFilm`); its script runs before every other of `init`, after the score's.
 * `launch` is a test's seam: what opens the browser, `launchBrowser` unless a test passes a stand-in of the same shape.
 */
export async function openCamera({ url, css = { width: 1440, height: 810 }, scale = 2, fps = 60, dark = false, serve = {}, init = [], score = false, pointer: device = undefined, videos = undefined, frameTimeout = 30_000, launch = launchBrowser }) {
  const { chrome, cdp, profile } = await launch({ pointer: device });
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', width: Math.round(css.width * scale), height: Math.round(css.height * scale), enableBeginFrameControl: true });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (method, params) => cdp.send(method, params, sessionId);
  await S('Page.enable'); await S('Runtime.enable');
  const metrics = { width: css.width, height: css.height, deviceScaleFactor: scale, mobile: false, scale, dontSetVisibleSize: true };
  await S('Emulation.setDeviceMetricsOverride', metrics);
  await S('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });
  if (Object.keys(serve).length > 0) {
    await S('Fetch.enable', { patterns: Object.keys(serve).map((urlPattern) => ({ urlPattern })) });
    cdp.listeners.add((m) => {
      if (m.method !== 'Fetch.requestPaused' || m.sessionId !== sessionId) return;
      const held = serve[m.params.request.url];
      if (!held) { S('Fetch.continueRequest', { requestId: m.params.requestId }).catch(() => {}); return; }
      const bytes = readFileSync(held.file);
      const asked = Object.entries(m.params.request.headers ?? {}).find(([name]) => name.toLowerCase() === 'range');
      const answer = rangeResponse(asked?.[1], bytes.length);
      S('Fetch.fulfillRequest', {
        requestId: m.params.requestId, responseCode: answer.status,
        responseHeaders: [{ name: 'content-type', value: held.type }, { name: 'access-control-allow-origin', value: '*' }, ...Object.entries(answer.headers).map(([name, value]) => ({ name, value }))],
        body: bytes.subarray(answer.start, answer.end + 1).toString('base64'),
      }).catch(() => {});
    });
  }
  const errors = [];
  cdp.listeners.add((m) => {
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  });

  /* A held video's clip is decoded once, when the page says its element knows its source; a clip that could not be is kept as the error that waits are given. */
  const ready = new Map(), failed = new Map();
  if (videos === 'film') {
    await S('Runtime.addBinding', { name: 'kbFilmDecode' });
    cdp.listeners.add((m) => {
      if (m.method !== 'Runtime.bindingCalled' || m.sessionId !== sessionId || m.params.name !== 'kbFilmDecode') return;
      const { url: src } = JSON.parse(m.params.payload);
      if (failed.has(src)) return;
      /*
       * A clip already decoded is handed to the element that has just learned it (a remount, as Tune It Out's keyed <video> is each time a
       * channel comes back); one still decoding is handed to every element of it when it is done.
       */
      if (ready.has(src)) {
        const clip = ready.get(src);
        if (clip) evaluate(`window.__kbFilm.clip(${JSON.stringify(src)}, ${clip.fps}, ${clip.frames})`).catch((e) => { errors.push(String(e)); });
        return;
      }
      ready.set(src, null);
      Promise.resolve().then(() => decodeClip(src, serve)).then(async (clip) => {
        ready.set(src, clip);
        await evaluate(`window.__kbFilm.clip(${JSON.stringify(src)}, ${clip.fps}, ${clip.frames})`);
      }).catch((e) => { failed.set(src, new Error(`the video ${src} could not be decoded: ${e.message}`)); errors.push(String(failed.get(src))); });
    });
  }

  const sent = (p) => { p.catch((e) => { errors.push(String(e)); }); };
  /*
   * A button, a key or the wheel waits in the renderer for a frame, and whatever is asked of the page meanwhile waits behind it. A frame asks the page
   * things before it is begun (the mark, the videos), so these are held and sent only then, or the frame is never answered. A move does not wait and
   * is sent at once, unless something is already held: then it is held too, so the events arrive in the order they were made.
   */
  const held = [];
  /*
   * The page's clock as an epoch time, in ms (`performance.timeOrigin + performance.now()`), kept from the freeze on: read once as the film starts and
   * moved a frame with each frame. Once the page's time is the film's, every input event is stamped with it as it is sent (CDP's `timestamp`, seconds
   * since the epoch), since an unstamped event is stamped with the wall clock: code that measures a gesture by its events' times (glitter's pickup,
   * engine/ui/shine/flakes.ts) would see moves one frame apart as a quarter second apart on a heavy page, and lift nothing. Before the freeze the
   * page's time is the wall's, and the browser's own stamp is right. Input made before `freeze()` and held into its frames (a key, say) is sent
   * while `pageNow` is still unread and keeps the browser's stamp too: it lands before the film's first frame, where no gesture is measured.
   */
  let pageNow = null;
  const input = (method, params, waits = true) => {
    const send = () => sent(S(method, pageNow === null ? params : { ...params, timestamp: pageNow / 1000 }));
    if (waits || held.length > 0) held.push(send); else send();
  };
  const dt = 1000 / fps;
  /*
   * The frame clock, in ms of the machine's uptime, which is what the browser's own frame times are in: a frame time from long before
   * the browser's last one is not taken (the page's frame clock never runs backward), and the page's frame time then stands still.
   */
  const base = uptime() * 1000 + 5_000, wall = Date.now();
  let ticks = base;
  let virtual = false;
  let number = 0;          // the frames asked for since the page's time became the film's
  let last = null;         // the last picture, kept for a frame with no damage
  let pointer = { x: -100, y: -100, down: false };

  /**
   * The film's videos are brought to this frame, and their pictures handed to the page, before it is drawn: a picture handed over after the
   * draw would be shown a frame late, and a requestVideoFrameCallback, which runs inside the draw, would be given the frame before. After the
   * freeze a video that is playing and not decoded yet is waited for on the wall clock, since the film's own time does not move.
   */
  async function stepVideos() {
    const since = Date.now();
    for (;;) {
      const s = await evaluate(`window.__kbFilm ? window.__kbFilm.step(${virtual}) : null`);
      if (!s) return;
      if (s.waiting.length === 0) {
        for (const { id, url: src, index } of s.need) {
          const png = readFileSync(join(ready.get(src).dir, `${String(index).padStart(6, '0')}.png`));
          await evaluate(`window.__kbFilm.put(${id}, ${index}, ${JSON.stringify(png.toString('base64'))})`);
        }
        return;
      }
      for (const src of s.waiting) if (failed.has(src)) throw failed.get(src);
      if (Date.now() - since > 120_000) throw new Error(`the video ${s.waiting[0]} was not decoded in 120 s`);
      await sleep(50);
    }
  }

  /** `expired`, or a throw after `frameTimeout` ms on the wall: under the frame's time policy a fetch that never answers stops the page's time for good. */
  async function budget(expired) {
    let timer;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`frame ${number}: the page's time did not move on in ${frameTimeout / 1000} s of wall clock: a network fetch may be pending`)), frameTimeout); });
    try { await Promise.race([expired, late]); } finally { clearTimeout(timer); }
  }

  /** One frame: a frame's worth of the page's time, then the draw; with `shoot`, the picture too. */
  async function frame(shoot) {
    if (virtual) {
      number++;
      const done = cdp.once('Emulation.virtualTimeBudgetExpired', sessionId);
      /*
       * Not 'advance': under it, a frame in which the page starts a load (a fetch, a picture) runs up to 10 ms past its budget, and the overshoots
       * add up, so the page's time runs ahead of the film's and a take's last sounds are stamped past its end. Under this policy each frame moves it
       * by exactly dt.
       */
      await S('Emulation.setVirtualTimePolicy', { policy: 'pauseIfNetworkFetchesPending', budget: dt });
      await budget(done);
      if (pageNow !== null) pageNow += dt;
    }
    /* Before the film starts the frame clock keeps the wall clock's pace, so it is never behind a frame time the browser has taken. */
    ticks = virtual ? ticks + dt : Math.max(ticks + dt, base + (Date.now() - wall));
    /*
     * A frame asked for with its picture, of a page on which nothing has changed since the last, is never answered once the page's time is
     * the film's: the browser has nothing to draw and waits for something. So each filmed frame changes one thing nobody can see, a
     * corner mark two px square whose tint moves between two values a thousandth apart.
     */
    if (shoot && virtual) {
      await S('Runtime.evaluate', { expression: `(() => { let m = document.getElementById('kb-hype-mark'); if (!m) { m = document.createElement('div'); m.id = 'kb-hype-mark'; Object.assign(m.style, { position: 'fixed', right: '0', bottom: '0', width: '2px', height: '2px', pointerEvents: 'none', zIndex: '2147483646' }); document.documentElement.append(m); } m.style.background = m.dataset.on ? 'rgba(0,0,0,0.004)' : 'rgba(0,0,0,0.008)'; if (m.dataset.on) delete m.dataset.on; else m.dataset.on = '1'; })()` });
    }
    if (videos === 'film') await stepVideos();
    for (const send of held.splice(0)) send();
    /*
     * A frame nobody films before the film starts (the loading and settling frames) asks for no display update. With the haze's WebGL canvases on the software
     * renderer, the Hot Debate look's display update of such a frame was never acknowledged, and beginFrame never answered (#2218: it needs the smoke's canvases,
     * and stops with them gone or WebGL off; why Chromium never acknowledges it was not found). Nothing is read from such a frame, and the page's own frame still runs.
     */
    const r = await S('HeadlessExperimental.beginFrame', { frameTimeTicks: ticks, interval: dt, noDisplayUpdates: !shoot && !virtual, ...(shoot ? { screenshot: { format: 'jpeg', quality: 96 } } : {}) });
    if (shoot && r.screenshotData) last = Buffer.from(r.screenshotData, 'base64');
    return last;
  }

  const evaluate = async (expression) => {
    const r = await S('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };

  /** Draw frames on the wall clock (the page's time is real) until `expression` is true: for loading, before the film starts. */
  async function until(expression, { timeout = 60_000, label = expression } = {}) {
    const end = Date.now() + timeout;
    let ok = false;
    const poll = (async () => { while (!ok && Date.now() < end) { try { ok = Boolean(await evaluate(expression)); } catch { /* not yet */ } if (!ok) await sleep(100); } })();
    while (!ok && Date.now() < end) { await frame(false); await sleep(12); }
    await poll;
    if (!ok) throw new Error(`the page never came to: ${label}\n${errors.join('\n')}`);
  }

  await loadPage(S, url, [...(scale === 1 ? [] : [wheelScript(scale), selectScript]), ...pageScripts(init, score, videos === 'film')]);

  return {
    fps, dt, css, scale, errors, evaluate, until, frame,
    /** The browser's own profile folder, removed by `close()`. */
    get profile() { return profile; },
    ...(score ? {
      /** The page's score so far (tools/deck/score.mjs): `{ zero, events, faults, buffers, bytes, media }`. FAILS (throws) when the score has any fault: see `checkScore`. */
      score: async () => checkScore(await evaluate('window.__deckScore()')),
      /** Sets the score's zero to the page's `performance.now() / 1000` now; call it after `freeze()`, on the film's first frame. */
      markScore: async () => { await evaluate('window.__deckScore.mark()'); },
    } : {}),
    /** From here the page's time is the film's: it moves only when a frame is asked for. */
    async freeze() {
      /*
       * The browser needs the page's time to put up a video's first picture. With the clock stopped before it has, a frame asked for is
       * never answered, or the page runs no animation frame (#2279), so the clock runs until each loaded video has shown one.
       */
      if (videos === 'film') await until('window.__kbFilm.unshown() === 0', { label: 'the first picture of each loaded video' });
      await S('Emulation.setVirtualTimePolicy', { policy: 'pause' });
      virtual = true;
      /*
       * One clock: the time a frame is drawn at (what requestAnimationFrame hands its callback) must move with the page's
       * `performance.now()`, since code stamps a thing with one and ages it by the other (Whoops!'s suds: born at `performance.now()`,
       * aged by the frame's time). When the two ran apart (the frame clock stood still while the page's ran) the suds never aged, and
       * were never drawn. So the gap between them is measured over a few frames and must hold still, and be small: a couple of frames'
       * worth is a thing born a moment early, and no more.
       */
      const gap = async () => {
        /* Frames until the callback has run: a frame asked for before the page has heard the request runs no callback, and the answer would never come. */
        let got;
        const asked = evaluate('new Promise((r) => { requestAnimationFrame((t) => r(performance.now() - t)); })').then((v) => { got = v; });
        /* Marked handled: if this throws first, the browser's closing rejects it, and that would be reported in place of the real error. */
        asked.catch(() => {});
        for (let i = 0; got === undefined && i < 600; i++) { await frame(false); if (got === undefined) await sleep(4); }
        if (got === undefined) throw new Error('the page ran no animation frame in 600 frames');
        await asked;
        return got;
      };
      /* A frame clock still behind the browser's is stepped ahead, further each try, until the page's frame time moves with it. */
      let first = 0, left = 0;
      for (let ahead = 0, tries = 0; ; ahead = ahead === 0 ? 1_000 : ahead * 4, tries++) {
        ticks += ahead;
        for (let i = 0; i < 4; i++) await frame(false);
        first = await gap();
        for (let i = 0; i < 4; i++) await frame(false);
        left = await gap();
        if (Math.abs(left - first) <= 1) break;
        if (tries === 8) throw new Error(`the frame's clock and the page's do not run together: ${first.toFixed(1)}ms apart, then ${left.toFixed(1)}ms`);
      }
      /*
       * They run together; now they are set to the same time. Neither clock goes backward, so the one behind is brought up: the frame
       * clock by a step ahead, the page's by a stretch of its own time with no frame drawn in it.
       */
      if (left > 0) ticks += left;
      else if (left < 0) {
        const done = cdp.once('Emulation.virtualTimeBudgetExpired', sessionId);
        await S('Emulation.setVirtualTimePolicy', { policy: 'advance', budget: -left });
        await done;
      }
      for (let i = 0; i < 4; i++) await frame(false);
      left = await gap();
      if (Math.abs(left) > dt) throw new Error(`the frame's clock and the page's are ${left.toFixed(1)}ms apart after being set together`);
      pageNow = await evaluate('performance.timeOrigin + performance.now()');
      return left;
    },
    /** A drawn arrow that follows the pointer (the page's CSP takes no style sheet, so it is styled through the CSSOM). */
    async drawPointer() {
      await evaluate(`(() => {
        const a = document.createElement('div');
        a.id = 'kb-hype-pointer';
        Object.assign(a.style, { position: 'fixed', left: '0', top: '0', width: '22px', height: '32px', zIndex: '2147483647', pointerEvents: 'none', transform: 'translate(-100px,-100px)', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.55))' });
        const edge = document.createElement('div'), fill = document.createElement('div');
        const shape = 'polygon(0 0, 0 78%, 22% 60%, 40% 100%, 55% 93%, 38% 55%, 68% 55%)';
        Object.assign(edge.style, { position: 'absolute', inset: '0', background: '#fff', clipPath: shape });
        Object.assign(fill.style, { position: 'absolute', inset: '0', background: '#111', clipPath: shape, transform: 'scale(.78)', transformOrigin: '12% 30%' });
        a.append(edge, fill);
        document.documentElement.append(a);
        /* A drag that an element has captured sends pointer moves and no mouse moves, and a card that draws a tool of its own in the hand (Whoops!'s sponge) shows it while the button is down: the arrow follows both kinds of move and steps aside for the press. */
        const follow = (e) => { a.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; };
        for (const type of ['mousemove', 'pointermove']) addEventListener(type, follow, { capture: true, passive: true });
        addEventListener('pointerdown', () => { a.style.opacity = '0'; }, { capture: true, passive: true });
        for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { a.style.opacity = '1'; }, { capture: true, passive: true });
      })()`);
    },
    /**
     * The next frames show only the part of the view around (`x`, `y`), in the page's CSS px, `zoom` times its size, filling the picture; null is the whole view
     * again. The page is drawn again at that size, so words stay sharp, and nothing on it moves: its size, its ratio, its scroll and the pointer's coordinates are
     * as they were. A part past the view's edge stops at the edge. Returns the look as framed. Ask again on every frame of a move, and after a scroll: the
     * place is kept from the document's top, not the view's.
     */
    async look(at) {
      if (at === null) { await S('Emulation.setDeviceMetricsOverride', metrics); return null; }
      const { zoom } = at;
      if (!(zoom >= 1)) throw new Error(`a look's zoom is 1 or more, not ${zoom}`);
      const width = css.width / zoom, height = css.height / zoom;
      const x = Math.max(0, Math.min(css.width - width, at.x - width / 2)), y = Math.max(0, Math.min(css.height - height, at.y - height / 2));
      /* The part is given in the window's px from the document's top, but the browser adds the scroll in the page's own: so the place is scaled and the scroll is not. */
      const down = await evaluate('scrollY'), across = await evaluate('scrollX');
      await S('Emulation.setDeviceMetricsOverride', { ...metrics, viewport: { x: x * scale + across, y: y * scale + down, width, height, scale: zoom / scale } });
      return { x: x + width / 2, y: y + height / 2, zoom };
    },
    /* Input is delivered with a frame, so its answer comes only once the next frame is asked for: none of these waits for it. */
    async move(x, y) {
      pointer = { ...pointer, x, y };
      input('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x * scale, y: y * scale, button: pointer.down ? 'left' : 'none', buttons: pointer.down ? 1 : 0, pointerType: 'mouse' }, false);
    },
    /** A turn of the wheel at the pointer: `dy` px down the page (up when it is less than 0). */
    async wheel(dy) {
      input('Input.dispatchMouseEvent', { type: 'mouseWheel', x: pointer.x * scale, y: pointer.y * scale, deltaX: 0, deltaY: dy, button: 'none', buttons: 0, pointerType: 'mouse' });
    },
    /** One key pressed and released on the focused field, as a keyboard makes it (keydown, input, keyup); a shot spaces the keys of a text over its frames itself. */
    key(char) {
      const NAMED = { Enter: { code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }, ArrowDown: { code: 'ArrowDown', windowsVirtualKeyCode: 40 }, ArrowUp: { code: 'ArrowUp', windowsVirtualKeyCode: 38 }, Escape: { code: 'Escape', windowsVirtualKeyCode: 27 } };
      const named = NAMED[char];
      const down = named ? { key: char, ...named } : { key: char, text: char };
      input('Input.dispatchKeyEvent', { type: named && !named.text ? 'rawKeyDown' : 'keyDown', ...down });
      input('Input.dispatchKeyEvent', { type: 'keyUp', key: down.key, ...(named ? { code: named.code, windowsVirtualKeyCode: named.windowsVirtualKeyCode } : {}) });
    },
    async press() {
      pointer.down = true;
      input('Input.dispatchMouseEvent', { type: 'mousePressed', x: pointer.x * scale, y: pointer.y * scale, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
    },
    async release() {
      pointer.down = false;
      input('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pointer.x * scale, y: pointer.y * scale, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse' });
    },
    /** Closes the browser, waits for it to be gone and removes its profile folder. */
    async close() {
      const gone = new Promise((resolve) => { if (chrome.exitCode !== null || chrome.signalCode !== null) resolve(); else chrome.once('exit', resolve); });
      try { await cdp.send('Browser.close'); } catch { /* gone */ }
      chrome.kill();
      await gone;
      rmSync(profile, { recursive: true, force: true });
    },
  };
}

/** An ffmpeg that takes the frames on its stdin and writes the film: H.264, scaled to `out` with Lanczos (a film at the frames' own size is not scaled in effect). */
export function openFilm({ path, fps, out = { width: 1920, height: 1080 }, preset = 'slow' }) {
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-',
    '-vf', `scale=${out.width}:${out.height}:flags=lanczos`, '-c:v', 'libx264', '-preset', preset, '-crf', '14', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((resolve, reject) => { ff.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg left with ${c}`)))); });
  return {
    write: (jpeg) => new Promise((r) => { if (ff.stdin.write(jpeg)) r(); else ff.stdin.once('drain', r); }),
    end: async () => { ff.stdin.end(); await done; },
  };
}
