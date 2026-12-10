/**
 * What the haze's loop is made from, shared by tools/make-haze-motion.mjs (which draws the frames, packs and encodes them, and writes the record)
 * and tools/make-haze-motion.test.mjs (which drives the pieces that do not need a browser, and the one that does, on a small canvas).
 *
 * The design is docs/plans/2026-12-10-haze-motion-design.md and the plan docs/plans/2026-12-10-haze-motion-plan.md. The loop is the haze moving like smoke
 * instead of sliding: the shader's domain warp is carried round closed paths in noise space, each a whole number of turns in one loop, so the last frame
 * leads into the first. The prototype that found the look (docs/research/2026-12-10-haze-motion/, the owner's choice "Calm") is a reference, and three things
 * here are not the prototype's, each so the loop agrees with the still haze it fades in over (design section 3, "the still haze and the loop agree"):
 *
 * - every orbit is zero at time 0 (`orbit` below subtracts where its circle starts), so frame 0 is the still mask's pattern and not a neighbor of it;
 * - a soft layer's warp is the part of it that moves (`q - q0`), so at time 0 it adds nothing; the prototype's carried a fixed offset that made even its
 *   frame 0 a different pattern from the still;
 * - the dither is the still's own fixed hash of the pixel, with no clock in it: the encoder removes it and it would not close on the loop.
 *
 * The moving shader is not a copy of haze.ts's: `movingFragment` takes `HAZE_FRAGMENT` and replaces exact snippets of it, and refuses (naming the snippet) where
 * one is not found exactly once, so a shader change that moves a line this depends on stops the tool and does not draw something near the engine's haze.
 * `movingDrawSource` does the same to `drawHaze`'s own text for the three things the still draw has no use for: the loop's uniforms, a scissor to the rows the
 * layer's light reaches (every row past `reach` is zero, so it is skipped and not drawn), and letting the program go after each frame, since a loop draws it
 * thousands of times. Everything else about drawing a layer (the program, the uniforms from `hazeUniforms`, the viewport) is the engine's own.
 *
 * It names no instance: it is handed a glass's layers.
 */
import { canonicalJson, sha256 } from './haze-assets.mjs';

/** The loop's length and rate, and the resolution the frames are packed at, from the prototype's starting values (the plan's Task 1). */
export const LOOP = { seconds: 24, fps: 24, packScale: 0.75 };

/**
 * The viewport (CSS pixels) each loop is drawn for, which is the largest class of its kind in engine/ui/glass/haze-classes.ts the plan names: the wide loop for
 * the 1920 by 960 class, the narrow for the 590 by 900. A smaller window is shown the loop stretched by the player, as the still masks are (field.ts).
 */
export const LOOP_CLASSES = { wide: { width: 1920, height: 960 }, narrow: { width: 590, height: 900 } };

/** The budget a file may take, in bytes (the design's section 6 and the plan's Tasks 1 and 2: 1 MB wide, 0.6 MB narrow, decimal). */
export const BUDGET_BYTES = { wide: 1_000_000, narrow: 600_000 };

/**
 * Calm, the owner's choice (2026-12-10), for each kind of layer: `eddy` is how far the inner warp's orbits reach in noise cycles, `eddyL` how far a soft layer's
 * warp moves its lookup, `rho` the outer orbit's radius. The prototype gave these by layer's place in the wide field (calm-params.json overrode `eddy` and
 * `rho` over render.mjs's defaults, `eddyL` stayed the default); they are by kind here because the narrow field has other layers, and the four wide ones
 * come out the same.
 */
export const CALM = {
  soft: { eddy: 0.2, eddyL: 0.35, rho: 0.07 },
  sharp: { eddy: 0.17, eddyL: 0, rho: 0.03 },
};

/**
 * The libaom settings of the prototype's pack.py, for a loop of `frames` (one group of pictures, so the loop is one closed run), with the temporal filter off
 * (`-arnr-strength 0`): it otherwise blends frame 0 with its neighbors, which moved it from the still (#1522). The crf is 32 where the prototype's was 34: with the filter off, 34 left the wide sharp floor layer's frame 0 over the bound.
 */
export const av1Args = (frames) => ['-c:v', 'libaom-av1', '-crf', '32', '-b:v', '0', '-cpu-used', '6', '-row-mt', '1', '-pix_fmt', 'yuv420p', '-g', String(frames), '-arnr-strength', '0', '-an'];

/** The number of frames of a loop, which must be whole: the last frame leads into the first, so a fraction of one is a seam. */
export function frameCount(seconds, fps) {
  const n = seconds * fps;
  if (!Number.isInteger(n) || n < 1) throw new Error(`${seconds} seconds at ${fps} frames a second is not a whole number of frames`);
  return n;
}

/** The time of frame `f`, in seconds: frame 0 is time 0, and frame `frames` (never drawn) would be the loop's end, which is frame 0 again. */
export const frameTime = (f, fps) => f / fps;

/**
 * One orbit's offset in noise cycles at time `t` of a loop of `loop` seconds, mirroring the shader's `orbit` (below): a point that goes `n` (a whole number,
 * negative for the other way) times round a circle of radius `k` starting at angle `ph`, minus where it started, so it is zero at time 0 and at `loop`.
 * The test holds this against the shader, so a change to one without the other is red.
 */
export function orbit(k, n, ph, t, loop) {
  if (!Number.isInteger(n)) throw new Error(`an orbit goes a whole number of times round, not ${n}`);
  const x = (n * t) / loop;
  const th = ph + 2 * Math.PI * (x - Math.floor(x));
  return [k * (Math.cos(th) - Math.cos(ph)), k * (Math.sin(th) - Math.sin(ph))];
}

/** Replaces `from` in `text` with `to`, throwing, naming `what`, unless `from` is in `text` exactly once. */
function replaceOnce(text, from, to, what) {
  const at = text.indexOf(from);
  if (at < 0 || text.indexOf(from, at + 1) >= 0) throw new Error(`the haze's shader no longer has ${what} exactly once, so the loop's cannot be made from it (tools/haze-motion.mjs)`);
  return text.slice(0, at) + to + text.slice(at + from.length);
}

/** The loop's fragment shader: `fragment` (haze.ts's `HAZE_FRAGMENT`) with its noise carried round the closed paths. */
export function movingFragment(fragment) {
  let s = fragment;
  s = replaceOnce(s, 'uniform float u_lean;\n', 'uniform float u_lean;\nuniform float u_t;\nuniform float u_loop;\nuniform float u_eddy;\nuniform float u_eddyL;\nuniform float u_rho;\n', 'the uniform u_lean');
  /* The orbit and the soft layer's lookup go in before `wisp`, after the noise they use. */
  s = replaceOnce(s, 'float wisp(vec2 p) {', `vec2 orbit(float k, float n, float ph) {
  float th = ph + 6.2831853 * fract(n * u_t / u_loop);
  return k * (vec2(cos(th), sin(th)) - vec2(cos(ph), sin(ph)));
}
float softT(vec2 p) {
  vec2 q = vec2(fbm4(p * .8 + vec2(3.1, 7.7) + orbit(u_eddy, 1., .3)), fbm4(p * .8 + vec2(9.4, 1.1) + orbit(u_eddy, -1., 2.2)));
  vec2 q0 = vec2(fbm4(p * .8 + vec2(3.1, 7.7)), fbm4(p * .8 + vec2(9.4, 1.1)));
  return fbm4(p + u_eddyL * (q - q0) + orbit(u_rho, 1., 5.));
}
float wisp(vec2 p) {`, 'the function wisp');
  s = replaceOnce(s, 'vec2 q = vec2(fbm4(p), fbm4(p + vec2(5.2, 1.3)));', 'vec2 q = vec2(fbm4(p + orbit(u_eddy, 1., 0.)), fbm4(p + vec2(5.2, 1.3) + orbit(u_eddy, -1., 1.7)));', 'the warp q of wisp');
  s = replaceOnce(s, 'vec2 r = vec2(fbm4(p + 3.2 * q + vec2(1.7, 9.2)), fbm4(p + 3.2 * q + vec2(8.3, 2.8)));', 'vec2 r = vec2(fbm4(p + 3.2 * q + vec2(1.7, 9.2) + orbit(u_eddy * .7, 2., 2.9)), fbm4(p + 3.2 * q + vec2(8.3, 2.8) + orbit(u_eddy * .7, -2., .4)));', 'the warp r of wisp');
  s = replaceOnce(s, 'return fbm6(p + 2.6 * r);', 'return fbm6(p + 2.6 * r + orbit(u_rho, 1., 4.1));', 'the last octaves of wisp');
  s = replaceOnce(s, 'density = smoothstep(u_cut.x, u_cut.y, fbm4(p));', 'density = smoothstep(u_cut.x, u_cut.y, softT(p));', 'the soft layer\'s density');
  return s;
}

/**
 * The source of a page's function that draws one frame of one layer: haze.ts's `drawHaze` as the still bake hands it to its page (make-haze-assets.mjs), with
 * the loop's fragment, and `drawHaze`'s draw call followed by the loop's own steps. The page sets `globalThis.__hazeMotion` to
 * `{ t, loop, eddy, eddyL, rho, scissor: { y, rows } | null }` before each call. `haze` is the engine's module.
 */
export function movingDrawSource(haze) {
  const draw = replaceOnce(
    haze.drawHaze.toString(),
    'gl.drawArrays(gl.TRIANGLES, 0, 3);',
    `const m = globalThis.__hazeMotion;
  gl.uniform1f(gl.getUniformLocation(program, 'u_t'), m.t);
  gl.uniform1f(gl.getUniformLocation(program, 'u_loop'), m.loop);
  gl.uniform1f(gl.getUniformLocation(program, 'u_eddy'), m.eddy);
  gl.uniform1f(gl.getUniformLocation(program, 'u_eddyL'), m.eddyL);
  gl.uniform1f(gl.getUniformLocation(program, 'u_rho'), m.rho);
  if (m.scissor) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, m.scissor.y, pixels.width, m.scissor.rows); }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.deleteProgram(program);
  gl.deleteBuffer(buffer);`,
    'the draw call of drawHaze',
  );
  return `const HAZE_FRAGMENT = ${JSON.stringify(movingFragment(haze.HAZE_FRAGMENT))};\nconst HAZE_VERTEX = ${JSON.stringify(haze.HAZE_VERTEX)};\n${haze.hazeUniforms.toString()}\n${draw}\nreturn drawHaze;`;
}

/** The still draw's source, as tools/make-haze-assets.mjs hands it to a page: the engine's `drawHaze` as it is. */
export function stillDrawSource(haze) {
  return `const HAZE_FRAGMENT = ${JSON.stringify(haze.HAZE_FRAGMENT)};\nconst HAZE_VERTEX = ${JSON.stringify(haze.HAZE_VERTEX)};\n${haze.hazeUniforms.toString()}\n${haze.drawHaze.toString()}\nreturn drawHaze;`;
}

/** What Calm gives a layer: its `eddy`, `eddyL` and `rho` by its kind. */
export const calmFor = (layer) => CALM[layer.kind];

/**
 * The rows of the pixels the light of `layer` reaches, for a viewport `height` pixels tall, as the image holds them (top row 0): the layer's light is zero
 * from `reach` of the height away from its edge, so the rest of the layer is zero. `n` is the count, with a few rows over so no rounding clips the light.
 */
export function lightRows(layer, height) {
  const n = Math.min(height, Math.ceil(layer.reach * height) + 4);
  return { first: layer.lit === 'top' ? 0 : height - n, rows: n };
}

/**
 * The frame's pixel size and the layout of the packing (the prototype's pack.py): the viewport's `css` size at `scale`, rounded to even numbers, and each layer
 * only its band of rows, `reach` of the height rounded up to even, from the viewport's top for a top-lit layer and from its bottom for a floor-lit one, stacked
 * top to bottom in the field's order. The bands are of one luma plane, so chroma subsampling never mixes two layers.
 * @returns {{ width: number, height: number, view: { width: number, height: number }, bands: { layer: number, lit: string, rect: { x: number, y: number, width: number, height: number }, view: { y: number, height: number } }[] }}
 */
export function packLayout(layers, css, scale) {
  const even = (n) => Math.round(n / 2) * 2;
  const W = even(css.width * scale);
  const H = even(css.height * scale);
  let y = 0;
  const bands = layers.map((layer, i) => {
    const rows = Math.ceil((layer.reach * H) / 2) * 2;
    const viewY = layer.lit === 'top' ? 0 : H - rows;
    const band = { layer: i, lit: layer.lit, rect: { x: 0, y, width: W, height: rows }, view: { y: viewY, height: rows } };
    y += rows;
    return band;
  });
  return { width: W, height: y, view: { width: W, height: H }, bands };
}

/**
 * Packs one frame: `planes[i]` is layer i's band, `rect.width` by `rect.height` bytes, and each is copied to its rect in a frame of `width` by `height` bytes.
 * Throws where a plane is not the size of its rect, or a rect is outside the frame.
 */
export function packFrame(layout, planes) {
  const frame = new Uint8Array(layout.width * layout.height);
  for (const b of layout.bands) {
    const { x, y, width, height } = b.rect;
    const plane = planes[b.layer];
    if (!plane || plane.length !== width * height) throw new Error(`layer ${b.layer}'s band is ${plane?.length} bytes, not ${width} by ${height}`);
    if (x < 0 || y < 0 || x + width > layout.width || y + height > layout.height) throw new Error(`layer ${b.layer}'s rect is outside the frame`);
    for (let r = 0; r < height; r++) frame.set(plane.subarray(r * width, (r + 1) * width), (y + r) * layout.width + x);
  }
  return frame;
}

/** A Lanczos-3 resampler's weights for `src` samples down or up to `dst` (PIL's `LANCZOS`, as the prototype's pack.py scaled): for each output sample, its first source sample and its weights. */
export function lanczosWeights(src, dst) {
  const ratio = src / dst;
  const filter = Math.max(1, ratio);
  const support = 3 * filter;
  const sinc = (x) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
  const kernel = (x) => (Math.abs(x) < 3 ? sinc(x) * sinc(x / 3) : 0);
  const out = [];
  for (let o = 0; o < dst; o++) {
    const center = (o + 0.5) * ratio;
    const first = Math.max(Math.floor(center - support + 0.5), 0);
    const last = Math.min(Math.floor(center + support + 0.5), src);
    const w = new Float64Array(last - first);
    let sum = 0;
    for (let j = 0; j < w.length; j++) { w[j] = kernel((j + first - center + 0.5) / filter); sum += w[j]; }
    for (let j = 0; j < w.length; j++) w[j] /= sum;
    out.push({ first, w });
  }
  return out;
}

/**
 * Resamples a layer's pixels from `src` (width, height) to `dst` and answers only the output rows `outFirst` to `outFirst + outRows`. `plane` holds the source rows
 * `planeFirst` to `planeFirst + planeRows` (each `src.width` wide); every source row it does not hold is zero, which is what the layer is there, so only the
 * rows the light reaches are ever drawn or kept. Each sample is clamped at `cap` (the layer's, in steps of 1/255): the filter rings above a hard edge, past the
 * clamp the shader ends on, so a band is never drawn brighter than its layer's cap (#1522).
 */
export function resizeBand(plane, planeFirst, planeRows, src, dst, outFirst, outRows, cap = 255) {
  const wx = lanczosWeights(src.width, dst.width);
  const wy = lanczosWeights(src.height, dst.height);
  /* The horizontal pass, for each source row an output row in range needs and the plane holds. */
  let lo = Infinity;
  let hi = -Infinity;
  for (let o = outFirst; o < outFirst + outRows; o++) {
    lo = Math.min(lo, wy[o].first);
    hi = Math.max(hi, wy[o].first + wy[o].w.length);
  }
  lo = Math.max(lo, planeFirst);
  hi = Math.min(hi, planeFirst + planeRows);
  const rows = Math.max(0, hi - lo);
  const mid = new Float32Array(rows * dst.width);
  for (let r = 0; r < rows; r++) {
    const base = (lo + r - planeFirst) * src.width;
    for (let x = 0; x < dst.width; x++) {
      const { first, w } = wx[x];
      let s = 0;
      for (let j = 0; j < w.length; j++) s += w[j] * plane[base + first + j];
      mid[r * dst.width + x] = s;
    }
  }
  const out = new Uint8Array(outRows * dst.width);
  for (let o = 0; o < outRows; o++) {
    const { first, w } = wy[outFirst + o];
    for (let x = 0; x < dst.width; x++) {
      let s = 0;
      for (let j = 0; j < w.length; j++) {
        const r = first + j;
        if (r >= lo && r < hi) s += w[j] * mid[(r - lo) * dst.width + x];
      }
      out[o * dst.width + x] = Math.min(cap, Math.max(0, Math.round(s)));
    }
  }
  return out;
}

/** Statistics of how far `a` is from `b` (equal-length byte arrays), in steps of 1/255: the largest, the 99.9th percentile and the mean. */
export function diffStats(a, b) {
  if (a.length !== b.length) throw new Error(`${a.length} pixels against ${b.length}`);
  const histogram = new Float64Array(256);
  let max = 0;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    histogram[d]++;
    if (d > max) max = d;
    sum += d;
  }
  let seen = 0;
  let p999 = 0;
  for (let d = 0; d < 256; d++) {
    seen += histogram[d];
    if (seen >= a.length * 0.999) { p999 = d; break; }
  }
  return { max, p999, mean: a.length ? sum / a.length : 0 };
}

/** The hash of the field layers a loop is rendered from: the same one tools/check-haze-assets.mjs keeps for the masks (`sourceSlices`' text of `layers` or `narrow`). */
export const layersHash = (layers) => sha256(Buffer.from(canonicalJson(layers)));

/** The same with the keys of every object in order, so the record is the same bytes whenever it holds the same things. */
export function stableJson(value) {
  const order = (v) => {
    if (Array.isArray(v)) return v.map(order);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, order(v[k])]));
    return v;
  };
  return JSON.stringify(order(value), null, 2) + '\n';
}

/**
 * One loop's entry in the record.
 * @param {{ file: string, layersSha256: string, shaderSha256: string, seconds: number, fps: number, frames: number, css: { width: number, height: number }, layout: ReturnType<typeof packLayout>,
 *   layers: { drawnPeak: number, peak: number, cap: number, frame0: { max: number, p999: number, mean: number } }[], bytes: number, sha256: string }} loop
 */
export function loopEntry(loop) {
  return {
    file: loop.file,
    layersSha256: loop.layersSha256,
    shaderSha256: loop.shaderSha256,
    seconds: loop.seconds,
    fps: loop.fps,
    frames: loop.frames,
    css: loop.css,
    width: loop.layout.width,
    height: loop.layout.height,
    view: loop.layout.view,
    bytes: loop.bytes,
    sha256: loop.sha256,
    layers: loop.layout.bands.map((b) => ({
      layer: b.layer,
      lit: b.lit,
      rect: b.rect,
      view: b.view,
      drawnPeak: loop.layers[b.layer].drawnPeak,
      peak: loop.layers[b.layer].peak,
      cap: loop.layers[b.layer].cap,
      frame0MaxDiff: loop.layers[b.layer].frame0.max,
      frame0P999Diff: loop.layers[b.layer].frame0.p999,
      frame0MeanDiff: Math.round(loop.layers[b.layer].frame0.mean * 10000) / 10000,
    })),
  };
}

/** The record: the loops under `wide` and `narrow`, in a stable order. */
export const motionRecord = (loops) => stableJson(Object.fromEntries(Object.entries(loops).map(([kind, loop]) => [kind, loopEntry(loop)])));
