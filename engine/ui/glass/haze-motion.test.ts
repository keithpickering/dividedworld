/**
 * The haze's loop on the page (the haze in motion plan, Task 4): whether it can play, when it loads, and the one video every canvas shares. The stand-ins
 * are the browser's: a video that plays and announces frames, MediaCapabilities, a WebGL probe, the idle callback and the clock. What the pixels look like is
 * e2e/haze-motion.spec.ts's. Nothing is announced to a canvas that is held (glass/smoke-hold.ts), while the document is hidden, or while no canvas that is
 * not held is subscribed; the video pauses for each of those and resumes from where it stood.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test as it } from 'node:test';
import type { FieldMotion } from '../types.ts';
import { allowSoftwareMotion, browserEnv, createHazeMotion, hazeMotion, IDLE_TIMEOUT_MS, isSoftwareRenderer, softwareMotionAllowed, type HazeMotionEnv, type VideoLike } from './haze-motion.ts';
import { CHROME_LAYER, holdSmoke, PAGE_LAYER } from './smoke-hold.ts';

const wide: FieldMotion = { sources: [{ src: '/wide.webm', codec: 'av01.0.08M.08', bitrate: 123456 }], seconds: 24, fps: 24, width: 1080, height: 1500, view: { width: 1440, height: 900 }, layers: [] };
const narrow: FieldMotion = { ...wide, sources: [{ src: '/narrow.webm', codec: 'av01.0.04M.08', bitrate: 65432 }], width: 480, height: 800 };

interface VideoOpts { playRejects: boolean; keepListeners: boolean; ignoreCancel: boolean; srcThrowsOnce: boolean; readyOnSrc: number | null }

class FakeVideo implements VideoLike {
  muted = false; loop = false; playsInline = false; preload = ''; currentTime = 0; paused = true; readyState = 0;
  plays = 0; pauses = 0;
  /** The ids `cancelVideoFrameCallback` was given, in order. */
  cancelled: unknown[] = [];
  readonly opts: VideoOpts;
  private source = '';
  constructor(opts: VideoOpts) { this.opts = opts; }
  /** A video that holds its source: a cached one is ready the moment it has it (`readyOnSrc`), and one can refuse it once (`srcThrowsOnce`). */
  get src() { return this.source; }
  set src(v: string) {
    if (v !== '' && this.opts.srcThrowsOnce) { this.opts.srcThrowsOnce = false; throw new Error('src'); }
    this.source = v;
    if (v !== '' && this.opts.readyOnSrc !== null) this.readyState = this.opts.readyOnSrc;
  }
  private listeners = new Map<string, Set<() => void>>();
  private frameCallbacks: (() => void)[] = [];
  addEventListener(t: string, f: () => void) { (this.listeners.get(t) ?? this.listeners.set(t, new Set()).get(t)!).add(f); }
  removeEventListener(t: string, f: () => void) { if (!this.opts.keepListeners) this.listeners.get(t)?.delete(f); }
  /** How many listeners are on an event. */
  listenerCount(t: string) { return this.listeners.get(t)?.size ?? 0; }
  /** How many frame callbacks are waiting for the browser. */
  get pending() { return this.frameCallbacks.length; }
  play() { this.paused = false; this.plays++; return this.opts.playRejects ? Promise.reject(new Error('AbortError')) : Promise.resolve(); }
  pause() { this.paused = true; this.pauses++; }
  requestVideoFrameCallback(cb: () => void) { this.frameCallbacks.push(cb); return this.frameCallbacks.length; }
  cancelVideoFrameCallback(id?: unknown) { this.cancelled.push(id); if (!this.opts.ignoreCancel) this.frameCallbacks = []; }
  emit(t: string) { for (const f of [...(this.listeners.get(t) ?? [])]) f(); }
  /** The first frame is decoded. */
  decode() { this.readyState = 2; this.emit('loadeddata'); }
  /** A frame is presented at `t` seconds. */
  present(t: number) { this.currentTime = t; const cbs = this.frameCallbacks; this.frameCallbacks = []; for (const cb of cbs) cb(); }
}

interface Rig { env: HazeMotionEnv; videos: FakeVideo[]; idle: (() => void)[]; timers: Map<number, () => void>; cleared: unknown[]; set: VideoOpts & { hidden: boolean; mark: string | null; reduce: boolean; narrow: boolean; renderer: string | null; gl: boolean; glThrows: boolean; glCalls: number; createThrows: boolean; caps: { supported: boolean; smooth: boolean; powerEfficient: boolean } | 'throws'; hold: Promise<void> | null; visibility: (() => void)[] }; asked: unknown[] }

function rig(): Rig {
  const videos: FakeVideo[] = [];
  const idle: (() => void)[] = [];
  const timers = new Map<number, () => void>();
  const cleared: unknown[] = [];
  let next = 1;
  const asked: unknown[] = [];
  const set: Rig['set'] = { hidden: false, mark: null, reduce: false, narrow: false, renderer: 'ANGLE (NVIDIA GeForce)', gl: true, glThrows: false, glCalls: 0, createThrows: false, playRejects: false, keepListeners: false, ignoreCancel: false, srcThrowsOnce: false, readyOnSrc: null, caps: { supported: true, smooth: true, powerEfficient: true }, hold: null, visibility: [] };
  const env: HazeMotionEnv = {
    hidden: () => set.hidden,
    onVisibility: (cb) => { set.visibility.push(cb); return () => { set.visibility.splice(set.visibility.indexOf(cb), 1); }; },
    motionMark: () => set.mark,
    matches: (q) => (q.includes('prefers-reduced-motion') ? set.reduce : q === '(max-width: 599.98px)' ? set.narrow : false),
    decodingInfo: async (config) => { asked.push(config); if (set.hold) await set.hold; if (set.caps === 'throws') throw new Error('no'); return set.caps; },
    webgl: () => { set.glCalls++; if (set.glThrows) throw new Error('getContext'); return set.gl ? { renderer: set.renderer } : null; },
    idle: (cb) => { idle.push(cb); },
    setTimeout: (cb) => { const id = next++; timers.set(id, cb); return id; },
    clearTimeout: (id) => { cleared.push(id); timers.delete(id as number); },
    raf: (cb) => { const id = next++; timers.set(id, cb); return id; },
    caf: (id) => { timers.delete(id as number); },
    createVideo: () => { if (set.createThrows) throw new Error('no video'); const v = new FakeVideo(set); videos.push(v); return v; },
  };
  return { env, videos, idle, timers, cleared, set, asked };
}

const settle = () => new Promise<void>((r) => setImmediate(r));
async function runIdle(r: Rig) { for (const cb of r.idle.splice(0)) cb(); await settle(); await settle(); }
const motion = { wide, narrow };
const releases: (() => void)[] = [];
const hold = (h?: Parameters<typeof holdSmoke>[0]) => { const f = holdSmoke(h); releases.push(f); return f; };
const made: { dispose(): void }[] = [];
afterEach(() => { for (const f of releases.splice(0)) f(); for (const h of made.splice(0)) h.dispose(); });

const make = (r: Rig) => { const h = createHazeMotion(r.env); made.push(h); return h; };

/** Brings a controller to a playing video: requested, idle, decoded. */
async function playing(r: Rig, level: 'full' | 'low' = 'full') {
  const hz = make(r);
  hz.request(motion, level);
  await runIdle(r);
  r.videos[0]?.decode();
  await settle();
  return hz;
}

describe('isSoftwareRenderer', () => {
  it('knows a software GL by the name the driver gives', () => {
    for (const n of ['Google SwiftShader', 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))', 'llvmpipe (LLVM 15)', 'softpipe', 'Microsoft Basic Render Driver', 'Mesa Software Renderer']) assert.equal(isSoftwareRenderer(n), true, n);
  });
  it('lets a real GPU through, and a name it cannot read', () => {
    for (const n of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)', 'Apple M2', 'Mali-G78', null]) assert.equal(isSoftwareRenderer(n), false, String(n));
  });
});

describe('can it play', () => {
  it('plays when every condition holds', async () => {
    const r = rig();
    const hz = await playing(r);
    assert.equal(hz.status(), 'ready');
  });

  it('stays still when the field supplies no motion', async () => {
    const r = rig();
    const hz = make(r);
    hz.request(undefined, 'full');
    await runIdle(r);
    assert.equal(r.videos.length, 0);
    assert.equal(hz.status(), 'still');
  });

  it('stays still when no GL can be made without a performance caveat', async () => {
    const r = rig(); r.set.gl = false;
    const hz = await playing(r);
    assert.equal(r.videos.length, 0);
    assert.equal(hz.status(), 'still');
  });

  it('stays still on a software renderer, which passes the caveat flag', async () => {
    const r = rig(); r.set.renderer = 'Google SwiftShader';
    const hz = await playing(r);
    assert.equal(r.videos.length, 0);
    assert.equal(hz.status(), 'still');
  });

  it('asks MediaCapabilities about AV1 at the loop\'s size and rate, and stays still when it says anything but smooth and power efficient', async () => {
    for (const caps of [{ supported: false, smooth: false, powerEfficient: false }, { supported: true, smooth: false, powerEfficient: true }, { supported: true, smooth: true, powerEfficient: false }, 'throws' as const]) {
      const r = rig(); r.set.caps = caps;
      const hz = await playing(r);
      assert.equal(r.videos.length, 0, JSON.stringify(caps));
      assert.equal(hz.status(), 'still');
      const asked = r.asked[0] as { type: string; video: { contentType: string; width: number; height: number; framerate: number; bitrate: number } };
      assert.equal(asked.type, 'file');
      assert.deepEqual([asked.video.contentType, asked.video.width, asked.video.height, asked.video.framerate], ['video/webm; codecs="av01.0.08M.08"', 1080, 1500, 24]);
      assert.equal(asked.video.bitrate, 123456);
    }
  });

  it('stays still where the browser has no MediaCapabilities', async () => {
    const r = rig();
    (r.env as { decodingInfo: unknown }).decodingInfo = null;
    const hz = await playing(r);
    assert.equal(r.videos.length, 0);
    assert.equal(hz.status(), 'still');
  });

  it('stays still under the device\'s reduced motion, and under the player\'s mark of it', async () => {
    const r = rig(); r.set.reduce = true;
    assert.equal((await playing(r)).status(), 'still');
    assert.equal(r.videos.length, 0);
    const q = rig(); q.set.mark = 'reduce';
    assert.equal((await playing(q)).status(), 'still');
  });

  it('plays where the device reduces motion and the player has set it full', async () => {
    const r = rig(); r.set.reduce = true; r.set.mark = 'full';
    assert.equal((await playing(r)).status(), 'ready');
  });

  it('follows the player switching Motion at runtime: reduce to full loads the loop, full to reduce goes back to still', async () => {
    const r = rig(); r.set.mark = 'reduce';
    const hz = await playing(r);
    assert.equal(hz.status(), 'still');
    r.set.mark = 'full';
    hz.request(motion, 'full');
    await runIdle(r);
    r.videos[0]?.decode();
    await settle();
    assert.equal(hz.status(), 'ready');
    r.set.mark = 'reduce';
    hz.request(motion, 'full');
    await settle();
    assert.equal(hz.status(), 'still');
    assert.equal(hz.video(), null);
  });

  it('plays at low, and stays still, never fetched, at off', async () => {
    assert.equal((await playing(rig(), 'low')).status(), 'ready');
    const r = rig();
    const hz = make(r);
    hz.request(motion, 'off');
    await runIdle(r);
    assert.equal(r.videos.length, 0);
    assert.equal(r.asked.length, 0);
    assert.equal(hz.status(), 'still');
  });

  it('takes the narrow loop below the narrow query, and stays still where there is none', async () => {
    const r = rig(); r.set.narrow = true;
    await playing(r);
    assert.equal(r.videos[0]!.src, '/narrow.webm');
    const q = rig(); q.set.narrow = true;
    const hz = make(q);
    hz.request({ wide }, 'full');
    await runIdle(q);
    assert.equal(q.videos.length, 0);
    assert.equal(hz.status(), 'still');
  });
});

describe('when it loads', () => {
  it('fetches nothing until the first idle callback', async () => {
    const r = rig();
    const hz = make(r);
    hz.request(motion, 'full');
    await settle();
    assert.equal(r.videos.length, 0);
    assert.equal(r.idle.length, 1);
    await runIdle(r);
    assert.equal(r.videos.length, 1);
    assert.equal(r.videos[0]!.src, '/wide.webm');
  });

  it('asking again while it waits or plays does not make another video', async () => {
    const r = rig();
    const hz = await playing(r);
    hz.request(motion, 'full');
    hz.request(motion, 'low');
    await runIdle(r);
    assert.equal(r.videos.length, 1);
  });

  it('is one video, muted, looping, inline', async () => {
    const r = rig();
    await playing(r);
    const v = r.videos[0]!;
    assert.deepEqual([v.muted, v.loop, v.playsInline, v.preload], [true, true, true, 'auto']);
  });

  it('is let go when the player turns the smoke off, and never fetched again until asked', async () => {
    const r = rig();
    const hz = await playing(r);
    hz.request(motion, 'off');
    assert.equal(hz.status(), 'still');
    assert.equal(r.videos[0]!.src, '');
  });

  it('fails, and does not retry, when the video errors before its first frame', async () => {
    const r = rig();
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    r.videos[0]!.emit('error');
    assert.equal(hz.status(), 'failed');
    hz.request(motion, 'full');
    await runIdle(r);
    assert.equal(r.videos.length, 1);
    assert.equal(hz.status(), 'failed');
  });

  it('fails, and does not retry, when it stalls before its first frame', async () => {
    const r = rig();
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    for (const cb of [...r.timers.values()]) cb();
    assert.equal(hz.status(), 'failed');
    hz.request(motion, 'full');
    await runIdle(r);
    assert.equal(r.videos.length, 1);
    assert.equal(hz.status(), 'failed');
  });

  it('fails if the video errors once it is playing', async () => {
    const r = rig();
    const hz = await playing(r);
    r.videos[0]!.emit('error');
    assert.equal(hz.status(), 'failed');
  });

  it('is let go and shows no stale ready when the loop changes while it plays', async () => {
    const r = rig();
    const hz = await playing(r);
    const seen: string[] = [];
    hz.onStatus(() => seen.push(hz.status()));
    r.set.narrow = true;
    hz.request(motion, 'full');
    assert.equal(hz.status(), 'still');
    assert.equal(hz.video(), null);
    assert.equal(hz.motion(), null);
    assert.deepEqual(seen, ['still']);
    await runIdle(r);
    r.videos[1]!.decode();
    await settle();
    assert.deepEqual([hz.status(), r.videos[1]!.src, hz.motion()?.sources[0]?.src], ['ready', '/narrow.webm', '/narrow.webm']);
  });

  it('takes the last of two loops asked for before the page is idle', async () => {
    const r = rig();
    const hz = make(r);
    hz.request(motion, 'full');
    r.set.narrow = true;
    hz.request(motion, 'full');
    await runIdle(r);
    assert.deepEqual(r.videos.map((v) => v.src), ['/narrow.webm']);
    assert.equal(r.asked.length, 1);
  });

  it('is let go for good by dispose: nothing loads before it, during its check, or after it', async () => {
    const r = rig();
    const hz = make(r);
    hz.request(motion, 'full');
    hz.dispose();
    await runIdle(r);
    assert.equal(r.videos.length, 0);
    const q = rig();
    let release = () => {};
    q.set.hold = new Promise<void>((res) => { release = res; });
    const h2 = make(q);
    h2.request(motion, 'full');
    await runIdle(q);
    assert.equal(q.asked.length, 1);
    h2.dispose();
    release();
    await settle(); await settle();
    assert.equal(q.videos.length, 0);
    assert.equal(h2.status(), 'still');
    h2.request(motion, 'full');
    await runIdle(q);
    assert.equal(q.videos.length, 0);
    assert.equal(q.idle.length, 0);
  });

  it('does not make a context again for a loop and level it already said no to, and asks again for another', async () => {
    const r = rig(); r.set.gl = false;
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    assert.equal(r.set.glCalls, 1);
    hz.request(motion, 'full');
    await runIdle(r);
    assert.equal(r.set.glCalls, 1);
    hz.request(motion, 'low');
    await runIdle(r);
    assert.equal(r.set.glCalls, 2);
    r.set.narrow = true;
    hz.request(motion, 'low');
    await runIdle(r);
    assert.equal(r.set.glCalls, 3);
  });

  it('stays still when making a GL context throws', async () => {
    const r = rig(); r.set.glThrows = true;
    const hz = await playing(r);
    assert.equal(r.videos.length, 0);
    assert.equal(hz.status(), 'still');
  });

  it('fails, and is not tried again, when the video cannot be made', async () => {
    const r = rig(); r.set.createThrows = true;
    const hz = await playing(r);
    assert.equal(hz.status(), 'failed');
    r.set.createThrows = false;
    hz.request(motion, 'full');
    await runIdle(r);
    assert.equal(r.videos.length, 0);
  });

  it('leaves no unhandled rejection when play() is interrupted', async () => {
    const r = rig(); r.set.playRejects = true;
    const seen: unknown[] = [];
    const on = (e: unknown) => { seen.push(e); };
    process.on('unhandledRejection', on);
    try {
      const hz = await playing(r);
      hz.subscribe(PAGE_LAYER, () => {});
      await settle(); await settle();
    } finally { process.off('unhandledRejection', on); }
    assert.equal(r.videos[0]!.plays, 1);
    assert.deepEqual(seen, []);
  });

  it('asks for the idle callback with a timeout, so a page that is never idle still loads', () => {
    const asked: unknown[] = [];
    const win = { navigator: {}, requestIdleCallback: (_cb: () => void, o?: unknown) => { asked.push(o); } } as never;
    browserEnv(win).idle(() => {});
    assert.deepEqual(asked, [{ timeout: IDLE_TIMEOUT_MS }]);
  });

  it('tells a listener each change of status', async () => {
    const r = rig();
    const hz = make(r);
    const seen: string[] = [];
    hz.onStatus(() => seen.push(hz.status()));
    hz.request(motion, 'full');
    await runIdle(r);
    r.videos[0]!.decode();
    await settle();
    assert.deepEqual(seen, ['loading', 'ready']);
  });
});

describe('the frames a canvas is announced', () => {
  let r: Rig;
  let hz: ReturnType<typeof createHazeMotion>;
  const frames: { page: number[]; modal: number[] } = { page: [], modal: [] };
  beforeEach(async () => {
    frames.page = []; frames.modal = [];
    r = rig();
    hz = await playing(r);
  });

  it('starts the video once an unheld canvas is subscribed, and pauses it when the last leaves', () => {
    assert.equal(r.videos[0]!.paused, true);
    const off = hz.subscribe(PAGE_LAYER, (f: number) => frames.page.push(f));
    assert.equal(r.videos[0]!.paused, false);
    off();
    assert.equal(r.videos[0]!.paused, true);
  });

  it('announces the frame index, by requestVideoFrameCallback, and wraps at the loop\'s end', () => {
    hz.subscribe(PAGE_LAYER, (f: number) => frames.page.push(f));
    frames.page.length = 0;
    r.videos[0]!.present(0.5);
    r.videos[0]!.present(1);
    r.videos[0]!.present(24.25);
    assert.deepEqual(frames.page, [12, 24, 6]);
  });

  it('announces nothing while fully held, and the frame it stands at when the hold is let go', () => {
    hz.subscribe(PAGE_LAYER, (f: number) => frames.page.push(f));
    r.videos[0]!.present(1);
    frames.page.length = 0;
    const release = hold({ kind: 'full' });
    assert.equal(r.videos[0]!.paused, true);
    r.videos[0]!.present(2);
    assert.deepEqual(frames.page, []);
    release();
    assert.equal(r.videos[0]!.paused, false);
    assert.equal(r.videos[0]!.currentTime, 2);
    assert.deepEqual(frames.page, [48]);
  });

  it('announces nothing while the document is hidden, and resumes where it stood', () => {
    hz.subscribe(PAGE_LAYER, (f: number) => frames.page.push(f));
    r.videos[0]!.present(3);
    frames.page.length = 0;
    r.set.hidden = true;
    for (const cb of [...r.set.visibility]) cb();
    assert.equal(r.videos[0]!.paused, true);
    r.videos[0]!.present(4);
    assert.deepEqual(frames.page, []);
    r.set.hidden = false;
    for (const cb of [...r.set.visibility]) cb();
    assert.equal(r.videos[0]!.paused, false);
    assert.equal(r.videos[0]!.currentTime, 4);
  });

  it('pauses with only held subscribers: a modal over a page with no other canvas', () => {
    hz.subscribe(PAGE_LAYER, (f: number) => frames.page.push(f));
    r.videos[0]!.present(1);
    frames.page.length = 0;
    hold({ kind: 'modal' });
    assert.equal(r.videos[0]!.paused, true);
    r.videos[0]!.present(2);
    assert.deepEqual(frames.page, []);
  });

  it('under a modal hold, the page\'s canvas is held and every other canvas (the bar\'s, the HUD\'s, a window\'s, the modal\'s) is announced frames', () => {
    hz.subscribe(PAGE_LAYER, (f: number) => frames.page.push(f));
    r.videos[0]!.present(1);
    const release = hold({ kind: 'modal' });
    hz.subscribe(CHROME_LAYER, (f: number) => frames.modal.push(f));
    frames.page.length = 0; frames.modal.length = 0;
    assert.equal(r.videos[0]!.paused, false);
    r.videos[0]!.present(2);
    r.videos[0]!.present(2.5);
    assert.deepEqual(frames.page, []);
    assert.deepEqual(frames.modal, [48, 60]);
    release();
    assert.deepEqual(frames.page, [60]);
  });

  it('a modal over a modal holds the page and no other canvas, and a full hold holds every canvas', () => {
    hz.subscribe(PAGE_LAYER, (f: number) => frames.page.push(f));
    hz.subscribe(CHROME_LAYER, (f: number) => frames.modal.push(f));
    hold({ kind: 'modal' });
    hold({ kind: 'modal' });
    frames.page.length = 0; frames.modal.length = 0;
    r.videos[0]!.present(1);
    assert.deepEqual([frames.page, frames.modal], [[], [24]]);
    hold({ kind: 'full' });
    r.videos[0]!.present(2);
    assert.deepEqual([frames.page, frames.modal], [[], [24]]);
    assert.equal(r.videos[0]!.paused, true);
  });

  it('a canvas is told when it is held and when it is let go, and one that subscribes while held is told it is held at once', () => {
    const page: boolean[] = [];
    const chrome: boolean[] = [];
    hz.subscribe(PAGE_LAYER, () => {}, (h) => page.push(h));
    hz.subscribe(CHROME_LAYER, () => {}, (h) => chrome.push(h));
    const modal = hold({ kind: 'modal' });
    assert.deepEqual([page, chrome], [[true], []]);
    const full = hold({ kind: 'full' });
    assert.deepEqual([page, chrome], [[true], [true]]);
    full();
    assert.deepEqual([page, chrome], [[true], [true, false]]);
    modal();
    assert.deepEqual([page, chrome], [[true, false], [true, false]]);
    const late: boolean[] = [];
    const again = hold({ kind: 'modal' });
    hz.subscribe(PAGE_LAYER, () => {}, (h) => late.push(h));
    assert.deepEqual(late, [true]);
    again();
    assert.deepEqual(late, [true, false]);
  });

  it('a canvas that lets go of the last on its frame leaves one chain of frame callbacks, not two', () => {
    let off = () => {};
    const first: number[] = [];
    off = hz.subscribe(PAGE_LAYER, (f: number) => { first.push(f); if (first.length > 1) off(); });
    r.videos[0]!.present(1);
    assert.equal(r.videos[0]!.paused, true);
    assert.equal(r.videos[0]!.pending, 0, 'the callback that let go of the last canvas arms none');
    assert.deepEqual(r.videos[0]!.cancelled, [], 'and there was none waiting to cancel');
    hz.subscribe(PAGE_LAYER, (f: number) => frames.page.push(f));
    frames.page.length = 0;
    r.videos[0]!.present(2);
    assert.deepEqual(frames.page, [48]);
  });

  it('a canvas added while a frame is announced is told it once', () => {
    let armed = false;
    hz.subscribe(PAGE_LAYER, () => { if (armed) { armed = false; hz.subscribe(PAGE_LAYER, (f: number) => frames.modal.push(f)); } });
    armed = true;
    r.videos[0]!.present(1);
    assert.deepEqual(frames.modal, [24]);
  });

  it('a canvas let go earlier in the same announcement is not told that frame', () => {
    const told: string[] = [];
    let stopB = () => {};
    hz.subscribe(PAGE_LAYER, () => { told.push('a'); stopB(); });
    stopB = hz.subscribe(PAGE_LAYER, () => { told.push('b'); });
    told.length = 0;
    r.videos[0]!.present(1);
    assert.deepEqual(told, ['a']);
  });

  it('a canvas subscribed while the video loads is told the frame it stands at when it is ready', async () => {
    const q = rig();
    const h = make(q);
    const seen: number[] = [];
    h.subscribe(PAGE_LAYER, (f: number) => seen.push(f));
    h.request(motion, 'full');
    await runIdle(q);
    assert.deepEqual(seen, []);
    q.videos[0]!.currentTime = 0.5;
    q.videos[0]!.decode();
    await settle();
    assert.deepEqual(seen, [12]);
    assert.equal(q.videos[0]!.paused, false);
  });

  it('with no requestVideoFrameCallback, a new video\'s first frame is told even where it equals the last the old one showed', async () => {
    const q = rig();
    const h = await playing(q);
    (q.videos[0] as { requestVideoFrameCallback?: unknown }).requestVideoFrameCallback = undefined;
    const seen: number[] = [];
    h.subscribe(PAGE_LAYER, (f: number) => seen.push(f));
    q.set.narrow = true;
    h.request(motion, 'full');
    await runIdle(q);
    (q.videos[1] as { requestVideoFrameCallback?: unknown }).requestVideoFrameCallback = undefined;
    seen.length = 0;
    q.videos[1]!.decode();
    await settle();
    assert.deepEqual(seen, [0]);
  });

  it('holds let go out of order: a held canvas stays held until nothing holds it, then is told the frame the video stands at', () => {
    const pageFrames: number[] = [];
    hz.subscribe(PAGE_LAYER, (f: number) => pageFrames.push(f));
    const a = hold({ kind: 'modal' });
    const b = hold({ kind: 'full' });
    pageFrames.length = 0;
    r.videos[0]!.present(2);
    assert.deepEqual(pageFrames, []);
    b();
    r.videos[0]!.present(3);
    assert.deepEqual(pageFrames, []);
    a();
    assert.deepEqual(pageFrames, [72]);
  });

  it('without requestVideoFrameCallback, reads currentTime on each animation frame and announces only a changed frame', () => {
    const q = rig();
    return playing(q).then((h) => {
      const v = q.videos[0]!;
      (v as { requestVideoFrameCallback?: unknown }).requestVideoFrameCallback = undefined;
      const seen: number[] = [];
      h.subscribe(PAGE_LAYER, (f: number) => seen.push(f));
      seen.length = 0;
      const tick = () => { for (const [id, cb] of [...q.timers]) { q.timers.delete(id); cb(); } };
      v.currentTime = 1; tick();
      tick();
      v.currentTime = 1.02; tick();
      v.currentTime = 1.05; tick();
      assert.deepEqual(seen, [24, 25]);
    });
  });
});

describe('what a stale or early event does', () => {
  it('is still, with no video, before it is asked', () => {
    const hz = make(rig());
    assert.equal(hz.status(), 'still');
    assert.equal(hz.video(), null);
    assert.equal(hz.motion(), null);
  });

  it('tells a listener a change of status, and none that is not one: letting go before it loads, or disposing, is not a change', async () => {
    const r = rig();
    const hz = make(r);
    const seen: string[] = [];
    hz.onStatus(() => seen.push(hz.status()));
    hz.request(motion, 'full');
    hz.request(motion, 'off');
    hz.dispose();
    await runIdle(r);
    assert.deepEqual(seen, []);
    assert.equal(r.videos.length, 0);
  });

  it('stops telling a listener once it has let go', async () => {
    const r = rig();
    const hz = make(r);
    const seen: string[] = [];
    const off = hz.onStatus(() => seen.push(hz.status()));
    off();
    hz.request(motion, 'full');
    await runIdle(r);
    assert.deepEqual(seen, []);
    assert.equal(hz.status(), 'loading');
  });

  it('is not loaded after being let go before the page was idle', async () => {
    const r = rig();
    const hz = make(r);
    hz.request(motion, 'full');
    hz.request(motion, 'off');
    await runIdle(r);
    assert.equal(r.videos.length, 0);
    assert.equal(r.asked.length, 0);
  });

  it('gives no video, and starts none, while the first frame is still to come; and gives the video once it has come', async () => {
    const r = rig();
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    const seen: number[] = [];
    hz.subscribe(PAGE_LAYER, (f: number) => seen.push(f));
    assert.deepEqual(seen, [], 'told no frame');
    assert.equal(r.videos[0]!.plays, 0, 'not played');
    assert.equal(r.videos[0]!.paused, true);
    assert.equal(hz.video(), null);
    assert.equal(hz.motion(), null);
    r.videos[0]!.decode();
    await settle();
    assert.equal(hz.video(), r.videos[0]);
    assert.equal(hz.motion(), wide);
    assert.deepEqual(seen, [0]);
    assert.equal(r.videos[0]!.plays, 1);
  });

  it('is ready at once for a video that already has its frame when it is given its source, and not for one that has only its metadata', async () => {
    const r = rig(); r.set.readyOnSrc = 2;
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    assert.equal(hz.status(), 'ready');
    assert.equal(r.timers.size, 0, 'the stall timer is let go');
    const q = rig(); q.set.readyOnSrc = 1;
    const h = make(q);
    h.request(motion, 'full');
    await runIdle(q);
    assert.equal(h.status(), 'loading');
  });

  it('clears its stall timer once, when the first frame comes or the loop is let go, and a second first frame clears nothing', async () => {
    const r = rig();
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    assert.equal(r.timers.size, 1);
    hz.request(motion, 'off');
    assert.equal(r.timers.size, 0);
    assert.equal(r.cleared.length, 1);
    const q = rig();
    const h = await playing(q);
    assert.equal(q.timers.size, 0);
    assert.equal(q.cleared.length, 1);
    q.videos[0]!.decode();
    await settle();
    h.request(motion, 'off');
    assert.equal(q.cleared.length, 1, 'no timer to clear, none cleared');
  });

  it('lets go of a video it is done with: paused, emptied, its listeners and frame callbacks gone', async () => {
    const r = rig();
    const hz = await playing(r);
    const v = r.videos[0]!;
    hz.subscribe(PAGE_LAYER, () => {});
    assert.deepEqual([v.paused, v.pending, v.listenerCount('loadeddata'), v.listenerCount('error')], [false, 1, 1, 1]);
    hz.request(motion, 'off');
    assert.equal(v.paused, true);
    assert.equal(v.src, '');
    assert.equal(v.pending, 0);
    assert.deepEqual([v.listenerCount('loadeddata'), v.listenerCount('error')], [0, 0]);
  });

  it('lets go of the old video when the loop changes, and the new one is announced to a canvas that was there', async () => {
    const r = rig();
    const hz = await playing(r);
    const seen: number[] = [];
    hz.subscribe(PAGE_LAYER, (f: number) => seen.push(f));
    r.set.narrow = true;
    hz.request(motion, 'full');
    const old = r.videos[0]!;
    assert.deepEqual([old.paused, old.src, old.pending, old.listenerCount('loadeddata')], [true, '', 0, 0]);
    await runIdle(r);
    r.videos[1]!.decode();
    await settle();
    seen.length = 0;
    r.videos[1]!.present(1);
    assert.deepEqual(seen, [24]);
  });

  it('after a failure the video is let go too: emptied, no listeners, no stall timer', async () => {
    const r = rig();
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    const v = r.videos[0]!;
    v.emit('error');
    assert.equal(hz.status(), 'failed');
    assert.equal(v.src, '');
    assert.deepEqual([v.listenerCount('loadeddata'), v.listenerCount('error')], [0, 0]);
    assert.equal(r.timers.size, 0);
    assert.equal(hz.video(), null);
  });

  it('fails when the video cannot be given its source, and not for a load that has been replaced', async () => {
    const r = rig(); r.set.srcThrowsOnce = true;
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    assert.equal(hz.status(), 'failed');
    const q = rig(); q.set.srcThrowsOnce = true;
    const h = make(q);
    let once = true;
    h.onStatus(() => { if (once && h.status() === 'loading') { once = false; q.set.narrow = true; h.request(motion, 'full'); } });
    h.request(motion, 'full');
    await runIdle(q);
    assert.equal(h.status(), 'still', 'the replaced load\'s failure is nobody\'s');
    await runIdle(q);
    q.videos[1]!.decode();
    await settle();
    assert.deepEqual([h.status(), h.motion()?.sources[0]?.src], ['ready', '/narrow.webm']);
  });

  it('leaves a load that was replaced during its check alone: the new request\'s loop is the one that plays', async () => {
    const r = rig();
    let release = () => {};
    r.set.hold = new Promise<void>((res) => { release = res; });
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    r.set.narrow = true;
    hz.request(motion, 'full');
    release();
    await settle(); await settle();
    await runIdle(r);
    r.videos[0]!.decode();
    await settle();
    assert.equal(r.videos.length, 1);
    assert.deepEqual([hz.status(), hz.motion()?.sources[0]?.src], ['ready', '/narrow.webm']);
    r.set.narrow = false;
    hz.request(motion, 'full');
    assert.equal(hz.status(), 'still', 'the stale check did not remember a no for the wide loop');
  });

  it('ignores a first frame, an error and a stall timer that come late, from a video or a timer that was let go', async () => {
    const r = rig(); r.set.keepListeners = true;
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    const lateStall = [...r.timers.values()][0]!;
    r.set.narrow = true;
    hz.request(motion, 'full');
    assert.equal(hz.status(), 'still');
    lateStall();
    assert.equal(hz.status(), 'still', 'a stall of a loop that was let go');
    await runIdle(r);
    r.videos[0]!.emit('error');
    assert.equal(hz.status(), 'loading', 'an error of a video that was let go');
    r.videos[0]!.decode();
    assert.equal(hz.status(), 'loading', 'a first frame of a video that was let go');
    r.videos[1]!.decode();
    await settle();
    assert.equal(hz.status(), 'ready');
    const stale = [...r.timers.values()];
    assert.deepEqual(stale, []);
  });

  it('does not fail a loop that is ready when its stall timer comes late', async () => {
    const r = rig();
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    const late = [...r.timers.values()][0]!;
    r.videos[0]!.decode();
    await settle();
    late();
    assert.equal(hz.status(), 'ready');
  });
});

describe('what a held canvas is not told, and when the loop is let go for good', () => {
  it('does not announce a frame to a canvas that is let go of a hold while the video is still loading', async () => {
    const r = rig();
    const hz = make(r);
    const release = hold({ kind: 'modal' });
    hz.request(motion, 'full');
    await runIdle(r);
    const seen: number[] = [];
    const told: boolean[] = [];
    hz.subscribe(PAGE_LAYER, (f: number) => seen.push(f), (h) => told.push(h));
    release();
    assert.deepEqual(told, [true, false]);
    assert.deepEqual(seen, []);
    r.videos[0]!.decode();
    await settle();
    assert.deepEqual(seen, [0]);
  });

  it('does not announce to a canvas that subscribes held while the loop is ready, and does not throw for one that gave no onHold', async () => {
    const hz = await playing(rig());
    hold({ kind: 'modal' });
    const seen: number[] = [];
    assert.doesNotThrow(() => hz.subscribe(PAGE_LAYER, (f: number) => seen.push(f)));
    assert.deepEqual(seen, []);
  });

  it('starts a video the browser has already started on its own: the frames are announced', async () => {
    const r = rig();
    const hz = await playing(r);
    r.videos[0]!.paused = false;
    const seen: number[] = [];
    hz.subscribe(PAGE_LAYER, (f: number) => seen.push(f));
    seen.length = 0;
    r.videos[0]!.present(1);
    assert.deepEqual(seen, [24]);
  });

  it('is deaf to the page once disposed: no hold reaches a canvas, no visibility reaches the video', async () => {
    const r = rig();
    const hz = make(r);
    assert.equal(r.set.visibility.length, 1);
    hz.dispose();
    assert.equal(r.set.visibility.length, 0);
    const told: boolean[] = [];
    hz.subscribe(PAGE_LAYER, () => {}, (h) => told.push(h));
    hold({ kind: 'modal' });
    assert.deepEqual(told, []);
  });

  it('a frame callback the browser had already queued when the pump stopped announces nothing and arms nothing', async () => {
    const r = rig(); r.set.ignoreCancel = true;
    const hz = await playing(r);
    const seen: number[] = [];
    hz.subscribe(PAGE_LAYER, (f: number) => seen.push(f));
    seen.length = 0;
    r.set.hidden = true;
    for (const cb of [...r.set.visibility]) cb();
    assert.equal(r.videos[0]!.paused, true);
    assert.deepEqual(r.videos[0]!.cancelled, [1], 'asked the browser to cancel the callback it had waiting');
    r.videos[0]!.present(2);
    assert.deepEqual(seen, []);
    assert.equal(r.videos[0]!.pending, 0);
  });

  it('stops without a cancelVideoFrameCallback to call', async () => {
    const r = rig();
    const hz = await playing(r);
    (r.videos[0] as { cancelVideoFrameCallback?: unknown }).cancelVideoFrameCallback = undefined;
    const off = hz.subscribe(PAGE_LAYER, () => {});
    assert.doesNotThrow(off);
    assert.equal(r.videos[0]!.paused, true);
  });

  it('with no requestVideoFrameCallback, lets go of its animation frame when the last canvas leaves', async () => {
    const r = rig();
    const hz = await playing(r);
    (r.videos[0] as { requestVideoFrameCallback?: unknown }).requestVideoFrameCallback = undefined;
    const off = hz.subscribe(PAGE_LAYER, () => {});
    assert.equal(r.timers.size, 1);
    off();
    assert.equal(r.timers.size, 0);
    assert.equal(r.videos[0]!.paused, true);
  });
});

describe('browserEnv', () => {
  /** A window as far as browserEnv reads it, noting what it is asked. */
  function fakeWin(over: { matchMedia?: ((q: string) => { matches: boolean }) | undefined; mediaCapabilities?: unknown; contexts?: Record<string, unknown>; idle?: boolean } = {}) {
    const calls: unknown[][] = [];
    const doc = {
      hidden: true,
      documentElement: { getAttribute: (n: string) => (n === 'data-kb-motion' ? 'reduce' : null) },
      addEventListener: (...a: unknown[]) => { calls.push(['add', ...a]); },
      removeEventListener: (...a: unknown[]) => { calls.push(['remove', ...a]); },
      createElement: (tag: string) => (tag === 'canvas'
        ? { getContext: (kind: string, opts: unknown) => { calls.push(['getContext', kind, opts]); return over.contexts?.[kind] ?? null; } }
        : { tag }),
    };
    const win = {
      document: doc,
      navigator: { mediaCapabilities: over.mediaCapabilities },
      matchMedia: 'matchMedia' in over ? over.matchMedia : (q: string) => ({ matches: q === 'yes' }),
      ...(over.idle === false ? {} : { requestIdleCallback: (cb: () => void, o: unknown) => { calls.push(['idle', o]); cb(); } }),
      setTimeout: (cb: () => void, ms: number) => { calls.push(['setTimeout', ms]); cb(); return 7; },
      clearTimeout: (id: unknown) => { calls.push(['clearTimeout', id]); },
      requestAnimationFrame: (cb: () => void) => { calls.push(['raf']); cb(); return 8; },
      cancelAnimationFrame: (id: unknown) => { calls.push(['caf', id]); },
    };
    return { env: browserEnv(win as never), calls, doc, win };
  }

  it('reads the document: whether it is hidden, the root\'s Motion mark, and the visibility event, which it can stop listening to', () => {
    const { env, calls } = fakeWin();
    assert.equal(env.hidden(), true);
    assert.equal(env.motionMark(), 'reduce');
    const cb = () => {};
    const off = env.onVisibility(cb);
    assert.deepEqual(calls, [['add', 'visibilitychange', cb]]);
    off();
    assert.deepEqual(calls.at(-1), ['remove', 'visibilitychange', cb]);
  });

  it('asks the media query what it is given, and says no where there is no matchMedia', () => {
    const { env } = fakeWin();
    assert.deepEqual([env.matches('yes'), env.matches('no')], [true, false]);
    assert.equal(fakeWin({ matchMedia: undefined }).env.matches('yes'), false);
  });

  it('hands MediaCapabilities its question where the browser has it, and has no answer where it has not', async () => {
    const asked: unknown[] = [];
    const answer = { supported: true, smooth: true, powerEfficient: false };
    const { env } = fakeWin({ mediaCapabilities: { decodingInfo: async (c: unknown) => { asked.push(c); return answer; } } });
    assert.deepEqual(await env.decodingInfo!({ type: 'file' }), answer);
    assert.deepEqual(asked, [{ type: 'file' }]);
    assert.equal(fakeWin().env.decodingInfo, null);
  });

  const lost: string[] = [];
  const context = (name: 'both' | 'plain' | 'no-lose') => {
    const ext = { UNMASKED_RENDERER_WEBGL: 37446 };
    return {
      getExtension: (n: string) => (n === 'WEBGL_debug_renderer_info' ? ext : n === 'WEBGL_lose_context' && name !== 'no-lose' ? { loseContext: () => { lost.push(n); } } : null),
      getParameter: (p: number) => (p === 37446 ? 'ANGLE (NVIDIA)' : 'wrong'),
    };
  };

  it('makes a context without a performance caveat, reads the renderer\'s name, and lets the context go', () => {
    lost.length = 0;
    const w = fakeWin({ contexts: { webgl2: context('both') } });
    assert.deepEqual(w.env.webgl(), { renderer: 'ANGLE (NVIDIA)' });
    assert.deepEqual(w.calls, [['getContext', 'webgl2', { failIfMajorPerformanceCaveat: true }]]);
    assert.deepEqual(lost, ['WEBGL_lose_context']);
  });

  it('falls back to webgl, and says none where neither can be made without the caveat', () => {
    lost.length = 0;
    const w = fakeWin({ contexts: { webgl: context('both') } });
    assert.deepEqual(w.env.webgl(), { renderer: 'ANGLE (NVIDIA)' });
    assert.deepEqual(w.calls.map((c) => c[1]), ['webgl2', 'webgl']);
    assert.deepEqual(w.calls.map((c) => c[2]), [{ failIfMajorPerformanceCaveat: true }, { failIfMajorPerformanceCaveat: true }]);
    assert.equal(fakeWin().env.webgl(), null);
  });

  it('says no name where the browser will not give it, and does not fail where a context cannot be let go', () => {
    const noInfo = { getExtension: () => null, getParameter: () => 'x' };
    assert.deepEqual(fakeWin({ contexts: { webgl2: noInfo } }).env.webgl(), { renderer: null });
    lost.length = 0;
    assert.deepEqual(fakeWin({ contexts: { webgl2: context('no-lose') } }).env.webgl(), { renderer: 'ANGLE (NVIDIA)' });
    assert.deepEqual(lost, []);
  });

  it('waits for the idle callback where there is one, and for 200ms where there is not', () => {
    const w = fakeWin();
    let ran = 0;
    w.env.idle(() => { ran++; });
    assert.equal(ran, 1);
    assert.deepEqual(w.calls, [['idle', { timeout: IDLE_TIMEOUT_MS }]]);
    const v = fakeWin({ idle: false });
    v.env.idle(() => { ran++; });
    assert.equal(ran, 2);
    assert.deepEqual(v.calls, [['setTimeout', 200]]);
  });

  it('hands timers, animation frames and the video to the window', () => {
    const { env, calls, doc } = fakeWin();
    let ran = 0;
    assert.equal(env.setTimeout(() => { ran++; }, 15000), 7);
    assert.equal(env.raf(() => { ran++; }), 8);
    env.clearTimeout(7);
    env.caf(8);
    assert.equal(ran, 2);
    assert.deepEqual(calls, [['setTimeout', 15000], ['raf'], ['clearTimeout', 7], ['caf', 8]]);
    assert.deepEqual(env.createVideo(), { tag: 'video' });
    assert.equal(doc.createElement('video').tag, 'video');
  });

  it('makes the page\'s one controller from the browser\'s window the first time it is asked for it, and gives that one again', () => {
    const w = fakeWin();
    const g = globalThis as { window?: unknown };
    g.window = w.win;
    let page: ReturnType<typeof hazeMotion> | undefined;
    try {
      page = hazeMotion();
      assert.equal(typeof page.request, 'function');
      assert.equal(page.status(), 'still');
      assert.deepEqual(w.calls, [['add', 'visibilitychange', w.calls[0]![2]]], 'it watches this window\'s visibility');
      assert.equal(hazeMotion(), page);
      assert.equal(w.calls.length, 1, 'and makes it once');
    } finally {
      delete g.window;
      page?.dispose();
    }
  });
});

describe('which source plays', () => {
  const two: FieldMotion = { ...wide, sources: [{ src: '/a.webm', codec: 'av01.0.08M.08', bitrate: 1 }, { src: '/b.webm', codec: 'vp09.00.50.08', bitrate: 2 }] };

  it('asks about the second source with its own codec and bitrate when the first is not smooth', async () => {
    const r = rig();
    const answers = [{ supported: true, smooth: false, powerEfficient: true }, { supported: true, smooth: true, powerEfficient: true }];
    r.env.decodingInfo = async (config) => { r.asked.push(config); return answers.shift()!; };
    const hz = make(r);
    hz.request({ wide: two }, 'full');
    await runIdle(r);
    assert.deepEqual((r.asked as { video: { contentType: string; bitrate: number } }[]).map((a) => [a.video.contentType, a.video.bitrate]), [['video/webm; codecs="av01.0.08M.08"', 1], ['video/webm; codecs="vp09.00.50.08"', 2]]);
    assert.equal(r.videos[0]!.src, '/b.webm');
    r.videos[0]!.decode();
    assert.equal(hz.motion(), two);
  });

  it('is still with no video when the list is empty', async () => {
    const r = rig();
    const hz = make(r);
    hz.request({ wide: { ...wide, sources: [] } }, 'full');
    await runIdle(r);
    assert.deepEqual([r.asked.length, r.videos.length, hz.status()], [0, 0, 'still']);
  });

  it('starts the check again for a loop whose first source differs, not for the same one', async () => {
    const r = rig();
    const hz = await playing(r);
    hz.request({ wide: { ...wide } }, 'full');
    await runIdle(r);
    assert.equal(r.videos.length, 1);
    hz.request({ wide: two }, 'full');
    await runIdle(r);
    assert.equal(r.videos.length, 2);
    r.videos[1]!.decode();
    assert.equal(r.videos[1]!.src, '/a.webm');
    const same = [{ src: '/c.webm', codec: 'x', bitrate: 1 }, two.sources[1]!];
    hz.request({ wide: { ...two, sources: same } }, 'full');
    await runIdle(r);
    assert.equal(r.videos.length, 3);
    assert.equal(r.videos[2]!.src, '/c.webm');
  });

  it('asks no further source once the request was replaced while one was being asked', async () => {
    for (const replace of [(hz: ReturnType<typeof make>) => hz.request({ wide: narrow }, 'full'), (hz: ReturnType<typeof make>) => hz.request({ wide: two }, 'off')]) {
      const r = rig();
      const pending: ((v: { supported: boolean; smooth: boolean; powerEfficient: boolean }) => void)[] = [];
      r.env.decodingInfo = (config) => { r.asked.push(config); return new Promise((res) => { pending.push(res); }); };
      const hz = make(r);
      hz.request({ wide: two }, 'full');
      await runIdle(r);
      assert.equal(r.asked.length, 1);
      replace(hz);
      pending[0]!({ supported: true, smooth: false, powerEfficient: true });
      await settle(); await settle();
      assert.equal(r.asked.filter((a) => (a as { video: { contentType: string } }).video.contentType.includes('vp09')).length, 0);
    }
  });

  it('stays failed with two sources: an error plays no second one, and asking again makes no video', async () => {
    const r = rig();
    const hz = make(r);
    hz.request({ wide: two }, 'full');
    await runIdle(r);
    r.videos[0]!.emit('error');
    assert.equal(hz.status(), 'failed');
    hz.request({ wide: two }, 'full');
    await runIdle(r);
    assert.deepEqual([r.videos.length, r.asked.length, hz.status()], [1, 1, 'failed']);
  });

  it('takes a decodingInfo that throws at once as a no and asks the next source', async () => {
    const r = rig();
    r.env.decodingInfo = ((config: { video: { contentType: string } }) => { r.asked.push(config); if (config.video.contentType.includes('av01')) throw new Error('sync'); return Promise.resolve({ supported: true, smooth: true, powerEfficient: true }); }) as never;
    const hz = make(r);
    hz.request({ wide: two }, 'full');
    await runIdle(r);
    assert.deepEqual([r.asked.length, r.videos[0]?.src], [2, '/b.webm']);
  });
});

describe('the story switch for a software renderer', () => {
  const SOFT = 'Google SwiftShader';
  const meh = { supported: true, smooth: false, powerEfficient: false };
  /** Runs `body` with the switch set, and puts it back off whatever happens. */
  const withSwitch = async (on: boolean, body: () => Promise<void>) => { allowSoftwareMotion(on); try { await body(); } finally { allowSoftwareMotion(false); } };

  it('is off by default and reads back what was set', async () => {
    assert.equal(softwareMotionAllowed(), false);
    await withSwitch(true, async () => { assert.equal(softwareMotionAllowed(), true); });
    assert.equal(softwareMotionAllowed(), false);
  });

  it('takes a source on a software renderer that the decoder calls supported but neither smooth nor power efficient', () => withSwitch(true, async () => {
    const r = rig(); r.set.renderer = SOFT; r.set.caps = meh;
    const hz = await playing(r);
    assert.equal(r.videos.length, 1);
    assert.equal(hz.status(), 'ready');
  }));

  it('still refuses a source the decoder does not call supported', () => withSwitch(true, async () => {
    const r = rig(); r.set.renderer = SOFT; r.set.caps = { supported: false, smooth: true, powerEfficient: true };
    const hz = await playing(r);
    assert.deepEqual([r.videos.length, hz.status()], [0, 'still']);
  }));

  it('still ends still with no MediaCapabilities, no WebGL, a WebGL that throws, or reduced motion', () => withSwitch(true, async () => {
    const cases: ((r: Rig) => void)[] = [(r) => { r.env.decodingInfo = null; }, (r) => { r.set.gl = false; }, (r) => { r.set.glThrows = true; }, (r) => { r.set.reduce = true; }];
    for (const tweak of cases) {
      const r = rig(); r.set.renderer = SOFT; tweak(r);
      const hz = await playing(r);
      assert.deepEqual([r.videos.length, hz.status()], [0, 'still']);
    }
  }));

  it('on a hardware renderer, relaxes only smooth and power efficient: a supported but unsmooth source is taken, an unsupported one is not', () => withSwitch(true, async () => {
    const taken = rig(); taken.set.caps = meh;
    assert.equal((await playing(taken)).status(), 'ready');
    const refused = rig(); refused.set.caps = { supported: false, smooth: true, powerEfficient: true };
    assert.equal((await playing(refused)).status(), 'still');
  }));

  it('with the switch off, a supported but unsmooth source on a hardware renderer is still refused', async () => {
    const r = rig(); r.set.caps = meh;
    assert.equal((await playing(r)).status(), 'still');
  });

  it('asks again when the switch changes while the loop is held: on then off tears a software loop down to still', async () => {
    const r = rig(); r.set.renderer = SOFT; r.set.caps = meh;
    const hz = make(r);
    await withSwitch(true, async () => {
      hz.request(motion, 'full');
      await runIdle(r);
      r.videos[0]!.decode();
      await settle();
      assert.equal(hz.status(), 'ready');
    });
    hz.request(motion, 'full');
    assert.equal(hz.status(), 'still');
    assert.equal(r.videos[0]!.src, '');
  });

  it('asks again when the switch is turned on after a still answer for the same loop', async () => {
    const r = rig(); r.set.renderer = SOFT;
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    assert.equal(hz.status(), 'still');
    await withSwitch(true, async () => {
      hz.request(motion, 'full');
      await runIdle(r);
      assert.equal(hz.status(), 'loading');
    });
  });
});
