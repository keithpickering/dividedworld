// The glass haze in motion, rendered offline from the engine's own shader (engine/ui/glass/haze.ts): its functions are read
// from the source, and only main() is new. The domain warp inside each layer's noise is moved round closed paths in noise
// space (`orbit`), every path going a whole number of times round in one loop, so the last frame leads into the first and
// every frame is drawn as crisply as the still. At rest it is the same family of haze; the pattern is not the still's pixel
// for pixel, since the warp carries an offset.
// Output: an FFV1 .mkv whose R,G,B,A are the four wide layers' masks (light included), as haze.ts draws them.
//
//   node docs/research/2026-12-10-haze-motion/render.mjs <out.mkv> <cssW> <cssH> <pxW> <pxH> <seconds> <fps> [params.json]
//   (the owner's choice, Calm: ... 1920 960 1920 960 24 24 docs/research/2026-12-10-haze-motion/calm-params.json)
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const WT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const [out, cw, ch, pw, ph, secs, fps, paramsFile] = process.argv.slice(2);
const css = { width: +cw, height: +ch };
const px = { width: +pw, height: +ph };
const seconds = +secs;
const rate = +fps;
const frames = Math.round(seconds * rate);
const glass = JSON.parse(fs.readFileSync(`${WT}/instances/divided-world/ui/glass.json`, 'utf8'));
const layers = glass.smoke.field.layers;
const params = paramsFile ? JSON.parse(fs.readFileSync(paramsFile, 'utf8')) : {};
const src = fs.readFileSync(`${WT}/engine/ui/glass/haze.ts`, 'utf8');
const HAZE = src.match(/export const HAZE_FRAGMENT = `([\s\S]*?)`;/)[1];

// The engine's fragment, with its noise coordinate taken through the flow, and the per-phase noise blended before the step.
const head = HAZE.slice(0, HAZE.indexOf('void main()'));
const FRAG = `${head.replace('precision highp float;', 'precision highp float;\nuniform float u_t;\nuniform float u_period;\nuniform float u_loop;\nuniform vec2 u_size;\nuniform vec2 u_scale;\nuniform vec2 u_wind;\nuniform float u_eddy;\nuniform float u_eddyL;\nuniform float u_rho;\nuniform float u_mean;')}
vec2 orbit(float k, float n, float ph) {
  // A point that goes n times round a circle of radius k in one loop.
  float th = 6.2831853 * n * u_t / u_loop + ph;
  return k * vec2(cos(th), sin(th));
}
float wispT(vec2 p) {
  vec2 q = vec2(fbm4(p + orbit(u_eddy, 1., 0.)), fbm4(p + vec2(5.2, 1.3) + orbit(u_eddy, -1., 1.7)));
  vec2 r = vec2(fbm4(p + 3.2 * q + vec2(1.7, 9.2) + orbit(u_eddy * .7, 2., 2.9)), fbm4(p + 3.2 * q + vec2(8.3, 2.8) + orbit(u_eddy * .7, -2., .4)));
  return fbm6(p + 2.6 * r + orbit(u_rho, 1., 4.1));
}
float softT(vec2 p) {
  vec2 q = vec2(fbm4(p * .8 + vec2(3.1, 7.7) + orbit(u_eddy, 1., .3)), fbm4(p * .8 + vec2(9.4, 1.1) + orbit(u_eddy, -1., 2.2))) - .47;
  return fbm4(p + u_eddyL * q + orbit(u_rho, 1., 5.)) ;
}
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 x = uv * u_size;
  vec2 p = x / 1000. * u_scale + u_seed + u_wind * u_t;
  float density;
  if (u_sharp > .5) {
    float n0 = wispT(p);
    float n1 = wispT(p + vec2(0., u_lean) * .09);
    float relief = clamp(1. + (n0 - n1) * 7., .3, 2.);
    density = pow(smoothstep(u_cut.x, u_cut.y, n0), 1.9) * relief;
  } else {
    density = smoothstep(u_cut.x, u_cut.y, softT(p));
  }
  float away = mix(1. - uv.y, uv.y, u_floor);
  float light = 1. - smoothstep(0., u_reach, away);
  light *= light;
  float a = light * (u_base + (1. - u_base) * density + (hash(gl_FragCoord.xy + u_seed + vec2(u_t * 37., 0.)) - .5) * .012);
  a = min(u_max, max(0., a));
  gl_FragColor = vec4(a);
}
`;

// Per layer: eddy, the radius of the inner warp's orbits (noise cycles); eddyL, how far a soft layer's warp moves it; rho,
// the radius of the outer orbit. These are the Lively loop's; calm-params.json (the owner's choice) is about 0.6 of them.
const defaults = {
  period: [12, 8, 8, 6],
  wind: [[0, 0], [0, 0], [0, 0], [0, 0]],
  eddy: [0.35, 0.3, 0.35, 0.3],
  eddyL: [0.35, 0, 0.35, 0],
  rho: [0.12, 0.05, 0.12, 0.05],
};
const P = { ...defaults, ...params };

const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${px.width}x${px.height}`, '-r', String(rate), '-i', '-', '-c:v', 'ffv1', '-pix_fmt', 'bgra', out], { stdio: ['pipe', 'inherit', 'inherit'] });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.setContent('<canvas id=c></canvas>');
await page.evaluate(({ FRAG, px, css, layers, P, seconds }) => {
  const c = document.getElementById('c');
  c.width = px.width; c.height = px.height;
  const gl = c.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(pr); gl.useProgram(pr);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.viewport(0, 0, px.width, px.height);
  const U = (n) => gl.getUniformLocation(pr, n);
  const frac = (n) => n - Math.floor(n);
  window.drawFrame = (t) => {
    gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    layers.forEach((L, i) => {
      gl.colorMask(i === 0, i === 1, i === 2, i === 3);
      gl.uniform2f(U('u_res'), px.width, px.height);
      gl.uniform2f(U('u_size'), css.width, css.height);
      gl.uniform2f(U('u_scale'), L.scale[0], L.scale[1]);
      gl.uniform2f(U('u_freq'), 0, 0);
      gl.uniform2f(U('u_seed'), frac(L.seed * 0.7548776662) * 64, frac(L.seed * 0.5698402909) * 64);
      gl.uniform2f(U('u_cut'), L.cut[0], L.cut[1]);
      gl.uniform1f(U('u_reach'), L.reach); gl.uniform1f(U('u_base'), L.base); gl.uniform1f(U('u_max'), L.max);
      gl.uniform1f(U('u_floor'), L.lit === 'floor' ? 1 : 0); gl.uniform1f(U('u_sharp'), L.kind === 'sharp' ? 1 : 0);
      gl.uniform1f(U('u_lean'), L.lit === 'floor' ? -1 : 1);
      gl.uniform1f(U('u_t'), t); gl.uniform1f(U('u_period'), P.period[i]); gl.uniform1f(U('u_loop'), seconds);
      gl.uniform2f(U('u_wind'), P.wind[i][0], P.wind[i][1]);
      gl.uniform1f(U('u_eddy'), P.eddy[i]); gl.uniform1f(U('u_eddyL'), P.eddyL[i]);
      gl.uniform1f(U('u_rho'), P.rho[i]); gl.uniform1f(U('u_mean'), L.kind === 'sharp' ? 0.5 : 0.47);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    const buf = new Uint8Array(px.width * px.height * 4);
    gl.readPixels(0, 0, px.width, px.height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    // flip to top-first rows
    const row = px.width * 4, outb = new Uint8Array(buf.length);
    for (let y = 0; y < px.height; y++) outb.set(buf.subarray(y * row, (y + 1) * row), (px.height - 1 - y) * row);
    let s = '';
    for (let k = 0; k < outb.length; k += 0x8000) s += String.fromCharCode.apply(null, outb.subarray(k, k + 0x8000));
    return btoa(s);
  };
}, { FRAG, px, css, layers, P, seconds });

const t0 = Date.now();
for (let f = 0; f < frames; f++) {
  const b64 = await page.evaluate((t) => window.drawFrame(t), f / rate);
  if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
  if (f % 24 === 0) console.error(`frame ${f}/${frames} ${((Date.now() - t0) / 1000 / (f + 1)).toFixed(2)}s/frame`);
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
await browser.close();
console.error('done', out);
