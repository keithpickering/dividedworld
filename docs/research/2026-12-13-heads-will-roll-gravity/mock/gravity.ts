/**
 * A draft of Heads Will Roll's motion as gravity, for the mock only: every path is a Kepler ellipse, worked out from the clock and never stepped, so a head
 * speeds up as it falls toward its sun and slows as it climbs away, and no path can leave the box. The suns go round the middle they share (one sun goes
 * round the middle alone); every other head goes round its sun. Masses, sizes, the space and the camera are today's (orbit.ts).
 */
import { ORBIT, headMass, headSize, byMass, type HeadSpec, type AreaBox } from '../../../../instances/divided-world/ui/heads-will-roll/orbit.ts';

export interface Shown { id: string; x: number; y: number; size: number; scale: number; rank: number; angle: number; react: boolean; local: boolean; sun: boolean }
export interface GravityOptions { seed?: number; tiltDegrees?: number; suns?: number; overMass?: number; sizing?: 'today' | 'mid' | 'jupiter'; fill?: boolean }

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Where a body is on its ellipse at mean anomaly `M`: in the ellipse's own plane, the focus at the origin, periapsis along +x. */
function kepler(a: number, e: number, M: number): { x: number; z: number } {
  let E = M;
  for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return { x: a * (Math.cos(E) - e), z: a * Math.sqrt(1 - e * e) * Math.sin(E) };
}

interface El { a: number; e: number; turn: number; m0: number; n: number; inc: number; node: number }
interface G { id: string; react: boolean; local: boolean; mass: number; size: number; sun: G | null; el: El; share: number; X: number; Y: number; Z: number; sx: number; sy: number; scale: number; depth: number; angle: number; omega: number }

export function createGravity(box: AreaBox, heads: readonly HeadSpec[], options: GravityOptions = {}) {
  const rand = rng(options.seed ?? 1);
  const tilt = (options.tiltDegrees ?? ORBIT.tiltDegrees) * Math.PI / 180;
  const B = { w: Math.max(1, box.width), h: Math.max(80, box.height * ORBIT.heightShare), d: Math.max(1, box.width * ORBIT.depthShare) };
  // Sizes. Today's: 26 + 11 x sqrt(mass). The drafts: the heaviest head is a share of the box's shorter side and the rest fall away from it by mass, so one count against nine is a moon beside a planet.
  const top = Math.max(1, ...heads.map((h) => headMass(h, { overMass: options.overMass ?? 2 })));
  const side = Math.min(box.width, box.height);
  const sizing = options.sizing ?? 'today';
  const sizeOf = (mass: number, react: boolean): number => {
    if (sizing === 'today') return headSize(mass, react, box.width);
    const big = side * (sizing === 'jupiter' ? 0.56 : 0.4), power = sizing === 'jupiter' ? 0.8 : 0.62, least = sizing === 'jupiter' ? 18 : 22;
    if (react) return sizing === 'jupiter' ? 26 : 30;
    return Math.max(least, big * Math.pow(mass / top, power));
  };
  const gs: G[] = heads.map((h) => {
    const mass = headMass(h, { overMass: options.overMass ?? 2 });
    return { id: h.id, react: h.react === true, local: h.local === true, mass, size: sizeOf(mass, h.react === true), sun: null,
      el: { a: 0, e: 0, turn: 0, m0: 0, n: 0, inc: 0, node: 0 }, share: 0, X: 0, Y: 0, Z: 0, sx: 0, sy: 0, scale: 1, depth: 0, angle: 0, omega: 0 };
  }).sort(byMass);
  const kinds = gs.filter((g) => !g.react);
  const suns = kinds.length === 0 ? gs.slice(0, 1) : kinds.slice(0, Math.min(options.suns ?? 2, kinds.length));
  const rest = gs.filter((g) => !suns.includes(g));
  const SIN = Math.sin(ORBIT.wobbleDegrees * Math.PI / 180);
  const total = suns.reduce((m, s) => m + Math.max(1, s.mass), 0);
  // The suns go round the middle they share, on one ellipse scaled to each by the other's mass, near enough to pass each other closely. One sun alone sways about the middle.
  const es = suns.length === 1 ? 0.5 : 0.28;
  const near = suns.length === 1 ? suns[0]!.size * 0.35 : suns.reduce((m, s) => m + s.size, 0) / suns.length + 10;
  const A = near / (1 - es);
  let r = 0;
  suns.forEach((s, i) => {
    s.share = suns.length === 1 ? 1 : 1 - Math.max(1, s.mass) / total;
    s.el = { a: A * s.share, e: es, turn: i * Math.PI * 2 / suns.length, m0: 0, n: 2 * Math.PI / 16, inc: 0.1, node: 0 };
    r = Math.max(r, s.el.a * (1 + es) + s.size / 2);
  });
  // Every other head goes round the middle too, heavier nearer, each on its own ellipse turned its own way.
  // Every other head goes round the middle too, heavier nearer, each on its own ellipse turned its own way. Their far points are spread from just past the suns
  // out to the box's sides, so the system fills the box whatever the count; a path that would cross the suns is made rounder until it clears them.
  const far = (g: G) => g.el.a * (1 + g.el.e);
  const roomX = (g: G) => Math.max(1, box.width / 2 - g.size * 0.62 - 2);
  rest.forEach((g, i) => {
    g.sun = suns[0]!;
    const inner = r + g.size / 2 + 8;
    const Q = Math.max(inner, options.fill === true ? inner + (roomX(g) - inner) * Math.pow((i + 1) / rest.length, 0.75) : Math.min(roomX(g), inner + (i + 1) * (g.size + ORBIT.ringGap)));
    const e = Math.min(0.1 + rand() * 0.3, (Q - inner) / (Q + inner));
    const a = Math.min(Q, roomX(g)) / (1 + e);
    g.el = { a, e, turn: rand() * Math.PI * 2, m0: rand() * Math.PI * 2, n: 0, inc: (rand() - 0.5) * 2 * SIN, node: rand() * Math.PI * 2 };
    g.el.n = Math.min(ORBIT.pace * Math.sqrt(total * 4e4 / Math.pow(a, 3)) * (sizing === 'today' ? 1 : 1.8), ORBIT.mostRingSpeed * 1.4 / Math.max(1, a));
  });
  const fs = Math.min(1, ...suns.map((g) => roomX(g) / Math.max(1, far(g))));
  for (const g of suns) g.el.a *= fs;
  const open = options.tiltDegrees !== undefined ? Math.sin(tilt)
    : Math.max(0.14, Math.min(0.62, ...gs.map((g) => (box.height / 2 - g.size * 0.62 - 2) / Math.max(1, far(g) * 1.12))));
  const lift = Math.sqrt(1 - open * open);
  const limit = Math.max(...gs.map(far), 1);
  const F = Math.max(box.width, limit * 2.2) / ORBIT.perspective;
  const fx = (F - limit) / F;

  let clock = 0;
  function at(g: G, t: number, about: boolean): void {
    const p = kepler(g.el.a, g.el.e, g.el.m0 + g.el.n * t);
    const c = Math.cos(g.el.turn), s = Math.sin(g.el.turn);
    const x = p.x * c - p.z * s, z = p.x * s + p.z * c;
    g.X = x; g.Z = z;
    g.Y = (x * Math.cos(g.el.node) + z * Math.sin(g.el.node)) * g.el.inc * (about ? 1 : 0.6);
  }
  function step(dt: number): void {
    clock += dt;
    for (const s of suns) at(s, clock, false);
    for (const g of rest) at(g, clock, true);
    const cap = 0.5 * 2 * Math.PI;
    for (const g of gs) {
      const d = g.Z * lift - g.Y * open, ff = F / (F + d);
      const px = g.sx;
      g.depth = d; g.scale = ff * fx; g.sx = box.width / 2 + g.X * g.scale; g.sy = box.height / 2 - (g.Z * open + g.Y * lift) * g.scale;
      if (dt > 0) {
        const want = Math.max(-cap, Math.min(cap, ((g.sx - px) / dt) / Math.max(6, g.size * g.scale / 2) * ORBIT.spin));
        g.omega += (want - g.omega) * Math.min(1, dt * ORBIT.ease);
        g.angle += g.omega * dt;
      }
    }
  }
  step(0);
  function project(): Shown[] {
    const far = [...gs].sort((a, b) => b.depth - a.depth);
    return gs.map((g) => ({ id: g.id, x: g.sx, y: g.sy, size: g.size, scale: g.scale, rank: far.indexOf(g), angle: g.angle, react: g.react, local: g.local, sun: suns.includes(g) }));
  }
  return { step, project };
}
