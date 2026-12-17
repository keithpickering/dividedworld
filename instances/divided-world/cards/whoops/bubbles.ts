/**
 * The bubble tile: packed bubbles on a jittered lattice that wraps at the tile's edges, some lattice points left empty
 * so bubbles differ in size, each texel given to its nearest seed. Made once per density and kept. The numbers follow
 * the suds bench (docs/research/2026-12-12-whoops-suds-bench/01-bench.html, `makeTexture`).
 */

/** The tile covers this many CSS px a side, and a bubble is about this many across. */
export const TILE_PX = 160;
export const BUBBLE_PX = 7;
/** `size` texels a side; each array holds size * size values, row by row. */
export interface BubbleTile {
  readonly size: number;
  /** How near the texel is to the wall between two bubbles: 1 on the wall, 0 well inside a bubble. */
  readonly wall: Float32Array;
  /** The texel's bubble's own number, the same for every texel of one bubble. */
  readonly own: Float32Array;
  /** Which way the bubble's dome leans at the texel: away from the bubble's middle, 0 there, at most 1 long. */
  readonly nx: Float32Array;
  readonly ny: Float32Array;
}

/** A small seeded generator, so a tile is the same every time and nothing reads the clock or chance. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smoothstep = (x: number): number => {
  const t = x < 0 ? 0 : x > 1 ? 1 : x;
  return t * t * (3 - 2 * t);
};

/** Seeds that hold a bubble, out of every lattice point. */
const FILLED = 0.82;
/** Any fixed seed: the tile only has to be the same on every page, so the bubbles never shift between loads. */
const SEED = 977;

function makeTile(density: number): BubbleTile {
  const size = Math.round(TILE_PX * density);
  const n = Math.max(2, Math.round(TILE_PX / BUBBLE_PX));
  const gs = size / n;
  const rnd = mulberry32(SEED);
  const px = new Float32Array(n * n), py = new Float32Array(n * n), pr = new Float32Array(n * n), on = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) {
    px[i] = ((i % n) + 0.1 + 0.8 * rnd()) * gs;
    py[i] = (Math.floor(i / n) + 0.1 + 0.8 * rnd()) * gs;
    pr[i] = rnd();
    on[i] = rnd() < FILLED ? 1 : 0;
  }
  const wall = new Float32Array(size * size), own = new Float32Array(size * size);
  const nx = new Float32Array(size * size), ny = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = Math.floor(x / gs), gy = Math.floor(y / gs);
      let f1 = 1e9, f2 = 1e9, id = 0, ddx = 0, ddy = 0;
      for (let j = -2; j <= 2; j++) {
        for (let i = -2; i <= 2; i++) {
          const cx = gx + i, cy = gy + j, wx = (cx + n) % n, wy = (cy + n) % n, k = wy * n + wx;
          if (!on[k]) continue;
          const dx = x + 0.5 - (px[k]! + (cx - wx) * gs), dy = y + 0.5 - (py[k]! + (cy - wy) * gs), d = Math.hypot(dx, dy);
          if (d < f1) { f2 = f1; f1 = d; id = k; ddx = dx; ddy = dy; } else if (d < f2) f2 = d;
        }
      }
      const o = y * size + x, lean = Math.min(1, f1 / (gs * 0.75));
      wall[o] = 1 - smoothstep(((f2 - f1) / density - 0.15) / 1.1);
      own[o] = pr[id]!;
      nx[o] = f1 > 0 ? (ddx / f1) * lean : 0;
      ny[o] = f1 > 0 ? (ddy / f1) * lean : 0;
    }
  }
  return { size, wall, own, nx, ny };
}

const tiles = new Map<number, BubbleTile>();

/** The tile for a canvas at `density` canvas px a CSS px. */
export function bubbleTile(density: number): BubbleTile {
  let t = tiles.get(density);
  if (!t) { t = makeTile(density); tiles.set(density, t); }
  return t;
}
