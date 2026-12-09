/**
 * The glass's haze: how one layer of the field is drawn (docs/plans/2026-12-03-glass-language-design.md, section 4;
 * docs/plans/2026-12-03-glass-look-plan.md, Tasks 1 and 2). A layer is value noise in octaves, turned into density by a smooth
 * step, lit from the top or from the floor, and drawn once by a fragment shader to a canvas. It is drawn when the site is built, never in the player's
 * browser (#1510): tools/make-haze-assets.mjs draws each layer at each size class (haze-classes.ts) and keeps it as a lossless WebP mask, which the
 * instance supplies and field.ts decodes. The layer's color is its recipe's, so the shader writes white and only an alpha.
 *
 * The alpha is `min(max, light(y) * (base + (1 - base) * density(x, y)) + dither)`. `light(y)` runs from 1 at the layer's edge (the
 * top, or the floor) to 0 at `reach`. `density` is, for a `soft` layer, the noise through the step; for a `sharp` one the same noise
 * warped by itself twice, through the step and a power, times a relief: the difference of two samples a short step apart, toward the
 * light, which gives the near haze its lit edges. The last statement of the shader is the clamp to `max`, and that cap is what
 * tools/check-glass-contrast.mjs trusts: a layer's worst alpha is its recipe's opacity times `max`. The test reads the source for it.
 *
 * It draws once, so there is no clock and no pointer in it: the board's reference shader (docs/research/2026-12-03-glass-language/
 * glass-look.html) runs every frame with a pointer light, motes and a tone map, and all of that is left out. The drift is a
 * composited slide of the finished image (Smoke.tsx). The dither is a fixed hash of the pixel, so two draws are the same pixels.
 *
 * `drawHaze` is written with no import and no closure over anything but the three exports below (`HAZE_FRAGMENT`, `HAZE_VERTEX`,
 * `hazeUniforms`), so tools/make-haze-assets.mjs and tools/make-mail-assets.mjs can hand its source, and theirs, to a page and draw the page's
 * haze and the email's smoke with the engine's own drawing of a layer.
 */
import type { FieldLayer } from '../types.ts';

/** GLSL ES 1.00. Noise is in cycles; `u_freq` is the layer's cycles across and down the drawn size. */
export const HAZE_FRAGMENT = `precision highp float;
uniform vec2 u_res;
uniform vec2 u_freq;
uniform vec2 u_seed;
uniform vec2 u_cut;
uniform float u_reach;
uniform float u_base;
uniform float u_max;
uniform float u_floor;
uniform float u_sharp;
uniform float u_lean;
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vn(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
}
const mat2 M = mat2(1.6, 1.2, -1.2, 1.6);
float fbm4(vec2 p) {
  float a = .5;
  float s = 0.;
  for (int i = 0; i < 4; i++) { s += a * vn(p); p = M * p; a *= .5; }
  return s;
}
float fbm6(vec2 p) {
  float a = .5;
  float s = 0.;
  for (int i = 0; i < 6; i++) { s += a * vn(p); p = M * p; a *= .5; }
  return s;
}
float wisp(vec2 p) {
  vec2 q = vec2(fbm4(p), fbm4(p + vec2(5.2, 1.3)));
  vec2 r = vec2(fbm4(p + 3.2 * q + vec2(1.7, 9.2)), fbm4(p + 3.2 * q + vec2(8.3, 2.8)));
  return fbm6(p + 2.6 * r);
}
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = uv * u_freq + u_seed;
  float density;
  if (u_sharp > .5) {
    float n0 = wisp(p);
    float n1 = wisp(p + vec2(0., u_lean) * .09);
    float relief = clamp(1. + (n0 - n1) * 7., .3, 2.);
    density = pow(smoothstep(u_cut.x, u_cut.y, n0), 1.9) * relief;
  } else {
    density = smoothstep(u_cut.x, u_cut.y, fbm4(p));
  }
  float away = mix(1. - uv.y, uv.y, u_floor);
  float light = 1. - smoothstep(0., u_reach, away);
  light *= light;
  float a = light * (u_base + (1. - u_base) * density + (hash(gl_FragCoord.xy + u_seed) - .5) * .012);
  gl_FragColor = vec4(vec3(min(u_max, max(0., a))), min(u_max, max(0., a)));
}
`;

export const HAZE_VERTEX = `attribute vec2 p;
void main() { gl_Position = vec4(p, 0., 1.); }
`;

/** The numbers the shader is given for a layer drawn for `size` CSS pixels into `pixels` (see `rasterSize`, raster-size.ts). Pure. */
export function hazeUniforms(
  layer: FieldLayer,
  size: { readonly width: number; readonly height: number },
  pixels: { readonly width: number; readonly height: number },
) {
  const frac = (n: number) => n - Math.floor(n);
  return {
    res: [pixels.width, pixels.height] as [number, number],
    /* Cycles across and down the drawn size: `scale` is cycles for each 1000px, so the clouds are the same size at any raster size. */
    freq: [(size.width / 1000) * layer.scale[0], (size.height / 1000) * layer.scale[1]] as [number, number],
    /* One offset into the noise from the seed, kept small so the single-precision hash holds. */
    seed: [frac(layer.seed * 0.7548776662) * 64, frac(layer.seed * 0.5698402909) * 64] as [number, number],
    cut: [layer.cut[0], layer.cut[1]] as [number, number],
    reach: layer.reach,
    base: layer.base,
    max: layer.max,
    floor: layer.lit === 'floor' ? 1 : 0,
    sharp: layer.kind === 'sharp' ? 1 : 0,
    /* Relief is taken toward the layer's light: up the image for a top layer, down for a floor layer. */
    lean: layer.lit === 'floor' ? -1 : 1,
  };
}

/**
 * Draws `layer` on `canvas` (a page's, or a worker's OffscreenCanvas; its width and height are `pixels`): compiles the two shaders on a WebGL context, draws one covering
 * triangle, and throws where there is no context or the program does not link. The canvas keeps its picture until it is read.
 */
export function drawHaze(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  layer: FieldLayer,
  size: { readonly width: number; readonly height: number },
  pixels: { readonly width: number; readonly height: number },
): void {
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, alpha: true }) as WebGLRenderingContext | null;
  if (!gl) throw new Error('this browser has no WebGL for the field');
  const compile = (type: number, source: string): WebGLShader => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('the field\'s shader could not be made');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`the field's shader did not compile: ${gl.getShaderInfoLog(shader) ?? ''}`);
    return shader;
  };
  const program = gl.createProgram();
  if (!program) throw new Error('the field\'s program could not be made');
  gl.attachShader(program, compile(gl.VERTEX_SHADER, HAZE_VERTEX));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, HAZE_FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`the field's program did not link: ${gl.getProgramInfoLog(program) ?? ''}`);
  gl.useProgram(program);
  const u = hazeUniforms(layer, size, pixels);
  gl.uniform2f(gl.getUniformLocation(program, 'u_res'), u.res[0], u.res[1]);
  gl.uniform2f(gl.getUniformLocation(program, 'u_freq'), u.freq[0], u.freq[1]);
  gl.uniform2f(gl.getUniformLocation(program, 'u_seed'), u.seed[0], u.seed[1]);
  gl.uniform2f(gl.getUniformLocation(program, 'u_cut'), u.cut[0], u.cut[1]);
  gl.uniform1f(gl.getUniformLocation(program, 'u_reach'), u.reach);
  gl.uniform1f(gl.getUniformLocation(program, 'u_base'), u.base);
  gl.uniform1f(gl.getUniformLocation(program, 'u_max'), u.max);
  gl.uniform1f(gl.getUniformLocation(program, 'u_floor'), u.floor);
  gl.uniform1f(gl.getUniformLocation(program, 'u_sharp'), u.sharp);
  gl.uniform1f(gl.getUniformLocation(program, 'u_lean'), u.lean);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  /* One triangle that covers the clip square. */
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.viewport(0, 0, pixels.width, pixels.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
