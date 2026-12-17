/**
 * A draft of confetti as paper and foil, for the mock only (the game's is instances/divided-world/ui/its-curtains/confetti.ts). What it changes:
 * - a piece is a thin sheet with a face and a back, tumbling about an axis in its own plane: it is drawn as that sheet seen from the front, and lit, so it
 *   darkens as it turns from the light and its back is paler than its face;
 * - some pieces are foil: dark until the sheet's face passes the light, then a flash;
 * - it falls as paper does: face-on it brakes and edge-on it slips sideways and drops, so it flutters and see-saws instead of swaying on a sine;
 * - the throw is a cannon's: fast out, braked hard by the air, then a slow fall;
 * - shapes are mixed: slips, squares, punched circles, and a few streamers: a thrown roll that pays out a paper ribbon behind it, every part of which then falls and
 *   lies down on the floor (a chain of points no farther apart than the ribbon is long between them);
 * - a piece that reaches the floor lies there a moment before it goes.
 */
export interface Kind { paper: string[]; foil: string[] }
interface P { kind: 'slip' | 'disc' | 'streamer'; x: number; y: number; vx: number; vy: number; w: number; h: number; spin: number; vspin: number; tilt: number; vtilt: number; face: [number, number, number]; foil: boolean; born: number; rest: number; }

interface Rope { x: number[]; y: number[]; vx: number[]; vy: number[]; out: number; seg: number; gone: number; face: [number, number, number]; born: number; rest: number; phase: number; age: number }
const NODES = 30;

function rng(seed: number): () => number { let a = seed | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const LIGHT = (() => { const v = [-0.45, -0.6, 0.66]; const l = Math.hypot(...v); return v.map((x) => x / l) as [number, number, number]; })();

export function makeThrow(seed: number, box: { w: number; h: number }, colors: Kind, count = 170, onlyStreamers = false, from: { x: number; y: number } | null = null) {
  const R = rng(seed);
  const H = Math.min(box.h, 900);
  const G = 900, ps: P[] = [], ropes: Rope[] = [];
  for (let i = 0; i < count; i++) {
    const roll = onlyStreamers ? (i < 8 ? 0 : 2) : R();
    if (roll > 1) continue;
    const kind = roll < 0.035 ? 'streamer' : roll < 0.26 ? 'disc' : 'slip';
    const foil = kind !== 'streamer' && R() < 0.3;
    const pal = foil ? colors.foil : colors.paper;
    const side = R() < 0.5 ? -1 : 1;
    // Two cannons at the bottom corners, aimed up and in, and a few pieces from along the floor.
    const fromCorner = R() < 0.8;
    let x = fromCorner ? (side < 0 ? 0.04 : 0.96) * box.w : box.w * (0.15 + R() * 0.7);
    let ang = fromCorner ? (-Math.PI / 2) + side * -(0.12 + R() * 0.75) : -Math.PI / 2 + (R() - 0.5) * 0.9;
    /* From a gift's box: a fountain straight up out of its mouth, fanned to both sides. */
    let y0 = box.h;
    if (from) { x = from.x + (R() - 0.5) * 30; y0 = from.y; ang = -Math.PI / 2 + (R() - 0.5) * 1.7; }
    const speed = (from ? Math.max(120, from.y) * 1.25 : H) * (1.5 + R() * 3.4) * (kind === 'streamer' ? 0.75 : 1);
    if (kind === 'streamer') {
      const v = (from ? Math.max(120, from.y) : H) * (2.1 + R() * 1.5), a = from ? ang : -Math.PI / 2 + (x < box.w / 2 ? 1 : -1) * (0.2 + R() * 0.55);
      ropes.push({ x: Array(NODES).fill(x), y: Array(NODES).fill(y0 - 4), vx: Array(NODES).fill(Math.cos(a) * v), vy: Array(NODES).fill(Math.sin(a) * v), out: 1, seg: (110 + R() * 110) / NODES, gone: 0,
        face: hex(colors.paper[Math.floor(R() * colors.paper.length)]!), born: R() * 0.14, rest: -1, phase: R() * 6.28, age: 0 });
      continue;
    }
    const big = R();
    ps.push({ kind, x, y: y0, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
      w: kind === 'disc' ? 6 + big * 4 : kind === 'streamer' ? 4 : 4 + big * 5, h: kind === 'disc' ? 6 + big * 4 : kind === 'streamer' ? 4 : 9 + R() * 9,
      spin: R() * 6.28, vspin: (R() - 0.5) * 5, tilt: R() * 6.28, vtilt: (6 + R() * 12) * (R() < 0.5 ? -1 : 1), face: hex(pal[Math.floor(R() * pal.length)]!), foil,
      born: R() * 0.14, rest: -1 });
  }
  let clock = 0;
  const floor = box.h - 2;
  function rope(r: Rope, dt: number): void {
    if (clock < r.born) return;
    if (r.rest >= 0) { r.rest += dt; return; }
    r.age += dt;
    const px = r.x.slice(), py = r.y.slice();
    // The roll (point 0, and every point still wound on it) is heavy; ribbon that has left it is paper: braked hard, falling slowly, wavering.
    const left = 1 - r.out / NODES;
    for (let i = 0; i < r.out; i++) {
      const roll = i === 0 && r.out < NODES;
      const drag = roll ? 1.0 + 0.5 * (1 - left) : 3.2, g = roll ? 480 : 300;
      const down = r.y[i]! >= floor;
      r.vx[i] = r.vx[i]! + (-r.vx[i]! * (down ? 9 : drag) + (roll || down ? 0 : Math.sin(r.phase + i * 0.5 + r.age * 3.1) * 70)) * dt;
      r.vy[i] = r.vy[i]! + (g - r.vy[i]! * drag) * dt;
      r.x[i] = r.x[i]! + r.vx[i]! * dt; r.y[i] = r.y[i]! + r.vy[i]! * dt;
    }
    // Pay out: the next point leaves the roll once the roll is a segment away from the last one out, and is left behind nearly still.
    while (r.out < NODES) {
      const last = r.out - 1 === 0 ? -1 : r.out - 1;
      const far = last < 0 ? r.age * 400 : Math.hypot(r.x[0]! - r.x[last]!, r.y[0]! - r.y[last]!);
      if (far < r.seg && r.y[0]! < floor && r.age < 2.5) break;
      const i = r.out; r.x[i] = r.x[0]!; r.y[i] = r.y[0]!; r.vx[i] = r.vx[0]! * 0.25; r.vy[i] = r.vy[0]! * 0.25; px[i] = r.x[i]!; py[i] = r.y[i]!; r.out += 1;
    }
    // The ribbon's order along its length: the roll, then the newest point out, back to the first.
    const order = [0]; for (let i = r.out - 1; i >= 1; i--) order.push(i);
    for (let pass = 0; pass < 4; pass++) for (let k = 1; k < order.length; k++) {
      const a = order[k - 1]!, b = order[k]!, dx = r.x[b]! - r.x[a]!, dy = r.y[b]! - r.y[a]!, d = Math.hypot(dx, dy);
      if (d <= r.seg || d === 0) continue;
      const wa = a === 0 && r.out < NODES ? 0.12 : 0.5, pull = (d - r.seg) / d;
      r.x[a] = r.x[a]! + dx * pull * wa; r.y[a] = r.y[a]! + dy * pull * wa; r.x[b] = r.x[b]! - dx * pull * (1 - wa); r.y[b] = r.y[b]! - dy * pull * (1 - wa);
    }
    let lying = r.out === NODES;
    for (let i = 0; i < r.out; i++) {
      if (r.y[i]! > floor) r.y[i] = floor;
      r.vx[i] = (r.x[i]! - px[i]!) / dt; r.vy[i] = (r.y[i]! - py[i]!) / dt;
      if (r.y[i]! < floor - 1.5) lying = false;
    }
    if (lying || r.age > 9) r.rest = 0;
  }
  function step(dt: number): void {
    clock += dt;
    for (const r of ropes) rope(r, dt);
    for (const p of ps) {
      if (clock < p.born || p.rest >= 0) { if (p.rest >= 0) p.rest += dt; continue; }
      const c = Math.cos(p.tilt), s = Math.sin(p.tilt);
      // Air: a sheet face-on to its fall is braked hard, edge-on barely; edge-on it also slides along its own plane.
      const speed = Math.hypot(p.vx, p.vy);
      const drag = p.kind === 'streamer' ? 1.5 : 1.7 + 1.5 * Math.abs(c);
      p.vx += (-p.vx * drag + (p.kind === 'streamer' ? 0 : Math.sin(2 * p.tilt) * Math.cos(p.spin) * 330 * Math.min(1, Math.max(0, p.vy) / 120 + 0.15))) * dt;
      p.vy += (G * (p.kind === 'streamer' ? 0.5 : 0.36) - p.vy * drag) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.tilt += p.vtilt * dt * (0.55 + Math.min(1, speed / 240)); p.spin += p.vspin * dt + s * c * dt * 1.5;
      if (p.y >= box.h - 2 && p.vy > 0) { p.y = box.h - 2 - (p.kind === 'streamer' ? 0 : (p.x * 7 % 3)); p.rest = 0; p.tilt = Math.PI / 2 - 0.22 + ((p.x * 13) % 10) / 30; }
    }
  }
  const shade = (p: P): { rgb: [number, number, number]; flat: number } => {
    const c = Math.cos(p.tilt), s = Math.sin(p.tilt);
    // The sheet's normal: tilted about the axis its spin points along.
    const n: [number, number, number] = [-s * Math.sin(p.spin), s * Math.cos(p.spin), c];
    const front = c >= 0, d = Math.abs(n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    let [r, g, b] = p.face;
    if (p.foil) {
      const k = 0.62 + 0.38 * d, flash = Math.pow(d, 18);
      r = r * k + (255 - r * k) * flash; g = g * k + (255 - g * k) * flash; b = b * k + (255 - b * k) * flash;
      if (!front) { r = r * 0.6 + 150 * 0.4; g = g * 0.6 + 155 * 0.4; b = b * 0.6 + 165 * 0.4; }
    } else {
      if (!front) { r += (255 - r) * 0.38; g += (255 - g) * 0.38; b += (255 - b) * 0.38; }
      const k = 0.8 + 0.2 * d; r *= k; g *= k; b *= k;
      const lift = Math.pow(d, 6) * 0.22; r += (255 - r) * lift; g += (255 - g) * lift; b += (255 - b) * lift;
    }
    return { rgb: [r, g, b], flat: Math.max(0.07, Math.abs(c)) };
  };
  function draw(g: CanvasRenderingContext2D, ox: number, oy: number): boolean {
    let live = false;
    g.lineCap = 'butt'; g.lineJoin = 'round';
    for (const r of ropes) {
      if (clock < r.born) { live = true; continue; }
      const gone = r.rest < 0 ? 1 : 1 - Math.max(0, r.rest - 1.6) / 0.5;
      if (gone <= 0) continue;
      live = true; g.globalAlpha = gone;
      const order = [0]; for (let i = r.out - 1; i >= 1; i--) order.push(i);
      // The ribbon keeps the twist it was wound with: each stretch shows its face or its paler back, wide when it faces the reader and thin edge on.
      for (let k = 1; k < order.length; k++) {
        const a = order[k - 1]!, b = order[k]!, tw = Math.sin(order[k]! * 0.62 + r.phase), k2 = 0.72 + 0.28 * Math.abs(tw), back = tw < 0 ? 0.38 : 0;
        const c = r.face.map((v) => (v + (255 - v) * back) * k2);
        g.strokeStyle = `rgb(${c[0]! | 0},${c[1]! | 0},${c[2]! | 0})`; g.lineWidth = 1.3 + 3.4 * Math.abs(tw);
        g.beginPath(); g.moveTo(ox + r.x[a]!, oy + r.y[a]!); g.lineTo(ox + r.x[b]!, oy + r.y[b]!); g.stroke();
      }
      if (r.out < NODES) { const c = r.face; g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; g.beginPath(); g.arc(ox + r.x[0]!, oy + r.y[0]!, 1.5 + 3 * (1 - r.out / NODES), 0, 6.2832); g.fill(); }
    }
    for (const p of ps) {
      if (clock < p.born) { live = true; continue; }
      const gone = p.rest < 0 ? 1 : 1 - Math.max(0, p.rest - 1.6) / 0.5;
      if (gone <= 0) continue;
      live = true;
      g.globalAlpha = gone;
      const { rgb, flat } = shade(p);
      g.save();
      g.translate(ox + p.x, oy + p.y); g.rotate(p.spin); g.scale(1, flat);
      g.fillStyle = `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})`;
      if (p.kind === 'disc') { g.beginPath(); g.arc(0, 0, p.w / 2, 0, 6.2832); g.fill(); } else g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      g.restore();
    }
    g.globalAlpha = 1;
    return live;
  }
  return { step, draw };
}
