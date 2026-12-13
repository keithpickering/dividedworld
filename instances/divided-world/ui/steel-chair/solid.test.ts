/**
 * The solids' renderer (docs/plans/2026-12-13-steel-chair-solids-plan.md, Task 4) on a stand-in context (engine/ui/glass/fake-gl.ts): what is made, drawn
 * and let go, what a loss and a restore do, and what a failure is. What the shader draws is the stories' and the owner's eye.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/steel-chair/solid.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MAX_TILE_PIXELS } from '../../../../engine/ui/cards/tiles.ts';
import { fakeCanvas } from '../../../../engine/ui/glass/fake-gl.ts';
import { readMeshes } from './mesh.ts';
import { makeSolids, type SolidArt, type SolidBody } from './solid.ts';

const here = (f: string) => new URL(`./art/${f}`, import.meta.url);
const bin = readFileSync(here('meshes.bin'));
const meshes = () => readMeshes(JSON.parse(readFileSync(here('meshes.json'), 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const image = { width: 64, height: 64 } as unknown as TexImageSource;
const art = (): SolidArt => ({ meshes: meshes(), caps: image, wear: { chair: image, can: image, ladder: image, extinguisher: image } });
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const chair = (shadow: boolean): SolidBody => ({
  object: 'chair', parts: [{ part: 'chair-back', matrix: IDENTITY }, { part: 'chair-seat', matrix: IDENTITY }, { part: 'chair-rear', matrix: IDENTITY }],
  rotation: IDENTITY, scale: 1, position: { x: 200, y: 150, z: 0 }, opacity: 1, shadow,
});
const flush = () => new Promise((r) => setTimeout(r, 0));

/** A stand-in that also counts the calls the fake does not (buffers, element draws), and can answer for a renderer's name. */
function rig(opts: { renderer?: string; noContext?: boolean; throwOn?: string; art?: () => Promise<SolidArt> } = {}) {
  const { canvas, fake } = fakeCanvas();
  const calls: Record<string, number> = {};
  const gl = new Proxy(fake.gl, {
    get(t, prop: string) {
      if (opts.renderer && prop === 'getExtension') return (n: string) => (n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 7 } : (t.getExtension as (x: string) => unknown)(n));
      if (opts.renderer && prop === 'getParameter') return (p: number) => (p === 7 ? opts.renderer : null);
      if (opts.throwOn === prop) return () => { throw new Error('boom'); };
      const v = (t as unknown as Record<string, unknown>)[prop];
      return typeof v === 'function' ? (...a: unknown[]) => { calls[prop] = (calls[prop] ?? 0) + 1; return (v as (...x: unknown[]) => unknown)(...a); } : v;
    },
  });
  (canvas as unknown as { getContext: () => unknown }).getContext = () => (opts.noContext ? null : gl);
  const drawn: unknown[][] = [];
  const ctx = { drawImage: (...a: unknown[]) => { drawn.push(a); } } as unknown as CanvasRenderingContext2D;
  let asked = 0;
  const env = { canvas: () => canvas, art: () => { asked++; return (opts.art ?? (() => Promise.resolve(art())))(); } };
  return { env, canvas, fake, calls, drawn, ctx, asked: () => asked };
}

test('no context is none, and the page still asks for its art once', async () => {
  const r = rig({ noContext: true });
  const s = makeSolids(r.env);
  assert.equal(s.renderer, null);
  await flush();
  assert.equal(s.art, 'ready');
  assert.equal(r.asked(), 1);
});

test('a context is made, and made ready once the art is read: one program, a buffer each for vertices and indices, a texture for the balls and one for each object', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  assert.equal(s.art, 'loading');
  await flush();
  assert.equal(s.art, 'ready');
  assert.equal(s.renderer!.gpu, 'ready');
  assert.equal(r.fake.counts.programs, 1);
  assert.equal(r.calls.createBuffer, 2);
  assert.equal(r.fake.counts.textures, 5);
});

test('a software renderer is software, read from the unmasked name', async () => {
  const r = rig({ renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)' });
  const s = makeSolids(r.env);
  await flush();
  assert.equal(s.renderer!.gpu, 'software');
  const real = rig({ renderer: 'ANGLE (NVIDIA, GeForce GTX 1060)' });
  const t = makeSolids(real.env);
  await flush();
  assert.equal(t.renderer!.gpu, 'ready');
});

test('draw: each casting part is drawn in eight shadow passes and once as itself, and the picture is copied into exactly the rectangle', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  s.renderer!.draw(r.ctx, { left: 100, top: 50, right: 300, bottom: 250 }, 2, [chair(true)], 280);
  assert.equal(r.calls.drawElements, 3 * 8 + 3);
  assert.equal(r.drawn.length, 1);
  assert.deepEqual(r.drawn[0]!.slice(1), [0, 0, 400, 400, 100, 50, 200, 200]);
  assert.equal(r.canvas.width, 400);
  assert.equal(r.canvas.height, 400);
  s.renderer!.draw(r.ctx, { left: 100, top: 50, right: 300, bottom: 250 }, 2, [chair(false)], 280);
  assert.equal(r.calls.drawElements, 3 * 8 + 3 + 3, 'a body that casts nothing is drawn once');
});

test('draw never makes a canvas past a tile, and nothing is drawn with no area', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  s.renderer!.draw(r.ctx, { left: 0, top: 0, right: 2400, bottom: 1024 }, 3, [chair(false)], 280);
  assert.ok(r.canvas.width * r.canvas.height <= MAX_TILE_PIXELS, `${r.canvas.width} by ${r.canvas.height}`);
  assert.deepEqual([r.drawn[0]![5], r.drawn[0]![6], r.drawn[0]![7], r.drawn[0]![8]], [0, 0, 2400, 1024]);
  const before = r.drawn.length;
  s.renderer!.draw(r.ctx, { left: 5, top: 5, right: 5, bottom: 9 }, 1, [chair(false)], 280);
  assert.equal(r.drawn.length, before);
});

test('a loss is lost, draws nothing, tells the watchers; a restore makes every resource again and is ready', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  let told = 0;
  const off = s.renderer!.watch(() => { told++; });
  r.fake.lose();
  assert.equal(s.renderer!.gpu, 'lost');
  assert.equal(told, 1);
  const draws = r.calls.drawElements ?? 0;
  s.renderer!.draw(r.ctx, { left: 0, top: 0, right: 50, bottom: 50 }, 1, [chair(true)], 280);
  assert.equal(r.calls.drawElements ?? 0, draws, 'a lost context draws nothing');
  assert.equal(r.drawn.length, 0);
  r.fake.restore();
  assert.equal(s.renderer!.gpu, 'ready');
  assert.equal(told, 2);
  assert.equal(r.fake.counts.programs, 2);
  assert.equal(r.fake.counts.textures, 10);
  assert.equal(r.calls.createBuffer, 4);
  assert.equal(r.asked(), 1, 'the art is not fetched again for a restore');
  s.renderer!.draw(r.ctx, { left: 0, top: 0, right: 50, bottom: 50 }, 1, [chair(false)], 280);
  assert.equal(r.drawn.length, 1);
  off();
  r.fake.lose();
  assert.equal(told, 2, 'a watcher let go is not told');
});

test('a failure of the art is failed, tells the watchers and is not tried again; the renderer draws nothing', async () => {
  const r = rig({ art: () => Promise.reject(new Error('404')) });
  const s = makeSolids(r.env);
  let told = 0;
  s.watch(() => { told++; });
  await flush();
  assert.equal(s.art, 'failed');
  assert.equal(told, 1);
  r.fake.lose();
  r.fake.restore();
  await flush();
  assert.equal(s.art, 'failed');
  assert.equal(r.asked(), 1);
  s.renderer!.draw(r.ctx, { left: 0, top: 0, right: 50, bottom: 50 }, 1, [chair(true)], 280);
  assert.equal(r.drawn.length, 0);
});

test('nothing is thrown to the caller: a context that throws in a draw, or a shader that does not compile, is a quiet failure', async () => {
  const r = rig({ throwOn: 'drawElements' });
  const s = makeSolids(r.env);
  await flush();
  assert.doesNotThrow(() => s.renderer!.draw(r.ctx, { left: 0, top: 0, right: 50, bottom: 50 }, 1, [chair(true)], 280));
  const bad = rig();
  (bad.canvas as unknown as { getContext: () => unknown }).getContext = () => { throw new Error('no'); };
  assert.doesNotThrow(() => makeSolids(bad.env));
  assert.equal(makeSolids(bad.env).renderer, null);
});
