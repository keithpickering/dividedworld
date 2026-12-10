/**
 * The haze's loop on the page (the haze in motion plan, Task 4): whether it can play, when it loads, and the one video every canvas shares. The stand-ins
 * are the browser's: a video that plays and announces frames, MediaCapabilities, a WebGL probe, the idle callback and the clock. What the pixels look like is
 * e2e/haze-motion.spec.ts's. Nothing is announced to a canvas that is held (glass/smoke-hold.ts), while the document is hidden, or while no canvas that is
 * not held is subscribed; the video pauses for each of those and resumes from where it stood.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test as it } from 'node:test';
import type { FieldMotion } from '../types.ts';
import { av1CodecFor, createHazeMotion, isSoftwareRenderer, type HazeMotionEnv, type VideoLike } from './haze-motion.ts';
import { holdSmoke, isFullyHeld, isLayerHeld, PAGE_LAYER } from './smoke-hold.ts';

const wide: FieldMotion = { src: '/wide.webm', seconds: 24, fps: 24, width: 1080, height: 1500, view: { width: 1440, height: 900 }, layers: [] };
const narrow: FieldMotion = { ...wide, src: '/narrow.webm', width: 480, height: 800 };

class FakeVideo implements VideoLike {
  muted = false; loop = false; playsInline = false; preload = ''; src = ''; currentTime = 0; paused = true; readyState = 0;
  plays = 0; pauses = 0;
  private listeners = new Map<string, Set<() => void>>();
  private frameCallbacks: (() => void)[] = [];
  addEventListener(t: string, f: () => void) { (this.listeners.get(t) ?? this.listeners.set(t, new Set()).get(t)!).add(f); }
  removeEventListener(t: string, f: () => void) { this.listeners.get(t)?.delete(f); }
  play() { this.paused = false; this.plays++; return Promise.resolve(); }
  pause() { this.paused = true; this.pauses++; }
  requestVideoFrameCallback(cb: () => void) { this.frameCallbacks.push(cb); return this.frameCallbacks.length; }
  cancelVideoFrameCallback() { this.frameCallbacks = []; }
  emit(t: string) { for (const f of [...(this.listeners.get(t) ?? [])]) f(); }
  /** The first frame is decoded. */
  decode() { this.readyState = 2; this.emit('loadeddata'); }
  /** A frame is presented at `t` seconds. */
  present(t: number) { this.currentTime = t; const cbs = this.frameCallbacks; this.frameCallbacks = []; for (const cb of cbs) cb(); }
}

interface Rig { env: HazeMotionEnv; videos: FakeVideo[]; idle: (() => void)[]; timers: Map<number, () => void>; set: { hidden: boolean; mark: string | null; reduce: boolean; narrow: boolean; renderer: string | null; gl: boolean; caps: { supported: boolean; smooth: boolean; powerEfficient: boolean } | 'throws' | 'missing'; visibility: (() => void)[] }; asked: unknown[] }

function rig(): Rig {
  const videos: FakeVideo[] = [];
  const idle: (() => void)[] = [];
  const timers = new Map<number, () => void>();
  let next = 1;
  const asked: unknown[] = [];
  const set: Rig['set'] = { hidden: false, mark: null, reduce: false, narrow: false, renderer: 'ANGLE (NVIDIA GeForce)', gl: true, caps: { supported: true, smooth: true, powerEfficient: true }, visibility: [] };
  const env: HazeMotionEnv = {
    hidden: () => set.hidden,
    onVisibility: (cb) => { set.visibility.push(cb); return () => { set.visibility.splice(set.visibility.indexOf(cb), 1); }; },
    motionMark: () => set.mark,
    matches: (q) => (q.includes('prefers-reduced-motion') ? set.reduce : q === '(max-width: 599.98px)' ? set.narrow : false),
    decodingInfo: set.caps === 'missing' ? null : async (config) => { asked.push(config); if (set.caps === 'throws') throw new Error('no'); return set.caps as never; },
    webgl: () => (set.gl ? { renderer: set.renderer } : null),
    idle: (cb) => { idle.push(cb); },
    setTimeout: (cb) => { const id = next++; timers.set(id, cb); return id; },
    clearTimeout: (id) => { timers.delete(id as number); },
    raf: (cb) => { const id = next++; timers.set(id, cb); return id; },
    caf: (id) => { timers.delete(id as number); },
    createVideo: () => { const v = new FakeVideo(); videos.push(v); return v; },
  };
  const r = { env, videos, idle, timers, set, asked } as Rig;
  // `set.caps` is read when the env is built; rebuild decodingInfo so a test may set it before its first request.
  (env as { decodingInfo: HazeMotionEnv['decodingInfo'] }).decodingInfo = async (config) => {
    asked.push(config);
    if (set.caps === 'missing') throw new Error('missing');
    if (set.caps === 'throws') throw new Error('no');
    return set.caps;
  };
  return r;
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

describe('av1CodecFor', () => {
  it('names the level that holds the loop\'s size', () => {
    assert.equal(av1CodecFor(1080, 1500), 'av01.0.08M.08');
    assert.equal(av1CodecFor(480, 800), 'av01.0.04M.08');
  });
});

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
      const asked = r.asked[0] as { type: string; video: { contentType: string; width: number; height: number; framerate: number } };
      assert.equal(asked.type, 'file');
      assert.deepEqual([asked.video.contentType, asked.video.width, asked.video.height, asked.video.framerate], ['video/webm; codecs="av01.0.08M.08"', 1080, 1500, 24]);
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
    assert.deepEqual([v.muted, v.loop, v.playsInline], [true, true, true]);
  });

  it('is let go when the player turns the smoke off, and never fetched again until asked', async () => {
    const r = rig();
    const hz = await playing(r);
    hz.request(motion, 'off');
    assert.equal(hz.status(), 'still');
    assert.equal(r.videos[0]!.src, '');
  });

  it('stays still, and does not retry, when the video errors before its first frame', async () => {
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

  it('stays still when it stalls before its first frame', async () => {
    const r = rig();
    const hz = make(r);
    hz.request(motion, 'full');
    await runIdle(r);
    for (const cb of [...r.timers.values()]) cb();
    assert.equal(hz.status(), 'failed');
    hz.request(motion, 'full');
    await runIdle(r);
    assert.equal(r.videos.length, 1);
  });

  it('goes back to still if the video errors once it is playing', async () => {
    const r = rig();
    const hz = await playing(r);
    r.videos[0]!.emit('error');
    assert.equal(hz.status(), 'failed');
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

  it('pauses with only held subscribers: a modal over a page with no canvas inside it', () => {
    hz.subscribe(PAGE_LAYER, (f: number) => frames.page.push(f));
    r.videos[0]!.present(1);
    frames.page.length = 0;
    hold({ kind: 'modal', layer: 'm1' });
    assert.equal(r.videos[0]!.paused, true);
    r.videos[0]!.present(2);
    assert.deepEqual(frames.page, []);
  });

  it('under a modal hold, a canvas inside the modal is announced frames and the page\'s is not', () => {
    hz.subscribe(PAGE_LAYER, (f: number) => frames.page.push(f));
    r.videos[0]!.present(1);
    const release = hold({ kind: 'modal', layer: 'm1' });
    hz.subscribe('m1', (f: number) => frames.modal.push(f));
    frames.page.length = 0; frames.modal.length = 0;
    assert.equal(r.videos[0]!.paused, false);
    r.videos[0]!.present(2);
    r.videos[0]!.present(2.5);
    assert.deepEqual(frames.page, []);
    assert.deepEqual(frames.modal, [48, 60]);
    release();
    assert.deepEqual(frames.page, [60]);
  });

  it('a modal over a modal holds the first\'s canvas, and a full hold holds the modal\'s own', () => {
    hz.subscribe('m1', (f: number) => frames.page.push(f));
    hz.subscribe('m2', (f: number) => frames.modal.push(f));
    hold({ kind: 'modal', layer: 'm1' });
    hold({ kind: 'modal', layer: 'm2' });
    frames.page.length = 0; frames.modal.length = 0;
    r.videos[0]!.present(1);
    assert.deepEqual([frames.page, frames.modal], [[], [24]]);
    hold({ kind: 'full' });
    r.videos[0]!.present(2);
    assert.deepEqual([frames.page, frames.modal], [[], [24]]);
    assert.equal(r.videos[0]!.paused, true);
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

describe('which layer a hold holds', () => {
  it('holds nothing with no hold, everything under a full hold, and all but the newest modal\'s own layer under modal holds', () => {
    assert.equal(isLayerHeld(PAGE_LAYER), false);
    const a = hold({ kind: 'modal', layer: 'a' });
    assert.deepEqual([isLayerHeld(PAGE_LAYER), isLayerHeld('a'), isFullyHeld()], [true, false, false]);
    hold({ kind: 'modal', layer: 'b' });
    assert.deepEqual([isLayerHeld('a'), isLayerHeld('b')], [true, false]);
    a();
    assert.deepEqual([isLayerHeld('a'), isLayerHeld('b')], [true, false]);
    hold();
    assert.deepEqual([isLayerHeld('b'), isFullyHeld()], [true, true]);
  });
});
