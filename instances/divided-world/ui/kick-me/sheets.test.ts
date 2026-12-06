/**
 * Kick Me's painter (docs/plans/2026-12-06-kick-me-renders-plan.md, Task 5) with fake loaders, a fake encoder and a wrap spy: no canvas, no images.
 * The frame is 2 x 1 and the flat sheet 2 x 1, so what is painted is cheap; the wrap spy records which sheet (by its pixels) each frame was wrapped from.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeFramePainter, paintSheet, type FramePainterDeps, type Pixels } from './sheets.ts';

const solid = (w: number, h: number, v: number): Pixels => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(v) });
const FRAMES: Record<string, { frames: number; impact?: number }> = { rest: { frames: 4 }, kick1: { frames: 8, impact: 2 }, kick2: { frames: 8, impact: 2 }, kick3: { frames: 14, impact: 2 } };

function fakes(over: Partial<FramePainterDeps> = {}) {
  const loads: string[] = [];
  const wraps: number[][] = []; // per wrap call: the sum of the sheet's bytes
  const encoded: number[] = [];
  const revoked: string[] = [];
  let n = 0;
  const deps: FramePainterDeps = {
    manifest: async () => ({ frame: { w: 2, h: 1 }, exposure: 2, sheets: FRAMES, sprites: { soles: { cell: { w: 4, h: 8 } }, splotches: { cell: { w: 4, h: 4 } } } }),
    loadLayer: async (sheet, layer) => { loads.push(`${sheet}-${layer}`); return solid(2 * FRAMES[sheet]!.frames, 1, 255); },
    loadArt: async (name) => { loads.push(name); return name === 'sheet' ? solid(2, 1, 200) : name === 'grain' ? solid(2, 2, 255) : solid(name === 'soles' ? 12 : 24, name === 'soles' ? 8 : 4, 255); },
    encode: async (px) => { encoded.push(px.width); return `blob:${++n}`; },
    revoke: (url) => { revoked.push(url); },
    wrap: (sheet) => { wraps.push([sheet.reduce((a, b) => a + b, 0)]); return new Uint8ClampedArray(8); },
    ...over,
  };
  return { deps, loads, wraps, encoded, revoked };
}

test('signFrames answers one URL for a sheet, the strip of its frames', async () => {
  const f = fakes();
  const t = makeFramePainter(f.deps);
  assert.equal(await t.signFrames('p', 1, 0, 'kick1'), 'blob:1');
  assert.deepEqual(f.encoded, [16]); // 8 frames of 2 px
  assert.equal(f.wraps.length, 8);
});

test('the same arguments answer the cached URL without painting again, even at once', async () => {
  const f = fakes();
  const t = makeFramePainter(f.deps);
  const [a, b] = await Promise.all([t.signFrames('p', 1, 0, 'kick1'), t.signFrames('p', 1, 0, 'kick1')]);
  const c = await t.signFrames('p', 1, 0, 'kick1');
  assert.equal(a, b);
  assert.equal(a, c);
  assert.equal(f.encoded.length, 1);
  assert.equal(f.wraps.length, 8);
  const d = await t.signFrames('p', 2, 0, 'kick1');
  assert.notEqual(d, a); // another kick count is another entry
});

test('rest is one strip for every kick count: its key is the play and the boos', async () => {
  const f = fakes();
  const t = makeFramePainter(f.deps);
  const a = await t.signFrames('p', 0, 1, 'rest');
  assert.equal(await t.signFrames('p', 3, 1, 'rest'), a);
  assert.notEqual(await t.signFrames('p', 0, 2, 'rest'), a);
  assert.equal(f.encoded.length, 2);
});

test('the flat art is loaded once, whatever the sheets painted', async () => {
  const f = fakes();
  const t = makeFramePainter(f.deps);
  await t.signFrames('p', 1, 0, 'kick1');
  await t.signFrames('q', 1, 0, 'kick1');
  assert.equal(f.loads.filter((l) => l === 'sheet').length, 1);
});

test('the cache holds at most 24, drops the least recently asked and revokes it; a held entry is never revoked', async () => {
  const f = fakes();
  const t = makeFramePainter(f.deps);
  const first: string = (await t.signFrames('p0', 1, 0, 'kick1'))!; // held, never released
  for (let i = 1; i < 24; i++) { await t.signFrames(`p${i}`, 1, 0, 'kick1'); t.releaseFrames(`p${i}`, 1, 0, 'kick1'); }
  assert.deepEqual(f.revoked, []);
  await t.signFrames('p24', 1, 0, 'kick1'); t.releaseFrames('p24', 1, 0, 'kick1');
  assert.equal(t.size(), 24);
  assert.equal(f.revoked.length, 1);
  assert.ok(!(f.revoked as string[]).includes(first));
  t.releaseFrames('p0', 1, 0, 'kick1');
  await t.signFrames('p25', 1, 0, 'kick1');
  assert.ok((f.revoked as string[]).includes(first)); // released, so it goes when over
});

test('releaseFrames lets an entry go: held entries pile past 24 and shrink as released', async () => {
  const f = fakes();
  const t = makeFramePainter(f.deps);
  const urls: (string | null)[] = [];
  for (let i = 0; i < 26; i++) urls.push(await t.signFrames(`p${i}`, 1, 0, 'kick1'));
  assert.equal(t.size(), 26);
  assert.deepEqual(f.revoked, []);
  t.releaseFrames('p3', 1, 0, 'kick1');
  assert.deepEqual(f.revoked, [urls[3]]);
  t.releaseFrames('nope', 1, 0, 'kick1'); // not held: a no-op
  assert.equal(t.size(), 25);
});

test('jobs run one at a time', async () => {
  let live = 0, peak = 0;
  const f = fakes({ wrap: () => { live++; peak = Math.max(peak, live); live--; return new Uint8ClampedArray(8); }, encode: async () => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 5)); live--; return `blob:${Math.random()}`; } });
  const t = makeFramePainter(f.deps);
  await Promise.all(['a', 'b', 'c'].map((p) => t.signFrames(p, 1, 0, 'kick1')));
  assert.equal(peak, 1);
});

test('a failed job never wedges the queue, and a failed load answers null and is not cached', async () => {
  let fail = true;
  const f = fakes();
  const t = makeFramePainter({ ...f.deps, loadLayer: async (s, l) => { if (fail && l === 'uv') throw new Error('404'); return solid(2 * FRAMES[s]!.frames, 1, 255); } });
  const [a, b] = await Promise.all([t.signFrames('p', 1, 0, 'kick1'), t.signFrames('q', 1, 0, 'kick2')]);
  assert.equal(a, null);
  assert.equal(b, null);
  assert.equal(t.size(), 0);
  fail = false;
  assert.equal(typeof (await t.signFrames('p', 1, 0, 'kick1')), 'string');
});

test('a failed encode answers null and the next ask still answers', async () => {
  let boom = true;
  const f = fakes();
  const t = makeFramePainter({ ...f.deps, encode: async () => { if (boom) throw new Error('encode'); return 'blob:ok'; } });
  assert.equal(await t.signFrames('p', 1, 0, 'kick1'), null);
  boom = false;
  assert.equal(await t.signFrames('p', 1, 0, 'kick1'), 'blob:ok');
});

test('a layer of the wrong size answers null', async () => {
  const f = fakes();
  const t = makeFramePainter({ ...f.deps, loadLayer: async () => solid(3, 1, 0) });
  assert.equal(await t.signFrames('p', 1, 0, 'kick1'), null);
});

test('a kick sheet wraps its frames before the impact without the new print, and the rest with it', async () => {
  // a sole mask that is fully opaque and a sheet of 200s, so a print darkens the sheet (the real sheet size, so the play's first print lands on it)
  const f = fakes({ loadArt: async (name) => name === 'sheet' ? solid(800, 360, 200) : name === 'grain' ? solid(2, 2, 255) : solid(name === 'soles' ? 300 : 60, name === 'soles' ? 270 : 10, 255) });
  const t = makeFramePainter({ ...f.deps, manifest: async () => ({ ...(await f.deps.manifest()), sprites: { soles: { cell: { w: 100, h: 270 } }, splotches: { cell: { w: 10, h: 10 } } } }) });
  await t.signFrames('p', 1, 0, 'kick1');
  const first = f.wraps.slice();
  assert.equal(first.length, 8);
  assert.deepEqual(first[0], first[1]); // frames 0 and 1 are before the impact (2)
  assert.deepEqual(first[2], first[7]); // 2 on are with it
  // the first kick of a play has no earlier prints: the pre-impact sheet is the bare cardboard
  assert.deepEqual(first[0], [200 * 800 * 360 * 4]);
  assert.ok(first[2]![0]! < first[0]![0]!); // the print darkens it
});

test('paintSheet draws splotches and prints over a copy and leaves the art alone', () => {
  const art = { sheet: solid(40, 40, 200), soles: solid(30, 30, 255), splotches: solid(60, 10, 255), grain: solid(2, 2, 255) };
  const before = [...art.sheet.data];
  const out = paintSheet(art, { soles: { w: 10, h: 30 }, splotches: { w: 10, h: 10 } }, [], [{ x: 20, y: 20, angle: 0, scale: 1, sole: 0, grain: { x: 0, y: 0 }, drag: { dx: 0, dy: 0 }, grit: [], mud: '#000000' }]);
  assert.deepEqual([...art.sheet.data], before);
  assert.ok(out[(20 * 40 + 20) * 4]! < 100); // under the print
  assert.equal(out[0], 200); // clear of it
  assert.equal(out[3], 200); // alpha is the sheet's, untouched
});

test("rest's frame i is wrapped from a sheet with exactly the first i prints", async () => {
  const BARE = 200 * 800 * 360 * 4;
  const f = fakes({ loadArt: async (name) => name === 'sheet' ? solid(800, 360, 200) : name === 'grain' ? solid(2, 2, 255) : solid(name === 'soles' ? 300 : 60, name === 'soles' ? 270 : 10, 255) });
  const t = makeFramePainter({ ...f.deps, manifest: async () => ({ ...(await f.deps.manifest()), sprites: { soles: { cell: { w: 100, h: 270 } }, splotches: { cell: { w: 10, h: 10 } } } }) });
  await t.signFrames('p', 0, 0, 'rest');
  const sums = f.wraps.map((w) => w[0]!);
  assert.equal(sums.length, 4);
  assert.equal(sums[0], BARE); // no prints: the bare cardboard
  assert.ok(sums[1]! < sums[0]!); // each frame adds one print
  assert.ok(sums[2]! < sums[1]!);
  assert.ok(sums[3]! < sums[2]!);
});

test('a print lies over a splotch under it: splotches are painted first', () => {
  const art = { sheet: solid(40, 40, 200), soles: solid(30, 30, 255), splotches: solid(40, 10, 255), grain: solid(2, 2, 255) };
  const cells = { soles: { w: 10, h: 30 }, splotches: { w: 10, h: 10 } };
  const out = paintSheet(art, cells, [{ x: 20, y: 20, angle: 0, scale: 3, index: 0, color: '#ffffff', alpha: 1 }], [{ x: 20, y: 20, angle: 0, scale: 1, sole: 0, grain: { x: 0, y: 0 }, drag: { dx: 0, dy: 0 }, grit: [], mud: '#000000' }]);
  assert.ok(out[(20 * 40 + 20) * 4]! < 100); // the mud, not the white dirt, is on top
});

test('a wrap that throws answers null, and the next job still answers', async () => {
  let boom = true;
  const f = fakes();
  const t = makeFramePainter({ ...f.deps, wrap: () => { if (boom) throw new Error('wrap'); return new Uint8ClampedArray(8); } });
  assert.equal(await t.signFrames('p', 1, 0, 'kick1'), null);
  boom = false;
  assert.equal(typeof (await t.signFrames('q', 1, 0, 'kick1')), 'string');
});

test('boos past the cap are the cap: one entry, painted with 12 splotches', async () => {
  const art = async (name: string) => name === 'sheet' ? solid(800, 360, 200) : name === 'grain' ? solid(2, 2, 255) : solid(name === 'soles' ? 300 : 120, name === 'soles' ? 270 : 10, 255);
  const run = async (boos: number) => {
    const f = fakes({ loadArt: art as FramePainterDeps['loadArt'] });
    const t = makeFramePainter(f.deps);
    const url = await t.signFrames('p', 0, boos, 'rest');
    return { f, t, url };
  };
  const over = await run(20);
  const at = await run(12);
  assert.deepEqual(over.f.wraps, at.f.wraps); // the same splotches painted
  assert.equal(await over.t.signFrames('p', 0, 12, 'rest'), over.url); // the same entry
  assert.equal(over.f.encoded.length, 1);
  over.t.releaseFrames('p', 0, 20, 'rest');
  over.t.releaseFrames('p', 0, 12, 'rest'); // both holds were on the one entry
  assert.equal(over.t.size(), 1);
});

test('impactPoint answers where the impact frame draws a sheet point, loads the uv layer once per sheet, and answers null when the layer will not load', async () => {
  const f = fakes();
  const t = makeFramePainter(f.deps);
  assert.deepEqual(await t.impactPoint('kick1', 1, 0), { x: 0.25, y: 0.5 }); // every uv pixel here is the sheet's top right; the first pixel is nearest
  await t.impactPoint('kick1', 0, 0);
  assert.equal(f.loads.filter((l) => l === 'kick1-uv').length, 1);
  const bad = makeFramePainter({ ...f.deps, loadLayer: async () => { throw new Error('no'); } });
  assert.equal(await bad.impactPoint('kick1', 1, 0), null);
});

test('impactPoint retries after a failed load, never caching the failure', async () => {
  const f = fakes();
  let fail = true;
  const t = makeFramePainter({ ...f.deps, loadLayer: (sheet, layer) => { if (fail) return Promise.reject(new Error('no')); return f.deps.loadLayer(sheet, layer); } });
  assert.equal(await t.impactPoint('kick1', 1, 0), null);
  fail = false;
  assert.deepEqual(await t.impactPoint('kick1', 1, 0), { x: 0.25, y: 0.5 });
});
