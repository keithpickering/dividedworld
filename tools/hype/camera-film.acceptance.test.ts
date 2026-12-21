/**
 * Acceptance, Task 5: the camera's mouse and its video clock (docs/plans/2026-12-21-effects-deck-plan.md).
 * Drives a real headless camera on data: pages.
 */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { openCamera } from './camera.mjs';

const CLIP = fileURLToPath(new URL('../../instances/divided-world/ui/haze-motion/wide.vp9.webm', import.meta.url));
const CLIP_URL = 'https://deck.example/wide.vp9.webm';
const serve = { [CLIP_URL]: { file: CLIP, type: 'video/webm' } };
const dataUrl = (html: string) => 'data:text/html,' + encodeURIComponent(html);
const HOVER = "[matchMedia('(hover: hover)').matches, matchMedia('(pointer: fine)').matches, matchMedia('(any-hover: hover)').matches, matchMedia('(any-pointer: fine)').matches]";

test('openCamera({ pointer: "mouse" }): hover, fine pointer, any-hover and any-pointer all match', { timeout: 60_000 }, async () => {
  const cam = await openCamera({ url: dataUrl('<!doctype html><body>x'), css: { width: 320, height: 240 }, scale: 1, pointer: 'mouse' } as any);
  try {
    await cam.until("document.readyState === 'complete'", { timeout: 20_000 });
    assert.deepEqual(await cam.evaluate(HOVER), [true, true, true, true]);
  } finally { await cam.close(); }
});

test('without the pointer option, (hover: hover) does not match [holds]', { timeout: 60_000 }, async () => {
  const cam = await openCamera({ url: dataUrl('<!doctype html><body>x'), css: { width: 320, height: 240 }, scale: 1 });
  try {
    await cam.until("document.readyState === 'complete'", { timeout: 20_000 });
    assert.equal(await cam.evaluate("matchMedia('(hover: hover)').matches"), false);
  } finally { await cam.close(); }
});

const VIDEO_PAGE = `<!doctype html><body><script>
const v = document.createElement('video');
v.muted = true; v.loop = true; v.src = ${JSON.stringify(CLIP_URL)};
document.body.append(v);
window.v = v; window.mediaTimes = [];
const cb = (now, meta) => { window.mediaTimes.push(meta.mediaTime); v.requestVideoFrameCallback(cb); };
v.requestVideoFrameCallback(cb);
v.play();
</script>`;

async function filmedVideo(body: (cam: Awaited<ReturnType<typeof openCamera>>) => Promise<void>) {
  const cam = await openCamera({ url: dataUrl(VIDEO_PAGE), css: { width: 320, height: 240 }, scale: 1, fps: 60, videos: 'film', serve } as any);
  try {
    await cam.until('window.v && window.v.readyState >= 3', { timeout: 30_000 });
    await cam.freeze();
    await body(cam);
  } finally { await cam.close(); }
}

// On the base camera the video already follows the film's clock on this machine, so the clock case and the paused case hold there and are marked
// [holds]; they guard that behavior as the build changes the camera. The base's callbacks come about 70 in 150 frames, so the case that wants
// one on every filmed frame is red on it.

test('videos: film: after filmed frame n the video\'s currentTime is t0 + n / 60, wrapped by the clip, within 1/24 s, and it is not paused [holds]', { timeout: 100_000 }, () => filmedVideo(async (cam) => {
  const duration = (await cam.evaluate('v.duration')) as number;
  assert.ok(duration > 1, 'the clip has loaded');
  const t0 = (await cam.evaluate('v.currentTime')) as number;
  for (let n = 1; n <= 150; n++) {
    await cam.frame(true);
    const [t, paused] = (await cam.evaluate('[v.currentTime, v.paused]')) as [number, boolean];
    const d = (((t - t0 - n / 60) % duration) + duration) % duration;
    assert.ok(Math.min(d, duration - d) <= 1 / 24, `after frame ${n} currentTime is ${t}, expected ${(t0 + n / 60) % duration} ± 1/24`);
    assert.equal(paused, false, `paused reads true after frame ${n}`);
  }
}));

test('videos: film: a requestVideoFrameCallback the page keeps asking for is called on every filmed frame, with a mediaTime of t0 + n / 60 (wrapped, within 1/24 s)', { timeout: 100_000 }, () => filmedVideo(async (cam) => {
  const duration = (await cam.evaluate('v.duration')) as number;
  const t0 = (await cam.evaluate('v.currentTime')) as number;
  let calls = (await cam.evaluate('mediaTimes.length')) as number;
  for (let n = 1; n <= 150; n++) {
    await cam.frame(true);
    const [count, last] = (await cam.evaluate('[mediaTimes.length, mediaTimes[mediaTimes.length - 1]]')) as [number, number];
    assert.ok(count > calls, `the callback was not called on filmed frame ${n}`);
    calls = count;
    const d = (((last - t0 - n / 60) % duration) + duration) % duration;
    assert.ok(Math.min(d, duration - d) <= 1 / 24, `on frame ${n} the callback got mediaTime ${last}, expected ${(t0 + n / 60) % duration} ± 1/24`);
  }
}));

test('videos: film: a video the page paused stays at the currentTime it was paused at across 30 filmed frames [holds]', { timeout: 100_000 }, () => filmedVideo(async (cam) => {
  for (let i = 0; i < 5; i++) await cam.frame(true);
  await cam.evaluate('v.pause()');
  const at = (await cam.evaluate('v.currentTime')) as number;
  for (let i = 0; i < 30; i++) await cam.frame(true);
  assert.equal(await cam.evaluate('v.currentTime'), at);
}));
