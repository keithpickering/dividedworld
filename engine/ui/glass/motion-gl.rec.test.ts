/**
 * The haze loop's draw, held call by call: what `createMotionGl` asks of a WebGL context (what it builds, what it uploads, what it draws and what it lets go), through a
 * recording stand-in that is richer than fake-gl.ts's, and the pure parts at their edges. A real shader is compiled and drawn only in a browser
 * (e2e/haze-motion.spec.ts); this holds everything the draw hands to it.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, test as it } from 'node:test';
import type { FieldMotion } from '../types.ts';
import { MAX_LAYERS, MAX_REGIONS, bandSample, bandUniforms, createFades, createMotionGl, easeInOut, inkOf, mixInk, parseColor, parseMs, screenMs, topEnvelope } from './motion-gl.ts';

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);
const nearAll = (a: readonly number[], b: readonly number[], eps = 1e-6) => { assert.equal(a.length, b.length); a.forEach((x, i) => near(x, b[i]!, eps)); };

// ---- a recording context ----

interface Loc { kind: 'loc'; name: string }
type Over = Record<string, (...a: unknown[]) => unknown>;

function fmt(a: unknown): string {
  if (a instanceof Float32Array) return `[${Array.from(a).join(',')}]`;
  if (a && typeof a === 'object' && 'kind' in a) return (a as { kind: string }).kind === 'loc' ? `@${(a as Loc).name}` : String((a as { kind: string }).kind);
  return typeof a === 'string' ? a : JSON.stringify(a);
}

function rec(over: Over = {}, size = { width: 100, height: 100 }) {
  const log: string[] = [];
  const calls: { name: string; args: unknown[] }[] = [];
  const listeners = new Map<string, Set<(e: Event) => void>>();
  const state = { lost: false, prevented: 0, contexts: [] as unknown[][] };
  const ext = {
    loseContext: () => { log.push('ext.loseContext()'); calls.push({ name: 'ext.loseContext', args: [] }); api.lose(); },
  };
  const defaults: Over = {
    isContextLost: () => state.lost,
    createShader: (t) => (state.lost ? null : { kind: `shader:${String(t)}` }),
    createProgram: () => (state.lost ? null : { kind: 'program' }),
    createBuffer: () => ({ kind: 'buffer' }),
    createTexture: () => ({ kind: 'texture' }),
    getUniformLocation: (_p, name) => ({ kind: 'loc', name }),
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getExtension: (n) => (n === 'WEBGL_lose_context' ? ext : null),
  };
  const gl = new Proxy({}, {
    get(_t, prop: string) {
      if (prop === 'drawingBufferWidth') return size.width;
      if (prop === 'drawingBufferHeight') return size.height;
      if (/^[A-Z0-9_]+$/.test(prop)) return prop;
      return (...args: unknown[]) => {
        const copy = args.map((a) => (a instanceof Float32Array ? new Float32Array(a) : a));
        log.push(`${prop}(${copy.map(fmt).join(', ')})`);
        calls.push({ name: prop, args: copy });
        return (over[prop] ?? defaults[prop])?.(...args);
      };
    },
  }) as unknown as WebGLRenderingContext;
  const canvas = {
    width: size.width,
    height: size.height,
    getContext: (...a: unknown[]) => { state.contexts.push(a); return over['getContext']?.(...a) === null ? null : gl; },
    addEventListener: (t: string, l: (e: Event) => void) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(l); },
    removeEventListener: (t: string, l: (e: Event) => void) => { listeners.get(t)?.delete(l); },
  } as unknown as HTMLCanvasElement;
  const dispatch = (e: Event) => { for (const l of [...(listeners.get(e.type) ?? [])]) l(e); if (e.defaultPrevented) state.prevented++; };
  const api = {
    canvas, gl, log, calls, state, listeners, size,
    named: (name: string) => calls.filter((c) => c.name === name),
    /** The values of every `fn(@loc, ...)` call on the location named `loc`. */
    uni: (fn: string, loc: string) => calls.filter((c) => c.name === fn && (c.args[0] as Loc | undefined)?.name === loc).map((c) => (c.args.length === 2 ? c.args[1] : c.args.slice(1))),
    lose() { if (state.lost) return; state.lost = true; dispatch(new Event('webglcontextlost', { cancelable: true })); },
    restore() { if (!state.lost) return; state.lost = false; dispatch(new Event('webglcontextrestored')); },
    /** A loss the context has but has not yet told (a real one tells its event a task later). */
    loseSilently() { state.lost = true; },
  };
  return api;
}

const frame = { width: 8, height: 4 } as unknown as TexImageSource;
const win = { x: 0, y: 0, width: 100, height: 100 };
const m1: FieldMotion = {
  sources: [{ src: 'x', codec: 'av01.0.08M.08', bitrate: 1 }], seconds: 24, fps: 24, width: 200, height: 400, view: { width: 200, height: 100 },
  layers: [
    { rect: { x: 10, y: 20, width: 100, height: 50 }, view: { y: 5, height: 25 } },
    { rect: { x: 30, y: 80, width: 120, height: 60 }, view: { y: 40, height: 30 } },
    { rect: { x: 50, y: 160, width: 80, height: 40 }, view: { y: 60, height: 20 } },
  ],
};
const lay = [{ max: 0.5, lit: 'top' as const }, { max: 0.6, lit: 'top' as const }, { max: 0.7, lit: 'floor' as const }];
const cols = [{ color: '#ff0000', opacity: 1 }, { color: '#00ff00', opacity: 0.5 }, { color: '#0000ff', opacity: 0.25 }];
const region = (extra: object = {}) => ({ id: 'a', rect: win, window: win, colors: cols, ...extra });
const build = (over: Over = {}, opts = {}) => { const r = rec(over); const gl = createMotionGl(r.canvas, opts); return { r, gl }; };

// ---- the pure parts, at their edges ----

describe('parseColor edges', () => {
  it('takes upper case, trims, and takes exactly 3, 6 or 8 digits, whole', () => {
    assert.deepEqual(parseColor(' #FF0000 '), [1, 0, 0, 1]);
    assert.deepEqual(parseColor('#F00'), [1, 0, 0, 1]);
    for (const bad of ['x#ff0000', '#ff0000x', '#ff00', '#ff000', '#ff00000', '#ff000000f', 'ff0000', '#gg0000', '', '#']) assert.throws(() => parseColor(bad), /not an 8-bit hex color/, bad);
  });
});

describe('inkOf and mixInk edges', () => {
  it('multiplies the opacity, the level\'s share and the color\'s own alpha, and clamps at 1', () => {
    nearAll(inkOf({ color: '#00000080', opacity: 0.5 }), [0, 0, 0, 0.5 * (128 / 255)]);
    nearAll(inkOf({ color: '#ffffff80', opacity: 0.5 }, 'low'), [(0.5 / 3) * (128 / 255), (0.5 / 3) * (128 / 255), (0.5 / 3) * (128 / 255), (0.5 / 3) * (128 / 255)]);
    assert.equal(inkOf({ color: '#ffffff', opacity: 3 })[3], 1);
    assert.equal(inkOf({ color: '#ffffff', opacity: -1 })[3], 0);
  });
  it('mixes every component by its own difference', () => {
    assert.deepEqual(mixInk([0.1, 0.2, 0.3, 0.4], [0.5, 0.2, 0.9, 0], 0.25).map((x) => Math.round(x * 1e9) / 1e9), [0.2, 0.2, 0.45, 0.3]);
    assert.deepEqual(mixInk([1, 1, 1, 1], [0, 0, 0, 0], 0), [1, 1, 1, 1]);
    assert.deepEqual(mixInk([1, 1, 1, 1], [3, 5, 7, 9], 1), [3, 5, 7, 9]);
  });
});

describe('easeInOut is the CSS curve', () => {
  /* The curve by bisection, which owes nothing to the code's Newton steps. */
  const ref = (t: number) => {
    const bez = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
    let lo = 0; let hi = 1;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (bez(0.42, 0.58, m) < t) lo = m; else hi = m; }
    return bez(0, 1, (lo + hi) / 2);
  };
  it('is the reference curve to 1e-6 at every hundredth', () => { for (let i = 1; i < 100; i++) near(easeInOut(i / 100), ref(i / 100), 1e-6); });
  it('is the curve as drawn, to the solver\'s own last digit (the draw\'s stop tolerance is part of what a fade looks like)', () => {
    const golden: [number, number][] = [[0.01, 0.0001898195850215538], [0.1, 0.019722447263855646], [0.25, 0.1291619005687877], [0.75, 0.8708380994312122], [0.9, 0.9802775527361445], [0.99, 0.9998101804149785]];
    for (const [t, v] of golden) near(easeInOut(t), v, 1e-13);
    assert.equal(easeInOut(0.5), 0.5);
  });
  it('is 0 before the start and 1 after the end', () => {
    assert.equal(easeInOut(-0.5), 0);
    assert.equal(easeInOut(-1e-3), 0);
    assert.equal(easeInOut(1.5), 1);
    assert.equal(easeInOut(1 + 1e-3), 1);
  });
});

describe('parseMs and screenMs', () => {
  it('reads the CSS time forms and nothing else', () => {
    assert.equal(parseMs('400MS'), 400);
    assert.equal(parseMs('.5s'), 500);
    assert.equal(parseMs('2s'), 2000);
    assert.equal(parseMs('0.25 S'), 250);
    for (const bad of ['400', 'x400ms', '400msx', '4 00ms', '-5ms', 'ms', '1e3ms', '400 m']) assert.equal(parseMs(bad), null, bad);
  });
  const had = Object.getOwnPropertyDescriptor(globalThis, 'getComputedStyle');
  afterEach(() => { if (had) Object.defineProperty(globalThis, 'getComputedStyle', had); else delete (globalThis as Record<string, unknown>)['getComputedStyle']; });
  it('is the element\'s --kb-motion-screen, and 400 where it is unset, unreadable or there is no getComputedStyle', () => {
    const el = { id: 'el' } as unknown as Element;
    const asked: unknown[] = [];
    (globalThis as Record<string, unknown>)['getComputedStyle'] = (e: unknown) => ({ getPropertyValue: (n: string) => { asked.push([e, n]); return '250ms'; } });
    assert.equal(screenMs(el), 250);
    assert.deepEqual(asked, [[el, '--kb-motion-screen']]);
    (globalThis as Record<string, unknown>)['getComputedStyle'] = () => ({ getPropertyValue: () => '' });
    assert.equal(screenMs(el), 400);
    (globalThis as Record<string, unknown>)['getComputedStyle'] = () => ({ getPropertyValue: () => 'soon' });
    assert.equal(screenMs(el), 400);
    delete (globalThis as Record<string, unknown>)['getComputedStyle'];
    assert.equal(screenMs(el), 400);
  });
  it('is what a canvas without a fadeMs fades over', () => {
    (globalThis as Record<string, unknown>)['getComputedStyle'] = () => ({ getPropertyValue: () => '1000ms' });
    const { r, gl } = build();
    const one = { ...m1, layers: [m1.layers[0]!] };
    const reg = (c: string) => [{ ...region(), colors: [{ color: c, opacity: 1 }] }];
    gl!.draw(frame, one, lay, reg('#ff0000'), 0);
    gl!.draw(frame, one, lay, reg('#0000ff'), 0);
    assert.equal(gl!.draw(frame, one, lay, reg('#0000ff'), 900).animating, true);
    assert.equal(gl!.draw(frame, one, lay, reg('#0000ff'), 1000).animating, false);
    assert.ok(r.log.length > 0);
  });
});

describe('topEnvelope edges', () => {
  it('is the last stop exactly two half-widths out, and cut beyond', () => {
    near(topEnvelope(1, { at: 0.5, spread: 0.25 }), 0.018, 1e-12);
    near(topEnvelope(0, { at: 0.5, spread: 0.25 }), 0.018, 1e-12);
  });
});

describe('bandUniforms and bandSample edges', () => {
  it('turns every number into a fraction of its own whole', () => {
    const b = bandUniforms(m1.layers[1]!, m1);
    nearAll(b.tex, [30 / 200, 80 / 400, 120 / 200, 60 / 400]);
    nearAll(b.inset, [0.5 / 200, 0.5 / 400]);
    near(b.top, 0.4); near(b.span, 0.3);
  });
  const band = { tex: [0.25, 0.5, 0.5, 0.25] as const, inset: [0.01, 0.02] as const, top: 0.5, span: 0.25 };
  const w = { x: 0, y: 0, width: 100, height: 100 };
  it('is on the band at its first and last row and column, and off just outside', () => {
    assert.notEqual(bandSample(50, 50, w, band), null, 't = 0');
    assert.notEqual(bandSample(50, 75, w, band), null, 't = 1');
    assert.notEqual(bandSample(100, 60, w, band), null, 'u = 1');
    assert.notEqual(bandSample(0, 60, w, band), null, 'u = 0');
    assert.equal(bandSample(50, 49.9, w, band), null);
    assert.equal(bandSample(50, 75.1, w, band), null);
    assert.equal(bandSample(100.1, 60, w, band), null);
    assert.equal(bandSample(-0.1, 60, w, band), null);
  });
  it('reads where the band stands in the frame, held half a texel inside each edge', () => {
    nearAll(bandSample(40, 60, w, band)!, [0.25 + 0.4 * 0.5, 0.5 + 0.4 * 0.25]);
    nearAll(bandSample(0, 50, w, band)!, [0.25 + 0.01, 0.5 + 0.02]);
    nearAll(bandSample(100, 75, w, band)!, [0.75 - 0.01, 0.75 - 0.02]);
    nearAll(bandSample(10, 62.5, w, band)!, [0.25 + 0.1 * 0.5, 0.5 + 0.5 * 0.25]);
  });
});

describe('createFades edges', () => {
  const red = inkOf({ color: '#ff0000', opacity: 1 });
  const linear = (t: number) => t;
  it('starts a fade when only one component of a layer\'s ink changes, each in turn', () => {
    for (const to of [[1, 0.5, 0, 1], [1, 0, 0.5, 1], [1, 0, 0, 0.5], [0.5, 0, 0, 1]] as const) {
      const fades = createFades(400, linear);
      fades.step('a', [red], 0);
      assert.equal(fades.step('a', [to], 100).animating, true, `${to}`);
    }
  });
  it('fades the layers that changed even where the others did not, and follows a change in how many there are', () => {
    const fades = createFades(400, linear);
    fades.step('a', [red, red], 0);
    const s = fades.step('a', [red, [0, 0, 1, 1]], 100);
    assert.equal(s.animating, true);
    const grown = createFades(400, linear);
    grown.step('a', [red], 0);
    assert.equal(grown.step('a', [red, red], 10).inks.length, 2);
    const shrunk = createFades(400, linear);
    shrunk.step('a', [red, red], 0);
    assert.equal(shrunk.step('a', [red], 10).inks.length, 1);
  });
  it('ends on the exact ink, not a mix that is a rounding off it', () => {
    const fades = createFades(400, linear);
    fades.step('a', [[0.1, 0.1, 0.1, 0.1]], 0);
    fades.step('a', [[0.45, 0.45, 0.45, 0.45]], 0);
    assert.deepEqual(fades.step('a', [[0.45, 0.45, 0.45, 0.45]], 400).inks[0], [0.45, 0.45, 0.45, 0.45]);
  });
  it('holds a region first seen, whose clock then steps back, at its colors', () => {
    const fades = createFades(400, linear);
    fades.step('a', [red], 1000);
    assert.deepEqual(fades.step('a', [red], 500).inks[0], red);
  });
  it('keeps a region that is still given in the middle of its fade', () => {
    const fades = createFades(400, linear);
    fades.step('a', [red], 0);
    fades.step('a', [[0, 0, 1, 1]], 0);
    fades.keep(['a']);
    assert.equal(fades.step('a', [[0, 0, 1, 1]], 100).animating, true);
  });
});

// ---- the context, call by call ----

describe('what the draw builds', () => {
  it('asks the canvas for a premultiplied, alpha, no-extras webgl context', () => {
    const { r } = build();
    assert.deepEqual(r.state.contexts, [['webgl', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false }]]);
  });
  it('answers null where the canvas gives no context', () => {
    const r = rec({ getContext: () => null });
    assert.equal(createMotionGl(r.canvas), null);
  });
  it('compiles a vertex and a fragment shader from their sources, attaches both to a program, binds the attribute and links', () => {
    const { r } = build();
    const L = r.log;
    const idx = (s: string) => { const i = L.findIndex((l) => l.startsWith(s)); assert.ok(i >= 0, `${s} is in the log`); return i; };
    const sources: [string, string][] = r.named('shaderSource').map((c) => [fmt(c.args[0]), c.args[1] as string]);
    assert.deepEqual(sources.map((s) => s[0]), ['shader:VERTEX_SHADER', 'shader:FRAGMENT_SHADER']);
    assert.match(sources[0]![1]!, /attribute vec2 p;/u);
    assert.match(sources[0]![1]!, /gl_Position = vec4\(p, 0\., 1\.\)/u);
    assert.match(sources[1]![1]!, /#define MAX_LAYERS 4/u);
    assert.match(sources[1]![1]!, /gl_FragColor = acc;/u);
    assert.deepEqual(r.named('compileShader').map((c) => fmt(c.args[0])), ['shader:VERTEX_SHADER', 'shader:FRAGMENT_SHADER']);
    assert.deepEqual(r.named('attachShader').map((c) => c.args.map(fmt)), [['program', 'shader:VERTEX_SHADER'], ['program', 'shader:FRAGMENT_SHADER']]);
    assert.deepEqual(r.named('bindAttribLocation').map((c) => c.args.map(fmt)), [['program', '0', 'p']]);
    assert.deepEqual(r.named('linkProgram').map((c) => c.args.map(fmt)), [['program']]);
    assert.ok(idx('attachShader') < idx('bindAttribLocation') && idx('bindAttribLocation') < idx('linkProgram') && idx('linkProgram') < idx('getUniformLocation'));
  });
  it('looks up every uniform its fragment shader declares, each layer\'s cap by its own index', () => {
    const { r } = build();
    const names = r.named('getUniformLocation').map((c) => c.args[1] as string);
    assert.deepEqual(names, ['u_frame', 'u_win', 'u_height', 'u_top', 'u_count', 'u_tex', 'u_inset', 'u_band', 'u_ink', 'u_lit', 'u_cap[0]', 'u_cap[1]', 'u_cap[2]', 'u_cap[3]']);
    const fs = r.named('shaderSource')[1]!.args[1] as string;
    for (const n of names) assert.match(fs, new RegExp(`uniform \\w+ ${n.replace(/\[\d\]/u, '')}[\\[;]`, 'u'), n);
    assert.equal(names.filter((n) => n.startsWith('u_cap')).length, MAX_LAYERS);
  });
  it('makes one triangle that covers the clip square, read as attribute 0', () => {
    const { r } = build();
    assert.deepEqual(r.named('bindBuffer').map((c) => c.args.map(fmt)), [['ARRAY_BUFFER', 'buffer']]);
    assert.deepEqual(r.named('bufferData').map((c) => c.args.map(fmt)), [['ARRAY_BUFFER', '[-1,-1,3,-1,-1,3]', 'STATIC_DRAW']]);
    assert.deepEqual(r.named('enableVertexAttribArray').map((c) => c.args), [[0]]);
    assert.deepEqual(r.named('vertexAttribPointer').map((c) => c.args), [[0, 2, 'FLOAT', false, 0, 0]]);
  });
  it('makes a clamped, linear, unmipmapped texture on unit 0 and tells the shader so', () => {
    const { r } = build();
    assert.deepEqual(r.named('activeTexture').map((c) => c.args), [['TEXTURE0']]);
    assert.deepEqual(r.named('bindTexture').map((c) => c.args.map(fmt)), [['TEXTURE_2D', 'texture']]);
    assert.deepEqual(r.named('texParameteri').map((c) => c.args), [
      ['TEXTURE_2D', 'TEXTURE_WRAP_S', 'CLAMP_TO_EDGE'], ['TEXTURE_2D', 'TEXTURE_WRAP_T', 'CLAMP_TO_EDGE'],
      ['TEXTURE_2D', 'TEXTURE_MIN_FILTER', 'LINEAR'], ['TEXTURE_2D', 'TEXTURE_MAG_FILTER', 'LINEAR'],
    ]);
    assert.deepEqual(r.uni('uniform1i', 'u_frame'), [0]);
  });
  it('uses the program, blends premultiplied source-over, scissors, and clears to transparent', () => {
    const { r } = build();
    assert.deepEqual(r.named('useProgram').map((c) => fmt(c.args[0])), ['program']);
    assert.deepEqual(r.named('enable').map((c) => c.args[0]), ['BLEND', 'SCISSOR_TEST']);
    assert.deepEqual(r.named('blendFunc').map((c) => c.args), [['ONE', 'ONE_MINUS_SRC_ALPHA']]);
    assert.deepEqual(r.named('clearColor').map((c) => c.args), [[0, 0, 0, 0]]);
  });
});

describe('a context that cannot be built', () => {
  const failing: [string, Over][] = [
    ['no shader', { createShader: () => null }],
    ['no program', { createProgram: () => null }],
    ['a shader that does not compile', { getShaderParameter: () => false }],
    ['a program that does not link', { getProgramParameter: () => false }],
  ];
  for (const [name, over] of failing) {
    it(`answers null for ${name}, and lets the context go`, () => {
      const r = rec(over);
      assert.equal(createMotionGl(r.canvas), null);
      assert.equal(r.named('ext.loseContext').length, 1);
      assert.deepEqual(r.named('getContext').length, 0);
      assert.deepEqual(r.state.contexts.map((c) => c[0]), ['webgl', 'webgl']);
    });
  }
  it('answers null, and throws nothing, where the context has no way to be let go', () => {
    for (const ext of [null, undefined]) {
      const r = rec({ createProgram: () => null, getExtension: () => ext });
      assert.equal(createMotionGl(r.canvas), null);
    }
    const r2 = rec({ createProgram: () => null });
    r2.canvas.getContext = ((...a: unknown[]) => { if (r2.state.contexts.push(a) > 1) throw new Error('gone'); return r2.gl; }) as typeof r2.canvas.getContext;
    assert.equal(createMotionGl(r2.canvas), null);
  });
});

describe('what a draw asks of the context, in order', () => {
  const ordered = (log: string[], wanted: string[]) => {
    let at = 0;
    for (const w of wanted) { const i = log.findIndex((l, k) => k >= at && l === w); assert.ok(i >= 0, `${w} follows`); at = i + 1; }
  };
  it('sets up, uploads the frame, writes the uniforms and draws, for a frame of a new size', () => {
    const { r, gl } = build();
    const from = r.log.length;
    gl!.draw(frame, m1, lay, [region()], 0);
    const log = r.log.slice(from);
    ordered(log, ['viewport(0, 0, 100, 100)', 'useProgram(program)', 'disable(SCISSOR_TEST)', 'clear(COLOR_BUFFER_BIT)', 'enable(SCISSOR_TEST)', 'activeTexture(TEXTURE0)', 'bindTexture(TEXTURE_2D, texture)', 'pixelStorei(UNPACK_FLIP_Y_WEBGL, 0)',
      'texImage2D(TEXTURE_2D, 0, RGBA, RGBA, UNSIGNED_BYTE, {"width":8,"height":4})', 'uniform1f(@u_height, 100)', 'uniform1i(@u_count, 3)']);
    assert.equal(log.filter((l) => l.startsWith('drawArrays')).join(), 'drawArrays(TRIANGLES, 0, 3)');
    assert.equal(r.named('texSubImage2D').length, 0);
  });
  it('writes into the texture, with the same arguments, for a frame of the size it has', () => {
    const { r, gl } = build();
    gl!.draw(frame, m1, lay, [region()], 0);
    gl!.draw(frame, m1, lay, [region()], 0);
    assert.deepEqual(r.named('texSubImage2D').map((c) => c.args.map(fmt)), [['TEXTURE_2D', '0', '0', '0', 'RGBA', 'UNSIGNED_BYTE', '{"width":8,"height":4}']]);
  });
  it('sizes the viewport and the height from the drawing buffer', () => {
    const r = rec({}, { width: 300, height: 150 });
    const gl = createMotionGl(r.canvas)!;
    gl.draw(frame, m1, lay, [region({ rect: { x: 0, y: 0, width: 300, height: 150 } })], 0);
    assert.deepEqual(r.named('viewport').map((c) => c.args), [[0, 0, 300, 150]]);
    assert.deepEqual(r.uni('uniform1f', 'u_height'), [150]);
  });
});

describe('what a draw writes of its frame', () => {
  const sized = (f: object) => f as unknown as TexImageSource;
  /** Draws `a` then `b`; the uploads it made: [allocations, writes]. */
  const uploads = (a: object, b: object) => {
    const { r, gl } = build();
    gl!.draw(sized(a), m1, lay, [region()], 0);
    gl!.draw(sized(b), m1, lay, [region()], 0);
    return [r.named('texImage2D').length, r.named('texSubImage2D').length];
  };
  it('reads a video\'s size from its video size, an image\'s from its natural size, anything else\'s from its width and height', () => {
    assert.deepEqual(uploads({ videoWidth: 8, videoHeight: 4 }, { videoWidth: 8, videoHeight: 4 }), [1, 1]);
    assert.deepEqual(uploads({ videoWidth: 8, videoHeight: 4 }, { videoWidth: 8, videoHeight: 6 }), [2, 0]);
    assert.deepEqual(uploads({ videoWidth: 8, videoHeight: 4 }, { videoWidth: 6, videoHeight: 4 }), [2, 0]);
    assert.deepEqual(uploads({ videoWidth: 8, videoHeight: 4, width: 1, height: 1 }, { videoWidth: 8, videoHeight: 4, width: 9, height: 9 }), [1, 1]);
    assert.deepEqual(uploads({ naturalWidth: 8, naturalHeight: 4 }, { naturalWidth: 8, naturalHeight: 4 }), [1, 1]);
    assert.deepEqual(uploads({ naturalWidth: 8, naturalHeight: 4 }, { naturalWidth: 8, naturalHeight: 6 }), [2, 0]);
    assert.deepEqual(uploads({ naturalWidth: 8, naturalHeight: 4 }, { naturalWidth: 6, naturalHeight: 4 }), [2, 0]);
    assert.deepEqual(uploads({ naturalWidth: 8, naturalHeight: 4, width: 1, height: 1 }, { naturalWidth: 8, naturalHeight: 4, width: 9, height: 9 }), [1, 1]);
    assert.deepEqual(uploads({ width: 8, height: 4 }, { width: 8, height: 4 }), [1, 1]);
    assert.deepEqual(uploads({ width: 8, height: 4 }, { width: 8, height: 6 }), [2, 0]);
    assert.deepEqual(uploads({ width: 8, height: 4 }, { width: 6, height: 4 }), [2, 0]);
  });
  it('prefers the video size over the natural size over the width, even where the video says 0', () => {
    assert.deepEqual(uploads({ videoWidth: 0, videoHeight: 0, naturalWidth: 8, naturalHeight: 4, width: 8, height: 4 }, { videoWidth: 0, videoHeight: 0, naturalWidth: 8, naturalHeight: 4, width: 8, height: 4 }), [2, 0]);
    assert.deepEqual(uploads({ naturalWidth: 0, naturalHeight: 0, width: 8, height: 4 }, { naturalWidth: 0, naturalHeight: 0, width: 8, height: 4 }), [2, 0]);
  });
  it('allocates every time for a frame that does not say a size it can be written at (0, negative, missing or not a number)', () => {
    for (const f of [{ width: 0, height: 4 }, { width: 8, height: 0 }, { width: -8, height: 4 }, { width: 8, height: -4 }, { width: 8 }, { height: 4 }, { width: '8', height: 4 }, { width: 8, height: '4' }, {}, { videoWidth: 8 }, { naturalWidth: 8 }, { videoWidth: 8, videoHeight: 'x' }]) {
      assert.deepEqual(uploads(f, f), [2, 0], JSON.stringify(f));
    }
  });
  it('writes the loop\'s frame once its size is known, after a frame it could not size', () => {
    const { r, gl } = build();
    gl!.draw(sized({}), m1, lay, [region()], 0);
    gl!.draw(sized({ width: 8, height: 4 }), m1, lay, [region()], 0);
    gl!.draw(sized({ width: 8, height: 4 }), m1, lay, [region()], 0);
    assert.deepEqual([r.named('texImage2D').length, r.named('texSubImage2D').length], [2, 1]);
  });
});

describe('what a draw writes of its layers and regions', () => {
  it('writes each layer\'s band at its own place in each array, and its cap', () => {
    const { r, gl } = build();
    gl!.draw(frame, m1, lay, [region()], 0);
    const bands = m1.layers.map((l) => bandUniforms(l, m1));
    const f32 = (xs: number[]) => Array.from(new Float32Array(xs));
    const tex = [...bands.flatMap((b) => [...b.tex]), 0, 0, 0, 0];
    const inset = [...bands.flatMap((b) => [...b.inset]), 0, 0];
    const band = [...bands.flatMap((b) => [b.top, b.span]), 0, 0];
    assert.deepEqual(r.uni('uniform4fv', 'u_tex').map((a) => Array.from(a as Float32Array)), [f32(tex)]);
    assert.deepEqual(r.uni('uniform2fv', 'u_inset').map((a) => Array.from(a as Float32Array)), [f32(inset)]);
    assert.deepEqual(r.uni('uniform2fv', 'u_band').map((a) => Array.from(a as Float32Array)), [f32(band)]);
    assert.deepEqual([0, 1, 2].map((i) => r.uni('uniform1f', `u_cap[${i}]`)), [[0.5], [0.6], [0.7]]);
    assert.deepEqual(r.uni('uniform1i', 'u_count'), [3]);
  });
  it('caps a layer the loop has more of than the field has at 1, and treats it as floor-lit', () => {
    const { r, gl } = build();
    gl!.draw(frame, m1, [], [region({ top: { at: 0.5, spread: 0.4 } })], 0);
    assert.deepEqual([0, 1, 2].map((i) => r.uni('uniform1f', `u_cap[${i}]`)), [[1], [1], [1]]);
    assert.deepEqual(r.uni('uniform1fv', 'u_lit').map((a) => Array.from(a as Float32Array)), [[0, 0, 0, 0]]);
  });
  it('writes each region\'s inks (the layers\' colors, premultiplied), window, light and scissor, and draws it', () => {
    const { r, gl } = build();
    const a = region({ id: 'a', rect: { x: 10.4, y: 20, width: 30.6, height: 40 }, window: { x: -5, y: -6, width: 200, height: 300 }, top: { at: 0.25, spread: 0.5 } });
    const b = region({ id: 'b', rect: { x: 50, y: 0, width: 50, height: 25 }, level: 'low' as const, colors: [{ color: '#ffffff', opacity: 0.9 }] });
    gl!.draw(frame, m1, lay, [a, b], 0);
    const inks = r.uni('uniform4fv', 'u_ink').map((x) => Array.from(x as Float32Array));
    nearAll(inks[0]!, [1, 0, 0, 1, 0, 0.5, 0, 0.5, 0, 0, 0.25, 0.25, 0, 0, 0, 0]);
    nearAll(inks[1]!, [0.3, 0.3, 0.3, 0.3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(r.uni('uniform1fv', 'u_lit').map((x) => Array.from(x as Float32Array)), [[1, 1, 0, 0], [0, 0, 0, 0]]);
    assert.deepEqual(r.named('uniform4f').map((c) => c.args.map((x) => (typeof x === 'object' ? (x as Loc).name : x))), [['u_win', -5, -6, 200, 300], ['u_win', 0, 0, 100, 100]]);
    assert.deepEqual(r.named('uniform2f').map((c) => c.args.map((x) => (typeof x === 'object' ? (x as Loc).name : x))), [['u_top', 0.25, 0.5], ['u_top', 0, 1]]);
    assert.deepEqual(r.named('scissor').map((c) => c.args), [[10, 40, 31, 40], [50, 75, 50, 25]]);
    assert.equal(r.named('drawArrays').length, 2);
  });
  it('is not lit where the light has no spread, nor where there is none', () => {
    const { r, gl } = build();
    gl!.draw(frame, m1, lay, [region({ top: { at: 0.5, spread: 0 } })], 0);
    gl!.draw(frame, m1, lay, [region()], 0);
    assert.deepEqual(r.uni('uniform1fv', 'u_lit').map((x) => Array.from(x as Float32Array)), [[0, 0, 0, 0], [0, 0, 0, 0]]);
    assert.deepEqual(r.named('uniform2f').map((c) => [c.args[1], c.args[2]]), [[0, 1], [0, 1]]);
  });
  it('lights a layer only where the field says its light is from the top', () => {
    const { r, gl } = build();
    gl!.draw(frame, m1, [{ max: 1, lit: 'floor' }, { max: 1, lit: 'top' }], [region({ top: { at: 0.5, spread: 0.4 } })], 0);
    assert.deepEqual(r.uni('uniform1fv', 'u_lit').map((x) => Array.from(x as Float32Array)), [[0, 1, 0, 0]]);
  });
  it('places a region at the bottom of a taller canvas by the drawing buffer\'s height', () => {
    const r = rec({}, { width: 100, height: 300 });
    const gl = createMotionGl(r.canvas)!;
    gl.draw(frame, m1, lay, [region({ rect: { x: 0, y: 100, width: 100, height: 50 } })], 0);
    assert.deepEqual(r.named('scissor').map((c) => c.args), [[0, 150, 100, 50]]);
  });
});

describe('the fade, through draws', () => {
  const one = { ...m1, layers: [m1.layers[0]!] };
  const reg = (c: string, id = 'a') => [{ id, rect: win, window: win, colors: [{ color: c, opacity: 1 }] }];
  const inkNow = (r: ReturnType<typeof rec>) => Array.from(r.uni('uniform4fv', 'u_ink').at(-1) as Float32Array).slice(0, 4);
  it('holds a color that is not changing, and answers whether a fade is still moving', () => {
    const { r, gl } = build({}, { fadeMs: 1000 });
    assert.deepEqual(gl!.draw(frame, one, lay, reg('#ff0000'), 0), { animating: false });
    assert.deepEqual(gl!.draw(frame, one, lay, reg('#ff0000'), 10), { animating: false });
    nearAll(inkNow(r), [1, 0, 0, 1]);
  });
  it('fades over the canvas\'s duration, keeping its place between draws, and ends on the color', () => {
    const { r, gl } = build({}, { fadeMs: 1000 });
    gl!.draw(frame, one, lay, reg('#ff0000'), 0);
    assert.equal(gl!.draw(frame, one, lay, reg('#0000ff'), 100).animating, true);
    nearAll(inkNow(r), [1, 0, 0, 1]);
    assert.equal(gl!.draw(frame, one, lay, reg('#0000ff'), 600).animating, true);
    nearAll(inkNow(r), [0.5, 0, 0.5, 1], 1e-4);
    assert.equal(gl!.draw(frame, one, lay, reg('#0000ff'), 1099).animating, true);
    assert.equal(gl!.draw(frame, one, lay, reg('#0000ff'), 1100).animating, false);
    nearAll(inkNow(r), [0, 0, 1, 1]);
  });
  it('keeps every region of a draw fading and says so if any one is', () => {
    const { gl } = build({}, { fadeMs: 1000 });
    const both = (a: string, b: string) => [...reg(a, 'a'), ...reg(b, 'b')];
    gl!.draw(frame, one, lay, both('#ff0000', '#ff0000'), 0);
    assert.equal(gl!.draw(frame, one, lay, both('#ff0000', '#0000ff'), 10).animating, true);
    assert.equal(gl!.draw(frame, one, lay, both('#ff0000', '#0000ff'), 20).animating, true);
    const last = createMotionGl(rec().canvas, { fadeMs: 1000 })!;
    last.draw(frame, one, lay, both('#ff0000', '#ff0000'), 0);
    assert.equal(last.draw(frame, one, lay, both('#0000ff', '#ff0000'), 10).animating, true, 'the first of two, the second not moving');
  });
  it('is a fade of the canvas\'s own, whatever its first draw', () => {
    const { gl } = build();
    assert.equal(gl!.draw(frame, one, lay, reg('#ff0000'), 0).animating, false);
  });
});

describe('what a draw refuses', () => {
  it('draws exactly the most regions and layers it holds, and refuses one more, naming the number', () => {
    const { r, gl } = build();
    const four = { ...m1, layers: Array.from({ length: MAX_LAYERS }, () => m1.layers[0]!) };
    const regs = (n: number) => Array.from({ length: n }, (_, i) => region({ id: `r${i}` }));
    gl!.draw(frame, four, lay, regs(MAX_REGIONS), 0);
    assert.equal(r.named('drawArrays').length, MAX_REGIONS);
    assert.throws(() => gl!.draw(frame, m1, lay, regs(MAX_REGIONS + 1), 0), /at most 4 regions, not 5/u);
    const five = { ...m1, layers: Array.from({ length: MAX_LAYERS + 1 }, () => m1.layers[0]!) };
    assert.throws(() => gl!.draw(frame, five, lay, regs(1), 0), /at most 4 layers, not 5/u);
  });
});

describe('a context that is lost, restored and let go', () => {
  it('draws nothing from a context that is lost before it has told so, and answers it is not animating', () => {
    const { r, gl } = build();
    r.loseSilently();
    assert.deepEqual(gl!.draw(frame, m1, lay, [region()], 0), { animating: false });
    assert.equal(r.named('drawArrays').length, 0);
  });
  it('keeps the loss from the browser\'s own handling, tells it, and is silent with no one to tell', () => {
    const { r, gl } = build();
    r.lose();
    assert.equal(r.state.prevented, 1, 'the loss event is canceled, so the context may be restored');
    r.restore();
    gl!.draw(frame, m1, lay, [region()], 0);
    assert.equal(r.named('drawArrays').length, 1);
  });
  it('builds everything again on a restore, and draws with the new texture and program', () => {
    const told: string[] = [];
    const { r, gl } = build({}, { onLost: () => told.push('lost'), onRestored: () => told.push('restored') });
    const programs = () => r.named('createProgram').length;
    assert.equal(programs(), 1);
    r.lose();
    r.restore();
    assert.equal(programs(), 2);
    assert.deepEqual(told, ['lost', 'restored']);
    gl!.draw(frame, m1, lay, [region()], 0);
    assert.equal(r.named('texImage2D').length, 1, 'the frame is uploaded afresh');
  });
  it('is not told a restore that could not be built, and stays still after it, without throwing', () => {
    const told: string[] = [];
    let broken = false;
    const { r, gl } = build({ createShader: () => (broken ? null : { kind: 'shader' }) }, { onRestored: () => told.push('restored') });
    r.lose();
    broken = true;
    r.restore();
    assert.deepEqual(told, []);
    assert.deepEqual(gl!.draw(frame, m1, lay, [region()], 0), { animating: false });
    assert.equal(r.named('drawArrays').length, 0);
    assert.doesNotThrow(() => gl!.dispose());
    assert.equal(r.named('deleteTexture').length, 0);
  });
  it('lets go of what it made, once, and the context, and then draws nothing', () => {
    const { r, gl } = build();
    gl!.draw(frame, m1, lay, [region()], 0);
    gl!.dispose();
    gl!.dispose();
    assert.deepEqual(r.named('deleteTexture').map((c) => fmt(c.args[0])), ['texture']);
    assert.deepEqual(r.named('deleteBuffer').map((c) => fmt(c.args[0])), ['buffer']);
    assert.deepEqual(r.named('deleteProgram').map((c) => fmt(c.args[0])), ['program']);
    assert.deepEqual(r.named('deleteShader').map((c) => fmt(c.args[0])), ['shader:VERTEX_SHADER', 'shader:FRAGMENT_SHADER']);
    assert.equal(r.named('ext.loseContext').length, 1);
    assert.deepEqual(gl!.draw(frame, m1, lay, [region()], 0), { animating: false });
    assert.equal(r.named('drawArrays').length, 1);
  });
  it('stops listening to the context\'s loss and restore on dispose, and does not tell the loss it causes', () => {
    const told: string[] = [];
    const { r, gl } = build({}, { onLost: () => told.push('lost'), onRestored: () => told.push('restored') });
    assert.deepEqual([...r.listeners.keys()].sort(), ['webglcontextlost', 'webglcontextrestored']);
    gl!.dispose();
    assert.deepEqual([...r.listeners.values()].map((s) => s.size), [0, 0]);
    r.restore();
    assert.deepEqual(told, []);
  });
  it('does not free or lose what is already lost, and does not throw where the context has no lose extension', () => {
    const { r, gl } = build();
    r.lose();
    gl!.dispose();
    assert.equal(r.named('deleteTexture').length, 0);
    assert.equal(r.named('ext.loseContext').length, 0);
    const b = build({ getExtension: () => null });
    assert.doesNotThrow(() => b.gl!.dispose());
    assert.equal(b.r.named('deleteTexture').length, 1);
  });
  it('lets the context go once however often it is disposed, even where the loss is not yet told', () => {
    const calls: string[] = [];
    const { r, gl } = build({ getExtension: () => ({ loseContext: () => calls.push('lose') }) });
    gl!.dispose();
    gl!.dispose();
    assert.deepEqual(calls, ['lose']);
    assert.equal(r.named('deleteTexture').length, 1);
    assert.deepEqual(gl!.draw(frame, m1, lay, [region()], 0), { animating: false });
  });
  it('does not take a restore after it is disposed', () => {
    const { r, gl } = build();
    gl!.dispose();
    const programs = r.named('createProgram').length;
    r.restore();
    assert.equal(r.named('createProgram').length, programs);
  });
});
