/** The camera's close look: `look({ x, y, zoom })` frames a part of the live page, drawn again at that size, and moves nothing on it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { openCamera } from './camera.mjs';

const CSS = { width: 320, height: 180 };
/** Green, but for a red block 40 by 22.5 around (200, 90) of a view scrolled 500 px down, which holds one blue line a quarter of a pixel wide (an SVG's, since a box's edges are snapped to whole pixels). */
const HTML = `<!doctype html><body style="margin:0;height:3000px;background:#0f0"><div style="position:absolute;left:180px;top:578.75px;width:40px;height:22.5px;background:#f00"></div>
  <svg style="position:absolute;left:180px;top:570px" width="40" height="40"><rect x="20" y="0" width=".25" height="40" fill="#00f"/></svg>
  <script>addEventListener("mousedown",(e)=>{window.pressed=[e.clientX,e.clientY]})</script>`;

/** The picture's colors by share of its width and height: 'r', 'g' or 'b', whichever is strongest there. */
function reader(jpeg) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'mjpeg', '-i', '-', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { input: jpeg, maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, String(r.stderr));
  const w = Math.round(Math.sqrt((r.stdout.length / 3) * (CSS.width / CSS.height))), h = r.stdout.length / 3 / w;
  return { w, h, at: (u, v) => { const i = (Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w))) * 3; const c = [...r.stdout.subarray(i, i + 3)]; return 'rgb'[c.indexOf(Math.max(...c))]; } };
}

const open = async (scale) => {
  const cam = await openCamera({ url: `data:text/html,${encodeURIComponent(HTML)}`, css: CSS, scale });
  await cam.until('document.readyState === "complete"', { label: 'the page' });
  await cam.evaluate('scrollTo(0, 500)');
  for (let i = 0; i < 3; i++) await cam.frame(false);
  await cam.freeze();
  return cam;
};

for (const scale of [1, 2]) {
  test(`at scale ${scale} a look fills the picture with the part asked for, on a scrolled page, at the picture's own size`, async () => {
    const cam = await open(scale);
    try {
      await cam.look({ x: 200, y: 90, zoom: 8 });
      const p = reader(await cam.frame(true));
      assert.deepEqual([p.w, p.h], [CSS.width * scale, CSS.height * scale]);
      /* The block is the view at 8: red a step inside every edge. */
      for (const [u, v] of [[0.03, 0.05], [0.97, 0.05], [0.03, 0.95], [0.97, 0.95]]) assert.equal(p.at(u, v), 'r', `at ${u}, ${v}`);
      await cam.look({ x: 200, y: 90, zoom: 4 });
      const q = reader(await cam.frame(true));
      /* At 4 the block is the middle half. */
      assert.equal(q.at(0.27, 0.27), 'r'); assert.equal(q.at(0.73, 0.73), 'r'); assert.equal(q.at(0.23, 0.5), 'g'); assert.equal(q.at(0.77, 0.5), 'g'); assert.equal(q.at(0.4, 0.23), 'g');
    } finally { await cam.close(); }
  });
}

test('the page is drawn again at the look\'s size, not enlarged: a line a quarter of a pixel wide is solid at 8', async () => {
  const cam = await open(2);
  try {
    await cam.look({ x: 200, y: 90, zoom: 8 });
    const p = reader(await cam.frame(true));
    /* 0.25 px at 8 times and a scale of 2 is 4 pixels of the picture, from the middle on. */
    assert.equal(p.at(0.5 + 2 / p.w, 0.5), 'b');
    assert.equal(p.at(0.5 - 6 / p.w, 0.5), 'r');
    assert.equal(p.at(0.5 + 10 / p.w, 0.5), 'r');
  } finally { await cam.close(); }
});

test('a look moves nothing on the page: its size, its scroll and where a press lands; and null is the whole view again', async () => {
  const cam = await open(2);
  try {
    const before = reader(await cam.frame(true));
    await cam.look({ x: 200, y: 90, zoom: 4 });
    await cam.move(203, 91); await cam.frame(true); await cam.press(); await cam.frame(true); await cam.release(); await cam.frame(true);
    assert.deepEqual(await cam.evaluate('[pressed, innerWidth, innerHeight, devicePixelRatio, scrollY]'), [[203, 91], 320, 180, 2, 500]);
    await cam.look(null);
    const after = reader(await cam.frame(true));
    for (const [u, v] of [[0.1, 0.1], [0.625, 0.45], [0.55, 0.5], [0.7, 0.5]]) assert.equal(after.at(u, v), before.at(u, v), `at ${u}, ${v}`);
  } finally { await cam.close(); }
});

test('a look past the edge stops at it, and one that is no magnification is refused', async () => {
  const cam = await open(1);
  try {
    assert.deepEqual(await cam.look({ x: 0, y: 900, zoom: 2 }), { x: 80, y: 135, zoom: 2 });
    for (const zoom of [0.5, 0, Number.NaN]) await assert.rejects(async () => cam.look({ x: 1, y: 1, zoom }), /zoom/);
  } finally { await cam.close(); }
});
