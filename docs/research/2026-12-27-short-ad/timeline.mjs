/**
 * The short ad's opening, as numbers (docs/plans/2026-12-26-short-ad-script.md, part 1): where the cursor is, where the camera is and when the
 * supernova's parts go off. The picture (scene.js) and the sound (sound.mjs) both read this file, so a slide of the mouse is heard exactly when and as
 * fast as it is seen. Pure arithmetic; nothing here draws or plays.
 *
 * Units: seconds, and the desktop's own pixels, 640 by 360. A camera's `z` is how many screen pixels one desktop pixel takes at 1920 wide.
 */
export const LENGTH = 12, STEP = 1 / 240;
export const DESK = { width: 640, height: 360 };
/** The two icons' middles. */
export const COIN = { x: 284, y: 150 }, FOLDER = { x: 366, y: 150 };
/** The cursor's tip when it rests on each. */
const ON_COIN = { x: 289, y: 150 }, ON_FOLDER = { x: 370, y: 152 };

export const CLICKS = [{ down: 9.05, up: 9.115 }, { down: 9.215, up: 9.28 }];
export const BOOM = 9.28;
/** The supernova's parts, seconds after BOOM: flat, tall, burst, each theme's ring, the coin's rush, black. */
export const NOVA = { squash: 0, stretch: 0.30, burst: 0.54, rings: [0.62, 0.88, 1.14, 1.40, 1.66, 1.92], ring: 0.62, rush: 1.62, black: 2.66 };
/** The themes in the order they open: light to dark, once, so nothing that large flashes. */
export const THEMES = ['house-light', 'blue-steel', 'fan-site-light', 'minimal-green', 'hot-rod', 'midnight'];

const clamp = (u, a = 0, b = 1) => Math.max(a, Math.min(b, u));
export const smooth = (u) => { u = clamp(u); return u * u * u * (u * (u * 6 - 15) + 10); };
export const mix = (a, b, u) => a + (b - a) * u;
export const span = (t, a, b) => clamp((t - a) / (b - a));
/** A hand's reach: quick to leave, slow to arrive. */
const reach = (u) => { u = clamp(u); return smooth(Math.pow(u, 0.72)); };
const bez = (p, u) => {
  const v = 1 - u, w = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
  return { x: p.reduce((s, q, i) => s + q.x * w[i], 0), y: p.reduce((s, q, i) => s + q.y * w[i], 0) };
};
/** Slow, smooth, repeatable wandering in [-1, 1]. */
const drift = (t, k) => (Math.sin(t * 1.7 + k * 2.1) + Math.sin(t * 2.9 + k * 5.3) * 0.6 + Math.sin(t * 4.3 + k * 1.3) * 0.3) / 1.9;

/* The moves: each from where the last one left off. `via` bends the path. */
const START = { x: 448, y: 157 }, NEAR = { x: 330, y: 195 }, ALMOST = { x: 349, y: 158 };
const MOVES = [
  { a: 0.45, b: 2.05, p: [START, { x: 428, y: 166 }, { x: 372, y: 178 }, NEAR] },
  { a: 3.35, b: 4.05, p: [NEAR, { x: 338, y: 172 }, { x: 362, y: 146 }, ON_FOLDER] },
  { a: 5.15, b: 5.80, p: [ON_FOLDER, { x: 356, y: 132 }, { x: 306, y: 130 }, ON_COIN] },
  { a: 6.50, b: 8.00, p: [ON_COIN, { x: 306, y: 160 }, { x: 330, y: 163 }, ALMOST], slow: true },
  /* The spirited arc: a dip the wrong way, up and over, and down onto the coin. */
  { a: 8.26, b: 8.84, p: [ALMOST, { x: 412, y: 212 }, { x: 330, y: 20 }, ON_COIN], arc: true },
];
/** How much the hand shakes: it grows as it nears the folder, and stops dead before the arc. */
export const quiver = (t) => smooth(span(t, 6.75, 7.9)) * (1 - span(t, 8.06, 8.12));

export function cursorAt(t) {
  let at = START;
  for (const m of MOVES) {
    if (t < m.a) break;
    const u = span(t, m.a, m.b);
    at = bez(m.p, m.arc ? smooth(Math.pow(u, 1.15)) : m.slow ? u * u * (3 - 2 * u) : reach(u));
  }
  let { x, y } = at;
  /* A hand at rest is never quite at rest, until it is holding its breath. */
  const calm = 0.35 * (1 - span(t, 8.06, 8.12)) * (1 - span(t, 8.84, 8.9));
  x += drift(t, 1) * calm; y += drift(t, 2) * calm;
  /* Over the folder: the finger nearly goes down, twice. */
  for (const n of [4.42, 4.78]) { const u = span(t, n, n + 0.22); y += Math.sin(u * Math.PI) * 0.9; }
  const q = quiver(t);
  x += q * (Math.sin(t * 71) * 0.9 + Math.sin(t * 113 + 1) * 0.6); y += q * (Math.sin(t * 83 + 2) * 0.7 + Math.sin(t * 127) * 0.5);
  /* The landing's little settle, and the two clicks. */
  if (t > 8.84) { const s = t - 8.84; y += Math.exp(-s * 16) * Math.sin(s * 60) * 1.6; }
  for (const c of CLICKS) if (t >= c.down && t < c.up + 0.04) y += 0.8 * (1 - span(t, c.up, c.up + 0.04));
  return { x, y };
}

/** What the camera would like: its place and its zoom, before the ease that makes it late. A tall picture is narrower, so its camera stands back, and pulls back less. */
function wish(t, cur, tall) {
  const mid = { x: (COIN.x + FOLDER.x) / 2 - (tall ? 4 : 0), y: 157 };
  const w = (tall ? 0.96 : 0.70) * smooth(span(t, 0.6, 2.1)) * (1 - (tall ? 0.12 : 0.3) * smooth(span(t, 7, 8)));
  let x = mix(cur.x + 5, mid.x, w), y = mix(cur.y + 8, mid.y, w);
  let z = mix(18, 9.6, smooth(span(t, 0.7, 2.1)));
  z = mix(z, 10.2, smooth(span(t, 3.4, 4.8)));
  z = mix(z, 14, smooth(span(t, 6.6, 8.1)));
  z = mix(z, 10, smooth(span(t, 8.2, 8.6)));
  z = mix(z, 13.5, smooth(span(t, 8.85, 9.5)));
  const c = smooth(span(t, 8.6, 9.1));
  x = mix(x, COIN.x, c); y = mix(y, COIN.y + 6, c);
  return { x, y, z: tall ? 6.5 * Math.sqrt(z / 9.6) : z };
}

/** The camera's path, worked out once: two springs in a row, so it starts late and arrives soft. */
const pathOf = (tall) => {
  const n = Math.round((LENGTH + 0.5) / STEP), out = new Array(n);
  let a = wish(0, cursorAt(0), tall), b = { ...a };
  for (let i = 0; i < n; i++) {
    const t = i * STEP, to = wish(t, cursorAt(t), tall), k = 1 - Math.exp(-STEP * (t > 8.2 ? 13 : 7.5));
    a = { x: mix(a.x, to.x, k), y: mix(a.y, to.y, k), z: mix(a.z, to.z, k) };
    b = { x: mix(b.x, a.x, k), y: mix(b.y, a.y, k), z: mix(b.z, a.z, k) };
    out[i] = b;
  }
  return out;
};
const PATHS = {};
export function cameraAt(t, tall = false) {
  const PATH = PATHS[tall] ??= pathOf(tall);
  const f = clamp(t, 0, LENGTH) / STEP, i = Math.floor(f), u = f - i, p = PATH[i], q = PATH[i + 1];
  return { x: mix(p.x, q.x, u), y: mix(p.y, q.y, u), z: mix(p.z, q.z, u) };
}
/** The cursor's speed, desktop pixels a second. */
export const speedAt = (t) => { const p = cursorAt(t - 0.004), q = cursorAt(t + 0.004); return Math.hypot(q.x - p.x, q.y - p.y) / 0.008; };
