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
import { allowSoftware, forcePieces, makeSolids, peekSolids, piecesForced, softwareAllowed, watchSoftware, type SolidArt, type SolidBody } from './solid.ts';

const here = (f: string) => new URL(`./art/${f}`, import.meta.url);
const bin = readFileSync(here('meshes.bin'));
const meshes = () => readMeshes(JSON.parse(readFileSync(here('meshes.json'), 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const SIZE = { width: 64, height: 64 };
const image = SIZE as unknown as TexImageSource;
const art = (): SolidArt => ({ meshes: meshes(), caps: image, wear: { chair: image, can: image, ladder: image, extinguisher: image } });
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const chair = (shadow: boolean): SolidBody => ({
  object: 'chair', parts: [{ part: 'chair-back', matrix: IDENTITY }, { part: 'chair-seat', matrix: IDENTITY }, { part: 'chair-rear', matrix: IDENTITY }],
  rotation: IDENTITY, scale: 1, position: { x: 200, y: 150, z: 0 }, opacity: 1, shadow,
});
const flush = () => new Promise((r) => setTimeout(r, 0));

/**
 * A stand-in that also counts the calls the fake does not (buffers, element draws, deletes), keeps every call in order with its arguments, can answer for a renderer's
 * name, and can make a shader fail to compile or the program fail to link (`fail`, changed at any time).
 */
function rig(opts: { renderer?: string; noContext?: boolean; throwOn?: string; throwAt?: number; maxTexture?: number; art?: () => Promise<SolidArt>; fail?: { compile?: boolean; link?: boolean } } = {}) {
  const { canvas, fake } = fakeCanvas();
  const calls: Record<string, number> = {};
  const log: [string, unknown[]][] = [];
  const fail = { compile: false, link: false, ...opts.fail };
  const gl = new Proxy(fake.gl, {
    get(t, prop: string) {
      if (opts.renderer && prop === 'getExtension') return (n: string) => (n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 7 } : (t.getExtension as (x: string) => unknown)(n));
      if (prop === 'getParameter') return (p: number) => (p === 7 && opts.renderer ? opts.renderer : p === t.MAX_TEXTURE_SIZE ? (opts.maxTexture ?? 4096) : null);
      if (opts.throwOn === prop && opts.throwAt === undefined) return () => { throw new Error('boom'); };
      if (opts.throwOn === prop) {
        const v = (t as unknown as Record<string, (...x: unknown[]) => unknown>)[prop]!;
        return (...a: unknown[]) => { calls[prop] = (calls[prop] ?? 0) + 1; if (calls[prop] === opts.throwAt) throw new Error('boom'); return v(...a); };
      }
      if (prop === 'getShaderParameter') return (s: unknown, p: number) => !(fail.compile && p === t.COMPILE_STATUS);
      if (prop === 'getProgramParameter') return (s: unknown, p: number) => !(fail.link && p === t.LINK_STATUS);
      const v = (t as unknown as Record<string, unknown>)[prop];
      return typeof v === 'function' ? (...a: unknown[]) => { calls[prop] = (calls[prop] ?? 0) + 1; log.push([prop, a]); return (v as (...x: unknown[]) => unknown)(...a); } : v;
    },
  });
  (canvas as unknown as { getContext: () => unknown }).getContext = () => (opts.noContext ? null : gl);
  const drawn: unknown[][] = [];
  const ctx = { drawImage: (...a: unknown[]) => { drawn.push(a); } } as unknown as CanvasRenderingContext2D;
  let asked = 0;
  const env = { canvas: () => canvas, art: () => { asked++; return (opts.art ?? (() => Promise.resolve(art())))(); } };
  /** The arguments of each call of `name` to a uniform called `uniform`, after `from`. */
  const uniform = (name: string, uniform: string, from = 0) => log.slice(from).filter(([n, a]) => n === name && (a[0] as { name?: string } | null)?.name === uniform).map(([, a]) => a.slice(1));
  return { env, canvas, fake, calls, log, drawn, ctx, fail, uniform, asked: () => asked };
}
const defer = () => { let resolve!: (a: SolidArt) => void; const promise = new Promise<SolidArt>((r) => { resolve = r; }); return { promise, resolve }; };
const RECT = { left: 100, top: 50, right: 300, bottom: 250 };

test('no context is none, and the page still asks for its art once', async () => {
  const r = rig({ noContext: true });
  const s = makeSolids(r.env);
  assert.equal(s.renderer, null);
  await flush();
  assert.equal(s.art, 'ready');
  assert.equal(r.asked(), 1);
});

test('a context is made, and made ready once the art is read: one program, a buffer each for vertices and indices, a texture for the balls and one for each object and one for the materials\' table', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  assert.equal(s.art, 'loading');
  await flush();
  assert.equal(s.art, 'ready');
  assert.equal(s.renderer!.gpu, 'ready');
  assert.equal(r.fake.counts.programs, 1);
  assert.equal(r.calls.createBuffer, 2);
  assert.equal(r.fake.counts.textures, 6);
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
  assert.equal(r.fake.counts.textures, 12);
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

test('the picture copied is the whole canvas, however the rectangle falls', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  s.renderer!.draw(r.ctx, RECT, 2, [chair(false)], 280);
  assert.deepEqual(r.drawn[0]!.slice(1, 5), [0, 0, r.canvas.width, r.canvas.height]);
  s.renderer!.draw(r.ctx, { left: 10, top: 20, right: 110.5, bottom: 70.25 }, 2, [chair(false)], 280);
  assert.equal(r.canvas.width, 201);
  assert.equal(r.canvas.height, 100);
  assert.deepEqual(r.drawn[1]!.slice(1), [0, 0, r.canvas.width, r.canvas.height, 10, 20, 100.5, 50.25]);
});

test('the density is the tile layer\'s: at most 2 whatever the screen asks, lowered past the board\'s width, and a canvas never passes a tile whatever the rectangle\'s shape', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  s.renderer!.draw(r.ctx, { left: 0, top: 0, right: 100, bottom: 100 }, 3, [chair(false)], 280);
  assert.deepEqual([r.canvas.width, r.canvas.height], [200, 200]);
  s.renderer!.draw(r.ctx, { left: 0, top: 0, right: 2400, bottom: 512 }, 2, [chair(false)], 280);
  assert.ok(r.canvas.width <= 2400 && r.canvas.width * r.canvas.height <= MAX_TILE_PIXELS, `${r.canvas.width} by ${r.canvas.height}`);
  assert.doesNotThrow(() => s.renderer!.draw(r.ctx, { left: 0, top: 0, right: 1e7, bottom: 0.1 }, 2, [chair(false)], 280));
  assert.ok(r.canvas.width * r.canvas.height <= MAX_TILE_PIXELS, 'a thin wide rectangle is not pushed past a tile by the one-pixel floor');
  assert.ok(r.canvas.width <= 2400);
});

test('the state a draw sets: depth test and blend on, premultiplied blend, the viewport the canvas\' size, one clear a pass of depth between the shadows and the bodies', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  const from = r.log.length;
  s.renderer!.draw(r.ctx, RECT, 2, [chair(true)], 280);
  const gl = r.fake.gl as unknown as Record<string, number>;
  const mine = r.log.slice(from);
  const enabled = mine.filter(([n]) => n === 'enable').map(([, a]) => a[0]);
  assert.ok(enabled.includes(gl.DEPTH_TEST) && enabled.includes(gl.BLEND));
  assert.deepEqual(mine.find(([n]) => n === 'blendFunc')![1], [gl.ONE, gl.ONE_MINUS_SRC_ALPHA]);
  assert.deepEqual(mine.find(([n]) => n === 'viewport')![1], [0, 0, 400, 400]);
  assert.equal(mine.filter(([n]) => n === 'clear').length, 2, 'the frame\'s, and the depth between the shadows and the bodies');
  const names = mine.map(([n]) => n);
  const middle = names.lastIndexOf('clear');
  assert.equal(names.slice(0, middle).filter((n) => n === 'drawElements').length, 24, 'the eight shadow passes come before the second clear');
  assert.equal(names.slice(middle).filter((n) => n === 'drawElements').length, 3);
  assert.equal(mine[middle]![1][0], gl.DEPTH_BUFFER_BIT);
  const f = r.log.length;
  s.renderer!.draw(r.ctx, RECT, 2, [chair(false)], 280);
  assert.equal(r.log.slice(f).filter(([n]) => n === 'clear').length, 1, 'no clear between with nothing casting');
});

test('draw says the rectangle\'s width and height in that order, and its corner', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  const from = r.log.length;
  s.renderer!.draw(r.ctx, { left: 7, top: 11, right: 307, bottom: 111 }, 1, [chair(false)], 90);
  assert.deepEqual(r.uniform('uniform2f', 'uSize', from)[0], [300, 100]);
  assert.deepEqual(r.uniform('uniform2f', 'uOrigin', from)[0], [7, 11]);
  assert.deepEqual(r.uniform('uniform1f', 'uFloor', from)[0], [90]);
});

test('a context that reports itself lost draws nothing even before its event is told', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  r.fake.lost = true;
  s.renderer!.draw(r.ctx, RECT, 1, [chair(true)], 280);
  assert.equal(r.drawn.length, 0);
  assert.equal(r.calls.drawElements ?? 0, 0);
});

test('the materials are a small table in a texture, not a uniform array; a file with more than it holds is a failure and not a silent drop', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  assert.equal(r.log.filter(([n, a]) => n === 'uniform2fv').length, 0);
  const m = meshes();
  const table = r.log.find(([n, a]) => n === 'texImage2D' && a.length === 9)!;
  assert.equal(table[1][3], m.materials.length, 'one texel a material');
  assert.equal(table[1][4], 1);
  const bytes = table[1][8] as Uint8Array;
  m.under.forEach(([to, ready], i) => { assert.equal(bytes[i * 4], to); assert.equal(bytes[i * 4 + 1], Math.round(ready * 255)); });
  assert.equal(s.renderer!.gpu, 'ready');
  const big = rig({ art: () => Promise.resolve({ ...art(), meshes: { ...meshes(), materials: Array.from({ length: 300 }, (_, i) => `m${i}`), under: Array.from({ length: 300 }, () => [0, 0] as const) } }) });
  const t = makeSolids(big.env);
  await flush();
  assert.equal(t.renderer!.gpu, 'none');
});

test('the shaders: a high fragment precision where the device has it, and the one shared uniform declared alike in both', () => {
  const r = rig();
  makeSolids(r.env);
  const sources = r.log.filter(([n]) => n === 'shaderSource').map(([, a]) => a[1] as string);
  assert.equal(sources.length, 2);
  const [vert, frag] = sources as [string, string];
  assert.match(frag, /#ifdef GL_FRAGMENT_PRECISION_HIGH\s+precision highp float;[^\n]*\s+#else\s+precision mediump float;\s+#endif/);
  assert.match(vert, /uniform mediump vec4 uShadow;/);
  assert.match(frag, /uniform mediump vec4 uShadow;/);
  assert.ok(!/uUnder\[/.test(frag));
});

test('a part of the art that fails to upload leaves a renderer that is none, told to the watchers, with what it made let go', async () => {
  const d = defer();
  const r = rig({ art: () => d.promise, throwOn: 'texImage2D' });
  const s = makeSolids(r.env);
  let told = 0;
  s.renderer!.watch(() => { told++; });
  d.resolve(art());
  await flush();
  assert.equal(s.art, 'ready');
  assert.equal(s.renderer!.gpu, 'none');
  assert.equal(told, 1);
  s.renderer!.draw(r.ctx, RECT, 1, [chair(true)], 280);
  assert.equal(r.drawn.length, 0);
  assert.equal(r.calls.deleteProgram, r.calls.createProgram);
  assert.equal(r.calls.deleteBuffer, r.calls.createBuffer);
  assert.equal(r.calls.deleteTexture, r.calls.createTexture);
  assert.equal(r.fake.lost, true, 'the context is let go');
});

test('a shader that does not compile, or a program that does not link, is none without a throw, and what was made is deleted and the context let go', () => {
  for (const kind of ['compile', 'link'] as const) {
    const r = rig({ fail: { [kind]: true } });
    let s!: ReturnType<typeof makeSolids>;
    assert.doesNotThrow(() => { s = makeSolids(r.env); });
    assert.equal(s.renderer, null, kind);
    assert.ok((r.calls.createShader ?? 0) >= 1);
    assert.equal(r.calls.deleteShader, r.calls.createShader, `${kind}: every shader deleted`);
    assert.equal(r.calls.deleteProgram, r.calls.createProgram, `${kind}: the program deleted`);
    assert.equal(r.fake.lost, true, `${kind}: the context let go`);
  }
});

test('a good link detaches and deletes its shaders', () => {
  const r = rig();
  makeSolids(r.env);
  assert.equal(r.calls.deleteShader, 2);
  assert.equal(r.calls.detachShader, 2);
  assert.equal(r.calls.deleteProgram ?? 0, 0);
});

test('a loss before the art arrives, then a restore: the textures are made once, in the new context', async () => {
  const d = defer();
  const r = rig({ art: () => d.promise });
  const s = makeSolids(r.env);
  r.fake.lose();
  d.resolve(art());
  await flush();
  assert.equal(s.renderer!.gpu, 'lost');
  assert.equal(r.fake.counts.textures, 0);
  r.fake.restore();
  assert.equal(s.renderer!.gpu, 'ready');
  assert.equal(r.fake.counts.textures, 6);
  assert.equal(r.fake.counts.programs, 2);
  s.renderer!.draw(r.ctx, RECT, 1, [chair(false)], 280);
  assert.equal(r.drawn.length, 1);
});

test('a restore whose build fails is none, tells the watchers once, lets what it made go, and is not told as a loss again', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  const told: string[] = [];
  s.renderer!.watch(() => { told.push(s.renderer!.gpu); });
  r.fake.lose();
  r.fail.link = true;
  r.fake.restore();
  assert.equal(s.renderer!.gpu, 'none');
  assert.deepEqual(told, ['lost', 'none']);
  assert.equal(r.calls.deleteShader, r.calls.createShader, "every shader deleted, the good ones as well");
  assert.equal(r.calls.deleteProgram, 1, 'the failed program of the restore');
  assert.equal(r.fake.lost, true);
  s.renderer!.draw(r.ctx, RECT, 1, [chair(false)], 280);
  assert.equal(r.drawn.length, 0);
});

test('the story\'s switch: told when it changes, not when it does not; a watcher let go is not told; a listener that throws harms no other', () => {
  assert.equal(softwareAllowed(), false);
  const told: string[] = [];
  const off = watchSoftware(() => { told.push('a'); });
  watchSoftware(() => { throw new Error('bad listener'); });
  const off3 = watchSoftware(() => { told.push('c'); });
  assert.doesNotThrow(() => allowSoftware(true));
  assert.equal(softwareAllowed(), true);
  assert.deepEqual(told, ['a', 'c']);
  allowSoftware(true);
  assert.equal(told.length, 2);
  off();
  allowSoftware(false);
  assert.equal(softwareAllowed(), false);
  assert.deepEqual(told, ['a', 'c', 'c']);
  off3();
});

test('a listener of the renderer that throws harms no other and is not thrown to the loss', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  let told = 0;
  s.renderer!.watch(() => { throw new Error('bad'); });
  s.renderer!.watch(() => { told++; });
  assert.doesNotThrow(() => r.fake.lose());
  assert.equal(told, 1);
});

test('the materials table is on unit 2, the one the shader reads it from, so no wear picture overwrites it', async () => {
  const r = rig();
  makeSolids(r.env);
  await flush();
  const at = r.log.findIndex(([n, a]) => n === 'texImage2D' && a.length === 9);
  const unit = r.log.slice(0, at).filter(([n]) => n === 'activeTexture').at(-1)!;
  assert.equal(unit[1][0], r.fake.gl.TEXTURE0 + 2);
  assert.deepEqual(r.uniform('uniform1i', 'uUnder'), [[2]]);
});

test('an upload that fails partway through leaves nothing made and a renderer that is none', async () => {
  const r = rig({ throwOn: 'texImage2D', throwAt: 3 });
  const s = makeSolids(r.env);
  await flush();
  assert.equal(r.calls.texImage2D, 3, 'two textures uploaded before the third failed');
  assert.equal(s.renderer!.gpu, 'none');
  assert.equal(r.calls.deleteTexture, r.calls.createTexture);
  assert.equal(r.calls.deleteBuffer, r.calls.createBuffer);
});

test('a picture larger than the device can hold is a failure, not a black object that says it is ready', async () => {
  const r = rig({ maxTexture: SIZE.width - 1 });
  const s = makeSolids(r.env);
  await flush();
  assert.equal(s.renderer!.gpu, 'none');
  const fits = rig({ maxTexture: Math.max(SIZE.width, SIZE.height) });
  const t = makeSolids(fits.env);
  await flush();
  assert.equal(t.renderer!.gpu, 'ready');
});

test('the story\'s force-off of the solids: told when it changes through the same listeners, not when it does not, and reset by a story that turns it off', () => {
  assert.equal(piecesForced(), false);
  const told: string[] = [];
  const off = watchSoftware(() => { told.push(String(piecesForced())); });
  forcePieces(true);
  assert.equal(piecesForced(), true);
  forcePieces(true);
  assert.deepEqual(told, ['true']);
  forcePieces(false);
  assert.equal(piecesForced(), false);
  assert.deepEqual(told, ['true', 'false']);
  off();
});

test('looking at the page\'s solids before anything asked for them makes nothing: art loading, no WebGL', () => {
  assert.deepEqual(peekSolids(), { art: 'loading', gpu: 'none' });
});
