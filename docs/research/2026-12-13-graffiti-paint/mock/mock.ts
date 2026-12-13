import { paint2, type Stroke } from './paint2.ts';
import { CANS } from '../../../../instances/divided-world/cards/graffiti.ts';
import { canMarkup, CAN_VIEWBOX } from '../../../../instances/divided-world/cards/graffiti/can.svg.ts';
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

// The rendered can: one cell of the 5 by 5 sheet, its paint filled with any color through a mask. TIP is where its nozzle is in a cell.
const N = 5, TIP = { x: 0.5, y: 0.14 };
function can(color: string, col: number, row: number, cls = ''): HTMLElement {
  const el = document.createElement('span'); el.className = `can ${cls}`;
  el.style.setProperty('--c', color); el.style.setProperty('--px', `${col / (N - 1) * 100}%`); el.style.setProperty('--py', `${row / (N - 1) * 100}%`);
  el.append(document.createElement('i'), document.createElement('b'));
  return el;
}
const row = document.getElementById('cans')!;
const colors = Object.values(CANS);
for (const c of colors.slice(0, 5)) { const s = document.createElement('span'); s.className = 'old'; s.innerHTML = `<svg viewBox="${CAN_VIEWBOX}">${canMarkup(c)}</svg>`; row.append(s); }
for (const c of colors) row.append(can(c, 2, 4));
const pose = (post: HTMLElement, x: number, y: number) => { const r = post.getBoundingClientRect(); const at = (s: number) => Math.round(Math.min(1, Math.max(0, s)) * (N - 1)); return { col: at((x - r.left) / r.width), row: at((y - r.top) / r.height) }; };
const cursor = can('#22c7f0', 2, 2, 'cursor'); cursor.hidden = true; document.body.append(cursor);
for (const post of document.querySelectorAll<HTMLElement>('.post[data-paint="wet"]')) {
  post.addEventListener('pointermove', (e) => {
    const p = pose(post, e.clientX, e.clientY);
    cursor.hidden = false;
    cursor.style.setProperty('--px', `${p.col / (N - 1) * 100}%`); cursor.style.setProperty('--py', `${p.row / (N - 1) * 100}%`);
    cursor.style.transform = `translate(${e.clientX - 72 * TIP.x}px, ${e.clientY - 72 * TIP.y}px)`;
  });
  post.addEventListener('pointerleave', () => { cursor.hidden = true; });
  // For a still picture: ?pins=1 stands a can at nine places of the post.
  if (q0.get('pins') === '1') for (const [u, v, c] of [[0.08, 0.15, '#e8202a'], [0.5, 0.12, '#ffd200'], [0.93, 0.15, '#7ed321'], [0.07, 0.75, '#ff3d9a'], [0.5, 0.7, '#22c7f0'], [0.93, 0.72, '#7c3aed']] as [number, number, string][]) {
    const el = can(c, Math.round(u * (N - 1)), Math.round(v * (N - 1)), 'pinned');
    el.style.left = `${u * W - 72 * TIP.x}px`; el.style.top = `${v * H - 72 * TIP.y}px`;
    post.append(el);
  }
}
