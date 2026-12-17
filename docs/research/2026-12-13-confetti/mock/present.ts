import { makeThrow } from './confetti2.ts';

const q = new URLSearchParams(location.search || (window as { MOCK_QUERY?: string }).MOCK_QUERY || '');
const $ = (id: string): HTMLElement => document.getElementById(id)!;
const sprite = $('sprite'), box = $('box') as HTMLButtonElement, draft = $('draft'), note = $('note'), me = $('me') as HTMLInputElement;
const canvas = $('paper') as HTMLCanvasElement, g = canvas.getContext('2d')!;
const MOUTH = { x: 160.3 / 320, y: 212 / 400 };
let run: ReturnType<typeof makeThrow> | null = null, busy = false, gone = false, tip: HTMLElement | null = null, tipTimer = 0;
const frame = (n: number): void => { sprite.style.backgroundPosition = `${(n / 11) * 100}% 0`; };
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
async function shake(ms: number): Promise<void> { const t0 = performance.now(); while (performance.now() - t0 < ms) { frame(1 + (Math.floor(((performance.now() - t0) * 24) / 1000) % 6)); await wait(16); } frame(0); }
function say(words: string): void {
  tip?.remove(); clearTimeout(tipTimer);
  const r = box.getBoundingClientRect(), p = draft.getBoundingClientRect();
  tip = document.createElement('div'); tip.className = 'tip'; tip.textContent = words;
  tip.style.left = `${r.left - p.left + r.width / 2}px`; tip.style.top = `${r.top - p.top + 14}px`;
  draft.appendChild(tip); tipTimer = window.setTimeout(() => { tip?.remove(); tip = null; }, 3000);
}
function roles(): void {
  $('oldline').textContent = me.checked ? 'A present for you' : 'A present for Marigold';
  $('oldctl').innerHTML = me.checked ? '<span style="font-size:13px">Once you open it, everyone can see what was inside.</span><br><button>Open</button>' : '';
  note.textContent = gone ? '' : me.checked ? 'Once you open it, everyone can see what was inside.' : '';
}
async function press(): Promise<void> {
  if (busy || gone) return;
  busy = true;
  if (!me.checked) { say('Only Marigold can open this.'); await shake(450); busy = false; return; }
  await shake(700); await wait(220);
  for (let i = 0; i < 5; i++) { frame(7 + i); if (i === 1) burst(); await wait(100); }
  await wait(1500);
  sprite.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(6px) scale(0.94)' }], { duration: 450, fill: 'forwards' });
  await wait(450); gone = true; note.textContent = ''; note.className = 'said'; note.textContent = "You got Feelin' Fab. It's in your hand.";
  busy = false;
}
function burst(): void {
  const d = draft.getBoundingClientRect(), s = sprite.getBoundingClientRect();
  run = makeThrow(77 + Math.floor(performance.now()), { w: d.width, h: d.height }, { paper: ['#6a2fd0', '#6a2fd0', '#e2ba00', '#ffffff', '#f4e9c8'], foil: ['#e2ba00', '#f3d24a', '#d9dde6'] }, 170, false,
    { x: s.left - d.left + s.width * MOUTH.x, y: s.top - d.top + s.height * MOUTH.y });
}
function reset(): void { gone = false; busy = false; run = null; note.className = 'note'; sprite.getAnimations().forEach((a) => a.cancel()); frame(0); roles(); }
box.addEventListener('click', () => void press());
me.addEventListener('change', roles);
$('again').addEventListener('click', reset);
let last = 0;
function tick(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const dpr = devicePixelRatio || 1;
  if (canvas.width !== innerWidth * dpr || canvas.height !== innerHeight * dpr) { canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr; canvas.style.width = `${innerWidth}px`; canvas.style.height = `${innerHeight}px`; }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight);
  if (run) { run.step(dt); const d = draft.getBoundingClientRect(); if (!run.draw(g, d.left, d.top)) run = null; }
  requestAnimationFrame(tick);
}
frame(0); roles();
if (q.get('me') === '1') { me.checked = true; roles(); }
requestAnimationFrame((t) => { last = t; tick(t); });
