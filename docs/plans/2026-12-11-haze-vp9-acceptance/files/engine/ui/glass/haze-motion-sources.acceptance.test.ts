/**
 * Acceptance, Task 3 (engine): the engine plays the first source the device decodes well (docs/plans/2026-12-11-haze-vp9-plan.md).
 * Drives createHazeMotion with a fake env and fake video written here.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as hz from './haze-motion.ts';

type Info = { supported: boolean; smooth: boolean; powerEfficient: boolean };
type Answer = Info | 'reject' | 'throw';
const YES: Info = { supported: true, smooth: true, powerEfficient: true };
const A = { src: '/w.av1.webm', codec: 'av01.0.08M.08', bitrate: 300000 };
const B = { src: '/w.vp9.webm', codec: 'vp09.00.50.08', bitrate: 310000 };
const NA = { src: '/n.av1.webm', codec: 'av01.0.04M.08', bitrate: 100000 };
const NB = { src: '/n.vp9.webm', codec: 'vp09.00.30.08', bitrate: 110000 };
const NARROW_QUERY = '(max-width: 599.98px)';

const loop = (sources: any[], width = 1440, height = 1586): any => ({ sources, seconds: 24, fps: 24, width, height, view: { width, height: 676 }, layers: [] });
const WIDE = loop([A, B]);
const NARROW = loop([NA, NB], 442, 1184);

class FakeVideo {
  muted = false; loop = false; playsInline = false; preload = ''; src = ''; currentTime = 0; paused = true; readyState = 0;
  listeners: Record<string, (() => void)[]> = {};
  play() {}
  pause() {}
  addEventListener(type: string, l: () => void) { (this.listeners[type] ??= []).push(l); }
  removeEventListener(type: string, l: () => void) { this.listeners[type] = (this.listeners[type] ?? []).filter((x) => x !== l); }
  fire(type: string) { for (const l of [...(this.listeners[type] ?? [])]) l(); }
}

function harness(opts: { answers?: Record<string, Answer>; matches?: (q: string) => boolean; noDecodingInfo?: boolean } = {}) {
  const calls: any[] = [];
  const videos: FakeVideo[] = [];
  const timers: { cb: () => void; ms: number }[] = [];
  const answers = opts.answers ?? {};
  const matches = opts.matches ?? (() => false);
  const env: any = {
    hidden: () => false,
    onVisibility: () => () => {},
    motionMark: () => null,
    matches,
    decodingInfo: opts.noDecodingInfo ? null : (config: any) => {
      calls.push(config);
      const codec = /codecs="([^"]+)"/.exec(config.video.contentType)?.[1] ?? '';
      const a = answers[codec] ?? YES;
      if (a === 'throw') throw new Error('no');
      if (a === 'reject') return Promise.reject(new Error('no'));
      return Promise.resolve(a);
    },
    webgl: () => ({ renderer: 'ANGLE (NVIDIA)' }),
    idle: (cb: () => void) => cb(),
    setTimeout: (cb: () => void, ms: number) => { timers.push({ cb, ms }); return timers.length; },
    clearTimeout: () => {},
    raf: () => 0,
    caf: () => {},
    createVideo: () => { const v = new FakeVideo(); videos.push(v); return v; },
  };
  const hm = hz.createHazeMotion(env);
  return { hm, calls, videos, timers };
}
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const config = (motion: any, s: any) => ({ type: 'file', video: { contentType: `video/webm; codecs="${s.codec}"`, width: motion.width, height: motion.height, framerate: motion.fps, bitrate: s.bitrate } });

/** Runs `body` and lets go of the controller after. */
async function run(opts: Parameters<typeof harness>[0], body: (h: ReturnType<typeof harness>) => Promise<void>) {
  const h = harness(opts);
  try { await body(h); } finally { h.hm.dispose(); }
}

/** One row of the spec's table. */
function row(name: string, a: Answer, b: Answer | null, asked: any[], src: string | null) {
  test(name, () => run({ answers: { [A.codec]: a, ...(b ? { [B.codec]: b } : {}) } }, async ({ hm, calls, videos }) => {
    hm.request({ wide: WIDE }, 'full');
    await flush();
    assert.deepEqual(calls, asked.map((s) => config(WIDE, s)));
    if (src === null) {
      assert.equal(videos.length, 0);
      assert.equal(hm.status(), 'still');
      return;
    }
    assert.equal(videos.length, 1);
    assert.equal(videos[0]!.src, src);
    videos[0]!.fire('loadeddata');
    assert.equal(hm.status(), 'ready');
    assert.equal(hm.video(), videos[0]!);
    assert.equal(hm.motion(), WIDE);
  }));
}

row('A all true: only A is asked and its src is played', YES, YES, [A], '/w.av1.webm');
row('A powerEfficient false: A then B, B is played', { ...YES, powerEfficient: false }, YES, [A, B], '/w.vp9.webm');
row('A supported false: A then B, B is played', { ...YES, supported: false }, YES, [A, B], '/w.vp9.webm');
row('A rejects: A then B, B is played', 'reject', YES, [A, B], '/w.vp9.webm');
row('A smooth false and B powerEfficient false: both asked, no video, still', { ...YES, smooth: false }, { ...YES, powerEfficient: false }, [A, B], null);
row('A all true, B not asked: A only', YES, null, [A], '/w.av1.webm');

test('A throws from decodingInfo: A then B, B is played', () => run({ answers: { [A.codec]: 'throw' } }, async ({ hm, calls, videos }) => {
  hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.deepEqual(calls, [config(WIDE, A), config(WIDE, B)]);
  assert.equal(videos.length, 1);
  assert.equal(videos[0]!.src, '/w.vp9.webm');
}));

test('no sources: no decodingInfo call, no video, still', () => run({}, async ({ hm, calls, videos }) => {
  hm.request({ wide: loop([]) }, 'full');
  await flush();
  assert.equal(calls.length, 0);
  assert.equal(videos.length, 0);
  assert.equal(hm.status(), 'still');
}));

test('reduced motion: no decodingInfo call, no video, still [holds]', () => run({ matches: (q) => q === '(prefers-reduced-motion: reduce)' }, async ({ hm, calls, videos }) => {
  hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.equal(calls.length, 0);
  assert.equal(videos.length, 0);
  assert.equal(hm.status(), 'still');
}));

test('decodingInfo null: no video, still (and with it present the same loop plays its first source)', async () => {
  await run({ noDecodingInfo: true }, async ({ hm, videos }) => {
    hm.request({ wide: WIDE }, 'full');
    await flush();
    assert.equal(videos.length, 0);
    assert.equal(hm.status(), 'still');
  });
  await run({}, async ({ hm, videos }) => {
    hm.request({ wide: WIDE }, 'full');
    await flush();
    assert.equal(videos.length, 1);
    assert.equal(videos[0]!.src, '/w.av1.webm');
  });
});

test('error before loadeddata: failed, no second video for B, and a later request makes none', () => run({}, async ({ hm, calls, videos }) => {
  hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.equal(videos.length, 1);
  assert.equal(videos[0]!.src, '/w.av1.webm');
  videos[0]!.fire('error');
  await flush();
  assert.equal(hm.status(), 'failed');
  assert.equal(videos.length, 1);
  hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.equal(hm.status(), 'failed');
  assert.equal(videos.length, 1);
  assert.equal(calls.length, 1);
}));

test('no loadeddata within FIRST_FRAME_MS: failed, no second video', () => run({}, async ({ hm, videos, timers }) => {
  hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.equal(videos.length, 1);
  assert.equal(videos[0]!.src, '/w.av1.webm');
  const stall = timers.find((t) => t.ms === hz.FIRST_FRAME_MS);
  assert.ok(stall, 'a timer of FIRST_FRAME_MS was set');
  stall.cb();
  await flush();
  assert.equal(hm.status(), 'failed');
  assert.equal(videos.length, 1);
}));

test('request again with the same loop and level after ready: no new decodingInfo call and no new video', () => run({}, async ({ hm, calls, videos }) => {
  hm.request({ wide: WIDE }, 'full');
  await flush();
  videos[0]!.fire('loadeddata');
  assert.equal(hm.status(), 'ready');
  assert.equal(videos[0]!.src, '/w.av1.webm');
  hm.request({ wide: WIDE }, 'full');
  await flush();
  assert.equal(calls.length, 1);
  assert.equal(videos.length, 1);
  assert.equal(hm.status(), 'ready');
}));

test('a narrow window checks narrow.sources, not wide\'s', () => run({ matches: (q) => q === NARROW_QUERY }, async ({ hm, calls, videos }) => {
  hm.request({ wide: WIDE, narrow: NARROW }, 'full');
  await flush();
  assert.deepEqual(calls, [config(NARROW, NA)]);
  assert.equal(videos.length, 1);
  assert.equal(videos[0]!.src, '/n.av1.webm');
  videos[0]!.fire('loadeddata');
  assert.equal(hm.motion(), NARROW);
}));

test('haze-motion exports no av1CodecFor', () => {
  assert.equal('av1CodecFor' in hz, false);
});
