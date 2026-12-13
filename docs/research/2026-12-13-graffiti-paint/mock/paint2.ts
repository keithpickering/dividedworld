/**
 * A draft of Graffiti's paint as wet spray paint, for the mock only (the game's painter is cards/graffiti/spray.ts, whose cells, coats, sponge and
 * counting this does not touch). The same strokes are laid into a field of coats at the canvas's own pixels, then lit:
 * - the edge of a line is feathered over a pixel or two, so it is smooth at any density;
 * - a line is a little heavier along its middle than at its edge, and uneven along its length, as a can lays it;
 * - the coats are a height: light from the top left catches the upper edge of a line and the lower edge falls into shade, and a thin sheen runs
 *   where the paint is thickest;
 * - where a fat or stock line is heavy it runs: drips fall from its lower edge, placed and sized by a generator seeded from the line's own points;
 * - the speckle is round dots of mixed sizes, and the overspray is a fine mist of them and not a glow.
 */
import { CANS, CAPS_EM } from '../../../../instances/divided-world/cards/graffiti.ts';

type Pt = [number, number];
export interface Stroke { can: keyof typeof CANS; cap: keyof typeof CAPS_EM; points: Pt[] }
export interface Options { drips: boolean; light: boolean; mist: boolean }

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const seedOf = (pts: Pt[]) => pts.reduce((s, [x, y]) => (Math.imul(s, 31) + Math.round(x * 100) * 7 + Math.round(y * 100)) | 0, 17) >>> 0;

/** Paint `strokes` (points in CSS px of the box) on a canvas of `w` by `h` CSS px at density `q`. */
export function paint2(ctx: CanvasRenderingContext2D, w: number, h: number, q: number, emPx: number, strokes: Stroke[], o: Options): void {
  const W = Math.ceil(w * q), H = Math.ceil(h * q);
  const out = ctx.createImageData(W, H);
  const px = out.data;
  // What is under each pixel so far, as straight color and alpha, and its height in coats.
  const R = new Float32Array(W * H), G = new Float32Array(W * H), B = new Float32Array(W * H), A = new Float32Array(W * H), Hh = new Float32Array(W * H);
  const lay = (i: number, c: [number, number, number], a: number, coats: number) => {
    if (a <= 0) return;
    const na = a + A[i]! * (1 - a);
    R[i] = (c[0] * a + R[i]! * A[i]! * (1 - a)) / na; G[i] = (c[1] * a + G[i]! * A[i]! * (1 - a)) / na; B[i] = (c[2] * a + B[i]! * A[i]! * (1 - a)) / na;
    A[i] = na; Hh[i] = Math.min(4, Hh[i]! * (1 - a * 0.6) + coats);
  };
  for (const s of strokes) {
    const rand = rng(seedOf(s.points));
    const color = hex(CANS[s.can]);
    const r = CAPS_EM[s.cap] * emPx / 2 * q;
    const pts = s.points.map(([x, y]) => [x * q, y * q] as Pt);
    // Capsules: the line itself, then its drips.
    const caps: { a: Pt; b: Pt; ra: number; rb: number; drip: boolean }[] = [];
    for (let i = 0; i < Math.max(1, pts.length - 1); i++) caps.push({ a: pts[i]!, b: pts[Math.min(pts.length - 1, i + 1)]!, ra: r, rb: r, drip: false });
    if (o.drips && s.cap !== 'skinny') {
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
      const count = Math.min(5, Math.round(len / (emPx * q) / 9 + rand() * 1.4));
      for (let k = 0; k < count; k++) {
        const at = pts[Math.floor(rand() * pts.length)]!;
        const dr = r * (0.16 + rand() * 0.12), L = emPx * q * (0.8 + rand() * rand() * 3.2);
        const x = at[0] + (rand() - 0.5) * r * 0.8, y0 = at[1] + r * 0.55;
        caps.push({ a: [x, y0], b: [x + (rand() - 0.5) * 1.5 * q, y0 + L * 0.82], ra: dr * 1.15, rb: dr * 0.8, drip: true });
        caps.push({ a: [x, y0 + L * 0.9], b: [x, y0 + L], ra: dr * 1.25, rb: dr * 1.35, drip: true });
      }
    }
    // The line's own coat for this stroke, so its capsules join without doubling.
    const cov = new Float32Array(W * H), thick = new Float32Array(W * H);
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (const c of caps) {
      const m = Math.max(c.ra, c.rb) + 2;
      const bx0 = Math.max(0, Math.floor(Math.min(c.a[0], c.b[0]) - m)), bx1 = Math.min(W - 1, Math.ceil(Math.max(c.a[0], c.b[0]) + m));
      const by0 = Math.max(0, Math.floor(Math.min(c.a[1], c.b[1]) - m)), by1 = Math.min(H - 1, Math.ceil(Math.max(c.a[1], c.b[1]) + m));
      x0 = Math.min(x0, bx0); y0 = Math.min(y0, by0); x1 = Math.max(x1, bx1); y1 = Math.max(y1, by1);
      const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1], ll = dx * dx + dy * dy || 1;
      for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
        const t = Math.max(0, Math.min(1, ((x - c.a[0]) * dx + (y - c.a[1]) * dy) / ll));
        const d = Math.hypot(x - c.a[0] - dx * t, y - c.a[1] - dy * t), rr = c.ra + (c.rb - c.ra) * t;
        const edge = Math.max(0, Math.min(1, (rr - d) / 1.6 + 0.5));
        if (edge <= 0) continue;
        const i = y * W + x;
        cov[i] = Math.max(cov[i]!, edge);
        // Heavier along the middle: a dome, flatter for a fat cap.
        const dome = Math.sqrt(Math.max(0, 1 - (d / rr) ** 2));
        thick[i] = Math.max(thick[i]!, (c.drip ? 1.25 : 0.75) + 0.5 * dome);
      }
    }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (cov[i]! > 0) lay(i, color, cov[i]! * 0.96, thick[i]! * cov[i]!); }
    // The mist and the speckle: round dots, most of them fine and near the line, a few larger and farther.
    const dots = Math.min(900, Math.round((pts.length * 14 + 40) * (s.cap === 'skinny' ? 0.3 : 1)));
    for (let k = 0; k < dots; k++) {
      const at = pts[Math.floor(rand() * pts.length)]!;
      const far = o.mist ? 1 + rand() ** 2.2 * 2.4 : 1.9 + rand() * 1.2;
      const ang = rand() * Math.PI * 2;
      const cx = at[0] + Math.cos(ang) * r * far, cy = at[1] + Math.sin(ang) * r * far;
      const dr = (o.mist ? 0.35 + rand() ** 3 * 1.5 : 1) * q, alpha = o.mist ? 0.25 + rand() * 0.5 : 0.5;
      for (let y = Math.max(0, Math.floor(cy - dr - 1)); y <= Math.min(H - 1, Math.ceil(cy + dr + 1)); y++) for (let x = Math.max(0, Math.floor(cx - dr - 1)); x <= Math.min(W - 1, Math.ceil(cx + dr + 1)); x++) {
        const e = Math.max(0, Math.min(1, dr - Math.hypot(x - cx, y - cy) + 0.5));
        const i = y * W + x;
        if (e > 0 && A[i]! < 0.5) lay(i, color, e * alpha, 0);
      }
    }
  }
  // Light: the height's slope toward the top left brightens, away from it darkens, and the thickest paint takes a sheen.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (A[i]! <= 0) continue;
    let r = R[i]!, g = G[i]!, b = B[i]!;
    if (o.light) {
      const s = Math.max(1, Math.round(q));
      const hx = Hh[y * W + Math.min(W - 1, x + s)]! - Hh[y * W + Math.max(0, x - s)]!, hy = Hh[Math.min(H - 1, y + s) * W + x]! - Hh[Math.max(0, y - s) * W + x]!;
      const slope = Math.max(-1, Math.min(1, (hx + hy) * 0.9));
      const k = slope > 0 ? slope * 0.34 : slope * 0.3;
      const sheen = Math.max(0, Math.min(1, (Hh[i]! - 1.12) * 5)) * 0.07;
      const up = Math.max(0, k) + sheen, down = Math.max(0, -k);
      r = r + (255 - r) * up; g = g + (255 - g) * up; b = b + (255 - b) * up;
      r *= 1 - down; g *= 1 - down; b *= 1 - down;
    }
    px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; px[i * 4 + 3] = A[i]! * 255;
  }
  ctx.putImageData(out, 0, 0);
}
