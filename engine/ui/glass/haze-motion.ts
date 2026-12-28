/**
 * The haze's loop on the page (docs/plans/2026-12-10-haze-motion-design.md; the plan's Task 4; its sources, docs/plans/2026-12-11-haze-vp9-design.md 2.1): whether it can play here, when it loads, and the one video
 * every canvas draws from. It holds no pixels and draws nothing; the draw is glass/motion-gl.ts's, which subscribes here.
 *
 * Whether it can play (2.3). The field supplies `motion` (`GlassTheme.smoke.field.motion`), and the Smoke preference is `full` or `low`. A WebGL context can
 * be made with `failIfMajorPerformanceCaveat`, and what it is is not a software renderer: headless SwiftShader passes the caveat flag (measured in the
 * prototype), so the unmasked renderer's name is read too. MediaCapabilities, asked about each of the loop's `sources` in order at the loop's size and rate and the file's own bitrate, says the first one it names
 * is `supported`, `smooth` and `powerEfficient`, and that source is the one played; a question that is rejected or throws is a no for that source. The engine names no codec: each
 * source brings its own, and the order is the instance's.
 * Reduced motion is off: the root's `data-kb-motion` mark where the player has set one, else the device's setting, as light.ts reads it. Any no is the
 * still haze, which this module does not touch; it says `still` and the window draws the masks.
 *
 * When it loads (2.5). The page asks (`request`) when its first window is up; the check and the fetch wait for the first idle callback (a timeout where
 * there is none), so the still haze shows first and the forum's first rows do not compete with the video. At Smoke `off` nothing is checked and nothing is
 * fetched. Once the video has failed (an error, or no first frame in `FIRST_FRAME_MS`), it is `failed` and not tried again, with another source or not, until the next load of the page.
 *
 * One video (2.1). A single element, muted, looping, inline, never in the document, shared by every canvas, narrow or wide by the field's narrow query. A
 * canvas `subscribe`s with the layer it is drawn in (`PAGE_LAYER` for the page's own, `CHROME_LAYER` for every other) and is told each frame's index as the
 * video presents it: by requestVideoFrameCallback, or where the browser has none by an animation-frame loop that tells only a changed frame.
 *
 * What is held (2.6, glass/smoke-hold.ts, as the owner's answer to #1528 amended it). A subscriber whose layer is held is told it is held (`onHold`) and no frames, and
 * hides itself: no visible canvas holds a frozen frame. A modal hold holds the page's layer alone; a full hold holds every layer. When the hold is let go it is told so
 * and then the frame the video stands at, and fades in. The video plays only while the document is shown, no full hold stands, and a subscriber that is not held is
 * mounted; it pauses otherwise and carries on from where it stood.
 *
 * A story's switch (docs/plans/2026-12-21-effects-deck-design.md, 2, "The haze's switch"). `allowSoftwareMotion` lets a software renderer play the loop, as Steel
 * Chair's `allowSoftware` does for its solids; nothing in the app calls it, only the Effects Deck's story and this module's own tests.
 */
import type { FieldMotion, FieldMotionSource } from '../types.ts';
import { NARROW_QUERY } from './field.ts';
import { isFullyHeld, isLayerHeld, onHoldsChange } from './smoke-hold.ts';

export type SmokeLevel = 'full' | 'low' | 'off';

/** Where the loop stands: `still` (not asked, not allowed, or let go), `loading`, `ready` (a frame is decoded), `failed` (until the next load). */
export type HazeMotionStatus = 'still' | 'loading' | 'ready' | 'failed';

/** How long the video has to show its first frame, from the moment it is asked for. */
export const FIRST_FRAME_MS = 15000;

/** The loop in the field's two sizes; the narrow one is optional. */
export interface HazeMotionSource { readonly wide: FieldMotion; readonly narrow?: FieldMotion }

/** What this module uses of an HTMLVideoElement. */
export interface VideoLike {
  muted: boolean; loop: boolean; playsInline: boolean; preload: string; src: string; currentTime: number; readonly paused: boolean; readonly readyState: number;
  play(): Promise<void> | void;
  pause(): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  requestVideoFrameCallback?(cb: () => void): number;
  cancelVideoFrameCallback?(id: number): void;
}

/** The browser, as this module reads it, so a test can stand in for each part. */
export interface HazeMotionEnv {
  hidden(): boolean;
  onVisibility(cb: () => void): () => void;
  /** The root's `data-kb-motion` mark, if the player has set one. */
  motionMark(): string | null;
  matches(query: string): boolean;
  decodingInfo: ((config: unknown) => Promise<{ supported: boolean; smooth: boolean; powerEfficient: boolean }>) | null;
  /** A context made with `failIfMajorPerformanceCaveat: true` and let go again, or null; `renderer` is the unmasked renderer's name where it can be read. */
  webgl(): { renderer: string | null } | null;
  idle(cb: () => void): void;
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  raf(cb: () => void): unknown;
  caf(id: unknown): void;
  createVideo(): VideoLike;
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|lavapipe/i;

/** Whether a GL renderer's name is a software one. A name that cannot be read (null) is not: the caveat flag has already been passed. */
export function isSoftwareRenderer(name: string | null): boolean {
  return name !== null && SOFTWARE.test(name);
}

let softwareMotion = false;
/**
 * A story's switch: a software renderer may play the haze, and the first source the decoder calls `supported` is taken, whatever it says of `smooth` and
 * `powerEfficient`. No WebGL, no MediaCapabilities and reduced motion still end still. Nothing in the app calls this: only the Effects Deck's story and the
 * engine's own tests. A controller that holds a loop asks again when the switch has changed, as it does when the loop changes.
 */
export function allowSoftwareMotion(on: boolean): void { softwareMotion = on; }
/** Whether a story has let a software renderer play the haze now. */
export function softwareMotionAllowed(): boolean { return softwareMotion; }

/** The frame a video's time stands at, in a loop of `frames`. */
export const frameAt = (time: number, motion: FieldMotion): number => {
  const frames = Math.max(1, Math.round(motion.seconds * motion.fps));
  return Math.floor(time * motion.fps + 1e-6) % frames;
};

interface Subscriber { readonly layer: string; readonly onFrame: (frame: number) => void; readonly onHold: ((held: boolean) => void) | undefined; held: boolean }

export interface HazeMotion {
  /** Asks for the loop for this field's `motion` at this Smoke level. Idempotent; a `still` answer is final until it is asked again with something else. */
  request(motion: HazeMotionSource | undefined, level: SmokeLevel): void;
  status(): HazeMotionStatus;
  /** Calls `listener` at each change of `status`; returns the way to stop. */
  onStatus(listener: () => void): () => void;
  /** The one video, once it is `ready`; null otherwise. */
  video(): VideoLike | null;
  /** The loop in use (wide or narrow), once it is `ready`. */
  motion(): FieldMotion | null;
  /**
   * Tells `onFrame` the frame index each time the video presents one, unless `layer` is held; returns the way to stop. `onHold`, where given, is told when the canvas
   * becomes held (at once, if it is held when it subscribes) and when it is let go, which is just before it is told the frame the video stands at.
   */
  subscribe(layer: string, onFrame: (frame: number) => void, onHold?: (held: boolean) => void): () => void;
  /** Lets go of the video and of the page's holds and visibility, for good: a controller made for a test, or a page torn down. */
  dispose(): void;
}

export function createHazeMotion(env: HazeMotionEnv): HazeMotion {
  let status: HazeMotionStatus = 'still';
  let chosen: FieldMotion | null = null;
  /** What `chosen` was asked for: the loop, whether motion was reduced and a story's software switch, so a change of the loop, of reduced motion or of the switch starts the check again (a change of level alone does not). */
  let chosenKey: string | null = null;
  let video: VideoLike | null = null;
  let token = 0;
  let stall: unknown = null;
  let pump: { cancel(): void } | null = null;
  let lastFrame = -1;
  let disposed = false;
  /** The loop and level the last check said no to; asked again with the same, the answer stands and nothing is made again. */
  let stillFor: string | null = null;
  const subs = new Set<Subscriber>();
  const watchers = new Set<() => void>();
  const stops: (() => void)[] = [];

  const set = (s: HazeMotionStatus) => { if (status === s) return; status = s; for (const w of [...watchers]) w(); };

  const reduced = (): boolean => {
    const mark = env.motionMark();
    if (mark === 'reduce') return true;
    if (mark === 'full') return false;
    return env.matches('(prefers-reduced-motion: reduce)');
  };

  /** The first of the loop's sources the device decodes well, or null: reduced motion, no capable WebGL, no MediaCapabilities, or no source that is supported, smooth and power efficient (a story's switch lets a software renderer through and asks only `supported`). */
  async function chooseSource(m: FieldMotion, stale: () => boolean): Promise<FieldMotionSource | null> {
    if (reduced()) return null;
    let gl: { renderer: string | null } | null;
    try { gl = env.webgl(); } catch { return null; }
    if (!gl || (!softwareMotion && isSoftwareRenderer(gl.renderer))) return null;
    const ask = env.decodingInfo;
    if (!ask) return null;
    for (const source of m.sources) {
      if (stale()) return null;
      try {
        const info = await ask({
          type: 'file',
          video: { contentType: `video/webm; codecs="${source.codec}"`, width: m.width, height: m.height, framerate: m.fps, bitrate: source.bitrate },
        });
        if (info.supported && (softwareMotion || (info.smooth && info.powerEfficient))) return source;
      } catch { /* a question that is not answered is a no for this source */ }
    }
    return null;
  }

  /** `play()` may answer with a promise that rejects (an interruption by `pause()`); nobody waits on it. */
  const playVideo = (v: VideoLike) => { try { void Promise.resolve(v.play()).catch(() => {}); } catch { /* a play that throws is a video that does not play */ } };

  const eligible = () => [...subs].filter((s) => !s.held);

  /** The video plays while shown, not fully held, and an unheld canvas is there to draw it. */
  function sync() {
    if (!video || status !== 'ready') return;
    const play = !env.hidden() && !isFullyHeld() && eligible().length > 0;
    if (play && video.paused) { playVideo(video); startPump(); }
    else if (!play && !video.paused) { video.pause(); stopPump(); }
    else if (play) startPump();
  }

  function announce(only?: Subscriber) {
    if (!video || !chosen) return;
    const frame = frameAt(video.currentTime, chosen);
    lastFrame = frame;
    for (const s of only ? [only] : [...subs]) if (subs.has(s) && !s.held) s.onFrame(frame);
  }

  function startPump() {
    if (pump || !video || !chosen) return;
    const v = video;
    if (v.requestVideoFrameCallback) {
      let id: number | null = null;
      let live = true;
      /* A frame callback already running when the pump is stopped (an onFrame that let go of the last canvas) must not arm another. */
      const again = () => { id = v.requestVideoFrameCallback!(() => { id = null; if (!live) return; announce(); if (live) again(); }); };
      again();
      pump = { cancel: () => { live = false; if (id !== null) v.cancelVideoFrameCallback?.(id); } };
    } else {
      let id: unknown;
      const tick = () => {
        id = env.raf(tick);
        const frame = frameAt(v.currentTime, chosen!);
        if (frame !== lastFrame) announce();
      };
      id = env.raf(tick);
      pump = { cancel: () => env.caf(id) };
    }
  }
  function stopPump() { pump?.cancel(); pump = null; }

  /** Marks each subscriber held or not as the holds stand; one that is let go is told the frame the video is at. */
  function refresh() {
    for (const s of subs) {
      const held = isLayerHeld(s.layer);
      const changed = s.held !== held;
      const freed = changed && !held;
      s.held = held;
      if (changed) s.onHold?.(held);
      if (freed && status === 'ready') announce(s);
    }
    sync();
  }

  function teardown() {
    token++;
    if (stall !== null) { env.clearTimeout(stall); stall = null; }
    stopPump();
    for (const f of stops.splice(0)) f();
    if (video) { video.pause(); video.src = ''; video = null; }
    chosen = null;
    chosenKey = null;
    lastFrame = -1;
  }

  function fail() {
    teardown();
    set('failed');
  }

  async function load(m: FieldMotion, mine: number, key: string) {
    const source = await chooseSource(m, () => mine !== token);
    if (!source || mine !== token) { if (mine === token) { chosen = null; chosenKey = null; stillFor = key; set('still'); } return; }
    let v: VideoLike;
    try { v = env.createVideo(); } catch { fail(); return; }
    video = v;
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
    const onFirst = () => {
      if (mine !== token) return;
      if (stall !== null) { env.clearTimeout(stall); stall = null; }
      set('ready');
      refresh();
      announce();
    };
    const onError = () => { if (mine === token) fail(); };
    v.addEventListener('loadeddata', onFirst);
    v.addEventListener('error', onError);
    stops.push(() => { v.removeEventListener('loadeddata', onFirst); v.removeEventListener('error', onError); });
    stall = env.setTimeout(() => { stall = null; if (mine === token && status !== 'ready') fail(); }, FIRST_FRAME_MS);
    set('loading');
    v.src = source.src;
    if (v.readyState >= 2) onFirst();
  }

  const stopHolds = onHoldsChange(refresh);
  const stopVisibility = env.onVisibility(sync);

  return {
    request(motion, level) {
      if (status === 'failed' || disposed) return;
      const m = level === 'off' || !motion ? null : (env.matches(NARROW_QUERY) ? motion.narrow : motion.wide) ?? null;
      if (!m) {
        stillFor = null;
        if (status !== 'still' || chosen) { teardown(); set('still'); }
        return;
      }
      /* The keys read the first source's `src`; an empty list is outside the type ("at least one") and resolves to still whatever key it gets. */
      const key = `${m.sources[0]?.src}|${level}|${reduced() ? 'reduced' : 'moving'}|${softwareMotion ? 'soft' : 'hard'}`;
      if (stillFor === key) return;
      stillFor = null;
      const playKey = `${m.sources[0]?.src}|${reduced() ? 'reduced' : 'moving'}|${softwareMotion ? 'soft' : 'hard'}`;
      if (chosen && chosenKey === playKey) return;
      if (chosen || video) { teardown(); set('still'); }
      chosen = m;
      chosenKey = playKey;
      const mine = ++token;
      env.idle(() => { if (mine === token) load(m, mine, key).catch(() => { if (mine === token) fail(); }); });
    },
    status: () => status,
    onStatus(listener) { watchers.add(listener); return () => { watchers.delete(listener); }; },
    video: () => (status === 'ready' ? video : null),
    motion: () => (status === 'ready' ? chosen : null),
    dispose() { disposed = true; teardown(); set('still'); subs.clear(); stopHolds(); stopVisibility(); },
    subscribe(layer, onFrame, onHold) {
      const s: Subscriber = { layer, onFrame, onHold, held: isLayerHeld(layer) };
      subs.add(s);
      if (s.held) onHold?.(true);
      if (status === 'ready' && !s.held) announce(s);
      sync();
      return () => { subs.delete(s); sync(); };
    },
  };
}

/** The longest a page that is never idle waits before the loop is checked and fetched anyway. */
export const IDLE_TIMEOUT_MS = 2000;

/** The browser's own parts for `createHazeMotion`. */
export function browserEnv(win: Window & typeof globalThis = window): HazeMotionEnv {
  return {
    hidden: () => win.document.hidden,
    onVisibility: (cb) => { win.document.addEventListener('visibilitychange', cb); return () => win.document.removeEventListener('visibilitychange', cb); },
    motionMark: () => win.document.documentElement.getAttribute('data-kb-motion'),
    matches: (q) => win.matchMedia?.(q).matches ?? false,
    decodingInfo: win.navigator.mediaCapabilities ? (config) => win.navigator.mediaCapabilities.decodingInfo(config as MediaDecodingConfiguration) : null,
    webgl: () => {
      const canvas = win.document.createElement('canvas');
      const gl = (canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true }) ?? canvas.getContext('webgl', { failIfMajorPerformanceCaveat: true })) as WebGLRenderingContext | null;
      if (!gl) return null;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : null;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return { renderer };
    },
    idle: (cb) => { if (typeof win.requestIdleCallback === 'function') win.requestIdleCallback(() => cb(), { timeout: IDLE_TIMEOUT_MS }); else win.setTimeout(cb, 200); },
    setTimeout: (cb, ms) => win.setTimeout(cb, ms),
    clearTimeout: (id) => win.clearTimeout(id as number),
    raf: (cb) => win.requestAnimationFrame(cb),
    caf: (id) => win.cancelAnimationFrame(id as number),
    createVideo: () => win.document.createElement('video') as unknown as VideoLike,
  };
}

let page: HazeMotion | null = null;
/** The page's one loop, made on first use in a browser. */
export function hazeMotion(): HazeMotion {
  return (page ??= createHazeMotion(browserEnv()));
}
