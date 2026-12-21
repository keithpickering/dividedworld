/**
 * Acceptance, Task 4: the haze's switch for a software renderer (docs/plans/2026-12-21-effects-deck-plan.md).
 * Drives createHazeMotion with a fake env and fake video written here.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as hz from './haze-motion.ts';

type Info = { supported: boolean; smooth: boolean; powerEfficient: boolean };
const SOFT_INFO: Info = { supported: true, smooth: true, powerEfficient: false };
const SWIFTSHADER = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)';
const A = { src: '/w.av1.webm', codec: 'av01.0.08M.08', bitrate: 300000 };
const B = { src: '/w.vp9.webm', codec: 'vp09.00.50.08', bitrate: 310000 };
const loop = (sources: any[]): any => ({ sources, seconds: 24, fps: 24, width: 1440, height: 1586, view: { width: 1440, height: 676 }, layers: [] });
const WIDE = loop([A, B]);

class FakeVideo {
  muted = false; loop = false; playsInline = false; preload = ''; src = ''; currentTime = 0; paused = true; readyState = 0;
  listeners: Record<string, (() => void)[]> = {};
  play() {}
  pause() {}
  addEventListener(type: string, l: () => void) { (this.listeners[type] ??= []).push(l); }
  removeEventListener(type: string, l: () => void) { this.listeners[type] = (this.listeners[type] ?? []).filter((x) => x !== l); }
  fire(type: string) { for (const l of [...(this.listeners[type] ?? [])]) l(); }
}

function harness(opts: { answers?: Record<string, Info>; webgl?: { renderer: string | null } | null; mark?: 'reduce' | 'full' | null } = {}) {
  const videos: FakeVideo[] = [];
  const answers = opts.answers ?? {};
  const env: any = {
    hidden: () => false,
    onVisibility: () => () => {},
    motionMark: () => opts.mark ?? null,
    matches: () => false,
    decodingInfo: (config: any) => {
      const codec = /codecs="([^"]+)"/.exec(config.video.contentType)?.[1] ?? '';
      return Promise.resolve(answers[codec] ?? SOFT_INFO);
    },
    webgl: () => (opts.webgl === undefined ? { renderer: SWIFTSHADER } : opts.webgl),
    idle: (cb: () => void) => cb(),
    setTimeout: () => 1,
    clearTimeout: () => {},
    raf: () => 0,
    caf: () => {},
    createVideo: () => { const v = new FakeVideo(); videos.push(v); return v; },
  };
  return { hm: hz.createHazeMotion(env), videos };
}
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };

async function run(on: boolean, opts: Parameters<typeof harness>[0], body: (h: ReturnType<typeof harness>) => Promise<void>) {
  hz.allowSoftwareMotion(on);
  const h = harness(opts);
  try { await body(h); } finally { h.hm.dispose(); hz.allowSoftwareMotion(false); }
}

test('softwareMotionAllowed() is false until allowSoftwareMotion(true), and false again after allowSoftwareMotion(false)', () => {
  assert.equal(hz.softwareMotionAllowed(), false);
  try {
    hz.allowSoftwareMotion(true);
    assert.equal(hz.softwareMotionAllowed(), true);
  } finally { hz.allowSoftwareMotion(false); }
  assert.equal(hz.softwareMotionAllowed(), false);
});

test('with the switch off, a software renderer ends still and makes no video [holds]', () => run(false, {}, async ({ hm, videos }) => {
  hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.equal(hm.status(), 'still');
  assert.equal(videos.length, 0);
  assert.equal(hm.video(), null);
}));

test('with the switch on, a software renderer leaves still: loading, then ready once the video presents a frame, and video() is not null', () => run(true, {}, async ({ hm, videos }) => {
  hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.equal(hm.status(), 'loading');
  assert.equal(videos.length, 1);
  videos[0]!.fire('loadeddata');
  assert.equal(hm.status(), 'ready');
  assert.notEqual(hm.video(), null);
}));

test('with the switch on, a source answered supported: false is not taken (the next is)', () => run(true, {
  answers: { [A.codec]: { supported: false, smooth: true, powerEfficient: true } },
}, async ({ hm, videos }) => {
  hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.equal(videos.length, 1, 'the loop is taken from its second source');
  assert.equal(videos[0]!.src, B.src);
}));

test('with the switch on, a loop whose only source is unsupported ends still', () => run(true, {
  answers: { [A.codec]: { supported: false, smooth: true, powerEfficient: true } },
}, async ({ hm, videos }) => {
  // A guard that the switch is what lets the software renderer through: the same renderer with a supported source plays.
  const ok = harness();
  ok.hm.request({ wide: loop([B]) }, 'full');
  await flush();
  assert.equal(ok.videos.length, 1);
  ok.hm.dispose();
  hm.request({ wide: loop([A]) }, 'full');
  await flush();
  assert.equal(hm.status(), 'still');
  assert.equal(videos.length, 0);
}));

test('with the switch on, env.webgl() answering null ends still', () => run(true, { webgl: null }, async ({ hm, videos }) => {
  // The same environment with a software renderer plays, so it is the missing WebGL that ends it.
  const ok = harness();
  ok.hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.equal(ok.hm.status(), 'loading');
  ok.hm.dispose();
  hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.equal(hm.status(), 'still');
  assert.equal(videos.length, 0);
}));

test('with the switch on, reduced motion ends still', () => run(true, { mark: 'reduce' }, async ({ hm, videos }) => {
  const ok = harness();
  ok.hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.equal(ok.hm.status(), 'loading');
  ok.hm.dispose();
  hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.equal(hm.status(), 'still');
  assert.equal(videos.length, 0);
}));

test('turning the switch on after a controller settled still for a software renderer, then asking again with the same loop, leaves still', async () => {
  hz.allowSoftwareMotion(false);
  const { hm, videos } = harness();
  try {
    hm.request({ wide: WIDE }, 'full');
    await flush();
    assert.equal(hm.status(), 'still');
    hz.allowSoftwareMotion(true);
    hm.request({ wide: WIDE }, 'full');
    await flush();
    assert.notEqual(hm.status(), 'still');
    assert.equal(videos.length, 1);
  } finally { hm.dispose(); hz.allowSoftwareMotion(false); }
});
