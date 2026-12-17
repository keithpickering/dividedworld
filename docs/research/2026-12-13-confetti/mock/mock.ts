import { confettiColors, confettiPieces, throwConfetti } from '../../../../instances/divided-world/ui/its-curtains/confetti.ts';
import { makeThrow } from './confetti2.ts';

const q = new URLSearchParams(location.search || (window as { MOCK_QUERY?: string }).MOCK_QUERY || '');
const at = Number(q.get('at') ?? -1);
const LIGHTS: Record<string, string> = { red: '#f73434', blue: '#4a6bef', emerald: '#2fb37a' };
const light = LIGHTS[q.get('fabric') ?? 'red']!;
const today = document.getElementById('today')!, draft = document.getElementById('draft')!;
const canvas = document.getElementById('paper') as HTMLCanvasElement;
const g = canvas.getContext('2d')!;
let run: ReturnType<typeof makeThrow> | null = null, seed = 41;

function fit(): void { const d = devicePixelRatio || 1; canvas.width = innerWidth * d; canvas.height = innerHeight * d; canvas.style.width = `${innerWidth}px`; canvas.style.height = `${innerHeight}px`; g.setTransform(d, 0, 0, d, 0, 0); }
function fire(): void {
  seed += 1;
  const r = today.getBoundingClientRect();
  throwConfetti(today, confettiPieces(seed, { w: r.width, h: r.height }, confettiColors(light)));
  const d = draft.getBoundingClientRect();
  run = makeThrow(seed, { w: d.width, h: d.height }, { paper: q.get('only') === 'streamers' ? [light, '#e2ba00', '#ffffff'] : [light, light, '#ffffff', '#f4e9c8', '#e2ba00'], foil: ['#e2ba00', '#f3d24a', '#d9dde6'] }, 170, q.get('only') === 'streamers', q.get('from') === 'box' ? { x: d.width * 0.5, y: d.height - 46 } : null);
  document.body.classList.toggle('gift', q.get('from') === 'box');
  if (at >= 0) for (let t = 0; t < at; t += 1 / 120) run.step(1 / 120);
}
let last = 0;
function tick(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  fit(); g.clearRect(0, 0, innerWidth, innerHeight);
  if (run) { if (at < 0) run.step(dt); const d = draft.getBoundingClientRect(); if (!run.draw(g, d.left, d.top)) run = null; }
  requestAnimationFrame(tick);
}
document.getElementById('fire')!.addEventListener('click', fire);
requestAnimationFrame((t) => { last = t; tick(t); });
setTimeout(fire, 300);
if (q.get('loop') !== '0' && at < 0) setInterval(fire, 4200);
