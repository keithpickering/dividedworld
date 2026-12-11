/**
 * The haze loop's draw (docs/plans/2026-12-10-haze-motion-design.md, sections 2.1 and 2.2; the plan's Task 5): one program that takes the loop's video frame as a
 * texture and draws, for each region of a canvas, each layer's alpha from its band in the frame, in the region's recipe color. The video is glass/haze-motion.ts's;
 * which canvases draw, and when, is Smoke's and the holds'. This module owns the pixels and nothing else.
 *
 * It reproduces how 2a composites a recipe's layers (base.css `.kb-smoke-layer`, Smoke.tsx): each layer, in the field's order, is its mask's alpha times the recipe's
 * color at the recipe's opacity (a third of it under `low`), laid over what is under it by the ordinary source-over, in the sRGB values the browser blends in.
 * The shader writes no color of its own: the recipe's color arrives as a premultiplied vec4 uniform (color * opacity, opacity), and the shader's only product is
 * the alpha it multiplies it by. A layer an instance's recipe gives no color for draws nothing, as in 2a. The top light's envelope is here: 2a's veil lies between the top
 * group and the floor layers, so one canvas cannot leave it to the page. 2a's veil scales the group's composite, not each layer of it (base.css: over the ground,
 * ground * (1 - A*E) + C*E for the group's alpha A and premultiplied color C), so a per-layer envelope would come out E(1-E) times the product of the layers' alphas too
 * light. The draw is one pass for each region and no offscreen: the fragment shader reads every layer's band, composites the consecutive layers lit from the top into
 * a local group, source-over as they are everywhere, and lays the group over what is under it scaled by the envelope, `acc = grp * E + acc * (1 - grp.a * E)`; a floor
 * layer (and a top layer of a region with no light, which is narrow) is laid over as it is. A framebuffer and its texture would cost a canvas-sized surface for each
 * window, and a draw for each layer and each group, every frame.
 *
 * The alpha is clamped at the layer's cap (`FieldLayer.max`) before it is colored: the last statement of haze.ts's shader is that clamp, the number
 * tools/check-glass-contrast.mjs trusts, and the encoder's loss can leave a texel a step over it. The clamp is in this draw whatever the guard of the loop's
 * files says (the open question on the guard, #1522).
 *
 * Where the frame is read. The loop is the field drawn for a window `FieldMotion.view` in size, each layer's band stacked in one frame (`FieldMotionLayer.rect`).
 * A region says where its window is in the canvas (`window`, in canvas pixels, which may start before the canvas or run past it: a popover's canvas is a small
 * part of the page's window) and the loop stretches over that window, as the still masks do. A canvas pixel's place in the window is a fraction, and the band's
 * rows (`FieldMotionLayer.view`: the share of the window's height the band stands on) turn the fraction of the height into a row of the band. The band is
 * sampled half a texel inside its edges: the packing stacks bands with no gap, so a sample at an edge bleeds the next band's first row (the prototype's finding).
 *
 * A crossing between recipes is a fade of the region's uniforms over the motion feel's screen duration (`--kb-motion-screen`, 400ms, base.css fades the still
 * masks' background-color by it), eased as base.css eases it (`--kb-motion-ease`, ease-in-out). The colors are mixed premultiplied, as the browser mixes the
 * computed colors of a transition. The fade is the canvas's own state, so it runs whether or not the video is playing; `draw` says whether one is still moving so
 * the caller keeps drawing until it ends.
 *
 * One WebGL context per canvas, made by `createMotionGl` and let go on `dispose` (WEBGL_lose_context), so a window that unmounts leaves none behind. A lost
 * context is the same object when it is asked for again, so a canvas that has let its context go is not made one again: the caller makes a new canvas. `createMotionGl`
 * answers null where a context cannot be built at all, for whatever reason, and the window stays on its still masks. The caller is told a loss (`onLost`) and a restore
 * (`onRestored`, after everything the context held is made again), so it can show the still masks while the context is gone and paint at once when it returns.
 */
import type { FieldLayer, FieldMotion, FieldMotionLayer, LayerColor } from '../types.ts';

/** The low preference draws a third of each layer's opacity (the same share as Smoke.tsx's). */
export const LOW = 1 / 3;

/** How many layers the shader holds. */
export const MAX_LAYERS = 4;

/** How many regions one canvas draws. */
export const MAX_REGIONS = 4;

/** The motion feel's screen duration where the page defines none (base.css: `var(--kb-motion-screen, 400ms)`). */
export const SCREEN_MS = 400;

export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** A color as the shader takes it: premultiplied red, green, blue and alpha, each 0 to 1. */
export type Ink = readonly [number, number, number, number];

/**
 * One region of a canvas, in canvas pixels with the origin at the top left. `window` is the whole window the loop is stretched over, wherever it stands
 * relative to the canvas: `rect` is the part of the canvas this region paints (a base window's rect, or a whole small canvas), and what it shows is the part of
 * the loop that `rect` covers in `window`. `id` keeps a region's fade across draws.
 */
export interface MotionRegion {
  readonly id: string;
  readonly rect: Rect;
  readonly window: Rect;
  /** The recipe's color and opacity for each layer, in the field's order; a layer it names none for draws nothing. */
  readonly colors: readonly (LayerColor | undefined)[];
  /**
   * The top light's envelope across `window`'s width, which the layers lit from the top are drawn under (2a's veil, base.css, lies between the top group and the floor
   * layers, so one canvas cannot leave it to the page); none below 600px, where the light spans the width. The floor layers never take it.
   */
  readonly top?: TopLight;
  /** `low` draws a third of each layer's opacity. */
  readonly level?: 'full' | 'low';
}

// ---- the pure parts ----

/** Where the top light stands across its window and its half-width, both as shares of the window's width (`FieldTopLight`); a region with none is narrow, and has no envelope. */
export interface TopLight { readonly at: number; readonly spread: number }

/**
 * The envelope's height at 0, 0.5, 1, 1.5 and 2 half-widths from the light: 1 minus the alpha of the veil's stops in base.css (`.kb-smoke-top[data-kb-veil]::after`), which a
 * test reads from the stylesheet. Between stops the line is straight, as the gradient is; past two half-widths it is cut to 0.
 */
export const ENVELOPE: readonly [number, number, number, number, number] = [1, 0.78, 0.37, 0.105, 0.018];

/** The top light's envelope at `u`, a share of the window's width, as the page's veil gives it over the ground; 1 where there is no light. The shader's own copy of this is below. */
export function topEnvelope(u: number, top: TopLight | undefined): number {
  if (!top) return 1;
  const d = Math.abs(u - top.at) / top.spread * 2;
  if (d > 4) return 0;
  const i = Math.min(3, Math.floor(d));
  return ENVELOPE[i]! + (ENVELOPE[i + 1]! - ENVELOPE[i]!) * (d - i);
}

/** An 8-bit hex color (`#rgb`, `#rrggbb` or `#rrggbbaa`) as red, green, blue and alpha, 0 to 1; throws on anything else, so a recipe's typo is found where it is drawn. */
export function parseColor(color: string): [number, number, number, number] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/iu.exec(color.trim());
  if (!m) throw new Error(`the haze's color ${JSON.stringify(color)} is not an 8-bit hex color`);
  let h = m[1]!;
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
  return [n(0), n(2), n(4), h.length === 8 ? n(6) : 1];
}

/** The ink a layer is drawn in: the recipe's color at its opacity (and the level's share), premultiplied. No color is no ink. */
export function inkOf(color: LayerColor | undefined, level: 'full' | 'low' = 'full'): Ink {
  if (!color) return [0, 0, 0, 0];
  const [r, g, b, a0] = parseColor(color.color);
  const a = Math.min(1, Math.max(0, color.opacity * (level === 'low' ? LOW : 1) * a0));
  return [r * a, g * a, b * a, a];
}

/** Two inks mixed, `t` of the way from `from` to `to`. Both are premultiplied, so this is the mix the browser makes of two computed colors in a transition. */
export const mixInk = (from: Ink, to: Ink, t: number): Ink =>
  [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t, from[3] + (to[3] - from[3]) * t];

/** CSS `ease-in-out`, `cubic-bezier(0.42, 0, 0.58, 1)`: the progress of a fade `t` (0 to 1) of the way through its time. */
export function easeInOut(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const bez = (a: number, b: number, s: number) => 3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s;
  let s = t;
  for (let i = 0; i < 12; i++) {
    const x = bez(0.42, 0.58, s) - t;
    const dx = 3 * 0.42 * (1 - s) * (1 - s) + 6 * (0.58 - 0.42) * s * (1 - s) + 3 * (1 - 0.58) * s * s;
    if (Math.abs(x) < 1e-7 || dx < 1e-6) break;
    s -= x / dx;
  }
  return bez(0, 1, Math.min(1, Math.max(0, s)));
}

/** The duration written as a CSS time (`400ms`, `0.4s`), in milliseconds; null for anything else. */
export function parseMs(text: string): number | null {
  const m = /^\s*(\d*\.?\d+)\s*(ms|s)\s*$/iu.exec(text);
  if (!m) return null;
  return parseFloat(m[1]!) * (m[2]!.toLowerCase() === 's' ? 1000 : 1);
}

/** The motion feel's screen duration as `el` sees it (`--kb-motion-screen`), or the default where it is not set. */
export function screenMs(el: Element): number {
  const raw = typeof getComputedStyle === 'function' ? getComputedStyle(el).getPropertyValue('--kb-motion-screen') : '';
  return parseMs(raw) ?? SCREEN_MS;
}

/** What the shader is given of one layer's place in the frame. All are fractions: of the frame for `tex`, `inset`, and of the window's height for `top` and `span`. */
export interface BandUniforms {
  /** The band's rect in the frame: x, y, width, height, as fractions of the frame. */
  readonly tex: readonly [number, number, number, number];
  /** Half a texel, across and down, as fractions of the frame. */
  readonly inset: readonly [number, number];
  /** Where the band's rows start in the window (`view.y` of `view.height`) and how much of the window's height they stand on. */
  readonly top: number;
  readonly span: number;
}

export function bandUniforms(layer: FieldMotionLayer, motion: FieldMotion): BandUniforms {
  const { rect, view } = layer;
  return {
    tex: [rect.x / motion.width, rect.y / motion.height, rect.width / motion.width, rect.height / motion.height],
    inset: [0.5 / motion.width, 0.5 / motion.height],
    top: view.y / motion.view.height,
    span: view.height / motion.view.height,
  };
}

/** A canvas pixel's place in a window as fractions of its width and height (0 to 1 across the window). */
export const windowFraction = (px: number, py: number, win: Rect): readonly [number, number] => [(px - win.x) / win.width, (py - win.y) / win.height];

/**
 * Where in the frame a canvas pixel (`px`, `py`, its center) reads a layer's alpha, as fractions of the frame; null where the pixel is not on the band (the
 * window's rows the band does not stand on, or outside the window). This is the shader's mapping, written so a test can hold it.
 */
export function bandSample(px: number, py: number, win: Rect, band: BandUniforms): readonly [number, number] | null {
  const [u, v] = windowFraction(px, py, win);
  const t = (v - band.top) / band.span;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
  return [
    clamp(band.tex[0] + u * band.tex[2], band.tex[0] + band.inset[0], band.tex[0] + band.tex[2] - band.inset[0]),
    clamp(band.tex[1] + t * band.tex[3], band.tex[1] + band.inset[1], band.tex[1] + band.tex[3] - band.inset[1]),
  ];
}

const same = (a: Ink, b: Ink) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];

/**
 * The fades of a canvas's regions. A region's inks that differ from the ones it was last given start a fade from where it stands now, over `ms`; the first time a
 * region is seen it is at its inks with no fade, and one that stops being given is forgotten.
 */
export function createFades(ms: number, ease: (t: number) => number = easeInOut) {
  const states = new Map<string, { was: Ink[]; to: Ink[]; start: number }>();
  const valueAt = (s: { was: Ink[]; to: Ink[]; start: number }, now: number): { inks: Ink[]; done: boolean } => {
    const t = ms <= 0 ? 1 : Math.min(1, Math.max(0, (now - s.start) / ms));
    return { inks: s.to.map((to, i) => (t >= 1 ? to : mixInk(s.was[i]!, to, ease(t)))), done: t >= 1 };
  };
  return {
    /** The inks region `id` is drawn in at `now`, given the ones it is asked to be; `animating` is true while a fade has not ended. */
    step(id: string, targets: readonly Ink[], now: number): { inks: Ink[]; animating: boolean } {
      const was = states.get(id);
      let s = was;
      if (!s) s = { was: [...targets], to: [...targets], start: now - ms };
      else if (s.to.length !== targets.length || s.to.some((ink, i) => !same(ink, targets[i]!))) {
        const here = valueAt(s, now).inks;
        s = { was: targets.map((t, i) => here[i] ?? t), to: [...targets], start: now };
      }
      states.set(id, s);
      const { inks, done } = valueAt(s, now);
      return { inks, animating: !done };
    },
    /** Forgets every region not in `ids`. */
    keep(ids: readonly string[]): void { for (const id of [...states.keys()]) if (!ids.includes(id)) states.delete(id); },
  };
}

// ---- the program ----

const VERTEX = `attribute vec2 p;
void main() { gl_Position = vec4(p, 0., 1.); }
`;

/*
 * GLSL ES 1.00. One draw for a region: the scissor is the region, and the fragment reads every layer's band (the arrays are the layers', in the field's order; the loop's
 * bound is constant, as the language asks) and composites them. Each layer's alpha is the frame's, clamped at its cap, and then the layer's ink (premultiplied). The layers lit
 * from the top (`u_lit`) are gathered in `grp`, over one another; when a layer that is not lit from the top comes (or the layers end), the group is laid over `acc`
 * scaled by the envelope, in half-widths from the light (the stops at 0, 0.5, 1, 1.5, 2 and the cut past it); a floor layer is laid over as it is.
 */
const FRAGMENT = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#define MAX_LAYERS ${MAX_LAYERS}
uniform sampler2D u_frame;
uniform vec4 u_win;
uniform float u_height;
uniform vec2 u_top;
uniform int u_count;
uniform vec4 u_tex[MAX_LAYERS];
uniform vec2 u_inset[MAX_LAYERS];
uniform vec2 u_band[MAX_LAYERS];
uniform float u_cap[MAX_LAYERS];
uniform vec4 u_ink[MAX_LAYERS];
uniform float u_lit[MAX_LAYERS];
float envelope(float x) {
  float d = abs(x - u_top.x) / u_top.y * 2.;
  if (d > 4.) return 0.;
  float i = min(3., floor(d));
  float lo = i < 1. ? 1. : i < 2. ? .78 : i < 3. ? .37 : .105;
  float hi = i < 1. ? .78 : i < 2. ? .37 : i < 3. ? .105 : .018;
  return mix(lo, hi, d - i);
}
void main() {
  vec2 v = (vec2(gl_FragCoord.x, u_height - gl_FragCoord.y) - u_win.xy) / u_win.zw;
  float e = envelope(v.x);
  vec4 acc = vec4(0.);
  vec4 grp = vec4(0.);
  for (int i = 0; i < MAX_LAYERS; i++) {
    if (i >= u_count) break;
    float t = (v.y - u_band[i].x) / u_band[i].y;
    float on = (t < 0. || t > 1. || v.x < 0. || v.x > 1.) ? 0. : 1.;
    vec2 st = clamp(u_tex[i].xy + vec2(v.x, t) * u_tex[i].zw, u_tex[i].xy + u_inset[i], u_tex[i].xy + u_tex[i].zw - u_inset[i]);
    float a = min(texture2D(u_frame, st).r, u_cap[i]) * on;
    vec4 ink = u_ink[i] * a;
    if (u_lit[i] > .5) {
      grp = ink + grp * (1. - ink.a);
    } else {
      acc = grp * e + acc * (1. - grp.a * e);
      grp = vec4(0.);
      acc = ink + acc * (1. - ink.a);
    }
  }
  acc = grp * e + acc * (1. - grp.a * e);
  gl_FragColor = acc;
}
`;

export interface MotionGl {
  /**
   * Draws `frame` (the video, at the frame it stands at) into the canvas: the canvas is cleared to transparent, and each region draws its layers of `motion` in
   * its colors, clamped at `layers[i].max`, in one draw. Draws nothing new and answers `animating: false` once the context is lost or disposed. `animating` is true
   * while a region's colors are still fading, so the caller draws again (a frame) until it is false. `now` is the clock the fades run on, in ms. `shown` names the
   * source's picture: a token the caller replaces whenever the source may show another (MotionCanvas, at each frame announced). A draw of the same source and the
   * same token as the texture holds (a resize, a move, a fade's next step, a second paint as a window mounts) draws from the texture as it is and does not
   * write the frame into it again. A draw that names none always writes it.
   */
  draw(frame: TexImageSource, motion: FieldMotion, layers: readonly Pick<FieldLayer, 'max' | 'lit'>[], regions: readonly MotionRegion[], now?: number, shown?: object): { animating: boolean };
  /** Lets go of the texture, the program and the context. Idempotent. */
  dispose(): void;
}

/** What a canvas is told of its context's life. */
export interface MotionGlOptions {
  readonly fadeMs?: number;
  /** The context was lost (it may be restored): the canvas draws nothing until `onRestored`. */
  readonly onLost?: () => void;
  /** The context was restored and everything it held is made again; the next draw uploads the frame afresh. The caller paints at once. */
  readonly onRestored?: () => void;
}

/** A frame's size in pixels, or null where the source does not say. */
function sizeOf(frame: TexImageSource): readonly [number, number] | null {
  const f = frame as unknown as Record<string, unknown>;
  const [w, h] = typeof f['videoWidth'] === 'number' ? [f['videoWidth'], f['videoHeight']] : typeof f['naturalWidth'] === 'number' ? [f['naturalWidth'], f['naturalHeight']] : [f['width'], f['height']];
  return typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0 ? [w, h] : null;
}

/**
 * Makes the draw on `canvas` (which the caller sizes, in the pixels `MotionRegion` speaks); null where the browser makes no WebGL context or the context cannot be built
 * (a canvas whose context was let go gives the same lost one back, which makes nothing). Nothing is thrown for it: the window keeps its still masks.
 */
export function createMotionGl(canvas: HTMLCanvasElement, options: MotionGlOptions = {}): MotionGl | null {
  try {
    return make(canvas, options);
  } catch {
    try { (canvas.getContext('webgl') as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* a context that cannot be let go is gone */ }
    return null;
  }
}

function make(canvas: HTMLCanvasElement, options: MotionGlOptions): MotionGl | null {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false }) as WebGLRenderingContext | null;
  if (!gl) return null;
  const compile = (type: number, source: string): WebGLShader => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('the haze loop\'s shader could not be made');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`the haze loop's shader did not compile: ${gl.getShaderInfoLog(shader) ?? ''}`);
    return shader;
  };
  /* Everything the context holds, made again whenever it is restored after a loss. */
  const build = () => {
    const program = gl.createProgram();
    if (!program) throw new Error('the haze loop\'s program could not be made');
    const vs = compile(gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`the haze loop's program did not link: ${gl.getProgramInfoLog(program) ?? ''}`);
    const at = (name: string) => gl.getUniformLocation(program, name);
    const each = (name: string) => Array.from({ length: MAX_LAYERS }, (_, i) => at(`${name}[${i}]`));
    const u = {
      frame: at('u_frame'), win: at('u_win'), height: at('u_height'), top: at('u_top'), count: at('u_count'),
      tex: at('u_tex'), inset: at('u_inset'), band: at('u_band'), ink: at('u_ink'), lit: at('u_lit'),
      /* The caps one at a time, each from its layer's `max`. */
      cap: each('u_cap'),
    };
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    /* One triangle that covers the clip square. */
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    /* A frame is not a power of two: clamped and not mipmapped, as WebGL 1 asks. Linear, as the browser stretches the still masks. */
    const frame = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, frame);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.useProgram(program);
    gl.uniform1i(u.frame, 0);
    gl.enable(gl.BLEND);
    /* Premultiplied source-over: the shader's product is premultiplied, and regions that overlap lie over one another. */
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    /* What the texture holds, once written: its size, and the source and picture written into it (a draw that named no picture is never held). */
    return { program, vs, fs, u, buffer, frame, holds: null as { readonly size: readonly [number, number] | null; readonly source: TexImageSource; readonly shown: object | undefined } | null };
  };
  let st: ReturnType<typeof build> | null = build();
  const free = (s: NonNullable<typeof st>) => {
    gl.deleteTexture(s.frame);
    gl.deleteBuffer(s.buffer);
    gl.deleteProgram(s.program);
    gl.deleteShader(s.vs);
    gl.deleteShader(s.fs);
  };

  const fades = createFades(options.fadeMs ?? screenMs(canvas));
  let gone = false;
  const lost = () => gone || gl.isContextLost();
  const onLost = (e: Event) => { e.preventDefault(); st = null; options.onLost?.(); };
  /* The context is the same object after a restore, but everything it held is gone: made again, and the next draw uploads the frame afresh. */
  const onRestored = () => {
    if (gone) return;
    try { st = build(); } catch { st = null; return; }
    options.onRestored?.();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  /* The arrays the shader is given, written for each region and kept between them. */
  const tex = new Float32Array(MAX_LAYERS * 4);
  const inset = new Float32Array(MAX_LAYERS * 2);
  const band = new Float32Array(MAX_LAYERS * 2);
  const ink = new Float32Array(MAX_LAYERS * 4);
  const lit = new Float32Array(MAX_LAYERS);

  return {
    draw(frame, motion, layers, regions, now = performance.now(), shown) {
      if (lost() || !st) return { animating: false };
      if (regions.length > MAX_REGIONS) throw new Error(`a haze canvas draws at most ${MAX_REGIONS} regions, not ${regions.length}`);
      if (motion.layers.length > MAX_LAYERS) throw new Error(`a haze canvas draws at most ${MAX_LAYERS} layers, not ${motion.layers.length}`);
      const s = st;
      const { u } = s;
      const width = gl.drawingBufferWidth;
      const height = gl.drawingBufferHeight;
      gl.viewport(0, 0, width, height);
      gl.useProgram(s.program);
      gl.disable(gl.SCISSOR_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, s.frame);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      /*
       * Allocated once for a size, then written into; a frame of another size (the loop switching between the wide and the narrow) allocates again. A picture the
       * texture already holds is not written again: the write is the whole frame, every time, and a window drawn several times on one frame (as it mounts, while a
       * color fades at the display's rate over a 24fps loop) would write the same pixels each time. Where the renderer is software (the e2e runner's SwiftShader),
       * that write is the frame's color conversion and copy on the CPU, about 23ms for the wide loop's frame (#1556).
       */
      const size = sizeOf(frame);
      const was = s.holds;
      let sized = false;
      let held = false;
      if (was && was.size && size && was.size[0] === size[0] && was.size[1] === size[1]) {
        sized = true;
        held = shown !== undefined && was.source === frame && was.shown === shown;
      }
      if (!held) {
        if (sized) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, frame);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
        s.holds = { size, source: frame, shown };
      }
      gl.uniform1f(u.height, height);
      gl.uniform1i(u.count, motion.layers.length);
      motion.layers.forEach((layer, i) => {
        const b = bandUniforms(layer, motion);
        tex.set(b.tex, i * 4);
        inset.set(b.inset, i * 2);
        band.set([b.top, b.span], i * 2);
        gl.uniform1f(u.cap[i]!, layers[i]?.max ?? 1);
      });
      gl.uniform4fv(u.tex, tex);
      gl.uniform2fv(u.inset, inset);
      gl.uniform2fv(u.band, band);
      fades.keep(regions.map((r) => r.id));
      let animating = false;
      for (const region of regions) {
        const targets = motion.layers.map((_, i) => inkOf(region.colors[i], region.level));
        const step = fades.step(region.id, targets, now);
        animating ||= step.animating;
        const { rect, window: win } = region;
        const light = !!region.top && region.top.spread > 0;
        step.inks.forEach((c, i) => { ink.set(c, i * 4); lit[i] = light && layers[i]?.lit === 'top' ? 1 : 0; });
        gl.uniform4fv(u.ink, ink);
        gl.uniform1fv(u.lit, lit);
        gl.uniform4f(u.win, win.x, win.y, win.width, win.height);
        gl.uniform2f(u.top, light ? region.top!.at : 0, light ? region.top!.spread : 1);
        gl.scissor(Math.round(rect.x), Math.round(height - rect.y - rect.height), Math.round(rect.width), Math.round(rect.height));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      return { animating };
    },
    dispose() {
      if (gone) return;
      const ctxLost = gl.isContextLost();
      gone = true;
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      if (!ctxLost) {
        if (st) free(st);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      st = null;
    },
  };
}
