/**
 * The stand-in context (fake-gl.ts) is test support, but the haze loop's tests rest on what it says it does: that it counts what was made and drawn, that a lost
 * context makes nothing and is told to its canvas, and that its constants and sizes are stable. These pin that, so a fake that drifts fails here and not as a
 * confusing failure in the tests that use it.
 */
import assert from 'node:assert/strict';
import { describe, test as it } from 'node:test';
import { fakeCanvas, makeFakeGl } from './fake-gl.ts';

type GlMethod = 'createShader' | 'createProgram' | 'createBuffer' | 'createTexture' | 'createFramebuffer' | 'drawArrays' | 'texImage2D' | 'texSubImage2D'
  | 'getUniformLocation' | 'uniform1f' | 'getShaderParameter' | 'getProgramParameter' | 'getShaderInfoLog' | 'getProgramInfoLog' | 'checkFramebufferStatus'
  | 'getExtension' | 'isContextLost';
type Gl = Record<GlMethod, (...a: unknown[]) => unknown> & { drawingBufferWidth: number; drawingBufferHeight: number };
const glOf = (f: { gl: WebGLRenderingContext }) => f.gl as unknown as Gl;

describe('the fake context', () => {
  it('has a 100 by 100 drawing buffer unless it is given a size, and follows the size it is given', () => {
    const t = new EventTarget();
    const plain = makeFakeGl(t);
    assert.equal(glOf(plain).drawingBufferWidth, 100);
    assert.equal(glOf(plain).drawingBufferHeight, 100);
    let size = { width: 7, height: 9 };
    const sized = makeFakeGl(t, () => size);
    assert.equal(glOf(sized).drawingBufferWidth, 7);
    assert.equal(glOf(sized).drawingBufferHeight, 9);
    size = { width: 20, height: 30 };
    assert.equal(glOf(sized).drawingBufferWidth, 20);
    assert.equal(glOf(sized).drawingBufferHeight, 30);
  });

  it('starts with every count at zero', () => {
    const { fake } = fakeCanvas();
    assert.deepEqual(fake.counts, { draws: 0, framebuffers: 0, programs: 0, textures: 0, texImage2D: 0, texSubImage2D: 0, uniform1f: 0 });
    assert.deepEqual(fake.uniforms1f, []);
    assert.equal(fake.lost, false);
  });

  it('makes shaders, programs, buffers, textures and framebuffers of their kind, and counts the last three kinds it counts', () => {
    const { fake } = fakeCanvas();
    const gl = glOf(fake);
    assert.deepEqual(gl.createShader(), { kind: 'shader' });
    assert.deepEqual(gl.createProgram(), { kind: 'program' });
    assert.deepEqual(gl.createBuffer(), { kind: 'buffer' });
    assert.deepEqual(gl.createTexture(), { kind: 'texture' });
    assert.deepEqual(gl.createFramebuffer(), { kind: 'framebuffer' });
    gl.createProgram();
    gl.createTexture();
    gl.createTexture();
    gl.createFramebuffer();
    assert.equal(fake.counts.programs, 2);
    assert.equal(fake.counts.textures, 3);
    assert.equal(fake.counts.framebuffers, 2);
  });

  it('counts draws and uploads, and uniform1f with the name it was set on', () => {
    const { fake } = fakeCanvas();
    const gl = glOf(fake);
    gl.drawArrays(); gl.drawArrays();
    gl.texImage2D(); gl.texImage2D(); gl.texImage2D();
    gl.texSubImage2D();
    assert.equal(fake.counts.draws, 2);
    assert.equal(fake.counts.texImage2D, 3);
    assert.equal(fake.counts.texSubImage2D, 1);
    const loc = gl.getUniformLocation({}, 'u_t');
    assert.deepEqual(loc, { name: 'u_t' });
    gl.uniform1f(loc, 0.5);
    gl.uniform1f(gl.getUniformLocation({}, 'u_k'), 2);
    assert.equal(fake.counts.uniform1f, 2);
    assert.deepEqual(fake.uniforms1f, [{ name: 'u_t', value: 0.5 }, { name: 'u_k', value: 2 }]);
  });

  it('answers compile and link as good, with empty logs, and a framebuffer as complete', () => {
    const { fake } = fakeCanvas();
    const gl = glOf(fake);
    assert.equal(gl.getShaderParameter(), true);
    assert.equal(gl.getProgramParameter(), true);
    assert.equal(gl.getShaderInfoLog(), '');
    assert.equal(gl.getProgramInfoLog(), '');
    assert.equal(gl.checkFramebufferStatus(), (fake.gl as unknown as { FRAMEBUFFER_COMPLETE: number }).FRAMEBUFFER_COMPLETE);
  });

  it('gives each constant one stable value, distinct from the others, from 0x1000 up, and an unknown method does nothing', () => {
    const { fake } = fakeCanvas();
    const gl = fake.gl as unknown as Record<string, unknown>;
    const a = gl.ALPHA as number;
    const b = gl.BETA as number;
    assert.equal(a, 0x1000);
    assert.equal(b, 0x1001);
    assert.equal(gl.ALPHA, a);
    assert.equal(gl.GAMMA_2, 0x1002);
    assert.equal((gl.someUnknownCall as () => unknown)(), undefined);
    assert.equal(typeof gl.someUnknownCall, 'function');
  });

  it('offers WEBGL_lose_context and no other extension', () => {
    const { fake } = fakeCanvas();
    const gl = glOf(fake);
    assert.equal(gl.getExtension('OES_texture_float'), null);
    const ext = gl.getExtension('WEBGL_lose_context') as { loseContext(): void; restoreContext(): void };
    ext.loseContext();
    assert.equal(fake.lost, true);
    assert.equal(gl.isContextLost(), true);
    ext.restoreContext();
    assert.equal(fake.lost, false);
    assert.equal(gl.isContextLost(), false);
  });
});

describe('a lost context', () => {
  it('is told to the canvas as a cancelable webglcontextlost, once, and restored as webglcontextrestored, once', () => {
    const { canvas, fake } = fakeCanvas();
    const seen: { type: string; cancelable: boolean }[] = [];
    canvas.addEventListener('webglcontextlost', (e) => seen.push({ type: e.type, cancelable: e.cancelable }));
    canvas.addEventListener('webglcontextrestored', (e) => seen.push({ type: e.type, cancelable: e.cancelable }));
    fake.restore();
    assert.deepEqual(seen, [], 'restoring a context that is not lost tells nothing');
    fake.lose();
    fake.lose();
    assert.deepEqual(seen, [{ type: 'webglcontextlost', cancelable: true }]);
    fake.restore();
    fake.restore();
    assert.deepEqual(seen, [{ type: 'webglcontextlost', cancelable: true }, { type: 'webglcontextrestored', cancelable: false }]);
  });

  it('can be set lost without an event, and is the same object when asked for again', () => {
    const { canvas, fake } = fakeCanvas();
    let told = 0;
    canvas.addEventListener('webglcontextlost', () => told++);
    fake.lost = true;
    assert.equal(fake.lost, true);
    assert.equal(told, 0);
    assert.equal(canvas.getContext('webgl'), fake.gl);
    fake.lost = false;
    assert.equal(fake.lost, false);
  });

  it('makes nothing, draws nothing and uploads nothing, but still records uniforms', () => {
    const { fake } = fakeCanvas();
    const gl = glOf(fake);
    fake.lose();
    for (const make of ['createShader', 'createProgram', 'createBuffer', 'createTexture', 'createFramebuffer'] as const) assert.equal(gl[make](), null, make);
    gl.drawArrays(); gl.texImage2D(); gl.texSubImage2D();
    assert.deepEqual(fake.counts, { draws: 0, framebuffers: 0, programs: 0, textures: 0, texImage2D: 0, texSubImage2D: 0, uniform1f: 0 });
    gl.uniform1f({ name: 'x' }, 1);
    assert.equal(fake.counts.uniform1f, 1);
    fake.restore();
    assert.deepEqual(gl.createShader(), { kind: 'shader' });
    gl.drawArrays();
    assert.equal(fake.counts.draws, 1);
  });
});

describe('the fake canvas', () => {
  it('tells its events to the listeners registered for that type, until they are removed', () => {
    const { canvas } = fakeCanvas();
    const calls: string[] = [];
    const a = () => calls.push('a');
    const b = () => calls.push('b');
    canvas.addEventListener('x', a);
    canvas.addEventListener('x', b);
    canvas.addEventListener('y', () => calls.push('y'));
    assert.equal(canvas.dispatchEvent(new Event('x')), true);
    assert.deepEqual(calls, ['a', 'b']);
    canvas.removeEventListener('x', a);
    canvas.dispatchEvent(new Event('x'));
    assert.deepEqual(calls, ['a', 'b', 'b']);
    canvas.removeEventListener('never-added', a);
    assert.doesNotThrow(() => canvas.removeEventListener('z', a));
  });

  it('answers false when a listener prevents a cancelable event, and true when none does', () => {
    const { canvas } = fakeCanvas();
    assert.equal(canvas.dispatchEvent(new Event('nobody', { cancelable: true })), true);
    canvas.addEventListener('c', (e) => e.preventDefault());
    assert.equal(canvas.dispatchEvent(new Event('c', { cancelable: true })), false);
    assert.equal(canvas.dispatchEvent(new Event('c')), true, 'an event that cannot be canceled is not prevented');
  });

  it('is 100 by 100 and the drawing buffer follows its size', () => {
    const { canvas, fake } = fakeCanvas();
    assert.equal(canvas.width, 100);
    assert.equal(canvas.height, 100);
    assert.equal(glOf(fake).drawingBufferWidth, 100);
    canvas.width = 640;
    canvas.height = 480;
    assert.equal(glOf(fake).drawingBufferWidth, 640);
    assert.equal(glOf(fake).drawingBufferHeight, 480);
  });
});
