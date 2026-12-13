import { paint2, type Stroke } from './paint2.ts';
import { paintWall, wallDensity, type WallAct } from '../../../../instances/divided-world/cards/graffiti/spray.ts';

const W = 640, H = 300, EM = 15;
const BOX = { w: W / EM, h: H / EM };
const ems = (pts: [number, number][]): [number, number][] => pts.map(([x, y]) => [Math.round((x - 0.5) * BOX.w * 100) / 100, Math.round((y - 0.5) * BOX.h * 100) / 100]);
const wave = (y: number, x0: number, x1: number, amp: number, n = 24): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [x0 + (x1 - x0) * t, y + amp * Math.sin(t * Math.PI * 2)] as [number, number]; });
const loop = (cx: number, cy: number, rx: number, ry: number, n = 28): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * Math.PI * 2.15; return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry] as [number, number]; });
export const ACTS: WallAct[] = [{ kind: 'draw', id: 'a', payload: { box: BOX, groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: [
  { can: 'red', cap: 'fat', points: ems(wave(0.3, 0.05, 0.6, 0.12)) },
  { can: 'cyan', cap: 'fat', points: ems(wave(0.68, 0.25, 0.93, 0.1)) },
  { can: 'yellow', cap: 'stock', points: ems(loop(0.78, 0.3, 0.1, 0.18)) },
  { can: 'black', cap: 'skinny', points: ems(wave(0.5, 0.08, 0.5, 0.05, 40)) },
  { can: 'silver', cap: 'fat', points: ems([[0.1, 0.8], [0.2, 0.62], [0.3, 0.86]]) },
  { can: 'pink', cap: 'stock', points: ems([[0.62, 0.86], [0.63, 0.86]]) },
] }] } }];

const q0 = new URLSearchParams(location.search);
const flat = ((ACTS[0]!.payload as { groups: { strokes: Stroke[] }[] }).groups[0]!.strokes).map((s) => ({ ...s, points: s.points.map(([x, y]) => [x * EM + W / 2, y * EM + H / 2] as [number, number]) }));
for (const post of document.querySelectorAll<HTMLElement>('.post')) {
  const canvas = post.querySelector('canvas')!;
  const q = wallDensity({ w: W, h: H }, 2);
  canvas.width = Math.ceil(W * q); canvas.height = Math.ceil(H * q);
  const ctx = canvas.getContext('2d')!;
  if (post.dataset.paint === 'wet') paint2(ctx, W, H, q, EM, flat, { drips: q0.get('drips') !== '0', light: q0.get('light') !== '0', mist: q0.get('mist') !== '0' });
  else paintWall(ctx, { w: W, h: H }, 2, ACTS);
}
