/**
 * The solids' renderer (docs/plans/2026-12-13-steel-chair-solids-design.md, section 2; the plan's Task 4): the page's one WebGL context, on a canvas that is never
 * shown and never larger than a tile, which draws the bodies of one tile of one post and copies its picture into that tile's 2D context. It owns nothing of a post:
 * the effect hands it bodies (each one's parts, matrices, turn, scale and place in the world) and a rectangle of the content area, and gets the picture drawn there.
 *
 * The program is the mock's (docs/research/2026-12-13-steel-chair-renders/mock/mock.ts) grown up. The placing is chair.ts `transformOf`'s: the body's middle is
 * projected obliquely (`project`), the body has its own mild perspective (`PERSPECTIVE`), the depth lift `K` shears y by z, then the scale and the turn. A depth
 * buffer over world z makes a nearer body cover a farther whatever the order. A surface's color is looked up in its material's ball (`matcaps.webp`, 128 px a
 * material, in meshes.json's `materials` order) by the way it faces, tilted by `atan(K)` since the reader looks a little down on the floor, times the vertex's
 * shade (its ambient occlusion). The part's wear picture is laid by the part's `wrap`: `round` about its y axis (u = atan2(z, -x) / 2π mod 1, v = y / box.h + 0.5),
 * `flat` on its own x and y (u = x / box.w + 0.5), then sampled at the map's left + u * width and top + v * height, clamped inside the map (each part has a
 * 4 px gutter around it in the file). Its alpha mixes the surface toward the color of the material `under` it, by alpha times that material's readiness, and
 * its color multiplies. A part with no map has no wear. The wear files are decoded and uploaded without premultiplying, since their color matters where alpha is 0.
 * The output is premultiplied alpha, laid over the post by plain alpha.
 *
 * The shadow is drawn first, the body's parts carried down the light to the floor by placing.ts `shadowOf`'s arithmetic from the same `SHADOW` (placing.ts names
 * this file, as this names that one: change one and change the other). Each of `SAMPLES` passes draws every casting part again a little apart, `SHADOW.ink / SAMPLES`
 * strong at the foot of the body and fainter higher, and in a pass every fragment has one depth, which a strictly-nearer test lets in once: a pixel is covered once a
 * pass, however many triangles lie over it. Each pass is a hair nearer than the one before, so it passes over it. The spread is up to `SHADOW.soft` px, more the
 * higher the body. The depth is cleared, then the bodies are drawn.
 *
 * The picture is drawn at the canvas's top-left corner and only the picture's px are copied out; the canvas is sized in steps and only grows (`canvasFor`), so
 * a rectangle that changes a frame, or groups of different sizes drawn one after another, do not make a new drawing buffer each time.
 *
 * The context is made with `failIfMajorPerformanceCaveat: false`, and a software renderer (headless SwiftShader passes the caveat flag; engine/ui/glass/haze-motion.ts
 * reads the unmasked renderer's name as this does) is `software`, which keeps the flat pieces unless a story allows it. A loss is `lost` until a restore, after which
 * every buffer, texture and program is made again. Nothing is thrown to the caller; a failure is `none`. The art is fetched once, when `solids()` is first asked
 * for, and a failure is `failed` and not tried again on that page.
 */
import { MAX_TILE_DENSITY, MAX_TILE_PIXELS, MAX_TILE_WIDTH_PX, TILE_PX, tileDensity } from '../../../../engine/ui/cards/tiles.ts';
import { isSoftwareRenderer } from '../../../../engine/ui/glass/haze-motion.ts';
import { K, PERSPECTIVE, INSET, Z_FRONT } from './chair.ts';
import type { Art, Gpu } from './drawing.ts';
import { UNIT, VERTEX_BYTES, readMeshes, type MeshPart, type Meshes } from './mesh.ts';
import type { ThrownObject } from './objects.ts';
import { SHADOW, type Cover } from './placing.ts';

export interface SolidBody {
  readonly object: ThrownObject;
  /** The parts to draw and each one's matrix (a piece's, column-major 16, or the identity). */
  readonly parts: readonly { readonly part: string; readonly matrix: readonly number[] }[];
  /** The body's turn (column-major 16), scale and middle in the world; `x` is the world's, without INSET. */
  readonly rotation: readonly number[]; readonly scale: number; readonly position: { x: number; y: number; z: number };
  /** 1, or a lid's fading opacity. */
  readonly opacity: number;
  /** Whether it casts a shadow (a body that has hit; never a flying one or a lid). */
  readonly shadow: boolean;
}
export interface Solids {
  /** Draws `bodies` as seen in `rect` (the content area's px) into `ctx` at the same place, at `density`. `ctx` is a tile's, already cleared, moved to the box and clipped. */
  draw(ctx: CanvasRenderingContext2D, rect: Cover, density: number, bodies: readonly SolidBody[], floorY: number): void;
  readonly gpu: Gpu;
  /** Told when `gpu` changes (a loss, a restore). */
  watch(listener: () => void): () => void;
}

/** The art, read: the meshes, the balls, and each object's wear picture (decoded without premultiplying). */
export interface SolidArt {
  readonly meshes: Meshes;
  readonly caps: TexImageSource;
  readonly wear: Readonly<Record<ThrownObject, TexImageSource>>;
}
/** The browser's parts, so a test can stand in for them. */
export interface SolidEnv {
  /** The hidden canvas, made once. */
  canvas(): HTMLCanvasElement;
  art(): Promise<SolidArt>;
}

/** The shadow's samples a frame: the mock's eight. */
const SAMPLES = 8;
/** Each sample's place on a disc of radius 1 (a spiral, so no two lie in a line), in units of the spread. */
const DISC: readonly (readonly [number, number])[] = Array.from({ length: SAMPLES }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / SAMPLES);
  const a = i * 2.399963;
  return [r * Math.cos(a), r * Math.sin(a)] as const;
});
const OBJECTS: readonly ThrownObject[] = ['chair', 'can', 'ladder', 'extinguisher'];
/**
 * The world's z that one unit of clip depth stands for: eight times `Z_FRONT`, the nearest z a chair at rest reaches. The depth of a point is `-z / DEPTH_SPAN` clamped
 * to -0.99 .. 0.5, so what is kept apart is z from about -410 to +810 px, many times the world (a chair coming in at 2.2 times still lies inside), at a depth
 * buffer's precision of far under a px.
 */
const DEPTH_SPAN = Z_FRONT * 8;
/** The most materials the file may name: a vertex holds its material in one byte, and the table of what lies under each holds one texel a material. */
const MAX_MATERIALS = 256;

const f = (n: number): string => n.toFixed(5);

/**
 * The canvas is sized in steps of this many px and only ever grows: a frame draws groups of different sizes (a chair, a can, a lid) one after another, and a canvas
 * given a new size is a new drawing buffer (on SwiftShader, 1 to 30 ms a size, the larger the slower), so one that shrank to fit each group would resize between draws.
 * What is copied out of it is only the picture's own px, so spare room costs nothing.
 */
const STEP = 64;
/**
 * The size of the canvas for a picture `cw` by `ch` px, given the canvas `w` by `h` it has: kept when it holds the picture; otherwise grown to the step that holds the larger
 * of what it had and what is asked, each dimension on its own. Never past a tile: when that would pass it, the picture's own steps, and past those, its own size.
 */
function canvasFor(w: number, h: number, cw: number, ch: number): [number, number] {
  if (w >= cw && h >= ch) return [w, h];
  const up = (n: number, most: number): number => Math.min(Math.ceil(n / STEP) * STEP, Math.max(n, most));
  const mostW = MAX_TILE_WIDTH_PX * MAX_TILE_DENSITY;
  const mostH = TILE_PX * MAX_TILE_DENSITY;
  const both: [number, number] = [up(Math.max(w, cw), mostW), up(Math.max(h, ch), mostH)];
  if (both[0] * both[1] <= MAX_TILE_PIXELS) return both;
  const own: [number, number] = [up(cw, mostW), up(ch, mostH)];
  return own[0] * own[1] > MAX_TILE_PIXELS ? [cw, ch] : own;
}

const VERT = `
attribute vec3 aPos; attribute vec3 aNor; attribute float aMat; attribute float aShade;
uniform mat4 uPart; uniform mat4 uRot; uniform float uScale; uniform vec3 uBody; uniform vec2 uSize; uniform vec2 uOrigin; uniform float uFloor;
uniform mediump vec4 uShadow; /* on, jitter x, jitter y (unit disc), depth; declared alike in the fragment shader, whose default precision may differ */
varying vec3 vNor; varying float vMat; varying float vShade; varying float vFade; varying vec3 vAt;
void main() {
  vAt = aPos / ${f(UNIT)};
  vec3 l = (uPart * vec4(vAt, 1.0)).xyz;
  vec3 r = (uRot * vec4(l, 0.0)).xyz * uScale;
  vMat = aMat; vShade = aShade; vFade = 1.0; vNor = vec3(0.0, 0.0, 1.0);
  vec2 px; float depth;
  if (uShadow.x > 0.5) {
    /* placing.ts shadowOf: the point carried down the light to the floor, its strength gone by SHADOW.fade; softer the higher it was */
    vec3 p = uBody + r; float h = max(0.0, uFloor - p.y);
    float soft = ${f(SHADOW.soft)} * (0.3 + 0.7 * min(1.0, h / ${f(SHADOW.fade)}));
    vec3 s = vec3(p.x + ${f(SHADOW.across)} * h, uFloor, min(${f(Z_FRONT)}, p.z - ${f(SHADOW.back)} * h));
    px = vec2(s.x + ${f(INSET)}, s.y - ${f(K)} * (${f(Z_FRONT)} - s.z)) + vec2(uShadow.y, uShadow.z * 0.5) * soft;
    depth = uShadow.w; vFade = clamp(1.0 - h / ${f(SHADOW.fade)}, 0.0, 1.0);
  } else {
    /* chair.ts transformOf: the body's middle projected obliquely, then its own mild perspective, the depth lift, the scale and the turn */
    vec2 at = vec2(uBody.x + ${f(INSET)}, uBody.y - ${f(K)} * (${f(Z_FRONT)} - uBody.z));
    float w = 1.0 - r.z / ${f(PERSPECTIVE)};
    px = at + vec2(r.x, r.y + ${f(K)} * r.z) / w;
    depth = clamp(-(uBody.z + r.z) / ${f(DEPTH_SPAN)}, -0.99, 0.5);
    vec3 n = (uRot * vec4(mat3(uPart[0].xyz, uPart[1].xyz, uPart[2].xyz) * aNor, 0.0)).xyz;
    float a = atan(${f(K)}); /* the reader looks a little down on the floor */
    vNor = vec3(n.x, n.y * cos(a) + n.z * sin(a), n.z * cos(a) - n.y * sin(a));
  }
  px -= uOrigin;
  gl_Position = vec4(px.x / uSize.x * 2.0 - 1.0, 1.0 - px.y / uSize.y * 2.0, depth, 1.0);
}`;
const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float; /* the wear map's coordinates reach a few thousand texels: more than a half float holds */
#else
precision mediump float;
#endif
uniform sampler2D uCaps; uniform sampler2D uWear; uniform sampler2D uUnder; uniform float uCount; uniform mediump vec4 uShadow; uniform float uInk; uniform float uOpacity;
uniform vec4 uMap; uniform vec2 uMapBox; uniform vec2 uTexel; uniform float uWrap;
varying vec3 vNor; varying float vMat; varying float vShade; varying float vFade; varying vec3 vAt;
vec3 cap(float m, vec3 n) { return texture2D(uCaps, vec2((m + 0.5 + n.x * 0.47) / uCount, 0.5 + n.y * 0.47)).rgb; }
void main() {
  if (uShadow.x > 0.5) { float a = uInk * vFade; gl_FragColor = vec4(vec3(0.0784, 0.1098, 0.1725) * a, a); return; }
  vec3 n = normalize(vNor); if (n.z < 0.0) n = -n;
  float m = floor(vMat + 0.5);
  vec4 row = texture2D(uUnder, vec2((m + 0.5) / uCount, 0.5)); /* R: the material under it, G: how readily it wears through */
  vec2 under = vec2(floor(row.r * 255.0 + 0.5), row.g);
  vec4 mark = vec4(1.0, 1.0, 1.0, 0.0);
  if (uMap.z > 0.0) {
    vec2 uv = uWrap > 0.5 ? vec2(fract(atan(vAt.z, -vAt.x) / 6.2831853), vAt.y / uMapBox.y + 0.5) : vAt.xy / uMapBox + 0.5;
    vec2 st = clamp(uMap.xy + clamp(uv, 0.0, 1.0) * uMap.zw, uMap.xy + 0.5 * uTexel, uMap.xy + uMap.zw - 0.5 * uTexel);
    mark = texture2D(uWear, st);
  }
  vec3 color = mix(cap(m, n), cap(under.x, n), mark.a * under.y) * mark.rgb * vShade;
  gl_FragColor = vec4(color * uOpacity, uOpacity);
}`;

interface Gl {
  readonly gl: WebGLRenderingContext;
  readonly program: WebGLProgram;
  readonly u: Readonly<Record<string, WebGLUniformLocation | null>>;
  readonly attribs: readonly number[];
  vertices: WebGLBuffer | null;
  indices: WebGLBuffer | null;
  caps: WebGLTexture | null;
  under: WebGLTexture | null;
  wear: Map<ThrownObject, { texture: WebGLTexture | null; width: number; height: number }>;
  count: number;
}

const UNIFORMS = ['uPart', 'uRot', 'uScale', 'uBody', 'uSize', 'uOrigin', 'uFloor', 'uShadow', 'uCaps', 'uWear', 'uCount', 'uInk', 'uOpacity', 'uUnder', 'uMap', 'uMapBox', 'uTexel', 'uWrap'];

function compile(gl: WebGLRenderingContext): Gl | null {
  const program = gl.createProgram();
  const shaders: WebGLShader[] = [];
  let kept = false;
  try {
    if (!program) return null;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const shader = gl.createShader(type);
      if (!shader) return null;
      shaders.push(shader);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    /* A linked program keeps what it needs; the shaders are let go. */
    for (const shader of shaders) { gl.detachShader(program, shader); gl.deleteShader(shader); }
    gl.useProgram(program);
    const u: Record<string, WebGLUniformLocation | null> = {};
    for (const name of UNIFORMS) u[name] = gl.getUniformLocation(program, name);
    const attribs = ['aPos', 'aNor', 'aMat', 'aShade'].map((n) => gl.getAttribLocation(program, n));
    kept = true;
    return { gl, program, u, attribs, vertices: null, indices: null, caps: null, under: null, wear: new Map(), count: 0 };
  } finally {
    if (!kept) {
      try { for (const shader of shaders) gl.deleteShader(shader); if (program) gl.deleteProgram(program); } catch { /* a context that cannot delete is gone */ }
    }
  }
}

/** Lets go of everything `g` made; a lost context ignores the calls. */
function free(g: Gl): void {
  const { gl } = g;
  try {
    for (const b of [g.vertices, g.indices]) if (b) gl.deleteBuffer(b);
    for (const t of [g.caps, g.under, ...[...g.wear.values()].map((w) => w.texture)]) if (t) gl.deleteTexture(t);
    gl.deleteProgram(g.program);
  } catch { /* a context that cannot delete is gone */ }
}

/** Lets the context itself go (as engine/ui/glass/motion-gl.ts does): a renderer that is none holds no GPU context. */
function release(gl: WebGLRenderingContext): void {
  try { (gl.getExtension('WEBGL_lose_context') as { loseContext(): void } | null)?.loseContext(); } catch { /* a context that cannot be let go is gone */ }
}

function texture(gl: WebGLRenderingContext, unit: number, source: TexImageSource | { width: number; data: Uint8Array }): WebGLTexture | null {
  /* A picture past the device's largest texture is a GL error, not a throw, and would draw black while the renderer said ready. */
  const most: unknown = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const { width, height } = 'data' in source ? { width: source.width, height: 1 } : (source as { width: number; height: number });
  if (typeof most === 'number' && (width > most || height > most)) throw new Error(`a ${width} by ${height} picture is past the device's ${most} px`);
  const t = gl.createTexture();
  try {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const table = 'data' in source;
    if (table) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, source.width, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, source.data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    const filter = table ? gl.NEAREST : gl.LINEAR;
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  } catch (e) {
    gl.deleteTexture(t); /* a texture that did not upload is not left behind */
    throw e;
  }
}

/** Uploads the art into a made program: the vertex block and indices, the balls on unit 0 and each object's wear on its own texture. */
function upload(g: Gl, art: SolidArt): void {
  const { gl } = g;
  const count = art.meshes.materials.length;
  if (count > MAX_MATERIALS) throw new Error(`the art names ${count} materials; the shader holds ${MAX_MATERIALS}`);
  g.vertices = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, g.vertices);
  gl.bufferData(gl.ARRAY_BUFFER, art.meshes.vertices, gl.STATIC_DRAW);
  g.indices = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, art.meshes.indices, gl.STATIC_DRAW);
  g.caps = texture(gl, 0, art.caps);
  /* One texel a material: R the index of the material under it, G how readily it wears through. */
  const under = new Uint8Array(count * 4);
  art.meshes.under.forEach(([to, ready], i) => { under.set([to, Math.round(ready * 255), 0, 255], i * 4); });
  g.under = texture(gl, 2, { width: count, data: under });
  g.wear.clear();
  for (const o of OBJECTS) {
    const w = art.wear[o] as unknown as { width: number; height: number };
    g.wear.set(o, { texture: texture(gl, 1, art.wear[o]), width: w.width, height: w.height });
  }
  gl.uniform1i(g.u.uCaps ?? null, 0);
  gl.uniform1i(g.u.uWear ?? null, 1);
  gl.uniform1i(g.u.uUnder ?? null, 2);
  gl.uniform1f(g.u.uCount ?? null, count);
  g.count = count;
}

export interface Page { readonly art: Art; readonly renderer: Solids | null; watch(listener: () => void): () => void }

let software = false;
const softwareListeners = new Set<() => void>();
/** Tells each listener, one at a time: a listener's fault is not the sender's, and does not stop the rest. */
function notify(listeners: Iterable<() => void>): void {
  for (const l of [...listeners]) { try { l(); } catch { /* a listener's fault is its own */ } }
}
/** A story's switch: a software renderer may draw solids. */
export function allowSoftware(on: boolean): void {
  if (software === on) return;
  software = on;
  notify(softwareListeners);
}
let pieces = false;
/** A story's other switch: the flat pieces whatever the browser has (a real GPU would draw solids). Told through the same listeners as `allowSoftware`. */
export function forcePieces(on: boolean): void {
  if (pieces === on) return;
  pieces = on;
  notify(softwareListeners);
}
/** Whether a story forces the flat pieces now: the effect then decides with no GPU. */
export function piecesForced(): boolean { return pieces; }
/** Whether a software renderer may draw solids now, for `drawingOf`. */
export function softwareAllowed(): boolean { return software; }
/** Told when `allowSoftware` or `forcePieces` changes. */
export function watchSoftware(listener: () => void): () => void {
  softwareListeners.add(listener);
  return () => { softwareListeners.delete(listener); };
}

/** The renderer on `env`, made now; the art is asked of it once. */
export function makeSolids(env: SolidEnv): Page {
  const listeners = new Set<() => void>();
  const tell = (): void => notify(listeners);
  let artState: Art = 'loading';
  let art: SolidArt | null = null;
  let gpu: Gpu = 'none';
  let g: Gl | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let flavor: Gpu = 'ready';
  let context: WebGLRenderingContext | null = null;
  /** Set once the renderer is let go for good, so the loss it makes of its own context is not told as one. */
  let dead = false;

  const build = (gl: WebGLRenderingContext): boolean => {
    try {
      g = compile(gl);
      if (!g) return false;
      if (art) upload(g, art);
      const ext = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null;
      const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : null;
      flavor = isSoftwareRenderer(name) ? 'software' : 'ready';
      return true;
    } catch { if (g) free(g); g = null; return false; }
  };
  /** The renderer is none from now: what it made is deleted and the context let go. */
  const die = (): void => {
    dead = true;
    if (g) free(g);
    g = null;
    gpu = 'none';
    if (context) release(context);
  };

  try {
    canvas = env.canvas();
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, stencil: false, failIfMajorPerformanceCaveat: false, preserveDrawingBuffer: false }) as WebGLRenderingContext | null;
    context = gl;
    if (gl && build(gl)) {
      gpu = flavor;
      canvas.addEventListener('webglcontextlost', (e) => { if (dead) return; e.preventDefault(); g = null; gpu = 'lost'; tell(); });
      canvas.addEventListener('webglcontextrestored', () => {
        if (dead) return;
        if (build(gl)) gpu = flavor; else die();
        tell();
      });
    } else if (gl) die();
  } catch { gpu = 'none'; g = null; }

  const draw: Solids['draw'] = (ctx, rect, density, bodies, floorY) => {
    try {
      if (!g || !canvas || !art || gpu === 'lost' || gpu === 'none') return;
      const { gl, u } = g;
      if (gl.isContextLost()) return;
      const w = rect.right - rect.left;
      const h = rect.bottom - rect.top;
      if (!(w > 0) || !(h > 0) || !(density > 0) || !Number.isFinite(w * h * density)) return;
      const d = Math.min(tileDensity(w, density, density), Math.sqrt(MAX_TILE_PIXELS / (w * h)));
      const cw = Math.max(1, Math.floor(w * d));
      const ch = Math.max(1, Math.floor(h * d));
      const [width, height] = canvasFor(canvas.width, canvas.height, cw, ch);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      /* The picture is drawn in the canvas's top-left corner (GL counts rows from the bottom), and only there: the scissor keeps the clears to it. */
      const top = gl.drawingBufferHeight - ch;
      gl.viewport(0, top, cw, ch);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, top, cw, ch);
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(g.program);
      gl.uniform2f(u.uSize ?? null, w, h);
      gl.uniform2f(u.uOrigin ?? null, rect.left, rect.top);
      gl.uniform1f(u.uFloor ?? null, floorY);
      gl.uniform1f(u.uInk ?? null, SHADOW.ink / SAMPLES);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.vertices);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.indices);
      const [aPos, aNor, aMat, aShade] = g.attribs as [number, number, number, number];
      for (const a of g.attribs) gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(aPos, 3, gl.SHORT, false, VERTEX_BYTES, 0);
      gl.vertexAttribPointer(aNor, 3, gl.BYTE, true, VERTEX_BYTES, 6);
      gl.vertexAttribPointer(aMat, 1, gl.UNSIGNED_BYTE, false, VERTEX_BYTES, 9);
      gl.vertexAttribPointer(aShade, 1, gl.UNSIGNED_BYTE, true, VERTEX_BYTES, 10);
      const each = (shadow: readonly [number, number, number, number]): void => {
        gl.uniform4f(u.uShadow ?? null, shadow[0], shadow[1], shadow[2], shadow[3]);
        for (const body of bodies) {
          if (shadow[0] && !body.shadow) continue;
          gl.uniformMatrix4fv(u.uRot ?? null, false, body.rotation as number[]);
          gl.uniform1f(u.uScale ?? null, body.scale);
          gl.uniform3f(u.uBody ?? null, body.position.x, body.position.y, body.position.z);
          gl.uniform1f(u.uOpacity ?? null, body.opacity);
          const wear = g!.wear.get(body.object);
          if (wear) {
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, wear.texture);
            gl.uniform2f(u.uTexel ?? null, 1 / Math.max(1, wear.width), 1 / Math.max(1, wear.height));
          }
          for (const p of body.parts) {
            const part: MeshPart | undefined = art!.meshes.parts.get(p.part);
            if (!part) continue;
            gl.uniformMatrix4fv(u.uPart ?? null, false, p.matrix as number[]);
            const m = part.map;
            gl.uniform4f(u.uMap ?? null, m?.[0] ?? 0, m?.[1] ?? 0, m?.[2] ?? 0, m?.[3] ?? 0);
            gl.uniform2f(u.uMapBox ?? null, part.box[0] || 1, part.box[1] || 1);
            gl.uniform1f(u.uWrap ?? null, part.wrap === 'round' ? 1 : 0);
            gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, part.first * 2);
          }
        }
      };
      if (bodies.some((b) => b.shadow)) {
        DISC.forEach(([x, y], j) => each([1, x, y, 0.9 - j * 0.01]));
        gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      each([0, 0, 0, 0]);
      ctx.drawImage(canvas, 0, 0, cw, ch, rect.left, rect.top, w, h);
    } catch { /* a failed frame is a missing picture, never a thrown error */ }
  };

  const renderer: Solids | null = canvas && (gpu !== 'none')
    ? { draw, get gpu() { return gpu; }, watch: (l) => { listeners.add(l); return () => { listeners.delete(l); }; } }
    : null;

  env.art().then((loaded) => {
    art = loaded;
    artState = 'ready';
    try { if (g && gpu !== 'lost') upload(g, loaded); } catch { die(); }
    tell();
  }, () => { artState = 'failed'; tell(); });

  return {
    get art() { return artState; },
    renderer,
    watch: (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
  };
}

/* ---- the real environment: Vite's ?url imports, fetch, createImageBitmap without premultiplying ---- */

const FILES = {
  index: () => import('./art/meshes.json?url'),
  bytes: () => import('./art/meshes.bin?url'),
  caps: () => import('./art/matcaps.webp?url'),
  chair: () => import('./art/wear-chair.webp?url'),
  can: () => import('./art/wear-can.webp?url'),
  ladder: () => import('./art/wear-ladder.webp?url'),
  extinguisher: () => import('./art/wear-extinguisher.webp?url'),
} as const;

/** The art's files, each a module whose default export is its URL (Vite's `?url`): a test hands in its own. */
export type ArtFiles = { readonly [K in keyof typeof FILES]: () => Promise<{ readonly default: unknown }> };

/** Reads the art: fetches each file, decodes the pictures without premultiplying, and reads the meshes (strictly: a file that is not right rejects). */
export async function loadArt(files: ArtFiles = FILES): Promise<SolidArt> {
  const urls = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([k, load]) => [k, (await load()).default as string] as const))) as Record<keyof typeof FILES, string>;
  const get = async (url: string): Promise<Response> => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r;
  };
  const bitmap = async (url: string): Promise<ImageBitmap> => createImageBitmap(await (await get(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const [index, bytes, caps, chair, can, ladder, extinguisher] = await Promise.all([
    get(urls.index).then((r) => r.json() as Promise<unknown>), get(urls.bytes).then((r) => r.arrayBuffer()),
    bitmap(urls.caps), bitmap(urls.chair), bitmap(urls.can), bitmap(urls.ladder), bitmap(urls.extinguisher),
  ]);
  return { meshes: readMeshes(index, bytes), caps, wear: { chair, can, ladder, extinguisher } };
}

let page: Page | null = null;
/** What the page's solids are now, read without making them: art loading and no GPU until something has asked for `solids()`, so a render may look at it. */
export function peekSolids(): { readonly art: Art; readonly gpu: Gpu } {
  return page ? { art: page.art, gpu: page.renderer?.gpu ?? 'none' } : { art: 'loading', gpu: 'none' };
}
/** The page's renderer, made on first use and shared; the art is fetched once. Asked for from an effect, never a render. */
export function solids(): Page {
  page ??= makeSolids({ canvas: () => document.createElement('canvas'), art: loadArt });
  return page;
}
