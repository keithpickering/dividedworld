/**
 * The camera's video clock, on pictures (the plan's Task 5, issue #2158). A held video's picture, wherever the page draws it, is the clip's
 * frame at the media time the film puts it at: the same pixels Chromium's own decode gives for that frame. Each case drives a real headless
 * camera on a data: page, with the clip served at an https address as the acceptance test does.
 *
 * The reference is Chromium's own decode, taken from a second camera whose videos are NOT held: the clip is seeked natively on the wall
 * clock (a seek never finishes once the film's clock is paused), and the frame read back from a canvas. A frame is compared on a grid of
 * its pixels, per 8-bit channel. The tolerance is mean ≤ 1 and 99th percentile ≤ 3: ffmpeg's YUV→RGB rounds a level or two differently
 * from Chromium's (measured on this clip: mean 0.3, largest difference 1), while the next frame reads 0.5 apart and one twelve frames on 2.9, and the
 * cases assert that the picture is nearer its own frame than those.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { openCamera } from './camera.mjs';

type Cam = Awaited<ReturnType<typeof openCamera>>;

const CLIP = fileURLToPath(new URL('../../instances/divided-world/ui/haze-motion/wide.vp9.webm', import.meta.url));
const CLIP_URL = 'https://deck.example/wide.vp9.webm';
const serve = { [CLIP_URL]: { file: CLIP, type: 'video/webm' } };
const dataUrl = (html: string) => 'data:text/html,' + encodeURIComponent(html);
const W = 1440, H = 1586, FPS = 24, STEP = 20;

/** The page-side reader: the pixels of every STEP-th row and column of a canvas, as [r, g, b, ...]. */
const READ = `const read = (cv) => { const d = cv.getContext('2d').getImageData(0, 0, ${W}, ${H}).data, o = []; for (let y = 0; y < ${H}; y += ${STEP}) for (let x = 0; x < ${W}; x += ${STEP}) { const i = (y * ${W} + x) * 4; o.push(d[i], d[i + 1], d[i + 2]); } return o; };`;

/** The distance between two readings: mean and 99th percentile of the per-channel difference. */
function distance(a: number[], b: number[]) {
  assert.equal(a.length, b.length);
  const d = a.map((v, i) => Math.abs(v - b[i])).sort((x, y) => x - y);
  return { mean: d.reduce((s, v) => s + v, 0) / d.length, p99: d[Math.floor(d.length * 0.99)], max: d[d.length - 1] };
}
function assertSame(got: number[], want: number[], what: string) {
  const d = distance(got, want);
  assert.ok(d.mean <= 1 && d.p99 <= 3, `${what}: mean ${d.mean.toFixed(2)}, 99th percentile ${d.p99}, largest ${d.max} (allowed: mean ≤ 1, 99th ≤ 3)`);
  return d;
}
function assertApart(a: number[], b: number[], what: string) {
  const d = distance(a, b);
  assert.ok(d.mean > 2, `${what}: two frames apart read ${d.mean.toFixed(2)} apart on average, so the comparison cannot tell them`);
}

/** Chromium's own decode of the frames at `indexes`, from a camera that holds nothing, seeking on the wall clock. */
async function reference(indexes: number[]) {
  const html = `<!doctype html><body><video id="v" muted crossorigin="anonymous" preload="auto" src="${CLIP_URL}"></video><canvas id="c" width="${W}" height="${H}"></canvas><script>${READ}
    window.grab = (t) => new Promise((resolve) => { v.requestVideoFrameCallback(() => { c.getContext('2d').drawImage(v, 0, 0); resolve(read(c)); }); v.currentTime = t; });
  </script>`;
  const cam = await openCamera({ url: dataUrl(html), css: { width: 320, height: 240 }, scale: 1, serve });
  try {
    await cam.until('v.readyState >= 2', { timeout: 30_000 });
    const out: Record<number, number[]> = {};
    for (const index of indexes) {
      cam.evaluate(`window.got = null; grab(${(index + 0.5) / FPS}).then((o) => { window.got = o; })`).catch(() => {});
      await cam.until('window.got !== null && window.got !== undefined', { timeout: 30_000 });
      out[index] = (await cam.evaluate('window.got')) as number[];
    }
    return out;
  } finally { await cam.close(); }
}

/** A held camera on `html`, frozen once `ready` is true, handed to `body`. */
async function held(html: string, ready: string, body: (cam: Cam) => Promise<void>, css = { width: 320, height: 240 }) {
  const cam = await openCamera({ url: dataUrl(html), css, scale: 1, fps: 60, videos: 'film', serve });
  try {
    await cam.until(ready, { timeout: 30_000 });
    await cam.freeze();
    await body(cam);
  } finally { await cam.close(); }
}

const PLAYING = `<!doctype html><body><video id="v" muted loop src="${CLIP_URL}"></video><canvas id="c" width="${W}" height="${H}"></canvas><script>${READ}v.play();</script>`;

test('fidelity: after the freeze, drawImage(v) into a 2D canvas is the clip frame at the media time, as Chromium decodes it', { timeout: 90_000 }, async () => {
  let at = 0, got: number[] = [];
  await held(PLAYING, 'v.readyState >= 3', async (cam) => {
    for (let i = 0; i < 7; i++) await cam.frame(true);
    const r = (await cam.evaluate("(() => { c.getContext('2d').drawImage(v, 0, 0); return { t: v.currentTime, px: read(c) }; })()")) as { t: number; px: number[] };
    at = Math.floor(r.t * FPS + 1e-6); got = r.px;
  });
  const want = await reference([at, at + 1, at + 12]);
  assertSame(got, want[at], `frame ${at}`);
  assertApart(got, want[at + 12], `frames ${at} and ${at + 12}`);
  assert.ok(distance(got, want[at]).mean < distance(got, want[at + 1]).mean, `the picture is frame ${at}, and closer to it than to the next`);
});

test('the GL path: texImage2D and texSubImage2D of v read back through a framebuffer give that frame, and UNPACK_FLIP_Y_WEBGL turns it over', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body><video id="v" muted loop src="${CLIP_URL}"></video><canvas id="g" width="4" height="4"></canvas><script>
    v.play();
    window.upload = (how, flip) => {
      const gl = g.getContext('webgl2'), tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      if (how === 'image') gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
      else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ${W}, ${H}, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, v); }
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const px = new Uint8Array(${W} * ${H} * 4);
      gl.readPixels(0, 0, ${W}, ${H}, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const o = [];
      for (let y = 0; y < ${H}; y += ${STEP}) for (let x = 0; x < ${W}; x += ${STEP}) { const i = (y * ${W} + x) * 4; o.push(px[i], px[i + 1], px[i + 2]); }
      return { t: v.currentTime, px: o };
    };
  </script>`;
  let at = 0;
  const reads: Record<string, number[]> = {};
  await held(page, 'v.readyState >= 3', async (cam) => {
    for (let i = 0; i < 7; i++) await cam.frame(true);
    for (const [name, how, flip] of [['image', 'image', 0], ['sub', 'sub', 0], ['flipped', 'image', 1]] as const) {
      const r = (await cam.evaluate(`upload('${how}', ${flip})`)) as { t: number; px: number[] };
      at = Math.floor(r.t * FPS + 1e-6); reads[name] = r.px;
    }
  });
  const want = (await reference([at]))[at];
  assertSame(reads.image, want, `texImage2D of frame ${at}`);
  assertSame(reads.sub, want, `texSubImage2D of frame ${at}`);
  /* Turned over: the grid's rows run the other way (the grid is STEP-spaced, and H is a multiple of STEP only after the first row's offset, so compare row to row mirrored). */
  const cols = Math.ceil(W / STEP), rows = Math.ceil(H / STEP);
  const mirrored = (px: number[]) => { const o: number[] = []; for (let r = rows - 1; r >= 0; r--) o.push(...px.slice(r * cols * 3, (r + 1) * cols * 3)); return o; };
  assertApart(reads.flipped, reads.image, 'flipped and not');
  assert.ok(distance(mirrored(reads.flipped), reads.image).mean < distance(reads.flipped, reads.image).mean, 'the flipped upload is closer to the frame turned over than to the frame');
});

/*
 * A clip already decoded for one element is the same clip for the next: Tune It Out remounts its <video> (keyed by the channel) each time a
 * channel is shown again, and a remount must not wait on a decode that was done before it.
 */
test('a second element of a clip already decoded, mounted during the film, plays on the film\'s clock', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body><video id="v" muted loop src="${CLIP_URL}"></video><script>
    v.play();
    window.mount = (id) => { const w = document.createElement('video'); w.id = id; w.muted = true; w.loop = true; w.src = ${JSON.stringify(CLIP_URL)}; document.body.append(w); w.play(); window[id] = w; w.calls = 0; const cb = () => { w.calls++; w.requestVideoFrameCallback(cb); }; w.requestVideoFrameCallback(cb); };
  </script>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    /* After the freeze the first frame waits for the first element's decode, so by now the clip is decoded. */
    for (let i = 0; i < 5; i++) await cam.frame(true);
    await cam.evaluate("mount('a')");
    let n = 0;
    for (; n < 600 && !(await cam.evaluate('a.readyState >= 2 && a.currentTime > 0')); n++) await cam.frame(true);
    assert.ok(n < 600, 'the second element never came to play');
    const a0 = (await cam.evaluate('a.currentTime')) as number;
    const c0 = (await cam.evaluate('a.calls')) as number;
    for (let i = 1; i <= 30; i++) await cam.frame(true);
    const [a1, c1] = (await cam.evaluate('[a.currentTime, a.calls]')) as [number, number];
    assert.ok(Math.abs(a1 - a0 - 0.5) <= 1 / 24, `the second element moved ${a1 - a0} s in 30 frames, not 0.5`);
    assert.equal(c1 - c0, 30, 'its frame callback is called on each of the 30 frames');
  });
});

/* A video whose page gives it another source mid-film (the haze swaps its loop's source between the wide and the narrow) loads it natively, which needs the film's time: the film goes on while it does. */
test('a playing video given another source during the film loads it and plays it on the film\'s clock', { timeout: 90_000 }, async () => {
  const NARROW = 'https://deck.example/narrow.vp9.webm';
  const page = `<!doctype html><body><video id="v" muted loop src="${CLIP_URL}"></video><script>v.play();</script>`;
  const cam = await openCamera({ url: dataUrl(page), css: { width: 320, height: 240 }, scale: 1, fps: 60, videos: 'film', serve: { ...serve, [NARROW]: { file: CLIP.replace('wide.vp9', 'narrow.vp9'), type: 'video/webm' } } });
  try {
    await cam.until('v.readyState >= 3', { timeout: 30_000 });
    await cam.freeze();
    for (let i = 0; i < 5; i++) await cam.frame(true);
    await cam.evaluate(`v.src = ${JSON.stringify(NARROW)}; v.play();`);
    let n = 0;
    for (; n < 600 && !(await cam.evaluate('v.videoWidth === 442 && v.currentTime > 0')); n++) await cam.frame(true);
    assert.ok(n < 600, 'the new source never came to play');
    const t0 = (await cam.evaluate('v.currentTime')) as number;
    for (let i = 0; i < 30; i++) await cam.frame(true);
    const t1 = (await cam.evaluate('v.currentTime')) as number;
    assert.ok(Math.abs(t1 - t0 - 0.5) <= 1 / 24, `on its new source the video moved ${t1 - t0} s in 30 frames, not 0.5`);
  } finally { await cam.close(); }
});

/*
 * The browser needs the page's time to put up a video's first picture, and the freeze stops it (#2279). No frame is asked for before the
 * freeze here, so the picture has not been shown. It would be within a frame or two, so the page is made to say
 * "not yet" to the first 3 asks, and to keep its last answer.
 */
test('a freeze asked for before a loaded video has shown its first picture waits for it', { timeout: 90_000 }, async () => {
  const cam = await openCamera({ url: dataUrl(`<!doctype html><body><video id="v" muted src="${CLIP_URL}"></video>`), css: { width: 320, height: 240 }, scale: 1, fps: 60, videos: 'film', serve });
  try {
    for (const end = Date.now() + 30_000; !(await cam.evaluate("typeof v !== 'undefined' && v.readyState >= 2").catch(() => false));) {
      assert.ok(Date.now() < end, 'the video never loaded');
      await new Promise((r) => { setTimeout(r, 10); });
    }
    assert.equal(await cam.evaluate('window.__kbFilm.unshown()'), 1, 'its picture is loaded and not shown yet');
    await cam.evaluate(`(() => { const f = window.__kbFilm, real = f.unshown; let n = 0; f.unshown = () => (window.told = ++n <= 3 ? 1 : real()); })()`);
    await cam.freeze();
    assert.equal(await cam.evaluate('window.told'), 0, 'the freeze asked until the picture was shown');
    for (let i = 0; i < 5; i++) await cam.frame(true);
  } finally { await cam.close(); }
});

test('a freeze does not wait for a picture from a sound file in a <video>, which has none', { timeout: 90_000 }, async () => {
  /* Half a second of silence: a WAV header (8 kHz, 8-bit, mono) and its samples. */
  const wav = Buffer.alloc(44 + 4000, 128);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 4000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(4000, 40);
  await held(`<!doctype html><body><video id="v" muted preload="auto" src="data:audio/wav;base64,${wav.toString('base64')}"></video>`, 'v.readyState >= 2', async (cam) => {
    assert.equal(await cam.evaluate('v.videoWidth'), 0, 'the file has no picture');
    for (let i = 0; i < 5; i++) await cam.frame(true);
  });
});

test("a freeze that fails says why, not that the browser's socket closed", { timeout: 90_000 }, async () => {
  const cam = await openCamera({ url: dataUrl('<!doctype html><body>'), css: { width: 320, height: 240 }, scale: 1, fps: 60, init: ['window.requestAnimationFrame = () => 0;'] });
  try { await assert.rejects(cam.freeze(), /the page ran no animation frame in 600 frames/); } finally { await cam.close(); }
});

test('no loop: a clip played into its end reports ended, paused, a pause and an ended event once each, and stays put', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body><video id="v" muted src="${CLIP_URL}"></video><script>
    window.ev = [];
    for (const t of ['play', 'playing', 'pause', 'ended', 'seeking', 'seeked']) v.addEventListener(t, () => ev.push(t));
  </script>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    const duration = (await cam.evaluate('v.duration')) as number;
    await cam.evaluate(`v.currentTime = v.duration - 0.2; v.play();`);
    for (let i = 0; i < 6; i++) await cam.frame(true);
    assert.equal(await cam.evaluate('[v.ended, v.paused]').then((x) => JSON.stringify(x)), '[false,false]', 'not at the end after 6 frames of a 0.2 s run');
    for (let i = 0; i < 12; i++) await cam.frame(true);
    const state = (await cam.evaluate('({ ended: v.ended, paused: v.paused, t: v.currentTime, ev: ev.slice() })')) as { ended: boolean; paused: boolean; t: number; ev: string[] };
    assert.equal(state.ended, true);
    assert.equal(state.paused, true);
    assert.equal(state.t, duration);
    assert.deepEqual(state.ev, ['seeking', 'seeked', 'play', 'playing', 'pause', 'ended']);
    for (let i = 0; i < 30; i++) await cam.frame(true);
    const later = (await cam.evaluate('({ ended: v.ended, paused: v.paused, t: v.currentTime, ev: ev.slice() })')) as typeof state;
    assert.deepEqual(later, state, 'it stays where it ended, and fires nothing more');
    /* Asked to play again, a clip that has ended starts over, as a browser's does. */
    await cam.evaluate('v.play()');
    for (let i = 0; i < 3; i++) await cam.frame(true);
    assert.ok(((await cam.evaluate('v.currentTime')) as number) < 0.2, 'play() at the end restarts from the start');
  });
});

/** The pixel of a screenshot (a JPEG) at (x, y), averaged over a 3 × 3 block, read by the page. */
const shotPixel = (cam: Cam, jpeg: Buffer, x: number, y: number) => cam.evaluate(`(async () => {
  const bmp = await createImageBitmap(await (await fetch('data:image/jpeg;base64,${jpeg.toString('base64')}')).blob());
  const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
  const cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0);
  const d = cx.getImageData(${x - 1}, ${y - 1}, 3, 3).data, s = [0, 0, 0];
  for (let i = 0; i < 9; i++) for (let c = 0; c < 3; c++) s[c] += d[i * 4 + c] / 9;
  return s;
})()`) as Promise<number[]>;

test('the canvas: on a visible video it sits on the box of the video (borders transparent) and draws the frame in the content box; it hides when the video is not shown', { timeout: 90_000 }, async () => {
  /* A box of 160 × 120 at (40, 30), a 4 px border and 6 px of padding, so the content box is 140 × 100 at (50, 40) and the frame (taller than it is wide) is contained in it. The page behind is magenta. */
  const page = `<!doctype html><body style="margin:0;background:#f0f"><div style="position:absolute;left:40px;top:30px">
    <video id="v" muted loop src="${CLIP_URL}" style="display:block;box-sizing:border-box;width:160px;height:120px;border:4px solid #0a0;padding:6px"></video></div>
    <canvas id="c" width="${W}" height="${H}" style="display:none"></canvas><script>v.currentTime = 12; v.play();</script>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    for (let i = 0; i < 5; i++) await cam.frame(true);
    const box = (await cam.evaluate(`(() => { const o = document.querySelector('canvas[data-kb-film-overlay]'); if (!o) return null; const r = o.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, getComputedStyle(o).display]; })()`)) as [number, number, number, number, string] | null;
    assert.ok(box, 'the video has an overlay');
    assert.deepEqual(box.slice(0, 4).map((n) => Math.round(n * 10) / 10), [40, 30, 160, 120], 'on the video\'s border box');
    /* The contained frame is 90.8 × 100, centered in the box: the middle of the video is the middle of the frame. */
    const shot = await cam.frame(true);
    const frame = (await cam.evaluate(`(() => { const x = c.getContext('2d'); x.drawImage(v, 0, 0); const d = x.getImageData(${W / 2 - 6}, ${H / 2 - 6}, 13, 13).data, s = [0, 0, 0]; for (let i = 0; i < 169; i++) for (let k = 0; k < 3; k++) s[k] += d[i * 4 + k] / 169; return s; })()`)) as number[];
    const seen = await shotPixel(cam, shot, 120, 90);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(seen[k] - frame[k]) <= 16, `the screenshot's middle of the video is ${seen.map(Math.round)}, the frame's is ${frame.map(Math.round)}`);
    assert.ok(Math.abs(seen[0] - 255) + Math.abs(seen[1] - 0) + Math.abs(seen[2] - 255) > 60, 'and it is not the page behind it');
    /* The letterbox beside the contained frame shows what is behind the overlay. */
    const side = await shotPixel(cam, shot, 55, 90);
    assert.ok(Math.abs(side[0] - 255) < 16 && side[1] < 16 && Math.abs(side[2] - 255) < 16, `the box beside the contained frame is the page: ${side.map(Math.round)}`);

    await cam.evaluate("v.style.display = 'none'");
    const gone = await cam.frame(true);
    assert.equal(await cam.evaluate("getComputedStyle(document.querySelector('canvas[data-kb-film-overlay]')).display"), 'none');
    const behind = await shotPixel(cam, gone, 120, 90);
    assert.ok(Math.abs(behind[0] - 255) < 16 && behind[1] < 16 && Math.abs(behind[2] - 255) < 16, `with the video not shown the page shows: ${behind.map(Math.round)}`);
  });
});

/** The film's canvas of the first held video, if any: its rect and display, and whether it is the video's next sibling. */
const filmCanvas = (cam: Cam) => cam.evaluate(`(() => { const o = document.querySelector('canvas[data-kb-film-overlay]'); if (!o) return null; const r = o.getBoundingClientRect(), q = v.getBoundingClientRect(); return { c: [r.left, r.top, r.width, r.height], v: [q.left, q.top, q.width, q.height], display: getComputedStyle(o).display, sibling: v.nextElementSibling === o, inRoot: o.parentElement === document.documentElement }; })()`) as Promise<{ c: number[]; v: number[]; display: string; sibling: boolean; inRoot: boolean } | null>;
const assertWithin = (a: number[], b: number[], what: string) => { for (let i = 0; i < 4; i++) assert.ok(Math.abs(a[i] - b[i]) <= 1, `${what}: ${a.map((n) => n.toFixed(1))} is not ${b.map((n) => n.toFixed(1))}`); };

test('the canvas in the video\'s place: under a skewed ancestor it lies on the video, as the video\'s next sibling, not on the root', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body style="margin:0"><div style="transform:skewX(15deg);transform-origin:0 0;position:absolute;left:20px;top:10px;width:200px;height:150px">
    <div style="position:relative;width:200px;height:150px"><video id="v" muted loop src="${CLIP_URL}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></video></div></div><script>v.play();</script>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    for (let i = 0; i < 5; i++) await cam.frame(true);
    const f = await filmCanvas(cam);
    assert.ok(f, 'the video has a canvas');
    assert.equal(f.inRoot, false, 'it is not a child of the root element');
    assert.equal(f.sibling, true, 'it is the video\'s next sibling');
    assertWithin(f.c, f.v, 'the canvas rect against the video rect');
  });
});

test('the canvas in the video\'s place: what the page draws over the clip stays over it', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body style="margin:0;background:#f0f"><div style="position:absolute;left:0;top:0;width:200px;height:150px">
    <video id="v" muted loop src="${CLIP_URL}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></video>
    <div style="position:absolute;left:20px;top:20px;width:60px;height:60px;background:#f00"></div></div><script>v.play();</script>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    for (let i = 0; i < 5; i++) await cam.frame(true);
    assert.ok(await filmCanvas(cam), 'the video has a canvas');
    const shot = await cam.frame(true);
    const over = await shotPixel(cam, shot, 50, 50);
    assert.ok(over[0] > 200 && over[1] < 60 && over[2] < 60, `inside the red div the page shows red: ${over.map(Math.round)}`);
    const clear = await shotPixel(cam, shot, 150, 110);
    assert.ok(!(clear[0] > 200 && clear[1] < 60 && clear[2] < 60), `outside it the clip shows: ${clear.map(Math.round)}`);
    assert.ok(Math.abs(clear[0] - 255) + Math.abs(clear[1]) + Math.abs(clear[2] - 255) > 60, `and it is not the page behind: ${clear.map(Math.round)}`);
  });
});

test('the canvas in the video\'s place: an in-flow video after a paragraph has the canvas on its rect', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body style="margin:8px"><p>Some text before the clip, which pushes it down the page.</p><video id="v" muted loop src="${CLIP_URL}" style="width:160px;height:90px"></video><script>v.play();</script>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    for (let i = 0; i < 5; i++) await cam.frame(true);
    const f = await filmCanvas(cam);
    assert.ok(f, 'the video has a canvas');
    assertWithin(f.c, f.v, 'the canvas rect against the video rect');
  });
});

test('the canvas in the video\'s place: a hidden video has no canvas shown', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body style="margin:0"><video id="v" muted loop src="${CLIP_URL}" style="width:160px;height:90px"></video><script>v.play();</script>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    for (let i = 0; i < 5; i++) await cam.frame(true);
    assert.ok(await filmCanvas(cam), 'shown, it has a canvas');
    await cam.evaluate('v.hidden = true');
    for (let i = 0; i < 3; i++) await cam.frame(true);
    const f = await filmCanvas(cam);
    assert.ok(f === null || f.display === 'none' || (f.c[2] === 0 && f.c[3] === 0), `hidden, the canvas is not displayed: ${JSON.stringify(f)}`);
  });
});

test('the canvas in the video\'s place: a video the page removes loses its canvas', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body style="margin:0"><video id="v" muted loop src="${CLIP_URL}" style="width:160px;height:90px"></video><script>window.vv = v; v.play();</script>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    for (let i = 0; i < 5; i++) await cam.frame(true);
    assert.equal(await cam.evaluate("document.querySelectorAll('canvas[data-kb-film-overlay]').length"), 1);
    await cam.evaluate('vv.remove()');
    for (let i = 0; i < 3; i++) await cam.frame(true);
    assert.equal(await cam.evaluate("document.querySelectorAll('canvas[data-kb-film-overlay]').length"), 0, 'the canvas is gone from the document');
  });
});

test('close(): the camera\'s own browser profile folder is removed once the browser has exited', { timeout: 60_000 }, async () => {
  const cam = await openCamera({ url: dataUrl('<!doctype html><body>x'), css: { width: 100, height: 100 }, scale: 1 });
  const { profile } = cam;
  assert.ok(existsSync(profile), 'the profile folder is there while the camera is open');
  await cam.close();
  assert.equal(existsSync(profile), false, 'and gone after close()');
});

test('a video taken out of the page and paused lets go of its overlay; put back and played, it is on the film\'s clock again', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body style="margin:0"><video id="v" muted loop src="${CLIP_URL}" style="width:160px;height:120px"></video><script>window.vv = v; v.play();</script>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    const overlays = () => cam.evaluate("document.querySelectorAll('canvas[data-kb-film-overlay]').length") as Promise<number>;
    for (let i = 0; i < 5; i++) await cam.frame(true);
    assert.equal(await overlays(), 1, 'a playing video in the page has an overlay');
    await cam.evaluate('vv.pause(); vv.remove();');
    for (let i = 0; i < 4; i++) await cam.frame(true);
    assert.equal(await overlays(), 0, 'detached and paused, its overlay is released');
    await cam.evaluate('document.body.append(vv); vv.play();');
    const t0 = (await cam.evaluate('vv.currentTime')) as number;
    for (let i = 0; i < 30; i++) await cam.frame(true);
    const t1 = (await cam.evaluate('vv.currentTime')) as number;
    assert.ok(Math.abs(((t1 - t0 + 10) % 10) - 0.5) <= 1 / 12, `back in the page it moved ${t1 - t0} s in 30 frames, not 0.5`);
    assert.equal(await overlays(), 1, 'and it has an overlay again');
    /* A detached video that plays is never let go: the haze's video is never in the document. */
    await cam.evaluate('vv.remove();');
    const a = (await cam.evaluate('vv.currentTime')) as number;
    for (let i = 0; i < 12; i++) await cam.frame(true);
    const b = (await cam.evaluate('vv.currentTime')) as number;
    assert.ok(Math.abs(((b - a + 10) % 10) - 0.2) <= 1 / 12, `detached and playing it still moves: ${b - a} s in 12 frames`);
    /* Released and brought back by a seek alone, it has its picture again. */
    await cam.evaluate('vv.pause();');
    for (let i = 0; i < 3; i++) await cam.frame(true);
    await cam.evaluate('vv.currentTime = 3;');
    for (let i = 0; i < 3; i++) await cam.frame(true);
    assert.equal(await cam.evaluate('vv.currentTime'), 3);
    const drawn = (await cam.evaluate("(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.drawImage(vv, 0, 0, 64, 64); return x.getImageData(0, 0, 64, 64).data.reduce((a, b) => a + b, 0); })()")) as number;
    assert.ok(drawn > 64 * 64 * 255, `and the page draws its picture (sum ${drawn})`);
  });
});

/* A video out of the document that the page still draws (a texture's source, a thumbnail) keeps the picture it was stepped to, paused or not. */
test('a detached, paused video the page draws on every frame keeps its stepped picture', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body><canvas id="c" width="64" height="64"></canvas><script>
    const w = document.createElement('video'); w.muted = true; w.src = ${JSON.stringify(CLIP_URL)}; window.w = w;
    window.sum = () => { const x = c.getContext('2d'); x.clearRect(0, 0, 64, 64); x.drawImage(w, 0, 0, 64, 64); return x.getImageData(0, 0, 64, 64).data.reduce((a, b) => a + b, 0); };
  </script>`;
  await held(page, 'w.readyState >= 3', async (cam) => {
    await cam.evaluate('w.currentTime = 2; w.pause();');
    for (let i = 0; i < 3; i++) await cam.frame(true);
    const first = (await cam.evaluate('sum()')) as number;
    assert.ok(first > 64 * 64 * 255, `the stepped picture is drawn (sum ${first})`);
    for (let i = 0; i < 10; i++) {
      await cam.frame(true);
      assert.equal(await cam.evaluate('sum()'), first, `on frame ${i + 1} after, the page draws the same picture`);
    }
  });
});

test('a video played backward (rate -1) from 0.2 s that reaches 0 stops there: paused, a pause event, ended false', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body><video id="v" muted src="${CLIP_URL}"></video><script>
    window.ev = [];
    for (const t of ['pause', 'ended']) v.addEventListener(t, () => ev.push(t));
  </script>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    /* Chromium refuses a negative playbackRate, so the element's own property is given the value a browser that takes it would answer. */
    await cam.evaluate("Object.defineProperty(v, 'playbackRate', { get: () => -1 }); v.currentTime = 0.2; v.play();");
    for (let i = 0; i < 24; i++) await cam.frame(true);
    const state = (await cam.evaluate('({ paused: v.paused, ended: v.ended, t: v.currentTime, ev: ev.slice() })')) as { paused: boolean; ended: boolean; t: number; ev: string[] };
    assert.deepEqual(state, { paused: true, ended: false, t: 0, ev: ['pause'] });
    for (let i = 0; i < 10; i++) await cam.frame(true);
    assert.deepEqual(await cam.evaluate('ev.slice()'), ['pause'], 'and nothing more');
  });
});

test('createImageBitmap(v) and createPattern(v) give the stepped frame, as drawImage(v) does', { timeout: 90_000 }, async () => {
  await held(PLAYING, 'v.readyState >= 3', async (cam) => {
    for (let i = 0; i < 7; i++) await cam.frame(true);
    const r = (await cam.evaluate(`(async () => {
      const draw = c.getContext('2d'); draw.drawImage(v, 0, 0); const viaDraw = read(c);
      const bmp = await createImageBitmap(v);
      draw.clearRect(0, 0, ${W}, ${H}); draw.drawImage(bmp, 0, 0); const viaBitmap = read(c);
      draw.clearRect(0, 0, ${W}, ${H}); draw.fillStyle = draw.createPattern(v, 'no-repeat'); draw.fillRect(0, 0, ${W}, ${H}); const viaPattern = read(c);
      return { viaDraw, viaBitmap, viaPattern, t: v.currentTime };
    })()`)) as { viaDraw: number[]; viaBitmap: number[]; viaPattern: number[] };
    assertSame(r.viaBitmap, r.viaDraw, 'createImageBitmap(v)');
    assertSame(r.viaPattern, r.viaDraw, 'createPattern(v)');
  });
});

test('cancelVideoFrameCallback stops a callback; one not cancelled goes on', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body><video id="v" muted loop src="${CLIP_URL}"></video><script>v.play(); window.a = 0; window.b = 0;</script>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    await cam.evaluate(`(() => {
      const ida = v.requestVideoFrameCallback(() => { a++; });
      v.requestVideoFrameCallback(() => { b++; });
      v.cancelVideoFrameCallback(ida);
    })()`);
    for (let i = 0; i < 3; i++) await cam.frame(true);
    assert.deepEqual(await cam.evaluate('[a, b]'), [0, 1], 'the cancelled callback never ran, the other ran once');
  });
});

test('the frame callback\'s metadata: presentedFrames goes up by 1 a frame and mediaTime is the video\'s currentTime at that frame', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body><video id="v" muted loop src="${CLIP_URL}"></video><script>
    v.play(); window.seen = [];
    const again = (now, m) => { seen.push({ p: m.presentedFrames, m: m.mediaTime, t: v.currentTime }); v.requestVideoFrameCallback(again); }; v.requestVideoFrameCallback(again);
  </script>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    for (let i = 0; i < 12; i++) await cam.frame(true);
    const seen = (await cam.evaluate('seen')) as { p: number; m: number; t: number }[];
    assert.ok(seen.length >= 12);
    for (let i = 1; i < seen.length; i++) assert.equal(seen[i].p, seen[i - 1].p + 1);
    for (const x of seen) assert.equal(x.m, x.t, 'mediaTime is currentTime at that frame');
  });
});

test('the autoplay attribute: <video autoplay muted loop> with no play() call plays on the film\'s clock', { timeout: 90_000 }, async () => {
  const page = `<!doctype html><body><video id="v" autoplay muted loop src="${CLIP_URL}"></video>`;
  await held(page, 'v.readyState >= 3', async (cam) => {
    let n = 0;
    for (; n < 600 && !(await cam.evaluate('v.currentTime > 0')); n++) await cam.frame(true);
    assert.ok(n < 600, 'it never played');
    const t0 = (await cam.evaluate('v.currentTime')) as number;
    for (let i = 0; i < 30; i++) await cam.frame(true);
    const t1 = (await cam.evaluate('v.currentTime')) as number;
    assert.ok(Math.abs(t1 - t0 - 0.5) <= 1 / 24, `it moved ${t1 - t0} s in 30 frames, not 0.5`);
    assert.equal(await cam.evaluate('v.paused'), false);
  });
});
