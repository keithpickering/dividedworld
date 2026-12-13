/**
 * A draft of confetti as paper and foil, for the mock only (the game's is instances/divided-world/ui/its-curtains/confetti.ts). What it changes:
 * - a piece is a thin sheet with a face and a back, tumbling about an axis in its own plane: it is drawn as that sheet seen from the front, and lit, so it
 *   darkens as it turns from the light and its back is paler than its face;
 * - some pieces are foil: dark until the sheet's face passes the light, then a flash;
 * - it falls as paper does: face-on it brakes and edge-on it slips sideways and drops, so it flutters and see-saws instead of swaying on a sine;
 * - the throw is a cannon's: fast out, braked hard by the air, then a slow fall;
 * - shapes are mixed: slips, squares, punched circles, and a few streamers that unroll behind a weighted end;
 * - a piece that reaches the floor lies there a moment before it goes.
 */
export interface Kind { paper: string[]; foil: string[] }
interface P { kind: 'slip' | 'disc' | 'streamer'; x: number; y: number; vx: number; vy: number; w: number; h: number; spin: number; vspin: number; tilt: number; vtilt: number; face: [number, number, number]; foil: boolean; born: number; rest: number; trail: { x: number; y: number; t: number }[]; len: number }

function rng(seed: number): () => number { let a = seed | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const LIGHT = (() => { const v = [-0.45, -0.6, 0.66]; const l = Math.hypot(...v); return v.map((x) => x / l) as [number, number, number]; })();

export function makeThrow(seed: number, box: { w: number; h: number }, colors: Kind, count = 170) {
  const R = rng(seed);
  const H = Math.min(box.h, 900);
  const G = 900, ps: P[] = [];
  for (let i = 0; i < count; i++) {
    const roll = R();
    const kind = roll < 0.035 ? 'streamer' : roll < 0.26 ? 'disc' : 'slip';
    const foil = kind !== 'streamer' && R() < 0.3;
    const pal = foil ? colors.foil : colors.paper;
    const side = R() < 0.5 ? -1 : 1;
    // Two cannons at the bottom corners, aimed up and in, and a few pieces from along the floor.
    const fromCorner = R() < 0.8;
    const x = fromCorner ? (side < 0 ? 0.04 : 0.96) * box.w : box.w * (0.15 + R() * 0.7);
    const ang = fromCorner ? (-Math.PI / 2) + side * -(0.12 + R() * 0.75) : -Math.PI / 2 + (R() - 0.5) * 0.9;
    const speed = H * (1.5 + R() * 3.4) * (kind === 'streamer' ? 0.75 : 1);
    const big = R();
    ps.push({ kind, x, y: box.h, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
      w: kind === 'disc' ? 6 + big * 4 : kind === 'streamer' ? 4 : 4 + big * 5, h: kind === 'disc' ? 6 + big * 4 : kind === 'streamer' ? 4 : 9 + R() * 9,
      spin: R() * 6.28, vspin: (R() - 0.5) * 5, tilt: R() * 6.28, vtilt: (6 + R() * 12) * (R() < 0.5 ? -1 : 1), face: hex(pal[Math.floor(R() * pal.length)]!), foil,
      born: R() * 0.14, rest: -1, trail: [], len: 60 + R() * 90 });
  }
  let clock = 0;
  function step(dt: number): void {
    clock += dt;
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
      if (p.kind === 'streamer') { p.trail.push({ x: p.x, y: p.y, t: clock }); if (p.trail.length > 46) p.trail.shift(); }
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
    for (const p of ps) {
      if (clock < p.born) { live = true; continue; }
      const gone = p.rest < 0 ? 1 : 1 - Math.max(0, p.rest - 1.6) / 0.5;
      if (gone <= 0) continue;
      live = true;
      g.globalAlpha = gone;
      if (p.kind === 'streamer') {
        // A ribbon along where its weighted end has been, twisting: each stretch shows its face or its back.
        const tr = p.trail;
        for (let i = 1; i < tr.length; i++) {
          const a = tr[i - 1]!, b = tr[i]!, tw = Math.sin(i * 0.55 + p.spin + clock * 3);
          const curl = Math.sin(i * 0.9 + p.spin) * (tr.length - i) * 0.35;
          const k = 0.62 + 0.38 * Math.abs(tw), back = tw < 0 ? 0.35 : 0;
          const c = p.face.map((v) => (v + (255 - v) * back) * k);
          g.strokeStyle = `rgb(${c[0]},${c[1]},${c[2]})`; g.lineWidth = 1.2 + 3.2 * Math.abs(tw); g.lineCap = 'butt';
          g.beginPath(); g.moveTo(ox + a.x + curl, oy + a.y); g.lineTo(ox + b.x + Math.sin((i + 1) * 0.9 + p.spin) * (tr.length - i - 1) * 0.35, oy + b.y); g.stroke();
        }
        continue;
      }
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
