/**
 * The solids' renderer (docs/plans/2026-12-13-steel-chair-solids-plan.md, Task 4) on a stand-in context (engine/ui/glass/fake-gl.ts): what is made, drawn
 * and let go, what a loss and a restore do, and what a failure is. What the shader draws is the stories' and the owner's eye.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/steel-chair/solid.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MAX_TILE_PIXELS, tileDensity } from '../../../../engine/ui/cards/tiles.ts';
import { fakeCanvas } from '../../../../engine/ui/glass/fake-gl.ts';
import { SHADOW } from './placing.ts';
import { readMeshes } from './mesh.ts';
import { allowSoftware, forcePieces, loadArt, makeSolids, peekSolids, piecesForced, softwareAllowed, watchSoftware, type SolidArt, type SolidBody } from './solid.ts';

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
function rig(opts: { renderer?: string; noContext?: boolean; throwOn?: string; throwAt?: number; maxTexture?: number | null; bufferHeight?: number; nullOn?: string; attribs?: boolean; art?: () => Promise<SolidArt>; fail?: { compile?: boolean; link?: boolean } } = {}) {
  const { canvas, fake } = fakeCanvas();
  const calls: Record<string, number> = {};
  const log: [string, unknown[]][] = [];
  /** What each method answered, in order. */
  const returns: Record<string, unknown[]> = {};
  const fail = { compile: false, link: false, ...opts.fail };
  const gl = new Proxy(fake.gl, {
    get(t, prop: string) {
      if (opts.bufferHeight !== undefined && prop === 'drawingBufferHeight') return opts.bufferHeight;
      if (opts.renderer && prop === 'getExtension') return (n: string) => (n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 7 } : (t.getExtension as (x: string) => unknown)(n));
      if (prop === 'getParameter') return (p: number) => (p === 7 && opts.renderer ? opts.renderer : p === t.MAX_TEXTURE_SIZE ? (opts.maxTexture === undefined ? 4096 : opts.maxTexture) : null);
      if (opts.throwOn === prop && opts.throwAt === undefined) return () => { throw new Error('boom'); };
      if (opts.throwOn === prop) {
        const v = (t as unknown as Record<string, (...x: unknown[]) => unknown>)[prop]!;
        return (...a: unknown[]) => { calls[prop] = (calls[prop] ?? 0) + 1; if (calls[prop] === opts.throwAt) throw new Error('boom'); return v(...a); };
      }
      if (prop === 'getShaderParameter') return (s: unknown, p: number) => !(fail.compile && p === t.COMPILE_STATUS);
      if (prop === 'getProgramParameter') return (s: unknown, p: number) => !(fail.link && p === t.LINK_STATUS);
      if (opts.nullOn === prop) return (...a: unknown[]) => { calls[prop] = (calls[prop] ?? 0) + 1; log.push([prop, a]); return null; };
      if (opts.attribs && prop === 'getAttribLocation') return (p: unknown, name: string) => { calls[prop] = (calls[prop] ?? 0) + 1; log.push([prop, [p, name]]); return ['aPos', 'aNor', 'aMat', 'aShade'].indexOf(name) + 10; };
      const v = (t as unknown as Record<string, unknown>)[prop];
      return typeof v === 'function' ? (...a: unknown[]) => { calls[prop] = (calls[prop] ?? 0) + 1; log.push([prop, a]); const out = (v as (...x: unknown[]) => unknown)(...a); (returns[prop] ??= []).push(out); return out; } : v;
    },
  });
  (canvas as unknown as { getContext: () => unknown }).getContext = () => (opts.noContext ? null : gl);
  const drawn: unknown[][] = [];
  const ctx = { drawImage: (...a: unknown[]) => { drawn.push(a); } } as unknown as CanvasRenderingContext2D;
  let asked = 0;
  const env = { canvas: () => canvas, art: () => { asked++; return (opts.art ?? (() => Promise.resolve(art())))(); } };
  /** The arguments of each call of `name` to a uniform called `uniform`, after `start`. */
  const uniform = (name: string, uniform: string, start = 0) => log.slice(start).filter(([n, a]) => n === name && (a[0] as { name?: string } | null)?.name === uniform).map(([, a]) => a.slice(1));
  return { env, canvas, fake, calls, log, returns, drawn, ctx, fail, uniform, asked: () => asked };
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
  assert.ok(r.canvas.width >= 400 && r.canvas.height >= 400, 'the canvas holds the picture');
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

test('the viewport and the scissor count from the buffer the context has, so a browser that clamps the buffer still draws the picture it copies', async () => {
  const r = rig({ bufferHeight: 500 });
  const s = makeSolids(r.env);
  await flush();
  s.renderer!.draw(r.ctx, RECT, 2, [chair(false)], 280);
  assert.ok(r.canvas.height !== 500, 'the canvas the draw sized is not the buffer the context reports');
  assert.deepEqual(r.log.find(([n]) => n === 'viewport')![1], [0, 100, 400, 400]);
  assert.deepEqual(r.log.find(([n]) => n === 'scissor')![1], [0, 100, 400, 400]);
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

test('the picture copied is the rectangle\'s part of the canvas, its top-left corner, however the rectangle falls', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  s.renderer!.draw(r.ctx, RECT, 2, [chair(false)], 280);
  assert.deepEqual(r.drawn[0]!.slice(1, 5), [0, 0, 400, 400]);
  s.renderer!.draw(r.ctx, { left: 10, top: 20, right: 110.5, bottom: 70.25 }, 2, [chair(false)], 280);
  assert.deepEqual(r.drawn[1]!.slice(1), [0, 0, 201, 100, 10, 20, 100.5, 50.25]);
  assert.ok(r.canvas.width >= 201 && r.canvas.height >= 100);
});

test('the picture is drawn in the canvas\'s top-left corner: the viewport and the scissor are the rectangle\'s px at the canvas\'s top rows, so a clear touches nothing else', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  for (const rect of [RECT, { left: 10, top: 20, right: 110.5, bottom: 70.25 }, { left: 0, top: 0, right: 130, bottom: 90 }]) {
    const start = r.log.length;
    s.renderer!.draw(r.ctx, rect, 2, [chair(true)], 280);
    const mine = r.log.slice(start);
    const gl = r.fake.gl as unknown as Record<string, number>;
    const [, , cw, ch] = r.drawn.at(-1)!.slice(1, 5) as number[];
    const at = [0, r.canvas.height - ch!, cw, ch];
    assert.deepEqual(mine.find(([n]) => n === 'viewport')![1], at, JSON.stringify(rect));
    assert.deepEqual(mine.find(([n]) => n === 'scissor')![1], at, JSON.stringify(rect));
    const names = mine.map(([n]) => n);
    assert.ok(mine.some(([n, a]) => n === 'enable' && a[0] === gl.SCISSOR_TEST), 'the scissor is on');
    assert.ok(names.indexOf('scissor') < names.indexOf('clear'), 'before the first clear');
  }
});

test('the canvas is not made again for a rectangle a few px different: a falling body\'s rectangle changes every frame, and each new size is a new drawing buffer', async () => {
  const r = rig();
  const sets: string[] = [];
  let w = 100;
  let h = 100;
  Object.defineProperty(r.canvas, 'width', { get: () => w, set: (v: number) => { sets.push(`w${v}`); w = v; }, configurable: true });
  Object.defineProperty(r.canvas, 'height', { get: () => h, set: (v: number) => { sets.push(`h${v}`); h = v; }, configurable: true });
  const s = makeSolids(r.env);
  await flush();
  s.renderer!.draw(r.ctx, { left: 300, top: 1000, right: 480, bottom: 1170 }, 2, [chair(true)], 1200);
  const made = sets.length;
  for (let k = 1; k < 20; k++) {
    s.renderer!.draw(r.ctx, { left: 300 + k, top: 1000 + 7 * k, right: 480 + k + (k % 3) * 5, bottom: 1170 + 7 * k - (k % 4) * 6 }, 2, [chair(true)], 1200);
  }
  assert.equal(sets.length, made, `sized again: ${sets.slice(made).join(' ')}`);
  assert.equal(r.drawn.length, 20, 'and every one is drawn');
});


test('the density is the tile layer\'s: at most 2 whatever the screen asks, lowered past the board\'s width, and a canvas never passes a tile whatever the rectangle\'s shape', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  s.renderer!.draw(r.ctx, { left: 0, top: 0, right: 100, bottom: 100 }, 3, [chair(false)], 280);
  assert.deepEqual(r.drawn[0]!.slice(3, 5), [200, 200]);
  s.renderer!.draw(r.ctx, { left: 0, top: 0, right: 2400, bottom: 512 }, 2, [chair(false)], 280);
  assert.ok(r.canvas.width <= 2400 && r.canvas.width * r.canvas.height <= MAX_TILE_PIXELS, `${r.canvas.width} by ${r.canvas.height}`);
  assert.doesNotThrow(() => s.renderer!.draw(r.ctx, { left: 0, top: 0, right: 1e7, bottom: 0.1 }, 2, [chair(false)], 280));
  assert.ok(r.canvas.width * r.canvas.height <= MAX_TILE_PIXELS, 'a thin wide rectangle is not pushed past a tile by the one-pixel floor');
  assert.ok(r.canvas.width <= 2400);
});

test('the state a draw sets: depth test and blend on, premultiplied blend, the viewport the picture\'s size, one clear a pass of depth between the shadows and the bodies', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  const start = r.log.length;
  s.renderer!.draw(r.ctx, RECT, 2, [chair(true)], 280);
  const gl = r.fake.gl as unknown as Record<string, number>;
  const mine = r.log.slice(start);
  const enabled = mine.filter(([n]) => n === 'enable').map(([, a]) => a[0]);
  assert.ok(enabled.includes(gl.DEPTH_TEST) && enabled.includes(gl.BLEND));
  assert.deepEqual(mine.find(([n]) => n === 'blendFunc')![1], [gl.ONE, gl.ONE_MINUS_SRC_ALPHA]);
  assert.deepEqual(mine.find(([n]) => n === 'viewport')![1], [0, r.canvas.height - 400, 400, 400]);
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
  const start = r.log.length;
  s.renderer!.draw(r.ctx, { left: 7, top: 11, right: 307, bottom: 111 }, 1, [chair(false)], 90);
  assert.deepEqual(r.uniform('uniform2f', 'uSize', start)[0], [300, 100]);
  assert.deepEqual(r.uniform('uniform2f', 'uOrigin', start)[0], [7, 11]);
  assert.deepEqual(r.uniform('uniform1f', 'uFloor', start)[0], [90]);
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

/* ---- what the module asks of the context, call by call (the survivors of the mutation check) ---- */

const approx = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} is not ${b}`);
const sized = (width: number, height: number) => ({ width, height }) as unknown as TexImageSource;
const sourcesOf = (r: ReturnType<typeof rig>) => r.log.filter(([n]) => n === 'shaderSource').map(([, a]) => a[1] as string);
const ROT = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const M1 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1];
const M2 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 8, 9, 10, 1];
const custom = (shadow: boolean): SolidBody => ({
  object: 'chair', parts: [{ part: 'chair-back', matrix: M1 }, { part: 'chair-seat', matrix: M2 }, { part: 'chair-rear', matrix: IDENTITY }],
  rotation: ROT, scale: 1.5, position: { x: 210, y: 160, z: 30 }, opacity: 0.5, shadow,
});
const canBody = (shadow: boolean): SolidBody => ({
  object: 'can', parts: [{ part: 'can-body', matrix: IDENTITY }, { part: 'can-lid', matrix: IDENTITY }],
  rotation: IDENTITY, scale: 1, position: { x: 100, y: 100, z: 0 }, opacity: 1, shadow,
});
/** A drawn frame on a made renderer: the rig, and where the frame's calls begin in its log. */
async function frame(bodies: readonly SolidBody[], opts: Parameters<typeof rig>[0] = {}, density = 2) {
  const r = rig({ attribs: true, ...opts });
  const s = makeSolids(r.env);
  await flush();
  const start = r.log.length;
  s.renderer!.draw(r.ctx, RECT, density, bodies, 280);
  return { r, s, start, mine: r.log.slice(start) };
}

test('the shaders are written with real numbers, and keep apart the z of the whole world', () => {
  const r = rig();
  makeSolids(r.env);
  const [vert, frag] = sourcesOf(r) as [string, string];
  assert.ok(!/undefined|NaN|Infinity/.test(vert + frag), 'a number written by the helper is a number');
  const span = Number(/clamp\(-\(uBody\.z \+ r\.z\) \/ ([0-9.]+), -0\.99, 0\.5\)/.exec(vert)![1]);
  assert.ok(Math.abs(410 / span - 0.5) < 0.01, `z = -410 reaches the near end of the depth range: ${410 / span}`);
  assert.ok(810 / span < 0.99 && 810 / span > 0.97, `z = +810 stays inside the depth range: ${810 / span}`);
});

test('the uniforms looked up are the ones the two shaders declare, once each, and the attributes the vertex shader declares, in the order the draw uses', () => {
  const r = rig({ attribs: true });
  makeSolids(r.env);
  const [vert, frag] = sourcesOf(r) as [string, string];
  const declared = (src: string, kind: string) => [...src.matchAll(new RegExp(`${kind}\\s+(?:mediump\\s+)?\\w+\\s+(\\w+)\\s*;`, 'g'))].map((m) => m[1]!);
  const uniforms = new Set([...declared(vert, 'uniform'), ...declared(frag, 'uniform')]);
  const looked = r.log.filter(([n]) => n === 'getUniformLocation').map(([, a]) => a[1] as string);
  assert.deepEqual([...looked].sort(), [...uniforms].sort());
  assert.deepEqual(r.log.filter(([n]) => n === 'getAttribLocation').map(([, a]) => a[1]), declared(vert, 'attribute'));
});

test('the program is built in order: each shader created, given its source and compiled, both attached, linked, then used before its uniforms are looked up', () => {
  const r = rig();
  makeSolids(r.env);
  const gl = r.fake.gl;
  const names = r.log.map(([n]) => n);
  assert.deepEqual(r.log.filter(([n]) => n === 'createShader').map(([, a]) => a[0]), [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER]);
  const shaders = r.returns.createShader!;
  const [program] = r.returns.createProgram!;
  assert.equal(r.calls.compileShader, 2);
  assert.deepEqual(r.log.filter(([n]) => n === 'compileShader').map(([, a]) => a[0]), shaders);
  assert.deepEqual(r.log.filter(([n]) => n === 'shaderSource').map(([, a]) => a[0]), shaders);
  assert.deepEqual(r.log.filter(([n]) => n === 'attachShader').map(([, a]) => a), shaders.map((s) => [program, s]));
  assert.equal(r.calls.linkProgram, 1);
  assert.equal(r.log.find(([n]) => n === 'linkProgram')![1][0], program);
  assert.ok(names.lastIndexOf('attachShader') < names.indexOf('linkProgram'));
  assert.ok(names.indexOf('compileShader') < names.indexOf('attachShader'));
  const use = names.indexOf('useProgram');
  assert.ok(use > names.indexOf('linkProgram') && use < names.indexOf('getUniformLocation'), 'used before its uniforms are looked up (and set)');
  assert.equal(r.log[use]![1][0], program);
});

test('a context that answers no program, or no shader, is none and leaves nothing half made', () => {
  const noProgram = rig({ nullOn: 'createProgram' });
  assert.equal(makeSolids(noProgram.env).renderer, null);
  assert.equal(noProgram.calls.createShader ?? 0, 0, 'nothing is made for a program that is not there');
  assert.equal(noProgram.calls.deleteProgram ?? 0, 0, 'there is no program to delete');
  assert.equal(noProgram.fake.lost, true, 'the context is let go');
  const noShader = rig({ nullOn: 'createShader' });
  assert.equal(makeSolids(noShader.env).renderer, null);
  assert.equal(noShader.calls.deleteProgram, 1, 'the program that was made is deleted');
  assert.equal(noShader.calls.linkProgram ?? 0, 0);
});

test('the attributes are the shader\'s locations, each enabled, and drawn from the vertex block at the offsets of its layout', async () => {
  const { r, mine } = await frame([chair(false)]);
  const gl = r.fake.gl;
  assert.deepEqual(mine.filter(([n]) => n === 'enableVertexAttribArray').map(([, a]) => a[0]), [10, 11, 12, 13]);
  assert.deepEqual(mine.filter(([n]) => n === 'vertexAttribPointer').map(([, a]) => a), [
    [10, 3, gl.SHORT, false, 12, 0], [11, 3, gl.BYTE, true, 12, 6], [12, 1, gl.UNSIGNED_BYTE, false, 12, 9], [13, 1, gl.UNSIGNED_BYTE, true, 12, 10],
  ]);
});

test('the vertex and index buffers are bound and filled with the art\'s own bytes, and bound again for each draw', async () => {
  const a = art();
  const r = rig({ art: () => Promise.resolve(a) });
  const s = makeSolids(r.env);
  await flush();
  const gl = r.fake.gl;
  const [vb, ib] = r.returns.createBuffer!;
  const made = r.log.filter(([n]) => n === 'bindBuffer' || n === 'bufferData');
  assert.deepEqual(made.map(([n, x]) => [n, ...x]), [
    ['bindBuffer', gl.ARRAY_BUFFER, vb], ['bufferData', gl.ARRAY_BUFFER, a.meshes.vertices, gl.STATIC_DRAW],
    ['bindBuffer', gl.ELEMENT_ARRAY_BUFFER, ib], ['bufferData', gl.ELEMENT_ARRAY_BUFFER, a.meshes.indices, gl.STATIC_DRAW],
  ]);
  const start = r.log.length;
  s.renderer!.draw(r.ctx, RECT, 1, [chair(false)], 280);
  assert.deepEqual(r.log.slice(start).filter(([n]) => n === 'bindBuffer').map(([, x]) => x), [[gl.ARRAY_BUFFER, vb], [gl.ELEMENT_ARRAY_BUFFER, ib]]);
});

test('each picture is uploaded on its own unit, unpremultiplied, with its filter and clamped edges: the balls and wear smoothed, the materials\' table not', async () => {
  const r = rig();
  makeSolids(r.env);
  await flush();
  const gl = r.fake.gl;
  const made = r.returns.createTexture!;
  assert.equal(made.length, 6);
  const starts = r.log.map(([n], i) => (n === 'createTexture' ? i : -1)).filter((i) => i >= 0);
  const units = [0, 2, 1, 1, 1, 1];
  starts.forEach((at, k) => {
    const part = r.log.slice(at, starts[k + 1] ?? r.log.length);
    const names = part.map(([n]) => n);
    assert.deepEqual(part.find(([n]) => n === 'activeTexture')![1], [gl.TEXTURE0 + units[k]!], `texture ${k}'s unit`);
    assert.deepEqual(part.find(([n]) => n === 'bindTexture')![1], [gl.TEXTURE_2D, made[k]], `texture ${k} is bound`);
    assert.deepEqual(part.find(([n]) => n === 'pixelStorei')![1], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false]);
    assert.ok(names.indexOf('pixelStorei') < names.indexOf('texImage2D') && names.indexOf('bindTexture') < names.indexOf('texImage2D'));
    const filter = k === 1 ? gl.NEAREST : gl.LINEAR;
    assert.deepEqual(part.filter(([n]) => n === 'texParameteri').map(([, a]) => a), [
      [gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter],
      [gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ], `texture ${k}'s parameters`);
  });
  assert.deepEqual(r.uniform('uniform1i', 'uCaps'), [[0]]);
  assert.deepEqual(r.uniform('uniform1i', 'uWear'), [[1]]);
  assert.deepEqual(r.uniform('uniform1f', 'uCount'), [[meshes().materials.length]]);
});

test('the art may name 256 materials and no more; the table is as wide as the device allows and no wider', async () => {
  const withMaterials = (n: number) => () => Promise.resolve({ ...art(), meshes: { ...meshes(), materials: Array.from({ length: n }, (_, i) => `m${i}`), under: Array.from({ length: n }, () => [0, 0] as const) } });
  const at = rig({ art: withMaterials(256) });
  const a = makeSolids(at.env);
  await flush();
  assert.equal(a.renderer!.gpu, 'ready', '256 fit one byte');
  const over = rig({ art: withMaterials(257) });
  const b = makeSolids(over.env);
  await flush();
  assert.equal(b.renderer!.gpu, 'none');
  const wide = rig({ maxTexture: 64, art: withMaterials(70) });
  const c = makeSolids(wide.env);
  await flush();
  assert.equal(c.renderer!.gpu, 'none', 'a table wider than the device\'s largest texture');
  const fits = rig({ maxTexture: 64, art: withMaterials(64) });
  const d = makeSolids(fits.env);
  await flush();
  assert.equal(d.renderer!.gpu, 'ready');
});

test('a picture too wide, or too tall, for the device is a failure; a device that does not say its limit is not asked', async () => {
  for (const [w, h] of [[100, 10], [10, 100]] as const) {
    const r = rig({ maxTexture: 64, art: () => Promise.resolve({ ...art(), caps: sized(w, h) }) });
    const s = makeSolids(r.env);
    await flush();
    assert.equal(s.renderer!.gpu, 'none', `${w} by ${h}`);
  }
  const silent = rig({ maxTexture: null, art: () => Promise.resolve({ ...art(), caps: sized(100000, 100000) }) });
  const t = makeSolids(silent.env);
  await flush();
  assert.equal(t.renderer!.gpu, 'ready');
});

test('what a failed upload had made is let go: the wear pictures already uploaded, and no buffer or texture that was never made', async () => {
  const r = rig({ throwOn: 'texImage2D', throwAt: 5 });
  const s = makeSolids(r.env);
  await flush();
  assert.equal(s.renderer!.gpu, 'none');
  assert.equal(r.calls.texImage2D, 5);
  assert.equal(r.calls.createTexture, 5);
  assert.equal(r.calls.deleteTexture, 5, 'the balls, the table and two wear pictures, and the fifth that did not upload');
  assert.deepEqual(new Set(r.log.filter(([n]) => n === 'deleteTexture').map(([, a]) => a[0])), new Set(r.returns.createTexture));
  const none = rig({ art: () => Promise.resolve({ ...art(), meshes: { ...meshes(), materials: Array.from({ length: 300 }, (_, i) => `m${i}`), under: Array.from({ length: 300 }, () => [0, 0] as const) } }) });
  makeSolids(none.env);
  await flush();
  assert.equal(none.calls.deleteBuffer ?? 0, 0, 'no buffer was made');
  assert.equal(none.calls.deleteTexture ?? 0, 0, 'no texture was made');
  assert.equal(none.calls.deleteProgram, 1);
});

test('a throw while the program is being made is none, with what was made let go and the context too', () => {
  const late = rig({ throwOn: 'getExtension' });
  let s!: ReturnType<typeof makeSolids>;
  assert.doesNotThrow(() => { s = makeSolids(late.env); });
  assert.equal(s.renderer, null);
  assert.equal(late.calls.createProgram, 1);
  assert.equal(late.calls.deleteProgram, 1, 'the linked program is deleted');
  const early = rig({ throwOn: 'createProgram' });
  assert.equal(makeSolids(early.env).renderer, null);
  assert.equal(early.fake.lost, true, 'the context is let go');
});

test('a context whose listeners cannot be set is none', () => {
  const r = rig();
  (r.canvas as unknown as { addEventListener: () => void }).addEventListener = () => { throw new Error('no'); };
  const s = makeSolids(r.env);
  assert.equal(s.renderer, null);
});

test('the loss is cancelled, so the browser may restore it; after the renderer is let go for good a restore is ignored', async () => {
  const r = rig();
  makeSolids(r.env);
  await flush();
  const lost = new Event('webglcontextlost', { cancelable: true });
  r.canvas.dispatchEvent(lost);
  assert.equal(lost.defaultPrevented, true);
  const failing = rig({ throwOn: 'texImage2D' });
  const s = makeSolids(failing.env);
  let told = 0;
  s.renderer!.watch(() => { told++; });
  await flush();
  assert.equal(s.renderer!.gpu, 'none');
  assert.equal(told, 1);
  failing.fake.restore();
  assert.equal(s.renderer!.gpu, 'none', 'a restore after the end changes nothing');
  assert.equal(told, 1);
  assert.equal(failing.fake.counts.programs, 1, 'no program is made again');
});

test('art that arrives after the renderer was let go does not let the context go a second time', async () => {
  const r = rig({ fail: { compile: true } });
  const s = makeSolids(r.env);
  assert.equal(r.calls.getExtension, 1);
  await flush();
  assert.equal(s.art, 'ready');
  assert.equal(r.calls.getExtension, 1);
});

test('the page\'s watchers are told when the art is read, and one let go is not told again', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  let told = 0;
  const off = s.watch(() => { told++; });
  assert.equal(typeof off, 'function');
  await flush();
  assert.equal(told, 1);
  off();
  r.fake.lose();
  assert.equal(told, 1);
});

test('a frame that comes before the art draws nothing and does not so much as size the canvas', async () => {
  const d = defer();
  const r = rig({ art: () => d.promise });
  const s = makeSolids(r.env);
  const start = r.log.length;
  s.renderer!.draw(r.ctx, RECT, 2, [chair(true)], 280);
  assert.equal(r.log.length, start, 'the context is not touched');
  assert.equal(r.drawn.length, 0);
  assert.equal(r.canvas.width, 100);
});

test('a frame has no area, or no density, or too many pixels to count: nothing is drawn and the context is not set up', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  const start = r.log.length;
  const rects: [typeof RECT, number][] = [
    [{ left: 0, top: 0, right: 100, bottom: 0 }, 1], [{ left: 0, top: 0, right: 100, bottom: -5 }, 1],
    [{ left: 0, top: 0, right: 0, bottom: 100 }, 1], [{ left: 0, top: 0, right: -5, bottom: 100 }, 1],
    [{ left: 0, top: 0, right: 100, bottom: 100 }, 0], [{ left: 0, top: 0, right: 100, bottom: 100 }, -1],
    [{ left: 0, top: 0, right: 100, bottom: 100 }, Number.NaN], [{ left: 0, top: 0, right: 1e150, bottom: 1e150 }, 1e10],
  ];
  for (const [rect, density] of rects) s.renderer!.draw(r.ctx, rect, density, [chair(false)], 280);
  assert.deepEqual([...new Set(r.log.slice(start).map(([n]) => n))], ['isContextLost'], 'the context is only asked whether it is lost');
  assert.equal(r.drawn.length, 0);
});

test('the picture is the size the tile layer\'s density and the tile cap allow; the canvas holds it, sized in steps, and only ever grows', async () => {
  const r = rig();
  const sets: string[] = [];
  let w = 100;
  let h = 100;
  Object.defineProperty(r.canvas, 'width', { get: () => w, set: (v: number) => { sets.push(`w${v}`); w = v; }, configurable: true });
  Object.defineProperty(r.canvas, 'height', { get: () => h, set: (v: number) => { sets.push(`h${v}`); h = v; }, configurable: true });
  const s = makeSolids(r.env);
  await flush();
  const draw = (right: number, bottom: number, density: number) => s.renderer!.draw(r.ctx, { left: 0, top: 0, right, bottom }, density, [chair(false)], 280);
  draw(200, 200, 2);
  assert.deepEqual(sets, ['w448', 'h448'], 'up to the next step of 64');
  draw(200, 200, 2);
  draw(210, 190, 2);
  assert.deepEqual(sets, ['w448', 'h448'], 'a size it holds is not set again, which would make a new drawing buffer');
  draw(100, 60, 2);
  draw(220, 100, 2);
  assert.deepEqual(sets, ['w448', 'h448'], 'a smaller one after a larger one does not resize it, however much is spare');
  assert.deepEqual(r.drawn.at(-1)!.slice(3, 5), [440, 200], 'and is still drawn at its own size');
  draw(300, 200, 2);
  assert.deepEqual(sets, ['w448', 'h448', 'w640'], 'one it does not hold is grown, in the dimension it does not hold');
  draw(100, 100, 2);
  draw(200, 200, 2);
  assert.deepEqual(sets, ['w448', 'h448', 'w640'], 'and does not shrink again');
  draw(150, 330, 2);
  assert.deepEqual([w, h], [640, 704], 'a taller one grows the height, and the width keeps the larger of what it had and what is asked');
  draw(400, 100, 2);
  assert.deepEqual([w, h], [832, 704], 'a wider one grows the width, and the height keeps the larger');
  for (const [right, bottom, density] of [[1000, 3000, 2], [2400, 1024, 3], [500, 7000, 1.5], [1500, 1500, 2], [1200, 512, 2], [1199.5, 511.5, 2]] as const) {
    draw(right, bottom, density);
    const d = Math.min(tileDensity(right, density, density), Math.sqrt(MAX_TILE_PIXELS / (right * bottom)));
    const picture = [Math.max(1, Math.floor(right * d)), Math.max(1, Math.floor(bottom * d))];
    assert.deepEqual(r.drawn.at(-1)!.slice(3, 5), picture, `${right} by ${bottom} at ${density}`);
    assert.ok(r.canvas.width >= picture[0]! && r.canvas.height >= picture[1]!, 'the canvas holds it');
    assert.ok(r.canvas.width * r.canvas.height <= MAX_TILE_PIXELS && r.canvas.width <= 2400, `never past a tile: ${r.canvas.width} by ${r.canvas.height}`);
  }
  draw(1000, 3000, 2);
  assert.ok(r.drawn.at(-1)![3] as number * (r.drawn.at(-1)![4] as number) > MAX_TILE_PIXELS * 0.98, 'a tall rectangle is drawn as dense as the cap allows, not less');
});

test('growing never passes the tile cap: when the larger of what the canvas had and what is asked would, the picture is given its own size', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  const draw = (right: number, bottom: number, density: number) => s.renderer!.draw(r.ctx, { left: 0, top: 0, right, bottom }, density, [chair(false)], 280);
  draw(1200, 200, 2);
  draw(200, 1500, 2);
  assert.ok(r.canvas.width >= (r.drawn.at(-1)![3] as number) && r.canvas.height >= (r.drawn.at(-1)![4] as number), 'it holds the picture');
  assert.ok(r.canvas.width * r.canvas.height <= MAX_TILE_PIXELS && r.canvas.width <= 2400, `the union of a wide and a tall one is not a tile: ${r.canvas.width} by ${r.canvas.height}`);
});

test('a context restore may start the canvas over: it is kept through the restore, not shrunk, and still grows', async () => {
  const r = rig();
  const s = makeSolids(r.env);
  await flush();
  const draw = (right: number, bottom: number) => s.renderer!.draw(r.ctx, { left: 0, top: 0, right, bottom }, 2, [chair(false)], 280);
  draw(300, 300);
  const [w, h] = [r.canvas.width, r.canvas.height];
  r.fake.lose();
  r.fake.restore();
  await flush();
  draw(100, 100);
  assert.ok(r.canvas.width >= 200 && r.canvas.height >= 200, 'the small picture after a restore is held');
  assert.ok(r.canvas.width <= w && r.canvas.height <= h, 'and the canvas is no larger than it was');
  draw(500, 500);
  assert.ok(r.canvas.width >= 1000 && r.canvas.height >= 1000, 'a larger one grows it after the restore');
});

test('the state a frame is drawn in: cleared to clear, depth 1, nearer wins, the program in use, the vertex and index buffers bound, the shadow\'s ink an eighth of the whole', async () => {
  const { r, mine } = await frame([chair(false)]);
  const gl = r.fake.gl;
  const of = (n: string) => mine.filter(([x]) => x === n).map(([, a]) => a);
  assert.deepEqual(of('clearColor'), [[0, 0, 0, 0]]);
  assert.deepEqual(of('clearDepth'), [[1]]);
  assert.deepEqual(of('depthFunc'), [[gl.LESS]]);
  assert.deepEqual(of('useProgram'), [[r.returns.createProgram![0]]]);
  const [vb, ib] = r.returns.createBuffer!;
  assert.deepEqual(of('bindBuffer'), [[gl.ARRAY_BUFFER, vb], [gl.ELEMENT_ARRAY_BUFFER, ib]]);
  assert.equal(r.uniform('uniform1f', 'uInk').length, 1);
  approx(r.uniform('uniform1f', 'uInk')[0]![0] as number, SHADOW.ink / 8, 'uInk');
});

test('the eight shadow passes are on a spiral of the disc and each a hair nearer than the one before; the bodies are drawn after with the shadow off', async () => {
  const { r, start } = await frame([chair(true)]);
  const passes = r.uniform('uniform4f', 'uShadow', start);
  assert.equal(passes.length, 9);
  passes.slice(0, 8).forEach((p, i) => {
    assert.equal(p[0], 1);
    approx(p[1] as number, Math.sqrt((i + 0.5) / 8) * Math.cos(i * 2.399963), `pass ${i} x`);
    approx(p[2] as number, Math.sqrt((i + 0.5) / 8) * Math.sin(i * 2.399963), `pass ${i} y`);
    approx(p[3] as number, 0.9 - i * 0.01, `pass ${i} depth`);
  });
  assert.deepEqual(passes[8], [0, 0, 0, 0]);
});

test('what a body and its parts set for each draw: its turn, scale, place and opacity, and each part\'s matrix, wear map, box, wrap and indices', async () => {
  const { r, start, mine } = await frame([custom(true)]);
  const gl = r.fake.gl;
  const all = <T>(x: T) => Array.from({ length: 9 }, () => x);
  assert.deepEqual(r.uniform('uniformMatrix4fv', 'uRot', start), all([false, ROT]));
  assert.deepEqual(r.uniform('uniform1f', 'uScale', start), all([1.5]));
  assert.deepEqual(r.uniform('uniform3f', 'uBody', start), all([210, 160, 30]));
  assert.deepEqual(r.uniform('uniform1f', 'uOpacity', start), all([0.5]));
  const m = meshes().parts;
  const names = ['chair-back', 'chair-seat', 'chair-rear'];
  assert.deepEqual(r.uniform('uniformMatrix4fv', 'uPart', start), Array.from({ length: 9 }, () => [[false, M1], [false, M2], [false, IDENTITY]]).flat());
  assert.deepEqual(r.uniform('uniform4f', 'uMap', start), Array.from({ length: 9 }, () => names.map((n) => [...m.get(n)!.map!])).flat());
  assert.deepEqual(r.uniform('uniform2f', 'uMapBox', start), Array.from({ length: 9 }, () => names.map((n) => [...m.get(n)!.box])).flat());
  assert.deepEqual(r.uniform('uniform1f', 'uWrap', start), Array.from({ length: 9 }, () => names.map(() => [0])).flat());
  assert.deepEqual(mine.filter(([n]) => n === 'drawElements').map(([, a]) => a), Array.from({ length: 9 }, () => names.map((n) => [gl.TRIANGLES, m.get(n)!.count, gl.UNSIGNED_SHORT, m.get(n)!.first * 2])).flat());
});

test('a round part wraps, a part with no map has none, and a box of 0 is read as 1', async () => {
  const a = art();
  const parts = new Map(a.meshes.parts);
  parts.set('flat-zero', { name: 'flat-zero', first: 0, count: 3, wrap: 'flat', box: [30, 0], map: [0.1, 0.2, 0.3, 0.4] });
  const { r, start } = await frame([canBody(false), { ...chair(false), parts: [{ part: 'flat-zero', matrix: IDENTITY }] }], { art: () => Promise.resolve({ ...a, meshes: { ...a.meshes, parts } }) });
  assert.deepEqual(r.uniform('uniform1f', 'uWrap', start), [[1], [1], [0]]);
  assert.deepEqual(r.uniform('uniform4f', 'uMap', start).filter((x) => x.length === 4 && x[1] !== 0 || x[0] === 0).slice(0, 3), [[0, 0, 1, 1], [0, 0, 0, 0], [0.1, 0.2, 0.3, 0.4]]);
  assert.deepEqual(r.uniform('uniform2f', 'uMapBox', start), [[1, 84], [1, 12], [30, 1]]);
  assert.equal(r.drawn.length, 1);
});

test('a part the art does not have is skipped, and the others are drawn; a body whose object has no wear picture is drawn without one', async () => {
  const { r } = await frame([{ ...chair(false), parts: [{ part: 'no-such-part', matrix: IDENTITY }, { part: 'chair-back', matrix: IDENTITY }] }, { ...chair(false), object: 'bogus' as never }]);
  assert.equal(r.calls.drawElements, 1 + 3);
  assert.equal(r.drawn.length, 1);
});

test('only the bodies that cast a shadow are drawn in its passes, even beside ones that do not', async () => {
  const { r, mine } = await frame([chair(true), canBody(false)]);
  const names = mine.map(([n]) => n);
  const middle = names.lastIndexOf('clear');
  assert.equal(names.slice(0, middle).filter((n) => n === 'drawElements').length, 3 * 8);
  assert.equal(names.slice(middle).filter((n) => n === 'drawElements').length, 3 + 2);
  assert.equal(r.uniform('uniform1f', 'uOpacity').length, 8 + 2, 'a body that casts nothing is not given to a pass');
});

test('a body\'s wear picture is bound on unit 1, with a texel the size of one of its pixels', async () => {
  const a = art();
  const wear = { chair: sized(128, 32), can: sized(0, 0), ladder: sized(8, 8), extinguisher: sized(8, 8) };
  const { r, start, mine } = await frame([chair(false), canBody(false)], { art: () => Promise.resolve({ ...a, wear }) });
  const gl = r.fake.gl;
  const [, , chairTexture, canTexture] = r.returns.createTexture!;
  const binds = mine.map(([n, x]) => [n, ...x]).filter((x) => x[0] === 'activeTexture' || x[0] === 'bindTexture');
  assert.deepEqual(binds, [['activeTexture', gl.TEXTURE1], ['bindTexture', gl.TEXTURE_2D, chairTexture], ['activeTexture', gl.TEXTURE1], ['bindTexture', gl.TEXTURE_2D, canTexture]]);
  assert.deepEqual(r.uniform('uniform2f', 'uTexel', start), [[1 / 128, 1 / 32], [1, 1]]);
});

/* ---- the real environment: the art read from its files, and the page's one renderer ---- */

const KEYS = ['index', 'bytes', 'caps', 'chair', 'can', 'ladder', 'extinguisher'] as const;
const modules = Object.fromEntries(KEYS.map((k) => [k, () => Promise.resolve({ default: `/art/${k}` })])) as unknown as Parameters<typeof loadArt>[0];
type Globals = { fetch?: unknown; createImageBitmap?: unknown; document?: unknown };
async function withGlobals<T>(over: Globals, run: () => Promise<T>): Promise<T> {
  const g = globalThis as unknown as Globals;
  const before = { fetch: g.fetch, createImageBitmap: g.createImageBitmap, document: g.document };
  Object.assign(g, over);
  try { return await run(); } finally { Object.assign(g, before); if (before.document === undefined) delete g.document; }
}
/** A fetch that serves the art's own index and bytes, and a blob (named by its url) for a picture; `bad` is a url that answers 404. */
function stubs(bad?: string) {
  const asked: string[] = [];
  const decoded: { blob: unknown; options: unknown }[] = [];
  const fetch = async (url: string) => {
    asked.push(url);
    if (url === bad) return { ok: false, status: 404 };
    return {
      ok: true, status: 200,
      json: async () => JSON.parse(readFileSync(here('meshes.json'), 'utf8')) as unknown,
      arrayBuffer: async () => bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength),
      blob: async () => ({ of: url }),
    };
  };
  const createImageBitmap = async (blob: { of: string }, options: unknown) => { decoded.push({ blob, options }); return { bitmap: blob.of }; };
  return { asked, decoded, fetch, createImageBitmap };
}

test('the art is read from its files: the meshes strictly, and each picture decoded without premultiplying or converting its color', async () => {
  const st = stubs();
  const loaded = await withGlobals({ fetch: st.fetch, createImageBitmap: st.createImageBitmap }, () => loadArt(modules));
  assert.deepEqual([...st.asked].sort(), KEYS.map((k) => `/art/${k}`).sort());
  assert.equal(loaded.meshes.parts.size, meshes().parts.size);
  assert.deepEqual(loaded.meshes.materials, meshes().materials);
  assert.deepEqual(loaded.caps, { bitmap: '/art/caps' });
  assert.deepEqual(loaded.wear, { chair: { bitmap: '/art/chair' }, can: { bitmap: '/art/can' }, ladder: { bitmap: '/art/ladder' }, extinguisher: { bitmap: '/art/extinguisher' } });
  assert.equal(st.decoded.length, 5);
  for (const d of st.decoded) assert.deepEqual(d.options, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
});

test('a file that does not come is a rejection that names the file and the status', async () => {
  const st = stubs('/art/caps');
  await withGlobals({ fetch: st.fetch, createImageBitmap: st.createImageBitmap }, async () => {
    await assert.rejects(loadArt(modules), (e: Error) => e.message === '/art/caps: 404');
  });
});

let fresh = 0;
const newPage = async () => (await import(`./solid.ts?page=${++fresh}`)) as typeof import('./solid.ts');

test('the page\'s renderer is made once, on a canvas the document makes, and shared; looking at it makes nothing', async () => {
  const mod = await newPage();
  assert.deepEqual(mod.peekSolids(), { art: 'loading', gpu: 'none' });
  const { canvas } = fakeCanvas();
  const made: string[] = [];
  const st = stubs();
  await withGlobals({ document: { createElement: (tag: string) => { made.push(tag); return canvas; } }, fetch: st.fetch, createImageBitmap: st.createImageBitmap }, async () => {
    const page = mod.solids();
    assert.ok(page);
    assert.equal(mod.solids(), page);
    assert.deepEqual(made, ['canvas']);
    assert.equal(page.renderer!.gpu, 'ready');
    assert.deepEqual(mod.peekSolids(), { art: 'loading', gpu: 'ready' });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(mod.peekSolids().gpu, 'ready');
  });
});

test('with no document the page has no renderer, and looking at it says none', async () => {
  const mod = await newPage();
  const page = mod.solids();
  assert.equal(page.renderer, null);
  assert.deepEqual(mod.peekSolids(), { art: 'loading', gpu: 'none' });
});
