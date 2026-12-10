/**
 * The haze's loop on the page (the haze in motion plan, Task 4): whether it can play, when it loads, and the one video every canvas shares. The stand-ins
 * are the browser's: a video that plays and announces frames, MediaCapabilities, a WebGL probe, the idle callback and the clock. What the pixels look like is
 * e2e/haze-motion.spec.ts's. Nothing is announced to a canvas that is held (glass/smoke-hold.ts), while the document is hidden, or while no canvas that is
 * not held is subscribed; the video pauses for each of those and resumes from where it stood.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test as it } from 'node:test';
import type { FieldMotion } from '../types.ts';
import { av1CodecFor, browserEnv, createHazeMotion, IDLE_TIMEOUT_MS, isSoftwareRenderer, type HazeMotionEnv, type VideoLike } from './haze-motion.ts';
import { CHROME_LAYER, holdSmoke, PAGE_LAYER } from './smoke-hold.ts';

const wide: FieldMotion = { src: '/wide.webm', seconds: 24, fps: 24, width: 1080, height: 1500, view: { width: 1440, height: 900 }, layers: [] };
const narrow: FieldMotion = { ...wide, src: '/narrow.webm', width: 480, height: 800 };

class FakeVideo implements VideoLike {
  muted = false; loop = false; playsInline = false; preload = ''; src = ''; currentTime = 0; paused = true; readyState = 0;
  plays = 0; pauses = 0;
  readonly opts: { playRejects: boolean };
  constructor(opts: { playRejects: boolean }) { this.opts = opts; }
  private listeners = new Map<string, Set<() => void>>();
  private frameCallbacks: (() => void)[] = [];
  addEventListener(t: string, f: () => void) { (this.listeners.get(t) ?? this.listeners.set(t, new Set()).get(t)!).add(f); }
  removeEventListener(t: string, f: () => void) { this.listeners.get(t)?.delete(f); }
  play() { this.paused = false; this.plays++; return this.opts.playRejects ? Promise.reject(new Error('AbortError')) : Promise.resolve(); }
  pause() { this.paused = true; this.pauses++; }
  requestVideoFrameCallback(cb: () => void) { this.frameCallbacks.push(cb); return this.frameCallbacks.length; }
  cancelVideoFrameCallback() { this.frameCallbacks = []; }
  emit(t: string) { for (const f of [...(this.listeners.get(t) ?? [])]) f(); }
  /** The first frame is decoded. */
  decode() { this.readyState = 2; this.emit('loadeddata'); }
  /** A frame is presented at `t` seconds. */
  present(t: number) { this.currentTime = t; const cbs = this.frameCallbacks; this.frameCallbacks = []; for (const cb of cbs) cb(); }
}

interface Rig { env: HazeMotionEnv; videos: FakeVideo[]; idle: (() => void)[]; timers: Map<number, () => void>; set: { hidden: boolean; mark: string | null; reduce: boolean; narrow: boolean; renderer: string | null; gl: boolean; glThrows: boolean; glCalls: number; createThrows: boolean; playRejects: boolean; caps: { supported: boolean; smooth: boolean; powerEfficient: boolean } | 'throws'; hold: Promise<void> | null; visibility: (() => void)[] }; asked: unknown[] }

function rig(): Rig {
  const videos: FakeVideo[] = [];
  const idle: (() => void)[] = [];
  const timers = new Map<number, () => void>();
  let next = 1;
  const asked: unknown[] = [];
  const set: Rig['set'] = { hidden: false, mark: null, reduce: false, narrow: false, renderer: 'ANGLE (NVIDIA GeForce)', gl: true, glThrows: false, glCalls: 0, createThrows: false, playRejects: false, caps: { supported: true, smooth: true, powerEfficient: true }, hold: null, visibility: [] };
  const env: HazeMotionEnv = {
    hidden: () => set.hidden,
    onVisibility: (cb) => { set.visibility.push(cb); return () => { set.visibility.splice(set.visibility.indexOf(cb), 1); }; },
    motionMark: () => set.mark,
    matches: (q) => (q.includes('prefers-reduced-motion') ? set.reduce : q === '(max-width: 599.98px)' ? set.narrow : false),
    decodingInfo: async (config) => { asked.push(config); if (set.hold) await set.hold; if (set.caps === 'throws') throw new Error('no'); return set.caps; },
    webgl: () => { set.glCalls++; if (set.glThrows) throw new Error('getContext'); return set.gl ? { renderer: set.renderer } : null; },
    idle: (cb) => { idle.push(cb); },
    setTimeout: (cb) => { const id = next++; timers.set(id, cb); return id; },
    clearTimeout: (id) => { timers.delete(id as number); },
    raf: (cb) => { const id = next++; timers.set(id, cb); return id; },
    caf: (id) => { timers.delete(id as number); },
    createVideo: () => { if (set.createThrows) throw new Error('no video'); const v = new FakeVideo(set); videos.push(v); return v; },
  };
  return { env, videos, idle, timers, set, asked };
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
    assert.deepEqual([v.muted, v.loop, v.playsInline], [true, true, true]);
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
    assert.deepEqual([hz.status(), r.videos[1]!.src, hz.motion()?.src], ['ready', '/narrow.webm', '/narrow.webm']);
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
